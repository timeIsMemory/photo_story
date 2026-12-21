// 账号相关:密码哈希(scrypt)、登录会话(Cookie)、登录失败限流。只用 Node 内置模块。
const crypto = require('node:crypto');
const { secret, clientIp } = require('./lib');

const SESSION_DAYS = 7;
const COOKIE = 'ps_admin';

// ---- 密码 -----------------------------------------------------------------
// 存储格式:scrypt$<salt>$<hash>(base64url)。scrypt 故意算得慢,拖库后也很难暴力破解。
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(password), salt, 32);
  return `scrypt$${salt.toString('base64url')}$${key.toString('base64url')}`;
}
function verifyPassword(password, stored) {
  const [alg, s, k] = String(stored).split('$');
  if (alg !== 'scrypt' || !s || !k) return false;
  const want = Buffer.from(k, 'base64url');
  const got = crypto.scryptSync(String(password), Buffer.from(s, 'base64url'), want.length);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
// 用户名不存在时也做一次同样耗时的校验,避免从响应时间猜出“有没有这个用户”
const DUMMY_HASH = hashPassword(crypto.randomBytes(8).toString('hex'));
const burnTime = (password) => { verifyPassword(password, DUMMY_HASH); return false; };

// ---- 会话 -----------------------------------------------------------------
// 令牌 = <用户id>.<过期时间>.<签名>。签名里混入了该用户的密码哈希,
// 所以改密码 / 重置密码后,这个用户所有旧登录立刻失效。
const sign = (payload, pwHash) => crypto.createHmac('sha256', secret).update(`${payload}|${pwHash}`).digest('base64url');

function makeToken(user) {
  const payload = `${user.id}.${Date.now() + SESSION_DAYS * 86400000}`;
  return `${payload}.${sign(payload, user.pw_hash)}`;
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
/** 从请求里取出已登录的用户;getUser(id) 由调用方提供(查数据库)。没登录或已被停用返回 null。 */
function userFromRequest(req, getUser) {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(req.headers.cookie || '');
  if (!m) return null;
  const [uid, exp, sig] = m[1].split('.');
  if (!uid || !exp || !sig || !(Number(exp) > Date.now())) return null;
  const user = getUser(Number(uid));
  if (!user || user.disabled) return null;
  return safeEqual(sig, sign(`${uid}.${exp}`, user.pw_hash)) ? user : null;
}
function cookie(req, value, maxAge) {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
}
const loginCookie = (req, user) => cookie(req, makeToken(user), SESSION_DAYS * 86400);
const logoutCookie = (req) => cookie(req, '', 0);

// ---- 登录失败限流:同一 IP 15 分钟内最多失败 6 次;同一用户名最多 20 次(防分散 IP 的爆破) ---
const WINDOW = 15 * 60 * 1000;
const fails = new Map();
const recent = (key) => {
  const hits = (fails.get(key) || []).filter((t) => Date.now() - t < WINDOW);
  fails.set(key, hits);
  return hits;
};
const loginBlocked = (req, username) =>
  recent('ip:' + clientIp(req)).length >= 6 || recent('user:' + username.toLowerCase()).length >= 20;
function loginFailed(req, username) {
  recent('ip:' + clientIp(req)).push(Date.now());
  recent('user:' + username.toLowerCase()).push(Date.now());
}
function loginOk(req) {
  fails.delete('ip:' + clientIp(req));
}

module.exports = {
  hashPassword, verifyPassword, burnTime, safeEqual,
  userFromRequest, loginCookie, logoutCookie, loginBlocked, loginFailed, loginOk,
};
