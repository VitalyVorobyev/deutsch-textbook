/**
 * FlashcardSession's `grade()` used to `await setCardState(...)` before touching any visible
 * state (`setStates`, `setStats`, `setQueue`, `setRevealed`, `setTyped`, `setVerdict`) — so a
 * stalled IndexedDB write (a backgrounded tab; WebKit is documented to stall IDB transactions
 * there) made "Nochmal"/"Gut" a dead button: nothing on screen moved until the write settled,
 * which could be never. `grade()` is optimistic — every UI update lands synchronously — and the
 * write is now DURABLE (docs/adrs/0006-local-first-durable-learner-state.md): journaled to localStorage
 * before the IndexedDB attempt starts, so a write that never settles is never silently lost.
 * This test stalls the store write and proves the click still advances the session AND the
 * journal is holding the op for replay.
 */
import { afterAll, afterEach, beforeEach, beforeAll, describe, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import { RETIRED_CARD_INPUT_KEY, retireCardInputMode } from '../src/lib/prefs';
import type { CardDef } from '../src/lib/srs';
import * as store from '../src/lib/store';

// updateCardState (the grading write) never resolves — the exact fault the desktop
// investigation established against a real IndexedDB write. getCardStates resolves
// immediately: FlashcardSession loads states even on a preset queue, and this test is about
// the write path, not the read path (the read path has its own deadline + plausibility gate).
// Captured BEFORE mock.module patches the registry: the `store` namespace is live-bound,
// so reading these off `store` after the mock would return the mocks themselves and the
// afterAll delegation below would recurse forever.
const realUpdateCardState = store.updateCardState;
const realGetCardStates = store.getCardStates;
// Stalled for the duration of the test, then RELEASED in afterEach — see the comment there.
let releaseWrite: (() => void) | undefined;
const updateCardState = mock(
  () =>
    new Promise<undefined>((resolve) => {
      releaseWrite = () => resolve(undefined);
    }),
);
const getCardStates = mock(() => Promise.resolve({}));
mock.module('../src/lib/store', () => ({ ...store, updateCardState, getCardStates }));

let FlashcardSession: ComponentType<{ cards: CardDef[]; queue?: CardDef[] }>;
let journalPending: typeof import('../src/lib/write-journal').journalPending;

beforeAll(async () => {
  ({ default: FlashcardSession } = await import('../src/components/srs/FlashcardSession'));
  ({ journalPending } = await import('../src/lib/write-journal'));
});

beforeEach(() => {
  localStorage.setItem('da:profiles', JSON.stringify([{ id: 'optimistic-test', label: 'Test' }]));
  localStorage.setItem('da:profile', 'optimistic-test');
});

afterEach(async () => {
  cleanup();
  // Release the stalled write before this file ends. `withPersistenceRetry` clears its 12 s and
  // 30 s retry timers and its 45 s deadline only when the op settles, and `bun test` shares one
  // process: a chain left running here fires those timers inside whatever file happens to be
  // running then — by which point `afterAll` below has restored the REAL `updateCardState`,
  // whose `getStore()` never answers under happy-dom. That wedges the module-level write queue
  // for the rest of the suite, and is what took four of `tests/store-write-queue.test.ts`'s
  // cases red on CI (a run slow enough for the timers to land) while every local run was green.
  releaseWrite?.();
  releaseWrite = undefined;
  await waitFor(() => expect(journalPending()).toEqual([]));
  updateCardState.mockClear();
  getCardStates.mockClear();
  localStorage.clear();
});

// `mock.module` outlives this file in a full-suite run (bun keeps the patched module in
// the registry), so later test files importing store would silently get the stalling
// mocks. Delegate back to the real implementations once this suite is done.
afterAll(() => {
  updateCardState.mockImplementation(realUpdateCardState as never);
  getCardStates.mockImplementation(realGetCardStates as never);
});

const card = (de: string, en: string): CardDef => ({
  id: `deck::${de}::x-de`,
  deckId: 'deck',
  dir: 'x-de',
  de,
  en,
  ru: en,
  exampleDe: `${de.charAt(0).toUpperCase()}${de.slice(1)}.`,
  exampleEn: `${en}.`,
  exampleRu: `${en}.`,
  pos: 'verb',
});

const CARD_A = card('gehen', 'to go');
const CARD_B = card('kommen', 'to come');

describe('the focus on a deck page opened at one word (`#wort-…`, from the search)', () => {
  afterEach(() => {
    window.location.hash = '';
  });

  test('stays there: the first card does not take it, the next one does', async () => {
    window.location.hash = '#wort-gehen';
    render(<FlashcardSession cards={[CARD_A, CARD_B]} queue={[CARD_A, CARD_B]} />);
    const first = (await screen.findByRole('textbox')) as HTMLInputElement;
    // Long enough for the effect that focuses the field to have run.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.activeElement === first).toBe(false);

    fireEvent.change(first, { target: { value: 'gehen' } });
    fireEvent.click(screen.getByRole('button', { name: 'Prüfen' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Gut' }));
    await screen.findByText(/Remaining: 1/);
    await waitFor(() => expect(document.activeElement === screen.getByRole('textbox')).toBe(true));
  });

  test('without a word in the address the first card takes it', async () => {
    render(<FlashcardSession cards={[CARD_A, CARD_B]} queue={[CARD_A, CARD_B]} />);
    const field = await screen.findByRole('textbox');
    await waitFor(() => expect(document.activeElement === field).toBe(true));
  });
});

describe('grade() with a never-resolving store write', () => {
  test('still advances the queue, and the journal holds the stalled grade', async () => {
    render(<FlashcardSession cards={[CARD_A, CARD_B]} queue={[CARD_A, CARD_B]} />);

    // Card A loads (queue resolves via the mocked, fast getCardStates) and offers its input.
    const firstInput = (await screen.findByRole('textbox')) as HTMLInputElement;
    expect(screen.getByText(/Remaining: 2/)).toBeTruthy();

    fireEvent.change(firstInput, { target: { value: 'gehen' } });
    fireEvent.click(screen.getByRole('button', { name: 'Prüfen' }));
    expect(await screen.findByText('✓ Richtig!')).toBeTruthy();

    // Grade it — updateCardState is stalled forever underneath this click.
    fireEvent.click(screen.getByRole('button', { name: 'Gut' }));

    // The click is not dead: card B's input appears, freshly blank, and the counter dropped.
    const secondInput = (await screen.findByRole('textbox')) as HTMLInputElement;
    expect(secondInput).not.toBe(firstInput);
    expect(secondInput.value).toBe('');
    expect(screen.getByText(/Remaining: 1/)).toBeTruthy();

    // The write was attempted — off the critical path — and the journal is holding the op,
    // so a quit right now would replay it on the next launch instead of losing the answer.
    await waitFor(() => expect(updateCardState).toHaveBeenCalledTimes(1));
    expect(updateCardState.mock.calls[0]![0]).toBe(CARD_A.id);
    const pending = journalPending();
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ kind: 'grade', cardId: CARD_A.id });
  });
});

describe('what a screen reader hears', () => {
  test('a typed card: the verdict and the answer, in a live region that was already there', async () => {
    render(<FlashcardSession cards={[CARD_A]} queue={[CARD_A]} />);
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'laufen' } });
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Prüfen' }));
    expect(region.isConnected).toBe(true);
    expect(region.textContent).toContain('✗ Falsch');
    expect(region.textContent).toContain('gehen');
  });

  test('a read card: its meaning, once revealed', async () => {
    const read = { ...CARD_A, id: 'deck::gehen::de-x', dir: 'de-x' as const };
    render(<FlashcardSession cards={[read]} queue={[read]} />);
    const reveal = await screen.findByRole('button', { name: 'Reveal' });
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    fireEvent.click(reveal);
    expect(region.isConnected).toBe(true);
    expect(region.textContent).toContain('to go');
  });
});

