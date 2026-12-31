// The numbers printed on a PDF's pages, against the labels Zotero's reader gives them.
//   node --test src/Core/Reading/test/labels.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../labels.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const { printedLabels } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const count = (i) => String(i + 1);
/** `n` pages; `label` is what the reader calls one, `printed` the number on it, `""` for none. */
const pdf = (n, label, printed) =>
  Array.from({ length: n }, (_, i) => {
    const number = String(printed(i));
    const header = i % 2 ? `未来共創 第 12 号(2025) ${number}` : `坂口|学校教育を通じた「共生」 ${number}`;
    return { pageIndex: i, label: label(i), text: `${number ? header : "Title"}\nIn 2019, 34 teachers were asked.\nEnd` };
  });
const labels = (pages, recorded) => printedLabels(pages, recorded).map((p) => p.label);
const run = (from, n) => Array.from({ length: n }, (_, i) => String(from + i));
/** An archive's cover sheet, then pages numbered from `start`. */
const covered = (start) => (i) => (i ? start + i - 1 : "");

test("an archive's cover sheet counted as the first page does not make every number one too high", () => {
  // Sakaguchi 2025: the PDF's own labels start at the cover.
  const pages = pdf(33, (i) => String(83 + i), covered(83));
  assert.deepEqual(labels(pages, "83-114"), ["-", ...run(83, 32)]);
});

test("a reader that only counts does not make every number one too low", () => {
  // Kurimoto 2020: the reader found no numbers.
  const pages = printedLabels(pdf(27, count, covered(3)), "3-28");
  assert.deepEqual(
    pages.map((p) => p.label),
    ["1", ...run(3, 26)],
  );
  assert.deepEqual([pages[0].isPrinted, pages[1].isPrinted], [undefined, true]);
});

test("labels that are right stay, and are known to be printed", () => {
  const pages = printedLabels(pdf(5, (i) => String(328 + i - 1), covered(328)), "328-331");
  assert.deepEqual(
    pages.slice(1).map((p) => [p.label, p.isPrinted]),
    run(328, 4).map((label) => [label, true]),
  );
});

test("pages without a number are given theirs between others, or right beside them", () => {
  const bare = new Set([1, 5, 6, 11]);
  const pages = pdf(12, count, (i) => (i && !bare.has(i) ? 49 + i : ""));
  assert.deepEqual(labels(pages, "50-60"), ["1", ...run(50, 11)]);
  // Not beyond the pages of the reference, nor far from the last number.
  assert.deepEqual(labels(pages, "50-59").at(-1), "12");
  const tail = pdf(12, count, (i) => (i < 7 ? 50 + i : ""));
  assert.deepEqual(labels(tail, "50-61").slice(6), ["56", "57", "58", "10", "11", "12"]);
});

test("the journal's numbers are taken, not the download's own", () => {
  const pages = pdf(6, count, (i) => 458 + i).map((p, i) => ({ ...p, text: `${p.text}\n${i + 1}` }));
  assert.deepEqual(labels(pages, "458-463"), run(458, 6));
  // Which is which cannot be told without the reference.
  assert.deepEqual(labels(pages, ""), run(1, 6));
});

test("the reader's labels stay when the pages do not tell, or disagree with the reference", () => {
  const same = (pages, recorded) => assert.equal(printedLabels(pages, recorded), pages);
  // No number, or on too few pages
  same(pdf(10, (i) => String(83 + i), () => ""), "83-92");
  same(pdf(10, count, (i) => (i < 4 ? 83 + i : "")), "83-92");
  // A manuscript, which is told by a warning
  same(pdf(10, count, (i) => i + 1), "464-473");
  // Without a range to go by, labels that are more than a count
  same(pdf(10, (i) => String(458 + i), (i) => i), "");
  same([], "83-92");
});

test("without a range in the reference, a reader that only counts is still put right", () => {
  assert.deepEqual(labels(pdf(10, count, covered(3)), "").slice(1), run(3, 9));
});

test("roman numbers in front of a book stay", () => {
  const roman = ["i", "ii", "iii"];
  const pages = pdf(20, (i) => roman[i] ?? String(i - 3), (i) => (i > 2 ? i - 2 : ""));
  assert.deepEqual(labels(pages, "1-17"), [...roman, ...run(1, 17)]);
});
