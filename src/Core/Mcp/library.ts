/**
 * The part of the Zotero library AI programs may see.
 *
 * Every lookup a tool makes goes through here, and every one starts from the collections the person
 * allowed in the settings (`prefs.ts`), each with the collections inside it. Anything else is
 * answered as if it did not exist, so a program cannot even learn that a key is there. With "List
 * whole library" on, the papers of My Library can be listed too: `listedPaperOf` gives those, for
 * their details alone, and `paperOf` stays the way to anything read in a paper or changed.
 *
 * "Ze-Notes AI" (`../AiLibrary`) is left out wherever it is, inside a collection allowed or allowed itself:
 * a program is not to take what an AI wrote for a source.
 *
 * Papers and collections go out as `<library>/<key>`, so a group library's are told apart.
 */
import AiLibrary from "../AiLibrary";
import { fold } from "../Reading/locate";
import { withReader } from "../Reading/background";
import { recordedPages } from "../Reading/labels";
import { readPages } from "../Reading/text";
import type { ReadPage } from "../Reading/text";
import { ToolError } from "./protocol";
import { McpPrefs } from "./prefs";
import type { CollectionRef } from "./prefs";

export const refOf = (o: { libraryID: number; key: string }): string => `${o.libraryID}/${o.key}`;

function parseRef(ref: string): CollectionRef {
  const m = /^(?:(\d+)\/)?([A-Z0-9]{8})$/.exec(ref.trim());
  if (!m) throw new ToolError(`"${ref}" is not a key as this server gives them, such as 1/ABCD2345.`);
  return { libraryID: m[1] ? Number(m[1]) : (Zotero.Libraries as any).userLibraryID, key: m[2]! };
}

const collectionAt = ({ libraryID, key }: CollectionRef): any => {
  const collection: any = Zotero.Collections.getByLibraryAndKey(libraryID, key);
  return collection && !collection.deleted ? collection : null;
};

/** Zotero loads a library's items when it is first needed: a group's may not be in memory yet. */
async function loaded(libraryID: number): Promise<void> {
  const library: any = Zotero.Libraries.get(libraryID);
  await library?.waitForDataLoad?.("item");
}

/** "Thesis › Chapter 2". */
export function pathOf(collection: any): string {
  const names: string[] = [];
  for (let c = collection; c; c = c.parentID ? Zotero.Collections.get(c.parentID) : null) names.unshift(String(c.name));
  return names.join(" › ");
}

/** True when the collection is one allowed, or lies inside one. */
function isAllowed(collection: any): boolean {
  if (AiLibrary.holds(collection)) return false;
  const allowed = new Set(McpPrefs.collections().map(refOf));
  for (let c = collection; c; c = c.parentID ? Zotero.Collections.get(c.parentID) : null) {
    if (c.deleted) return false;
    if (allowed.has(refOf(c))) return true;
  }
  return false;
}

/** The collections allowed and those inside them, each once, outer ones first. */
export async function allowedCollections(): Promise<any[]> {
  const out = new Map<number, any>();
  const add = (collection: any): void => {
    if (!collection || collection.deleted || out.has(collection.id) || AiLibrary.holds(collection)) return;
    out.set(collection.id, collection);
    for (const child of collection.getChildCollections(false)) add(child);
  };
  for (const ref of McpPrefs.collections()) {
    await loaded(ref.libraryID);
    add(collectionAt(ref));
  }
  return [...out.values()];
}

export async function collectionOf(ref: string): Promise<any> {
  const at = parseRef(ref);
  await loaded(at.libraryID);
  const collection = collectionAt(at);
  if (!collection || !isAllowed(collection)) {
    throw new ToolError(`No collection ${ref} that AI programs may use. collections_list gives those there are.`);
  }
  return collection;
}

/** What can be read: a paper with its details, or a PDF standing alone in a collection. */
const isPaper = (item: any): boolean =>
  !item.deleted && (item.isRegularItem() || (item.isPDFAttachment?.() && !item.parentItemID));

