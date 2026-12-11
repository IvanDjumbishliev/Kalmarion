import { describe, expect, it } from 'vitest';
import { matchAnswer, normalize, ROUND_COUNT, TIERS, rarityFor, challengeNumber, zoneIndex } from '../src/lib/scoring';
import { unlockedCharacter } from '../src/lib/characters';
import { parseQuestionCsv } from '../src/lib/csv';

describe('answer matching', () => {
  const answers = [
    { normalized: 'unitedkingdom', aliases: [{ normalized: 'uk' }] },
    { normalized: 'saopaulo', aliases: [] },
  ];
  it('normalizes accents, punctuation, casing and whitespace', () => {
    expect(normalize('  São   Paulo!  ')).toBe('saopaulo');
    expect(matchAnswer('U.K.', answers)).toEqual(answers[0]);
    expect(matchAnswer('são paulo', answers)).toEqual(answers[1]);
  });
  it('rejects unmatched and ambiguous alternatives', () => {
    expect(matchAnswer('Universal Kingdom', answers)).toBeUndefined();
    expect(matchAnswer('???', answers)).toBeUndefined();
    expect(matchAnswer('UK', [...answers, { normalized: 'unknown', aliases: [{ normalized: 'uk' }] }])).toBeUndefined();
    expect(matchAnswer('UK', [...answers, { normalized: 'uk', aliases: [{ normalized: 'uk' }] }])?.normalized).toBe('uk');
  });
  it('accepts one conservative typo in a long canonical name or alias', () => {
    for (const typo of ['saopualo', 'saopauloo', 'saopaul', 'saopau1o']) {
      expect(matchAnswer(typo, answers)).toBe(answers[1]);
    }
    const withAlias = [{ normalized: 'unitedkingdom', aliases: [{ normalized: 'greatbritain' }] }];
    expect(matchAnswer('greatbritai', withAlias)).toBe(withAlias[0]);
  });
  it('rejects multiple typos, short-name fuzziness, and ambiguous near matches', () => {
    expect(matchAnswer('saopau1x', answers)).toBeUndefined();
    expect(matchAnswer('ul', answers)).toBeUndefined();
    const ambiguous = [
      { normalized: 'planet', aliases: [] },
      { normalized: 'planer', aliases: [] },
    ];
    expect(matchAnswer('planel', ambiguous)).toBeUndefined();
  });
});

it('preserves the six rarity scores and the 700-point ceiling', () => {
  expect(Object.keys(TIERS).map(Number)).toEqual([0, 10, 15, 30, 60, 85, 100]);
  expect(ROUND_COUNT * 100).toBe(700);
  expect([0, 99, 100, 599, 600, 699, 700].map(zoneIndex)).toEqual([0, 0, 1, 5, 6, 6, 7]);
});

it('unlocks characters at their streak thresholds', () => {
  expect(unlockedCharacter('Inkwisp', 13).name).toBe('Pip');
  expect(unlockedCharacter('Inkwisp', 14).name).toBe('Inkwisp');
  expect(unlockedCharacter('Abysswyrm', 149).name).toBe('Pip');
});

it('numbers UTC challenges consecutively', () => {
  expect(challengeNumber('2026-01-01')).toBe(1);
  expect(challengeNumber('2026-01-02')).toBe(2);
});

it('imports quoted CSV fields with embedded commas', () => {
  const csv = 'id,prompt,category,subcategory,difficulty,sources,published,answers\r\n' +
    'test,"What, exactly?",Science,Space,mixed,"[""https://example.com""]",true,[]\r\n';
  expect(parseQuestionCsv(csv)).toEqual([{
    id: 'test', prompt: 'What, exactly?', category: 'Science', subcategory: 'Space', difficulty: 'mixed',
    sources: ['https://example.com'], published: true, answers: [],
  }]);
});

it('unlocks all divers exactly at their published streak boundaries', async () => {
  const { CHARACTERS, streakLengths } = await import('../src/lib/characters');
  for (const character of CHARACTERS.slice(1)) {
    expect(unlockedCharacter(character.name, character.days - 1).name).toBe('Pip');
    expect(unlockedCharacter(character.name, character.days).name).toBe(character.name);
  }
  expect(streakLengths(['2026-01-03', '2026-01-01', '2026-01-02', '2026-01-02'], '2026-01-05'))
    .toEqual({ longest: 3, streak: 0 });
});

it('retains the original tier for historical award snapshots', () => {
  expect(rarityFor(15, 1).name).toBe('Surface');
  expect(rarityFor(15, 2).name).toBe('Overthought');
  expect(rarityFor(35, 1).name).toBe('Drift');
});
