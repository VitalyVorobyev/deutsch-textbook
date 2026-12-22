/**
 * The shared queue (ADR 0014): findings, requests and questions between the owner and Claude, in
 * `data/redaktion-queue.yaml`. Redaktion, `bun run queue` and Tonwerk's Hörprobe (through
 * `apps/tonwerk/scripts/queue-bridge.ts`) write it through here, so ids, order and bytes come out
 * the same whoever writes.
 *
 * A queue write touches no content, so it never invalidates the content graph.
 */
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import {
  queueSchema,
  type Queue,
  type QueueEntry,
  type QueueTarget,
  QUEUE_PARTIES,
  QUEUE_TYPES,
} from '@da/schema';
import { ELEMENT_KINDS } from './elements';
import type { ContentGraph } from './graph';

export const QUEUE_FILE = join('data', 'redaktion-queue.yaml');

type Party = (typeof QUEUE_PARTIES)[number];
type QueueType = (typeof QUEUE_TYPES)[number];

export function loadQueue(root: string): Queue {
  const path = join(root, QUEUE_FILE);
  if (!existsSync(path)) return { version: 1, entries: [] };
  return queueSchema.parse(YAML.parse(readFileSync(path, 'utf8')) ?? { version: 1, entries: [] });
}

/**
 * Entries in id order and the report ledger sorted, so two writers produce the same bytes and a
 * diff shows only what moved. The ledger is written only once it holds an id.
 */
export function serializeQueue(queue: Queue): string {
  const entries = [...queue.entries].sort((a, b) => idNumber(a.id) - idNumber(b.id));
  const filed = [...new Set(queue.reports_filed ?? [])].sort();
  const last = highestId(queue);
  return (
    '# Findings, requests and questions between the owner and Claude (ADR 0014). Written by\n' +
    '# Redaktion and by `bun run queue`; `waiting` says whose turn it is, and a resolved entry is\n' +
    '# deleted.\n' +
    YAML.stringify(
      {
        version: 1,
        ...(last ? { last_id: formatId(last) } : {}),
        entries,
        ...(filed.length ? { reports_filed: filed } : {}),
      },
      { lineWidth: 0 },
    )
  );
}

const idNumber = (id: string): number => Number(id.slice(2));
const formatId = (n: number): string => `q-${String(n).padStart(4, '0')}`;
/** The highest id ever given out: the stored one, or a higher one an entry already carries. */
const highestId = (queue: Queue): number =>
  Math.max(0, idNumber(queue.last_id ?? 'q-0'), ...queue.entries.map((e) => idNumber(e.id)));
const nextId = (queue: Queue): string => formatId(highestId(queue) + 1);

function save(root: string, queue: Queue): void {
  const path = join(root, QUEUE_FILE);
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, serializeQueue(queue));
  renameSync(tmp, path);
}

const today = (): string => new Date().toISOString().slice(0, 10);
const other = (party: Party): Party => (party === 'owner' ? 'claude' : 'owner');

export type QueueResult = { ok: true; entry?: QueueEntry } | { ok: false; error: string };

/**
 * Who acts first on a new entry. The owner's entries wait for Claude. Claude's questions and
 * requests wait for the owner; a finding Claude files is Claude's own to fix, so it waits for
 * Claude.
 */
export function firstTurn(from: Party, type: QueueType): Party {
  return from === 'owner' || type === 'finding' ? 'claude' : 'owner';
}

/** File a new entry. */
export function fileEntry(
  root: string,
  input: { type: QueueType; target: QueueTarget; from: Party; text: string; at?: string },
  graph?: ContentGraph,
): QueueResult {
  const text = input.text.trim();
  if (!text) return { ok: false, error: 'an entry needs text' };
  const queue = loadQueue(root);
  const id = nextId(queue);
  const entry: QueueEntry = {
    id,
    type: input.type,
    target: input.target,
    waiting: firstTurn(input.from, input.type),
    thread: [{ from: input.from, at: input.at ?? today(), text }],
  };
  const parsed = queueSchema.safeParse({ ...queue, entries: [...queue.entries, entry] });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'invalid' };
  const problem = graph ? targetProblem(root, graph, entry.target) : undefined;
  if (problem) return { ok: false, error: problem };
  save(root, parsed.data);
  return { ok: true, entry };
}

/** Add to an entry's thread — an answer or a reply — and hand the turn to the other party. */
export function addNote(
  root: string,
  input: { id: string; from: Party; text: string; at?: string },
): QueueResult {
  const text = input.text.trim();
  if (!text) return { ok: false, error: 'a note needs text' };
  const queue = loadQueue(root);
  const entry = queue.entries.find((e) => e.id === input.id);
  if (!entry) return { ok: false, error: `${input.id} is not in the queue` };
  entry.thread.push({ from: input.from, at: input.at ?? today(), text });
  entry.waiting = other(input.from);
  save(root, queue);
  return { ok: true, entry };
}

