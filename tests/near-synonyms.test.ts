/**
 * A typed answer that is wrong for its card but right for another card with a shared translation
 * (`nearSynonym`, src/lib/near-synonyms.ts). The fixtures repeat the glosses the learner read when
 * a correct word was rejected; none is read from the corpus, so a reworded gloss cannot turn this
 * red.
 */
import { describe, expect, test } from 'bun:test';
import { nearSynonym } from '../src/lib/near-synonyms';
import type { ExplainLang } from '../src/lib/prefs';
import type { CardDef } from '../src/lib/srs';
import { alsoCorrect } from '../src/lib/typing';

type Fields = Pick<CardDef, 'de' | 'pos' | 'en' | 'ru' | 'uk'> & Partial<CardDef>;

const card = (fields: Fields): CardDef => ({
  id: `deck::${fields.de}::${fields.dir ?? 'x-de'}`,
  deckId: 'deck',
  dir: 'x-de',
  exampleDe: '',
  exampleEn: '',
  exampleRu: '',
  ...fields,
});

const corpus: Record<string, CardDef> = Object.fromEntries(
  (
    [
      {
        de: 'senden',
        pos: 'verb',
        en: 'to send; to broadcast',
        ru: 'отправлять, посылать',
        uk: 'надсилати; транслювати',
      },
      {
        de: 'schicken',
        pos: 'verb',
        en: 'to send',
        ru: 'посылать, отправлять',
        uk: 'надсилати, відправляти',
      },
      {
        de: 'teilnehmen',
        pos: 'verb',
        en: 'to take part, to participate',
        ru: 'участвовать, принимать участие',
        uk: 'брати участь',
      },
      {
        de: 'mitmachen',
        pos: 'verb',
        en: 'to join in, to take part',
        ru: 'участвовать, присоединяться',
        uk: 'брати участь, приєднуватися',
      },
      { de: 'beschäftigt', pos: 'adj', en: 'busy', ru: 'занятой, занят', uk: 'зайнятий' },
      {
        de: 'besetzt',
        pos: 'adj',
        en: 'occupied; taken (seat); busy (line)',
        ru: 'занято (место, линия)',
        uk: 'зайнято (місце, лінія)',
      },
      {
        de: 'Bescheid',
        pos: 'noun',
        gender: 'm',
        en: 'information, notice',
        ru: 'уведомление, известие',
        uk: 'повідомлення, звістка',
      },
      {
        de: 'Mitteilung',
        pos: 'noun',
        gender: 'f',
        en: 'notice, notification',
        ru: 'извещение, сообщение',
        uk: 'сповіщення, повідомлення',
      },
      {
        de: 'Zahl',
        pos: 'noun',
        gender: 'f',
        en: 'number (for counting)',
        enCompact: 'number',
        ru: 'число (для счёта)',
        uk: 'число (для лічби)',
      },
      {
        de: 'Nummer',
        pos: 'noun',
        gender: 'f',
        en: 'number (identifying)',
        ru: 'номер',
        uk: 'номер',
      },
      { de: 'zeigen', pos: 'verb', en: 'to show', ru: 'показывать', uk: 'показувати' },
      {
        de: 'schauen',
        pos: 'verb',
        en: 'to look',
        ru: 'смотреть, глядеть',
        uk: 'дивитися, глядіти',
      },
      {
        de: 'beantragen',
        pos: 'verb',
        en: 'to apply for (something)',
        enCompact: 'to apply for',
        ru: 'подавать заявление на (что-либо); ходатайствовать',
        uk: 'подавати заяву на (щось); клопотати',
      },
      {
        de: 'anmelden',
        deShown: 'sich anmelden',
        pos: 'verb',
        accept: ['sich anmelden'],
        en: 'to register, to sign up',
        ru: 'регистрироваться, записываться',
        uk: 'реєструватися, записуватися',
      },
      { de: 'Antwort', pos: 'noun', gender: 'f', en: 'answer', ru: 'ответ', uk: 'відповідь' },
      { de: 'antworten', pos: 'verb', en: 'to answer', ru: 'отвечать', uk: 'відповідати' },
      { de: 'Friede', pos: 'noun', gender: 'm', en: 'peace', ru: 'мир', uk: 'мир' },
      { de: 'Welt', pos: 'noun', gender: 'f', en: 'world', ru: 'мир', uk: 'світ' },
      {
        de: 'vorausgesetzt',
        pos: 'conj',
        en: 'provided, assuming',
        ru: 'при условии, что',
        uk: 'за умови, що',
      },
      { de: 'dass', pos: 'conj', en: 'that', ru: 'что', uk: 'що' },
    ] satisfies Fields[]
  ).map((fields) => [fields.de, card(fields)]),
);
const all = Object.values(corpus);
const near = (de: string, given: string, lang: ExplainLang = 'ru', cards = all) =>
  nearSynonym(given, corpus[de]!, cards, lang)?.de;

