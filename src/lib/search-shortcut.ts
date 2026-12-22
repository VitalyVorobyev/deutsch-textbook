/**
 * The ways into the course search from any page: the header button, `/`, and Ctrl K (⌘ K on a
 * Mac). The dialog's code is passed in as a loader, so a page that never searches never fetches it.
 */
import { getExplainLang, pick } from './prefs';

const FAILED = {
  en: 'The search could not be loaded. Reload the page and try again.',
  ru: 'Не удалось загрузить поиск. Обновите страницу и попробуйте ещё раз.',
  uk: 'Не вдалося завантажити пошук. Оновіть сторінку й спробуйте ще раз.',
  de: 'Die Suche konnte nicht geladen werden. Lade die Seite neu und versuch es noch einmal.',
};

/** Where a `/` is a character the learner is writing. */
const WRITING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** On a Mac, Ctrl K in a text field deletes to the end of the line, so only ⌘ K searches there. */
const isMac = (nav: Navigator) => /Mac|iPhone|iPad/.test(nav.platform);

export function isSearchShortcut(event: KeyboardEvent, mac: boolean): boolean {
  if (event.altKey || event.isComposing) return false;
  if (event.key.toLowerCase() === 'k')
    return !event.shiftKey && (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey);
  if (event.key !== '/' || event.ctrlKey || event.metaKey) return false;
  return !(event.target instanceof Element && event.target.closest(WRITING));
}

export function initSearch(load: () => Promise<{ openSearch: (url: string) => void }>): void {
  const button = document.getElementById('search-open');
  if (!button) return;
  const open = () => {
    // The first-run question comes first: without a profile there is nothing to open a page with.
    if (document.querySelector('[aria-modal="true"]')) return;
    document.getElementById('search-failed')?.remove();
    load().then(
      ({ openSearch }) => openSearch(button.dataset.index!),
      () => {
        // The site was updated under an open page, or the connection dropped before the first use.
        const note = document.createElement('p');
        note.id = 'search-failed';
        note.setAttribute('role', 'alert');
        note.lang = getExplainLang();
        note.className = 'mx-auto max-w-4xl px-4 pb-2 text-sm text-red-700 dark:text-red-300';
        note.textContent = pick(getExplainLang(), FAILED);
        button.closest('header')!.append(note);
      },
    );
  };
  button.addEventListener('click', open);
  window.addEventListener('keydown', (event) => {
    if (!isSearchShortcut(event, isMac(navigator))) return;
    event.preventDefault();
    open();
  });
}
