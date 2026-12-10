import type { Prisma } from '@prisma/client';

export const expeditions: Record<string, Prisma.QuestionWhereInput> = {
  'Around the World': { category: 'Geography' },
  'Scientific Frontier': { category: 'Science' },
  'Cosmic Depths': { OR: [
    { subcategory: 'Astronomy' },
    { id: { in: ['original-4', 'original-13', 'original-16'] } },
  ] },
  'Number Sequences': { category: 'Mathematics' },
  'Random Knowledge': {},
};
