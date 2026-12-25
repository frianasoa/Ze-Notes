/**
 * Saving a pass without waiting for a review — AI zone. Only when the person has turned on
 * "Highlight without review" in the settings (`prefs.ts`).
 *
 * The same save the Reading pass window does (`../Reading/index.ts`), on every passage of the pass.
 * The pass is kept first, so each highlight stays listed there, to be changed or deleted later.
 */
import { createAnnotations } from "../Annotate";
import { COLOURS, toAnnotation } from "../Reading/propose";
import { updateRun } from "../Reading/store";
import type { KeptRun } from "../Reading/store";

/** Highlights every passage of a pass just kept. Gives why, for each one Zotero refused. */
export async function acceptRun(attachment: any, run: KeptRun): Promise<{ saved: number; refused: string[] }> {
  const colourOf = (column: string): string => COLOURS[run.columns.indexOf(column) % COLOURS.length] ?? COLOURS[0]!;
  const results = await createAnnotations(
    attachment.libraryID,
    run.items.map(({ found, column, comment }) =>
      toAnnotation({ ...found, column, comment }, attachment.key, colourOf(column)),
    ),
  );
  const items = run.items.map((item, i) => ("key" in results[i]! ? { ...item, savedOnce: true } : item));
  await updateRun(attachment.libraryID, attachment.key, { ...run, items });
  const refused = results.flatMap((r) => ("key" in r ? [] : [r.message]));
  return { saved: results.length - refused.length, refused };
}
