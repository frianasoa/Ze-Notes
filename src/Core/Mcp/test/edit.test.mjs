// Correcting a reference: what is asked, what is refused, and that it is all or nothing.
//   node --test src/Core/Mcp/test/edit.test.mjs
// Zotero's items are stood in for; the tool is tried in Zotero itself.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const FIELDS = ["title", "date", "pages", "publicationTitle", "bookTitle", "url", "abstractNote"];
const ROLES = ["author", "editor", "seriesEditor", "contributor"];
const idIn = (list) => (name) => (typeof name === "number" ? name : list.indexOf(name) + 1 || false);
const papers = new Map();
let editable = true;
let failing = false;
const folders = new Map(
  ["ALLOWED2", "CLOSED22"].map((key, i) => [i + 1, { id: i + 1, libraryID: 1, key, name: "Folder" }]),
);

globalThis.Zotero = {
  Libraries: { userLibraryID: 1, get: () => ({ editable, waitForDataLoad: async () => {} }) },
  Collections: { get: (id) => folders.get(id), getByLibraryAndKey: () => false },
  Items: { getByLibraryAndKey: (_, key) => papers.get(key) ?? false },
  ItemTypes: { getID: () => 1 },
  // Those of a chapter, whose publicationTitle is its bookTitle.
  ItemFields: {
    getID: idIn(FIELDS),
    getName: (id) => FIELDS[id - 1],
    isValidForType: (id) => FIELDS[id - 1] !== "publicationTitle",
    getFieldIDFromTypeAndBase: (_, id) => (FIELDS[id - 1] === "publicationTitle" ? idIn(FIELDS)("bookTitle") : false),
    getItemTypeFields: () => [1, 2, 3, 5, 6, 7],
  },
  CreatorTypes: {
    getID: idIn(ROLES),
    getName: (id) => ROLES[id - 1],
    isValidForItemType: () => true,
    getTypesForItemType: () => ROLES.map((name) => ({ name })),
  },
};

