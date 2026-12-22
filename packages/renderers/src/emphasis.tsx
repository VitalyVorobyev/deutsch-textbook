import { Fragment, type ReactNode } from 'react';

/** A mark opens before a non-space and closes after one, on the same line; `**` is a mark of its own. */
const STRONG = String.raw`\*\*([^\s*](?:[^*\n]*[^\s*])?)\*\*`;
const STRONG_INSIDE = STRONG.replace('([^', '(?:[^');
const MARKS = new RegExp(
  String.raw`${STRONG}|\*([^\s*](?:(?:[^*\n]|${STRONG_INSIDE})*[^\s*])?)\*`,
  'g',
);

/**
 * The inline marks an author writes in an explanation: `*wenn*` is a German word or phrase in the
 * middle of a sentence in another language, `**…**` is stress. Everything else is printed as it
 * stands — above all the lone asterisk that marks an incorrect form (`never *getelefoniert`).
 *
 * The learner app and the editorial preview both render explanations through this function, so the
 * editor sees what the learner sees.
 */
export function emphasize(text: string): ReactNode {
  const out: ReactNode[] = [];
  let from = 0;
  for (const match of text.matchAll(MARKS)) {
    const [whole, strong, em] = match;
    if (match.index > from) out.push(text.slice(from, match.index));
    out.push(
      strong !== undefined ? (
        <strong key={match.index}>{strong}</strong>
      ) : (
        // A few authors stress a word of their own language this way; Cyrillic is never German.
        <em key={match.index} lang={/\p{Script=Cyrillic}/u.test(em!) ? undefined : 'de'}>
          {emphasize(em!)}
        </em>
      ),
    );
    from = match.index + whole.length;
  }
  if (from === 0) return text;
  if (from < text.length) out.push(text.slice(from));
  return <Fragment>{out}</Fragment>;
}
