# Kryptic Backend

Express 5 + Socket.IO + PostgreSQL backend for the Kryptic end-to-end encrypted
chat app. It works with the Angular frontend in
[`../kryptic-frontend`](../kryptic-frontend/README.md).

The server only ever stores ciphertext: messages are encrypted in the browser
with AES-256-GCM using a random per-message session key, and the session key is
wrapped with the recipient's RSA public key (plus a copy wrapped for the sender
so they can read their own history). The server stores encrypted payloads,
public keys, ciphertext attachment files and account/session metadata, and
cannot read message content or files.

```text
kryptic/                         <- parent folder (holds docker-compose.yml)
├── docker-compose.yml           <- runs postgres + backend + frontend together
├── kryptic-backend/             <- this Express + Socket.IO backend
└── kryptic-frontend/            <- Angular 22 frontend
```

## What this service does

- **Ciphertext-only storage:** messages and attachments are encrypted in the
  browser; the backend stores encrypted envelopes, public keys, ciphertext files
  and account/session metadata.
- **Authentication:** username-only accounts with password login, Google
  Authenticator (TOTP) 2FA, refresh tokens and recovery codes.
- **Messaging and presence:** real-time messages and conversation history over
  Socket.IO, read receipts, typing indicators and online presence.
- **Encrypted attachments:** uploads and downloads for encrypted media, limited
  to conversation participants, with file metadata stored in the encrypted
  message envelope.
- **Resend requests:** recipients can ask the sender to re-encrypt an old
  message for their current public key; senders can resend or dismiss requests.
- **Retention:** read messages expire 30 minutes after being read; unread
  messages expire after 7 days, including their attachment files.
- **Admin tools:** a single bootstrap `super_admin` can manage users, roles and
  inspect encrypted message metadata through `/api/admin`.

## Prerequisites

- **Docker path:** Docker Desktop or Docker Engine with Compose v2.
- **Local path:** Node.js 22+ and npm, plus PostgreSQL 16 running and reachable
  from this machine.
- **Secrets:** long random values for `JWT_SECRET` and `JWT_REFRESH_SECRET`
  (for example generate with `openssl rand -hex 32`).

## Configuration

### How configuration is loaded

`src/configs/load-env.ts` and `knexfile.ts` load dotenv files from this
folder. Local development prefers `.env.dev` and falls back to
`.env.development`; production mode uses `.env.<NODE_ENV>` (`.env.production`).
Existing process/container environment variables are never overridden
(`override: false`).

| Command | `NODE_ENV` | Env file used | Migrations directory |
|---|---|---|---|
| `npm run dev` | `development` (set by script) | `.env.dev` (falls back to `.env.development`) | `./src/db/migrations` (TypeScript) |
| `npm run migrate` | defaults to `development` | `.env.dev` (falls back to `.env.development`) | `./src/db/migrations` |
| `npm run prod` | `production` (via `npm start`) | `.env.production` | `./dist/src/db/migrations` (compiled JS, after `npm run build`) |
| `npm start` | `production` (set by script) | `.env.production` | `./dist/src/db/migrations` (compiled JS) |
| Docker Compose backend | `production` (set by Dockerfile) | `kryptic/.env` loaded by Compose `env_file` | `./dist/src/db/migrations` |
| Standalone backend Docker image | `production` (set by Dockerfile) | `.env.development` (`docker:dev`) or `.env.production` (`docker:prod`) | `./dist/src/db/migrations` |

`.env.*` files are git-ignored; never commit them. In Docker Compose, the
backend container does not bundle `.env.production`; its environment comes from
the parent `kryptic/.env` file via Compose's `env_file`, and dotenv never
overrides those values. The standalone Docker scripts read the env file directly
from this folder with Docker's `--env-file`.

### Supported environment variables

