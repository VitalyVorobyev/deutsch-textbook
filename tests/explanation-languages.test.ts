/**
 * Every explanation string the app itself writes exists in all four explanation languages.
 *
 * The learner chooses the explanation language per profile (`en | ru | uk | de`,
 * docs/adrs/0005-explanation-languages.md). `pick()` and the `.lang-*` CSS fall back to English
 * for a missing `uk` or `de` half — a fallback meant for content that arrives wave by wave, not
 * for the app's own sentences. Without this guard a Ukrainian or German-medium learner reads
 * English across most of the app and no other gate notices: the type system accepted a
 * two-language record, and a page renders the same either way.
 *
 * Content (`content/`, `data/`) is out of scope here: its halves are held by the validator.
 * What this file holds is text authored inside `src/`:
 *
 * (a) every object literal with string-valued `en` and `ru` keys also has `uk` and `de`
 *     (this covers string records, inline `pick(lang, { … })` calls and `.astro` frontmatter),
 *     every `satisfies Record<…, { en: string; ru: string … }>` names all four as required, and
 *     no two-way `lang === 'ru' ? … : …` ternary picks between two languages;
 * (b) every `.astro` file carries at least as many literal-text `lang-ru`, `lang-uk` and
 *     `lang-de` elements as `lang-en` ones (an element whose content is only a `{data}`
 *     expression renders content, whose halves are the validator's business; an element left
 *     empty on purpose counts);
 * (c) every navigation hint has all four halves.
 */
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { langFieldProblems } from '@da/schema/langcheck';
import { NAV_HINTS } from '../src/lib/nav-hints';

const ROOT = join(import.meta.dir, '..');
const SRC = join(ROOT, 'src');
const LANGS = ['en', 'ru', 'uk', 'de'] as const;

/**
 * Objects allowed to stay incomplete, as `file:line`, each with the reason it cannot comply.
 * Keep it short: an entry here is a sentence some learner reads in English.
 */
const ALLOW = new Map<string, string>([]);