/** A collection's papers, those of the collections inside it included, each once, by title. */
export function papersOf(collection: any): any[] {
  const out = new Map<number, any>();
  const add = (c: any): void => {
    for (const item of c.getChildItems(false)) if (isPaper(item)) out.set(item.id, item);
    for (const child of c.getChildCollections(false)) if (!child.deleted && !AiLibrary.holds(child)) add(child);
  };
  add(collection);
  return [...out.values()].sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
}

/** True when the item is in a collection allowed. */
export const isWithin = (item: any): boolean =>
  (item?.getCollections?.() ?? []).some((id: number) => isAllowed(Zotero.Collections.get(id)));

/** The collections allowed that the paper itself is in, as "Thesis › Chapter 2". */
export const placesOf = (item: any): string[] =>
  (item.getCollections() as number[])
    .map((id): any => Zotero.Collections.get(id))
    .filter(isAllowed)
    .map(pathOf);

/** True when the paper's details may be given though it is in no collection allowed. */
export const isListed = (item: any): boolean =>
  McpPrefs.canList() && item.libraryID === (Zotero.Libraries as any).userLibraryID && !AiLibrary.isRecord(item);

/** A paper that may be read: one in a collection allowed. */
export async function paperOf(ref: string): Promise<any> {
  const paper = await listedPaperOf(ref);
  if (isWithin(paper)) return paper;
  throw new ToolError(
    `${titleOf(paper)} [${refOf(paper)}] is in the library, but in no collection you may read: only its details are given. papers_add puts it in one.`,
  );
}

/** A paper whose details may be given: one that may be read, or listed. */
export async function listedPaperOf(ref: string): Promise<any> {
  const at = parseRef(ref);
  await loaded(at.libraryID);
  const item: any = Zotero.Items.getByLibraryAndKey(at.libraryID, at.key);
  // An attachment's, a note's or a highlight's key stands for the paper it belongs to.
  const paper = item?.topLevelItem ?? item;
  if (!paper || !isPaper(paper) || !(isWithin(paper) || isListed(paper))) {
    throw new ToolError(`No paper ${ref} that AI programs may read. papers_list gives those there are.`);
  }
  return paper;
}

/** For comparing words: without accents, case or punctuation. */
const bare = (value: unknown): string =>
  fold(
    String(value ?? "")
      .normalize("NFKD")
      .replace(/\p{M}/gu, ""),
  );

/** What a search of the library looks in: the title, the people, the year and the DOI. */
function searchedIn(item: any): string {
  const parts: unknown[] = [titleOf(item)];
  if (item.isRegularItem()) {
    for (const c of item.getCreators()) parts.push(c.lastName, c.firstName);
    parts.push(String(item.getField("date", true, true) || "").slice(0, 4), item.getField("DOI"));
  }
  return parts.map(bare).join(" ");
}

/** The papers of My Library where every one of these words is found, by title. */
export async function searchLibrary(search: string): Promise<any[]> {
  const words = search.split(/\s+/).map(bare).filter(Boolean);
  if (words.length === 0) throw new ToolError("search needs a word.");
  const { userLibraryID } = Zotero.Libraries as any;
  await loaded(userLibraryID);
  return ((await Zotero.Items.getAll(userLibraryID, true)) as any[])
    .filter((item) => {
      if (!isPaper(item) || AiLibrary.isRecord(item)) return false;
      const there = searchedIn(item);
      return words.every((word) => there.includes(word));
    })
    .sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
}

/** Whether a paper has a PDF in Zotero. Whether the file is on this computer is not asked: slow over a library. */
export const hasPdf = (paper: any): boolean =>
  paper.isAttachment() ||
  ((Zotero.Items as any).get(paper.getAttachments()) as any[]).some((a) => a.isPDFAttachment() && !a.deleted);

export const titleOf = (item: any): string =>
  String(item.getDisplayTitle?.() || item.getField?.("title") || "Untitled");

