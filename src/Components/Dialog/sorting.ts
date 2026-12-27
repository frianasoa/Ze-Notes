/** The papers' own number: no two are alike, so that the columns after it change nothing. */
const UNIQUE = ["id", "itemid"];

/**
 * The columns that a table is sorted by, first to last, from what is stored: the whole list of the columns, in older
 * versions. Those that change nothing are left out.
 */
export function sortedby(stored: unknown[]): zty.SortColumn[] {
  const columns: zty.SortColumn[] = [];
  for (const entry of stored as (zty.SortColumn | null)[]) {
    if (typeof entry?.value !== "string" || columns.some(({ value }) => value === entry.value)) continue;
    columns.push(entry);
    if (UNIQUE.includes(entry.value)) break;
  }
  return columns;
}

/** Whether papers can still be alike after these columns. */
export const canbesorted = (columns: zty.SortColumn[]) => !columns.some(({ value }) => UNIQUE.includes(value));
