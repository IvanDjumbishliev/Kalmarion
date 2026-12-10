import { expect, test } from '@playwright/test';
import type { DiveView } from '../../src/lib/dives';
import { db } from '../../src/lib/db';

test('complete seven rounds and immediately replay on a responsive screen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  for (let round = 1; round <= 7; round++) {
    await expect(page.getByText(`QUESTION ${round} / 7`)).toBeVisible();
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Incorrect +0' })).toBeVisible();
    await page.getByRole('button', { name: round === 7 ? 'See results' : 'Next question' }).click();
  }
  await expect(page.getByRole('heading', { name: '0 / 700' })).toBeVisible();
  await page.getByRole('button', { name: 'Dive Again' }).click();
  await expect(page.getByText('QUESTION 1 / 7')).toBeVisible();
  expect(await page.locator('main').evaluate((element) => element.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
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
    await host.getByRole('button', { name: 'Pressure Party' }).click();
    await host.getByLabel('Display name').fill('Reef');
    await host.getByRole('button', { name: 'Create room' }).click();
    const room = host.getByText(/^Room [A-Z2-9]{6}$/i);
    await expect(room).toBeVisible();
    const code = (await room.textContent())!.split(' ').at(-1)!;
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
    await joiner.reload();
    await joiner.getByRole('button', { name: 'Pressure Party' }).click();
    await expect(joiner.getByText('Coral (you)')).toBeVisible();
    await expect(joiner.getByText(/Holding pressure/)).toHaveCount(1);
  } finally { await first.close(); await second.close(); }
});
