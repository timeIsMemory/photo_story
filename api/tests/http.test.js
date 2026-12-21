const test = require('node:test');
const assert = require('node:assert/strict');
const { startApi } = require('./fixture');

// 每个客户端独立持有自己的 Cookie,重启后自动使用新的端口。
function client(api) {
  let cookie;
  return async (method, url, body, expected = 200) => {
    const headers = { 'Content-Type': 'application/json', 'X-Admin': '1' };
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(api.origin + url, {
      method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(5000),
    });
    const data = await res.json();
    assert.equal(res.status, expected, method + ' ' + url + ': ' + res.status + ' ' + (data.error ?? ''));
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return data;
  };
}

test('时光轴整份保存:超限、无效日期或损坏的条目必须拒绝,重启后原稿仍在', async (t) => {
  const api = await startApi(t);
  const owner = client(api);
  await owner('POST', '/api/admin/login', api.admin);
  const url = '/api/admin/content/timeline';
  const draft = { id: 'first', date: '2024-02-29', title: '原稿', photos: [] };
  const { value } = await owner('PUT', url, [draft]);
  assert.equal(value[0].title, '原稿');
  const photos = Array.from({ length: 201 }, (_, i) => 'img-' + i);
  const error = await owner('PUT', url, [{ ...draft, title: '不应保存', photos }], 400);
  assert.match(error.error, /200/);
  await owner('PUT', url, [{ ...draft, date: '2025-02-29' }], 400);
  await owner('PUT', url, [null], 400);
  await api.restart();
  assert.deepEqual((await owner('GET', '/api/admin/content')).timeline, value);
  assert.deepEqual((await client(api)('GET', '/api/u/owner/content')).timeline, value);
});

test('分站留言:待审不可见,仅本站能审核,撤回与全站开关生效', async (t) => {
  const api = await startApi(t);
  const owner = client(api);
  const author = client(api);
  const visitor = client(api);
  const account = { username: 'writer', password: api.admin.password };
  await visitor('GET', '/api/admin/content', undefined, 401);
  await owner('POST', '/api/admin/login', api.admin);
  const { user } = await owner('POST', '/api/admin/users', account, 201);
  await author('POST', '/api/admin/login', account);
  await author('PUT', '/api/admin/settings', { guestbook: false }, 403);
  const board = '/api/u/writer/guestbook';
  const inbox = '/api/admin/guestbook';
  const message = { name: '读者', text: '春天再见' };
  assert.deepEqual(await visitor('POST', board, message, 201), { status: 'pending' });
  await visitor('POST', board, message, 429);
  assert.deepEqual((await visitor('GET', board)).messages, []);
  assert.deepEqual((await owner('GET', inbox)).messages, []);
  const { messages } = await author('GET', inbox);
  assert.equal(messages.length, 1);
  const { id, status, createdAt } = messages[0];
  assert.equal(status, 'pending');
  const review = inbox + '/' + id;
  await owner('POST', review, { action: 'approve' }, 404);
  await author('POST', review, { action: 'approve' });
  assert.deepEqual((await visitor('GET', board)).messages, [{ id, ...message, createdAt }]);
  assert.deepEqual((await visitor('GET', '/api/u/owner/guestbook')).messages, []);
  await author('POST', review, { action: 'unpublish' });
  assert.deepEqual((await visitor('GET', board)).messages, []);
  await owner('PUT', '/api/admin/settings', { guestbook: false });
  assert.equal((await visitor('GET', '/api/site')).guestbook, false);
  await visitor('GET', board, undefined, 404);
  await visitor('POST', board, message, 404);
  await owner('PATCH', '/api/admin/users/' + user.id, { disabled: true });
  await author('GET', '/api/admin/me', undefined, 401);
  await visitor('GET', '/api/u/writer/content', undefined, 404);
});
