/**
 * The exam simulator island's behaviour — the half `tests/exam-sim.test.ts` cannot reach.
 *
 * That suite proves the contract: what `parseExamManifest` admits, what `scoreModule`
 * computes, what the history round-trips. None of it can see the four things that would
 * actually break this feature in the learner's hands, and all four are silent when broken:
 *
 *  - **Absence is the normal case.** Official materials never enter the repo (ADR 0009), so
 *    every CI machine and every public build serves no manifest at all. A 404, a network
 *    error and a body that is not a manifest must all land on the same calm card — never a
 *    spinner that never resolves, never a player with nothing behind it. The manifest is
 *    mocked here for exactly that reason: this file must pass on a machine with no
 *    `public/exams/` and must never read one that happens to exist.
 *  - **The clock submits the sheet itself.** A countdown that reaches 0:00 and does nothing
 *    turns a timed run into an untimed one, and nothing else would notice.
 *  - **A run is recorded exactly once.** The clock and the Abgeben button can both arrive;
 *    two rows would inflate the history the repeat warning reads.
 *  - **Prüfungsmodus gives the recording no replay.** The real Tonträger already contains
 *    every repetition; native `controls` — or the Üben-only Sprungmarken row — would quietly
 *    hand back a listening budget the exam does not give.
 *  - **A past run opens again, and only where its key is.** The runs travel in the snapshot
 *    (ADR 0028); on a device without the materials the page lists their scores and says why it
 *    cannot show their items, and the device-local history from before moves into the profile
 *    once.
 *
 * Only the store's exam-run read and bulk write and the journal's run writer are stubbed, over
 * one in-memory list; `mock.module` is process-global in bun, so each delegates back to the real
 * implementation in afterAll (the pattern of tests/lid-question.test.tsx).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentType } from 'react';
import type { ExamManifest, ExamRunRecord } from '../src/lib/exam-sim';
import {
  LEGACY_EXAM_HISTORY_IMPORTED,
  LEGACY_EXAM_HISTORY_KEY,
  goetheRun,
  mergeExamRuns,
  type ExamRun,
  type GoetheExamRun,
} from '../src/lib/exam-runs';
import * as store from '../src/lib/store';
import * as journal from '../src/lib/write-journal';

// Captured BEFORE mock.module patches the registry: the namespaces are live-bound.
const real = {
  getExamRuns: store.getExamRuns,
  logExamRuns: store.logExamRuns,
  logExamRunDurably: journal.logExamRunDurably,
};
let kept: ExamRun[] = [];
const getExamRuns = mock(() => Promise.resolve(kept));
const logExamRuns = mock((runs: ExamRun[]) => {
  kept = mergeExamRuns(kept, runs);
  return Promise.resolve();
});
const logExamRunDurably = mock((run: ExamRun) => {
  kept = mergeExamRuns(kept, [run]);
  return Promise.resolve();
});
mock.module('../src/lib/store', () => ({ ...store, getExamRuns, logExamRuns }));
mock.module('../src/lib/write-journal', () => ({ ...journal, logExamRunDurably }));

let GoetheExamSimulator: ComponentType<{ level?: string; materials?: boolean }>;
beforeAll(async () => {
  ({ default: GoetheExamSimulator } =
    await import('../src/components/pruefung/GoetheExamSimulator'));
});

/**
 * A manifest with the shape of the real ones and none of their content: two modules, one
 * with audio, the three option shapes, and a module whose `maxScaled` deliberately differs
 * from its item count so the rescaling line can be checked.
 */
