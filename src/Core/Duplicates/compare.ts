/**
 * Copies of one paper, compared: which to keep, what differs, and whether a person has to look. Pure.
 *
 * Zotero keeps only the details of the copy kept. So a detail it lacks is taken from another copy, and one
 * that differs is shown to be chosen. Notes, highlights, tags and collections all move to it by themselves.
 */

export interface Highlight {
  text: string;
  comment: string;
  /** Its tags: the table's columns. */
  columns: string[];
}

export interface Pdf {
  name: string;
  /** Of the file's bytes; `null` when the file is not on this computer. */
  hash: string | null;
}

export interface Copy {
  id: number;
  key: string;
  /** "Journal Article" */
  kind: string;
  title: string;
  /** "Rakoto (2021)" */
  source: string;
  /** In the collection looked at, or in one inside it. */
  here: boolean;
  collections: string[];
  added: string;
  /** Its details as they are read, by Zotero's names; those left empty are absent. */
  fields: Record<string, string>;
  pdfs: Pdf[];
  highlights: Highlight[];
  notes: string[];
  /** Reading passes of its PDFs. */
  passes: number;
}

export interface Difference {
  field: string;
  /** Each value once, with the copies that have it. */
  values: Array<{ value: string; ids: number[] }>;
}

/** What to do with a paper's copies. */
export interface MergePlan {
  keep: number;
  /** The copies to merge into it. */
  others: number[];
  /** Details to take from another copy than the one kept. */
  take: Record<string, number>;
}

/** Details that say how a copy came, not what the paper is: they may differ. */
const QUIET = new Set(["accessDate", "libraryCatalog"]);

const plain = (field: string, value: string): string => {
  const text = value.normalize("NFC").replace(/\s+/g, " ").trim();
  return field === "DOI" ? text.toLowerCase().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/, "") : text;
};

const work = (copy: Copy): number => copy.highlights.length + copy.notes.length + copy.passes;

/** The copy to keep: in the collection, so that its key stays good; then the most worked on; then the oldest. */
export function bestToKeep(copies: Copy[]): number {
  const [best] = [...copies].sort(
    (a, b) => Number(b.here) - Number(a.here) || work(b) - work(a) || a.added.localeCompare(b.added) || a.id - b.id,
  );
  return best!.id;
}

/** The details with more than one value among the copies. */
export function differences(copies: Copy[]): Difference[] {
  const fields = [...new Set(copies.flatMap((copy) => Object.keys(copy.fields)))];
  return fields.flatMap((field) => {
    if (QUIET.has(field)) return [];
    const values = new Map<string, { value: string; ids: number[] }>();
    for (const { id, fields } of copies) {
      const value = fields[field];
      if (!value) continue;
      const same = values.get(plain(field, value));
      if (same) same.ids.push(id);
      else values.set(plain(field, value), { value, ids: [id] });
    }
    return values.size > 1 ? [{ field, values: [...values.values()] }] : [];
  });
}

/** The details the copy kept lacks, and the first copy that has each. */
export function missing(copies: Copy[], keep: number): Record<string, number> {
  const kept = copies.find(({ id }) => id === keep);
  const out: Record<string, number> = {};
  for (const { id, fields } of copies) {
    for (const [field, value] of Object.entries(fields)) {
      if (value && !kept?.fields[field] && !(field in out)) out[field] = id;
    }
  }
  return out;
}

/** The PDFs that stay apart once merged: files that are not the same, or that cannot be compared. */
export function differentPdfs(copies: Copy[]): boolean {
  const having = copies.filter(({ pdfs }) => pdfs.length > 0);
  if (having.length < 2) return false;
  const hashes = having.map(({ pdfs }) => pdfs.map(({ hash }) => hash));
  return hashes.flat().includes(null) || new Set(hashes.map((list) => [...list].sort().join())).size > 1;
}

/** Why a person has to look before these are merged; none when it is simple. */
export function reasons(copies: Copy[], nameOf: (field: string) => string = (field) => field): string[] {
  const out: string[] = [];
  const kinds = [...new Set(copies.map(({ kind }) => kind))];
  if (kinds.length > 1) out.push(`different kinds: ${kinds.join(", ")}`);
  const differing = differences(copies).map(({ field }) => nameOf(field));
  if (differing.length > 0) out.push(`details differ: ${differing.join(", ")}`);
  if (differentPdfs(copies)) out.push("different PDFs");
  if (copies.filter((copy) => work(copy) > 0).length > 1) out.push("notes or highlights on several");
  return out;
}

/**
 * The plan as chosen, checked: what is to be merged is of the same kind as the copy kept, and each detail
 * comes from a copy that is part of it. Throws, in words for the person, when nothing can be merged.
 */
export function planOf(copies: Copy[], keep: number, merged: number[], chosen: Record<string, number>): MergePlan {
  const kept = copies.find(({ id }) => id === keep);
  if (!kept) throw new Error("Choose the copy to keep.");
  const others = copies.filter(({ id }) => id !== keep && merged.includes(id));
  if (others.length === 0) throw new Error("Tick at least one other copy to merge.");
  if (others.some(({ kind }) => kind !== kept.kind)) {
    throw new Error("Zotero merges only copies of the same kind. Change the item type of one in Zotero first.");
  }
  const part = [kept, ...others];
  const take = missing(part, keep);
  for (const [field, id] of Object.entries(chosen)) {
    if (id === keep) delete take[field];
    else if (part.find((copy) => copy.id === id)?.fields[field]) take[field] = id;
  }
  return { keep, others: others.map(({ id }) => id), take };
}
