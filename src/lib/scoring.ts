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

function oneTypoApart(left: string, right: string) {
  if (Math.abs(left.length - right.length) > 1) return false;
  let a = 0;
  let b = 0;
  let edits = 0;
  while (a < left.length && b < right.length) {
    if (left[a] === right[b]) { a++; b++; continue; }
    if (++edits > 1) return false;
    if (left.length === right.length) {
      if (left[a + 1] === right[b] && left[a] === right[b + 1]) { a += 2; b += 2; }
      else { a++; b++; }
    } else if (left.length > right.length) a++;
    else b++;
  }
  return edits + Number(a < left.length || b < right.length) <= 1;
}

// Keep punctuation that can change the meaning of mathematical or technical answers.
export function normalizeAnswer(text: string) {
  return text.toLowerCase().replaceAll('♀', ' female').replaceAll('♂', ' male')
    .replace(/[−﹣－]/gu, '-').replace(/[⁄／]/gu, '/').normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/\s+/gu, ' ').trim();
}

export type MatchOutcome<T> =
  | { type: 'exact' | 'alias'; answer: T }
  | { type: 'spelling_hint' | 'ambiguous' | 'rejected' };

export function matchAnswer<T extends { normalized: string; canonical?: string; aliases: { normalized: string; precise?: string | null }[] }>(
  submission: string, answers: T[],
) : MatchOutcome<T> {
  const name = normalize(submission);
  if (!name) return { type: 'rejected' };

  const precise = normalizeAnswer(submission);
  const legacyInput = /^[\p{L}\p{N}.\s]+$/u.test(submission) &&
    !(/\p{N}/u.test(submission) && /\s/u.test(submission));
  const plainCanonical = (canonical?: string) => !!canonical && /^[\p{L}\s]+$/u.test(canonical);
  const aliasMatches = (alias: { normalized: string; precise?: string | null }) => alias.precise
    ? normalizeAnswer(alias.precise) === precise ||
      (legacyInput && !/\p{N}/u.test(alias.precise) && !/\p{N}/u.test(submission) &&
        normalizeAnswer(alias.precise).replaceAll('.', '') === precise.replaceAll('.', ''))
    : legacyInput && alias.normalized === name;
  const exactCanonical = answers.filter((answer) => answer.canonical && normalizeAnswer(answer.canonical) === precise);
  if (exactCanonical.length === 1) return { type: 'exact', answer: exactCanonical[0] };
  if (exactCanonical.length > 1) return { type: 'ambiguous' };

  // Legacy keys are lossy. Use them only when doing so cannot erase meaningful
  // punctuation or merge separate numeric tokens.
  if (legacyInput) {
    const exact = answers.filter((answer) => plainCanonical(answer.canonical) && answer.normalized === name);
    if (exact.length === 1) return { type: 'exact', answer: exact[0] };
    if (exact.length > 1) return { type: 'ambiguous' };
    const aliases = answers.filter((answer) => plainCanonical(answer.canonical) && answer.aliases.some(aliasMatches));
    if (aliases.length === 1) return { type: 'alias', answer: aliases[0] };
    if (aliases.length > 1) return { type: 'ambiguous' };
  }

  const preciseAliases = answers.filter((answer) => answer.aliases.some(aliasMatches));
  if (preciseAliases.length === 1) return { type: 'alias', answer: preciseAliases[0] };
  if (preciseAliases.length > 1) return { type: 'ambiguous' };

  // Fuzzy matching is only a hint. Never attempt it for numeric or punctuation-sensitive input.
  if (/\p{N}/u.test(submission) || /[^\p{L}\s]/u.test(submission) || name.length < 4) return { type: 'rejected' };
  const typoMatches = answers.filter((answer) => [
    ...(plainCanonical(answer.canonical) ? [normalize(answer.canonical!)] : []),
    ...answer.aliases.filter((alias) => /^[\p{L}\s]+$/u.test(alias.precise ?? alias.normalized))
      .map((alias) => normalize(alias.precise ?? alias.normalized)),
  ]
    .some((candidate) => {
      if (!/^\p{L}+$/u.test(candidate) || candidate.length < 4) return false;
      return oneTypoApart(name, candidate);
    }));
  return typoMatches.length === 1 ? { type: 'spelling_hint' } : typoMatches.length > 1 ? { type: 'ambiguous' } : { type: 'rejected' };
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
