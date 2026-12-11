export type Candidate = {
  id: string;
  questionId: string;
  category: string;
  subcategory: string;
  /** Shared prompt template, independent of dates, generations, and other numbers. */
  family?: string;
  prompt?: string;
  difficulty?: 'easy' | 'mixed' | 'hard' | string;
  answerPoolSize?: number;
};

function familyOf(item: Candidate) {
  if (item.family?.trim()) return item.family.trim().toLocaleLowerCase();
  if (item.prompt?.trim()) {
    return item.prompt.toLocaleLowerCase()
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\b(generation|gen)\s+(?:[ivxlcdm]+|\d+)\b/g, '$1 <variant>')
      .replace(/\b(?:18|19|20|21)\d{2}s?\b/g, '<date>')
      .replace(/\b\d+(?:st|nd|rd|th)?\b/g, '<number>')
      .replace(/\s+/g, ' ').trim();
  }
  return item.subcategory.trim().toLocaleLowerCase();
}

function compareRank(a: number[], b: number[]) {
  for (let index = 0; index < a.length; index++) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

/**
 * Greedy diversity selection. Exposure values are last-seen timestamps (or
 * monotonically increasing counters in callers/tests); they are never player
 * answer frequencies.
 */
export function selectQuestions<T extends Candidate>(
  candidates: T[], exposure: ReadonlyMap<string, number>, count: number, random: () => number,
) {
  const unique = [...new Map(candidates.map((item) => [item.questionId, item])).values()];
  const exposureByFamily = new Map<string, number>();
  for (const item of unique) {
    const seen = exposure.get(item.questionId) ?? 0;
    if (seen > (exposureByFamily.get(familyOf(item)) ?? 0)) {
      exposureByFamily.set(familyOf(item), seen);
    }
  }
  const recentCutoff = [...exposure.values()].sort((a, b) => b - a).slice(0, 28).at(-1) ?? Infinity;
  const available = unique.map((item) => ({
    item,
    seen: exposure.get(item.questionId) ?? 0,
    familySeen: exposureByFamily.get(familyOf(item)) ?? 0,
    tie: random(),
  }));
  const selected: T[] = [];
  const categoryUse = new Map<string, number>();
  const subcategoryUse = new Map<string, number>();
  const familyUse = new Map<string, number>();
  const difficultyRank = (difficulty = 'mixed') => difficulty === 'easy' ? 0 : difficulty === 'hard' ? 2 : 1;

  for (let index = 0; index < count && available.length; index++) {
    const rank = ({ item, seen, familySeen }: typeof available[number]) => {
      const family = familyOf(item);
      const familyCount = familyUse.get(family) ?? 0;
      const subcategoryCount = subcategoryUse.get(item.subcategory) ?? 0;
      const categoryCount = categoryUse.get(item.category) ?? 0;
      return [
        Number(familySeen >= recentCutoff),
        familyCount,
        Number(seen > 0),
        subcategoryCount,
        categoryCount,
        difficultyRank(item.difficulty),
        -(item.answerPoolSize ?? 0),
        Math.max(seen, familySeen >= recentCutoff ? familySeen : 0),
      ];
    };
    available.sort((a, b) => compareRank(rank(a), rank(b)) || a.tie - b.tie);
    const [{ item }] = available.splice(0, 1);
    selected.push(item);
    const family = familyOf(item);
    familyUse.set(family, 1 + (familyUse.get(family) ?? 0));
    subcategoryUse.set(item.subcategory, 1 + (subcategoryUse.get(item.subcategory) ?? 0));
    categoryUse.set(item.category, 1 + (categoryUse.get(item.category) ?? 0));
  }
  return selected;
}
