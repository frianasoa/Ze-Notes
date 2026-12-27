/**
 * The collection "Ze-Notes AI", in My Library: what an AI did, kept as Zotero items so that it is synced.
 *
 * Each item is an Instant Message, a type hardly used for anything else, so nothing here is taken for a source
 * nor mixed with the person's notes. Always in My Library: in a group, all its members would receive them.
 *
 * The collection is known by its key, so it can be renamed or moved; on another computer it is found by its
 * name. It is left out of the tables of what is around it and of what programs list: `holds` and `isRecord`.
 * Nothing is written from here: that is `write.ts`.
 *
 * Only for who has turned it on (`isOn`): otherwise all stays in Ze-Notes' own database.
 */
import ZPrefs from "../ZPrefs";

export const COLLECTION_NAME = "Ze-Notes AI";
export const KEY = "ai-collection";
/** How the title of a record starts (`../Corrections/record.ts`, `../Chat/library.ts`): its date tells it from others. */
const RECORD_TITLE = /^AI (?:correction|answer) · \d{4}-\d\d-\d\d \d\d:\d\d:\d\d · /;

export const myLibrary = (): number => (Zotero.Libraries as any).userLibraryID;

const AiLibrary = {
  /** Whether the person wants what an AI did kept in Zotero too. Off at first; what is there already stays. */
  isOn(): boolean {
    return String(ZPrefs.get("ai-keep-in-zotero", false)) === "true";
  },

  /** Whether what was sent to an AI is attached to its answer too. Off at first: it repeats the papers' text. */
  attachesData(): boolean {
    return String(ZPrefs.get("ai-attach-data", false)) === "true";
  },

  /** The collection, or `null` when there is none so far. */
  collection(): any {
    const key = String(ZPrefs.get(KEY, "") || "");
    const kept: any = key && Zotero.Collections.getByLibraryAndKey(myLibrary(), key);
    if (kept && !kept.deleted) return kept;
    const top = Zotero.Collections.getByLibrary(myLibrary()) as any[];
    return top.find((c) => c.name === COLLECTION_NAME && !c.deleted) ?? null;
  },

  /**
   * Whether a collection is this one, or inside it, in the trash or not. Any other of its name counts too: there
   * can be an older one, in the trash or put back from it, or one made on another computer.
   */
  holds(collection: any): boolean {
    const key = String(ZPrefs.get(KEY, "") || "");
    for (let c = collection; c; c = c.parentID ? Zotero.Collections.get(c.parentID) : null) {
      if (c.libraryID === myLibrary() && (c.key === key || (!c.parentID && c.name === COLLECTION_NAME))) return true;
    }
    return false;
  },

  /**
   * Whether an item is in this collection and in no other. When all its collections are in the trash or erased,
   * Zotero gives none: the item must then look like a record itself, as it may be the person's own.
   */
  isRecord(item: any): boolean {
    const held = (ids: number[]): boolean =>
      ids.length > 0 && ids.every((id) => this.holds(Zotero.Collections.get(id)));
    const ids: number[] = item?.getCollections?.() ?? [];
    if (ids.length > 0) return held(ids);
    if (item?.itemType !== "instantMessage" || item.libraryID !== myLibrary()) return false;
    if (!String(item.getField("url")).startsWith("zotero://")) return false;
    return RECORD_TITLE.test(item.getField("title")) || held(item.getCollections(true));
  },
};

export default AiLibrary;
