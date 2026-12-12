import { expect, test } from '@playwright/test';
import type { DiveView } from '../../src/lib/dives';
import { db } from '../../src/lib/db';

test('complete seven rounds and immediately replay on a responsive screen', async ({ page }) => {
  // Seven server-timed reading phases make this intentionally longer than the default 30s.
  test.setTimeout(60_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  for (let round = 1; round <= 7; round++) {
    await expect(page.getByText(`${String(round).padStart(2, '0')} / 07`)).toBeVisible();
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Incorrect +0' })).toBeVisible();
    await page.getByRole('button', { name: round === 7 ? 'See results' : 'Next question' }).click();
  }
  await expect(page.getByRole('heading', { name: '0 m' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: '0 m' })).toBeVisible();
  await page.getByRole('button', { name: 'Dive Again' }).click();
  await expect(page.getByText('01 / 07')).toBeVisible();
  expect(await page.locator('main').evaluate((element) => element.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('restores a draft typed immediately before refresh', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  const input = page.getByRole('textbox', { name: 'Your answer' });
  await input.fill('a newly typed answer');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Your answer' })).toHaveValue('a newly typed answer');
});

test('server freezes daily prompts and accepts a stored draft once after expiration', async ({ browser, baseURL }) => {
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  try {
    const start = { data: { action: 'start', mode: 'daily' } };
    const a: DiveView = await (await first.request.post('/api/dive', start)).json();
    const b: DiveView = await (await second.request.post('/api/dive', start)).json();
    expect(a.active?.prompt).toBe(b.active?.prompt);
    expect(a.results).toEqual([]);
    const current = await db.round.findUniqueOrThrow({
      where: { id: a.active!.id }, include: { version: { include: { answers: true } } },
    });
    const answer = current.version.answers.find(({ points }) => points === 100)!.canonical;
    const draft = { id: a.id, roundId: a.active!.id, answer };
    // Simulate a draft after the server-owned three-second reading period has ended.
    await db.round.update({ where: { id: a.active!.id }, data: { deadline: new Date(Date.now() + 25_000) } });
    expect((await first.request.post('/api/dive', { data: { ...draft, action: 'draft' } })).ok()).toBe(true);
    await db.round.update({ where: { id: a.active!.id }, data: { deadline: new Date(0) } });
    const resume = { data: { action: 'resume', id: a.id } };
    const views = await Promise.all([first.request.post('/api/dive', resume), first.request.post('/api/dive', resume)]);
    for (const response of views) {
      const state: DiveView = await response.json();
      expect(state.score).toBe(100);
      expect(state.results).toHaveLength(1);
      expect(state.results[0].expired).toBe(true);
    }
    expect((await second.request.post('/api/dive', resume)).status()).toBe(404);
    expect((await first.request.get('/api/admin')).status()).toBe(403);
  } finally { await first.close(); await second.close(); }
});

test('two independent players share a Pressure Party match and reconnect', async ({ browser, baseURL }) => {
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  try {
    const host = await first.newPage();
    const joiner = await second.newPage();
    await Promise.all([host.goto('/'), joiner.goto('/')]);
    await host.getByRole('button', { name: 'Open navigation' }).click();
    await host.getByRole('button', { name: 'Pressure Party' }).click();
    await host.getByLabel('Display name').fill('Reef');
    await host.getByRole('button', { name: 'Create room' }).click();
    const room = host.getByText(/^Room [A-Z2-9]{6}$/i);
    await expect(room).toBeVisible();
    const code = (await room.textContent())!.split(' ').at(-1)!;
    await joiner.getByRole('button', { name: 'Open navigation' }).click();
    await joiner.getByRole('button', { name: 'Pressure Party' }).click();
    await joiner.getByLabel('Display name').fill('Coral');
    await joiner.getByLabel('Room code').fill(code);
    await joiner.getByRole('button', { name: 'Join room' }).click();
    await expect(host.getByText('Coral', { exact: true })).toBeVisible();
    await host.getByRole('button', { name: 'Ready', exact: true }).click();
    await joiner.getByRole('button', { name: 'Ready', exact: true }).click();
    await expect(host.getByText('Ready', { exact: true })).toHaveCount(2);
    await host.getByRole('button', { name: 'Start match' }).click();
    await expect(host.getByText(/Holding pressure/)).toHaveCount(1);
    await expect(joiner.getByText(/Holding pressure/)).toHaveCount(1);
    const firstTurn = await Promise.any([
      host.getByLabel('Your answer').waitFor({ state: 'visible' }).then(() => host),
      joiner.getByLabel('Your answer').waitFor({ state: 'visible' }).then(() => joiner),
    ]);
    const otherTurn = firstTurn === host ? joiner : host;
    await firstTurn.getByLabel('Your answer').fill('stale unsent answer');
    const party = await db.pressureRoom.findUniqueOrThrow({ where: { code } });
    const partyState = party.state as { turn: string; version: string };
    const validAnswers = await db.answer.findMany({ where: { versionId: partyState.version, points: { gt: 0 } }, take: 2 });
    const advance = (answer: string) => firstTurn.context().request.post('/api/pressure', { data: {
      action: 'answer', code, turn: partyState.turn, answer,
    } });
    expect((await advance(validAnswers[0].canonical)).ok()).toBe(true);
    await expect(otherTurn.getByLabel('Your answer')).toBeVisible();
    await otherTurn.getByLabel('Your answer').fill(validAnswers[1].canonical);
    await otherTurn.getByRole('button', { name: 'Pass the pressure' }).click();
    await expect(firstTurn.getByLabel('Your answer')).toBeVisible();
    await expect(firstTurn.getByLabel('Your answer')).toHaveValue('');
    await joiner.reload();
    await joiner.getByRole('button', { name: 'Open navigation' }).click();
    await joiner.getByRole('button', { name: 'Pressure Party' }).click();
    await expect(joiner.getByText('Coral (you)')).toBeVisible();
    await expect(joiner.getByText(/Holding pressure/)).toHaveCount(1);
  } finally { await first.close(); await second.close(); }
});

test('Pressure Party passes turns, deducts lives, eliminates a player, and records the winner', async ({ browser, baseURL }) => {
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  async function send(context: typeof first, data: object) {
    const response = await context.request.post('/api/pressure', { data });
    expect(response.ok()).toBe(true);
    return response.json();
  }
  try {
    const { code } = await send(first, { action: 'create', name: 'Kelp' });
    await send(second, { action: 'join', name: 'Coral', code });
    await send(first, { action: 'ready', code });
    await send(second, { action: 'ready', code });
    const running = await send(first, { action: 'start', code });
    const actor = running.yourTurn ? first : second;
    const outsider = running.yourTurn ? second : first;
    const room = await db.pressureRoom.findUniqueOrThrow({ where: { code } });
    const state = room.state as { version: string };
    const accepted = await db.answer.findFirstOrThrow({ where: { versionId: state.version, points: 100 } });
    expect((await outsider.request.post('/api/pressure', { data: { action: 'answer', code, turn: running.turn, answer: accepted.canonical } })).status()).toBe(409);
    const command = { data: { action: 'answer', code, turn: running.turn, answer: accepted.canonical } };
    const simultaneous = await Promise.all([actor.request.post('/api/pressure', command), actor.request.post('/api/pressure', command)]);
    expect(simultaneous.map((response) => response.status()).sort()).toEqual([200, 409]);
    const passed = await simultaneous.find((response) => response.ok())!.json();
    expect(passed.yourTurn).toBe(false);
    expect(passed.used).toContain(accepted.canonical);
    expect(passed.deadline).toBeUndefined();
    expect((await outsider.request.post('/api/pressure', { data: { action: 'answer', code, turn: passed.turn, answer: accepted.canonical } })).status()).toBe(409);

    const now = await db.pressureRoom.findUniqueOrThrow({ where: { code } });
    const model = now.state as { holder: string; players: { id: string; lives: number }[] };
    model.players.find(({ id }) => id === model.holder)!.lives = 1;
    await db.pressureRoom.update({ where: { code }, data: { state: { ...model, deadline: 0 } } });
    const page = await outsider.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('button', { name: 'Pressure Party' }).click();
    await page.getByLabel('Display name').fill('Coral');
    await page.getByLabel('Room code').fill(code);
    await page.getByRole('button', { name: 'Join room' }).click();
    await expect(page.getByText('0 lives', { exact: true })).toBeVisible();
    await expect(page.getByText(/wins Pressure Party/)).toBeVisible();
    expect(await db.pressureMatch.count({ where: { roomCode: code } })).toBe(1);
  } finally { await first.close(); await second.close(); }
});

test('registration migrates a guest dive and protects it after sign-out', async ({ page }) => {
  await page.goto('/');
  const start = await page.request.post('/api/dive', { data: { action: 'start', mode: 'endless' } });
  const dive = await start.json() as DiveView;
  const guestCookie = (await page.context().cookies()).find(({ name }) => name === 'abyssiq-guest')!;
  const username = 'diver_' + Math.random().toString(36).slice(2, 10);
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill('A sufficiently long test passphrase');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'AbyssIQ' })).toBeVisible();
  expect((await page.request.post('/api/dive', { data: { action: 'resume', id: dive.id } })).ok()).toBe(true);
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Account' }).click();
  await expect(page.getByRole('heading', { name: username })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'AbyssIQ' })).toBeVisible();
  await page.context().addCookies([guestCookie]);
  expect((await page.request.post('/api/dive', { data: { action: 'resume', id: dive.id } })).status()).toBe(404);
});

