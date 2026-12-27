// The table with no paper to show: the page opens and says why. Drawn as React does it, without a window.
//   node --test src/Core/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// What the page is made of besides the table itself
const nothing = "export default () => null;";
const stubs = {
  "./Shortcuts": nothing,
  "./Loading": nothing,
  "./ContextMenu/Menu": nothing,
  "./ColumnResizer": nothing,
  "./Dialog/Dialog": nothing,
  "./SectionTabs": nothing,
  "./TableBar": nothing,
  "./PaperCount": `import React from "react"; export default ({ shown, total, notes, all }) => <i className="count">{shown + " of " + total + (notes ? " +" + notes : "") + (all ? " all" : "")}</i>;`,
  "./Chat/ChatBoundary": nothing,
  "./Chat/ChatHandle": nothing,
  "./Chat/TablePanel": nothing,
  "./Chat/ChatHooks": "export const useTableChat = () => ({});",
  "./MenuItems/AskAiMenu": "export default {};",
  "./Cell": `import React from "react"; export default ({ data }) => <td>{data?.[0]?.text}</td>;`,
  "./MenuItems": "export default { create: () => ({}) };",
  "./TableHooks": `export const useColumnDrag = () => ({});
    export const useColumnWidths = () => ({ currentColumnWidth: "200", leastWidth: 320 });
    export const useChanges = () => false;
    export const useTitlesHeight = () => {};
    export const useScrollPersistence = () => {};
    export const useTableFilter = () => ({ filter: globalThis.filter });`,
  "../Core/Actions": "export default {};",
  "../Core/Duplicates": "export default {};",
  "../Core/TableList": "export default {};",
  "../Core/TablePrefs": "export default {};",
  "../Actions/Reload": "export default {};",
  "../TablePrefs": "export default {};",
};
const { outputFiles } = await build({
  stdin: {
    contents: `import React from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import Table from "./Table";
      export const draw = (props) => renderToStaticMarkup(<Table {...props} />);`,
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
        b.onResolve({ filter: /^\.\.?\// }, ({ path, resolveDir }) =>
          stubs[path] ? { path, namespace: "stub", pluginData: resolveDir } : undefined,
        );
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path, pluginData }) => ({
          contents: stubs[path],
          loader: "tsx",
          resolveDir: pluginData,
        }));
        b.onLoad({ filter: /\.module\.css$/ }, () => ({
          contents: "export default new Proxy({}, { get: (_, name) => name });",
          loader: "js",
        }));
      },
    },
  ],
});
globalThis.Zotero = { Prefs: { get: () => undefined }, getMainWindow: () => ({}), log() {} };
const module = { exports: {} };
new Function("module", "exports", "require", outputFiles[0].text)(
  module,
  module.exports,
  createRequire(import.meta.url),
);

const row = (id, more = { NoTags: "true" }) => ({
  id: [{ type: "native-field", text: id }],
  title: [{ type: "native-field", text: `Paper ${id}` }],
  source: [{ type: "native-field", text: `Author ${id}` }],
  ...more,
});
const tagged = { Method: [{ type: "note", text: "A note" }] };

function draw(data, { filter = null, ...props } = {}) {
  globalThis.filter = filter;
  return module.exports.draw({
    data,
    sortkeys: [],
    hidekeys: [],
    rowhidekeys: [],
    hidenamespaces: [],
    grouping: null,
    collectionid: 7,
    collectionname: "Thesis",
    libraryid: "1",
    ...props,
  });
}
const said = (html) =>
  /<div class="zn-empty"[^>]*><p class="message">(.*?)<\/p>/.exec(html)?.[1].replaceAll("&quot;", '"');

const EMPTY = 'Nothing here yet: add papers to this collection, then click "Reload" above.';
const BARE =
  'No notes or highlights to show yet: to see the papers, click "Filter" above, then "Show all".';
const HIDDEN = 'All the papers here are hidden: to see them, click "Filter" above, or right-click here and choose "Show rows".';
const FILTERED = 'All the papers here are hidden: to see them, click "Filter" above.';

test("an empty collection opens and says how to start, whatever the filter", () => {
  for (const filter of ["", null, "all", "withtags"]) assert.equal(said(draw([], { filter })), EMPTY);
  assert.doesNotMatch(draw([]), /<table/);
});