const MANIFEST: ExamManifest = {
  version: 1,
  sets: [
    {
      id: 'demo-set',
      title: 'Demo Satz',
      level: 'a1',
      modules: [
        {
          module: 'hoeren',
          timeLimitMin: 20,
          pages: ['/exams/demo/h1.png'],
          audio: '/exams/demo/h.m4a',
          // Invented seconds — no official recording's timings ever enter the repo (ADR 0009).
          cues: [
            { label: 'Teil 1', at: 30 },
            { label: 'Nr. 1', at: 90 },
          ],
          maxScaled: 4,
          teile: [
            {
              teil: 1,
              plays: 'twice',
              items: [
                { nr: 1, shape: 'abc', key: 'a' },
                { nr: 2, shape: 'abc', key: 'b' },
              ],
            },
            {
              teil: 2,
              plays: 'once',
              items: [
                { nr: 3, shape: 'rf', key: 'r' },
                { nr: 4, shape: 'rf', key: 'f' },
              ],
            },
          ],
        },
        {
          module: 'lesen',
          timeLimitMin: 25,
          pages: ['/exams/demo/l1.png', '/exams/demo/l2.png'],
          maxScaled: 6, // ≠ the 3 items, so the run must show its rescaled score too
          teile: [
            {
              teil: 1,
              items: [
                { nr: 1, shape: 'rf', key: 'r' },
                { nr: 2, shape: 'rf', key: 'f' },
              ],
            },
            { teil: 2, items: [{ nr: 3, shape: 'ab', key: 'a' }] },
          ],
        },
        {
          module: 'schreiben',
          timeLimitMin: 20,
          pages: ['/exams/demo/s1.png'],
          answerPages: ['/exams/demo/s-kriterien.png'],
          maxScaled: 12, // 2 auto blanks + the 10-point free part
          teile: [
            {
              teil: 1,
              items: [
                { nr: 1, shape: 'text', answer: 'Lyon', accept: ['Lyon, Frankreich'] },
                { nr: 2, shape: 'text', answer: '9 - 12 Uhr' },
              ],
            },
            {
              teil: 2,
              items: [],
              free: {
                label: 'Kurze Mitteilung, ca. 30 Wörter',
                points: 10,
                criteria: [
                  { label: 'Inhaltspunkt 1', points: [3, 1.5, 0] },
                  { label: 'Inhaltspunkt 2', points: [3, 1.5, 0] },
                  { label: 'Inhaltspunkt 3', points: [3, 1.5, 0] },
                  { label: 'Kommunikative Gestaltung', points: [1, 0.5, 0] },
                ],
              },
            },
          ],
        },
        {
          module: 'sprechen',
          timeLimitMin: 15,
          pages: ['/exams/demo/sp1.png'],
          answerPages: ['/exams/demo/sp-hinweise.png'],
          maxScaled: 15,
          teile: [],
        },
      ],
    },
  ],
};

const originalFetch = globalThis.fetch;
const originalPlay = HTMLMediaElement.prototype.play;
const originalPause = HTMLMediaElement.prototype.pause;

