import { createHash } from 'node:crypto';
import { db } from '../../../lib/db';
import { readPlayerId } from '../../../lib/player';
import { utcDay } from '../../../lib/scoring';

export async function GET() {
  const guest = await readPlayerId() ?? '';
  const today = utcDay();
  const [history, archive, leaders, packs, totals, calendar] = await Promise.all([
    db.dive.findMany({ where: { playerId: guest, completedAt: { not: null } }, orderBy: { completedAt: 'desc' },
      take: 30, select: { id: true, mode: true, day: true, pack: true, score: true, competitive: true, completedAt: true } }),
    db.daily.findMany({ where: { day: { lt: today } }, orderBy: { day: 'desc' }, take: 90 }),
    db.dive.findMany({ where: { day: today, competitive: true }, take: 50,
      orderBy: [{ score: 'desc' }, { completedAt: 'asc' }, { id: 'asc' }],
      select: { playerId: true, score: true, completedAt: true } }),
    db.question.groupBy({ by: ['category'], where: { published: true }, _count: { _all: true } }),
    db.dive.aggregate({ where: { playerId: guest, completedAt: { not: null } },
      _count: true, _max: { score: true }, _avg: { score: true }, _sum: { score: true } }),
    db.dive.findMany({ where: { playerId: guest, competitive: true },
      orderBy: { day: 'desc' }, select: { day: true } }),
  ]);
  let longest = 0;
  let length = 0;
  let previous = 0;
  const days = calendar.flatMap(({ day }) => day ? [day] : []).reverse();
  for (const day of days) {
    const current = Date.parse(day);
    length = previous + 86_400_000 === current ? length + 1 : 1;
    longest = Math.max(longest, length);
    previous = current;
  }
  const streak = Date.parse(today) - previous <= 86_400_000 ? length : 0;
  return Response.json({
    today, history, archive: archive.map(({ day }) => day), streak, longest, days,
    leaders: leaders.map(({ playerId: id, score, completedAt }) => ({
      name: id === guest ? 'You' : `Diver ${createHash('sha256').update(id).digest('hex').slice(0, 6).toUpperCase()}`, score, completedAt,
    })),
    packs: packs.filter((pack) => pack._count._all >= 7).map(({ category }) => category),
    games: totals._count, best: totals._max.score ?? 0, average: Math.round(totals._avg.score ?? 0),
    points: totals._sum.score ?? 0,
  });
}
