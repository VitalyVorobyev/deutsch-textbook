/**
 * The units a level is planned to have, read off the section headings of its curriculum contract
 * (`### B2.3 · \`gesundheit-lebensstil\` — Gesundheit & Lebensstil`). The contract is the only place
 * that names a unit before it has files, so an unfinished level is counted against it and never
 * against a number typed somewhere else.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './repo-root.ts';

export interface ContractedUnit {
  id: string;
  title_de: string;
}

const readContract = (root: string) => readFileSync(join(root, 'docs/curriculum/b1-b2.md'), 'utf8');

/**
 * The B2 topics that are on the path without a number, read off the entries of the section
 * "Beyond the contract" (`**\`untrennbare-vorsilben\` — Untrennbare Vorsilben.**`).
 */
export function b2UnitsBeyondContract(root = repoRoot()): ContractedUnit[] {
  const section = /^### Beyond the contract\n([\s\S]*?)(?=^### )/m.exec(readContract(root))?.[1];
  if (!section) throw new Error('docs/curriculum/b1-b2.md: no section "Beyond the contract"');
  return [...section.matchAll(/^\*\*`([a-z0-9-]+)` — (.+?)\.\*\*/gm)].map(([, id, title]) => ({
    id: id!,
    title_de: title!,
  }));
}

export function contractedB2Units(root = repoRoot()): ContractedUnit[] {
  const contract = readContract(root);
  const headings = [...contract.matchAll(/^### B2\.(\d+)(.*)$/gm)];
  return headings.map(([line, number, rest], i) => {
    const unit = /^ · `([a-z0-9-]+)` — (.+)$/.exec(rest!);
    // A heading that is skipped or read twice would change the published count without a word.
    if (Number(number) !== i + 1 || !unit)
      throw new Error(`docs/curriculum/b1-b2.md: unit ${i + 1} expected, found "${line}"`);
    return { id: unit[1]!, title_de: unit[2]!.trim() };
  });
}
