// Dropdown order builder → confirmation → vouch.
// A ticket order needs both sides: one builds it, the other confirms it.
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags,
} = require('discord.js');
const db = require('./db/index.js');
const { totalFor } = require('./money.js');
const { card, e, be, ephemeral, optionEmoji, COLORS } = require('./ui.js');
const { canManageShop } = require('./permissions.js');
const { announceSale } = require('./shop.js');

const PAGE_SIZE = 25;
const MAX_LINES = 15;

function lineDetails(order) {
  return order.items.map(({ id, qty }) => ({ ...db.getItem(order.shop_id, id), qty })).filter((l) => l.name);
}

function linesText(lines) {
  return lines.map((l) => `${l.emoji || '•'} **${l.name}** ×${l.qty}${l.price ? ` · ${l.price} each` : ''}`).join('\n')
    || '*Nothing yet — pick an item below.*';
}

function summary(order) {
  return `${linesText(lineDetails(order))}\n\n**Buyer:** <@${order.buyer_id}>\n**Total paid:** ${order.amount || '*not set*'}`
    + (order.note ? `\n**Note:** ${order.note}` : '')
    + (order.sale_date ? `\n**Date:** ${order.sale_date.slice(0, 10)}` : '');
}

const button = (id, label, emoji, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setEmoji(be(emoji)).setStyle(style).setDisabled(disabled);

/** Quantity choices: 1-10, then bigger steps, plus "all of it". */
function quantityChoices(stock) {
  const steps = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100, 200, 250, 500, 1000];
  const list = steps.filter((n) => n <= stock);
  if (!list.includes(stock)) list.push(stock);
  return list.slice(0, 25);
}

function builderView(order, client, page = 0) {
  const stock = db.getSellableItems(order.shop_id);
  const pages = Math.max(1, Math.ceil(stock.length / PAGE_SIZE));
  page = Math.min(Math.max(page, 0), pages - 1);
  const rows = [];

  if (stock.length) {
    rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
      .setCustomId(`o:item:${order.id}:${page}`)
      .setPlaceholder(pages > 1 ? `Add an item (page ${page + 1} of ${pages})` : 'Add an item')
      .addOptions(stock.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((item) => {
        const emoji = optionEmoji(item.emoji, client);
        return {
          label: item.name.slice(0, 100),
          value: String(item.id),
          description: `${item.price || 'no price'} · ${item.quantity} in stock`.slice(0, 100),
          ...(emoji && { emoji }),
        };
      }))));
  }

  const current = order.items.find((l) => l.id === order.cursor_item_id);
  const currentItem = current && db.getItem(order.shop_id, current.id);
  if (currentItem?.quantity) {
    rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
      .setCustomId(`o:qty:${order.id}:${page}`)
      .setPlaceholder(`How many ${currentItem.name}?`.slice(0, 150))
      .addOptions(quantityChoices(currentItem.quantity).map((n) => ({
        label: `${n} × ${currentItem.name}`.slice(0, 100), value: String(n), default: n === current.qty,
      })))));
  }

  const ready = order.items.length > 0 && !!order.amount;
  rows.push(new ActionRowBuilder().addComponents(
    button(`o:send:${order.id}`, order.side === 'manual' ? 'Log sale' : 'Send for confirmation', 'check', ButtonStyle.Success, !ready),
    button(`o:details:${order.id}:${page}`, 'Amount & note', 'note', order.items.length && !order.amount ? ButtonStyle.Primary : ButtonStyle.Secondary),
    button(`o:remove:${order.id}:${page}`, 'Remove last pick', 'cross', ButtonStyle.Secondary, !current),
    button(`o:cancel:${order.id}`, 'Cancel', 'lock'),
  ));
  if (pages > 1) {
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`o:page:${order.id}:${page - 1}`).setLabel('◀ Items').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
      new ButtonBuilder().setCustomId(`o:page:${order.id}:${page + 1}`).setLabel('Items ▶').setStyle(ButtonStyle.Secondary).setDisabled(page === pages - 1),
    ));
  }

  const hint = !stock.length ? 'Everything is sold out. Restock with `/item edit` first.'
    : order.items.length && !order.amount ? 'Press **Amount & note** to type the total.' : null;
  const { embeds } = card(null, {
    title: `${e('note')} Building the order`,
    description: `${summary(order)}${hint ? `\n\n${hint}` : ''}`,
  });
  return { embeds, components: rows };
}

/** Recalculate the total from item prices unless it was typed by hand. */
function save(order, fields) {
  let next = db.updateOrder(order.id, fields);
  if (!next.amount_manual) next = db.updateOrder(order.id, { amount: totalFor(lineDetails(next)) });
  return next;
}

