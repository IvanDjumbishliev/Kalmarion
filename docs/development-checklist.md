# AbyssIQ development checklist

Phase 2 baseline audit. Section numbers refer to the original master specification. Status reflects the actual application and the evidence in the browser and unit suites, rather than the presence of a route or schema.

| Original section | Status | Evidence and open work |
| --- | --- | --- |
| 1. Objective | Partially implemented | Playable free full-stack game. Content, polish, and production gaps below. |
| 2. Stack | Complete and verified | Next.js, strict TypeScript, PostgreSQL, Prisma, Auth.js, Tailwind, Motion, Zod, Vitest, and Playwright. Phase 2 explicitly permits SSE. |
| 3. Branding | Complete and verified | AbyssIQ, terminology, and original Pip artwork appear in the browser. |
| 4. Gameplay | Complete and verified | Seven timed free-text questions, feedback, results, replay. |
| 5. Scoring | Partially implemented | Fixed server tiers. All individual tier integration cases and curation still need coverage. |
| 6–7. Data | Partially implemented | Versioned finite answer pools and imports. 59 questions, sparse provenance, editorial scoring by input order. |
| 8. Matching | Partially implemented | Canonical and alias normalization, ambiguity handling and correction reports. Controlled typo tolerance and broader aliases pending. |
| 9. Rarity | Partially implemented | Frozen answer versions. Frequency aggregation and ranking review pending. |
| 10–11. Visuals and depth | Partially implemented | Original sprites and continuously animated depth. Zone-specific detail, desktop/mobile screen review and motion differentiation pending. |
| 12–13. Menu and gameplay | Partially implemented | Main actions and controls work. Loading states and mobile keyboard and focus behavior need review. |
| 14. Timer | Partially implemented | Server deadline and stored pre-deadline draft verified. Refresh and concurrent submit cases need coverage. |
| 15. Feedback | Partially implemented | Category, score, canonical name, other answers and reports. Facts are sparse; differentiated effects need work. |
| 16. Daily Descent | Partially implemented | Frozen UTC set, rankings, and replay. Starting multiple daily games can disclose answers before the ranked attempt finishes. |
| 17. Endless Ocean | Partially implemented | Unlimited replay verified. Exposure currently covers only a short recent window. |
| 18. Expeditions | Partially implemented | Five packs; Cosmic Depths tested. Seven requested packs and pack statistics missing. |
| 19. Pressure Party | Partially implemented | Rooms, ready/start, turns, elimination, standings, reconnect verified in two contexts. Race, host handoff, rewards, exhaustion and physical deployment need verification. |
| 20. Characters | Partially implemented | Nine silhouettes and selection. Shared animation and local selection; missing consistently synchronized profile/party display. |
| 21. Streaks | Partially implemented | Ranked daily persistence and replay behavior tested. Calendar, upcoming unlock and notification missing. |
| 22–23. Results and sharing | Partially implemented | Breakdown, zone, score, replay and spoiler-free sharing. Personal best and sharing fallbacks need coverage. |
| 24. Leaderboards | Partially implemented | Seven persisted standings. Daily verified, other views unverified; character and visibility controls missing. |
| 25. Stats | Partially implemented | Score, rarity, accuracy, recent history and wins. Pack and deeper history views missing. |
| 26. Accounts | Partially implemented | Guest registration migration and sign-out protection verified. Cross-device sign-in and synchronized preferences need coverage. |
| 27. Friends | Partially implemented | Requests, responses and standings. Private invites, blocking, reports, and browser verification missing. |
| 28. Dive Log | Partially implemented | Search, filters and replay exist. No calendar view; archive flow needs verification. |
| 29–30. Audio and settings | Partially implemented | Synth ambience and persistent local audio/accessibility options. Rarity-specific sounds, unlock and party cues, privacy and notification controls incomplete. |
| 31. Administration | Partially implemented | Protected routes, versioning, CSV/JSON, scheduling. Unauthorized check passes. Moderator queue, pack editing and browser import verification pending. |
| 32. Database | Partially implemented | PostgreSQL versioning, indexes and locks. Some original domain tables represented by simpler stored models. |
| 33. Security | Partially implemented | Scores and turn state authoritative. Daily disclosure issue, process-local rate limiting, and expired-guess regression coverage remain. |
| 34–35. Accessibility/performance | Partially implemented | Prior desktop and mobile layouts tested. Keyboard, contrast and concurrent load audit pending. |
| 36. Tests | Partially implemented | Six unit and fourteen browser cases at baseline. Dataset, all packs, race and refresh cases missing. |
| 37–39. Execution/done | Partially implemented | Rebuild runs locally and production build passes. Full specification remains open. |
| Hosted or physical-device checks | Blocked by external infrastructure | No authorized production host or physical secondary device in this workspace. Local independent browser contexts are available. |
