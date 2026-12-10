import { PrismaClient } from '@prisma/client';
import { expandedCatalog } from './catalog';
import { starterCatalog } from './catalog/starter';
import { validateCatalog } from './catalog/validate';
import { normalize } from '../src/lib/scoring';

const db = new PrismaClient();

async function seed() {
  const bank = [...starterCatalog, ...expandedCatalog];
  const problems = validateCatalog(bank);
  if (problems.length) throw new Error(problems.join('\n'));

  const existing = new Map((await db.question.findMany({
    select: { id: true, versions: { orderBy: { revision: 'desc' }, take: 1, select: { revision: true } } },
  })).map((question) => [question.id, question.versions[0]?.revision]));
  const starterIds = new Set(starterCatalog.map(({ id }) => id));
  for (const [index, item] of bank.entries()) {
    const { id, prompt, sources, answers, ...metadata } = item;
    const revision = existing.get(id);
    // Starter questions predate provenance and were reviewed in revision 2.
    if (revision !== undefined && !(starterIds.has(id) && revision === 1)) continue;
    const versioned = {
      revision: index < starterCatalog.length ? 2 : 1,
      prompt, sources,
      answers: { create: answers.map(({ canonical, aliases, points }) => ({
        canonical, normalized: normalize(canonical), points,
        aliases: { create: aliases.map((alias) => ({ normalized: normalize(alias) })) },
      })) },
    };
    if (revision === 1) {
      await db.questionVersion.upsert({
        where: { questionId_revision: { questionId: id, revision: 2 } }, update: {},
        create: { questionId: id, ...versioned },
      });
    } else {
      await db.question.upsert({
        where: { id }, update: {},
        create: { id, ...metadata, versions: { create: versioned } },
      });
    }
  }
  console.log(`Validated ${bank.length} questions and ${bank.reduce((total, item) => total + item.answers.length, 0)} canonical answers.`);
}

seed().catch((error: unknown) => { console.error(error); process.exitCode = 1; })
  .finally(() => db.$disconnect());
