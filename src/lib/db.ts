import { PrismaClient } from '@prisma/client';

const shared = globalThis as typeof globalThis & { abyssiqDatabase?: PrismaClient };
export const db = shared.abyssiqDatabase ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') shared.abyssiqDatabase = db;
