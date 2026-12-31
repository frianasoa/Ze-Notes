/**
 * Parts of a note besides the summary, the paraphrase and the translation, under names the
 * researcher asked for (`[[Keywords]]`).
 *
 * Kept few and plain, so that a program cannot fill the table with boxes of its own: at most three
 * names in one call, never one that Ze-Notes writes itself, and no brackets that would start
 * another part. Pure.
 */
import { text } from "./args";
import type { Args } from "./args";
import { ToolError } from "./protocol";

export interface Part {
  name: string;
  text: string;
}

export const MAX_PARTS = 3;
const MAX_NAME = 30;
const MAX_TEXT = 1000;

/** Letters and digits of any script, with single spaces, hyphens or apostrophes between them. */
const NAME = /^[\p{L}\p{M}\p{N}]+(?:[ '’-][\p{L}\p{M}\p{N}]+)*$/u;
const TAKEN = ["summary", "paraphrase", "translation"];

const fold = (name: string): string => name.normalize("NFC").toLowerCase();

/** The parts of one passage, as given. An empty one is left out, so it draws no box. */
export function partsFrom(raw: unknown): Part[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new ToolError("parts must be a list.");
  const seen = new Set<string>();
  return raw.flatMap((entry: unknown) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      throw new ToolError("each part must be an object with a name and a text.");
    }
    const e = entry as Args;
    const part = { name: text(e, "name", MAX_NAME, true), text: text(e, "text", MAX_TEXT) };
    if (!NAME.test(part.name)) {
      throw new ToolError(`the part name “${part.name}” must be plain words, such as Keywords, without brackets.`);
    }
    if (TAKEN.includes(fold(part.name))) throw new ToolError(`${part.name} has a field of its own: use that.`);
    if (seen.has(fold(part.name))) throw new ToolError(`the part ${part.name} is given twice.`);
    if (part.text.includes("[[")) throw new ToolError(`the text of ${part.name} cannot have [[ in it.`);
    seen.add(fold(part.name));
    return part.text ? [part] : [];
  });
}

/** Refuses a call with too many names, or one name written in two ways: each would be a part of its own. */
export function checkNames(passages: { parts?: Part[] }[]): void {
  const names = new Map<string, string>();
  for (const { name } of passages.flatMap((p) => p.parts ?? [])) {
    const before = names.get(fold(name));
    if (before !== undefined && before !== name) {
      throw new ToolError(`A part is named both “${before}” and “${name}”: use one name for all the passages.`);
    }
    names.set(fold(name), name);
  }
  if (names.size > MAX_PARTS) {
    throw new ToolError(`At most ${MAX_PARTS} different parts in one call, only those the researcher asked for.`);
  }
}
