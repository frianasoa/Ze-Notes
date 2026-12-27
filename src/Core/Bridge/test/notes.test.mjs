// The bridge moves a note to Zotero's trash, and a note there answers as one that is not there.
//   node --test src/Core/Bridge/test/
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

let items;
// What the AI service was sent.
globalThis.sent = [];

const item = (key, type) => ({
  id: items.size + 1,
  key,
  libraryID: 1,
  itemTypeID: type,
  dateModified: "2026-01-01 10:00:00",
  deleted: false,
  html: "Mine",
  isNote: () => type === "note",
  getNote() {
    return this.html;
  },
  setNote(html) {
    this.html = html;
  },
  getTags: () => [],
  saveTx: async () => {},
});
const byID = (id) => [...items.values()].find((i) => i.id === id);

/** "Ze-Notes AI" moved into a collection, with one inside it. */
const collections = [
  { id: 1, key: "THESIS22", name: "Thesis", libraryID: 1 },
  { id: 2, key: "AIAIAI22", name: "Ze-Notes AI", libraryID: 1, parentID: 1, parentKey: "THESIS22" },
  { id: 3, key: "ANSWERS2", name: "Answers", libraryID: 1, parentID: 2, parentKey: "AIAIAI22" },
];
globalThis.Zotero = {
  Libraries: { userLibraryID: 1, getAll: () => [{ libraryID: 1 }] },
  Collections: {
    getByLibrary: () => collections,
    getByLibraryAndKey: (_, key) => collections.find((c) => c.key === key) ?? false,
    get: (id) => collections.find((c) => c.id === id) ?? false,
  },
  ItemTypes: { getName: (type) => type },
  Utilities: { randomString: () => "JOB" },
  Items: {
    // As Zotero does, a trashed item is still found by its key.
    getByLibraryAndKey: (_, key) => items.get(key) ?? false,
    get: (id) => byID(id) ?? false,
    erase: async (id) => void items.delete(byID(id).key),
    trashTx: async (ids) => {
      for (const id of [ids].flat()) byID(id).deleted = true;
    },
  },
};
// Mozilla's streams, for the two calls the bridge makes.
globalThis.Ci = {};
globalThis.Cc = {
  "@mozilla.org/binaryoutputstream;1": {
    createInstance: () => ({
      setOutputStream(out) {
        this.out = out;
      },
      writeByteArray(bytes) {
        this.out.push(...bytes);
      },
    }),
  },
};
globalThis.ChromeUtils = {
  importESModule: () => ({ NetUtil: { readInputStreamToString: (stream) => stream.text } }),
};

const PAGE = "https://page.example";
const RULES = JSON.stringify([{ origin: PAGE, ai: true }]);
const nothing = `export default {};`;
const stubs = {
  "../../Components/Dialog/AnnotationCommentEditor": nothing,
  "./Reload": nothing,
  "./changes": `export default { push() {} };`,
  "../ZPrefs": `export default {
    get: (key, d) => ({ "bridge-origin-rules": ${JSON.stringify(RULES)}, "ai-collection": "AIAIAI22" })[key] ?? d,
    getb: async (_, d) => d,
  };`,
  "../Ai": `export default {
    Providers: {
      configs: { test: { id: "test", label: "Test" } },
      apikey: async () => "invented",
      prompt: async (_, pieces) => [String(sent.push(JSON.parse(pieces)))],
    },
    CustomAI: { settinglist: async () => ({}) },
  };`,
  "../Translation": nothing,
  "sanitize-html": nothing,
  "./matrix": `export const buildMatrix = null;`,
  "./settings": `export const patchFrom = null, readSettings = null, RevisionMismatch = null, writeSettings = null;`,
  "./annotations": `export const createAnnotations = null, MAX_BATCH = 1;`,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../routes.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^(\.\.?\/|sanitize-html$)/ }, ({ path }) =>
          stubs[path] ? { path, namespace: "stub" } : undefined,
        );
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { default: Routes } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

async function ask(
  method,
  path,
  { queryString = "", body, origin = null, text = body ? JSON.stringify(body) : "" } = {},
) {
  const bytes = [];
  let status;
  const response = { setStatusLine: (_, code) => void (status = code), setHeader() {}, bodyOutputStream: bytes };
  const bodyInputStream = { available: () => text.length, text };
  await Routes.handle({ request: { method, path, queryString, bodyInputStream }, response, origin });
  return [status, JSON.parse(Buffer.from(bytes).toString("utf8"))];
}
const NOTE = "/zotero/v1/notes/NOTE2345";
const code = ([status, answer]) => [status, answer.error?.code];
const command = (...targets) => ask("POST", "/commands/ai.test", { body: { targets }, origin: PAGE });
const accepted = (pieces, characters) => [200, { jobId: "JOB", pieces, characters }];

beforeEach(() => {
  sent.length = 0;
  items = new Map();
  items.set("NOTE2345", item("NOTE2345", "note"));
  items.set("PAPER234", item("PAPER234", "book"));
});