test('only the first daily completion counts for standings and streaks', async ({ request }) => {
  for (const competitive of [true, false]) {
    const start = await request.post('/api/dive', { data: { action: 'start', mode: 'daily' } });
    let dive: DiveView = await start.json();
    for (let index = 0; index < 7; index++) {
      await db.round.update({ where: { id: dive.active!.id }, data: { deadline: new Date(Date.now() + 20_000) } });
      const round = await db.round.findUniqueOrThrow({ where: { id: dive.active!.id },
        include: { version: { include: { answers: true } } } });
      const best = round.version.answers.find(({ points }) => points === 100)!.canonical;
      const response = await request.post('/api/dive', {
        data: { action: 'submit', id: dive.id, roundId: dive.active!.id, answer: best },
      });
      expect(response.ok()).toBe(true);
      dive = await response.json();
      if (!dive.completed) {
        const following = await request.post('/api/dive', { data: { action: 'next', id: dive.id } });
        dive = await following.json();
      }
    }
    expect(dive.completed).toBe(true);
    expect(dive.score).toBe(700);
    expect(dive.competitive).toBe(competitive);
  }
  const profile = await (await request.get('/api/profile')).json();
  expect(profile.streak).toBe(1);
  expect(profile.games).toBe(2);
  expect(profile.dailyScore).toBe(700);
  expect(profile.rarity[100]).toBe(14);
  const standings = await (await request.get('/api/leaderboard?scope=daily')).json();
  expect(standings.filter(({ name }: { name: string }) => name === 'You')).toHaveLength(1);
});

