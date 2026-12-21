// SQLite 数据库(Node 内置的 node:sqlite,不需要 npm install)
// 文件:<DATA_DIR>/photo_story.db。照片的二进制文件放在 <DATA_DIR>/uploads/<用户id>/,库里只存元数据。
//
// 多用户:每一行内容都带 user_id,每个用户只能读写自己的数据。
// 表结构(外键开启:删除用户 → 他的全部内容级联清理;删除照片 → 引用它的时光轴/相册条目也一并清理):
//   users · profile · photos · timeline + timeline_photos · albums + album_photos
//   places · wishes · milestones · guestbook · saved(记录哪些内容在后台保存过)
//
// 从单用户旧库(没有 users 表)启动时会自动迁移:原有数据全部归到第一个用户(管理员)名下,
// 照片文件从 uploads/ 移到 uploads/<id>/。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { DATA_DIR, UPLOAD_DIR, userUploadDir } = require('./lib');
const { hashPassword } = require('./auth');

const DB_FILE = path.join(DATA_DIR, 'photo_story.db');
const db = new DatabaseSync(DB_FILE);

const DEFAULT_MAX_PHOTOS = Number(process.env.DEFAULT_MAX_PHOTOS) || 500;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pw_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  max_photos INTEGER NOT NULL DEFAULT ${DEFAULT_MAX_PHOTOS},
  listed INTEGER NOT NULL DEFAULT 1,
  disabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE TABLE IF NOT EXISTS profile (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, name_zh TEXT NOT NULL, tagline TEXT NOT NULL, tagline_zh TEXT NOT NULL,
  site_title TEXT NOT NULL, owner TEXT NOT NULL, start_date TEXT NOT NULL, start_label TEXT NOT NULL, about TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS photos (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, taken_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS timeline (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, date TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL,
  location TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]', pos INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS timeline_photos (
  user_id INTEGER NOT NULL, entry_id TEXT NOT NULL, photo_id TEXT NOT NULL, pos INTEGER NOT NULL,
  PRIMARY KEY (user_id, entry_id, pos),
  FOREIGN KEY (user_id, entry_id) REFERENCES timeline(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, photo_id) REFERENCES photos(user_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS albums (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, title TEXT NOT NULL, descr TEXT NOT NULL, cover TEXT NOT NULL, pos INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS album_photos (
  user_id INTEGER NOT NULL, album_id TEXT NOT NULL, photo_id TEXT NOT NULL,
  caption TEXT NOT NULL, date TEXT NOT NULL, pos INTEGER NOT NULL,
  PRIMARY KEY (user_id, album_id, pos),
  FOREIGN KEY (user_id, album_id) REFERENCES albums(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, photo_id) REFERENCES photos(user_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS places (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL,
  date TEXT NOT NULL, note TEXT NOT NULL, timeline_id TEXT, pos INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS wishes (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, title TEXT NOT NULL, category TEXT NOT NULL, done INTEGER NOT NULL,
  done_date TEXT, note TEXT NOT NULL, pos INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS milestones (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, title TEXT NOT NULL, date TEXT NOT NULL, repeat TEXT NOT NULL, pos INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS guestbook (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'published')), client TEXT
);
CREATE INDEX IF NOT EXISTS guestbook_user_status ON guestbook (user_id, status, created_at);
-- 全站设置(键值对):留言板开关、ICP 备案号、公安备案号
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- 访问统计:每个站点每天一行(浏览次数 + 去重访客数)。visitor_seen 只用来当天去重,存的是加盐哈希,隔天就清掉
CREATE TABLE IF NOT EXISTS visits (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, visitors INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
CREATE TABLE IF NOT EXISTS visitor_seen (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL, hash TEXT NOT NULL,
  PRIMARY KEY (user_id, day, hash)
);
CREATE TABLE IF NOT EXISTS saved (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL, PRIMARY KEY (user_id, key)
);
`;

const all = (sql, ...args) => db.prepare(sql).all(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);

/** 事务:成功提交,抛错回滚。可以嵌套(里层直接并入外层事务)。 */
let txDepth = 0;
function tx(fn) {
  if (txDepth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  txDepth++;
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    txDepth--;
  }
}

// ---- 启动:建表 / 从旧版单用户库迁移 ------------------------------------------
const V1_TABLES = ['profile', 'photos', 'timeline', 'timeline_photos', 'albums', 'album_photos', 'places', 'wishes', 'milestones', 'guestbook', 'saved'];

function migrateFromV1() {
  const ownerName = (process.env.ADMIN_USERNAME || 'me').trim().toLowerCase();
  let password = process.env.ADMIN_PASSWORD;
  if (!password) {
    password = crypto.randomBytes(9).toString('base64url');
    console.warn(`!! 旧数据已归到管理员「${ownerName}」名下,但没有设置 ADMIN_PASSWORD,临时密码是:${password}(请尽快登录后修改)`);
  }
  for (const t of V1_TABLES) db.exec(`ALTER TABLE ${t} RENAME TO ${t}_v1`);
  db.exec('DROP INDEX IF EXISTS guestbook_status');
  db.exec(SCHEMA);
  run("INSERT INTO users (id, username, pw_hash, role, max_photos) VALUES (1, ?, ?, 'admin', 100000)", ownerName, hashPassword(password));
  const copy = [
    'INSERT INTO profile SELECT 1, name, name_zh, tagline, tagline_zh, site_title, owner, start_date, start_label, about FROM profile_v1',
    'INSERT INTO photos SELECT 1, id, w, h, taken_at, created_at FROM photos_v1',
    'INSERT INTO timeline SELECT 1, id, date, title, text, location, tags, pos FROM timeline_v1',
    'INSERT INTO timeline_photos SELECT 1, entry_id, photo_id, pos FROM timeline_photos_v1',
    'INSERT INTO albums SELECT 1, id, title, descr, cover, pos FROM albums_v1',
    'INSERT INTO album_photos SELECT 1, album_id, photo_id, caption, date, pos FROM album_photos_v1',
    'INSERT INTO places SELECT 1, id, name, lat, lng, date, note, timeline_id, pos FROM places_v1',
    'INSERT INTO wishes SELECT 1, id, title, category, done, done_date, note, pos FROM wishes_v1',
    'INSERT INTO milestones SELECT 1, id, title, date, repeat, pos FROM milestones_v1',
    'INSERT INTO guestbook SELECT id, 1, name, text, created_at, status, client FROM guestbook_v1',
    'INSERT INTO saved SELECT 1, key FROM saved_v1',
  ];
  for (const sql of copy) db.exec(sql);
  for (const t of V1_TABLES) db.exec(`DROP TABLE ${t}_v1`);
  console.log(`已把单用户旧数据迁移到多用户结构,所有者:${ownerName}`);
}

db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;');
{
  const tables = new Set(all("SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => r.name));
  const legacy = tables.has('photos') && !tables.has('users');
  db.exec('PRAGMA foreign_keys = OFF'); // 迁移期间要改表名,先关外键;结束后再打开
  if (legacy) tx(migrateFromV1);
  else db.exec(SCHEMA);
  db.exec('PRAGMA foreign_keys = ON');
}

// 旧版把照片都放在 uploads/ 根目录,现在按用户分子目录;迁移时全部归第一个用户(幂等:没有残留就什么也不做)
function moveLegacyUploads() {
  const first = all('SELECT id FROM users ORDER BY id LIMIT 1')[0];
  if (!first) return;
  const loose = fs.readdirSync(UPLOAD_DIR).filter((f) => /\.webp$/.test(f) && fs.statSync(path.join(UPLOAD_DIR, f)).isFile());
  if (!loose.length) return;
  const dir = userUploadDir(first.id);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of loose) fs.renameSync(path.join(UPLOAD_DIR, f), path.join(dir, f));
  console.log(`已把 ${loose.length} 个旧照片文件移到 uploads/${first.id}/`);
}
moveLegacyUploads();

// ---- 用户 -----------------------------------------------------------------
const USERNAME_RE = /^[a-z0-9][a-z0-9_-]{1,23}$/;
const normName = (v) => String(v ?? '').trim().toLowerCase();
const MIN_PASSWORD = 8;

function defaultProfile(username) {
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  return {
    name: username, nameZh: '', tagline: 'Small days, kept.', taglineZh: '把生活里细小的光，一帧一帧留下来。',
    siteTitle: `${username} · 生活点滴`, owner: username, startDate: `${today}T00:00:00+08:00`, startLabel: '来到这个世界', about: '',
  };
}

const publicUser = (u) => u && ({
  id: u.id, username: u.username, role: u.role, maxPhotos: u.max_photos,
  listed: Boolean(u.listed), disabled: Boolean(u.disabled), createdAt: u.created_at,
});

const users = {
  count: () => all('SELECT COUNT(*) AS n FROM users')[0].n,
  /** 带密码哈希的完整行,只给认证用 */
  byId: (id) => all('SELECT * FROM users WHERE id = ?', id)[0],
  byName: (name) => all('SELECT * FROM users WHERE username = ?', normName(name))[0],
  publicUser,
  /** 管理员的用户列表:每个用户的照片数 */
  list: () => all(`SELECT u.*, (SELECT COUNT(*) FROM photos p WHERE p.user_id = u.id) AS photo_count,
                          (SELECT COUNT(*) FROM guestbook g WHERE g.user_id = u.id AND g.status = 'pending') AS pending
                   FROM users u ORDER BY u.id`)
    .map((u) => ({ ...publicUser(u), photoCount: u.photo_count, pending: u.pending })),
  validateName(name) {
    const n = normName(name);
    if (!USERNAME_RE.test(n)) throw Object.assign(new Error('用户名只能用小写字母、数字、下划线、短横线,2~24 位,且以字母或数字开头'), { status: 400 });
    return n;
  },
  validatePassword(pw) {
    if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) throw Object.assign(new Error(`密码至少 ${MIN_PASSWORD} 位`), { status: 400 });
    if (pw.length > 200) throw Object.assign(new Error('密码太长了'), { status: 400 });
    return pw;
  },
  create({ username, password, role = 'user', maxPhotos = DEFAULT_MAX_PHOTOS }) {
    const name = users.validateName(username);
    users.validatePassword(password);
    if (users.byName(name)) throw Object.assign(new Error('这个用户名已经被占用'), { status: 409 });
    return tx(() => {
      const info = run('INSERT INTO users (username, pw_hash, role, max_photos) VALUES (?, ?, ?, ?)',
        name, hashPassword(password), role === 'admin' ? 'admin' : 'user', Math.max(0, Math.round(maxPhotos)));
      const id = Number(info.lastInsertRowid);
      writeContent(id, 'profile', defaultProfile(name));
      return publicUser(users.byId(id));
    });
  },
  /** patch 可含:username / password / maxPhotos / listed / disabled / role */
  update(id, patch) {
    const u = users.byId(id);
    if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
    tx(() => {
      if (patch.username !== undefined) {
        const name = users.validateName(patch.username);
        const other = users.byName(name);
        if (other && other.id !== id) throw Object.assign(new Error('这个用户名已经被占用'), { status: 409 });
        run('UPDATE users SET username = ? WHERE id = ?', name, id);
      }
      if (patch.password !== undefined) {
        users.validatePassword(patch.password);
        run('UPDATE users SET pw_hash = ? WHERE id = ?', hashPassword(patch.password), id);
      }
      if (patch.maxPhotos !== undefined) {
        const n = Number(patch.maxPhotos);
        if (!Number.isFinite(n) || n < 0 || n > 1e6) throw Object.assign(new Error('照片额度无效'), { status: 400 });
        run('UPDATE users SET max_photos = ? WHERE id = ?', Math.round(n), id);
      }
      if (patch.listed !== undefined) run('UPDATE users SET listed = ? WHERE id = ?', patch.listed ? 1 : 0, id);
      if (patch.disabled !== undefined) run('UPDATE users SET disabled = ? WHERE id = ?', patch.disabled ? 1 : 0, id);
      if (patch.role !== undefined) run('UPDATE users SET role = ? WHERE id = ?', patch.role === 'admin' ? 'admin' : 'user', id);
    });
    return publicUser(users.byId(id));
  },
  adminCount: () => all("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled = 0")[0].n,
  /** 删除用户:数据库里他的全部内容由外键级联清理;照片文件由调用方删除 */
  remove(id) {
    run('DELETE FROM users WHERE id = ?', id);
    fs.rmSync(userUploadDir(id), { recursive: true, force: true });
  },
};

// ---- 内容集合:读成前台要的 JSON 形状;写 = 整体替换(在一个事务里) -------------
const readers = {
  profile(uid) {
    const r = all('SELECT * FROM profile WHERE user_id = ?', uid)[0];
    if (!r) return undefined;
    return {
      name: r.name, nameZh: r.name_zh, tagline: r.tagline, taglineZh: r.tagline_zh, siteTitle: r.site_title,
      owner: r.owner, startDate: r.start_date, startLabel: r.start_label, about: r.about,
    };
  },
  timeline(uid) {
    const byEntry = new Map();
    for (const p of all('SELECT entry_id, photo_id FROM timeline_photos WHERE user_id = ? ORDER BY entry_id, pos', uid)) {
      if (!byEntry.has(p.entry_id)) byEntry.set(p.entry_id, []);
      byEntry.get(p.entry_id).push(p.photo_id);
    }
    return all('SELECT * FROM timeline WHERE user_id = ? ORDER BY pos', uid).map((t) => ({
      id: t.id, date: t.date, title: t.title, text: t.text, location: t.location,
      tags: JSON.parse(t.tags), photos: byEntry.get(t.id) ?? [],
    }));
  },
  albums(uid) {
    const byAlbum = new Map();
    for (const p of all('SELECT * FROM album_photos WHERE user_id = ? ORDER BY album_id, pos', uid)) {
      if (!byAlbum.has(p.album_id)) byAlbum.set(p.album_id, []);
      byAlbum.get(p.album_id).push({ src: p.photo_id, caption: p.caption, date: p.date });
    }
    return all('SELECT * FROM albums WHERE user_id = ? ORDER BY pos', uid).map((a) => ({
      id: a.id, title: a.title, desc: a.descr, cover: a.cover, photos: byAlbum.get(a.id) ?? [],
    }));
  },
  places(uid) {
    return all('SELECT * FROM places WHERE user_id = ? ORDER BY pos', uid).map((p) => {
      const o = { id: p.id, name: p.name, lat: p.lat, lng: p.lng, date: p.date, note: p.note };
      if (p.timeline_id) o.timelineId = p.timeline_id;
      return o;
    });
  },
  wishlist(uid) {
    return all('SELECT * FROM wishes WHERE user_id = ? ORDER BY pos', uid).map((w) => {
      const o = { id: w.id, title: w.title, category: w.category, done: Boolean(w.done), note: w.note };
      if (w.done_date) o.doneDate = w.done_date;
      return o;
    });
  },
  milestones(uid) {
    return all('SELECT * FROM milestones WHERE user_id = ? ORDER BY pos', uid).map((m) => ({ id: m.id, title: m.title, date: m.date, repeat: m.repeat }));
  },
};

const knownPhotos = (uid) => new Set(all('SELECT id FROM photos WHERE user_id = ?', uid).map((r) => r.id));

const writers = {
  profile(uid, v) {
    run(`INSERT INTO profile (user_id, name, name_zh, tagline, tagline_zh, site_title, owner, start_date, start_label, about)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET name=excluded.name, name_zh=excluded.name_zh, tagline=excluded.tagline,
           tagline_zh=excluded.tagline_zh, site_title=excluded.site_title, owner=excluded.owner,
           start_date=excluded.start_date, start_label=excluded.start_label, about=excluded.about`,
    uid, v.name, v.nameZh, v.tagline, v.taglineZh, v.siteTitle, v.owner, v.startDate, v.startLabel, v.about);
  },
  timeline(uid, list) {
    const known = knownPhotos(uid);
    run('DELETE FROM timeline WHERE user_id = ?', uid);
    list.forEach((t, i) => {
      run('INSERT INTO timeline (user_id, id, date, title, text, location, tags, pos) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        uid, t.id, t.date, t.title, t.text, t.location, JSON.stringify(t.tags), i);
      [...new Set(t.photos)].filter((p) => known.has(p)).forEach((p, j) =>
        run('INSERT INTO timeline_photos (user_id, entry_id, photo_id, pos) VALUES (?, ?, ?, ?)', uid, t.id, p, j));
    });
  },
  albums(uid, list) {
    const known = knownPhotos(uid);
    run('DELETE FROM albums WHERE user_id = ?', uid);
    list.forEach((a, i) => {
      const photos = a.photos.filter((p) => known.has(p.src));
      const cover = known.has(a.cover) ? a.cover : photos[0]?.src ?? '';
      run('INSERT INTO albums (user_id, id, title, descr, cover, pos) VALUES (?, ?, ?, ?, ?, ?)', uid, a.id, a.title, a.desc, cover, i);
      photos.forEach((p, j) =>
        run('INSERT INTO album_photos (user_id, album_id, photo_id, caption, date, pos) VALUES (?, ?, ?, ?, ?, ?)', uid, a.id, p.src, p.caption, p.date, j));
    });
  },
  places(uid, list) {
    run('DELETE FROM places WHERE user_id = ?', uid);
    list.forEach((p, i) =>
      run('INSERT INTO places (user_id, id, name, lat, lng, date, note, timeline_id, pos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        uid, p.id, p.name, p.lat, p.lng, p.date, p.note, p.timelineId ?? null, i));
  },
  wishlist(uid, list) {
    run('DELETE FROM wishes WHERE user_id = ?', uid);
    list.forEach((w, i) =>
      run('INSERT INTO wishes (user_id, id, title, category, done, done_date, note, pos) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        uid, w.id, w.title, w.category, w.done ? 1 : 0, w.doneDate ?? null, w.note, i));
  },
  milestones(uid, list) {
    run('DELETE FROM milestones WHERE user_id = ?', uid);
    list.forEach((m, i) =>
      run('INSERT INTO milestones (user_id, id, title, date, repeat, pos) VALUES (?, ?, ?, ?, ?, ?)', uid, m.id, m.title, m.date, m.repeat, i));
  },
};

/**
 * 读取某个用户的内容:只返回在后台保存过的字段(没保存过的前台用内置默认值)。
 * publicView = true(前台访客):照片清单只给“时光轴/相册里用到的”,没发布的照片不会被列出来。
 */
function readContent(uid, { publicView = false } = {}) {
  const out = {};
  for (const { key } of all('SELECT key FROM saved WHERE user_id = ?', uid)) if (readers[key]) out[key] = readers[key](uid);
  out.photos = listPhotos(uid, publicView);
  return out;
}
function writeContent(uid, key, value) {
  tx(() => {
    writers[key](uid, value);
    run('INSERT OR IGNORE INTO saved (user_id, key) VALUES (?, ?)', uid, key);
  });
}

// ---- 照片 ---------------------------------------------------------------
function listPhotos(uid, onlyUsed = false) {
  const rows = onlyUsed
    ? all(`SELECT * FROM photos p WHERE p.user_id = ? AND (
             EXISTS (SELECT 1 FROM timeline_photos t WHERE t.user_id = p.user_id AND t.photo_id = p.id) OR
             EXISTS (SELECT 1 FROM album_photos a WHERE a.user_id = p.user_id AND a.photo_id = p.id))`, uid)
    : all('SELECT * FROM photos WHERE user_id = ?', uid);
  const out = {};
  for (const p of rows) {
    out[p.id] = { w: p.w, h: p.h, up: true, uploadedAt: p.created_at };
    if (p.taken_at) out[p.id].takenAt = p.taken_at;
  }
  return out;
}
const countPhotos = (uid) => all('SELECT COUNT(*) AS n FROM photos WHERE user_id = ?', uid)[0].n;
const hasPhoto = (uid, id) => all('SELECT 1 FROM photos WHERE user_id = ? AND id = ?', uid, id).length > 0;
function addPhoto(uid, id, w, h, takenAt) {
  run(`INSERT INTO photos (user_id, id, w, h, taken_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET w=excluded.w, h=excluded.h, taken_at=excluded.taken_at`,
  uid, id, w, h, takenAt ?? null);
  return { w, h, up: true, uploadedAt: all('SELECT created_at FROM photos WHERE user_id = ? AND id = ?', uid, id)[0].created_at, ...(takenAt ? { takenAt } : {}) };
}
function deletePhoto(uid, id) {
  tx(() => {
    run('DELETE FROM photos WHERE user_id = ? AND id = ?', uid, id); // 外键级联:时光轴/相册里对它的引用一并删除
    run(`UPDATE albums SET cover = COALESCE((SELECT photo_id FROM album_photos WHERE user_id = albums.user_id AND album_id = albums.id ORDER BY pos LIMIT 1), '')
         WHERE user_id = ? AND cover = ?`, uid, id);
  });
}

// ---- 留言(每个用户的站点各有一本) ------------------------------------------
const guestbook = {
  published: (uid, limit = 100) =>
    all("SELECT id, name, text, created_at AS createdAt FROM guestbook WHERE user_id = ? AND status = 'published' ORDER BY created_at DESC LIMIT ?", uid, limit),
  all: (uid) => all('SELECT id, name, text, created_at AS createdAt, status FROM guestbook WHERE user_id = ? ORDER BY created_at DESC', uid),
  pendingCount: (uid) => all("SELECT COUNT(*) AS n FROM guestbook WHERE user_id = ? AND status = 'pending'", uid)[0].n,
  add: (uid, m) => run('INSERT INTO guestbook (id, user_id, name, text, created_at, status, client) VALUES (?, ?, ?, ?, ?, ?, ?)', m.id, uid, m.name, m.text, m.createdAt, m.status, m.client),
  /** 按完整 id 或前缀查找(命令行工具用前缀) */
  find: (uid, idOrPrefix) => all("SELECT id, status FROM guestbook WHERE user_id = ? AND (id = ? OR id LIKE ? || '%')", uid, idOrPrefix, idOrPrefix),
  setStatus: (uid, id, status) => run('UPDATE guestbook SET status = ? WHERE user_id = ? AND id = ?', status, uid, id).changes,
  approveAll: (uid) => run("UPDATE guestbook SET status = 'published' WHERE user_id = ? AND status = 'pending'", uid).changes,
  remove: (uid, id) => run('DELETE FROM guestbook WHERE user_id = ? AND id = ?', uid, id).changes,
};


// ---- 首个管理员:数据库里还没有任何用户时,用环境变量创建 -----------------------------
if (users.count() === 0) {
  const name = (process.env.ADMIN_USERNAME || 'me').trim().toLowerCase();
  const pw = process.env.ADMIN_PASSWORD || '';
  if (pw.length >= MIN_PASSWORD) {
    users.create({ username: name, password: pw, role: 'admin', maxPhotos: 100000 });
    console.log(`已创建管理员账号:${name}`);
  } else {
    console.warn('还没有任何用户:请设置 ADMIN_PASSWORD(至少 8 位)后重启,或运行 node users-cli.js create <用户名> admin');
  }
}

// ---- 全站设置 -----------------------------------------------------------------
const SETTING_DEFAULTS = { guestbook: '1', icp: '', police: '' };
const settings = {
  /** 公开给前台的设置 */
  read() {
    const v = { ...SETTING_DEFAULTS };
    for (const r of all('SELECT key, value FROM settings')) if (r.key in v) v[r.key] = r.value;
    return { guestbook: v.guestbook === '1', icp: v.icp, police: v.police };
  },
  write(patch) {
    tx(() => {
      for (const [k, val] of Object.entries(patch)) {
        if (!(k in SETTING_DEFAULTS)) continue;
        run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, String(val));
      }
    });
    return settings.read();
  },
};

// ---- 访问统计(日期按北京时间) ------------------------------------------------
const dayOf = (ms = Date.now()) => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);
let lastPrune = '';
const visits = {
  /** 记一次访问;hash 是访客的加盐哈希,当天内同一个人只算一个访客 */
  record(uid, hash) {
    const day = dayOf();
    tx(() => {
      const fresh = run('INSERT OR IGNORE INTO visitor_seen (user_id, day, hash) VALUES (?, ?, ?)', uid, day, hash).changes;
      run(`INSERT INTO visits (user_id, day, views, visitors) VALUES (?, ?, 1, ?)
           ON CONFLICT(user_id, day) DO UPDATE SET views = views + 1, visitors = visitors + ?`, uid, day, fresh, fresh);
      if (lastPrune !== day) { lastPrune = day; run('DELETE FROM visitor_seen WHERE day < ?', day); }
    });
  },
  /** 最近 n 天的每日数据(含今天,没有数据的日子补 0);uid 为 null 表示所有站点合计 */
  series(uid, n) {
    const since = dayOf(Date.now() - (n - 1) * 86400e3);
    const rows = uid === null
      ? all('SELECT day, SUM(views) AS views, SUM(visitors) AS visitors FROM visits WHERE day >= ? GROUP BY day', since)
      : all('SELECT day, views, visitors FROM visits WHERE user_id = ? AND day >= ?', uid, since);
    const byDay = new Map(rows.map((r) => [r.day, r]));
    return Array.from({ length: n }, (_, i) => {
      const d = dayOf(Date.now() - (n - 1 - i) * 86400e3);
      const r = byDay.get(d);
      return { day: d, views: r?.views ?? 0, visitors: r?.visitors ?? 0 };
    });
  },
  /** 历史累计浏览次数 */
  total: (uid) => (uid === null
    ? all('SELECT COALESCE(SUM(views), 0) AS n FROM visits')[0].n
    : all('SELECT COALESCE(SUM(views), 0) AS n FROM visits WHERE user_id = ?', uid)[0].n),
  /** 每个站点最近 n 天的浏览/访客合计(管理员看板用) */
  byUser: (n) => all(
    `SELECT u.id, u.username, COALESCE(SUM(v.views), 0) AS views, COALESCE(SUM(v.visitors), 0) AS visitors
     FROM users u LEFT JOIN visits v ON v.user_id = u.id AND v.day >= ? GROUP BY u.id ORDER BY views DESC, u.id`,
    dayOf(Date.now() - (n - 1) * 86400e3)),
};

module.exports = {
  db, DB_FILE, tx, users, DEFAULT_MAX_PHOTOS,
  readContent, writeContent, listPhotos, countPhotos, hasPhoto, addPhoto, deletePhoto,
  guestbook, visits, settings,
};
