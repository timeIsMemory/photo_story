// 运行状态统计(管理后台“看板”用):服务器内存 / CPU / 网速 / 磁盘 + 接口响应速度。
// 全部在内存里,重启清零;只有“访问统计”存数据库(见 db.js 的 visits)。
const fs = require('node:fs');
const os = require('node:os');
const { UPLOAD_DIR, dirBytes } = require('./lib');
const { DB_FILE } = require('./db');

// ---- 接口响应速度:最近 1000 个 /api 请求的耗时 + 每分钟请求数 -------------------
const RING = 1000;
const ring = [];            // { t, ms, status }
const perMinute = new Map(); // 分钟序号 -> 请求数
const minute = (t = Date.now()) => Math.floor(t / 60000);

/** 在 server.js 的请求入口调用:响应结束时记录耗时 */
function track(req, res, pathname) {
  if (!pathname.startsWith('/api/') || pathname === '/api/admin/system') return; // 看板自己的轮询不算
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    ring.push({ t: Date.now(), ms, status: res.statusCode });
    if (ring.length > RING) ring.shift();
    const m = minute();
    perMinute.set(m, (perMinute.get(m) || 0) + 1);
    for (const k of perMinute.keys()) if (k < m - 120) perMinute.delete(k);
  });
}

function apiStats() {
  const now = Date.now();
  const recent = ring.filter((r) => now - r.t < 15 * 60000); // 最近 15 分钟
  const sorted = recent.map((r) => r.ms).sort((a, b) => a - b);
  const pick = (q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] : 0);
  const m = minute();
  return {
    windowMinutes: 15,
    count: recent.length,
    avgMs: sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : 0,
    p95Ms: pick(0.95),
    maxMs: sorted.length ? sorted[sorted.length - 1] : 0,
    errors: recent.filter((r) => r.status >= 500).length,
    // 最近 30 分钟每分钟的请求数(最后一个是当前这一分钟)
    perMinute: Array.from({ length: 30 }, (_, i) => perMinute.get(m - 29 + i) || 0),
  };
}

// ---- CPU / 网速:每 5 秒采样一次,算出使用率和速率 -------------------------------
let cpuPrev = null;
let cpuPercent = 0;
let netPrev = null;
let net = { rxBps: 0, txBps: 0, available: false };
const cpuTimes = () => os.cpus().reduce((a, c) => {
  const t = c.times;
  a.idle += t.idle; a.total += t.user + t.nice + t.sys + t.idle + t.irq;
  return a;
}, { idle: 0, total: 0 });

function netBytes() {
  try { // 只有 Linux 有 /proc/net/dev;累计收发字节(不含回环)
    let rx = 0, tx = 0;
    for (const line of fs.readFileSync('/proc/net/dev', 'utf8').split('\n').slice(2)) {
      const [name, rest] = line.split(':');
      if (!rest || name.trim() === 'lo') continue;
      const f = rest.trim().split(/\s+/).map(Number);
      rx += f[0] || 0; tx += f[8] || 0;
    }
    return { rx, tx, at: Date.now() };
  } catch { return null; }
}

function sample() {
  const c = cpuTimes();
  if (cpuPrev && c.total > cpuPrev.total) cpuPercent = Math.round((1 - (c.idle - cpuPrev.idle) / (c.total - cpuPrev.total)) * 1000) / 10;
  cpuPrev = c;
  const n = netBytes();
  if (n && netPrev && n.at > netPrev.at) {
    const s = (n.at - netPrev.at) / 1000;
    net = { rxBps: Math.max(0, (n.rx - netPrev.rx) / s), txBps: Math.max(0, (n.tx - netPrev.tx) / s), available: true };
  }
  netPrev = n;
}
sample();
setInterval(sample, 5000).unref();

// ---- 内存:Linux 优先用 MemAvailable(包含可回收的缓存,比 os.freemem 更接近“真正还能用多少”) ----
function memory() {
  let available = os.freemem();
  try {
    const m = /MemAvailable:\s+(\d+) kB/.exec(fs.readFileSync('/proc/meminfo', 'utf8'));
    if (m) available = Number(m[1]) * 1024;
  } catch { /* 非 Linux */ }
  const total = os.totalmem();
  const pm = process.memoryUsage();
  return { total, available, used: total - available, processRss: pm.rss, processHeap: pm.heapUsed };
}

// ---- 占用空间:遍历上传目录比较慢,缓存 60 秒 ------------------------------------
let uploadsCache = { at: 0, bytes: 0 };
function uploadsBytes() {
  if (Date.now() - uploadsCache.at > 60000) uploadsCache = { at: Date.now(), bytes: dirBytes(UPLOAD_DIR) };
  return uploadsCache.bytes;
}
function dbBytes() {
  try { return fs.statSync(DB_FILE).size + (fs.existsSync(DB_FILE + '-wal') ? fs.statSync(DB_FILE + '-wal').size : 0); } catch { return 0; }
}

function disk() {
  try {
    const st = fs.statfsSync(UPLOAD_DIR);
    return { free: st.bavail * st.bsize, total: st.blocks * st.bsize };
  } catch { return null; }
}

function system() {
  return {
    now: new Date().toISOString(),
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    nodeVersion: process.version,
    uptimeSystem: os.uptime(),
    uptimeApi: process.uptime(),
    cpu: { cores: os.cpus().length, percent: cpuPercent, load: os.loadavg() },
    memory: memory(),
    net,
    disk: disk(),
    storage: { uploads: uploadsBytes(), database: dbBytes() },
    api: apiStats(),
  };
}

module.exports = { track, system };
