/**
 * What this build knows about the official exam materials. Server-side only (.astro files).
 *
 * `public/exams/` exists only on a machine that holds the sources (ADR 0009), so whether a build
 * serves a manifest is settled when it is built. Asking for it at run time would answer the same
 * question with a 404 in every learner's console.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '@da/content/repo-root';
import { EXAM_MANIFEST_URL, parseExamManifest, type ExamManifest } from './exam-sim';

export function builtExamManifest(root: string = repoRoot()): ExamManifest | null {
  const file = join(root, 'public', EXAM_MANIFEST_URL);
  return existsSync(file) ? parseExamManifest(JSON.parse(readFileSync(file, 'utf8'))) : null;
}
