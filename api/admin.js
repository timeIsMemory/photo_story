// 管理后台接口(多用户:每个人只能管理自己的内容;管理员还能管理用户)
//
// 都需要登录(Cookie),修改类请求还要带 X-Admin: 1 头:
//   POST /api/admin/login {username,password} | /logout    GET /api/admin/me
//   POST /api/admin/password {oldPassword,newPassword}      修改自己的密码
//   GET  /api/admin/content                                 自己的全部内容(含没发布的照片)
//   PUT  /api/admin/content/:key       key = profile | timeline | albums | places | wishlist | milestones
//   PUT  /api/admin/photos/:id/:size   上传一张图的某个尺寸(thumb | medium | full,webp 二进制)
//   POST /api/admin/photos/:id         三个尺寸传完后“提交”,写入照片清单(受照片额度限制)
//   DELETE /api/admin/photos/:id       删除照片(同时从时光轴/相册里摘掉)
//   GET  /api/admin/guestbook          自己站点的全部留言(含待审核)
//   POST /api/admin/guestbook/:id      {action:'approve'|'unpublish'}
//   DELETE /api/admin/guestbook/:id
// 仅管理员:
//   GET  /api/admin/users              用户列表(含照片数、占用空间、磁盘剩余)
//   POST /api/admin/users              {username,password,maxPhotos?,role?} 创建账号
//   GET  /api/admin/visits?days=7|30|90[&user=all|<id>]  访问统计(管理员可选站点)
//   GET|PUT /api/admin/settings      全站设置:留言板开关、备案号(管理员)
//   GET  /api/admin/system         服务器状态(管理员)
//   PATCH /api/admin/users/:id         {username?,password?,maxPhotos?,listed?,disabled?,role?}
//   DELETE /api/admin/users/:id        删除账号(连同他的全部内容和照片文件)
//
// 公开接口(前台读取内容、留言、站点列表、照片输出)在 server.js。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { userUploadDir, dirBytes, UPLOAD_DIR, atomicWrite, send, readRaw, readJson, clean, clientIp } = require('./lib');
const auth = require('./auth');
const store = require('./db');
const stats = require('./stats');

const KEYS = ['profile', 'timeline', 'albums', 'places', 'wishlist', 'milestones'];
const SIZE_LIMIT = { thumb: 300 * 1024, medium: 3 * 1024 * 1024, full: 12 * 1024 * 1024 };
const MIN_FREE_BYTES = 1024 * 1024 * 1024; // 服务器磁盘剩余不足 1GB 时拒绝上传,留给系统和数据库
const PHOTO_ID = /^[a-z0-9-]{3,60}$/;
const ANY_ID = /^[A-Za-z0-9_-]{1,60}$/;
const MAX_ENTRY_PHOTOS = 200; // 一条时光轴记录最多挂多少张照片(前端 TimelinePanel 里的上限要保持一致)
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const fail = (status, message) => Object.assign(new Error(message), { status });

function diskInfo() {
  try {
    const st = fs.statfsSync(UPLOAD_DIR);
    return { free: st.bavail * st.bsize, total: st.blocks * st.bsize };
  } catch {
    return null;
  }
}

// ---- 内容校验:只保留已知字段、限制长度,避免脏数据 -------------------------
const str = (v, max) => [...clean(v)].slice(0, max).join('');
// 严格校验:2025-02-29 这类不存在的日期会被 Date.parse 悄悄顺延到 3 月 1 日,所以要往返比对
const day = (v) => {
  const s = String(v);
  if (!DAY_RE.test(s)) return '';
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : '';
};
const num = (v, lo, hi) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};
const photoId = (v) => (typeof v === 'string' && PHOTO_ID.test(v) ? v : null);

function ids() {
  const seen = new Set();
  return (v) => {
    let id = typeof v === 'string' && ANY_ID.test(v) ? v : '';
    while (!id || seen.has(id)) id = 'x' + crypto.randomBytes(4).toString('hex');
    seen.add(id);
    return id;
  };
}
function list(v, max) {
  if (!Array.isArray(v)) throw fail(400, '内容必须是数组');
  if (v.length > max) throw fail(400, `条目太多(最多 ${max} 条)`);
  return v.filter((x) => x && typeof x === 'object');
}

