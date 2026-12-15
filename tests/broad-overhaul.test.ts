import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import broadOverhaul from '../scripts/catalog/broad-overhaul.json';
import { expandedCatalog, type CatalogQuestion } from '../scripts/catalog';
import { starterCatalog } from '../scripts/catalog/starter';
import { validateCatalog } from '../scripts/catalog/validate';
import { classifyAccessibility } from '../src/lib/accessibility';
import { familyOf, GENERAL_GAMEPLAY_OPTIONS, selectQuestions, type Candidate } from '../src/lib/question-selection';
import { matchAnswer, normalize, normalizeAnswer } from '../src/lib/scoring';

const fullCatalog = [...starterCatalog, ...expandedCatalog];

describe('question philosophy overhaul', () => {
  it('keeps the existing 50 sourced, unique question pools validated and editorially classified', () => {
    const questions = broadOverhaul as CatalogQuestion[];
    expect(questions).toHaveLength(50);
    expect(new Set(questions.map(({ id }) => id)).size).toBe(50);
    expect(validateCatalog(fullCatalog)).toEqual([]);

    let poolsAtLeast20 = 0;
    for (const question of questions) {
      expect(['broad', 'moderate', 'specialist']).toContain(question.accessibility);
      expect(classifyAccessibility(question), question.id).toBe(question.accessibility);
      expect(question.sources.every((source) => source.startsWith('https://')), question.id).toBe(true);
      expect(question.answers.filter(({ points }) => points === 100), question.id).toHaveLength(1);
      if (question.answers.length >= 20) poolsAtLeast20++;
      const normalizedCanonicals = new Set(question.answers.map(({ canonical }) => normalize(canonical)));
      expect(normalizedCanonicals.size, question.id).toBe(question.answers.length);
    }
    expect(poolsAtLeast20).toBeGreaterThanOrEqual(45);
  });

  it('matches punctuation-sensitive programming languages unambiguously', () => {
    const prog = (broadOverhaul as CatalogQuestion[]).find(({ id }) => id === 'broad-programming-language')!;
    const answers = prog.answers.map((answer) => ({
      canonical: answer.canonical,
      normalized: normalize(answer.canonical),
      aliases: answer.aliases.map((alias) => ({ normalized: normalize(alias), precise: normalizeAnswer(alias) })),
    }));
    expect(matchAnswer('C', answers)).toMatchObject({ type: 'exact', answer: { canonical: 'C' } });
    expect(matchAnswer('C++', answers)).toMatchObject({ type: 'alias', answer: { canonical: 'C Plus Plus' } });
    expect(matchAnswer('C#', answers)).toMatchObject({ type: 'alias', answer: { canonical: 'C Sharp' } });
    expect(matchAnswer('F#', answers)).toMatchObject({ type: 'alias', answer: { canonical: 'F Sharp' } });
  });

  it('classifies existing question families into broad, moderate, and specialist independently of pool size', () => {
    const byId = new Map(fullCatalog.map((question) => [question.id, question]));
    expect(classifyAccessibility(byId.get('broad-landlocked-country')!)).toBe('broad');
    expect(classifyAccessibility(byId.get('dex-gen-1')!)).toBe('specialist');
    expect(classifyAccessibility(byId.get('border-deu')!)).toBe('moderate');
    expect(classifyAccessibility(byId.get('mammal-perissodactyla')!)).toBe('specialist');
    expect(classifyAccessibility(byId.get('nobel-physics-1900')!)).toBe('specialist');
    expect(classifyAccessibility(byId.get('dex-ability-sturdy')!)).toBe('specialist');
  });

  it('overrides stale broad metadata for niche franchise and academic families', () => {
    expect(classifyAccessibility({
      id: 'broad-mcu-film', category: 'Entertainment', subcategory: 'Films', accessibility: 'broad',
    })).toBe('specialist');
    expect(classifyAccessibility({
      id: 'broad-human-bone', category: 'Science', subcategory: 'Anatomy', accessibility: 'broad',
    })).toBe('specialist');
    expect(classifyAccessibility({
      id: 'broad-us-state-capital', category: 'Geography', subcategory: 'United States', accessibility: 'broad',
    })).toBe('broad');
  });

  it('satisfies 5 broad / 2 moderate / 0 specialist across 100 Endless Ocean and 100 Daily Descent simulations', () => {
    const bank: Candidate[] = fullCatalog.map((question) => ({
      id: question.id,
      questionId: question.id,
      category: question.category,
      subcategory: question.subcategory,
      prompt: question.prompt,
      difficulty: question.difficulty,
      accessibility: classifyAccessibility(question),
      answerPoolSize: question.answers.length,
    }));

    let seed = 42;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    const exposure = new Map<string, number>();
    const endlessPools: number[] = [];

    for (let session = 1; session <= 100; session++) {
      const picked = selectQuestions(bank, exposure, 7, rand, GENERAL_GAMEPLAY_OPTIONS);
      expect(picked).toHaveLength(7);
      const counts = { broad: 0, moderate: 0, specialist: 0 };
      for (const item of picked) {
        counts[classifyAccessibility(item)]++;
        endlessPools.push(item.answerPoolSize ?? 0);
        exposure.set(item.questionId, session);
      }
      expect(counts).toEqual({ broad: 5, moderate: 2, specialist: 0 });
      expect(new Set(picked.map((item) => familyOf(item))).size).toBe(7);
      expect(new Set(picked.map(({ category }) => category)).size).toBeGreaterThanOrEqual(3);
    }
    endlessPools.sort((a, b) => a - b);
    expect(endlessPools[Math.floor(endlessPools.length / 2)]).toBeGreaterThanOrEqual(20);

    const dailyPools: number[] = [];
    for (let dayIndex = 0; dayIndex < 100; dayIndex++) {
      const day = new Date(Date.UTC(2027, 0, 1 + dayIndex)).toISOString().slice(0, 10);
      const ranked = [...bank].sort((a, b) =>
        createHash('sha256').update(day + a.questionId).digest('hex')
          .localeCompare(createHash('sha256').update(day + b.questionId).digest('hex')),
      );
      const picked = selectQuestions(ranked, new Map(), 7, () => 0, GENERAL_GAMEPLAY_OPTIONS);
      const counts = { broad: 0, moderate: 0, specialist: 0 };
      for (const item of picked) {
        counts[classifyAccessibility(item)]++;
        dailyPools.push(item.answerPoolSize ?? 0);
      }
      expect(counts).toEqual({ broad: 5, moderate: 2, specialist: 0 });
      expect(new Set(picked.map((item) => familyOf(item))).size).toBe(7);
      expect(new Set(picked.map(({ category }) => category)).size).toBe(7);
    }
    dailyPools.sort((a, b) => a - b);
    expect(dailyPools[Math.floor(dailyPools.length / 2)]).toBeGreaterThanOrEqual(20);
  });
});
