import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { db } from '../../src/lib/db';

test('account deletion removes a Pressure identity without erasing the other player', async ({ browser, baseURL }) => {
  const account = await browser.newContext({ baseURL });
  const guest = await browser.newContext({ baseURL });
  const password = 'AbyssIQ test account password';
  const username = 'diver_' + randomUUID().slice(0, 8);
  try {
    expect((await account.request.post('/api/account', { data: { username, password, migrate: false } })).ok()).toBe(true);
    const page = await account.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'AbyssIQ' })).toBeVisible();

    const player = await db.userProfile.findUniqueOrThrow({ where: { username }, select: { playerId: true } });
    const room = await (await account.request.post('/api/pressure', { data: { action: 'create', name: 'Temporary Diver' } })).json();
    const code = room.code as string;
    expect((await guest.request.post('/api/pressure', { data: { action: 'join', name: 'Tide', code } })).ok()).toBe(true);
    const snapshot = await db.pressureRoom.findUniqueOrThrow({ where: { code } });
    const roster = snapshot.state as { players: { id: string }[] };
    const other = roster.players.find(({ id }) => id !== player.playerId)!.id;
    const history = await db.pressureMatch.create({ data: {
      roomCode: code, winnerId: player.playerId, players: [player.playerId, other],
    } });

    const response = await account.request.delete('/api/account', { data: { password } });
    expect(response.ok()).toBe(true);
    const after = await db.pressureRoom.findUniqueOrThrow({ where: { code } });
    expect(after.state).toMatchObject({ host: other, players: [{ id: other, name: 'Tide' }] });
    expect(JSON.stringify(after.state)).not.toContain('Temporary Diver');
    expect(await db.pressureMatch.findUnique({ where: { id: history.id } }))
      .toMatchObject({ winnerId: '', players: [other] });
  } finally { await account.close(); await guest.close(); }
});
