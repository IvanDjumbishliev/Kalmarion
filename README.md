# AbyssIQ

**Think rarer. Dive deeper.**

A free underwater trivia game with seven free-text questions per dive. Each prompt gives you 25 seconds to find an uncommon correct answer. The server awards 0, 10, 15, 30, 60, 85, or 100 points and takes your diver ten metres deeper for each point earned. Guests can start immediately and replay without limits.

## Local setup

You need Node.js 22.13 or later, npm, and PostgreSQL. Create a PostgreSQL database and user that owns it, then run these commands from the repository root.

```sh
npm ci
cp .env.example .env
openssl rand -hex 32
```

In `.env`, set `DATABASE_URL` to the database connection string and paste the generated secret into `NEXTAUTH_SECRET`. Keep `NEXTAUTH_URL=http://localhost:3000` for local development.

```sh
npx prisma migrate deploy
npm run db:seed
npm run dev
```

Open [localhost:3000](http://localhost:3000). The seed can run again safely. It adds missing questions without replacing live versions, schedules, or scores.

## Playing

- **Daily Descent** opens the same frozen seven questions for everyone. An unfinished first attempt resumes in place and retains its timer. The first completed attempt counts toward the daily leaderboard and streak. Subsequent attempts are practice. The challenge changes at midnight UTC.
- **Endless Ocean** draws seven questions, prioritizing categories and prompts you have encountered less recently.
- **Expeditions** offers all twelve requested packs and the bonus Number Sequences pack. Each pack tracks completed dives and a personal best.
- **Dive Log** lets you replay earlier daily challenges that were generated or scheduled.
- **Pressure Party** supports private rooms of 2–12 players. Create a room, share the six-character code, and have each player mark themselves ready. The host starts the match. A valid unused answer passes the turn. The holder loses a life on expiration, and the last surviving player wins.

Guest history and progression are associated with the browser's secure guest identity. Account registration can transfer this history to a password-protected account. Signed-in players can use their history on another device.

## Administration

Register an ordinary account in the game and run the following command on the server to grant it administration access.

```sh
npm run db:admin -- example_username
```

Open **Account → Administration** after signing in. The dashboard can preview, create and version questions, test answers, switch publication status, import and export question data, review missing-answer reports, and freeze a future daily schedule. Editing questions creates new versions. Earlier dives and scheduled dailies continue to use their original versions.

Imports accept a JSON array with up to 100 questions per batch. CSV has the same fields as headers, with `sources` and `answers` encoded as JSON inside quoted cells. Every imported question must have unique normalized answers, a verification source, and one 100-point answer. Export an existing question for a template.

```json
[
  {
    "id": "official-un-languages",
    "prompt": "Name one of the official languages of the United Nations.",
    "category": "Languages",
    "subcategory": "International organizations",
    "difficulty": "mixed",
    "published": false,
    "sources": ["https://ask.un.org/faq/14463"],
    "answers": [
      { "canonical": "English", "aliases": [], "points": 10 },
      { "canonical": "French", "aliases": ["Français"], "points": 15 },
      { "canonical": "Spanish", "aliases": ["Español"], "points": 30 },
      { "canonical": "Chinese", "aliases": ["Mandarin"], "points": 60 },
      { "canonical": "Arabic", "aliases": [], "points": 85 },
      { "canonical": "Russian", "aliases": [], "points": 100 }
    ]
  }
]
```

## Verification

Run the browser suite against a dedicated seeded test database. It creates and finishes games, registers accounts, and makes controlled timer changes to its own test records.

```sh
npm run lint
npm run typecheck
npm test
npm run db:verify
npx playwright install chromium
npm run test:e2e
npm run build
```

Set `CHROME_PATH` to an installed Chrome executable if you want Playwright to use it instead. The suite runs desktop and mobile Chromium projects. To test Pressure Party manually from one computer, open the game in two independent browser profiles. To test on another device, run the server with `--hostname 0.0.0.0` and use the host machine’s LAN address on both devices.

## Deploying

Set `DATABASE_URL`, `NEXTAUTH_SECRET`, and `NEXTAUTH_URL` in the hosting environment. Set `ABYSSIQ_HTTPS=1` behind HTTPS so guest cookies are secure. Build and run the Node application.

```sh
npm ci
npx prisma migrate deploy
npm run db:seed
npm run build
npm start
```

Pressure Party uses authenticated server-sent events for live updates and HTTP for player actions. Use a host that supports long-lived HTTP responses. Disable buffering for `/api/pressure/stream` and allow HTTP idle timeouts longer than the stream heartbeat. Room updates take PostgreSQL row locks and match records are persisted. Database-backed abuse limits and room locks work across Node processes. See the [deployment guide](docs/deployment.md) for Docker, environment variables, proxy configuration, backups, restore, and health checks.

The request time on the server determines whether a timed answer counts as a submission. A draft received before the deadline can score on expiration. A draft that is still in transit when time expires may be absent from the result.

See the [question catalog provenance](scripts/catalog/SOURCES.md) for the source snapshots and rarity inputs. See the [development checklist](docs/development-checklist.md) for what has been built and what remains from the full specification.
