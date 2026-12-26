/**
 * Columns renamed in what the reading pass has kept.
 *
 * A pass keeps the column of each proposal, and settings kept to be used again keep theirs. When the
 * tags are renamed (`../Namespaces/rename.ts`), these follow, or a proposal saved later would bring the
 * old tag back. The prompt a pass was sent is a record of what was asked, and stays word for word.
 */
import ZPrefs from "../ZPrefs";
import { renameHistory } from "./history";
import { hostIsOpen } from "./host";
import { listJobs } from "./jobs";
import { listPresets, savePreset } from "./presets";
import { parseColumns } from "./prompt";
import { renamePasses } from "./store";

/** Why columns cannot be renamed now, for the person; `null` when they can. */
export async function whyNotRename(change: (column: string) => string): Promise<string | null> {
  // An open window holds its passes, and would write the old names back.
  if (hostIsOpen()) return "Close the Reading pass window first.";
  const waiting = (await listJobs()).some((job) => job.choice.columns.some((c) => change(c) !== c));
  return waiting ? "A batch sent to an AI uses it: read its answers first." : null;
}

export async function renameColumns(change: (column: string) => string): Promise<void> {
  await renamePasses(change);
  await renameHistory(change);
  for (const preset of await listPresets()) {
    if (preset.columns.some((c) => change(c) !== c)) {
      await savePreset({ ...preset, columns: [...new Set(preset.columns.map(change))] });
    }
  }
  const typed = parseColumns(String(ZPrefs.get("reading-columns", "") || ""));
  if (typed.some((c) => change(c) !== c)) ZPrefs.set("reading-columns", [...new Set(typed.map(change))].join(", "));
}
