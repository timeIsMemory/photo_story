#!/usr/bin/env node
// 账号管理命令行(在服务器上运行,和 server.js 放在同一目录;网页后台“用户”页能做大部分同样的事)。
// 最重要的用途:忘记管理员密码时,在服务器上直接重置。
//   node users-cli.js list                         列出全部账号
//   node users-cli.js create <用户名> [admin]      创建账号(密码从环境变量 NEW_PASSWORD 读取,或交互输入)
//   node users-cli.js passwd <用户名>              重置密码(同上)
//   node users-cli.js quota <用户名> <照片张数>    修改照片额度
//   node users-cli.js disable|enable <用户名>      停用 / 启用
//   node users-cli.js delete <用户名>              删除账号及其全部内容和照片文件
// 数据在 <DATA_DIR>/photo_story.db。改完立即生效,不需要重启 server.js。
const readline = require('node:readline');
const { users, countPhotos } = require('./db');
const { dirBytes, userUploadDir } = require('./lib');

const [cmd, name, arg] = process.argv.slice(2);

function usage() {
  console.log('用法: node users-cli.js list | create <用户名> [admin] | passwd <用户名> | quota <用户名> <张数> | disable|enable <用户名> | delete <用户名>');
  process.exitCode = 1;
}
async function askPassword() {
  if (process.env.NEW_PASSWORD) return process.env.NEW_PASSWORD;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const pw = await new Promise((resolve) => rl.question('新密码(至少 8 位,输入时会显示):', resolve));
  rl.close();
  return pw;
}
function need() {
  const u = users.byName(name);
  if (!u) { console.error(`没有这个用户:${name}`); process.exit(1); }
  return u;
}

(async () => {
  try {
    if (cmd === 'list') {
      const list = users.list();
      if (!list.length) console.log('(还没有账号)');
      for (const u of list) {
        const mb = (dirBytes(userUploadDir(u.id)) / 1048576).toFixed(1);
        console.log(`#${u.id}  ${u.username.padEnd(16)} ${u.role.padEnd(5)} 照片 ${u.photoCount}/${u.maxPhotos} (${mb}MB)  ${u.disabled ? '[已停用]' : ''}`);
      }
    } else if (cmd === 'create' && name) {
      const u = users.create({ username: name, password: await askPassword(), role: arg === 'admin' ? 'admin' : 'user' });
      console.log(`已创建 ${u.role === 'admin' ? '管理员' : '用户'}:${u.username},前台地址 /u/${u.username}/`);
    } else if (cmd === 'passwd' && name) {
      users.update(need().id, { password: await askPassword() });
      console.log(`已重置 ${name} 的密码(他所有已登录的设备都会被登出)`);
    } else if (cmd === 'quota' && name && arg) {
      users.update(need().id, { maxPhotos: Number(arg) });
      console.log(`${name} 的照片额度改为 ${Number(arg)} 张(目前已用 ${countPhotos(need().id)} 张)`);
    } else if ((cmd === 'disable' || cmd === 'enable') && name) {
      users.update(need().id, { disabled: cmd === 'disable' });
      console.log(`${name} 已${cmd === 'disable' ? '停用' : '启用'}`);
    } else if (cmd === 'delete' && name) {
      users.remove(need().id);
      console.log(`已删除 ${name} 及其全部内容`);
    } else {
      usage();
    }
  } catch (e) {
    console.error(e.message || e);
    process.exitCode = 1;
  }
})();
