import { expect, test } from '@playwright/test';
import type { DiveView } from '../../src/lib/dives';
import { db } from '../../src/lib/db';

test('daily restart resumes the original deadline and one concurrent answer scores', async ({ request }) => {
  const start = () => request.post('/api/dive', { data: { action: 'start', mode: 'daily' } });
  const first: DiveView = await (await start()).json();
  const second: DiveView = await (await start()).json();
  expect(second.id).toBe(first.id);
  expect(second.active?.deadline).toBe(first.active?.deadline);
  const a = first.active!;
  const round = await db.round.findUniqueOrThrow({ where: { id: a.id }, include: { version: { include: { answers: true } } } });
  const exact = round.version.answers.find(({ points }) => points === 100)!.canonical;
  const submit = () => request.post('/api/dive', { data: { action: 'submit', id: first.id, roundId: a.id, answer: exact } });
  for (const result of await Promise.all([submit(), submit(), submit()])) {
    expect(result.ok()).toBe(true);
    const state: DiveView = await result.json();
    expect(state.score).toBe(100);
    expect(state.results).toHaveLength(1);
  }
  const restart: DiveView = await (await start()).json();
  expect(restart.active).toBeNull();
  expect(restart.id).toBe(first.id);
  expect(restart.results[0].uncharted).toBe(exact);
});

test('a late guess scores zero and a new tab retains the original timer', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  await expect(page.getByText('QUESTION 1 / 7')).toBeVisible();
  const id = await page.evaluate(() => localStorage.getItem('abyssiq-active'));
  expect(id).toBeTruthy();
  const resume = () => page.request.post('/api/dive', { data: { action: 'resume', id } });
  const before: DiveView = await (await resume()).json();
  await page.reload();
  await expect(page.getByText('QUESTION 1 / 7')).toBeVisible();
  const after: DiveView = await (await resume()).json();
  expect(after.active?.deadline).toBe(before.active?.deadline);
  const round = await db.round.update({ where: { id: after.active!.id }, data: { deadline: new Date(0) },
    include: { version: { include: { answers: true } } } });
  const result = await page.request.post('/api/dive', { data: {
    action: 'submit', id, roundId: round.id, answer: round.version.answers.find(({ points }) => points === 100)!.canonical,
  } });
  const state: DiveView = await result.json();
  expect(state.score).toBe(0);
  expect(state.results[0]).toMatchObject({ expired: true, submitted: '', points: 0 });
});

test('an offline host hands the room to the connected player', async ({ browser, baseURL }) => {
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  try {
    const created = await first.request.post('/api/pressure', { data: { action: 'create', name: 'Host' } });
    const { code } = await created.json();
    const joined = await second.request.post('/api/pressure', { data: { action: 'join', name: 'Reef', code } });
    expect(joined.ok()).toBe(true);
    const stored = await db.pressureRoom.findUniqueOrThrow({ where: { code } });
    const state = stored.state as { host: string; players: { id: string; seen: number }[] };
    state.players.find(({ id }) => id === state.host)!.seen = 0;
    await db.pressureRoom.update({ where: { code }, data: { state: { ...state } } });
    const ready = await second.request.post('/api/pressure', { data: { action: 'ready', code } });
    expect(await ready.json()).toMatchObject({ host: true });
  } finally { await first.close(); await second.close(); }
});

test('all six scoring outcomes accumulate authoritatively in a single dive', async ({ request }) => {
  const versions = await db.answer.groupBy({ by: ['versionId', 'points'], where: { points: { gt: 0 } } });
  const grouped = new Map<string, number>();
  for (const { versionId } of versions) grouped.set(versionId, (grouped.get(versionId) ?? 0) + 1);
  const target = [...grouped.entries()].find(([, tiers]) => tiers === 5)?.[0];
  expect(target).toBeTruthy();
  let dive: DiveView = await (await request.post('/api/dive', { data: { action: 'start', mode: 'endless' } })).json();
  let total = 0;
  for (const points of [0, 15, 35, 60, 85, 100, 0]) {
    const round = await db.round.update({ where: { id: dive.active!.id }, data: { versionId: target },
      include: { version: { include: { answers: true } } } });
    const answer = points ? round.version.answers.find((item) => item.points === points)!.canonical : '!!!';
    const submitted = await request.post('/api/dive', {
      data: { action: 'submit', id: dive.id, roundId: round.id, answer, score: 700, points: 100 },
    });
    dive = await submitted.json();
    total += points;
    expect(dive.results.at(-1)?.points).toBe(points);
    expect(dive.score).toBe(total);
    if (!dive.completed) dive = await (await request.post('/api/dive', { data: { action: 'next', id: dive.id } })).json();
  }
  expect(dive.completed).toBe(true);
  expect(dive.score).toBe(295);
});

test('the last available answer awards an earned life and starts a fresh prompt', async ({ browser, baseURL }) => {
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  try {
    const post = async (context: typeof first, data: object) => {
      const response = await context.request.post('/api/pressure', { data });
      expect(response.ok()).toBe(true);
      return response.json();
    };
    const { code } = await post(first, { action: 'create', name: 'Current' });
    await post(second, { action: 'join', name: 'Tide', code });
    await post(first, { action: 'ready', code });
    await post(second, { action: 'ready', code });
    const running = await post(first, { action: 'start', code });
    const room = await db.pressureRoom.findUniqueOrThrow({ where: { code } });
    const state = room.state as { version: string; holder: string; players: { id: string; meter: number }[] };
    const answers = await db.answer.findMany({ where: { versionId: state.version } });
    const rarest = answers.find(({ points }) => points === 100)!;
    state.players.find(({ id }) => id === state.holder)!.meter = 100;
    await db.pressureRoom.update({ where: { code },
      data: { state: { ...state, used: answers.filter(({ id }) => id !== rarest.id).map(({ canonical }) => canonical) } } });
    const result = await post(running.yourTurn ? first : second,
      { action: 'answer', code, turn: running.turn, answer: rarest.canonical });
    expect(result.players.find(({ you }: { you: boolean }) => you)).toMatchObject({ lives: 4, meter: 20 });
    expect(result.prompt).not.toBe(running.prompt);
    expect(result.used).toEqual([]);
    expect(result.turn).not.toBe(running.turn);
    expect(result.yourTurn).toBe(false);
    expect(result.deadline).toBeUndefined();
  } finally { await first.close(); await second.close(); }
});