/** The island's only network call. Nothing here ever reaches a real `public/exams/`. */
const serveManifest = (ok: boolean, body: unknown = MANIFEST) => {
  globalThis.fetch = (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;
};

/** The official runs kept so far, oldest first — what the store would hold. */
const history = (): GoetheExamRun[] =>
  kept.filter((run): run is GoetheExamRun => run.kind === 'goethe');

beforeEach(() => {
  kept = [];
  // The one-time import is its own test: elsewhere it has nothing to move.
  localStorage.removeItem(LEGACY_EXAM_HISTORY_KEY);
  localStorage.setItem(LEGACY_EXAM_HISTORY_IMPORTED, 'test');
  // happy-dom has no media pipeline; the runner needs play/pause to exist, nothing more.
  HTMLMediaElement.prototype.play = async () => {};
  HTMLMediaElement.prototype.pause = () => {};
});

afterEach(() => {
  cleanup();
  logExamRuns.mockClear();
  logExamRunDurably.mockClear();
});

afterAll(() => {
  globalThis.fetch = originalFetch;
  HTMLMediaElement.prototype.play = originalPlay;
  HTMLMediaElement.prototype.pause = originalPause;
  localStorage.removeItem(LEGACY_EXAM_HISTORY_KEY);
  localStorage.removeItem(LEGACY_EXAM_HISTORY_IMPORTED);
  getExamRuns.mockImplementation(real.getExamRuns as never);
  logExamRuns.mockImplementation(real.logExamRuns as never);
  logExamRunDurably.mockImplementation(real.logExamRunDurably as never);
});

const openDemoSet = async (module: RegExp, mode: RegExp) => {
  const view = render(<GoetheExamSimulator />);
  fireEvent.click(await screen.findByText('Demo Satz'));
  fireEvent.click(await screen.findByRole('button', { name: module }));
  fireEvent.click(await screen.findByRole('button', { name: mode }));
  return view;
};

describe('absence', () => {
  test('a build without the materials gets the absence card, not a spinner', async () => {
    serveManifest(false, null);
    const { container } = render(<GoetheExamSimulator level="b2" />);
    expect(await screen.findByText(/nicht vorhanden/)).toBeTruthy();
    // It speaks to a learner: where the sets are, never how a developer installs them.
    expect(screen.getByRole('link', { name: /goethe\.de/ }).getAttribute('href')).toBe(
      'https://www.goethe.de/de/spr/prf/ueb/pb2.html',
    );
    expect(container.textContent).not.toMatch(/bun run|\.md/);
  });

  test('a build that knows it has no materials does not ask for them', async () => {
    let asked = 0;
    globalThis.fetch = (async () => {
      asked++;
      return { ok: false, json: async () => null };
    }) as unknown as typeof fetch;
    render(<GoetheExamSimulator level="a1" materials={false} />);
    expect(await screen.findByText(/nicht vorhanden/)).toBeTruthy();
    expect(asked).toBe(0);
  });

  test('a served body that is not a manifest is absence too, never a half-built picker', async () => {
    serveManifest(true, { version: 2, sets: [] });
    render(<GoetheExamSimulator />);
    expect(await screen.findByText(/nicht vorhanden/)).toBeTruthy();
  });
});

describe('Üben', () => {
  test('answers resolve immediately, and the finished run is recorded once', async () => {
    serveManifest(true);
    await openDemoSet(/Lesen · 25 Min/, /Üben · ohne Zeit/);

    expect(screen.getByText('Antwortbogen')).toBeTruthy();
    expect(screen.getAllByAltText(/Aufgabenblatt Seite/).length).toBe(2);
    expect(screen.getByText('richtig: 0/0')).toBeTruthy();

    const richtig = screen.getAllByRole('button', { name: 'Richtig' });
    // A live region announces only what arrives in it, so it is there before the answer.
    const verdict = within(screen.getByRole('group', { name: 'Aufgabe 1' })).getByRole('status');
    expect(verdict.textContent).toBe('');
    fireEvent.click(richtig[0]!); // item 1, key 'r'
    expect(verdict.isConnected).toBe(true);
    expect(verdict.textContent).toBe('Richtig. ✓');
    expect(screen.getByText('richtig: 1/1')).toBeTruthy();
    // the key is on screen and the item is settled — a second choice would only edit the score
    expect(screen.getAllByRole('button', { name: 'Richtig' })[0]!.hasAttribute('disabled')).toBe(
      true,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Beenden' }));

    expect(await screen.findByText('Ergebnis')).toBeTruthy();
    expect(screen.getByText('/3')).toBeTruthy();
    expect(screen.getByText('umgerechnet: 2/6')).toBeTruthy(); // maxScaled 6 over 3 items
    expect(screen.getByText(/keine eigene Bestehensgrenze/)).toBeTruthy();
    expect(history().length).toBe(1);
    expect(history()[0]!.mode).toBe('ueben');
    expect(history()[0]!.raw).toBe(1);
    // every item is in the record, so the result table can show an unanswered one as such
    expect(history()[0]!.answers).toEqual({ 1: 'r', 2: null, 3: null });
  });

  test('the recording carries its Sprungmarken, and a cue seeks and plays from there', async () => {
    serveManifest(true);
    const { container } = render(<GoetheExamSimulator />);
    fireEvent.click(await screen.findByText('Demo Satz'));
    fireEvent.click(await screen.findByRole('button', { name: /Hören · 20 Min/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Üben · ohne Zeit/ }));

    expect(screen.getByRole('button', { name: 'Teil 1' })).toBeTruthy();
    // `act`: the seek is synchronous, but the play() that follows settles the play state.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Nr. 1' }));
    });
    expect(container.querySelector('audio')?.currentTime).toBe(90);
  });
});

