/**
 * A near-synonym on a typed vocabulary card: the card says so in one line and stays open. Nothing
 * is written until a real answer is graded. The store's writes are replaced, so the assertions read
 * what a grade would persist.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import type { CardDef } from '../src/lib/srs';
import * as store from '../src/lib/store';
import { resetCorpusCache } from '../src/lib/corpus-client';

const realUpdateCardState = store.updateCardState;
const realGetCardStates = store.getCardStates;
const realLogAttempt = store.logAttempt;
const updateCardState = mock(() => Promise.resolve(undefined));
const getCardStates = mock(() => Promise.resolve({}));
const logAttempt = mock(() => Promise.resolve(undefined));
mock.module('../src/lib/store', () => ({
  ...store,
  updateCardState,
  getCardStates,
  logAttempt,
}));

let FlashcardSession: ComponentType<{
  cards: CardDef[];
  queue?: CardDef[];
  allCardsUrl?: string;
}>;
let journalPending: typeof import('../src/lib/write-journal').journalPending;
const realFetch = globalThis.fetch;

beforeAll(async () => {
  ({ default: FlashcardSession } = await import('../src/components/srs/FlashcardSession'));
  ({ journalPending } = await import('../src/lib/write-journal'));
});

beforeEach(() => {
  localStorage.setItem('da:profiles', JSON.stringify([{ id: 'near-test', label: 'Test' }]));
  localStorage.setItem('da:profile', 'near-test');
});

afterEach(async () => {
  cleanup();
  await waitFor(() => expect(journalPending()).toEqual([]));
  updateCardState.mockClear();
  logAttempt.mockClear();
  globalThis.fetch = realFetch;
  resetCorpusCache();
  localStorage.clear();
});

afterAll(() => {
  updateCardState.mockImplementation(realUpdateCardState as never);
  getCardStates.mockImplementation(realGetCardStates as never);
  logAttempt.mockImplementation(realLogAttempt as never);
});

const card = (de: string, en: string, accept?: string[]): CardDef => ({
  id: `deck::${de}::x-de`,
  deckId: 'deck',
  dir: 'x-de',
  de,
  en,
  ru: en,
  exampleDe: 'Beispiel.',
  exampleEn: 'Example.',
  exampleRu: 'Пример.',
  pos: 'verb',
  accept,
});

const SENDEN = card('senden', 'to send; to broadcast');
const SCHICKEN = card('schicken', 'to send');
const MAILEN = card('mailen', 'to send (by e-mail)');
const GEHEN = card('gehen', 'to go');
const ALL = [SENDEN, SCHICKEN, MAILEN, GEHEN];

const type = (value: string) =>
  fireEvent.change(screen.getByRole('textbox'), { target: { value } });
const enter = () => fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
const status = () => screen.getByRole('status').textContent ?? '';

async function open(cards = ALL, queue = [SENDEN]) {
  render(<FlashcardSession cards={cards} queue={queue} />);
  await screen.findByRole('textbox');
}

describe('a near-synonym', () => {
  test('is answered with one line: no answer shown, no grade offered, nothing written', async () => {
    await open();
    type('schicken');
    enter();
    expect(status()).toContain('schicken');
    expect(status()).toContain('a different word');
    expect(document.body.textContent).not.toContain('senden');
    expect(document.body.textContent).not.toContain('Falsch');
    expect(screen.queryByRole('button', { name: 'Nochmal' })).toBeNull();
    expect(screen.getByText(/Remaining: 1/)).toBeTruthy();
    expect(journalPending()).toEqual([]);
    expect(updateCardState).not.toHaveBeenCalled();
    expect(logAttempt).not.toHaveBeenCalled();
  });

  for (const [lang, words] of [
    ['de', 'ein anderes Wort'],
    ['ru', 'другое слово'],
    ['uk', 'інше слово'],
  ] as const) {
    test(`speaks the explanation language: ${lang}`, async () => {
      document.documentElement.dataset.explainLang = lang;
      try {
        await open();
        type('schicken');
        enter();
        expect(status()).toContain(words);
      } finally {
        delete document.documentElement.dataset.explainLang;
      }
    });
  }

  test('Enter again neither grades nor takes the focus from the field', async () => {
    await open();
    type('schicken');
    enter();
    enter();
    enter();
    expect(screen.getByRole('textbox') === document.activeElement).toBe(true);
    expect(screen.queryByRole('button', { name: 'Nochmal' })).toBeNull();
    expect(updateCardState).not.toHaveBeenCalled();
  });

  test('the Check button gives the focus back to the field', async () => {
    await open();
    type('schicken');
    const button = screen.getByRole('button', { name: 'Prüfen' });
    button.focus();
    fireEvent.click(button);
    expect(screen.getByRole('textbox') === document.activeElement).toBe(true);
  });

  test('a second one gets the line again, and the right word is then a plain success', async () => {
    await open();
    type('schicken');
    enter();
    type('mailen');
    enter();
    expect(status()).toContain('mailen');
    expect(status()).toContain('a different word');
    type('senden');
    enter();
    expect(status()).toContain('Richtig!');
    expect(status()).not.toContain('a different word');
    fireEvent.click(screen.getByRole('button', { name: 'Gut' }));
    await waitFor(() => expect(updateCardState).toHaveBeenCalledTimes(1));
  });

  test('any other wrong answer after it is graded, once', async () => {
    await open();
    type('schicken');
    enter();
    type('gehen');
    enter();
    expect(status()).toContain('Falsch');
    expect(status()).toContain('senden');
    fireEvent.click(screen.getByRole('button', { name: 'Nochmal' }));
    await waitFor(() => expect(updateCardState).toHaveBeenCalledTimes(1));
  });

  test('an empty answer after it gives up and shows the word', async () => {
    await open();
    type('schicken');
    enter();
    type('');
    enter();
    expect(status()).toContain('Falsch');
    expect(status()).toContain('senden');
  });
});

describe('a deck studied alone', () => {
  test('takes the other decks from the shared cards file, asked for at the first keystroke', async () => {
    const fetched = mock(() => Promise.resolve(new Response(JSON.stringify(ALL))));
    globalThis.fetch = fetched as unknown as typeof fetch;
    render(<FlashcardSession cards={[SENDEN]} allCardsUrl="/data/cards-x.json" />);
    await screen.findByRole('textbox');
    expect(fetched).not.toHaveBeenCalled();
    type('schicke');
    await waitFor(() => expect(fetched).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    type('schicken');
    enter();
    expect(status()).toContain('a different word');
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  test('without the file the answer is graded as before', async () => {
    globalThis.fetch = mock(() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    render(<FlashcardSession cards={[SENDEN]} allCardsUrl="/data/cards-x.json" />);
    await screen.findByRole('textbox');
    type('schicken');
    enter();
    expect(status()).toContain('Falsch');
  });
});

describe('the other accepted words of a card', () => {
  const seltsam = card('seltsam', 'strange', ['komisch']);

  for (const given of ['seltsam', 'komisch', 'gehen']) {
    test(`are shown after "${given}"`, async () => {
      await open([seltsam], [seltsam]);
      expect(document.body.textContent).not.toContain('Auch richtig');
      type(given);
      enter();
      expect(document.body.textContent).toMatch(/Auch richtig:\s*komisch/);
    });
  }

  test('a card without any has no such line', async () => {
    await open();
    type('senden');
    enter();
    expect(document.body.textContent).not.toContain('Auch richtig');
  });
});
