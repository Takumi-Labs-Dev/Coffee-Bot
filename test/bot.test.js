const { makeWorld, text, ids } = require('./fake-discord.js');
const test = require('node:test');
const assert = require('node:assert');
const db = require('../bot/db/index.js');
const { route } = require('../bot/index.js');
const { totalFor } = require('../bot/money.js');
const { definitions } = require('../bot/commands.js');

const world = makeWorld();
const owner = world.addMember('boss', { manager: true });
const seller = world.addMember('mika');
const buyer = world.addMember('juno');
const stranger = world.addMember('rando');
const lobby = world.addChannel('general');

async function act(member, channel, opts) {
  const i = world.interaction(member, channel, opts);
  await route(i);
  return i.log;
}
const find = (name) => [...world.channels.values()].find((c) => c.name === name);
const stock = (shopId, name) => db.getItems(shopId).find((i) => i.name === name).quantity;

let shop, ticket, latte, muffin;

test('slash command definitions are valid', () => assert.ok(definitions.length >= 7));

test('totals add up only within one currency', () => {
  assert.equal(totalFor([{ price: '$2.50', qty: 2 }, { price: '$1', qty: 1 }]), '$6');
  assert.equal(totalFor([{ price: '1,000 robux', qty: 2 }]), '2,000 robux');
  assert.equal(totalFor([{ price: '₱50', qty: 3 }]), '₱150');
  assert.equal(totalFor([{ price: '$5', qty: 1 }, { price: '100 robux', qty: 1 }]), '');
  assert.equal(totalFor([{ price: 'DM me', qty: 1 }]), '');
});

test('/setup creates channels, role, menu and order buttons; running it twice adds nothing', async () => {
  const log = await act(owner, lobby, { command: 'setup', options: { seller: seller.user } });
  assert.match(text(log[0]), /shop is ready/);
  [shop] = db.getGuildShops('g1');
  assert.equal(shop.owner_id, seller.id);
  for (const field of [...db.CHANNEL_FIELDS, 'customer_role_id', 'shop_message_id']) assert.ok(shop[field], field);
  const count = world.channels.size;
  await act(owner, lobby, { command: 'setup', options: { seller: seller.user } });
  assert.equal(world.channels.size, count);
  assert.equal(find('menu').messages_.size, 1);
});

