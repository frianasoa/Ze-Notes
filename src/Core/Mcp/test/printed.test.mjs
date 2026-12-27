// When a PDF's own page numbers are not those of its reference, and above all when nothing is said.
//   node --test src/Core/Mcp/test/printed.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../printed.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const M = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

/** A PDF of `n` pages; `foot` gives what a page has at the bottom, `label` what the reader calls it. */
const pdf = (n, foot = () => "", label = (i) => String(i + 1)) =>
  Array.from({ length: n }, (_, i) => ({
    pageIndex: i,
    label: label(i),
    text: ["Running title", "In 2019, 34 teachers were asked.", foot(i)].filter(Boolean).join("\n"),
  }));
const from = (start) => (i) => (start + i > 0 ? String(start + i) : "-");

test("the pages of a reference are read only when they are plainly a range", () => {
  assert.deepEqual(M.rangesOf("458-462"), [[458, 462]]);
  assert.deepEqual(M.rangesOf("pp. 458–62"), [[458, 462]]);
  assert.deepEqual(M.rangesOf("1098-103"), [[1098, 1103]]);
  assert.deepEqual(M.rangesOf("98-103"), [[98, 103]]);
  assert.deepEqual(M.rangesOf("12-15, 20 & 31-33"), [
    [12, 15],
    [20, 20],
    [31, 33],
  ]);
  for (const unsure of ["", "235", "235 p.", "e12345", "e123-e130", "S12-S20", "xii-xx", "103-1–103-12", "462-458"]) {
    assert.equal(M.rangesOf(unsure), null, unsure);
  }
});

test("a manuscript numbered from 1 is told, though the reader's labels only count", () => {
  assert.deepEqual(M.printedOutside("464-482", pdf(30, from(1))), [1, 30]);
  assert.deepEqual(
    M.printedOutside(
      "464-482",
      pdf(30, (i) => `- ${i + 1} -`),
    ),
    [1, 30],
  );
  // With a cover page, which has no number
  assert.deepEqual(M.printedOutside("464-482", pdf(30, from(0), from(0))), [1, 29]);
  // Its number in the header, and some pages without
  const header = pdf(10).map((p, i) => ({ ...p, text: i % 3 ? `${i + 1} RAKOTO\nText` : "A figure" }));
  assert.deepEqual(M.printedOutside("464-482", header), [1, 10]);
});

test("nothing is said when the numbers agree, even in part", () => {
  assert.equal(M.printedOutside("458-462", pdf(5, from(458), from(458))), null);
  // A cover page in front
  assert.equal(M.printedOutside("458-62", pdf(6, from(457), from(457))), null);
  // Read from the page when the reader found no label
  assert.equal(M.printedOutside("458-462", pdf(5, from(458))), null);
  // A chapter whose PDF is the whole book
  assert.equal(M.printedOutside("40-62", pdf(300, from(-11), from(-11))), null);
  // Both numbers on each page: the journal's, and the download's own
  const both = pdf(5).map((p, i) => ({ ...p, text: `${458 + i} RAKOTO\nText\n${i + 1}` }));
  assert.equal(M.printedOutside("458-462", both), null);
});

test("nothing is said when the PDF does not tell how it is numbered", () => {
  // The reader's count alone, or labels that are on no page
  assert.equal(M.printedOutside("464-482", pdf(19)), null);
  assert.equal(M.printedOutside("464-482", pdf(19, undefined, from(-1))), null);
  assert.equal(
    M.printedOutside(
      "464-482",
      pdf(19, (i) => `Page ${i + 1} of 19`),
    ),
    null,
  );
  assert.equal(
    M.printedOutside(
      "464-482",
      pdf(4, (i) => ["i", "ii", "iii", "iv"][i]),
    ),
    null,
  );
  // Notes at the bottom of a few pages
  assert.equal(
    M.printedOutside(
      "464-482",
      pdf(19, (i) => (i < 4 ? `${i + 1} Ibid.` : "")),
    ),
    null,
  );
  assert.equal(M.printedOutside("464-482", []), null);
});

test("without a page range in the reference nothing is said", () => {
  for (const pages of ["", "e12345", "235", "S12-S20", "xii-xx"]) {
    assert.equal(M.warningOf(pages, pdf(30, from(1))), "", pages);
  }
});
