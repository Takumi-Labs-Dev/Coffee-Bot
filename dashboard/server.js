const express = require('express');
const session = require('express-session');
const path = require('path');
const { ChannelType, PermissionFlagsBits: P } = require('discord.js');
const BetterSqlite3Store = require('better-sqlite3-session-store')(session);
const db = require('../bot/db/index.js');
const { PUBLIC_URL, sessionSecret } = require('../bot/config.js');
const { isManager, manageableShops } = require('../bot/permissions.js');
const { syncMenu, refreshMenu, announceRestock } = require('../bot/shop.js');
const { postPanel } = require('../bot/tickets.js');

const MEMBER_TTL = 30_000;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function createDashboard(client, { inviteUrl = () => null } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' https://cdn.discordapp.com data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    // A custom header cannot be sent cross-site without CORS permission, which we never give.
    if (!['GET', 'HEAD'].includes(req.method) && req.get('X-Coffee') !== '1') return res.status(403).json({ error: 'Bad request origin.' });
    next();
  });
  app.use(express.static(path.join(__dirname, 'public')));
  app.use(express.json({ limit: '200kb' }));
  app.use(session({
    store: new BetterSqlite3Store({ client: db.db, expired: { clear: true, intervalMs: 15 * 60 * 1000 } }),
    secret: sessionSecret(),
    // Cookies ignore ports, so bots sharing one hostname (e.g. Tailscale Funnel on :443/:8443/:10000)
    // need different cookie names or they sign each other out. Follows COMPOSE_PROJECT_NAME.
    name: `${(process.env.COMPOSE_PROJECT_NAME || 'coffee').replace(/[^a-zA-Z0-9_-]/g, '')}.sid`,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 * 7, httpOnly: true, sameSite: 'lax', secure: 'auto' },
  }));

  // Permissions are re-checked against Discord, so removing someone takes effect quickly.
  const members = new Map();
  async function fetchMember(guild, userId) {
    const key = `${guild.id}:${userId}`;
    const hit = members.get(key);
    if (hit && Date.now() - hit.at < MEMBER_TTL) return hit.member;
    const member = await guild.members.fetch({ user: userId, force: true }).catch((err) => {
      if (err.code === 10007) return null; // no longer in the server
      throw err;
    });
    members.set(key, { member, at: Date.now() });
    return member;
  }

  const signedIn = async (req, res, next) => {
    if (!req.session?.userId) throw new HttpError(401, 'Please sign in again.');
    if (!client.isReady()) throw new HttpError(503, 'The bot is still starting. Try again in a moment.');
    const guild = client.guilds.cache.get(req.session.guildId);
    const member = guild && await fetchMember(guild, req.session.userId);
    const shops = member ? manageableShops(guild.id, member.id, member.permissions) : [];
    if (!member || (!shops.length && !isManager(member.permissions))) {
      req.session.destroy(() => {});
      throw new HttpError(401, 'You no longer have access to this server\'s dashboard.');
    }
    Object.assign(req, { guild, member, shops });
    next();
  };

  const withShop = (req, res, next) => {
    req.shop = req.shops.find((s) => String(s.id) === req.params.shopId);
    if (!req.shop) throw new HttpError(404, 'Shop not found.');
    next();
  };

  // ── Sign in ────────────────────────────────────────────────────────────────
  app.get('/auth/status', (req, res) => res.json({ loggedIn: !!req.session?.userId, invite: client.isReady() ? inviteUrl() : null }));

  app.post('/auth/link', (req, res, next) => {
    const row = db.consumeLoginToken(req.body?.token || '');
    if (!row) throw new HttpError(401, 'That link expired or was already used. Run /dashboard again.');
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = row.user_id;
      req.session.guildId = row.guild_id;
      res.json({ ok: true });
    });
  });

  app.post('/auth/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));

  // ── Data ───────────────────────────────────────────────────────────────────
  const api = express.Router();
  app.use('/api', signedIn, api);

  api.get('/me', (req, res) => {
    const { guild, member, shops } = req;
    res.json({
      user: { name: member.displayName, avatar: member.user.displayAvatarURL({ size: 64, extension: 'png' }) },
      guild: { name: guild.name },
      isManager: isManager(member.permissions),
      shops: shops.map((s) => ({ id: s.id, name: s.name, ownerId: s.owner_id })),
    });
  });

  const channelKind = (field) => (field === 'ticket_category_id' ? ChannelType.GuildCategory : ChannelType.GuildText);
  const mayUse = (channel, member) => {
    const perms = channel.permissionsFor(member);
    return !!perms?.has(P.ViewChannel) && (channel.type === ChannelType.GuildCategory || perms.has(P.SendMessages));
  };

  api.get('/guild', (req, res) => {
    const channels = [...req.guild.channels.cache.values()]
      .filter((c) => [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildCategory].includes(c.type) && mayUse(c, req.member))
      .sort((a, b) => a.rawPosition - b.rawPosition)
      .map((c) => ({ id: c.id, name: c.name, category: c.type === ChannelType.GuildCategory }));
    const roles = [...req.guild.roles.cache.values()]
      .filter((r) => r.id !== req.guild.id && !r.managed)
      .sort((a, b) => b.position - a.position)
      .map((r) => ({ id: r.id, name: r.name }));
    const emojis = [...req.guild.emojis.cache.values()].map((x) => ({ name: x.name, value: x.toString() }));
    res.json({ channels, roles, emojis });
  });

  api.get('/shops/:shopId', withShop, (req, res) => {
    res.json({ shop: req.shop, items: db.getItems(req.shop.id), stats: db.getStats(req.shop.id) });
  });

  api.put('/shops/:shopId/items', withShop, (req, res) => {
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length > 200) throw new HttpError(400, 'A menu can hold up to 200 rows.');
    if (items.some((i) => !String(i?.name ?? '').trim())) throw new HttpError(400, 'Every row needs a name.');
    const restocked = db.saveItems(req.shop.id, items);
    refreshMenu(client, req.shop.id);
    announceRestock(client, req.shop.id, restocked);
    res.json({ ok: true, items: db.getItems(req.shop.id) });
  });

  api.put('/shops/:shopId/config', withShop, async (req, res) => {
    const body = req.body || {};
    const manager = isManager(req.member.permissions);
    const changes = {};

    for (const field of db.CONFIG_FIELDS) {
      if (body[field] === undefined) continue;
      const value = String(body[field] || '') || null;
      if (value === req.shop[field]) continue;
      if (field === 'customer_role_id') {
        if (!manager) throw new HttpError(403, 'Only a server manager can change the ping role.');
        const role = value && req.guild.roles.cache.get(value);
        if (value && (!role || role.id === req.guild.id || role.managed)) throw new HttpError(400, 'Pick a normal role from this server.');
      } else if (value) {
        const channel = req.guild.channels.cache.get(value);
        const rightType = channel && (channel.type === channelKind(field)
          || (channelKind(field) === ChannelType.GuildText && channel.type === ChannelType.GuildAnnouncement));
        if (!rightType || !mayUse(channel, req.member)) throw new HttpError(400, 'Pick a channel from this server that you can post in.');
      }
      changes[field] = value;
    }
    if (typeof body.name === 'string' && body.name.trim()) changes.name = body.name.trim().slice(0, 60);
    if ('shop_channel_id' in changes) changes.shop_message_id = null;

    db.updateShop(req.shop.id, changes);
    if (changes.name) refreshMenu(client, req.shop.id);
    res.json({ ok: true });
  });

  api.post('/shops/:shopId/post/:what', withShop, async (req, res) => {
    const { what } = req.params;
    const field = { menu: 'shop_channel_id', panel: 'ticket_panel_channel_id' }[what];
    if (!field) throw new HttpError(404, 'Unknown action.');
    if (!req.shop[field]) throw new HttpError(400, 'Choose and save that channel first.');
    try {
      if (what === 'menu') await syncMenu(client, req.shop.id, { repost: true });
      else await postPanel(client, req.shop);
    } catch (err) {
      console.error('[dashboard] post failed:', err.message);
      throw new HttpError(502, `Discord refused: ${err.message}. Check my permissions in that channel.`);
    }
    res.json({ ok: true });
  });

  api.get('/shops/:shopId/purchases', withShop, (req, res) => {
    res.json(db.getPurchases(req.shop.id).map(({ items_json, ...p }) => ({ ...p, items: JSON.parse(items_json) })));
  });

  api.delete('/shops/:shopId/purchases/:purchaseId', withShop, (req, res) => {
    db.deletePurchase(req.shop.id, Number(req.params.purchaseId));
    res.json({ ok: true });
  });

  api.delete('/shops/:shopId', withShop, (req, res) => {
    if (!isManager(req.member.permissions)) throw new HttpError(403, 'Only a server manager can delete a shop.');
    db.deleteShop(req.shop.id);
    res.json({ ok: true });
  });

  api.use(() => { throw new HttpError(404, 'Not found.'); });

  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500 && !(err instanceof HttpError)) console.error('[dashboard]', err);
    res.status(status).json({ error: status < 500 || err instanceof HttpError ? err.message : 'Something went wrong.' });
  });

  if (PUBLIC_URL.startsWith('http://') && !/\/\/(localhost|127\.)/.test(PUBLIC_URL)) {
    console.warn('[dashboard] PUBLIC_URL is not HTTPS — sign-in links and cookies will travel unencrypted.');
  }
  return app;
}

module.exports = { createDashboard };
