/**
 * What the tools share: reading their arguments, describing them, cutting long answers — AI zone. Pure.
 */
import { ToolError } from "./protocol";
import { take } from "./text";

export type Args = Record<string, unknown>;

export function text(args: Args, name: string, max: number, required = false): string {
  const value = args[name] ?? "";
  if (typeof value !== "string") throw new ToolError(`${name} must be text.`);
  const clean = value.trim();
  if (required && !clean) throw new ToolError(`${name} is needed.`);
  if (clean.length > max) throw new ToolError(`${name} is over ${max} characters.`);
  return clean;
}

export function whole(args: Args, name: string, fallback: number): number {
  const value = args[name] ?? fallback;
  if (!Number.isInteger(value) || (value as number) < 1) throw new ToolError(`${name} must be a whole number from 1.`);
  return value as number;
}

export const isObject = (value: unknown): value is Args =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const PAPER = { type: "string", description: "The paper's key, as papers_list or library_search gives it." };
export const COLLECTION = { type: "string", description: "The collection's key, as collections_list gives it." };
export const START = { type: "integer", minimum: 1, description: "Where to start in the list, 1 by default." };

export const schema = (properties: Record<string, unknown>, required: string[] = []): Record<string, unknown> => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The entries that fit from `start` on, and where to go on from. */
export function page(entries: string[], start: number, what: string): string {
  if (entries.length === 0) return `No ${what}.`;
  if (start > entries.length) throw new ToolError(`There are only ${entries.length} ${what}.`);
  const rest = entries.slice(start - 1);
  const n = take(rest);
  const end = start - 1 + n;
  const shown = rest.slice(0, n).join("\n");
  if (start === 1 && end === entries.length) return shown;
  const more = end < entries.length ? ` For more, ask again with start ${end + 1}.` : "";
  return `${shown}\n\n(${what} ${start} to ${end} of ${entries.length}.${more})`;
}
