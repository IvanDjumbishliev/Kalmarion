import { signedInProfile } from '../../../../lib/auth';
import { db } from '../../../../lib/db';

export async function GET() {
  const account = await signedInProfile();
  if (!account) return Response.json({ error: 'Sign in to export account data.' }, { status: 401 });
  const [dives, friends] = await Promise.all([
    db.dive.findMany({ where: { playerId: account.playerId, completedAt: { not: null } },
      orderBy: { completedAt: 'desc' },
      select: { mode: true, day: true, score: true, pack: true, competitive: true, completedAt: true,
        rounds: { orderBy: { position: 'asc' }, select: { submission: true, points: true, expired: true,
          version: { select: { prompt: true } } } } } }),
    db.friendRequest.findMany({ where: { OR: [{ senderId: account.id }, { receiverId: account.id }] },
      select: { senderId: true, receiverId: true, status: true, createdAt: true } }),
  ]);
  return Response.json({ username: account.displayName, createdAt: account.createdAt, dives, friends }, {
    headers: { 'Content-Disposition': 'attachment; filename="abyssiq-account.json"', 'Cache-Control': 'private, no-store' },
  });
}
