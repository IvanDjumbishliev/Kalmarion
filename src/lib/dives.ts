import { createHash, randomInt } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { classifyAccessibility } from './accessibility';
import { db } from './db';
import { isKnownEnglishWordOrPhrase } from './english-word-guard';
import { expeditions } from './expeditions';
import { GENERAL_GAMEPLAY_OPTIONS, selectQuestions } from './question-selection';
import { matchAnswer, ROUND_COUNT, ROUND_DURATION, utcDay, type Points } from './scoring';

const ROUND_READING_DURATION = 3_000;
const ROUND_TOTAL_DURATION = ROUND_READING_DURATION + ROUND_DURATION;

export class DiveError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const include = {
  rounds: {
    orderBy: { position: 'asc' },
    include: { version: { include: { question: true } } },
  },
} satisfies Prisma.DiveInclude;
type DiveMetadata = Prisma.DiveGetPayload<{ include: typeof include }>;
type LoadedDive = Prisma.DiveGetPayload<{ include: { rounds: { orderBy: { position: 'asc' }; include: {
  version: { include: { question: true; answers: { include: { aliases: true } } } };
} } } }>;
type LoadedRound = LoadedDive['rounds'][number];

async function attachNeededAnswers(tx: Pick<Prisma.TransactionClient, 'answer'>, dive: DiveMetadata, activeVersionId?: string,
  includeLatestCompleted = true): Promise<LoadedDive> {
  const latestCompleted = includeLatestCompleted ? [...dive.rounds].reverse().find((round) => round.points !== null) : undefined;
  const versionIds = [...new Set([latestCompleted?.versionId, activeVersionId].filter((id): id is string => !!id))];
  const answers = versionIds.length ? await tx.answer.findMany({
    where: { versionId: { in: versionIds } }, include: { aliases: true },
  }) : [];
  return {
    ...dive,
    rounds: dive.rounds.map((round) => ({
      ...round,
      version: { ...round.version, answers: answers.filter((answer) => answer.versionId === round.versionId) },
    })),
  } as LoadedDive;
}

export function publicDive(dive: LoadedDive | DiveMetadata, now = Date.now()) {
  const active = dive.rounds.find((round) => round.deadline && round.points === null);
  const completed = dive.rounds.filter((round) => round.points !== null);
  return {
    id: dive.id, mode: dive.mode, pack: dive.pack, day: dive.day, score: dive.score,
    competitive: dive.competitive, completed: Boolean(dive.completedAt), now,
    active: active ? {
      id: active.id, number: active.position + 1, prompt: active.version.prompt,
      category: active.version.question.category, deadline: active.deadline!.getTime(),
      answerStartsAt: active.deadline!.getTime() - ROUND_DURATION,
      draft: active.draft, draftVersion: active.draftVersion,
    } : null,
    results: completed.map((round) => {
      const answers: LoadedRound['version']['answers'] = (round.version as LoadedRound['version']).answers ?? [];
      const current = answers.find((answer) => answer.canonical === round.canonical);
      const uncharted = answers.find((answer) => answer.points === 100);
      const submittedMatch = round.canonical && round.submission
        ? matchAnswer(round.submission, answers, { autoCorrect: true, isKnownWord: isKnownEnglishWordOrPhrase })
        : null;
      const correction = submittedMatch?.type === 'corrected' && submittedMatch.answer.canonical === round.canonical
        ? { from: round.submission!, to: submittedMatch.correctedTo }
        : null;
      return {
        id: round.id, number: round.position + 1, prompt: round.version.prompt,
        category: round.version.question.category, submitted: round.submission ?? '',
        rejectedSubmission: round.rejectedSubmission ?? '',
        canonical: round.canonical, points: round.points as Points, scoringVersion: round.version.scoringVersion, expired: round.expired,
        correction,
        fact: current?.fact ?? null, uncharted: uncharted?.canonical ?? null,
        examples: answers.filter((answer) => answer !== current && answer !== uncharted)
          .sort((a, b) => a.points - b.points).slice(0, 3).map((answer) => answer.canonical),
      };
    }),
  };
}

export type AnswerFeedback = 'spelling_hint' | 'ambiguous' | 'rejected';
export type DiveView = ReturnType<typeof publicDive> & { answerFeedback?: AnswerFeedback };
export type Mode = 'endless' | 'daily' | 'archive' | 'expedition';

