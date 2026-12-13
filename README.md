<div align="center">

<img src="assets/brand/banner.png" width="100%" alt="Coffee" />

# Coffee

**A cozy Discord shop bot with tickets, dropdown vouches and a web dashboard.**

</div>

## What it does

- **Live menu** in Discord that updates after every sale and restock
- **Private tickets**, one open ticket per buyer per shop
- **Dropdown vouches**: pick items and quantities; the total fills itself in; the other side confirms
- **Any number of servers**, each with one or more sellers, kept separate
- **Dashboard** with Discord sign-in links (no passwords) and channel dropdowns (no IDs to copy)

## Requirements

Coffee runs **only in Docker**. By default the dashboard is reachable **only on this computer** at <http://localhost:3002>, and you can opt in to [sharing it on your network](#share-on-your-network-optional). You do not need Node.js installed.

| Part | How it runs |
| --- | --- |
| **Dashboard** (web UI) | Port **3002** in the container, published as `127.0.0.1:3002` by default (loopback only, not exposed to your network) |
| **Discord bot** | No port. It connects *out* to Discord over HTTPS. |

The bot and dashboard run in the same container. Running `node index.js` or `npm start` outside Docker is blocked on purpose.

## Setup

### 1. Install Docker

| System | Command |
| --- | --- |
| **Windows 10/11** | PowerShell **as administrator**: `.\scripts\install-docker.ps1`, then **restart** and open Docker Desktop once until it says "Engine running". |
| **Linux** | `bash scripts/install-docker.sh`, then log out and back in. |
| **macOS** | `brew install --cask docker`, then open Docker Desktop once. |

Check it works: `docker --version` and `docker compose version`.

### 2. Get the code

```bash
git clone https://github.com/Takumi-Labs-Dev/Coffee-Bot.git
cd Coffee-Bot
```

### 3. Create the Discord application

At <https://discord.com/developers/applications> create (or open) your application.

- **Bot** → **Reset Token** → copy it. No privileged intents are needed.
- **Bot** → turn **Public Bot** on if other people should be able to add it to their servers.

### 4. Configure and start

```bash
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
# open .env and paste your token after BOT_TOKEN=
docker compose up -d --build
docker compose logs -f      # shows the invite link (Ctrl+C to stop watching)
```

On Windows you can instead double-click **`start.bat`** (with Docker Desktop running). It asks for your bot token (paste it and press Enter), writes `.env`, starts Coffee, shows your invite link and opens the dashboard. Run it again any time to change settings; press Enter to keep a value.

Then:

1. Optional, once: `docker compose exec coffee npm run brand` renames the bot to **Coffee** and uploads its avatar and banner.
2. Open the invite link from the logs, add the bot to a server, and run `/setup`.
3. Add items with `/item add`, or run `/dashboard` in Discord and open the sign-in link **on this computer**.

The dashboard is at <http://localhost:3002>. Sign-in is by one-time `/dashboard` link (no passwords), and the link only works on the computer running Docker.
Slash commands register automatically; new global commands can take a few minutes to appear.

The container restarts by itself after a reboot (`restart: unless-stopped`) as long as Docker starts with the computer.

## Share on your network (optional)

To let another device on your Wi-Fi/LAN open the dashboard, add these to `.env` (use your PC's address from `ipconfig`; `start.bat` can do this for you):

```
DASHBOARD_BIND=0.0.0.0
PUBLIC_URL=http://192.168.1.24:3002
```

Then allow the port through your firewall and run `docker compose up -d`. `PUBLIC_URL` must be the address people type in the browser, because `/dashboard` sign-in links are built from it. With a non-local `PUBLIC_URL`, `/dashboard` hands a sign-in link to every seller and server manager instead of only the bot's owner, and the dashboard uses plain HTTP, so only do this on a network you trust and remove the two lines when you are done.

## Everyday commands

| Task | Command |
| --- | --- |
| See logs / invite link | `docker compose logs -f coffee` |
| Restart | `docker compose restart` |
| Update | `git pull && docker compose up -d --build` |
| Stop | `docker compose down` |
| Back up | copy the `data/` folder (while the bot is stopped, or after a restart) |

All data (database, session secret) lives in `./data`, which is mounted into the container.

## Troubleshooting

- **Port 3002 is already in use**: stop whatever uses it, or set `HOST_PORT=3010` in `.env` (and `PUBLIC_URL` too if you share on your network), then run `docker compose up -d`. `start.bat` can do this for you.
- **`BOT_TOKEN is missing`**: `.env` is missing or the token is empty. Edit it and run `docker compose up -d`.
- **Dashboard will not open**: check `docker compose ps` shows `healthy`, and that you are on the same computer as Docker (or that network sharing is on, see below).
- **Other devices can't connect**: check `docker compose ps` shows `0.0.0.0:<port>`, that the firewall allows the port, and that your network profile is Private.
- **Always-on host**: keep the computer awake (disable sleep and lid-close sleep) while the bot is in use.

## Commands

| Command | Who | What |
| --- | --- | --- |
| `/setup [seller]` | Manage Server | Create channels, ping role, menu and order buttons |
| `/seller add / remove / list` | Manage Server | Manage shops |
| `/item add / edit / remove / list` | Sellers, managers | Manage the menu in Discord |
| `/dashboard` | Sellers, managers | One-time sign-in link (10 minutes) |
| `/post-shop` | Sellers, managers | Post a fresh menu |
| `/ticket-panel` | Sellers, managers | Post the order buttons here |
| `/manual-log buyer [date]` | Sellers, managers | Log an outside sale with the dropdowns |
| `/help` | Everyone | Quick guide |

## How a vouch works

1. Buyer presses **Order** → a private ticket opens.
2. Seller (or buyer) presses **Fill order / vouch** and picks from the dropdown.
3. Whoever did not fill it presses **Confirm & vouch**.
4. Stock drops, and the vouch, receipt and stock notice are posted.

## Upgrading from Ebisu

Your items, channels, tickets and sales history carry over. Password logins are replaced by `/dashboard`.

**Do this before removing the old container**, because the old setup kept recent writes inside it:

```bash
docker exec ebisu node -e "require('/app/bot/db/index.js').db.pragma('wal_checkpoint(TRUNCATE)')"
docker stop ebisu
```

Then, in the project folder:

```bash
mkdir data
cp database.sqlite data/coffee.sqlite     # keep the original as a backup
docker rm ebisu
```

Set `GUILD_ID` in `.env` to your server's ID, and start Coffee. On first start the database is upgraded and a copy is kept at `data/coffee.sqlite.v1-backup`.
Migrated shops have no seller assigned yet: use `/seller add member:@them shop:<name>`.

## Development

Everything runs through Docker; change code, then rebuild.

```bash
docker compose up -d --build
```

Tests only need Node 22 (`npm ci && npm test`); they never start the bot. `npm run assets` redraws the pixel art (needs Python + Pillow).

Fonts: Pixelify Sans and Nunito (SIL Open Font License, see `dashboard/public/assets/fonts`).

## License

Private — All rights reserved © Takumi Labs
