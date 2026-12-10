import { expect, it } from 'vitest';
import { selectQuestions } from '../src/lib/question-selection';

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

it('falls back to the least recently seen questions when every prompt was encountered', () => {
  const allSeen = new Map(candidates.map(({ questionId }, index) => [questionId, index + 1]));
  const next = selectQuestions([...candidates, candidates[0]], allSeen, 7, () => 0);
  expect(new Set(next.map(({ questionId }) => questionId)).size).toBe(7);
  expect(next.map(({ id }) => Number(id))).toEqual([0, 1, 2, 3, 4, 5, 6]);
});
