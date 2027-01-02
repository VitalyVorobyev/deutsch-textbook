/**
 * Mischung — what the render actually produced, and the two buttons that produce it.
 *
 * **Everything drawn here is measured, or planned by the engine.** The lanes come from the render
 * manifest's own `timeline`: where each turn, bed and event landed after pace, overlap and the
 * difficulty deltas were applied. A scene's authored `at_ms` is a *request*, and drawing it as a
 * time would make the picture agree with the document exactly when the render disagrees with both.
 * A draft dragged on the timeline is drawn where the engine's plan puts it, from the same timing
 * code and the takes it already holds (`Zeitleiste`). Before a render there is no picture — which
 * is the honest state, not an empty one.
 *
 * **The lanes are drawn in shape, not in a new colour.** Tonwerk spends hue on one distinction —
 * what a machine measured against what a person vouched for — so a bed is a dim graphite band, a
 * turn is a lit cyan bar, and an event is a tick with a cap. The only hue that enters is red, and
 * only where the transcript check failed on that turn: a verdict, which is what hue is for.
 *
 * **A run says how long it has been running.** A cold render synthesises every line through a
 * local model (~30 s); a warm one is a cache walk (under 3 s). A button that greys out identically
 * for both is a button that looks broken half the time, so the elapsed second is on it — and the
 * node counts are on the answer, because "24 of 26 nodes came from the cache" is the argument the
 * whole graph exists to make.
 *
 * **This view produces audio; it never signs it.** The approval already recorded is shown here
 * because a reviewer editing a scene must see whether it still covers these bytes — but giving one
 * is Prüfung's, on a page whose whole layout is the listen-first discipline. A "freigeben" button
 * beside the render button would put a signature one click from the thing that invalidates it.
 */
import { Button, ButtonLink } from '@vitavision/ui';
import { useMemo, useRef } from 'react';
import { Marke, Platte, Zustand } from '../../components/Platte';
import { Spielbereich, Spieler } from '../../components/Spieler';
import { dauer, kurzSha, prozent, zahl, zeitpunkt } from '../../format';
import { href } from '../../router';
import { useVorgang } from '../../vorgang';
import { fehlerText } from '../fehler';
import { Pult } from './Pult';
import { Zeitleiste } from './Zeitleiste';
import type { Api } from '../../api';
import type { Acoustics, Approval, QaReport, RenderRow, SpeakerQa } from '../../contracts';
import type { Scene } from '@da/schema/audio-scene';