describe('level pages and the B1 sheet', () => {
  // A B1-shaped set beside the A1 demo: Ja/Nein, a lettered list with a no-solution mark, a
  // conversion table and a printed pass mark. Invented keys and table — ADR 0009.
  const B1_SET = {
    id: 'demo-b1',
    title: 'Demo B1',
    level: 'b1',
    modules: [
      {
        module: 'lesen',
        timeLimitMin: 65,
        pages: ['/exams/demo/b1-l1.png'],
        maxScaled: 100,
        scoreTable: [0, 40, 70, 100],
        passMark: 60,
        teile: [
          {
            teil: 3,
            items: [{ nr: 13, shape: 'letters', options: ['a', 'b', 'c', '0'], key: '0' }],
          },
          {
            teil: 4,
            items: [
              { nr: 20, shape: 'jn', key: 'j' },
              { nr: 21, shape: 'jn', key: 'n' },
            ],
          },
        ],
      },
    ],
  } as const;
  const both = { ...MANIFEST, sets: [...MANIFEST.sets, B1_SET] };

  test('a level page lists only its own sets', async () => {
    serveManifest(true, both);
    render(<GoetheExamSimulator level="b1" />);
    expect(await screen.findByText('Demo B1')).toBeTruthy();
    expect(screen.queryByText('Demo Satz')).toBeNull();
  });

  test('a level with no sets on this device gets the absence card', async () => {
    serveManifest(true, both);
    render(<GoetheExamSimulator level="a2" />);
    expect(await screen.findByText(/nicht vorhanden/)).toBeTruthy();
  });

  test('lettered and Ja/Nein rows score through the printed table against the printed pass mark', async () => {
    serveManifest(true, both);
    render(<GoetheExamSimulator level="b1" />);
    fireEvent.click(await screen.findByText('Demo B1'));
    fireEvent.click(await screen.findByRole('button', { name: /Lesen · 65 Min/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Üben · ohne Zeit/ }));

    expect(screen.getAllByRole('button', { name: '0' }).length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: '0' })); // nr 13, key '0'
    fireEvent.click(screen.getAllByRole('button', { name: 'Ja' })[0]!); // nr 20, key 'j'
    fireEvent.click(screen.getByRole('button', { name: 'Beenden' }));

    expect(await screen.findByText('Ergebnis')).toBeTruthy();
    expect(screen.getByText('umgerechnet: 70/100')).toBeTruthy(); // table[2], not 2/3 of 100
    expect(screen.getByText(/Bestehensgrenze: 60 Punkte — erreicht/)).toBeTruthy();
  });
});

