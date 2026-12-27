// The links of a note in the Word file: their words are there, with or without an address.
//   node --test src/Core/Exporter/test/links.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../Html2Docx.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "docx",
      setup(b) {
        b.onResolve({ filter: /^docx$/ }, () => ({ path: "docx", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: `class Kept { constructor(options) { Object.assign(this, options); } }
            export { Kept as Paragraph, Kept as TextRun, Kept as TableCell, Kept as ImageRun };`,
        }));
      },
    },
  ],
});
const code = Buffer.from(outputFiles[0].text).toString("base64");
const { default: Html2Docx } = await import(`data:text/javascript;base64,${code}`);

const word = (textContent) => ({ nodeType: 3, textContent, childNodes: [] });
/** An element with what is in it, each knowing the next. */
function element(tagName, childNodes, attributes = {}) {
  childNodes.forEach((node, i) => (node.nextSibling = childNodes[i + 1] ?? null));
  const textContent = childNodes.map((node) => node.textContent).join("");
  const getAttribute = (name) => attributes[name] ?? null;
  return {
    nodeType: 1,
    tagName,
    localName: tagName,
    childNodes,
    textContent,
    getAttribute,
    querySelectorAll: () => [],
  };
}
const link = (text, href) => element("a", [word(text)], href ? { href } : {});
const runs = async (...nodes) =>
  (await Html2Docx.parse(element("td", [element("p", nodes)]), undefined, 100))[0].children;

test("the words of a link without an address are in the file", async () => {
  const [before, web, after] = await runs(word("See "), link("their site"), word(" for more."));
  assert.deepEqual([before.text, web.text, after.text], ["See ", "their site ", "for more. "]);
  assert.equal(web.style, undefined);
});

test("a source is written as in the note, and looks like a link", async () => {
  const all = await runs(
    word("So "),
    link("[1]", "zotero://x"),
    word(", "),
    link("[2]", "zotero://y"),
    word(" and more"),
  );
  assert.equal(all.map(({ text }) => text).join(""), "So [1], [2] and more ");
  assert.deepEqual([all[1].style, all[3].style], ["Hyperlink", "Hyperlink"]);
});
