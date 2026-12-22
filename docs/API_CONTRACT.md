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