const sanitize = {
  profile(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw fail(400, '内容必须是对象');
    const start = Number.isNaN(Date.parse(v.startDate)) ? '2000-01-01T00:00:00+08:00' : String(v.startDate).slice(0, 40);
    return {
      name: str(v.name, 30) || 'FRAMES', nameZh: str(v.nameZh, 30), tagline: str(v.tagline, 60),
      taglineZh: str(v.taglineZh, 80), siteTitle: str(v.siteTitle, 60) || 'FRAMES', owner: str(v.owner, 20) || '我',
      startDate: start, startLabel: str(v.startLabel, 20), about: str(v.about, 400),
    };
  },
  timeline(v) {
    const id = ids();
    return list(v, 2000).map((t) => ({
      id: id(t.id), date: day(t.date),
      title: str(t.title, 60), text: str(t.text, 2000), location: str(t.location, 60),
      tags: (Array.isArray(t.tags) ? t.tags : []).map((x) => str(x, 16)).filter(Boolean).slice(0, 10),
      photos: (Array.isArray(t.photos) ? t.photos : []).map(photoId).filter(Boolean).slice(0, MAX_ENTRY_PHOTOS),
    }));
  },
  albums(v) {
    const id = ids();
    return list(v, 50).map((a) => {
      const photos = list(a.photos ?? [], 1000).map((p) => ({
        src: photoId(p.src), caption: str(p.caption, 80), date: day(p.date),
      })).filter((p) => p.src);
      return { id: id(a.id), title: str(a.title, 30), desc: str(a.desc, 120), cover: photoId(a.cover) || photos[0]?.src || '', photos };
    });
  },
  places(v) {
    const id = ids();
    return list(v, 500).map((p) => {
      const lat = num(p.lat, -90, 90);
      const lng = num(p.lng, -180, 180);
      if (lat === null || lng === null) throw fail(400, `地点「${str(p.name, 20)}」的坐标无效`);
      const out = { id: id(p.id), name: str(p.name, 30), lat, lng, date: day(p.date), note: str(p.note, 120) };
      if (typeof p.timelineId === 'string' && ANY_ID.test(p.timelineId)) out.timelineId = p.timelineId;
      return out;
    });
  },
  wishlist(v) {
    const id = ids();
    return list(v, 500).map((w) => {
      const out = { id: id(w.id), title: str(w.title, 60), category: str(w.category, 12), done: Boolean(w.done), note: str(w.note, 120) };
      if (out.done && day(w.doneDate)) out.doneDate = day(w.doneDate);
      return out;
    });
  },
  milestones(v) {
    const id = ids();
    return list(v, 200).map((m) => ({
      id: id(m.id), title: str(m.title, 30), date: day(m.date), repeat: m.repeat === 'once' ? 'once' : 'yearly',
    })).filter((m) => m.date);
  },
};
// 时光轴的日期是必填的,这里单独检查,给出明确提示
const sanitizeTimeline = (v) => {
  const arr = list(v, 2000);
  if (arr.length !== v.length) throw fail(400, '时光轴里有损坏的条目');
  if (arr.some((t) => !day(t.date))) throw fail(400, '时光轴每一条都需要有效日期(YYYY-MM-DD)');
  // 超限时明确拒绝,而不是悄悄丢掉多出来的照片(前端 TimelinePanel 会提前提示)
  if (arr.some((t) => Array.isArray(t.photos) && t.photos.length > MAX_ENTRY_PHOTOS)) throw fail(400, `一条记录最多 ${MAX_ENTRY_PHOTOS} 张照片`);
  return sanitize.timeline(v);
};

// ---- 路由 -----------------------------------------------------------------
const WEBP = (b) => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
const userId = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : null);

/** 给后台看的当前用户信息:账号、额度、已用照片数 */
function meInfo(user) {
  return { ...store.users.publicUser(user), photoCount: store.countPhotos(user.id), usedBytes: dirBytes(userUploadDir(user.id)) };
}

