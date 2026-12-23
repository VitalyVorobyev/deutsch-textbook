/**
 * A document of a set is either a picture (a form, a timetable, a store directory: its layout is
 * part of what is read) or a text the app sets itself (a blog, an article, ads, rules). The text
 * form has its own small structure — heading, byline, parts with a letter — and the schema holds
 * that a file is one of the two and never half of each.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { cleanup, render, screen, within } from '@testing-library/react';
import { visualDocumentSchema, type VisualDocument } from '@da/schema';
import DocumentStimulus from '../src/components/exercises/DocumentStimulus';

const BASE = {
  level: 'B1',
  title_de: 'Eine Woche auf der Hütte',
  genre: 'article',
  sourceClass: 'simulated',
  description: { en: 'A blog post', ru: 'Запись в блоге' },
};

const problems = (extra: Record<string, unknown>): string[] => {
  const result = visualDocumentSchema.safeParse({ ...BASE, ...extra });
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

const parse = (extra: Record<string, unknown>): VisualDocument =>
  visualDocumentSchema.parse({ ...BASE, ...extra });

afterEach(cleanup);

describe('a document set as text', () => {
  test('needs no asset, and takes a byline and parts', () => {
    expect(
      problems({
        byline: 'Kathrins Blog · 14. September',
        transcript: [
          'Hallo zusammen,',
          { letter: 'a', heading: 'Jonas, 34', text: ['Ich finde …', 'Aber …'] },
          { letter: 'b', text: ['Das stimmt nicht.'] },
        ],
      }),
    ).toEqual([]);
  });

  test('a picture keeps a flat transcript: its byline and parts are drawn in it', () => {
    const asset = '/documents/test.svg';
    expect(problems({ asset, transcript: ['Erdgeschoss'] })).toEqual([]);
    expect(problems({ asset, byline: 'Zeitung', transcript: ['Text'] })).toHaveLength(1);
    expect(
      problems({ asset, transcript: [{ heading: 'Erdgeschoss', text: ['Schuhe'] }] }),
    ).toHaveLength(1);
  });

  test('letters run a, b, c … over every part, or no part has one', () => {
    const part = (letter?: string) => ({ letter, heading: 'Anzeige', text: ['Text'] });
    expect(problems({ transcript: [part('a'), part('b'), part('c')] })).toEqual([]);
    expect(problems({ transcript: [part(), part()] })).toEqual([]);
    expect(problems({ transcript: [part('a'), part('c')] })).toHaveLength(1);
    expect(problems({ transcript: [part('a'), part('a')] })).toHaveLength(1);
    expect(problems({ transcript: [part('a'), part()] })).toHaveLength(1);
  });

  test('a part has a letter or a heading, and no field the app would drop', () => {
    expect(problems({ transcript: [{ text: ['Text'] }] })).not.toEqual([]);
    expect(problems({ transcript: [{ letter: 'a', title: 'Jonas', text: ['Text'] }] })).not.toEqual(
      [],
    );
  });

  test('a letter typed into a paragraph is refused: it would be read as running text', () => {
    expect(problems({ transcript: ['a) Gasthof Zur Linde – Großer Saal'] })).toHaveLength(1);
  });

  test('is on the page as German text with its headings, not as a picture', () => {
    render(
      <DocumentStimulus
        document={parse({
          byline: 'Kathrins Blog · 14. September',
          transcript: [
            'Hallo zusammen,',
            { letter: 'a', heading: 'Jonas, 34', text: ['Ich finde das gut.'] },
            { letter: 'b', text: ['Das stimmt nicht.'] },
          ],
        })}
      />,
    );
    const text = screen.getByRole('region', { name: 'Eine Woche auf der Hütte' });
    expect(text.getAttribute('lang')).toBe('de');
    // It scrolls inside its box, so the keyboard must be able to reach it.
    expect(text.getAttribute('tabindex')).toBe('0');
    const inside = within(text);
    expect(inside.getByRole('heading', { name: 'Eine Woche auf der Hütte' })).toBeTruthy();
    expect(inside.getByRole('heading', { name: 'a Jonas, 34' })).toBeTruthy();
    expect(inside.getByRole('heading', { name: 'b' })).toBeTruthy();
    expect(inside.getByText('Kathrins Blog · 14. September')).toBeTruthy();
    expect(inside.getByText('Hallo zusammen,')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText('Text version of the document')).toBeNull();
  });

  test('the next text opens at its top, not where the last one was left', () => {
    const { rerender } = render(<DocumentStimulus document={parse({ transcript: ['Text'] })} />);
    screen.getByRole('region').scrollTop = 300;
    rerender(
      <DocumentStimulus document={parse({ title_de: 'Ein Dorfladen', transcript: ['Text'] })} />,
    );
    expect(screen.getByRole('region', { name: 'Ein Dorfladen' }).scrollTop).toBe(0);
  });

  test('names the kind of document in words of the interface, never by its schema value', () => {
    for (const genre of visualDocumentSchema.shape.genre.options) {
      const { container } = render(
        <DocumentStimulus document={parse({ genre, transcript: ['Text'] })} />,
      );
      const label = container.querySelector('figcaption span')!.textContent!;
      expect(label).toMatch(/^Alltagsdokument · \p{Lu}/u);
      expect(label).not.toContain(genre);
      cleanup();
    }
  });

  test('a picture is still shown as one, with its text version', () => {
    render(
      <DocumentStimulus
        document={parse({ asset: '/documents/test.svg', transcript: ['Erdgeschoss: Schuhe'] })}
      />,
    );
    expect(screen.getByRole('img')).toBeTruthy();
    expect(screen.getByText('Text version of the document')).toBeTruthy();
    expect(screen.getByText('Erdgeschoss: Schuhe')).toBeTruthy();
  });
});