test('Cosmic Depths starts a free seven-question expedition', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Expeditions' }).click();
  await page.getByRole('button', { name: 'Cosmic Depths' }).click();
  await expect(page.getByText('Cosmic Depths', { exact: true })).toBeVisible();
  await expect(page.getByText('01 / 07')).toBeVisible();
});

test('all twelve requested expeditions start with a full finite pool', async ({ request }) => {
  const names = ['Around the World', 'Ancient Civilizations', 'Animal Kingdom', 'Scientific Frontier',
    'Movie Universe', 'Gaming Legends', 'Sporting History', 'Cosmic Depths', 'Language Lab',
    'Musical Odyssey', 'Flags and Borders', 'Random Knowledge'];
  const profile = await (await request.get('/api/profile')).json();
  for (const pack of names) {
    expect(profile.expeditions.find(({ name }: { name: string }) => name === pack).count).toBeGreaterThanOrEqual(14);
    const response = await request.post('/api/dive', { data: { action: 'start', mode: 'expedition', pack } });
    expect(response.ok(), pack).toBe(true);
    const dive = await response.json() as DiveView;
    expect(dive.pack).toBe(pack);
    expect(dive.active?.number).toBe(1);
    expect(await db.round.count({ where: { diveId: dive.id } })).toBe(7);
  }
});
