import { expeditions } from '../../../lib/expeditions';
import { db } from '../../../lib/db';
import { readPlayerId } from '../../../lib/player';
import { utcDay } from '../../../lib/scoring';

export async function GET() {
  const guest = await readPlayerId() ?? '';
  const today = utcDay();
  const [history, archive, packs, totals, calendar, counts, categories, matches, expeditionStats] = await Promise.all([
    db.dive.findMany({ where: { playerId: guest, completedAt: { not: null } }, orderBy: { completedAt: 'desc' },
      take: 30, select: { id: true, mode: true, day: true, pack: true, score: true, competitive: true, completedAt: true } }),
    db.daily.findMany({ where: { day: { lt: today } }, orderBy: { day: 'desc' }, take: 90 }),
    Promise.all(Object.entries(expeditions).map(async ([name, filter]) =>
      ({ name, count: await db.question.count({ where: { ...filter, published: true, versions: { some: {} } } }) }))),
    db.dive.aggregate({ where: { playerId: guest, completedAt: { not: null } },
      _count: true, _max: { score: true }, _avg: { score: true }, _sum: { score: true } }),
    db.dive.findMany({ where: { playerId: guest, competitive: true },
      orderBy: { day: 'desc' }, select: { day: true, score: true } }),
    db.round.groupBy({ by: ['points'], where: { dive: { playerId: guest, completedAt: { not: null } } },
      _count: { _all: true } }),
    db.$queryRaw<{ category: string; rounds: number; average: number }[]>`
      SELECT q.category, COUNT(*)::int AS rounds, AVG(r.points)::float AS average
      FROM "Round" r JOIN "Dive" d ON r."diveId" = d.id
      JOIN "QuestionVersion" v ON r."versionId" = v.id
      JOIN "Question" q ON v."questionId" = q.id
      WHERE d."playerId" = ${guest} AND d."completedAt" IS NOT NULL
      GROUP BY q.category ORDER BY rounds DESC, q.category ASC
    `,
    db.$queryRaw<{ games: number; wins: number }[]>`
      SELECT COUNT(*)::int AS games,
             COUNT(*) FILTER (WHERE "winnerId" = ${guest})::int AS wins
      FROM "PressureMatch" WHERE players ? ${guest}
    `,
    db.dive.groupBy({
      by: ['pack'], where: { playerId: guest, mode: 'expedition', completedAt: { not: null } },
      _count: { _all: true }, _max: { score: true },
    }),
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
  const dailyScore = calendar.find(({ day }) => day === today)?.score;
  let percentile: number | null = null;
  if (dailyScore !== undefined) {
    const [below, total] = await Promise.all([
      db.dive.count({ where: { day: today, competitive: true, score: { lt: dailyScore } } }),
      db.dive.count({ where: { day: today, competitive: true } }),
    ]);
    if (total > 1) percentile = Math.round(100 * below / (total - 1));
  }
  const rarity = Object.fromEntries(counts.map(({ points, _count }) => [points, _count._all]));
  const answered = counts.reduce((total, entry) => total + entry._count._all, 0);
  const correct = answered - (rarity[0] ?? 0);
  const strongest = [...categories].sort((a, b) => b.average - a.average || b.rounds - a.rounds)[0]?.category;
  return Response.json({
    today, history, percentile, dailyScore,
    rarity, answered, correct, accuracy: answered ? Math.round(correct * 100 / answered) : 0,
    favorite: categories[0]?.category, strongest, multiplayer: matches[0], archive: archive.map(({ day }) => day), streak, longest, days,
    packs: packs.filter(({ count }) => count >= 7).map(({ name }) => name),
    expeditions: packs.filter(({ count }) => count >= 7).map(({ name, count }) => {
      const stats = expeditionStats.find(({ pack }) => pack === name);
      return { name, count, completed: stats?._count._all ?? 0, best: stats?._max.score ?? 0 };
    }),
    games: totals._count, best: totals._max.score ?? 0, average: Math.round(totals._avg.score ?? 0),
    points: totals._sum.score ?? 0,
  });
}
