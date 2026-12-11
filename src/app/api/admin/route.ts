import { z } from 'zod';
import { sameSite, signedInProfile } from '../../../lib/auth';
import { db } from '../../../lib/db';
import { matchAnswer, normalize, normalizeAnswer, utcDay, type Points } from '../../../lib/scoring';
import { buildRarityReview, prepareRarityRevision } from '../../../lib/admin-rarity';

const award = z.union([z.literal(10), z.literal(15), z.literal(30), z.literal(60), z.literal(85), z.literal(100)]);
const alias = z.union([
  z.string().trim().min(1).max(160),
  z.object({ normalized: z.string().min(1).max(160), precise: z.string().max(160).nullable().optional() }),
]);
const question = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/),
  prompt: z.string().trim().min(8).max(400),
  category: z.string().trim().min(2).max(80),
  subcategory: z.string().trim().min(2).max(80),
  difficulty: z.enum(['easy', 'mixed', 'hard']),
  sources: z.array(z.url()).min(1).max(20),
  published: z.boolean(),
  answers: z.array(z.object({
    canonical: z.string().trim().min(1).max(160), points: award,
    aliases: z.array(alias).max(25),
    fact: z.string().trim().max(600).optional(),
  })).min(2).max(150),
}).superRefine((item, ctx) => {
  const claimed = new Set<string>();
  if (item.answers.filter(({ points }) => points === 100).length !== 1) {
    ctx.addIssue({ code: 'custom', message: 'A question needs exactly one Uncharted answer.' });
  }
  for (const answer of item.answers) {
      const names = [answer.canonical, ...answer.aliases.map((item) => typeof item === 'string'
        ? item : item.precise ?? item.normalized)];
      for (const key of new Set(names.map(normalizeAnswer))) {
      if (!key || claimed.has(key)) ctx.addIssue({ code: 'custom', message: 'Answer names and aliases must be distinct across answers.' });
      claimed.add(key);
    }
  }
});

const action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('import'), questions: z.array(question).min(1).max(100) }),
  z.object({ action: z.literal('test'), question: z.string().max(80), answer: z.string().max(160) }),
  z.object({ action: z.literal('publish'), question: z.string().max(80), published: z.boolean() }),
  z.object({ action: z.literal('schedule'), day: z.iso.date(), ids: z.array(z.string().max(80)).length(7) }),
  z.object({ action: z.literal('dismiss'), report: z.uuid() }),
  z.object({ action: z.literal('moderate'), target: z.uuid(), hide: z.boolean() }),
  z.object({ action: z.literal('frequency'), question: z.string().max(80) }),
  z.object({
    action: z.literal('publish-rarity'), question: z.string().max(80),
    expectedRevision: z.number().int().min(1),
    assignments: z.array(z.object({ canonical: z.string().min(1).max(160), points: award })).min(2).max(150),
  }),
]);

export async function GET(request: Request) {
  const admin = await signedInProfile();
  if (admin?.role !== 'admin') return Response.json({ error: 'Forbidden.' }, { status: 403 });
  const search = new URL(request.url).searchParams.get('search')?.trim().slice(0, 100);
  const [questions, reports, completedGames, usernames] = await Promise.all([
    db.question.findMany({ take: 100, where: search ? { OR: [
      { id: { contains: search, mode: 'insensitive' } },
      { versions: { some: { prompt: { contains: search, mode: 'insensitive' } } } },
    ] } : undefined, orderBy: { updatedAt: 'desc' },
      include: { versions: { orderBy: { revision: 'desc' }, take: 1, include: { answers: { include: { aliases: true } } } } } }),
    db.answerReport.findMany({ take: 100, orderBy: { createdAt: 'desc' },
      include: { round: { select: { version: { select: { prompt: true, questionId: true } } } } } }),
    db.dive.count({ where: { completedAt: { not: null } } }),
    db.socialReport.groupBy({ by: ['targetId'], _count: { _all: true },
      orderBy: { targetId: 'asc' }, take: 100 }),
  ]);
  const accounts = await db.userProfile.findMany({ where: { id: { in: usernames.map(({ targetId }) => targetId) } },
    select: { id: true, displayName: true } });
  return Response.json({ questions, reports, completedGames,
    usernames: accounts.map((account) => ({ ...account, count: usernames.find(({ targetId }) => targetId === account.id)?._count._all ?? 0 })),
  });
}

