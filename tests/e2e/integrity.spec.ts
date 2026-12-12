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
  await db.round.update({ where: { id: a.id }, data: { deadline: new Date(Date.now() + 20_000) } });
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

test('a rejected guess keeps the round open, clears its draft, then accepts a retry', async ({ request }) => {
  const start = await request.post('/api/dive', { data: { action: 'start', mode: 'endless' } });
  const initial: DiveView = await start.json();
  const round = await db.round.findUniqueOrThrow({ where: { id: initial.active!.id }, include: { version: { include: { answers: true } } } });
  const deadline = Date.now() + 20_000;
  await db.round.update({ where: { id: round.id }, data: { deadline: new Date(deadline) } });
  const draftResponse = await request.post('/api/dive', { data: { action: 'draft', id: initial.id, roundId: round.id, answer: 'qzxv987' } });
  expect(draftResponse.status()).toBe(200);
  const draftAck = await draftResponse.json();
  expect(draftAck).toEqual({ active: { id: round.id, draft: 'qzxv987', draftVersion: 1 } });
  const rejected = await request.post('/api/dive', { data: {
    action: 'submit', id: initial.id, roundId: round.id, answer: 'qzxv987',
  } });
  const retry: DiveView = await rejected.json();
  expect(retry).toMatchObject({ id: initial.id, score: initial.score, answerFeedback: 'rejected' });
  expect(retry.active).toMatchObject({ id: round.id, prompt: initial.active!.prompt, deadline, draft: '' });
  expect(retry.results).toHaveLength(0);
  const saved = await db.round.findUniqueOrThrow({ where: { id: round.id } });
  expect(saved.draft).toBe('');
  expect(saved.rejectedSubmission).toBe('qzxv987');

  const valid = round.version.answers.find(({ points }) => points === 100)!.canonical;
  const accepted = await request.post('/api/dive', { data: { action: 'submit', id: initial.id, roundId: round.id, answer: valid } });
  const finished: DiveView = await accepted.json();
  expect(finished.results).toHaveLength(1);
  expect(finished.results[0]).toMatchObject({ submitted: valid, points: 100, rejectedSubmission: 'qzxv987' });
});

test('a rejected submission survives timeout for reporting without scoring', async ({ request }) => {
  const initial: DiveView = await (await request.post('/api/dive', { data: { action: 'start', mode: 'endless' } })).json();
  const roundId = initial.active!.id;
  await db.round.update({ where: { id: roundId }, data: { deadline: new Date(Date.now() + 20_000) } });
  const draftResponse = await request.post('/api/dive', { data: { action: 'draft', id: initial.id, roundId, answer: 'qzxv987', draftVersion: 1 } });
  expect(draftResponse.status(), await draftResponse.text()).toBe(200);
  const reject = await request.post('/api/dive', { data: { action: 'submit', id: initial.id, roundId, answer: 'qzxv987', draftVersion: 2 } });
  expect((await reject.json()).answerFeedback).toBe('rejected');
  expect((await request.post('/api/dive', { data: { action: 'draft', id: initial.id, roundId, answer: 'qzxv987', draftVersion: 1 } })).ok()).toBe(true);
  expect(await db.round.findUniqueOrThrow({ where: { id: roundId } })).toMatchObject({
    draft: '', draftVersion: 2, rejectedSubmission: 'qzxv987',
  });
  await db.round.update({ where: { id: roundId }, data: { deadline: new Date(0) } });
  const expired: DiveView = await (await request.post('/api/dive', { data: { action: 'resume', id: initial.id } })).json();
  expect(expired.results[0]).toMatchObject({ expired: true, submitted: '', points: 0, rejectedSubmission: 'qzxv987' });
  expect((await request.post('/api/dive', { data: { action: 'report', id: initial.id, roundId } })).ok()).toBe(true);
  expect(await db.answerReport.findUniqueOrThrow({ where: { roundId } })).toMatchObject({ answer: 'qzxv987' });
});

test('submit reaches the server without waiting for a delayed autosave', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  await expect(page.getByLabel('Your answer')).toBeEnabled();
  const id = await page.evaluate(() => localStorage.getItem('abyssiq-active'));
  const state: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  const round = await db.round.findUniqueOrThrow({ where: { id: state.active!.id },
    include: { version: { include: { answers: true } } } });
  const valid = round.version.answers.find(({ points }) => points === 100)!.canonical;
  await db.round.update({ where: { id: round.id }, data: { deadline: new Date(Date.now() + 1_500) } });

  let markAutosave!: () => void;
  const autosaveStarted = new Promise<void>((resolve) => { markAutosave = resolve; });
  await page.route('**/api/dive', async (route) => {
    if (route.request().postDataJSON()?.action === 'draft') {
      markAutosave();
      await new Promise<void>((resolve) => setTimeout(resolve, 1_800));
    }
    await route.continue();
  });
  await page.getByLabel('Your answer').fill(valid);
  await autosaveStarted;
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect.poll(async () => (await db.round.findUniqueOrThrow({ where: { id: round.id } })).points,
    { timeout: 1_300 }).toBe(100);
  await page.unroute('**/api/dive');
});

