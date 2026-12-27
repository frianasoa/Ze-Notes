import AiLibrary from "./AiLibrary";
import Format from "./Format";
import Utils from "./Utils";
import ZPrefs from "./ZPrefs";

const Data = {
  /** What a table's settings are stored under, from what it was opened for: a collection, a group or a library. */
  idOf(data: any): string {
    if (data.collection?.id) return data.collection.id;
    if (data.group?.id) {
      const libraryid = Zotero.Groups.getLibraryIDFromGroupID(data.group.id);
      return libraryid ? "group-" + libraryid : "";
    }
    return data.library?.name ? "library-" + data.library.id : "";
  },

  /** The setting "Allow duplicate rows": a paper is given again for each collection, and level, it is found in. */
  allowsduplicates(): boolean {
    return String(ZPrefs.get("allow-duplicate-rows", false)).toUpperCase() === "TRUE";
  },

  collectionitems(collectionID: number, visitedCollections: any): _ZoteroTypes.Items[] {
    let items: _ZoteroTypes.Items[] = [];
    const collection: any | null = Zotero.Collections.get(collectionID);
    let subcollections: any[] | null = null;
    if (collection) {
      if (visitedCollections.has(collectionID)) {
        return items;
      }
      visitedCollections.add(collectionID);
      items = collection.getChildItems();
      subcollections = collection.getChildCollections(true);
    }

    if (subcollections) {
      const ai = AiLibrary.collection()?.id;
      for (const subcollectionid of subcollections) {
        if (subcollectionid === ai) continue;
        items = items.concat(this.collectionitems(subcollectionid, visitedCollections));
      }
    }
    return items;
  },

  /** What is in a library's collections, in their order, then what is in none. */
  async libraryitems(libraryID: number): Promise<_ZoteroTypes.Items[]> {
    // Zotero loads a group's items when they are first needed
    await (Zotero.Libraries.get(libraryID) as any)?.waitForDataLoad?.("item");
    const again = this.allowsduplicates();
    const visited = new Set<number>();
    let items: _ZoteroTypes.Items[] = [];
    const collections = Zotero.Collections.getByLibrary(libraryID, true);
    collections.forEach((c) => {
      if (AiLibrary.holds(c)) return;
      items = items.concat(this.collectionitems(c.id, again ? new Set<number>() : visited));
    });
    const found = new Map(items.map((item) => [item.id, item]));

    // Without those in Zotero's trash; highlights are in this list too
    const ids: number[] = await (Zotero.Items as any).getAll(libraryID, true, false, true);
    const others = ((await Zotero.Items.getAsync(ids.filter((id) => !found.has(id)))) as any[])
      .filter((item) => item.isTopLevelItem() && !AiLibrary.isRecord(item))
      .sort((a, b) => a.id - b.id);
    return [...(again ? items : found.values()), ...others];
  },

  async items(data: any) {
    let items: _ZoteroTypes.Items[] = [];
    if (data.collection?.id) {
      items = this.collectionitems(data.collection.id, new Set<number>());
    } else if (data.group?.id) {
      const libraryid = Zotero.Groups.getLibraryIDFromGroupID(data.group.id);
      if (libraryid) {
        items = await this.libraryitems(libraryid);
      }
    } else if (data.library?.name) {
      items = await this.libraryitems(data.library.id);
    }

    // A paper found several times is read once
    const rows = new Map<number, any>();
    for (const item of items) {
      if (!rows.has(item.id)) rows.set(item.id, (await this.format(item)) || {});
    }
    return items.map((item) => rows.get(item.id));
  },

  /** The type of a row's item. A tag called "itemtype" puts notes in its column, after it. */
  typeOf(row: Record<string, any>): string {
    const type = row.itemtype;
    return String((Array.isArray(type) ? type[0]?.text : type) ?? "");
  },

  /** Not a note that is in the collection itself, without a paper: it has a row too. */
  ispaper: (row: Record<string, any>): boolean => Data.typeOf(row) !== "note",

  async format(item: _ZoteroTypes.Items) {
    // Without a prototype: a tag can be called "__proto__"
    const row: zty.Row = Object.assign(Object.create(null), {
      id: [{ type: "native-field", text: item.getID() }],
      itemid: [{ type: "native-field", text: item.id }],
      itemtype: Zotero.ItemTypes.getName(item.itemTypeID),
      key: [{ type: "native-field", text: item.getField("key") }],
      title: [{ type: "native-field", text: Utils.toxhtml(item.getField("title", false, true)) }],
      date: [{ type: "native-field", text: Utils.toxhtml(Format.date(item)) }],
      journal: [{ type: "native-field", text: Utils.toxhtml(item.getField("publicationTitle")) }],
      bookTitle: [{ type: "native-field", text: Utils.toxhtml(item.getField("bookTitle")) }],
      publisher: [{ type: "native-field", text: Utils.toxhtml(item.getField("publisher")) }],
      source: [{ type: "native-field", text: Format.source(item) }],
      zpaths: Format.zpaths(item),
    });

    const tags: Record<string, any> = await Format.tagged(item);

    if (Object.keys(tags).length == 0) {
      row["NoTags"] = "true";
    }

    for (const tag in tags) {
      if (!Object.keys(row).includes(tag)) {
        row[tag] = [];
      } else if (tag === "itemtype") {
        row[tag] = [{ type: "native-field", text: row[tag] }];
      }
      if (Array.isArray(tags[tag])) {
        row[tag] = row[tag].concat(tags[tag]);
      } else {
        row[tag].push(tags[tag]);
      }
    }

    return row;
  },
};

export default Data;
