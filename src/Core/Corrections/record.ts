/**
 * What an accepted correction leaves in "Ze-Notes AI" (`../AiLibrary`), to read years later or on another
 * computer: each old value whole, the new one, and what it was based on. Pure.
 */
import type { AiRecord } from "../AiLibrary/write";
import { peopleChanged, personText } from "./change";
import type { Change, Person, Proposal, Source, Value } from "./change";

export const RECORD_TAG = "AI correction";

/** Zotero does not sync a field that is too long; the new value is in the reference anyway. */
const MAX_AFTER = 2000;

/** "2026-12-26 14:03:27", by the computer's clock. */
export function timeOf(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 19).replace("T", " ");
}

const shown = (value: string): string => value || "(empty)";

function afterText(value: string): string {
  return value.length > MAX_AFTER ? `${value.slice(0, MAX_AFTER)}… (the rest is in the reference)` : shown(value);
}

const peopleLines = (before: Person[], after: Person[]): string[] =>
  peopleChanged(before, after).flatMap(({ was, is }) => {
    if (was && is) return [`Before: ${personText(was)}`, `After: ${personText(is)}`];
    return is ? [`Added: ${personText(is)}`] : [`Taken out: ${personText(was!)}`];
  });

function valueLines(before: Value, after: Value): string[] {
  if (typeof before === "string" && typeof after === "string") {
    return [`Before: ${shown(before)}`, `After: ${afterText(after)}`];
  }
  return peopleLines(before as Person[], after as Person[]);
}

const sourceText = (source: Source): string => ("url" in source ? source.url : `PDF, p. ${source.page}`);

export function recordOf(
  paper: { title: string; credit: string; link: string },
  { ai, date: proposed }: Proposal,
  changes: Change[],
  now: Date,
  nameOf: (field: string) => string,
): AiRecord {
  const date = timeOf(now);
  return {
    title: `AI correction · ${date} · ${paper.title}`,
    ai,
    date,
    link: paper.link,
    tag: RECORD_TAG,
    text: [
      "Not a source. What was corrected in a reference of this library.",
      `Paper: ${[paper.credit, paper.title].filter(Boolean).join(" ")}\nProposed: ${timeOf(new Date(proposed))}`,
      ...changes.map(({ field, before, after, sources }) =>
        [nameOf(field), ...valueLines(before, after), ...sources.map((s) => `Source: ${sourceText(s)}`)].join("\n"),
      ),
    ].join("\n\n"),
  };
}
