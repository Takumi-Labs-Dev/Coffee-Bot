const Database = require('better-sqlite3');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DB_PATH, DATA_DIR } = require('../config.js');
const { migrate } = require('./migrate.js');

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
if (migrate(db, DB_PATH, fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'))) {
  console.log(`[db] Upgraded your old database. Backup saved at ${DB_PATH}.v1-backup`);
}

// ─── Shops ────────────────────────────────────────────────────────────────────
const CHANNEL_FIELDS = [
  'shop_channel_id', 'ticket_panel_channel_id', 'ticket_category_id',
  'vouch_channel_id', 'log_channel_id', 'stock_updates_channel_id',
];
const CONFIG_FIELDS = [...CHANNEL_FIELDS, 'customer_role_id'];

const getShop = (id) => db.prepare('SELECT * FROM shops WHERE id = ?').get(id);
const getGuildShops = (guildId) => db.prepare('SELECT * FROM shops WHERE guild_id = ? ORDER BY id').all(guildId);
const getUnplacedShops = () => db.prepare('SELECT * FROM shops WHERE guild_id IS NULL').all();
const getAllShops = () => db.prepare('SELECT * FROM shops').all();

function createShop(guildId, ownerId, name) {
  return getShop(db.prepare('INSERT INTO shops (guild_id, owner_id, name) VALUES (?,?,?)').run(guildId, ownerId, name).lastInsertRowid);
}

function updateShop(shopId, fields) {
  const allowed = [...CONFIG_FIELDS, 'shop_message_id', 'guild_id', 'owner_id', 'name'];
  const entries = Object.entries(fields).filter(([k]) => allowed.includes(k));
  if (!entries.length) return;
  db.prepare(`UPDATE shops SET ${entries.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`)
    .run(...entries.map(([, v]) => v || null), shopId);
}

const deleteShop = (shopId) => db.prepare('DELETE FROM shops WHERE id = ?').run(shopId);

// A channel only ever resolves to a shop in the same server.
function findShopByChannel(guildId, channelId) {
  const where = CHANNEL_FIELDS.map((f) => `${f} = @channelId`).join(' OR ');
  return db.prepare(`SELECT * FROM shops WHERE guild_id = @guildId AND (${where}) LIMIT 1`).get({ guildId, channelId });
}

// ─── Items ────────────────────────────────────────────────────────────────────
const getItems = (shopId) => db.prepare('SELECT * FROM items WHERE shop_id = ? ORDER BY sort_order, id').all(shopId);
const getVisibleItems = (shopId) => getItems(shopId).filter((i) => i.visible);
const getSellableItems = (shopId) => getVisibleItems(shopId).filter((i) => !i.is_category && i.quantity > 0);
const getItem = (shopId, itemId) => db.prepare('SELECT * FROM items WHERE id = ? AND shop_id = ?').get(itemId, shopId);

const clean = (value, max) => String(value ?? '').trim().slice(0, max);
const toCount = (value) => Math.min(1_000_000, Math.max(0, Math.trunc(Number(value)) || 0));

// Replaces a shop's item list. `base_quantity` is the stock the editor was showing: if the
// seller did not change it, a sale that happened in the meantime is not overwritten.
const saveItems = db.transaction((shopId, incoming) => {
  const before = new Map(getItems(shopId).map((i) => [i.id, i]));
  const insert = db.prepare('INSERT INTO items (shop_id, name, emoji, price, quantity, visible, is_category, sort_order) VALUES (?,?,?,?,?,?,?,?)');
  const update = db.prepare('UPDATE items SET name=?, emoji=?, price=?, quantity=?, visible=?, is_category=?, sort_order=? WHERE id=? AND shop_id=?');
  const kept = new Set();
  const restocked = [];

  incoming.forEach((raw, index) => {
    const name = clean(raw.name, 80);
    const isCategory = raw.is_category ? 1 : 0;
    const old = before.get(Number(raw.id));
    let quantity = isCategory ? 0 : toCount(raw.quantity);
    if (old && !isCategory && raw.base_quantity !== undefined && toCount(raw.base_quantity) === quantity) quantity = old.quantity;
    const values = [name, isCategory ? '' : clean(raw.emoji, 64), isCategory ? '' : clean(raw.price, 40), quantity,
      raw.visible === false || raw.visible === 0 ? 0 : 1, isCategory, index];

    if (old) { update.run(...values, old.id, shopId); kept.add(old.id); }
    else insert.run(shopId, ...values);

    if (!isCategory && values[4] && quantity > 0 && (!old || old.quantity === 0)) {
      restocked.push({ name, emoji: values[1], quantity });
    }
  });

  const remove = db.prepare('DELETE FROM items WHERE id = ? AND shop_id = ?');
  for (const id of before.keys()) if (!kept.has(id)) remove.run(id, shopId);
  return restocked;
});

// ─── Tickets ──────────────────────────────────────────────────────────────────
const openTicket = (shopId, discordId, channelId) =>
  db.prepare('INSERT INTO tickets (shop_id, discord_id, channel_id) VALUES (?,?,?)').run(shopId, discordId, channelId);
const getOpenTicket = (shopId, discordId) =>
  db.prepare("SELECT * FROM tickets WHERE shop_id=? AND discord_id=? AND status='open'").get(shopId, discordId);
const getTicketByChannel = (channelId) =>
  db.prepare("SELECT * FROM tickets WHERE channel_id=? AND status='open'").get(channelId);

function closeTicket(channelId) {
  db.prepare("UPDATE tickets SET status='closed' WHERE channel_id=?").run(channelId);
  db.prepare("UPDATE orders SET status='cancelled' WHERE channel_id=? AND status IN ('draft','pending') AND side != 'manual'").run(channelId);
}

// ─── Orders ───────────────────────────────────────────────────────────────────
function parseOrder(row) {
  return row && { ...row, items: JSON.parse(row.items_json) };
}
const getOrder = (id) => parseOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(id));

