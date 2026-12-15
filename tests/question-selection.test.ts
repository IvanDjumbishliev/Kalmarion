import { expect, it } from 'vitest';
import { GENERAL_GAMEPLAY_OPTIONS, selectQuestions, type Candidate } from '../src/lib/question-selection';

const candidates = Array.from({ length: 28 }, (_, i) => ({
  id: String(i), questionId: String(i), category: String(i % 7), subcategory: String(i % 7),
}));

it('prioritizes unseen questions and distributes available categories across the dive', () => {
  const first = selectQuestions(candidates, new Map(), 7, () => 0);
  expect(new Set(first.map(({ category }) => category)).size).toBe(7);
  const second = selectQuestions(candidates, new Map(first.map(({ questionId }) => [questionId, 1000])), 7, () => 0);
  expect(second).toHaveLength(7);
  expect(second.some((item) => first.includes(item))).toBe(false);
});

it('avoids repeating a prompt family across consecutive games when alternatives exist', () => {
  const pool = [
    { id: 'pokemon2', questionId: 'pokemon2', category: 'Games', subcategory: 'Pokémon', prompt: 'Name a Pokémon introduced in Generation II.' },
    { id: 'pokemon3', questionId: 'pokemon3', category: 'Games', subcategory: 'Pokémon', prompt: 'Name a Pokémon introduced in Generation III.' },
    { id: 'olympics', questionId: 'olympics', category: 'Sports', subcategory: 'Olympics', prompt: 'Name a city that hosted the Summer Olympics.' },
  ];
  const next = selectQuestions(pool, new Map([['pokemon2', 1000]]), 1, () => 0);
  expect(next[0].questionId).toBe('olympics');
});

it('allows older families back into rotation after recent exposure has passed', () => {
  const pool = [
    { id: 'pokemon2', questionId: 'pokemon2', category: 'Games', subcategory: 'Pokémon', prompt: 'Name a Pokémon introduced in Generation II.' },
    { id: 'pokemon3', questionId: 'pokemon3', category: 'Games', subcategory: 'Pokémon', prompt: 'Name a Pokémon introduced in Generation III.' },
    { id: 'olympics', questionId: 'olympics', category: 'Sports', subcategory: 'Olympics', prompt: 'Name a city that hosted the Summer Olympics.' },
  ];
  const exposure = new Map<string, number>([['pokemon2', 1]]);
  for (let index = 0; index < 28; index++) exposure.set(`other-${index}`, index + 10);
  const next = selectQuestions(pool, exposure, 1, () => 0);
  expect(next[0].questionId).toBe('pokemon3');
});

it('balances family, subcategory, and category while favoring accessible pools', () => {
  const pool = [
    { id: 'special1', questionId: 'special1', category: 'Games', subcategory: 'Pokémon', prompt: 'Name a Pokémon introduced in Generation II.', difficulty: 'hard', answerPoolSize: 8 },
    { id: 'special2', questionId: 'special2', category: 'Games', subcategory: 'Pokémon', prompt: 'Name a Pokémon introduced in Generation III.', difficulty: 'hard', answerPoolSize: 9 },
    { id: 'accessible', questionId: 'accessible', category: 'Geography', subcategory: 'Countries', prompt: 'Name a country in Europe.', difficulty: 'easy', answerPoolSize: 45 },
    { id: 'alt', questionId: 'alt', category: 'Science', subcategory: 'Elements', prompt: 'Name a chemical element.', difficulty: 'mixed', answerPoolSize: 60 },
  ];
  const selected = selectQuestions(pool, new Map(), 3, () => 0);
  expect(selected.map(({ questionId }) => questionId)).toEqual(['accessible', 'alt', 'special2']);
  expect(new Set(selected.map(({ category }) => category)).size).toBe(3);
  expect(new Set(selected.map(({ prompt }) => prompt?.replace(/Generation (II|III)/, 'Generation X'))).size).toBe(3);
});

it('falls back to the least recently seen questions when every prompt was encountered', () => {
  const allSeen = new Map(candidates.map(({ questionId }, index) => [questionId, index + 1]));
  const next = selectQuestions([...candidates, candidates[0]], allSeen, 7, () => 0);
  expect(new Set(next.map(({ questionId }) => questionId)).size).toBe(7);
  expect(next.map(({ id }) => Number(id))).toEqual([0, 1, 2, 3, 4, 5, 6]);
});

it('returns the limited pool without duplicating questions when alternatives are exhausted', () => {
  const next = selectQuestions(candidates.slice(0, 2), new Map(), 7, () => 0);
  expect(next).toHaveLength(2);
  expect(new Set(next.map(({ questionId }) => questionId)).size).toBe(2);
});

it('keeps selection deterministic when its tie-breaker is deterministic', () => {
  const first = selectQuestions(candidates, new Map(), 7, () => 0);
  const second = selectQuestions(candidates, new Map(), 7, () => 0);
  expect(second.map(({ questionId }) => questionId)).toEqual(first.map(({ questionId }) => questionId));
});

it('targets 5 broad and 2 moderate questions and excludes specialists from general gameplay', () => {
  const pool: Candidate[] = [
    ...Array.from({ length: 6 }, (_, i) => ({
      id: `b${i}`, questionId: `b${i}`, category: `CatB${i}`, subcategory: `SubB${i}`,
      accessibility: 'broad' as const, answerPoolSize: 30,
    })),
    ...Array.from({ length: 4 }, (_, i) => ({
      id: `m${i}`, questionId: `m${i}`, category: `CatM${i}`, subcategory: `SubM${i}`,
      accessibility: 'moderate' as const, answerPoolSize: 25,
    })),
    ...Array.from({ length: 4 }, (_, i) => ({
      id: `s${i}`, questionId: `s${i}`, category: `CatS${i}`, subcategory: `SubS${i}`,
      accessibility: 'specialist' as const, answerPoolSize: 40,
    })),
  ];
  const picked = selectQuestions(pool, new Map(), 7, () => 0, GENERAL_GAMEPLAY_OPTIONS);
  expect(picked.filter((item) => item.accessibility === 'broad')).toHaveLength(5);
  expect(picked.filter((item) => item.accessibility === 'moderate')).toHaveLength(2);
  expect(picked.filter((item) => item.accessibility === 'specialist')).toHaveLength(0);
});

it('falls back to the remaining broad and moderate pool without admitting specialists', () => {
  const pool: Candidate[] = [
    ...Array.from({ length: 2 }, (_, i) => ({
      id: `b${i}`, questionId: `b${i}`, category: `CatB${i}`, subcategory: `SubB${i}`,
      accessibility: 'broad' as const, answerPoolSize: 30,
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      id: `m${i}`, questionId: `m${i}`, category: `CatM${i}`, subcategory: `SubM${i}`,
      accessibility: 'moderate' as const, answerPoolSize: 25,
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      id: `s${i}`, questionId: `s${i}`, category: `CatS${i}`, subcategory: `SubS${i}`,
      accessibility: 'specialist' as const, answerPoolSize: 40,
    })),
  ];
  const picked = selectQuestions(pool, new Map(), 7, () => 0, GENERAL_GAMEPLAY_OPTIONS);
  expect(picked).toHaveLength(7);
  expect(picked.filter((item) => item.accessibility === 'broad')).toHaveLength(2);
  expect(picked.filter((item) => item.accessibility === 'moderate')).toHaveLength(5);
  expect(picked.filter((item) => item.accessibility === 'specialist')).toHaveLength(0);
});
