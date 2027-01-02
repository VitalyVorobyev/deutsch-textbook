# Backlog · Content

Course content: articles, items, probes, vocabulary, readings and their language. The format and the ID rule are in the [backlog README](README.md).

- **CON-1 · A name in a Cyrillic prompt leaves its spelling free.** «Айлин» is Aylin, Ailin or Eilin and
  «Клара» Clara or Klara, so a `translate` item whose answer names a person grades a spelling its
  RU/UK prompt never gave. Two items now write the name in Latin script
  (`a1/wortbildung-ausblenden:translate-fahrerin`,
  `a2/freunde-feste-produktion:uebersetzen-transfer-blumen-karte`). First step: list the translate
  items whose answer holds a name with more than one German spelling.
- **P26-11 · B1 has fewer drill sets than A2** (`grep -l '^role: drill'
  content/exercises/{a2,b1}/*.yaml`), so the remediation channel is thinner there. Depth per
  confusion is `bun scripts/grammar-depth.ts B1`; new drills also raise the floors in
  `tests/grammar-depth.test.ts`. Stable misconceptions in the 2026-10-17 audit, each a candidate:
  *zu* after a modal (`a2/infinitiv-mit-zu:mc-modal-ohne-zu`, 8/10 wrong), verb second after
  *während* (`b1/erfahrungen-erzaehlen:uebersetzen-waehrend-regen`, 11/12), a dropped copula in
  *zwar … aber* (`b1/meinung-medien:uebersetzen-zwar-aber`, 7/8), *einladen an/auf* for *zu*.
- **P26-12 · B1 and B2 pretests carry no focus tags**, A1 and A2 pretests do
  (`grep -c 'focus:' content/exercises/*/*pretest.yaml`). Nothing is mis-measured — pretests are
  never weakness evidence — but an instrument reading pretest tags sees two blind levels. Decide the
  convention, then make the levels match.
- **P18-3 · B1.1–B1.2 competences without delayed evidence.** One three-variant family per
  competence is the contract. First step: list each unit's points against its shipped families, and
  capture `armedAt` before and after any new one.
