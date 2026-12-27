import pkg from "../../package.json";

const Database = {
  OLDDB: Zotero.DBConnection,
  DB: Zotero.DBConnection,
  version: "v1",
  async open() {
    Database.OLDDB = new Zotero.DBConnection("zenotes");
    Database.DB = new Zotero.DBConnection(pkg.config.slug + "-" + Database.version);
    await Database.create();
  },

  async close(permanent = false) {
    await Database.OLDDB.closeDatabase(permanent);
    await Database.DB.closeDatabase(permanent);
  },

  async create() {
    const q1 = "CREATE TABLE IF NOT EXISTS `preferences` (id INTEGER PRIMARY KEY, `key` TEXT UNIQUE, `value` TEXT)";
    const q2 =
      "CREATE TABLE IF NOT EXISTS `tableoptions` (id INTEGER PRIMARY KEY, collectionid TEXT, key TEXT, value TEXT, UNIQUE(collectionid, key))";
    // The chats about a table, see Chat/store.ts
    const q3 =
      "CREATE TABLE IF NOT EXISTS `chats` (id INTEGER PRIMARY KEY, libraryid INTEGER NOT NULL, " +
      "collectionkey TEXT NOT NULL, title TEXT NOT NULL, created TEXT NOT NULL, changed TEXT NOT NULL, " +
      "deleted INTEGER NOT NULL DEFAULT 0)";
    const q4 =
      "CREATE TABLE IF NOT EXISTS `chatmessages` (id INTEGER PRIMARY KEY, chatid INTEGER NOT NULL, " +
      "position INTEGER NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', labels TEXT NOT NULL DEFAULT '', " +
      "data TEXT NOT NULL DEFAULT '', ai TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', " +
      "system TEXT NOT NULL DEFAULT '', state TEXT NOT NULL, error TEXT NOT NULL DEFAULT '', date TEXT NOT NULL, " +
      "tokens TEXT NOT NULL DEFAULT 'null')";
    const q5 =
      "CREATE TABLE IF NOT EXISTS `chatdata` (hash TEXT PRIMARY KEY, text TEXT NOT NULL, pieces TEXT NOT NULL, " +
      "date TEXT NOT NULL)";
    for (const q of [q1, q2, q3, q4, q5]) await Database.DB.queryAsync(q, []);
  },
};

export default Database;
