/**
 * How a correction is told to a program: a line for a field, and one for each person who changes. Pure.
 */
import { PEOPLE, peopleChanged, personText } from "../Corrections/change";
import type { Change, Value } from "../Corrections/change";
import { oneLine } from "./library";

export const quoted = (value: string): string => (value ? `"${oneLine(value)}"` : "(empty)");

export function linesOf({ field, before, after }: Pick<Change, "field" | "before" | "after">): string[] {
  if (Array.isArray(before) && Array.isArray(after)) {
    return peopleChanged(before, after).map(({ was, is }) => {
      if (was && is) return `${personText(was)} → ${personText(is)}`;
      return is ? `added: ${personText(is)}` : `taken out: ${personText(was!)}`;
    });
  }
  const text = (value: Value): string => quoted(typeof value === "string" ? value : value.map(personText).join("; "));
  return [`${field}: ${text(before)} → ${text(after)}`];
}

/** What a program calls it: the people of a reference are not a field in `paper_details`. */
export const fieldName = (field: string): string => (field === PEOPLE ? "the people" : field);
