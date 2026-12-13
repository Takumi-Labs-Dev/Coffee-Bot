const { SlashCommandBuilder, PermissionFlagsBits, InteractionContextType, MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const db = require('./db/index.js');
const { PUBLIC_URL, LOCAL_ONLY } = require('./config.js');
const { card, e, ephemeral } = require('./ui.js');
const { isManager, manageableShops } = require('./permissions.js');
const { syncMenu, refreshMenu, announceRestock } = require('./shop.js');
const { postPanel } = require('./tickets.js');
const { startBuilder } = require('./orders.js');
const { setupShop } = require('./setup.js');

const base = (name, description) => new SlashCommandBuilder().setName(name).setDescription(description).setContexts(InteractionContextType.Guild);
const shopOption = (o) => o.setName('shop').setDescription('Which shop (only needed if you run several)').setAutocomplete(true);

const itemOption = (o) => o.setName('item').setDescription('Which item').setRequired(true).setAutocomplete(true);
const stockOption = (o) => o.setName('stock').setDescription('How many you have').setMinValue(0).setMaxValue(1_000_000);
const priceOption = (o) => o.setName('price').setDescription('e.g. $5 or 100 robux').setMaxLength(40);
const emojiOption = (o) => o.setName('emoji').setDescription('Shown next to the item').setMaxLength(64);

const definitions = [
  base('setup', 'Create the shop channels and role for a seller')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption((o) => o.setName('seller').setDescription('Who runs this shop (default: you)')),
  base('seller', 'Manage the sellers in this server')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) => s.setName('add').setDescription('Give a member their own shop')
      .addUserOption((o) => o.setName('member').setDescription('The new seller').setRequired(true))
      .addStringOption((o) => o.setName('shop').setDescription('Hand over an existing shop instead').setAutocomplete(true)))
    .addSubcommand((s) => s.setName('remove').setDescription('Delete a seller\'s shop and all its data')
      .addStringOption((o) => shopOption(o).setDescription('The shop to delete').setRequired(true))
      .addBooleanOption((o) => o.setName('confirm').setDescription('Set to True to really delete it').setRequired(true)))
    .addSubcommand((s) => s.setName('list').setDescription('List the shops in this server')),
  base('item', 'Manage your menu without leaving Discord')
    .addSubcommand((s) => s.setName('add').setDescription('Add an item to your menu')
      .addStringOption((o) => o.setName('name').setDescription('Item name').setRequired(true).setMaxLength(80))
      .addStringOption((o) => priceOption(o).setRequired(true))
      .addIntegerOption((o) => stockOption(o).setRequired(true))
      .addStringOption(emojiOption).addStringOption(shopOption))
    .addSubcommand((s) => s.setName('edit').setDescription('Change stock, price, name or emoji')
      .addStringOption(itemOption).addIntegerOption(stockOption).addStringOption(priceOption)
      .addStringOption((o) => o.setName('name').setDescription('New name').setMaxLength(80))
      .addStringOption(emojiOption).addStringOption(shopOption))
    .addSubcommand((s) => s.setName('remove').setDescription('Take an item off your menu')
      .addStringOption(itemOption).addStringOption(shopOption))
    .addSubcommand((s) => s.setName('list').setDescription('See your items and stock').addStringOption(shopOption)),
  base('dashboard', 'Get your private sign-in link for the web dashboard'),
  base('post-shop', 'Post a fresh menu in the shop channel').addStringOption(shopOption),
  base('ticket-panel', 'Post the order/help buttons in this channel').addStringOption(shopOption),
  base('manual-log', 'Log a sale made outside a ticket')
    .addUserOption((o) => o.setName('buyer').setDescription('Who bought').setRequired(true))
    .addStringOption((o) => o.setName('date').setDescription('YYYY-MM-DD (default: today)'))
    .addStringOption(shopOption),
  base('help', 'How to use Coffee'),
].map((c) => c.toJSON());

/** The shop a command is about: the option, else this channel's, else your only one. */
function pickShop(interaction) {
  const mine = manageableShops(interaction.guildId, interaction.user.id, interaction.memberPermissions);
  if (!mine.length) return { error: 'You don\'t run a shop here. A server manager can use `/setup` or `/seller add`.' };
  const chosen = interaction.options.getString('shop');
  if (chosen) {
    const shop = mine.find((s) => String(s.id) === chosen);
    return shop ? { shop } : { error: 'Pick a shop from the list.' };
  }
  const here = db.findShopByChannel(interaction.guildId, interaction.channelId);
  const shop = mine.find((s) => s.id === here?.id) || mine.find((s) => s.owner_id === interaction.user.id) || (mine.length === 1 ? mine[0] : null);
  return shop ? { shop } : { error: 'There are several shops here — fill in the `shop` option.' };
}

