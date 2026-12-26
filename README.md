# krikbuzz-live

**Krikbuzz Live — Every Ball. Every Fan. Every Moment.**
A real-time cricket match centre built for **India AI Open 2026 (Full Stack Developer Track)** featuring a persistent T20 simulator, ordered WebSocket ball replay, cycle-aware over predictions, and AI-powered commentary, chat moderation, and match Q&A.

## Feature Status

| Feature | Status | Notes |
| --- | --- | --- |
| JWT Auth & `FAN`/`ADMIN` RBAC | Implemented | bcrypt hashing, DB-backed `authenticate` + `authorize` |
| Live Match Centre & Simulator | Implemented | Continuous `demo` match, 3s ticks, ACID Prisma transactions |
| WebSocket Live + Replay (`/ws`) | Implemented | Zero-gap, zero-duplicate `since=<seq>` recovery; 50-client <1s SLA |
| Over Predictions & Leaderboard | Implemented | Cycle-aware locking, 10/3/0 scoring, deterministic SQL leaderboard |
| Fan Arena (Live Chat) | Implemented | PostgreSQL persistence, 5 msgs/10s rate limit, AI moderation (`422`) |
| AI Commentary & Ask the Match | Implemented | Async Gemini commentary, grounded Q&A, deterministic fallbacks |
| AI Innings Summary (G2) | Implemented | 3-highlight summary on innings end via WS + `GET /api/matches/:id/summary` |
| Wicket Alerts & Voice Ask (Bonus) | Implemented | Browser Notification + in-app alert; Web Speech API voice input |
| Multi-instance Redis Pub/Sub (G1) | Deferred | Single-instance in-memory pub/sub; documented in `ARCHITECTURE.md` |

## Safe Test Login Accounts

For local evaluation, seed the demo match and local test accounts (`SEED_ADMIN_PASSWORD` is required and never hardcoded):

```bash
SEED_ADMIN_PASSWORD="your-strong-local-admin-password" npm run seed --workspace=server
```

| Role | Email | Password |
| --- | --- | --- |
| `FAN` | `fan@krikbuzz.demo` | `FanPass2026!` |
| `ADMIN` | `admin@krikbuzz.demo` | Set via `SEED_ADMIN_PASSWORD` (not stored in repo) |

## Tech Stack

- **Frontend:** React, Vite, JavaScript, Tailwind CSS
- **Backend:** Node.js, Express, JavaScript
- **Database & ORM:** PostgreSQL, Prisma ORM
- **Testing:** Node.js built-in test runner (`node --test`) + Supertest

## Project Structure

```text
krikbuzz-live/
  client/          # React + Vite frontend
  server/          # Express + Prisma backend
  docs/            # Architecture and API documentation
  .env.example     # Environment variable placeholders
  package.json     # Monorepo workspace scripts
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/API_CONTRACT.md](docs/API_CONTRACT.md) for details.

## Prerequisites

- Node.js 20+ (tested on Node.js v24)
- npm 10+
- Docker Desktop / Docker Engine (for local PostgreSQL via `docker-compose.yml`), or a local PostgreSQL 16+ instance

## Installation

1. Install all workspace dependencies from the repository root:

   ```bash
   npm install
   ```

2. Create a local environment file from the template:

   ```bash
   cp .env.example .env
   ```

   Update `DATABASE_URL` and set a strong random `JWT_SECRET` in `.env` (for example: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).

3. Start PostgreSQL with Docker Compose:

   ```bash
   docker compose up -d --wait
   ```

4. Run Prisma migrations and generate the Prisma Client:

   ```bash
   DATABASE_URL="postgresql://postgres:postgres@localhost:5432/krikbuzz_live?schema=public" npm run prisma:migrate --workspace=server
   npm run prisma:generate --workspace=server
   ```

## Development

Run both the frontend and backend development servers together:

```bash
npm run dev
```

Or run them individually:

- **Backend API** (`http://localhost:4000`):
  ```bash
  npm run dev:server
  ```
- **Frontend App** (`http://localhost:5173`):
  ```bash
  npm run dev:client
  ```

### Health Check

```bash
curl http://localhost:4000/api/health
```

Expected response:

```json
{ "status": "ok" }
```

## Features

- **Live Match Centre:** Continuous T20 demo simulator (`id: "demo"`), real-time scoreboard, ball-by-ball feed, and ordered WebSocket replay-to-live delivery (`/ws?matchId=<id>&since=<seq>`).
- **Over Predictions & Leaderboard:** `FAN`-only cycle-aware over predictions (`0-5`, `6-10`, `11+`), atomic scoring (`10` / `3` / `0` pts), and SQL-aggregated leaderboard.
- **Fan Arena:** Match-scoped live chat persisted in PostgreSQL, per-user per-match rate limiting (`5` msgs / `10s`), and AI moderation.
- **AI Cricket Brain:** Async ball-by-ball AI commentary and match-grounded Ask the Match Q&A powered by Gemini (`GEMINI_API_KEY`), with deterministic fallbacks when unavailable.

## AI Usage Log

- **Runtime AI Provider (`gemini-2.5-flash`):** Used server-side via `server/src/services/geminiClient.js` for:
  - Ball-by-ball live commentary (`commentaryService.js`) with deterministic fallback.
  - Fan chat moderation (`moderationService.js`, returning `422` on blocked content) with keyword fallback.
  - Grounded match Q&A (`askMatchService.js`) and 3-highlight innings summaries (`inningsSummaryService.js`).
- **Development Assistance:** Built incrementally across Milestones 1–10 with AI-assisted code generation, security audits, and automated test authoring; all endpoints, migrations, and builds were verified locally against PostgreSQL 16.

## Testing & Build

Run backend tests:

```bash
npm test
```

Build the frontend for production:

```bash
npm run build
```

## Deployment

1. Set production environment variables on your host:
   - `NODE_ENV=production`
   - `PORT=4000`
   - `CLIENT_URL` (production frontend origin for CORS)
   - `DATABASE_URL` (PostgreSQL 16+ connection string)
   - `JWT_SECRET` (32+ char random secret)
   - `GEMINI_API_KEY` (optional; backend-only, enables live Gemini AI)
   - `VITE_API_URL` (production `/api` URL baked into `npm run build`)
2. Apply database migrations and generate Prisma Client:
   ```bash
   npx --workspace=server prisma migrate deploy
   npm run prisma:generate --workspace=server
   ```
3. Build `client/` (`npm run build`), start `server/` (`npm start --workspace=server`), and configure your reverse proxy to forward both `/api` and WebSocket `Upgrade` traffic for `/ws`.
