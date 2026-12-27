/**
 * Adding references, PDFs and collections to the Zotero library, and sorting papers.
 *
 * References are first read without saving anything (Zotero's own translators: a DOI looked up, an
 * RIS parsed), compared with what the library holds, and only the new ones are saved, with Zotero's
 * own saver, tagged `ADDED_TAG`. Nothing is deleted, the PDF's original file included; all that
 * changes is which collection a paper is in.
 *
 * A PDF goes in as a stored file, and ZotMoov, when it is installed, then files it as it does any
 * other. ZotMoov does so by making a new attachment and erasing the first, some seconds later. Ze-Notes
 * keeps reading passes by the attachment's key, so `attachPdf` waits until that is done.
 */
import AiLibrary from "../AiLibrary";
import { fold } from "../Reading/locate";
import { turns } from "../Reading/turns";
import { alike, byCloseness, likeness } from "./near";
import type { Alike } from "./near";
import { ToolError } from "./protocol";

/** On everything added here, so it can be found, checked and taken out in Zotero. */
export const ADDED_TAG = "added by AI";

const RIS_TRANSLATOR = "32d59d2d-b65a-4da4-b0a3-bdd3cfb979e7";
const MAX_RIS_BYTES = 5 * 1024 * 1024;

/** A reference as Zotero's translators give it, before it is an item. */
export type Reference = Record<string, any>;

const Z = Zotero as any;

// --- Reading references, saving nothing -------------------------------------------------------------

/** A reference looked up by its DOI, ISBN, PMID or arXiv ID, as Zotero's magic wand does. */
export async function lookUp(identifier: string): Promise<Reference> {
  const found: any[] = Z.Utilities.extractIdentifiers(identifier);
  if (found.length !== 1) throw new ToolError(`"${identifier}" is not one DOI, ISBN, PMID or arXiv ID.`);
  const translate = new Z.Translate.Search();
  translate.setIdentifier(found[0]);
  translate.setTranslator(await translate.getTranslators());
  let references: Reference[] = [];
  try {
    references = await translate.translate({ libraryID: false, saveAttachments: false });
  } catch (e) {
    Zotero.logError(e as Error);
  }
  if (!references?.length) {
    throw new ToolError(
      `No record found for ${identifier}. Check it, and that this computer is online; or give the reference's details as item.`,
    );
  }
  return references[0]!;
}

export interface Person {
  role: string;
  first: string;
  last: string;
}

/** A field as this type has it: it can have a name of its own, as a chapter's publicationTitle is its bookTitle. */
const ownField = (typeID: number, id: number | false): number | false =>
  id && (Z.ItemFields.getFieldIDFromTypeAndBase(typeID, id) || (Z.ItemFields.isValidForType(id, typeID) && id));

/** The id of a field as this type has it, refused when it has none of that name. */
export function fieldFor(type: string, name: string): number {
  const typeID: number = Z.ItemTypes.getID(type);
  const own = ownField(typeID, Z.ItemFields.getID(name));
  if (own) return own;
  const names = Z.ItemFields.getItemTypeFields(typeID).map((f: number) => Z.ItemFields.getName(f));
  throw new ToolError(`A ${type} has no field "${name}". It has: ${names.join(", ")}.`);
}

/** A person as Zotero takes them, refused when this type has no such role. */
export function creatorFor(type: string, { role, first, last }: Person): Record<string, unknown> {
  const typeID: number = Z.ItemTypes.getID(type);
  const roleID: number | false = Z.CreatorTypes.getID(role);
  if (!roleID || !Z.CreatorTypes.isValidForItemType(roleID, typeID)) {
    const names = Z.CreatorTypes.getTypesForItemType(typeID).map((t: any) => t.name);
    throw new ToolError(`A ${type} has no "${role}". It can have: ${names.join(", ")}.`);
  }
  return first
    ? { creatorType: role, firstName: first, lastName: last }
    : { creatorType: role, lastName: last, fieldMode: 1 };
}

/** A reference from its details, refused when a type or a field is not one Zotero has. */
export function described(type: string, fields: Record<string, string>, creators: Person[]): Reference {
  const typeID: number | false = Z.ItemTypes.getID(type);
  if (!typeID || ["attachment", "note", "annotation"].includes(type)) {
    throw new ToolError(
      `"${type}" is not a type of item in Zotero. Common ones: journalArticle, book, bookSection, conferencePaper, thesis, report, webpage.`,
    );
  }
  const reference: Reference = { itemType: type, tags: [], notes: [], attachments: [] };
  for (const [name, value] of Object.entries(fields)) {
    fieldFor(type, name);
    reference[name] = value;
  }
  reference["creators"] = creators.map((person) => creatorFor(type, person));
  return reference;
}