export function MischungModus({
  scene,
  entwurf,
  setEntwurf,
  bearbeitbar,
  slug,
  renders,
  qa,
  approval,
  sceneSha,
  variante,
  setVariante,
  stage,
  geaendert,
  api,
  nachLauf,
  akustik,
}: {
  scene: Scene;
  /** The draft the pult edits; `scene` is the saved revision the render belongs to. */
  entwurf: Scene;
  setEntwurf(next: Scene): void;
  bearbeitbar: boolean;
  slug: string;
  renders: RenderRow[];
  qa: QaReport | null;
  approval: Approval | null;
  sceneSha: string;
  variante: string;
  setVariante(next: string): void;
  /** The project's stage, so this view can point at the review instead of imitating it. */
  stage: string;
  /** The draft has unsaved edits, so the render on screen is of other bytes. */
  geaendert: boolean;
  api: Api;
  nachLauf(): void;
  /** The device catalog the pult's places pick from. */
  akustik: Acoustics | null;
}): React.JSX.Element {
  const bericht = useRef<HTMLDivElement | null>(null);
  const stand = renders.find((row) => row.variant === variante) ?? null;

  const rendern = useVorgang(() => api.renderScene(slug, variante));
  const pruefen = useVorgang(() => api.runQa(slug, variante));

  const rollen = useMemo(
    () => new Map(scene.script.map((utterance) => [utterance.id, utterance.role])),
    [scene.script],
  );
  // A per-utterance verdict, so a failed turn can be marked in the lane it was heard in rather
  // than only in a table underneath.
  const urteile = useMemo(
    () =>
      new Map((qa?.transcripts?.lines ?? []).map((line) => [line.line_id, line.passed] as const)),
    [qa],
  );

  const fertig = rendern.ergebnis ?? pruefen.ergebnis;

  return (
    <Spielbereich>
      <Platte
        titel="Varianten"
        zaehler={`${zahl(renders.filter((row) => row.rendered).length)} von ${zahl(renders.length)} gerendert`}
        erklaerung="Ein Renderstand gilt für genau diese Szenen-Bytes. Nach einer Revision steht hier überall wieder „nicht gerendert“ — das alte Audio gehört zu einem anderen Text."
      >
        {renders.length === 0 ? (
          <Zustand
            art="leer"
            text="Diese Szene erklärt keine Variante, also gibt es nichts zu rendern."
          />
        ) : (
          <div className="variantenwahl" role="group" aria-label="Variante">
            {renders.map((row) => (
              <button
                key={row.variant}
                type="button"
                className="variantenknopf"
                aria-pressed={row.variant === variante}
                onClick={() => setVariante(row.variant)}
              >
                <span className="zahl">{row.variant}</span>
                <span className="variantenknopf-stand">
                  {row.rendered ? dauer(row.duration_ms) : 'nicht gerendert'}
                </span>
              </button>
            ))}
          </div>
        )}
      </Platte>

      <Platte
        titel="Lauf"
        erklaerung="Rendern erzeugt die Aufnahme aus diesen Bytes; die Prüfung transkribiert sie und hält sie gegen das Skript. Beides läuft örtlich und dauert."
      >
        {geaendert ? (
          <p className="hinweis" style={{ marginBottom: 'var(--ton-mass-4)' }}>
            Der Entwurf ist geändert und noch nicht gespeichert. Gerendert würde die zuletzt
            gespeicherte Fassung — nicht das, was oben im Skript steht.
          </p>
        ) : null}
        <div className="reihe">
          <Button
            variant="primary"
            size="sm"
            disabled={rendern.laeuft || pruefen.laeuft || renders.length === 0}
            onClick={() => {
              rendern.starten();
              pruefen.vergessen();
            }}
          >
            {rendern.laeuft ? (
              <>
                Rendert … <span className="zahl">{rendern.sekunden} s</span>
              </>
            ) : (
              `${variante} rendern`
            )}
          </Button>
          <Button
            size="sm"
            disabled={rendern.laeuft || pruefen.laeuft || !stand?.rendered}
            title={stand?.rendered ? undefined : 'Erst rendern: die Prüfung braucht einen Master.'}
            onClick={() => {
              pruefen.starten();
              rendern.vergessen();
            }}
          >
            {pruefen.laeuft ? (
              <>
                Prüft … <span className="zahl">{pruefen.sekunden} s</span>
              </>
            ) : (
              'Automatisch prüfen'
            )}
          </Button>
          {stand?.has_master ? (
            <Spieler
              pfad={`/api/scenes/${encodeURIComponent(slug)}/renders/${encodeURIComponent(variante)}/master`}
              name={`Master ${variante}`}
            />
          ) : (
            <span className="entfernt spieler-leer">kein Master dieser Bytes</span>
          )}
        </div>

        {rendern.ergebnis ? (
          <p className="lauf-ergebnis" role="status">
            <span className="zahl">{zahl(rendern.ergebnis.nodes_evaluated)}</span> Knoten gerechnet,{' '}
            <span className="zahl">{zahl(rendern.ergebnis.nodes_cached)}</span> aus dem Cache ·
            Länge <span className="zahl">{dauer(rendern.ergebnis.duration_ms)}</span>
          </p>
        ) : null}
        {pruefen.ergebnis ? (
          <p className="lauf-ergebnis" role="status">
            Prüfung{' '}
            {pruefen.ergebnis.passed ? (
              <Marke ton="messung">bestanden</Marke>
            ) : (
              <Marke ton="alarm">durchgefallen</Marke>
            )}
          </p>
        ) : null}
        {rendern.fehler ? (
          <p className="hinweis hinweis-alarm" role="alert">
            {fehlerText(rendern.fehler)}
          </p>
        ) : null}
        {pruefen.fehler ? (
          <p className="hinweis hinweis-alarm" role="alert">
            {fehlerText(pruefen.fehler)}
          </p>
        ) : null}
        {fertig ? (
          <Button size="sm" style={{ marginTop: 'var(--ton-mass-3)' }} onClick={nachLauf}>
            Szene neu lesen
          </Button>
        ) : null}
      </Platte>

      <Platte
        titel="Zeitleiste"
        zaehler={stand?.rendered ? dauer(stand.duration_ms) : undefined}
        erklaerung="Wo alles im fertigen Master tatsächlich liegt — gemessen beim Rendern. Jedes Stück zeigt die Wellenform seiner eigenen Spur und lässt sich einzeln hören. Ziehen verschiebt es im Entwurf; dann zeigt die Leiste, wo der nächste Render es hinlegen würde."
        randlos
      >
        {stand?.rendered && stand.timeline.length > 0 ? (
          <Zeitleiste
            api={api}
            slug={slug}
            variante={variante}
            stand={`${stand.master_sha256 ?? ''}@${stand.created_at ?? ''}`}
            spans={stand.timeline}
            dauerMs={stand.duration_ms ?? 0}
            rollen={rollen}
            reihenfolge={scene.cast.map((member) => member.role)}
            urteile={urteile}
            original={scene}
            entwurf={entwurf}
            setEntwurf={setEntwurf}
            bearbeitbar={bearbeitbar}
            spurenDa={stand.artifacts.every((stueck) => stueck.kind !== 'stem' || stueck.on_disk)}
          />
        ) : (
          <Zustand
            art="leer"
            text="Es gibt keinen Render dieser Bytes, also auch nichts zu zeichnen."
          />
        )}
      </Platte>

      <Pult entwurf={entwurf} setEntwurf={setEntwurf} bearbeitbar={bearbeitbar} akustik={akustik} />

      <Platte
        titel="Prüfergebnis"
        zaehler={
          qa?.passed === undefined ? undefined : (
            <Marke ton={qa.passed ? 'messung' : 'alarm'}>
              {qa.passed ? 'bestanden' : 'durchgefallen'}
            </Marke>
          )
        }
        erklaerung="Erkannte Wörter gegen erwartete, je Äußerung. Eine bestandene Prüfung ist keine Freigabe."
      >
        {qa === null ? (
          <Zustand art="leer" text="Für diese Variante liegt keine automatische Prüfung vor." />
        ) : (
          <>
            <div className="reihe">
              <Marke ton={(qa.transcripts?.full_wer ?? 0) > 0.08 ? 'alarm' : 'ruhig'}>
                Gesamt-WER {prozent(qa.transcripts?.full_wer)}
              </Marke>
              <Sprecherchip speaker={qa.speaker_qa} />
              {(qa.transcripts?.lines ?? []).map((line) => (
                <Marke
                  key={line.line_id}
                  ton={line.passed ? 'messung' : 'alarm'}
                  titel={line.passed ? line.transcript : `erkannt: ${line.transcript}`}
                >
                  {line.line_id} {prozent(line.wer)}
                </Marke>
              ))}
            </div>
            <Button
              size="sm"
              style={{ marginTop: 'var(--ton-mass-4)' }}
              onClick={() => bericht.current?.scrollIntoView({ block: 'start' })}
            >
              Ganzen Bericht lesen
            </Button>
          </>
        )}
      </Platte>

      <div ref={bericht}>
        <Bericht qa={qa} />
      </div>

      <Stuecke stand={stand} slug={slug} variante={variante} />
      <Freigabe approval={approval} sceneSha={sceneSha} slug={slug} stage={stage} />
    </Spielbereich>
  );
}

