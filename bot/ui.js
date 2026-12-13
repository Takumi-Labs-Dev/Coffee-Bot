// The Coffee look: colours, pixel banners and pixel application emojis.
const fs = require('fs');
const path = require('path');
const { EmbedBuilder, AttachmentBuilder, MessageFlags } = require('discord.js');
const { ROOT } = require('./config.js');

const COLORS = { coffee: 0x7a4a2e, latte: 0xd9a874, honey: 0xeab54d, sage: 0x8fa86e, berry: 0xc4544e };
const FALLBACK = {
  mug: '☕', bean: '🫘', cart: '🛒', star: '⭐', lock: '🔒', note: '📝', check: '✅', cross: '❌',
  bell: '🔔', help: '❓', shop: '🏪', receipt: '🧾', gear: '⚙️', heart: '❤️', leaf: '🌿',
};
const custom = new Map();

/** Emoji as message text. */
const e = (name) => custom.get(name)?.toString() ?? FALLBACK[name];
/** Emoji for a button or select option. */
const be = (name) => (custom.has(name) ? { id: custom.get(name).id, name: custom.get(name).name } : { name: FALLBACK[name] });

// Uploads the pixel emojis once; they are owned by the bot so they work in every server.
async function loadEmojis(client) {
  try {
    const existing = await client.application.emojis.fetch();
    for (const name of Object.keys(FALLBACK)) {
      const emojiName = `coffee_${name}`;
      const found = existing.find((x) => x.name === emojiName);
      const file = path.join(ROOT, 'assets', 'emojis', `${emojiName}.png`);
      if (found) custom.set(name, found);
      else if (fs.existsSync(file)) custom.set(name, await client.application.emojis.create({ attachment: file, name: emojiName }));
    }
  } catch (err) {
    console.warn('[ui] Could not load pixel emojis, using standard ones:', err.message);
  }
}

/** A themed embed with a pixel banner. Spread the result into a message payload. */
function card(banner, { title, description, fields, color = COLORS.coffee, footer = 'Coffee', timestamp = false } = {}) {
  const embed = new EmbedBuilder().setColor(color).setFooter({ text: footer });
  if (title) embed.setTitle(title);
  if (description) embed.setDescription(description);
  if (fields?.length) embed.addFields(fields);
  if (timestamp) embed.setTimestamp();
  if (!banner) return { embeds: [embed], files: [] };
  embed.setImage(`attachment://${banner}.png`);
  return { embeds: [embed], files: [new AttachmentBuilder(path.join(ROOT, 'assets', 'discord', `${banner}.png`), { name: `${banner}.png` })] };
}

const ephemeral = (content, extra = {}) => ({ content, flags: MessageFlags.Ephemeral, ...extra });

const UNICODE_EMOJI = /^(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*)$/u;
/** A seller-typed emoji that Discord will accept on a dropdown option, or undefined. */
function optionEmoji(text, client) {
  const m = String(text || '').match(/^<(a?):(\w+):(\d+)>$/);
  if (m) return client.emojis.cache.has(m[3]) ? { id: m[3], name: m[2], animated: !!m[1] } : undefined;
  return UNICODE_EMOJI.test(text || '') ? { name: text } : undefined;
}

module.exports = { COLORS, e, be, loadEmojis, card, ephemeral, optionEmoji };
