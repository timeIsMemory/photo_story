// 最小 Node 后端:只用内置模块,不需要 npm install
// 服务器位置:/opt/myapi/server.js
//
// 公开接口(不需要登录):
//   GET  /api/site                     全站设置(留言板开关、备案号),入口页用
//   GET  /api/u/<用户名>/content       某个人的前台内容(只含已在时光轴/相册里用到的照片)+ 全站设置
//   GET  /api/u/<用户名>/guestbook     已通过审核的留言
//   POST /api/u/<用户名>/guestbook     提交留言,默认“待审核”;审核在管理后台(或 guestbook-admin.js)
//   GET  /uploads/<用户id>/<照片id>-<尺寸>.webp   后台上传的照片
// 管理后台接口 /api/admin/* 见 admin.js(多用户,Cookie 登录)。
// 每次前台整页加载(GET content)记一次访问,统计见管理后台“看板”。
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR, UPLOAD_DIR, send, readJson, clean, clientHash } = require('./lib');
const store = require('./db');
const { DB_FILE, guestbook } = store;
const admin = require('./admin');
const auth = require('./auth');
const stats = require('./stats');

const HOST = '127.0.0.1'; // 只监听本机,外网不能直连;由 Nginx 反向代理转发进来
const PORT = process.env.PORT === '0' ? 0 : Number(process.env.PORT) || 3000;

const MAX_BODY = 4 * 1024;
const MAX_NAME = 20;
const MAX_TEXT = 300;
const MIN_INTERVAL_MS = 30 * 1000; // 同一访客两次提交至少间隔 30 秒
const DAILY_LIMIT = 10; // 同一访客每天最多 10 条
const MAX_PENDING = 200; // 待审核队列上限,防止被刷爆磁盘
const recent = new Map(); // ipHash -> [时间戳...](内存里,重启清空,够用)

function rateLimited(hash) {
  const now = Date.now();
  const hits = (recent.get(hash) || []).filter((t) => now - t < 24 * 3600 * 1000);
  recent.set(hash, hits);
  if (hits.length && now - hits[hits.length - 1] < MIN_INTERVAL_MS) return '提交太快了，请稍等一会儿再试。';
  if (hits.length >= DAILY_LIMIT) return '今天的留言次数已用完，明天再来吧。';
  return null;
}

async function handleGuestbook(req, res, user) {
  if (req.method === 'GET') {
    const messages = guestbook.published(user.id, 100);
    return send(res, 200, { messages });
  }

  if (req.method === 'POST') {
    if (!/^application\/json/i.test(req.headers['content-type'] || '')) {
      return send(res, 415, { error: '需要 JSON 请求' });
    }
    let body;
    try {
      body = await readJson(req, MAX_BODY);
    } catch (e) {
      return send(res, e.status || 400, { error: e.message });
    }

    // 蜜罐:真人看不到这个输入框,机器人会填;假装成功,什么也不存
    if (clean(body.website)) return send(res, 200, { status: 'pending' });

    const name = clean(body.name);
    const text = clean(body.text);
    if (!name || !text) return send(res, 400, { error: '昵称和留言都不能为空' });
    if ([...name].length > MAX_NAME) return send(res, 400, { error: `昵称最多 ${MAX_NAME} 个字` });
    if ([...text].length > MAX_TEXT) return send(res, 400, { error: `留言最多 ${MAX_TEXT} 个字` });

    const hash = clientHash(req);
    const limited = rateLimited(hash);
    if (limited) return send(res, 429, { error: limited });

    if (guestbook.pendingCount(user.id) >= MAX_PENDING) {
      return send(res, 503, { error: '留言暂时无法提交，请稍后再试。' });
    }
    guestbook.add(user.id, {
      id: crypto.randomUUID(),
      name,
      text,
      createdAt: new Date().toISOString(),
      status: 'pending',
      client: hash,
    });
    recent.get(hash).push(Date.now());
    return send(res, 201, { status: 'pending' });
  }

  res.setHeader('Allow', 'GET, POST');
  return send(res, 405, { error: 'Method Not Allowed' });
}

function serveUpload(req, res, pathname) {
  const m = /^\/uploads\/(\d{1,9})\/([a-z0-9-]{3,60}-(thumb|medium|full)\.webp)$/.exec(pathname);
  if (!m) return send(res, 404, { error: 'Not Found' });
  const file = path.join(UPLOAD_DIR, m[1], m[2]);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: 'Not Found' });
    res.writeHead(200, {
      'Content-Type': 'image/webp',
      'Content-Length': st.size,
      // 文件名里的 id 每张图唯一,内容不会再变
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const BOT = /bot|spider|crawl|slurp|curl|wget|python|httpclient|monitor|uptime|headless|preview/i;
/** 前台每次整页加载会请求一次 content:这就是一次“访问”。爬虫、站点主人自己不算。统计出错不能影响页面。 */
function countVisit(req, user) {
  try {
    if (BOT.test(req.headers['user-agent'] || '')) return;
    const viewer = auth.userFromRequest(req, store.users.byId);
    if (viewer && viewer.id === user.id) return;
    store.visits.record(user.id, clientHash(req));
  } catch (e) {
    console.error('访问统计失败', e.message);
  }
}

const server = http.createServer(async (req, res) => {
  // 访问日志:systemd 会自动收集 stdout,用 journalctl 查看
  console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
  const pathname = (req.url || '').split('?')[0];
  stats.track(req, res, pathname);

  try {
    if (await admin.handle(req, res, pathname)) return;
    if (pathname === '/api/site' && req.method === 'GET') {
      return send(res, 200, store.settings.read(), { 'Cache-Control': 'no-cache' });
    }
    const site = /^\/api\/u\/([^/]+)\/(content|guestbook)$/.exec(pathname);
    if (site) {
      let user;
      try { user = store.users.byName(decodeURIComponent(site[1])); } catch { user = undefined; }
      if (!user || user.disabled) return send(res, 404, { error: '没有这个站点' });
      if (site[2] === 'guestbook') {
        if (!store.settings.read().guestbook) return send(res, 404, { error: '留言板已关闭' });
        return await handleGuestbook(req, res, user);
      }
      if (req.method !== 'GET') return send(res, 405, { error: 'Method Not Allowed' });
      countVisit(req, user);
      return send(res, 200, { user: { id: user.id, username: user.username }, site: store.settings.read(), ...store.readContent(user.id, { publicView: true }) }, { 'Cache-Control': 'no-cache' });
    }
    if (pathname.startsWith('/uploads/') && (req.method === 'GET' || req.method === 'HEAD')) return serveUpload(req, res, pathname);
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: '服务器出错了' });
  }

  send(res, 404, { error: 'Not Found' });
});

server.listen(PORT, HOST, () => {
  const { port } = server.address();
  console.log(`API 已启动:http://${HOST}:${port}  数据目录:${DATA_DIR}  数据库:${DB_FILE}  账号数:${store.users.count()}`);
  // 由父进程托管时,用 IPC 通知实际监听端口,不用猜端口或轮询日志。
  process.send?.({ port });
});
if (process.channel) process.once('disconnect', () => server.close(() => store.db.close()));
