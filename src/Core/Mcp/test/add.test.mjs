// Adding references and PDFs: what is asked, what is refused, what counts as the same work.
//   node --test src/Core/Mcp/test/add.test.mjs
// Zotero's translators, its saver and ZotMoov are stood in for; they are tried in Zotero itself.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const collections = new Map();
const items = new Map();
const prefs = new Map();
let parsed = [];
let saves = 0;
let nextID = 0;

const FIELDS = ["title", "date", "DOI", "ISBN", "publicationTitle", "publisher", "nameOfAct", "dateEnacted"];
/** A law's own names for a title and a date, as Zotero has them. */
const OF_LAW = { title: "nameOfAct", date: "dateEnacted" };
globalThis.Zotero = {
  isWin: true,
  logError: () => {},
  Libraries: {
    userLibraryID: 1,
    get: () => ({ editable: true, filesEditable: true, waitForDataLoad: async () => {} }),
  },
  Collections: {
    getByLibrary: () => [],
    get: (id) => collections.get(id),
    getByLibraryAndKey: (_, key) => [...collections.values()].find((c) => c.key === key) ?? false,
  },
  Collection: class {
    constructor(o) {
      Object.assign(
        this,
        folder(++nextID + 100, `MADE${String(nextID).padStart(4, "2")}`.replace(/[01]/g, "Z"), o.name, o.parentID),
      );
    }
    async saveTx() {
      await new Promise((r) => setTimeout(r, 5));
      collections.set(this.id, this);
    }
  },
  DB: { executeTransaction: (work) => work() },
  Items: {
    get: (ids) => (Array.isArray(ids) ? ids.map((id) => items.get(id)).filter(Boolean) : items.get(ids)),
    getAll: async () => [...items.values()],
    getByLibraryAndKey: (_, key) => [...items.values()].find((i) => i.key === key) ?? false,
  },
  ItemTypes: { getID: (t) => ["journalArticle", "book", "note", "statute"].indexOf(t) + 1 || false },
  ItemFields: {
    getID: (f) => FIELDS.indexOf(f) + 1 || false,
    getName: (id) => FIELDS[id - 1],
    isValidForType: (id, type) => !(type === 2 && FIELDS[id - 1] === "publicationTitle"),
    getFieldIDFromTypeAndBase: (type, base) =>
      type === 4 && FIELDS.indexOf(OF_LAW[typeof base === "number" ? FIELDS[base - 1] : base]) + 1,
    getBaseIDFromTypeAndField: (type, id) =>
      type === 4 && FIELDS.indexOf(Object.keys(OF_LAW).find((base) => OF_LAW[base] === FIELDS[id - 1])) + 1,
    getItemTypeFields: () => [1, 2, 4, 6],
  },
  CreatorTypes: {
    getID: (r) => ["author", "editor"].indexOf(r) + 1 || false,
    isValidForItemType: () => true,
    getTypesForItemType: () => [{ name: "author" }, { name: "editor" }],
  },
  Utilities: { extractIdentifiers: (t) => (t.match(/10\.\d+\/\S+/g) ?? []).map((DOI) => ({ DOI })) },
  Translators: { get: async (id) => id },
  Prefs: { get: (name) => prefs.get(name) },
  Promise: { delay: () => new Promise((r) => setTimeout(r, 1)) },
  PDFWorker: { getFullText: async () => ({ text: "Elders in\nthe classroom" }) },
  File: { pathToFile: (p) => p },
  Attachments: {
    shouldAutoRenameFile: () => true,
    getRenamedFileBaseNameIfAllowedType: async (paper) => `Rakoto - ${paper.title}`,
    importFromFile: async ({ parentItemID, fileBaseName }) => attach(parentItemID, `${fileBaseName}.pdf`),
  },
  Translate: {
    Search: class {
      setIdentifier() {}
      getTranslators() {}
      setTranslator() {}
      translate = async () => parsed;
    },
    Import: class {
      setString() {}
      setLocation() {}
      setTranslator() {}
      translate = async (o) => {
        assert.deepEqual(o, { libraryID: false, saveAttachments: false });
        return parsed;
      };
    },
    ItemSaver: Object.assign(
      class {
        constructor(options) {
          this.options = options;
        }
        async saveItems(list) {
          assert.equal(this.options.attachmentMode, 0);
          saves += 1;
          await new Promise((r) => setTimeout(r, 5));
          return list.map((r) => item(r, this.options.collections));
        }
      },
      { ATTACHMENT_MODE_IGNORE: 0 },
    ),
  },
};
const files = new Map();
globalThis.IOUtils = {
  stat: async (p) => {
    if (!files.has(p)) throw new Error("NotFound");
    return { type: "regular", size: files.get(p).length };
  },
  read: async (p) => Buffer.from(files.get(p)),
};

