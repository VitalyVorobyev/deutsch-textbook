/**
 * The comparison a client-side lookup filter makes: a row's text and the query, both folded the
 * same way. Kept dependency-free so a page script can import it without pulling a schema into the
 * browser bundle.
 */

/**
 * Case folded, umlauts and accents dropped, ß spelt ss and punctuation turned into spaces, so
 * `uber` finds *über*, `strasse` finds *Straße* on a keyboard without them, and `auf akk` finds
 * *auf + Akk*.
 *
 * `ae`, `oe` and `ue` fold to the plain vowel as well, so `ueber`, `uber` and `über` are one key.
 * Every `e` goes, because *Rüebli* is typed `Rueebli`. That also joins a few words that only share
 * the letters (*neue*, *neu*): both sides are folded alike, so nothing is lost, and a prefix of a
 * word stays a prefix of its key. Dropping the marks makes ё an е and й an и; ґ becomes г, and an
 * apostrophe goes without leaving a space («пʼять», «п'ять»).
 */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/([aou])e+/g, '$1')
    .replace(/ґ/g, 'г')
    .replace(/['’ʼ`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Whether a row's search key holds the query at the start of a word: `wart` finds *warten*, and
 * the Russian `ждать` finds «ждать» without every «убеждать» and «обсуждать». An empty query
 * matches every row.
 */
export function matchesQuery(rowKey: string, query: string): boolean {
  const q = searchKey(query);
  return q === '' || ` ${rowKey}`.includes(` ${q}`);
}
