import { describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiContext } from '../useEngine';
import { bibliothekFixture, charactersFixture, registryFixture, stubApi } from '../test/fixtures';
import { Figuren } from './Figuren';
import { Bibliothek } from './Bibliothek';
import { Uebersicht } from './Uebersicht';
import type { Api } from '../api';
import type { ReactNode } from 'react';

/**
 * One render per screen against a stubbed API.
 *
 * These are not snapshot tests. Each one asserts the *finding* the screen exists to surface — the
 * two hole-lists on the Übersicht, the pipeline status of a row, the German label over the engine's
 * English status word — because those are what a refactor silently loses. A screen that renders and
 * shows the wrong thing passes a smoke test.
 */

function mount(node: ReactNode, api: Api) {
  return render(<ApiContext.Provider value={api}>{node}</ApiContext.Provider>);
}

describe('Übersicht', () => {
  test('surfaces both hole-lists as panels, not as a number in a summary', async () => {
    mount(<Uebersicht />, stubApi({ registry: async () => registryFixture as never }));

    await screen.findByText('Aufnahmen ohne Aufgabe');
    expect(screen.getByText('Aufgaben ohne Aufnahme')).toBeTruthy();
    // The recording nothing asks a question about, by name — a count alone tells the author that
    // something is unlinked and not what to open.
    expect(screen.getAllByText('ls-arbeit-02').length).toBeGreaterThan(0);
    // Both ways an exercise ends up on browser TTS, kept apart.
    expect(screen.getByText('keine genannt')).toBeTruthy();
    expect(screen.getByText('unbekannt')).toBeTruthy();
  });

  test('the Pegel reads the whole set, with `stale` counted off the scale', async () => {
    mount(<Uebersicht />, stubApi({ registry: async () => registryFixture as never }));

    const pegel = await screen.findByRole('img', { name: /^Pegel:/ });
    expect(pegel.getAttribute('aria-label')).toContain('geplant 1');
    expect(pegel.getAttribute('aria-label')).toContain('veröffentlicht 1');
    expect(pegel.getAttribute('aria-label')).toContain('überholt 1');
  });

  test('a missing tool is shown with its fix, and a healthy machine shows no panel', async () => {
    const fehlt = {
      ok: false,
      checks: [
        {
          name: 'ffmpeg',
          group: 'werkzeug',
          ok: false,
          detail: 'nicht gefunden',
          fix: 'brew install ffmpeg',
          required: true,
        },
        {
          name: 'git',
          group: 'werkzeug',
          ok: true,
          detail: '/usr/bin/git',
          fix: null,
          required: false,
        },
      ],
    };
    mount(
      <Uebersicht />,
      stubApi({ registry: async () => registryFixture as never, doctor: async () => fehlt }),
    );
    expect(await screen.findByText('Werkzeugkette')).toBeTruthy();
    expect(screen.getByText('brew install ffmpeg')).toBeTruthy();
    // Only what fails is listed.
    expect(screen.queryByText('/usr/bin/git')).toBeNull();

    cleanup();
    mount(<Uebersicht />, stubApi({ registry: async () => registryFixture as never }));
    await screen.findByRole('img', { name: /^Pegel:/ });
    expect(screen.queryByText('Werkzeugkette')).toBeNull();
  });

  test('a failed read says which of the four failures it was', async () => {
    const { OfflineError } = await import('../api');
    mount(<Uebersicht />, stubApi({ registry: () => Promise.reject(new OfflineError()) }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('bun run tonwerk:start');
  });
});

describe('Bibliothek', () => {
  test('the disk panel names every category, and cleans up only after a yes', async () => {
    const reap = vi.fn(async () => ({ keep: 2, bytes: 0, parts: [] }));
    const frage = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    mount(<Bibliothek />, {
      ...bibliothek(),
      reap: reap as never,
      disk: async () =>
        ({
          root: '/studio',
          areas: { assets: 18e9, renders: 1e9, cache: 0, replaced: 0 },
          renders: 269,
          keep: 2,
          reapable: {
            bytes: 10.5e9,
            parts: [
              { part: 'old-renders', items: 8, bytes: 9e8 },
              { part: 'finished-renders', items: 142, bytes: 9.6e9 },
              { part: 'working-assets', items: 0, bytes: 0 },
              { part: 'leftovers', items: 0, bytes: 0 },
            ],
          },
          irreplaceable: [{ scene_sha256: '2d2a9bddca96aaaa', reason: 'no revision' }],
        }) as never,
    });
    expect(await screen.findByText(/Fertige Renders.*: 142 Stück, 9.600 MB/)).toBeTruthy();
    expect(screen.getByText(/Renders älterer Revisionen: 8 Stück, 900 MB/)).toBeTruthy();
    expect(screen.getByText(/1 Render bleibt.*2d2a9bd/)).toBeTruthy();

    const knopf = screen.getByRole('button', { name: 'Speicher aufräumen' });
    fireEvent.click(knopf);
    expect(reap).not.toHaveBeenCalled();
    fireEvent.click(knopf);
    await waitFor(() => expect(reap).toHaveBeenCalledWith(2));
    frage.mockRestore();
  });

  const bibliothek = () => stubApi({ registry: async () => bibliothekFixture as never });

  test('renders each row with a German status label over the engine’s English word', async () => {
    mount(<Bibliothek />, bibliothek());

    await screen.findByText('Bestand');
    // Each label appears twice by design — once as a tick on the Pegel's legend, once as the row's
    // own lamp — so the assertion counts rather than demanding uniqueness.
    for (const label of ['überholt', 'veröffentlicht', 'geplant']) {
      expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(2);
    }
  });

  test('an exam recording is listed under its set, with the items it is planned for', async () => {
    mount(<Bibliothek />, bibliothek());

    const row = (await screen.findByText('ls-pruefung-a2-1-hoeren-04')).closest('tr')!;
    expect(row.textContent).toContain('pruefung-a2-1-hoeren');
    // Planned for one item, and marked as a plan rather than counted as a use.
    expect(within(row).getByText('für 1')).toBeTruthy();
    expect(within(row).getByText('11–19 s')).toBeTruthy();
  });

  test('a fork shows its origin, and an archived trial stays out of sight until asked for', async () => {
    window.location.hash = '#/bibliothek';
    mount(<Bibliothek />, bibliothek());

    const link = await screen.findByRole('link', { name: 'ls-wohnen-01-v2' });
    expect(link.getAttribute('href')).toBe('#/szene/ls-wohnen-01-v2');
    expect(screen.getByText('aus ls-wohnen-01@4')).toBeTruthy();
    expect(screen.queryByText('ls-probe-alt')).toBeNull();

    fireEvent.click(screen.getByLabelText('Archiv zeigen'));
    expect(await screen.findByText('ls-probe-alt')).toBeTruthy();
    expect(screen.getByText('archiviert')).toBeTruthy();
    window.location.hash = '';
  });

  test('the search finds a recording by a line it says, and shows the line', async () => {
    window.location.hash = '#/bibliothek?suche=gleis';
    mount(<Bibliothek />, bibliothek());

    await screen.findByText('ls-pruefung-a2-1-hoeren-04');
    expect(screen.queryByText('ls-wohnen-01')).toBeNull();
    expect(screen.getByText(/Achtung an Gleis drei/)).toBeTruthy();
    window.location.hash = '';
  });
});

describe('Figuren', () => {
  /**
   * The roster, scoped to the roster.
   *
   * The page also carries the consented voices and the Klon-Assistent, which are auditioned on the
   * **same three phrases** — deliberately, so a cloned voice can be judged beside the twelve. That
   * makes an unscoped `getByText('Heute treffen wir uns …')` ambiguous, and rightly so: these
   * assertions are about the roster and now have to say which section they mean.
   */
  const roster = (container: HTMLElement) =>
    within(container.querySelector('.figuren') as HTMLElement);

  test('renders the roster with casting facts and a demo player per phrase', async () => {
    const { container } = mount(
      <Figuren />,
      stubApi({ characters: async () => charactersFixture as never }),
    );

    await screen.findByText('Lena');
    expect(roster(container).getByText('Erzählstimme')).toBeTruthy();
    expect(
      roster(container).getByText('Heute treffen wir uns um halb sechs am Bahnhof.'),
    ).toBeTruthy();
    // An incompatibility is a casting rule, so it must be on the card and not in a tooltip.
    expect(roster(container).getByText('klara')).toBeTruthy();
    await waitFor(() => expect(roster(container).getAllByLabelText(/^Hörprobe/)).toHaveLength(2));
  });

  test('a character with no portrait and no demo shows both empty states', async () => {
    const { container } = mount(
      <Figuren />,
      stubApi({ characters: async () => charactersFixture as never }),
    );

    await screen.findByText('Jonas');
    expect(roster(container).getAllByText('kein Porträt').length).toBeGreaterThan(0);
    expect(roster(container).getByText('Noch keine Hörprobe erzeugt.')).toBeTruthy();
  });

  test('a portrait and its scenes are shown, and a voice shows the cast member it speaks', async () => {
    const { container } = mount(
      <Figuren />,
      stubApi({ characters: async () => charactersFixture as never }),
    );

    await screen.findByText('Lena');
    await waitFor(() => expect(roster(container).getByAltText('Porträt von Lena')).toBeTruthy());
    await waitFor(() => expect(roster(container).getAllByAltText(/^Lena, Bild/)).toHaveLength(2));
    // Jonas has no face of his own, but his voice speaks Timo, whose portrait is on the card.
    expect(roster(container).getByText('Timo')).toBeTruthy();
    await waitFor(() => expect(roster(container).getByAltText('Porträt von Timo')).toBeTruthy());
  });
});
