import { cookies } from 'next/headers';
import { db } from './db';

const GUEST = 'abyssiq-guest';

export async function playerId() {
  const jar = await cookies();
  const id = jar.get(GUEST)?.value;
  if (id && /^[0-9a-f-]{36}$/i.test(id)) {
    const player = await db.player.findUnique({ where: { id }, select: { id: true } });
    if (player) return player.id;
  }
  const guest = await db.player.create({ data: {} });
  jar.set(GUEST, guest.id, {
    httpOnly: true, secure: process.env.ABYSSIQ_HTTPS === '1', sameSite: 'lax',
    path: '/', maxAge: 60 * 60 * 24 * 365,
  });
  return guest.id;
}
