import FileExporter from "./FileExporter";
const DataExporter = {
  /** The collection of a table. Throws what to tell the user when there is none to send. */
  collection(collectionid: number | string): any {
    if (/^(?:library|group)-/.test(String(collectionid))) {
      throw "A whole library cannot be uploaded to Dropbox. Open the table of one of its collections, and upload that one.";
    }
    const collection = Zotero.Collections.get(Number(collectionid));
    if (!collection) {
      throw "You can only export a collection!";
    }
    return collection;
  },

  async exportall(collectionid: number | string, email: string) {
    const collection = DataExporter.collection(collectionid);
    if (FileExporter.items(collection).length <= 0) {
      throw "You cannot export an empty collection!";
    }
    return FileExporter.exportdata(collection, email);
  },
};

export default DataExporter;
