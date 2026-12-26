// The passes of a PDF, and of the PDFs merged into it.
//   node --test src/Core/Reading/test/
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// Ze-Notes' database stood in for by a map; with `__failSet`, writing to it fails.
const prefs = (globalThis.__prefs = new Map());
const stub = `const wait = () => new Promise((r) => setTimeout(r, 1));
export default {
  get: async (key) => { await wait(); return globalThis.__prefs.get(key); },
  set: async (key, value) => {
    await wait();
    if (globalThis.__failSet) throw new Error("disk full");
    globalThis.__prefs.set(key, value);
  },
  remove: async (key) => { await wait(); globalThis.__prefs.delete(key); },
  search: async (word) => Object.fromEntries([...globalThis.__prefs].filter(([key]) => key.includes(word))),
};`;
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../store.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  logLevel: "silent",
  plugins: [
    {
      name: "stub-prefs",
      setup(b) {
        b.onResolve({ filter: /\/Prefs$/ }, () => ({ path: "Prefs", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: stub, loader: "js" }));
      },
    },
  ],
});
const { loadRuns, addRun, removeRun, updateRun, renamePasses } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

// A small Zotero: PDFs by library and key, each with the addresses of those it replaced.
const pdfs = new Map();
const pdf = (key, replaces = [], deleted = false) =>
  pdfs.set(`1/${key}`, { key, deleted, getRelationsByPredicate: (p) => (p === "dc:replaces" ? replaces : []) });
const uri = (key, libraryID = 1) => `http://zotero.org/${libraryID}/items/${key}`;
globalThis.Zotero = {
  Relations: { replacedItemPredicate: "dc:replaces" },
  URI: {
    getURIItemLibraryKey(address) {
      const m = /org\/(\d+)\/items\/(\w+)$/.exec(address);
      if (!m) throw new Error("Could not parse object URI");
      return { libraryID: Number(m[1]), key: m[2] };
    },
  },
  Items: { getByLibraryAndKey: (libraryID, key) => pdfs.get(`${libraryID}/${key}`) ?? false },
};

const run = (id, instruction = id) => ({
  version: 2,
  id,
  date: id,
  ai: "",
  instruction,
  columns: [],
  settings: {},
  items: [],
  missing: [],
  problems: [],
});
const keep = (key, ...runs) => prefs.set(`reading-pass/1/${key}`, JSON.stringify({ version: 2, runs }));
const ids = async (key) => (await loadRuns(1, key)).map((r) => r.id);

beforeEach(() => {
  prefs.clear();
  pdfs.clear();
  globalThis.__failSet = false;
});

test("a PDF kept in a merge shows the passes of those it replaced, oldest first", async () => {
  pdf("KEPT", [uri("GONE"), uri("ERASED")]);
  pdf("GONE", [], true);
  keep("KEPT", run("2026-02"));
  keep("GONE", run("2026-01"), run("2026-03"));
  keep("ERASED", run("2026-04"));
  assert.deepEqual(await ids("KEPT"), ["2026-01", "2026-02", "2026-03", "2026-04"]);
  // Looking changes nothing.
  assert.equal(prefs.size, 3);
});

test("a change moves them to the PDF kept, and a pass deleted does not come back", async () => {
  pdf("KEPT", [uri("GONE")]);
  pdf("GONE", [], true);
  keep("GONE", run("2026-01"), run("2026-02"));
  await removeRun(1, "KEPT", "2026-01");
  assert.deepEqual(await ids("KEPT"), ["2026-02"]);
  assert.deepEqual([...prefs.keys()], ["reading-pass/1/KEPT"]);
  await updateRun(1, "KEPT", run("2026-02", "edited"));
  assert.equal((await loadRuns(1, "KEPT"))[0].instruction, "edited");
});

test("a write that fails loses nothing", async () => {
  pdf("KEPT", [uri("GONE")]);
  pdf("GONE", [], true);
  keep("GONE", run("2026-01"));
  globalThis.__failSet = true;
  await assert.rejects(addRun(1, "KEPT", run("2026-02")), /disk full/);
  assert.deepEqual(await ids("KEPT"), ["2026-01"]);
});

test("a pass in both places is shown once, with the kept PDF's edits", async () => {
  pdf("KEPT", [uri("GONE")]);
  pdf("GONE", [], true);
  keep("GONE", run("2026-01", "old"));
  keep("KEPT", run("2026-01", "edited"));
  assert.deepEqual(
    (await loadRuns(1, "KEPT")).map((r) => r.instruction),
    ["edited"],
  );
});

test("a pass that arrives for the PDF merged away, from a batch sent before, still shows", async () => {
  pdf("KEPT", [uri("GONE")]);
  pdf("GONE", [], true);
  await addRun(1, "KEPT", run("2026-01"));
  await addRun(1, "GONE", run("2026-02"));
  assert.deepEqual(await ids("KEPT"), ["2026-01", "2026-02"]);
});

test("changes at the same moment to the PDF kept and the one merged away all stay", async () => {
  pdf("KEPT", [uri("GONE")]);
  pdf("GONE", [], true);
  await Promise.all(["1", "2", "3", "4"].map((n, i) => addRun(1, i % 2 ? "KEPT" : "GONE", run(n))));
  assert.deepEqual(await ids("KEPT"), ["1", "2", "3", "4"]);
});

test("a PDF put back from the trash, or in another library, keeps its passes to itself", async () => {
  pdf("KEPT", [uri("BACK"), uri("OTHER", 2)]);
  pdf("BACK");
  keep("BACK", run("2026-01"));
  keep("OTHER", run("2026-02"));
  assert.deepEqual(await ids("KEPT"), []);
  await addRun(1, "KEPT", run("2026-03"));
  assert.deepEqual(await ids("BACK"), ["2026-01"]);
});

test("without a merge, or with a note of it that cannot be read, a PDF has its own passes", async () => {
  keep("ALONE", run("2026-01"));
  assert.deepEqual(await ids("ALONE"), ["2026-01"]);
  pdf("ALONE", ["not an address"]);
  assert.deepEqual(await ids("ALONE"), ["2026-01"]);
});

test("columns given another name are renamed in the passes, not in the prompt that was sent", async () => {
  const found = { key: "A", quote: "q", column: "K:a", comment: "" };
  const kept = { ...run("one"), columns: ["K:a", "b"], settings: { columns: ["K:a", "b"], systemPrompt: "K:a" } };
  await addRun(1, "KEPT", {
    ...kept,
    items: [{ found, column: "K:a", comment: "", checked: true }],
    missing: [found],
    problems: [],
  });
  await renamePasses((c) => c.replace(/^K:/, "T:"));
  const [now] = await loadRuns(1, "KEPT");
  assert.deepEqual(now.columns, ["T:a", "b"]);
  assert.deepEqual(now.settings, { columns: ["T:a", "b"], systemPrompt: "K:a" });
  assert.deepEqual([now.items[0].column, now.items[0].found.column, now.missing[0].column], ["T:a", "T:a", "T:a"]);
});