describe('nearSynonym', () => {
  test('finds the word the learner typed when its card shares a translation, in either direction', () => {
    expect(near('senden', 'schicken')).toBe('schicken');
    expect(near('schicken', 'senden')).toBe('senden');
    expect(near('teilnehmen', 'mitmachen')).toBe('mitmachen');
    expect(near('beschäftigt', 'besetzt')).toBe('besetzt');
    expect(near('Bescheid', 'die Mitteilung')).toBe('Mitteilung');
  });

  test('a clarification in brackets does not separate two words', () => {
    expect(near('Zahl', 'die Nummer')).toBe('Nummer');
  });

  test('words without a shared translation are not near', () => {
    expect(near('zeigen', 'schauen')).toBeUndefined();
    expect(near('beantragen', 'sich anmelden')).toBeUndefined();
  });

  test('only a full correct answer counts: a noun without its article is graded as before', () => {
    expect(near('Bescheid', 'Mitteilung')).toBeUndefined();
    expect(near('Bescheid', 'der Mitteilung')).toBeUndefined();
    expect(near('senden', 'schiken')).toBeUndefined();
    expect(near('senden', '')).toBeUndefined();
  });

  test('a noun and a verb with one English form do not share a sense', () => {
    expect(near('Antwort', 'antworten')).toBeUndefined();
    expect(near('antworten', 'die Antwort')).toBeUndefined();
  });

  test('compares only the languages the front of the card shows', () => {
    // мир is peace and world in Russian; English and Ukrainian keep them apart.
    expect(near('Friede', 'die Welt', 'ru')).toBe('Welt');
    expect(near('Friede', 'die Welt', 'uk')).toBeUndefined();
    expect(near('Friede', 'die Welt', 'en')).toBeUndefined();
    expect(near('Friede', 'die Welt', 'de')).toBeUndefined();
    expect(near('Bescheid', 'die Mitteilung', 'uk')).toBe('Mitteilung');
  });

  test('a conjunction left over by a comma is not a sense', () => {
    expect(near('vorausgesetzt', 'dass', 'ru')).toBeUndefined();
    expect(near('vorausgesetzt', 'dass', 'uk')).toBeUndefined();
  });

  test('reads vocabulary cards alone, and a recognition-only word counts', () => {
    const formen = { ...corpus.schicken!, dir: 'formen' as const };
    const read = { ...corpus.schicken!, dir: 'de-x' as const };
    expect(near('senden', 'schicken', 'ru', [formen])).toBeUndefined();
    expect(near('senden', 'schicken', 'ru', [read])).toBe('schicken');
  });
});

describe('alsoCorrect', () => {
  const of = (fields: Partial<CardDef>) => alsoCorrect(card({ ...corpus.senden!, ...fields }));

  test('lists the other accepted words', () => {
    expect(of({ de: 'seltsam', pos: 'adj', accept: ['komisch'] })).toEqual(['komisch']);
    expect(of({ de: 'senden' })).toEqual([]);
  });

  test('leaves out the shown answer and the bare key', () => {
    expect(of({ de: 'gewöhnen', deShown: 'sich gewöhnen', accept: ['sich gewöhnen'] })).toEqual([]);
    expect(of({ de: 'sich wundern', accept: ['wundern'] })).toEqual([]);
    expect(
      of({ de: 'Beamte', pos: 'noun', gender: 'm', accept: ['Beamte', 'ein Beamter'] }),
    ).toEqual(['ein Beamter']);
  });

  test('keeps a reflexive form of a verb shown without sich', () => {
    expect(of({ de: 'ausziehen', accept: ['sich ausziehen'] })).toEqual(['sich ausziehen']);
  });
});
