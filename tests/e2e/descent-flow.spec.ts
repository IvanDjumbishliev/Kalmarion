import { expect, test } from '@playwright/test';
import type { DiveView } from '../../src/lib/dives';
import { db } from '../../src/lib/db';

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