test("so does one in sections or tabs, with settings kept from when it had papers", () => {
  const sections = [{ key: "A", name: "Chapter", items: new Set() }];
  for (const mode of ["sections", "tabs"]) {
    const grouping = { mode, sections, restName: "Rest", tab: "A" };
    const kept = { grouping, sortkeys: ["title"], hidekeys: ["id"], rowhidekeys: ["1"] };
    assert.equal(said(draw([], kept)), EMPTY);
  }
});

test("a library is called one", () => {
  for (const collectionid of ["library-1", "group-4"]) {
    assert.equal(said(draw([], { collectionid })), EMPTY.replace("this collection", "this library"));
  }
});

test("papers that are there are never said to be missing", () => {
  assert.equal(said(draw([row(1), row(2)])), BARE);
  assert.equal(said(draw([row(1), row(2)], { filter: "withtags" })), BARE);
  // No row is hidden: "Show rows" is not in the menu
  assert.equal(said(draw([row(1, tagged)], { filter: "withouttags" })), FILTERED);
  assert.equal(said(draw([row(1, tagged)], { filter: "withouttags", rowhidekeys: ["1"] })), HIDDEN);
  assert.equal(said(draw([row(1, tagged)], { rowhidekeys: ["1"] })), HIDDEN);
  // "Show all" would not show it
  assert.equal(said(draw([row(1)], { rowhidekeys: ["1"] })), HIDDEN);
  assert.equal(said(draw([row(1), row(2, tagged)], { rowhidekeys: ["2"] })), HIDDEN);
  // The column titles, and their menu, stay
  assert.match(draw([row(1)]), /<th /);
});

test("nothing is said when a paper is shown, or before the filter is known", () => {
  assert.equal(said(draw([row(1), row(2, tagged)])), undefined);
  assert.equal(said(draw([row(1)], { filter: "all" })), undefined);
  assert.equal(said(draw([row(1)], { filter: "" })), undefined);
});

const counted = (html) => /<i class="count">(.*?)<\/i>/.exec(html)?.[1];

test("the papers shown are counted, whatever hides the others, once the filter is known", () => {
  const data = [row(1), row(2, tagged), row(3, tagged)];
  assert.equal(counted(draw(data)), "2 of 3");
  assert.equal(counted(draw(data, { filter: "all" })), "3 of 3");
  assert.equal(counted(draw(data, { filter: "all", rowhidekeys: ["1", "2"] })), "1 of 3");
  assert.equal(counted(draw(data, { filter: "" })), undefined);
  assert.equal(counted(draw([])), undefined);
});

test("a note in the collection itself is not counted as a paper, and is told when it is hidden", () => {
  const data = [row(1, tagged), row(2), row(3, { ...tagged, itemtype: "note" }), row(4, { NoTags: "true", itemtype: "attachment" })];
  assert.equal(counted(draw(data)), "1 of 3");
  assert.equal(counted(draw(data, { filter: "all" })), "3 of 3");
  assert.equal(counted(draw(data, { filter: "all", rowhidekeys: ["3"] })), "3 of 3 +1");
  // A tag called "itemtype" puts notes in this column, after the type
  const more = [{ type: "native-field", text: "note" }, { type: "note", text: "Mine" }];
  assert.equal(counted(draw([row(1, tagged), row(2, { itemtype: more })])), "1 of 1");
});

test("the colour of a title is under its lines too: what is scrolled behind it does not show at its edges", () => {
  const titles = draw([row(1, tagged)]).match(/<th [^>]*>/g);
  assert.equal(titles.length, 4);
  for (const title of titles) assert.match(title, /background-clip:border-box/);
});

test("Zotero's columns have readable titles, which the export can put back, and a theme keeps its own", () => {
  const html = draw([row(1, { ...tagged, bookTitle: [{ type: "native-field", text: "A book" }] })]);
  assert.match(html, /<th [^>]*data-column="bookTitle".*?<span data-exported="bookTitle">Book title<\/span>/);
  assert.match(html, /<th [^>]*data-column="Method"[^>]*><div [^>]*>Method<\/div>/);
});
