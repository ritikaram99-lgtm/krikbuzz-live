# Krikbuzz Live

**Krikbuzz Live — Every Ball. Every Fan. Every Moment.**
A real-time cricket match centre built for **India AI Open 2026 (Full Stack Developer Track)** featuring a persistent T20 simulator, ordered WebSocket ball replay, cycle-aware over predictions, AI-powered commentary, grounded match Q&A, fan chat moderation, and an installable Offline PWA scorecard.

## Live Deployment

- **Frontend (Render Static Site):** https://krikbuzz-live-web-6ywf.onrender.com
- **Backend API & WebSocket (Render Web Service):** https://krikbuzz-live-sa04.onrender.com
- **Health Endpoint:** https://krikbuzz-live-sa04.onrender.com/api/health → `{ "status": "ok" }`

## Tech Stack

- **Frontend:** React 19, Vite 7, JavaScript (JSX), Tailwind CSS 4, Web Speech API, Web Notifications API, Service Worker + Web App Manifest
- **Backend:** Node.js, Express, `ws` (raw WebSockets), JavaScript (ESM), bcrypt, `jsonwebtoken` (`HS256`)
- **Database & ORM:** PostgreSQL 16, Prisma ORM 6
- **AI Provider:** Google Gemini (`gemini-2.5-flash`) server-side via `fetch` + `AbortController`, with deterministic fallbacks
- **Testing:** Node.js built-in test runner (`node --test`) + Supertest

## Feature Coverage (`M1–M7`, `G1–G2`, Bonus)

| Requirement | Feature | Status | Implementation Highlights |
| :-: | :--- | :--- | :--- |
| **M1** | Auth & Role Enforcement | Implemented & Verified | Signup/login, bcrypt (8+ chars, max 72 UTF-8 bytes), `HS256` JWT, DB-backed `authenticate` + `authorize('FAN' \| 'ADMIN')` |
| **M2** | Live Feed & Scoring | Implemented & Verified | Persistent `Match`/`Ball` models, ACID `recordDelivery`, legal-ball overs, run rate, 3s looping `demo` match, `ADMIN` `POST /api/matches/:id/simulate` |
| **M3** | WebSocket & Replay | Implemented & Verified (Local) | Raw `/ws?matchId=<id>&since=<seq>`, `REPLAYING → liveBuffer → LIVE` zero-gap/zero-dupe handoff, 50-client `<1s` fanout verified locally |
| **M4** | Predictions & Leaderboard | Implemented & Verified | Cycle-aware locking (even on `WIDE`/`NO_BALL`), `@@unique([matchId, cycle, userId, innings, over])`, 10/3/0 scoring, `GET /api/leaderboard` & `GET /api/matches/:id/leaderboard` |
| **M5** | Fan Arena Chat | Implemented & Verified | Persisted `ChatMessage`, 5 msgs / 10s per-user per-match rate limit (`429`), Gemini + deterministic moderation (`422`), live WS `chat` broadcast |
| **M6** | AI Cricket Brain | Implemented & Verified | Smart event-prioritized async commentary, grounded Ask Match Q&A with safe rule caching & guardrails, global `FloatingCricketAI` companion |
| **M7** | Responsive UI & A11y | Implemented & Build-Verified | Daylight broadcast UI, grouped over timeline, clickable recent-ball strip, 375px mobile bottom nav, loading/empty/error/offline states, focus rings |
| **G1** | Redis Multi-Instance Pub/Sub | Deferred | Single-instance in-memory pub/sub (`ARCHITECTURE.md` details 100k-fan scaling path) |
| **G2** | AI Innings Summary | Implemented & Verified | Grounded 3-highlight summary generated once per `(matchId, cycle, innings)` via WS `innings_summary` & `GET /api/matches/:id/summary` |
| **Bonus** | Offline PWA Scorecard | Implemented (Build-Verified) | `manifest.webmanifest`, `sw.js` shell cache, `localStorage` public scoreboard fallback (`Offline · Showing cached score`), conditional `Install App` prompt |
| **Bonus** | Wicket Push & Voice Ask | Implemented (Browser-Dependent) | Web `Notification` API wicket alerts (`MatchCentrePage.jsx`) & Web Speech API voice input (`FloatingCricketAI.jsx`) |

## Project Structure

```text
krikbuzz-live/
  client/          # React + Vite + Tailwind frontend & PWA assets
  server/          # Express + ws + Prisma backend & unit/integration tests
  docs/            # ARCHITECTURE.md, API_CONTRACT.md, design-reference.html
  .env.example     # Environment variable placeholders (no secrets)
  package.json     # Monorepo npm workspaces
```

## Prerequisites

- Node.js 20+ (tested on Node.js v24)
- npm 10+
- Docker Desktop / Docker Engine (for local PostgreSQL via `docker-compose.yml`), or a local PostgreSQL 16+ instance

## Local Setup & Database Migrations

1. **Install dependencies** from the repository root:

   ```bash
   npm install
   ```

2. **Configure environment variables** from [`.env.example`](.env.example):

   ```bash
   cp .env.example .env
   ```

   Update `DATABASE_URL` and set a strong random `JWT_SECRET` (at least 32 characters):

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   All environment variables are documented in [`.env.example`](.env.example):
   - **Backend:** `NODE_ENV`, `PORT`, `CLIENT_URL`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_MS`, `GEMINI_QUOTA_COOLDOWN_MS`, `GEMINI_COMMENTARY_COOLDOWN_MS`, `GEMINI_GLOBAL_BUDGET_PER_MIN`, `GEMINI_MATCH_BUDGET_PER_MIN`, `SEED_ADMIN_PASSWORD` (seed-only)
   - **Frontend (build-time):** `VITE_API_URL` (e.g. `http://localhost:4000/api` locally, or `https://krikbuzz-live-sa04.onrender.com/api` in production)

