# Phase 3 visual review

AbyssIQ uses one continuous ocean renderer throughout the title, active dive, and report. The low-resolution canvas renders original reef walls, kelp, distinct depth-zone creatures, suspended particles, and parallax. The sprite, current answer, and depth scale share a camera derived from the server-validated score.

The public [Krillion daily dive](https://krillion.io/) was inspected in Chromium at desktop and mobile sizes. The reference observations informed the uninterrupted water column, restrained overlays, and delayed answer reveal. AbyssIQ uses an original mint-and-amber wordmark, lanternfish, reef tunnel, side drawer, and readout layout. All assets are drawn locally.

## Scoring and history

New question snapshots use the seven-tier edition. The migration copies the latest published answer sets into new revisions, including aliases and answer facts. Historical dives, in-flight dives, and already-open daily challenges retain their original question references and scores. Newly scheduled challenges use the new editions. The seeded Overthought choices and their editorial reasons live in [overthought.json](../scripts/catalog/overthought.json).

## Ocean milestones

- The twilight, midnight, abyssal, and hadal zone boundaries are at 200, 1,000, 4,000, and 6,000 metres. [NOAA ocean light and zones](https://oceanservice.noaa.gov/facts/light_travel.html)
- The 332-metre marker represents Ahmed Gabr’s recorded 332.35-metre scuba dive. [Guinness World Records](https://www.guinnessworldrecords.com/world-records/deepest-scuba-dive-male)
- NOAA observations document deep coral around 2,000 metres. [NOAA deep-sea coral field notes](https://oceanexplorer.noaa.gov/edu/materials/characterizing-dsc-biodiversity-exploration-notes.pdf#page=2)
- The Titanic wreck is approximately 3,800 metres deep. [Associated Press wreck depth](https://apnews.com/article/3bb78688ccc90759f4188b276b99421a)
- The 7,000-metre marker is the game limit from seven 100-point answers.

## Reproduce the screenshots

Run an AbyssIQ instance against a dedicated seeded test database. Set `DATABASE_URL` to that test database, `PLAYWRIGHT_BASE_URL` to that instance, and `CHROME_PATH` to a local Chromium executable if needed. Then run:

```sh
npx tsx scripts/capture-phase3.ts
```

The runner captures desktop and mobile title, drawer, question, start and middle of descent, all seven rarity outcomes, reports, expeditions, characters, and Pressure Party. It also checks title and gameplay at 360 × 800, 390 × 844, 430 × 932, 768 × 1024, 1280 × 720, and 1920 × 1080. The output defaults to `/tmp/abyssiq-phase3/screenshots`. Set `ABYSSIQ_CAPTURE_DIR` to choose another folder. The runner pins selected real questions in test dive slots so every tier and the 7,000-metre result can be reproduced without altering the catalog itself.
