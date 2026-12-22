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

## Error Format

Unmatched routes and unhandled server errors return JSON:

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