async function autocomplete(interaction) {
  const focused = interaction.options.getFocused(true);
  const typed = String(focused.value).toLowerCase();
  if (focused.name === 'item') {
    const { shop } = pickShop(interaction);
    const items = shop ? db.getItems(shop.id).filter((i) => !i.is_category && i.name.toLowerCase().includes(typed)).slice(0, 25) : [];
    return interaction.respond(items.map((i) => ({ name: `${i.name} (${i.quantity} left)`.slice(0, 100), value: String(i.id) })));
  }
  const shops = manageableShops(interaction.guildId, interaction.user.id, interaction.memberPermissions)
    .filter((s) => s.name.toLowerCase().includes(typed)).slice(0, 25);
  await interaction.respond(shops.map((s) => ({ name: s.name.slice(0, 100), value: String(s.id) })));
}

/** Is this the person (or team member) who owns the bot application? */
async function isHost(interaction) {
  const { application } = interaction.client;
  if (!application.owner) await application.fetch();
  const { owner } = application;
  return !!owner && (owner.members ? owner.members.has(interaction.user.id) : owner.id === interaction.user.id);
}

const handlers = {
  async setup(interaction) {
    if (!isManager(interaction.memberPermissions)) return interaction.reply(ephemeral('You need **Manage Server** to run setup.'));
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const seller = interaction.options.getUser('seller') || interaction.user;
    if (seller.bot) return interaction.editReply('A bot can\'t be a seller.');

    const shops = db.getGuildShops(interaction.guildId);
    let shop = shops.find((s) => s.owner_id === seller.id);
    const orphans = shops.filter((s) => !s.owner_id);
    if (!shop && orphans.length === 1) { db.updateShop(orphans[0].id, { owner_id: seller.id }); shop = db.getShop(orphans[0].id); }
    shop ??= db.createShop(interaction.guildId, seller.id, seller.displayName || seller.username);

    const others = db.getGuildShops(interaction.guildId).filter((s) => s.id < shop.id);
    const created = await setupShop(interaction.guild, shop, { suffix: others.length ? shop.name : '' });
    shop = db.getShop(shop.id);
    await syncMenu(interaction.client, shop.id);
    if (created.includes('ticket_panel_channel_id')) await postPanel(interaction.client, shop);

    await interaction.editReply(card('welcome', {
      title: `${e('check')} ${shop.name}'s shop is ready`,
      description: `Menu: <#${shop.shop_channel_id}>\nOrders: <#${shop.ticket_panel_channel_id}>\nVouches: <#${shop.vouch_channel_id}>\n\n`
        + 'Next: add your items with `/item add`.',
    }));
  },

  async seller(interaction) {
    if (!isManager(interaction.memberPermissions)) return interaction.reply(ephemeral('You need **Manage Server** for that.'));
    const sub = interaction.options.getSubcommand();
    if (sub === 'list') {
      const shops = db.getGuildShops(interaction.guildId);
      return interaction.reply(ephemeral(shops.map((s) => `${e('shop')} **${s.name}** — ${s.owner_id ? `<@${s.owner_id}>` : 'no seller assigned'}`).join('\n').slice(0, 2000)
        || 'No shops yet. Run `/setup`.'));
    }
    const chosen = interaction.options.getString('shop');
    const existing = chosen ? db.getGuildShops(interaction.guildId).find((s) => String(s.id) === chosen) : null;
    if (chosen && !existing) return interaction.reply(ephemeral('Pick a shop from the list.'));
    if (sub === 'add') {
      const member = interaction.options.getUser('member');
      if (member.bot) return interaction.reply(ephemeral('A bot can\'t be a seller.'));
      if (existing) {
        db.updateShop(existing.id, { owner_id: member.id });
        return interaction.reply(ephemeral(`<@${member.id}> now runs **${existing.name}**.`));
      }
      if (db.getGuildShops(interaction.guildId).some((s) => s.owner_id === member.id)) return interaction.reply(ephemeral('They already have a shop.'));
      const shop = db.createShop(interaction.guildId, member.id, member.displayName || member.username);
      return interaction.reply(ephemeral(`Made a shop for <@${member.id}>. Run \`/setup seller:\` for them to create its channels, or they can choose channels in the dashboard.\nShop: **${shop.name}**`));
    }
    if (!interaction.options.getBoolean('confirm')) return interaction.reply(ephemeral('Nothing deleted. Set `confirm` to True to delete.'));
    db.deleteShop(existing.id);
    return interaction.reply(ephemeral(`Deleted **${existing.name}** and its items, tickets and sales history. Its Discord channels are untouched.`));
  },

  async item(interaction) {
    const { shop, error } = pickShop(interaction);
    if (error) return interaction.reply(ephemeral(error));
    const sub = interaction.options.getSubcommand();
    const items = db.getItems(shop.id);

    if (sub === 'list') {
      const lines = items.map((i) => (i.is_category ? `**${i.name}**` : `${i.emoji || '•'} ${i.name} · ${i.price || 'no price'} · ${i.quantity} left`));
      return interaction.reply(ephemeral(lines.join('\n').slice(0, 2000) || 'No items yet. Add one with `/item add`.'));
    }

    // Only the options that were filled in are changed.
    const changes = {};
    for (const key of ['name', 'price', 'emoji']) {
      const value = interaction.options.getString(key)?.trim();
      if (value) changes[key] = value;
    }
    const stockValue = interaction.options.getInteger('stock');
    if (stockValue !== null) changes.quantity = stockValue;

    let next;
    let done;
    if (sub === 'add') {
      if (!changes.name) return interaction.reply(ephemeral('The item needs a name.'));
      if (items.length >= 200) return interaction.reply(ephemeral('A menu can hold up to 200 rows.'));
      next = [...items, changes];
      done = `Added **${changes.name}**.`;
    } else {
      const item = items.find((i) => !i.is_category && String(i.id) === interaction.options.getString('item'));
      if (!item) return interaction.reply(ephemeral('Pick an item from the list.'));
      if (sub === 'remove') {
        next = items.filter((i) => i.id !== item.id);
        done = `Removed **${item.name}**.`;
      } else {
        if (!Object.keys(changes).length) return interaction.reply(ephemeral('Fill in at least one thing to change.'));
        next = items.map((i) => (i.id === item.id ? { ...i, ...changes } : i));
        done = `Updated **${changes.name || item.name}**.`;
      }
    }
    const restocked = db.saveItems(shop.id, next);
    await interaction.reply(ephemeral(`${e('check')} ${done}`));
    refreshMenu(interaction.client, shop.id);
    return announceRestock(interaction.client, shop.id, restocked);
  },

  async dashboard(interaction) {
    if (!isManager(interaction.memberPermissions) && !manageableShops(interaction.guildId, interaction.user.id, interaction.memberPermissions).length) {
      return interaction.reply(ephemeral('The dashboard is for sellers and server managers.'));
    }
    if (LOCAL_ONLY && !(await isHost(interaction))) {
      return interaction.reply(ephemeral('The web dashboard is only available on the computer that hosts Coffee. You can do everything from here instead: `/item add`, `/item edit`, `/item list`.'));
    }
    const link = `${PUBLIC_URL}/#login=${db.createLoginToken(interaction.user.id, interaction.guildId)}`;
    const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel('Open dashboard').setStyle(ButtonStyle.Link).setURL(link));
    const text = `${e('mug')} Your private sign-in link (works once, for 10 minutes). Don't share it.\n`
      + `${LOCAL_ONLY ? 'Open it on the computer running Coffee. ' : ''}If the button doesn't work, copy this into your browser:\n||\`${link}\`||`;
    try {
      return await interaction.reply(ephemeral(text, { components: [row] }));
    } catch (err) {
      if (err.code !== 50035) throw err; // Discord can refuse some local addresses on buttons
      return interaction.reply(ephemeral(text));
    }
  },

  async 'post-shop'(interaction) {
    const { shop, error } = pickShop(interaction);
    if (error) return interaction.reply(ephemeral(error));
    if (!shop.shop_channel_id) return interaction.reply(ephemeral('No menu channel set. Run `/setup` or choose one in the dashboard.'));
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await syncMenu(interaction.client, shop.id, { repost: true });
    return interaction.editReply(`${e('check')} Menu posted in <#${shop.shop_channel_id}>.`);
  },

  async 'ticket-panel'(interaction) {
    const { shop, error } = pickShop(interaction);
    if (error) return interaction.reply(ephemeral(error));
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await postPanel(interaction.client, shop, interaction.channelId);
    return interaction.editReply(`${e('check')} Panel posted.`);
  },

  async 'manual-log'(interaction) {
    const { shop, error } = pickShop(interaction);
    if (error) return interaction.reply(ephemeral(error));
    const date = interaction.options.getString('date');
    if (date) {
      const parsed = new Date(`${date}T12:00:00Z`);
      const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
      if (!valid) return interaction.reply(ephemeral('Write the date as YYYY-MM-DD.'));
    }
    const buyer = interaction.options.getUser('buyer');
    const order = db.createOrder({
      shopId: shop.id, channelId: interaction.channelId, buyerId: buyer.id, buyerTag: buyer.tag,
      creatorId: interaction.user.id, side: 'manual', saleDate: date ? `${date} 12:00:00` : null,
    });
    return startBuilder(interaction, order);
  },

  async help(interaction) {
    return interaction.reply({
      ...card('welcome', {
        title: `${e('mug')} How Coffee works`,
        description: [
          '**Server managers**', '`/setup` — make the channels for a shop', '`/seller add` — give someone their own shop', '',
          '**Sellers**', '`/item add` · `/item edit` · `/item list` — your menu', '`/dashboard` — web editor (bot host, or if hosted online)', '`/post-shop` · `/ticket-panel` · `/manual-log`', '',
          '**Buying**', 'Press **Order**, chat with the seller, then **Fill order / vouch**. One side picks from the dropdown, the other confirms.',
        ].join('\n'),
      }),
      flags: MessageFlags.Ephemeral,
    });
  },
};

async function handle(interaction) {
  return handlers[interaction.commandName]?.(interaction);
}

module.exports = { definitions, handle, autocomplete, pickShop };