// The input-mode switch is gone: its stored choice is removed on mount and never read, so a learner
// who had chosen "reveal" or "listen" lands on the one presentation every card has now
// (src/lib/card-presentation.ts) — a production card typed, whatever the key said.
describe('the retired input-mode preference', () => {
  for (const stored of ['reveal', 'listen', 'typed', 'garbage']) {
    test(`a stored "${stored}" is removed, and a production card is typed`, async () => {
      localStorage.setItem(RETIRED_CARD_INPUT_KEY, stored);
      render(<FlashcardSession cards={[CARD_A]} queue={[CARD_A]} />);
      expect(await screen.findByRole('textbox')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Reveal' })).toBeNull();
      expect(localStorage.getItem(RETIRED_CARD_INPUT_KEY)).toBeNull();
    });
  }

  test('a storage that refuses the removal is tolerated', () => {
    expect(() =>
      retireCardInputMode({
        removeItem: () => {
          throw new Error('SecurityError');
        },
      }),
    ).not.toThrow();
  });
});

// A recognition card is read and self-graded, never dictated — even where the device can speak.
describe('a recognition card', () => {
  const recognition: CardDef = { ...card('Wort', 'gloss'), id: 'deck::Wort::de-x', dir: 'de-x' };
  const hadSpeech = 'speechSynthesis' in window;

  afterEach(() => {
    if (!hadSpeech) delete (window as { speechSynthesis?: unknown }).speechSynthesis;
  });

  test('shows the German word and a reveal button, with speech synthesis present', async () => {
    (window as { speechSynthesis?: unknown }).speechSynthesis ??= {
      getVoices: () => [],
      addEventListener: () => {},
      removeEventListener: () => {},
      speak: () => {},
      cancel: () => {},
    };
    render(<FlashcardSession cards={[recognition]} queue={[recognition]} />);
    expect(await screen.findByRole('button', { name: 'Reveal' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: '▶ Anhören' })).toBeNull();
    expect(screen.getByText(recognition.de)).toBeTruthy();
  });
});
