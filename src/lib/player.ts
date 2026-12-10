import { cookies } from 'next/headers';
import { db } from './db';
import { signedInProfile } from './auth';

const GUEST = 'abyssiq-guest';

export async function playerId() {
  const profile = await signedInProfile();
  return profile?.playerId ?? guestId();
}

export async function guestId() {
  const jar = await cookies();
  const id = jar.get(GUEST)?.value;
  if (id && /^[0-9a-f-]{36}$/i.test(id)) {
    const [player, owner] = await Promise.all([
      db.player.findUnique({ where: { id }, select: { id: true } }),
      db.userProfile.findUnique({ where: { playerId: id }, select: { id: true } }),
    ]);
    if (player && !owner) return player.id;
  }
  const guest = await db.player.create({ data: {} });
  jar.set(GUEST, guest.id, {
    httpOnly: true, secure: process.env.ABYSSIQ_HTTPS === '1', sameSite: 'lax',
    path: '/', maxAge: 60 * 60 * 24 * 365,
  });
  return guest.id;
}