test("a note deleted by a page is in the trash, and the answer is as before", async () => {
  assert.deepEqual(await ask("DELETE", NOTE), [200, { key: "NOTE2345", deleted: true }]);
  assert.equal(items.get("NOTE2345")?.deleted, true);
});

test("Ze-Notes AI and what is inside it are not there for a page", async () => {
  assert.deepEqual(await ask("GET", "/ze-notes/v1/collections"), [
    200,
    { collections: [{ key: "THESIS22", name: "Thesis", libraryID: 1, parentKey: null }] },
  ]);
  for (const key of ["AIAIAI22", "ANSWERS2"]) {
    for (const what of ["matrix", "settings"]) {
      assert.deepEqual(code(await ask("GET", `/ze-notes/v1/collections/${key}/${what}`)), [404, "not_found"]);
    }
  }
});

test("a note in the trash is not there: not read, changed or deleted again", async () => {
  items.get("NOTE2345").deleted = true;
  assert.deepEqual(code(await ask("DELETE", NOTE)), [404, "not_found"]);
  // Before anything else: not "stale", which would give its text.
  assert.deepEqual(code(await ask("DELETE", NOTE, { queryString: "ifDateModified=other" })), [404, "not_found"]);
  assert.deepEqual(code(await ask("PATCH", NOTE, { body: { html: "Changed" } })), [404, "not_found"]);
  assert.deepEqual(code(await ask("GET", "/zotero/v1/items/NOTE2345")), [404, "not_found"]);
  assert.equal(items.get("NOTE2345").html, "Mine");
});

test("the rest is as it was: a note that is there, one changed meanwhile, a paper in the trash", async () => {
  assert.equal((await ask("GET", "/zotero/v1/items/NOTE2345"))[0], 200);
  assert.equal((await ask("PATCH", NOTE, { body: { html: "Changed" } }))[0], 200);
  assert.equal(items.get("NOTE2345").html, "Changed");
  assert.deepEqual(code(await ask("DELETE", NOTE, { queryString: "ifDateModified=other" })), [409, "stale"]);
  assert.equal(items.get("NOTE2345").deleted, false);
  assert.deepEqual(code(await ask("DELETE", "/zotero/v1/notes/PAPER234")), [404, "not_found"]);
  items.get("PAPER234").deleted = true;
  assert.equal((await ask("GET", "/zotero/v1/items/PAPER234"))[0], 200);
});

test("a note that cannot be moved is not said to be deleted", async () => {
  const { trashTx } = Zotero.Items;
  Zotero.Items.trashTx = async () => {
    throw new Error("Item 5/NOTE2345 is not editable");
  };
  await assert.rejects(ask("DELETE", NOTE), /not editable/);
  Zotero.Items.trashTx = trashTx;
});

test("a command on a note in the trash alone finds nothing, and the service is not asked", async () => {
  Object.assign(items.get("NOTE2345"), { deleted: true, html: "[[Method]] Mine" });
  assert.deepEqual(code(await command({ key: "NOTE2345" })), [404, "not_found"]);
  assert.deepEqual(code(await command({ key: "NOTE2345", part: "Method" })), [404, "not_found"]);
  assert.deepEqual(sent, []);
});

test("a command skips a note in the trash as it does a key that is not there", async () => {
  items.set("GOOD2345", { ...item("GOOD2345", "note"), html: "<p>Good</p>" });
  items.get("NOTE2345").deleted = true;
  assert.deepEqual(
    await command({ key: "NOTE2345" }, { key: "GOOD2345" }, { key: "NONE2345" }),
    accepted(1, "Good".length),
  );
  assert.deepEqual(sent, [[{ element: "", value: "Good" }]]);
});

test("a command runs on a note restored from the trash", async () => {
  items.get("NOTE2345").deleted = true;
  assert.equal((await command({ key: "NOTE2345" }))[0], 404);
  items.get("NOTE2345").deleted = false;
  assert.deepEqual(await command({ key: "NOTE2345" }), accepted(1, "Mine".length));
  assert.deepEqual(sent, [[{ element: "", value: "Mine" }]]);
});

test("a command runs on a highlight's comment and on its quote", async () => {
  const highlight = { isAnnotation: () => true, annotationComment: "Remark", annotationText: "Words" };
  items.set("HIGH2345", { ...item("HIGH2345", "annotation"), ...highlight });
  assert.deepEqual(await command({ key: "HIGH2345" }, { key: "HIGH2345", quote: true }), accepted(2, 11));
  assert.deepEqual(sent, [
    [
      { element: "", value: "Remark" },
      { element: "", value: "Words" },
    ],
  ]);
});

test("a body that is JSON but no object is a bad request", async () => {
  for (const path of [NOTE, "/zotero/v1/annotations/MARK2345"]) {
    for (const text of ["null", "5", '"text"', "[]"]) {
      assert.deepEqual(code(await ask("PATCH", path, { text })), [400, "bad_request"], `${path} ${text}`);
    }
  }
  assert.deepEqual(code(await ask("PATCH", NOTE, { text: "{" })), [400, "bad_json"]);
});
