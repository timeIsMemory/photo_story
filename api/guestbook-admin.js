#!/usr/bin/env node
// 留言审核小工具(在服务器上运行,和 server.js 放在同一目录;网页后台“留言”页能做同样的事)
// 每个用户的站点各有一本留言簿,所以要先指定用户名:
//   node guestbook-admin.js <用户名> list              列出全部留言(带状态和 id)
//   node guestbook-admin.js <用户名> approve <id|all>  通过某条 / 全部待审核留言
//   node guestbook-admin.js <用户名> delete <id>       删除某条留言
// 数据在 SQLite 数据库 <DATA_DIR>/photo_story.db(DATA_DIR 默认是 ./data)。
// 通过后立即生效,不需要重启 server.js。
const { guestbook, users } = require('./db');

const [name, cmd, arg] = process.argv.slice(2);
const user = name && users.byName(name);

if (!user) {
  console.log('用法: node guestbook-admin.js <用户名> list | approve <id|all> | delete <id>');
  if (name) console.log(`没有这个用户:${name}`);
  process.exitCode = 1;
} else if (cmd === 'list') {
  const list = guestbook.all(user.id);
  if (!list.length) console.log('(还没有留言)');
  for (const m of list) {
    console.log(`[${m.status === 'published' ? '已通过' : '待审核'}] ${m.id}  ${m.createdAt.slice(0, 16).replace('T', ' ')}  ${m.name}: ${m.text.replace(/\n/g, ' ')}`);
  }
} else if (cmd === 'approve' && arg) {
  let n = 0;
  if (arg === 'all') n = guestbook.approveAll(user.id);
  else for (const m of guestbook.find(user.id, arg)) n += guestbook.setStatus(user.id, m.id, 'published');
  console.log(`已通过 ${n} 条`);
} else if (cmd === 'delete' && arg) {
  let n = 0;
  for (const m of guestbook.find(user.id, arg)) n += guestbook.remove(user.id, m.id);
  console.log(`已删除 ${n} 条`);
} else {
  console.log('用法: node guestbook-admin.js <用户名> list | approve <id|all> | delete <id>');
  process.exitCode = 1;
}
