// The names of a paper's attachments: in the table, and in the menu of a cell when there are several.
//   node --test src/Core/test/filename.test.mjs
// The real FileName.ts, FileElement.tsx and CellMenu.ts; Zotero and the other entries of the menu are stood in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `import React from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import FileElement from "./FileElement";
      export { default as CellMenu } from "./MenuItems/CellMenu";
      export { default as FileName } from "../Core/FileName";
      export const draw = (item) => renderToStaticMarkup(<FileElement item={item} />);`,
    loader: "tsx",
    resolveDir: fileURLToPath(new URL("../../Components", import.meta.url)),
  },
  bundle: true,
  write: false,
  format: "cjs",
  platform: "node",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        const other = /\/(Actions|ZPrefs|CustomAI|MenuUtils|AiMenu|AskAiMenu|TranslationMenu)$|^react-icons/;
        b.onResolve({ filter: other }, () => ({ path: "other", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: `const nothing = () => {};
            module.exports = { insert: nothing, cell: nothing, insertcellprompts: nothing, menulist: async () => ({}) };`,
        }));
      },
    },
  ],
});
const module = { exports: {} };
new Function("module", "exports", "require", outputFiles[0].text)(
  module,
  module.exports,
  createRequire(import.meta.url),
);
const { CellMenu, FileName, draw } = module.exports;

let items;
globalThis.Zotero = { Items: { get: (id) => items.get(id) ?? false } };
beforeEach(() => void (items = new Map()));

/** A paper's files, as its row holds them. */
function files(...all) {
  const ids = all.map((_, i) => i + 1);
  return all.map(({ name = "", title = "", type = "application/pdf" }, i) => {
    const [id, key] = [ids[i], `FILE000${ids[i]}`];
    items.set(id, {
      id,
      attachmentFilename: name,
      getField: (field) => (field === "title" ? title : ""),
      parentItem: { getAttachments: () => ids },
    });
    return { type: "file", value: `zotero://open-pdf/library/items/${key}`, key, filetype: type, id };
  });
}
const names = (...all) => files(...all).map((file) => FileName.of(file));

/** The entries of "Attachment" in a cell's menu. */
function menu(...attachments) {
  const context = { MenuItems: { main: {}, resetkeys: [], icons: {} } };
  const target = { dataset: { zpaths: JSON.stringify(attachments) }, closest: () => null };
  CellMenu.show(context, { itemtype: "journalArticle" }, { currentTarget: target });
  return Object.values(context.MenuItems.main.showattachedfile.submenu);
}
const labels = (...attachments) => menu(...attachments).map(({ label }) => label);

test("an attachment is shown by its file's name, its link unchanged", () => {
  const [file] = files({ name: "Rakoto & Soa 2021.pdf", title: "PDF" });
  assert.match(draw(file), /<a href="zotero:\/\/open-pdf\/library\/items\/FILE0001">Rakoto &amp; Soa 2021\.pdf<\/a>/);
});

test("without a file, by its title; without a name, or when it cannot be read, by its key", () => {
  assert.deepEqual(names({ title: "Publisher's page" }, {}), ["Publisher's page", "FILE0002"]);
  assert.equal(FileName.of({ id: 99, key: "GONE2345" }), "GONE2345");
  items.set(5, {
    get attachmentFilename() {
      throw new Error("not loaded");
    },
  });
  assert.equal(FileName.of({ id: 5, key: "LATE2345" }), "LATE2345");
});

test("two files of the same name are told apart, by their titles or their keys", () => {
  const name = "article.pdf";
  assert.deepEqual(names({ name, title: "Preprint" }, { name, title: "Published" }, { name: "other.pdf" }), [
    "article.pdf (Preprint)",
    "article.pdf (Published)",
    "other.pdf",
  ]);
  assert.deepEqual(names({ name, title: "PDF" }, { name, title: "PDF" }), [
    "article.pdf (FILE0001)",
    "article.pdf (FILE0002)",
  ]);
});

test("signs that an exported page refuses are left out", () => {
  assert.deepEqual(names({ name: "a\u0001b\ud83d é日本\u{1f600}.pdf" }), ["ab é日本\u{1f600}.pdf"]);
});

test("the menu says which file when there are several, and only then", () => {
  assert.deepEqual(labels(...files({ name: "one.pdf" })), ["Open PDF"]);
  const several = files({ name: "one.pdf" }, { name: "two.pdf" }, { name: "page.html", type: "text/html" });
  assert.deepEqual(labels(...several), ["Open PDF: one.pdf", "Open PDF: two.pdf", "Open HTML: page.html"]);
  // A link to a page is not in the menu: one file is left
  assert.deepEqual(labels(...files({ name: "one.pdf" }, { title: "Link", type: "" })), ["Open PDF"]);
});

test("a long name is cut in the menu, and whole in its tooltip", () => {
  const long = `${"A very long title ".repeat(8)}2021.pdf`;
  const [entry] = menu(...files({ name: long }, { name: "two.pdf" }));
  assert.equal([...entry.label].length, "Open PDF: ".length + 60);
  assert.match(entry.label, /^Open PDF: A very long.*….*2021\.pdf$/);
  assert.equal(entry.title, `Open PDF: ${long}`);
});
