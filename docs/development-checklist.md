# AbyssIQ development checklist

- [x] Next.js App Router, strict TypeScript, PostgreSQL, Prisma migration, and repeatable seed.
- [x] Seven-question gameplay, authoritative timers, validation, six rarity tiers, and unlimited replay.
- [x] Original Pip artwork, eight depth zones, responsive layouts, and motion and audio settings.
- [x] Daily Descent, Endless Ocean, three category expeditions, Dive Log, and spoiler-free sharing.
- [x] Guest play, account migration, streaks, cosmetic characters, persistent statistics, and database-backed leaderboards.
- [x] Private friend requests and friends leaderboard.
- [x] Pressure Party with shared rooms, hidden pressure timer, duplicate detection, lives, elimination, reconnection, and rematches.
- [x] Protected administration, versioned imports, score testing, answer reports, and daily scheduling.
- [x] Desktop and mobile Chromium coverage, including two independent multiplayer sessions.
- [ ] Expand the 59-question seed toward 500 and add the remaining named expedition packs. Some starter questions still need source links and explanatory facts.
- [ ] Expand profile customization, cloud-synced cosmetics and preferences, calendar browsing and filtering, and additional accessibility and notification controls.
- [ ] Add direct in-game friend invitations, a shared-score feed, and remaining multiplayer audio and character presentation.
- [ ] Expand administrative moderation, expedition editing, and question reporting. Current reporting covers missing answers.
- [ ] Verify a hosted production deployment across physical devices and under concurrent load. Multiplayer currently uses server-sent events and PostgreSQL rather than a WebSocket and Redis transport.
