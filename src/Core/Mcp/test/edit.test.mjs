// Proposing corrections of a reference: what is asked, what is refused, and that nothing is written in Zotero.
//   node --test src/Core/Mcp/test/edit.test.mjs
// Zotero's items are stood in for; the tool is tried in Zotero itself.
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const FIELDS = ["title", "date", "pages", "publicationTitle", "bookTitle", "url", "abstractNote"];
const ROLES = ["author", "editor", "seriesEditor", "contributor"];
const idIn = (list) => (name) => (typeof name === "number" ? name : list.indexOf(name) + 1 || false);
const papers = new Map();
let editable = true;
let made = 0;
const folders = new Map(
  ["ALLOWED2", "CLOSED22"].map((key, i) => [i + 1, { id: i + 1, libraryID: 1, key, name: "Folder" }]),
);

globalThis.Zotero = {
  Libraries: { userLibraryID: 1, get: () => ({ editable, waitForDataLoad: async () => {} }) },
  Collections: { get: (id) => folders.get(id), getByLibraryAndKey: () => false, getByLibrary: () => [] },
  Items: {
    getByLibraryAndKey: (_, key) => papers.get(key) ?? false,
    get: (ids) => ids.map(() => ({ isPDFAttachment: () => true, deleted: false })),
  },
  ItemTypes: { getID: () => 1 },
  // Those of a chapter, whose publicationTitle is its bookTitle.
  ItemFields: {
    getID: idIn(FIELDS),
    getName: (id) => FIELDS[id - 1],
    isValidForType: (id) => FIELDS[id - 1] !== "publicationTitle",
    getLocalizedString: (name) => name,
    getFieldIDFromTypeAndBase: (_, id) => (FIELDS[id - 1] === "publicationTitle" ? idIn(FIELDS)("bookTitle") : false),
    getItemTypeFields: () => [1, 2, 3, 5, 6, 7],
  },
  DataObjectUtilities: { generateKey: () => `P${++made}` },
  CreatorTypes: {
    getID: idIn(ROLES),
    getName: (id) => ROLES[id - 1],
    isValidForItemType: () => true,
    getTypesForItemType: () => ROLES.map((name) => ({ name })),
  },
};

