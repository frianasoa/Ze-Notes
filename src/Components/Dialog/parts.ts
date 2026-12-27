/** The notes' and comments' parts in the settings of an export: which are ticked, and what "Check all" shows. */
const PART = "display-data-";
export const CHECK_ALL = "checkall";

type Choices = Record<string, string>;
const partsof = (settings: object): string[] => Object.keys(settings).filter((key) => key.startsWith(PART));

/** Whether every part among the settings listed is ticked. */
export const allchecked = (choices: Choices, listed: object): boolean =>
  partsof(listed).every((key) => choices[key] === "true");

/**
 * The parts to tick when the dialog opens: all of them, until some were chosen. Opening it used to store them unticked,
 * with "Check all" ticked: that was no choice. A part that came since the choice is ticked when all the others were.
 */
export function firstparts(saved: Choices, table: Choices): Choices {
  const known = partsof(saved);
  const chosen = saved[CHECK_ALL] === "false" || known.some((key) => saved[key] === "true");
  const all = !chosen || (known.length > 0 && allchecked(saved, saved));
  const parts = partsof(table).filter((key) => all || !known.includes(key));
  return Object.fromEntries(parts.map((key) => [key, String(all)]));
}
