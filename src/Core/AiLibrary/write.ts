/**
 * Adding to the collection "Ze-Notes AI" (`index.ts`).
 */
import { turns } from "../Reading/turns";
import ZPrefs from "../ZPrefs";
import AiLibrary, { COLLECTION_NAME, KEY, myLibrary } from ".";

export interface AiRecord {
  title: string;
  /** The AI, as the item's author. */
  ai: string;
  /** "2026-12-26 14:03:27" */
  date: string;
  text: string;
  /** What it is about, as a link Zotero opens. */
  link: string;
  tag: string;
  /** Lines for the field "Extra". */
  extra?: string;
}

const inTurn = turns();

const AiWriter = {
  /** The collection, made when there is none. */
  ready(): Promise<any> {
    return inTurn("collection", async () => {
      let own = AiLibrary.collection();
      if (!own) {
        own = new (Zotero as any).Collection({ name: COLLECTION_NAME, libraryID: myLibrary() });
        await own.saveTx({ skipSelect: true });
      }
      ZPrefs.set(KEY, own.key);
      return own;
    });
  },

  /** Adds an item to the collection `ready` gave, within the caller's transaction; gives its key. */
  async add(collection: any, record: AiRecord): Promise<string> {
    const item: any = new Zotero.Item("instantMessage" as any);
    item.libraryID = collection.libraryID;
    item.setField("title", record.title);
    item.setField("date", record.date);
    item.setField("abstractNote", record.text);
    item.setField("url", record.link);
    if (record.extra) item.setField("extra", record.extra);
    item.setCreators([{ creatorType: "author", lastName: record.ai, fieldMode: 1 }]);
    item.addTag(record.tag);
    item.setCollections([collection.id]);
    await item.save({ skipSelect: true });
    return String(item.key);
  },

  /** Adds a line to an item, within the caller's transaction. One the person has erased is left at that. */
  async addLine(key: string, line: string): Promise<void> {
    const item: any = await (Zotero.Items as any).getByLibraryAndKeyAsync(myLibrary(), key);
    if (!item) return;
    item.setField("abstractNote", `${item.getField("abstractNote")}\n\n${line}`);
    await item.save({ skipSelect: true });
  },
};

export default AiWriter;
