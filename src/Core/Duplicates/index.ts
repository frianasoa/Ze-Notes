/**
 * Merging the copies of a paper, when one of them is in a collection looked at.
 *
 * Zotero says what is a copy of what (`Zotero.Duplicates`) and does the merge itself: notes, highlights,
 * tags and collections go to the copy kept, the same PDFs become one, the other copies go to its trash.
 * Here they are compared (`compare.ts`) and shown in a window, `app/chrome/content/xhtml/duplicates/`:
 * nothing is merged before the person says so there.
 */
import { FaClone } from "react-icons/fa6";
import AiLibrary from "../AiLibrary";
import { loadRuns } from "../Reading/store";
import { itemsIn } from "../Sections";
import Utils from "../Utils";
import Windows from "../Windows";
import { bestToKeep, differences, differentPdfs, missing, planOf, reasons } from "./compare";
import type { Copy, Difference, Highlight, Pdf } from "./compare";

const WINDOW_URL = "chrome://zenotes/content/xhtml/duplicates/duplicates.xhtml";

/** A paper and its copies, as the window shows them. */
export interface Paper {
  copies: Copy[];
  /** The copy to keep, unless the person chooses another. */
  keep: number;
  /** Why it has to be looked at; empty when it can be merged as it is. */
  reasons: string[];
  differences: Difference[];
  differentPdfs: boolean;
}

/** What the window can ask. */
export interface DuplicatesController {
  title: string;
  find(): Promise<Paper[]>;
  /** The details a copy lacks and another gives, by their names as read. */
  added(copies: Copy[], keep: number): string[];
  nameOf(field: string): string;
  /** Merges as chosen in the window; throws, in words for the person, when it cannot. */
  merge(copies: Copy[], keep: number, merged: number[], chosen: Record<string, number>): Promise<void>;
  /** Selects a paper in Zotero. */
  show(id: number): Promise<void>;
  /** Whether Zotero can undo a merge (Edit › Undo). */
  canUndo: boolean;
}

/** What `toJSON` gives beside the details of the paper. */
const NOT_DETAILS = new Set([
  "key",
  "version",
  "itemType",
  "creators",
  "tags",
  "collections",
  "relations",
  "dateAdded",
  "dateModified",
  "deleted",
  "inPublications",
]);

function nameOf(field: string): string {
  if (field === "creators") return "Authors";
  try {
    return String((Zotero.ItemFields as any).getLocalizedString(field)) || field;
  } catch {
    return field;
  }
}

function creatorsOf(item: any): string {
  return item
    .getCreators()
    .map(({ lastName, firstName, creatorTypeID }: any) => {
      const type = (Zotero.CreatorTypes as any).getName(creatorTypeID);
      return [lastName, firstName].filter(Boolean).join(", ") + (type === "author" ? "" : ` (${type})`);
    })
    .join("; ");
}

function detailsOf(item: any): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [field, value] of Object.entries(item.toJSON())) {
    if (!NOT_DETAILS.has(field) && (typeof value === "string" || typeof value === "number") && value !== "") {
      out[field] = String(value);
    }
  }
  const creators = creatorsOf(item);
  return creators ? { creators, ...out } : out;
}

const itemsOf = async (ids: number[]): Promise<any[]> => (await Zotero.Items.getAsync(ids)) as any[];

/** "Thesis › Chapter 2" */
function pathOf(collectionID: number): string {
  const names: string[] = [];
  for (let c: any = Zotero.Collections.get(collectionID); c; c = c.parentID && Zotero.Collections.get(c.parentID)) {
    names.unshift(String(c.name));
  }
  return names.join(" › ");
}

async function hashOf(pdf: any): Promise<string | null> {
  try {
    return (await pdf.attachmentHash) || null;
  } catch {
    return null;
  }
}

async function copyOf(item: any, here: Set<number>): Promise<Copy> {
  const attachments = await itemsOf(item.getAttachments());
  const pdfs = attachments.filter((a) => a.isPDFAttachment());
  const annotations = attachments.filter((a) => a.isFileAttachment()).flatMap((a) => a.getAnnotations());
  const highlights: Highlight[] = annotations.map((a: any) => ({
    text: String(a.annotationText || `(${a.annotationType})`),
    comment: String(a.annotationComment || ""),
    columns: a.getTags().map(({ tag }: { tag: string }) => tag),
  }));
  const notes = [
    ...(await itemsOf(item.getNotes())).map((n) => n.getNote()),
    ...attachments.map((a) => a.getNote()).filter(Boolean),
  ];
  const passes = await Promise.all(pdfs.map((pdf) => loadRuns(pdf.libraryID, pdf.key)));
  const year = String(item.getField("date", true, true) || "").slice(0, 4);
  return {
    id: item.id,
    key: item.key,
    kind: Zotero.ItemTypes.getLocalizedString(item.itemTypeID),
    title: String(item.getDisplayTitle()),
    source: [item.getField("firstCreator", true), Number(year) ? `(${year})` : ""].filter(Boolean).join(" "),
    here: here.has(item.id),
    collections: item.getCollections().map(pathOf),
    added: item.dateAdded,
    fields: detailsOf(item),
    pdfs: await Promise.all(
      pdfs.map(async (pdf): Promise<Pdf> => ({ name: String(pdf.attachmentFilename), hash: await hashOf(pdf) })),
    ),
    highlights,
    notes: notes.map((note) => (Zotero.Utilities as any).unescapeHTML(String(note)).trim()),
    passes: passes.flat().length,
  };
}

