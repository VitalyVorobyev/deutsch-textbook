/**
 * The Muster decks as reference pages (`src/lib/muster-reference.ts`): a frame filled with its
 * answer, the Rektion groups, the Redemittel groups by Handlung and the Kollokation groups by
 * head noun. Every fixture states the fields its assertion reads; nothing here reads the corpus.
 */
import { describe, expect, test } from 'bun:test';
import {
  anchorId,
  fillFrame,
  filledText,
  frameFor,
  groupByHeadNoun,
  groupRedemittel,
  groupRektion,
  headNoun,
  leadingPreposition,
  letterIndex,
  matchesQuery,
  parseGovernment,
  searchKey,
} from '../src/lib/muster-reference';

describe('fillFrame', () => {
  test('puts the answer in the gap and keeps the parts apart for marking', () => {
    const f = fillFrame({ de: 'Wir warten ___ Bus.', answer: 'auf den' });
    expect(f).toEqual({ before: 'Wir warten ', filled: 'auf den', after: ' Bus.' });
    expect(filledText(f)).toBe('Wir warten auf den Bus.');
  });

  test('capitalises a filling that opens the sentence', () => {
    expect(filledText(fillFrame({ de: '___ Wochenende freue ich mich.', answer: 'aufs' }))).toBe(
      'Aufs Wochenende freue ich mich.',
    );
  });

  test('capitalises after a sentence end, a dialogue dash and an opening quote', () => {
    expect(fillFrame({ de: 'Es regnet. ___ wir gehen?', answer: 'sollen' }).filled).toBe('Sollen');
    expect(fillFrame({ de: 'Ich bin spät. — ___.', answer: 'kein Problem' }).filled).toBe(
      'Kein Problem',
    );
    expect(fillFrame({ de: 'Er sagt: „___ Problem."', answer: 'kein' }).filled).toBe('Kein');
  });

  test('leaves a filling inside a sentence, and after a bare colon, as it is', () => {
    expect(fillFrame({ de: 'Ich denke ___ dich.', answer: 'an' }).filled).toBe('an');
    expect(fillFrame({ de: 'Wichtig: ___ Zeit.', answer: 'genug' }).filled).toBe('genug');
  });
});

describe('search', () => {
  test('folds case, umlauts, ß and punctuation', () => {
    expect(searchKey('Über die STRASSE')).toBe('uber die strasse');
    expect(searchKey('Straße')).toBe('strasse');
    expect(searchKey('warten auf + Akk; ждать (кого/что)')).toBe('warten auf akk ждать кого что');
  });

  test('a prefix of the citation form finds the row', () => {
    const row = searchKey('warten auf + Akk to wait for');
    expect(matchesQuery(row, 'wart')).toBe(true);
    expect(matchesQuery(row, 'WART')).toBe(true);
    expect(matchesQuery(row, 'helf')).toBe(false);
    expect(matchesQuery(row, '  ')).toBe(true);
    expect(matchesQuery(row, 'auf + Akk')).toBe(true);
  });

  test('a query matches at the start of a word only', () => {
    const row = searchKey('überzeugen von + Dat убеждать (в чём)');
    expect(matchesQuery(row, 'ждать')).toBe(false);
    expect(matchesQuery(row, 'убежд')).toBe(true);
    expect(matchesQuery(row, 'zeugen')).toBe(false);
  });

  test('anchor ids are ASCII', () => {
    expect(anchorId('über + Akk')).toBe('ueber-akk');
    expect(anchorId('Rücksicht')).toBe('ruecksicht');
  });
});

describe('parseGovernment', () => {
  test('a reflexive verb with two prepositions', () => {
    expect(parseGovernment('sich bewerben um + Akk, bei + Dat')).toEqual({
      head: 'sich bewerben',
      slots: [
        { prep: 'um', case: 'Akk' },
        { prep: 'bei', case: 'Dat' },
      ],
    });
  });

  test('a bare case keeps the verb as its head', () => {
    expect(parseGovernment('helfen + Dat')).toEqual({ head: 'helfen', slots: [{ case: 'Dat' }] });
  });

  test('a noun and an adjective', () => {
    expect(parseGovernment('Angst vor + Dat').head).toBe('Angst');
    expect(parseGovernment('stolz auf + Akk')).toEqual({
      head: 'stolz',
      slots: [{ prep: 'auf', case: 'Akk' }],
    });
  });
});

