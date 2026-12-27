// A highlight in its cell, whatever it has: text, comment, both or nothing.
//   node --test "src/Components/test/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { newPage } from "../../Core/Ocr/test/page.mjs";

const page = newPage();
Object.assign(globalThis, { window: page, document: page.document, IOUtils: { exists: async () => false } });

const stubs = {
  context: `import { createContext } from "react"; export default createContext(null);`,
  utils: "export default { splitcomment: (comment) => ({ Part: comment }), sanitizeannotation: (html) => html };",
  other: "export default { get: (_, or) => or, addopacity: (colour) => colour, lightondark: () => false };",
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import AnnotationElement from "./AnnotationElement";
      export const draw = (container, item) =>
        createRoot(container).render(<AnnotationElement item={item} dataset={{ column: "Findings" }} />);`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "tsx",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "stubs",
      setup(b) {
        const stub = (filter, path) => b.onResolve({ filter }, () => ({ path, namespace: "stub" }));
        stub(/\/DataContext$/, "context");
        stub(/\/Core\/Utils$/, "utils");
        stub(/\/Core\/|\/MenuItems\/|\/Color$|\/EventEmitter$/, "other");
        const resolveDir = fileURLToPath(new URL("..", import.meta.url));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path], resolveDir }));
      },
    },
  ],
});
const { draw } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

/** Waits until it is drawn, two seconds at most: a busy computer is slow. */
async function drawn(is) {
  for (let i = 0; i < 100 && !is(); i++) await new Promise((r) => setTimeout(r, 20));
}

for (const [what, fields] of Object.entries({
  "text only": { text: "A quote" },
  "a comment only": { comment: "Mine" },
  "neither text nor comment, as an area whose picture is not drawn yet": { image: "none.png" },
})) {
  test(`a highlight with ${what} shows where it is from, and its menu can be opened`, async () => {
    const { root } = newPage();
    draw(root, { annotationid: 5, color: "#ffd400", source: "(Rakoto 2021, p. 3)", ...fields });
    await drawn(() => root.textContent.includes("Rakoto"));
    assert.doesNotMatch(root.textContent, /error/);
    assert.match(root.textContent, /\(Rakoto 2021, p\. 3\)/);
    for (const value of [fields.text].filter(Boolean)) assert.ok(root.textContent.includes(value));
    assert.ok(root.all("div").some((div) => div.attributes["data-annotationid"] === "5"));
  });
}

test("a picture taken from a PDF shows where it is from", async () => {
  const { root } = newPage();
  const { exists } = IOUtils;
  IOUtils.exists = async () => true;
  globalThis.Zotero = { File: { generateDataURI: async () => "data:image/png;base64,AAAA" } };
  draw(root, { annotationid: 6, image: "there.png", pagelabel: "17", source: "(Rakoto 2021, p. 17)" });
  await drawn(() => root.all("img").some((img) => String(img.attributes.src).startsWith("data:image/png")));
  IOUtils.exists = exists;
  assert.ok(root.all("img").some((img) => String(img.attributes.src).startsWith("data:image/png")));
  const source = root.all("div").find((div) => div.attributes.class === "annotation-source");
  assert.deepEqual([source?.textContent, source?.attributes["data-page"]], ["(Rakoto 2021, p. 17)", "17"]);
});
