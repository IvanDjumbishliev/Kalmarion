import { readPlayerId } from '../../../../lib/player';
import { pressure } from '../../../../lib/pressure';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code') ?? '';
  if (!/^[A-Z2-9]{6}$/.test(code)) return new Response('Invalid room code.', { status: 400 });
  const player = await readPlayerId();
  if (!player) return new Response('Join this room first.', { status: 403 });
  const encoder = new TextEncoder();
  let interval: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  function stop() { closed = true; clearInterval(interval); }
  const stream = new ReadableStream({
    start(controller) {
      let loading = false;
      let previous = '';
      const update = async () => {
        if (closed || loading) return;
        loading = true;
        try {
          const state = JSON.stringify(await pressure(player, { action: 'heartbeat', code }));
          if (!closed && state !== previous) {
            controller.enqueue(encoder.encode(`data: ${state}\n\n`));
            previous = state;
          } else if (!closed) {
            controller.enqueue(encoder.encode(': heartbeat\n\n'));
          }
        } catch {
          if (!closed) {
            stop();
            controller.enqueue(encoder.encode('event: unavailable\ndata: Room unavailable\n\n'));
            controller.close();
          }
        } finally { loading = false; }
      };
      interval = setInterval(() => void update(), 750);
      void update();
      request.signal.addEventListener('abort', stop, { once: true });
    },
    cancel: stop,
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' },
  });
}