3. **Start PostgreSQL** and run **Prisma migrations + Client generation**:

   ```bash
   docker compose up -d --wait
   DATABASE_URL="postgresql://postgres:postgres@localhost:5432/krikbuzz_live?schema=public" npm run prisma:migrate --workspace=server
   npm run prisma:generate --workspace=server
   ```

4. **Run development servers** (`http://localhost:5173` & `http://localhost:4000`):

   ```bash
   npm run dev
   ```

## Evaluator Demo Account & Secure Admin Setup

To evaluate the **live deployed site** (`https://krikbuzz-live-web-6ywf.onrender.com`), click **Fan Sign In → Create Fan Account** (or call `POST /api/auth/signup` with a password of at least `8` characters and at most `72` UTF-8 bytes) to register your own `FAN` account.

For **local development**, running the seed script creates the `demo` match and local test accounts (`SEED_ADMIN_PASSWORD` is **required**, 8–72 UTF-8 bytes, and never hardcoded):

```bash
SEED_ADMIN_PASSWORD="your-strong-local-admin-password" npm run seed --workspace=server
```

- **Local Seed FAN Account:** `fan@krikbuzz.demo` / `FanPass2026!` *(created only when `npm run seed` is run locally; not guaranteed to exist in production)*.
- **Local Seed ADMIN Account (`admin@krikbuzz.demo`):** Password is set exclusively via `SEED_ADMIN_PASSWORD`. Existing users in PostgreSQL are never overwritten (`upsert` with `update: {}`).

## AI Features, Gemini Budgets & Fallbacks

- **Smart Commentary (`commentaryService.js`):** Routine deliveries (dots, singles, twos, threes, routine extras) use immediate deterministic commentary (`0` Gemini calls). Wickets, boundaries (`4`/`6`), over-ends, and 50-run milestones prioritize Gemini asynchronously (with `GEMINI_COMMENTARY_COOLDOWN_MS=15000`), never blocking ball persistence or WebSocket fanout.
- **Grounded Ask Match (`askMatchService.js`):** General cricket-rule answers (`Cricket Knowledge`) are cached in memory for reuse; live match statistics and tactical analysis are always computed from PostgreSQL `Match`/`Ball` data and never cached as static text. Out-of-scope questions are refused honestly.
- **Moderation (`moderationService.js`):** Uses Gemini when configured and within budget/cooldown (`HTTP 422` on rejection). When Gemini is unavailable, `localFallbackModeration` enforces explicit high-severity regex rules (violent threats, self-harm, and explicit profanity) rather than full AI semantic moderation, ensuring obvious abuse is still blocked without silently failing open.
- **Budget & 429 Cooldown (`geminiClient.js`):** Enforces `GEMINI_GLOBAL_BUDGET_PER_MIN=12`, `GEMINI_MATCH_BUDGET_PER_MIN=8`, `3000ms` timeouts, and a `60000ms` cooldown after `HTTP 429`. UI badges (`Gemini ✨` vs `Fallback`) always reflect the true response source.

## PWA Installation & Offline Verification

1. Open the production build (`npm run preview --workspace=client` or deployed HTTPS Render Static Site) while online so the Match Centre loads a live scoreboard.
2. Click **Install App** in the header (on supported Chromium desktop/Android browsers) or use **Share → Add to Home Screen** on iOS Safari.
3. Switch the browser/device to **Offline** (DevTools → Network → Offline or Airplane Mode) and reload:
   - `client/public/sw.js` serves the cached app shell (`/` / `index.html`).
   - Match Centre displays the last cached public scoreboard with an **`Offline · Showing cached score`** banner.
   - Authenticated routes (`/api/predictions`, `/api/chat`, `/api/ask`) and `/ws` are never cached by the Service Worker.
4. Re-enable connectivity to resume live REST and WebSocket updates automatically.

## Tests & Build Results

- **Backend Health & Unit Tests** (`cd server && npm run test:unit`): **23/23 passed** across 5 suites (`health.test.js`, `aiServices.test.js`, `authUtils.test.js`, `moderationAndRateLimit.test.js`, `scoring.test.js`).
- **Full Backend Suite (Unit + PostgreSQL Integration)** (`cd server && npm test` with PostgreSQL 16 running): **50/50 passed** across 11 suites (prior to Sprint Tasks 1–2 frontend/seed updates; integration suites require an active PostgreSQL database at `DATABASE_URL`).
- **Frontend Production Build** (`cd client && npm run build`): **Passed** (`55` modules transformed, emits `dist/manifest.webmanifest`, `dist/sw.js`, and `dist/icon.svg`).

## AI Tool Usage Disclosure

- **Runtime AI:** Google Gemini (`gemini-2.5-flash`) is used server-side for live high-value ball commentary, chat moderation, grounded Ask Match Q&A, and 3-highlight innings summaries, with deterministic fallbacks when unconfigured or rate-limited.
- **Development Assistance:** Built incrementally with AI-assisted code generation, security audits, and automated test authoring; all code, migrations, builds, and tests were reviewed and executed against the local toolchain.

## Known Limitations & Deferred Features

- **Single-Instance Architecture (`G1` Deferred):** WebSocket subscriptions, rate-limit windows, simulator state, and AI budgets live in Node.js memory (suitable for a single Render Web Service instance; multi-instance scaling requires Redis).
- **Browser-Dependent Bonuses:** `beforeinstallprompt`, Web `Notification` API (wicket push), and Web Speech API (voice Ask Match) depend on browser/OS support and HTTPS permissions.
- **Live Gemini Quota:** Live `Gemini ✨` responses require an active `GEMINI_API_KEY` with available quota; otherwise the app operates cleanly in labeled `Fallback` mode.
