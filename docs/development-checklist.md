# AbyssIQ development checklist

Phase 2 audit. Section numbers refer to the original master specification. Browser tests use independent Chromium contexts and the seeded PostgreSQL database. The catalog checks uniqueness, answer-pool structure, aliases, point assignments and source references. Source compilation and spot checks establish provenance, while individual factual errors can still be reported in-game.

| Original section | Status | Evidence and open work |
| --- | --- | --- |
| 1. Objective | Partially implemented | Free guest play and persisted competition work. Remaining scope is listed below. |
| 2. Stack | Complete and verified | Next.js, strict TypeScript, PostgreSQL, Prisma, Auth.js, Tailwind, Zod, Vitest, and Playwright. Phase 2 explicitly permits SSE. Ocean transitions now use CSS to honor reduced motion before hydration. |
| 3. Branding | Complete and verified | AbyssIQ terminology and original Pip artwork appear in desktop and mobile captures. |
| 4–5. Gameplay and scoring | Complete and verified | Seven timed free-text questions, feedback, results, replay, and every authoritative scoring outcome. Client-provided point fields cannot change results. |
| 6–7. Data | Complete and verified | 654 unique sourced prompts and 9,062 active canonical answers. Finite pools and aliases are compiled from bounded reference snapshots. The catalog correction revisions exclude Vatican City from UN-member pools, align region wording with its stated source, and correct reviewed Nobel, film, and Pokémon names. Existing dive versions remain unchanged. |
| 8. Matching | Partially implemented | Canonical and alias normalization, ambiguity handling, correction reports, and three explicitly reviewed Generation I transpositions. Broader alias coverage remains open. |
| 9. Rarity | Partially implemented | Frozen answer versions and observed submission counts in administration. Assignments use editorial estimates and source proxies. Full question-by-question rarity review remains open. |
| 10–11. Visuals and depth | Complete and verified | Original sprites, animated scene and eight depth zones. Desktop and mobile screenshot inspection caught a reduced-motion hydration bug that was fixed. |
| 12–13. Menu and gameplay | Partially implemented | Main actions, loading feedback and controls verified at desktop/mobile sizes. Physical mobile keyboard behavior is still unverified. |
| 14. Timer | Complete and verified | 25-second deadline survives reload. Late guesses score zero; a saved pre-deadline draft can score when the round closes. Concurrent submissions score once. |
| 15. Feedback | Partially implemented | Category, score, canonical name, other answers, correction reports and differentiated cues. Facts and explanations are sparse. |
| 16. Daily Descent | Complete and verified | Frozen UTC set, one resumable first attempt, rankings, and unlimited practice after completion. Published current daily questions are reserved from general pools. Separate guest identities are still separate entrants. |
| 17. Endless Ocean | Complete and verified | Per-player exposure prioritizes unseen prompts and balances categories; selection falls back after full exposure. Browser tests verify unlimited replay. |
| 18. Expeditions | Complete and verified | All twelve requested packs and bonus Number Sequences. Original icons, filtering, persisted bests and completion counts. All requested pools start full seven-question dives. Flags and Borders is currently border-heavy. |
| 19. Pressure Party | Partially implemented | Rooms, ready/start, turns, concurrent submission handling, elimination, standings, reconnect and host migration verified. The UI now clears a stale answer on turn changes and disables submissions while SSE is reconnecting. Browser tests cover the turn handoff across two independent contexts. A dedicated race-safe test covers an earned life and pool exhaustion. Physical network/load verification is open. |
| 20. Characters | Complete and verified | Nine original sprites, distinct motion variants and tested unlock boundaries. Server-validated selection follows an account across sessions and appears in party rooms. |
| 21. Streaks | Complete and verified | Ranked daily persistence, replay behavior and unlock boundaries tested. The statistics screen includes a monthly completion calendar and upcoming character. |
| 22–23. Results and sharing | Partially implemented | Breakdown, zone, score, replay and spoiler-free sharing. Personal-best highlighting and external share targets need coverage. |
| 24. Leaderboards | Partially implemented | Seven persisted standings and daily ranking verified. Identity and avatar visibility follows discovery and friendship. Dedicated test coverage for each standings filter is open. |
| 25. Stats | Partially implemented | Score, rarity, accuracy, recent history, expedition bests and wins. History beyond the recent list remains open. |
| 26. Accounts | Partially implemented | Guest migration, logout protection, and persisted diver choice tested. Full cloud preference syncing and physical-device verification remain open. |
| 27. Friends | Complete and verified | Requests, responses, removal, invitations, opt-in discovery, blocking and username reports. Browser tests cover friendship through invite and block. |
| 28. Dive Log | Partially implemented | Search, filters and replay exist. A dedicated archive calendar and archive regression coverage are open. |
| 29–30. Audio and settings | Partially implemented | Synth ambience, six rarity cues, unlock/party cues, persistent local volume and accessibility settings, privacy, export and deletion. Notification controls and full cloud syncing remain open. |
| 31. Administration | Partially implemented | Protected routes, versioning, CSV/JSON, scheduling, moderation, frequency review, and answer reports. Dedicated pack editing and browser import verification remain open. |
| 32. Database | Complete and verified | PostgreSQL migrations, indexes, persistent room state, and authoritative locks. Fresh migration, backup/restore and seed validation passed. |
| 33. Security | Partially implemented | Concurrent scoring, late guesses and daily restart covered. Administrative access checks, signed-in privacy and database-backed rate limits implemented. No independent penetration test or load audit. |
| 34–35. Accessibility/performance | Partially implemented | Desktop/mobile screenshot and overflow review completed. Full assistive-technology and sustained concurrent-load checks remain open. |
| 36. Tests | Partially implemented | 16 unit tests and 34 desktop/mobile browser and API runs pass. The browser suite verifies draft and completed-report restoration after refresh. See individual feature rows for coverage gaps. |
| 37–39. Execution/done | Partially implemented | Local production build, PostgreSQL backup/restore, Docker Compose installation, health checks, and live room smoke test pass. |
| Hosted or physical-device checks | Blocked by external infrastructure | No authorized production host or secondary physical device. Browser-context verification does not establish real-device deployment. |

## Phase 3

- [x] Full-viewport original ocean, mascot, title, accessible drawer, active dive, and report.
- [x] Server-authoritative seven-tier scoring with historical snapshots retained.
- [x] Answer label follows an animated world-depth camera. Timer and score survive navigation and reload.
- [x] Distinct rarity effects, sound cues, and reduced-motion behavior.
- [x] Browser screenshot review and overflow checks at the six requested dimensions. Shortened viewport checks cover keyboard-sized space in Chromium.
- [x] The expanded catalog contains 654 questions, 9,062 active canonical answers, and 13 expedition pools.
- [x] Catalog fact corrections shipped as new question revisions; the active catalog validates at 654 questions, 9,062 canonical answers, and 13 expedition pools. Historical dive snapshots remain intact.
- [x] Typed drafts and completed dive reports restore after a page refresh; the full desktop/mobile Playwright suite passes.
- [x] Updated depth scenery and live title/question screenshots reviewed in Chromium. Captures: `/home/djumbata/.t3/userdata/browser-artifacts/browser-screenshot-localhost-mxiluc9z-57814a3e.png` and `/home/djumbata/.t3/userdata/browser-artifacts/browser-screenshot-localhost-mxilv0fi-c79428d8.png`.
- [ ] Physical mobile keyboard behavior and hosted multiplayer are outside the local Chromium evidence.

See the [visual review and capture instructions](phase-3-visual-review.md).
