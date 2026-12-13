// One-off: renames your bot to Coffee and uploads the pixel avatar and banner.  npm run brand
const path = require('path');
const { Client, GatewayIntentBits, Events } = require('discord.js');
const { ROOT } = require('../bot/config.js');

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once(Events.ClientReady, async () => {
  const steps = [
    ['username', () => client.user.username === 'Coffee' || client.user.setUsername('Coffee')],
    ['avatar', () => client.user.setAvatar(path.join(ROOT, 'assets', 'brand', 'avatar.png'))],
    ['banner', () => client.user.setBanner(path.join(ROOT, 'assets', 'brand', 'banner.png'))],
  ];
  for (const [name, run] of steps) {
    try { await run(); console.log(`${name}: done`); }
    catch (err) { console.log(`${name}: failed (${err.message}). You can set it by hand in the Developer Portal.`); }
  }
  await client.destroy();
});
client.login(process.env.BOT_TOKEN);
