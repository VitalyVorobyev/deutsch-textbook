/**
 * Exercise sets renamed to the one naming convention: `<topic>`, `<topic>-produktion`,
 * `<topic>-<point>[-transfer]`, `<topic>-hoeren`, `<topic>-diktat`, `drill-<focus>`
 * (ADR 0014), and items moved from one set to another (ADR 0019). A set id is half of every
 * attempt's identity, so both maps are permanent: an attempt logged under an old location, by an
 * older client or in an older snapshot, must keep counting for the set the item lives in now.
 *
 * They are applied wherever attempts enter, are compared or are read:
 * - `parseProgressSnapshot` on import and sync merge;
 * - `attemptKey`, so an old-location and a new-location copy of one attempt dedupe as one;
 * - `getAttempts`, so every reader sees the current location, whatever the stored blob holds;
 * - `progress:audit`, which reads snapshot files directly.
 *
 * Never remove an entry, and never give a new set an id that appears on the left:
 * its attempts would be filed under the set this map points to. `tests/set-id-migration.test.ts`
 * holds both rules against the corpus.
 */
export const SET_ID_MIGRATION: Readonly<Record<string, string>> = {
  'a1/akkusativ-anwenden': 'a1/akkusativ-produktion',
  'a1/alltag-zeit-trennbar': 'a1/alltag-zeit-produktion',
  'a1/artikel-demonstrativ': 'a1/artikel-genus-demonstrativ',
  'a1/artikel-demonstrativ-anwenden': 'a1/artikel-genus-demonstrativ-transfer',
  'a1/artikel-plural-kein': 'a1/artikel-genus-produktion',
  'a1/erste-schritte-sprechen': 'a1/erste-schritte-produktion',
  'a1/essen-einkaufen-service': 'a1/essen-trinken-produktion',
  'a1/freizeit-perfekt-a1': 'a1/freizeit-koennen-produktion',
  'a1/hoeren-alltag-zeit': 'a1/alltag-zeit-diktat',
  'a1/hoeren-essen-trinken': 'a1/essen-trinken-diktat',
  'a1/hoeren-freizeit': 'a1/freizeit-koennen-diktat',
  'a1/hoeren-stadt-wege': 'a1/stadt-wege-diktat',
  'a1/ls-akkusativ-01-hoeren': 'a1/akkusativ-hoeren',
  'a1/ls-alltag-zeit-01-hoeren': 'a1/alltag-zeit-hoeren',
  'a1/ls-artikel-genus-01-hoeren': 'a1/artikel-genus-hoeren',
  'a1/ls-erste-schritte-01-hoeren': 'a1/erste-schritte-hoeren',
  'a1/ls-essen-einkaufen-01-hoeren': 'a1/essen-trinken-hoeren',
  'a1/ls-freizeit-koennen-01-hoeren': 'a1/freizeit-koennen-hoeren',
  'a1/ls-menschen-familie-01-hoeren': 'a1/menschen-familie-hoeren',
  'a1/ls-praesens-wortstellung-01-hoeren': 'a1/praesens-wortstellung-hoeren',
  'a1/ls-stadt-wege-01-hoeren': 'a1/stadt-wege-hoeren',
  'a1/ls-wohnen-01-hoeren': 'a1/wohnen-hoeren',
  'a1/ort-richtung-praepositionen-anwenden': 'a1/ort-richtung-praepositionen-produktion',
  'a1/praesens-fragen-verneinung': 'a1/praesens-wortstellung-produktion',
  'a1/praesens-koordination': 'a1/praesens-wortstellung-koordination',
  'a1/praesens-koordination-anwenden': 'a1/praesens-wortstellung-koordination-transfer',
  'a1/praesens-koordination-ausblenden': 'a1/praesens-wortstellung-koordination-ausblenden',
  'a1/praesens-koordination-remediation': 'a1/praesens-wortstellung-koordination-remediation',
  'a1/stadt-wege-a1-grammatik': 'a1/stadt-wege-produktion',
  'a1/wortbildung-anwenden': 'a1/wortbildung-produktion',
  'a1/wortbildung-nomen': 'a1/wortbildung',
  'a2/adjektive-derselbe': 'a2/adjektive-deklination-derselbe',
  'a2/adjektive-derselbe-transfer': 'a2/adjektive-deklination-derselbe-transfer',
  'a2/alltag-produktion': 'a2/alltag-tagesablauf-produktion',
  'a2/alltag-ueber-dauer': 'a2/alltag-tagesablauf-ueber-dauer',
  'a2/einkaufen-interrogativartikel': 'a2/einkaufen-reklamation-interrogativartikel',
  'a2/einkaufen-interrogativartikel-anwenden':
    'a2/einkaufen-reklamation-interrogativartikel-transfer',
  'a2/einkaufen-kleine-mengen': 'a2/einkaufen-reklamation-kleine-mengen',
  'a2/einkaufen-kleine-mengen-transfer': 'a2/einkaufen-reklamation-kleine-mengen-transfer',
  'a2/freunde-feste-reziprok-anwenden': 'a2/freunde-feste-reziprok-transfer',
  'a2/hoeren-alltag': 'a2/alltag-tagesablauf-diktat',
  'a2/hoeren-dativ': 'a2/dativ-diktat',
  'a2/infinitiv-nicht-brauchen': 'a2/infinitiv-mit-zu-nicht-brauchen',
  'a2/infinitiv-nicht-brauchen-transfer': 'a2/infinitiv-mit-zu-nicht-brauchen-transfer',
  'a2/lernen-meinung-nach': 'a2/lernen-verstehen-meinung-nach',
  'a2/lernen-meinung-nach-transfer': 'a2/lernen-verstehen-meinung-nach-transfer',
  'a2/ls-adjektive-deklination-01-hoeren': 'a2/adjektive-deklination-hoeren',
  'a2/ls-aemter-dienstleistungen-01-hoeren': 'a2/aemter-dienstleistungen-hoeren',
  'a2/ls-alltag-tagesablauf-01-hoeren': 'a2/alltag-tagesablauf-hoeren',
  'a2/ls-arbeit-beruf-01-hoeren': 'a2/arbeit-beruf-hoeren',
  'a2/ls-biografie-erfahrungen-01-hoeren': 'a2/biografie-erfahrungen-hoeren',
  'a2/ls-dativ-01-hoeren': 'a2/dativ-hoeren',
  'a2/ls-einkaufen-reklamation-01-hoeren': 'a2/einkaufen-reklamation-hoeren',
  'a2/ls-freunde-feste-01-hoeren': 'a2/freunde-feste-hoeren',
  'a2/ls-gesundheit-arzttermin-01-hoeren': 'a2/gesundheit-arzttermin-hoeren',
  'a2/ls-infinitiv-mit-zu-01-hoeren': 'a2/infinitiv-mit-zu-hoeren',
  'a2/ls-lernen-verstehen-01-hoeren': 'a2/lernen-verstehen-hoeren',
  'a2/ls-man-und-besitz-01-hoeren': 'a2/man-und-besitz-hoeren',
  'a2/ls-modalverben-01-hoeren': 'a2/modalverben-hoeren',
  'a2/ls-nebensaetze-plaene-01-hoeren': 'a2/nebensaetze-plaene-hoeren',
  'a2/ls-perfekt-haben-sein-01-hoeren': 'a2/perfekt-haben-sein-hoeren',
  'a2/ls-reisen-verkehr-01-hoeren': 'a2/reisen-verkehr-hoeren',
  'a2/ls-relativsaetze-01-hoeren': 'a2/relativsaetze-hoeren',
  'a2/ls-termine-vereinbaren-01-hoeren': 'a2/termine-vereinbaren-hoeren',
  'a2/ls-trennbare-verben-01-hoeren': 'a2/trennbare-verben-hoeren',
  'a2/ls-verben-mit-praepositionen-01-hoeren': 'a2/verben-mit-praepositionen-hoeren',
  'a2/ls-verbindungen-folgen-01-hoeren': 'a2/verbindungen-folgen-hoeren',
  'a2/ls-wohnen-umzug-01-hoeren': 'a2/wohnen-umzug-hoeren',
  'a2/perfekt-produktion': 'a2/perfekt-haben-sein-produktion',
  'a2/termine-produktion': 'a2/termine-vereinbaren-produktion',
  'a2/verben-mit-kasus-anwenden': 'a2/verben-mit-kasus-produktion',
  'a2/verbindungen-darum-daher': 'a2/verbindungen-folgen-darum-daher',
  'a2/verbindungen-darum-daher-transfer': 'a2/verbindungen-folgen-darum-daher-transfer',
  'a2/wohnen-raumgrenzen': 'a2/wohnen-umzug-raumgrenzen',
  'a2/wohnen-raumgrenzen-transfer': 'a2/wohnen-umzug-raumgrenzen-transfer',
  'a2/wohnen-richtungsadverbien': 'a2/wohnen-umzug-richtungsadverbien',
  'a2/wohnen-richtungsadverbien-transfer': 'a2/wohnen-umzug-richtungsadverbien-transfer',
  'a2/zeit-praepositionen-anwenden': 'a2/zeit-praepositionen-produktion',
  'b1/ls-arbeit-bewerbung-01-hoeren': 'b1/arbeit-bewerbung-hoeren',
  'b1/ls-erfahrungen-erzaehlen-01-hoeren': 'b1/erfahrungen-erzaehlen-hoeren',
  'b1/ls-gesundheit-wohlbefinden-01-hoeren': 'b1/gesundheit-wohlbefinden-hoeren',
  'b1/ls-konsum-umwelt-01-hoeren': 'b1/konsum-umwelt-hoeren',
  'b1/ls-leben-veraendern-01-hoeren': 'b1/leben-veraendern-hoeren',
  'b1/ls-lernen-zukunft-01-hoeren': 'b1/lernen-zukunft-hoeren',
  'b1/ls-meinung-medien-01-hoeren': 'b1/meinung-medien-hoeren',
  'b1/ls-regeln-verantwortung-01-hoeren': 'b1/regeln-verantwortung-hoeren',
  'b1/ls-reisen-probleme-01-hoeren': 'b1/reisen-probleme-hoeren',
};

