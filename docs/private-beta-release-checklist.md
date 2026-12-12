# Private beta release checklist

## Before inviting players

- [ ] Choose a persistent Node host or Docker Compose with PostgreSQL 18. Do not use a serverless host for the long-lived Pressure Party SSE route.
- [ ] Set a unique `NEXTAUTH_SECRET` (at least 32 random bytes), the production `DATABASE_URL`, and exact browser-facing `NEXTAUTH_URL`. Set `ABYSSIQ_HTTPS=1` behind TLS. Enable `ABYSSIQ_TRUST_PROXY=1` only with a trusted proxy that overwrites forwarded IP headers and blocks direct app access.
- [ ] Keep PostgreSQL private. Configure the proxy to disable buffering/compression for `/api/pressure/stream`, preserve host/protocol headers, and permit at least 60 seconds of upstream idle time.
- [ ] Take a database backup and confirm a restore into a separate empty database before the first release. Keep backup access restricted.
- [ ] Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run test:e2e` against a dedicated test database before releasing.
- [ ] Release in order: `npm ci`; `npx prisma migrate deploy`; `npm run db:seed`; `npm run db:verify`; `npm run build`; start with `npm start -- --hostname 127.0.0.1`. Compose runs migrations and seed in its migration service.
- [ ] Confirm `GET /api/health` returns 200 after startup. Check structured stderr logs and database availability.
- [ ] Smoke-test a guest dive and immediate replay, account registration/sign-in and guest migration, the daily challenge, and privacy/account deletion.
- [ ] Join a Pressure Party room from two independent devices/networks, then test a dropped/reconnected stream, host disconnect, and rematch through the production proxy.
- [ ] Assign at least one trusted moderator with `npm run db:admin -- <username>` and verify username and answer reports can be reviewed.
- [ ] Record who monitors the app, database, backups, and support inbox during the beta.

See [deployment instructions](deployment.md) for Compose setup and backup/restore commands.
