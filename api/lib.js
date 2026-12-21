// server.js 和 admin.js 共用的小工具(只用 Node 内置模块)
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const CONTENT_DIR = path.join(DATA_DIR, 'content'); // 旧版本保存 JSON 的目录,只用于一次性迁移进数据库
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads'); // 管理后台上传的照片(webp),每个用户一个子目录:uploads/<用户id>/
const SALT_FILE = path.join(DATA_DIR, '.salt');
for (const d of [DATA_DIR, UPLOAD_DIR]) fs.mkdirSync(d, { recursive: true });

/** 某个用户的照片目录 */
const userUploadDir = (uid) => path.join(UPLOAD_DIR, String(Number(uid)));
/** 目录占用的字节数(只统计一层文件) */
function dirBytes(dir) {
  let n = 0;
  try {
    for (const f of fs.readdirSync(dir)) {
      try { n += fs.statSync(path.join(dir, f)).size; } catch { /* 文件刚被删,忽略 */ }
    }
  } catch { /* 目录不存在 */ }
  return n;
}

// 随机盐/密钥:首次启动生成并保存(只有自己可读)
function secretFile(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    const v = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(file, v, { mode: 0o600 });
    return v;
  }
}
const salt = secretFile(SALT_FILE);
const secret = secretFile(path.join(DATA_DIR, '.secret'));

// 原子写入:先写临时文件再改名,中途崩溃也不会留下半截文件
function atomicWrite(file, data) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

function readJsonFile(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(JSON.stringify(body));
}

/** 读取请求体(Buffer),超过上限直接断开 */
function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) {
        reject(Object.assign(new Error('内容太大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req, max) {
  const buf = await readRaw(req, max);
  try {
    return JSON.parse(buf.toString('utf8') || '{}');
  } catch {
    throw Object.assign(new Error('请求格式不正确'), { status: 400 });
  }
}

const clean = (s) =>
  String(s ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '') // 控制字符
    .replace(/\r\n?/g, '\n')
    .trim();

function clientIp(req) {
  // Nginx 会把真实 IP 放进 X-Real-IP;本地直连时退回 socket 地址
  return req.headers['x-real-ip'] || req.socket.remoteAddress || '';
}
const clientHash = (req) =>
  crypto.createHash('sha256').update(salt + clientIp(req)).digest('hex').slice(0, 24);

module.exports = {
  DATA_DIR, CONTENT_DIR, UPLOAD_DIR, secret, userUploadDir, dirBytes,
  atomicWrite, readJsonFile,
  send, readRaw, readJson, clean, clientIp, clientHash,
};
