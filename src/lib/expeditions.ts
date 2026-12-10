import type { Prisma } from '@prisma/client';

export const expeditions: Record<string, Prisma.QuestionWhereInput> = {
  'Around the World': { category: 'Geography' },
  'Ancient Civilizations': { subcategory: 'Ancient civilizations' },
  'Animal Kingdom': { category: 'Animals' },
  'Scientific Frontier': { category: 'Science' },
  'Movie Universe': { category: 'Movies' },
  'Gaming Legends': { category: 'Games' },
  'Sporting History': { category: 'Sports' },
  'Cosmic Depths': { OR: [
    { category: 'Astronomy' }, { subcategory: 'Astronomy' },
    { id: { in: ['original-4', 'original-13', 'original-16'] } },
  ] },
  'Language Lab': { category: 'Languages' },
  'Musical Odyssey': { category: 'Music' },
  'Flags and Borders': { OR: [{ subcategory: 'Land borders' }, { subcategory: 'Flag design' }] },
  'Random Knowledge': {},
  'Number Sequences': { category: 'Mathematics' },
};