async function admin(req, res, pathname) {
  const mutating = req.method !== 'GET' && req.method !== 'HEAD';
  // 自定义请求头:浏览器跨站表单/图片请求发不出来,配合 SameSite=Strict 防 CSRF
  if (mutating && req.headers['x-admin'] !== '1') return send(res, 403, { error: '非法请求' });

  const parts = pathname.split('/').slice(3); // /api/admin/<a>/<b>/<c>
  const [a, b, c] = parts;

  if (store.users.count() === 0) return send(res, 503, { error: '后台未启用:服务器上还没有任何账号(见 README 的“创建账号”)' });

  if (a === 'login' && req.method === 'POST') {
    const body = await readJson(req, 1024);
    const name = String(body.username ?? '').trim().toLowerCase().slice(0, 40);
    const password = String(body.password ?? '');
    if (auth.loginBlocked(req, name)) return send(res, 429, { error: '尝试次数过多,请 15 分钟后再试' });
    const user = store.users.byName(name);
    const ok = user && !user.disabled ? auth.verifyPassword(password, user.pw_hash) : auth.burnTime(password);
    if (!ok) {
      auth.loginFailed(req, name);
      return send(res, 401, { error: user && user.disabled ? '这个账号已被停用' : '用户名或密码不正确' });
    }
    auth.loginOk(req);
    return send(res, 200, { ok: true, user: meInfo(user) }, { 'Set-Cookie': auth.loginCookie(req, user) });
  }
  if (a === 'logout' && req.method === 'POST') return send(res, 200, { ok: true }, { 'Set-Cookie': auth.logoutCookie(req) });

  const me = auth.userFromRequest(req, store.users.byId);
  if (!me) return send(res, 401, { error: '请先登录' });
  const uid = me.id;

  if (a === 'me' && req.method === 'GET') return send(res, 200, { ok: true, user: meInfo(me) });

  // ---- 修改自己的密码 ----
  if (a === 'password' && req.method === 'POST') {
    const body = await readJson(req, 1024);
    const key = 'pw:' + me.id;
    if (auth.loginBlocked(req, key)) return send(res, 429, { error: '尝试次数过多,请 15 分钟后再试' });
    if (!auth.verifyPassword(String(body.oldPassword ?? ''), me.pw_hash)) {
      auth.loginFailed(req, key);
      throw fail(400, '当前密码不正确');
    }
    store.users.update(uid, { password: body.newPassword });
    // 改密码会让旧登录全部失效,这里给当前浏览器换一个新的
    return send(res, 200, { ok: true }, { 'Set-Cookie': auth.loginCookie(req, store.users.byId(uid)) });
  }

  // ---- 内容 ----
  if (a === 'content' && b === undefined && req.method === 'GET') return send(res, 200, store.readContent(uid));

  if (a === 'content' && KEYS.includes(b) && req.method === 'PUT') {
    const body = await readJson(req, 2 * 1024 * 1024);
    const value = b === 'timeline' ? sanitizeTimeline(body) : sanitize[b](body);
    store.writeContent(uid, b, value);
    return send(res, 200, { ok: true, value: store.readContent(uid)[b] });
  }

  // ---- 照片 ----
  if (a === 'photos' && PHOTO_ID.test(b || '')) {
    const dir = userUploadDir(uid);
    if (c && req.method === 'PUT') {
      if (!(c in SIZE_LIMIT)) throw fail(400, '未知尺寸');
      if (!store.hasPhoto(uid, b)) {
        if (store.countPhotos(uid) >= me.max_photos) throw fail(400, `照片已达额度上限(${me.max_photos} 张),请先删掉一些,或联系管理员提高额度`);
        const disk = diskInfo();
        if (disk && disk.free < MIN_FREE_BYTES) throw fail(507, '服务器磁盘空间不足,暂时不能上传,请联系管理员');
      }
      const buf = await readRaw(req, SIZE_LIMIT[c]);
      if (!WEBP(buf)) throw fail(415, '只接受 webp 图片');
      fs.mkdirSync(dir, { recursive: true });
      atomicWrite(path.join(dir, `${b}-${c}.webp`), buf);
      return send(res, 200, { ok: true });
    }
    if (!c && req.method === 'POST') {
      const body = await readJson(req, 1024);
      for (const s of Object.keys(SIZE_LIMIT)) {
        if (!fs.existsSync(path.join(dir, `${b}-${s}.webp`))) throw fail(400, `缺少 ${s} 尺寸文件`);
      }
      const w = num(body.w, 1, 20000);
      const h = num(body.h, 1, 20000);
      if (!w || !h) throw fail(400, '图片尺寸无效');
      if (!store.hasPhoto(uid, b) && store.countPhotos(uid) >= me.max_photos) throw fail(400, '照片已达额度上限');
      const photo = store.addPhoto(uid, b, Math.round(w), Math.round(h), day(body.takenAt) || null);
      return send(res, 200, { ok: true, photo });
    }
    if (!c && req.method === 'DELETE') {
      store.deletePhoto(uid, b); // 数据库外键会同步摘掉时光轴/相册里的引用
      for (const s of Object.keys(SIZE_LIMIT)) fs.rmSync(path.join(dir, `${b}-${s}.webp`), { force: true });
      return send(res, 200, { ok: true });
    }
  }

  // ---- 留言 ----
  if (a === 'guestbook') {
    if (!b && req.method === 'GET') return send(res, 200, { messages: store.guestbook.all(uid) });
    if (b && ANY_ID.test(b)) {
      if (!store.guestbook.find(uid, b).some((m) => m.id === b)) throw fail(404, '留言不存在');
      if (req.method === 'POST') {
        const body = await readJson(req, 1024);
        if (body.action === 'approve') store.guestbook.setStatus(uid, b, 'published');
        else if (body.action === 'unpublish') store.guestbook.setStatus(uid, b, 'pending');
        else throw fail(400, '未知操作');
        return send(res, 200, { ok: true });
      }
      if (req.method === 'DELETE') {
        store.guestbook.remove(uid, b);
        return send(res, 200, { ok: true });
      }
    }
  }

  // ---- 用户管理(仅管理员) ----
  // ---- 看板 ----
  // 访问统计:普通用户只能看自己的站点;管理员可看全部合计或某一个站点
  if (a === 'visits' && req.method === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams;
    const days = [7, 30, 90].includes(Number(q.get('days'))) ? Number(q.get('days')) : 30;
    let scope = uid;
    if (me.role === 'admin') {
      const want = q.get('user') || 'all';
      scope = want === 'all' ? null : userId(want);
      if (scope !== null && !store.users.byId(scope)) throw fail(404, '没有这个用户');
    }
    const series = store.visits.series(scope, days);
    const today = series[series.length - 1];
    return send(res, 200, {
      days, scope, series, today, total: store.visits.total(scope),
      sumViews: series.reduce((n, d) => n + d.views, 0), sumVisitors: series.reduce((n, d) => n + d.visitors, 0),
      ...(me.role === 'admin' ? { byUser: store.visits.byUser(days) } : {}),
    }, { 'Cache-Control': 'no-store' });
  }
  if (a === 'settings') {
    if (req.method === 'GET') return send(res, 200, store.settings.read());
    if (req.method === 'PUT') {
      if (me.role !== 'admin') throw fail(403, '只有管理员可以修改全站设置');
      const body = await readJson(req, 2048);
      const patch = {};
      if (body.guestbook !== undefined) patch.guestbook = body.guestbook ? '1' : '0';
      if (body.icp !== undefined) patch.icp = str(body.icp, 40);
      if (body.police !== undefined) patch.police = str(body.police, 40);
      return send(res, 200, store.settings.write(patch));
    }
  }
  if (a === 'system' && req.method === 'GET') {
    if (me.role !== 'admin') throw fail(403, '只有管理员可以看服务器状态');
    return send(res, 200, stats.system(), { 'Cache-Control': 'no-store' });
  }

  if (a === 'users') {
    if (me.role !== 'admin') throw fail(403, '只有管理员可以管理用户');

    if (!b && req.method === 'GET') {
      const list = store.users.list().map((u) => ({ ...u, usedBytes: dirBytes(userUploadDir(u.id)) }));
      return send(res, 200, { users: list, disk: diskInfo(), defaultMaxPhotos: store.DEFAULT_MAX_PHOTOS });
    }
    if (!b && req.method === 'POST') {
      const body = await readJson(req, 2048);
      const max = body.maxPhotos === undefined || body.maxPhotos === '' ? undefined : Number(body.maxPhotos);
      if (max !== undefined && (!Number.isFinite(max) || max < 0 || max > 1e6)) throw fail(400, '照片额度无效');
      const user = store.users.create({
        username: body.username, password: body.password, role: body.role === 'admin' ? 'admin' : 'user',
        ...(max === undefined ? {} : { maxPhotos: max }),
      });
      return send(res, 201, { ok: true, user });
    }

    const target = userId(b);
    if (target !== null && store.users.byId(target)) {
      const isSelf = target === uid;
      if (req.method === 'PATCH') {
        const body = await readJson(req, 2048);
        const patch = {};
        for (const k of ['username', 'password', 'maxPhotos', 'listed', 'disabled', 'role']) if (body[k] !== undefined) patch[k] = body[k];
        const t = store.users.byId(target);
        const losesAdmin = (patch.disabled === true || patch.role === 'user') && t.role === 'admin' && !t.disabled;
        if (isSelf && (patch.disabled === true || patch.role === 'user')) throw fail(400, '不能停用自己,也不能取消自己的管理员身份');
        if (losesAdmin && store.users.adminCount() <= 1) throw fail(400, '至少要保留一个可用的管理员');
        const user = store.users.update(target, patch);
        return send(res, 200, { ok: true, user });
      }
      if (req.method === 'DELETE') {
        if (isSelf) throw fail(400, '不能删除自己的账号');
        const t = store.users.byId(target);
        if (t.role === 'admin' && !t.disabled && store.users.adminCount() <= 1) throw fail(400, '至少要保留一个可用的管理员');
        store.users.remove(target);
        return send(res, 200, { ok: true });
      }
    }
  }

  return send(res, 404, { error: 'Not Found' });
}

/** 处理本模块负责的路径(/api/admin/*);返回 true 表示已响应 */
async function handle(req, res, pathname) {
  if (!pathname.startsWith('/api/admin/')) return false;
  try {
    await admin(req, res, pathname);
  } catch (e) {
    if (e.status) send(res, e.status, { error: e.message });
    else {
      console.error(e);
      send(res, 500, { error: '服务器出错了' });
    }
  }
  return true;
}

module.exports = { handle };
