import { describe, expect, test } from 'bun:test';
import { exerciseItemSchema } from '@da/schema';
import { articleCopy, articleSentences } from '../scripts/article-copies';

const article = articleSentences(`## Kurz gesagt

Lena lernt heute
Deutsch. Mira hat keine Zeit.

<Bilingual><En>
The verb is second: *Heute **gehe** ich ins Kino.* Not *am Montag*.
</En></Bilingual>

| Kasus | Beispiel |
| --- | --- |
| Dativ | Ich helfe **dem** Kind. |

| 1 | Verb | Mitte | Ende |
| --- | --- | --- | --- |
| Am Samstag | **bringe** | ich einen Kuchen | **mit**. |

**❌ Ein neue Tisch ist teuer. ✅ Ein neuer Tisch ist teuer.**

- Zum Beispiel: Wir warten auf den Bus.
`);
const copied = (item: Record<string, unknown>) =>
  articleCopy(exerciseItemSchema.parse({ id: 'x', ...item }), article);
const translate = (answer: string, accept: string[] = []) =>
  copied({ type: 'translate', prompt_en: 'x', prompt_ru: 'x', answer, accept });

describe('answers that stand in the article', () => {
  test('running text, examples in italics, table cells and rows, list items and corrections all count', () => {
    for (const answer of [
      'Lena lernt heute Deutsch.',
      'Heute gehe ich ins Kino.',
      'Ich helfe dem Kind.',
      'Wir warten auf den Bus!',
      'Am Samstag bringe ich einen Kuchen mit.',
      'Ein neuer Tisch ist teuer.',
    ])
      expect(translate(answer), answer).toEqual({
        found: [answer],
        asked: 1,
      });
  });

  test('another sentence, a part of one and a fragment do not', () => {
    for (const answer of ['Lena lernt morgen Deutsch.', 'Lena lernt heute.', 'am Montag'])
      expect(translate(answer), answer).toBeUndefined();
  });

  test('one accepted wording in the article is enough', () => {
    expect(translate('Ich gehe heute ins Kino.', ['Heute gehe ich ins Kino.'])?.found).toEqual([
      'Heute gehe ich ins Kino.',
    ]);
  });

  test('a cloze is compared filled, and only in the sentences with a gap', () => {
    expect(copied({ type: 'cloze', text: 'Ich helfe {{dem}} (das) Kind.' })?.asked).toBe(1);
    expect(copied({ type: 'cloze', text: 'Ich helfe {{einem|dem}} Kind.' })?.asked).toBe(1);
    expect(
      copied({ type: 'cloze', text: 'Mira hat keine Zeit. Sie {{arbeitet}} heute lange.' }),
    ).toBeUndefined();
    expect(
      copied({ type: 'cloze', text: 'Ich helfe {{dem}} Kind. Du hilfst {{der}} Frau.' }),
    ).toEqual({ found: ['Ich helfe dem Kind.'], asked: 2 });
  });

  test('a table cell is compared in the sentence its label or column leaves open', () => {
    const table = (label: string, answer: string, given = false) =>
      copied({
        type: 'table',
        columns: ['Form'],
        rows: [{ label, cells: [{ answer, given }] }],
      });
    expect(table('Ich helfe ___ Kind.', 'dem')?.asked).toBe(1);
    expect(table('… ich ins Kino.', 'Heute gehe')?.asked).toBe(1);
    expect(table('Ich helfe ___ Kind.', 'dem', true)).toBeUndefined();
    expect(table('Dativ', 'dem')).toBeUndefined();
  });

  test('mc fills its gap, and order is compared as the assembled sentence', () => {
    const mc = { type: 'mc', options: ['den', 'dem'], correct: 1 };
    expect(copied({ ...mc, prompt: 'Ich helfe ___ Kind.' })?.asked).toBe(1);
    expect(copied({ ...mc, prompt: 'Ich helfe ___ Mann.' })).toBeUndefined();
    expect(
      copied({ type: 'order', words: ['Heute', 'gehe', 'ich', 'ins', 'Kino', '.'] })?.asked,
    ).toBe(1);
  });
});
