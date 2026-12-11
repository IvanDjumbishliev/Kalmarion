import { describe, expect, it } from 'vitest';
import { buildRarityReview, prepareRarityRevision } from '../src/lib/admin-rarity';

describe('admin rarity review', () => {
  it('counts only each player’s first mapped valid answer across repeated practice', () => {
    const review = buildRarityReview([
      { canonical: 'France', points: 10, aliases: [{ precise: 'French Republic' }] },
      { canonical: 'Albania', points: 100, aliases: [] },
    ], [
      { playerId: 'p1', canonical: 'Albania', submittedAt: '2026-01-02T00:00:00Z' },
      { playerId: 'p1', canonical: 'France', submittedAt: '2026-01-01T00:00:00Z' },
      { playerId: 'p2', canonical: 'French Republic', submittedAt: '2026-01-03T00:00:00Z' },
      { playerId: 'p3', canonical: 'Albania', submittedAt: '2026-01-04T00:00:00Z' },
      { playerId: 'p4', canonical: 'Historical answer no longer mapped', submittedAt: '2026-01-05T00:00:00Z' },
      { playerId: 'p4', canonical: 'France', submittedAt: '2026-01-06T00:00:00Z' },
    ], 2);

    expect(review.sampleSize).toBe(3);
    expect(review.unmappedSampleSize).toBe(1);
    expect(review.answers.map(({ validSubmissions }) => validSubmissions)).toEqual([2, 1]);
    expect(review.answers[0].observedFrequency).toBeCloseTo(2 / 3);
    expect(review.answers.every(({ potentialDisagreement }) => potentialDisagreement === null)).toBe(true);
  });

  it('shows legacy scoring tiers with their current point values before a v2 publish', () => {
    const review = buildRarityReview([
      { canonical: 'Surface answer', points: 15, aliases: [] },
      { canonical: 'Legacy drift', points: 35, aliases: [] },
    ], [], 1);

    expect(review.answers.map(({ tier, points }) => [tier, points])).toEqual([
      ['Surface', 10], ['Drift', 30],
    ]);
  });

  it('flags only sufficiently sampled, nonzero observations that conflict with extreme curated tiers', () => {
    const answers = [
      { canonical: 'Common', points: 10, aliases: [] },
      { canonical: 'Rare surface', points: 10, aliases: [] },
      { canonical: 'Deep cut', points: 100, aliases: [] },
      { canonical: 'Unseen', points: 85, aliases: [] },
    ];
    const observations = [
      ...Array.from({ length: 59 }, (_, index) => ({
        playerId: `p${index}`, canonical: index === 0 ? 'Rare surface' : 'Common',
        submittedAt: new Date(index),
      })),
      ...Array.from({ length: 15 }, (_, index) => ({
        playerId: `deep${index}`, canonical: 'Deep cut', submittedAt: new Date(100 + index),
      })),
    ];
    const review = buildRarityReview(answers, observations, 2);

    expect(review.sampleSize).toBe(74);
    expect(review.answers[1].potentialDisagreement).toContain('low-scoring');
    expect(review.answers[2].potentialDisagreement).toContain('high-scoring');
    expect(review.answers[3].validSubmissions).toBe(0);
    expect(review.answers[3].observedFrequency).toBe(0);
    expect(review.answers[3].potentialDisagreement).toBeNull();
    expect(buildRarityReview(answers, observations.slice(0, 29), 2).answers.every(({ potentialDisagreement }) => !potentialDisagreement)).toBe(true);
  });

  it('prepares a complete new assignment without changing answer identities or aliases', () => {
    const oldAnswers = [
      { canonical: 'Surface answer', normalized: 'surfaceanswer', points: 10, fact: null, aliases: [{ normalized: 'alias', precise: 'Alias' }] },
      { canonical: 'Deep cut', normalized: 'deepcut', points: 100, fact: 'A fact', aliases: [] },
    ];
    const revised = prepareRarityRevision(oldAnswers, [
      { canonical: 'Surface answer', points: 30 }, { canonical: 'Deep cut', points: 100 },
    ]);

    expect(revised[0]).toMatchObject({ canonical: 'Surface answer', normalized: 'surfaceanswer', points: 30, aliases: oldAnswers[0].aliases });
    expect(oldAnswers[0].points).toBe(10);
    expect(() => prepareRarityRevision(oldAnswers, [
      { canonical: 'Surface answer', points: 100 }, { canonical: 'Deep cut', points: 100 },
    ])).toThrow(/exactly one Uncharted/);
    expect(() => prepareRarityRevision(oldAnswers, [
      { canonical: 'Surface answer', points: 30 },
    ])).toThrow(/exactly one rarity/);
  });
});
