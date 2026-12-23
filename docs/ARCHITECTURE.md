# Krikbuzz Live — Architecture

## System Overview

**Krikbuzz Live** is a real-time cricket match centre built for the **India AI Open 2026 (Full Stack Developer Track)**. PostgreSQL is the single source of truth; every delivery, prediction, and chat message is persisted before any live WebSocket broadcast occurs.

```mermaid
flowchart LR
  Client["React + Vite Client<br/>(Match Centre, Predictions, Leaderboard, Fan Arena)"]
  API["Express REST API<br/>(/api/auth, /api/matches, /api/leaderboard)"]
  WS["Raw WebSocket Server<br/>(/ws?matchId=...&since=...)"]
  Sim["Deterministic T20 Simulator<br/>(3s tick, single-instance)"]
  DB[("PostgreSQL 16 + Prisma ORM<br/>User, Match, Ball, Prediction, ChatMessage")]
  AI["Gemini AI Service<br/>(Commentary, Moderation, Ask Match, Summary)"]

  Client -- "REST + JWT" --> API
  Client <-- "WS Ball / Chat / Commentary / Summary" --> WS
  API --> DB
  Sim -- "ACID Tx (Ball + Match + Score Predictions)" --> DB
  Sim -- "Post-commit broadcast" --> WS
  Sim -. "Async best-effort" .-> AI
  API -- "Chat moderation / Ask Match" --> AI
  AI -. "Timeout / error fallback" .-> API
```

## 1. Data Model (`server/prisma/schema.prisma`)

- **`User`:** `id`, `name`, `email` (unique, normalized lowercase), `passwordHash` (bcrypt), `role` (`FAN` | `ADMIN`).
- **`Match`:** `id` (`"demo"` for continuous match), `name`, `teamA`, `teamB`, `status` (`UPCOMING` | `LIVE` | `COMPLETED`), `totalOvers`, `cycle`, `currentInnings`, `totalRuns`, `wickets`, `legalBalls`, `extras`, `lastSequence`, `striker`, `nonStriker`, `bowler`.
- **`Ball`:** Linked to `Match` (`onDelete: Cascade`), `cycle`, `innings`, `sequenceNumber` (`@@unique([matchId, sequenceNumber])`), `over`, `ballInOver`, `batter`, `bowler`, `runs`, `extras`, `extraType` (`NONE` | `WIDE` | `NO_BALL` | `BYE` | `LEG_BYE`), `isWicket`, `isLegal`, `commentary`, `commentarySource`.
- **`Prediction`:** Linked to `Match` and `User`, `cycle`, `innings`, `over`, `bucket` (`0-5` | `6-10` | `11+`), `status` (`PENDING` | `SCORED`), `actualRuns`, `actualBucket`, `pointsAwarded`, `scoredAt`. Enforces `@@unique([matchId, cycle, userId, innings, over])`.
- **`ChatMessage`:** Linked to `Match` and `User`, `text`, `createdAt`, indexed by `(matchId, createdAt)`.

## 2. Reconnect & Replay Synchronization (`wsServer.js`)

1. Client connects to `/ws?matchId=<id>&since=<seq>`.
2. Server validates `matchId` and `since`, checks match existence in PostgreSQL, and registers the client in `subscribersByMatch` in `REPLAYING` state **before** querying `Ball` rows.
3. Any live delivery committed while the DB query runs is appended to `client.liveBuffer` (capped at `MAX_LIVE_BUFFER = 1000`).
4. Server replays committed balls (`sequenceNumber > since`) in ascending batches of 200, updating `client.lastSentSeq`.
5. Server synchronously drains `client.liveBuffer` (deduplicating via `ball.sequenceNumber <= client.lastSentSeq`) and sets `client.state = 'LIVE'` without yielding the event loop—preventing gaps, duplicates, and out-of-order frames.

## 3. Prediction Locking & Scoring (`predictionService.js`, `matchService.js`)

- **Locking:** `submitPrediction` runs in `prisma.$transaction` (restricted to `FAN` role via `authorize('FAN')`), checking match/innings/over state and `tx.ball.findFirst({ where: { matchId, cycle: match.cycle, innings, over } })` so even an illegal 1st delivery (`WIDE` / `NO_BALL`) locks the over.
- **Scoring:** Inside `recordDelivery`'s transaction, when 6 legal balls complete or the innings ends, `scoreOverPredictions` awards `10` (exact), `3` (adjacent), or `0` (non-adjacent) points using an idempotent `where: { id, status: 'PENDING' }` update.

## 4. AI Grounding & Non-Blocking Design

- **Shared Client (`geminiClient.js`):** Uses `AbortController` (`GEMINI_TIMEOUT_MS = 3000ms`), never logs `GEMINI_API_KEY`, and returns `null` on error/timeout.
- **Non-Blocking Commentary & Innings Summary:** `generateAndPersistCommentary` and `generateInningsSummary` run asynchronously after `wsServer.broadcastBall` so AI latency or outages never delay or roll back live scoring.
- **Grounded Q&A (`askMatchService.js`):** Aggregates real `Match` and `Ball` rows into structured JSON before calling Gemini, with a deterministic stats fallback and explicit refusal for out-of-scope questions.

## 5. Key Trade-Offs & Scaling Limitations

- **Single-Instance In-Memory State:** `activeSimulators`, `subscribersByMatch`, `summaryCache`, and `rateLimiter` (`chatWindows`, `askWindows`) live in Node.js memory. Horizontal scaling across multiple instances would require Redis pub/sub + rate-limit store and `SELECT ... FOR UPDATE` row locking in `recordDelivery`.
