/**
 * A namespace given another name.
 *
 * `Study1:analysis` becomes `Study2:analysis` on every note and highlight (and any other item) of the
 * libraries that can be changed, and what is kept by column follows: each table's order, hidden columns,
 * colours and widths, and the reading passes. When the new name exists already the two become one; where
 * both have the same column, the settings of the one that was there stay.
 *
 * The tags go first and the name ticked in the settings last: stopped half-way (a full disk, Zotero
 * closed), the old name is still listed, and renaming it again does the rest.
 */
import Database from "../Database";
import Prefs from "../Prefs";
import { renameColumns, whyNotRename } from "../Reading/rename";
import TablePrefs from "../TablePrefs";
import { cut, isName, renamedIn, renamedTag } from "./split";

export interface Extent {
  /** Why it cannot be done, for the person. */
  problem?: string;
  highlights: number;
  notes: number;
  /** Papers and files with such a tag of their own. */
  others: number;
  /** Items in libraries that cannot be changed: they keep the old name. */
  readOnly: number;
  /** The new name is in use: the two become one. */
  merges: boolean;
}

interface Row {
  name: string;
  libraryID: number;
  itemID: number;
  type: number;
}

const editable = (libraryID: number): boolean => Boolean((Zotero.Libraries.get(libraryID) as any)?.editable);

/** Every tag with a colon on an item, those in the trash included: a note put back has its new name. */
async function tagged(): Promise<Row[]> {
  const rows: any[] = await (Zotero as any).DB.queryAsync(
    "SELECT name, libraryID, itemID, itemTypeID AS type FROM tags JOIN itemTags USING (tagID) " +
      "JOIN items USING (itemID) WHERE name LIKE ?",
    ["%:%"],
  );
  return rows.map(({ name, libraryID, itemID, type }) => ({ name, libraryID, itemID, type }));
}

/** What renaming `from` to `to` would change; nothing is changed yet. */
export async function extent(from: string, to: string): Promise<Extent> {
  const rows = await tagged();
  const mine = rows.filter((r) => cut(r.name)?.namespace === from);
  const open = mine.filter((r) => editable(r.libraryID));
  const count = (list: Row[]): number => new Set(list.map((r) => r.itemID)).size;
  const note = Zotero.ItemTypes.getID("note");
  const highlight = Zotero.ItemTypes.getID("annotation");
  const problem = !isName(to)
    ? "A name, without a colon."
    : from === to
      ? "That is its name now."
      : await whyNotRename((column) => renamedTag(column, from, to));
  return {
    ...(problem ? { problem } : {}),
    highlights: count(open.filter((r) => r.type === highlight)),
    notes: count(open.filter((r) => r.type === note)),
    others: count(open.filter((r) => r.type !== highlight && r.type !== note)),
    readOnly: count(mine.filter((r) => !editable(r.libraryID))),
    merges: from !== to && rows.some((r) => cut(r.name)?.namespace === to),
  };
}

/** The tables' settings. Those of a library that cannot be changed keep the old name, as its tags do. */
async function renameInTables(from: string, to: string, merges: boolean): Promise<void> {
  const own = (collectionid: string): boolean => {
    const collection = Zotero.Collections.get(parseInt(collectionid)) as any;
    return !collection || editable(collection.libraryID);
  };
  const rows = (await Database.DB.queryAsync("SELECT collectionid, key, value FROM `tableoptions`", [])) as any[];
  for (const row of rows ?? []) {
    const id = String(row.collectionid);
    const key = String(row.key);
    const value = String(row.value);
    const now = own(id) ? renamedIn(key, value, from, to, merges) : value;
    if (now !== value) await TablePrefs.set(id, key, now);
  }
  const widths = await Prefs.search("column-width/");
  for (const [key, width] of Object.entries(widths)) {
    const [, id, column] = /^column-width\/([^/]*)\/([\s\S]*)$/.exec(key) ?? [];
    if (!id || !column || !own(id)) continue;
    const now = renamedTag(column, from, to);
    if (now === column) continue;
    const other = `column-width/${id}/${now}`;
    if (!(other in widths)) await Prefs.set(other, width);
    await Prefs.remove(key);
  }
}

/** Renames it everywhere. Asks nothing: `extent` is what the person is shown first. */
export async function rename(from: string, to: string): Promise<void> {
  const { problem, merges } = await extent(from, to);
  if (problem) throw new Error(problem);
  const change = (column: string): string => renamedTag(column, from, to);
  const tags = new Map<string, [number, string]>();
  for (const { name, libraryID } of await tagged()) {
    if (change(name) !== name && editable(libraryID)) tags.set(`${libraryID}/${name}`, [libraryID, name]);
  }
  for (const [libraryID, name] of tags.values()) await (Zotero.Tags as any).rename(libraryID, name, change(name));
  await renameInTables(from, to, merges);
  await renameColumns(change);
}
