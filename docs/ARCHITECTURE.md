# Krikbuzz Live — Architecture

## Overview

**Krikbuzz Live** is a real-time cricket match centre built for the **India AI Open 2026 (Full Stack Developer track)**. The repository is organized as a JavaScript monorepo using npm workspaces with a clear separation between the frontend client, backend API server, and documentation.

```
krikbuzz-live/
  client/     # React + Vite + Tailwind CSS SPA
  server/     # Node.js + Express + Prisma ORM API
  docs/       # Architecture and API contract documentation
```

## 1. Frontend (`client/`)

- **Stack:** React 19, Vite, JavaScript (no TypeScript), Tailwind CSS v4.
- **Responsibilities:**
  - Render the user interface, match centre views, and interactive fan features.
  - Communicate with the backend REST API (proxied via `/api` in Vite during development) and, in later phases, subscribe to live WebSocket channels.
- **Directory Layout:**
  - `src/pages/` — Route-level page components (currently `HomePage.jsx`).
  - `src/components/` — Reusable UI components.
  - `src/hooks/` — Custom React hooks (e.g., data fetching, WebSocket subscriptions).
  - `src/services/` — HTTP and WebSocket client wrappers.
  - `src/context/` — React context providers (auth, live match state).
  - `src/utils/` — Pure formatting and helper functions.

## 2. Backend (`server/`)

- **Stack:** Node.js (ESM), Express, JavaScript, Prisma ORM.
- **Responsibilities:**
  - Expose RESTful endpoints under `/api/*`.
  - Enforce validation, error handling, and business logic cleanly separated into routes, controllers, and services.
- **Directory Layout:**
  - `src/app.js` — Configures the Express application (CORS, JSON parsing, API routes, 404 and error middleware) without binding a port, making it directly importable for automated tests.
  - `src/server.js` — Entry point that loads configuration and starts the HTTP server with graceful shutdown handling.
  - `src/config/` — Environment variable loading and shared configuration (`env.js`).
  - `src/routes/` — Express routers mapping paths to controllers.
  - `src/controllers/` — Request/response handlers.
  - `src/services/` — Domain logic and database/external service orchestration.
  - `src/middleware/` — Cross-cutting middleware (`notFound.js`, `errorHandler.js`).
  - `src/utils/` — Shared backend utilities.
  - `tests/` — Automated API tests using Node's built-in test runner (`node --test`) and `supertest`.

## 3. Database (`server/prisma/`)

- **Stack:** PostgreSQL 16 + Prisma ORM (`server/prisma/schema.prisma`, `server/src/config/prisma.js`).
- **Models Implemented (Milestone 2):**
  - `User` — Accounts with `Role` (`FAN`, `ADMIN`), normalized unique `email`, and bcrypt `passwordHash`.
  - `Match` — Cricket match record with `MatchStatus` (`UPCOMING`, `LIVE`, `COMPLETED`).
  - `Ball` — Ball-by-ball delivery linked to `Match`, with `@@unique([matchId, sequenceNumber])` and `ExtraType` (`NONE`, `WIDE`, `NO_BALL`, `BYE`, `LEG_BYE`).
  - `Prediction` — Per-over user prediction linked to `Match` and `User`, with `@@unique([matchId, userId, innings, over])` enforcing one prediction per user per over.
  - `ChatMessage` — Persistent match chat messages linked to `Match` and `User`, indexed by `(matchId, createdAt)`.

## 4. Authentication & Authorization (`server/src/`)

- **Password Security:** `bcrypt` hashing (cost factor 10) in `src/utils/password.js`. Plaintext passwords are never stored, and `passwordHash` is never selected in public responses.
- **JWTs:** Signed with `JWT_SECRET` (no hardcoded fallback) and configurable `JWT_EXPIRES_IN` in `src/utils/jwt.js`.
- **Middleware:**
  - `authenticate` (`src/middleware/auth.js`) verifies `Authorization: Bearer <token>`, loads the user from PostgreSQL without `passwordHash`, and attaches `req.user`.
  - `authorize(...roles)` (`src/middleware/authorize.js`) enforces server-side role checks (e.g., `ADMIN`-only routes).
  - Public signup (`POST /api/auth/signup`) always forces `role: "FAN"`.

## 5. Cricket Simulator, Scoring & WebSockets (Milestone 3)

- **Demo Match & Simulator (`server/src/services/simulatorService.js`):**
  - On startup, `ensureDemoMatch()` idempotently upserts `id: "demo"` (`LIVE`) without resetting existing progress.
  - `startSimulator()` runs a single guarded `setInterval` (every 3 seconds) per match ID, generating deterministic T20 deliveries (runs, boundaries, wides, no-balls, byes, leg-byes, wickets, strike rotation, and over/innings rollover).
- **Scoring & Persistence (`scoringService.js`, `matchService.js`):**
  - `applyDeliveryToScore` enforces standard cricket rules (6 legal balls per over; wides/no-balls add extras without incrementing `legalBalls`; run rate = `totalRuns / (legalBalls / 6)`).
  - `recordDelivery` inserts `Ball` (with `@@unique([matchId, sequenceNumber])`) and updates `Match` scoreboard fields inside a single `prisma.$transaction`. Broadcasts occur **only after** the transaction commits.
- **WebSocket Replay-to-Live Handoff (`server/src/ws/wsServer.js`):**
  - On `/ws?matchId=<id>&since=<seq>`, the client is registered in `REPLAYING` state **before** querying PostgreSQL, so any live commits during replay are captured in `liveBuffer`.
  - After paginated DB replay completes, `liveBuffer` is drained synchronously (deduplicated via `lastSentSeq`) before switching the client to `LIVE` state, guaranteeing zero missed balls, zero duplicates, and strict ascending order.

## 6. Over Predictions, Leaderboard & Fan Chat (Milestone 4)

- **Over Predictions (`predictionService.js`):**
  - `FAN`-only `POST /api/matches/:id/predictions` checks that the target over has not started (including illegal deliveries like wides/no-balls) and relies on `@@unique([matchId, userId, innings, over])` for concurrency safety.
  - `recordDelivery` atomically scores `PENDING` predictions inside the same `prisma.$transaction` when 6 legal deliveries complete or the innings ends (`10` exact, `3` adjacent, `0` non-adjacent).
- **Leaderboard (`leaderboardService.js`):**
  - Single SQL aggregation query over `Prediction` (`status = 'SCORED'`) joined with `User`, avoiding N+1 queries and excluding private fields (`email`, `passwordHash`).
- **Fan Chat, Rate Limiting & AI Moderation (`chatService.js`, `moderationService.js`, `rateLimiter.js`):**
  - Sliding-window in-memory rate limiter enforces 5 messages / 10s per `(userId, matchId)` (single-instance; multi-instance requires Redis).
  - `moderationService.js` calls Gemini with a configurable timeout (`GEMINI_TIMEOUT_MS`) and falls back safely to `localFallbackModeration` when unconfigured or unavailable, without blocking the cricket simulator.
  - `wsServer.broadcastChat` emits `{ type: "chat", message }` only after DB persistence without altering ball sequence numbers.

## 7. Planned Realtime & AI Components (Future Milestones)

- **Frontend Match Centre:** Live scoreboard UI, WebSocket client hook with automatic reconnect (`since`), and fan prediction/chat views.
- **AI Commentary & Match Intelligence:** LLM-powered ball-by-ball commentary generation, momentum/win-probability insights, and natural-language match summaries.
