// A dialog is as high as its contents need, up to the table's window, until the person gives it a size.
//   node --test src/Components/Dialog/test/size.test.mjs
// React draws for real, on a page made for the tests, where the heights are given. Real ones are measured in Zotero by the
// trial job `dialogs`.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { newPage } from "../../../Core/Ocr/test/page.mjs";

const pause = (ms = 20) => new Promise((r) => setTimeout(r, ms));
// The engine's own page is that of the last table opened: never the one measured here.
const other = Object.assign(newPage(), { innerWidth: 100, innerHeight: 100 });
Object.assign(globalThis, { window: other, document: other.document });

const { outputFiles } = await build({
  stdin: {
    contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import Dialog from "./Dialog";
      export const newRoot = (page) => createRoot(page.root);
      export const draw = (root, isOpen, children) =>
        root.render(<Dialog title="Columns" isOpen={isOpen} onClose={() => {}} buttons={[]}>{children}</Dialog>);
      export const areas = <><textarea defaultValue="Read" /><textarea defaultValue="Too" /></>;`,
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
        b.onResolve({ filter: /\.module\.css$/ }, ({ path }) => ({ path, namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export default {};" }));
      },
    },
  ],
});
const { newRoot, draw, areas } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

let page;
let root;
/** What the contents need. */
let needed;
let measured;
let watched;
const box = () => page.root.all("div")[1];
const place = () => ["left", "top", "width", "height"].map((name) => parseFloat(box().style[name]));

beforeEach(async () => {
  needed = 100;
  measured = 0;
  watched = new Set();
  page = Object.assign(newPage(), {
    innerWidth: 1000,
    innerHeight: 800,
    getComputedStyle: ({ style }) => {
      measured++;
      return { height: style.height === "auto" ? `${needed}px` : style.height };
    },
    MutationObserver: class {
      constructor(act) {
        this.act = act;
      }
      observe() {
        watched.add(this.act);
      }
      disconnect() {
        watched.delete(this.act);
      }
    },
  });
  root = newRoot(page);
  await show(false);
});
async function show(isOpen, children = "") {
  draw(root, isOpen, children);
  await pause();
}
/** The contents change, and need this height. */
async function change(height) {
  needed = height;
  for (const act of watched) act();
  await pause();
}
async function mouse(type, clientX, clientY) {
  page.hears(type, { clientX, clientY });
  await pause();
}

test("it opens as high as its contents need, in the middle, and never less high than 400", async () => {
  for (const [height, wanted] of [
    [100, 400],
    [400, 400],
    [555.2, 556],
    [5000, 760],
  ]) {
    needed = height;
    await show(true);
    assert.deepEqual(place(), [200, (800 - wanted) / 2, 600, wanted]);
    await show(false);
  }
  // A window too small for it: as before
  page.innerHeight = 300;
  await show(true);
  assert.equal(place()[3], 400);
});

test("it grows when its contents do, up to the window, and does not jump back when they need less", async () => {
  await show(true);
  const heights = [];
  for (const height of [500, 450, 600, 100, 2000]) {
    await change(height);
    heights.push(place()[3]);
  }
  assert.deepEqual(heights, [500, 500, 600, 600, 760]);
  // Opened again: from the start
  await show(false);
  needed = 100;
  await show(true);
  assert.deepEqual(place(), [200, 200, 600, 400]);
});

test("measuring it does not make it measured again", async () => {
  needed = 500;
  await show(true);
  const once = measured;
  await pause(60);
  assert.deepEqual([once, measured, watched.size], [1, 1, 1]);
  await change(600);
  await pause(60);
  assert.equal(measured, 2);
  await show(false);
  assert.equal(watched.size, 0);
});

test("the table's window made smaller, it stays inside", async () => {
  needed = 700;
  await show(true);
  assert.equal(place()[3], 700);
  page.innerHeight = 600;
  for (const [type, act] of page.heard) if (type === "resize") act();
  await pause();
  assert.deepEqual(place(), [200, 20, 600, 560]);
});

test("it goes back to the middle when the window is resized, though its height stays", async () => {
  await show(true);
  const [left, top, width, height] = place();
  page.innerHeight -= 100;
  for (const [type, act] of page.heard) if (type === "resize") act();
  await pause();
  assert.deepEqual(place(), [left, top - 50, width, height]);
});

test("a size given by the person is not changed, nor its place, whatever comes in it", async () => {
  await show(true);
  page.does("mousedown", box().childNodes.at(-1));
  await pause();
  await mouse("mousemove", 850, 520);
  assert.deepEqual(place(), [200, 200, 650, 320]);
  await change(700);
  await mouse("mousemove", 860, 530);
  await mouse("mouseup");
  await change(900);
  assert.deepEqual(place(), [200, 200, 660, 330]);
  // Nor in the next dialog of this table, as before; that one is in the middle
  await show(false);
  await show(true);
  assert.deepEqual(place(), [170, 235, 660, 330]);
});

test("moved by the person, it grows where it is, down to the end of the window", async () => {
  await show(true);
  const title = box().all("div")[0];
  page.does("mousedown", title, { clientX: 210, clientY: 210 });
  await pause();
  await mouse("mousemove", 260, 310);
  await mouse("mouseup");
  assert.deepEqual(place(), [250, 300, 600, 400]);
  box().getBoundingClientRect = () => ({ top: 300 });
  await change(450);
  assert.deepEqual(place(), [250, 300, 600, 450]);
  await change(1000);
  assert.deepEqual(place(), [250, 300, 600, 480]);
});

test("a text longer than its field makes it higher, for all the fields alike, and what was scrolled stays so", async () => {
  await show(true, areas);
  const [field, short] = box().all("textarea");
  const body = field.parentNode;
  Object.assign(field, { scrollHeight: 350, clientHeight: 50, offsetHeight: 52, parentElement: body });
  Object.assign(short, { scrollHeight: 50, clientHeight: 50, offsetHeight: 52, parentElement: body });
  // Without a height nothing is scrolled: a browser then forgets where it was
  Object.assign(body, { clientHeight: 80, scrollTop: 30 });
  const { getComputedStyle } = page;
  page.getComputedStyle = (e) => {
    body.scrollTop = 0;
    return getComputedStyle(e);
  };
  await change(200);
  assert.deepEqual([place()[3], body.scrollTop], [200 + 2 * (352 - 80), 30]);
});