const stubs = {
  "../ZPrefs": `export default { get: (k, d) => globalThis.__z.get(k) ?? d, set: (k, v) => void globalThis.__z.set(k, v) };`,
  "../Reading/background": `export const withReader = async () => {};`,
  "../Reading/text": `export const readPages = async () => [];`,
};
const { outputFiles } = await build({
  stdin: {
    contents: `export * from "./editing"; export { McpPrefs } from "./prefs";`,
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

/** A chapter whose changes are kept only once saved, as Zotero's are. */
function chapter(key, folder, fields, creators = []) {
  const saved = { fields, creators, tags: [] };
  let held = structuredClone(saved);
  const p = {
    key,
    saved,
    libraryID: 1,
    itemType: "bookSection",
    deleted: false,
    saves: 0,
    isRegularItem: () => true,
    getCollections: () => [folder],
    getField: (f) => held.fields[typeof f === "number" ? FIELDS[f - 1] : f] ?? "",
    setField: (id, value) => void (held.fields[FIELDS[id - 1]] = value),
    getCreators: () => held.creators,
    setCreator: (i, c) => void (held.creators[i] = { ...c, creatorTypeID: idIn(ROLES)(c.creatorType) }),
    addTag: (t) => void (held.tags.includes(t) || held.tags.push(t)),
    saveTx: async () => {
      await new Promise((r) => setTimeout(r, 2));
      if (failing) throw new Error("disk full");
      Object.assign(saved, structuredClone(held));
      p.saves += 1;
    },
    reload: async () => void (held = structuredClone(saved)),
  };
  p.topLevelItem = p;
  papers.set(key, p);
  return p;
}

const person = (role, lastName, firstName = "") => ({ creatorTypeID: idIn(ROLES)(role), lastName, firstName });

let told;
let paper;
let call;
beforeEach(() => {
  papers.clear();
  editable = true;
  failing = false;
  globalThis.__z = new Map([["mcp-can-edit", true]]);
  M.McpPrefs.setCollections([{ libraryID: 1, key: "ALLOWED2" }]);
  paper = chapter("PAPER222", 1, { title: "Elders", bookTitle: "Scools", url: "https://example.org/wrong" }, [
    person("author", "Rakoto", "Hery"),
    person("seriesEditor", "Rabe", "Soa"),
  ]);
  told = [];
  const [tool] = M.createEditingTools((m) => told.push(m));
  call = (args) => tool.run({ paper: "1/PAPER222", ...args });
});

test("nothing is corrected until the researcher allows it, nor outside their collections", async () => {
  const fields = [{ field: "pages", now: "", to: "75-89" }];
  chapter("CLOSED33", 2, { title: "Private" });
  await assert.rejects(call({ paper: "1/CLOSED33", fields }), /No paper/);
  // Being allowed to add is not being allowed to correct.
  globalThis.__z.delete("mcp-can-edit");
  globalThis.__z.set("mcp-can-add", true);
  await assert.rejects(call({ fields }), /has not let AI programs correct/);
  globalThis.__z.set("mcp-can-edit", true);
  editable = false;
  await assert.rejects(call({ fields }), /cannot be edited/);
  assert.equal(paper.saves, 0);
});

test("a paper a program brought in from the library, or only sees listed, is not corrected", async () => {
  const fields = [{ field: "pages", now: "", to: "75-89" }];
  globalThis.__z.set("mcp-can-list", true);
  const listed = chapter("CLOSED33", 2, { title: "Private" });
  await assert.rejects(call({ paper: "1/CLOSED33", fields }), /only its details are given/);
  M.McpPrefs.addBroughtIn(["1/BROUGHT2"]);
  const brought = chapter("BROUGHT2", 1, { title: "Shared" });
  await assert.rejects(call({ paper: "1/BROUGHT2", fields }), /added from the researcher's library/);
  assert.deepEqual([listed.saves, brought.saves], [0, 0]);
  assert.match(await call({ fields }), /^1 change made/);
});

test("fields are filled in, replaced and emptied in one save, and the old values given", async () => {
  const answer = await call({
    fields: [
      { field: "pages", now: "", to: " 75-89 " },
      { field: "publicationTitle", now: "Scools", to: "Schools" },
      { field: "url", now: "https://example.org/wrong", to: "" },
    ],
  });
  assert.equal(
    answer,
    [
      "3 changes made to Elders [1/PAPER222]:",
      '- pages: (empty) → "75-89"',
      '- publicationTitle: "Scools" → "Schools"',
      '- url: "https://example.org/wrong" → (empty)',
    ].join("\n"),
  );
  assert.deepEqual(paper.saved.fields, { title: "Elders", bookTitle: "Schools", url: "", pages: "75-89" });
  assert.deepEqual([paper.saves, paper.saved.tags], [1, ["corrected by AI"]]);
  assert.match(told[0], /pages: \(empty\) → "75-89" · .*Tagged “corrected by AI”/);
});

test("one change that is wrong stops them all", async () => {
  const good = { field: "pages", now: "", to: "75-89" };
  const title = (change) => ({ fields: [good, { field: "title", now: "Elders", ...change }] });
  const nobody = { now: { role: "author", last: "X" }, to: { role: "author", last: "Y" } };
  const wrong = [
    [title({ now: "Elder", to: "Youth" }), /Nothing was changed: title is now "Elders", not "Elder"/],
    [title({ now: undefined, to: "Youth" }), /needs now/],
    [title({ to: "" }), /keeps a title/],
    [title({ to: "Elders" }), /is "Elders" already/],
    [{ fields: [good, good] }, /twice/],
    [{ fields: [good, { field: "colour", now: "", to: "red" }] }, /no field "colour"\. It has: title/],
    [{ fields: [good], creators: [nobody] }, /no author X\. There is: author Rakoto, Hery; seriesEditor Rabe, Soa/],
    [{ fields: [good], creators: [{ to: { role: "boss", last: "A" } }] }, /no "boss"/],
    [{}, /Give fields or creators/],
  ];
  for (const [args, why] of wrong) await assert.rejects(call(args), why);
  assert.deepEqual([paper.saves, paper.getField("pages"), told.length], [0, "", 0]);
});

test("a person's role is corrected in place, and one can be added", async () => {
  const rabe = { last: "Rabe", first: "Soa" };
  const answer = await call({
    creators: [
      { now: { role: "seriesEditor", ...rabe }, to: { role: "editor", ...rabe } },
      { to: { role: "contributor", last: "Ministère" } },
    ],
  });
  assert.match(answer, /- seriesEditor Rabe, Soa → editor Rabe, Soa\n- added: contributor Ministère$/);
  assert.deepEqual(
    paper.saved.creators.map((c) => [ROLES[c.creatorTypeID - 1], c.lastName, c.fieldMode]),
    [
      ["author", "Rakoto", undefined],
      ["editor", "Rabe", undefined],
      ["contributor", "Ministère", 1],
    ],
  );
});

test("two people of the same name are two", async () => {
  const rabe = person("seriesEditor", "Rabe");
  const twins = chapter("TWINS222", 1, { title: "T" }, [rabe, rabe]);
  const change = { now: { role: "seriesEditor", last: "Rabe" }, to: { role: "editor", last: "Rabe" } };
  await call({ paper: "1/TWINS222", creators: [change, change] });
  assert.deepEqual(
    twins.saved.creators.map((c) => c.creatorType),
    ["editor", "editor"],
  );
});

test("a value is known as paper_details shows it; one it cuts cannot be changed", async () => {
  chapter("LONG2222", 1, { title: "L", abstractNote: "One\n\ntwo", url: "x".repeat(5000) });
  const change = (field, now) => call({ paper: "1/LONG2222", fields: [{ field, now, to: "New" }] });
  assert.match(await change("abstractNote", "One / two"), /"One \/ two" → "New"/);
  await assert.rejects(change("url", `${"x".repeat(4000)}... (cut)`), /too long/);
});

test("of two calls at the same moment, the second is held to what the first wrote", async () => {
  const fill = (to) => call({ fields: [{ field: "pages", now: "", to }] });
  const [a, b] = await Promise.allSettled([fill("1-9"), fill("2-8")]);
  assert.equal(a.status, "fulfilled");
  assert.match(b.reason.message, /pages is now "1-9"/);
});

test("when Zotero cannot save, the reference is put back as it was", async () => {
  failing = true;
  await assert.rejects(call({ fields: [{ field: "pages", now: "", to: "75-89" }] }), /disk full/);
  assert.deepEqual([paper.getField("pages"), told.length], ["", 0]);
});
