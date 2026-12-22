# krikbuzz-live
Real-time cricket match centre with live scoring, WebSocket delivery, fan predictions, AI commentary and match intelligence.

Built for **India AI Open 2026 — Full Stack Developer Track**.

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

## Testing & Build

Run backend tests:

```bash
npm test
```

Build the frontend for production:

```bash
npm run build
```
