import { randomInt, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { db } from './db';
import { dailyQuestions, DiveError } from './dives';
import { matchAnswer, utcDay, type MatchOutcome } from './scoring';

const ACTIVE_WINDOW = 30_000;
const ROOM_DURATION = 3_600_000;
const MAX_LIVES = 5;
const REWARD = 180;
const FUSE_MIN = 10_000;
const FUSE_MAX = 30_000;
const PASS_MIN_REMAINING = 8_000;

export function newPressureDeadline(now: number, random: (min: number, max: number) => number = randomInt) {
  return now + random(FUSE_MIN, FUSE_MAX + 1);
}

export function keepPressureDeadline(deadline: number, now: number) {
  return Math.max(deadline, now + PASS_MIN_REMAINING);
}

export function canPassPressureAnswer<T>(result: MatchOutcome<T>): result is { type: 'exact' | 'alias'; answer: T } {
  return result.type === 'exact' || result.type === 'alias';
}

type Participant = {
  id: string;
  name: string;
  character?: string;
  ready: boolean;
  lives: number;
  meter: number;
  seen: number;
}

type State = {
  phase: 'lobby' | 'match' | 'finished';
  host: string;
  players: Participant[];
  holder: string | null;
  deadline: number | null;
  version: string | null;
  prompt: string;
  used: string[];
  winner: string | null;
  event: string;
  turn?: string;
}

type Command =
  | { action: 'create' | 'join'; name: string; code?: string }
  | { action: 'ready' | 'start' | 'heartbeat' | 'rematch' | 'leave'; code: string }
  | { action: 'answer'; code: string; answer: string; turn: string };

function participant(id: string, name: string, now: number, character?: string): Participant {
  return { id, name, character, ready: false, lives: 3, meter: 0, seen: now };
}

async function newQuestion(tx: Prisma.TransactionClient, state: State, now: number) {
  const versions = await tx.$queryRaw<{ id: string; prompt: string }[]>`
    SELECT DISTINCT ON (q.id) v.id, v.prompt FROM "QuestionVersion" v
    JOIN "Question" q ON q.id = v."questionId"
    WHERE q.published AND NOT EXISTS (
      SELECT 1 FROM "DailyQuestion" dq JOIN "QuestionVersion" daily ON daily.id = dq."versionId"
      WHERE dq.day = ${utcDay(new Date(now))} AND daily."questionId" = q.id
    )
    ORDER BY q.id, v.revision DESC
  `;
  const available = versions.filter(({ id }) => id !== state.version);
  if (!versions.length) throw new DiveError('There are no questions available.', 503);
  const pool = available.length ? available : versions;
  const version = pool[randomInt(pool.length)];
  state.version = version.id;
  state.prompt = version.prompt;
  state.deadline = newPressureDeadline(now);
  state.used = [];
  state.turn = randomUUID();
}

function nextHolder(state: State) {
  const index = state.players.findIndex(({ id }) => id === state.holder);
  for (let offset = 1; offset <= state.players.length; offset++) {
    const next = state.players[(index + offset) % state.players.length];
    if (next.lives > 0) return next.id;
  }
  return null;
}

function view(code: string, state: State, player: string, now: number) {
  return {
    code, phase: state.phase, host: state.host === player,
    players: state.players.map(({ name, id, ready, lives, meter, seen, character }) =>
      ({ name, character: character ?? 'Pip', id: state.players.findIndex((entry) => entry.id === id), ready, lives, meter,
        online: now - seen < ACTIVE_WINDOW, you: id === player, holding: id === state.holder, winner: id === state.winner })),
    prompt: state.prompt, used: state.used, event: state.event, yourTurn: state.holder === player,
    turn: state.phase === 'match' ? state.turn : undefined,
  };
}

export type RoomView = ReturnType<typeof view>;

async function finishMatch(tx: Prisma.TransactionClient, code: string, state: State, winner?: Participant) {
  state.phase = 'finished';
  state.winner = winner?.id ?? null;
  state.holder = null;
  state.deadline = null;
  state.event = winner ? `${winner.name} wins Pressure Party!` : 'Match ended.';
  if (winner) await tx.pressureMatch.create({ data: {
    roomCode: code, winnerId: winner.id, players: state.players.map(({ id }) => id),
  } });
}

async function lockPlayer(tx: Prisma.TransactionClient, player: string) {
  const [diver] = await tx.$queryRaw<{ character: string }[]>`
    SELECT character FROM "Player" WHERE id = ${player} FOR KEY SHARE
  `;
  if (!diver) throw new DiveError('Player unavailable.', 404);
  return diver;
}

export async function removePressureIdentity(tx: Prisma.TransactionClient, player: string) {
  const rooms = await tx.$queryRaw<{ code: string; state: State }[]>`
    SELECT code, state FROM "PressureRoom"
    WHERE state->'players' @> jsonb_build_array(jsonb_build_object('id', ${player}::text))
    ORDER BY code FOR UPDATE
  `;
  for (const { code, state } of rooms) {
    const next = state.holder === player ? nextHolder(state) : state.holder;
    state.players = state.players.filter(({ id }) => id !== player);
    state.event = 'A diver left the room.';
    if (state.host === player) state.host = state.players[0]?.id ?? '';
    if (state.winner === player) state.winner = null;
    if (state.phase === 'match') {
      const remaining = state.players.filter(({ lives }) => lives > 0);
      if (remaining.length <= 1) await finishMatch(tx, code, state, remaining[0]);
      else if (state.holder === player) {
        state.holder = next;
        state.turn = randomUUID();
      }
    }
    await tx.pressureRoom.update({ where: { code }, data: { state: { ...state } } });
  }
  await tx.$executeRaw`
    UPDATE "PressureMatch"
    SET players = players - ${player}::text,
        "winnerId" = CASE WHEN "winnerId" = ${player} THEN '' ELSE "winnerId" END
    WHERE players ? ${player} OR "winnerId" = ${player}
  `;
}

async function step(tx: Prisma.TransactionClient, code: string, state: State, now: number) {
  if (!state.players.some(({ id, seen }) => id === state.host && now - seen < ACTIVE_WINDOW)) {
    const connected = state.players.find(({ seen }) => now - seen < ACTIVE_WINDOW);
    if (connected) state.host = connected.id;
  }
  if (state.phase !== 'match' || state.deadline === null || now < state.deadline) return;
  const holder = state.players.find(({ id }) => id === state.holder)!;
  holder.lives--;
  state.event = `${holder.name} lost a life to the pressure.`;
  const remaining = state.players.filter(({ lives }) => lives > 0);
  if (remaining.length === 1) {
    await finishMatch(tx, code, state, remaining[0]);
    return;
  }
  state.holder = nextHolder(state);
  await newQuestion(tx, state, now);
}

export async function pressure(player: string, command: Command): Promise<RoomView> {
  if (command.action === 'create' || command.action === 'start') await dailyQuestions(utcDay());
  if (command.action === 'create') {
    return db.$transaction(async (tx) => {
      const diver = await lockPlayer(tx, player);
      const now = Date.now();
      const state: State = {
        phase: 'lobby', host: player, players: [participant(player, command.name, now, diver.character)],
        holder: null, deadline: null, version: null, prompt: '', used: [], winner: null, event: '',
      };
      const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
        const inserted = await tx.pressureRoom.createMany({
          data: { code, state: { ...state }, expiresAt: new Date(now + ROOM_DURATION) }, skipDuplicates: true,
        });
        if (inserted.count) return view(code, state, player, now);
      }
      throw new DiveError('Could not generate a room code.', 503);
    });
  }
  const code = command.code;
  if (!code) throw new DiveError('Enter a room code.');
  return db.$transaction(async (tx) => {
    const diver = command.action === 'join' ? await lockPlayer(tx, player) : undefined;
    const [row] = await tx.$queryRaw<{ state: unknown; expiresAt: Date }[]>`
      SELECT state, "expiresAt" FROM "PressureRoom" WHERE code = ${code} FOR UPDATE
    `;
    const now = Date.now();
    if (!row || row.expiresAt.getTime() <= now) throw new DiveError('Room expired or unavailable.', 404);
    const state = row.state as State;
    const before = JSON.stringify(state);
    let member = state.players.find(({ id }) => id === player);
    if (!member && command.action === 'join') {
      if (state.phase !== 'lobby' || state.players.length >= 12) throw new DiveError('This room is unavailable to new players.', 409);
      const identities = await tx.userProfile.findMany({
        where: { playerId: { in: [player, ...state.players.map(({ id }) => id)] } },
        select: { id: true, playerId: true },
      });
      const signedIn = identities.find(({ playerId }) => playerId === player);
      if (signedIn) {
        const occupants = identities.filter(({ id }) => id !== signedIn.id).map(({ id }) => id);
        const blocked = await tx.friendBlock.findFirst({ where: { OR: [
          { ownerId: signedIn.id, targetId: { in: occupants } },
          { targetId: signedIn.id, ownerId: { in: occupants } },
        ] } });
        if (blocked) throw new DiveError('This room is unavailable to new players.', 409);
      }
      member = participant(player, command.name, now, diver?.character);
      state.players.push(member);
    }
    if (!member) throw new DiveError('Join this room first.', 403);
    if (command.action !== 'heartbeat' || now - member.seen >= 8_000) member.seen = now;
    await step(tx, code, state, now);
    if (state.phase === 'match' && !state.turn) state.turn = randomUUID();
    let failure = '';
    if (command.action === 'ready' && state.phase === 'lobby') member.ready = !member.ready;
    if (command.action === 'start' && state.phase === 'lobby' && state.host === player) {
      const connected = state.players.filter(({ seen }) => now - seen < ACTIVE_WINDOW);
      if (connected.length < 2 || connected.some(({ ready }) => !ready)) {
        failure = 'At least two connected players must be ready.';
      } else {
        state.players = connected;
        state.phase = 'match';
        state.holder = connected[randomInt(connected.length)].id;
        await newQuestion(tx, state, now);
      }
    }
    if (command.action === 'rematch' && state.phase === 'finished' && state.host === player) {
      state.phase = 'lobby';
      state.winner = null;
      state.event = '';
      for (const entry of state.players) Object.assign(entry, { ready: false, lives: 3, meter: 0 });
    }
    if (command.action === 'answer') {
      if (state.phase !== 'match' || state.holder !== player || !state.version || state.turn !== command.turn) {
        failure = 'Wait for your turn.';
      } else {
        const answers = await tx.answer.findMany({ where: { versionId: state.version }, include: { aliases: true } });
        const matched = matchAnswer(command.answer, answers);
        if (!canPassPressureAnswer(matched)) failure = 'That answer was not recognized.';
        else if (state.used.includes(matched.answer.canonical)) failure = 'That answer has already been used.';
        else {
          state.used.push(matched.answer.canonical);
          state.event = `${member.name} passed the pressure with ${matched.answer.canonical}.`;
          if (matched.answer.points >= 60 && member.lives < MAX_LIVES) {
            member.meter += matched.answer.points;
            if (member.meter >= REWARD) { member.meter -= REWARD; member.lives++; }
          }
          state.holder = nextHolder(state);
          state.deadline = keepPressureDeadline(state.deadline!, now);
          state.turn = randomUUID();
          if (state.used.length === answers.length) await newQuestion(tx, state, now);
        }
      }
    }
    if (command.action === 'leave' && state.phase !== 'match') {
      state.players = state.players.filter(({ id }) => id !== player);
      if (state.host === player && state.players.length) {
        state.host = (state.players.find(({ seen }) => now - seen < ACTIVE_WINDOW) ?? state.players[0]).id;
      }
    }
    if (JSON.stringify(state) !== before) await tx.pressureRoom.update({
      where: { code }, data: { state: { ...state }, expiresAt: new Date(now + ROOM_DURATION) },
    });
    return { data: view(code, state, player, now), failure };
  }).then(({ data, failure }) => {
    if (failure) throw new DiveError(failure, 409);
    return data;
  });
}
