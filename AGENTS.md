# AGENTS.md

> Operational and architectural guidelines for AI agents and automated tools working on the `homelab-browser-bot` repository.

---

## 1. Project Overview & Philosophy

`homelab-browser-bot` is a resource-optimized, decoupled web automation bot designed for homelab environments (e.g., Proxmox LXC / Docker).

### Core Architectural Principles
1. **Decoupled Browser Execution**: The bot process is ultra-lightweight (<50MB RAM). **NEVER** install or bundle heavy browser binaries (`puppeteer`, `playwright-core`, Chromium binaries) into this application. All browser rendering is offloaded to a separate Browserless container via REST API calls.
2. **Zero External Runtime Dependencies**: Maximize the use of **Bun 1.4+ native APIs**:
   - `Bun.cron` for job scheduling (do NOT add `node-cron` or `cron`).
   - `bun:sqlite` for persistent state & snapshot diffing (do NOT add `better-sqlite3` or `sqlite3`).
   - Native `fetch`, `FormData`, and `Blob` for HTTP and multipart webhook payloads.
3. **Resilience & Fault Tolerance**:
   - All network calls to Browserless must use explicit timeouts via `AbortSignal.timeout(ms)`.
   - All cron tasks must handle errors gracefully with `try/catch` blocks so one failing task does not crash the bot process.

---

## 2. Tech Stack & Environment

| Component | Technology | Notes |
| :--- | :--- | :--- |
| **Runtime** | Bun 1.4+ | `bun run`, `bun --watch`, `Bun.cron` |
| **Language** | TypeScript 5+ | ESM modules, strict type checking |
| **Browser Engine** | Browserless (Chromium) | Runs on Docker / Proxmox LXC |
| **Database** | SQLite via `bun:sqlite` | Local file at `./data/homelab.db` |
| **Notifications** | Discord Webhook | Multi-part form support for PNG buffers |

---

## 3. Directory Layout & Module Responsibilities

```
homelab-browser-bot/
├── docker-compose.yml       # Browserless container configuration (shm_size, healthcheck)
├── package.json             # Scripts and @types/bun dev dependency
├── tsconfig.json            # Strict TypeScript configuration
├── .env.example             # Example environment variables
├── index.ts                 # Root delegate entry point (imports ./src/index)
├── src/
│   ├── index.ts             # Task orchestrator & Bun.cron schedules
│   ├── cli.ts               # CLI management & diagnostics tool (bun run cli)
│   ├── browserless.ts       # Browserless REST API client (/scrape, /screenshot, /content, /function)
│   ├── cookie-sync.ts       # CDP tool to sync Naver login cookies from local Chrome
│   ├── utils.ts             # SQLite DB setup, settings store & Discord webhook dispatcher
│   └── tasks/               # Specialized monitoring tasks
│       └── naver.ts         # Naver SmartStore price monitor & session expiration handler
└── data/                    # Local SQLite database directory (gitignored)
```

### Module Guide
- **`src/cli.ts`**:
  - Unified CLI tool for manual operations: `bun run cli status|sync|check|screenshot|list`.
- **`src/browserless.ts`**:
  - `BrowserlessClient`: Encapsulates HTTP communication with Browserless endpoints (`/content`, `/scrape`, `/screenshot`, `/function`).
  - Supports optional token authentication (`?token=...`) and configurable timeouts.
- **`src/cookie-sync.ts`**:
  - Connects to local Chrome remote debugging port (`9222`) via DevTools Protocol WebSocket.
  - Automatically updates `.env` and SQLite `settings` table with active `NID_AUT` and `NID_SES` tokens.
- **`src/tasks/naver.ts`**:
  - Monitors personalized member/coupon prices and detects session expiration.
  - Automatically notifies Discord when session expires or recovers.
- **`src/utils.ts`**:
  - Automatically ensures `./data` exists, initializes `site_snapshots` and `settings` tables.
  - `sendWebhook(content, fileBuffer?, filename?)`: Dispatches text or image attachments to Discord.
- **`src/index.ts`**:
  - Registers scheduled cron jobs using `Bun.cron`.
  - Coordinates tasks and snapshot persistence.

---

## 4. Development & Workflow Commands

```bash
# Install development dependencies
bun install

# Run the CLI tool for diagnostics & testing
bun run cli status
bun run cli sync
bun run cli check <url>

# Run typecheck & linter
bun x tsc --noEmit
bun run lint
bun run lint:fix

# Run the bot in production mode
bun start

# Run the bot with hot-reloading (development)
bun dev
```

---

## 5. Coding Standards & Guidelines

### TypeScript & Strict Typing
- Keep `tsconfig.json` settings (`strict: true`, `noUncheckedIndexedAccess: true`) satisfied.
- Always provide explicit interfaces for payload and response objects (e.g., `ScrapePayload`, `ScrapeResult`, `ScreenshotOptions`).

### SQLite Database Operations
- Always use parameterized queries to prevent injection attacks and syntax errors:
  ```typescript
  // Preferred
  db.query("SELECT last_value FROM site_snapshots WHERE key = ?").get(key);
  db.run("INSERT INTO site_snapshots (key, last_value) VALUES (?, ?)", [key, value]);
  ```

### Adding New Scraping Tasks
1. Write an `async` task function inside `src/index.ts` (or a dedicated module under `src/tasks/` if scaling).
2. Wrap the logic in `try ... catch` and log descriptive error messages with `console.error`.
3. Register the schedule using standard 5-part cron syntax with `Bun.cron`:
   ```typescript
   Bun.cron("*/15 * * * *", myScheduledTask); // Runs every 15 minutes
   ```

### Sensitive Data & Environment Variables
- **NEVER** hardcode private IP addresses, API keys, or Webhook URLs in source code.
- Always load configuration via `process.env.*` with safe fallback defaults for public repositories.
- Keep `.env` gitignored and maintain `.env.example` in sync when adding new variables.

---

## 6. Docker & Browserless Host Guidelines

When troubleshooting or updating [docker-compose.yml](file:///Users/iceship/code/iceship/homelab-browser-bot/docker-compose.yml):
- Keep `shm_size: '2g'` configured to prevent Chromium rendering crashes.
- Ensure resource limit flags (`MAX_CPU_PERCENT`, `MAX_MEMORY_PERCENT`, `CONCURRENT`) are preserved to protect homelab host resources.
- If token authentication is enabled in Browserless, update `healthcheck` to include `?token=${BROWSERLESS_TOKEN}`.
