# Deploying AbyssIQ

AbyssIQ runs as a long-lived Node server backed by PostgreSQL. Web clients reach Pressure Party over HTTP and server-sent events. Run database migrations once per release before starting app instances.

For the preflight tasks and limits of this private beta, see the [release checklist](private-beta-release-checklist.md) and [known issues](private-beta-known-issues.md).

## Environment

| Variable | Use |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string for the app, migrations and seed. Use a URL-encoded password. |
| `NEXTAUTH_URL` | The full public origin, including scheme and port. Use the same origin for browser login and API requests. |
| `NEXTAUTH_SECRET` | Private session encryption secret. Generate at least 32 bytes with `openssl rand -hex 32`. Share it across app replicas. |
| `ABYSSIQ_HTTPS` | Set to `1` when browsers connect over TLS so guest cookies carry the Secure flag. Compose requires an explicit `1` or `0`. |
| `ABYSSIQ_TRUST_PROXY` | Set to `1` only when a controlled reverse proxy overwrites `X-Real-IP` and direct app access is blocked. Rate limiting otherwise uses a shared direct-request bucket. |
| `POSTGRES_PASSWORD` | Required by the optional Compose database service. |
| `DOCKER_DATABASE_URL` | Compose connection URL with `db:5432` as the host. |
| `ABYSSIQ_PORT` | Optional host port for Compose. Defaults to 3000 and binds to loopback. |
| `CHROME_PATH` | Optional Chromium executable path for the browser test suite. |
| `PLAYWRIGHT_BASE_URL` | Optional address for an already running test server, including a production build. Set `DATABASE_URL` to that server’s dedicated test database before running the browser suite. |

## Run on a Node host

```sh
npm ci
npx prisma migrate deploy
npm run db:seed
npm run db:verify
npm run build
npm start -- --hostname 127.0.0.1
```

With a database and TLS proxy already provisioned, the same application can run in multiple Node instances. Rate limits, question versions, room state, and results are stored in PostgreSQL. The proxy must disable buffering and compression for `/api/pressure/stream`, preserve forwarded host and protocol, and allow at least 60 seconds of upstream idle time. Streams emit transport keep-alives every 15 seconds and the browser reconnects on transport interruption. Limit direct connections to the app to avoid spoofed client-address headers.

For a LAN smoke test with no proxy, bind to `0.0.0.0` and set `NEXTAUTH_URL` to the host’s LAN HTTP origin before starting the process. Use that origin from both devices. Hosted and physical-device verification remain separate from tests that use multiple browser contexts on one machine.

## Docker Compose

Copy `.env.example` to an untracked environment file and restrict its permissions. Set the database password, URL, and authentication secret, then run:

```sh
cp .env.example .env
chmod 600 .env
```

The example values are for local development. Before sharing access, set `NEXTAUTH_URL` to the exact browser-facing origin, generate a unique `NEXTAUTH_SECRET`, and set `ABYSSIQ_HTTPS=1` when TLS terminates at the proxy. Compose requires explicit values for `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, and `ABYSSIQ_HTTPS`. Set `ABYSSIQ_TRUST_PROXY=1` only when the proxy overwrites forwarded address headers and direct access to the app is blocked.

```sh
docker compose up --build -d
docker compose ps
curl -fsS http://localhost:3000/api/health
```

The migration job waits for PostgreSQL, applies migrations and seeds missing entries. Seeding is idempotent and can be repeated to add missing catalog entries. The app starts only after this job succeeds and keeps its database in the `abyssiq-data` volume. Preserve that volume and its backups across releases. PostgreSQL is reachable by the app network; the app port is bound to the host loopback for reverse proxy use.

## Backup and restore

Use a `pg_dump` client at least as new as the target PostgreSQL server. Back up into storage outside the app container and keep access to backup files restricted.

```sh
pg_dump --format=custom --file=abyssiq.dump "$DATABASE_URL"
```

Restore into a new empty database, verify it, and switch the application's connection URL only when ready.

```sh
pg_restore --exit-on-error --no-owner --no-acl --dbname="$RESTORE_DATABASE_URL" abyssiq.dump
DATABASE_URL="$RESTORE_DATABASE_URL" npx prisma migrate status
DATABASE_URL="$RESTORE_DATABASE_URL" npm run db:verify
```

Expired request buckets and rooms can be removed with an operational cleanup job. Keep pressure match history and game snapshots according to your retention requirements.

```sql
DELETE FROM "RateBucket" WHERE "window" < now() - interval '24 hours';
DELETE FROM "PressureRoom" WHERE "expiresAt" < now() - interval '24 hours';
DELETE FROM "RoomInvitation" WHERE "createdAt" < now() - interval '24 hours';
```

## Visibility and checks

`GET /api/health` returns 200 after PostgreSQL responds and 503 when unavailable. Application error records are emitted to stderr as JSON with a timestamp, event, and error class. Request bodies, session tokens, and database connection strings are omitted. Retain deployment logs and monitor database pool pressure and active SSE connections before increasing traffic.
