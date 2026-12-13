// Upgrades a v1 (Ebisu) database in place. A full backup copy is written first,
// and the old tables are kept under a legacy_ prefix.
const fs = require('fs');

const hasTable = (db, name) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);

function migrate(db, dbPath, schema) {
  if (!hasTable(db, 'users') || !hasTable(db, 'seller_config')) {
    db.exec(schema);
    return false;
  }

  const backup = `${dbPath}.v1-backup`;
  if (!fs.existsSync(backup)) db.prepare('VACUUM INTO ?').run(backup);

  db.pragma('foreign_keys = OFF');
  db.transaction(() => {
    const old = ['users', 'seller_config', 'items', 'tickets', 'purchases'];
    for (const t of old) if (hasTable(db, t)) db.exec(`ALTER TABLE ${t} RENAME TO legacy_${t}`);
    // Index names stay attached to renamed tables, so free them for the new schema.
    for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%'").all()) {
      db.exec(`DROP INDEX ${name}`);
    }
    db.exec('DROP TABLE IF EXISTS sessions');
    db.exec(schema);

    const rows = (t) => (hasTable(db, t) ? db.prepare(`SELECT * FROM ${t}`).all() : []);
    const items = rows('legacy_items');
    const tickets = rows('legacy_tickets');
    const purchases = rows('legacy_purchases');
    const configs = new Map(rows('legacy_seller_config').map((c) => [c.seller_id, c]));
    const guildId = process.env.GUILD_ID || null;
    const kept = new Set();

    const addShop = db.prepare(`INSERT INTO shops (id, guild_id, name, shop_channel_id, shop_message_id,
      ticket_panel_channel_id, ticket_category_id, vouch_channel_id, log_channel_id, stock_updates_channel_id,
      customer_role_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const user of rows('legacy_users')) {
      const c = configs.get(user.id) || {};
      const used = [items, tickets, purchases].some((list) => list.some((r) => r.seller_id === user.id))
        || Object.entries(c).some(([k, v]) => k.endsWith('_id') && k !== 'seller_id' && v);
      if (!used) continue; // e.g. an admin login that never ran a shop
      kept.add(user.id);
      addShop.run(user.id, guildId, user.username, c.shop_channel_id || null, c.shop_message_id || null,
        c.ticket_panel_channel_id || null, c.ticket_category_id || null, c.vouch_channel_id || null,
        c.log_channel_id || null, c.stock_updates_channel_id || null, c.customer_role_id || null, user.created_at);
    }

    const addItem = db.prepare(`INSERT INTO items (id, shop_id, name, emoji, price, quantity, visible, is_category, sort_order)
      VALUES (?,?,?,?,?,?,?,?,?)`);
    for (const i of items.filter((r) => kept.has(r.seller_id))) {
      addItem.run(i.id, i.seller_id, i.name, i.emoji || '', i.price || '', i.quantity || 0, i.visible ?? 1,
        i.is_category || 0, i.sort_order || 0);
    }
    const addTicket = db.prepare('INSERT INTO tickets (id, shop_id, discord_id, channel_id, status, created_at) VALUES (?,?,?,?,?,?)');
    for (const t of tickets.filter((r) => kept.has(r.seller_id))) {
      addTicket.run(t.id, t.seller_id, t.discord_id, t.channel_id, t.status, t.created_at);
    }
    const addPurchase = db.prepare(`INSERT INTO purchases (id, shop_id, discord_id, discord_tag, items_json, amount, type, ticket_id, date)
      VALUES (?,?,?,?,?,?,?,?,?)`);
    for (const p of purchases.filter((r) => kept.has(r.seller_id))) {
      addPurchase.run(p.id, p.seller_id, p.discord_id, p.discord_tag, p.items_json, p.amount, p.type, p.ticket_id, p.date);
    }
  })();
  db.pragma('foreign_keys = ON');
  return true;
}

module.exports = { migrate };
