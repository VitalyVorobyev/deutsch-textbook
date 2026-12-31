/**
 * The browser voice reading several lines: it can be paused and resumed, and whoever speaks next
 * finds a working engine.
 *
 * The fake engine has the traps measured in real ones. In Chromium, as the Web Speech
 * specification says, `cancel()` leaves a paused engine paused, and it speaks nothing it is given.
 * In WebKit a `resume()` after cancelling a paused engine makes it drop the next line unspoken.
 */
import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { speakGerman, speakGermanSequence } from '../src/lib/speech';
import { RecordingPlayer } from '../src/components/exercises/RecordingPlayer';
import ReadingText from '../src/components/reading/ReadingText';
import type { Reading } from '@da/schema';

class Utterance {
  lang = '';
  rate = 1;
  voice: unknown = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly text: string) {}
}

class Engine {
  paused = false;
  queue: Utterance[] = [];
  /** every line that became audible, in order */
  heard: string[] = [];
  getVoices = () => [{ lang: 'de-DE', default: true, localService: true }];
  addEventListener = () => {};
  removeEventListener = () => {};
  private started: Utterance | null = null;
  private cancelledPaused = false;
  private dropsNext = false;
  private run() {
    const head = this.queue[0];
    if (this.paused || !head || head === this.started) return;
    this.started = head;
    this.heard.push(head.text);
  }
  speak(u: Utterance) {
    if (this.dropsNext) {
      this.dropsNext = false;
      u.onend?.();
      return;
    }
    this.queue.push(u);
    this.run();
  }
  pause() {
    this.paused = true;
  }
  resume() {
    this.dropsNext = this.cancelledPaused;
    this.cancelledPaused = false;
    this.paused = false;
    this.run();
  }
  cancel() {
    this.cancelledPaused = this.paused;
    const dropped = this.queue;
    this.queue = [];
    this.started = null;
    for (const u of dropped) u.onerror?.();
  }
  /** The engine reaches the end of the line it is speaking. */
  finish() {
    this.queue.shift()?.onend?.();
    this.run();
  }
}

const w = window as unknown as Record<string, unknown>;
const g = globalThis as unknown as Record<string, unknown>;
const hadSpeech = 'speechSynthesis' in window;
const original = { speech: w.speechSynthesis, utterance: g.SpeechSynthesisUtterance };
let engine: Engine;

beforeEach(() => {
  engine = new Engine();
  w.speechSynthesis = engine;
  g.SpeechSynthesisUtterance = Utterance;
});

afterEach(() => {
  cleanup();
  if (hadSpeech) w.speechSynthesis = original.speech;
  else delete w.speechSynthesis;
  if (original.utterance === undefined) delete g.SpeechSynthesisUtterance;
  else g.SpeechSynthesisUtterance = original.utterance;
});

describe('a sequence of spoken lines', () => {
  test('pauses and resumes, and reads every line once', () => {
    const done = mock(() => {});
    const speech = speakGermanSequence(['eins', 'zwei'], {}, done);
    speech.pause();
    expect(engine.paused).toBe(true);
    speech.resume();
    expect(engine.paused).toBe(false);
    engine.finish();
    engine.finish();
    expect(engine.heard).toEqual(['eins', 'zwei']);
    expect(done).toHaveBeenCalledTimes(1);
  });

  test('a line the engine drops while paused is read again on resume, not skipped', () => {
    const speech = speakGermanSequence(['eins', 'zwei']);
    speech.pause();
    // Android ends an utterance instead of pausing it.
    engine.finish();
    expect(engine.heard).toEqual(['eins']);
    speech.resume();
    expect(engine.heard).toEqual(['eins', 'eins']);
    engine.finish();
    expect(engine.heard).toEqual(['eins', 'eins', 'zwei']);
  });

  test('cancelled while paused, it leaves an engine that speaks', () => {
    const speech = speakGermanSequence(['eins', 'zwei']);
    speech.pause();
    speech.cancel();
    speakGerman('Tisch');
    expect(engine.heard).toEqual(['eins', 'Tisch']);
  });

  test('another word can be heard while it is paused, and it resumes afterwards', () => {
    const speech = speakGermanSequence(['eins', 'zwei']);
    speech.pause();
    speakGerman('Tisch');
    expect(engine.heard).toEqual(['eins', 'Tisch']);
    engine.finish();
    speech.resume();
    expect(engine.heard).toEqual(['eins', 'Tisch', 'eins']);
    expect(engine.paused).toBe(false);
  });
});

describe('a listening task spoken by the browser voice', () => {
  const player = (revealed: boolean) => (
    <RecordingPlayer
      script={{
        turns: [
          { speaker: 'Kellner', text: 'Was möchten Sie?' },
          { speaker: 'Gast', text: 'Einen Kaffee.' },
        ],
      }}
      maxReplays={1}
      revealed={revealed}
      lang="en"
    />
  );
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

  test('pauses and resumes on its only play', () => {
    render(player(false));
    press('▶ Anhören');
    press('⏸\uFE0E Pause');
    expect(engine.paused).toBe(true);
    press('▶ Weiter');
    expect(engine.paused).toBe(false);
    expect(screen.getByText('1 / 1')).toBeTruthy();
    act(() => engine.finish());
    act(() => engine.finish());
    expect(engine.heard).toEqual(['Was möchten Sie?', 'Einen Kaffee.']);
    expect(screen.getByRole('button', { name: '▶ Anhören' }).hasAttribute('disabled')).toBe(true);
  });

  test('a line clicked while it is paused is heard alone', () => {
    render(player(true));
    press('▶ Anhören');
    press('⏸\uFE0E Pause');
    press(/Gast: Einen Kaffee\./);
    act(() => engine.finish());
    expect(engine.heard).toEqual(['Was möchten Sie?', 'Einen Kaffee.']);
    expect(engine.queue).toEqual([]);
    expect(screen.getByRole('button', { name: '▶ Anhören' })).toBeTruthy();
  });

  test('leaving the page while it is paused leaves an engine that speaks', () => {
    render(player(false));
    press('▶ Anhören');
    press('⏸\uFE0E Pause');
    cleanup();
    speakGerman('Tisch');
    expect(engine.heard).toEqual(['Was möchten Sie?', 'Tisch']);
  });
});

test('a reading text without a narration is paused and resumed from its button', () => {
  const reading = {
    title_de: 'Paula',
    kind: 'intensive',
    text: ['Paula wohnt in Köln.', 'Sie arbeitet viel.'],
    questions: [],
  } as unknown as Reading;
  render(<ReadingText readingId="a1/paula" reading={reading} />);
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  press('▶ Gesamten Text anhören');
  press('⏸\uFE0E Pause');
  expect(engine.paused).toBe(true);
  press('▶ Weiter');
  act(() => engine.finish());
  act(() => engine.finish());
  expect(engine.heard).toEqual(['Paula wohnt in Köln.', 'Sie arbeitet viel.']);
  expect(screen.getByRole('button', { name: '▶ Gesamten Text anhören' })).toBeTruthy();
});