const stubs = {
  "../ZPrefs": `export default { get: (k, d) => globalThis.__z.get(k) ?? d, set: (k, v) => void globalThis.__z.set(k, v) };`,
  "../Reading/background": `export const withReader = async () => {};`,
  "../Reading/text": `export const readPages = async () => [];`,
};
const { outputFiles } = await build({
  stdin: {
    contents: `export * from "./add"; export * from "./adding"; export { McpPrefs } from "./prefs";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^\.\.\// }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const M = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

function folder(id, key, name, parentID = null) {
  return {
    id,
    key,
    name,
    parentID,
    libraryID: 1,
    deleted: false,
    getChildCollections: () => [...collections.values()].filter((c) => c.parentID === id),
  };
}

function item(r, inCollections) {
  const id = ++nextID;
  const made = {
    ...r,
    id,
    key: `ITEM${String(id).padStart(4, "2")}`.replace(/[01]/g, "Z"),
    libraryID: 1,
    deleted: false,
    attachments: [],
    isRegularItem: () => true,
    isPDFAttachment: () => false,
    isAttachment: () => false,
    getField: (f, _, base) => {
      const name = typeof f === "number" ? FIELDS[f - 1] : f;
      return r[(base && r.itemType === "statute" && OF_LAW[name]) || name] ?? "";
    },
    getCreators: () => r.creators ?? [],
    getCollections: () => inCollections,
    addToCollection: (c) => void (inCollections.includes(c) || inCollections.push(c)),
    removeFromCollection: (c) => void inCollections.splice(inCollections.indexOf(c), 1),
    save: async () => {},
    getAttachments: () => made.attachments,
    getDisplayTitle: () => r.title,
    firstCreator: r.creators?.[0]?.lastName ?? "",
  };
  made.topLevelItem = made;
  items.set(id, made);
  return made;
}

function attach(parentID, name) {
  const id = ++nextID;
  const a = {
    id,
    key: `ATT${id}`,
    attachmentFilename: name,
    deleted: false,
    isPDFAttachment: () => true,
    isRegularItem: () => false,
  };
  items.set(id, a);
  items.get(parentID).attachments.push(id);
  return a;
}

const ref = (title, more = {}) => ({
  itemType: "journalArticle",
  title,
  date: "2021-03",
  creators: [{ lastName: "Rakoto", firstName: "Hery", creatorType: "author" }],
  tags: [{ tag: "community" }],
  ...more,
});

let told;
let call;
beforeEach(() => {
  collections.clear();
  items.clear();
  files.clear();
  prefs.clear();
  saves = 0;
  nextID = 0;
  globalThis.__z = new Map([["mcp-can-add", true]]);
  delete Zotero.ZotMoov;
  const c = (id, key, name) => collections.set(id, folder(id, key, name));
  c(1, "ALLOWED2", "Review");
  c(2, "CLOSED22", "Private");
  M.McpPrefs.setCollections([{ libraryID: 1, key: "ALLOWED2" }]);
  told = [];
  const tools = new Map(M.createAddingTools((m) => told.push(m)).map((t) => [t.name, t]));
  call = (name, args = {}) =>
    tools.get(name).run(/^(item|ris)_/.test(name) ? { collection: "1/ALLOWED2", ...args } : args);
});

test("nothing can be added until the researcher allows it, and only where they do", async () => {
  parsed = [ref("Elders")];
  await assert.rejects(call("ris_import", { collection: "1/CLOSED22", ris: "x" }), /No collection/);
  globalThis.__z.delete("mcp-can-add");
  await assert.rejects(call("ris_import", { ris: "x" }), /has not let AI programs add/);
  await assert.rejects(call("item_add", { identifier: "10.1/a" }), /has not let AI programs add/);
  await assert.rejects(call("pdf_attach", { paper: "1/ITEM2222", file: "C:\\a.pdf" }), /has not let AI programs add/);
  assert.equal(saves, 0);
});

test("an RIS's new references are added and tagged; a second import adds none", async () => {
  parsed = [ref("Elders in the classroom", { DOI: "10.5555/A.1" }), ref("Roofs and benches")];
  const first = await call("ris_import", { ris: "x" });
  assert.match(
    first,
    /^2 of 2 references added to Review\.\n1\. Rakoto \(2021\): Elders in the classroom: added \[1\/\w{8}\]\./,
  );
  assert.deepEqual([...items.values()][0].tags, [{ tag: "community" }, { tag: "added by AI" }]);
  assert.deepEqual(told, ["2 references added to Review, tagged “added by AI”."]);
  assert.match(await call("ris_import", { ris: "x" }), /^0 of 2 references[^]*left out, there already \[1\//);
  assert.deepEqual([items.size, saves, told.length], [2, 1, 1]);
});

test("a check adds nothing", async () => {
  parsed = [ref("Elders"), ref("Elders")];
  const answer = await call("ris_import", { ris: "x", only_check: true });
  assert.match(answer, /^Checked only, nothing added\. 1 of 2[^]*1\. .*: new\.\n2\. .*the same as one above/);
  assert.deepEqual([saves, told.length], [0, 0]);
});

const check = async (...references) => {
  parsed = references;
  const answer = await call("ris_import", { ris: "x", only_check: true });
  assert.equal(saves, 0);
  return answer;
};

test("a check says which new references look like one there is, and an import adds them all the same", async () => {
  const held = item(ref("Elders in the classroom", { date: "2019" }), [1]);
  const list = [ref("Elders in the classroom: A study"), ref("Elders in the Classroom"), ref("Roofs and benches")];
  const at = `Rakoto (2019): Elders in the classroom [1/${held.key}]`;
  assert.equal(
    await check(...list),
    [
      "Checked only, nothing added. 3 of 3 references would be. 2 of them look like another one: ask the researcher before adding.",
      "1. Rakoto (2021): Elders in the classroom: A study: new.",
      `   looks like ${at} (similar title)`,
      "2. Rakoto (2021): Elders in the Classroom: new.",
      `   looks like ${at} (same title, another year)`,
      "   looks like number 1 of this list (similar title)",
      "3. Rakoto (2021): Roofs and benches: new.",
    ].join("\n"),
  );
  parsed = list;
  const added = await call("ris_import", { ris: "x" });
  assert.match(added, /^3 of 3 references added/);
  assert.doesNotMatch(added, /looks? like/);
});

test("one that looks alike outside the collections allowed is named only when the library may be listed", async () => {
  const closed = item(ref("Unpublished chapter", { date: "2018" }), [2]);
  const unnamed = await check(ref("Unpublished chapter"));
  assert.match(
    unnamed,
    /\n {3}looks like one in the library, outside the collections you may use \(same title, another/,
  );
  assert.ok(!unnamed.includes(closed.key) && !unnamed.includes("2018"));
  globalThis.__z.set("mcp-can-list", true);
  assert.ok((await check(ref("Unpublished chapter"))).includes(`Rakoto (2018): Unpublished chapter [1/${closed.key}]`));
});

test("what is in the trash, or kept by Ze-Notes itself, is not said to look alike", async () => {
  globalThis.__z.set("mcp-can-list", true);
  globalThis.__z.set("ai-collection", "CLOSED22");
  item(ref("Elders in the classroom", { date: "2019" }), [2]);
  item(ref("Elders in the classroom", { date: "2018" }), [1]).deleted = true;
  assert.equal(
    await check(ref("Elders in the classroom")),
    "Checked only, nothing added. 1 of 1 reference would be.\n1. Rakoto (2021): Elders in the classroom: new.",
  );
});

test("a reference there already is told what it lacks, under its own names, and nothing is filled in", async () => {
  const held = item(ref("Elders", { DOI: "" }), [1]);
  const law = item({ itemType: "statute", nameOfAct: "Loi 2022-018", DOI: "10.5555/law" }, [1]);
  const full = ref("Elders", { DOI: "10.1/a", publicationTitle: "Journal\nof schools", publisher: " ", extra: "x" });
  const answer = await check(full, { itemType: "journalArticle", title: "Loi 18", DOI: "10.5555/law", date: "2022" });
  assert.equal(
    answer.split("\n").slice(1).join("\n"),
    [
      `1. Rakoto (2021): Elders: left out, there already [1/${held.key}].`,
      "   empty there, given here: DOI: 10.1/a",
      "   empty there, given here: publicationTitle: Journal / of schools",
      `2. (2022): Loi 18: left out, there already [1/${law.key}].`,
      "   empty there, given here: dateEnacted: 2022",
    ].join("\n"),
  );
  assert.equal(held.getField("DOI"), "");
  // One reference by itself has no check, so it is told at once.
  parsed = [full];
  assert.match(await call("item_add", { identifier: "10.1/a" }), /there already[^]*DOI: 10\.1\/a/);
});

test("what one outside the collections allowed lacks is not told", async () => {
  item(ref("Unpublished chapter"), [2]);
  const rich = ref("Unpublished chapter", { DOI: "10.1/a" });
  assert.doesNotMatch(await check(rich), /empty there/);
  globalThis.__z.set("mcp-can-list", true);
  assert.match(await check(rich), /empty there, given here: DOI: 10\.1\/a/);
});

test("a check that has much to say is given in parts", async () => {
  const rich = (i) => Object.fromEntries(FIELDS.slice(3, 6).map((f) => [f, `${f} ${i} `.repeat(300)]));
  const list = Array.from({ length: 100 }, (_, i) => ref(`Paper ${i}`, { DOI: `10.1/${i}` }));
  for (const r of list) item(r, [1]);
  const answer = await check(...list.map((r, i) => ({ ...r, ...rich(i) })));
  const [, end] = /\(1 to (\d+) of 100\. For more, ask again with start/.exec(answer) ?? [];
  assert.ok(Number(end) > 20 && Number(end) < 100, answer.slice(-200));
  assert.ok(answer.includes(`0 of ${end} references would be`) && answer.length < 60000);
});

test("a check stays quick in a library of thousands", async () => {
  const words = "school elders teacher village kinship ritual roof bench policy reform rural island".split(" ");
  const title = (i) => Array.from({ length: 9 }, (_, k) => words[(i * (k + 3) + ((i / 7) | 0) * k) % 12]).join(" ");
  const by = (i) => [{ lastName: `Name${i % 400}`, creatorType: "author" }];
  for (let i = 0; i < 5000; i++) item(ref(`${title(i)} no ${i}`, { creators: by(i) }), [1]);
  const start = performance.now();
  await check(...Array.from({ length: 100 }, (_, i) => ref(`${title(i * 31)}: a study`, { creators: by(i * 31) })));
  const took = performance.now() - start;
  if (process.env.SHOW_TIME) console.log(`5,000 papers, 100 references: ${took.toFixed(0)} ms`);
  assert.ok(took < 3000, `${took} ms`);
});

test("one held outside the collections allowed is not added, nor is its key told", async () => {
  const closed = item(ref("Unpublished chapter"), [2]);
  parsed = [ref("Unpublished chapter")];
  const answer = await call("ris_import", { ris: "x" });
  assert.match(answer, /outside the collections you may use/);
  assert.ok(!answer.includes(closed.key));
  assert.equal(saves, 0);
});

test("a law is known by its own names for title and date, and is not added twice", async () => {
  const law = (more) => ({
    itemType: "statute",
    nameOfAct: "Loi 2022-018",
    dateEnacted: "2022-08-11",
    tags: [],
    ...more,
  });
  parsed = [law(), law({ nameOfAct: "Loi 2004-004", dateEnacted: "2004-07-26" })];
  assert.match(await call("ris_import", { ris: "x" }), /^2 of 2[^]*1\. \(2022\): Loi 2022-018: added/);
  assert.match(await call("ris_import", { ris: "x" }), /^0 of 2[^]*1\. [^\n]*there already[^]*2\. [^\n]*there already/);
  assert.equal(items.size, 2);
  const given = { type: "statute", fields: { nameOfAct: "Loi 2022-018", dateEnacted: "2022" } };
  assert.match(await call("item_add", { item: given }), /there already/);
});

test("the same work is known by its DOI, or its title, first author and year", () => {
  const marks = (w) => M.marksOf({ doi: "", isbn: "", title: "", author: "", year: "", ...w });
  const a = { title: "L’école et les aînés", author: "Rakoto", year: "2021" };
  const same = (x, y) => M.sameWork(marks(x), marks(y));
  assert.ok(same({ doi: "https://doi.org/10.1234/AB" }, { doi: "10.1234/ab" }));
  assert.ok(same(a, { ...a, title: "L'école et les aînés" }));
  assert.ok(same({ ...a, doi: "10.1234/ab" }, a));
  assert.ok(!same({ ...a, doi: "10.1234/ab" }, { ...a, doi: "10.1234/cd" }), "two DOIs, two works");
  assert.ok(!same(a, { ...a, year: "2019" }));
  assert.ok(same({ isbn: "978-4-00-000000-1" }, { isbn: "9784000000001" }));
});

test("a long RIS is added in parts, each saying where to go on", async () => {
  parsed = Array.from({ length: 130 }, (_, i) => ref(`Paper ${i}`));
  assert.match(
    await call("ris_import", { ris: "x" }),
    /^100 of 100[^]*1 to 100 of 130\. For more, ask again with start 101/,
  );
  assert.match(await call("ris_import", { ris: "x", start: 101 }), /^30 of 30[^]*\n130\. Rakoto/);
  assert.equal(items.size, 130);
});

test("the same reference sent twice at the same moment is added once", async () => {
  parsed = [ref("Elders", { DOI: "10.1234/ab" })];
  await Promise.all([call("item_add", { identifier: "10.1234/ab" }), call("item_add", { identifier: "10.1234/ab" })]);
  assert.equal(items.size, 1);
});

test("a reference given by its details is checked against Zotero's types, fields and roles", async () => {
  const add = (more) => call("item_add", { item: { type: "book", fields: { title: "Fihavanana" }, ...more } });
  assert.match(await add({ creators: [{ last: "Ministère" }] }), /^Ministère: Fihavanana: added/);
  assert.equal([...items.values()][0].creators[0].fieldMode, 1);
  await assert.rejects(add({ type: "leaflet" }), /not a type of item/);
  await assert.rejects(
    add({ fields: { title: "T", publicationTitle: "J" } }),
    /no field "publicationTitle"\. It has: title/,
  );
  await assert.rejects(add({ creators: [{ last: "A", role: "boss" }] }), /no "boss"\. It can have: author, editor/);
  await assert.rejects(add({ fields: { date: "2020" } }), /needs a title/);
  await assert.rejects(call("item_add", {}), /either identifier or item/);
});

test("a PDF goes to a paper that has none, under Zotero's name for it", async () => {
  const paper = item(ref("Elders"), [1]);
  files.set("C:\\Downloads\\download (3).pdf", "%PDF-1.7 …");
  const send = (file) => call("pdf_attach", { paper: `1/${paper.key}`, file });
  const answer = await send("C:/Downloads/download (3).pdf");
  assert.match(answer, /as Rakoto - Elders\.pdf\. The original file is still/);
  assert.match(answer, /It begins: “Elders in the classroom”/);
  assert.ok(!answer.includes("ZotMoov"));
  await assert.rejects(send("C:/Downloads/download (3).pdf"), /has a PDF already: Rakoto - Elders\.pdf/);
  assert.equal(paper.attachments.length, 1);
});

test("what is not a PDF on this computer is refused", async () => {
  const paper = item(ref("Elders"), [1]);
  files.set("C:\\a.pdf", "<html>Please sign in</html>");
  const send = (file) => call("pdf_attach", { paper: `1/${paper.key}`, file });
  await assert.rejects(send("C:\\a.pdf"), /is not a PDF/);
  await assert.rejects(send("C:\\b.pdf"), /There is no file/);
  await assert.rejects(send("\\\\server\\share\\a.pdf"), /full path on this computer/);
  await assert.rejects(send("//server/share/a.pdf"), /full path on this computer/);
  await assert.rejects(send("a.pdf"), /full path on this computer/);
  assert.equal(paper.attachments.length, 0);
});

test("with ZotMoov, the answer waits for the PDF it makes in place of the first", async () => {
  const paper = item(ref("Elders"), [1]);
  files.set("C:\\a.pdf", "%PDF-1.7");
  Zotero.ZotMoov = {};
  for (const [k, v] of Object.entries({
    enable_automove: true,
    file_behavior: "move",
    dst_dir: "D:\\",
    auto_process_delay: 5,
  })) {
    prefs.set(`extensions.zotmoov.${k}`, v);
  }
  setTimeout(() => {
    const [first] = paper.attachments.splice(0);
    items.delete(first);
    attach(paper.id, "Filed.pdf");
  }, 30);
  assert.match(
    await call("pdf_attach", { paper: `1/${paper.key}`, file: "C:\\a.pdf" }),
    /as Filed\.pdf[^]*ZotMoov has filed it/,
  );
});

test("a collection is made inside one allowed, once", async () => {
  const make = (name, inside = "1/ALLOWED2") => call("collection_add", { inside, name });
  const [a, b] = await Promise.all([make("Fihavanana"), make(" fihavanana ")]);
  assert.match(a, /^Made: Review › Fihavanana \[1\/MADE\w{4}\]\./);
  assert.match(b, /^There already: Review › Fihavanana \[1\/MADE/);
  assert.equal(collections.size, 3);
  assert.deepEqual(told, ["Collection made: Review › Fihavanana"]);
  await assert.rejects(make("X", "1/CLOSED22"), /No collection/);
  const inner = [...collections.values()][2];
  assert.match(await make("Kinship", `1/${inner.key}`), /Review › Fihavanana › Kinship/);
});

test("papers move between allowed collections, and stay in their others", async () => {
  await call("collection_add", { inside: "1/ALLOWED2", name: "Fihavanana" });
  const sub = [...collections.values()][2];
  const places = [[1, 2], [1], [sub.id]];
  const papers = places.map((p, i) => `1/${item(ref(`Paper ${i}`), p).key}`);
  const closed = item(ref("Unpublished"), [2]);
  const move = (list, from, to) => call("papers_move", { papers: list, from, to });
  await assert.rejects(move([papers[0], `1/${closed.key}`], "1/ALLOWED2", `1/${sub.key}`), /No paper/);
  assert.deepEqual(places, [[1, 2], [1], [sub.id]], "one wrong key moves nothing");
  const answer = await move([...papers, papers[0]], "1/ALLOWED2", `1/${sub.key}`);
  assert.match(
    answer,
    /^2 papers moved from Review to Review › Fihavanana\.\nNot moved, as it is not in Review itself: Rakoto/,
  );
  assert.deepEqual(places, [[2, sub.id], [sub.id], [sub.id]]);
  await assert.rejects(move(papers, "1/ALLOWED2", "1/CLOSED22"), /No collection/);
  await assert.rejects(move(papers, "1/ALLOWED2", "1/ALLOWED2"), /same collection/);
  await assert.rejects(move([], "1/ALLOWED2", `1/${sub.key}`), /must be a list/);
});

test("a paper of the library is added only when it may be listed, and stays where it was", async () => {
  const places = [[2], [], [1]];
  const [closed, unfiled, held] = places.map((p, i) => item(ref(`Paper ${i}`), p));
  const add = (list, to = "1/ALLOWED2") => call("papers_add", { papers: list.map((p) => `1/${p.key}`), to });
  await assert.rejects(add([held, closed]), /No paper/);
  assert.deepEqual(places, [[2], [], [1]], "one that may not be seen adds nothing");
  globalThis.__z.set("mcp-can-list", true);
  assert.match(await add([closed, unfiled, held]), /^2 papers added to Review\.[^]*\n1 paper there already\.$/);
  assert.deepEqual(places, [[2, 1], [1], [1]]);
  assert.deepEqual(told, ["2 papers of your library added to Review."]);
  // Those that were there before are not marked: only they may be corrected.
  assert.deepEqual(
    M.McpPrefs.broughtIn(),
    [closed, unfiled].map((p) => `1/${p.key}`),
  );
  await assert.rejects(add([held], "1/CLOSED22"), /No collection/);
  globalThis.__z.delete("mcp-can-add");
  await assert.rejects(add([held]), /has not let AI programs add/);
});

test("between two allowed collections, a paper is added without listing, and is not marked", async () => {
  await call("collection_add", { inside: "1/ALLOWED2", name: "Fihavanana" });
  const sub = [...collections.values()][2];
  const place = [1];
  const paper = item(ref("Elders"), place);
  await call("papers_add", { papers: [`1/${paper.key}`], to: `1/${sub.key}` });
  assert.deepEqual(place, [1, sub.id]);
  assert.deepEqual(M.McpPrefs.broughtIn(), []);
});

test("one of another library, or in the trash, is not added", async () => {
  globalThis.__z.set("mcp-can-list", true);
  const group = Object.assign(item(ref("Shared"), []), { libraryID: 7 });
  const gone = Object.assign(item(ref("Gone"), []), { deleted: true });
  for (const p of [group, gone]) {
    await assert.rejects(call("papers_add", { papers: [`1/${p.key}`], to: "1/ALLOWED2" }), /No paper/);
    await assert.rejects(call("papers_add", { papers: [`7/${p.key}`], to: "1/ALLOWED2" }), /No paper/);
  }
});

test("a reference held elsewhere is named with its key once the library may be listed", async () => {
  const closed = item(ref("Unpublished chapter"), [2]);
  parsed = [ref("Unpublished chapter")];
  globalThis.__z.set("mcp-can-list", true);
  const answer = await call("ris_import", { ris: "x" });
  assert.ok(answer.includes(`in the library already [1/${closed.key}]. papers_add can put it`));
  assert.equal(saves, 0);
});

test("the tools only add or move: none edits or deletes", () => {
  const tools = M.createAddingTools(() => {});
  assert.deepEqual(
    tools.map((t) => [t.name, t.readOnly]),
    [
      ["item_add", false],
      ["ris_import", false],
      ["pdf_attach", false],
      ["collection_add", false],
      ["papers_add", false],
      ["papers_move", false],
    ],
  );
});
