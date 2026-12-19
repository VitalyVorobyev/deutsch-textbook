# Figure descriptions get a German half

Owner's brief, 2026-12-19. Vitaly Vorobyev found that a learner who chose Ukrainian or German
explanations reads English across much of the app, and asked for every explanation-language
string to exist in all four languages.

Each learning figure's *Textbeschreibung* (the `description` slot of `LearningFigure`) had EN, RU
and UK halves and no German one, so a German-medium reader got the English description. Claude
Code added a `lang-de` half to every description in eight figure components, under this brief:

- describe the picture for a reader who chose German explanations (B1+), in plain, precise
  standard German, writing from what the figure shows (its SVG and markup and its German caption),
  not word for word from the English;
- keep German example words exactly as the figure prints them, and keep the `<i>` markup the EN
  half uses for them;
- use the course's German grammar terms (Position 2, Satzende, konjugiertes Verb, Vorsilbe,
  Partizip II, Nebensatz, Dativ/Akkusativ, Wohin?/Wo?);
- report, not fix, any English description that is false about its figure (none was found).

No drawing, caption or other half changed. Vitaly has not reviewed the German text.