/** The references of an RIS file, or of RIS text. Files and links it names are not followed. */
export async function readRis(source: { file: string } | { ris: string }): Promise<Reference[]> {
  const translate = new Z.Translate.Import();
  if ("file" in source) {
    const path = await localFile(source.file);
    if (!/\.(ris|txt)$/i.test(path)) throw new ToolError("The file must end in .ris or .txt.");
    if ((await IOUtils.stat(path)).size! > MAX_RIS_BYTES) throw new ToolError("That file is over 5 MB: split it.");
    // Given as a file, not as text: the translator then works out the encoding.
    translate.setLocation(Zotero.File.pathToFile(path));
  } else {
    translate.setString(source.ris);
  }
  translate.setTranslator(await Z.Translators.get(RIS_TRANSLATOR));
  let references: Reference[] = [];
  try {
    references = await translate.translate({ libraryID: false, saveAttachments: false });
  } catch (e) {
    Zotero.logError(e as Error);
    throw new ToolError("Zotero could not read that as RIS.");
  }
  references = (references ?? []).filter((r) => r["itemType"] && !["note", "attachment"].includes(r["itemType"]));
  if (references.length === 0) throw new ToolError("No reference found in that RIS.");
  return references;
}

// --- What the library holds already -----------------------------------------------------------------

/** What tells one work from another: its DOI, its ISBNs, and its title with its first author and year. */
export function marksOf(work: { doi: string; isbn: string; title: string; author: string; year: string }): string[] {
  const doi = /10\.\d{4,9}\/\S+/.exec(work.doi)?.[0]?.toLowerCase();
  const title = fold(work.title);
  return [
    ...(doi ? [`doi:${doi}`] : []),
    ...work.isbn
      .split(/[\s,;]+/)
      .map((n) => n.replace(/[^0-9Xx]/g, "").toUpperCase())
      .filter((n) => n.length === 10 || n.length === 13)
      .map((n) => `isbn:${n}`),
    ...(title ? [`title:${title}|${fold(work.author)}|${work.year}`] : []),
  ];
}

/** Whether two works that share a mark are one: not when each has a DOI of its own. */
export function sameWork(a: string[], b: string[]): boolean {
  const doi = (marks: string[]): string | undefined => marks.find((m) => m.startsWith("doi:"));
  if (doi(a) && doi(b)) return doi(a) === doi(b);
  return a.some((mark) => b.includes(mark));
}

/** A reference's title or date by whatever name its type has for it: a law's are nameOfAct and dateEnacted. */
export function baseOf(reference: Reference, base: "title" | "date"): string {
  const typeID: number | false = Z.ItemTypes.getID(reference["itemType"]);
  const own: number | false = typeID && Z.ItemFields.getFieldIDFromTypeAndBase(typeID, base);
  return String((own && reference[Z.ItemFields.getName(own)]) || reference[base] || "");
}

const yearOf = (date: unknown): string => /\b(1[5-9]|20)\d\d\b/.exec(String(date ?? ""))?.[0] ?? "";

const wordsOfReference = (r: Reference): { title: string; author: string; year: string } => ({
  title: baseOf(r, "title"),
  author: String(r["creators"]?.[0]?.lastName ?? r["creators"]?.[0]?.name ?? ""),
  year: yearOf(baseOf(r, "date")),
});

const marksOfReference = (r: Reference): string[] =>
  marksOf({
    doi: String(r["DOI"] ?? ""),
    // A chapter carries its book's ISBN, which does not make two chapters one.
    isbn: r["itemType"] === "book" ? String(r["ISBN"] ?? "") : "",
    ...wordsOfReference(r),
  });

const wordsOfItem = (item: any): { title: string; author: string; year: string } => ({
  title: String(item.getField("title", false, true) || ""),
  author: String(item.getCreators()[0]?.lastName ?? ""),
  year: yearOf(item.getField("date", true, true)),
});

const marksOfItem = (item: any): string[] =>
  marksOf({
    doi: String(item.getField("DOI") || ""),
    isbn: item.itemType === "book" ? String(item.getField("ISBN") || "") : "",
    ...wordsOfItem(item),
  });

/** What becomes of one reference: to add, or the same as an item there is, or as one earlier in the list. */
export type Compared =
  | { status: "new"; reference: Reference }
  | { status: "held"; reference: Reference; item: any }
  | { status: "repeated"; reference: Reference };

