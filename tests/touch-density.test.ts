/**
 * The compact density belongs to a mouse. `sm:min-h-0` goes by width, and a tablet is as wide as a
 * laptop window; the `any-pointer: coarse` block in global.css restores 44 px, and only on elements
 * that carry `min-h-11`. So the block must exist, and every compact override must sit beside that
 * class. The geometry itself is `bun run app:audit`'s to measure.
 */
import { describe, expect, test } from 'bun:test';
import { Glob } from 'bun';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const COMPACT = /(?:^|\s)(?:sm|md|lg):min-h-(?:0|\d+|\[[^\]]+\])(?=\s|$)/;

/** The class lists of a source that make an element compact without naming its touch size. A list
 *  here ends at a quote or a line end, which no Tailwind class contains. */
function compactWithoutTouchSize(source: string): string[] {
  return source
    .split(/["'`\n]/)
    .filter((classes) => COMPACT.test(classes) && !/(?:^|\s)min-h-11(?=\s|$)/.test(classes));
}

describe('touch density', () => {
  test('the stylesheet restores the 44 px of min-h-11 for a coarse pointer', async () => {
    const css = await Bun.file(join(ROOT, 'src/styles/global.css')).text();
    const block = css.match(/@media \(any-pointer: coarse\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
    expect(block).toMatch(/\.min-h-11 \{\s*min-height: 2\.75rem;/);
    expect(block).toMatch(/\.min-w-11,[^{]*\{\s*min-width: 2\.75rem;/);
  });

  test('the check sees an override without the touch size', () => {
    expect(compactWithoutTouchSize('<a class="min-h-9 sm:min-h-0">')).toHaveLength(1);
    expect(compactWithoutTouchSize('<a class="min-h-11 sm:min-h-0">')).toEqual([]);
  });

  test('every compact override sits beside min-h-11', async () => {
    const found: string[] = [];
    for (const dir of ['src', 'packages']) {
      for await (const file of new Glob('**/*.{astro,tsx,ts}').scan(join(ROOT, dir))) {
        if (file.includes('node_modules')) continue;
        const source = await Bun.file(join(ROOT, dir, file)).text();
        found.push(...compactWithoutTouchSize(source).map((c) => `${dir}/${file}: ${c}`));
      }
    }
    expect(found).toEqual([]);
  });
});
