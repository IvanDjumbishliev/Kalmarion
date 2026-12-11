import { chromium, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { db } from '../src/lib/db';
import { rarityFor, type CurrentPoints } from '../src/lib/scoring';

const output = resolve(process.env.ABYSSIQ_CAPTURE_DIR ?? '/tmp/abyssiq-phase3/screenshots');
const baseURL = process.env.PLAYWRIGHT_BASE_URL;
if (!baseURL || !process.env.DATABASE_URL) {
  throw new Error('Set PLAYWRIGHT_BASE_URL and DATABASE_URL to a dedicated seeded test instance and database.');
}

async function destination(page: Page, name: string) {
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name, exact: true }).click();
}

const tierOrder = [10, 15, 30, 60, 85, 100, 0] as const;
const showcase = [
  ['original-4', 'Earth', 10], ['original-16', 'Ceres', 15], ['original-8', 'Michigan', 30],
  ['original-17', 'Russia', 60], ['original-1', 'Holmium', 85], ['un-languages', 'Arabic', 100],
  ['original-10', 'Unrecognized test entry', 0],
] as const;
const perfect = [
  ['original-6', 'Andorra', 100], ['original-10', 'Anni-Frid', 100], ['original-11', 'New Mexico', 100],
  ['original-13', 'Callisto', 100], ['original-16', 'Haumea', 100], ['original-2', 'Sagittarius', 100],
  ['noble-gases', 'Radon', 100],
] as const;

async function prepare(page: Page, order: readonly (readonly [string, string, CurrentPoints])[]) {
  const id = await page.evaluate(() => localStorage.getItem('abyssiq-active'));
  const slots = await db.round.findMany({ where: { diveId: id! }, orderBy: { position: 'asc' } });
  if (slots.length !== 7) throw new Error('The browser and screenshot runner must use the same test database.');
  const fixtures = await Promise.all(order.map(([questionId, canonical, points]) => db.questionVersion.findFirstOrThrow({
    where: { questionId, scoringVersion: 2, ...(points ? { answers: { some: { canonical, points } } } : {}) },
    select: { id: true }, orderBy: { revision: 'desc' },
  })));
  await db.$transaction(slots.map((slot, index) => db.round.update({
    where: { id: slot.id }, data: { versionId: fixtures[index].id },
  })));
  await page.reload();
  await expect(page.getByTestId('round-counter')).toHaveText('01 / 07');
}

