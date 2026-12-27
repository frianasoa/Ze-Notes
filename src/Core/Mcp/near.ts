/**
 * Works that look alike without being known for the same: a subtitle in one of them only, a title written
 * otherwise, another edition. Pure.
 *
 * Only to point them out: what counts as the same work is in `add.ts`. A translation under another title is
 * not seen.
 */

/** What is compared of a work, made ready once for all comparisons. */
export interface Likeness {
  title: string;
  /** The title before its subtitle. */
  main: string;
  /** How many times each pair of signs is in the title: works for languages without spaces between words. */
  pairs: Map<string, number>;
  numbers: string;
  author: string;
  year: string;
}

/** How two works are alike, the closest first. */
export type Alike = "same title" | "same title, another year" | "similar title";

/** The least a title must say for it alone to tell a work: "Introduction" and "Editorial" do not. */
const TELLING = 15;
/** The least a title must have for another to be seen as the same with a subtitle. */
const MAIN = 8;
const SIMILAR = 0.75;

/** Without accents, case, spaces or punctuation. */
const bare = (value: string): string =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

function pairsOf(text: string): Map<string, number> {
  const pairs = new Map<string, number>();
  for (let i = 0; i < text.length - 1; i++) {
    const pair = text.slice(i, i + 2);
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
  }
  return pairs;
}

export function likeness({ title, author, year }: { title: string; author: string; year: string }): Likeness {
  const plain = title.replace(/<[^>]+>/g, "");
  const whole = bare(plain);
  return {
    title: whole,
    main: bare(plain.split(/\s*[:：.?!;(（–—]\s*|\s-\s/).find((part) => bare(part)) ?? ""),
    pairs: pairsOf(whole),
    numbers: (plain.normalize("NFKC").match(/\d+/g) ?? []).join(" "),
    author: bare(author),
    year,
  };
}

/** From 0 to 1: how many pairs of signs two titles share. */
function shared(a: Likeness, b: Likeness): number {
  let both = 0;
  for (const [pair, n] of a.pairs) both += Math.min(n, b.pairs.get(pair) ?? 0);
  const all = a.title.length + b.title.length - 2;
  return all > 0 ? (2 * both) / all : 0;
}

/** One name, or an institution's with more after it in one of them. */
const sameAuthor = (a: string, b: string): boolean =>
  a === b || (Math.min(a.length, b.length) >= MAIN && (a.startsWith(b) || b.startsWith(a)));

function similar(a: Likeness, b: Likeness): boolean {
  // The yearbooks of 2018 and of 2019 are two works, not one written in two ways.
  if (a.numbers && b.numbers && a.numbers !== b.numbers) return false;
  if (a.main === b.main && a.main.length >= MAIN) return true;
  const [short, long] = a.title.length < b.title.length ? [a.title, b.title] : [b.title, a.title];
  return (short.length >= MAIN && long.startsWith(short)) || shared(a, b) >= SIMILAR;
}

/** How two works are alike, or `null` when nothing says that they may be one. */
export function alike(a: Likeness, b: Likeness): Alike | null {
  if (!a.title || !b.title) return null;
  if (a.title === b.title) {
    const known = sameAuthor(a.author, b.author) || !a.author || !b.author;
    if (!known && a.title.length < TELLING) return null;
    return a.year && b.year && a.year !== b.year ? "same title, another year" : "same title";
  }
  return sameAuthor(a.author, b.author) && similar(a, b) ? "similar title" : null;
}

const ORDER: Alike[] = ["same title", "same title, another year", "similar title"];

/** The closest first. */
export const byCloseness = (a: { how: Alike }, b: { how: Alike }): number =>
  ORDER.indexOf(a.how) - ORDER.indexOf(b.how);