/** Resolve an entry: it leaves the queue, and `git log` keeps the thread. */
export function closeEntry(root: string, id: string): QueueResult {
  const queue = loadQueue(root);
  if (!queue.entries.some((e) => e.id === id))
    return { ok: false, error: `${id} is not in the queue` };
  save(root, {
    ...queue,
    last_id: formatId(highestId(queue)),
    entries: queue.entries.filter((e) => e.id !== id),
  });
  return { ok: true };
}

/** The set that holds an item now — the item move map of the learner app, passed in by a caller. */
export type ItemLocator = (setId: string, itemId: string) => string;

/** The ids of the items or questions a YAML file holds, or `undefined` when it is not such a file. */
function fileItemIds(root: string, file: string): string[] | undefined {
  try {
    const doc = YAML.parse(readFileSync(join(root, file), 'utf8')) as {
      items?: { id?: string }[];
      questions?: { id?: string }[];
    };
    return [...(doc.items ?? []), ...(doc.questions ?? [])].flatMap((i) => (i.id ? [i.id] : []));
  } catch {
    return undefined;
  }
}

const EXERCISE_FILE = /^content\/exercises\/(.+)\.yaml$/;

/**
 * Why a target names nothing in the corpus, or `undefined` when it names something. An entry is
 * never rewritten by hand, so an item filed against a set it has since moved out of (ADR 0019) is
 * read at its current location when `locate` is given.
 */
export function targetProblem(
  root: string,
  graph: ContentGraph,
  target: QueueTarget,
  locate?: ItemLocator,
): string | undefined {
  if (target.topic)
    return graph.topics.has(target.topic) ? undefined : `no topic "${target.topic}"`;
  if (target.kind)
    return (ELEMENT_KINDS as readonly string[]).includes(target.kind)
      ? undefined
      : `no material kind "${target.kind}"`;
  // A page of the learner app: a path, checked for shape by the schema and not against a build.
  if (target.page) return undefined;
  const file = target.file!;
  if (!existsSync(join(root, file))) return `${file} does not exist`;
  if (!target.item) return undefined;
  const ids = fileItemIds(root, file);
  if (!ids) return `${file} is not YAML with items`;
  if (ids.includes(target.item)) return undefined;
  const setId = EXERCISE_FILE.exec(file)?.[1];
  const now = setId && locate ? locate(setId, target.item) : undefined;
  if (
    now &&
    now !== setId &&
    fileItemIds(root, `content/exercises/${now}.yaml`)?.includes(target.item)
  )
    return undefined;
  return `${file} has no item "${target.item}"`;
}

/** Queue defects the validator reports: a malformed file, a duplicate id, a dangling target. */
export function queueProblems(root: string, graph: ContentGraph, locate?: ItemLocator): string[] {
  let queue: Queue;
  try {
    queue = loadQueue(root);
  } catch (error) {
    return [`${QUEUE_FILE}: ${error instanceof Error ? error.message : String(error)}`];
  }
  const problems: string[] = [];
  const seen = new Set<string>();
  const filed = new Set(queue.reports_filed ?? []);
  for (const entry of queue.entries) {
    if (seen.has(entry.id)) problems.push(`${QUEUE_FILE}: two entries with id ${entry.id}`);
    seen.add(entry.id);
    if (entry.report && !filed.has(entry.report))
      problems.push(`${QUEUE_FILE}: ${entry.id} — report ${entry.report} is not in reports_filed`);
    const problem = targetProblem(root, graph, entry.target, locate);
    if (problem) problems.push(`${QUEUE_FILE}: ${entry.id} — ${problem}`);
  }
  return problems;
}

/** What the owner can do from Redaktion: file, reply, close. */
export type OwnerQueueAction =
  | { action: 'file'; type: QueueType; target: QueueTarget; text: string }
  | { action: 'reply'; id: string; text: string }
  | { action: 'close'; id: string };

/** The one entry point both Redaktion transports use, so the browser and the desktop app agree. */
export function ownerQueueAction(
  root: string,
  graph: ContentGraph,
  input: OwnerQueueAction,
): QueueResult {
  switch (input?.action) {
    case 'file':
      return fileEntry(
        root,
        { type: input.type, target: input.target, from: 'owner', text: String(input.text ?? '') },
        graph,
      );
    case 'reply':
      return addNote(root, { id: String(input.id), from: 'owner', text: String(input.text ?? '') });
    case 'close':
      return closeEntry(root, String(input.id));
    default:
      return { ok: false, error: 'action is file, reply or close' };
  }
}