describe('Prüfungsmodus', () => {
  test('the recording plays from one button and has no native controls', async () => {
    serveManifest(true);
    const { container } = render(<GoetheExamSimulator />);
    fireEvent.click(await screen.findByText('Demo Satz'));
    fireEvent.click(await screen.findByRole('button', { name: /Hören · 20 Min/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Prüfungsmodus · 20 Min/ }));

    expect(screen.getByRole('timer').textContent).toMatch(/^(20:00|19:5\d)$/);
    expect(screen.getByText(/Sie hören zweimal/)).toBeTruthy();
    expect(container.querySelector('audio')?.hasAttribute('controls')).toBe(false);
    // Same manifest, same cues — and no jump list here: that is the listening budget the exam
    // withholds, so a Sprungmarke in Prüfungsmodus would be the replay control by another name.
    expect(screen.queryByRole('button', { name: 'Teil 1' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Sprungmarken' })).toBeNull();

    const audio = container.querySelector('audio')!;
    fireEvent.click(screen.getByRole('button', { name: 'Abspielen' }));
    fireEvent.play(audio);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.pause(audio);
    expect(screen.getByText(/Pause angehalten/)).toBeTruthy();
    // resuming continues; there is no control anywhere that starts the recording over
    expect(screen.getByRole('button', { name: 'Fortsetzen' })).toBeTruthy();
  });

  test('a media key shows on the button, and cannot replay a finished recording', async () => {
    serveManifest(true);
    let pauses = 0;
    HTMLMediaElement.prototype.pause = () => {
      pauses++;
    };
    const { container } = await openDemoSet(/Hören · 20 Min/, /Prüfungsmodus · 20 Min/);
    const audio = container.querySelector('audio')!;

    fireEvent.play(audio);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    fireEvent.pause(audio);
    expect(screen.getByRole('button', { name: 'Fortsetzen' })).toBeTruthy();
    fireEvent.play(audio);

    // The end of playback as browsers report it: `pause` first, with `ended` already true.
    Object.defineProperty(audio, 'ended', { value: true, configurable: true });
    fireEvent.pause(audio);
    expect(screen.getByRole('button', { name: 'Aufnahme beendet' })).toBeTruthy();
    fireEvent.ended(audio);
    Object.defineProperty(audio, 'ended', { value: false, configurable: true });
    expect(pauses).toBe(0);

    fireEvent.play(audio);
    expect(pauses).toBe(1);
    fireEvent.pause(audio);
    expect(screen.getByRole('button', { name: 'Aufnahme beendet' })).toBeTruthy();
  });

  test('pausing before the first sound is not a broken recording', async () => {
    serveManifest(true);
    let refuse: (reason: Error) => void = () => {};
    HTMLMediaElement.prototype.play = () =>
      new Promise((_, reject) => {
        refuse = reject;
      });
    const { container } = await openDemoSet(/Hören · 20 Min/, /Prüfungsmodus · 20 Min/);
    const audio = container.querySelector('audio')!;
    fireEvent.click(screen.getByRole('button', { name: 'Abspielen' }));
    fireEvent.play(audio);
    await act(async () => refuse(new DOMException('interrupted by pause()', 'AbortError')));
    fireEvent.pause(audio);
    expect(screen.queryByText(/lässt sich auf diesem Gerät nicht abspielen/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Fortsetzen' })).toBeTruthy();
  });

  test('an incomplete sheet asks once, then submits — and records exactly one run', async () => {
    serveManifest(true);
    await openDemoSet(/Hören · 20 Min/, /Prüfungsmodus · 20 Min/);

    fireEvent.click(screen.getAllByRole('button', { name: 'a' })[0]!); // item 1, key 'a'
    fireEvent.click(screen.getByRole('button', { name: 'Abgeben' }));
    expect(screen.getByText('3 Aufgaben ohne Antwort — trotzdem abgeben?')).toBeTruthy();
    expect(history().length).toBe(0); // the question did not submit anything

    fireEvent.click(screen.getByRole('button', { name: 'Weiter bearbeiten' }));
    fireEvent.click(screen.getByRole('button', { name: 'Abgeben' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ja, abgeben' }));

    expect(await screen.findByText('Ergebnis')).toBeTruthy();
    expect(history().length).toBe(1);
    expect(history()[0]!.mode).toBe('pruefung');
    expect(history()[0]!.raw).toBe(1);
    // rawMax equals maxScaled here, so no second identical number is shown
    expect(screen.queryByText(/umgerechnet/)).toBeNull();

    // and the next run of the same set+module is warned about what it repeats
    fireEvent.click(screen.getByRole('button', { name: 'Noch einmal üben' }));
    expect(await screen.findByText(/Zuletzt bearbeitet am/)).toBeTruthy();
    expect(screen.getByText(/Ergebnis 1\/4/)).toBeTruthy();
    expect(screen.getByText(/nicht nur die Kompetenz/)).toBeTruthy();
  });

  test('at 0:00 the sheet submits itself, once, and the result says why', async () => {
    const short: ExamManifest = JSON.parse(JSON.stringify(MANIFEST));
    short.sets[0]!.modules[1]!.timeLimitMin = 0.004; // ~240 ms
    serveManifest(true, short);
    await openDemoSet(/Lesen/, /Prüfungsmodus/);

    expect(await screen.findByText(/Die Zeit war um/, {}, { timeout: 4000 })).toBeTruthy();
    expect(history().length).toBe(1);
    expect(history()[0]!.raw).toBe(0);
  });
});

describe('Schreiben', () => {
  test('typed blanks settle on request, the free text is kept, and the self-assessment stays separate', async () => {
    serveManifest(true);
    await openDemoSet(/Schreiben · 20 Min/, /Üben · ohne Zeit/);

    // Blank 1: an accept variant, case-insensitive. Settled on Prüfen, not on typing.
    fireEvent.change(screen.getByLabelText('Antwort zu Aufgabe 1'), {
      target: { value: 'lyon, frankreich' },
    });
    expect(screen.getByText('richtig: 0/0')).toBeTruthy();
    const verdict = within(screen.getByRole('group', { name: 'Aufgabe 1' })).getByRole('status');
    expect(verdict.textContent).toBe('');
    fireEvent.click(screen.getAllByRole('button', { name: 'Prüfen' })[0]!);
    expect(verdict.textContent).toBe('Richtig. ✓');
    expect(screen.getByText('richtig: 1/1')).toBeTruthy();

    // Blank 2: hyphen spacing and a trailing period normalize away.
    fireEvent.change(screen.getByLabelText('Antwort zu Aufgabe 2'), {
      target: { value: '9-12 Uhr.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Prüfen' }));
    expect(screen.getByText('richtig: 2/2')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Text zu Teil 2'), {
      target: { value: 'Lieber Thomas, ich komme gern zur Party.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Beenden' }));

    expect(await screen.findByText('Ergebnis')).toBeTruthy();
    // The automatic score is the blanks alone — the free part never inflates it.
    expect(history()[0]!).toMatchObject({ raw: 2, rawMax: 2 });
    expect(history()[0]!.texts).toEqual({ 2: 'Lieber Thomas, ich komme gern zur Party.' });
    expect(screen.getByText(/dazu kommen 10 Punkte des freien Teils/)).toBeTruthy();

    // Self-assessment: 3 + 1,5 + 0 + 1 = 5,5 — applied, it lands on the record as selfScore.
    fireEvent.click(screen.getAllByRole('button', { name: '3' })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: '1,5' })[1]!);
    fireEvent.click(screen.getAllByRole('button', { name: '0' })[2]!);
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: /Übernehmen · 5,5\/10/ }));

    expect(await screen.findByText(/mit Selbstbewertung zusammen 7,5\/12/)).toBeTruthy();
    expect(history()[0]!).toMatchObject({ raw: 2, selfScore: 5.5, selfScoreMax: 10 });
  });
});

describe('Sprechen', () => {
  test('a practice module opens as task cards and never writes history', async () => {
    serveManifest(true);
    render(<GoetheExamSimulator />);
    fireEvent.click(await screen.findByText('Demo Satz'));
    fireEvent.click(await screen.findByRole('button', { name: /Sprechen · 15 Min/ }));

    // No Prüfungsmodus for a Gruppenprüfung — the setup offers the cards, nothing else.
    expect(screen.queryByRole('button', { name: /Prüfungsmodus/ })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /Aufgabenkarten ansehen/ }));
    expect(await screen.findByText(/laut sprechen, buchstabieren/)).toBeTruthy();
    expect(screen.getByText(/Hinweise & Bewertung ansehen/)).toBeTruthy();
    expect(history().length).toBe(0);
  });
});