function Sprecherchip({ speaker }: { speaker: SpeakerQa | undefined }): React.JSX.Element {
  if (speaker === undefined) return <Marke>Stimmkonsistenz nicht Teil des Berichts</Marke>;
  if (typeof speaker === 'string') {
    // A check that could not run must never look like a check that passed.
    return <Marke titel="Die Prüfung konnte nicht laufen.">Stimme nicht gemessen: {speaker}</Marke>;
  }
  const werte = (speaker.characters ?? [])
    .map((character) => character.minimum_similarity)
    .filter((wert): wert is number => typeof wert === 'number');
  const kleinste = werte.length ? Math.min(...werte) : null;
  return (
    <Marke ton="messung" titel="Kleinste gemessene Ähnlichkeit über alle Sprecher.">
      Stimme min {kleinste === null ? '–' : kleinste.toFixed(3)}
    </Marke>
  );
}

function Bericht({ qa }: { qa: QaReport | null }): React.JSX.Element {
  const zeilen = qa?.transcripts?.lines ?? [];
  return (
    <Platte
      titel="Prüfbericht"
      zaehler={qa?.scene_sha256 ? `Sha ${kurzSha(qa.scene_sha256)}` : undefined}
      erklaerung="Erwartet gegen erkannt, Wort für Wort. Was hier auffällt, ist eine Aussprache- oder eine Textentscheidung — selten beides."
      randlos
    >
      {zeilen.length === 0 ? (
        <Zustand art="leer" text="Kein Transkript für diese Revision." />
      ) : (
        <div className="tabelle-rahmen">
          <table className="tabelle">
            <thead>
              <tr>
                <th scope="col">Äußerung</th>
                <th scope="col">Erwartet</th>
                <th scope="col">Erkannt</th>
                <th scope="col" className="zahl-rechts">
                  WER
                </th>
                <th scope="col">Urteil</th>
              </tr>
            </thead>
            <tbody>
              {zeilen.map((line) => (
                <tr key={line.line_id}>
                  <td className="zahl leise">{line.line_id}</td>
                  <td className="skript" style={{ fontSize: 'var(--ton-grad-13)' }}>
                    {line.expected}
                  </td>
                  <td className="skript entfernt" style={{ fontSize: 'var(--ton-grad-13)' }}>
                    {line.transcript}
                  </td>
                  <td className="zahl-rechts zahl">{prozent(line.wer)}</td>
                  <td>
                    {line.passed ? (
                      <Marke ton="messung">ok</Marke>
                    ) : (
                      <Marke ton="alarm">Abweichung</Marke>
                    )}
                    {(line.missing_protected ?? []).length > 0 ? (
                      <div className="zeile-neben">
                        fehlt: {(line.missing_protected ?? []).join(', ')}
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(qa?.transcripts?.failures ?? []).length > 0 ? (
        <ul className="platte-leib stapel-eng">
          {(qa?.transcripts?.failures ?? []).map((failure) => (
            <li key={failure} className="hinweis hinweis-alarm">
              {failure}
            </li>
          ))}
        </ul>
      ) : null}
    </Platte>
  );
}

const AUFGERAEUMT =
  'Diese Aufnahme ist fertig, und ihre einzelnen Spuren sind aufgeräumt. Der nächste Render ' +
  'stellt sie aus den vorhandenen Sprachaufnahmen wieder her. Wurde ffmpeg seither ' +
  'aktualisiert, muss die Szene danach neu geprüft und veröffentlicht werden.';

/**
 * What the render wrote, and every piece of it playable.
 *
 * Every stem has a path, not only the master: a mix that can be judged whole and never taken
 * apart is the wrong way round — a masked syllable or a voice
 * that drifts is audible on its own take and inaudible under a bed.
 * `GET …/renders/{variant}/artifact/{path}` serves anything the manifest declares, so the file
 * names printed here are also the addresses they are fetched from, and the two cannot disagree.
 *
 * A non-audio artifact (the render's own `publish` sidecar) keeps its row and gets no transport:
 * a play button that did nothing would claim the studio can audition JSON.
 */
function Stuecke({
  stand,
  slug,
  variante,
}: {
  stand: RenderRow | null;
  slug: string;
  variante: string;
}): React.JSX.Element {
  const stuecke = stand?.artifacts ?? [];
  const aufgeraeumt = stuecke.some((stueck) => !stueck.on_disk);
  return (
    <Platte
      titel="Renderstücke"
      zaehler={`${zahl(stuecke.length)}`}
      erklaerung="Was dieser Lauf geschrieben hat. Jede Datei, die noch da ist, lässt sich einzeln hören — eine Stimme ohne Bett klingt anders als dieselbe Stimme darunter."
      randlos
    >
      {stuecke.length === 0 ? (
        <Zustand art="leer" text="Kein Render dieser Bytes." />
      ) : (
        <div className="tabelle-rahmen">
          {aufgeraeumt ? <p className="hinweis">{AUFGERAEUMT}</p> : null}
          <table className="tabelle">
            <thead>
              <tr>
                <th scope="col">Art</th>
                <th scope="col">Datei</th>
                <th scope="col">Sha</th>
                <th scope="col">Anhören</th>
              </tr>
            </thead>
            <tbody>
              {stuecke.map((stueck) => (
                <tr key={stueck.path}>
                  <td>
                    <Marke ton={stueck.kind === 'master' ? 'messung' : 'ruhig'}>
                      {stueck.kind}
                    </Marke>
                  </td>
                  <td className="zahl leise">{stueck.path}</td>
                  <td className="zahl entfernt" title={stueck.sha256}>
                    {kurzSha(stueck.sha256)}
                  </td>
                  <td>
                    {!stueck.on_disk ? (
                      <span className="entfernt">aufgeräumt</span>
                    ) : /\.(wav|flac|mp3)$/i.test(stueck.path) ? (
                      <Spieler
                        kompakt
                        pfad={`/api/scenes/${encodeURIComponent(slug)}/renders/${encodeURIComponent(variante)}/artifact/${stueck.path.split('/').map(encodeURIComponent).join('/')}`}
                        name={`${stueck.kind} ${stueck.path}`}
                      />
                    ) : (
                      <span className="leer" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Platte>
  );
}

function Freigabe({
  approval,
  sceneSha,
  slug,
  stage,
}: {
  approval: Approval | null;
  sceneSha: string;
  slug: string;
  stage: string;
}): React.JSX.Element {
  if (!approval) {
    return (
      <Platte titel="Freigabe">
        <Zustand art="leer" text="Diese Revision ist von niemandem freigegeben." />
        {stage === 'automatically_checked' ? (
          <div className="platte-leib" style={{ paddingTop: 0 }}>
            <ButtonLink variant="primary" size="sm" href={href('pruefung', slug)}>
              Freigabe öffnen
            </ButtonLink>
          </div>
        ) : null}
      </Platte>
    );
  }
  // An approval names the bytes it certifies. Naming other bytes than the ones on this page is
  // exactly what `stale` means, and it has to be visible here and not only in the registry.
  const passend = !approval.scene_sha256 || approval.scene_sha256 === sceneSha;
  return (
    <Platte
      titel="Freigabe"
      zaehler={
        <Marke ton={passend ? 'signal' : 'alarm'}>
          {passend ? 'gilt für diese Bytes' : 'gilt für andere Bytes'}
        </Marke>
      }
      randlos
    >
      <dl className="werte platte-leib">
        <div className="wert">
          <dt>Freigegeben von</dt>
          <dd>{approval.editor ?? '–'}</dd>
        </div>
        <div className="wert">
          <dt>Wann</dt>
          <dd className="zahl">{zeitpunkt(approval.reviewed_at)}</dd>
        </div>
        <div className="wert">
          <dt>Variante</dt>
          <dd className="zahl">{approval.variant ?? '–'}</dd>
        </div>
        <div className="wert">
          <dt>Audio-Sha</dt>
          <dd className="zahl" title={approval.audio_sha256 ?? undefined}>
            {kurzSha(approval.audio_sha256)}
          </dd>
        </div>
      </dl>
      {(approval.checklist ?? []).length > 0 ? (
        <div className="platte-leib reihe" style={{ borderTop: '1px solid var(--ton-kante)' }}>
          {(approval.checklist ?? []).map((item) => (
            <Marke key={item} ton="signal">
              {item}
            </Marke>
          ))}
        </div>
      ) : null}
    </Platte>
  );
}
