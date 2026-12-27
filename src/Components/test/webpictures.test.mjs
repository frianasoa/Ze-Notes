// The pictures of a note that are on the web: drawn at once, or when clicked, as the settings say.
//   node --test "src/Components/test/*.test.mjs"
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { newPage } from "../../Core/Ocr/test/page.mjs";

const pause = (ms = 2) => new Promise((r) => setTimeout(r, ms));
let setting;
/** Each text given to a page to draw. */
const drawn = [];
globalThis.stand = { setting: () => setting };
globalThis.Zotero = { Items: { getByLibraryAndKey: () => null } };
// What was read is given back as it is.
globalThis.DOMParser = class {
  parseFromString = (text) => {
    drawn.push(text);
    return { querySelectorAll: () => [], querySelector: () => ({ innerHTML: text }) };
  };
};
Object.assign(globalThis, { window: newPage() });
window.root.constructor.prototype.querySelectorAll = () => [];
window.MutationObserver = class {
  observe() {}
  disconnect() {}
};
globalThis.document = window.document;

const stubs = {
  context: `import { createContext } from "react"; export default createContext(null); export const useTableWindow = () => window;`,
  prefs: "export default { get: (key) => (key === 'web-pictures' ? stand.setting() : undefined) };",
  utils: "export default { removeHiddenText: (e) => e, splithtmlcomment: (Part) => ({ Part }) };",
  other: "export default { data: {}, show() {} };",
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import NoteElement from "./NoteElement";
      export { default as WebPictures } from "../Core/WebPictures";
      export const draw = (container, text) => createRoot(container).render(<NoteElement item={{ noteid: 5, text }} />);`,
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
        stub(/\/ZPrefs$/, "prefs");
        stub(/\/Core\/Utils$/, "utils");
        stub(/\/MenuItems\/|^\.\/MenuItems/, "other");
        const resolveDir = fileURLToPath(new URL("..", import.meta.url));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path], resolveDir }));
      },
    },
  ],
});
const { WebPictures, draw } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const WEB = '<img src="https://site.example/a.png?x=1&amp;y=2" alt="A" />';
beforeEach(() => {
  setting = "show";
  drawn.length = 0;
});

test("a link stands for a picture from the web, and nothing of it is asked for", () => {
  for (const picture of [
    WEB,
    '<img alt="A" src="//site.example/a.png" />',
    '<img src="data:image/png;base64,AA" srcset="small.png 1x, https://site.example/b.png 2x" />',
  ]) {
    const held = WebPictures.hold(`<p>Before ${picture} after</p>`);
    assert.doesNotMatch(held, /<img|srcset|\ssrc=/);
    assert.match(
      held,
      /^<p>Before <a class="web-picture" href="[^"]*site\.example\/[^"]*"[^>]*>\[Picture on site\.example\]<\/a> after<\/p>$/,
    );
  }
  assert.match(WebPictures.hold(WEB), /href="https:\/\/site\.example\/a\.png\?x=1&amp;y=2"/);
});

test("the pictures that are in Zotero stay, without their address on the web", () => {
  const own = '<img data-attachment-key="ABCD2345" width="10" />';
  const inside = '<img src="data:image/png;base64,AA==" />';
  assert.equal(WebPictures.hold(`${own}${inside}`), `${own}${inside}`);
  const both = '<img data-attachment-key="ABCD2345" src="https://site.example/a.png" width="10" />';
  assert.equal(WebPictures.hold(both), own);
});

test("they are drawn at once unless the settings say to wait", async () => {
  draw(newPage().root, WEB);
  for (const end = Date.now() + 5000; !drawn.length && Date.now() < end; ) await pause();
  assert.match(drawn[0], /<img src="https:/);
});

test("when they wait, a click on one draws them, and opens no page", async () => {
  setting = "click";
  const page = newPage();
  draw(page.root, WEB);
  for (const end = Date.now() + 5000; !drawn.length && Date.now() < end; ) await pause();
  assert.ok(drawn.length && drawn.every((text) => !text.includes("<img")));

  const container = page.root.all("div").find((div) => /note-container/.test(div.attributes.class));
  // The link is in the text given as HTML, which these pages do not read: it is the container that is clicked
  container.closest = (selector) => (selector === ".web-picture" ? container : null);
  let prevented = false;
  page.does("click", container, { preventDefault: () => (prevented = true) });
  for (const end = Date.now() + 5000; !/<img/.test(drawn.at(-1)) && Date.now() < end; ) await pause();
  assert.match(drawn.at(-1), /<img src="https:/);
  assert.ok(prevented);
});
