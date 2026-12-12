import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { db } from '../../src/lib/db';

const password = 'Long test passphrase for AbyssIQ';

async function register(page: Page) {
  const username = 'diver_' + randomUUID().slice(0, 8);
  expect((await page.request.post('/api/account', { data: { username, password, migrate: false } })).ok()).toBe(true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'AbyssIQ' })).toBeVisible();
  expect(await (await page.request.get('/api/account')).json()).toMatchObject({ username, discoverable: false });
  return username;
}

test('friends opt into discovery, invite privately, and can revoke access by blocking', async ({ browser, baseURL }) => {
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  try {
    const a = await first.newPage();
    const b = await second.newPage();
    const [alice, bob] = await Promise.all([register(a), register(b)]);
    const search = (page: Page, name: string) => page.request.get('/api/friends?username=' + name);
    expect(await (await search(a, bob)).json()).toBeNull();
    for (const page of [a, b]) {
      expect((await page.request.patch('/api/account', { data: { discoverable: true } })).ok()).toBe(true);
    }
    const contact = await (await search(a, bob)).json();
    const sender = await (await search(b, alice)).json();
    const change = (page: Page, action: string, id: string, code?: string) =>
      page.request.post('/api/friends', { data: { action, id, code } });
    expect((await change(a, 'request', contact.id)).ok()).toBe(true);
    expect((await change(b, 'accept', sender.id)).ok()).toBe(true);
    expect((await change(a, 'report', contact.id)).ok()).toBe(true);
    expect(await db.socialReport.findUnique({ where: { reporterId_targetId: {
      reporterId: sender.id, targetId: contact.id,
    } } })).toBeTruthy();
    const room = await (await a.request.post('/api/pressure', { data: { action: 'create', name: 'Jelly' } })).json();
    expect((await change(a, 'invite', contact.id, room.code)).ok()).toBe(true);
    await b.getByRole('button', { name: 'Open navigation' }).click();
    await b.getByRole('button', { name: 'Friends' }).click();
    await expect(b.getByText(alice + ' invited you to Pressure Party')).toBeVisible();
    await b.getByRole('button', { name: 'Join lobby' }).click();
    await expect(b.getByLabel('Room code')).toHaveValue(room.code);
    expect((await change(b, 'block', sender.id)).ok()).toBe(true);
    expect((await change(a, 'invite', contact.id, room.code)).status()).toBe(409);
    expect(await (await search(a, bob)).json()).toBeNull();
    expect((await b.request.post('/api/pressure', { data: { action: 'join', name: 'Sandy', code: room.code } })).status()).toBe(409);
    const list = await (await b.request.get('/api/friends')).json();
    expect(list.invitations).toHaveLength(0);
    expect(list.blocked).toContainEqual({ id: sender.id, displayName: alice });
  } finally { await first.close(); await second.close(); }
});

test('selection respects unlock requirements and syncs for signed-in accounts', async ({ page }) => {
  const username = await register(page);
  const choice = () => page.request.patch('/api/profile', { data: { character: 'Finley' } });
  expect((await choice()).status()).toBe(403);
  const owner = await db.userProfile.findUniqueOrThrow({ where: { username }, select: { playerId: true } });
  await db.dive.createMany({ data: Array.from({ length: 5 }, (_, i) => ({
    playerId: owner.playerId, mode: 'daily', day: `2026-01-0${i + 1}`, competitive: true,
    completedAt: new Date(`2026-01-0${i + 1}T12:00:00Z`),
  })) });
  expect(await (await choice()).json()).toEqual({ character: 'Finley' });
  await page.reload();
  await expect(page.getByRole('img', { name: 'Finley' })).toBeVisible();
  const room = await (await page.request.post('/api/pressure', { data: { action: 'create', name: 'Diver' } })).json();
  expect(room.players[0].character).toBe('Finley');
});
