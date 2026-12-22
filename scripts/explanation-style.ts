/**
 * Where the explanations still use the course's jargon (docs/authoring/explanation-style.md).
 *
 *   bun scripts/explanation-style.ts                          one count per pattern, whole corpus
 *   bun scripts/explanation-style.ts content/topics/a2        the counts for a folder or a file
 *   bun scripts/explanation-style.ts content/topics --files   the files with the most hits first
 *   bun scripts/explanation-style.ts <path> --lines [id]      every line, or one pattern's lines
 *
 * A hit is a candidate, not a defect: read the sentence before changing it.
 */
import { explanationStyleHits, STYLE_PATTERNS } from '@da/content/explanation-style';
import { repoRoot } from '@da/content/repo-root';

const args = process.argv.slice(2);
const at = args.indexOf('--lines');
const only =
  at >= 0 && STYLE_PATTERNS.some((p) => p.id === args[at + 1]) ? args[at + 1] : undefined;
const paths = args.filter((arg) => !arg.startsWith('--') && arg !== only);
const hits = explanationStyleHits(repoRoot(), paths.length ? paths : undefined);

if (at >= 0) {
  for (const hit of hits)
    if (!only || hit.id === only) console.log(`${hit.file}:${hit.line}  ${hit.id}  …${hit.text}…`);
} else if (args.includes('--files')) {
  const perFile = Map.groupBy(hits, (hit) => hit.file);
  for (const [file, list] of [...perFile].sort((a, b) => b[1].length - a[1].length))
    console.log(`${String(list.length).padStart(5)}  ${file}`);
} else {
  for (const { id, instead } of STYLE_PATTERNS)
    console.log(
      `${id.padEnd(12)} ${String(hits.filter((hit) => hit.id === id).length).padStart(5)}  → ${instead}`,
    );
}