/**
 * Items moved between sets with their history (ADR 0019): `"<old-set-id>::<item-id>"` to the id of
 * the set that holds the item now. The item id and its revision travel unchanged; only the set
 * half of its location changes. A key names its set by the current id, so a lookup takes the set
 * map first; a moved item may move again, so the lookup follows the chain.
 *
 * `itemMoveProblems` holds every entry against the corpus (run by `bun run validate`): the new set
 * holds the item, the old location never holds it again, and every chain ends.
 */
export const ITEM_MOVES: Readonly<Record<string, string>> = {
  'a1/alltag-zeit-produktion::tagesablauf-trennbar-sprechen': 'a1/alltag-zeit-sprechen',
  'a1/essen-trinken-produktion::audio-zahlen-was': 'a1/essen-trinken-bezahlen-hoeren',
  'a1/essen-trinken-produktion::audio-zahlen-preis': 'a1/essen-trinken-bezahlen-hoeren',
  'a1/essen-trinken-produktion::vorlieben-sprechen': 'a1/essen-trinken-vorlieben-sprechen',
  'a1/essen-trinken-produktion::im-cafe-bestellen-sprechen': 'a1/essen-trinken-sprechen',
  'a1/essen-trinken-produktion::bezahlen-sprechen': 'a1/essen-trinken-sprechen',
  'a1/freizeit-koennen-produktion::wochenende-sprechen': 'a1/freizeit-koennen-sprechen',
  'a1/freizeit-koennen-produktion::hobbies-sprechen': 'a1/freizeit-koennen-sprechen',
  'a1/menschen-familie-produktion::familie-kurz-vorstellen-sprechen':
    'a1/menschen-familie-sprechen',
  'a1/ort-richtung-praepositionen-produktion::sprechen-treffpunkt-aendern':
    'a1/ort-richtung-praepositionen-sprechen',
  'a1/praesens-wortstellung-produktion::fragen-partner-sprechen':
    'a1/praesens-wortstellung-sprechen',
  'a1/stadt-wege-produktion::weg-zur-post-sprechen': 'a1/stadt-wege-sprechen',
  'a1/stadt-wege-produktion::verkehrsmittel-sprechen': 'a1/stadt-wege-verkehrsmittel-sprechen',
  'a1/wohnen-produktion::wohnung-lage-sprechen': 'a1/wohnen-sprechen',
  'a2/adjektive-deklination-produktion::audio-anzeige-wohnung':
    'a2/adjektive-deklination-wohnung-hoeren',
  'a2/adjektive-deklination-produktion::speak-was-suchen-sie': 'a2/adjektive-deklination-sprechen',
  'a2/aemter-dienstleistungen-produktion::hoeren-diktat-unterlagen':
    'a2/aemter-dienstleistungen-diktat',
  'a2/aemter-dienstleistungen-produktion::sprechen-am-schalter':
    'a2/aemter-dienstleistungen-sprechen',
  'a2/alltag-tagesablauf-produktion::audio-wg-rhythmus': 'a2/alltag-tagesablauf-wg-hoeren',
  'a2/alltag-tagesablauf-produktion::sprechen-wg-tagesablauf': 'a2/alltag-tagesablauf-sprechen',
  'a2/arbeit-beruf-produktion::hoeren-diktat-anfangen': 'a2/arbeit-beruf-diktat',
  'a2/arbeit-beruf-produktion::sprechen-aufgaben-beschreiben': 'a2/arbeit-beruf-sprechen',
  'a2/arbeit-beruf-produktion::sprechen-schicht-tauschen': 'a2/arbeit-beruf-schicht-sprechen',
  'a2/biografie-erfahrungen-produktion::hoeren-interview-nowak':
    'a2/biografie-erfahrungen-interview-hoeren',
  'a2/biografie-erfahrungen-produktion::sprechen-interview-partner':
    'a2/biografie-erfahrungen-sprechen',
  'a2/dativ-produktion::hoeren-kiste-lampe': 'a2/dativ-kiste-hoeren',
  'a2/dativ-produktion::sprechen-lampe-zurueckbringen': 'a2/dativ-sprechen',
  'a2/einkaufen-reklamation-produktion::sprechen-umtausch-sportladen':
    'a2/einkaufen-reklamation-sprechen',
  'a2/gesundheit-arzttermin-produktion::sprechen-beim-arzt': 'a2/gesundheit-arzttermin-sprechen',
  'a2/gesundheit-arzttermin-produktion::sprechen-praxis-voicemail':
    'a2/gesundheit-arzttermin-nachricht-sprechen',
  'a2/infinitiv-mit-zu-produktion::audio-wochenendplaene': 'a2/infinitiv-mit-zu-wochenende-hoeren',
  'a2/infinitiv-mit-zu-produktion::speak-wozu-lernen-sie-deutsch': 'a2/infinitiv-mit-zu-sprechen',
  'a2/infinitiv-mit-zu-produktion::sprechen-kurs-entlastung':
    'a2/infinitiv-mit-zu-formular-sprechen',
  'a2/lernen-verstehen-produktion::sprechen-dreimal-nachfragen': 'a2/lernen-verstehen-sprechen',
  'a2/lernen-verstehen-produktion::sprechen-lernweg': 'a2/lernen-verstehen-lernweg-sprechen',
  'a2/man-und-besitz-produktion::audio-hausordnung': 'a2/man-und-besitz-hausordnung-hoeren',
  'a2/man-und-besitz-produktion::speak-regeln-erklaeren': 'a2/man-und-besitz-sprechen',
  'a2/modalverben-produktion::sprechen-an-der-rezeption': 'a2/modalverben-sprechen',
  'a2/natur-wetter-produktion::diktat-wetter': 'a2/natur-wetter-diktat',
  'a2/natur-wetter-produktion::sprechen-wetter': 'a2/natur-wetter-sprechen',
  'a2/nebensaetze-plaene-produktion::hoeren-ausflug-planen': 'a2/nebensaetze-plaene-ausflug-hoeren',
  'a2/nebensaetze-plaene-produktion::sprechen-grund-und-vorschlag':
    'a2/nebensaetze-plaene-sprechen',
  'a2/perfekt-haben-sein-produktion::hoeren-markus-wochenende':
    'a2/perfekt-haben-sein-wochenende-hoeren',
  'a2/perfekt-haben-sein-produktion::sprechen-kaffeeautomat': 'a2/perfekt-haben-sein-sprechen',
  'a2/reisen-verkehr-produktion::sprechen-am-schalter': 'a2/reisen-verkehr-sprechen',
  'a2/reisen-verkehr-produktion::sprechen-reise-berichten': 'a2/reisen-verkehr-sprechen',
  'a2/relativsaetze-produktion::audio-wohnungssuche': 'a2/relativsaetze-wohnungssuche-hoeren',
  'a2/relativsaetze-produktion::speak-etwas-erklaeren': 'a2/relativsaetze-sprechen',
  'a2/termine-vereinbaren-produktion::sprechen-termin-verschieben':
    'a2/termine-vereinbaren-sprechen',
  'a2/trennbare-verben-produktion::hoeren-anruf-bahnhof': 'a2/trennbare-verben-anruf-hoeren',
  'a2/trennbare-verben-produktion::sprechen-am-telefon': 'a2/trennbare-verben-sprechen',
  'a2/verben-mit-kasus-produktion::sprechen-aufgaben-verteilen': 'a2/verben-mit-kasus-sprechen',
  'a2/verben-mit-praepositionen-produktion::sprechen-plan-vergleichen':
    'a2/verben-mit-praepositionen-sprechen',
  'a2/verbindungen-folgen-produktion::audio-umzug-geschichte':
    'a2/verbindungen-folgen-umzug-hoeren',
  'a2/verbindungen-folgen-produktion::speak-warum-hier': 'a2/verbindungen-folgen-sprechen',
  'a2/wohnen-umzug-produktion::hoeren-wohin-kommt-das-regal': 'a2/wohnen-umzug-regal-hoeren',
  'a2/wohnen-umzug-produktion::sprechen-heizung-kaputt': 'a2/wohnen-umzug-sprechen',
  'a2/zeit-praepositionen-produktion::sprechen-termin-erklaeren': 'a2/zeit-praepositionen-sprechen',
  'a2/freunde-feste-produktion::hoeren-diktat-mitbringen': 'a2/freunde-feste-diktat',
  'a2/freunde-feste-produktion::schreiben-einladung': 'a2/freunde-feste-schreiben',
  'a2/freunde-feste-produktion::sprechen-glueckwunsch-tischrede': 'a2/freunde-feste-sprechen',
  'a2/freunde-feste-produktion::sprechen-gruppenchat-absprache': 'a2/freunde-feste-sprechen',
  'b1/bildungswege-produktion::diktat-anmeldung': 'b1/bildungswege-diktat',
  'b1/bildungswege-produktion::sprechen-kita': 'b1/bildungswege-sprechen',
  'b1/erfahrungen-erzaehlen-produktion::hoeren-diktat-zug': 'b1/erfahrungen-erzaehlen-diktat',
  'b1/erfahrungen-erzaehlen-produktion::sprechen-nacherzaehlen':
    'b1/erfahrungen-erzaehlen-sprechen',
  'b1/gesellschaft-zusammenleben-produktion::hoeren-diktat': 'b1/gesellschaft-zusammenleben-diktat',
  'b1/gesellschaft-zusammenleben-produktion::sprechen-einwand':
    'b1/gesellschaft-zusammenleben-sprechen',
  'b1/gesellschaft-zusammenleben-produktion::sprechen-kompromiss':
    'b1/gesellschaft-zusammenleben-sprechen',
  'b1/gesundheit-wohlbefinden-produktion::hoeren-diktat-garten':
    'b1/gesundheit-wohlbefinden-diktat',
  'b1/gesundheit-wohlbefinden-produktion::sprechen-beschwerden-apotheke':
    'b1/gesundheit-wohlbefinden-sprechen',
  'b1/gesundheit-wohlbefinden-produktion::sprechen-ratschlag-freundin':
    'b1/gesundheit-wohlbefinden-rat-sprechen',
  'b1/gesundheit-wohlbefinden-produktion::sprechen-gewohnheiten':
    'b1/gesundheit-wohlbefinden-gewohnheiten-sprechen',
  'b1/leben-veraendern-produktion::hoeren-diktat-haus': 'b1/leben-veraendern-diktat',
  'b1/leben-veraendern-produktion::sprechen-wohnungsvergleich': 'b1/leben-veraendern-sprechen',
  'b1/lernen-zukunft-produktion::hoeren-diktat': 'b1/lernen-zukunft-diktat',
  'b1/lernen-zukunft-produktion::sprechen-ziele': 'b1/lernen-zukunft-sprechen',
  'b1/lernen-zukunft-produktion::sprechen-abendkurs': 'b1/lernen-zukunft-sprechen',
  'b1/polizei-anzeige-produktion::diktat-anzeige': 'b1/polizei-anzeige-diktat',
  'b1/polizei-anzeige-produktion::sprechen-schalter': 'b1/polizei-anzeige-sprechen',
  'b1/polizei-anzeige-produktion::sprechen-weitergeben': 'b1/polizei-anzeige-sprechen',
  'b1/regeln-verantwortung-produktion::hoeren-diktat': 'b1/regeln-verantwortung-diktat',
  'b1/regeln-verantwortung-produktion::sprechen-aushandeln': 'b1/regeln-verantwortung-sprechen',
  'b1/reisen-probleme-produktion::hoeren-diktat': 'b1/reisen-probleme-diktat',
  'b1/reisen-probleme-produktion::sprechen-panne': 'b1/reisen-probleme-sprechen',
  'b1/reisen-probleme-produktion::sprechen-was-waere-wenn': 'b1/reisen-probleme-sprechen',
  'b1/sucht-lebensstil-produktion::diktat-sein-lassen': 'b1/sucht-lebensstil-diktat',
  'b1/sucht-lebensstil-produktion::sprechen-gewohnheit': 'b1/sucht-lebensstil-sprechen',
  'b1/unfall-notruf-produktion::diktat-notruf': 'b1/unfall-notruf-diktat',
  'b1/unfall-notruf-produktion::sprechen-notruf': 'b1/unfall-notruf-sprechen',
  'b1/unfall-notruf-produktion::sprechen-hergang': 'b1/unfall-notruf-hergang-sprechen',
  'b1/versicherungen-behoerden-produktion::diktat-frist': 'b1/versicherungen-behoerden-diktat',
  'b1/versicherungen-behoerden-produktion::sprechen-schalter':
    'b1/versicherungen-behoerden-sprechen',
  'b1/versicherungen-behoerden-produktion::sprechen-frist':
    'b1/versicherungen-behoerden-frist-sprechen',
  'b1/arbeit-bewerbung-produktion::lesen-stellenanzeige': 'b1/arbeit-bewerbung-dokument',
  'b1/arbeit-bewerbung-produktion::schreiben-bewerbung': 'b1/arbeit-bewerbung-dokument',
  'b1/arbeit-bewerbung-produktion::hoeren-interview-verstehen':
    'b1/arbeit-bewerbung-interview-hoeren',
  'b1/arbeit-bewerbung-produktion::hoeren-diktat-neues': 'b1/arbeit-bewerbung-diktat',
  'b1/arbeit-bewerbung-produktion::sprechen-erfahrung': 'b1/arbeit-bewerbung-sprechen',
  'b1/arbeit-bewerbung-produktion::sprechen-interview-turns': 'b1/arbeit-bewerbung-sprechen',
  'b1/digitales-leben-produktion::hoeren-hilfe-anruf': 'b1/digitales-leben-hilfe-hoeren',
  'b1/digitales-leben-produktion::hoeren-diktat-meldung': 'b1/digitales-leben-diktat',
  'b1/digitales-leben-produktion::sprechen-mediennutzung': 'b1/digitales-leben-sprechen',
  'b1/geld-vertraege-produktion::hoeren-anbieter-rechnung': 'b1/geld-vertraege-rechnung-hoeren',
  'b1/geld-vertraege-produktion::hoeren-diktat-faelligkeit': 'b1/geld-vertraege-diktat',
  'b1/geld-vertraege-produktion::sprechen-vertrag-nachfragen': 'b1/geld-vertraege-sprechen',
  'b1/geld-vertraege-produktion::sprechen-tarife-vergleichen':
    'b1/geld-vertraege-vergleich-sprechen',
  'b1/gespraech-steuern-produktion::hoeren-besprechung': 'b1/gespraech-steuern-besprechung-hoeren',
  'b1/gespraech-steuern-produktion::sprechen-besprechung': 'b1/gespraech-steuern-sprechen',
  'b1/gespraech-steuern-produktion::sprechen-abschluss': 'b1/gespraech-steuern-nachricht-sprechen',
  'b1/informationen-vermitteln-produktion::hoeren-nachricht-aufnehmen':
    'b1/informationen-vermitteln-nachricht-hoeren',
  'b1/informationen-vermitteln-produktion::hoeren-diktat-frage':
    'b1/informationen-vermitteln-diktat',
  'b1/informationen-vermitteln-produktion::sprechen-mitteilung-weitergeben':
    'b1/informationen-vermitteln-sprechen',
  'b1/konsum-umwelt-produktion::hoeren-durchsage': 'b1/konsum-umwelt-durchsage-hoeren',
  'b1/konsum-umwelt-produktion::hoeren-diktat-je': 'b1/konsum-umwelt-diktat',
  'b1/konsum-umwelt-produktion::sprechen-vergleich': 'b1/konsum-umwelt-sprechen',
  'b1/kultur-freizeit-produktion::hoeren-kulturbuero': 'b1/kultur-freizeit-kulturbuero-hoeren',
  'b1/kultur-freizeit-produktion::hoeren-diktat-treffpunkt': 'b1/kultur-freizeit-diktat',
  'b1/kultur-freizeit-produktion::sprechen-empfehlung-einigung': 'b1/kultur-freizeit-sprechen',
  'b1/meinung-medien-produktion::hoeren-radio-umfrage': 'b1/meinung-medien-umfrage-hoeren',
  'b1/meinung-medien-produktion::hoeren-diktat-da': 'b1/meinung-medien-diktat',
  'b1/meinung-medien-produktion::sprechen-meinung': 'b1/meinung-medien-sprechen',
};

