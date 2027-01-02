/**
 * The learner app's layout rules, measured in a real browser at three form factors.
 *
 * WHY THIS EXISTS AND WHY IT IS NOT A `bun test`. Every rule below is about geometry after CSS:
 * whether a table leaves the viewport, how tall a hit area really is, whether a page fits a
 * laptop window. None of it is visible to `validate`, `astro check`, the linter or the types, and
 * the unit suite must not depend on a Chromium. It measures the BUILT site (`dist/`, served as a
 * static host serves it), never the dev server, whose layout differs in what it injects.
 *
 *   bunx playwright install chromium     # once
 *   bun run build
 *   bun run app:audit                    # report only, exit 0
 *   bun run app:audit --strict           # exit 1 when anything is found
 *   bun run app:audit --chromium <path>  # when the installed Chromium is not the pinned one
 *   bun run app:audit --shots /tmp/shots --dark --pages /referenz,/progress
 *
 * WHAT IT MEASURES, per page × viewport (390×844, 768×1024, 1440×760):
 *
 *   overflow     the document is wider than the viewport, or an element's right edge leaves it
 *                outside a deliberately scrollable container
 *   scroll       a `overflow-x: auto` container that really scrolls sideways; `scroll-sticky` when
 *                its first column stays put (a paradigm grid read on purpose), `scroll` when not
 *   touch        interactive elements shorter than 44 CSS px, or narrower than 24 (a short word is
 *                narrow by nature), at 390 and 768; inline links inside running prose excluded; one repeated component is one finding with a count
 *   one-screen   at 1440×760 the overview pages (Heute, Karten, Referenz, Fortschritt) must not
 *                scroll; long content pages are exempt
 *   cramped      a table whose neighbouring cells have less than 8 px between their contents
 *   clipped      a heading, button or link whose ellipsis really truncates
 *   covered      a fixed or sticky bar that sits on top of the last content at the bottom of a phone
 *   console      console errors, failed requests, HTTP errors
 *
 * The learner is seeded through the app's own storage shape (a named profile, read topics, graded
 * cards due now and later, attempts, a session log), so pages render their working state. A page
 * that still shows its empty state is named in the final lines.
 */
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const has = (name: string) => args.includes(`--${name}`);

const strict = has('strict');
const dark = has('dark');
const shotsDir = flag('shots') ?? join(tmpdir(), `app-audit-shots-${process.pid}`);
const onlyPages = flag('pages')?.split(',');

const VIEWPORTS = [
  { name: '390', width: 390, height: 844, touch: true },
  { name: '768', width: 768, height: 1024, touch: true },
  { name: '1440', width: 1440, height: 760, touch: false },
] as const;

interface AuditPage {
  /** shown in the report */
  name: string;
  path: string;
  /** an overview page: at 1440×760 it must fit one screen */
  oneScreen?: boolean;
  /** click this tab after load and audit the result as a second state of the same page */
  tab?: RegExp;
}

const PAGES: AuditPage[] = [
  { name: 'Heute', path: '/', oneScreen: true },
  { name: 'Themen', path: '/topics' },
  { name: 'Thema A2', path: '/topics/a2/perfekt-haben-sein' },
  { name: 'Thema A2 · Übungen', path: '/topics/a2/perfekt-haben-sein', tab: /Übungen|Exercises/ },
  { name: 'Karten', path: '/ueben/karten', oneScreen: true },
  { name: 'Karten · Wörter', path: '/ueben/karten/woerter' },
  { name: 'Training', path: '/ueben/training' },
  { name: 'Prüfung', path: '/pruefung' },
  { name: 'Entdecken', path: '/entdecken' },
  { name: 'Entdecken · Lesetexte', path: '/entdecken/lesetexte', oneScreen: true },
  { name: 'Entdecken · Stück', path: '/entdecken/b1/der-verein' },
  { name: 'Fortschritt', path: '/progress', oneScreen: true },
  { name: 'Referenz', path: '/referenz', oneScreen: true },
  { name: 'Referenz · Zeitformen', path: '/referenz/zeitformen' },
  { name: 'Referenz · Präpositionen', path: '/referenz/praepositionen' },
  { name: 'Referenz · Adjektivendungen', path: '/referenz/adjektivendungen' },
  { name: 'Referenz · Passiv', path: '/referenz/passiv' },
  { name: 'Referenz · Wortstellung', path: '/referenz/wortstellung' },
  { name: 'Referenz · Satzverbindungen', path: '/referenz/satzverbindungen' },
  { name: 'Referenz · Stammformen', path: '/referenz/verbformen' },
  { name: 'Referenz · kasus-praepositionen', path: '/referenz/kasus-praepositionen' },
  { name: 'Referenz · briefe', path: '/referenz/briefe' },
  { name: 'Referenz · lassen', path: '/referenz/lassen' },
  { name: 'Referenz · wortnetze', path: '/referenz/wortnetze' },
  { name: 'Referenz · da-wo-woerter', path: '/referenz/da-wo-woerter' },
  { name: 'Referenz · zahlen-datum-zeit', path: '/referenz/zahlen-datum-zeit' },
  { name: 'Referenz · rektion', path: '/referenz/rektion' },
  { name: 'Referenz · redemittel', path: '/referenz/redemittel' },
  { name: 'Referenz · kollokationen', path: '/referenz/kollokationen' },
  { name: 'Über', path: '/about' },
  { name: 'Konto', path: '/konto' },
  { name: 'Session', path: '/session' },
];

