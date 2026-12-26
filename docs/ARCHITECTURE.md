# Krikbuzz Live — Architecture

## System Overview

**Krikbuzz Live** is a real-time cricket match centre built for the **India AI Open 2026 (Full Stack Developer Track)**. PostgreSQL is the single source of truth: every delivery, prediction, and chat message is committed in PostgreSQL before any live WebSocket broadcast occurs.

```mermaid
flowchart LR
  Client["React + Vite + PWA Client<br/>(Match Centre, Predictions, Leaderboard, Fan Arena, Floating AI)"]
  SW["Service Worker (sw.js)<br/>(Shell & Static Fallback Only)"]
  API["Express REST API<br/>(/api/health, /api/auth, /api/matches, /api/leaderboard)"]
  WS["Raw WebSocket Hub<br/>(/ws?matchId=...&since=...)"]
  Sim["Deterministic T20 Simulator<br/>(3s tick + ADMIN /simulate)"]
  DB[("PostgreSQL 16 + Prisma ORM<br/>User, Match, Ball, Prediction, ChatMessage")]
  AI["Gemini AI Brain (geminiClient.js)<br/>(Budgets, 429 Cooldown, Fallbacks)"]

  Client -. "Offline shell" .-> SW
  Client -- "REST + JWT" --> API
  Client <-- "WS Ball / Chat / Commentary / Summary" --> WS
  API --> DB
  Sim -- "ACID Tx (Ball + Match + Score Predictions)" --> DB
  Sim -- "Post-commit broadcastBall" --> WS
  Sim -. "Async best-effort" .-> AI
  API -- "Moderation / Ask Match" --> AI
  AI -. "Timeout / 429 / Budget fallback" .-> API
```

---

## 1. Data Model (`server/prisma/schema.prisma`)

- **`User`:** `id`, `name`, `email` (unique, normalized lowercase), `passwordHash` (bcrypt; signup enforces `8+` chars and `<= 72` UTF-8 bytes), `role` (`FAN` | `ADMIN`).
- **`Match`:** `id` (`"demo"` for continuous match), `name`, `teamA`, `teamB`, `status` (`UPCOMING` | `LIVE` | `COMPLETED`), `totalOvers`, `cycle`, `currentInnings`, `totalRuns`, `wickets`, `legalBalls`, `extras`, `lastSequence`, `striker`, `nonStriker`, `bowler`.
- **`Ball`:** Linked to `Match` (`onDelete: Cascade`), `cycle`, `innings`, `sequenceNumber` (`@@unique([matchId, sequenceNumber])`), `over`, `ballInOver`, `batter`, `bowler`, `runs`, `extras`, `extraType` (`NONE` | `WIDE` | `NO_BALL` | `BYE` | `LEG_BYE`), `isWicket`, `wicketType`, `dismissedPlayer`, `isLegal`, `commentary`, `commentarySource`.
- **`Prediction`:** Linked to `Match` and `User`, `cycle`, `innings`, `over`, `bucket` (`0-5` | `6-10` | `11+`), `status` (`PENDING` | `SCORED`), `actualRuns`, `actualBucket`, `pointsAwarded`, `scoredAt`. Enforces `@@unique([matchId, cycle, userId, innings, over])`.
- **`ChatMessage`:** Linked to `Match` and `User`, `text`, `createdAt`, indexed by `(matchId, createdAt)`.

---

## 2. End-to-End Ball Flow (Simulator → DB → WebSocket → UI + AI)

1. Every 3 seconds (or on `ADMIN` `POST /api/matches/:id/simulate`), `simulatorService.js` computes the next deterministic delivery (`buildNextDelivery`) and calls `recordDelivery` inside a `prisma.$transaction`:
   - Inserts the `Ball` row with strictly incrementing `sequenceNumber`.
   - Updates `Match` scoreboard fields (`totalRuns`, `wickets`, `legalBalls`, `extras`, `lastSequence`, `cycle`, `currentInnings`).
   - If the over completed (6 legal balls) or the innings ended, calls `scoreOverPredictions` atomically within the same transaction.
2. **Post-Commit Broadcast:** Only after the transaction commits does `server.js` invoke `wsServer.broadcastBall(matchId, ball)`.
3. **Async AI Commentary & Innings Summary:** `generateAndPersistCommentary` and (on innings end) `generateInningsSummary` run asynchronously after `broadcastBall` so AI latency or outages never delay or roll back live scoring.
4. **React UI:** `useMatchSocket.js` deduplicates by `sequenceNumber` (`seenSeqsRef`) and updates `LiveScoreboard`, `MatchStats`, `BallFeed` (grouped over timeline), and `AiCommentaryPanel` in real time.

---

## 3. Reconnect & Replay Synchronization (`wsServer.js`)

1. Client connects to `/ws?matchId=<id>&since=<seq>` (on reconnect, `useMatchSocket.js` sends `since=${lastSeqRef.current}`).
2. Server validates `matchId` and `since`, checks match existence in PostgreSQL, and registers the client in `subscribersByMatch` in `REPLAYING` state **before** querying `Ball` rows.
3. Any live delivery committed while the DB query runs is appended to `client.liveBuffer` (capped at `MAX_LIVE_BUFFER = 1000`).
4. Server replays committed balls (`sequenceNumber > since`) in ascending batches of `200`, advancing `client.lastSentSeq`.
5. Server synchronously drains `client.liveBuffer` (deduplicating via `ball.sequenceNumber <= client.lastSentSeq`) and transitions the client to `LIVE` without yielding the event loop—preventing gaps, duplicates, and out-of-order frames.

