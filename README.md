# Kryptic Backend

Express + Socket.io + PostgreSQL backend for the Kryptic end-to-end encrypted
chat app. The Angular client lives in `../kryptic-frontend`.

The server only ever stores ciphertext: message content is encrypted in the
browser (AES-256-GCM) and the per-message session key is wrapped with the
recipient's RSA public key. A second copy of the session key is wrapped for the
sender so they can read their own history.

## Running the full app with Docker

The Compose file is in the **parent** folder, one level above this repository.
All credentials, secrets and the bootstrap admin login come from a single
`.env` file next to `docker-compose.yml` (see `../.env.example`); nothing is
hardcoded in the Compose file.

```sh
cd ..
cp .env.example .env       # first run only; then edit .env
docker compose up -d --build
```

Edit `.env` before the first start:

* `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` - database credentials,
  shared by the PostgreSQL container and the backend.
* `JWT_SECRET`, `JWT_REFRESH_SECRET` - long random strings, e.g. generate with
  `openssl rand -hex 32`.
* `ADMIN_USERNAME`, `ADMIN_PASSWORD` - the super administrator account the
  backend creates (or promotes/updates) on startup. Username 3-50 characters,
  password at least 8 characters. Sign in with it and open **Admin** in the
  navbar. This is the only account that can add or remove admins.
* `CORS_ORIGIN`, `FRONTEND_PORT`, pool sizes, token lifetimes and the optional
  `JWT_2FA_SECRET` / `JWT_RESET_SECRET` (blank derives them from `JWT_SECRET`).

Open http://localhost (`FRONTEND_PORT` if changed). Only the frontend (nginx)
is published; it proxies `/api` and `/socket.io` to the backend, and the
backend container applies migrations on start.

To change `.env` values or deploy new code later, edit/pull and re-run from
`kryptic/`:

```sh
docker compose up -d --build
```

* `docker compose up -d` recreates the containers so updated `.env` values
  reach the services. `docker compose restart` does **not** reload `.env`.
* Changing `ADMIN_USERNAME` / `ADMIN_PASSWORD` creates a new admin or updates
  the existing admin's password on the next backend start; the old password's
  tokens are invalidated.
* `POSTGRES_PASSWORD` only takes effect when the database volume is first
  created. To change it on an existing volume, either wipe the database with
  `docker compose down -v` or update the role's password inside PostgreSQL to
  match the new `.env` (then `docker compose up -d`).
* `docker compose down` stops the stack and keeps data; `docker compose down -v`
  also removes the database and uploads volumes.

From this folder the same thing is available as:

```sh
npm run docker:up
npm run docker:down
npm run docker:clean
```

## Running locally (without Docker)

1. Start PostgreSQL and create a database (defaults: `kryptic` on
   `localhost:5432`, user `postgres`).
