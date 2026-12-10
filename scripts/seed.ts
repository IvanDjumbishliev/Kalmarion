import { PrismaClient } from '@prisma/client';
import { questions } from './legacy-questions.mjs';
import { scienceQuestions } from './science';
import { mathematicsQuestions } from './mathematics';
import { normalize } from '../src/lib/scoring';

const db = new PrismaClient();
const tiers = [15, 35, 60, 85];
const categories = [
  'Science', 'General knowledge', 'Games', 'Science', 'General knowledge', 'Geography',
  'Languages', 'Geography', 'Science', 'Music', 'Geography', 'Sports', 'Science',
  'Art', 'Geography', 'Science', 'History', 'Sports', 'General knowledge', 'Geography', 'Games',
];
const states = [
  'Alabama|AL', 'Alaska|AK', 'Arizona|AZ', 'Arkansas|AR', 'California|CA', 'Colorado|CO',
  'Connecticut|CT', 'Delaware|DE', 'Florida|FL', 'Georgia|GA', 'Hawaii|HI', 'Idaho|ID',
  'Illinois|IL', 'Indiana|IN', 'Iowa|IA', 'Kansas|KS', 'Kentucky|KY', 'Louisiana|LA',
  'Maine|ME', 'Maryland|MD', 'Massachusetts|MA', 'Michigan|MI', 'Minnesota|MN',
  'Mississippi|MS', 'Missouri|MO', 'Montana|MT', 'Nebraska|NE', 'Nevada|NV',
  'New Hampshire|NH', 'New Jersey|NJ', 'New Mexico|NM', 'New York|NY',
  'North Carolina|NC', 'North Dakota|ND', 'Ohio|OH', 'Oklahoma|OK', 'Oregon|OR',
  'Pennsylvania|PA', 'Rhode Island|RI', 'South Carolina|SC', 'South Dakota|SD',
  'Tennessee|TN', 'Texas|TX', 'Utah|UT', 'Vermont|VT', 'Virginia|VA',
  'Washington|WA', 'West Virginia|WV', 'Wisconsin|WI', 'Wyoming|WY',
].map((state) => state.split('|'));

const letters = [...'abcdefghijklmnopqrstuvwxyz'];
const stateQuestions = letters.flatMap((letter) => {
  const match = states.filter(([name]) => name.toLowerCase().includes(letter));
  return match.length >= 5 ? [{
    id: 'state-letter-' + letter,
    prompt: `Name a U.S. state that contains the letter ${letter.toUpperCase()}.`,
    category: 'Geography',
    subcategory: 'United States',
    sources: ['https://www.census.gov/library/reference/code-lists/ansi/ansi-codes-for-states.html'],
    answers: match,
  }] : [];
});

const referenceByQuestion: Partial<Record<number, string>> = {
  1: 'https://iupac.org/what-we-do/periodic-table-of-elements/',
  4: 'https://science.nasa.gov/solar-system/planets/',
  9: 'https://iupac.org/what-we-do/periodic-table-of-elements/',
  13: 'https://science.nasa.gov/jupiter/jupiter-moons/',
  16: 'https://science.nasa.gov/solar-system/planets/',
  17: 'https://main.un.org/securitycouncil/en/content/current-members',
};

const bank = [
  ...questions.map((question, index) => ({
    ...question, id: 'original-' + (index + 1), category: categories[index],
    subcategory: categories[index], sources: [referenceByQuestion[index + 1]].filter((source): source is string => !!source),
  })),
  ...stateQuestions,
  ...scienceQuestions,
  ...mathematicsQuestions,
];

async function seed() {
  for (const question of bank) {
    await db.question.upsert({
      where: { id: question.id },
      update: {},
      create: {
        id: question.id, category: question.category, subcategory: question.subcategory, difficulty: 'mixed',
        versions: { create: {
          revision: 1, prompt: question.prompt, sources: question.sources,
          answers: { create: question.answers.map(([canonical, ...alternatives], index) => ({
            canonical, normalized: normalize(canonical),
            points: index === question.answers.length - 1 ? 100
              : tiers[Math.round(3 * index / Math.max(1, question.answers.length - 2))],
            aliases: { create: [...new Set(alternatives.map(normalize))]
              .filter((alias) => alias !== normalize(canonical)).map((normalized) => ({ normalized })) },
          })) },
        } },
      },
    });
  }
  console.log(`Seeded ${bank.length} questions.`);
}

seed().catch((error: unknown) => { console.error(error); process.exitCode = 1; })
  .finally(() => db.$disconnect());
