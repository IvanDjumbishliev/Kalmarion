import { normalizeAnswer, rarityFor, type Points } from './scoring';

export const RARITY_REVIEW_MIN_SAMPLE = 30;

export type RarityReviewAnswer = {
  canonical: string;
  points: number;
  aliases: { precise?: string | null }[];
};

export type RarityObservation = {
  playerId: string;
  canonical: string;
  submittedAt: Date | string;
};

function currentTierPoints(points: number, scoringVersion: number): Points {
  if (scoringVersion === 1 && points === 15) return 10;
  if (scoringVersion === 1 && points === 35) return 30;
  return points as Points;
}

export function buildRarityReview(
  answers: RarityReviewAnswer[],
  observations: RarityObservation[],
  scoringVersion: number,
) {
  const canonicalByName = new Map<string, string | null>();
  for (const answer of answers) {
    for (const name of [answer.canonical, ...answer.aliases.flatMap(({ precise }) => precise ? [precise] : [])]) {
      const key = normalizeAnswer(name);
      if (!key) continue;
      const existing = canonicalByName.get(key);
      if (!canonicalByName.has(key)) canonicalByName.set(key, answer.canonical);
      else if (existing !== answer.canonical) canonicalByName.set(key, null);
    }
  }

  const counts = new Map<string, number>();
  const players = new Set<string>();
  let sampleSize = 0;
  let unmappedSampleSize = 0;
  const ordered = [...observations].sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime());
  for (const observation of ordered) {
    if (players.has(observation.playerId)) continue;
    players.add(observation.playerId);
    const canonical = canonicalByName.get(normalizeAnswer(observation.canonical));
    if (!canonical) { unmappedSampleSize++; continue; }
    sampleSize++;
    counts.set(canonical, (counts.get(canonical) ?? 0) + 1);
  }

  return {
    sampleSize,
    unmappedSampleSize,
    minimumSampleSize: RARITY_REVIEW_MIN_SAMPLE,
    answers: answers.map((answer) => {
      const validSubmissions = counts.get(answer.canonical) ?? 0;
      const observedFrequency = sampleSize > 0 ? validSubmissions / sampleSize : null;
      const points = currentTierPoints(answer.points, scoringVersion);
      let potentialDisagreement: string | null = null;
      if (sampleSize >= RARITY_REVIEW_MIN_SAMPLE && validSubmissions > 0 && observedFrequency !== null) {
        if (points >= 85 && validSubmissions >= 5 && observedFrequency >= 0.2) {
          potentialDisagreement = 'This high-scoring answer appeared in at least 20% of the observed valid answers.';
        } else if (points <= 15 && observedFrequency <= 0.02) {
          potentialDisagreement = 'This low-scoring answer appeared in at most 2% of the observed valid answers.';
        }
      }
      return {
        canonical: answer.canonical,
        points,
        tier: rarityFor(points, 2).name,
        validSubmissions,
        observedFrequency: validSubmissions > 0 ? observedFrequency : sampleSize > 0 ? 0 : null,
        potentialDisagreement,
      };
    }),
  };
}

export function prepareRarityRevision<T extends { canonical: string; points: number }>(
  answers: T[], assignments: { canonical: string; points: Points }[],
) {
  const byCanonical = new Map(assignments.map(({ canonical, points }) => [canonical, points]));
  if (byCanonical.size !== assignments.length || byCanonical.size !== answers.length
    || answers.some(({ canonical }) => !byCanonical.has(canonical))) {
    throw new Error('Provide exactly one rarity for each current answer.');
  }
  if ([...byCanonical.values()].filter((points) => points === 100).length !== 1) {
    throw new Error('A question needs exactly one Uncharted answer.');
  }
  if (answers.every(({ canonical, points }) => byCanonical.get(canonical) === points)) {
    throw new Error('No rarity assignments changed.');
  }
  return answers.map((answer) => ({ ...answer, points: byCanonical.get(answer.canonical)! }));
}