---

## 4. Prediction Locking & Scoring (`predictionService.js`, `matchService.js`)

- **Authorization:** `POST /api/matches/:id/predictions` requires `authenticate` + `authorize('FAN')` (database-verified user and role).
- **Over Locking:** Inside `prisma.$transaction`, `submitPrediction` rejects past cycles, past/completed innings, overs `< currentOver`, and any over where `tx.ball.findFirst({ where: { matchId, cycle: match.cycle, innings, over } })` finds a delivery—so even an illegal 1st delivery (`WIDE` / `NO_BALL`) immediately locks that over.
- **Uniqueness & Scoring:** `@@unique([matchId, cycle, userId, innings, over])` prevents concurrent duplicates while preserving historical cycle scores. Completed overs award `10` (exact), `3` (adjacent), or `0` (non-adjacent) points via an idempotent `where: { id, status: 'PENDING' }` update.

---

## 5. Fan Chat Rate Limiting & AI Moderation (`chatService.js`, `moderationService.js`)

- **Rate Limit:** `rateLimiter.js` enforces at most `5` messages per `10` seconds per `(userId, matchId)` (`HTTP 429` with `Retry-After`).
- **Moderation:** Before persistence or broadcast, `moderateMessage` calls Gemini (when configured and within budget/cooldown) and falls back to `localFallbackModeration` on timeout, `429`, or error—blocking explicit high-severity violent, self-harm, and profanity regex patterns with `HTTP 422` even when Gemini is offline (note: fallback regexes are narrower than full AI moderation).

---

## 6. AI Grounding, Budgets & Fallback (`geminiClient.js`, `commentaryService.js`, `askMatchService.js`)

- **Shared Client (`geminiClient.js`):** Keeps `GEMINI_API_KEY` strictly server-side, enforces `3000ms` `AbortController` timeouts, tracks non-secret usage metrics, enforces sliding-window per-match (`8/min`) and global (`12/min`) request budgets, and enters a `60s` cooldown on `HTTP 429`.
- **Smart Commentary:** Routine deliveries immediately receive deterministic commentary (`0` Gemini calls); wickets, boundaries, over-ends, and 50-run milestones use Gemini within cooldown (`15s`).
- **Grounded Ask Match:** `buildMatchContext` aggregates live `Match` + `Ball` rows from PostgreSQL before calling Gemini. Safe `Cricket Knowledge` answers are cached in memory (`ruleAnswerCache`); dynamic `Live Match Data` and `Match Analysis` are never cached. Out-of-scope questions are refused.

---

## 7. Offline PWA Cache & Security Boundaries (`client/public/sw.js`, `offlineScoreboardCache.js`)

- **Service Worker (`krikbuzz-shell-v1`):** Registered only in production builds (`import.meta.env.PROD`). Uses network-first with cache fallback for same-origin navigation and static assets so new deployments take effect immediately while offline reloads still open the app shell.
- **Security Boundary:** `sw.js` explicitly bypasses `/api/`, `/ws`, cross-origin requests, and non-GET requests—preventing accidental caching of JWTs, authenticated responses, predictions, or chat messages.
- **Public Scoreboard Fallback:** `MatchCentrePage.jsx` stores only the latest public scoreboard snapshot (`match` + up to 20 recent `balls` + `cachedAt`) in `localStorage`. When offline, it displays an explicit **`Offline · Showing cached score`** banner and automatically resumes live REST + WebSocket updates on `window` `'online'`.

---

## 8. Single-Instance Limitations & Scaling to 100,000 Fans

- **Current Single-Instance Scope (`G1` Deferred):** `activeSimulators`, `subscribersByMatch`, `rateLimiter` (`chatWindows`, `askWindows`), `summaryCache`, and Gemini budget counters live in Node.js memory. This is clean and reliable for a single Render Web Service instance, but does not share state across multiple backend processes.
- **Path to 100,000 Concurrent Fans:**
  1. **WebSocket Fanout Tier + Redis Pub/Sub (`G1`):** Run stateless WebSocket gateway nodes subscribed to Redis Pub/Sub channels (`match:<id>:balls`, `match:<id>:chat`) so a single DB commit fans out across all nodes.
  2. **Distributed Rate Limiting & AI Budgets:** Move `chatWindows`, `askWindows`, `summaryCache`, and Gemini RPM counters to Redis (`INCR` + `EXPIRE` / Lua sliding window).
  3. **Simulator Leader Election & DB Locking:** Run the simulator as a dedicated worker (or PostgreSQL advisory lock / `SELECT ... FOR UPDATE` in `recordDelivery`) so only one writer advances `sequenceNumber`.
  4. **PostgreSQL Read Scaling:** Add PgBouncer connection pooling and read replicas for `GET /api/matches`, `GET /api/matches/:id/balls`, and `GET /api/leaderboard`.
