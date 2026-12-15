import { classifyAccessibility, type Accessibility } from './accessibility';

export type Candidate = {
  id: string;
  questionId: string;
  category: string;
  subcategory: string;
  /** Shared prompt template, independent of dates, generations, and other numbers. */
  family?: string;
  prompt?: string;
  difficulty?: 'easy' | 'mixed' | 'hard' | string;
  accessibility?: Accessibility | string | null;
  answerPoolSize?: number;
};

export type AccessibilityQuota = {
  broad: number;
  moderate: number;
  specialist: number;
};

export type SelectionOptions = {
  /** Target accessibility mix for general gameplay (Daily Descent & Endless Ocean). */
  accessibilityQuota?: AccessibilityQuota;
  /** Preferred minimum accepted-answer pool size when choosing among eligible pools. */
  preferredMinPoolSize?: number;
  /** Accessibility levels that must never enter this selection pool. */
  excludeAccessibility?: Accessibility[];
};

export const GENERAL_GAMEPLAY_OPTIONS: SelectionOptions = {
  accessibilityQuota: { broad: 5, moderate: 2, specialist: 0 },
  preferredMinPoolSize: 20,
  excludeAccessibility: ['specialist'],
};

export function familyOf(item: Candidate) {
  if (item.family?.trim()) return item.family.trim().toLocaleLowerCase();
  if (item.prompt?.trim()) {
    return item.prompt.toLocaleLowerCase()
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\b(generation|gen)\s+(?:[ivxlcdm]+|\d+)\b/g, '$1 <variant>')
      .replace(/\b(?:18|19|20|21)\d{2}s?\b/g, '<date>')
      .replace(/\b\d+(?:st|nd|rd|th)?\b/g, '<number>')
      .replace(/\bletter\s+[a-z]\b/g, 'letter <letter>')
      .replace(/\bshares a land border with .+/g, 'shares a land border with <entity>')
      .replace(/\blisted in the .+ subregion\b/g, 'listed in <region> subregion')
      .replace(/\bmammal order .+/g, 'mammal order <order>')
      .replace(/\bolympic gold in .+/g, 'olympic gold in <event>')
      .replace(/\bcan have .+ as a regular ability\b/g, 'pokemon regular ability')
      .replace(/\bhas .+ typing in its default form\b/g, 'pokemon default typing')
      .replace(/\bcountries reference records for .+/g, 'country language records')
      .replace(/\bmoon of [a-z]+ discovered\b/g, 'moon of <planet> discovered')
      .replace(/\bwon the oscar for .+ at a ceremony\b/g, 'oscar winner <category>')
      .replace(/\bwon the .+ grammy\b/g, 'grammy winner <category>')
      .replace(/\bawarded the .+ prize in the nobel listings\b/g, 'nobel laureate <prize>')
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

function buildTargetSlots(count: number, quota: AccessibilityQuota): Accessibility[] {
  const base: Accessibility[] = [
    ...Array.from({ length: quota.broad }, () => 'broad' as const),
    ...Array.from({ length: quota.moderate }, () => 'moderate' as const),
    ...Array.from({ length: quota.specialist }, () => 'specialist' as const),
  ];
  if (!base.length) return Array.from({ length: count }, () => 'broad');
  const slots: Accessibility[] = [];
  for (let index = 0; index < count; index++) {
    slots.push(index < base.length ? base[index] : 'broad');
  }
  return slots;
}

function accessibilityDistance(actual: Accessibility, desired: Accessibility) {
  if (actual === desired) return 0;
  if (desired === 'broad') return actual === 'moderate' ? 1 : 2;
  if (desired === 'moderate') return actual === 'broad' ? 1 : 2;
  return actual === 'moderate' ? 1 : 2;
}

/**
 * Greedy diversity selection. Exposure values are last-seen timestamps (or
 * monotonically increasing counters in callers/tests); they are never player
 * answer frequencies.
 */
export function selectQuestions<T extends Candidate>(
  candidates: T[],
  exposure: ReadonlyMap<string, number>,
  count: number,
  random: () => number,
  options?: SelectionOptions,
) {
  const unique = [...new Map(candidates.map((item) => [item.questionId, item])).values()];
  const exposureByFamily = new Map<string, number>();
  for (const item of unique) {
    const seen = exposure.get(item.questionId) ?? 0;
    const family = familyOf(item);
    if (seen > (exposureByFamily.get(family) ?? 0)) {
      exposureByFamily.set(family, seen);
    }
  }
  const recentCutoff = [...exposure.values()].sort((a, b) => b - a).slice(0, 28).at(-1) ?? Infinity;
  const available = unique.map((item) => ({
    item,
    family: familyOf(item),
    accessibility: classifyAccessibility({
      id: item.questionId,
      category: item.category,
      subcategory: item.subcategory,
      prompt: item.prompt,
      difficulty: item.difficulty,
      accessibility: item.accessibility,
    }),
    seen: exposure.get(item.questionId) ?? 0,
    familySeen: exposureByFamily.get(familyOf(item)) ?? 0,
    tie: random(),
  })).filter((entry) => !options?.excludeAccessibility?.includes(entry.accessibility));
  const selected: T[] = [];
  const categoryUse = new Map<string, number>();
  const subcategoryUse = new Map<string, number>();
  const familyUse = new Map<string, number>();
  const difficultyRank = (difficulty = 'mixed') => difficulty === 'easy' ? 0 : difficulty === 'hard' ? 2 : 1;
  const quota = options?.accessibilityQuota;
  const slots = quota ? buildTargetSlots(count, quota) : null;
  const preferredMinPool = options?.preferredMinPoolSize ?? 0;
  const tierPoolThreshold = new Map<Accessibility, number>();
  if (quota && preferredMinPool > 0) {
    for (const tier of ['broad', 'moderate', 'specialist'] as const) {
      const familiesMeeting = (minSize: number) => new Set(
        available
          .filter((entry) => entry.accessibility === tier && (entry.item.answerPoolSize ?? 0) >= minSize)
          .map((entry) => entry.family),
      ).size;
      if (familiesMeeting(preferredMinPool) >= 12) tierPoolThreshold.set(tier, preferredMinPool);
      else if (familiesMeeting(Math.ceil(preferredMinPool / 2)) >= 12) tierPoolThreshold.set(tier, Math.ceil(preferredMinPool / 2));
      else tierPoolThreshold.set(tier, 0);
    }
  }
  let specialistSelected = 0;

  for (let index = 0; index < count && available.length; index++) {
    const desired = slots?.[index];
    const rank = ({ item, family, accessibility, seen, familySeen }: typeof available[number]) => {
      const familyCount = familyUse.get(family) ?? 0;
      const subcategoryCount = subcategoryUse.get(item.subcategory) ?? 0;
      const categoryCount = categoryUse.get(item.category) ?? 0;
      if (desired && quota) {
        const specialistOverflow = Number(accessibility === 'specialist' && specialistSelected >= quota.specialist);
        const minPool = tierPoolThreshold.get(accessibility) ?? 0;
        const belowPreferredPool = minPool > 0 && item.answerPoolSize !== undefined
          ? Number(item.answerPoolSize < minPool)
          : 0;
        return [
          accessibilityDistance(accessibility, desired),
          specialistOverflow,
          familyCount,
          Number(familySeen >= recentCutoff),
          Number(seen > 0),
          belowPreferredPool,
          categoryCount,
          subcategoryCount,
          Math.max(seen, familySeen >= recentCutoff ? familySeen : 0),
        ];
      }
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
    const [picked] = available.splice(0, 1);
    selected.push(picked.item);
    if (picked.accessibility === 'specialist') specialistSelected++;
    familyUse.set(picked.family, 1 + (familyUse.get(picked.family) ?? 0));
    subcategoryUse.set(picked.item.subcategory, 1 + (subcategoryUse.get(picked.item.subcategory) ?? 0));
    categoryUse.set(picked.item.category, 1 + (categoryUse.get(picked.item.category) ?? 0));
  }
  return selected;
}
