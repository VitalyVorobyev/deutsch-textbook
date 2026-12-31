/**
 * After an answer, a recorded listening item becomes something to study rather than to solve:
 * the transcript, each line replayable alone, the whole take as often as wanted, and slower.
 * Before the answer nothing changes — the task still measures listening, so the replay cap and
 * the hidden transcript stand (ADR 0003: replays are evidence-free either way).
 *
 * Fixtures are inline and state every field the assertions read.
 */
import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { audioComprehensionItemSchema } from '@da/schema';
import {
  AudioComprehension,
  SLOW_RATE,
  turnAt,
} from '../src/components/exercises/AudioComprehension';
import { RecordingPlayer } from '../src/components/exercises/RecordingPlayer';

const item = audioComprehensionItemSchema.parse({
  id: 'replay-fixture',
  type: 'audio-comprehension',
  instruction: { en: 'Listen and answer.', ru: 'Послушайте и ответьте.' },
  source: {
    kind: 'tts',
    turns: [
      { speaker: 'Kellner', text: 'Was möchten Sie trinken?' },
      { speaker: 'Gast', text: 'Einen Kaffee, bitte.' },
    ],
  },
  question: 'Was bestellt der Gast?',
  options: ['Einen Kaffee', 'Einen Tee'],
  correct: 0,
  max_replays: 2,
  recording: 'ls-replay-fixture-01',
  explain: { en: 'He says Kaffee.', ru: 'Он говорит «Kaffee».' },
});

const CUES = [
  { start_ms: 0, end_ms: 2100 },
  { start_ms: 2100, end_ms: 4000 },
];

let played: { currentTime: number; playbackRate: number }[];
let pauses: number;

// `bun test` runs every file in one process, so each global patched here is put back after.
const original = {
  bundle: process.env.PUBLIC_ATLAS_AUDIO_BUNDLE,
  fetch: globalThis.fetch,
  play: window.HTMLMediaElement.prototype.play,
  pause: window.HTMLMediaElement.prototype.pause,
};

beforeEach(() => {
  process.env.PUBLIC_ATLAS_AUDIO_BUNDLE = '1';
  played = [];
  pauses = 0;
  window.HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    played.push({ currentTime: this.currentTime, playbackRate: this.playbackRate });
    return Promise.resolve();
  };
  window.HTMLMediaElement.prototype.pause = () => {
    pauses++;
  };
  globalThis.fetch = mock(async (url: string) =>
    String(url).endsWith('.mp3')
      ? new Response(new Blob(['ID3'], { type: 'audio/mpeg' }))
      : new Response(JSON.stringify({ cues: CUES })),
  ) as never;
});

afterEach(() => {
  cleanup();
  if (original.bundle === undefined) delete process.env.PUBLIC_ATLAS_AUDIO_BUNDLE;
  else process.env.PUBLIC_ATLAS_AUDIO_BUNDLE = original.bundle;
  globalThis.fetch = original.fetch;
  window.HTMLMediaElement.prototype.play = original.play;
  window.HTMLMediaElement.prototype.pause = original.pause;
});

function mount() {
  render(
    <AudioComprehension
      item={item}
      lang="en"
      onResult={mock(() => {})}
      locked={false}
      onNext={mock(() => {})}
      nextLabel="Weiter →"
    />,
  );
}

