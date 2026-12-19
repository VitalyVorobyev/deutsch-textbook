# Backlog · Content

Course content: articles, items, probes, vocabulary, readings and their language. The format and the ID rule are in the [backlog README](README.md).

- **C6-1 · RU/UK calque review.** Instrument: the `textbook-text-reviewer` → `textbook-text-editor`
  loop ([article-prose.md](../authoring/article-prose.md)), then a fresh verify; two edit cycles at
  most. Eight B1 units remain — all but `digitales-leben`, `kultur-freizeit`, `geld-vertraege`,
  `erfahrungen-erzaehlen`, `leben-veraendern`, `meinung-medien`. Every unit reviewed so far had a
  material defect, usually a false fact inherited from the EN half. No structural screen predicts
  it, and authoring order does not either.
- **CON-1 · A name in a Cyrillic prompt leaves its spelling free.** «Айлин» is Aylin, Ailin or Eilin and
  «Клара» Clara or Klara, so a `translate` item whose answer names a person grades a spelling its
  RU/UK prompt never gave. Two items now write the name in Latin script
  (`a1/wortbildung-ausblenden:translate-fahrerin`,
  `a2/freunde-feste-produktion:uebersetzen-transfer-blumen-karte`). First step: list the translate
  items whose answer holds a name with more than one German spelling.
- **P26-11 · B1 has eight drill sets** against A2's thirteen (`grep -l '^role: drill'
  content/exercises/b1/*.yaml`), so the remediation channel is still thinner there. B1 depth
  reads median 7 items per confusion, 2 tags at ≤3 items, 1 tag in a single file
  (`bun scripts/grammar-depth.ts B1`). New drills also raise the floors in
  `tests/grammar-depth.test.ts`. Stable misconceptions in the 2026-10-17 audit, each a candidate:
  *zu* after a modal (`a2/infinitiv-mit-zu:mc-modal-ohne-zu`, 8/10 wrong), verb second after
  *während* (`b1/erfahrungen-erzaehlen:uebersetzen-waehrend-regen`, 11/12), a dropped copula in
  *zwar … aber* (`b1/meinung-medien:uebersetzen-zwar-aber`, 7/8), *einladen an/auf* for *zu*.
- **P26-12 · B1 pretests carry no focus tags** (A1 27, A2 72, B1 0 tagged items). Nothing is
  mis-measured — pretests are never weakness evidence — but an instrument reading pretest tags sees
  one blind level. Decide the convention, then make the three levels match.
- **P18-3 · B1.1–B1.2 competences without delayed evidence.** One three-variant family per
  competence is the contract. First step: list each unit's points against its shipped families, and
  capture `armedAt` before and after any new one.
- **P18-1 · `explain` prose length.** Mean EN `explain` over `role: practice` sets runs A1 28 words,
  A2 53, about 110 in B1.4/B1.5 (whitespace-separated words over `explain.en`); feedback is read
  after an error, when attention is scarcest. First step: set a target in
  [item-authoring.md](../authoring/item-authoring.md), then revise the B1 non-`produktion` sets.
- **P19-3 · Irrealer Wunsch (*Wenn … doch/nur …!*) has no retrieval item.** B1.8 drills the
  two-clause condition only. First step: one `translate` in a later Konjunktiv II unit pinning the
  one-word form beside *doch*/*nur*.
- **P18-4 · RU/UK produktion-set titles say «Продукция»/«Продукція»** (goods, not speech) on all
  seven B1 `*-produktion` sets. Retitle all seven in one pass or none.
- **P18-2 · `Kurz gesagt` runs ~145 words** in `a2/freunde-feste` and `a2/arbeit-beruf` against the
  ~100 target (`bun scripts/prose-shape.ts content/topics --worst`).
- **P20-2 · Thin A1 backfill.** `du-sie` and `perfekt-satzklammer` rest on one item each, five more
  points on two (`bun scripts/grammar-depth.ts A1 --thin`). Thicken the `du/Sie` and Perfekt-bracket
  pair first; never pad.
- **P19-6 · A1 listening pack.** 15 original Goethe-style tasks (6/4/5) and two three-variant
  delayed listening families, with audio, transcripts, accessibility text and provenance. Until it
  ships, public copy describes exam practice as reading, writing and speaking only.
