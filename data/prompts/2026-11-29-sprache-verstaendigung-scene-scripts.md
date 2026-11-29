# Scene scripts — `sprache-verstaendigung`, four recordings

Script-only drafts for the four recordings `data/listening-plan.yaml` plans for this unit. No
audio exists yet. A file under `content/listening/b2/` needs `duration_seconds`, `provenance`,
`cue_source` and `cues`, which only a rendered scene has, so the scripts are kept here until
Tonwerk publishes them and writes those files.

The three probe scripts are also the `source.turns` of
`content/exercises/b2/probe-sprache-verstaendigung-hoeren.yaml`, and the validator holds a
published transcript equal to them. The first script has no other home: the items of a task set
carry no turns.

## `ls-sprache-verstaendigung-01` — the task set's scene

Played by `content/exercises/b2/sprache-verstaendigung-aufgabe.yaml`. Level B2. Speakers `Timo`
(roster voice `jonas`) and `Mira` (roster voice `mira`), who say du. After training, at the edge of
the pitch.

```yaml
id: ls-sprache-verstaendigung-01
level: B2
title:
  en: Is Mira really leaving the club?
  ru: Правда ли, что Мира уходит из клуба?
  uk: Чи справді Міра йде з клубу?
scenario: 'Nach dem Training beim SV Nord: Timo fragt Mira, ob sie wirklich aufhört — Lena hat einen Satz weitererzählt, in der Kabine wird noch mehr geredet, und Mira stellt es richtig'
speakers:
- Timo
- Mira
transcript:
- speaker: Timo
  text: Mira, warte mal kurz. Sag mal … stimmt es, dass du aufhörst?
- speaker: Mira
  text: Aufhören? Womit denn?
- speaker: Timo
  text: Na ja, mit dem Fußball. In der Kabine reden alle darüber. Du sollst sogar schon mit dem Vorstand gesprochen haben.
- speaker: Mira
  text: Mit dem Vorstand? Nein, nur mit dem Trainer. Von wem hast du das denn?
- speaker: Timo
  text: Äh, keine Ahnung, das erzählt man eben. Aber Lena hat mir gesagt, du hättest die Nase voll. Vom Fußball, von allem.
- speaker: Mira
  text: Ach, daher kommt das! Ja, das habe ich gesagt, in der Bäckerei, am Morgen nach dem schlechten Training. Aber so war das nicht gemeint. Das ist eine Redewendung. Das heißt nur, dass ich an dem Abend genug hatte.
- speaker: Timo
  text: Hm. Da habe ich aber etwas anderes gehört. Einige sagen, du wärst schon ausgetreten.
- speaker: Mira
  text: Nein, das stimmt nicht. Ich war beim Arzt, wegen des Knies. Der hat gesagt, das sei nichts Schlimmes. Ich pausiere ein paar Wochen, mehr nicht.
- speaker: Timo
  text: Dann bleibst du also im Verein?
- speaker: Mira
  text: Natürlich bleibe ich. Am Samstag stehe ich am Rand und schaue zu. Und mit Lena rede ich morgen. Sie kann ja nichts dafür.
```

## `ls-probe-sprache-verstaendigung-hoeren-01`

Speakers `Kollege` and `Mitarbeiterin`, who say du. In an office.

```yaml
id: ls-probe-sprache-verstaendigung-hoeren-01
level: B2
title:
  en: Is the boss moving to Hamburg?
  ru: Переезжает ли начальница в Гамбург?
  uk: Чи переїжджає начальниця до Гамбурга?
scenario: 'In der Firma: Ein Kollege erzählt, die Chefin gehe nach Hamburg, und eine Mitarbeiterin, die mit ihr gesprochen hat, stellt es richtig'
speakers:
- Kollege
- Mitarbeiterin
transcript:
- speaker: Kollege
  text: Hast du schon gehört? Die Chefin soll nach Hamburg gehen.
- speaker: Mitarbeiterin
  text: Nach Hamburg? Wer sagt das denn?
- speaker: Kollege
  text: Der Kollege aus dem Lager. Er meint, sie habe sich dort schon eine Wohnung angesehen.
- speaker: Mitarbeiterin
  text: Da habe ich etwas anderes gehört. Ich habe gestern mit ihr gesprochen. Die Wohnung ist für ihre Tochter, die studiert ab Oktober in Hamburg.
- speaker: Kollege
  text: Ach so, für die Tochter! Und die Chefin bleibt hier?
- speaker: Mitarbeiterin
  text: Ja, natürlich. Sie hilft nur beim Umzug.
```

## `ls-probe-sprache-verstaendigung-hoeren-02`

Speakers `Mieterin` and `Nachbar`, who say Sie. In a stairwell.

```yaml
id: ls-probe-sprache-verstaendigung-hoeren-02
level: B2
title:
  en: Is the house being sold?
  ru: Продают ли дом?
  uk: Чи продають будинок?
scenario: 'Im Treppenhaus: Eine Mieterin hat gehört, das Haus werde verkauft, und ein Nachbar, der die Verwaltung angerufen hat, stellt es richtig'
speakers:
- Mieterin
- Nachbar
transcript:
- speaker: Mieterin
  text: Sagen Sie, stimmt es, dass unser Haus verkauft wird? Es soll schon einen Käufer geben.
- speaker: Nachbar
  text: Einen Käufer? Von wem haben Sie das?
- speaker: Mieterin
  text: Von der Frau aus dem dritten Stock. Sie sagt, alle Mieter müssten bis zum Sommer ausziehen.
- speaker: Nachbar
  text: Nein, das stimmt so nicht. Ich habe gestern die Verwaltung angerufen. Verkauft wird nur die Garage hinter dem Haus. In den Wohnungen ändert sich nichts.
- speaker: Mieterin
  text: Nur die Garage? Da bin ich aber froh.
```

## `ls-probe-sprache-verstaendigung-hoeren-03`

Speakers `Mann` and `Frau`, who say du. In front of a language school.

```yaml
id: ls-probe-sprache-verstaendigung-hoeren-03
level: B2
title:
  en: Has the teacher resigned?
  ru: Уволилась ли учительница?
  uk: Чи звільнилася вчителька?
scenario: 'Vor der Sprachschule: Ein Mann hat gehört, die Lehrerin habe gekündigt, und eine Frau aus dem Kurs stellt es richtig'
speakers:
- Mann
- Frau
transcript:
- speaker: Mann
  text: Sag mal, fällt der Deutschkurs am Abend jetzt aus? Die Lehrerin soll gekündigt haben.
- speaker: Frau
  text: Gekündigt? Wer erzählt denn so etwas?
- speaker: Mann
  text: Einer aus dem Kurs. Er sagt, sie habe eine Stelle in Berlin bekommen.
- speaker: Frau
  text: Das mit Berlin stimmt, aber anders. Sie fährt nur für eine Woche hin, zu einer Fortbildung. Danach geht der Kurs normal weiter.
- speaker: Mann
  text: Ach so. Gut, dass ich gefragt habe.
```