describe('Ganze schriftliche Prüfung', () => {
  test('runs the three modules in order, shows nothing between them, and records each once', async () => {
    serveManifest(true);
    render(<GoetheExamSimulator />);
    fireEvent.click(await screen.findByText('Demo Satz'));
    fireEvent.click(await screen.findByRole('button', { name: /Komplett starten · ca\. 65 Min/ }));

    for (const [step, label] of [
      [1, 'Hören'],
      [2, 'Lesen'],
      [3, 'Schreiben'],
    ] as const) {
      expect(await screen.findByText(`Modul ${step} von 3: ${label}`)).toBeTruthy();
      // No result of an earlier module leaks onto the interstitial.
      expect(screen.queryByText('Ergebnis')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: `${label} starten` }));
      fireEvent.click(await screen.findByRole('button', { name: 'Abgeben' }));
      fireEvent.click(screen.getByRole('button', { name: 'Ja, abgeben' }));
    }

    expect(await screen.findByText('Ganze schriftliche Prüfung — Ergebnis')).toBeTruthy();
    expect(screen.getByText(/noch nicht selbst bewertet/)).toBeTruthy();
    expect(history().length).toBe(3);
    expect(history().map((run) => run.module)).toEqual(['hoeren', 'lesen', 'schreiben']);
    expect(history().every((run) => run.mode === 'pruefung')).toBe(true);
  });
});