/** The sets of copies in a library that have a paper among `ids`. */
async function setsIn(libraryID: number, ids: Set<number>): Promise<number[][]> {
  const finder = new (Zotero as any).Duplicates(libraryID);
  const search = await finder.getSearchObject();
  const table = Object.values<any>(search.getConditions()).find(({ condition }) => condition === "tempTable")?.value;
  if (!/^\w+$/.test(table ?? "")) throw new Error("Zotero did not give its list of duplicates.");
  const copies: number[] = await Zotero.DB.columnQueryAsync(`SELECT id FROM ${table}`);
  // Zotero drops it when its own list of duplicates closes; there is none here.
  await Zotero.DB.queryAsync(`DROP TABLE IF EXISTS ${table}`);
  const sets = new Map<string, number[]>();
  for (const id of copies.filter((id) => ids.has(id))) {
    const set: number[] = finder.getSetItemsByItemID(id);
    if (set.length > 1) sets.set([...set].sort((a, b) => a - b).join(), set);
  }
  return [...sets.values()];
}

function paperOf(copies: Copy[]): Paper {
  const keep = bestToKeep(copies);
  // The one to keep first
  const ordered = [...copies].sort((a, b) => Number(b.id === keep) - Number(a.id === keep));
  return {
    copies: ordered,
    keep,
    reasons: reasons(ordered, nameOf),
    differences: differences(ordered),
    differentPdfs: differentPdfs(ordered),
  };
}

async function mergeIn(kept: any, others: any[]): Promise<void> {
  const items: any = Zotero.Items;
  if (typeof items.merge === "function") return items.merge(kept, others);
  // The newer place of the same function
  const { mergeItems } = (globalThis as any).ChromeUtils.importESModule("chrome://zotero/content/mergeItems.mjs");
  return mergeItems(kept, others);
}

function controllerFor(collections: any[]): DuplicatesController {
  /** The papers of the collections, those inside them included, by library. */
  const idsByLibrary = (): Map<number, Set<number>> => {
    const out = new Map<number, Set<number>>();
    for (const collection of collections) {
      const ids = out.get(collection.libraryID) ?? new Set<number>();
      for (const id of itemsIn(collection)) ids.add(id);
      out.set(collection.libraryID, ids);
    }
    return out;
  };

  return {
    title: collections.map(({ name }) => name).join(", "),
    canUndo: Boolean((Zotero as any).UndoHistory?.isEnabled?.()),
    nameOf,
    added: (copies, keep) => Object.keys(missing(copies, keep)).map(nameOf),
    async find() {
      const papers: Paper[] = [];
      for (const [libraryID, ids] of idsByLibrary()) {
        for (const set of await setsIn(libraryID, ids)) {
          // Two answers of an AI to the same question are no copies of a paper
          const items = (await itemsOf(set)).filter(
            (item) => item.isRegularItem() && !item.deleted && !AiLibrary.isRecord(item),
          );
          if (items.length > 1) papers.push(paperOf(await Promise.all(items.map((item) => copyOf(item, ids)))));
        }
      }
      return papers.sort((a, b) => a.copies[0]!.title.localeCompare(b.copies[0]!.title));
    },
    async merge(copies, keep, merged, chosen) {
      const plan = planOf(copies, keep, merged, chosen);
      const [kept, ...others] = await itemsOf([plan.keep, ...plan.others]);
      if (!(Zotero.Libraries.get(kept.libraryID) as any).editable) throw new Error("This library cannot be changed.");
      // What was compared must still be what is there
      const ids = idsByLibrary().get(kept.libraryID) ?? new Set<number>();
      for (const item of [kept, ...others]) {
        const now = item.deleted ? null : await copyOf(item, ids);
        if (JSON.stringify(now) !== JSON.stringify(copies.find(({ id }) => id === item.id))) {
          throw new Error("One of the copies has changed since. Look again before merging.");
        }
      }
      try {
        const details = kept.toJSON();
        for (const [field, id] of Object.entries(plan.take)) {
          details[field] = others.find((item) => item.id === id).toJSON()[field];
        }
        kept.fromJSON(details);
        await mergeIn(kept, others);
      } catch (e) {
        // Nothing was saved: what Zotero has in memory goes back to that
        for (const item of [kept, ...others]) await item.reload(null, true);
        throw e;
      }
    },
    async show(id) {
      const win = Windows.main();
      await win.ZoteroPane.selectItem(id);
      win.focus();
    },
  };
}

let opened: any = null;

function openFor(collections: any[]): void {
  if (collections.length === 0) {
    Zotero.getMainWindow().alert("Select a collection, then choose Merge duplicates again.");
    return;
  }
  close();
  opened = (Zotero.getMainWindow() as any).openDialog(
    WINDOW_URL,
    "",
    "chrome,resizable,dialog=false,centerscreen,width=1000,height=760",
    { wrappedJSObject: controllerFor(collections) },
  );
}

function close(): void {
  if (opened && !opened.closed) opened.close();
  opened = null;
}

const Duplicates = {
  /** For the collections selected in Zotero. */
  open(): void {
    openFor(Utils.selectedCollections());
  },

  /** The entry in the menu of the table's column titles. */
  menu(collectionid: string): zty.ContextMenuData {
    const library = /^(?:library|group)-(\d+)$/.exec(collectionid);
    return {
      label: "Merge duplicates ...",
      icon: FaClone,
      onClick: () =>
        openFor(
          library
            ? Zotero.Collections.getByLibrary(Number(library[1]))
            : [Zotero.Collections.get(Number(collectionid))].filter(Boolean),
        ),
    };
  },

  close,
};

export default Duplicates;
