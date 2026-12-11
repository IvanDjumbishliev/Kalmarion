import { z } from 'zod';
import { credentials, sameSite, signedInProfile } from '../../../lib/auth';
import { allowAttempt, requestAddress } from '../../../lib/rate-limit';
import { db } from '../../../lib/db';
import { makePassword, verifyPassword } from '../../../lib/password';
import { removePressureIdentity } from '../../../lib/pressure';
import { guestId } from '../../../lib/player';

export async function GET() {
  const profile = await signedInProfile();
  return Response.json(profile ? { username: profile.displayName, admin: profile.role === 'admin', discoverable: profile.discoverable } : null);
}

export async function POST(request: Request) {
  if (!sameSite(request)) return Response.json({ error: 'Forbidden.' }, { status: 403 });
  const result = credentials.extend({ migrate: z.boolean() }).safeParse(await request.json().catch(() => null));
  if (!result.success) return Response.json({ error: 'Use a username of 3–24 letters, numbers or underscores and a password of at least 12 characters.' }, { status: 400 });
  const username = result.data.username.toLowerCase();
  if (!await allowAttempt('register:' + requestAddress(request.headers), 30)) {
    return Response.json({ error: 'Try again in a minute.' }, { status: 429 });
  }
  const guest = result.data.migrate ? await guestId() : null;
  const passwordHash = await makePassword(result.data.password);
  try {
    await db.$transaction(async (tx) => {
      const player = guest ? { id: guest } : await tx.player.create({ data: {} });
      await tx.userProfile.create({ data: { username, displayName: result.data.username, passwordHash, playerId: player.id } });
    });
    return Response.json({ registered: true }, { status: 201 });
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && error.code === 'P2002') {
      return Response.json({ error: 'This username or guest profile is already registered.' }, { status: 409 });
    }
    throw error;
  }
}

export async function PATCH(request: Request) {
  if (!sameSite(request)) return Response.json({ error: 'Forbidden.' }, { status: 403 });
  const profile = await signedInProfile();
  if (!profile) return Response.json({ error: 'Sign in to change privacy.' }, { status: 401 });
  const result = z.object({ discoverable: z.boolean() }).safeParse(await request.json().catch(() => null));
  if (!result.success) return Response.json({ error: 'Invalid privacy setting.' }, { status: 400 });
  await db.userProfile.update({ where: { id: profile.id }, data: result.data });
  return Response.json(result.data);
}

export async function DELETE(request: Request) {
  if (!sameSite(request)) return Response.json({ error: 'Forbidden.' }, { status: 403 });
  const profile = await signedInProfile();
  const result = z.object({ password: z.string().min(12).max(128) }).safeParse(await request.json().catch(() => null));
  if (!profile || !result.success || !await allowAttempt('delete:' + profile.id) ||
    !await verifyPassword(result.data.password, profile.passwordHash)) {
    return Response.json({ error: 'Could not verify your password.' }, { status: 403 });
  }
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Player" WHERE id = ${profile.playerId} FOR UPDATE`;
    await removePressureIdentity(tx, profile.playerId);
    await tx.friendBlock.deleteMany({ where: { OR: [{ ownerId: profile.id }, { targetId: profile.id }] } });
    await tx.socialReport.deleteMany({ where: { OR: [{ reporterId: profile.id }, { targetId: profile.id }] } });
    await tx.roomInvitation.deleteMany({ where: { OR: [{ senderId: profile.id }, { receiverId: profile.id }] } });
    await tx.friendRequest.deleteMany({ where: { OR: [{ senderId: profile.id }, { receiverId: profile.id }] } });
    await tx.answerReport.deleteMany({ where: { round: { dive: { playerId: profile.playerId } } } });
    await tx.round.deleteMany({ where: { dive: { playerId: profile.playerId } } });
    await tx.dive.deleteMany({ where: { playerId: profile.playerId } });
    await tx.userProfile.delete({ where: { id: profile.id } });
    await tx.player.delete({ where: { id: profile.playerId } });
  });
  return Response.json({ deleted: true });
}
