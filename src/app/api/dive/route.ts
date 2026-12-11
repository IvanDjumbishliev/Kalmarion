import { z } from 'zod';
import { sameSite } from '../../../lib/auth';
import { logError } from '../../../lib/logging';
import { completedAnswerPool, DiveError, startDive, updateDive } from '../../../lib/dives';
import { playerId } from '../../../lib/player';

const id = z.uuid();
const body = z.union([
  z.object({ action: z.literal('start'), mode: z.enum(['endless', 'daily', 'archive', 'expedition']),
    pack: z.string().max(80).optional(), date: z.iso.date().optional() }),
  z.object({ action: z.enum(['resume', 'next']), id }),
  z.object({ action: z.literal('report'), id, roundId: id }),
  z.object({ action: z.literal('explore'), id, roundId: id }),
  z.object({ action: z.literal('skip'), id, roundId: id }),
  z.object({ action: z.enum(['submit', 'draft']), id, roundId: id, answer: z.string().max(160),
    draftVersion: z.number().int().nonnegative().max(2_147_483_647).optional() }),
]);

export async function POST(request: Request) {
  const receivedAt = Date.now();
  if (!sameSite(request)) return Response.json({ error: 'Forbidden.' }, { status: 403 });
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ error: 'Invalid dive action.' }, { status: 400 });
  try {
    const player = await playerId();
    const command = input.data;
    const state = command.action === 'start'
      ? await startDive(player, command.mode, command.pack, command.date)
      : command.action === 'explore'
        ? await completedAnswerPool(player, command.id, command.roundId)
        : await updateDive(player, command, receivedAt);
    return Response.json(state);
  } catch (error) {
    if (error instanceof DiveError) return Response.json({ error: error.message }, { status: error.status });
    logError('dive.action_failed', error);
    return Response.json({ error: 'The dive could not be updated. Try again.' }, { status: 503 });
  }
}
