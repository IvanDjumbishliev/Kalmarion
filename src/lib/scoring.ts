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
  return text.toLowerCase().replaceAll('♀', 'female').replaceAll('♂', 'male')
    .replace(/[−﹣－]/gu, '-').replace(/[⁄／]/gu, '/').normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/\s+/gu, '');
}

export type MatchOutcome<T> =
  | { type: 'exact' | 'alias'; answer: T }
  | { type: 'spelling_hint' | 'ambiguous' | 'rejected' };

export function matchAnswer<T extends { normalized: string; canonical?: string; aliases: { normalized: string }[] }>(
  submission: string, answers: T[],
) : MatchOutcome<T> {
  const name = normalize(submission);
  if (!name) return { type: 'rejected' };

  const precise = normalizeAnswer(submission);
  // Dots in letter abbreviations (e.g. U.K.) remain compatible with stored aliases;
  // symbols, fractions, and all numeric forms must match a canonical spelling exactly.
  const protectedInput = /[+#/]/u.test(submission) || /\d/u.test(submission) || /(^|\s)-/u.test(submission);
  const exactCanonical = answers.filter((answer) => answer.canonical && normalizeAnswer(answer.canonical) === precise);
  if (exactCanonical.length === 1) return { type: 'exact', answer: exactCanonical[0] };
  if (exactCanonical.length > 1) return { type: 'ambiguous' };

  // Legacy normalized values intentionally remain usable for ordinary words/abbreviations.
  if (!protectedInput) {
    const exact = answers.filter((answer) => answer.normalized === name);
    if (exact.length === 1) return { type: 'exact', answer: exact[0] };
    if (exact.length > 1) return { type: 'ambiguous' };
    const aliases = answers.filter(({ aliases }) => aliases.some((alias) => alias.normalized === name));
    if (aliases.length === 1) return { type: 'alias', answer: aliases[0] };
    if (aliases.length > 1) return { type: 'ambiguous' };
  }

  // Fuzzy matching is only a hint. Never attempt it for numeric or punctuation-sensitive input.
  if (protectedInput || name.length < 5) return { type: 'rejected' };
  const typoMatches = answers.filter((answer) => [answer.normalized, ...answer.aliases.map((alias) => alias.normalized)]
    .some((candidate) => {
      if (!/^[\p{L}]+$/u.test(candidate)) return false;
      return name.length === 5 && candidate.length === 5
        ? oneTypoApart(name, candidate) && [...name].some((letter, index) => letter !== candidate[index] &&
          name[index] === candidate[index + 1] && name[index + 1] === candidate[index])
        : name.length >= 6 && candidate.length >= 6 && oneTypoApart(name, candidate);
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