function createOrder({ shopId, channelId, buyerId, buyerTag, creatorId, side, saleDate = null }) {
  db.prepare("UPDATE orders SET status='cancelled' WHERE channel_id=? AND creator_id=? AND status='draft'").run(channelId, creatorId);
  const id = db.prepare('INSERT INTO orders (shop_id, channel_id, buyer_id, buyer_tag, creator_id, side, sale_date) VALUES (?,?,?,?,?,?,?)')
    .run(shopId, channelId, buyerId, buyerTag, creatorId, side, saleDate).lastInsertRowid;
  return getOrder(id);
}

function updateOrder(id, fields) {
  const allowed = ['items_json', 'cursor_item_id', 'amount', 'amount_manual', 'note', 'status'];
  const entries = Object.entries(fields).filter(([k]) => allowed.includes(k));
  db.prepare(`UPDATE orders SET ${entries.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...entries.map(([, v]) => v), id);
  return getOrder(id);
}

function cancelOtherPending(order) {
  db.prepare("UPDATE orders SET status='cancelled' WHERE channel_id=? AND id != ? AND status='pending' AND side != 'manual'")
    .run(order.channel_id, order.id);
}

class SaleError extends Error {}

// Atomic: an order can only be completed once, and never beyond the stock on hand.
const completeOrder = db.transaction((orderId, expectedStatus) => {
  const order = getOrder(orderId);
  if (!order || order.status !== expectedStatus) throw new SaleError('That order was already handled or replaced.');
  if (!order.items.length) throw new SaleError('The order has no items.');

  const lines = order.items.map(({ id, qty }) => {
    const item = getItem(order.shop_id, id);
    if (!item) throw new SaleError('An item in this order no longer exists. Build a new order.');
    if (item.quantity < qty) throw new SaleError(`Only ${item.quantity} × ${item.name} left in stock. Build a new order.`);
    return { id: item.id, name: item.name, emoji: item.emoji, qty, left: item.quantity - qty };
  });
  for (const line of lines) db.prepare('UPDATE items SET quantity = ? WHERE id = ?').run(line.left, line.id);

  const type = order.side === 'manual' ? 'manual' : 'auto';
  db.prepare(`INSERT INTO purchases (shop_id, discord_id, discord_tag, items_json, amount, note, type, ticket_id, date)
              VALUES (?,?,?,?,?,?,?,?, COALESCE(?, datetime('now')))`)
    .run(order.shop_id, order.buyer_id, order.buyer_tag,
      JSON.stringify(lines.map(({ id, name, qty }) => ({ id, name, qty }))), order.amount, order.note, type,
      type === 'auto' ? order.channel_id : null, order.sale_date);
  db.prepare("UPDATE orders SET status='done' WHERE id=?").run(orderId);
  return { order, lines, type };
});

// ─── Purchases ────────────────────────────────────────────────────────────────
const getPurchases = (shopId) => db.prepare('SELECT * FROM purchases WHERE shop_id = ? ORDER BY date DESC, id DESC').all(shopId);
const getStats = (shopId) => db.prepare('SELECT COUNT(*) AS total_sales, COUNT(DISTINCT discord_id) AS unique_buyers FROM purchases WHERE shop_id = ?').get(shopId);
const deletePurchase = (shopId, id) => db.prepare('DELETE FROM purchases WHERE id = ? AND shop_id = ?').run(id, shopId);

// ─── Dashboard sign-in links ──────────────────────────────────────────────────
const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');

function createLoginToken(userId, guildId, ttlMs = 10 * 60 * 1000) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM login_tokens WHERE expires_at < ? OR (user_id = ? AND guild_id = ?)').run(Date.now(), userId, guildId);
  db.prepare('INSERT INTO login_tokens VALUES (?,?,?,?)').run(hash(token), userId, guildId, Date.now() + ttlMs);
  return token;
}

function consumeLoginToken(token) {
  const row = db.prepare('DELETE FROM login_tokens WHERE token_hash = ? RETURNING *').get(hash(String(token)));
  return row && row.expires_at >= Date.now() ? row : null;
}

module.exports = {
  db, CHANNEL_FIELDS, CONFIG_FIELDS, SaleError,
  getShop, getGuildShops, getUnplacedShops, getAllShops, createShop, updateShop, deleteShop, findShopByChannel,
  getItems, getVisibleItems, getSellableItems, getItem, saveItems,
  openTicket, getOpenTicket, getTicketByChannel, closeTicket,
  getOrder, createOrder, updateOrder, cancelOtherPending, completeOrder,
  getPurchases, getStats, deletePurchase,
  createLoginToken, consumeLoginToken,
};
