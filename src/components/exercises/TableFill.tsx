import { useState } from 'react';
import type { z } from 'zod';
import type { tableItemSchema } from '@da/schema';
import { answerMatches } from '@da/grading/cloze';
import { islandAttribution } from '../../lib/evidence';
import { acceptedCellAnswers } from '../../lib/table';
import { ActionRow, Feedback, Instruction, type ItemProps } from './shared';

type TableItem = z.infer<typeof tableItemSchema>;

export function TableFill({
  item,
  lang,
  onResult,
  locked,
  onNext,
  nextLabel,
}: ItemProps<TableItem>) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);

  const cellKey = (r: number, c: number) => `${r}:${c}`;
  const askedCells: Array<{ r: number; c: number; answer: string }> = [];
  item.rows.forEach((row, r) =>
    row.cells.forEach((cell, c) => {
      if (!cell.given) askedCells.push({ r, c, answer: cell.answer });
    }),
  );

  // A continuation stub (`Ich komme nicht, weil …`) sits in its own `<td>`, so the learner cannot
  // see whether the connector belongs in what they type. Both readings are graded — see
  // `acceptedCellAnswers`, which is also what keeps the answer key canonical in `validate.ts`.
  const cellOk = (r: number, c: number) =>
    answerMatches(
      values[cellKey(r, c)] ?? '',
      acceptedCellAnswers(item.rows[r].cells, c, item.rows[r].label),
    );

  const allCorrect = askedCells.every(({ r, c }) => cellOk(r, c));
  const allFilled = askedCells.every(({ r, c }) => (values[cellKey(r, c)] ?? '').trim() !== '');

  function check() {
    if (checked || locked) return;
    setChecked(true);
    const given = askedCells.map(({ r, c }) => values[cellKey(r, c)] ?? '').join(' / ');
    onResult({
      correct: allCorrect,
      given,
      ...islandAttribution(item, allCorrect, given),
      // guard: a table with only given cells would make totalParts 0
      ...(askedCells.length >= 1
        ? {
            correctParts: askedCells.filter(({ r, c }) => cellOk(r, c)).length,
            totalParts: askedCells.length,
          }
        : {}),
    });
  }

  return (
    <div>
      <Instruction text={item.instruction} lang={lang} />
      {item.title && (
        <p lang="de" className="mb-2 font-medium">
          {item.title}
        </p>
      )}
      <div className="-mx-2 overflow-x-auto px-2 sm:mx-0 sm:px-0">
        <table lang="de" className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 border border-stone-300 bg-stone-100 px-2 py-2 text-left dark:border-stone-600 dark:bg-stone-800 sm:px-3 sm:py-1.5"></th>
              {item.columns.map((col) => (
                <th
                  key={col}
                  className="border border-stone-300 bg-stone-100 px-2 py-2 text-left font-semibold dark:border-stone-600 dark:bg-stone-800 sm:px-3 sm:py-1.5"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {item.rows.map((row, r) => (
              <tr key={row.label}>
                <td className="sticky left-0 z-10 border border-stone-300 bg-white px-2 py-2 font-medium dark:border-stone-600 dark:bg-stone-800 sm:px-3 sm:py-1.5">
                  {row.label}
                </td>
                {row.cells.map((cell, c) => (
                  <td key={c} className="border border-stone-300 px-2 py-1 dark:border-stone-600">
                    {cell.given ? (
                      <span className="px-1 text-stone-500 dark:text-stone-400">{cell.answer}</span>
                    ) : (
                      <input
                        type="text"
                        lang="de"
                        value={values[cellKey(r, c)] ?? ''}
                        onChange={(e) =>
                          setValues((v) => ({ ...v, [cellKey(r, c)]: e.target.value }))
                        }
                        disabled={checked}
                        className={`min-h-11 w-full min-w-16 rounded sm:min-h-0 border-b-2 bg-transparent px-1 py-1.5 text-base outline-none sm:min-w-20 sm:py-0.5 sm:text-sm ${
                          checked
                            ? cellOk(r, c)
                              ? 'border-green-500 text-green-700 dark:text-green-400'
                              : 'border-red-500 text-red-700 dark:text-red-400'
                            : 'border-stone-300 focus:border-amber-500 dark:border-stone-600'
                        }`}
                        autoCapitalize="off"
                        autoCorrect="off"
                        autoComplete="off"
                        spellCheck={false}
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ActionRow
        checked={checked}
        correct={allCorrect}
        onCheck={check}
        checkDisabled={!allFilled}
        onNext={onNext}
        nextLabel={nextLabel}
      />
      {checked && (
        <Feedback
          correct={allCorrect}
          correctAnswer={
            allCorrect
              ? undefined
              : askedCells
                  .filter(({ r, c }) => !cellOk(r, c))
                  .map(({ answer }) => answer)
                  .join(', ')
          }
          explain={item.explain}
          lang={lang}
        />
      )}
    </div>
  );
}