export async function POST(request: Request) {
  const admin = sameSite(request) && await signedInProfile();
  if (!admin || admin.role !== 'admin') return Response.json({ error: 'Forbidden.' }, { status: 403 });
  const parsed = action.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? 'Invalid action.' }, { status: 400 });
  const command = parsed.data;
  try {
    const value = await db.$transaction(async (tx) => {
      let target: string;
      if (command.action === 'import') {
        for (const { id, answers, prompt, sources, ...metadata } of command.questions) {
          await tx.question.upsert({ where: { id }, create: { id, ...metadata }, update: metadata });
          const previous = await tx.questionVersion.findFirst({ where: { questionId: id }, orderBy: { revision: 'desc' } });
          await tx.questionVersion.create({ data: {
            questionId: id, revision: (previous?.revision ?? 0) + 1, prompt, sources,
            answers: { create: answers.map(({ canonical, aliases, ...answer }) => ({
              ...answer, canonical, normalized: normalize(canonical),
              aliases: { create: [...new Map(aliases.map((item) => {
                const value = typeof item === 'string'
                  ? { normalized: normalize(item), precise: normalizeAnswer(item) }
                  : { normalized: item.normalized, precise: item.precise ? normalizeAnswer(item.precise) : null };
                return [`${value.precise ?? `legacy:${value.normalized}`}`, value] as const;
              })).values()].filter((item) => item.precise
                ? item.precise !== normalizeAnswer(canonical)
                : item.normalized !== normalize(canonical)) },
            })) },
          } });
        }
        target = command.questions.map(({ id }) => id).join(',');
      } else if (command.action === 'test') {
        const version = await tx.questionVersion.findFirst({
          where: { questionId: command.question }, orderBy: { revision: 'desc' },
          include: { answers: { include: { aliases: true } } },
        });
        const matched = matchAnswer(command.answer, version?.answers ?? []);
        const answer = matched.type === 'exact' || matched.type === 'alias' ? matched.answer : null;
        return { canonical: answer?.canonical, points: answer?.points ?? 0 };
      } else if (command.action === 'frequency') {
        const versions = await tx.questionVersion.findMany({
          where: { questionId: command.question }, orderBy: { revision: 'desc' },
          include: { answers: { include: { aliases: { select: { precise: true } } } } },
        });
        if (!versions.length) return { review: null };
        const rounds = await tx.round.findMany({
          where: {
            versionId: { in: versions.map(({ id }) => id) }, points: { gt: 0 },
            canonical: { not: null }, submittedAt: { not: null },
          },
          orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
          select: { canonical: true, submittedAt: true, dive: { select: { playerId: true } } },
        });
        const current = versions[0];
        return { review: {
          question: command.question, revision: current.revision,
          ...buildRarityReview(current.answers.map((answer) => ({
            canonical: answer.canonical, points: answer.points as Points, aliases: answer.aliases,
          })), rounds.flatMap((round) => round.canonical && round.submittedAt ? [{
            playerId: round.dive.playerId, canonical: round.canonical, submittedAt: round.submittedAt,
          }] : []), current.scoringVersion),
        } };
      } else if (command.action === 'publish-rarity') {
        await tx.$queryRaw`SELECT id FROM "Question" WHERE id = ${command.question} FOR UPDATE`;
        const current = await tx.questionVersion.findFirst({
          where: { questionId: command.question }, orderBy: { revision: 'desc' },
          include: { answers: { include: { aliases: true } } },
        });
        if (!current) throw new Error('Question not found.');
        if (current.revision !== command.expectedRevision) throw new Error('Question changed while you were reviewing it. Reload and try again.');
        const revisedAnswers = prepareRarityRevision(current.answers, command.assignments);
        const revision = current.revision + 1;
        await tx.questionVersion.create({ data: {
          questionId: command.question, revision, scoringVersion: 2,
          prompt: current.prompt, sources: current.sources,
          answers: { create: revisedAnswers.map((answer) => ({
            canonical: answer.canonical, normalized: answer.normalized,
            points: answer.points, fact: answer.fact,
            aliases: { create: answer.aliases.map(({ normalized, precise }) => ({ normalized, precise })) },
          })) },
        } });
        await tx.adminAuditLog.create({ data: {
          userId: admin.id, action: command.action, target: `${command.question}@${revision}`,
        } });
        return { ok: true, revision };
      } else if (command.action === 'moderate') {
        if (command.hide) {
          await tx.userProfile.update({ where: { id: command.target }, data: { discoverable: false, displayName: 'Diver' } });
        }
        await tx.socialReport.deleteMany({ where: { targetId: command.target } });
        target = command.target;
      } else if (command.action === 'publish') {
        await tx.question.update({ where: { id: command.question }, data: { published: command.published } });
        target = command.question;
      } else if (command.action === 'dismiss') {
        await tx.answerReport.delete({ where: { id: command.report } });
        target = command.report;
      } else {
        if (command.day <= utcDay() || new Set(command.ids).size !== 7) throw new Error('Choose a future UTC date and seven distinct questions.');
        const questions = await tx.question.findMany({
          where: { id: { in: command.ids }, published: true },
          include: { versions: { take: 1, orderBy: { revision: 'desc' } } },
        });
        if (questions.length !== 7) throw new Error('All seven questions must be published.');
        await tx.daily.create({ data: {
          day: command.day, questions: { create: command.ids.map((id, position) => ({
            position, versionId: questions.find((item) => item.id === id)!.versions[0].id,
          })) },
        } });
        target = command.day;
      }
      await tx.adminAuditLog.create({ data: { userId: admin.id, action: command.action, target } });
      return { ok: true };
    });
    return Response.json(value);
  } catch (error) {
    const rarityErrors = [
      'Question not found.', 'Question changed while you were reviewing it. Reload and try again.',
      'Provide exactly one rarity for each current answer.', 'A question needs exactly one Uncharted answer.',
      'No rarity assignments changed.',
    ];
    const message = command.action === 'publish-rarity' && error instanceof Error && rarityErrors.includes(error.message)
      ? error.message
      : 'The change could not be saved. Check question IDs, publication status, and schedule dates.';
    return Response.json({ error: message }, { status: 409 });
  }
}
