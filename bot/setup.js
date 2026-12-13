// `/setup`: creates whatever channels and role a shop is missing.
const { ChannelType, PermissionFlagsBits: P, OverwriteType } = require('discord.js');
const db = require('./db/index.js');

const BOT_ACCESS = [P.ViewChannel, P.SendMessages, P.EmbedLinks, P.AttachFiles, P.ReadMessageHistory];

async function exists(guild, id) {
  return id ? guild.channels.fetch(id).then(() => true, () => false) : false;
}

async function setupShop(guild, shop, { suffix = '' } = {}) {
  const everyone = { id: guild.roles.everyone.id, type: OverwriteType.Role };
  const bot = { id: guild.client.user.id, type: OverwriteType.Member, allow: BOT_ACCESS };
  const owner = shop.owner_id ? await guild.members.fetch(shop.owner_id).catch(() => null) : null;
  const ownerAccess = owner ? [{ id: owner.id, type: OverwriteType.Member, allow: BOT_ACCESS }] : [];

  const readOnly = [{ ...everyone, deny: [P.SendMessages] }, bot, ...ownerAccess];
  const hidden = [{ ...everyone, deny: [P.ViewChannel] }, bot, ...ownerAccess];

  const tag = suffix ? `-${suffix.toLowerCase().replace(/[^a-z0-9_-]/g, '')}`.slice(0, 30) : '';
  const wanted = [
    ['shop_channel_id', 'menu', readOnly],
    ['ticket_panel_channel_id', 'order-here', readOnly],
    ['vouch_channel_id', 'vouches', readOnly],
    ['stock_updates_channel_id', 'stock-news', readOnly],
    ['log_channel_id', 'sales-log', hidden],
  ];
  const missing = [];
  for (const entry of wanted) if (!(await exists(guild, shop[entry[0]]))) missing.push(entry);

  const created = [];
  if (missing.length) {
    const category = await guild.channels.create({ name: `☕ coffee shop${tag}`, type: ChannelType.GuildCategory });
    for (const [field, name, permissionOverwrites] of missing) {
      const channel = await guild.channels.create({
        name: `${name}${tag}`, type: ChannelType.GuildText, parent: category.id, permissionOverwrites,
      });
      db.updateShop(shop.id, { [field]: channel.id, ...(field === 'shop_channel_id' && { shop_message_id: null }) });
      created.push(field);
    }
  }

  if (!(await exists(guild, shop.ticket_category_id))) {
    const category = await guild.channels.create({
      name: `☕ tickets${tag}`, type: ChannelType.GuildCategory, permissionOverwrites: hidden,
    });
    db.updateShop(shop.id, { ticket_category_id: category.id });
    created.push('ticket_category_id');
  }

  if (!shop.customer_role_id || !guild.roles.cache.has(shop.customer_role_id)) {
    const role = await guild.roles.create({ name: `Coffee Regular${suffix ? ` (${suffix})` : ''}`.slice(0, 100), colors: { primaryColor: 0xd9a874 } });
    db.updateShop(shop.id, { customer_role_id: role.id });
    created.push('customer_role_id');
  }
  return created;
}

module.exports = { setupShop };
