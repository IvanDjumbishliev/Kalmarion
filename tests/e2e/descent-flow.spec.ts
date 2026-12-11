import { expect, test } from '@playwright/test';
import type { DiveView } from '../../src/lib/dives';
import { db } from '../../src/lib/db';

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