type FindingType =
  | 'overflow'
  | 'scroll'
  | 'scroll-sticky'
  | 'touch'
  | 'one-screen'
  | 'cramped'
  | 'clipped'
  | 'covered'
  | 'console';

interface Finding {
  type: FindingType;
  page: string;
  viewport: string;
  detail: string;
  count: number;
}

// ---------------------------------------------------------------------------
// Server — the built dist/, through the repo's own static server
// ---------------------------------------------------------------------------

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

async function startServer(): Promise<{ base: string; child: ChildProcess }> {
  const port = await freePort();
  const child = spawn('bun', ['scripts/serve-dist.ts', '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', () => {});
  child.stderr?.on('data', (c: Buffer) => process.stderr.write(c));
  const base = `http://localhost:${port}`;
  const deadline = Date.now() + 20_000;
  for (;;) {
    if (Date.now() > deadline) {
      child.kill();
      throw new Error(`dist/ did not answer on ${base} within 20 s — run \`bun run build\` first`);
    }
    try {
      const html = await fetch(`${base}/`, { signal: AbortSignal.timeout(2_000) }).then((r) =>
        r.text(),
      );
      if (html.includes('Deutsch')) return { base, child };
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
}

// ---------------------------------------------------------------------------
// The seed: a learner with history, written in the app's storage shape
// ---------------------------------------------------------------------------

interface CardDef {
  id: string;
  deckId: string;
}
interface SetDef {
  setId: string;
  topicId?: string;
  level?: string;
  items: { id: string; type?: string }[];
}

function newestJson<T>(prefix: string): T {
  const dir = join(process.cwd(), 'dist', 'data');
  const file = readdirSync(dir).find((f) => f.startsWith(prefix) && f.endsWith('.json'));
  if (!file) throw new Error(`dist/data/${prefix}*.json is missing — run \`bun run build\``);
  return JSON.parse(readFileSync(join(dir, file), 'utf8')) as T;
}

interface Seed {
  cards: Record<string, unknown>;
  attempts: unknown[];
  topics: Record<string, unknown>;
  sessions: unknown[];
}

function buildSeed(): Seed {
  const DAY = 86_400_000;
  const now = Date.now();
  const cardDefs = newestJson<CardDef[]>('cards-');
  const sets = newestJson<SetDef[]>('sets-');

  // A dozen cards from each of the first dozen decks: some due now, some later.
  const perDeck = new Map<string, CardDef[]>();
  for (const c of cardDefs) {
    const list = perDeck.get(c.deckId) ?? [];
    if (list.length < 12) list.push(c);
    perDeck.set(c.deckId, list);
  }
  const cards: Record<string, unknown> = {};
  let n = 0;
  for (const list of [...perDeck.values()].slice(0, 12)) {
    for (const c of list) {
      const dueIn = n % 3 === 0 ? 4 : -1;
      cards[c.id] = {
        due: new Date(now + dueIn * DAY).toISOString(),
        stability: 6,
        difficulty: 5,
        elapsed_days: 3,
        scheduled_days: 5,
        learning_steps: 0,
        reps: 3,
        lapses: n % 7 === 0 ? 1 : 0,
        state: 2,
        last_review: new Date(now - 3 * DAY).toISOString(),
        introducedAt: '2020-01-01',
      };
      n++;
    }
  }

  const topics: Record<string, unknown> = {};
  const attempts: unknown[] = [];
  let a = 0;
  for (const s of sets) {
    const level = (s.level ?? s.setId.split('/')[0] ?? '').toLowerCase();
    if (level !== 'a1' && level !== 'a2') continue;
    if (s.topicId) topics[s.topicId] = { readAt: now - (3 + (a % 20)) * DAY };
    // The first topic is worked through and, at three answers in four, not mastered: Heute then
    // names it beside the next topic, which is the taller state of that card.
    const items = s.topicId === 'erste-schritte' ? s.items : s.items.slice(0, 3);
    for (const item of items) {
      attempts.push({
        setId: s.setId,
        itemId: item.id,
        itemType: item.type ?? 'cloze',
        correct: a % 4 !== 0,
        given: 'x',
        evidence: 'verified',
        ts: now - (1 + (a % 14)) * DAY,
      });
      a++;
    }
  }

  const sessions = Array.from({ length: 9 }, (_, i) => ({
    date: new Date(now - (i + 1) * DAY).toISOString().slice(0, 10),
    reviewed: 18 + i,
    trained: 10,
    ts: now - (i + 1) * DAY,
  }));
  return { cards, attempts, topics, sessions };
}

const PROFILE = { id: 'audit', label: 'Audit', db: 'deutsch-atlas--audit' };

/** Profile in localStorage before any script runs; progress in IndexedDB once, from a stub page. */
async function seedContext(ctx: BrowserContext, base: string, seed: Seed): Promise<void> {
  await ctx.addInitScript(
    ({ profile, theme }) => {
      localStorage.setItem('da:profile', profile.id);
      localStorage.setItem('da:profiles', JSON.stringify([profile]));
      localStorage.setItem('da:theme', theme);
    },
    { profile: PROFILE, theme: dark ? 'dark' : 'light' },
  );
  const page = await ctx.newPage();
  await page.route('**/__seed', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>seed</title>' }),
  );
  await page.goto(`${base}/__seed`);
  await page.evaluate(
    async ({ profile, seed: data }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(profile.db);
        open.onupgradeneeded = () => open.result.createObjectStore('progress');
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const entries: [string, unknown][] = [
        ['profile', { id: profile.id, label: profile.label, createdAt: Date.now() }],
        ['cards', data.cards],
        ['attempts', data.attempts],
        ['topics', data.topics],
        ['sessions', data.sessions],
      ];
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('progress', 'readwrite');
        for (const [key, value] of entries) tx.objectStore('progress').put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { profile: PROFILE, seed },
  );
  await page.close();
}

// ---------------------------------------------------------------------------
// The measurement, run inside the page
// ---------------------------------------------------------------------------

interface RawMeasure {
  docWidth: number;
  docClient: number;
  docHeight: number;
  offenders: { sel: string; text: string; right: number }[];
  scrollers: { sel: string; sw: number; cw: number; sticky: boolean }[];
  targets: { sel: string; text: string; w: number; h: number }[];
  cramped: { sel: string; text: string; gap: number }[];
  clipped: { sel: string; text: string }[];
  covers: { sel: string; height: number; overlap: number }[];
  empty: string | null;
}

async function measure(page: Page): Promise<RawMeasure> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;

    const label = (el: Element): string => {
      const cls = [...el.classList]
        .filter((c) => !c.includes(':'))
        .slice(0, 3)
        .map((c) => `.${c}`)
        .join('');
      return `${el.tagName.toLowerCase()}${cls}`;
    };
    const textOf = (el: Element) =>
      (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.textContent || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40);
    const visible = (el: Element): boolean => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0)
        return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const clippedByAncestor = (el: Element): boolean => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.overflowX !== 'visible') return true;
      }
      return false;
    };
    const fixedAncestor = (el: Element): boolean => {
      for (let p: Element | null = el; p; p = p.parentElement) {
        if (getComputedStyle(p).position === 'fixed') return true;
      }
      return false;
    };

    // Horizontal overflow of elements outside any clipping container.
    const offenders: RawMeasure['offenders'] = [];
    const scrollers: RawMeasure['scrollers'] = [];
    const targets: RawMeasure['targets'] = [];
    const clipped: RawMeasure['clipped'] = [];

    // Room between neighbouring cells of a table laid out as columns. A row of a stacked table on a
    // phone is a block and has no neighbours; nor has a row laid out as a grid, whose gap is its own.
    const cramped: RawMeasure['cramped'] = [];
    for (const table of document.querySelectorAll('table')) {
      if (!visible(table)) continue;
      let gap = Infinity;
      for (const row of table.rows) {
        if (getComputedStyle(row).display !== 'table-row') continue;
        for (let i = 1; i < row.cells.length; i++) {
          const left = getComputedStyle(row.cells[i - 1]!);
          const right = getComputedStyle(row.cells[i]!);
          const spacing =
            left.borderCollapse === 'separate' ? parseFloat(left.borderSpacing) || 0 : 0;
          gap = Math.min(
            gap,
            parseFloat(left.paddingRight) + parseFloat(right.paddingLeft) + spacing,
          );
        }
      }
      if (gap < 8) cramped.push({ sel: label(table), text: textOf(table), gap });
    }

    for (const el of document.body.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none') continue;
      const r = el.getBoundingClientRect();

      if (
        (cs.overflowX === 'auto' || cs.overflowX === 'scroll') &&
        el.scrollWidth > el.clientWidth + 1 &&
        r.width > 0
      ) {
        const firstRow = el.querySelector('tr');
        const sticky =
          !!firstRow &&
          [...firstRow.children].some((c) => getComputedStyle(c).position === 'sticky');
        scrollers.push({ sel: label(el), sw: el.scrollWidth, cw: el.clientWidth, sticky });
      }

      if (
        r.width > 0 &&
        r.height > 0 &&
        r.right > vw + 1 &&
        !clippedByAncestor(el) &&
        !fixedAncestor(el) &&
        !el.closest('.sr-only, [aria-hidden="true"]') &&
        cs.visibility !== 'hidden'
      ) {
        offenders.push({ sel: label(el), text: textOf(el), right: Math.round(r.right) });
      }

      if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
        if (
          el.closest('h1, h2, h3, h4, button, a, summary, [role="tab"]') ||
          /^H\d$/.test(el.tagName)
        ) {
          clipped.push({ sel: label(el), text: textOf(el) });
        }
      }
    }

    // Touch targets.
    const interactive = document.body.querySelectorAll(
      'a[href], button, summary, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"]',
    );
    for (const el of interactive) {
      if (!visible(el) || el.closest('.sr-only')) continue;
      let box = el.getBoundingClientRect();
      if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
        const lab = el.closest('label');
        if (lab) box = lab.getBoundingClientRect();
      }
      if (
        (el.tagName === 'A' || el.tagName === 'BUTTON') &&
        getComputedStyle(el).display.startsWith('inline')
      ) {
        const parent = el.parentElement;
        const own = (el.textContent ?? '').trim().length;
        if (parent && (parent.textContent ?? '').trim().length > own + 8) continue;
      }
      if (box.height < 44 || box.width < 24) {
        targets.push({
          sel: label(el),
          text: textOf(el),
          w: Math.round(box.width),
          h: Math.round(box.height),
        });
      }
    }

    // Fixed or sticky bars at the bottom, against the last content.
    const covers: RawMeasure['covers'] = [];
    const bars = [...document.body.querySelectorAll('*')].filter((el) => {
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'sticky') return false;
      if (el.closest('table')) return false;
      const r = el.getBoundingClientRect();
      return visible(el) && r.top > vh / 2 && r.bottom >= vh - 2 && r.height < vh / 2;
    });
    if (bars.length) {
      window.scrollTo(0, document.documentElement.scrollHeight);
      let lastBottom = 0;
      for (const el of document.body.querySelectorAll('main *, footer *')) {
        if (!visible(el) || fixedAncestor(el)) continue;
        if (el.children.length === 0 && (el.textContent ?? '').trim()) {
          lastBottom = Math.max(lastBottom, el.getBoundingClientRect().bottom);
        }
      }
      for (const bar of bars) {
        const r = bar.getBoundingClientRect();
        if (lastBottom > r.top + 1) {
          covers.push({
            sel: label(bar),
            height: Math.round(r.height),
            overlap: Math.round(lastBottom - r.top),
          });
        }
      }
      window.scrollTo(0, 0);
    }

    const emptyHint =
      /noch keine|no .* yet|ещё нет|ще немає|first-run|Wie heißt du|Who is learning/i;
    const main = (document.querySelector('main') as HTMLElement | null)?.innerText ?? '';
    const empty = emptyHint.test(main.slice(0, 600))
      ? main.slice(0, 80).replace(/\s+/g, ' ')
      : null;

    return {
      docWidth: document.documentElement.scrollWidth,
      docClient: vw,
      docHeight: document.documentElement.scrollHeight,
      offenders,
      scrollers,
      targets,
      cramped,
      clipped,
      covers,
      empty,
    };
  });
}

