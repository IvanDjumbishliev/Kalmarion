import { randomInt } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { db } from './db';
import { DiveError } from './dives';
import { matchAnswer } from './scoring';

const ACTIVE_WINDOW = 30_000;
const ROOM_DURATION = 3_600_000;
const MAX_LIVES = 5;
const REWARD = 180;

type Participant = {
  id: string;
  name: string;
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
}

type Command =
  | { action: 'create' | 'join'; name: string; code?: string }
  | { action: 'ready' | 'start' | 'heartbeat' | 'rematch'; code: string }
  | { action: 'answer'; code: string; answer: string };

function participant(id: string, name: string, now: number): Participant {
  return { id, name, ready: false, lives: 3, meter: 0, seen: now };
}

async function newQuestion(tx: Prisma.TransactionClient, state: State, now: number) {
  const versions = await tx.questionVersion.findMany({
    where: { id: state.version ? { not: state.version } : undefined, question: { published: true } },
    select: { id: true, prompt: true },
  });
  if (!versions.length) throw new DiveError('There are no questions available.', 503);
  const version = versions[randomInt(versions.length)];
  state.version = version.id;
  state.prompt = version.prompt;
  state.deadline = now + randomInt(14_000, 32_001);
  state.used = [];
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
    players: state.players.map(({ name, id, ready, lives, meter, seen }) =>
      ({ name, id: state.players.findIndex((entry) => entry.id === id), ready, lives, meter,
        online: now - seen < ACTIVE_WINDOW, you: id === player, holding: id === state.holder, winner: id === state.winner })),
    prompt: state.prompt, used: state.used, event: state.event, yourTurn: state.holder === player,
  };
}

export type RoomView = ReturnType<typeof view>;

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
    state.phase = 'finished';
    state.winner = remaining[0].id;
    state.holder = null;
    state.deadline = null;
    state.event = `${remaining[0].name} wins Pressure Party!`;
    await tx.pressureMatch.create({ data: {
      roomCode: code, winnerId: remaining[0].id, players: state.players.map(({ id }) => id),
    } });
    return;
  }
  state.holder = nextHolder(state);
  await newQuestion(tx, state, now);
}

export async function pressure(player: string, command: Command): Promise<RoomView> {
  const now = Date.now();
  if (command.action === 'create') {
    const state: State = {
      phase: 'lobby', host: player, players: [participant(player, command.name, now)],
      holder: null, deadline: null, version: null, prompt: '', used: [], winner: null, event: '',
    };
    const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
      const inserted = await db.pressureRoom.createMany({
        data: { code, state: { ...state }, expiresAt: new Date(now + ROOM_DURATION) }, skipDuplicates: true,
      });
      if (inserted.count) return view(code, state, player, now);
    }
    throw new DiveError('Could not generate a room code.', 503);
  }
  const code = command.code;
  if (!code) throw new DiveError('Enter a room code.');
  return db.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ state: unknown; expiresAt: Date }[]>`
      SELECT state, "expiresAt" FROM "PressureRoom" WHERE code = ${code} FOR UPDATE
    `;
    if (!row || row.expiresAt.getTime() <= now) throw new DiveError('Room expired or unavailable.', 404);
    const state = row.state as State;
    const before = JSON.stringify(state);
    let member = state.players.find(({ id }) => id === player);
    if (!member && command.action === 'join') {
      if (state.phase !== 'lobby' || state.players.length >= 12) throw new DiveError('This room is unavailable to new players.', 409);
      member = participant(player, command.name, now);
      state.players.push(member);
    }
    if (!member) throw new DiveError('Join this room first.', 403);
    if (command.action !== 'heartbeat' || now - member.seen >= 8_000) member.seen = now;
    await step(tx, code, state, now);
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
      if (state.phase !== 'match' || state.holder !== player || !state.version) {
        failure = 'Wait for your turn.';
      } else {
        const answers = await tx.answer.findMany({ where: { versionId: state.version }, include: { aliases: true } });
        const matched = matchAnswer(command.answer, answers);
        if (!matched) failure = 'That answer was not recognized.';
        else if (state.used.includes(matched.canonical)) failure = 'That answer has already been used.';
        else {
          state.used.push(matched.canonical);
          state.event = `${member.name} passed the pressure with ${matched.canonical}.`;
          if (matched.points >= 60 && member.lives < MAX_LIVES) {
            member.meter += matched.points;
            if (member.meter >= REWARD) { member.meter -= REWARD; member.lives++; }
          }
          state.holder = nextHolder(state);
          if (state.used.length === answers.length) await newQuestion(tx, state, now);
        }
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
