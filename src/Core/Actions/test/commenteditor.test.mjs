// The editor of a highlight's comment saves nothing until it holds the comment, and never a text of its own.
//   node --test src/Core/Actions/test/
// React, the frame and the clock are stood in for; the editor is tried in Zotero itself.
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// The library that cleans the comment asks for modules of node.
globalThis.require = createRequire(import.meta.url);
let asked;
globalThis.Zotero = {
  logError: () => {},
  Prefs: { get: () => undefined },
  getMainWindow: () => ({ confirm: (text) => (asked.push(text), false) }),
};

// Just enough of React for one component: its states, its references, and its effects.
const hooks = { values: [], effects: [], at: 0 };
globalThis.__react = {
  useState(first) {
    const at = hooks.at++;
    if (!(at in hooks.values)) hooks.values[at] = first;
    return [hooks.values[at], (value) => void (hooks.values[at] = value)];
  },
  createContext: () => ({}),
  /** The dialog the editor is in. */
  useContext: () => dialog,
  useRef: (first) => globalThis.__react.useState({ current: first })[0],
  useEffect(effect, needs) {
    const at = hooks.at++;
    const was = hooks.values[at];
    if (was && was.needs.every((need, i) => need === needs[i])) return;
    hooks.values[at] = { needs };
    hooks.effects.push(() => {
      was?.end?.();
      hooks.values[at].end = effect();
    });
  },
};
const element = `(type, { children, ...props }) => ({ type, props, children: [children].flat().filter(Boolean) })`;
const stubs = {
  react: `export const { useState, useRef, useEffect, createContext, useContext } = globalThis.__react; export default {};`,
  "react/jsx-runtime": `export const jsx = ${element}; export const jsxs = jsx;`,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../../../Components/Dialog/AnnotationCommentEditor.tsx", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  jsx: "automatic",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^react/ }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { default: Editor } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

let dialog;
let frame;
let saved;
let save;
let tick;
let now;
const { now: realNow } = Date;

/** The editor's own page, as it is in its file: with a word of its own. */
function page(readyState = "complete") {
  const div = { innerHTML: "\n  Comments\n", focus() {} };
  const document = {
    readyState,
    getElementById: (id) => (id === "annotation-content" ? div : null),
    addEventListener: (type, act) => void (document[type] = act),
  };
  div.ownerDocument = document;
  return document;
}
/** Shows another page in the frame, and tells who listens. */
function load(document) {
  frame.contentDocument = document;
  for (const listener of frame.listeners) listener({ currentTarget: { document } });
}
/** Draws the editor, and gives its parts as they are now. */
function draw(html, more = {}) {
  hooks.at = 0;
  const [iframe, bar] = Editor({ annotationid: 1, html, save: (value) => save(value), ...more }).children;
  (iframe.props.ref ?? {}).current = frame;
  for (const effect of hooks.effects.splice(0)) effect();
  // The (i) on the parts of a comment, always there
  const isHelp = ({ children }) => children.some((child) => child.props?.text);
  const [button, cancel] = bar.children.filter(({ type }) => type === "button");
  return {
    cancel,
    disabled: Boolean(button.props.disabled),
    // As a program would: a disabled button does not stop it.
    click: () => button.props.onClick(),
    help: bar.children.find(isHelp).children.at(-1).props.text,
    told: bar.children.filter((part) => part.type !== "button" && !isHelp(part)).flatMap(({ children }) => children),
  };
}

beforeEach(() => {
  Object.assign(hooks, { values: [], effects: [], at: 0 });
  saved = [];
  save = async (value) => Boolean(saved.push(value));
  asked = [];
  dialog = { mayclose: null, closed: 0, close: () => void dialog.closed++ };
  dialog.guard = (ask) => ((dialog.mayclose = ask), () => void (dialog.mayclose = null));
  tick = () => {};
  now = 0;
  Date.now = () => now;
  const view = { setInterval: (f) => ((tick = f), 1), clearInterval: () => void (tick = () => {}) };
  frame = {
    contentDocument: { readyState: "complete", getElementById: () => null },
    ownerDocument: { defaultView: view },
    listeners: [],
    get contentWindow() {
      return { document: this.contentDocument, addEventListener: (_, f) => void this.listeners.push(f) };
    },
  };
});
afterEach(() => {
  Date.now = realNow;
});

test("nothing can be saved before the comment is in the editor", async () => {
  await draw("My comment").click();
  // The page is there, with its own word, but not the comment yet
  frame.contentDocument = page("interactive");
  tick();
  const early = draw("My comment");
  await early.click();
  assert.deepEqual([early.disabled, early.told, saved], [true, [], []]);
});

test("once loaded, a comment is saved as before: titles, markup and lines", async () => {
  const comment = "One\n\n<b>[[Title]]</b>\nTwo";
  draw(comment);
  load(page());
  tick();
  const div = frame.contentDocument.getElementById("annotation-content");
  assert.deepEqual([div.innerHTML, div.contentEditable], ["One<br/><br/><b>[[Title]]</b><br/>Two", "true"]);
  const ready = draw(comment);
  assert.equal(ready.disabled, false);
  await ready.click();
  div.innerHTML = "One<div>Two</div><div>Three</div>";
  await draw(comment).click();
  // Emptied on purpose
  div.innerHTML = "";
  await draw(comment).click();
  assert.deepEqual(saved, [comment, "OneTwo\nThree\n", ""]);
});

test("an editor that does not load is told, and saves nothing", async () => {
  draw("My comment");
  now = 9000;
  tick();
  assert.deepEqual(draw("My comment").told, []);
  now = 11000;
  tick();
  const failed = draw("My comment");
  await failed.click();
  assert.deepEqual([failed.disabled, saved], [true, []]);
  // True also when the comment holds an answer saved just before
  assert.match(failed.told[0], /^The editor could not be loaded\. The comment is as it was last saved\. /);
  // Only slow: it can be used after all
  load(page());
  tick();
  const late = draw("My comment");
  await late.click();
  assert.deepEqual([late.disabled, late.told, saved], [false, [], ["My comment"]]);
});

test("it says how to give a comment several parts", () => {
  assert.match(draw("").help, /\[\[Summary\]\]/);
});

test("a page loaded again has lost the comment: it is not saved", async () => {
  draw("My comment");
  load(page());
  tick();
  frame.contentDocument = page();
  await draw("My comment").click();
  assert.deepEqual([saved, draw("My comment").told.length], [[], 1]);
});

test("while it is saved, Save is off; what was typed is there after a failure", async () => {
  draw("My comment");
  load(page());
  tick();
  let done;
  save = () => new Promise((resolve) => (done = resolve));
  frame.contentDocument.getElementById("annotation-content").innerHTML = "Typed";
  const saving = draw("My comment").click();
  assert.equal(draw("My comment").disabled, true);
  // As NoteActions does: it has told the person, and the editor stays open
  done();
  await saving;
  assert.equal(draw("My comment").disabled, false);
  assert.equal(frame.contentDocument.getElementById("annotation-content").innerHTML, "Typed");
});

const QUESTION = "Close without saving what you typed?";
/** Opens the editor on a comment, and gives its field. */
function opened(comment) {
  Object.assign(hooks, { values: [], effects: [], at: 0 });
  draw(comment);
  load(page());
  tick();
  return frame.contentDocument.getElementById("annotation-content");
}
/** Whether the dialog may be closed, and what was asked. */
const closing = () => [dialog.mayclose(), asked.splice(0)];

test("what was typed is not dropped without a question; nothing typed, or put back as it was, asks nothing", () => {
  // Not even loaded
  draw("My comment");
  assert.deepEqual(closing(), [true, []]);
  for (const [comment, shown, changes] of [
    [
      "One\n\n<b>[[Title]]</b>\nTwo",
      "One<br/><br/><b>[[Title]]</b><br/>Two",
      ["", "One", "One<br/><br/>[[Title]]<br/>Two"],
    ],
    ["", "", ["New", "<b>New</b>"]],
  ]) {
    const div = opened(comment);
    assert.equal(div.innerHTML, shown);
    assert.deepEqual(closing(), [true, []]);
    for (const typed of changes) {
      div.innerHTML = typed;
      assert.deepEqual(closing(), [false, [QUESTION]], typed);
    }
    // As a page can leave it when what was typed is deleted
    for (const back of [shown, `${shown}<br/>`, `<div>${shown}</div>`]) {
      div.innerHTML = back;
      assert.deepEqual(closing(), [true, []], back);
    }
  }
  assert.deepEqual(saved, []);
});

test("after a save there is nothing to ask, after a failed one there is", async () => {
  const div = opened("My comment");
  div.innerHTML = "Typed";
  const saves = save;
  save = async () => false;
  await draw("My comment").click();
  assert.deepEqual([closing(), div.innerHTML], [[false, [QUESTION]], "Typed"]);
  save = saves;
  await draw("My comment").click();
  assert.deepEqual([saved, closing()], [["Typed"], [true, []]]);
  div.innerHTML = "Typed again";
  assert.deepEqual(closing(), [false, [QUESTION]]);
});

test("Cancel, and Esc in the field, close by the dialog, which asks; not the Esc of a Japanese word", () => {
  opened("My comment");
  const { cancel } = draw("My comment");
  assert.deepEqual([cancel.children, Boolean(cancel.props.disabled)], [["Cancel"], false]);
  cancel.props.onClick();
  assert.equal(dialog.closed, 1);
  const { keydown } = frame.contentDocument;
  // Zotero gives them to the table's page too, which would close the dialog, and ask, a second time.
  let kept = 0;
  const press = (key, isComposing = false) => keydown({ key, isComposing, stopPropagation: () => void kept++ });
  press("a");
  assert.equal(kept, 0);
  press("Escape", true);
  assert.deepEqual([dialog.closed, kept], [1, 1]);
  press("Escape");
  assert.deepEqual([dialog.closed, kept], [2, 2]);
});

test("closing the editor is told once to who opened it, and a notice changes nothing of what is typed", () => {
  let times = 0;
  const closed = () => void times++;
  draw("My comment");
  load(page());
  tick();
  const div = frame.contentDocument.getElementById("annotation-content");
  div.innerHTML = "Typed";
  // An answer came while it was open
  const later = draw("My comment", { closed, notice: "An answer" });
  assert.deepEqual([later.told, later.disabled, div.innerHTML, times], [["An answer"], false, "Typed", 0]);
  draw("My comment", { closed });
  assert.equal(times, 0);
  for (const effect of hooks.values) effect?.end?.();
  assert.equal(times, 1);
});
