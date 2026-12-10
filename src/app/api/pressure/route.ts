import { z } from 'zod';
import { allowAttempt, sameSite } from '../../../lib/auth';
import { DiveError } from '../../../lib/dives';
import { playerId } from '../../../lib/player';
import { pressure } from '../../../lib/pressure';

const code = z.string().trim().toUpperCase().regex(/^[A-Z2-9]{6}$/);
const name = z.string().trim().min(1).max(24).regex(/^[\p{L}\p{N} _.-]+$/u);
const command = z.union([
  z.object({ action: z.literal('create'), name }),
  z.object({ action: z.literal('join'), name, code }),
  z.object({ action: z.enum(['ready', 'start', 'rematch', 'leave']), code }),
  z.object({ action: z.literal('answer'), code, turn: z.uuid(), answer: z.string().trim().min(1).max(160) }),
]);

export async function POST(request: Request) {
  if (!sameSite(request)) return Response.json({ error: 'Forbidden.' }, { status: 403 });
  const result = command.safeParse(await request.json().catch(() => null));
  if (!result.success) return Response.json({ error: 'Check the room code or display name.' }, { status: 400 });
  try {
    const player = await playerId();
    if (result.data.action === 'answer' && !allowAttempt('pressure:' + player, 50)) {
      return Response.json({ error: 'Too many answers submitted. Try again shortly.' }, { status: 429 });
    }
    return Response.json(await pressure(player, result.data));
  } catch (error) {
    if (error instanceof DiveError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: 'Pressure Party is unavailable.' }, { status: 503 });
  }
}