- **P29-4 · 149 long glosses in the mid-tier decks** (`bun scripts/gloss-shape.ts --long-only`):
  `gefuehle-reflexive-verben-b1` 16, `beziehungen-familie-b1` 13, `verben-handlungen-b1-*` 23,
  `redemittel-chunks-a2` 6, then a tail. A judgement pass — some are legitimate disambiguating
  parentheticals — lowering each deck's ratchet row in the same commit.
- **P25-10 · The «рівно як» / «ровно как» idiom** — a calque of "exactly like" — across vocab and
  A2/B1 exercises (`grep -rn 'рівно як\|ровно как' content`). One file-scoped pass, each
  replacement read in context.
- **C6-2 · `tatsächlich` stress.** `content/vocab/meinung-medien.yaml` has initial `ˈtaːtzɛçlɪç`; a
  review argued for `taːtˈzɛçlɪç`. Settle against Duden's primary entry, then apply to other
  `-lich` adjectives built on a compound.
- **CON-3 · B1 competences that do not survive the delay.** Seven B1 rows retain 0–20% at 21–30
  days: adjektiv-nomen, irreale-bedingung, lassen-verwendung, partizip-adjektiv,
  relativ-praeposition, passiv-modal, praeteritum-vollverben (`bun run progress:audit --profile
  vitaly`, *Retention by competence*). Each row except passiv-modal now has a remediation drill
  and a further probe family armed by that drill's items alone, so the next three readings of
  each row measure the drill. Next step: read those rows once their 21-day stage is taken
  (`--project` before the date). passiv-modal's misses are participle forms (*überwiesen*,
  *ausgeschaltet*, *unterschrieben*), so check `partizip2-form` depth before giving it its own
  drill.
- **CON-4 · An adverb goes in front of the direction phrase too.** One ruling in
  `data/grading-decisions.yaml` shows *zur Oma oft gefahren* for *oft zur Oma gefahren*
  (`grep -n 'zur Oma oft' data/grading-decisions.yaml`). `a1/drill-nicht-position` drills the same
  place for *nicht* only, because the tag names *nicht* and an adverb under it would be a false
  tag. First step: wait for a second item showing the slip, then decide the tag it belongs to
  ([focus-tags.md](../authoring/focus-tags.md)).
- **CON-5 · Original B1 practice sets.** `/pruefung/b1` serves the official sets only where the
  materials are local, so a clean build has nothing to practise there.
- **CON-10 · Roll the task shape out** ([ADR 0016](../adrs/0016-lessons-are-tasks-and-a-cast-carries-them.md)).
  Two topics are converted. `a2/freunde-feste-aufgabe` is a bakery scene with Lena and Mira.
  `b1/gesellschaft-zusammenleben-aufgabe` is a courtyard meeting with Lena and Frau Kern, and
  the first listening probe family, `probe-gesellschaft-zusammenleben-hoeren`, has three recordings
  of its own. 55 topics are left (A1 12, A2 24, B1 19), every one with a listening item, counted
  as manifests listing no `-aufgabe` set. Each costs one new scene, a task set and a retired
  `-hoeren` set. A topic with a listening outcome also needs three probe recordings.
  - **The evidence comes first.** The pilots exist to take listening off its 97% ceiling. Before
    converting in batches, read the two task sets in `bun run progress:audit --profile vitaly`
    once they have been done.
  - **The voices are an open question for the ear.** The QA's speaker similarity (WavLM, between
    voice centroids) separates men from women and little else. Every same-gender pair in the
    published provenance scores 0.84–0.99 and every mixed pair 0.24–0.66
    (`qa.speaker_qa.different_characters` in `data/audio-provenance/*/*.json`). Whether Lena,
    Mira and Frau Kern can be told apart is therefore the owner's judgement from listening. The
    figure cannot answer it.
  - First step: the audit read, then the remaining B1 topics in batches of three.
