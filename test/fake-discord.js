// A small in-memory stand-in for the parts of discord.js the bot touches.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Collection, ChannelType, PermissionsBitField, PermissionFlagsBits: P } = require('discord.js');

process.env.DB_PATH ||= path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'coffee-')), 'coffee.sqlite');

let nextId = 1000;
const id = () => String(++nextId);

// Run every builder's validation, the way sending to Discord would.
function check(payload) {
  if (typeof payload === 'string') return { content: payload };
  const out = { ...payload };
  if (out.embeds) out.embeds = out.embeds.map((x) => (x.toJSON ? x.toJSON() : x));
  if (out.components) out.components = out.components.map((x) => (x.toJSON ? x.toJSON() : x));
  for (const file of out.files || []) if (!fs.existsSync(file.attachment)) throw new Error(`missing asset ${file.attachment}`);
  for (const row of out.components || []) {
    const ids = row.components.map((c) => c.custom_id).filter(Boolean);
    if (row.components.length > 5 || ids.some((x) => x.length > 100)) throw new Error('bad component row');
  }
  if ((out.components || []).length > 5) throw new Error('too many rows');
  return out;
}

function makeWorld(guildId = 'g1') {
  const channels = new Collection();
  const members = new Collection();
  const users = new Collection();
  const roles = new Collection([[guildId, { id: guildId, name: '@everyone', position: 0 }]]);

  const client = {
    user: { id: 'bot', tag: 'Coffee#0000' },
    application: { owner: { id: 'host' } },
    emojis: { cache: new Collection() },
    isReady: () => true,
    channels: { fetch: async (cid) => channels.get(cid) ?? Promise.reject(Object.assign(new Error('Unknown Channel'), { code: 10003 })) },
    users: { fetch: async (uid) => users.get(uid) },
  };

  function addChannel(name, type = ChannelType.GuildText, extra = {}) {
    const messages = new Collection();
    const channel = {
      id: id(), name, type, guildId: guild.id, rawPosition: channels.size, messages_: messages, ...extra,
      toString() { return `<#${this.id}>`; },
      permissionsFor: (member) => (member.permissions.has(P.ManageGuild) || type === ChannelType.GuildCategory || !channel.private
        ? new PermissionsBitField([P.ViewChannel, P.SendMessages]) : new PermissionsBitField()),
      send: async (payload) => {
        const message = { id: id(), ...check(payload), edit: async (p) => Object.assign(message, check(p)) };
        messages.set(message.id, message);
        return message;
      },
      messages: { fetch: async (mid) => messages.get(mid) ?? Promise.reject(Object.assign(new Error('Unknown Message'), { code: 10008 })) },
      delete: async () => channels.delete(channel.id),
    };
    channels.set(channel.id, channel);
    return channel;
  }

  const guild = {
    id: guildId, name: 'Test Café', client,
    emojis: { cache: new Collection() },
    roles: { everyone: { id: guildId }, cache: roles, create: async (o) => { const r = { id: id(), position: 1, ...o }; roles.set(r.id, r); return r; } },
    channels: {
      cache: channels,
      fetch: client.channels.fetch,
      create: async ({ name, type, parent, permissionOverwrites }) => addChannel(name, type, { parentId: parent, overwrites: permissionOverwrites }),
    },
    members: {
      fetch: async (arg) => members.get(typeof arg === 'string' ? arg : arg.user)
        ?? Promise.reject(Object.assign(new Error('Unknown Member'), { code: 10007 })),
    },
  };
  client.guilds = { cache: new Collection([[guildId, guild]]) };

  function addMember(name, { manager = false } = {}) {
    const user = { id: id(), username: name, tag: name, displayName: name, bot: false, displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png' };
    const member = { id: user.id, user, displayName: name, permissions: new PermissionsBitField(manager ? [P.ManageGuild] : []) };
    members.set(user.id, member);
    users.set(user.id, user);
    return member;
  }

  /** A fake interaction. `log` collects everything the bot said back. */
  function interaction(member, channel, { customId, values, command, options = {}, fields } = {}) {
    const log = [];
    const record = (kind) => async (payload) => { log.push({ kind, ...check(payload) }); i.replied = true; };
    const i = {
      client, guild, guildId: guild.id, user: member.user, member, memberPermissions: member.permissions,
      channel, channelId: channel.id, customId, values, commandName: command, log,
      replied: false, deferred: false,
      inGuild: () => true,
      isAutocomplete: () => false,
      isChatInputCommand: () => !!command,
      isRepliable: () => true,
      isFromMessage: () => true,
      options: {
        getString: (n) => options[n] ?? null, getUser: (n) => options[n] ?? null,
        getBoolean: (n) => options[n] ?? null, getInteger: (n) => options[n] ?? null, getSubcommand: () => options.sub,
      },
      fields: { getTextInputValue: (n) => { if (!(n in fields)) throw new Error('no field'); return fields[n]; } },
      reply: record('reply'), update: record('update'), followUp: record('followUp'), editReply: record('editReply'),
      deferReply: async () => { i.deferred = true; }, deferUpdate: async () => { i.deferred = true; },
      showModal: async (modal) => { log.push({ kind: 'modal', modal: modal.toJSON() }); },
    };
    return i;
  }

  return { client, guild, channels, addChannel, addMember, interaction };
}

const text = (entry) => [entry.content, ...(entry.embeds || []).flatMap((x) => [x.title, x.description])].filter(Boolean).join('\n');
const ids = (entry) => (entry.components || []).flatMap((r) => r.components.map((c) => c.custom_id));

module.exports = { makeWorld, text, ids };
