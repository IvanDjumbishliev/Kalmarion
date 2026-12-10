import { z } from 'zod';
import { sameSite, signedInProfile } from '../../../lib/auth';
import { db } from '../../../lib/db';
import { allowAttempt } from '../../../lib/rate-limit';

function pair(first: string, second: string) {
  return { OR: [{ senderId: first, receiverId: second }, { senderId: second, receiverId: first }] };
}
function blockPair(first: string, second: string) {
  return { OR: [{ ownerId: first, targetId: second }, { ownerId: second, targetId: first }] };
}

export async function GET(request: Request) {
  const profile = await signedInProfile();
  if (!profile) return Response.json({ error: 'Sign in to manage friends.' }, { status: 401 });
  const search = new URL(request.url).searchParams.get('username')?.trim().toLowerCase();
  if (search) {
    if (!await allowAttempt('friend-search:' + profile.id, 30)) return Response.json({ error: 'Try again in a minute.' }, { status: 429 });
    const found = await db.userProfile.findUnique({
      where: { username: search, discoverable: true }, select: { id: true, displayName: true },
    });
    if (!found || found.id === profile.id || await db.friendBlock.findFirst({ where: blockPair(profile.id, found.id) })) {
      return Response.json(null);
    }
    return Response.json(found);
  }
  const [requests, blocks, invites] = await Promise.all([
    db.friendRequest.findMany({
      where: { OR: [{ senderId: profile.id }, { receiverId: profile.id }] }, orderBy: { createdAt: 'desc' },
    }),
    db.friendBlock.findMany({ where: { ownerId: profile.id }, select: { targetId: true } }),
    db.roomInvitation.findMany({ where: { receiverId: profile.id, createdAt: { gte: new Date(Date.now() - 3_600_000) } },
      orderBy: { createdAt: 'desc' }, take: 30 }),
  ]);
  const ids = requests.map((edge) => edge.senderId === profile.id ? edge.receiverId : edge.senderId);
  const contacts = await db.userProfile.findMany({
    where: { id: { in: [...ids, ...blocks.map(({ targetId }) => targetId)] } }, select: { id: true, displayName: true },
  });
  const liveRooms = await db.pressureRoom.findMany({
    where: { code: { in: invites.map(({ roomCode }) => roomCode) }, expiresAt: { gt: new Date() } },
    select: { code: true, state: true },
  });
  return Response.json({
    contacts: requests.flatMap((edge, index) => {
      const contact = contacts.find(({ id }) => id === ids[index]);
      return contact ? [{ ...contact, status: edge.status, incoming: edge.receiverId === profile.id }] : [];
    }),
    blocked: contacts.filter(({ id }) => blocks.some(({ targetId }) => targetId === id)),
    invitations: invites.flatMap(({ senderId, roomCode }) => {
      const sender = contacts.find(({ id }) => id === senderId);
      const room = liveRooms.find(({ code }) => code === roomCode);
      return sender && (room?.state as { phase?: string } | undefined)?.phase === 'lobby'
        ? [{ ...sender, code: roomCode }] : [];
    }),
  });
}

export async function POST(request: Request) {
  const profile = sameSite(request) && await signedInProfile();
  if (!profile) return Response.json({ error: 'Sign in to manage friends.' }, { status: 401 });
  const result = z.object({
    id: z.uuid(), action: z.enum(['request', 'accept', 'remove', 'block', 'unblock', 'report', 'invite', 'dismiss']),
    code: z.string().regex(/^[A-Z2-9]{6}$/).optional(),
  }).safeParse(await request.json().catch(() => null));
  if (!result.success || result.data.id === profile.id) return Response.json({ error: 'Invalid friend request.' }, { status: 400 });
  const { action, id, code } = result.data;
  if (!await allowAttempt('friends:' + profile.id, 40)) return Response.json({ error: 'Try again in a minute.' }, { status: 429 });
  const target = await db.userProfile.findUnique({ where: { id }, select: { discoverable: true } });
  if (!target) return Response.json({ error: 'Player unavailable.' }, { status: 404 });
  const error = await db.$transaction(async (tx) => {
    const first = [id, profile.id].sort()[0];
    await tx.$queryRaw`SELECT id FROM "UserProfile" WHERE id = ${first} FOR UPDATE`;
    const edge = pair(profile.id, id);
    const blocked = await tx.friendBlock.findFirst({ where: blockPair(profile.id, id) });
    if (action === 'block' || action === 'remove') {
      if (action === 'block') await tx.friendBlock.upsert({
        where: { ownerId_targetId: { ownerId: profile.id, targetId: id } }, update: {},
        create: { ownerId: profile.id, targetId: id },
      });
      await tx.friendRequest.deleteMany({ where: edge });
      await tx.roomInvitation.deleteMany({ where: edge });
    } else if (action === 'unblock') {
      await tx.friendBlock.deleteMany({ where: { ownerId: profile.id, targetId: id } });
    } else if (action === 'report') {
      await tx.socialReport.upsert({
        where: { reporterId_targetId: { reporterId: profile.id, targetId: id } }, update: {},
        create: { reporterId: profile.id, targetId: id },
      });
    } else if (action === 'dismiss') {
      await tx.roomInvitation.deleteMany({ where: { senderId: id, receiverId: profile.id, roomCode: code } });
    } else if (blocked) {
      return 'Player unavailable.';
    } else if (action === 'request') {
      if (!target.discoverable) return 'Player unavailable.';
      if (!(await tx.friendRequest.findFirst({ where: edge }))) {
        await tx.friendRequest.create({ data: { senderId: profile.id, receiverId: id } });
      }
    } else if (action === 'accept') {
      await tx.friendRequest.updateMany({ where: { senderId: id, receiverId: profile.id, status: 'pending' },
        data: { status: 'accepted' } });
    } else if (action === 'invite') {
      if (!code || !await tx.friendRequest.findFirst({ where: { ...edge, status: 'accepted' } })) return 'Invite accepted friends to a lobby.';
      const room = await tx.pressureRoom.findUnique({ where: { code, expiresAt: { gt: new Date() } } });
      const state = room?.state as { phase?: string; players?: { id: string }[] } | undefined;
      if (state?.phase !== 'lobby' || !state.players?.some(({ id }) => id === profile.playerId)) return 'Join an active lobby first.';
      await tx.roomInvitation.upsert({
        where: { senderId_receiverId_roomCode: { senderId: profile.id, receiverId: id, roomCode: code } },
        update: { createdAt: new Date() }, create: { senderId: profile.id, receiverId: id, roomCode: code },
      });
    }
  });
  return error ? Response.json({ error }, { status: 409 }) : Response.json({ ok: true });
}
