# ADR 0026: A cast voice is shown under its character's name

Status: accepted · 2026-11-29

## Context

[ADR 0017](0017-the-first-four-are-the-lena-serials-cast.md) and
[ADR 0018](0018-the-twelve-roster-voices-are-the-whole-pool.md) cast Timo through the roster voice
`jonas` and Frau Kern through `anna-keller`, on the rule that a voice is casting and not a name.
The rule holds in the data. In the studio it read as a mistake: the owner saw a card headed
"Anna Keller" beside a character called Frau Kern, and "Jonas" beside Timo, and took them for two
names of one person.

Renaming the ids was the first choice and was measured before it was taken. A scene's hash covers
its cast's voice ids (`Scene.sha256()` in `apps/tonwerk/engine/src/listening_studio/scene/model.py`),
and the published manifests, the store's revisions, the render folders and the QA reports are all
keyed on that hash. 22 published recordings cast one of the two voices
(`grep -lE '"character": "(jonas|anna-keller)"' data/audio-provenance/*/*.json | wc -l`), and in
20 of them the voice speaks somebody other than its cast member (counted over `recordingCasts`
in `packages/content/src/characters.ts`), because they were recorded
before the cast existed and wait in `recast_pending`. An id rename today would re-render and
republish all 22, and would then record "voice `timo`, role Ben".

## Decision

1. **A roster voice that speaks a cast member carries that person's name as its `display_name`.**
   The voice `jonas` is shown as Timo and `anna-keller` as Frau Kern, wherever the studio shows a
   voice by name.
2. **The id follows when the recording is re-rendered anyway.** A recast
   ([ADR 0018](0018-the-twelve-roster-voices-are-the-whole-pool.md)) re-renders and republishes
   its scene; the ids are renamed in the change that recasts the last recording still using them,
   and never by editing a published manifest.
3. **A cast voice narrates nothing but its own person.** The `neutral-editorial` reading profile
   moves from Frau Kern's voice to a walk-on narrator's, before any narration is produced.
4. **A name is not a face.** In a recording where a cast member's name names somebody else
   (`continuity_pending`), the learner app shows no portrait beside it.

## Consequences

- The studio shows one name per person. The id stays visible where the studio shows ids, and is
  the older label until the recast is through.
- No published recording changes, and no hash is edited by hand.
- A recording made before the roster records no roster voice, so the validator now counts a cast
  member's name speaking there as a broken casting; four such recordings joined `recast_pending`.
- The walk-on voices keep their names. They speak many roles and are never shown to a learner, so
  they get no portraits.
- Lena's voice still serves the `warm-narrative` profile. That profile exists for her own serial;
  using it for any other text would break decision 3.
