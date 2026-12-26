// Copies of a paper: which to keep, what differs, when a person has to look.
//   node --test src/Core/Duplicates/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../compare.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
});
const { bestToKeep, differences, missing, differentPdfs, reasons, planOf } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const copy = (id, more = {}) => ({
  id,
  key: `KEY${id}`,
  kind: "Journal Article",
  title: "T",
  source: "",
  here: false,
  collections: [],
  added: `2026-01-0${id} 00:00:00`,
  fields: { title: "T" },
  pdfs: [],
  highlights: [],
  notes: [],
  passes: 0,
  ...more,
});
const highlight = { text: "words", comment: "", columns: [] };
const pdf = (hash) => ({ name: "a.pdf", hash });

test("the copy kept is in the collection, then the most worked on, then the oldest", () => {
  assert.equal(bestToKeep([copy(1, { notes: ["a", "b"] }), copy(2, { here: true })]), 2);
  assert.equal(bestToKeep([copy(1), copy(2, { highlights: [highlight] })]), 2);
  assert.equal(bestToKeep([copy(2), copy(1)]), 1);
});

test("a detail differs only when two copies have other words in it", () => {
  const a = copy(1, { fields: { title: "On  schools", DOI: "10.1/AB", accessDate: "2020", date: "2020", url: "u" } });
  const b = copy(2, {
    fields: { title: "On schools", DOI: "https://doi.org/10.1/ab", accessDate: "2021", date: "2021" },
  });
  const c = copy(3, { fields: { date: "2020" } });
  assert.deepEqual(differences([a, b, c]), [
    {
      field: "date",
      values: [
        { value: "2020", ids: [1, 3] },
        { value: "2021", ids: [2] },
      ],
    },
  ]);
});

test("what the kept copy lacks comes from the first that has it", () => {
  const copies = [
    copy(1, { fields: { title: "T" } }),
    copy(2, { fields: { title: "Other", volume: "4" } }),
    copy(3, { fields: { volume: "5", issue: "1" } }),
  ];
  assert.deepEqual(missing(copies, 1), { volume: 2, issue: 3 });
});

test("the same PDF is one, another or one that cannot be read is not", () => {
  assert.equal(differentPdfs([copy(1, { pdfs: [pdf("a")] }), copy(2)]), false);
  assert.equal(differentPdfs([copy(1, { pdfs: [pdf("a")] }), copy(2, { pdfs: [pdf("a")] })]), false);
  assert.equal(differentPdfs([copy(1, { pdfs: [pdf("a")] }), copy(2, { pdfs: [pdf("b")] })]), true);
  assert.equal(differentPdfs([copy(1, { pdfs: [pdf(null)] }), copy(2, { pdfs: [pdf(null)] })]), true);
  assert.equal(differentPdfs([copy(1, { pdfs: [pdf("a")] }), copy(2, { pdfs: [pdf("a"), pdf("b")] })]), true);
});

test("simple: nothing differs and one copy at most was worked on", () => {
  assert.deepEqual(reasons([copy(1, { notes: ["n"] }), copy(2, { fields: { title: "T", volume: "4" } })]), []);
  assert.deepEqual(reasons([copy(1, { notes: ["n"] }), copy(2, { passes: 1 })]), ["notes or highlights on several"]);
  assert.deepEqual(
    reasons([copy(1), copy(2, { kind: "Preprint", fields: { title: "U" }, pdfs: [pdf("a")] })], (f) => f.toUpperCase()),
    ["different kinds: Journal Article, Preprint", "details differ: TITLE"],
  );
});

test("a plan takes what was chosen, and only from copies merged", () => {
  const copies = [
    copy(1, { fields: { title: "A" } }),
    copy(2, { fields: { title: "B", volume: "4" } }),
    copy(3, { fields: { title: "C", issue: "1" } }),
  ];
  assert.deepEqual(planOf(copies, 1, [2, 3], { title: 3 }), {
    keep: 1,
    others: [2, 3],
    take: { volume: 2, issue: 3, title: 3 },
  });
  assert.deepEqual(planOf(copies, 1, [2], { title: 3 }), { keep: 1, others: [2], take: { volume: 2 } });
  assert.deepEqual(planOf(copies, 1, [2], { title: 1 }), { keep: 1, others: [2], take: { volume: 2 } });
});

test("no merge without another copy, or between two kinds", () => {
  const copies = [copy(1), copy(2, { kind: "Preprint" }), copy(3)];
  assert.throws(() => planOf(copies, 1, [], {}), /at least one other/);
  assert.throws(() => planOf(copies, 1, [2, 3], {}), /same kind/);
  assert.throws(() => planOf(copies, 9, [1], {}), /copy to keep/);
  assert.deepEqual(planOf(copies, 1, [3], {}).others, [3]);
});
