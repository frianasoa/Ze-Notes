// Reading a PDF's pages: the printed page numbers, which the reader works out after it has loaded.
//   node --test src/Core/Reading/test/text.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../text.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  write: false,
});
const { readPages } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

/** A reader showing a PDF of two pages; `labels` is what it calls them so far. */
function readerWith(labels) {
  const page = { getTextContent: async () => ({ items: [] }), view: [0, 0, 595, 842] };
  const pdfDocument = { numPages: 2, getPage: async () => page };
  const view = { _iframeWindow: { PDFViewerApplication: { pdfDocument } }, _pageLabels: labels };
  return { view, reader: { _internalReader: { _primaryView: view } } };
}

const labelsOf = async (reader) => (await readPages(reader)).map((p) => p.label);

test("page labels that come after the PDF has loaded are waited for", async () => {
  globalThis.Zotero = { Promise: { delay: () => new Promise(() => {}) } };
  const { view, reader } = readerWith([]);
  view._pageLabelsPromise = new Promise((resolve) => {
    setTimeout(() => {
      view._pageLabels = ["458", "459"];
      resolve();
    }, 20);
  });
  assert.deepEqual(await labelsOf(reader), ["458", "459"]);
});

test("labels that never come leave the pages their numbers", async () => {
  globalThis.Zotero = { Promise: { delay: async () => {} } };
  const { view, reader } = readerWith([]);
  view._pageLabelsPromise = new Promise(() => {});
  assert.deepEqual(await labelsOf(reader), ["1", "2"]);
});

test("a reader without that signal is read as before", async () => {
  assert.deepEqual(await labelsOf(readerWith(["iv", "v"]).reader), ["iv", "v"]);
});