- **CON-9 · Settle the cast's continuity debt** (`data/speaker-registry.yaml`, ADR 0016). 14 refs
  in `continuity_pending` name a cast member without having been read against the record. They
  are 7 recordings and the set that uses each one: `ls-relativsaetze-produktion-01`,
  `ls-menschen-familie-02`, `ls-infinitiv-mit-zu-produktion-01`, `ls-dativ-produktion-01`,
  `ls-alltag-tagesablauf-01`, `ls-arbeit-beruf-01` and `ls-modalverben-01`. Each is a different
  person under a cast name. Examples: Frau Kern at a Makler with her mother living with her; Mira
  with a partner and a child, or checking parcels for a Frau Behrens; Timo as a new flatmate; and
  Lena, for whom getting up at nine is early, against the serial's alarm at four. Renaming a
  speaker means re-recording, so each one is renamed to a role when its topic is converted
  (CON-10), which replaces the recording anyway. 104 more named speakers belong to nobody
  (`legacy_names`). Lower the ceilings in `tests/characters.test.ts` in the change that clears an
  entry. The legacy name Jonas recurs beside the cast (Lena's brother or friend, Mira's helper)
  while Timo speaks through the voice catalogued as `jonas`. A conversion that meets Jonas renames
  him too. First step: none of its own; each conversion clears its topic's pair.
- **CON-13 · Cast names in places the validator does not read.** The cast check reads speakers
  and reading texts; exercise prompts, articles and vocabulary examples are outside it
  (`packages/content/src/characters.ts`). There a cast name is sometimes somebody else: Timo
  travelling from Köln to Hamburg with a sister Katrin (`grep -rln Katrin content`), Frau Kern on
  the ground floor (`content/topics/a2/wohnen-umzug.mdx`), Lena on a platform in München
  (`content/topics/b1/reisen-probleme.mdx`). First step: list each cast name's occurrences in
  those three kinds of file, then rename the ones that contradict a record when their topic is
  converted (CON-10).
- **CON-7 · A Krimi serial, B1–B2, extensive**
  ([ADR 0016](../adrs/0016-lessons-are-tasks-and-a-cast-carries-them.md)). *Ein Fall für den Hof*
  is the B1 crime serial cast from the characters: six episodes, hung on topics from
  `polizei-anzeige` onward in spine order (`ls content/reading/b1/krimi-*`). Each episode carries
  a manual continuity read against the character records, and a new fact joins the record it is
  about. What remains:
  - **Herr Hansen**, the neighbour who repairs old children's bikes for the Grundschule am Park
    under the courtyard's bike roof, is the candidate fifth cast member. He has no record: he
    stays described, never voiced, until a task needs him (ADR 0016, 0018), and the first text
    that needs him adds the record with the facts episodes 1, 4 and 6 state.
  - **A B2 serial** waits on the first B2 units (CON-11): the same rule holds, each episode on a topic
    of its own, recycling one the learner has met.
  - **Narration** of the serial belongs to the narration plan (TON-5), not here.
