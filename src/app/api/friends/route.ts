import { z } from 'zod';
import { sameSite, signedInProfile } from '../../../lib/auth';
import { db } from '../../../lib/db';

export async function GET(request: Request) {
  const profile = await signedInProfile();
  if (!profile) return Response.json({ error: 'Sign in to manage friends.' }, { status: 401 });
  const search = new URL(request.url).searchParams.get('username')?.trim().toLowerCase();
  if (search) {
    const found = await db.userProfile.findUnique({ where: { username: search }, select: { id: true, displayName: true } });
    return Response.json(found?.id === profile.id ? null : found);
  }
  const requests = await db.friendRequest.findMany({
    where: { OR: [{ senderId: profile.id }, { receiverId: profile.id }] }, orderBy: { createdAt: 'desc' },
  });
  const ids = requests.map((edge) => edge.senderId === profile.id ? edge.receiverId : edge.senderId);
  const contacts = await db.userProfile.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } });
  return Response.json(requests.flatMap((edge, index) => {
    const contact = contacts.find(({ id }) => id === ids[index]);
    return contact ? [{ ...contact, status: edge.status, incoming: edge.receiverId === profile.id }] : [];
  }));
}

export async function POST(request: Request) {
  const profile = sameSite(request) && await signedInProfile();
  if (!profile) return Response.json({ error: 'Sign in to manage friends.' }, { status: 401 });
  const result = z.object({ id: z.uuid(), action: z.enum(['request', 'accept', 'remove']) })
    .safeParse(await request.json().catch(() => null));
  if (!result.success || result.data.id === profile.id) return Response.json({ error: 'Invalid friend request.' }, { status: 400 });
  const { action, id } = result.data;
  if (action === 'request') {
    const target = await db.userProfile.findUnique({ where: { id } });
    if (!target) return Response.json({ error: 'Player unavailable.' }, { status: 404 });
    await db.$transaction(async (tx) => {
      const first = [id, profile.id].sort()[0];
      await tx.$queryRaw`SELECT id FROM "UserProfile" WHERE id = ${first} FOR UPDATE`;
      const pair = { OR: [{ senderId: profile.id, receiverId: id }, { senderId: id, receiverId: profile.id }] };
      if (!(await tx.friendRequest.findFirst({ where: pair }))) {
        await tx.friendRequest.create({ data: { senderId: profile.id, receiverId: id } });
      }
    });
  } else if (action === 'accept') {
    await db.friendRequest.updateMany({ where: { senderId: id, receiverId: profile.id, status: 'pending' }, data: { status: 'accepted' } });
  } else {
    await db.friendRequest.deleteMany({
      where: { OR: [{ senderId: profile.id, receiverId: id }, { senderId: id, receiverId: profile.id }] },
    });
  }
  return Response.json({ ok: true });
}
