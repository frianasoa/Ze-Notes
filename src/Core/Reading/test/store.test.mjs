// The passes of a PDF, and of the PDFs merged into it.
//   node --test src/Core/Reading/test/
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// Ze-Notes' database stood in for by a map; with `__failSet` or `__failGet`, writing or reading fails.
const prefs = (globalThis.__prefs = new Map());
const stub = `const wait = () => new Promise((r) => setTimeout(r, 1));
export default {
  get: async (key) => {
    await wait();
    if (globalThis.__failGet) throw new Error("database is locked");
    return globalThis.__prefs.get(key);
  },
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
const { loadRuns, addRun, addOrHold, removeRun, updateRun, renamePasses } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

// A small Zotero: PDFs by library and key, each with the addresses of those it replaced.
const pdfs = new Map();
const pdf = (key, replaces = [], deleted = false) =>
  pdfs.set(`1/${key}`, { key, deleted, getRelationsByPredicate: (p) => (p === "dc:replaces" ? replaces : []) });
const uri = (key, libraryID = 1) => `http://zotero.org/${libraryID}/items/${key}`;
let said = [];
globalThis.Zotero = {
  getMainWindow: () => ({ setTimeout: (act) => act(), alert: (text) => void said.push(text) }),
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
  globalThis.__failGet = false;
  prefs.clear();
  pdfs.clear();
  said = [];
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

test("passes that cannot be read for a moment are not written over", async () => {
  keep("KEEP", run("2026-01-01"));
  const before = prefs.get("reading-pass/1/KEEP");
  globalThis.__failGet = true;
  assert.deepEqual(await ids("KEEP"), []);
  await assert.rejects(addRun(1, "KEEP", run("2026-02-02")), /locked/);
  assert.equal(prefs.get("reading-pass/1/KEEP"), before);
});

const aside = () => [...prefs].filter(([key]) => key.startsWith("reading-pass-damaged/"));

test("damaged passes are set aside as they are before a new one is written, and it is said once", async () => {
  pdf("KEPT");
  const good = JSON.stringify({ version: 2, runs: [run("2026-01")] });
  // Cut short, not an object, of no known shape, and one pass of two damaged
  for (const [stored, left] of [
    [good.slice(0, -9), []],
    ["null", []],
    ['{"version":3}', []],
    [JSON.stringify({ version: 2, runs: [run("2026-01"), { id: 5 }] }), ["2026-01"]],
  ]) {
    prefs.clear();
    said = [];
    prefs.set("reading-pass/1/KEPT", stored);
    assert.deepEqual(await ids("KEPT"), left);
    assert.deepEqual([aside(), said], [[], []], "looking changes nothing");
    await addRun(1, "KEPT", run("2026-02"));
    await addRun(1, "KEPT", run("2026-03"));
    assert.deepEqual(await ids("KEPT"), [...left, "2026-02", "2026-03"]);
    const kept = aside();
    assert.deepEqual([kept.length, kept[0][1], said.length], [1, stored, 1]);
    assert.match(kept[0][0], /^reading-pass-damaged\/1\/KEPT\/2/);
    assert.ok(said[0].includes(kept[0][0]));
  }
});

test("those of a PDF merged into it, too; and nothing is written over when they cannot be set aside", async () => {
  pdf("KEPT", [uri("GONE")]);
  pdf("GONE", [], true);
  const stored = JSON.stringify({ version: 2, runs: [run("2026-01"), null] });
  prefs.set("reading-pass/1/GONE", stored);
  globalThis.__failSet = true;
  await assert.rejects(addRun(1, "KEPT", run("2026-02")), /disk full/);
  assert.deepEqual([...prefs], [["reading-pass/1/GONE", stored]]);
  globalThis.__failSet = false;
  await addRun(1, "KEPT", run("2026-02"));
  assert.deepEqual(await ids("KEPT"), ["2026-01", "2026-02"]);
  assert.deepEqual(
    aside().map(([, value]) => value),
    [stored],
  );
});

test("a pass that cannot be stored is held, said once, and stored with the next change", async () => {
  pdf("HELD");
  pdf("OTHER");
  keep("HELD", run("2026-01"));
  globalThis.__failSet = true;
  await addOrHold(1, "HELD", run("2026-02"));
  await addOrHold(1, "OTHER", run("2026-03"));
  assert.deepEqual([await ids("HELD"), await ids("OTHER")], [["2026-01", "2026-02"], ["2026-03"]]);
  assert.equal(said.length, 1);
  assert.match(said[0], /cannot be stored now \(disk full\)/);
  // Nor is it lost while the database cannot be read
  globalThis.__failGet = true;
  assert.deepEqual(await ids("HELD"), ["2026-02"]);
  globalThis.__failGet = false;
  // or when a change fails again
  await assert.rejects(updateRun(1, "HELD", run("2026-02", "edited")), /disk full/);
  assert.deepEqual(await ids("HELD"), ["2026-01", "2026-02"]);

  globalThis.__failSet = false;
  await updateRun(1, "HELD", run("2026-02", "edited"));
  await addRun(1, "OTHER", run("2026-04"));
  const stored = (key) => JSON.parse(prefs.get(`reading-pass/1/${key}`)).runs.map((r) => [r.id, r.instruction]);
  assert.deepEqual(stored("HELD"), [
    ["2026-01", "2026-01"],
    ["2026-02", "edited"],
  ]);
  assert.deepEqual(stored("OTHER"), [
    ["2026-03", "2026-03"],
    ["2026-04", "2026-04"],
  ]);
  // Once stored they are held no more: one deleted does not come back
  await removeRun(1, "HELD", "2026-02");
  assert.deepEqual(await ids("HELD"), ["2026-01"]);
});

test("a pass held for a PDF merged into another is stored with that one's", async () => {
  pdf("GONE", [], true);
  globalThis.__failSet = true;
  await addOrHold(1, "GONE", run("2026-01"));
  globalThis.__failSet = false;
  pdf("KEPT", [uri("GONE")]);
  assert.deepEqual(await ids("KEPT"), ["2026-01"]);
  await addRun(1, "KEPT", run("2026-02"));
  assert.deepEqual([...prefs.keys()], ["reading-pass/1/KEPT"]);
  await removeRun(1, "KEPT", "2026-01");
  assert.deepEqual(await ids("KEPT"), ["2026-02"]);
});

test("passes that can be read are not set aside", async () => {
  pdf("KEPT");
  const columns = { columns: ["Method"], settings: { columns: ["Method"] } };
  keep("KEPT", { ...run("2026-01"), ...columns });
  await addRun(1, "KEPT", { ...run("2026-02"), ...columns });
  await renamePasses((column) => `K:${column}`);
  assert.deepEqual((await loadRuns(1, "KEPT"))[1].columns, ["K:Method"]);
  assert.deepEqual([aside(), said], [[], []]);
});
