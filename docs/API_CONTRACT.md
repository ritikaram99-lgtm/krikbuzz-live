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
  - `password`: 8–128 characters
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

### `POST /api/matches/:id/ask`

Answers a fan's question grounded in persisted match and delivery data.

- **Authentication:** Required
- **Rate Limit:** 5 questions per 30 seconds per user per match (`429` with `Retry-After`)
- **Request Body:** `{ "question": "What is India's current run rate?" }` (`3–300` chars)
- **Response `200 OK`:** `{ "matchId": "demo", "question": "...", "answer": "...", "source": "gemini", "contextSummary": { "innings": 1, "score": "22/0", "overs": "2.0", "runRate": 11 } }`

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

## Fan Chat

### `POST /api/matches/:id/chat`

Moderates, persists, and broadcasts a fan chat message.

- **Authentication:** Required
- **Rate Limit:** 5 messages per 10 seconds per user per match (`429` with `Retry-After`)
- **Moderation:** Gemini AI (with local fallback); blocked content returns `422` and is neither persisted nor broadcast.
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