function setQuantity(order, itemId, qty) {
  const item = db.getItem(order.shop_id, itemId);
  if (!item?.quantity) return order;
  qty = Math.min(Math.max(1, Math.trunc(qty)), item.quantity);
  const items = order.items.some((l) => l.id === itemId)
    ? order.items.map((l) => (l.id === itemId ? { id: itemId, qty } : l))
    : [...order.items, { id: itemId, qty }].slice(0, MAX_LINES);
  return save(order, { items_json: JSON.stringify(items), cursor_item_id: items.some((l) => l.id === itemId) ? itemId : order.cursor_item_id });
}

async function startBuilder(interaction, order) {
  await interaction.reply({ ...builderView(order, interaction.client), flags: MessageFlags.Ephemeral });
}

/** "Fill order / vouch" pressed inside a ticket. */
async function startFromTicket(interaction) {
  const ticket = db.getTicketByChannel(interaction.channelId);
  if (!ticket) return interaction.reply(ephemeral('This is not an open ticket.'));
  const shop = db.getShop(ticket.shop_id);
  const sellerSide = canManageShop(shop, interaction.user.id, interaction.memberPermissions);
  if (!sellerSide && ticket.discord_id !== interaction.user.id) {
    return interaction.reply(ephemeral('Only the buyer or the seller can fill this order.'));
  }
  const buyer = ticket.discord_id === interaction.user.id
    ? interaction.user
    : await interaction.client.users.fetch(ticket.discord_id).catch(() => null);
  const order = db.createOrder({
    shopId: shop.id, channelId: interaction.channelId, buyerId: ticket.discord_id,
    buyerTag: buyer?.tag ?? null, creatorId: interaction.user.id, side: sellerSide ? 'seller' : 'buyer',
  });
  await startBuilder(interaction, order);
}

function detailsModal(order, page) {
  const input = (id, label, value, opts = {}) => {
    const field = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(opts.style ?? TextInputStyle.Short)
      .setRequired(false).setMaxLength(opts.max ?? 60);
    if (value) field.setValue(String(value));
    if (opts.placeholder) field.setPlaceholder(opts.placeholder);
    return new ActionRowBuilder().addComponents(field);
  };
  const rows = [
    input('amount', 'Total paid', order.amount, { placeholder: 'e.g. $20 or 100 robux (blank = auto)' }),
    input('note', 'Note (optional)', order.note, { style: TextInputStyle.Paragraph, max: 500 }),
  ];
  const current = order.items.find((l) => l.id === order.cursor_item_id);
  if (current) rows.push(input('qty', 'Exact quantity of the last picked item', current.qty, { max: 7 }));
  return new ModalBuilder().setCustomId(`o:modal:${order.id}:${page}`).setTitle('Amount & note').addComponents(rows);
}

function confirmationMessage(order, shop) {
  const waitingOn = order.side === 'buyer' ? (shop.owner_id ? `<@${shop.owner_id}>` : 'the seller') : `<@${order.buyer_id}>`;
  const row = new ActionRowBuilder().addComponents(
    button(`o:confirm:${order.id}`, 'Confirm & vouch', 'star', ButtonStyle.Success),
    button(`o:comment:${order.id}`, 'Confirm with comment', 'heart'),
    button(`o:reject:${order.id}`, 'Not right', 'cross'),
  );
  const ping = order.side === 'buyer' ? shop.owner_id : order.buyer_id;
  return {
    content: `${waitingOn}, please check this order.`,
    allowedMentions: { users: ping ? [ping] : [] },
    ...card('order', { title: `${e('receipt')} Order slip`, description: summary(order) }),
    components: [row],
  };
}

function mayConfirm(order, shop, interaction) {
  return order.side === 'buyer'
    ? canManageShop(shop, interaction.user.id, interaction.memberPermissions)
    : interaction.user.id === order.buyer_id;
}

async function finish(interaction, order, shop, expectedStatus) {
  // Do the database work first so a double-click cannot sell twice.
  let result;
  try { result = db.completeOrder(order.id, expectedStatus); }
  catch (err) {
    if (err instanceof db.SaleError) return interaction.reply(ephemeral(`${e('cross')} ${err.message}`));
    throw err;
  }
  const done = {
    content: '',
    ...card(null, { title: `${e('check')} Sale complete`, description: summary(result.order), color: COLORS.sage }),
    components: [], attachments: [],
  };
  delete done.files;
  if (interaction.isFromMessage?.() ?? true) await interaction.update(done);
  else await interaction.reply(done);

  const failed = await announceSale(interaction.client, shop, result);
  await interaction.followUp(ephemeral(failed.length
    ? `Sale saved, but I couldn't post the ${failed.join(', ')}. Check my permissions in those channels.`
    : `${e('heart')} Thank you! The vouch is saved.`));
}

