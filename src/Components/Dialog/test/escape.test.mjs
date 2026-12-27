// With several tables open, a dialog and the find bar answer only to their own page, whichever table was opened last.
//   node --test src/Components/Dialog/test/escape.test.mjs
// React draws for real, on pages made for the tests. The same is tried in Zotero by the trial job `escape`.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { newPage } from "../../../Core/Ocr/test/page.mjs";

const pause = (ms = 20) => new Promise((r) => setTimeout(r, ms));
/** Waits for something, however slow the computer; what did not come is told by the check that follows. */
async function until(test) {
  for (const end = Date.now() + 5000; !test() && Date.now() < end; ) await pause(2);
}
/** As each table does: the engine's own page is that of the last one drawn. */
const last = (page) => void Object.assign(globalThis, { window: page, document: page.document });
last(newPage());

const { outputFiles } = await build({
  stdin: {
    contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import Dialog from "./Dialog/Dialog";
      import DialogContext from "./Dialog/DialogContext";
      export { default as FindBar } from "./FindBar";
      export const newRoot = (page) => createRoot(page.root);
      export const draw = (root, dialogs) =>
        root.render(
          dialogs.map(({ ask, ...one }, i) => (
            <Dialog key={i} buttons={[]} {...one}><p>{one.title}</p>{ask && <Guarded ask={ask} />}</Dialog>
          )),
        );
      const Guarded = ({ ask }) => {
        const dialog = React.useContext(DialogContext);
        React.useEffect(() => dialog.guard(ask), [dialog, ask]);
        return <i onClick={dialog.close} />;
      };`,
    resolveDir: fileURLToPath(new URL("../..", import.meta.url)),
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
const { FindBar, newRoot, draw } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

/** A table with its dialogs, open or not. As in Table.tsx, each drawing gives them another `onClose`. */
class Table {
  closed = [];
  constructor(...names) {
    this.page = newPage();
    this.root = newRoot(this.page);
    this.dialogs = names.map((title) => ({ title, isOpen: false }));
    last(this.page);
  }
  async draw() {
    const close = (one) => () => {
      this.closed.push(one.title);
      one.isOpen = false;
      void this.draw();
    };
    draw(
      this.root,
      this.dialogs.map((one) => ({ ...one, onClose: close(one) })),
    );
    await pause();
  }
  async open(...titles) {
    for (const one of this.dialogs) if (titles.includes(one.title)) one.isOpen = true;
    await this.draw();
    await until(() => titles.every((title) => this.shown.includes(title)));
    // Time for it to listen
    await pause();
  }
  async escape() {
    this.page.presses("Escape");
    await pause();
  }
  get shown() {
    return this.page.root.all("h3").map((e) => e.textContent);
  }
  get overlay() {
    return this.page.root.all("div")[0];
  }
  get box() {
    return this.overlay.all("div")[0];
  }
}

let first;
let second;
beforeEach(async () => {
  first = new Table("Comment", "Texts");
  await first.draw();
  second = new Table("Comment", "Texts");
  await second.draw();
});

test("Escape closes the dialog of its own table, once, and leaves the other's", async () => {
  await first.open("Comment");
  await second.open("Comment");
  await second.escape();
  assert.deepEqual([first.shown, second.shown], [["Comment"], []]);
  await second.open("Comment");
  await first.escape();
  assert.deepEqual([first.shown, second.shown], [[], ["Comment"]]);
  assert.deepEqual([first.closed, second.closed], [["Comment"], ["Comment"]]);
});

test("a dialog open before another table was opened, then drawn again, still belongs to its own", async () => {
  await first.open("Comment");
  const third = new Table("Comment");
  await third.draw();
  await first.draw();
  await third.escape();
  assert.deepEqual(first.shown, ["Comment"]);
  await first.escape();
  assert.deepEqual([first.shown, first.closed], [[], ["Comment"]]);
});

test("a dialog that is not open does not listen", async () => {
  const heard = () => second.page.document.listeners.filter(([type]) => /^(key|mouse)/.test(type)).length;
  await second.escape();
  assert.deepEqual([heard(), second.closed], [0, []]);
  await second.open("Comment");
  assert.ok(heard() > 0);
  await second.escape();
  await second.escape();
  assert.deepEqual([heard(), second.closed], [0, ["Comment"]]);
});

test("of two dialogs open in a table, Escape closes both; other keys close none", async () => {
  await second.open("Comment", "Texts");
  second.page.presses("Enter");
  await pause();
  assert.deepEqual(second.shown, ["Comment", "Texts"]);
  await second.escape();
  assert.deepEqual([second.shown, second.closed], [[], ["Comment", "Texts"]]);
});

test("× and a click outside close once, a click inside does not", async () => {
  for (const target of [() => first.page.root.all("button")[0], () => first.overlay]) {
    first.closed = [];
    await first.open("Comment");
    first.page.does("click", first.page.root.all("p")[0]);
    await pause();
    assert.deepEqual([first.shown, first.closed], [["Comment"], []]);
    first.page.does("click", target());
    await pause();
    assert.deepEqual([first.shown, first.closed], [[], ["Comment"]]);
  }
});

test("contents that can be lost are asked first, whichever way the dialog is closed, and only once", async () => {
  const [one] = first.dialogs;
  let asked = 0;
  let answer = false;
  one.ask = () => (asked++, answer);
  const click = (target) => () => first.page.does("click", target());
  const ways = {
    Escape: () => first.page.presses("Escape"),
    "×": click(() => first.page.root.all("button")[0]),
    outside: click(() => first.overlay),
    "by its contents": click(() => first.page.root.all("i")[0]),
  };
  for (const [way, close] of Object.entries(ways)) {
    first.closed = [];
    [asked, answer] = [0, false];
    await first.open("Comment");
    close();
    await pause();
    assert.deepEqual([asked, first.shown, first.closed], [1, ["Comment"], []], way);
    answer = true;
    close();
    await pause();
    assert.deepEqual([asked, first.shown, first.closed], [2, [], ["Comment"]], way);
  }
  // Other contents in the same dialog are closed without a question
  delete one.ask;
  await first.open("Comment");
  await first.escape();
  assert.deepEqual([asked, first.shown], [2, []]);
});

test("a dialog is centred in its own page, and moved and resized by the mouse there", async () => {
  Object.assign(first.page, { innerWidth: 1600, innerHeight: 1200 });
  await first.open("Comment");
  const place = () => ["left", "top", "width", "height"].map((name) => first.box.style[name]);
  assert.deepEqual(place(), ["500px", "400px", "600px", "400px"]);

  const move = async (page, clientX, clientY) => {
    page.hears("mousemove", { clientX, clientY });
    await pause();
  };
  first.page.does("mousedown", first.box.all("div")[0], { clientX: 510, clientY: 410 });
  await pause();
  await move(second.page, 0, 0);
  assert.deepEqual(place().slice(0, 2), ["500px", "400px"]);
  await move(first.page, 530, 440);
  assert.deepEqual(place().slice(0, 2), ["520px", "430px"]);
  first.page.hears("mouseup");
  await pause();
  await move(first.page, 900, 900);
  assert.deepEqual(place().slice(0, 2), ["520px", "430px"]);

  first.page.does("mousedown", first.box.childNodes.at(-1));
  await pause();
  await move(first.page, 1220, 930);
  assert.deepEqual(place().slice(2), ["700px", "500px"]);
});

test("the find bars of two tables opened at the same time each answer to their own page", async () => {
  const pages = [newPage(), newPage()];
  const shown = () => pages.map((page) => page.root.all("input").length);
  // The second is begun before the first is drawn.
  for (const page of pages) FindBar.init(page, page.root);
  await pause(100);
  const find = { ctrlKey: true, key: "f", preventDefault() {} };
  pages[0].hears("keydown", find);
  await pause();
  assert.deepEqual(shown(), [1, 0]);
  pages[1].hears("keydown", find);
  await pause();
  assert.deepEqual(shown(), [1, 1]);
  pages[1].presses("Escape");
  await pause();
  assert.deepEqual(shown(), [1, 0]);
  pages[1].hears("keydown", find);
  await pause();
  // Clicked outside the bar
  pages[0].hears("click", { target: pages[0].document.body });
  await pause();
  assert.deepEqual(shown(), [0, 1]);
});
