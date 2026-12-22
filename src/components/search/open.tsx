/** Puts the search on the page and takes it off again; loaded on first use (src/layouts/Base.astro). */
import { createRoot } from 'react-dom/client';
import SearchDialog from './SearchDialog';

let isOpen = false;

export function openSearch(url: string): void {
  if (isOpen) return;
  isOpen = true;
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  root.render(
    <SearchDialog
      url={url}
      onClose={() => {
        isOpen = false;
        root.unmount();
        host.remove();
      }}
    />,
  );
}
