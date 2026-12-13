const { Client, GatewayIntentBits, Events, PermissionFlagsBits: P, OAuth2Scopes } = require('discord.js');
const db = require('./db/index.js');
const commands = require('./commands.js');
const orders = require('./orders.js');
const tickets = require('./tickets.js');
const { loadEmojis, ephemeral } = require('./ui.js');
const { refreshMenu } = require('./shop.js');

const INVITE_PERMISSIONS = [
  P.ViewChannel, P.SendMessages, P.EmbedLinks, P.AttachFiles, P.ReadMessageHistory, P.UseExternalEmojis,
  P.ManageChannels, P.ManageRoles, P.MentionEveryone,
];

const inviteUrl = (client) => client.generateInvite({ scopes: [OAuth2Scopes.Bot, OAuth2Scopes.ApplicationsCommands], permissions: INVITE_PERMISSIONS });

async function route(interaction) {
  if (!interaction.inGuild()) return;
  if (interaction.isAutocomplete()) return commands.autocomplete(interaction);
  if (interaction.isChatInputCommand()) return commands.handle(interaction);
  if (!interaction.customId) return;

  const id = interaction.customId;
  if (id.startsWith('o:')) return orders.handle(interaction);

  // Buttons posted by the old version keep working.
  const open = id.match(/^t:open:(purchase|support):(\d+)$/) || id.match(/^open_ticket_(purchase|support)_(\d+)$/);
  if (open) {
    const shop = db.getShop(Number(open[2]));
    if (!shop || shop.guild_id !== interaction.guildId) return interaction.reply(ephemeral('That shop is gone.'));
    return tickets.open(interaction, shop, open[1]);
  }
  if (id.startsWith('t:close:') || id === 'close_ticket') return tickets.close(interaction);
  if (id === 'submit_vouch' || /^fill_deal_\d+$/.test(id)) return orders.startFromTicket(interaction);
}

const FRIENDLY = {
  50001: 'I can\'t see one of the channels I need. Check my permissions.',
  50013: 'I\'m missing a permission. I need: Manage Channels, Manage Roles, View Channel, Send Messages, Embed Links, Attach Files.',
  10003: 'One of the configured channels no longer exists. Run `/setup` again.',
};

async function onInteraction(interaction) {
  try {
    await route(interaction);
  } catch (err) {
    console.error('[interaction]', err);
    if (!interaction.isRepliable()) return;
    const message = ephemeral(FRIENDLY[err.code] || 'Something went wrong. Please try again.');
    await (interaction.deferred || interaction.replied ? interaction.followUp(message) : interaction.reply(message)).catch(() => {});
  }
}

// Shops migrated from the old version don't know their server yet: ask Discord.
async function placeOldShops(client) {
  for (const shop of db.getUnplacedShops()) {
    for (const field of db.CHANNEL_FIELDS) {
      const channel = shop[field] && await client.channels.fetch(shop[field]).catch(() => null);
      if (channel?.guildId) { db.updateShop(shop.id, { guild_id: channel.guildId }); break; }
    }
  }
}

function createClient() {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds], // no privileged intents needed
    allowedMentions: { parse: [] },
  });

  client.on(Events.InteractionCreate, onInteraction);
  client.on(Events.ChannelDelete, (channel) => db.closeTicket(channel.id));
  client.on(Events.Error, (err) => console.error('[discord]', err.message));

  client.once(Events.ClientReady, async () => {
    console.log(`Coffee is online as ${client.user.tag}`);
    console.log(`Invite link: ${inviteUrl(client)}`);
    try {
      await client.application.commands.set(commands.definitions);
      // Remove the old per-server commands so they don't show up twice.
      if (process.env.GUILD_ID) await client.application.commands.set([], process.env.GUILD_ID).catch(() => {});
      await loadEmojis(client);
      await placeOldShops(client);
      for (const shop of db.getAllShops()) if (shop.shop_message_id) await refreshMenu(client, shop.id);
    } catch (err) {
      console.error('[startup]', err);
    }
  });

  return client;
}

module.exports = { createClient, route, onInteraction, inviteUrl };
