# 🌐 Homelab Browser Bot

[![Bun](https://img.shields.io/badge/Bun-1.4+-black?logo=bun)](https://bun.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-blue?logo=typescript)](https://www.typescriptlang.org/)
[![Docker](https://img.shields.io/badge/Docker-Browserless-2496ED?logo=docker)](https://www.browserless.io/)
[![SQLite](https://img.shields.io/badge/SQLite-Native_bun:sqlite-003B57?logo=sqlite)](https://bun.com/docs/api/sqlite)

A lightweight, resource-efficient web scraping and snapshot automation bot for Homelab environments. Built with **Bun 1.4** native features (`Bun.cron`, `bun:sqlite`, native `fetch`) and an isolated **Browserless (Chromium)** instance running on Docker / Proxmox LXC.

---

## 🏛️ Architecture

Traditional headless browser setups (Puppeteer / Playwright) bundled directly in the bot process consume significant CPU and RAM (500MB~1GB+). 

**Homelab Browser Bot decouples execution from browser rendering:**
- **Bot Process (Bun 1.4)**: Ultra-lightweight runner (< 50MB RAM) managing schedules, state snapshots, and notifications with zero runtime dependencies.
- **Rendering Engine (Browserless Container)**: Dedicated headless Chromium instance running on Docker / Proxmox LXC, handling JavaScript rendering and screenshots on demand via REST APIs.

```mermaid
flowchart LR
    subgraph Host["🏠 Homelab Host / VM / LXC"]
        Bot["🤖 Bun 1.4 Bot\n(bun:sqlite + Bun.cron)"]
        DB[("💾 SQLite\n(data/homelab.db)")]
        Bot <--> DB
    end

    subgraph LXC["📦 Proxmox LXC / Docker"]
        BL["🌐 Browserless\n(Chromium Headless)"]
    end

    subgraph External["🌍 External Web & Notifications"]
        Web["🌐 Target Websites\n(SPA / Dynamic Content)"]
        Discord["📢 Discord Webhook"]
    end

    Bot -- "1. REST Request (/scrape, /screenshot)" --> BL
    BL -- "2. Headless Render" --> Web
    BL -- "3. Scraped Data / Image Buffer" --> Bot
    Bot -- "4. Notify on Changes" --> Discord
```

---

## ✨ Features

- **🚀 Zero External Runtime Dependencies**: Built purely on Bun 1.4 built-ins (`Bun.cron`, `bun:sqlite`, native `fetch`, `FormData`).
- **🔄 Dynamic SPA Scraping**: Seamlessly extracts DOM elements from JavaScript-heavy websites using Browserless `/scrape`.
- **📸 High-Resolution Screenshots**: Captures automated dashboards and charts (e.g., Grafana, Uptime Kuma) via `/screenshot`.
- **💾 Persistent Change Detection**: Compares latest values against local SQLite snapshot storage to notify only on genuine changes.
- **🔔 Rich Webhook Alerts**: Sends instant Discord notifications with text and PNG binary image attachments.
- **🛡️ Fault Tolerant**: Configured with request timeouts (`AbortSignal.timeout`), health checks, and shared memory (`shm_size: 2g`) safeguards.

---

## 📁 Project Structure

```
homelab-browser-bot/
├── docker-compose.yml       # Browserless container configuration
├── package.json             # Bun project definition & scripts
├── tsconfig.json            # TypeScript configuration
├── .env.example             # Environment variable template
├── index.ts                 # Root entry point
├── src/
│   ├── index.ts             # Main scheduler & task definitions
│   ├── browserless.ts       # Browserless REST API client wrapper
│   └── utils.ts             # SQLite initialization & Discord webhook helper
└── data/                    # SQLite database storage (gitignored)
```

---

## 🚀 Quick Start

### 1. Prerequisites

- [Bun 1.4+](https://bun.com) installed on your machine or host.
- [Docker & Docker Compose](https://docs.docker.com/compose/) installed on your host or Proxmox LXC.

### 2. Configure Environment

Copy the example configuration:

```bash
cp .env.example .env
```

Edit `.env`:

```env
# Discord Webhook URL for alert delivery
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/YOUR/WEBHOOK/URL

# Optional: Active Naver Login Cookies
NAVER_NID_AUT="your_nid_aut"
NAVER_NID_SES="your_nid_ses"
```

### 3. Deploy via Docker Compose / Portainer (Production)

To run the entire stack (Browserless + Bun 1.4 Bot Daemon) on Docker or Portainer:

```bash
docker compose up -d --build
```

*In Portainer: Simply create a new **Stack**, paste `docker-compose.yml`, define your environment variables, and click **Deploy the stack**.*

### 4. Local Development (Host Mode)

If you prefer to run the bot directly on your machine with hot-reloading:

```bash
# 1. Start only Browserless
docker compose up -d browserless

# 2. Run the bot locally
bun install
bun dev
```

---

## 🛠️ CLI Management Tool (`bun run cli`)

A dedicated CLI is included for testing, inspecting status, and syncing sessions without running raw one-liner commands:

```bash
# Check system status (Browserless health, cookies, snapshots, Discord webhook)
bun run cli status

# Sync login cookies from local Chrome (CDP port 9222)
bun run cli sync

# Immediately check any target URL or Naver product price
bun run cli check https://brand.naver.com/lottechilsung/products/10566042831

# Capture an instant screenshot of any webpage
bun run cli screenshot https://news.ycombinator.com hn.png

# List all stored snapshots in SQLite
bun run cli list

# Test Discord Webhook delivery
bun run cli test:webhook "Hello from Homelab Bot!"
```

## 🍪 Authenticated & Membership Scraping (Naver / SmartStore)

This bot supports monitoring personalized prices (e.g., Naver Plus Membership discounts, Gold grade coupons, store coupons) by injecting active login session cookies (`NID_AUT`, `NID_SES`).

### 1. Automatic Cookie Sync via Chrome Remote Debugging (CDP)

When your login session expires or upon initial setup, you can automatically sync cookies from your local Chrome with a single command:

1. Launch Chrome with the remote debugging port enabled:
   ```bash
   # macOS
   /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222 &
   ```
2. Run the sync command:
   ```bash
   bun run sync:cookies
   ```
   *This automatically extracts the active session cookies and securely saves them to SQLite and `.env`.*

### 2. Session Expiration Alerts

If a monitored site's login session expires, the bot automatically detects it and delivers an instant alert to your Discord channel with instructions to re-sync.

---

## ⚙️ Proxmox LXC Tuning Tips

If you run Docker and Browserless inside a **Proxmox LXC container**, ensure the following configurations for optimal stability:

1. **Enable Nesting**:
   - Proxmox Web GUI $\to$ `LXC Container` $\to$ `Options` $\to$ `Features` $\to$ Check **`Nesting: 1`**.
2. **Allocate Adequate Shared Memory (`/dev/shm`)**:
   - Chromium heavily utilizes shared memory. The provided [docker-compose.yml](file:///Users/iceship/code/iceship/homelab-browser-bot/docker-compose.yml) includes `shm_size: '2g'` to eliminate blank screenshot bugs and tab crashes.
3. **Resource Guardrails**:
   - Built-in flags (`MAX_CPU_PERCENT=90`, `MAX_MEMORY_PERCENT=90`, `CONCURRENT=5`) prevent rogue browser processes from starving the host system.

---

## 🛠️ Adding Custom Scraping Jobs

To add a new scheduled task, define your logic under `src/tasks/` and register the schedule in [src/index.ts](file:///Users/iceship/code/iceship/homelab-browser-bot/src/index.ts) with `Bun.cron`:

```typescript
import { monitorNaverProduct } from "./tasks/naver";

// Monitor every 30 minutes
Bun.cron("*/30 * * * *", async () => {
  await monitorNaverProduct("https://brand.naver.com/...", "my_product_key");
});
```

---

## 📄 License

MIT License. Feel free to use and customize for your own homelab setup!