// ---------------------------------------------------------------------------
// Grouping and reporting
// ---------------------------------------------------------------------------

const findings: Finding[] = [];
const emptyPages = new Set<string>();

function add(type: FindingType, page: string, viewport: string, detail: string, count = 1): void {
  findings.push({ type, page, viewport, detail, count });
}

/** One repeated component is one finding with a count. */
function group<T>(items: T[], key: (item: T) => string): { key: string; first: T; n: number }[] {
  const map = new Map<string, { key: string; first: T; n: number }>();
  for (const item of items) {
    const k = key(item);
    const hit = map.get(k);
    if (hit) hit.n++;
    else map.set(k, { key: k, first: item, n: 1 });
  }
  return [...map.values()];
}

function record(
  def: AuditPage,
  vp: (typeof VIEWPORTS)[number],
  m: RawMeasure,
  label: string,
): void {
  const v = vp.name;
  if (m.docWidth > m.docClient + 1) {
    add('overflow', label, v, `document ${m.docWidth}px wide in a ${m.docClient}px viewport`);
  }
  for (const g of group(m.offenders, (o) => o.sel).slice(0, 8)) {
    add('overflow', label, v, `${g.first.sel} "${g.first.text}" reaches x=${g.first.right}`, g.n);
  }
  for (const g of group(m.scrollers, (s) => s.sel)) {
    add(
      g.first.sticky ? 'scroll-sticky' : 'scroll',
      label,
      v,
      `${g.first.sel} scrolls sideways (${g.first.sw}px in ${g.first.cw}px)`,
      g.n,
    );
  }
  if (vp.touch) {
    for (const g of group(m.targets, (t) => t.sel)) {
      const size = (pick: (t: RawMeasure['targets'][number]) => number) =>
        Math.min(...m.targets.filter((t) => t.sel === g.key).map(pick));
      add(
        'touch',
        label,
        v,
        `${g.first.sel} "${g.first.text}" min ${size((t) => t.w)}×${size((t) => t.h)}`,
        g.n,
      );
    }
  }
  if (vp.name === '1440' && def.oneScreen && m.docHeight > vp.height + 1) {
    add('one-screen', label, v, `document ${m.docHeight}px tall, window ${vp.height}px`);
  }
  for (const g of group(m.cramped, (c) => c.sel)) {
    add(
      'cramped',
      label,
      v,
      `${g.first.sel} "${g.first.text}" has ${g.first.gap} px between columns`,
      g.n,
    );
  }
  for (const g of group(m.clipped, (c) => c.sel)) {
    add('clipped', label, v, `${g.first.sel} "${g.first.text}" truncated by ellipsis`, g.n);
  }
  if (vp.name === '390') {
    for (const c of m.covers) {
      add(
        'covered',
        label,
        v,
        `${c.sel} (${c.height}px) covers ${c.overlap}px of the last content`,
      );
    }
  }
  if (m.empty) emptyPages.add(`${def.name}: "${m.empty}"`);
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function auditPage(
  ctx: BrowserContext,
  base: string,
  def: AuditPage,
  vp: (typeof VIEWPORTS)[number],
): Promise<void> {
  const page = await ctx.newPage();
  await page.setViewportSize({ width: vp.width, height: vp.height });
  const problems = new Set<string>();
  page.on('console', (msg) => {
    // Chromium echoes every failed load as a console error; the response listener names the URL.
    if (msg.type() === 'error' && !msg.text().startsWith('Failed to load resource')) {
      problems.add(`console: ${msg.text().slice(0, 120)}`);
    }
  });
  page.on('pageerror', (e) => problems.add(`pageerror: ${e.message.slice(0, 120)}`));
  page.on('requestfailed', (r) => {
    // A media preload the page cancels on its own is not a failure.
    if (!r.failure()?.errorText.includes('ABORTED'))
      problems.add(`failed: ${r.url().slice(0, 100)}`);
  });
  page.on('response', (r) => {
    // `/api/` is the Worker's, which a static host does not run: a 404 there is not the app's.
    if (r.status() >= 400 && !new URL(r.url()).pathname.startsWith('/api/'))
      problems.add(`HTTP ${r.status()}: ${r.url().slice(0, 100)}`);
  });

  await page.goto(`${base}${def.path}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);

  if (def.tab) {
    const tab = page
      .getByRole('tab', { name: def.tab })
      .or(page.getByRole('link', { name: def.tab }))
      .first();
    if (await tab.count()) {
      await tab.click();
      await page.waitForTimeout(600);
    }
  }

  const label = def.name;
  const measured = await measure(page);
  record(def, vp, measured, label);
  for (const p of problems) add('console', label, vp.name, p);

  mkdirSync(shotsDir, { recursive: true });
  // Chromium drops the touch emulation while it takes a full-page shot, and the picture would show
  // the mouse's density. A window as tall as the page keeps it.
  if (vp.touch) {
    await page.setViewportSize({
      width: vp.width,
      height: Math.max(vp.height, measured.docHeight),
    });
  }
  await page.screenshot({
    path: join(shotsDir, `${slug(label)}-${vp.name}.png`),
    fullPage: !vp.touch,
  });
  await page.close();
}

function printReport(): void {
  const rows = [...findings].sort(
    (a, b) =>
      a.page.localeCompare(b.page) ||
      Number(a.viewport) - Number(b.viewport) ||
      a.type.localeCompare(b.type),
  );
  let current = '';
  for (const f of rows) {
    const head = `${f.page} @ ${f.viewport}`;
    if (head !== current) {
      console.log(`\n${head}`);
      current = head;
    }
    const n = f.count > 1 ? ` ×${f.count}` : '';
    console.log(`  ${f.type.padEnd(13)} ${f.detail}${n}`);
  }

  console.log(
    '\n--- touch components at 390, across pages (distinct selector: pages, instances) ---',
  );
  const byComponent = new Map<string, { pages: Set<string>; n: number; sample: string }>();
  for (const f of findings.filter((x) => x.type === 'touch' && x.viewport === '390')) {
    const key = f.detail.split(' "')[0] ?? f.detail;
    const hit = byComponent.get(key) ?? { pages: new Set<string>(), n: 0, sample: f.detail };
    hit.pages.add(f.page);
    hit.n += f.count;
    byComponent.set(key, hit);
  }
  for (const [key, v] of [...byComponent].sort((a, b) => b[1].n - a[1].n)) {
    console.log(
      `  ${String(v.pages.size).padStart(2)} pages ${String(v.n).padStart(4)}×  ${key}  e.g. ${v.sample.slice(key.length)}`,
    );
  }

  console.log('\n--- counts (findings; instances in brackets) ---');
  const types: FindingType[] = [
    'overflow',
    'scroll',
    'scroll-sticky',
    'touch',
    'one-screen',
    'cramped',
    'clipped',
    'covered',
    'console',
  ];
  console.log(`${'type'.padEnd(14)}${VIEWPORTS.map((v) => v.name.padStart(12)).join('')}`);
  for (const t of types) {
    const cells = VIEWPORTS.map((v) => {
      const hit = findings.filter((f) => f.type === t && f.viewport === v.name);
      const inst = hit.reduce((s, f) => s + f.count, 0);
      return `${hit.length} [${inst}]`.padStart(12);
    });
    console.log(`${t.padEnd(14)}${cells.join('')}`);
  }
  console.log(`\nscreenshots: ${shotsDir}`);
  console.log(
    emptyPages.size
      ? `pages still showing an empty state:\n  ${[...emptyPages].join('\n  ')}`
      : 'no page showed an empty state',
  );
}

const { base, child } = await startServer();
let browser: Browser | undefined;
try {
  browser = await chromium.launch({ executablePath: flag('chromium') });
  const seed = buildSeed();
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.touch,
      colorScheme: dark ? 'dark' : 'light',
      serviceWorkers: 'block',
    });
    await seedContext(ctx, base, seed);
    for (const def of PAGES) {
      if (onlyPages && !onlyPages.includes(def.path)) continue;
      await auditPage(ctx, base, def, vp);
    }
    await ctx.close();
  }
} finally {
  await browser?.close();
  child.kill();
}

printReport();
if (strict) {
  const real = findings.filter((f) => f.type !== 'scroll-sticky');
  if (real.length) process.exit(1);
}