- **P19-3 · Irrealer Wunsch (*Wenn … doch/nur …!*) has no retrieval item.** B1.8 drills the
  two-clause condition only. First step: one `translate` in a later Konjunktiv II unit pinning the
  one-word form beside *doch*/*nur*.
- **P18-2 · `Kurz gesagt` in `a2/arbeit-beruf` runs ~120 words in English** against the ~100
  target (count the words of the `<En>` half under `## Kurz gesagt`).
- **P20-2 · Thin A1 backfill.** Some confusions sit far below the level median
  (`bun scripts/grammar-depth.ts A1 --thin`), and `perfekt-satzklammer` has little production.
  Thicken the two Perfekt tags (`partizip2-a1`, `perfekt-satzklammer`) first; never pad.
- **P19-6 · A1 listening pack.** 15 original Goethe-style tasks (6/4/5) and two three-variant
  delayed listening families, with audio, transcripts, accessibility text and provenance. Until it
  ships, public copy describes exam practice as reading, writing and speaking only.
- **P29-4 · 134 long glosses in the mid-tier decks** (`bun scripts/gloss-shape.ts --long-only`):
  `gefuehle-reflexive-verben-b1` 16, `beziehungen-familie-b1` 13, `verben-handlungen-b1-*` 23,
  `redemittel-chunks-a2` 6, then a tail. A judgement pass — some are legitimate disambiguating
  parentheticals — lowering each deck's ratchet row in the same commit.
- **C6-2 · `tatsächlich` stress.** `content/vocab/meinung-medien.yaml` has initial `ˈtaːtzɛçlɪç`; a
  review argued for `taːtˈzɛçlɪç`. Settle against Duden's primary entry, then apply to other
  `-lich` adjectives built on a compound.
- **CON-3 · B1 competences that do not survive the delay.** Seven B1 rows have been weak on
  delayed probes: adjektiv-nomen, irreale-bedingung, lassen-verwendung, partizip-adjektiv,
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
- **CON-20 · The A1 exam gets new speaking material in 2027.** The Goethe-Institut's practice set for
  *Start Deutsch 1* is said to announce a new design for the speaking part, used beside the old one from
  1 January to 31 March 2027 and alone from 1 April (`sd_1_uebungssatz01.pdf` on goethe.de, read as
  a search summary only; the site refuses automated requests). First step: open the PDF in a
  browser and compare it with the speaking part of `content/exercises/a1/pruefung-*`.
- **CON-21 · Pronunciation, what `a1/aussprache` leaves out:** the puff of air after *p, t, k*
  (*Tee*), the short stop before a vowel at the start of a word (*am Abend*), the German *l*
  (*Milch*), long *ä*, and sentence melody. Also a gap in the tool: `listen` and `speak` items cannot
  name a recording, so the dictation uses the browser's voice. First step: let both item types take a
  recording ([schema](../../packages/schema/src/index.ts)).
- **CON-10 · Roll the task shape out** ([ADR 0016](../adrs/0016-lessons-are-tasks-and-a-cast-carries-them.md)).
  Every B2 unit is written as tasks; below B2 two topics are converted. `a2/freunde-feste-aufgabe`
  is a bakery scene with Lena and Mira.
  `b1/gesellschaft-zusammenleben-aufgabe` is a courtyard meeting with Lena and Frau Kern, and
  the first listening probe family, `probe-gesellschaft-zusammenleben-hoeren`, has three recordings
  of its own. Left are the A1–B1 topics whose manifest lists no `-aufgabe` set
  (`grep -L -- -aufgabe content/topics/{a1,a2,b1}/*.topic.yaml`). Each costs one new scene, a
  task set and a retired `-hoeren` set. A topic with a listening outcome also needs three probe recordings.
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
- **CON-9 · Settle the cast's continuity debt** (`data/speaker-registry.yaml`, ADR 0016). The
  refs in `continuity_pending` name a cast member without having been read against the record: each
  is a recording and the set that uses it, and in each the speaker is a different person under a
  cast name. Examples: Frau Kern at a Makler with her mother living with her; Mira with a partner
  and a child, or checking parcels for a Frau Behrens; Timo as a new flatmate; and Lena, for whom
  getting up at nine is early, against the serial's alarm at four. Renaming a speaker means
  re-recording, so each one is renamed to a role when its topic is converted (CON-10), which
  replaces the recording anyway. The named speakers who belong to nobody are `legacy_names`. Lower
  the ceilings in `tests/characters.test.ts` in the change that clears an entry. The legacy name
  Jonas recurs beside the cast (Lena's brother or friend, Mira's helper) while Timo speaks through
  the voice catalogued as `jonas`. A conversion that meets Jonas renames him too. First step: none
  of its own; each conversion clears its topic's pair.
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
  - **A B2 serial** is not started: the same rule holds, each episode on a B2 topic of its own,
    recycling one the learner has met.
  - **Narration** of the serial belongs to the narration plan (TON-5), not here.
- **CON-14 · A unit authored as tasks has no collection for its scene in the listening plan.**
  The validator wants a units row's recording to be `ls-<unit>-01` (`scripts/validate.ts`, the
  units-row check), so each B2 task set plays a units-row recording and has no `-aufgabe`
  collection (`data/listening-plan.yaml`); the collection checks (`serves`, `questions`, speaker
  count) therefore do not run on it. First step: let a units row name a task set's recording as its
  collection.
- **CON-15 · The B2 readings trip the length warning.** Every B2 intensive reading draws the
  validator's "keep these concise" warning (`bun run validate`), and three of the four questions of
  the B2.1 reading carry the writing outcome `aeusserung-wiedergeben`. First step: decide what an
  intensive reading is at B2 — a longer text is what the level asks for — and set the warning's
  bound per level.
- **CON-12 · Transcribe the B2 Sprachhandlungen** from the BAMF goal catalogue for the
  Berufssprachkurse (held locally as `docs/GeotheInstitute/bamf_lernzielkatalog_bsk.pdf`, 248
  pages, [ADR 0024](../adrs/0024-b2-denominators-are-compiled-from-free-sources.md)). It becomes
  one `data/handlungslisten/*.yaml`. First step: decide the cut. The four general fields of
  action (social contact, dissent and conflict, feelings and opinions, exchange of information)
  fit a general course; the seven vocational ones are a different course's programme.

Findings on single files, below the material bar, live in the shared queue (`bun run queue`,
[ADR 0014](../adrs/0014-material-governance.md)), not here.
- **CON-16 · Topic shape: most A1–B1 topics miss at least one rule of the target shape**
  ([authoring-checklists.md](../authoring/authoring-checklists.md#topic-shape-the-target-every-topic-converges-on)),
  so the Übungen tab does a different job from topic to topic. Evidence:
  `bun run activity:audit --shape`, which counts conformance per level and lists each topic's
  misses. Open, in order:
  1. *The last mixed application set*: `a1/erste-schritte-produktion`, the one entry left in
     `MIXED_APPLICATION_PENDING`. Its only item is the spelling `speak` item, so moving it would
     leave the topic with no application set at all. Written items come first, authored and
     reviewed as any others; the `speak` item then moves to `a1/erste-schritte-sprechen` with its
     `ITEM_MOVES` entry.
  2. *Anwenden is thin once split*: `application-size` (5–12 items) and `application-written` (at
     least 2 `translate` and 1 `write`) fail across much of A1 and A2. The B1 written gap is
     `geld-vertraege`, which has `translate` items and no `write` because the unit's contract gives
     it no writing outcome: the rule or the contract decides it, not another item. A1 and A2 need
     new written items, authored and reviewed as any others.
  3. `task-schreiben` (almost every A2 and B1 topic) and `task-sprechen` (A1 `akkusativ`,
     `artikel-genus`, `erste-schritte`, `wortbildung`).
- **CON-18 · Two words, one prompt.** `bun scripts/gloss-shape.ts --rivals` lists the typed cards of
  different German words that show the same prompt: 19 shared prompts in English, 22 in Russian, 21
  in Ukrainian (*überprüfen*, *kontrollieren*, *prüfen* for «проверять»). A correct word is then marked
  wrong. First step: for each prompt, either a prompt that tells the words apart or `accept_de`.
- **CON-19 · Three A2 listening sets use words above A2** (`arbeit-beruf`, `nebensaetze-plaene`,
  `infinitiv-mit-zu`). No answer depends on them. First step: settle it when the topics are
  converted (CON-10) and their recordings replaced.
- **CON-22 · Answers that stand in the topic's own article.** The last section of
  `bun scripts/giveaway-audit.ts` lists them, probes apart. A probe that repeats an article sentence
  measures memory of the example, not retention of the rule. First step: write new sentences for the
  probes on the list, with a `revision` bump, reviewed as any new item. The practice items follow
  when their topic is next touched; a first item right after the article may be a deliberate copy.
- **CON-23 · Rules that still stand without their reason.** The owner learns best from a reason with its
  limit (rule 8 in [`article-prose.md`](../authoring/article-prose.md)). Two readings of every A1–B2
  article found these sound candidates; check each against Duden or IDS grammis before writing. Strongest
  first: *werden* as becoming and *sein* as the state reached, which also orders *in Kraft setzen /
  treten / sein* and *zur Verfügung stellen / stehen* (`b1/konsum-umwelt`, `b1/arbeit-bewerbung`,
  `b2/arbeitswelt`); Präteritum for a told world, Perfekt for looking back from now
  (`b1/erfahrungen-erzaehlen`); *nicht* cancels the duty in *muss nicht* and the permission in *darf
  nicht* (`a2/arbeit-beruf`, `b1/regeln-verantwortung`); *sodass* grew out of *so …, dass*, so its clause
  is always second (`b1/regeln-verantwortung`); many genitive prepositions contain a noun
  (`b1/reisen-probleme`); *er kann* has no *-t* because most modals are old past forms
  (`a2/modalverben`); *Sie ist Ärztin* classifies, so it has no article (`a1/artikel-genus`). No simple
  reason exists for gender beyond the endings, *um/am/im* with times, or *es sei denn*: leave those as
  they are. First step: read the probes of `kasus-bedeutung` once its lesson has been worked; they show
  whether reasons help the learner enough to go on.
- **CON-17 · Formen & Muster programme.** The pattern family covers verb principal parts, plurals,
  government, collocations, Redemittel, sentence transformations, endings and prepositions. Open,
  one PR each:
  1. *Grow the decks* — the B2 valence entries, A1 entries in the decks beside `praeposition`, and
     Kollokation by topic field (`bun run muster:coverage` lists what is unmatched).
  2. *Formen extensions* — Partizip II of separable and mixed verbs, Konjunktiv II forms, du/ihr
     stem changes.
  Word formation, number and date dictation and a trainer built from the learner's own errors each
  need a decision first; they are not part of this entry.