export async function compare(references: Reference[], libraryID: number): Promise<Compared[]> {
  type Known = { marks: string[]; item?: any };
  const known = new Map<string, Known[]>();
  const learn = (work: Known): void =>
    work.marks.forEach((mark) => known.set(mark, [...(known.get(mark) ?? []), work]));
  for (const item of (await Zotero.Items.getAll(libraryID, true)) as any[]) {
    if (item.isRegularItem() && !item.deleted && !AiLibrary.isRecord(item)) learn({ marks: marksOfItem(item), item });
  }
  return references.map((reference) => {
    const marks = marksOfReference(reference);
    const same = marks.flatMap((m) => known.get(m) ?? []).find((work) => sameWork(marks, work.marks));
    if (same?.item) return { status: "held", reference, item: same.item };
    if (same) return { status: "repeated", reference };
    learn({ marks });
    return { status: "new", reference };
  });
}

/** One that a new reference looks like: an item there is, or an earlier reference of the list, by its place. */
export type Near = { how: Alike } & ({ item: any } | { place: number });

/** For each new reference, those it looks like without being known for the same, the closest first. */
export async function resembling(compared: Compared[], libraryID: number): Promise<Map<Reference, Near[]>> {
  const items = ((await Zotero.Items.getAll(libraryID, true)) as any[])
    .filter((item) => item.isRegularItem() && !item.deleted)
    .map((item) => ({ item, like: likeness(wordsOfItem(item)) }));
  const earlier: { place: number; like: ReturnType<typeof likeness> }[] = [];
  const found = new Map<Reference, Near[]>();
  compared.forEach(({ status, reference }, place) => {
    if (status !== "new") return;
    const like = likeness(wordsOfReference(reference));
    const near: Near[] = [];
    for (const other of [...items, ...earlier]) {
      const how = alike(like, other.like);
      if (how) near.push("item" in other ? { how, item: other.item } : { how, place: other.place });
    }
    earlier.push({ place, like });
    if (near.length) found.set(reference, near.sort(byCloseness));
  });
  return found;
}

/** About how a record was fetched, not about the work. */
const NOT_OF_THE_WORK = ["accessDate", "libraryCatalog"];

/** What a reference gives that an item there is has empty, as [name of the field for that item, value]. */
export function missingIn(item: any, reference: Reference): [string, string][] {
  const typeID: number | false = Z.ItemTypes.getID(reference["itemType"]);
  const itemTypeID: number = Z.ItemTypes.getID(item.itemType);
  const missing = new Map<string, string>();
  for (const [name, value] of Object.entries(reference)) {
    const id: number | false = Z.ItemFields.getID(name);
    if (!id || NOT_OF_THE_WORK.includes(name) || !["string", "number"].includes(typeof value)) continue;
    // By the name all types share, when this type's own is given.
    const own = ownField(itemTypeID, (typeID && Z.ItemFields.getBaseIDFromTypeAndField(typeID, id)) || id);
    const given = String(value).trim();
    if (own && given && !String(item.getField(own) || "").trim()) missing.set(Z.ItemFields.getName(own), given);
  }
  const people = ((reference["creators"] ?? []) as any[])
    .map((c) => [c.lastName ?? c.name, c.firstName].filter(Boolean).join(", "))
    .filter(Boolean);
  if (people.length && item.getCreators().length === 0) missing.set("creators", people.join("; "));
  return [...missing];
}

// --- Saving -----------------------------------------------------------------------------------------

const inTurn = turns();

/** Runs `work` alone among those writing to this library: what one writes, the next must find there. */
export const addingTo = <T>(libraryID: number, work: () => Promise<T>): Promise<T> => inTurn(String(libraryID), work);

/** Saves references into a collection, as one change: all of them or none. */
export async function saveReferences(references: Reference[], collection: any): Promise<any[]> {
  if (!Z.Libraries.get(collection.libraryID)?.editable) throw new ToolError("That library cannot be edited.");
  const saver = new Z.Translate.ItemSaver({
    libraryID: collection.libraryID,
    collections: [collection.id],
    attachmentMode: Z.Translate.ItemSaver.ATTACHMENT_MODE_IGNORE,
  });
  const nothing = (): void => undefined;
  return saver.saveItems(
    references.map((r) => ({ ...r, attachments: [], tags: [...(r["tags"] ?? []), { tag: ADDED_TAG }] })),
    nothing,
    nothing,
  );
}

// --- Collections ------------------------------------------------------------------------------------

/** A collection inside `parent`: the one of that name when there is one already, else a new one. */
export async function collectionIn(parent: any, name: string): Promise<{ collection: any; made: boolean }> {
  const there = parent
    .getChildCollections(false)
    .find((c: any) => !c.deleted && !AiLibrary.holds(c) && String(c.name).trim().toLowerCase() === name.toLowerCase());
  if (there) return { collection: there, made: false };
  if (!Z.Libraries.get(parent.libraryID)?.editable) throw new ToolError("That library cannot be edited.");
  const collection = new Z.Collection({ name, libraryID: parent.libraryID, parentID: parent.id });
  await collection.saveTx();
  return { collection, made: true };
}