/** Handles every `o:*` button, dropdown and modal. */
async function handle(interaction) {
  const [, action, rawId, rawPage] = interaction.customId.split(':');
  if (action === 'new') return startFromTicket(interaction);

  let order = db.getOrder(Number(rawId));
  const shop = order && db.getShop(order.shop_id);
  if (!shop || shop.guild_id !== interaction.guildId || order.channel_id !== interaction.channelId) {
    return interaction.reply(ephemeral('That order no longer exists.'));
  }
  const page = Number(rawPage) || 0;

  // ── Confirmation card ──────────────────────────────────────────────────────
  if (['confirm', 'comment', 'cmodal', 'reject'].includes(action)) {
    if (order.status !== 'pending') return interaction.reply(ephemeral('That order was already handled or replaced.'));
    if (action === 'reject') {
      const involved = interaction.user.id === order.buyer_id || canManageShop(shop, interaction.user.id, interaction.memberPermissions);
      if (!involved) return interaction.reply(ephemeral('Only the buyer or the seller can do that.'));
      db.updateOrder(order.id, { status: 'cancelled' });
      return interaction.update({
        content: `${e('cross')} <@${interaction.user.id}> said this order isn't right. Press **Fill order / vouch** to make a new one.`,
        embeds: [], components: [], attachments: [],
      });
    }
    if (!mayConfirm(order, shop, interaction)) {
      return interaction.reply(ephemeral(order.side === 'buyer' ? 'The seller needs to confirm this one.' : 'The buyer needs to confirm this one.'));
    }
    if (action === 'comment') {
      return interaction.showModal(new ModalBuilder().setCustomId(`o:cmodal:${order.id}`).setTitle('Add a comment to the vouch')
        .addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('comment').setLabel('Your comment')
          .setStyle(TextInputStyle.Paragraph).setMaxLength(400).setRequired(true))));
    }
    if (action === 'cmodal') {
      const comment = interaction.fields.getTextInputValue('comment');
      db.updateOrder(order.id, { note: [order.note, `“${comment}”`].filter(Boolean).join('\n') });
    }
    return finish(interaction, order, shop, 'pending');
  }

  // ── Builder (private to whoever opened it) ─────────────────────────────────
  if (order.creator_id !== interaction.user.id) return interaction.reply(ephemeral('That order belongs to someone else.'));
  if (order.status !== 'draft') return interaction.reply(ephemeral('That order was already sent or replaced.'));

  if (action === 'item') {
    const itemId = Number(interaction.values[0]);
    const existing = order.items.find((l) => l.id === itemId);
    if (!existing && order.items.length >= MAX_LINES) return interaction.reply(ephemeral(`An order can hold ${MAX_LINES} different items.`));
    order = setQuantity(order, itemId, existing?.qty ?? 1);
  } else if (action === 'qty') {
    order = setQuantity(order, order.cursor_item_id, Number(interaction.values[0]));
  } else if (action === 'remove') {
    const items = order.items.filter((l) => l.id !== order.cursor_item_id);
    order = save(order, { items_json: JSON.stringify(items), cursor_item_id: items.at(-1)?.id ?? null });
  } else if (action === 'details') {
    return interaction.showModal(detailsModal(order, page));
  } else if (action === 'modal') {
    const read = (id) => { try { return interaction.fields.getTextInputValue(id).trim(); } catch { return ''; } };
    const amount = read('amount');
    // Leaving the auto total untouched keeps it automatic.
    const manual = amount && (order.amount_manual || amount !== order.amount) ? 1 : 0;
    db.updateOrder(order.id, { amount_manual: manual, amount: manual ? amount : order.amount, note: read('note') });
    const qty = Number(read('qty'));
    order = qty > 0 ? setQuantity(db.getOrder(order.id), order.cursor_item_id, qty) : save(db.getOrder(order.id), { note: read('note') });
  } else if (action === 'cancel') {
    db.updateOrder(order.id, { status: 'cancelled' });
    return interaction.update({ content: 'Order cancelled.', embeds: [], components: [] });
  } else if (action === 'send') {
    if (!order.items.length || !order.amount) return interaction.reply(ephemeral('Add at least one item and the total first.'));
    if (order.side === 'manual') return finish(interaction, order, shop, 'draft');
    if (!db.getTicketByChannel(order.channel_id)) return interaction.update({ content: 'This ticket is closed.', embeds: [], components: [] });
    await interaction.deferUpdate();
    order = db.updateOrder(order.id, { status: 'pending' });
    db.cancelOtherPending(order);
    await interaction.channel.send(confirmationMessage(order, shop));
    return interaction.editReply({ content: `${e('check')} Sent! Waiting for the other side to confirm.`, embeds: [], components: [] });
  }

  return interaction.update(builderView(db.getOrder(order.id), interaction.client, page));
}

module.exports = { handle, startBuilder, startFromTicket, builderView, confirmationMessage, quantityChoices };