export async function completedAnswerPool(player: string, diveId: string, roundId: string) {
  const dive = await db.dive.findFirst({
    where: { id: diveId, playerId: player, completedAt: { not: null } },
    select: { id: true },
  });
  if (!dive) throw new DiveError('Dive report not found.', 404);
  const round = await db.round.findFirst({
    where: { id: roundId, diveId: dive.id, points: { not: null } },
    include: { version: { include: { answers: { include: { aliases: true } } } } },
  });
  if (!round) throw new DiveError('Completed question not found.', 404);
  return {
    roundId: round.id,
    answers: round.version.answers.map((answer) => ({
      canonical: answer.canonical, points: answer.points, fact: answer.fact,
      aliases: answer.aliases.map((alias) => alias.precise ?? alias.normalized), uncharted: answer.points === 100,
    })),
  };
}

export async function dailyQuestions(day: string) {
  const existing = await db.daily.findUnique({
    where: { day }, include: { questions: { orderBy: { position: 'asc' } } },
  });
  if (existing) return existing.questions.map(({ versionId }) => versionId);
  const bank = await latestQuestions();
  const rank = (id: string) => createHash('sha256').update(day + id).digest('hex');
  bank.sort((a, b) => rank(a.questionId).localeCompare(rank(b.questionId)));
  const selected = selectQuestions(bank, new Map(), ROUND_COUNT, () => 0, GENERAL_GAMEPLAY_OPTIONS);
  if (selected.length !== ROUND_COUNT) throw new DiveError('The daily question bank is unavailable.', 503);
  const daily = await db.daily.upsert({
    where: { day }, update: {},
    create: { day, questions: { create: selected.map(({ id }, position) => ({ versionId: id, position })) } },
    include: { questions: { orderBy: { position: 'asc' } } },
  }).catch(async (error: unknown) => {
    const concurrent = await db.daily.findUnique({
      where: { day }, include: { questions: { orderBy: { position: 'asc' } } },
    });
    if (!concurrent) throw error;
    return concurrent;
  });
  return daily.questions.map(({ versionId }) => versionId);
}

async function latestQuestions(filter?: Prisma.QuestionWhereInput) {
  const questions = await db.question.findMany({
    where: { published: true, ...filter },
    include: { versions: {
      orderBy: { revision: 'desc' }, take: 1,
      select: { id: true, questionId: true, prompt: true, _count: { select: { answers: true } } },
    } },
  });
  return questions.flatMap(({ category, subcategory, difficulty, accessibility, versions }) => versions.map((version) => ({
    id: version.id, questionId: version.questionId, category, subcategory, difficulty,
    accessibility: classifyAccessibility({
      id: version.questionId, category, subcategory, difficulty, accessibility, prompt: version.prompt,
    }),
    prompt: version.prompt, answerPoolSize: version._count.answers,
  })));
}

