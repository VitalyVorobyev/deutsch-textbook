/**
 * The search dialog (src/components/search/SearchDialog.tsx): what it says while the index is on its
 * way or did not arrive, and the keyboard path through the results. A download that failed must
 * never read as "nothing found".
 */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SearchDialog from '../src/components/search/SearchDialog';
import { resetCorpusCache } from '../src/lib/corpus-client';
import type { SearchIndex } from '../src/lib/search';

const INDEX: SearchIndex = {
  entries: [
    {
      kind: 'topic',
      href: '/topics/a1/haus',
      level: 'A1',
      title: 'Haus und Hof',
      gloss: { en: 'House and yard', ru: 'Дом и двор', de: '' },
    },
  ],
  decks: [['/vocab/eins', 'A1']],
  words: [
    [0, 'das Haus', 'house', 'дом', '', 'Häuser'],
    ...Array.from({ length: 30 }, (_, i): SearchIndex['words'][number] => [
      0,
      `Hausnummer${i}`,
      'x',
      'x',
      '',
      '',
    ]),
  ],
};

const realFetch = globalThis.fetch;
let respond: () => Promise<Response>;
const arrived = () => Promise.resolve(new Response(JSON.stringify(INDEX), { status: 200 }));

beforeEach(() => {
  resetCorpusCache();
  respond = arrived;
  globalThis.fetch = (() => respond()) as unknown as typeof fetch;
});
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

const open = () => {
  render(<SearchDialog url="/data/search-x.json" onClose={() => {}} />);
  return screen.getByRole('searchbox') as HTMLInputElement;
};
const type = (field: HTMLInputElement, value: string) =>
  fireEvent.change(field, { target: { value } });
const hits = () => [...document.querySelectorAll<HTMLAnchorElement>('a[data-hit]')];

test('while the index is on its way it says so and claims nothing', () => {
  respond = () => new Promise<Response>(() => {});
  const field = open();
  expect(document.activeElement).toBe(field);
  type(field, 'Haus');
  expect(screen.getByRole('status').textContent).toBe('Suche lädt …');
  expect(screen.queryByText('Nichts gefunden')).toBeNull();
});

test('a failed download is an error with a retry, not an empty result', async () => {
  respond = () => Promise.resolve(new Response('', { status: 503 }));
  const field = open();
  type(field, 'Haus');
  await screen.findByRole('alert');
  expect(screen.queryByText('Nichts gefunden')).toBeNull();
  respond = arrived;
  fireEvent.click(screen.getByRole('alert').querySelector('button')!);
  await waitFor(() => expect(hits().length).toBeGreaterThan(0));
});

test('results are grouped links, counted aloud, a few per group until more are asked for', async () => {
  type(open(), 'haus');
  await waitFor(() => expect(hits().length).toBe(6));
  expect(screen.getByRole('status').textContent).toBe('32 Treffer');
  expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
    'Wörter 31',
    'Themen 1',
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Mehr zeigen (noch 26)' }));
  expect(hits().length).toBe(26);
});

test('the arrow keys move from the field along the results and back', async () => {
  const field = open();
  type(field, 'haus');
  await waitFor(() => expect(hits().length).toBe(6));
  fireEvent.keyDown(field, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(hits()[0]!);
  fireEvent.keyDown(hits()[0]!, { key: 'ArrowUp' });
  expect(document.activeElement).toBe(field);
});

test('Enter opens the first result, and no key reaches the page behind', async () => {
  const seen: string[] = [];
  const spy = (event: KeyboardEvent) => seen.push(event.key);
  window.addEventListener('keydown', spy);
  const field = open();
  type(field, 'haus');
  await waitFor(() => expect(hits().length).toBe(6));
  let followed = '';
  hits()[0]!.addEventListener('click', (event) => {
    event.preventDefault();
    followed = hits()[0]?.getAttribute('href') ?? '';
  });
  fireEvent.keyDown(field, { key: '1' });
  fireEvent.keyDown(field, { key: 'Enter' });
  window.removeEventListener('keydown', spy);
  expect(followed).toBe('/vocab/eins#wort-Haus');
  expect(seen).toEqual([]);
});