const stubs = {
  "../Prefs": `export default {
    get: async (k) => globalThis.__db.get(k),
    set: async (k, v) => { if (globalThis.__full) throw new Error("disk full"); globalThis.__db.set(k, v); } };`,
  "../ZPrefs": `export default { get: (k, d) => globalThis.__z.get(k) ?? d, set: (k, v) => void globalThis.__z.set(k, v) };`,
  "../Reading/background": `export const withReader = async () => {};`,
  "../Reading/text": `export const readPages = async () => [];`,
};
const { outputFiles } = await build({
  stdin: {
    contents: `export * from "./editing"; export { McpPrefs } from "./prefs"; export { load } from "../Corrections/store";
      export { ToolError } from "./protocol";`,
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

const allPapers = () => [...papers.values()];

/** A chapter that says so when anything tries to write in it. */
function chapter(key, folder, fields, creators = []) {
  const write = (name) => () => void (p.written = [...p.written, name]);
  const p = {
    key,
    written: [],
    libraryID: 1,
    itemType: "bookSection",
    itemTypeID: 1,
    deleted: false,
    pdfs: [1],
    isRegularItem: () => true,
    isAttachment: () => false,
    getCollections: () => [folder],
    getAttachments: () => p.pdfs,
    getField: (f) => fields[typeof f === "number" ? FIELDS[f - 1] : f] ?? "",
    getCreatorsJSON: () => structuredClone(creators),
    ...Object.fromEntries(
      ["setField", "setCreator", "setCreators", "addTag", "save", "saveTx"].map((name) => [name, write(name)]),
    ),
  };
  p.topLevelItem = p;
  papers.set(key, p);
  return p;
}

/** As Zotero lists them. */
const person = (creatorType, lastName, firstName = "") => ({ creatorType, firstName, lastName });
const page = (n) => ({ source_page: n });
const doi = { source_url: "https://doi.org/10.1/x" };
const proposed = async (key = "PAPER222") => (await M.load({ libraryID: 1, key })).flatMap((p) => p.changes);

let told;
let paper;
let call;
beforeEach(() => {
  papers.clear();
  editable = true;
  globalThis.__full = false;
  globalThis.__db = new Map();
  globalThis.__z = new Map([["mcp-can-edit", true]]);
  M.McpPrefs.setCollections([{ libraryID: 1, key: "ALLOWED2" }]);
  paper = chapter("PAPER222", 1, { title: "Elders", bookTitle: "Scools", url: "https://example.org/wrong" }, [
    person("author", "Rakoto", "Hery"),
    person("seriesEditor", "Rabe", "Soa"),
  ]);
  told = [];
  const [tool] = M.createEditingTools((m) => told.push(m));
  call = (args) => tool.run({ paper: "1/PAPER222", ai: "Claude Code", ...args });
});

// Whatever is asked for, nothing is written in Zotero.
afterEach(() =>
  assert.deepEqual(
    allPapers().flatMap((p) => p.written),
    [],
  ),
);

test("nothing is proposed until the researcher allows it, nor outside their collections", async () => {
  const fields = [{ field: "pages", now: "", to: "75-89", ...doi }];
  chapter("CLOSED33", 2, { title: "Private" });
  await assert.rejects(call({ paper: "1/CLOSED33", fields }), /No paper/);
  // Being allowed to add is not being allowed to correct.
  globalThis.__z.delete("mcp-can-edit");
  globalThis.__z.set("mcp-can-add", true);
  await assert.rejects(call({ fields }), /has not let AI programs correct/);
  globalThis.__z.set("mcp-can-edit", true);
  editable = false;
  await assert.rejects(call({ fields }), /cannot be edited/);
  assert.equal(globalThis.__db.size, 0);
});

test("a paper a program brought in from the library, or only sees listed, is not corrected", async () => {
  const fields = [{ field: "pages", now: "", to: "75-89", ...doi }];
  globalThis.__z.set("mcp-can-list", true);
  chapter("CLOSED33", 2, { title: "Private" });
  await assert.rejects(call({ paper: "1/CLOSED33", fields }), /in no collection you may read, so it is not corrected/);
  M.McpPrefs.addBroughtIn(["1/BROUGHT2"]);
  chapter("BROUGHT2", 1, { title: "Shared" });
  await assert.rejects(call({ paper: "1/BROUGHT2", fields }), /added from the researcher's library/);
  assert.equal(globalThis.__db.size, 0);
  assert.match(await call({ fields }), /^1 correction waiting/);
});

test("papers elsewhere in My Library are corrected only with the three switches on", async () => {
  const fields = [{ field: "pages", now: "", to: "75-89", ...doi }];
  const elsewhere = chapter("CLOSED33", 2, { title: "Private" });
  chapter("LOOSE222", 2, { title: "Loose" }).getCollections = () => [];
  chapter("BROUGHT2", 1, { title: "Shared" });
  M.McpPrefs.addBroughtIn(["1/BROUGHT2"]);
  const names = ["mcp-can-edit", "mcp-can-list", "mcp-can-edit-all"];
  const outside = ["1/CLOSED33", "1/LOOSE222", "1/BROUGHT2"];
  for (let mix = 0; mix < 7; mix++) {
    names.forEach((name, i) => globalThis.__z.set(name, Boolean(mix & (1 << i))));
    for (const ref of outside) await assert.rejects(call({ paper: ref, fields }), M.ToolError, `${mix} ${ref}`);
  }
  assert.equal(globalThis.__db.size, 0);

  names.forEach((name) => globalThis.__z.set(name, true));
  for (const ref of outside) assert.match(await call({ paper: ref, fields }), /^1 correction waiting/);
  // Its PDF is not one the program may read; that of a paper brought in is.
  const read = [{ field: "date", now: "", to: "2020", ...page(1) }];
  await assert.rejects(call({ paper: "1/CLOSED33", fields: read }), /Give source_url instead/);
  assert.match(await call({ paper: "1/BROUGHT2", fields: read }), /^1 correction waiting/);
  // A group's paper, and what is in the trash, stay out of reach.
  elsewhere.libraryID = 7;
  await assert.rejects(call({ paper: "7/CLOSED33", fields }), /No paper/);
  Object.assign(elsewhere, { libraryID: 1, deleted: true });
  await assert.rejects(call({ paper: "1/CLOSED33", fields }), /No paper/);
});

test("fields filled in, replaced and emptied wait for review, each with its source", async () => {
  const answer = await call({
    fields: [
      { field: "pages", now: "", to: " 75-89 ", ...doi },
      { field: "publicationTitle", now: "Scools", to: "Schools", ...page(1) },
      { field: "url", now: "https://example.org/wrong", to: "", ...doi, ...page(2) },
    ],
  });
  assert.equal(
    answer,
    [
      "3 corrections waiting for the researcher's review, for Elders [1/PAPER222]. Nothing is changed in Zotero yet.",
      '- pages: (empty) → "75-89"',
      '- bookTitle: "Scools" → "Schools"',
      '- url: "https://example.org/wrong" → (empty)',
    ].join("\n"),
  );
  const url = "https://doi.org/10.1/x";
  assert.deepEqual(
    (await proposed()).map((c) => [c.field, c.before, c.after, c.sources, c.state]),
    [
      ["pages", "", "75-89", [{ url }], "waiting"],
      ["bookTitle", "Scools", "Schools", [{ page: 1 }], "waiting"],
      ["url", "https://example.org/wrong", "", [{ url }, { page: 2 }], "waiting"],
    ],
  );
  assert.equal((await M.load(paper))[0].ai, "Claude Code");
  assert.deepEqual(told, ["3 corrections proposed for Elders. To review: Tools › Ze Notes › Corrections…"]);
});

test("one change that is wrong, or has no source, stops them all", async () => {
  const good = { field: "pages", now: "", to: "75-89", ...doi };
  const title = (change) => ({ fields: [good, { field: "title", now: "Elders", ...doi, ...change }] });
  const from = (source) => ({ fields: [good, { field: "date", now: "", to: "2020", ...source }] });
  const nobody = { now: { role: "author", last: "X" }, to: { role: "author", last: "Y" }, ...doi };
  const wrong = [
    [title({ now: "Elder", to: "Youth" }), /Nothing was proposed: title is now "Elders", not "Elder"/],
    [title({ now: undefined, to: "Youth" }), /needs now/],
    [title({ to: "" }), /keeps a title/],
    [title({ to: "Elders" }), /is "Elders" already/],
    [{ fields: [good, good] }, /twice/],
    [{ fields: [good, { field: "colour", now: "", to: "red", ...doi }] }, /no field "colour"\. It has: title/],
    [{ fields: [good], creators: [nobody] }, /no author X\. There is: author Rakoto, Hery; seriesEditor Rabe, Soa/],
    [{ fields: [good], creators: [{ to: { role: "boss", last: "A" }, ...doi }] }, /no "boss"/],
    [{ fields: [good], creators: [{ to: { role: "author", last: "A" } }] }, /author A needs its source/],
    [{}, /Give fields or creators/],
    [{ fields: [good], ai: "" }, /ai is needed/],
    [from({}), /date needs its source.*source_url, or source_page/],
    [from({ source_url: "file:///C:/notes.txt" }), /not a web address/],
    [from({ source_url: "javascript:alert(1)" }), /not a web address/],
    [from({ source_url: "https://doi.org@example.com/" }), /not a web address/],
    [from({ source_page: 0 }), /whole number from 1/],
    [from({ source_page: "3" }), /whole number from 1/],
  ];
  for (const [args, why] of wrong) await assert.rejects(call(args), why);
  paper.pdfs = [];
  await assert.rejects(call({ fields: [{ ...good, ...page(1) }] }), /has no PDF/);
  assert.deepEqual([globalThis.__db.size, told.length], [0, 0]);
});

test("the people are one change: a role corrected in place, one added, and every source", async () => {
  const rabe = { last: "Rabe", first: "Soa" };
  const answer = await call({
    creators: [
      { now: { role: "seriesEditor", ...rabe }, to: { role: "editor", ...rabe }, ...doi },
      { to: { role: "contributor", last: "Ministère" }, ...page(1) },
      { to: { role: "contributor", last: "Rasoa", first: "A" }, ...page(1) },
    ],
  });
  assert.match(answer, /^1 correction waiting/);
  assert.match(
    answer,
    /- seriesEditor Rabe, Soa → editor Rabe, Soa\n- added: contributor Ministère\n- added: contributor Rasoa, A$/,
  );
  const [change, ...others] = await proposed();
  assert.deepEqual([change.field, others.length], ["creators", 0]);
  assert.deepEqual(change.after, [
    person("author", "Rakoto", "Hery"),
    person("editor", "Rabe", "Soa"),
    { creatorType: "contributor", name: "Ministère" },
    person("contributor", "Rasoa", "A"),
  ]);
  assert.deepEqual(change.sources, [{ url: "https://doi.org/10.1/x" }, { page: 1 }]);
});

test("two people of the same name are two", async () => {
  const rabe = person("seriesEditor", "Rabe");
  chapter("TWINS222", 1, { title: "T" }, [rabe, rabe]);
  const change = { now: { role: "seriesEditor", last: "Rabe" }, to: { role: "editor", last: "Rabe" }, ...doi };
  await call({ paper: "1/TWINS222", creators: [change, change] });
  const [{ after }] = await proposed("TWINS222");
  assert.deepEqual(
    after.map((c) => c.creatorType),
    ["editor", "editor"],
  );
});

test("a value is known as paper_details shows it; one it cuts cannot be changed", async () => {
  chapter("LONG2222", 1, { title: "L", abstractNote: "One\n\ntwo", url: "x".repeat(5000) });
  const change = (field, now) => call({ paper: "1/LONG2222", fields: [{ field, now, to: "New", ...doi }] });
  assert.match(await change("abstractNote", "One / two"), /"One \/ two" → "New"/);
  // What is kept, to undo by, is Zotero's own value.
  assert.equal((await proposed("LONG2222"))[0].before, "One\n\ntwo");
  await assert.rejects(change("url", `${"x".repeat(4000)}... (cut)`), /too long/);
});

test("two corrections of one field both wait, and the program is told; the same one is sent once", async () => {
  const fill = (to) => call({ fields: [{ field: "pages", now: "", to, ...doi }] });
  const [a, b] = await Promise.all([fill("1-9"), fill("2-8")]);
  assert.doesNotMatch(a, /Another/);
  assert.match(b, /Another correction of pages was waiting already/);
  const again = await fill("1-9");
  assert.match(again, /^Nothing new to propose[^]*\nWaiting for review already, so not sent again: pages\.$/);
  assert.deepEqual([(await proposed()).map((c) => c.after), told.length], [["1-9", "2-8"], 2]);
});

test("what the researcher refused is not proposed again, and the program is told", async () => {
  const wants = [
    { field: "pages", now: "", to: "1-9", ...doi },
    { field: "date", now: "", to: "2020", ...doi },
  ];
  await call({ fields: [wants[0]] });
  const [name, kept] = [...globalThis.__db][0];
  globalThis.__db.set(name, kept.replace('"waiting"', '"refused"'));
  const answer = await call({ fields: wants });
  assert.match(answer, /^1 correction waiting[^]*\n- date: [^]*\nRefused by the researcher before[^]*: pages\./);
  assert.deepEqual(
    (await proposed()).map((c) => [c.field, c.state]),
    [
      ["pages", "refused"],
      ["date", "waiting"],
    ],
  );
});

test("when it cannot be kept, nobody is told that it is", async () => {
  globalThis.__full = true;
  await assert.rejects(call({ fields: [{ field: "pages", now: "", to: "75-89", ...doi }] }), /disk full/);
  assert.deepEqual([globalThis.__db.size, told.length], [0, 0]);
});