export async function startDive(player: string, mode: Mode, pack?: string, date?: string) {
  const today = utcDay();
  const day = mode === 'daily' ? today : mode === 'archive' ? date : undefined;
  if (mode === 'archive' && (!day || day >= today || !(await db.daily.findUnique({ where: { day } })))) {
    throw new DiveError('That archived challenge is unavailable.', 404);
  }
  const filter = mode === 'expedition' && pack
    ? Object.hasOwn(expeditions, pack) ? expeditions[pack] : { category: pack }
    : undefined;
  if (mode === 'expedition' && !filter) throw new DiveError('Choose an expedition.');
  let versions: string[];
  if (day) versions = await dailyQuestions(day);
  else {
    const [bank, recent, daily] = await Promise.all([
      latestQuestions(filter),
      db.$queryRaw<{ questionId: string; exposed: Date }[]>`
        SELECT v."questionId", MAX(r.deadline) AS exposed
        FROM "Round" r JOIN "Dive" d ON d.id = r."diveId"
        JOIN "QuestionVersion" v ON v.id = r."versionId"
        WHERE d."playerId" = ${player} AND r.deadline IS NOT NULL
        GROUP BY v."questionId"
      `,
      dailyQuestions(today),
    ]);
    const reserved = await db.questionVersion.findMany({
      where: { id: { in: daily } }, select: { questionId: true },
    });
    const blocked = new Set(reserved.map(({ questionId }) => questionId));
    versions = selectQuestions(bank.filter(({ questionId }) => !blocked.has(questionId)),
      new Map(recent.map(({ questionId, exposed }) => [questionId, exposed.getTime()])),
      ROUND_COUNT, () => randomInt(2 ** 31),
      mode === 'endless' ? GENERAL_GAMEPLAY_OPTIONS : undefined).map(({ id }) => id);
    if (versions.length !== ROUND_COUNT) throw new DiveError('This expedition needs more published questions.', 409);
  }
  const dive = await db.$transaction(async (tx) => {
    if (mode === 'daily') {
      await tx.$queryRaw`SELECT id FROM "Player" WHERE id = ${player} FOR UPDATE`;
      const first = await tx.dive.findFirst({
        where: { playerId: player, mode: 'daily', day },
        orderBy: [{ startedAt: 'asc' }, { id: 'asc' }], include,
      });
      if (first && !first.completedAt) return first;
    }
    return tx.dive.create({
      data: {
        playerId: player, mode, day, pack: mode === 'expedition' ? pack : undefined,
        rounds: { create: versions.map((versionId, position) => ({
          versionId, position, deadline: position === 0 ? new Date(Date.now() + ROUND_TOTAL_DURATION) : undefined,
        })) },
      },
      include,
    });
  });
  const state = publicDive(await attachNeededAnswers(db, dive));
  if (state.active && state.active.deadline <= state.now) {
    return updateDive(player, { action: 'resume', id: dive.id }, state.now);
  }
  return state;
}

type Action =
  | { action: 'resume' | 'next'; id: string }
  | { action: 'report'; id: string; roundId: string }
  | { action: 'skip'; id: string; roundId: string }
  | { action: 'submit' | 'draft'; id: string; roundId: string; answer: string; draftVersion?: number };