- **CON-11 · Author B2.8 `konsum-gestaltung`** ([contract](../curriculum/b1-b2.md#units)),
  the eighth B2 unit; the other five follow in path order, one per PR. B2.2
  `beziehungen-generationen` is the structural model: its sets, its probe families and its
  listening probe family, and a scene in which two cast members talk to each other. First step:
  the `ship-topic` skill, with a story beat for the owner to choose before any prose, and the
  unit's inventory rows claiming the entries its contract names (`bun scripts/structures.ts B2`).
- **CON-14 · A unit authored as tasks has no place for its scene in the listening plan.** The
  validator wants every atlas unit's first artifact to be `ls-<unit>-01`
  (`scripts/validate.ts`, the units-row check), so B2.1's task set plays
  `ls-sprache-verstaendigung-01` from the units row and has no `-aufgabe` collection; the
  collection checks (`serves`, `questions`, speaker count) therefore do not run on it. First
  step: let a units row name a task set's recording as its collection, before B2.2.
- **CON-15 · The B2.1 reading runs 268 words** against the validator's "keep these concise"
  warning (`bun run validate`), and three of its four questions carry the writing outcome
  `aeusserung-wiedergeben`. First step: decide what an intensive reading is at B2 — a longer
  text is what the level asks for — and set the warning's bound per level.
- **CON-12 · Transcribe the B2 Sprachhandlungen** from the BAMF goal catalogue for the
  Berufssprachkurse (held locally as `docs/GeotheInstitute/bamf_lernzielkatalog_bsk.pdf`, 248
  pages, [ADR 0024](../adrs/0024-b2-denominators-are-compiled-from-free-sources.md)). It becomes
  one `data/handlungslisten/*.yaml`. First step: decide the cut. The four general fields of
  action (social contact, dissent and conflict, feelings and opinions, exchange of information)
  fit a general course; the seven vocational ones are a different course's programme.

Findings on single files, below the material bar, live in the shared queue (`bun run queue`,
[ADR 0014](../adrs/0014-material-governance.md)), not here.
- **CON-16 · Topic shape: 64 of 64 topics miss at least one rule of the target shape**
  ([authoring-checklists.md](../authoring/authoring-checklists.md#topic-shape-the-target-every-topic-converges-on)),
  so the Übungen tab does a different job from topic to topic. Evidence:
  `bun run activity:audit --shape`. Open, in order:
  1. *Split the remaining mixed application sets* — the 33 still in `MIXED_APPLICATION_PENDING`,
     A1 (9) and A2 (24). 13 of them hold an `audio-comprehension` item whose recording id is derived
     from the set (`checkListeningCollections`, `scripts/validate.ts`): the item moves to a
     `<topic>-<situation>-hoeren` task and its recording is renamed after it — files by `git mv`,
     the plan, the record, the provenance `id` and `recast_pending` — with the audio bytes and the
     provenance's `scene.slug` and `scene_sha256` untouched.
  2. *B1 Anwenden is thin once split*: 19 of 20 topics fall under the 5-item floor
     (`application-size`), and eight application sets hold fewer than 2 `translate` or no `write`
     item (`application-written`): `erfahrungen-erzaehlen`, `gesundheit-wohlbefinden`,
     `regeln-verantwortung`, `reisen-probleme`; `konsum-umwelt` and `meinung-medien` (one
     `translate`); `arbeit-bewerbung`, whose letter went with the job ad into its Lesen task; and
     `geld-vertraege` (two items, no `write`, because the unit's contract gives it no writing
     outcome — it needs written items of another type). New written items, authored and reviewed as
     any others.
  3. `task-schreiben` (51 of 52 topics from A2) and `task-sprechen` (36 topics, all at A1 and A2).
- **CON-17 · Formen & Muster programme.** The pattern family covers verb principal parts, plurals,
  government, collocations and Redemittel, but nothing drills place and time prepositions,
  adjective endings, word order or confusable words, and Muster has no A1 or B2 entry. The
  learner's weakest retention sits exactly there (`bun run progress:audit --profile <slug>`:
  `praeteritum-vollverben`, `partizip-adjektiv`, `passiv-modal`, `verb-kasus`, `wo-wohin`,
  `adjektiv-unbestimmt`). In order, one PR each:
  1. *Coverage instrument* — cards per kind against a denominator (vocab entries with a
     preposition in `valence`, the Handlungen of `data/handlungslisten/goethe-dtz.yaml`, strong and
     mixed verbs, the meaning-contrast nets in `content/wortnetze/`), and `content/muster/` loaded
     into the content graph.
  2. *Ration* — the daily ration (`PATTERN_DAILY_NEW_CARDS`, `src/lib/daily-new-cards.ts`) becomes
     a setting, or is raised, once a few weeks of pattern reviews show what a card costs. On the
     owner's snapshot of 2026-12-19 about six Formen cards unlock a day (about 12 production cards
     graded a day in December × 0.49 Formen cards per production card, counted from the cards'
     `introducedAt` and the built decks), so at 5 a day the 489 eligible Formen cards never shrink.
  3. *Grow the three decks* — Rektion to every vocab entry whose `valence` names a preposition,
     plus noun and adjective government; Redemittel to every DTZ Handlung; A1 entries; B2 allowed
     in `MUSTER_LEVELS` and authored.
  4. *New kinds*, each a schema and grader change under an ADR amending
     [0029](../adrs/0029-pattern-cards-are-a-second-card-family.md): `praeposition` (wo/wohin,
     two-way, *am/im/um*, *bis/zwischen*), `deklination` (adjective and participle endings),
     `satzbau` (connector and verb position, passive with a modal), `kontrast` (*kennen/wissen*
     pairs from the Wortnetze).
  5. *Formen extensions* — Partizip II of separable and mixed verbs, Konjunktiv II forms, du/ihr
     stem changes.
  Word formation, number and date dictation and a trainer built from the learner's own errors each
  need a decision first; they are not part of this entry.