test('members cannot run seller or manager commands', async () => {
  assert.match(text((await act(stranger, lobby, { command: 'setup' }))[0]), /Manage Server/);
  assert.match(text((await act(stranger, lobby, { command: 'post-shop' }))[0]), /don't run a shop/);
  assert.match(text((await act(stranger, lobby, { command: 'dashboard' }))[0]), /sellers and server managers/);
});

test('a ticket is private and limited to one per buyer', async () => {
  db.saveItems(shop.id, [
    { name: 'Drinks', is_category: 1 },
    { name: 'Latte', emoji: '☕', price: '$4', quantity: 5 },
    { name: 'Muffin', emoji: 'not-an-emoji', price: '$3', quantity: 1 },
  ]);
  [, latte, muffin] = db.getItems(shop.id);
  await act(buyer, lobby, { customId: `t:open:purchase:${shop.id}` });
  ticket = find('ticket-juno');
  assert.ok(ticket);
  const allowed = ticket.overwrites.filter((o) => o.allow).map((o) => o.id).sort();
  assert.deepEqual(allowed, ['bot', buyer.id, seller.id].sort());
  assert.match(text((await act(buyer, lobby, { customId: `t:open:purchase:${shop.id}` }))[0]), /already have an open ticket/);
});

test('seller builds with dropdowns, only the buyer can confirm, and only once', async () => {
  let log = await act(stranger, ticket, { customId: `o:new:${shop.id}` });
  assert.match(text(log[0]), /Only the buyer or the seller/);

  log = await act(seller, ticket, { customId: `o:new:${shop.id}` });
  const itemMenu = ids(log[0]).find((x) => x.startsWith('o:item:'));
  const orderId = Number(itemMenu.split(':')[2]);

  await act(seller, ticket, { customId: itemMenu, values: [String(latte.id)] });
  await act(seller, ticket, { customId: `o:qty:${orderId}:0`, values: ['2'] });
  await act(seller, ticket, { customId: itemMenu, values: [String(muffin.id)] });
  assert.equal(db.getOrder(orderId).amount, '$11');

  log = await act(seller, ticket, { customId: `o:send:${orderId}` });
  assert.match(text(log.at(-1)), /Sent/);
  assert.match(text((await act(seller, ticket, { customId: `o:confirm:${orderId}` }))[0]), /buyer needs to confirm/);
  assert.equal(stock(shop.id, 'Latte'), 5);

  const first = world.interaction(buyer, ticket, { customId: `o:confirm:${orderId}` });
  const second = world.interaction(buyer, ticket, { customId: `o:confirm:${orderId}` });
  await Promise.all([route(first), route(second)]);
  assert.match(text(second.log[0]), /already handled/);
  assert.equal(stock(shop.id, 'Latte'), 3);
  assert.equal(stock(shop.id, 'Muffin'), 0);
  assert.equal(db.getPurchases(shop.id).length, 1);
  assert.equal(find('vouches').messages_.size, 1);
  assert.equal(find('sales-log').messages_.size, 1);
  assert.equal(find('stock-news').messages_.size, 1);
  assert.match(find('menu').messages_.first().embeds[0].description, /sold out/);
});

test('buyer-built orders need the seller, support comments and a typed amount', async () => {
  let log = await act(buyer, ticket, { customId: 'submit_vouch' }); // legacy button id still works
  const orderId = Number(ids(log[0]).find((x) => x.startsWith('o:item:')).split(':')[2]);
  await act(buyer, ticket, { customId: `o:item:${orderId}:0`, values: [String(latte.id)] });
  log = await act(buyer, ticket, { customId: `o:details:${orderId}:0` });
  assert.equal(log[0].kind, 'modal');
  await act(buyer, ticket, { customId: `o:modal:${orderId}:0`, fields: { amount: '100 robux', note: 'fast!', qty: '99' } });
  const order = db.getOrder(orderId);
  assert.equal(order.amount, '100 robux');
  assert.equal(order.items[0].qty, 3, 'quantity is capped at stock');

  await act(buyer, ticket, { customId: `o:send:${orderId}` });
  assert.match(text((await act(buyer, ticket, { customId: `o:confirm:${orderId}` }))[0]), /seller needs to confirm/);
  log = await act(seller, ticket, { customId: `o:comment:${orderId}` });
  assert.equal(log[0].kind, 'modal');
  await act(seller, ticket, { customId: `o:cmodal:${orderId}`, fields: { comment: 'great buyer' } });
  assert.equal(stock(shop.id, 'Latte'), 0);
  assert.match(db.getPurchases(shop.id)[0].note, /great buyer/);
});

test('/manual-log uses the same dropdowns and keeps the chosen date', async () => {
  db.saveItems(shop.id, [{ id: latte.id, name: 'Latte', price: '$4', quantity: 10 }]);
  let log = await act(seller, lobby, { command: 'manual-log', options: { buyer: buyer.user, date: '2026-13-45' } });
  assert.match(text(log[0]), /YYYY-MM-DD/);
  log = await act(seller, lobby, { command: 'manual-log', options: { buyer: buyer.user, date: '2026-01-15' } });
  const orderId = Number(ids(log[0]).find((x) => x.startsWith('o:item:')).split(':')[2]);
  await act(seller, lobby, { customId: `o:item:${orderId}:0`, values: [String(latte.id)] });
  await act(seller, lobby, { customId: `o:send:${orderId}` });
  assert.ok(db.getPurchases(shop.id).some((p) => p.type === 'manual' && p.date.startsWith('2026-01-15')));
});

test('more than 25 items are paged', async () => {
  db.saveItems(shop.id, Array.from({ length: 40 }, (_, n) => ({ name: `Item ${n}`, price: '$1', quantity: 100 })));
  const log = await act(seller, ticket, { customId: `o:new:${shop.id}` });
  assert.equal(log[0].components[0].components[0].options.length, 25);
  const orderId = Number(ids(log[0])[0].split(':')[2]);
  const page2 = await act(seller, ticket, { customId: `o:page:${orderId}:1` });
  assert.equal(page2[0].components[0].components[0].options.length, 15);
});

test('saving an unchanged quantity does not undo a sale made meanwhile', () => {
  db.saveItems(shop.id, [{ name: 'Tea', quantity: 8 }]);
  const [tea] = db.getItems(shop.id);
  db.db.prepare('UPDATE items SET quantity = 6 WHERE id = ?').run(tea.id);
  db.saveItems(shop.id, [{ id: tea.id, name: 'Tea', quantity: 8, base_quantity: 8 }]);
  assert.equal(stock(shop.id, 'Tea'), 6);
});

test('one server cannot touch another server\'s shop', async () => {
  const other = makeWorld('g2');
  const intruder = other.addMember('intruder', { manager: true });
  const i = other.interaction(intruder, other.addChannel('x'), { customId: `t:open:purchase:${shop.id}` });
  await route(i);
  assert.match(text(i.log[0]), /shop is gone/);
});

test('only participants close a ticket; a hand-deleted ticket does not lock the buyer out', async () => {
  assert.match(text((await act(stranger, ticket, { customId: `t:close:${shop.id}` }))[0]), /Only the buyer or the seller/);
  world.channels.delete(ticket.id);
  await act(buyer, lobby, { customId: `open_ticket_purchase_${shop.id}` });
  assert.ok(find('ticket-juno'));
});

test('sellers can run their menu from Discord with /item', async () => {
  const run = (sub, options = {}, who = seller) => act(who, lobby, { command: 'item', options: { sub, ...options } });
  db.saveItems(shop.id, []);
  await run('add', { name: 'Mocha', price: '$6', stock: 0 });
  const [mocha] = db.getItems(shop.id);
  const notices = find('stock-news').messages_.size;
  await run('edit', { item: String(mocha.id), stock: 5 });
  assert.deepEqual([stock(shop.id, 'Mocha'), db.getItems(shop.id)[0].price], [5, '$6']);
  await new Promise((r) => setImmediate(r));
  assert.equal(find('stock-news').messages_.size, notices + 1, 'restock is announced');
  assert.match(text((await run('list'))[0]), /Mocha/);
  assert.match(text((await run('remove', { item: String(mocha.id) }, stranger))[0]), /don't run a shop/);
  await run('remove', { item: String(mocha.id) });
  assert.equal(db.getItems(shop.id).length, 0);
});

test('a localhost dashboard link only goes to the person hosting the bot', async () => {
  assert.match(text((await act(seller, lobby, { command: 'dashboard' }))[0]), /only available on the computer/);
  world.client.application.owner = { id: owner.id };
  assert.match(text((await act(owner, lobby, { command: 'dashboard' }))[0]), /http:\/\/localhost:3002\/#login=/);
});
