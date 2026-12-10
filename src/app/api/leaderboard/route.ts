import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { signedInProfile } from '../../../lib/auth';
import { db } from '../../../lib/db';
import { utcDay } from '../../../lib/scoring';
import { readPlayerId } from '../../../lib/player';

const scopes = z.enum(['daily', 'weekly', 'all-time', 'friends', 'endless', 'expedition', 'multiplayer']);

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const scope = scopes.safeParse(params.get('scope') ?? 'daily');
  if (!scope.success) return Response.json({ error: 'Unknown leaderboard.' }, { status: 400 });
  const page = Math.min(100, Math.max(0, Number.parseInt(params.get('page') ?? '0', 10) || 0));
  const size = 25;
  const current = await readPlayerId();
  let scores: { playerId: string; score: number; completedAt?: Date | null }[];

  if (scope.data === 'multiplayer') {
    const matches = await db.pressureMatch.groupBy({
      by: ['winnerId'], _count: { winnerId: true },
      orderBy: [{ _count: { winnerId: 'desc' } }, { winnerId: 'asc' }], skip: page * size, take: size,
    });
    scores = matches.map(({ winnerId, _count }) => ({ playerId: winnerId, score: _count.winnerId }));
  } else {
    const where: Prisma.DiveWhereInput = { completedAt: { not: null }, mode: { not: 'archive' },
      OR: [{ mode: { not: 'daily' } }, { competitive: true }] };
    switch (scope.data) {
      case 'daily':
        Object.assign(where, { day: utcDay(), competitive: true });
        break;
      case 'weekly': {
        const monday = new Date(utcDay());
        monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
        where.completedAt = { gte: monday };
        break;
      }
      case 'endless':
        where.mode = 'endless';
        break;
      case 'expedition':
        where.mode = 'expedition';
        if (params.get('pack')) where.pack = params.get('pack')!.slice(0, 80);
        break;
      case 'friends': {
        const profile = await signedInProfile();
        if (!profile) return Response.json({ error: 'Sign in to see friends’ scores.' }, { status: 401 });
        const contacts = await db.friendRequest.findMany({
          where: { status: 'accepted', OR: [{ senderId: profile.id }, { receiverId: profile.id }] },
        });
        const friends = await db.userProfile.findMany({
          where: { id: { in: contacts.map(({ senderId, receiverId }) => senderId === profile.id ? receiverId : senderId) } },
          select: { playerId: true },
        });
        where.playerId = { in: [profile.playerId, ...friends.map(({ playerId }) => playerId)] };
      }
    }
    const selected = await db.dive.groupBy({
      by: ['playerId'], where, _max: { score: true },
      orderBy: [{ _max: { score: 'desc' } }, { playerId: 'asc' }], skip: page * size, take: size,
    });
    scores = await Promise.all(selected.map(async ({ playerId, _max }) => {
      const game = await db.dive.findFirst({
        where: { AND: [where, { playerId, score: _max.score ?? 0 }] },
        orderBy: { completedAt: 'asc' }, select: { completedAt: true },
      });
      return { playerId, score: _max.score ?? 0, completedAt: game?.completedAt };
    }));
  }
  return Response.json(scores.map(({ playerId, ...score }, index) => ({
    ...score, rank: page * size + index + 1,
    name: playerId === current ? 'You' : `Diver ${createHash('sha256').update(playerId).digest('hex').slice(0, 6).toUpperCase()}`,
  })));
}
