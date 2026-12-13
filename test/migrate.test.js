const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

test('an old Ebisu database is upgraded without losing data', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'coffee-mig-')), 'old.sqlite');
  const old = new Database(file);
  old.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, password_hash TEXT, role TEXT, created_at TEXT);
    CREATE TABLE seller_config (id INTEGER PRIMARY KEY, seller_id INTEGER REFERENCES users(id), shop_channel_id TEXT,
      ticket_category_id TEXT, vouch_channel_id TEXT, log_channel_id TEXT, stock_updates_channel_id TEXT,
      customer_role_id TEXT, shop_message_id TEXT, ticket_panel_channel_id TEXT);
    CREATE TABLE items (id INTEGER PRIMARY KEY, seller_id INTEGER REFERENCES users(id), name TEXT, emoji TEXT,
      quantity INTEGER, visible INTEGER, price TEXT, is_category INTEGER, sort_order INTEGER);
    CREATE TABLE tickets (id INTEGER PRIMARY KEY, seller_id INTEGER, discord_id TEXT, channel_id TEXT, status TEXT, created_at TEXT);
    CREATE TABLE purchases (id INTEGER PRIMARY KEY, seller_id INTEGER, discord_id TEXT, discord_tag TEXT, items_json TEXT,
      amount TEXT, type TEXT, ticket_id TEXT, date TEXT);
    CREATE INDEX idx_items_seller ON items(seller_id);
    INSERT INTO users VALUES (1,'admin','x','admin','2026-01-01'), (2,'bob','x','seller','2026-01-02');
    INSERT INTO seller_config (seller_id) VALUES (1);
    INSERT INTO seller_config (seller_id, shop_channel_id) VALUES (2, '555');
    INSERT INTO items VALUES (7,2,'Fritz','',3,1,'$2',0,0);
    INSERT INTO purchases VALUES (1,2,'42','a#1','[{"name":"Fritz","qty":1}]','$2','auto',NULL,'2026-02-01 10:00:00');
  `);
  old.close();

  process.env.DB_PATH = file;
  const db = require('../bot/db/index.js');
  const shops = db.getAllShops();
  assert.deepEqual(shops.map((s) => [s.id, s.name, s.shop_channel_id]), [[2, 'bob', '555']]);
  assert.equal(db.getItems(2)[0].name, 'Fritz');
  assert.equal(db.getPurchases(2).length, 1);
  assert.ok(fs.existsSync(`${file}.v1-backup`));
});