describe('past runs', () => {
  /** A finished Lesen run of the demo set, as the simulator keeps it. */
  const lesenRun = (over: Partial<ExamRunRecord> = {}): GoetheExamRun =>
    goetheRun(
      {
        setId: 'demo-set',
        module: 'lesen',
        mode: 'pruefung',
        startedAt: '2026-12-01T09:00:00.000Z',
        finishedAt: '2026-12-01T09:25:00.000Z',
        raw: 1,
        rawMax: 3,
        scaled: 2,
        scaledMax: 6,
        answers: { 1: 'f', 2: 'f', 3: 'b' },
        ...over,
      },
      { level: 'a1', title: 'Demo Satz' },
    );

  test('the set card names the last result, and a past run opens with every item beside the key', async () => {
    kept = [lesenRun()];
    serveManifest(true);
    render(<GoetheExamSimulator level="a1" />);
    expect(await screen.findByText(/zuletzt 1\/3/)).toBeTruthy();

    fireEvent.click(screen.getByText('Demo Satz'));
    fireEvent.click(await screen.findByRole('button', { name: /Lesen · 25 Min/ }));
    expect(screen.getByText('Verlauf')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /1\.12\.2026.*1\/3/ }));

    expect(await screen.findByText('Ergebnis')).toBeTruthy();
    expect(screen.getByText(/Demo Satz · Lesen · Prüfungsmodus · 1\.12\.2026/)).toBeTruthy();
    // Item 1: given Falsch, key Richtig — the learner's mark beside the key, from the kept run.
    const row = screen.getAllByRole('row').find((r) => r.textContent?.startsWith('1'));
    expect(row?.textContent).toBe('1FalschRichtig✗');
    // Opening a run writes nothing.
    expect(logExamRunDurably).not.toHaveBeenCalled();
  });

  test('without the materials, the level page lists the synced runs and says why it cannot open them', async () => {
    kept = [
      lesenRun(),
      goetheRun(
        { ...lesenRun(), setId: 'other-b1', startedAt: '2026-12-02T09:00:00.000Z' },
        { level: 'b1', title: 'Demo B1' },
      ),
    ];
    serveManifest(false, null);
    render(<GoetheExamSimulator level="a1" />);
    expect(await screen.findByText(/nicht vorhanden/)).toBeTruthy();
    const toggle = await screen.findByRole('button', { name: /Frühere Durchgänge \(1\)/ });
    expect(screen.queryByText('Demo Satz · Lesen')).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByText(/nur dort ansehen, wo die Materialien liegen/)).toBeTruthy();
    expect(screen.getByText('Demo Satz · Lesen')).toBeTruthy();
    expect(screen.getByText('1/3')).toBeTruthy();
    expect(screen.queryByText(/Demo B1/)).toBeNull();
  });

  test('a self-assessment is written as a second, later copy of the same run', async () => {
    serveManifest(true);
    await openDemoSet(/Schreiben · 20 Min/, /Üben · ohne Zeit/);
    fireEvent.click(screen.getByRole('button', { name: 'Beenden' }));
    expect(await screen.findByText('Ergebnis')).toBeTruthy();
    for (const button of screen.getAllByRole('button', { name: '0' })) fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: /Übernehmen · 0\/10/ }));

    await waitFor(() => expect(logExamRunDurably).toHaveBeenCalledTimes(2));
    const [first, second] = logExamRunDurably.mock.calls.map(([run]) => run as GoetheExamRun);
    expect(first!.id).toBe(second!.id);
    expect(first!.patchedAt).toBeUndefined();
    expect(second).toMatchObject({ selfScore: 0, selfScoreMax: 10 });
    expect(second!.patchedAt).toBeGreaterThan(0);
    expect(history()).toHaveLength(1);
    expect(history()[0]!.selfScore).toBe(0);
  });
});

describe('the device-local history from before', () => {
  const legacy: ExamRunRecord = {
    setId: 'demo-set',
    module: 'hoeren',
    mode: 'ueben',
    startedAt: '2026-11-20T08:00:00.000Z',
    finishedAt: '2026-11-20T08:20:00.000Z',
    raw: 3,
    rawMax: 4,
    scaled: 3,
    scaledMax: 4,
    answers: { 1: 'a', 2: 'b', 3: 'r', 4: 'r' },
  };

  test('moves into the active profile once, named with its level and title, and the old key stays', async () => {
    localStorage.removeItem(LEGACY_EXAM_HISTORY_IMPORTED);
    localStorage.setItem('da:profile', 'import-test');
    const stored = JSON.stringify([legacy, { setId: 'broken' }]);
    localStorage.setItem(LEGACY_EXAM_HISTORY_KEY, stored);
    serveManifest(true);
    render(<GoetheExamSimulator level="a1" />);

    expect(await screen.findByText(/zuletzt 3\/4/)).toBeTruthy();
    expect(logExamRuns).toHaveBeenCalledTimes(1);
    expect(history()).toEqual([goetheRun(legacy, { level: 'a1', title: 'Demo Satz' })]);
    expect(localStorage.getItem(LEGACY_EXAM_HISTORY_IMPORTED)).toBe('import-test');
    expect(localStorage.getItem(LEGACY_EXAM_HISTORY_KEY)).toBe(stored);

    cleanup();
    render(<GoetheExamSimulator level="a1" />);
    expect(await screen.findByText(/zuletzt 3\/4/)).toBeTruthy();
    expect(logExamRuns).toHaveBeenCalledTimes(1);
    localStorage.removeItem('da:profile');
  });
});