test('the reading phase is server-timed and early submissions do not change the round', async ({ request }) => {
  const initial: DiveView = await (await request.post('/api/dive', { data: { action: 'start', mode: 'endless' } })).json();
  const roundId = initial.active!.id;
  expect(initial.active!.deadline - initial.active!.answerStartsAt).toBe(25_000);
  expect(initial.active!.answerStartsAt - initial.now).toBeGreaterThan(2_000);
  expect(initial.active!.answerStartsAt - initial.now).toBeLessThanOrEqual(3_000);
  await db.round.update({ where: { id: roundId }, data: { deadline: new Date(Date.now() + 30_000) } });
  const before: DiveView = await (await request.post('/api/dive', { data: { action: 'resume', id: initial.id } })).json();
  expect(before.active!.answerStartsAt).toBeGreaterThan(before.now);
  const blocked: DiveView = await (await request.post('/api/dive', { data: {
    action: 'submit', id: initial.id, roundId, answer: 'qzxv987',
  } })).json();
  expect(blocked).toMatchObject({ id: initial.id, score: before.score });
  expect(blocked.active).toMatchObject({ id: roundId, deadline: before.active!.deadline,
    answerStartsAt: before.active!.answerStartsAt, draft: '' });
  expect(blocked.results).toHaveLength(0);
});

test('the game lets a player retry an unrecognized answer in the same round', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  await expect(page.getByTestId('round-counter')).toHaveText('01 / 07');
  const id = await page.evaluate(() => localStorage.getItem('abyssiq-active'));
  expect(id).toBeTruthy();
  const before: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  const field = page.getByLabel('Your answer');
  await field.fill('qzxv987');
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Answer not recognized' })).toBeVisible();
  await expect(field).toBeFocused();
  await expect(page.getByTestId('round-counter')).toHaveText('01 / 07');
  const after: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  expect(after.active).toMatchObject({ id: before.active!.id, prompt: before.active!.prompt, deadline: before.active!.deadline, draft: '' });
  expect(after.score).toBe(before.score);
  expect(after.results).toHaveLength(0);
});

test('a late guess scores zero and a new tab retains the original timer', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  await expect(page.getByText('01 / 07')).toBeVisible();
  const id = await page.evaluate(() => localStorage.getItem('abyssiq-active'));
  expect(id).toBeTruthy();
  const resume = () => page.request.post('/api/dive', { data: { action: 'resume', id } });
  const before: DiveView = await (await resume()).json();
  await page.reload();
  await expect(page.getByText('01 / 07')).toBeVisible();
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

test('all seven scoring outcomes accumulate authoritatively in a single dive', async ({ request }) => {
  const available = await db.answer.findMany({ where: { version: { scoringVersion: 2 } },
    distinct: ['points'], select: { versionId: true, points: true, canonical: true } });
  let dive: DiveView = await (await request.post('/api/dive', { data: { action: 'start', mode: 'endless' } })).json();
  let total = 0;
  for (const points of [0, 10, 15, 30, 60, 85, 100]) {
    const target = points ? available.find((item) => item.points === points) : available[0];
    expect(target, 'catalog tier ' + points).toBeDefined();
    const round = await db.round.update({ where: { id: dive.active!.id }, data: {
      versionId: target!.versionId, deadline: new Date(Date.now() + 20_000),
    } });
    const answer = points ? target!.canonical : '!!!';
    const submitted = await request.post('/api/dive', {
      data: points
        ? { action: 'submit', id: dive.id, roundId: round.id, answer, score: 700, points: 100 }
        : { action: 'skip', id: dive.id, roundId: round.id },
    });
    dive = await submitted.json();
    total += points;
    expect(dive.results.at(-1)?.points).toBe(points);
    expect(dive.score).toBe(total);
    if (!dive.completed) dive = await (await request.post('/api/dive', { data: { action: 'next', id: dive.id } })).json();
  }
  expect(dive.completed).toBe(true);
  expect(dive.score).toBe(300);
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
