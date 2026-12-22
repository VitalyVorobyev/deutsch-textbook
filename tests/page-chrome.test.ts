/**
 * What every page's frame owes a keyboard and a screen reader (src/layouts/Base.astro): a way past
 * the header, and a navigation that says where the learner is. An `.astro` file has no renderer in
 * this suite, so the source is read.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');
const base = read('src/layouts/Base.astro');
const body = base.slice(base.indexOf('<body'));

describe('the page frame', () => {
  test('the first link of the page skips to the main content', () => {
    const first = /<a\s[^>]*?href="#([\w-]+)"[^>]*>\{t\('nav\.skip', 'de'\)\}<\/a>/.exec(body);
    expect(first).not.toBeNull();
    expect(body.indexOf('<a')).toBe(first!.index);
    // It appears when it is focused, and its target can take the focus.
    expect(first![0]).toContain('sr-only');
    expect(first![0]).toContain('focus:not-sr-only');
    expect(body).toMatch(new RegExp(`<main id="${first![1]}" tabindex="-1"`));
  });

  test('both renderings of the main navigation mark the current entry', () => {
    const navs = body.match(/<nav\s[\s\S]*?<\/nav>/g)!;
    expect(navs).toHaveLength(2);
    for (const nav of navs) expect(nav).toContain('aria-current={ariaCurrent(item)}');
  });

  test('the Üben tabs mark the current entry', () => {
    expect(read('src/components/UebenNav.astro')).toContain(
      "aria-current={tab.id === active ? 'page' : undefined}",
    );
  });
});
