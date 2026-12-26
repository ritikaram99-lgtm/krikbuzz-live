# Krikbuzz Live — API Contract

Base URL (local development): `http://localhost:4000/api`

All responses use `application/json`.

## Health

### `GET /api/health`

Checks that the API server is running and responsive.

- **Authentication:** None
- **Response `200 OK`:**
  ```json
  {
    "status": "ok"
  }
  ```

## Authentication

### `POST /api/auth/signup`

Registers a new `FAN` account. Any `role` field supplied by the client is ignored; new accounts are always created with `role: "FAN"`.

- **Authentication:** None
- **Request Body:**
  ```json
  {
    "name": "Virat Fan",
    "email": "fan@example.com",
    "password": "StrongPassword123"
  }
  ```
- **Validation Rules:**
  - `name`: 2–80 characters (trimmed)
  - `email`: valid email address (trimmed and normalized to lowercase)
  - `password`: at least 8 characters and at most 72 UTF-8 bytes (`Buffer.byteLength(password, 'utf8') <= 72` to prevent silent `bcrypt` truncation)
- **Response `201 Created`:**
  ```json
  {
    "token": "<jwt>",
    "user": {
      "id": "cl...",
      "name": "Virat Fan",
      "email": "fan@example.com",
      "role": "FAN"
    }
  }
  ```
- **Errors:**
  - `400 Bad Request` — Invalid input
  - `409 Conflict` — Email already registered

### `POST /api/auth/login`

Authenticates an existing user with email and password.

- **Authentication:** None
- **Request Body:**
  ```json
  {
    "email": "fan@example.com",
    "password": "StrongPassword123"
  }
  ```
- **Response `200 OK`:**
  ```json
  {
    "token": "<jwt>",
    "user": {
      "id": "cl...",
      "name": "Virat Fan",
      "email": "fan@example.com",
      "role": "FAN"
    }
  }
  ```
- **Errors:**
  - `400 Bad Request` — Invalid input format
  - `401 Unauthorized` — `{ "error": "Invalid email or password" }`

## Matches & Scoreboard

### `GET /api/matches`

Returns all matches with current scoreboard summaries.

- **Authentication:** None
- **Response `200 OK`:**
  ```json
  {
    "matches": [
      {
        "id": "demo",
        "name": "India XI vs Australia XI (Demo T20)",
        "teamA": "India XI",
        "teamB": "Australia XI",
        "status": "LIVE",
        "totalOvers": 20,
        "scoreboard": {
          "innings": 1,
          "totalRuns": 42,
          "wickets": 1,
          "legalBalls": 31,
          "overs": "5.1",
          "extras": 3,
          "runRate": 8.13,
          "lastSequence": 33,
          "striker": "R. Sharma",
          "nonStriker": "V. Kohli",
          "bowler": "M. Starc"
        },
        "createdAt": "...",
        "updatedAt": "..."
      }
    ]
  }
  ```

### `GET /api/matches/:id`

Returns details and current scoreboard for a single match.

- **Authentication:** None
- **Response `200 OK`:** `{ "match": { ... } }`
- **Errors:** `404 Not Found` if match does not exist.

### `GET /api/matches/:id/balls?since=<seq>&limit=<n>`

Returns committed deliveries with `sequenceNumber > since`, ordered ascending.

- **Query Parameters:**
  - `since` (optional, default `0`): non-negative integer
  - `limit` (optional, default `100`, max `500`): positive integer
- **Response `200 OK`:**
  ```json
  {
    "matchId": "demo",
    "since": 10,
    "balls": [ ... ],
    "hasMore": false,
    "nextSince": 15
  }
  ```
- **Errors:** `400 Bad Request` on invalid query parameters; `404 Not Found` if match does not exist.

## WebSocket Contract

### `WS /ws?matchId=<id>&since=<seq>`

Streams all committed deliveries after `since` in ascending `sequenceNumber` order, then seamlessly transitions to live broadcasts without gaps or duplicates.

- **Query Parameters:**
  - `matchId` (required): existing match ID
  - `since` (optional, default `0`): non-negative integer
- **Event Format:**
  ```json
  {
    "type": "ball",
    "seq": 11,
    "ball": { ... }
  }
  ```
- **Close Codes:** `1008` on missing/invalid `matchId`, malformed `since`, or unknown match.
- **Chat Event Format:**
  ```json
  {
    "type": "chat",
    "message": {
      "id": "cl...",
      "matchId": "demo",
      "userId": "cl...",
      "userName": "Rohit Fan",
      "text": "What a fantastic six!",
      "createdAt": "..."
    }
  }
  ```
- **Commentary Event Format:**
  ```json
  {
    "type": "commentary",
    "commentary": {
      "ballId": "cl...",
      "matchId": "demo",
      "seq": 11,
      "innings": 1,
      "over": 1,
      "ballInOver": 5,
      "text": "1.5: FOUR! Crisp stroke...",
      "source": "gemini",
      "createdAt": "..."
    }
  }
  ```

## AI Cricket Brain

### `GET /api/matches/:id/commentary?limit=20`

Returns recent persisted ball commentary for the match.

- **Authentication:** None
- **Response `200 OK`:** `{ "matchId": "demo", "commentary": [ ... ] }`

### `GET /api/matches/:id/summary`

Returns the latest generated 3-highlight AI innings summary for the match (generated once per completed `(matchId, cycle, innings)`).