export async function updateDive(player: string, command: Action, receivedAt: number) {
  return db.$transaction(async (tx) => {
    // Match the player-before-dive lock order used by account deletion and Daily Descent.
    await tx.$queryRaw`SELECT id FROM "Player" WHERE id = ${player} FOR UPDATE`;
    const [owned] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Dive" WHERE id = ${command.id} AND "playerId" = ${player} FOR UPDATE
    `;
    if (!owned) throw new DiveError('Dive not found.', 404);
    let dailyChecked = false;
    const checkDailyOrder = async (dive: { id: string; mode: string; day: string | null; completedAt: Date | null }) => {
      if (dive.mode !== 'daily' || dive.completedAt) return;
      const first = await tx.dive.findFirst({
        where: { playerId: player, mode: 'daily', day: dive.day },
        orderBy: [{ startedAt: 'asc' }, { id: 'asc' }], select: { id: true, completedAt: true },
      });
      if (first && first.id !== dive.id && !first.completedAt) {
        throw new DiveError('Finish your first daily dive before practicing.', 409);
      }
    };
    if (command.action === 'draft') {
      const summary = await tx.dive.findUniqueOrThrow({ where: { id: owned.id }, select: {
        id: true, mode: true, day: true, completedAt: true,
      } });
      await checkDailyOrder(summary);
      dailyChecked = true;
      const current = await tx.round.findFirst({
        where: { diveId: owned.id, deadline: { not: null }, points: null },
        select: { id: true, versionId: true, deadline: true, draft: true, draftVersion: true },
      });
      if (!current) return { active: null };
      if (receivedAt < current.deadline!.getTime()) {
        const nextVersion = command.draftVersion ?? current.draftVersion + 1;
        if (command.roundId === current.id && receivedAt >= current.deadline!.getTime() - ROUND_DURATION
          && nextVersion > current.draftVersion) {
          await tx.round.update({ where: { id: current.id }, data: { draft: command.answer, draftVersion: nextVersion } });
          return { active: { id: current.id, draft: command.answer, draftVersion: nextVersion } };
        }
        return { active: { id: current.id, draft: current.draft, draftVersion: current.draftVersion } };
      }
    }
    const metadata = await tx.dive.findUniqueOrThrow({ where: { id: owned.id }, include });
    if (!dailyChecked) await checkDailyOrder(metadata);
    const activeMetadata = metadata.rounds.find((item) => item.deadline && item.points === null);
    const answerStartsAt = activeMetadata?.deadline ? activeMetadata.deadline.getTime() - ROUND_DURATION : Infinity;
    const finalizedNow = !!activeMetadata && receivedAt >= activeMetadata.deadline!.getTime();
    const needsActiveAnswers = !!activeMetadata && (finalizedNow ||
      ((command.action === 'submit' || command.action === 'skip') && receivedAt >= answerStartsAt));
    const dive = await attachNeededAnswers(tx, metadata, needsActiveAnswers ? activeMetadata?.versionId : undefined,
      !activeMetadata && command.action !== 'next' && command.action !== 'report');
    const round = dive.rounds.find((item) => item.deadline && item.points === null);
    if (command.action === 'report') {
      const reported = dive.rounds.find((item) => item.id === command.roundId && item.points === 0);
      const reportAnswer = reported?.submission?.trim() || reported?.rejectedSubmission?.trim();
      if (!reported || !reportAnswer) throw new DiveError('Only a submitted answer can be reported.');
      await tx.answerReport.upsert({
        where: { roundId: reported.id }, update: {},
        create: { roundId: reported.id, answer: reportAnswer },
      });
      return publicDive(dive);
    }
    if (command.action === 'next' && !round && !dive.completedAt) {
      const next = dive.rounds.find((item) => !item.deadline);
      if (!next) return publicDive(dive);
      const deadline = new Date(Date.now() + ROUND_TOTAL_DURATION);
      await tx.round.update({ where: { id: next.id }, data: { deadline } });
      return publicDive({ ...dive, rounds: dive.rounds.map((item) => item.id === next.id ? { ...item, deadline } : item) });
    }
    if (!round || ('roundId' in command && command.roundId !== round.id)) return publicDive(dive);
    if (receivedAt < answerStartsAt && (command.action === 'draft' || command.action === 'submit' || command.action === 'skip')) {
      return publicDive(dive);
    }
    const expired = receivedAt >= round.deadline!.getTime();
    if (!expired && command.action !== 'submit' && command.action !== 'skip') return publicDive(dive);
    const submission = expired ? round.draft.trim() : command.action === 'submit' ? command.answer.trim() : '';
    const matched = !expired && command.action === 'skip' ? null : matchAnswer(submission, round.version.answers, {
      autoCorrect: true, isKnownWord: isKnownEnglishWordOrPhrase,
    });
    if (!expired && command.action === 'submit' && matched?.type !== 'exact' && matched?.type !== 'alias' && matched?.type !== 'corrected') {
      // Discard any previously saved rejected draft so timeout cannot award it later.
      const draftVersion = command.draftVersion ?? round.draftVersion + 1;
      await tx.round.update({ where: { id: round.id }, data: {
        draft: '', draftVersion: Math.max(round.draftVersion, draftVersion), rejectedSubmission: submission,
      } });
      Object.assign(round, { draft: '', draftVersion: Math.max(round.draftVersion, draftVersion), rejectedSubmission: submission });
      return { ...publicDive(dive), answerFeedback: matched?.type ?? 'rejected' };
    }
    const accepted = matched?.type === 'exact' || matched?.type === 'alias' || matched?.type === 'corrected'
      ? matched.answer : null;
    const points = accepted?.points ?? 0;
    const submittedAt = new Date(receivedAt);
    await tx.round.update({ where: { id: round.id }, data: { submission, canonical: accepted?.canonical, points, expired, submittedAt } });
    const last = round.position === ROUND_COUNT - 1;
    let competitive = dive.competitive;
    if (last && dive.mode === 'daily' && dive.day === utcDay(new Date(receivedAt))) {
      competitive = !(await tx.dive.findFirst({ where: { playerId: player, day: dive.day, competitive: true } }));
    }
    await tx.dive.update({ where: { id: dive.id }, data: {
      score: { increment: points },
      ...(last ? { completedAt: new Date(receivedAt), competitive } : {}),
    } });
    const resultRound = { ...round, submission, canonical: accepted?.canonical ?? null, points, expired, submittedAt };
    return publicDive({ ...dive, score: dive.score + points,
      ...(last ? { completedAt: new Date(receivedAt), competitive } : {}),
      rounds: dive.rounds.map((item) => item.id === round.id ? resultRound : item),
    });
  });
}