| Variable | Required | Default / notes |
|---|---|---|
| `NODE_ENV` | set by scripts/Dockerfile | `development` or `production` (fixed to `production` in the Docker image) |
| `PORT` | no | `3000` (fixed to `3000` in the Docker image) |
| `DB_HOST` | yes | PostgreSQL host, e.g. `localhost` locally or `postgres` in Compose |
| `DB_PORT` | no | `5432` |
| `DB_USER` | yes | PostgreSQL user; falls back to `POSTGRES_USER` when omitted |
| `DB_PASSWORD` | yes | PostgreSQL password; falls back to `POSTGRES_PASSWORD` when omitted |
| `DB_NAME` | yes | PostgreSQL database name; falls back to `POSTGRES_DB` when omitted |
| `DB_POOL_MIN` | no | `2` |
| `DB_POOL_MAX` | no | `10` |
| `JWT_SECRET` | yes | access-token signing secret |
| `JWT_REFRESH_SECRET` | yes | refresh-token signing secret (use a different value) |
| `JWT_EXPIRES_IN` | no | `7d` |
| `JWT_REFRESH_EXPIRES_IN` | no | `30d` |
| `JWT_2FA_SECRET` | no | blank derives it from `JWT_SECRET` |
| `JWT_RESET_SECRET` | no | blank derives it from `JWT_SECRET` |
| `RECOVERY_CODE_PEPPER` | no | blank derives it from `JWT_SECRET` |
| `CORS_ORIGIN` | yes | browser origin allowed to call the API directly, e.g. `http://localhost:4200` locally, `http://127.0.0.1:8080` for local Compose, or `https://kryptic.example.com` behind a reverse proxy |
| `ADMIN_USERNAME` | no | 3-50 chars; bootstrap `super_admin` account created/promoted on startup when both admin vars are set |
| `ADMIN_PASSWORD` | no | at least 8 chars; required together with `ADMIN_USERNAME` |

In Docker Compose, the parent `kryptic/.env` is passed to both the postgres and
backend containers with `env_file` (no environment variables are defined in
`docker-compose.yml`). The postgres container reads `POSTGRES_USER`,
`POSTGRES_PASSWORD`, `POSTGRES_DB`; the backend reads `DB_HOST=postgres`,
`DB_PORT=5432`, and the matching backend variables (with `DB_USER` /
`DB_PASSWORD` / `DB_NAME` falling back to the `POSTGRES_*` values). See
[`../.env.example`](../.env.example).

## Run method 1 - Full stack with Docker Compose (recommended)

The Compose file lives in the parent folder (`../docker-compose.yml`), one
level above this repository. It starts PostgreSQL, the backend and the
frontend together.

1. From the parent `kryptic/` folder, create `.env` from the template and edit
   it:

   ```sh
   cd ..
   cp .env.example .env
   # Windows PowerShell: Copy-Item .env.example .env
   ```

   Set `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DB_HOST=postgres`,
   `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGIN`, and optionally
   `ADMIN_USERNAME` / `ADMIN_PASSWORD`, token lifetimes, pool sizes and
   `FRONTEND_PORT` (default `8080`). The parent `docker-compose.yml` defines no
   environment variables; it loads this `.env` via `env_file` for both postgres
   and backend. The backend uses `POSTGRES_*` as credential fallbacks, so do not
   duplicate credentials unless you intentionally need different `DB_*`
   overrides.

2. Build and start the stack from `kryptic/`:

   ```sh
   docker compose up -d --build
   ```

   Compose builds the backend image from `kryptic-backend/Dockerfile`, starts
   PostgreSQL and waits for its health check, then starts the backend. The
   backend container's entrypoint (`docker-entrypoint.sh`) runs
   `knex migrate:latest` against the compiled migrations and starts
   `node dist/src/app.js`. The frontend nginx container serves the app and
   proxies `/api`, `/uploads`, `/socket.io` and `/health` to `backend:3000`.
   It is published only on server loopback (`127.0.0.1:8080` by default) for a
   host reverse proxy. The backend port is not published to the host.

3. Open `http://127.0.0.1:8080` (or your public HTTPS domain through the reverse
   proxy). The backend health endpoint is reachable through the frontend proxy
   at `/health`.

4. Stop or reset from `kryptic/`:

   ```sh
   docker compose down      # stop, keep database and uploads volumes
   docker compose down -v   # stop and delete database and uploads volumes
   ```

