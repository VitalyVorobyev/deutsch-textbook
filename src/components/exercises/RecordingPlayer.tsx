import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { ListeningCue } from '@da/schema';
import { speakGermanSequence, ttsAvailable, type SpeechSequence } from '../../lib/speech';
import {
  bundlesAudio,
  listeningAudioUrl,
  listeningCuesUrl,
  type RecordingScript,
} from '../../lib/audio';
import { withBase } from '../../lib/url';
import { pick, type ExplainLang } from '../../lib/prefs';
import { t } from '../../lib/strings';
import { useUiLang } from '../hooks';
import { SpeakerLabel } from './SpeakerFace';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  noAudio: {
    en: 'Audio unavailable: this task is scored as reading.',
    ru: 'Аудио недоступно: это задание проверяет чтение.',
    uk: 'Аудіо недоступне: це завдання зараховується як читання.',
    de: 'Kein Audio verfügbar: Diese Aufgabe wird als Leseaufgabe gewertet.',
  },
  replayTurn: {
    en: 'Play this line again',
    ru: 'Прослушать эту реплику ещё раз',
    uk: 'Прослухати цю репліку ще раз',
    de: 'Diese Zeile noch einmal anhören',
  },
  slower: {
    en: 'Slower',
    ru: 'Медленнее',
    uk: 'Повільніше',
    de: 'Langsamer',
  },
  afterAnswer: {
    en: 'Now listen as often as you like. Tap a line to hear it alone.',
    ru: 'Теперь слушайте сколько угодно. Нажмите на реплику, чтобы услышать только её.',
    uk: 'Тепер слухайте скільки завгодно. Натисніть на репліку, щоб почути лише її.',
    de: 'Jetzt kannst du so oft zuhören, wie du willst. Tippe auf eine Zeile, um nur sie zu hören.',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

/**
 * How much slower the slow replay is. Pitch is preserved, so it is the same voice taking longer,
 * not a lower one.
 */
export const SLOW_RATE = 0.75;

/** What the one button does next, by what the recording is doing now. */
const PLAY_LABEL = {
  idle: 'action.play',
  playing: 'action.pause',
  paused: 'action.resume',
} as const;

/** Browser-TTS rate when a script names none — the `audioSourceSchema` default. */
const DEFAULT_TTS_RATE = 0.9;

/**
 * The turn a moment of the recording belongs to, or null in the lead-in before the first.
 * Cues are in transcript order with non-decreasing starts, so the last one started is the one.
 */
export function turnAt(cues: readonly ListeningCue[], ms: number): number | null {
  let found: number | null = null;
  cues.forEach((cue, index) => {
    if (cue.start_ms <= ms && ms < cue.end_ms) found = index;
  });
  return found;
}

/** A recording's plays so far, held by whoever outlives the player. */
export interface PlayBudget {
  plays: number;
  setPlays: (update: (plays: number) => number) => void;
}

/**
 * Play counts held by a run, one per recording key (`recordingKeyOf`), so the budget of a
 * recording asked about by several questions carries from one question to the next even though
 * each question mounts its own player. `reset` starts a fresh run.
 */
export function usePlayBudgets(): {
  budgetFor: (key: string | null) => PlayBudget | undefined;
  reset: () => void;
} {
  const [plays, setPlays] = useState<Readonly<Record<string, number>>>({});
  return {
    budgetFor: (key) =>
      key === null
        ? undefined
        : {
            plays: plays[key] ?? 0,
            setPlays: (update) => setPlays((all) => ({ ...all, [key]: update(all[key] ?? 0) })),
          },
    reset: () => setPlays({}),
  };
}

/** `paused` is a stop somewhere inside; a recording that ran to its end is `idle` again. */
type Playback = 'idle' | 'playing' | 'paused';

interface Props {
  script: RecordingScript;
  /** plays allowed before `revealed`; after it, listening is free */
  maxReplays: number;
  /**
   * Whether the task this recording serves is answered. Before it: one player, a counted play
   * budget, no transcript. After it: the transcript, each line replayable alone, and slower.
   */
  revealed: boolean;
  lang: ExplainLang;
  /** The plays of this recording, when the run holds them; otherwise the player counts its own. */
  budget?: PlayBudget;
  /**
   * What the recording is about — the question, its options and its feedback. It sits between
   * the player and the transcript, so the verdict is read first and the transcript below it. When
   * no audio can play, the transcript is the stimulus itself and comes first.
   */
  children?: ReactNode;
}

/**
 * One recording and its play budget — the player of a single `audio-comprehension` item and the
 * shared panel of a task set alike, so the two cannot drift apart in what they let a learner do
 * before the answer.
 *
 * A reviewed recording plays only where the build shipped it, which every build does unless
 * PUBLIC_ATLAS_AUDIO_BUNDLE says 0; a lean build speaks the same script through browser TTS
 * instead. The validator holds an item's `source.turns` equal to its recording's transcript, and
 * a task set's script *is* its recording's transcript, so this changes the voice, never the
 * question or the score.
 */
export function RecordingPlayer({ script, maxReplays, revealed, lang, budget, children }: Props) {
  const uiLang = useUiLang();
  const [ownPlays, setOwnPlays] = useState(0);
  const plays = budget?.plays ?? ownPlays;
  const setPlays = budget?.setPlays ?? setOwnPlays;
  const [playback, setPlaybackState] = useState<Playback>('idle');
  /** The same value for the media events, which can arrive before the render that follows one. */
  const playbackRef = useRef<Playback>('idle');
  const [recordingFailed, setRecordingFailed] = useState(false);
  const [cues, setCues] = useState<readonly ListeningCue[] | null>(null);
  /** The take read into memory, and whether the element plays from it yet. */
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [blobAdopted, setBlobAdopted] = useState(false);
  const [slow, setSlow] = useState(false);
  const [activeTurn, setActiveTurn] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const speechRef = useRef<SpeechSequence | null>(null);
  /** Where a single-turn replay stops, in ms of the recording; null plays to the end. */
  const stopAtRef = useRef<number | null>(null);
  /** The cues as the follow loop reads them: it runs across renders, so it reads a ref. */
  const cuesRef = useRef<readonly ListeningCue[] | null>(null);
  const turns = script.turns;
  const configuredUrl =
    script.id && bundlesAudio(import.meta.env.PUBLIC_ATLAS_AUDIO_BUNDLE)
      ? withBase(listeningAudioUrl(script.id))
      : undefined;
  // A configured URL is a promise, not a guarantee: a file missing or corrupt in a shipped
  // build would otherwise leave the learner with a Play button that does nothing at all.
  // Failing over to TTS keeps the task answerable, and the fallback below stays the last resort.
  const recordingUrl = recordingFailed ? undefined : configuredUrl;
  const audioAvailable = recordingUrl !== undefined || ttsAvailable();

  function setPlayback(next: Playback) {
    playbackRef.current = next;
    setPlaybackState(next);
  }

  /** The recording is over: at its end, at the end of a single turn, or because it failed. */
  function finishPlayback() {
    stopAtRef.current = null;
    setPlayback('idle');
    setActiveTurn(null);
  }

  useEffect(() => () => speechRef.current?.cancel(), []);

  // The cues are wanted only once the task is answered, and only for a recording: before the
  // answer nothing about the task may change, and browser TTS speaks a turn without them.
  const cueUrl = revealed && recordingUrl && script.id ? listeningCuesUrl(script.id) : null;
  useEffect(() => {
    if (!cueUrl || !recordingUrl) return;
    const controller = new AbortController();
    let local: string | null = null;
    fetch(withBase(cueUrl), { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then(async (body: { cues?: ListeningCue[] } | null) => {
        // A file that does not describe exactly these turns is not used: a cue for the wrong
        // line would replay the wrong sentence under the right text.
        if (body?.cues?.length !== turns.length) return;
        // Replaying a turn is a seek, and a browser can seek only in a file served with byte
        // ranges. A blob URL is always seekable, so the take is read once more into memory
        // rather than trusting every host — the desktop shell's scheme handler included — to
        // honour `Range`. Without it, the direct URL is tried; most hosts do seek.
        const audio = await fetch(recordingUrl, { signal: controller.signal })
          .then((response) => (response.ok ? response.blob() : null))
          .catch(() => null);
        if (audio && !controller.signal.aborted) {
          local = URL.createObjectURL(audio);
          setBlobUrl(local);
        }
        cuesRef.current = body.cues;
        setCues(body.cues);
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (local) URL.revokeObjectURL(local);
      setBlobUrl(null);
      setBlobAdopted(false);
    };
  }, [cueUrl, recordingUrl, turns.length]);

  // A changed source silences a playing element without a `pause` event and forgets the position
  // of a paused one, so the blob waits until the recording is idle.
  useEffect(() => {
    if (blobUrl && playback === 'idle' && audioRef.current?.paused) setBlobAdopted(true);
  }, [blobUrl, playback]);

  // Track the recording's position while it is heard after the answer: highlight the turn, and
  // end a one-turn replay.
  useEffect(() => {
    if (!revealed || playback !== 'playing') return;
    let frame = requestAnimationFrame(function follow() {
      const audio = audioRef.current;
      if (!audio) return;
      const ms = audio.currentTime * 1000;
      if (stopAtRef.current !== null && ms >= stopAtRef.current) {
        // Idle first: the `pause` event this causes arrives later and must not read as a pause.
        finishPlayback();
        audio.pause();
        return;
      }
      if (cuesRef.current) setActiveTurn(turnAt(cuesRef.current, ms));
      frame = requestAnimationFrame(follow);
    });
    return () => cancelAnimationFrame(frame);
  }, [revealed, playback]);

  /** Before the answer a play is counted against the budget; after it, listening is free. */
  const capped = !revealed && plays >= maxReplays;
  const ttsRate = (script.rate ?? DEFAULT_TTS_RATE) * (revealed && slow ? SLOW_RATE : 1);

  /** Ask the element to play. Its `play` event, not this call, moves the player's state. */
  function runRecording() {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = revealed && slow ? SLOW_RATE : 1;
    audio.preservesPitch = true;
    // A refused play fires no `play` event, an interrupted one fires `pause`, a failed load
    // `error`: the state is right without the promise.
    void Promise.resolve(audio.play()).catch(() => undefined);
  }

  function startRecording(fromMs: number, stopAt: number | null) {
    if (!audioRef.current) return;
    audioRef.current.currentTime = fromMs / 1000;
    stopAtRef.current = stopAt;
    runRecording();
  }

  /**
   * The element started, whoever asked it to: this player, a media key or the system's controls.
   * From idle that is a new play; from a pause it is the same one going on.
   */
  function onPlay() {
    if (playbackRef.current === 'idle' && !revealed) {
      if (capped) {
        const audio = audioRef.current;
        if (!audio) return;
        audio.pause();
        audio.currentTime = 0;
        return;
      }
      setPlays((n) => n + 1);
    }
    setPlayback('playing');
  }

  /**
   * `pause` also fires after this player's own stop, when it is idle already, and just before
   * `ended`: there it is the end, not a pause to go on from.
   */
  function onPause() {
    if (playbackRef.current !== 'playing') return;
    if (audioRef.current?.ended) finishPlayback();
    else setPlayback('paused');
  }

  function speak(texts: readonly string[]) {
    speechRef.current?.cancel();
    setPlayback('playing');
    speechRef.current = speakGermanSequence(texts, { rate: ttsRate }, finishPlayback);
  }

  /** The one button: start from the beginning, pause, or go on where it stopped. */
  function toggle() {
    if (playback === 'playing') {
      if (recordingUrl) {
        audioRef.current?.pause();
      } else {
        speechRef.current?.pause();
        setPlayback('paused');
      }
    } else if (playback === 'paused') {
      if (recordingUrl) {
        runRecording();
      } else {
        speechRef.current?.resume();
        setPlayback('playing');
      }
    } else if (audioAvailable && !capped) {
      if (recordingUrl) {
        startRecording(0, null);
      } else {
        if (!revealed) setPlays((n) => n + 1);
        speak(turns.map((turn) => turn.text));
      }
    }
  }

  /** One line, alone — after the answer only, and never counted. */
  function replayTurn(index: number) {
    if (!revealed || playback === 'playing') return;
    if (!recordingUrl) {
      speak([turns[index]!.text]);
      setActiveTurn(index);
      return;
    }
    const cue = cues?.[index];
    if (!cue) return;
    // From a pause the blob may still be waiting. The paused position is given up here, so it is
    // adopted now, before the seek that needs it.
    if (blobUrl && !blobAdopted) {
      flushSync(() => {
        setPlayback('idle');
        setBlobAdopted(true);
      });
    }
    setActiveTurn(index);
    startRecording(cue.start_ms, cue.end_ms);
  }

  /** A line can be replayed alone when its voice can: a cued recording, or browser TTS. */
  const turnsReplayable = revealed && (recordingUrl ? cues !== null : audioAvailable);

  const transcript = (
    <div className="mb-4 space-y-1 rounded-md border border-stone-200 p-3 text-sm dark:border-stone-700">
      {turnsReplayable && (
        <p className="mb-2 text-xs text-stone-500 dark:text-stone-400">
          {pick(lang, UI.afterAnswer)}
        </p>
      )}
      {turns.map((turn, i) =>
        turnsReplayable ? (
          <button
            key={i}
            type="button"
            lang="de"
            aria-current={activeTurn === i ? 'true' : undefined}
            disabled={playback === 'playing' && activeTurn !== i}
            onClick={() => replayTurn(i)}
            className={`block w-full rounded px-2 py-1 text-left ${activeTurn === i ? 'bg-amber-100 dark:bg-amber-900/40' : 'hover:bg-stone-100 dark:hover:bg-stone-800'}`}
          >
            <span aria-hidden="true" className="mr-2 text-stone-400">
              ▶
            </span>
            <span className="sr-only">{pick(lang, UI.replayTurn)}: </span>
            <SpeakerLabel name={turn.speaker} recording={script.id} /> {turn.text}
          </button>
        ) : (
          <p key={i} lang="de">
            <SpeakerLabel name={turn.speaker} recording={script.id} /> {turn.text}
          </p>
        ),
      )}
    </div>
  );

  return (
    <div>
      {recordingUrl && (
        <audio
          ref={audioRef}
          src={blobUrl && blobAdopted ? blobUrl : recordingUrl}
          onPlay={onPlay}
          onPause={onPause}
          onEnded={finishPlayback}
          onError={() => {
            // Give this play back: the learner heard nothing, so it did not cost one. A file that
            // fails before anyone pressed play has cost none.
            if (!revealed && playbackRef.current !== 'idle') setPlays((n) => Math.max(0, n - 1));
            finishPlayback();
            setRecordingFailed(true);
          }}
        />
      )}
      {audioAvailable ? (
        <div className="mb-4 flex items-center gap-3">
          <button
            type="button"
            onClick={toggle}
            disabled={playback === 'idle' && capped}
            className="min-h-11 rounded-md bg-stone-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 dark:bg-stone-200 dark:text-stone-900 sm:min-h-0"
          >
            {t(PLAY_LABEL[playback], uiLang)}
          </button>
          {revealed ? (
            <label className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
              <input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} />
              {pick(lang, UI.slower)}
            </label>
          ) : (
            <span className="text-xs text-stone-400">
              {plays} / {maxReplays}
            </span>
          )}
        </div>
      ) : (
        <p className="mb-3 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:bg-sky-950 dark:text-sky-200">
          {pick(lang, UI.noAudio)}
        </p>
      )}
      {!audioAvailable && transcript}
      {children}
      {audioAvailable &&
        revealed &&
        (children ? <div className="mt-4">{transcript}</div> : transcript)}
    </div>
  );
}
