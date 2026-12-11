import { expect, test } from '@playwright/test';
import type { DiveView } from '../../src/lib/dives';
import { db } from '../../src/lib/db';

test('completed dive history includes zero points and loads historical answer pools on demand', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  await expect(page.getByTestId('round-counter')).toHaveText('01 / 07');
  const id = await page.evaluate(() => localStorage.getItem('abyssiq-active'));
  expect(id).toBeTruthy();
  let state: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  const firstRoundId = state.active!.id;
  const earlyPool = await page.request.post('/api/dive', { data: { action: 'explore', id, roundId: firstRoundId } });
  expect(earlyPool.status()).toBe(404);

  const completedRounds: { id: string; versionId: string; submitted: string }[] = [];
  for (let index = 0; index < 7; index++) {
    const round = await db.round.findUniqueOrThrow({ where: { id: state.active!.id },
      include: { version: { include: { answers: true } } } });
    await db.round.update({ where: { id: round.id }, data: { deadline: new Date(Date.now() + 20_000) } });
    const selected = index < 2 ? null : round.version.answers.find(({ points }) => points === 100)!;
    const response = await page.request.post('/api/dive', { data: selected
      ? { action: 'submit', id, roundId: round.id, answer: selected.canonical }
      : { action: 'skip', id, roundId: round.id } });
    expect(response.ok()).toBe(true);
    state = await response.json();
    completedRounds.push({ id: round.id, versionId: round.versionId, submitted: selected?.canonical ?? '' });
    if (index < 6) state = await (await page.request.post('/api/dive', { data: { action: 'next', id } })).json();
  }
  expect(state.completed).toBe(true);
  await page.reload();
  await expect(page.getByTestId('report-depth')).toHaveText('5,000 m');
  await expect(page.locator('.report-stop')).toHaveCount(7);
  await expect(page.locator('.report-stop').first().getByText('0 m', { exact: true })).toBeVisible();
  await expect(page.locator('.report-stop').first().getByText('Incorrect · 0 pts', { exact: true })).toBeVisible();
  await expect(page.locator('.report-stop').nth(1).getByText('0 m', { exact: true })).toBeVisible();
  if (process.env.REPORT_SCREENSHOTS === '1') {
    await page.screenshot({ path: `/tmp/kalmarion-dive-report-${testInfo.project.name}-viewport.png` });
  }

  const explorerRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/dive') && request.postDataJSON()?.action === 'explore') explorerRequests.push('explore');
  });
  expect(explorerRequests).toHaveLength(0);
  const explorerStop = page.locator('.report-stop').nth(2);
  await explorerStop.locator('summary').click();
  const expectedPoolSize = await db.answer.count({ where: { versionId: completedRounds[2].versionId } });
  await expect(explorerStop.locator('.answer-explorer-count')).toHaveText(`${expectedPoolSize} accepted answers`);
  await expect(explorerStop.getByText('Your answer', { exact: true })).toBeVisible();
  await expect(explorerStop.getByText('Uncharted answer', { exact: true })).toBeVisible();
  await expect.poll(() => explorerRequests.length).toBe(1);

  const answer = completedRounds[2].submitted;
  await explorerStop.getByLabel('Search accepted answers').fill(answer);
  await expect(explorerStop.locator('.answer-explorer-list > li')).toHaveCount(1);
  await expect(explorerStop.locator('[data-own-answer="true"]')).toContainText(answer);
  await explorerStop.getByLabel('Search accepted answers').clear();
  await explorerStop.getByLabel('Rarity').selectOption('Uncharted');
  await expect(explorerStop.locator('.answer-explorer-list > li[data-uncharted="true"]')).toHaveCount(1);
  await explorerStop.getByLabel('Sort by points').selectOption('low');
  if (process.env.REPORT_SCREENSHOTS === '1') {
    await page.screenshot({ path: `/tmp/kalmarion-dive-explorer-${testInfo.project.name}.png` });
    await page.screenshot({ path: `/tmp/kalmarion-dive-report-${testInfo.project.name}.png`, fullPage: true });
    const historyTop = await page.locator('.report-log').evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
    await page.evaluate((top) => window.scrollTo(0, top - 60), historyTop);
    await page.waitForTimeout(100);
    await page.screenshot({ path: `/tmp/kalmarion-dive-history-${testInfo.project.name}.png` });
  }
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy results' }).click();
  await expect(page.getByRole('status')).toHaveText('Results copied.');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Depth: 5,000 m');
  expect(copied).not.toContain(completedRounds[2].submitted);
});
