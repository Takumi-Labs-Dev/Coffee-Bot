const { PermissionFlagsBits } = require('discord.js');
const db = require('./db/index.js');

/** Server managers can run every shop in their server. */
const isManager = (permissions) => !!permissions?.has(PermissionFlagsBits.ManageGuild);

const canManageShop = (shop, userId, permissions) => shop.owner_id === userId || isManager(permissions);

const manageableShops = (guildId, userId, permissions) =>
  db.getGuildShops(guildId).filter((s) => canManageShop(s, userId, permissions));

module.exports = { isManager, canManageShop, manageableShops };