- **Authentication:** None
- **Response `200 OK`:**
  ```json
  {
    "matchId": "demo",
    "summary": {
      "matchId": "demo",
      "cycle": 1,
      "innings": 1,
      "summary": "India XI posted 175/6 (20.0 ov).",
      "highlights": [
        "India XI finished Innings 1 at 175/6 in 20.0 overs (CRR 8.75).",
        "Top scorer: V. Kohli with 64 runs (6 fours, 3 sixes across 14 team boundaries).",
        "Leading wicket-taker: P. Cummins claimed 3 wickets."
      ],
      "source": "gemini",
      "createdAt": "2026-12-26T12:00:00.000Z"
    }
  }
  ```
  *(If no innings has completed in the current server lifecycle yet, `summary` is `null`.)*
- **Errors:**
  - `404 Not Found` — Match not found

### `POST /api/matches/:id/ask`

Answers a fan's question grounded in persisted match and delivery data.

- **Authentication:** Required
- **Rate Limit:** 5 questions per 30 seconds per user per match (`429` with `Retry-After`)
- **Request Body:** `{ "question": "What is India's current run rate?" }` (`3–300` chars)
- **Response `200 OK`:** `{ "matchId": "demo", "question": "...", "answer": "...", "category": "Live Match Data", "source": "gemini", "contextSummary": { "innings": 1, "score": "22/0", "overs": "2.0", "runRate": 11 } }`

## Admin Match Simulation

### `POST /api/matches/:id/simulate`

Generates, persists, and broadcasts **one** delivery for a `LIVE` match using the deterministic simulator and transactional scoring flow, without starting a background simulator loop.

- **Authentication:** Required (`ADMIN` role only)
- **Request Body:** None
- **Response `201 Created`:**
  ```json
  {
    "ball": {
      "id": "cl...",
      "matchId": "demo",
      "cycle": 1,
      "innings": 1,
      "sequenceNumber": 11,
      "over": 1,
      "ballInOver": 5,
      "batter": "R. Sharma",
      "bowler": "M. Starc",
      "runs": 4,
      "extras": 0,
      "extraType": "NONE",
      "isWicket": false,
      "isLegal": true
    },
    "match": {
      "id": "demo",
      "status": "LIVE",
      "scoreboard": { "totalRuns": 26, "wickets": 0, "overs": "1.5", "lastSequence": 11 }
    }
  }
  ```
- **Errors:**
  - `401 Unauthorized` — Missing or invalid bearer token
  - `403 Forbidden` — Authenticated user is not `ADMIN`
  - `404 Not Found` — Match not found
  - `409 Conflict` — Match is not `LIVE`

## Over Predictions

### `POST /api/matches/:id/predictions`

Submits an over prediction before the target over begins.

- **Authentication:** Required (`FAN` role only; `ADMIN` returns `403`)
- **Request Body:** `{ "innings": 1, "over": 3, "bucket": "6-10" }` (`bucket` in `"0-5" | "6-10" | "11+"`)
- **Response `201 Created`:** `{ "prediction": { ... } }`
- **Errors:** `400` invalid input, `401` unauthenticated, `403` non-FAN, `404` unknown match, `409` duplicate prediction or over already started/completed.

### `GET /api/matches/:id/predictions`

Returns the authenticated user's predictions for the match.

- **Authentication:** Required
- **Response `200 OK`:** `{ "matchId": "demo", "predictions": [ ... ] }`

## Leaderboard

### `GET /api/leaderboard?limit=20&offset=0`

Returns ranked users aggregated from `SCORED` predictions.

- **Authentication:** None
- **Tie-Breaking:** `totalPoints DESC`, `correctPredictions DESC`, `scoredPredictions ASC`, `userId ASC`.
- **Response `200 OK`:**
  ```json
  {
    "entries": [
      {
        "rank": 1,
        "userId": "cl...",
        "name": "Alpha Fan",
        "totalPoints": 10,
        "correctPredictions": 1,
        "scoredPredictions": 1
      }
    ],
    "pagination": { "limit": 20, "offset": 0, "total": 1, "hasMore": false }
  }
  ```

### `GET /api/matches/:id/leaderboard?limit=20&offset=0`

Returns ranked users aggregated from `SCORED` predictions for the specified match (`:id`), reusing the same aggregation and tie-breaking rules as `GET /api/leaderboard`.

- **Authentication:** None
- **Response `200 OK`:** Same `{ "entries": [...], "pagination": { ... } }` format as `GET /api/leaderboard`.
- **Errors:**
  - `400 Bad Request` — Invalid `limit` or `offset` query parameter
  - `404 Not Found` — Match not found

## Fan Chat

### `POST /api/matches/:id/chat`

Moderates, persists, and broadcasts a fan chat message.

- **Authentication:** Required
- **Rate Limit:** 5 messages per 10 seconds per user per match (`429` with `Retry-After`)
- **Moderation:** Gemini AI primary; when Gemini is unconfigured, in cooldown, or over budget, `localFallbackModeration` checks explicit high-severity regex patterns (violent threats, self-harm, and explicit profanity). Rejected content returns `422` and is neither persisted nor broadcast.
- **Response `201 Created`:** `{ "message": { "id": "...", "matchId": "...", "userId": "...", "userName": "...", "text": "...", "createdAt": "..." } }`

### `GET /api/matches/:id/chat?limit=50&before=<iso>`

Returns recent chat messages in chronological order.

- **Authentication:** Required
- **Response `200 OK`:** `{ "matchId": "demo", "messages": [ ... ], "hasMore": false }`

## Error Format

Unmatched routes and handled/unhandled errors return JSON:

- **401 Unauthorized:**
  ```json
  {
    "error": "Authentication required"
  }
  ```
- **403 Forbidden:**
  ```json
  {
    "error": "Forbidden: insufficient permissions"
  }
  ```
- **404 Not Found:**
  ```json
  {
    "error": "Route not found: GET /api/example"
  }
  ```
- **500 Internal Server Error:**
  ```json
  {
    "error": "Error message"
  }
  ```
  *(In `development` mode, `stack` may also be included.)*