### Updating `.env` or code in Compose

From `kryptic/`, edit `.env` or pull new code, then run:

```sh
docker compose up -d --build
```

`docker compose up -d` recreates containers so updated `.env` values take
effect; `docker compose restart` does **not** reload `.env`. Changing
`ADMIN_USERNAME` promotes that account to `super_admin` and demotes any other
`super_admin` to `admin` on the next backend start. Changing `ADMIN_PASSWORD`
updates the bootstrap admin's password and invalidates its old sessions.
`POSTGRES_PASSWORD` only takes effect when the database volume is first created:
change it on an existing volume by wiping data (`docker compose down -v`) or by
updating the PostgreSQL role password directly.

## Run method 2 - Standalone backend Docker image (`docker:dev` / `docker:prod`)

The backend can also be built and run on its own from `kryptic-backend/`
without the parent Compose stack. These scripts always target this project's
own `Dockerfile`:

```sh
npm run docker:build       # docker build --file Dockerfile --tag kryptic-backend .
npm run docker:build:dev   # build kryptic-backend:dev
npm run docker:build:prod  # build kryptic-backend:prod
npm run docker:dev         # build and run the backend in the foreground
npm run docker:prod        # build and run the backend detached
```

- `docker:dev` requires `.env.development`, runs the image with `--rm` in the
  foreground, publishes port `3000`, and stores uploads in the
  `kryptic_backend_uploads_dev` named volume. The image ships only the compiled
  production build, so the container still runs with `NODE_ENV=production`
  (required for the compiled migrations); the env file supplies the database,
  JWT and CORS values. Stop it with `Ctrl+C`.
- `docker:prod` requires `.env.production`, runs detached as container
  `kryptic-backend-prod` with `--restart unless-stopped`, publishes port
  `3000`, and stores uploads in the `kryptic_backend_uploads` named volume.
  Follow logs with `docker logs -f kryptic-backend-prod` and stop/remove it with
  `docker rm -f kryptic-backend-prod`.
- Neither script starts PostgreSQL: set `DB_HOST` to a database reachable from
  inside the container (for example `host.docker.internal` when PostgreSQL runs
  on the host). Both scripts add the `host.docker.internal:host-gateway` host
  mapping.
- The parent Compose stack remains the recommended way to run PostgreSQL,
  backend and frontend together.

## Run method 3 - Local development with `npm run dev`

Use this method when running the backend directly on the host for development.
The Compose `postgres` service is not published on host port `5432`, so the
host-run backend needs its own reachable PostgreSQL server.

1. Start PostgreSQL locally and create a database (default example name
   `kryptic`). Note the host, port, user, password and database name.

   If you prefer to run PostgreSQL in Docker for local development, publish
   port `5432` explicitly, for example:

   ```sh
   docker run --name kryptic-postgres \
     -e POSTGRES_USER=postgres \
     -e POSTGRES_PASSWORD=your-password \
     -e POSTGRES_DB=kryptic \
     -p 5432:5432 -d postgres:16-alpine
   ```

2. Install dependencies in `kryptic-backend/`:

   ```sh
   npm install
   ```

3. Create `.env.dev` in `kryptic-backend/` (git-ignored; `.env.development` is
   still accepted as a legacy fallback) with your local configuration, for
   example:

   ```env
   NODE_ENV=development
   PORT=3000

   DB_HOST=localhost
   DB_PORT=5432
   DB_USER=postgres
   DB_PASSWORD=your-password
   DB_NAME=kryptic
   DB_POOL_MIN=2
   DB_POOL_MAX=10

   JWT_SECRET=replace-with-a-long-random-secret-at-least-32-chars
   JWT_REFRESH_SECRET=replace-with-a-different-long-random-secret
   JWT_EXPIRES_IN=7d
   JWT_REFRESH_EXPIRES_IN=30d

   CORS_ORIGIN=http://localhost:4200

   # Optional: bootstrap super admin created/promoted on startup
   ADMIN_USERNAME=admin
   ADMIN_PASSWORD=replace-with-an-8-plus-char-password
   ```

   If `ADMIN_USERNAME` is omitted, no account is promoted automatically; set an
   existing account's role directly in PostgreSQL if you need an admin (see the
   admin notes below).

