import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();
const username = process.argv[2]?.toLowerCase();
async function promote() {
  if (!username || !/^[a-z0-9_]{3,24}$/.test(username)) throw new Error('Provide the username of an existing account.');
  const result = await db.userProfile.updateMany({ where: { username }, data: { role: 'admin' } });
  if (result.count !== 1) throw new Error('Account not found. Create it in AbyssIQ first.');
  console.log(`Granted administration to ${username}.`);
}
promote().catch((error: unknown) => { console.error(error); process.exitCode = 1; })
  .finally(() => db.$disconnect());