// ---------------------------------------------------------------------------
// Reports from the learner app (ADR 0027)
// ---------------------------------------------------------------------------

/**
 * A learner's report as the snapshot carries it. The contract is `src/lib/reports.ts`; it is
 * restated here, structurally, because a package imports nothing from the app.
 */
export interface AppReport {
  id: string;
  ts: number;
  ref: { kind: 'item' | 'card' | 'page'; id: string; revision?: number };
  text: string;
  given?: string;
  lang?: string;
  path?: string;
  category?: 'mistake' | 'remark';
  quote?: string;
  section?: string;
}

/** The reports whose id the queue has never filed, open or closed. */
export function unfiledReports(root: string, reports: readonly AppReport[]): AppReport[] {
  const filed = new Set(loadQueue(root).reports_filed ?? []);
  return reports.filter((report) => !filed.has(report.id));
}

const exists = (root: string, file: string) => existsSync(join(root, file));

/**
 * The queue target a page path names: its topic, its vocabulary file or its Entdecken piece when
 * it shows one, else the page itself.
 */
export function pageTarget(root: string, graph: ContentGraph, path: string): QueueTarget {
  const clean = `/${path.split(/[?#]/)[0]!.replace(/^\/+|\/+$/g, '')}`;
  const parts = clean.split('/').filter(Boolean);
  if (parts[0] === 'topics' && parts.length >= 2 && graph.topics.has(parts.at(-1)!))
    return { topic: parts.at(-1)! };
  if (parts[0] === 'vocab' && parts.length === 2 && exists(root, `content/vocab/${parts[1]}.yaml`))
    return { file: `content/vocab/${parts[1]}.yaml` };
  if (parts[0] === 'entdecken' && parts.length >= 2) {
    const slug = parts.slice(1).join('/');
    for (const ext of ['mdx', 'md'])
      if (exists(root, `content/discovery/${slug}.${ext}`))
        return { file: `content/discovery/${slug}.${ext}` };
  }
  return { page: clean };
}

/**
 * Where a report is filed, as precisely as the queue's targets allow. An item is its set's file and
 * its id there (a reading's questions live in the reading's file; an item that has moved is filed
 * where it lives now, through `locate`); a card is its deck's file; a page is `pageTarget`. A
 * reference the corpus no longer resolves falls back to the page the report was filed from.
 */
export function reportTarget(
  root: string,
  graph: ContentGraph,
  report: AppReport,
  locate?: ItemLocator,
): QueueTarget {
  const fallback = () => pageTarget(root, graph, report.path ?? '/');
  const { kind, id } = report.ref;
  if (kind === 'page') return pageTarget(root, graph, id);
  if (kind === 'card') {
    const file = `content/vocab/${id.split('::')[0]}.yaml`;
    return exists(root, file) ? { file } : fallback();
  }
  const at = id.lastIndexOf(':');
  if (at <= 0) return fallback();
  const setId = id.slice(0, at);
  const itemId = id.slice(at + 1);
  const file = setId.startsWith('reading:')
    ? `content/reading/${setId.slice('reading:'.length)}.yaml`
    : `content/exercises/${locate ? locate(setId, itemId) : setId}.yaml`;
  const target: QueueTarget = { file, item: itemId };
  return targetProblem(root, graph, target, locate) ? fallback() : target;
}

const localDate = (ts: number): string => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * A source line as the page shows it, near enough to find a quote in: Markdown emphasis, code
 * ticks, link targets, JSX/HTML tags, heading, quote, list and table markers dropped, whitespace
 * collapsed. Line by line, so a match maps back to its line.
 */
