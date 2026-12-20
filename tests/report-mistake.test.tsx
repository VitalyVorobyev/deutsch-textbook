/**
 * The "report a mistake" control (ADR 0027): it opens in place, saves one report with the ref it
 * was given, confirms in place, and keeps every keystroke from a session's window-level hotkeys.
 * The write is injected through `save`, so nothing here touches the store.
 */
import { afterEach, describe, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ReportMistake from '../src/components/ReportMistake';
import SelectionReport from '../src/components/SelectionReport';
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

describe('the report category', () => {
  test('a report is a mistake unless the learner switches it to a remark', async () => {
    const save = mock(async (_report: LearnerReport) => {});
    render(<ReportMistake target={{ kind: 'page' }} save={save} />);
    open();
    const mistake = screen.getByRole('button', { name: 'Fehler' });
    const remark = screen.getByRole('button', { name: 'Anmerkung' });
    expect(mistake.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(remark);
    expect(remark.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(field(), { target: { value: 'Ein Schema wäre hier gut.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Senden' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![0].category).toBe('remark');
    expect(save.mock.calls[0]![0].quote).toBeUndefined();
  });
});

describe('SelectionReport', () => {
  /** Select the whole text of a node, as a drag or a long press does. */
  const select = (node: Node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  };
  const page = () => {
    document.body.innerHTML = `
      <header><p id="nav">Themen</p></header>
      <main>
        <h1>Einkaufen</h1>
        <h3>Ein paar, wenige oder wenig</h3>
        <p id="quote">Существительное   сначала
          определяет возможную ветку.</p>
        <textarea id="own">Meine Antwort</textarea>
      </main>`;
  };

  afterEach(() => {
    document.getSelection()?.removeAllRanges();
    document.body.innerHTML = '';
  });

  test('a selection in the page offers a report that quotes it under its section', async () => {
    happyDom.setURL('http://localhost/topics/a2/einkaufen-reklamation');
    page();
    const save = mock(async (_report: LearnerReport) => {});
    const host = document.body.appendChild(document.createElement('div'));
    render(<SelectionReport save={save} />, { container: host });
    select(document.getElementById('quote')!);
    fireEvent.click(await screen.findByRole('button', { name: /Anmerken/ }, { timeout: 1500 }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Существительное сначала определяет возможную ветку.');
    expect(dialog.textContent).toContain('Ein paar, wenige oder wenig');
    fireEvent.click(screen.getByRole('button', { name: 'Anmerkung' }));
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'Hier ein Schema?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Senden' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const report = save.mock.calls[0]![0];
    expect(report.ref).toEqual({ kind: 'page', id: '/topics/a2/einkaufen-reklamation' });
    expect(report.quote).toBe('Существительное сначала определяет возможную ветку.');
    expect(report.section).toBe('Ein paar, wenige oder wenig');
    expect(report.category).toBe('remark');
    expect(report.text).toBe('Hier ein Schema?');
  });

  test('no offer for text the learner typed, or for text outside the page content', async () => {
    page();
    const host = document.body.appendChild(document.createElement('div'));
    render(<SelectionReport />, { container: host });
    select(document.getElementById('own')!);
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(screen.queryByRole('button', { name: /Anmerken/ })).toBeNull();
    select(document.getElementById('nav')!);
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(screen.queryByRole('button', { name: /Anmerken/ })).toBeNull();
  });
});
