CREATE TABLE IF NOT EXISTS shops (
  id                        INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id                  TEXT,
  owner_id                  TEXT,
  name                      TEXT NOT NULL,
  shop_channel_id           TEXT,
  shop_message_id           TEXT,
  ticket_panel_channel_id   TEXT,
  ticket_category_id        TEXT,
  vouch_channel_id          TEXT,
  log_channel_id            TEXT,
  stock_updates_channel_id  TEXT,
  customer_role_id          TEXT,
  created_at                TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id     INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  emoji       TEXT NOT NULL DEFAULT '',
  price       TEXT NOT NULL DEFAULT '',
  quantity    INTEGER NOT NULL DEFAULT 0,
  visible     INTEGER NOT NULL DEFAULT 1,
  is_category INTEGER NOT NULL DEFAULT 0,
  sort_order  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tickets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id     INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  discord_id  TEXT NOT NULL,
  channel_id  TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- An order is built with dropdowns (draft), sent for confirmation (pending), then done or cancelled.
CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id        INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  channel_id     TEXT NOT NULL,
  buyer_id       TEXT NOT NULL,
  buyer_tag      TEXT,
  creator_id     TEXT NOT NULL,
  side           TEXT NOT NULL,              -- 'seller' | 'buyer' | 'manual'
  items_json     TEXT NOT NULL DEFAULT '[]', -- [{id, qty}]
  cursor_item_id INTEGER,
  amount         TEXT NOT NULL DEFAULT '',
  amount_manual  INTEGER NOT NULL DEFAULT 0,
  note           TEXT NOT NULL DEFAULT '',
  sale_date      TEXT,
  status         TEXT NOT NULL DEFAULT 'draft',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS purchases (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id      INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  discord_id   TEXT NOT NULL,
  discord_tag  TEXT,
  items_json   TEXT NOT NULL,
  amount       TEXT,
  note         TEXT,
  type         TEXT NOT NULL DEFAULT 'auto',
  ticket_id    TEXT,
  date         TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One-time dashboard sign-in links (only a hash of the token is stored).
CREATE TABLE IF NOT EXISTS login_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  guild_id   TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_shops_guild      ON shops(guild_id);
CREATE INDEX IF NOT EXISTS idx_items_shop       ON items(shop_id);
CREATE INDEX IF NOT EXISTS idx_tickets_channel  ON tickets(channel_id);
CREATE INDEX IF NOT EXISTS idx_tickets_buyer    ON tickets(discord_id, shop_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_channel   ON orders(channel_id, status);
CREATE INDEX IF NOT EXISTS idx_purchases_shop   ON purchases(shop_id);