function plainLine(line: string): string {
  return line
    .replace(/<[^>]*>/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`]/g, '')
    .replace(/^\s*(#{1,6}|>|[-+]|\d+\.)\s+/, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The source file a queue target names, when it names one under `content/`. */
function targetSource(root: string, graph: ContentGraph, target: QueueTarget): string | undefined {
  const file = target.topic ? graph.topics.get(target.topic)?.article : target.file;
  return file && exists(root, file) ? file : undefined;
}

/**
 * Where a report's quote sits in the file it is filed against, as `file:line` — the line its first
 * words are on. A quote that spans lines still matches, since lines are joined; one that is not in
 * the file (a figure's label, a table built by a component) gives `undefined`.
 */
export function quoteLocation(
  root: string,
  graph: ContentGraph,
  target: QueueTarget,
  quote: string,
): string | undefined {
  const file = targetSource(root, graph, target);
  if (!file) return undefined;
  const starts: number[] = [];
  let text = '';
  for (const line of readFileSync(join(root, file), 'utf8').split('\n')) {
    starts.push(text.length);
    text += `${plainLine(line)} `;
  }
  const wanted = quote.replace(/…$/, '').replace(/\s+/g, ' ').trim();
  let at = text.indexOf(wanted);
  if (at < 0 && wanted.length > 40) at = text.indexOf(wanted.slice(0, 40));
  if (at < 0) return undefined;
  let line = 0;
  while (line + 1 < starts.length && starts[line + 1]! <= at) line++;
  return `${file}:${line + 1}`;
}

/**
 * The report's text; the quoted page text with its section and, where found, its source line; then
 * one line naming what it was filed against.
 */
export function reportNoteText(report: AppReport, location?: string): string {
  const ref = report.ref;
  const quote = report.quote
    ? [
        `> ${report.quote}`,
        `(${[report.section && `section: ${report.section}`, location ?? 'quote not found in the source'].filter(Boolean).join(' · ')})`,
      ].join('\n')
    : undefined;
  const parts = [
    ...(report.category === 'remark' ? ['remark'] : []),
    `${ref.kind} ${ref.id}${ref.revision ? ` (revision ${ref.revision})` : ''}`,
    ...(report.given !== undefined && report.given !== '' ? [`given: ${report.given}`] : []),
    ...(report.path && report.path !== ref.id ? [`on ${report.path}`] : []),
    ...(report.lang ? [`lang ${report.lang}`] : []),
    localDate(report.ts),
  ];
  return [
    report.text.trim(),
    ...(quote ? [quote] : []),
    `[app report · ${parts.join(' · ')}]`,
  ].join('\n\n');
}

/**
 * File every report the queue has not filed before, as an owner's finding waiting for Claude, in
 * one write. Each id enters `reports_filed`, so a second run, or a run after the entry was closed,
 * files nothing. Returns the entries filed.
 */
export function fileReports(
  root: string,
  reports: readonly AppReport[],
  graph: ContentGraph,
  locate?: ItemLocator,
): QueueEntry[] {
  const queue = loadQueue(root);
  const filed = new Set(queue.reports_filed ?? []);
  const fresh = [...reports]
    .filter((report) => !filed.has(report.id))
    .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  const added: QueueEntry[] = [];
  for (const report of fresh) {
    if (filed.has(report.id)) continue;
    const target = reportTarget(root, graph, report, locate);
    const location = report.quote ? quoteLocation(root, graph, target, report.quote) : undefined;
    const entry: QueueEntry = {
      id: nextId({ ...queue, entries: [...queue.entries, ...added] }),
      type: 'finding',
      target,
      waiting: firstTurn('owner', 'finding'),
      thread: [{ from: 'owner', at: localDate(report.ts), text: reportNoteText(report, location) }],
      report: report.id,
    };
    added.push(entry);
    filed.add(report.id);
  }
  if (!added.length) return [];
  const next = queueSchema.parse({
    ...queue,
    entries: [...queue.entries, ...added],
    reports_filed: [...filed],
  });
  save(root, next);
  return added;
}

/** The newest `<date>.json` in a profile's progress folder, or `undefined` when there is none. */
export function newestSnapshot(profileDir: string): string | undefined {
  try {
    const files = readdirSync(profileDir)
      .filter((file) => file.endsWith('.json'))
      .sort();
    return files.length ? join(profileDir, files.at(-1)!) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * One line per local profile whose newest snapshot in `progress/` holds reports the queue never
 * filed — for the session-start `bun run queue`, which writes nothing. No `progress/` folder (CI)
 * and a snapshot that does not parse are both silence: this is a reminder, never a gate.
 * `read` is the app's snapshot import boundary, passed in because a package imports nothing from
 * the app.
 */
export function unfiledReportNotice(
  root: string,
  read: (snapshotPath: string) => AppReport[],
): string[] {
  let profiles: string[];
  try {
    profiles = readdirSync(join(root, 'progress'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
  const lines: string[] = [];
  for (const profile of profiles) {
    const path = newestSnapshot(join(root, 'progress', profile));
    if (!path) continue;
    let count: number;
    try {
      count = unfiledReports(root, read(path)).length;
    } catch {
      continue;
    }
    if (count)
      lines.push(
        `${count} ${count === 1 ? 'report' : 'reports'} from the app ${count === 1 ? 'is' : 'are'} ` +
          `not filed — run \`bun run queue --reports --profile ${profile}\`.`,
      );
  }
  return lines;
}
