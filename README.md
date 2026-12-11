# Kryptic Backend

Express + Socket.io + PostgreSQL backend for the Kryptic end-to-end encrypted
chat app. The Angular client lives in `../kryptic-frontend`.

The server only ever stores ciphertext: message content is encrypted in the
browser (AES-256-GCM) and the per-message session key is wrapped with the
recipient's RSA public key. A second copy of the session key is wrapped for the
sender so they can read their own history.

## Running the full app with Docker

The Compose file is in the **parent** folder, one level above this repository:

```sh
cd ..
docker compose up -d --build
```

Open http://localhost. Only the frontend (nginx) is published; it proxies
`/api` and `/socket.io` to the backend, and the backend container applies
migrations on start. Use `docker compose down -v` to wipe the database.

From this folder the same thing is available as:

```sh
npm run docker:up
npm run docker:down
npm run docker:clean
```

## Running locally (without Docker)

1. Start PostgreSQL and create a database (defaults: `kryptic` on
   `localhost:5432`, user `postgres`).
2. Copy `.env.development` (already present for local dev; it is git-ignored)
   and adjust the database credentials and JWT secrets.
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
| Messages | `POST /messages`, `GET /messages/conversations`, `GET /messages/unread`, `GET /messages/:userId`, `POST /messages/:id/read` |
| Media | `POST /media?type=image\|video\|audio` (raw encrypted bytes), `GET /media/:id` (participants only) |

Specific user routes (`/me`, `/search`, `/:id/public-key`) are registered
before `/:id` so they are not swallowed by the id parameter.

### Encrypted media storage

The browser encrypts each attachment with AES-256-GCM and uploads only the
ciphertext. The server stores files in `uploads/media/<uploaderId>/<mediaId>.bin`
and records the path on the message row. The media key/IV/name/MIME travel
inside the already-encrypted message content, so the server cannot read them.
`GET /media/:id` authorizes the caller against the owning message and returns
404 to anyone else. Only `uploads/profile` is served statically; the media tree
is not publicly reachable. Read messages are soft-deleted after 30 minutes and
their attachment files are removed with them.

## Sockets

Connect to the default namespace with the access token:

```js
io({ path: '/socket.io', auth: { token } });
```

Do **not** call `io('/socket.io')` — that is parsed as a namespace and fails
with "Invalid namespace".

Client → server: `join_conversation`, `send_message`, `mark_read`,
`typing_start`, `typing_stop`.
Server → client: `message_received`, `new_message`, `message_read`,
`presence_update`.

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
