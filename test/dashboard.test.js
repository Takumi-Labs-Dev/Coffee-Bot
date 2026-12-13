const { makeWorld } = require('./fake-discord.js');
const test = require('node:test');
const assert = require('node:assert');
const db = require('../bot/db/index.js');
const { createDashboard } = require('../dashboard/server.js');

const world = makeWorld();
const seller = world.addMember('mika');
const rival = world.addMember('rex');
const channel = world.addChannel('menu');
const secret = world.addChannel('staff-only', undefined, { private: true });
const mine = db.createShop('g1', seller.id, 'Mika');
const theirs = db.createShop('g1', rival.id, 'Rex');
const foreign = db.createShop('g2', seller.id, 'Elsewhere');

let server, base, cookie;
test.before(async () => {
  server = createDashboard(world.client).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); setImmediate(() => process.exit()); });

async function call(url, { method = 'GET', body, headers = { 'X-Coffee': '1' }, auth = cookie } = {}) {
  const res = await fetch(base + url, {
    method, headers: { ...headers, ...(auth && { Cookie: auth }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}

test('API needs a session', async () => assert.equal((await call('/api/me')).status, 401));

test('a sign-in link works once', async () => {
  const token = db.createLoginToken(seller.id, 'g1');
  const ok = await call('/auth/link', { method: 'POST', body: { token } });
  assert.equal(ok.status, 200);
  cookie = ok.cookie;
  assert.equal((await call('/auth/link', { method: 'POST', body: { token }, auth: null })).status, 401);
  const expired = db.createLoginToken(rival.id, 'g1', -1);
  assert.equal((await call('/auth/link', { method: 'POST', body: { token: expired }, auth: null })).status, 401);
});

test('a seller only sees their own shop in this server', async () => {
  assert.deepEqual((await call('/api/me')).data.shops.map((s) => s.id), [mine.id]);
  for (const shop of [theirs, foreign]) assert.equal((await call(`/api/shops/${shop.id}`)).status, 404);
});

test('writes need the anti-CSRF header', async () => {
  assert.equal((await call(`/api/shops/${mine.id}/items`, { method: 'PUT', body: { items: [] }, headers: {} })).status, 403);
});

test('items save and validate', async () => {
  assert.equal((await call(`/api/shops/${mine.id}/items`, { method: 'PUT', body: { items: [{ name: '' }] } })).status, 400);
  const res = await call(`/api/shops/${mine.id}/items`, { method: 'PUT', body: { items: [{ name: 'Latte', quantity: 3 }] } });
  assert.equal(res.data.items[0].name, 'Latte');
});

test('settings reject foreign or hidden channels, and sellers cannot change the ping role', async () => {
  const put = (body) => call(`/api/shops/${mine.id}/config`, { method: 'PUT', body });
  assert.equal((await put({ shop_channel_id: '999999' })).status, 400);
  assert.equal((await put({ shop_channel_id: secret.id })).status, 400);
  assert.equal((await put({ ticket_category_id: channel.id })).status, 400);
  assert.equal((await put({ customer_role_id: '5' })).status, 403);
  assert.equal((await put({ shop_channel_id: channel.id })).status, 200);
  assert.equal((await call(`/api/shops/${mine.id}/post/menu`, { method: 'POST' })).status, 200);
  assert.equal(channel.messages_.size, 1);
});

test('sellers cannot delete shops', async () => {
  assert.equal((await call(`/api/shops/${mine.id}`, { method: 'DELETE' })).status, 403);
});
