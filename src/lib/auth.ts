import { getServerSession, type DefaultSession, type NextAuthOptions } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { z } from 'zod';
import { db } from './db';
import { verifyPassword } from './password';

declare module 'next-auth' {
  interface Session {
    user?: DefaultSession['user'] & { id?: string };
  }
}

export const credentials = z.object({
  username: z.string().trim().min(3).max(24).regex(/^[A-Za-z0-9_]+$/),
  password: z.string().min(12).max(128),
});

const attempts = new Map<string, { count: number; until: number }>();
export function allowAttempt(key: string, limit = 8) {
  const now = Date.now();
  if (attempts.size > 2000) {
    for (const [id, counter] of attempts) if (counter.until < now) attempts.delete(id);
    if (attempts.size > 2000) return false;
  }
  let counter = attempts.get(key);
  if (!counter || counter.until <= now) {
    counter = { count: 0, until: now + 60_000 };
    attempts.set(key, counter);
  }
  return ++counter.count <= limit;
}

export const authOptions: NextAuthOptions = {
  session: { strategy: 'jwt' },
  callbacks: {
    session({ session, token }) {
      if (session.user) session.user.id = token.sub;
      return session;
    },
  },
  providers: [Credentials({
    name: 'AbyssIQ',
    credentials: { username: { label: 'Username', type: 'text' }, password: { label: 'Password', type: 'password' } },
    async authorize(input) {
      const result = credentials.safeParse(input);
      if (!result.success) return null;
      const username = result.data.username.toLowerCase();
      if (!allowAttempt('login:' + username)) return null;
      const profile = await db.userProfile.findUnique({ where: { username } });
      const digest = profile?.passwordHash ?? `${'0'.repeat(32)}:${'0'.repeat(128)}`;
      if (!(await verifyPassword(result.data.password, digest)) || !profile) return null;
      return { id: profile.id, name: profile.username };
    },
  })],
};

export async function signedInProfile() {
  const session = await getServerSession(authOptions);
  return session?.user?.id
    ? db.userProfile.findUnique({ where: { id: session.user.id } })
    : null;
}

export function sameSite(request: Request) {
  const origin = request.headers.get('origin');
  const configuredOrigin = process.env.NEXTAUTH_URL;
  return request.headers.get('sec-fetch-site') !== 'cross-site' &&
    (!origin || origin === new URL(request.url).origin || origin === configuredOrigin);
}
