# Brief — small-quantity decision flow (ein paar · wenige · wenig)

Date: 2026-12-20
Requested by: Vitaly Vorobyev
Implementation assistance: Claude Code (Anthropic)

## Request

Vitaly quoted the section heading and its Russian sentence "Существительное сначала определяет
возможную ветку" in *Einkaufen & Reklamation* and wrote: "we could have a diagram there".

## Semantic job

Show the order of the decision the section teaches, with no rule the section does not state:

- the noun decides first: separate pieces (countable, plural) or an amount (singular);
- pieces: `ein paar + Plural` is a neutral small number, `wenige + Plural` says "not many";
- an amount: `wenig + Singular`.

## Composition

One start node ("Stücke oder eine Menge?") branches into two cards, `Wie viele?` (Stücke ·
Plural) and `Wie viel?` (Menge · Singular), the A1 question pair that already carries the
distinction. Each choice shows its formula and an example taken from the section's own table
(`ein paar Tomaten`, `nur wenige Angebote`, `wenig Geld · wenig Zeit`). Deterministic HTML/CSS
following the existing `PronominalAdverbFlow` figure; colour always paired with headings and
labels; the branches stack below 560 px; text descriptions in EN, RU, UK and DE. The figure sits
above the section's table, as `PronominalAdverbFlow` sits above its table.