/** The current id of a set, for an id that may predate a rename. */
export function currentSetId(setId: string): string {
  return Object.hasOwn(SET_ID_MIGRATION, setId) ? SET_ID_MIGRATION[setId]! : setId;
}

/** Hops a chain of moves may take before it is treated as a cycle (`itemMoveProblems` fails one). */
const MAX_MOVE_HOPS = 32;

/** The set that holds an item now, for a location that may predate a rename or a move. */
export function currentItemSetId(setId: string, itemId: string): string {
  let current = currentSetId(setId);
  for (let hop = 0; hop < MAX_MOVE_HOPS; hop++) {
    const key = `${current}::${itemId}`;
    if (!Object.hasOwn(ITEM_MOVES, key)) return current;
    const next = ITEM_MOVES[key]!;
    current = currentSetId(next);
  }
  return current;
}

/**
 * Every earlier location an item at `setId` was moved from, as `<set-id>::<item-id>` — what a
 * reader of per-item local state (a write draft) looks up when the current key holds nothing.
 */
export function formerItemLocations(setId: string, itemId: string): string[] {
  return Object.keys(ITEM_MOVES).filter((key) => {
    const cut = key.lastIndexOf('::');
    return key.slice(cut + 2) === itemId && currentItemSetId(key.slice(0, cut), itemId) === setId;
  });
}

