import { z } from 'zod';
import { DiveError } from '../../../lib/dives';
import { playerId } from '../../../lib/player';
import { pressure } from '../../../lib/pressure';

const code = z.string().trim().toUpperCase().regex(/^[A-Z2-9]{6}$/);
const name = z.string().trim().min(1).max(24).regex(/^[\p{L}\p{N} _.-]+$/u);
const command = z.union([
  z.object({ action: z.literal('create'), name }),
  z.object({ action: z.literal('join'), name, code }),
  z.object({ action: z.enum(['ready', 'start', 'rematch']), code }),
  z.object({ action: z.literal('answer'), code, answer: z.string().trim().min(1).max(160) }),
]);

export async function POST(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return Response.json({ error: 'Forbidden.' }, { status: 403 });
  const result = command.safeParse(await request.json().catch(() => null));
  if (!result.success) return Response.json({ error: 'Check the room code or display name.' }, { status: 400 });
  try {
    return Response.json(await pressure(await playerId(), result.data));
  } catch (error) {
    if (error instanceof DiveError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: 'Pressure Party is unavailable.' }, { status: 503 });
  }
}
