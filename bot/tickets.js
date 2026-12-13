const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits, OverwriteType, MessageFlags,
} = require('discord.js');
const db = require('./db/index.js');
const { card, e, be, ephemeral } = require('./ui.js');
const { canManageShop } = require('./permissions.js');
const { fetchChannel } = require('./shop.js');

const MEMBER_ACCESS = [
  PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks,
];

function panelMessage(shop) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`t:open:purchase:${shop.id}`).setLabel('Order').setEmoji(be('cart')).setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`t:open:support:${shop.id}`).setLabel('Ask for help').setEmoji(be('help')).setStyle(ButtonStyle.Secondary),
  );
  return {
    ...card('tickets', {
      title: `${e('mug')} ${shop.name}'s counter`,
      description: 'Press a button to open a private ticket.\nOne open ticket per person.',
    }),
    components: [row],
  };
}

async function postPanel(client, shop, channelId = shop.ticket_panel_channel_id) {
  const channel = await fetchChannel(client, shop, channelId);
  await channel.send(panelMessage(shop));
}

const opening = new Set(); // guards against double-clicks

async function open(interaction, shop, type) {
  const { guild, user } = interaction;
  const key = `${shop.id}:${user.id}`;
  if (opening.has(key)) return interaction.reply(ephemeral('Your ticket is already being made…'));
  opening.add(key);
  try {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const existing = db.getOpenTicket(shop.id, user.id);
    if (existing) {
      const channel = await guild.channels.fetch(existing.channel_id).catch((err) => {
        if (err.code === 10003) return null; // deleted by hand
        throw err;
      });
      if (channel) return interaction.editReply(`You already have an open ticket: ${channel}`);
      db.closeTicket(existing.channel_id);
    }

    if (!shop.ticket_category_id) return interaction.editReply('This shop has no ticket category yet. Ask the seller to run `/setup`.');

    const overwrites = [
      { id: guild.roles.everyone.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
      { id: interaction.client.user.id, type: OverwriteType.Member, allow: MEMBER_ACCESS },
      { id: user.id, type: OverwriteType.Member, allow: MEMBER_ACCESS },
    ];
    if (shop.owner_id && shop.owner_id !== user.id) {
      // The seller might have left the server; Discord rejects overwrites for non-members.
      const owner = await guild.members.fetch(shop.owner_id).catch(() => null);
      if (owner) overwrites.push({ id: owner.id, type: OverwriteType.Member, allow: MEMBER_ACCESS });
    }

    const channel = await guild.channels.create({
      name: `ticket-${user.username}`.slice(0, 90),
      type: ChannelType.GuildText,
      parent: shop.ticket_category_id,
      permissionOverwrites: overwrites,
    });
    db.openTicket(shop.id, user.id, channel.id);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`o:new:${shop.id}`).setLabel('Fill order / vouch').setEmoji(be('note')).setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`t:close:${shop.id}`).setLabel('Close ticket').setEmoji(be('lock')).setStyle(ButtonStyle.Secondary),
    );
    const ping = [...new Set([user.id, shop.owner_id].filter(Boolean))];
    await channel.send({
      content: ping.map((id) => `<@${id}>`).join(' '),
      allowedMentions: { users: ping },
      ...card('ticket', {
        title: type === 'purchase' ? `${e('cart')} Order ticket` : `${e('help')} Help ticket`,
        description: `Welcome <@${user.id}>! The seller will be with you soon.\n\n`
          + `When the deal is done, press **Fill order / vouch**: pick items from the dropdown, then the other person confirms.`,
      }),
      components: [row],
    });
    await interaction.editReply(`Your ticket is ready: ${channel}`);
  } finally {
    opening.delete(key);
  }
}

async function close(interaction) {
  const ticket = db.getTicketByChannel(interaction.channelId);
  if (!ticket) return interaction.reply(ephemeral('This is not an open ticket.'));
  const shop = db.getShop(ticket.shop_id);
  if (ticket.discord_id !== interaction.user.id && !canManageShop(shop, interaction.user.id, interaction.memberPermissions)) {
    return interaction.reply(ephemeral('Only the buyer or the seller can close this ticket.'));
  }
  db.closeTicket(interaction.channelId);
  await interaction.reply(`${e('lock')} Closing in 5 seconds…`);
  setTimeout(() => interaction.channel.delete().catch((err) => console.error('[ticket] delete failed:', err.message)), 5000);
}

module.exports = { panelMessage, postPanel, open, close };
