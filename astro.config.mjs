// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';
import { progressWriter } from './src/integrations/progress-writer';
import { audioBundle } from './src/integrations/audio-bundle';
import { pwa } from './src/integrations/pwa';
import { castNamesakes, castPortraits } from '@da/content/characters';
import { repoRoot } from '@da/content/repo-root';

// Astro prefixes redirect *sources* with the base but emits destinations
// literally, so subpath deployments (GitHub Pages) need the prefix here.
const base = process.env.BASE_PATH ?? '/';
/** @param {string} path */
const withBase = (path) => (base === '/' ? path : base.replace(/\/$/, '') + path);

export default defineConfig({
  // Cloudflare Pages serves at the root, so BASE_PATH is unset there and in
  // local dev. It stays supported because the Tauri shell and any subpath
  // mirror still need it, and `withBase` (src/lib/url.ts) is the one helper.
  site: process.env.SITE_URL ?? 'https://deutsch.vitavision.dev',
  base,
  // Static meta-refresh redirect pages — work on GitHub Pages and in the
  // Tauri shell. /vocab/<id> deck detail pages stay at their old URLs.
  redirects: {
    '/ueben': withBase('/ueben/karten'),
    // Flashcards live on one page: the two runs below it, the deck list folded on it.
    '/ueben/wiederholen': withBase('/ueben/karten/woerter'),
    '/ueben/formen': withBase('/ueben/karten/formen'),
    '/ueben/wortschatz': withBase('/ueben/karten#decks'),
    '/review': withBase('/ueben/karten/woerter'),
    '/training': withBase('/ueben/training'),
    '/vocab': withBase('/ueben/karten#decks'),
    // Leben in Deutschland moved under Prüfung; the simulator page merged into its level page.
    '/leben': withBase('/pruefung/leben'),
    '/leben/ueben': withBase('/pruefung/leben/ueben'),
    '/leben/fehler': withBase('/pruefung/leben/fehler'),
    '/leben/pruefung': withBase('/pruefung/leben/pruefung'),
    '/leben/fragen': withBase('/pruefung/leben/fragen'),
    '/leben/lernen': withBase('/pruefung/leben/lernen'),
    '/leben/lernen/[id]': withBase('/pruefung/leben/lernen/[id]'),
    '/pruefung/goethe-a1': withBase('/pruefung/a1'),
  },
  // Astro 7 changed the default to 'jsx', which strips the indentation after a
  // line-ending expression instead of collapsing it to a space — that silently
  // welded "{grammarA1.late}\n из них" into "5из них" on /about. Prose is the
  // product here, so keep the HTML-aware compression the articles were written
  // against rather than chasing every wrap point with {' '}.
  compressHTML: true,
  // pwa() last: it hashes what the other integrations emitted into the build id.
  integrations: [mdx(), react(), progressWriter(), audioBundle(), pwa()],
  vite: {
    plugins: [tailwindcss()],
    // The cast's portraits by speaker name, read from content/characters/ (src/lib/cast.ts).
    define: {
      __CAST_PORTRAITS__: JSON.stringify(castPortraits(repoRoot())),
      // The recordings where a cast name names somebody else, so no portrait is shown there.
      __CAST_NAMESAKES__: JSON.stringify(castNamesakes(repoRoot())),
    },
  },
});
