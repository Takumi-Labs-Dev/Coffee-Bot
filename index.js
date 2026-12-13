const fs = require('fs');
if (!process.env.RUNNING_IN_DOCKER && !fs.existsSync('/.dockerenv')) {
  console.error('Coffee only runs in Docker. Start it with:  docker compose up -d --build');
  process.exit(1);
}

const { PORT, PUBLIC_URL } = require('./bot/config.js');

if (!process.env.BOT_TOKEN) {
  console.error('BOT_TOKEN is missing. Copy .env.example to .env and paste your bot token into it.');
  process.exit(1);
}

const db = require('./bot/db/index.js');
const { createClient, inviteUrl } = require('./bot/index.js');
const { createDashboard } = require('./dashboard/server.js');

const client = createClient();
const server = createDashboard(client, { inviteUrl: () => inviteUrl(client) })
  .listen(PORT, '0.0.0.0', () => console.log(`\n  Open your dashboard:  ${PUBLIC_URL}\n  To sign in, type /dashboard in your Discord server.\n`));

client.login(process.env.BOT_TOKEN).catch((err) => {
  console.error(`Discord login failed: ${err.message}`);
  process.exit(1);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    server.close();
    await client.destroy();
    db.db.close(); // flushes the write-ahead log into the database file
    process.exit(0);
  });
}
process.on('unhandledRejection', (err) => console.error('[unhandled]', err));
