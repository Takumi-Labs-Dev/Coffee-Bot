// The live menu message and the channel announcements.
const db = require('./db/index.js');
const { card, e, COLORS } = require('./ui.js');

const plain = (text) => String(text).replace(/`/g, "'");
const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function buildMenu(shop) {
  const items = db.getVisibleItems(shop.id);
  const real = items.filter((i) => !i.is_category);
  const width = (key, min) => Math.min(24, Math.max(min, ...real.map((i) => (i[key] || '').length)));
  const nameWidth = width('name', 4);
  const priceWidth = width('price', 3);

  let body = 'Open a ticket to order. Stock updates after every sale.\n';
  let shown = 0;
  for (const item of items) {
    const line = item.is_category
      ? `\n${e('bean')} **${item.name}**`
      : `${item.emoji || '•'} \`${cut(plain(item.name), nameWidth).padEnd(nameWidth)}\` \`${plain(item.price || '—').slice(0, priceWidth).padEnd(priceWidth)}\` ${
        item.quantity ? `${e('check')} ${item.quantity} left` : `${e('cross')} sold out`}`;
    if (body.length + line.length > 3900) break;
    body += `\n${line}`;
    shown++;
  }
  if (!items.length) body += '\n*The shelves are empty for now.*';
  if (shown < items.length) body += `\n\n…and ${items.length - shown} more. Ask in a ticket!`;

  return card('shop', { title: `${shop.name}'s menu`, description: body, footer: 'Coffee · last updated', timestamp: true });
}

async function fetchChannel(client, shop, channelId) {
  const channel = await client.channels.fetch(channelId);
  if (channel.guildId !== shop.guild_id) throw new Error('That channel belongs to a different server.');
  return channel;
}

const queues = new Map(); // one menu write at a time per shop, so we never post it twice

/** Edit the menu message, or post one if there is none (or `repost` is set). */
function syncMenu(client, shopId, { repost = false } = {}) {
  const run = async () => {
    const shop = db.getShop(shopId);
    if (!shop?.shop_channel_id) return false;
    const channel = await fetchChannel(client, shop, shop.shop_channel_id);
    const { embeds, files } = buildMenu(shop);
    if (shop.shop_message_id && !repost) {
      try {
        const message = await channel.messages.fetch(shop.shop_message_id);
        await message.edit({ embeds, files, attachments: [] });
        return true;
      } catch (err) {
        if (err.code !== 10008) throw err; // 10008 = message was deleted
      }
    }
    const message = await channel.send({ embeds, files });
    db.updateShop(shopId, { shop_message_id: message.id });
    return true;
  };
  const next = (queues.get(shopId) || Promise.resolve()).catch(() => {}).then(run);
  queues.set(shopId, next);
  return next;
}

/** Fire-and-forget version for after a sale or a save. */
const refreshMenu = (client, shopId) =>
  syncMenu(client, shopId).catch((err) => console.error(`[shop ${shopId}] menu update failed:`, err.message));

async function sendTo(client, shop, channelId, payload) {
  const channel = await fetchChannel(client, shop, channelId);
  return channel.send(payload);
}

function rolePing(shop) {
  return shop.customer_role_id
    ? { content: `<@&${shop.customer_role_id}>`, allowedMentions: { roles: [shop.customer_role_id] } }
    : {};
}

async function announceRestock(client, shopId, restocked) {
  const shop = db.getShop(shopId);
  if (!shop?.stock_updates_channel_id || !restocked.length) return;
  const lines = restocked.slice(0, 30).map((i) => `${i.emoji || '•'} **${i.name}** — ${i.quantity} now in stock`);
  try {
    await sendTo(client, shop, shop.stock_updates_channel_id, {
      ...rolePing(shop),
      ...card('restock', { title: `${e('bell')} ${shop.name} restocked`, description: cut(lines.join('\n'), 4000), color: COLORS.sage }),
    });
  } catch (err) { console.error(`[shop ${shopId}] restock notice failed:`, err.message); }
}

/** Posts the receipt, the vouch and the stock notice. Returns the names of any that failed. */
async function announceSale(client, shop, { order, lines, type }) {
  const itemText = cut(lines.map((l) => `${l.emoji || '•'} ${l.name} ×${l.qty}`).join('\n'), 1024);
  const fields = [
    { name: 'Buyer', value: `<@${order.buyer_id}>`, inline: true },
    { name: 'Paid', value: order.amount || '—', inline: true },
    { name: 'Seller', value: shop.owner_id ? `<@${shop.owner_id}>` : shop.name, inline: true },
    { name: 'Items', value: itemText },
    ...(order.note ? [{ name: 'Note', value: order.note.slice(0, 1024) }] : []),
  ];
  const soldOut = lines.filter((l) => l.left === 0).map((l) => l.name);
  const jobs = [
    ['receipt log', shop.log_channel_id, () => card('receipt', {
      title: `${e('receipt')} ${type === 'manual' ? 'Manual sale' : 'Ticket sale'}`, fields, color: COLORS.latte, timestamp: true,
    })],
    ['vouch', shop.vouch_channel_id, () => card('vouch', {
      title: `${e('star')} New vouch for ${shop.name}`, fields, color: COLORS.honey, timestamp: true,
    })],
    ['stock notice', shop.stock_updates_channel_id, () => ({
      ...rolePing(shop),
      ...card('stock', {
        title: `${e('leaf')} ${shop.name} stock update`,
        description: cut(lines.map((l) => `${l.emoji || '•'} **${l.name}** — ${l.qty} sold, ${l.left} left`).join('\n')
          + (soldOut.length ? `\n\n${e('cross')} Sold out: ${soldOut.join(', ')}` : ''), 4000),
      }),
    })],
  ];

  const failed = [];
  for (const [label, channelId, build] of jobs) {
    if (!channelId) continue;
    try { await sendTo(client, shop, channelId, build()); }
    catch (err) { failed.push(label); console.error(`[shop ${shop.id}] ${label} failed:`, err.message); }
  }
  refreshMenu(client, shop.id);
  return failed;
}

module.exports = { buildMenu, syncMenu, refreshMenu, announceRestock, announceSale, fetchChannel };
