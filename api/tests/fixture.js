// 只在临时目录中运行。不要在这个文件的顶层加载 lib/db/server:加载就会初始化磁盘数据。
const { fork } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

function sandbox() {
  const root = path.resolve(tmpdir());
  const dir = mkdtempSync(path.join(root, 'photo-story-test-'));
  return {
    dir,
    clean() {
      if (path.dirname(dir) !== root || !path.basename(dir).startsWith('photo-story-test-')) {
        throw new Error('拒绝清理非测试目录');
      }
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

// 真正运行生产入口。重启时只保留本用例的 SQLite、密钥和上传目录。
async function startApi(t) {
  const temp = sandbox();
  const admin = { username: 'owner', password: randomUUID() };
  let child;
  let exited;
  let origin;

  async function start() {
    child = fork(path.resolve(__dirname, '../server.js'), [], {
      cwd: temp.dir, execArgv: [], silent: true,
      env: { DATA_DIR: temp.dir, PORT: '0', ADMIN_USERNAME: admin.username, ADMIN_PASSWORD: admin.password },
    });
    child.stdout.resume();
    child.stderr.pipe(process.stderr, { end: false });
    exited = once(child, 'exit');
    const [ready] = await Promise.race([
      once(child, 'message', { signal: AbortSignal.timeout(10000) }),
      exited.then(([code, signal]) => { throw new Error('API 就绪前退出: ' + (signal || code)); }),
    ]);
    if (!Number.isInteger(ready.port) || ready.port <= 0) throw new Error('API 未返回有效端口');
    origin = 'http://127.0.0.1:' + ready.port;
  }

  async function stop() {
    if (!child) return;
    if (child.connected) child.disconnect();
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
    try {
      const [code, signal] = await exited;
      if (code !== 0) throw new Error('API 异常退出: ' + (signal || code));
    } finally {
      clearTimeout(timer);
    }
  }

  t.after(async () => {
    try { await stop(); } finally { temp.clean(); }
  });
  await start();
  return {
    admin,
    get origin() { return origin; },
    async restart() { await stop(); await start(); },
  };
}

module.exports = { sandbox, startApi };
