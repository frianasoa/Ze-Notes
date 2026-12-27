/**
 * Corrections of a reference that an AI program proposes: what one is, and what can be done with it. Pure.
 *
 * A change holds the value there was when it was proposed. It can be accepted only while Zotero still holds
 * that value, and undone only while Zotero still holds the one accepted: what the person typed since is
 * never written over. The people of a reference are one change, the whole list before and after.
 */

/** On every reference corrected, so it can be found and checked in Zotero. */
export const CORRECTED_TAG = "corrected by AI";

/** The name the list of people goes by, among the names of Zotero's fields. */
export const PEOPLE = "creators";

/** A person as Zotero's JSON has them: `name` alone for an organisation. */
export interface Person {
  creatorType: string;
  firstName?: string;
  lastName?: string;
  name?: string;
}

export type Value = string | Person[];

/** What a change is based on: a web page, or a page of the paper's own PDF, counted from 1. */
export type Source = { url: string } | { page: number };

export type State = "waiting" | "accepted" | "refused" | "undone";

export interface Change {
  /** Zotero's name of the field, as this type of reference has it; or `PEOPLE`. */
  field: string;
  before: Value;
  after: Value;
  sources: Source[];
  state: State;
  /** When the person decided, last. */
  decided?: string;
  /** The item of "Ze-Notes AI" that tells it, once accepted. */
  record?: string;
}

/** What a program sent at once for one paper: one change a field. */
export interface Proposal {
  version: 1;
  id: string;
  date: string;
  /** The name the program gave itself. */
  ai: string;
  changes: Change[];
  /** Whether accepting it is what tagged the reference. */
  tagged?: boolean;
}

/** A change, by its proposal and its field. */
export interface Chosen {
  proposal: string;
  field: string;
}

/**
 * How a change stands against what Zotero holds now:
 * `ready` to be accepted, `there` already, `undoable`, or `changed` since.
 */
export type Standing = "ready" | "there" | "undoable" | "changed";

const personKey = (p: Person): string => JSON.stringify([p.creatorType, p.name ?? p.lastName ?? "", p.firstName ?? ""]);

export function same(a: Value | null, b: Value): boolean {
  if (typeof a === "string" || typeof b === "string") return a === b;
  return a !== null && a.length === b.length && a.every((p, i) => personKey(p) === personKey(b[i]!));
}

/** The people who differ between two lists, by their place: a paper can have hundreds. */
export function peopleChanged(before: Person[], after: Person[]): { was?: Person; is?: Person }[] {
  const length = Math.max(before.length, after.length);
  return Array.from({ length }, (_, i) => ({ was: before[i], is: after[i] })).filter(
    ({ was, is }) => !was || !is || !same([was], [is]),
  );
}

/** `held` is what Zotero holds, `null` when the reference has no such field any more. */
export function standing(change: Change, held: Value | null): Standing {
  if (change.state === "accepted") return same(held, change.after) ? "undoable" : "changed";
  if (same(held, change.before)) return "ready";
  return same(held, change.after) ? "there" : "changed";
}

export const find = (proposals: Proposal[], { proposal, field }: Chosen): Change | undefined =>
  proposals.find((p) => p.id === proposal)?.changes.find((c) => c.field === field);

/** The changes that are news: not those waiting already, nor those the person refused before. */
export function news(
  proposals: Proposal[],
  changes: Change[],
): { fresh: Change[]; waiting: Change[]; refused: Change[] } {
  const earlier = proposals.flatMap((p) => p.changes);
  const was = (change: Change, state: State): boolean =>
    earlier.some((e) => e.state === state && e.field === change.field && same(e.after, change.after));
  const waiting = changes.filter((c) => was(c, "waiting"));
  const refused = changes.filter((c) => !waiting.includes(c) && was(c, "refused"));
  return { fresh: changes.filter((c) => !waiting.includes(c) && !refused.includes(c)), waiting, refused };
}

/**
 * The changes "Accept all" takes for one paper: those waiting that are ready, or in Zotero already. A field
 * with two of them is left for the person to choose.
 */
export function acceptable(proposals: Proposal[], held: (field: string) => Value | null): Chosen[] {
  const ready = proposals.flatMap((p) =>
    p.changes
      .filter((c) => c.state === "waiting" && standing(c, held(c.field)) !== "changed")
      .map((c): Chosen => ({ proposal: p.id, field: c.field })),
  );
  return ready.filter(({ field }) => ready.filter((other) => other.field === field).length === 1);
}

/** A web address that can be shown as a link and opened; `null` for anything else. */
export function webAddress(address: string): string | null {
  try {
    const url = new URL(address.trim());
    // A name before the site can pass for the site: https://doi.org@example.com
    return ["http:", "https:"].includes(url.protocol) && url.hostname && !url.username ? url.href : null;
  } catch {
    return null;
  }
}

export const personText = (p: Person): string =>
  `${p.creatorType} ${[p.name ?? p.lastName, p.firstName].filter(Boolean).join(", ")}`;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isValue = (v: unknown): v is Value =>
  typeof v === "string" || (Array.isArray(v) && v.every((p) => isObject(p) && typeof p["creatorType"] === "string"));
const isSource = (v: unknown): v is Source =>
  isObject(v) && (typeof v["url"] === "string" ? webAddress(v["url"]) !== null : Number.isInteger(v["page"]));
const STATES: unknown[] = ["waiting", "accepted", "refused", "undone"] satisfies State[];

/** Whether what was read from storage is a proposal, whole. */
export function isProposal(v: unknown): v is Proposal {
  return (
    isObject(v) &&
    v["version"] === 1 &&
    ["id", "date", "ai"].every((name) => typeof v[name] === "string") &&
    Array.isArray(v["changes"]) &&
    v["changes"].every(
      (c) =>
        isObject(c) &&
        typeof c["field"] === "string" &&
        isValue(c["before"]) &&
        isValue(c["after"]) &&
        Array.isArray(c["sources"]) &&
        c["sources"].every(isSource) &&
        STATES.includes(c["state"]),
    )
  );
}
