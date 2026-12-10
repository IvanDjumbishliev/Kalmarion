import { cookies } from 'next/headers';
import { db } from './db';
import { signedInProfile } from './auth';

const GUEST = 'abyssiq-guest';

async function existingGuest() {
  const id = (await cookies()).get(GUEST)?.value;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [player, owner] = await Promise.all([
    db.player.findUnique({ where: { id }, select: { id: true } }),
    db.userProfile.findUnique({ where: { playerId: id }, select: { id: true } }),
  ]);
  return player && !owner ? player.id : null;
}

export async function readPlayerId() {
  const profile = await signedInProfile();
  return profile?.playerId ?? existingGuest();
}

export async function playerId() {
  return await readPlayerId() ?? newGuest();
}

export async function guestId() {
  return await existingGuest() ?? newGuest();
}

async function newGuest() {
  const guest = await db.player.create({ data: {} });
  (await cookies()).set(GUEST, guest.id, {
    httpOnly: true, secure: process.env.ABYSSIQ_HTTPS === '1', sameSite: 'lax',
    path: '/', maxAge: 60 * 60 * 24 * 365,
  });
  return guest.id;
}
