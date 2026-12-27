/**
 * Where an AI answer is kept: the library and the collection of the table it was asked from.
 */
import Format from "../Format";

/** A table is a collection, or a whole library, which has no collection to put a note in. */
export interface Place {
  libraryID: number;
  collectionID: number | null;
}

/** By the table's ID, as `Data.items` makes it: "12" for a collection, "library-1" or "group-5" for a library. */
export function placeOf(celldata: zty.CellData): Place {
  const id = String(celldata.collectionid ?? "");
  const whole = /^(?:library|group)-(\d+)$/.exec(id)?.[1];
  if (whole) return { libraryID: Number(whole), collectionID: null };
  const collection: any = /^\d+$/.test(id) ? Zotero.Collections.get(Number(id)) : null;
  if (collection) return { libraryID: collection.libraryID, collectionID: collection.deleted ? null : collection.id };
  return { libraryID: Number(celldata.libraryid) || (Zotero.Libraries as any).userLibraryID, collectionID: null };
}

/** "Thesis", or "My Library". */
export function nameOf({ libraryID, collectionID }: Place): string {
  const place: any = collectionID ? Zotero.Collections.get(collectionID) : Zotero.Libraries.get(libraryID);
  return String(place?.name ?? "Zotero");
}

/** The paper of a table's row, when it can have notes: a PDF or a note by itself cannot. */
export function paperOf(celldata: zty.CellData): any {
  const item: any = Zotero.Items.get(Number(celldata.itemid));
  return item && item.isRegularItem() ? item : null;
}

/** A note not saved yet: under a paper, or by itself in the table's place. */
export function noteWith(contents: string, place: Place, paper: any = null): any {
  const note: any = new Zotero.Item("note");
  // Else it goes to My Library, where a group's paper is not.
  note.libraryID = paper ? paper.libraryID : place.libraryID;
  note.setNote(contents);
  if (paper) note.parentID = paper.id;
  else if (place.collectionID) note.addToCollection(place.collectionID);
  return note;
}

/** Puts a note in a column, by its tag. In the column of what has no tag, it is given none. */
export function addcolumn(note: any, column: string) {
  if (column !== Format.untaggedlabel()) note.addTag(column);
}