/** Puts papers into a collection, all at once, and takes them out of `from` when it is given. Their others stay. */
export async function putPapers(papers: any[], to: any, from?: any): Promise<void> {
  if (!Z.Libraries.get(to.libraryID)?.editable) throw new ToolError("That library cannot be edited.");
  await Zotero.DB.executeTransaction(async () => {
    for (const paper of papers) {
      paper.addToCollection(to.id);
      if (from) paper.removeFromCollection(from.id);
      await paper.save({ skipDateModifiedUpdate: true });
    }
  });
}

// --- PDFs -------------------------------------------------------------------------------------------

/** A file on this computer, by its full path. A network path is refused: opening one signs in to its server. */
async function localFile(path: string): Promise<string> {
  const full = Z.isWin ? path.replace(/\//g, "\\") : path;
  const isFull = Z.isWin ? /^[A-Za-z]:\\/.test(full) : full.startsWith("/");
  if (!isFull) throw new ToolError(`Give the file's full path on this computer, not "${path}".`);
  const there = await IOUtils.stat(full).catch(() => null);
  if (there?.type !== "regular") throw new ToolError(`There is no file ${path}.`);
  return full;
}

const pdfsOf = (paper: any): any[] =>
  (Z.Items.get(paper.getAttachments()) as any[]).filter((a) => a.isPDFAttachment() && !a.deleted);

/** How long past its own delay ZotMoov may take: it also waits for a sync to end. */
const MOVE_TIMEOUT_MS = 20000;

/** How long ZotMoov waits before filing a new PDF, or `null` when it will not file this one. */
function zotmoovDelay(libraryID: number): number | null {
  const pref = (name: string): unknown => Zotero.Prefs.get(`extensions.zotmoov.${name}`, true);
  const files =
    Z.ZotMoov &&
    libraryID === Z.Libraries.userLibraryID &&
    pref("enable_automove") === true &&
    pref("file_behavior") === "move" &&
    Boolean(pref("dst_dir"));
  return files ? Number(pref("auto_process_delay")) || 0 : null;
}

export interface Attached {
  attachment: any;
  /** Filed by ZotMoov; still to be filed; or ZotMoov has no part in it. */
  zotmoov: "done" | "waiting" | "none";
}

/** Adds a PDF to a paper that has none, named by Zotero's own rule. The file given stays where it is. */
export async function attachPdf(paper: any, path: string): Promise<Attached> {
  if (!paper.isRegularItem()) throw new ToolError("That is a PDF by itself, not a reference a PDF can be added to.");
  if (!Z.Libraries.get(paper.libraryID)?.filesEditable) throw new ToolError("Files cannot be added to that library.");
  const [had] = pdfsOf(paper);
  if (had) throw new ToolError(`It has a PDF already: ${had.attachmentFilename || had.getDisplayTitle()}.`);
  const file = await localFile(path);
  const start = await IOUtils.read(file, { maxBytes: 1024 });
  if (!String.fromCharCode(...start).includes("%PDF-")) throw new ToolError(`${path} is not a PDF.`);

  const rename = Z.Attachments.shouldAutoRenameFile(false, paper.libraryID);
  const fileBaseName = rename && (await Z.Attachments.getRenamedFileBaseNameIfAllowedType(paper, file));
  const stored: any = await Zotero.Attachments.importFromFile({
    file,
    parentItemID: paper.id,
    ...(fileBaseName ? { fileBaseName } : {}),
  } as any);

  const delay = zotmoovDelay(paper.libraryID);
  if (delay === null) return { attachment: stored, zotmoov: "none" };
  for (const end = Date.now() + delay + MOVE_TIMEOUT_MS; Date.now() < end; await Zotero.Promise.delay(300)) {
    const moved = pdfsOf(paper).find((a) => a.id !== stored.id);
    if (moved) return { attachment: moved, zotmoov: "done" };
  }
  return { attachment: stored, zotmoov: "waiting" };
}

/** A PDF's first words, to see that it is the right paper; empty when it has no text. */
export async function firstWords(attachment: any): Promise<string> {
  try {
    const { text } = await Z.PDFWorker.getFullText(attachment.id, 1);
    const words = String(text ?? "")
      .replace(/\s+/g, " ")
      .trim();
    return words.length > 300 ? `${words.slice(0, 300)}…` : words;
  } catch {
    return "";
  }
}