4. Apply the development database migrations:

   ```sh
   npm run migrate
   ```

5. Start the watch-mode dev server:

   ```sh
   npm run dev
   ```

   This runs `tsx watch src/app.ts` with `NODE_ENV=development` and listens on
   `http://localhost:3000`. Verify with `GET http://localhost:3000/`, which
   returns a JSON `{ status: 'OK', ... }` response.

6. Start the frontend dev server (`npm start` in `../kryptic-frontend`) and open
   `http://localhost:4200`; its proxy forwards `/api` and `/socket.io` to port
   `3000`, so no CORS setup is needed in dev.

## Run method 4 - Production build (`npm run prod` / `npm start`)

1. Ensure PostgreSQL is running and reachable.

2. Install dependencies and create `.env.production` in `kryptic-backend/`
   (git-ignored) with production values (`NODE_ENV=production`, `PORT`, `DB_*`,
   strong `JWT_*` secrets, `CORS_ORIGIN`, and optional `ADMIN_USERNAME` /
   `ADMIN_PASSWORD`).

3. Compile TypeScript:

   ```sh
   npm install
   npm run build
   ```

   This emits `dist/src/app.js`, compiled migrations under
   `dist/src/db/migrations`, and `dist/knexfile.js`.

4. Apply the compiled production migrations (the same step performed by the
   Docker entrypoint):

   ```sh
   npx cross-env NODE_ENV=production knex migrate:latest
   ```

5. Start the compiled server:

   ```sh
   npm start
   ```

   This runs `cross-env NODE_ENV=production node dist/src/app.js` with
   `.env.production` loaded, listening on `http://localhost:3000` (or `PORT`).
   `npm run prod` runs `npm run build` followed by `npm start` in one command.

**Note:** development migrations are `.ts` files and production migrations are
compiled `.js` files; avoid pointing a development run and a production run at
the same database.

## Database migrations and admin bootstrap

- Migrations live in `src/db/migrations/` and are run with Knex; the migration
  history table is `knex_migrations`.
- `npm run migrate` applies migrations for development (`src/db/migrations`).
- `npm run migrate:rollback` rolls back the last production/development batch
  using the active Knex config.
- `npm run seed` runs Knex seeds from the configured seeds directory; the seed
  directory is currently empty unless you add seeds.
- On startup (`ensureBootstrapAdmin`), if both `ADMIN_USERNAME` and
  `ADMIN_PASSWORD` are set, the backend creates that account as `super_admin` if
  it does not exist, or promotes it and updates its password as needed. It is
  the single `super_admin`; any other `super_admin` is demoted to `admin`.
- To promote an existing account manually when not using `ADMIN_*` variables,
  update it in PostgreSQL and restart the backend:

  ```sql
  UPDATE users SET role = 'super_admin', updated_at = now() WHERE username = 'your-username';
  ```

## API and Socket.IO overview

All HTTP API routes are mounted under `/api`:

- `/api/auth` - register, login, TOTP 2FA verify/enable, refresh, logout,
  recovery codes.
- `/api/users` - own profile, user lookup/search, public keys, status.
- `/api/messages` - send/list messages and conversations, mark read, resend
  requests.
- `/api/media` - upload/download encrypted attachment bytes (accessible only to
  conversation participants).
- `/api/admin` - admin stats/system info, user management, role/public-key
  updates and encrypted message listing (requires an admin or super_admin
  token).

Error responses are JSON in the standardized shape `{ code, message }` with
sanitized messages intended for clients; the frontend localizes known error
codes.

Socket.IO uses the default namespace and authenticates with the access token:

```js
io({ path: '/socket.io', auth: { token } });
```

Do **not** call `io('/socket.io')` - Socket.IO parses that argument as a
namespace and fails with "Invalid namespace". Client events include
`join_conversation`, `send_message` (accepts optional `senderKey` and
`resentFromMessageId`), `mark_read`, `typing_start`, `typing_stop`. Server
events include `message_received`, `new_message`, `message_read`,
`presence_update`, `resend_requested` and `resend_request_resolved`.

