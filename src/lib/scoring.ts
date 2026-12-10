export const TIERS = {
  0: { name: 'Incorrect', symbol: '⬛', color: '#f27480' },
  10: { name: 'Surface', symbol: '⬜', color: '#b5c9c7' },
  15: { name: 'Overthought', symbol: '🟧', color: '#ffb28e' },
  30: { name: 'Drift', symbol: '🟦', color: '#65d9ff' },
  60: { name: 'Twilight', symbol: '🟩', color: '#45e6af' },
  85: { name: 'Abyssal', symbol: '🟪', color: '#ac87ff' },
  100: { name: 'Uncharted', symbol: '🟨', color: '#ffd66b' },
} as const;

export type CurrentPoints = keyof typeof TIERS;
export type Points = CurrentPoints | 35;
export const SCORING_VERSION = 2;

export function rarityFor(points: Points, version = SCORING_VERSION) {
  if (points === 35) return TIERS[30];
  if (version === 1 && points === 15) return TIERS[10];
  return TIERS[points];
}
export const ROUND_COUNT = 7;
export const ROUND_DURATION = 25_000;
export const ZONES = [
  'Sunlit Waters', 'Blue Expanse', 'Twilight Waters', 'Midnight Sea',
  'Abyssal Plains', 'Hadal Trench', 'Forgotten Deep', 'Uncharted Realm',
];

export function normalize(text: string) {
  return text.toLowerCase().replaceAll('♀', 'female').replaceAll('♂', 'male').normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export function matchAnswer<T extends { normalized: string; aliases: { normalized: string }[] }>(
  submission: string, answers: T[],
) {
  const name = normalize(submission);
  if (!name) return undefined;
  const exact = answers.find((answer) => answer.normalized === name);
  if (exact) return exact;
  const matches = answers.filter(({ aliases }) => aliases.some((alias) => alias.normalized === name));
  return matches.length === 1 ? matches[0] : undefined;
}

export function zoneIndex(score: number) {
  return Math.max(0, Math.min(7, Math.floor(score / 100)));
}

export function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function challengeNumber(day: string) {
  return Math.floor((Date.parse(day) - Date.parse('2026-01-01')) / 86_400_000) + 1;
}