/** "Blokker et al. (2023)", or nothing when neither is known. */
export function creditOf(item: any): string {
  // Zotero wraps the names in invisible marks that isolate their direction.
  const creator = String(item.firstCreator || "")
    .replace(/[\u2068\u2069]/g, "")
    .trim();
  const year = String(item.getField?.("date", true, true) || "").slice(0, 4);
  return [creator, /^\d{4}$/.test(year) && year !== "0000" ? `(${year})` : ""].filter(Boolean).join(" ");
}

/** The type by Zotero's own name for it, the same in every language: "thesis", "journalArticle". */
export const typeOf = (item: any): string => (item.isRegularItem() ? String(item.itemType) : "PDF without a reference");

/** The most of one field given out: an abstract fits, a whole text pasted into Extra does not. */
const MAX_FIELD = 4000;
const CUT = "... (cut)";

/** On one line, so that no field's text can pass for another field. */
export function oneLine(value: unknown): string {
  const line = String(value ?? "")
    .trim()
    .replace(/\s*[\r\n]+\s*/g, " / ");
  return line.length > MAX_FIELD ? `${line.slice(0, MAX_FIELD)}${CUT}` : line;
}

/** True for a value `oneLine` gives out only in part. */
export const isCut = (value: string): boolean => oneLine(value).endsWith(CUT);

/** What is filled in for a paper, as [name, value]: its type, people, fields, tags and places. */
export function detailsOf(item: any): [string, string][] {
  const details: [string, string][] = [["itemType", typeOf(item)]];
  if (item.isRegularItem()) {
    for (const c of item.getCreators()) {
      const role = String((Zotero as any).CreatorTypes.getName(c.creatorTypeID));
      details.push([role, oneLine([c.lastName, c.firstName].filter(Boolean).join(", "))]);
    }
    for (const field of item.getUsedFields(true) as string[]) details.push([field, oneLine(item.getField(field))]);
  }
  const tags = item.getTags().map((t: any) => t.tag);
  details.push(["tags", oneLine(tags.join("; "))], ["collections", oneLine(placesOf(item).join("; "))]);
  return details.filter(([, value]) => value);
}

/** A paper's PDF, the one its reading passes are kept for, or why there is none to read. */
export async function pdfOf(paper: any): Promise<{ attachment: any } | { why: string }> {
  const attachment: any = paper.isAttachment() ? paper : await paper.getBestAttachment();
  if (!attachment?.isPDFAttachment?.()) return { why: "no PDF" };
  if (!(await attachment.fileExists())) return { why: "PDF not on this computer" };
  return { attachment };
}

export async function pdfOrRefuse(paper: any): Promise<any> {
  const pdf = await pdfOf(paper);
  if ("why" in pdf) throw new ToolError(`${titleOf(paper)}: ${pdf.why}, so it cannot be read or highlighted.`);
  return pdf.attachment;
}

/**
 * The last PDFs read, so reading on in one, then proposing quotes from it, opens it once. By file
 * date: a PDF changed since is read again, and by the reference's pages, which the labels depend on.
 */
const CACHE = 3;
const cache = new Map<string, ReadPage[]>();
let last: Promise<unknown> = Promise.resolve();

export function forgetPages(): void {
  cache.clear();
}

/** A PDF's pages, from Zotero's own reader, opened in a background tab when it is not open. */
export async function pagesOf(attachment: any): Promise<ReadPage[]> {
  const key = `${refOf(attachment)}:${await attachment.attachmentModificationTime}:${recordedPages(attachment)}`;
  // One PDF at a time, whatever a program asks for at once: each opens a tab.
  const reading = last.then(async () => {
    const kept = cache.get(key);
    const pages = kept ?? (await withReader(attachment.id, (reader) => readPages(reader)));
    cache.delete(key);
    cache.set(key, pages);
    while (cache.size > CACHE) cache.delete(cache.keys().next().value as string);
    return pages;
  });
  last = reading.catch(() => undefined);
  const pages = await reading;
  if (!pages.some((p) => p.text.trim())) {
    throw new ToolError("This PDF has no text to read: it is a scan without OCR.");
  }
  return pages;
}
