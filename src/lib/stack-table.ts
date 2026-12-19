/**
 * Give every cell of a `table.stack-table` its column's label, from the header row.
 *
 * The phone layout of a record table (`.stack-table`, src/styles/global.css) hides the header row and
 * shows each cell's `data-label` above it, so the label has to come from the one place the header
 * text already lives. A first cell that is itself a `<th>` is the record's title and stays unlabelled.
 */
export function labelStackTables(root: ParentNode = document): void {
  for (const table of root.querySelectorAll<HTMLTableElement>('table.stack-table')) {
    const labels = [...(table.tHead?.rows[0]?.cells ?? [])].map(
      // The first text node: a header such as `Präsens <span>er/sie/es</span>` labels as `Präsens`.
      (cell) => (cell.firstChild?.textContent ?? cell.textContent ?? '').trim(),
    );
    for (const row of table.querySelectorAll<HTMLTableRowElement>('tbody tr')) {
      [...row.cells].forEach((cell, i) => {
        if (i === 0 && cell.tagName === 'TH') return;
        const label = labels[i];
        if (label && !cell.dataset.label) cell.dataset.label = label;
      });
    }
  }
}