async function capture() {
  await mkdir(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    for (const [label, viewport] of [
      ['360x800', { width: 360, height: 800 }], ['mobile', { width: 390, height: 844 }],
      ['430x932', { width: 430, height: 932 }], ['768x1024', { width: 768, height: 1024 }],
      ['desktop', { width: 1280, height: 720 }], ['1920x1080', { width: 1920, height: 1080 }],
    ] as const) {
      const touch = viewport.width < 740;
      const context = await browser.newContext({ baseURL, viewport, isMobile: touch, hasTouch: touch });
      const page = await context.newPage();
      const visual = label === 'mobile' || label === 'desktop';
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const shot = async (name: string) => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: resolve(output, label + '-' + name + '.png') });
      };
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'AbyssIQ' })).toBeVisible();
      await expect(page.getByText(/^Dive \d/)).toBeVisible();
      await shot('title');

      if (visual) {
        const drawer = page.getByRole('button', { name: 'Open navigation' });
        await drawer.click();
        await expect(page.getByRole('dialog')).toBeInViewport({ ratio: .99 });
        await shot('drawer');
        await page.keyboard.press('Escape');
        await expect(drawer).toBeFocused();
        await destination(page, 'Expeditions');
        await expect(page.getByRole('button', { name: /Ancient Civilizations/ })).toBeVisible();
        await shot('expeditions');
        await destination(page, 'Characters');
        await expect(page.getByRole('button', { name: /Abysswyrm/ })).toBeVisible();
        await shot('characters');
        await destination(page, 'Title screen');
      }

      await page.getByRole('button', { name: 'Endless Ocean' }).click();
      await expect(page.getByTestId('round-counter')).toHaveText('01 / 07');
      if (!visual) { await shot('question'); await context.close(); continue; }

      await prepare(page, showcase);
      await shot('question');
      if (touch) {
        await page.getByLabel('Your answer').focus();
        await page.setViewportSize({ width: viewport.width, height: 430 });
        await expect(page.getByRole('button', { name: 'Submit' })).toBeInViewport();
        await page.setViewportSize(viewport);
      }
      let depth = 0;
      for (const [index, points] of tierOrder.entries()) {
        const answer = showcase[index][1];
        await page.getByLabel('Your answer').fill(answer);
        await page.getByRole('button', { name: 'Submit' }).click();
        const moving = page.getByTestId('descending-answer');
        if (points === 85) {
          await expect(moving).toHaveText(answer);
          await shot('descent-start');
          await page.waitForTimeout(330);
          await expect(moving).toBeVisible();
          const camera = await page.locator('.ocean-world').evaluate((node) =>
            parseFloat(node.style.getPropertyValue('--camera-travel')) / .54);
          expect(camera).toBeGreaterThan(depth);
          expect(camera).toBeLessThan(depth + points * 10);
          await shot('mid-descent');
        }
        await expect(page.getByRole('heading', { name: `${rarityFor(points).name} +${points}` })).toBeVisible();
        depth += points * 10;
        await expect(page.locator('.depth-instrument strong')).toHaveText(`${depth.toLocaleString('en')} m`);
        await shot(rarityFor(points).name.toLowerCase());
        await page.getByRole('button', { name: index === 6 ? 'See results' : 'Next question' }).click();
      }
      await expect(page.getByTestId('report-depth')).toHaveText('3,000 m');
      await shot('results');

      await page.getByRole('button', { name: 'Dive Again' }).click();
      await expect(page.getByTestId('round-counter')).toBeVisible();
      await prepare(page, perfect);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (let i = 0; i < 7; i++) {
        await page.getByLabel('Your answer').fill(perfect[i][1]);
        await page.getByRole('button', { name: 'Submit' }).click();
        await expect(page.getByRole('heading', { name: 'Uncharted +100' })).toBeVisible();
        await expect(page.getByTestId('descending-answer')).toHaveCount(0);
        await page.getByRole('button', { name: i === 6 ? 'See results' : 'Next question' }).click();
      }
      await expect(page.getByTestId('report-depth')).toHaveText('7,000 m');
      await shot('results-perfect');
      await page.getByRole('button', { name: 'Return to Menu' }).click();
      await destination(page, 'Pressure Party');
      await page.getByLabel('Display name').fill('Reef');
      await page.getByRole('button', { name: 'Create room' }).click();
      const room = await page.getByText(/^Room [A-Z2-9]{6}$/i).textContent();
      const code = room!.split(' ').at(-1)!;
      const guest = await browser.newContext({ baseURL });
      try {
        expect((await guest.request.post('/api/pressure', { data: { action: 'join', name: 'Tide', code } })).ok()).toBe(true);
        await expect(page.getByText('Tide', { exact: true })).toBeVisible();
        await shot('multiplayer-lobby');
        await page.getByRole('button', { name: 'Ready', exact: true }).click();
        expect((await guest.request.post('/api/pressure', { data: { action: 'ready', code } })).ok()).toBe(true);
        await expect(page.getByText('Ready', { exact: true })).toHaveCount(2);
        await page.getByRole('button', { name: 'Start match' }).click();
        await expect(page.getByText(/Holding pressure/)).toBeVisible();
        await shot('multiplayer-active');
      } finally { await guest.close(); }
      expect(errors).toEqual([]);
      await context.close();
    }
  } finally { await browser.close(); }
}

capture().catch((error: unknown) => { console.error(error); process.exitCode = 1; })
  .finally(() => db.$disconnect());
