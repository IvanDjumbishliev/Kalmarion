import { expect, test } from '@playwright/test';
import type { DiveView } from '../../src/lib/dives';
import { db } from '../../src/lib/db';
import { isKnownEnglishWordOrPhrase } from '../../src/lib/english-word-guard';
import { matchAnswer } from '../../src/lib/scoring';

function uniqueTypo(answers: { canonical: string; normalized: string; points: number; aliases: { normalized: string; precise: string | null }[] }[]) {
  for (const answer of answers) {
    if (!/^[\p{L}]{5,}$/u.test(answer.canonical)) continue;
    const typo = answer.canonical[0] + answer.canonical;
    const match = matchAnswer(typo, answers, { autoCorrect: true, isKnownWord: isKnownEnglishWordOrPhrase });
    if (match.type === 'corrected' && match.answer.canonical === answer.canonical) return { typo, answer };
  }
  throw new Error('No safe autocorrect example in this round.');
}

test('three-second server reading phase precedes the answer timer and survives refresh', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  await expect(page.getByTestId('round-counter')).toHaveText('01 / 07');
  const id = await page.evaluate(() => localStorage.getItem('abyssiq-active'));
  expect(id).toBeTruthy();
  const current: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  const roundId = current.active!.id;
  await db.round.update({ where: { id: roundId }, data: { deadline: new Date(Date.now() + 28_000) } });
  await page.reload();
  const reading: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  expect(reading.active!.deadline - reading.active!.answerStartsAt).toBe(25_000);
  await expect(page.getByRole('status').filter({ hasText: 'Your 25-second answer window starts next' })).toBeVisible();
  await expect(page.getByLabel('Your answer')).toBeHidden();
  await page.reload();
  const resumed: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  expect(resumed.active).toMatchObject({ id: roundId, deadline: reading.active!.deadline,
    answerStartsAt: reading.active!.answerStartsAt });
  await expect(page.getByLabel('Your answer')).toBeVisible({ timeout: 5_000 });
  await expect(page.getByRole('button', { name: 'Submit' })).toBeVisible();
});

test('ocean camera advances smoothly through an answer descent', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  await expect(page.getByTestId('round-counter')).toHaveText('01 / 07');
  const id = await page.evaluate(() => localStorage.getItem('abyssiq-active'));
  expect(id).toBeTruthy();
  const dive: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  const round = await db.round.findUniqueOrThrow({
    where: { id: dive.active!.id }, include: { version: { include: { answers: true } } },
  });
  const answer = round.version.answers.find(({ points }) => points === 100)!.canonical;

  await page.getByLabel('Your answer').fill(answer);
  await page.getByRole('button', { name: 'Submit' }).click();
  const floatingAnswer = page.getByTestId('descending-answer');
  await expect(floatingAnswer).toHaveText(answer);

  const camera = async () => page.locator('.ocean-world').evaluate((node) =>
    parseFloat(node.style.getPropertyValue('--camera-travel')) / .54);
  const positions = [await camera()];
  for (let frame = 0; frame < 5; frame++) {
    await page.waitForTimeout(100);
    positions.push(await camera());
  }
  expect(positions.every((depth, index) => index === 0 || depth > positions[index - 1])).toBe(true);

  await expect(page.getByRole('heading', { name: 'Uncharted +100' })).toBeVisible();
  await expect(page.locator('.depth-instrument strong')).toHaveText('1,000 m');
});

test('single-player autocorrect scores server-side and descends the canonical answer', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  const input = page.getByLabel('Your answer');
  await expect(input).toBeEnabled();
  const id = await page.evaluate(() => localStorage.getItem('abyssiq-active'));
  const dive: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  const round = await db.round.findUniqueOrThrow({ where: { id: dive.active!.id },
    include: { version: { include: { answers: { include: { aliases: true } } } } } });
  const { typo, answer } = uniqueTypo(round.version.answers);

  await input.fill(typo);
  await input.press('Enter');
  await expect(page.getByTestId('descending-answer')).toHaveText(answer.canonical);
  await expect(page.locator('.answer-correction')).toHaveText(`Corrected ${typo} → ${answer.canonical}`);

  const saved = await db.round.findUniqueOrThrow({ where: { id: round.id } });
  expect(saved).toMatchObject({ submission: typo, canonical: answer.canonical, points: answer.points });
});

test('keyboard retries rejected answers, reconnects safely, and continues the dive', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  await expect(page.getByTestId('round-counter')).toHaveText('01 / 07');
  const id = await page.evaluate(() => localStorage.getItem('abyssiq-active'));
  const dive: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  const round = await db.round.findUniqueOrThrow({
    where: { id: dive.active!.id }, include: { version: { include: { answers: true } } },
  });
  const correct = round.version.answers.find(({ points }) => points === 100)!.canonical;
  const input = page.getByLabel('Your answer');
  await expect(input).toBeFocused();
  await input.fill('not a real accepted answer 983');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Answer not recognized. Try another answer.')).toBeVisible();
  await expect(input).toBeFocused();

  let interrupt = true;
  await page.route('**/api/dive', async (route) => {
    if (interrupt && route.request().method() === 'POST' && route.request().postDataJSON().action === 'submit') {
      interrupt = false;
      await route.abort();
    } else await route.continue();
  });
  await input.fill(correct);
  await page.keyboard.press('Enter');
  await expect(page.locator('.error')).toContainText('Reconnect to check your dive.');
  await page.getByRole('button', { name: 'Reconnect' }).click();
  await expect(input).toHaveValue(correct);
  await expect(input).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('descending-answer')).toHaveText(correct);
  await expect(page.getByRole('heading', { name: 'Uncharted +100' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next question' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('round-counter')).toHaveText('02 / 07');
});

test('coalesced answer drafts survive reload without changing the round deadline', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  await expect(page.getByTestId('round-counter')).toHaveText('01 / 07');
  const field = page.getByLabel('Your answer');
  await field.fill('unsubmitted draft');
  await page.waitForTimeout(600);
  const id = await page.evaluate(() => localStorage.getItem('abyssiq-active'));
  const before: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  await page.reload();
  await expect(page.getByLabel('Your answer')).toHaveValue('unsubmitted draft');
  const after: DiveView = await (await page.request.post('/api/dive', { data: { action: 'resume', id } })).json();
  expect(after.active).toMatchObject({ id: before.active!.id, deadline: before.active!.deadline, draft: 'unsubmitted draft' });
});

test('ocean drawing pauses for reduced motion and while the tab is hidden', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const perf = window as unknown as Window & { __drawCalls: number };
    perf.__drawCalls = 0;
    const original = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      perf.__drawCalls++;
      return original.apply(this, args);
    };
  });
  const drawCalls = () => page.evaluate(() => (window as unknown as Window & { __drawCalls: number }).__drawCalls);
  await page.goto('/');
  await page.getByRole('button', { name: 'Endless Ocean' }).click();
  await page.getByTestId('round-counter').waitFor();
  await page.waitForTimeout(250);
  const reducedDraws = await drawCalls();
  await page.waitForTimeout(250);
  expect(await drawCalls()).toBe(reducedDraws);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(250);
  const hiddenDraws = await drawCalls();
  await page.waitForTimeout(250);
  expect(await drawCalls()).toBe(hiddenDraws);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(drawCalls).toBeGreaterThan(hiddenDraws);
});