2. Create/edit `.env.development` in this folder (git-ignored) with the
   database credentials (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`,
   `DB_NAME`) and JWT secrets (`JWT_SECRET`, `JWT_REFRESH_SECRET`). Set
   `ADMIN_USERNAME` (3-50 chars) and `ADMIN_PASSWORD` (at least 8 chars) there
   too if you want the bootstrap super admin created on `npm run dev`. See
   `../.env.example` for every supported variable. Without `ADMIN_USERNAME`,
   no account is promoted automatically; set an existing account's role in
   PostgreSQL if you need one (see the admin section below).
3. Install and start:

   ```sh
   npm install
   npm run migrate     # apply database migrations
   npm run dev         # tsx watch on http://localhost:3000
   ```

The frontend dev server (`ng serve` in `../kryptic-frontend`) proxies `/api`
and `/socket.io` to port 3000, so no CORS setup is needed.

## API

All routes are mounted under `/api`:

| Area | Routes |
|------|--------|
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/2fa/verify`, `POST /auth/2fa/enable`, `POST /auth/refresh`, `POST /auth/logout` |
| Users | `GET/PUT /users/me`, `GET /users/:id`, `GET /users/:id/public-key`, `GET /users/search?username=`, `POST /users/status` |
| Messages | `POST /messages`, `GET /messages/conversations`, `GET /messages/unread`, `GET /messages/:userId`, `POST /messages/:id/read`, `POST /messages/:id/resend-request`, `GET /messages/resend-requests`, `GET /messages/resend-requests/requested`, `POST /messages/resend-requests/:requestId/dismiss` |
| Media | `POST /media?type=image\|video\|audio\|file` (raw encrypted bytes), `GET /media/:id` (participants only) |
| Admin | `GET /admin/stats`, `GET /admin/system`, `GET/POST /admin/users?search=&limit=&offset=`, `DELETE /admin/users/:id`, `PATCH /admin/users/:id/role`, `PUT /admin/users/:id/public-key`, `GET /admin/messages?limit=&offset=` |

Admin routes require a valid access token whose database role is `admin` or
`super_admin`; regular users receive `403`. `GET /admin/users` searches
usernames server-side (`ILIKE`, case-insensitive) and paginates newest first
(default 10 per page, max 100). `GET /admin/messages` paginates newest first
(default 20 per page, max 100). The bootstrap account from
`ADMIN_USERNAME` / `ADMIN_PASSWORD` is the single `super_admin`: only it can
create admin accounts, change roles or delete admins. Simple admins can still
manage regular users, public keys and encrypted messages. The super admin role
cannot be granted through the API - change `ADMIN_USERNAME` and restart (the
previous super admin is demoted to `admin`).

To promote an existing account without `ADMIN_USERNAME` (for example in local
development), update it directly and restart the backend:

```sql
UPDATE users SET role = 'super_admin', updated_at = now() WHERE username = 'parsalemi';
```

Keep exactly one `super_admin`: when `ADMIN_USERNAME` is set, the next backend
start promotes that account and demotes any other `super_admin` to `admin`.

Specific user routes (`/me`, `/search`, `/:id/public-key`) are registered
before `/:id` so they are not swallowed by the id parameter.

### Resend requests

When a recipient's browser no longer holds the private key that can decrypt an
old message (`[unable to decrypt]`), the recipient can ask the sender to resend
it for their current public key. The migration
`20261219000000_add_resend_requests` adds the `resend_requests` table, the
`messages.resent_from_message_id` column, and updates the read-message cleanup
trigger.

* `POST /messages/:messageId/resend-request` (recipient only): requires the
  requester to be the original receiver and to already have a `public_key`
  (otherwise `400` `"Generate a new key pair before asking for a resend"`).
  There is one row per `(message_id, requester_id)`; asking again re-opens a
  dismissed/sent row to `pending`. A `pending` request protects its source
  message from permanent expiry (30 minutes after read / 7 days after send) and
  the expired-media sweep, and emits `resend_requested` to the sender's
  personal room.
* `GET /messages/resend-requests`: pending requests addressed to the
  authenticated sender, including the active source `message` so the client
  can decrypt its own copy for review. `GET /messages/resend-requests/requested`
  lists the recipient's requests so bubbles can show `Resend requested` /
  `Resent` state.
* `POST /messages/resend-requests/:requestId/dismiss` (sender only): marks a
  pending request `dismissed` and emits `resend_request_resolved` to both
  parties. The recipient may ask again later.
* `send_message` (Socket.io) or `POST /messages` accepts `resentFromMessageId`
  (`resent_from_message_id`): the source must be the sender's own message to
  the same recipient. Creating the resent message marks all its pending
  requests `sent` and emits `resend_request_resolved` to both parties, so the
  recipient's old bubble updates while the fresh readable bubble is tagged
  `Resent`. Deleting a message permanently removes it (and its pending requests
  via the foreign-key cascade); pending-request sources are skipped by
  `purgeExpiredMessages()` and `getExpiredMediaPaths()`.

### Message retention

Expired messages are permanently deleted from the database, never left behind
as soft-deleted rows for the admin messages view:

* **Read messages** are deleted 30 minutes after `read_at` (both by the
  5-minute cleanup job and by the read trigger).
* **Unread messages** are deleted 7 days after they were sent (`created_at`).
* `DELETE /messages/:messageId` permanently deletes the row immediately.
* Messages referenced by a `pending` resend request are exempt from expiry
  until the request is resolved.
* Attachment files belonging to deleted rows are unlinked unless another
  active message still references the same media path.
* Migration `20261220000000_hard_delete_expired_messages` removes any legacy
  soft-deleted rows and updates the read trigger; its `down` restores the
  previous trigger.

### Encrypted media storage

The browser encrypts each attachment with AES-256-GCM and uploads only the
ciphertext. The server stores files in `uploads/media/<uploaderId>/<mediaId>.bin`
and records the path on the message row. Accepted type values are `image`,
`video`, `audio`, and `file` (generic safe documents, archives, and binaries;
the client-side picker restricts uploads to an allowlist). The attachment
key/IV/name/MIME travel inside the already-encrypted message content, so the
server cannot read them.
`GET /media/:id` authorizes the caller against the owning active message and
returns 404 to anyone else. Only `uploads/profile` is served statically; the
media tree is not publicly reachable. Read and unread messages are permanently
deleted according to the retention rules above and their attachment files are
removed with them, while a pending resend request keeps the source alive.
Resent media messages reuse the sender's existing file id
(`mediaId`/`mediaType`) on a new active message row; deleting one message only
removes the file when no active message still references its path.

## Sockets

Connect to the default namespace with the access token:

```js
io({ path: '/socket.io', auth: { token } });
```

Do **not** call `io('/socket.io')` — that is parsed as a namespace and fails
with "Invalid namespace".

Client → server: `join_conversation`, `send_message` (accepts optional
`senderKey` and `resentFromMessageId`), `mark_read`, `typing_start`,
`typing_stop`.
Server → client: `message_received`, `new_message`, `message_read`,
`presence_update`, `resend_requested` and `resend_request_resolved` (both
payload `{ request }` with the request row, requester username and source
message when included).

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | watch-mode dev server (`tsx`) |
| `npm run build` | compile to `dist/` |
| `npm start` | run the compiled server (`dist/src/app.js`) |
| `npm run migrate` | apply Knex migrations |
| `npm run migrate:rollback` | roll back the last batch |

## Production notes

* `npm run build` emits to `dist/src/...` (the TypeScript `rootDir` is the
  project root), with `dist/knexfile.js` next to it.
* The production entrypoint (`docker-entrypoint.sh`) runs
  `knex migrate:latest` and then `node dist/src/app.js`.
* Dev migrations are `.ts` files and production migrations are `.js`; do not
  point the two modes at the same database.
