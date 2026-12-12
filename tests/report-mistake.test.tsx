/**
 * The "report a mistake" control (ADR 0027): it opens in place, saves one report with the ref it
 * was given, confirms in place, and keeps every keystroke from a session's window-level hotkeys.
 * The write is injected through `save`, so nothing here touches the store.
 */
import { afterEach, describe, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReportMistake from '../src/components/ReportMistake';
import type { LearnerReport } from '../src/lib/reports';

const happyDom = (globalThis as unknown as { happyDOM: { setURL: (url: string) => void } })
  .happyDOM;

afterEach(() => {
  cleanup();
  happyDom.setURL('about:blank');
});

const open = () => fireEvent.click(screen.getByRole('button', { name: 'Fehler melden' }));
const field = () => screen.getByRole('textbox') as HTMLTextAreaElement;

describe('ReportMistake', () => {
  test('saves one report with its ref, the answer and the trimmed text, then confirms', async () => {
    const save = mock(async (_report: LearnerReport) => {});
    render(
      <ReportMistake
        target={{ kind: 'item', id: 'a1/artikel:mc-1', revision: 2 }}
        given="der Schmerzen"
        save={save}
      />,
    );
    open();
    const send = screen.getByRole('button', { name: 'Senden' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(field(), { target: { value: '  Plural only: die Schmerzen.  ' } });
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(screen.getByRole('status')).toBeTruthy());
    expect(save).toHaveBeenCalledTimes(1);
    const report = save.mock.calls[0]![0];
    expect(report.ref).toEqual({ kind: 'item', id: 'a1/artikel:mc-1', revision: 2 });
    expect(report.text).toBe('Plural only: die Schmerzen.');
    expect(report.given).toBe('der Schmerzen');
    expect(report.id.length).toBeGreaterThan(0);
    expect(typeof report.ts).toBe('number');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  test('a page report names the page it was filed from', async () => {
    happyDom.setURL('http://localhost/referenz/lassen');
    const save = mock(async (_report: LearnerReport) => {});
    render(<ReportMistake target={{ kind: 'page' }} save={save} />);
    open();
    fireEvent.change(field(), { target: { value: 'Tippfehler' } });
    fireEvent.click(screen.getByRole('button', { name: 'Senden' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![0].ref).toEqual({ kind: 'page', id: '/referenz/lassen' });
    expect(save.mock.calls[0]![0].path).toBe('/referenz/lassen');
    expect(save.mock.calls[0]![0].given).toBeUndefined();
  });

  test('keys typed in the field never reach a window hotkey, and Escape cancels', () => {
    const hotkey = mock((_event: KeyboardEvent) => {});
    window.addEventListener('keydown', hotkey);
    try {
      render(
        <ReportMistake target={{ kind: 'card', id: 'd::Wort::de-x' }} save={async () => {}} />,
      );
      open();
      for (const key of ['1', '2', 'Enter']) fireEvent.keyDown(field(), { key });
      expect(hotkey).not.toHaveBeenCalled();
      fireEvent.keyDown(field(), { key: 'Escape' });
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(screen.getByRole('button', { name: 'Fehler melden' })).toBeTruthy();
    } finally {
      window.removeEventListener('keydown', hotkey);
    }
  });

  test('a failed save keeps the text and says so', async () => {
    render(
      <ReportMistake
        target={{ kind: 'page' }}
        save={async () => {
          throw new Error('store blocked');
        }}
      />,
    );
    open();
    fireEvent.change(field(), { target: { value: 'Text' } });
    fireEvent.click(screen.getByRole('button', { name: 'Senden' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(field().value).toBe('Text');
  });
});