## Message retention and encrypted media

- Read messages are permanently deleted 30 minutes after `read_at`; unread
  messages are deleted 7 days after `created_at`. Both the cleanup job and the
  database read trigger enforce this.
- Messages referenced by a `pending` resend request are exempt from expiry until
  that request is resolved.
- Attachment ciphertext is stored under
  `uploads/media/<uploaderId>/<mediaId>.bin`; only `uploads/profile` is served
  statically. `GET /api/media/:id` authorizes the caller against the owning
  active message and returns 404 to anyone else.
- Deleting a message unlinks its attachment file unless another active message
  still references the same media path; resent attachment messages reuse the
  sender's uploaded file id/type.
- Resend requests let a recipient whose browser no longer holds the private key
  ask the sender to re-encrypt an unreadable message for their current public
  key. The sender can resend or dismiss pending requests, and both sides are
  notified live. See the migrations and service code for full details.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Watch-mode development server (`tsx watch src/app.ts`, `NODE_ENV=development`) |
| `npm run prod` | Compile TypeScript, then run the compiled production server (`npm run build && npm start`) |
| `npm run build` | Compile TypeScript to `dist/` (`dist/src/app.js`, `dist/knexfile.js`) |
| `npm start` | Run the compiled server (`NODE_ENV=production node dist/src/app.js`) |
| `npm run migrate` | Apply Knex migrations |
| `npm run migrate:rollback` | Roll back the last migration batch |
| `npm run seed` | Run Knex seeds |
| `npm run docker:build` | Build the `kryptic-backend` image from the backend `Dockerfile` |
| `npm run docker:build:dev` | Build the `kryptic-backend:dev` image from the backend `Dockerfile` |
| `npm run docker:build:prod` | Build the `kryptic-backend:prod` image from the backend `Dockerfile` |
| `npm run docker:dev` | Build and run the backend image in the foreground with `.env.development` |
| `npm run docker:prod` | Build and run the detached `kryptic-backend-prod` container with `.env.production` |

There is no `npm test` script in this project; verify changes with
`npm run build`.

## Project structure

```text
Dockerfile              - multi-stage Node 22 image (build + production runtime)
docker-entrypoint.sh    - runs compiled migrations, then starts the server
knexfile.ts             - development/production Knex config
src/
  app.ts                - Express + Socket.IO server entry point
  configs/              - dotenv loading and database config
  controllers/          - request handlers
  db/
    migrations/         - Knex migrations (TypeScript)
    queries/            - database query helpers
    seeds/              - Knex seeds
  events/               - domain event helpers
  jobs/                 - scheduled cleanup jobs
  middlewares/          - auth, validation, error handling
  models/               - domain models
  routes/               - /api route definitions
  services/             - business logic (auth, users, messages, media, admin)
  sockets/              - Socket.IO event handlers
  types/                - shared TypeScript types
  utils/                - helpers (errors, crypto, formatting)
```

## Production notes

- `npm run build` emits to `dist/src/...` because the TypeScript `rootDir` is
  the project root; `dist/knexfile.js` sits alongside the emitted source.
- The production Docker entrypoint (`docker-entrypoint.sh`) runs
  `knex migrate:latest` and then `exec node dist/src/app.js`.
- The frontend nginx container proxies `/api/`, `/uploads/`, `/socket.io/` and
  `/health` to `http://backend:3000`; only the frontend port is published.
- The standalone Docker image scripts target this repository's `Dockerfile` and
  do not use the parent Compose file.
- In Compose production, `.env` values come from the parent `kryptic/.env` via
  `env_file`; changing them requires `docker compose up -d` to recreate the
  container.

## Tech stack

Node.js 22, TypeScript, Express 5, Socket.IO, PostgreSQL 16, Knex, JWT,
bcryptjs, speakeasy for TOTP, multer for encrypted uploads, Helmet,
compression, express-rate-limit and dotenv.
