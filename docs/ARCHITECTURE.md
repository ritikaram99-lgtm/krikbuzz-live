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

## 5. Planned Realtime & AI Components (Future Milestones)

- **Cricket Simulator:** Deterministic/configurable ball-by-ball match simulation engine that persists deliveries and emits state transitions.
- **WebSockets:** Real-time bi-directional event streaming (score updates, ball events, live prediction odds, and commentary) layered onto the HTTP server.
- **AI Commentary & Match Intelligence:** LLM-powered ball-by-ball commentary generation, momentum/win-probability insights, and natural-language match summaries.
