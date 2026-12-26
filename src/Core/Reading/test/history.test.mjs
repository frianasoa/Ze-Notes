// The settings used before, per selection and anywhere.
//   node --test src/Core/Reading/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// Ze-Notes' database stood in for by a map, shared with the test through `globalThis`.
globalThis.__prefs = new Map();
const stub = `export default {
  get: async (key, fallback) => (globalThis.__prefs.has(key) ? globalThis.__prefs.get(key) : fallback),
  set: async (key, value) => void globalThis.__prefs.set(key, value),
  search: async (word) => Object.fromEntries([...globalThis.__prefs].filter(([key]) => key.includes(word))),
};`;
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../history.ts", import.meta.url))],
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
const { recordUse, historyOf, globalHistory, forget, renameHistory } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const settings = (instruction, extra = {}) => ({
  aiId: "claude",
  ai: "Claude (claude-opus-5-5)",
  columns: ["Method", "Gap"],
  instruction,
  comment: { language: "English", paraphrase: false, translation: false },
  ...extra,
});

test("several collections together keep the settings for each collection too", async () => {
  globalThis.__prefs.clear();
  await recordUse(["collections:1/A,1/B", "collections:1/A", "collections:1/B"], "A, B", settings("gaps"));
  for (const scope of ["collections:1/A,1/B", "collections:1/A", "collections:1/B"]) {
    const [entry] = await historyOf(scope);
    assert.equal(entry.instruction, "gaps", scope);
    assert.equal(entry.where, "A, B");
  }
  assert.equal((await historyOf("collections:1/C")).length, 0);
  assert.equal((await globalHistory()).length, 1);
});

test("the same settings used again move to the top instead of being listed twice", async () => {
  globalThis.__prefs.clear();
  await recordUse(["s"], "here", settings("gaps"));
  await recordUse(["s"], "here", settings("methods"));
  await recordUse(["s"], "here", settings("gaps"));
  assert.deepEqual(
    (await historyOf("s")).map((e) => e.instruction),
    ["gaps", "methods"],
  );
});

test("Claude's settings make a different entry", async () => {
  globalThis.__prefs.clear();
  await recordUse(["s"], "here", settings("gaps"));
  await recordUse(["s"], "here", settings("gaps", { thinking: "deep" }));
  await recordUse(["s"], "here", settings("gaps", { thinking: "deep", batchApi: true, batchSend: "together" }));
  assert.equal((await historyOf("s")).length, 3);
});

test("forgetting an entry here leaves it in the list of anywhere", async () => {
  globalThis.__prefs.clear();
  await recordUse(["s"], "here", settings("gaps"));
  await forget("s", settings("gaps"));
  assert.equal((await historyOf("s")).length, 0);
  assert.equal((await globalHistory()).length, 1);
});

test("two windows recording at once both count", async () => {
  globalThis.__prefs.clear();
  await Promise.all([recordUse(["s"], "one", settings("a")), recordUse(["s"], "two", settings("b"))]);
  assert.equal((await historyOf("s")).length, 2);
});

test("columns given another name are renamed in every list, and settings then alike are listed once", async () => {
  await recordUse(["pdf:1/RENAMED"], "A", settings("Same", { columns: ["K:a"] }));
  await recordUse(["pdf:1/RENAMED"], "B", settings("Same", { columns: ["T:a"] }));
  await renameHistory((c) => c.replace(/^K:/, "T:"));
  const list = await historyOf("pdf:1/RENAMED");
  assert.deepEqual(list.map((e) => [e.where, e.columns]), [["B", ["T:a"]]]);
  assert.ok((await globalHistory()).every((e) => !e.columns.includes("K:a")));
});
