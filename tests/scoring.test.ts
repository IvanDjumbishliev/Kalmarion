import { describe, expect, it } from 'vitest';
import { matchAnswer, normalize, normalizeAnswer, ROUND_COUNT, TIERS, rarityFor, challengeNumber, zoneIndex } from '../src/lib/scoring';
import { unlockedCharacter } from '../src/lib/characters';
import { parseQuestionCsv } from '../src/lib/csv';
import { isKnownEnglishWordOrPhrase } from '../src/lib/english-word-guard';

describe('answer matching', () => {
  const answers = [
    { canonical: 'United Kingdom', normalized: 'unitedkingdom', aliases: [{ normalized: 'uk' }] },
    { canonical: 'São Paulo', normalized: 'saopaulo', aliases: [{ normalized: 'saopaulocity' }] },
  ];
  it('matches accents and capitalization, abbreviations, and exact aliases', () => {
    expect(normalize('  São   Paulo!  ')).toBe('saopaulo');
    expect(matchAnswer('UNITED KINGDOM', answers)).toEqual({ type: 'exact', answer: answers[0] });
    expect(matchAnswer('UK', answers)).toEqual({ type: 'alias', answer: answers[0] });
    expect(matchAnswer('U.K.', answers)).toEqual({ type: 'alias', answer: answers[0] });
    expect(matchAnswer('são paulo', answers)).toEqual({ type: 'exact', answer: answers[1] });
    expect(matchAnswer('sao paulo city', answers)).toEqual({ type: 'alias', answer: answers[1] });
    expect(matchAnswer('Nidoran female', [{ canonical: 'Nidoran♀', normalized: 'nidoranfemale', aliases: [] }]).type)
      .toBe('exact');
  });
  it('rejects unmatched and ambiguous alternatives', () => {
    expect(matchAnswer('Universal Kingdom', answers)).toEqual({ type: 'rejected' });
    expect(matchAnswer('???', answers)).toEqual({ type: 'rejected' });
    expect(matchAnswer('UK', [...answers, { canonical: 'Unknown', normalized: 'unknown', aliases: [{ normalized: 'uk' }] }]))
      .toEqual({ type: 'ambiguous' });
    expect(matchAnswer('UK', [...answers, { canonical: 'UK', normalized: 'uk', aliases: [] }]))
      .toEqual({ type: 'exact', answer: { canonical: 'UK', normalized: 'uk', aliases: [] } });
  });
  it('hints about conservative one-edit textual typos without scoring them', () => {
    for (const typo of ['saopualo', 'saopauloo', 'saopaul']) {
      expect(matchAnswer(typo, answers)).toEqual({ type: 'spelling_hint' });
    }
    expect(matchAnswer('Itlay', [{ canonical: 'Italy', normalized: 'italy', aliases: [] }]))
      .toEqual({ type: 'spelling_hint' });
    expect(matchAnswer('Chnia', [{ canonical: 'China', normalized: 'china', aliases: [] }]))
      .toEqual({ type: 'spelling_hint' });
    const withAlias = [{ canonical: 'United Kingdom', normalized: 'unitedkingdom', aliases: [{ normalized: 'greatbritain' }] }];
    expect(matchAnswer('greatbritai', withAlias)).toEqual({ type: 'spelling_hint' });
  });
  it('rejects multiple typos, short-name fuzziness, and ambiguous near matches', () => {
    expect(matchAnswer('saopau1x', answers)).toEqual({ type: 'rejected' });
    expect(matchAnswer('ul', answers)).toEqual({ type: 'rejected' });
    const ambiguous = [
      { canonical: 'Planet', normalized: 'planet', aliases: [] },
      { canonical: 'Planer', normalized: 'planer', aliases: [] },
    ];
    expect(matchAnswer('planel', ambiguous)).toEqual({ type: 'ambiguous' });
  });
  it('does not fuzz numeric answers or collapse meaningful punctuation', () => {
    const math = [
      { canonical: '-12', normalized: '12', aliases: [] },
      { canonical: '12', normalized: '12', aliases: [] },
      { canonical: '1/2', normalized: '12', aliases: [] },
      { canonical: 'C', normalized: 'c', aliases: [] },
      { canonical: 'C++', normalized: 'c', aliases: [] },
      { canonical: 'C#', normalized: 'c', aliases: [] },
    ];
    expect(matchAnswer('-12', math)).toEqual({ type: 'exact', answer: math[0] });
    expect(matchAnswer('12', math)).toEqual({ type: 'exact', answer: math[1] });
    expect(matchAnswer('1/2', math)).toEqual({ type: 'exact', answer: math[2] });
    expect(matchAnswer('-13', math)).toEqual({ type: 'rejected' });
    expect(matchAnswer('C++', math)).toEqual({ type: 'exact', answer: math[4] });
    expect(matchAnswer('C#', math)).toEqual({ type: 'exact', answer: math[5] });
    expect(matchAnswer('C', math)).toEqual({ type: 'exact', answer: math[3] });
  });
  it('does not let lossy normalization turn C into C++ or C#', () => {
    expect(matchAnswer('C', [{ canonical: 'C++', normalized: 'c', aliases: [] }])).toEqual({ type: 'rejected' });
    expect(matchAnswer('C', [{ canonical: 'C#', normalized: 'c', aliases: [] }])).toEqual({ type: 'rejected' });
    expect(matchAnswer('C++', [{ canonical: 'C++', normalized: 'c', aliases: [] }]).type).toBe('exact');
  });
  it('matches punctuation and numeric aliases using their precise registered forms', () => {
    const answers = [
      { canonical: 'World War II', normalized: 'worldwarii', aliases: [{ normalized: 'ww2', precise: 'ww2' }] },
      { canonical: 'Song', normalized: 'song', aliases: [{ normalized: 'acdc', precise: 'ac/dc' }] },
    ];
    expect(matchAnswer('WW2', answers)).toEqual({ type: 'alias', answer: answers[0] });
    expect(matchAnswer('AC/DC', answers)).toEqual({ type: 'alias', answer: answers[1] });
    expect(matchAnswer('ACDC', answers)).toEqual({ type: 'rejected' });
    expect(matchAnswer('AC/DC', [{ canonical: 'Song', normalized: 'song', aliases: [{ normalized: 'acdc' }] }]))
      .toEqual({ type: 'rejected' });
    expect(matchAnswer('WW2', [{ canonical: 'World War II', normalized: 'worldwarii', aliases: [{ normalized: 'ww2' }] }]).type)
      .toBe('alias');
    expect(matchAnswer('1 2', [{ canonical: '12', normalized: '12', aliases: [] }])).toEqual({ type: 'rejected' });
    expect(normalizeAnswer('1 2')).not.toBe(normalizeAnswer('12'));
  });
  it('gives conservative short-word spelling hints and rejects ambiguous suggestions', () => {
    for (const [typo, answer] of [['Jpan', 'Japan'], ['Itlay', 'Italy'], ['Chnia', 'China'], ['Frnace', 'France']]) {
      expect(matchAnswer(typo, [{ canonical: answer, normalized: normalize(answer), aliases: [] }]))
        .toEqual({ type: 'spelling_hint' });
    }
    const close = [
      { canonical: 'Japan', normalized: 'japan', aliases: [] },
      { canonical: 'Juan', normalized: 'juan', aliases: [] },
    ];
    expect(matchAnswer('Jpan', close)).toEqual({ type: 'ambiguous' });
  });

  it('auto-corrects clear one-edit typos in single-player while retaining the accepted canonical answer', () => {
    const options = { autoCorrect: true, isKnownWord: isKnownEnglishWordOrPhrase };
    for (const [typo, answer] of [
      ['Itlay', 'Italy'], ['Frnace', 'France'], ['Spagetti', 'Spaghetti'],
      ['Gitar', 'Guitar'], ['Crocodille', 'Crocodile'], ['Pinguin', 'Penguin'],
    ]) {
      expect(matchAnswer(typo, [{ canonical: answer, normalized: normalize(answer), aliases: [] }], options))
        .toMatchObject({ type: 'corrected', correctedTo: answer, answer: { canonical: answer } });
    }
  });

  it('permits a strict two-edit correction for a long misspelling', () => {
    expect(matchAnswer('Elefant', [{ canonical: 'Elephant', normalized: 'elephant', aliases: [] }], {
      autoCorrect: true, isKnownWord: isKnownEnglishWordOrPhrase,
    })).toMatchObject({ type: 'corrected', correctedTo: 'Elephant' });
  });

  it('corrects legitimate aliases but protects valid words and non-unique answers', () => {
    const options = { autoCorrect: true, isKnownWord: isKnownEnglishWordOrPhrase };
    const aliasAnswer = [{ canonical: 'African elephant', normalized: 'africanelephant',
      aliases: [{ normalized: 'elephant', precise: 'Elephant' }] }];
    expect(matchAnswer('Elefant', aliasAnswer, options))
      .toMatchObject({ type: 'corrected', correctedTo: 'Elephant', answer: aliasAnswer[0] });
    expect(matchAnswer('plane', [{ canonical: 'Planet', normalized: 'planet', aliases: [] }], options))
      .toEqual({ type: 'spelling_hint' });
    expect(matchAnswer('Unrelated', [{ canonical: 'Elephant', normalized: 'elephant', aliases: [] }], options))
      .toEqual({ type: 'rejected' });
    const ambiguous = [
      { canonical: 'Japan', normalized: 'japan', aliases: [] },
      { canonical: 'Juan', normalized: 'juan', aliases: [] },
    ];
    expect(matchAnswer('Jpan', ambiguous, options)).toEqual({ type: 'ambiguous' });
  });

  it('keeps exact aliases ahead of nearby fuzzy canonical answers', () => {
    const alias = { canonical: 'Canine', normalized: 'canine', aliases: [{ normalized: 'dog' }] };
    const nearCanonical = { canonical: 'Dogs', normalized: 'dogs', aliases: [] };
    expect(matchAnswer('Dog', [alias, nearCanonical], {
      autoCorrect: true, isKnownWord: isKnownEnglishWordOrPhrase,
    })).toEqual({ type: 'alias', answer: alias });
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
