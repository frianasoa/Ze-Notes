// What a prompt sends of the table: the notes and comments, unless some were left out in "AI data settings", and
// only the papers on the screen.
//   node --test "src/Core/Exporter/test/*.test.mjs"
// A small page stands in for the table's. The same is tried in Zotero by the trial job `ai-sent`.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { parseDocument } from "htmlparser2";
import { build } from "esbuild";

let stored;
globalThis.__prefs = { get: async (key, missing) => stored[key] ?? missing };
const stubs = {
  "../Prefs": "export default globalThis.__prefs;",
  "../Ai/errors": "export const messageOf = () => ''; export const reasonOf = () => '';",
  "../Ai/answer": "export const notehtml = (text) => text; export const textOf = String;",
};
const { outputFiles } = await build({
  stdin: {
    contents: `export { default as PromptFormat } from "./PromptFormat"; export { default as AiPrompt } from "../Actions/AiPrompt";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^\.\.?\/(Prefs|Reload|Ai\/.*)$|^\.\.\/Prefs$/ }, ({ path }) => ({
          path,
          namespace: "stub",
        }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
          contents: stubs[path] ?? "export default {};",
        }));
      },
    },
  ],
});
const { PromptFormat, AiPrompt } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

/** An element with as much of a page's as prompts use. */
class El {
  constructor(name, attributes = {}, children = []) {
    Object.assign(this, { name, attributes, children: [] });
    for (const child of children) this.appendChild(child);
  }
  static from({ type, data, name, attribs, children }) {
    return type === "text" ? { data, parent: null } : new El(name, attribs, children.map(El.from));
  }
  appendChild(child) {
    child.parent = this;
    this.children.push(child);
  }
  remove() {
    this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = null;
  }
  cloneNode() {
    const copy = (child) => (child instanceof El ? child.cloneNode() : { ...child });
    return new El(this.name, { ...this.attributes }, this.children.map(copy));
  }
  get tagName() {
    return this.name.toUpperCase();
  }
  get className() {
    return this.attributes.class ?? "";
  }
  get dataset() {
    const data = Object.entries(this.attributes).filter(([name]) => name.startsWith("data-"));
    return Object.fromEntries(data.map(([name, value]) => [name.slice(5), value]));
  }
  get style() {
    return { display: /display: (\w+)/.exec(this.attributes.style ?? "")?.[1] ?? "" };
  }
  get innerText() {
    return this.children.map((child) => child.innerText ?? child.data).join("");
  }
  get cells() {
    return this.children.filter(({ name }) => name === "td" || name === "th");
  }
  get cellIndex() {
    return this.parent.cells.indexOf(this);
  }
  /** A tag, a class or an attribute, then what it is not. */
  matches(selector) {
    const [, wanted, not] = /^([^:]*)(.*)$/.exec(selector);
    const is = (one) => {
      if (one.startsWith(".")) return this.className.split(" ").includes(one.slice(1));
      return one.startsWith("[") ? one.slice(1, -1) in this.attributes : this.name === one;
    };
    return is(wanted) && [...not.matchAll(/:not\(([^)]*)\)/g)].every(([, one]) => !is(one));
  }
  querySelectorAll(selector) {
    const elements = this.children.filter((child) => child instanceof El);
    return elements.flatMap((one) => [...(one.matches(selector) ? [one] : []), ...one.querySelectorAll(selector)]);
  }
  closest(selector) {
    return this.matches(selector) ? this : (this.parent?.closest?.(selector) ?? null);
  }
}
globalThis.document = { createElement: (name) => new El(name) };

const part = (title, text) =>
  `<fieldset><legend class="annotation-part">${title}</legend><div class="zcontent" data-legend="${title}">${text}</div></fieldset>`;
const quote = (text) =>
  `<div class="zcontent" data-legend="Direct quote"><span class="annotation-quote">${text}</span></div>`;
const row = (name, attributes = "", more = "") =>
  `<tr ${attributes}><td data-column="title"><div class="zcontent" data-legend="Field value">${name}</div></td>
  <td data-column="Method">${part("Main comment", `Comment on ${name}`)}${part("Gap", `Gap of ${name}`)}${more}${quote(`Quote of ${name}`)}</td></tr>`;
const page = (...rows) =>
  El.from(
    parseDocument(
      `<table><tr><th data-column="title">title</th><th data-column="Method">Method</th></tr>
      ${rows.join("")}</table>`.replace(/>\s+</g, "><"),
    ).children[0],
  );

const KEY = "data-settings-fields/7";
/** The words sent by the menu's entry for `target`, right-clicked in the first cell "Method". */
async function sent(target, table) {
  const cell = table.querySelectorAll("td")[1];
  const celldata = { target: cell, collectionid: "7" };
  return JSON.stringify(await PromptFormat.data(AiPrompt.resolvetarget(target, celldata), "7"));
}
const has = (text, ...words) => words.map((word) => text.includes(word));

beforeEach(() => {
  stored = {};
});

test("notes and comments are sent until some are chosen, whatever was opened or is damaged", async () => {
  const opened = '{"Default":"","Tags and parts":""}';
  for (const settings of [undefined, opened, '{"displayauthor":"false"}', "{damaged", "null", "[]", "3"]) {
    stored = settings === undefined ? {} : { [KEY]: settings };
    for (const target of ["cell", "row", "column", "table"]) {
      const text = await sent(target, page(row("One")));
      assert.deepEqual(has(text, "Comment on One", "Gap of One", "Quote of One"), [true, true, true], `${settings}`);
    }
  }
});

test("a choice stored is followed as before", async () => {
  stored = { [KEY]: '{"display-data-Gap":"true","displayquote":"false"}' };
  assert.deepEqual(has(await sent("cell", page(row("One"))), "Comment on", "Gap of", "Quote of"), [false, true, false]);
  stored = { [KEY]: '{"display-data-Gap":"false","display-data-Main comment":"true"}' };
  assert.deepEqual(has(await sent("cell", page(row("One"))), "Comment on", "Gap of", "Quote of"), [true, false, true]);
});

test("a part without a title, which cannot be ticked, is sent", async () => {
  stored = { [KEY]: '{"display-data-Gap":"true"}' };
  const table = page(row("One", "", part("", "Untitled words")));
  assert.deepEqual(has(await sent("table", table), "Untitled words", "Comment on"), [true, false]);
});

test("papers not on the screen are not sent with the table or a column", async () => {
  const table = () =>
    page(
      row("One", 'style="height: 1px"'),
      row("Hidden", 'style="height: 1px; display: none"'),
      row("Two"),
      row("One again", 'data-repeated="true"'),
    );
  for (const target of ["table", "column"]) {
    const text = await sent(target, table());
    assert.deepEqual(has(text, "of One", "of Two", "of Hidden", "again"), [true, true, false, false], target);
  }
  const text = await sent("row", table());
  assert.deepEqual(has(text, "of One", "of Two"), [true, false]);
});