/**
 * Attempts with every location current. Returns the input array itself when nothing needed
 * renaming or moving, so the common case allocates nothing and an unchanged blob is not rewritten.
 */
export function migrateAttemptSetIds<T extends { setId: string; itemId: string }>(
  attempts: T[],
): T[] {
  const stale = (attempt: T) => currentItemSetId(attempt.setId, attempt.itemId) !== attempt.setId;
  if (!attempts.some(stale)) return attempts;
  return attempts.map((attempt) =>
    stale(attempt)
      ? { ...attempt, setId: currentItemSetId(attempt.setId, attempt.itemId) }
      : attempt,
  );
}

/**
 * What the corpus must keep true of a move map, as messages (empty when it holds):
 * - a key is `<set-id>::<item-id>`, names its set by the current id (never a renamed one), and
 *   names a different set than its target;
 * - the set a move ends in exists and holds the item;
 * - the location a key names holds no item of that id — a moved-out
 *   location is never reused, or its new item would inherit the moved item's history;
 * - every chain ends.
 *
 * `sets` maps each current set id to the item ids it holds. The map is a parameter so the tests
 * can watch each rule fail on a planted entry.
 */
export function itemMoveProblems(
  sets: ReadonlyMap<string, ReadonlySet<string>>,
  moves: Readonly<Record<string, string>> = ITEM_MOVES,
): string[] {
  const problems: string[] = [];
  const target = (setId: string, itemId: string): string | undefined => {
    const key = `${setId}::${itemId}`;
    return Object.hasOwn(moves, key) ? moves[key] : undefined;
  };
  for (const [key, to] of Object.entries(moves)) {
    const cut = key.lastIndexOf('::');
    const from = cut > 0 ? key.slice(0, cut) : '';
    const itemId = cut > 0 ? key.slice(cut + 2) : '';
    if (!from || !itemId || from.includes(':') || itemId.includes(':')) {
      problems.push(`item move "${key}" is not <set-id>::<item-id>`);
      continue;
    }
    if (currentSetId(from) !== from) {
      problems.push(
        `item move "${key}" names a renamed set — write it under the current id, "${currentSetId(from)}::${itemId}"`,
      );
      continue;
    }
    if (from === currentSetId(to)) {
      problems.push(`item move "${key}" points to its own set`);
      continue;
    }
    if (sets.get(from)?.has(itemId))
      problems.push(
        `item move "${key}": "${from}" still holds "${itemId}" — a moved-out location is never reused`,
      );
    let at = currentSetId(to);
    const seen = new Set([from]);
    let ended = false;
    for (let hop = 0; hop < MAX_MOVE_HOPS; hop++) {
      if (seen.has(at)) break;
      seen.add(at);
      const next = target(at, itemId);
      if (next === undefined) {
        ended = true;
        break;
      }
      at = currentSetId(next);
    }
    if (!ended) {
      problems.push(`item move "${key}" never ends — its chain returns to a set it left`);
      continue;
    }
    if (!sets.has(at)) problems.push(`item move "${key}" ends in "${at}", which is not a set`);
    else if (!sets.get(at)!.has(itemId))
      problems.push(`item move "${key}" ends in "${at}", which holds no item "${itemId}"`);
  }
  return problems;
}