/** `.astro` files whose `lang-*` elements are not explanation halves, each with the reason. */
const ALLOW_ASTRO = new Map<string, string>([
  [
    'src/pages/pruefung/leben/lernen/[id].astro',
    'a glossary table: German and English columns always show, ru/uk are extra columns',
  ],
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(SRC);
const codeFiles = files.filter((f) => /\.(ts|tsx)$/.test(f) && !/\.(test|spec)\.tsx?$/.test(f));
const astroFiles = files.filter((f) => f.endsWith('.astro'));

interface Literal {
  line: number;
  keys: Map<string, boolean>; // key → value starts with a string literal
}

/**
 * A small JS lexer: walks strings, template literals and comments so that braces inside them do
 * not count, and records, for every `{ … }`, its top-level keys and whether each value starts
 * with a string literal. It does not understand regex literals; none in `src/` hold a quote or
 * brace that would derail it, and a derailment shows up as a nonsense violation, not a pass.
 */
function objectLiterals(src: string, lineOffset = 0): Literal[] {
  const out: Literal[] = [];
  // `nested` counts open ( and [ inside the object: their commas are not the object's.
  const stack: { line: number; keys: Map<string, boolean>; expectKey: boolean; nested: number }[] =
    [];
  let line = 1 + lineOffset;
  let i = 0;
  const n = src.length;

  const skipString = (quote: string) => {
    i++;
    while (i < n && src[i] !== quote) {
      if (src[i] === '\\') i++;
      else if (src[i] === '\n') line++;
      i++;
    }
    i++;
  };
  const skipTemplate = () => {
    i++;
    while (i < n && src[i] !== '`') {
      if (src[i] === '\\') i += 2;
      else if (src[i] === '$' && src[i + 1] === '{') {
        let depth = 1;
        i += 2;
        while (i < n && depth > 0) {
          if (src[i] === '{') depth++;
          else if (src[i] === '}') depth--;
          else if (src[i] === '\n') line++;
          else if (src[i] === "'" || src[i] === '"') {
            skipString(src[i]);
            continue;
          }
          i++;
        }
      } else {
        if (src[i] === '\n') line++;
        i++;
      }
    }
    i++;
  };
  const skipSpace = () => {
    for (;;) {
      if (src[i] === '\n') {
        line++;
        i++;
      } else if (src[i] === ' ' || src[i] === '\t' || src[i] === '\r') i++;
      else if (src.startsWith('//', i)) {
        while (i < n && src[i] !== '\n') i++;
      } else if (src.startsWith('/*', i)) {
        const end = src.indexOf('*/', i + 2);
        const stop = end === -1 ? n : end + 2;
        for (let k = i; k < stop; k++) if (src[k] === '\n') line++;
        i = stop;
      } else return;
    }
  };

  while (i < n) {
    const top = stack[stack.length - 1];
    if (top?.expectKey) {
      skipSpace();
      top.expectKey = false;
      const m = /^(?:([A-Za-z_$][\w$]*)|'([^']*)'|"([^"]*)")\s*:(?!:)/.exec(src.slice(i, i + 80));
      if (m) {
        const key = m[1] ?? m[2] ?? m[3];
        i += m[0].length;
        skipSpace();
        top.keys.set(key, src[i] === "'" || src[i] === '"' || src[i] === '`');
      }
      continue;
    }
    const c = src[i];
    if (c === '\n') {
      line++;
      i++;
    } else if (c === "'" || c === '"') skipString(c);
    else if (c === '`') skipTemplate();
    else if (src.startsWith('//', i) || src.startsWith('/*', i)) skipSpace();
    else if (c === '{') {
      stack.push({ line, keys: new Map(), expectKey: true, nested: 0 });
      i++;
    } else if (c === '}') {
      const obj = stack.pop();
      if (obj) out.push({ line: obj.line, keys: obj.keys });
      i++;
    } else if (c === ',' && top && top.nested === 0) {
      top.expectKey = true;
      i++;
    } else if (top && (c === '(' || c === '[')) {
      top.nested++;
      i++;
    } else if (top && (c === ')' || c === ']')) {
      top.nested--;
      i++;
    } else i++;
  }
  return out;
}

function missingHalves(obj: Literal): string[] {
  if (!obj.keys.get('en') || !obj.keys.get('ru')) return [];
  return LANGS.filter((l) => !obj.keys.has(l));
}

function frontmatter(src: string): { body: string; offset: number } {
  const m = /^---\n([\s\S]*?)\n---/.exec(src);
  return m ? { body: m[1], offset: 1 } : { body: '', offset: 0 };
}

describe('explanation strings in src/ exist in en, ru, uk and de', () => {
  test('the scan sees the code it is meant to see', () => {
    // A silently empty listing would pass by measuring nothing.
    expect(codeFiles.length).toBeGreaterThan(100);
    expect(astroFiles.length).toBeGreaterThan(50);
    const sample = objectLiterals(
      "const UI = { a: { en: 'x', ru: 'y' }, b: pick(lang, { en: `n ${k}`, ru: 'z', uk: 'u' }) };",
    );
    expect(sample.map(missingHalves).filter((m) => m.length)).toEqual([['uk', 'de'], ['de']]);
  });

  test('(a) every string record and inline pick names all four languages', () => {
    const problems: string[] = [];
    const scan = (file: string, body: string, offset: number) => {
      const rel = relative(ROOT, file);
      for (const obj of objectLiterals(body, offset)) {
        const missing = missingHalves(obj);
        const at = `${rel}:${obj.line}`;
        if (missing.length && !ALLOW.has(at)) problems.push(`${at} lacks ${missing.join(', ')}`);
      }
    };
    for (const f of codeFiles) scan(f, readFileSync(f, 'utf8'), 0);
    for (const f of astroFiles) {
      const { body, offset } = frontmatter(readFileSync(f, 'utf8'));
      scan(f, body, offset);
    }
    expect(problems).toEqual([]);
  });

  test('(a) a typed record requires all four halves', () => {
    const problems: string[] = [];
    for (const f of [...codeFiles, ...astroFiles]) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/satisfies\s+Record<[^,]+,\s*\{([^}]*)\}\s*>/g)) {
        const body = m[1];
        if (!/\ben\s*:\s*string/.test(body)) continue;
        const lacking = LANGS.filter((l) => !new RegExp(`\\b${l}\\s*:\\s*string`).test(body));
        if (lacking.length) {
          const line = src.slice(0, m.index).split('\n').length;
          problems.push(`${relative(ROOT, f)}:${line} requires no ${lacking.join(', ')}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  test('(a) no two-way language ternary over sentences', () => {
    const problems: string[] = [];
    for (const f of [...codeFiles, ...astroFiles]) {
      const src = readFileSync(f, 'utf8');
      // A branch that is a sentence (a quoted string with a space in it): one language gets it,
      // every other language gets the other branch. `lang === 'en' ? s : …` choosing a decimal
      // separator, or a `lang` attribute, is not text and does not match.
      for (const m of src.matchAll(
        /\blang\s*===\s*['"](ru|en|uk|de)['"]\s*\?\s*(['"`])[^'"`]*\s[^'"`]*\2/g,
      )) {
        const line = src.slice(0, m.index).split('\n').length;
        problems.push(`${relative(ROOT, f)}:${line}`);
      }
    }
    expect(problems).toEqual([]);
  });

  test('(b) every literal lang-en element in an .astro file has ru, uk and de siblings', () => {
    const problems: string[] = [];
    const el = /<(\w+)\b[^>]*\bclass="[^"]*\blang-(en|ru|uk|de)\b[^"]*"[^>]*>/g;
    for (const f of astroFiles) {
      const src = readFileSync(f, 'utf8');
      const counts: Record<string, number> = { en: 0, ru: 0, uk: 0, de: 0 };
      for (const m of src.matchAll(el)) {
        const start = m.index + m[0].length;
        const end = src.indexOf(`</${m[1]}>`, start);
        const inner = src.slice(start, end === -1 ? undefined : end);
        // Drop {expressions} (balanced) and tags: what is left is text the file itself wrote.
        let text = '';
        let depth = 0;
        for (const ch of inner) {
          if (ch === '{') depth++;
          else if (ch === '}') depth--;
          else if (depth === 0) text += ch;
        }
        text = text.replace(/<[^>]*>/g, '');
        // An element left empty on purpose is a half too: under `de` an empty `lang-de` hides
        // the EN fallback where the German beside it already is the explanation.
        if (/\p{L}/u.test(text) || inner.trim() === '') counts[m[2]]++;
      }
      if (ALLOW_ASTRO.has(relative(ROOT, f))) continue;
      // At least as many of each as of `lang-en`: an extra, empty `lang-de` beside a `{data}`
      // title hides its EN gloss under `de` and has no literal EN sibling to pair with.
      if (LANGS.some((l) => counts[l] < counts.en)) {
        problems.push(`${relative(ROOT, f)} ${LANGS.map((l) => `${l}=${counts[l]}`).join(' ')}`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('(c) navigation hints', () => {
  test('every hint has all four halves', () => {
    const empty = Object.entries(NAV_HINTS).flatMap(([key, hint]) =>
      LANGS.filter((lang) => !(hint as Record<string, string>)[lang]?.trim()).map(
        (lang) => `${key}.${lang}`,
      ),
    );
    expect(empty).toEqual([]);
  });

  test('every half keeps to its alphabet', () => {
    expect(langFieldProblems(NAV_HINTS)).toEqual([]);
  });
});