describe('a recorded listening item, before and after the answer', () => {
  test('before the answer the transcript is hidden and no line can be replayed', () => {
    mount();
    expect(screen.queryByText(/Einen Kaffee, bitte\./)).toBeNull();
    expect(screen.queryByText('Slower')).toBeNull();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test('after the answer one line replays alone, from its own cue, at the slower rate', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Einen Kaffee' }));

    const line = await screen.findByRole('button', { name: /Gast: Einen Kaffee, bitte\./ });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/audio/ls-replay-fixture-01.cues.json'),
      expect.anything(),
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Slower' }));
    await waitFor(() => expect(line.hasAttribute('disabled')).toBe(false));
    fireEvent.click(line);

    expect(played.at(-1)).toEqual({ currentTime: 2.1, playbackRate: SLOW_RATE });
    // The replay plays from a blob of the take, which every engine can seek in.
    expect(document.querySelector('audio')!.getAttribute('src')).toStartWith('blob:');
    expect(line.getAttribute('aria-current')).toBe('true');
  });

  test('a cue file for other turns is not used', async () => {
    globalThis.fetch = mock(
      async () => new Response(JSON.stringify({ cues: CUES.slice(1) })),
    ) as never;
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Einen Tee' }));
    await screen.findByText(/Einen Kaffee, bitte\./);
    expect(screen.queryByRole('button', { name: /Gast: Einen Kaffee, bitte\./ })).toBeNull();
  });
});

/**
 * The player's state is the element's own: a browser reports `play` and `pause` in a later task,
 * whoever caused them — the button, a media key, the system's controls. The tests report them
 * the same way, by hand, so the order between a call and its event is the browser's.
 */
describe('a recording that is paused and resumed', () => {
  const audio = () => document.querySelector('audio')!;
  const button = (name: string) => screen.queryByRole('button', { name });
  const at = (seconds: number) => {
    audio().currentTime = seconds;
  };
  const start = () => {
    fireEvent.click(button('▶ Anhören')!);
    fireEvent.play(audio());
  };
  /** The end of playback as browsers report it: `pause` first, with `ended` already true. */
  const end = () => {
    Object.defineProperty(audio(), 'ended', { value: true, configurable: true });
    fireEvent.pause(audio());
    expect(button('▶ Anhören')).toBeTruthy();
    fireEvent.ended(audio());
    Object.defineProperty(audio(), 'ended', { value: false, configurable: true });
  };

  test('a pause from outside the page shows, and resuming costs no play', () => {
    mount();
    start();
    expect(button('⏸\uFE0E Pause')!.hasAttribute('disabled')).toBe(false);
    fireEvent.pause(audio());
    expect(button('▶ Weiter')!.hasAttribute('disabled')).toBe(false);
    fireEvent.play(audio());
    expect(button('⏸\uFE0E Pause')).toBeTruthy();
    expect(screen.getByText('1 / 2')).toBeTruthy();
  });

  test('the button pauses, and resumes where the recording stopped', () => {
    mount();
    start();
    at(1.5);
    fireEvent.click(button('⏸\uFE0E Pause')!);
    expect(pauses).toBe(1);
    fireEvent.pause(audio());
    fireEvent.click(button('▶ Weiter')!);
    expect(played.at(-1)!.currentTime).toBe(1.5);
    fireEvent.play(audio());
    expect(screen.getByText('1 / 2')).toBeTruthy();
  });

  test('the last allowed play can still be paused and resumed; its end closes the budget', () => {
    mount();
    start();
    end();
    start();
    expect(screen.getByText('2 / 2')).toBeTruthy();
    expect(button('⏸\uFE0E Pause')!.hasAttribute('disabled')).toBe(false);
    fireEvent.pause(audio());
    expect(button('▶ Weiter')!.hasAttribute('disabled')).toBe(false);
    fireEvent.play(audio());
    end();
    expect(button('▶ Anhören')!.hasAttribute('disabled')).toBe(true);
  });

  test('a media key that starts a finished recording costs a play, and is stopped at none left', () => {
    mount();
    start();
    end();
    fireEvent.play(audio());
    expect(screen.getByText('2 / 2')).toBeTruthy();
    expect(button('⏸\uFE0E Pause')).toBeTruthy();
    end();

    at(0.2);
    fireEvent.play(audio());
    expect(pauses).toBe(1);
    expect(audio().currentTime).toBe(0);
    fireEvent.pause(audio());
    expect(screen.getByText('2 / 2')).toBeTruthy();
    expect(button('▶ Anhören')!.hasAttribute('disabled')).toBe(true);
  });

  test('a load that fails gives back the play it cost, and no other question’s', () => {
    let plays = 1;
    const budget = {
      plays,
      setPlays: (update: (n: number) => number) => {
        plays = update(plays);
      },
    };
    const player = (
      <RecordingPlayer
        script={{ id: 'ls-replay-fixture-01', turns: item.source!.turns }}
        maxReplays={3}
        revealed={false}
        lang="en"
        budget={budget}
      />
    );
    render(player);
    start();
    expect(plays).toBe(2);
    fireEvent.error(audio());
    expect(plays).toBe(1);

    cleanup();
    render(player);
    fireEvent.error(audio());
    expect(plays).toBe(1);
  });

  test('an answer while it plays does not cut it off, and leaves nothing locked', async () => {
    mount();
    start();
    fireEvent.click(screen.getByRole('button', { name: 'Einen Kaffee' }));
    const line = await screen.findByRole('button', { name: /Gast: Einen Kaffee, bitte\./ });
    // A changed source would stop the sound without a `pause` event.
    expect(audio().getAttribute('src')).not.toStartWith('blob:');
    expect(button('⏸\uFE0E Pause')).toBeTruthy();
    end();
    expect(button('▶ Anhören')!.hasAttribute('disabled')).toBe(false);
    expect(line.hasAttribute('disabled')).toBe(false);
    await waitFor(() => expect(audio().getAttribute('src')).toStartWith('blob:'));
  });

  test('a paused recording leaves the lines free, and a line then plays from the blob', async () => {
    mount();
    start();
    fireEvent.click(screen.getByRole('button', { name: 'Einen Kaffee' }));
    const line = await screen.findByRole('button', { name: /Gast: Einen Kaffee, bitte\./ });
    expect(line.hasAttribute('disabled')).toBe(true);
    fireEvent.pause(audio());
    expect(line.hasAttribute('disabled')).toBe(false);
    fireEvent.click(line);
    expect(played.at(-1)!.currentTime).toBe(2.1);
    expect(audio().getAttribute('src')).toStartWith('blob:');
    fireEvent.play(audio());
    expect(button('⏸\uFE0E Pause')).toBeTruthy();
  });

  test('one line, paused and resumed, still ends with that line, and ends idle', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Einen Kaffee' }));
    const line = await screen.findByRole('button', { name: /Kellner: Was möchten Sie/ });
    fireEvent.click(line);
    fireEvent.play(audio());
    at(1);
    fireEvent.pause(audio());
    expect(line.getAttribute('aria-current')).toBe('true');
    fireEvent.click(button('▶ Weiter')!);
    fireEvent.play(audio());
    expect(pauses).toBe(0);
    at(2.2);
    await waitFor(() => expect(pauses).toBe(1));
    await act(async () => fireEvent.pause(audio()));
    expect(button('▶ Anhören')).toBeTruthy();
    expect(line.getAttribute('aria-current')).toBeNull();
  });
});

describe('which turn a moment belongs to', () => {
  test('the last cue started, and nothing before the first', () => {
    const cues = [
      { start_ms: 400, end_ms: 2100 },
      { start_ms: 2100, end_ms: 4000 },
    ];
    expect(turnAt(cues, 100)).toBeNull();
    expect(turnAt(cues, 2099)).toBe(0);
    expect(turnAt(cues, 2100)).toBe(1);
    expect(turnAt(cues, 4000)).toBeNull();
  });
});