describe('groupRektion', () => {
  const entries = [
    { de: 'warten auf + Akk' },
    { de: 'sich freuen auf + Akk' },
    { de: 'teilnehmen an + Dat' },
    { de: 'denken an + Akk' },
    { de: 'sich bewerben um + Akk, bei + Dat' },
    { de: 'helfen + Dat' },
    { de: 'fragen + Akk' },
    { de: 'stolz auf + Akk' },
    { de: 'Angst vor + Dat' },
  ];
  const pos: Record<string, string> = { stolz: 'adj' };
  const sections = groupRektion(entries, (lemma) => pos[lemma]);

  test('verbs group by preposition, then case, with an anchor each', () => {
    expect(sections.prepositional.map((g) => [g.id, g.label])).toEqual([
      ['an-akk', 'an + Akk'],
      ['an-dat', 'an + Dat'],
      ['auf-akk', 'auf + Akk'],
      ['bei-dat', 'bei + Dat'],
      ['um-akk', 'um + Akk'],
    ]);
  });

  test('entries sort by lemma without sich, and a two-slot verb sits in both groups', () => {
    const auf = sections.prepositional.find((g) => g.id === 'auf-akk');
    expect(auf?.entries.map((e) => e.de)).toEqual(['sich freuen auf + Akk', 'warten auf + Akk']);
    const bewerben = entries[4];
    expect(sections.prepositional.filter((g) => g.entries.includes(bewerben))).toHaveLength(2);
  });

  test('bare-case verbs come apart, Dativ first; adjectives and nouns are their own lists', () => {
    expect(sections.bareCase.map((g) => [g.label, g.entries.map((e) => e.de)])).toEqual([
      ['+ Dativ', ['helfen + Dat']],
      ['+ Akkusativ', ['fragen + Akk']],
    ]);
    expect(sections.adjectives.map((e) => e.de)).toEqual(['stolz auf + Akk']);
    expect(sections.nouns.map((e) => e.de)).toEqual(['Angst vor + Dat']);
  });
});

describe('frameFor', () => {
  const frames = [{ answer: 'um eine' }, { answer: 'beim' }, { answer: 'bei der' }];
  test("picks the frame that uses the group's preposition, fused forms included", () => {
    expect(frameFor(frames, 'bei')).toBe(frames[1]);
    expect(frameFor(frames, 'um')).toBe(frames[0]);
    expect(frameFor(frames, 'mit')).toBe(frames[0]);
    expect(frameFor(frames)).toBe(frames[0]);
  });
  test('leadingPreposition reads a fused form back', () => {
    expect(leadingPreposition('aufs')).toBe('auf');
    expect(leadingPreposition('Zur Post')).toBe('zu');
    expect(leadingPreposition('über die')).toBe('über');
  });
});

describe('groupRedemittel', () => {
  const sections = [
    {
      id: 'dissens',
      de: 'Umgang mit Dissens',
      entries: [
        { key: 'umgang-dissens', de: 'Umgang mit Dissens' },
        { key: 'umgang-konflikte', de: 'Umgang mit Konflikten' },
      ],
    },
    { id: 'leer', de: 'Leer', entries: [{ key: 'nie', de: 'nie benutzt' }] },
    {
      id: 'regulierung',
      de: 'Handlungsregulierung',
      entries: [{ key: 'vorschlag-machen', de: 'einen Vorschlag machen' }],
    },
  ];
  const a = { id: 'a', handlung: 'vorschlag-machen' };
  const b = { id: 'b', handlung: 'umgang-dissens' };
  const c = { id: 'c', handlung: 'vorschlag-machen' };
  const d = { id: 'd' };
  const e = { id: 'e', handlung: 'unbekannt' };
  const { groups, unassigned } = groupRedemittel([a, b, c, d, e], sections);

  test('follows the list: Bereiche and Handlungen in source order, empty ones dropped', () => {
    expect(groups.map((g) => [g.id, g.handlungen.map((h) => h.key)])).toEqual([
      ['dissens', ['umgang-dissens']],
      ['regulierung', ['vorschlag-machen']],
    ]);
    expect(groups[1].handlungen[0].entries).toEqual([a, c]);
  });

  test('an entry with no Handlung, or one the list lacks, is returned apart', () => {
    expect(unassigned).toEqual([d, e]);
  });
});

describe('Kollokationen', () => {
  test('the head noun is the last capitalised word', () => {
    expect(headNoun('einen Termin vereinbaren')).toBe('Termin');
    expect(headNoun('Erste Hilfe leisten')).toBe('Hilfe');
    expect(headNoun('jemanden um Hilfe bitten')).toBe('Hilfe');
    expect(headNoun('zur Verfügung stehen')).toBe('Verfügung');
  });

  test('groups by noun alphabetically and indexes the first letters', () => {
    const entries = [
      { de: 'einen Termin vereinbaren' },
      { de: 'eine Frage stellen' },
      { de: 'Erste Hilfe leisten' },
      { de: 'einen Termin absagen' },
      { de: 'Rücksicht nehmen auf' },
      { de: 'eine Rede halten' },
    ];
    const groups = groupByHeadNoun(entries);
    expect(groups.map((g) => [g.noun, g.entries.length])).toEqual([
      ['Frage', 1],
      ['Hilfe', 1],
      ['Rede', 1],
      ['Rücksicht', 1],
      ['Termin', 2],
    ]);
    expect(groups.find((g) => g.noun === 'Termin')?.entries.map((e) => e.de)).toEqual([
      'einen Termin vereinbaren',
      'einen Termin absagen',
    ]);
    expect(letterIndex(groups)).toEqual([
      { letter: 'F', id: 'frage' },
      { letter: 'H', id: 'hilfe' },
      { letter: 'R', id: 'rede' },
      { letter: 'T', id: 'termin' },
    ]);
  });
});
