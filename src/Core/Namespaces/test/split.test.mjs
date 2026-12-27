// Tags with a namespace, and the columns they make.
//   node --test src/Core/Namespaces/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../split.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
});
const { cut, split, groupsOf, isShown, moved, isEmptyRow, prefixesIn, inNamespace, isName, renamedTag, renamedIn } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
const names = ["K", "T"];

test("a colon makes a namespace only for the names ticked", () => {
  assert.deepEqual(split("K:analysis", names), { namespace: "K", column: "analysis" });
  assert.deepEqual(split("K: analysis", names), { namespace: "K", column: "analysis" });
  assert.deepEqual(split("Method: interviews", names), { namespace: "", column: "Method: interviews" });
  assert.deepEqual(split("K:analysis", []), { namespace: "", column: "K:analysis" });
  // Another case is another name, as it is another tag in Zotero.
  assert.deepEqual(split("k:analysis", names), { namespace: "", column: "k:analysis" });
});

test("only the first colon counts, and a tag with nothing on one side is a simple tag", () => {
  assert.deepEqual(split("K:time: 10:30", names), { namespace: "K", column: "time: 10:30" });
  for (const tag of ["K:", ":analysis", ":", "K", "", " : x"]) {
    assert.equal(cut(tag), null, tag);
    assert.deepEqual(split(tag, names), { namespace: "", column: tag });
  }
});

test("columns are put side by side, each group where its first column was", () => {
  const columns = ["title", "K:a", "source", "T:x", "K:b", "Method: y"];
  assert.deepEqual(groupsOf(columns, names), [
    { namespace: "", columns: ["title", "source", "Method: y"] },
    { namespace: "K", columns: ["K:a", "K:b"] },
    { namespace: "T", columns: ["T:x"] },
  ]);
});

test("the filter never hides the paper's own details", () => {
  assert.equal(isShown("title", names, ["", "K", "T"]), true);
  assert.equal(isShown("Findings", names, [""]), false);
  assert.equal(isShown("K:a", names, [""]), true);
  assert.equal(isShown("K:a", names, ["K"]), false);
});

test("a column moves within its group, and a whole group past another", () => {
  const columns = ["title", "K:a", "K:b", "K:c", "T:x"];
  assert.deepEqual(moved(columns, "K:c", "K:a", false, names), ["title", "K:c", "K:a", "K:b", "T:x"]);
  assert.deepEqual(moved(columns, "K:a", "K:b", false, names), ["title", "K:b", "K:a", "K:c", "T:x"]);
  assert.deepEqual(moved(columns, "K:a", "K:c", false, names), ["title", "K:b", "K:a", "K:c", "T:x"]);
  assert.equal(moved(columns, "K:a", "T:x", false, names), null);
  assert.equal(moved(columns, "K:a", "K:a", false, names), null);
  assert.deepEqual(moved(columns, "T:x", "K:a", true, names), ["title", "T:x", "K:a", "K:b", "K:c"]);
  assert.deepEqual(moved(columns, "K:b", "T:x", true, names), ["title", "T:x", "K:a", "K:b", "K:c"]);
  assert.equal(moved(columns, "K:a", "K:b", true, names), null);
});

test("a paper with nothing in the namespaces shown is an empty row", () => {
  const row = { id: 1, title: "A", "K:a": [] };
  assert.equal(isEmptyRow(row, names, []), false);
  assert.equal(isEmptyRow(row, names, ["K"]), true);
  assert.equal(isEmptyRow(row, names, ["", "T"]), false);
  assert.equal(isEmptyRow({ id: 1, NoTags: "true" }, names, []), true);
});

test("the prefixes to choose from come with their columns", () => {
  assert.deepEqual(prefixesIn(["K:b", "Method: interviews", "K:a", "plain", "K: a", "x:"]), [
    // Two tags in Zotero, so two columns: the settings say it
    { name: "K", columns: ["a", "b"], twice: [["K: a", "K:a"]] },
    { name: "Method", columns: ["interviews"], twice: [] },
  ]);
});

test("a renaming changes what is before the colon of that namespace's tags, and nothing else", () => {
  assert.equal(renamedTag("K:analysis: part 2", "K", "New"), "New:analysis: part 2");
  assert.equal(renamedTag("K: spaced", "K", "New"), "New: spaced");
  for (const tag of ["Study:analysis", "K", "K:", "title"]) assert.equal(renamedTag(tag, "K", "New"), tag);
  assert.deepEqual(["New", "", "a:b", " a"].map(isName), [true, false, false, false]);
});

test("a table's settings follow, and where the two had the same column the one there stays", () => {
  const now = (key, value, merges) => JSON.parse(renamedIn(key, JSON.stringify(value), "K", "T", merges));
  assert.deepEqual(now("hide-key", ["K:a", "b", "T:a"]), ["T:a", "b"]);
  assert.deepEqual(now("column-sort-key", [{ value: "K:a", x: 1 }, "b", {}]), [{ value: "T:a", x: 1 }, "b", {}]);
  assert.deepEqual(now("table-sort-key", [{ value: "K:a", reversed: true }]), [{ value: "T:a", reversed: true }]);
  assert.deepEqual(now("column-bgcolor", { "K:a": "red", "K:b": "blue", "T:a": "green" }), {
    "T:a": "green",
    "T:b": "blue",
  });
  assert.deepEqual(now("row-hide-key", ["K:a"]), ["K:a"]);
  assert.equal(renamedIn("hide-key", "not json", "K", "T"), "not json");
  assert.equal(renamedIn("hide-key", '[ "b" ]', "K", "T"), '[ "b" ]');
});

test("a hidden namespace stays hidden under its new name, and one joined with a shown one is shown", () => {
  const now = (hidden, merges) => JSON.parse(renamedIn("namespace-hide-key", JSON.stringify(hidden), "K", "T", merges));
  assert.deepEqual(now(["", "K"], false), ["", "T"]);
  assert.deepEqual(now(["K"], true), []);
  assert.deepEqual(now(["T"], true), []);
  assert.deepEqual(now(["K", "T"], true), ["T"]);
});

test("a namespace is put before a column that has none of the person's", () => {
  const put = (column, namespace = "K") => inNamespace(column, namespace, ["K", "T"]);
  assert.deepEqual(
    ["a", "K:a", "T:a", "Method: b"].map((c) => put(c)),
    ["K:a", "K:a", "T:a", "K:Method: b"],
  );
  assert.equal(put("a", ""), "a");
  assert.equal(put("New:a", "New"), "New:a");
});
