// The MCP server's messages, its tools, and what they may reach.
//   node --test src/Core/Mcp/test/mcp.test.mjs
// Compiled here with esbuild, as the reading pass's tests are. Zotero is stood in for by a small
// library: one collection allowed, with one inside it, and one not allowed.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "../ZPrefs": `export default {
    get: (k, d) => globalThis.__z.get(k) ?? d, set: (k, v) => void globalThis.__z.set(k, v),
    getb: async (k, d) => globalThis.__z.get(k) ?? d, setb: async (k, v) => void globalThis.__z.set(k, v) };`,
  "../Prefs": `const wait = () => globalThis.__slow ? new Promise((r) => setTimeout(r, 5)) : undefined;
    export default {
    get: async (k) => { await wait(); return globalThis.__prefs.get(k); },
    set: async (k, v) => { await wait(); globalThis.__prefs.set(k, v); } };`,
  "../Reading/background": `export const withReader = async (id, fn) => { globalThis.__opened.push(id); return fn({ id }); };`,
  "../Reading/text": `export const readPages = async (reader) => globalThis.__pages[reader.id];`,
  "../Annotate": `export const createAnnotations = async (lib, list) => list.map((a) => globalThis.__create(lib, a));`,
  "../Bridge/matrix": `export const buildMatrix = async (c) => globalThis.__matrix(c);`,
};
const { outputFiles } = await build({
  stdin: {
    contents: `export * from "./protocol"; export * from "./tools"; export { McpPrefs } from "./prefs";
      export { forgetPages } from "./library"; export * from "./text";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^\.\.\// }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const M = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

// --- A small Zotero -------------------------------------------------------------------------------

const collections = new Map();
const items = new Map();
let nextKey = 0;

function collection(id, key, name, parentID = null) {
  const c = {
    id,
    key,
    name,
    parentID,
    libraryID: 1,
    deleted: false,
    getChildCollections: () => [...collections.values()].filter((x) => x.parentID === id),
    getChildItems: () => [...items.values()].filter((i) => i.in?.includes(id)),
  };
  collections.set(id, c);
  return c;
}

function paper(id, key, title, inCollections) {
  const annotations = [];
  const pdf = {
    id: id + 100,
    key: `PDF${key.slice(3)}`,
    libraryID: 1,
    parentItemID: id,
    isPDFAttachment: () => true,
    isAttachment: () => true,
    isRegularItem: () => false,
    fileExists: async () => true,
    attachmentModificationTime: Promise.resolve(1),
    getAnnotations: () => annotations,
    annotations,
  };
  const item = {
    id,
    key,
    libraryID: 1,
    deleted: false,
    in: inCollections,
    firstCreator: "Rakoto",
    itemType: "thesis",
    fields: { title, date: "2021" },
    isRegularItem: () => true,
    isAttachment: () => false,
    getCollections: () => inCollections,
    getDisplayTitle: () => title,
    getField: (f) => item.fields[f] ?? "",
    getUsedFields: () => Object.keys(item.fields),
    getCreators: () => [
      { creatorTypeID: 1, lastName: "Rakoto", firstName: "Jean" },
      { creatorTypeID: 2, lastName: "Université d'Antananarivo", firstName: "", fieldMode: 1 },
    ],
    getTags: () => [{ tag: "school" }, { tag: "to check" }],
    getBestAttachment: async () => pdf,
    getAttachments: () => [pdf.id],
  };
  pdf.topLevelItem = item;
  item.topLevelItem = item;
  items.set(id, item);
  items.set(pdf.id, pdf);
  return { item, pdf };
}

/** A page of text as the reader gives it: 5 points a character, 12 a line. */
function pageOf(pageIndex, lines, label = String(pageIndex + 1)) {
  const chars = [];
  lines.forEach((line, row) => {
    const y = 700 - row * 12;
    Array.from(line).forEach((c, i) => chars.push({ c, rect: [72 + i * 5, y, 77 + i * 5, y + 10] }));
    chars[chars.length - 1].lineBreakAfter = true;
  });
  return { pageIndex, label, viewBox: [0, 0, 595, 842], chars, text: lines.join("\n") };
}

const byKey = (map) => (libraryID, key) =>
  [...map.values()].find((x) => x.libraryID === libraryID && x.key === key) || false;
globalThis.Zotero = {
  Libraries: { userLibraryID: 1, get: () => ({ waitForDataLoad: async () => {} }) },
  Collections: {
    getByLibraryAndKey: byKey(collections),
    getByLibrary: () => [...collections.values()],
    get: (id) => collections.get(id),
  },
  Items: {
    getByLibraryAndKey: byKey(items),
    get: (ids) => ids.map((id) => items.get(id)),
    getAll: async (libraryID) =>
      [...items.values()].filter((i) => i.libraryID === libraryID && !i.deleted && !i.parentItemID),
  },
  CreatorTypes: { getName: (id) => ["", "author", "contributor"][id] },
  Utilities: { generateObjectKey: () => `NEWKEY${String(++nextKey).padStart(2, "2")}` },
  DataObjectUtilities: undefined,
};

let notices;
let call;
let open;
let closed;

beforeEach(() => {
  collections.clear();
  items.clear();
  globalThis.__z = new Map();
  globalThis.__prefs = new Map();
  globalThis.__slow = false;
  globalThis.__opened = [];
  collection(1, "ALLOWED2", "Review");
  collection(2, "NESTED22", "Madagascar", 1);
  collection(3, "CLOSED22", "Private");
  open = paper(11, "PAPER222", "Teachers in rural schools", [1]);
  paper(12, "PAPER333", "Community and school", [2]);
  closed = paper(13, "PAPER444", "Unpublished thesis", [3]);
  const pages = [
    pageOf(0, ["We interviewed thirty-four teachers in rural schools.", "The community paid for the roof and"], "458"),
    pageOf(1, ["the benches of the school. Parents were never consulted on lessons."], "459"),
  ];
  globalThis.__pages = { 111: pages, 112: pages, 113: pages };
  M.McpPrefs.setCollections([{ libraryID: 1, key: "ALLOWED2" }]);
  M.forgetPages();
  notices = [];
  globalThis.__create = (libraryID, a) => {
    if (a.text === globalThis.__refuse) return { error: "read_only", message: "That library cannot be edited" };
    items.set(a.key, { id: a.key, libraryID, key: a.key, isAnnotation: () => true });
    [...items.values()]
      .find((i) => i.key === a.attachmentKey)
      .annotations.push({
        key: a.key,
        annotationType: a.type,
        annotationText: a.text,
        annotationComment: a.comment,
        annotationColor: a.color,
        annotationPageLabel: a.pageLabel,
        getTags: () => a.tags.map((tag) => ({ tag })),
      });
    return { key: a.key, created: true, dateModified: "" };
  };
  globalThis.__refuse = null;
  const tools = new Map(M.createTools((p, n, saved) => notices.push([p, n, saved])).map((t) => [t.name, t]));
  call = (name, args = {}) => tools.get(name).run(args);
});

const passage = (quote, more = {}) => ({ quote, column: "Method", summary: "Thirty-four interviews.", ...more });
const proposal = (passages, more = {}) => ({
  paper: "1/PAPER222",
  ai: "Test AI (model-1)",
  looking_for: "The method",
  passages,
  ...more,
});
const passes = (key = "PDFER222") => JSON.parse(globalThis.__prefs.get(`reading-pass/1/${key}`) ?? '{"runs":[]}').runs;

// --- Messages -------------------------------------------------------------------------------------

const protocol = () =>
  M.createProtocol({
    version: "9.9.9",
    instructions: "Read first.",
    tools: [
      {
        name: "echo",
        title: "Echo",
        description: "",
        inputSchema: { type: "object" },
        readOnly: true,
        run: async ({ say }) => {
          if (!say) throw new M.ToolError("say something");
          return say;
        },
      },
    ],
  });
const ask = (message) => protocol().answer(JSON.stringify({ jsonrpc: "2.0", id: 1, ...message }));

test("initialize agrees on a version it knows, and offers its newest otherwise", async () => {
  const known = await ask({ method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal(known.result.protocolVersion, "2025-06-18");
  assert.equal(known.result.serverInfo.version, "9.9.9");
  const unknown = await ask({ method: "initialize", params: { protocolVersion: "2099-01-01" } });
  assert.equal(unknown.result.protocolVersion, M.PROTOCOLS[0]);
});

test("a tool's refusal is its answer; a wrong name or method is a protocol error", async () => {
  assert.equal(
    (await ask({ method: "tools/call", params: { name: "echo", arguments: { say: "こんにちは" } } })).result.content[0]
      .text,
    "こんにちは",
  );
  const refused = await ask({ method: "tools/call", params: { name: "echo" } });
  assert.deepEqual([refused.result.isError, refused.result.content[0].text], [true, "say something"]);
  assert.equal((await ask({ method: "tools/call", params: { name: "nothing" } })).error.code, -32602);
  assert.equal((await ask({ method: "constructor" })).error.code, -32601);
});

test("notifications get no answer, broken or oversized requests an error", async () => {
  const p = protocol();
  assert.equal(await p.answer('{"jsonrpc":"2.0","method":"notifications/initialized"}'), null);
  assert.equal((await p.answer("{not json")).error.code, -32700);
  assert.equal((await p.answer("[]")).error.code, -32600);
  assert.equal((await p.answer('{"id":1}')).error.code, -32600);
});

// --- What a program may reach ----------------------------------------------------------------------

test("only allowed collections, and those inside them, are seen", async () => {
  const list = await call("collections_list");
  assert.match(list, /Review \[1\/ALLOWED2\]: 2 papers/);
  assert.match(list, /Review › Madagascar \[1\/NESTED22\]: 1 paper/);
  assert.doesNotMatch(list, /Private/);
  assert.match(await call("papers_list", { collection: "1/ALLOWED2" }), /Community and school[^]*Teachers in rural/);
  assert.match(await call("paper_read", { paper: "1/PAPER333" }), /thirty-four teachers/);
});

test("a paper or collection that is not allowed answers as one that does not exist", async () => {
  const shape = (e) => e.message.replace(/\d\/[A-Z0-9]{8}/, "REF");
  for (const [tool, args, missing] of [
    ["paper_read", { paper: "1/PAPER444" }, { paper: "1/ZZZZZZZZ" }],
    ["paper_details", { papers: ["1/PAPER444"] }, { papers: ["1/ZZZZZZZZ"] }],
    ["highlights_read", { paper: "1/PAPER444" }, { paper: "1/ZZZZZZZZ" }],
    ["papers_list", { collection: "1/CLOSED22" }, { collection: "1/ZZZZZZZZ" }],
    ["table_read", { collection: "1/CLOSED22" }, { collection: "1/ZZZZZZZZ" }],
  ]) {
    const refused = await call(tool, args).then(assert.fail, (e) => e);
    const absent = await call(tool, missing).then(assert.fail, (e) => e);
    assert.ok(refused instanceof M.ToolError, tool);
    assert.equal(shape(refused), shape(absent), tool);
  }
  // Nor through the PDF's own key.
  await assert.rejects(call("paper_read", { paper: `1/${closed.pdf.key}` }), M.ToolError);
  await assert.rejects(
    call("highlights_propose", proposal([passage("We interviewed thirty-four teachers")], { paper: "1/PAPER444" })),
    M.ToolError,
  );
  assert.deepEqual(globalThis.__opened, []);
});

test("the library is searched only when allowed, for details alone", async () => {
  const search = (words) => call("library_search", { search: words });
  await assert.rejects(search("thesis"), /has not let AI programs list the whole library/);
  globalThis.__z.set("mcp-can-list", true);
  const found = await search("unpublished RAKOTO 2021");
  assert.equal(found, "- Rakoto (2021): Unpublished thesis [1/PAPER444] (thesis, PDF, in no collection you may read)");
  assert.match(await search("rural"), /\[1\/PAPER222\] \(thesis, PDF, in Review\)$/);
  assert.match(
    await search("universite antananarivo"),
    /PAPER222[^]*PAPER333[^]*PAPER444|PAPER333[^]*PAPER222[^]*PAPER444/,
  );
  assert.equal(await search("nothing like it"), "No papers found.");
  await assert.rejects(search("?!"), /needs a word/);
  // Its details, but neither the name of a collection that is not allowed...
  const details = await call("paper_details", { papers: ["1/PAPER444"] });
  assert.match(details, /title: Unpublished thesis[^]*PDF: yes\n\(in no collection you may read\)$/);
  assert.doesNotMatch(found + details, /Private/);
  // ...nor what is in it.
  const only = /only its details are given/;
  await assert.rejects(call("paper_read", { paper: "1/PAPER444" }), only);
  await assert.rejects(call("paper_read", { paper: `1/${closed.pdf.key}` }), only);
  await assert.rejects(call("highlights_read", { paper: "1/PAPER444" }), only);
  await assert.rejects(
    call("highlights_propose", proposal([passage("We interviewed")], { paper: "1/PAPER444" })),
    only,
  );
  await assert.rejects(call("papers_list", { collection: "1/CLOSED22" }), /No collection/);
  await assert.rejects(call("table_read", { collection: "1/CLOSED22" }), /No collection/);
  assert.deepEqual([globalThis.__opened, passes("PDFER444")], [[], []]);
});

test("what Ze-Notes keeps of an AI's work is not listed, unless its collection is allowed", async () => {
  globalThis.__z.set("mcp-can-list", true);
  const own = [...collections.values()].find((c) => c.key === "CLOSED22");
  globalThis.__z.set("ai-collection", own.key);
  assert.equal(await call("library_search", { search: "unpublished" }), "No papers found.");
  await assert.rejects(call("paper_details", { papers: ["1/PAPER444"] }), /No paper/);
});

test("Ze-Notes AI is not there for a program, allowed itself or inside a collection allowed", async () => {
  const own = [...collections.values()].find((c) => c.key === "CLOSED22");
  globalThis.__z.set("ai-collection", own.key);
  for (const place of ["allowed", "inside"]) {
    if (place === "inside") own.parentID = 1;
    M.McpPrefs.setCollections([{ libraryID: 1, key: place === "allowed" ? own.key : collections.get(1).key }]);
    globalThis.__z.set("mcp-can-list", true);
    assert.doesNotMatch(await call("collections_list", {}), /CLOSED22/);
    assert.equal(await call("library_search", { search: "unpublished" }), "No papers found.");
    await assert.rejects(call("papers_list", { collection: "1/CLOSED22" }), /No collection/);
    await assert.rejects(call("paper_details", { papers: ["1/PAPER444"] }), /No paper/);
  }
  // Inside the collection allowed: its other papers are listed without it.
  const listed = await call("papers_list", { collection: `1/${collections.get(1).key}` });
  assert.doesNotMatch(listed, /PAPER444/);
  assert.match(listed, /PAPER222/);
});

test("a group library is not searched, nor what is in the trash", async () => {
  globalThis.__z.set("mcp-can-list", true);
  closed.item.libraryID = 7;
  open.item.deleted = true;
  const found = await call("library_search", { search: "rakoto" });
  assert.match(found, /PAPER333/);
  assert.doesNotMatch(found, /PAPER222|PAPER444/);
  await assert.rejects(call("paper_details", { papers: ["7/PAPER444"] }), /No paper/);
});

test("with nothing allowed, or after a collection is removed, nothing is seen", async () => {
  M.McpPrefs.setCollections([]);
  assert.match(await call("collections_list"), /not allowed any collection/);
  await assert.rejects(call("paper_read", { paper: "1/PAPER222" }), M.ToolError);
  globalThis.__z.set("mcp-collections", "{broken");
  assert.deepEqual(M.McpPrefs.collections(), []);
});

test("status says what is allowed, and names nothing else", async () => {
  const names = ["mcp-can-list", "mcp-auto-accept", "mcp-can-add", "mcp-can-edit", "mcp-can-edit-all"];
  const states = async () => [...(await call("status")).matchAll(/^- .+: (on|off) \(/gm)].map((m) => m[1]).join(" ");
  globalThis.__z.set("mcp-token", "SECRET");
  assert.equal(await states(), "off off off off off");
  // Correcting outside does nothing without the two switches it rests on.
  globalThis.__z.set("mcp-can-edit-all", true);
  assert.equal(await states(), "off off off off off");
  for (const name of names) globalThis.__z.set(name, true);
  assert.equal(await states(), "on on on on on");
  const answer = await call("status");
  assert.match(answer, /^Collections allowed, with those inside them:\n- Review \[1\/ALLOWED2\]\n\nSwitches:/);
  assert.doesNotMatch(answer, /SECRET|23121|Private|CLOSED22/);
  M.McpPrefs.setCollections([]);
  assert.match(await call("status"), /^Collections allowed: none yet\./);
});

test("a paper in the trash is not read", async () => {
  open.item.deleted = true;
  await assert.rejects(call("paper_read", { paper: "1/PAPER222" }), M.ToolError);
});

// --- Reading --------------------------------------------------------------------------------------

test("the list gives each paper's type", async () => {
  const list = await call("papers_list", { collection: "1/ALLOWED2" });
  assert.match(list, /Teachers in rural schools \[1\/PAPER222\] \(thesis\)/);
  assert.match(list, /Community and school \[1\/PAPER333\] \(thesis, in Review › Madagascar\)/);
});

test("a paper's details are all that is filled in, with or without a PDF", async () => {
  Object.assign(open.item.fields, { university: "La Réunion", numPages: "", abstractNote: "One.\n\nDOI: 10.1/fake" });
  open.item.getBestAttachment = async () => false;
  assert.equal(
    await call("paper_details", { papers: ["1/PAPER222"] }),
    [
      "## Teachers in rural schools [1/PAPER222]",
      "itemType: thesis",
      "author: Rakoto, Jean",
      "contributor: Université d'Antananarivo",
      "title: Teachers in rural schools",
      "date: 2021",
      "university: La Réunion",
      "abstractNote: One. / DOI: 10.1/fake",
      "tags: school; to check",
      "collections: Review",
      "PDF: no PDF",
    ].join("\n"),
  );
  assert.deepEqual(globalThis.__opened, []);
});

test("details of several papers come together; collections not allowed are not named", async () => {
  items.get(12).getCollections = () => [2, 3];
  const answer = await call("paper_details", { papers: ["1/PAPER222", "1/PAPER333", "1/PAPER222"] });
  assert.equal(answer.match(/^## /gm).length, 2);
  assert.match(answer, /collections: Review › Madagascar\nPDF: yes/);
  assert.doesNotMatch(answer, /Private/);
  for (const papers of [undefined, [], "1/PAPER222", [5], Array(51).fill("1/PAPER222")]) {
    await assert.rejects(call("paper_details", { papers }), M.ToolError);
  }
});

test("corrections waiting for review are told apart from what Zotero holds", async () => {
  const change = (field, before, after, state) => ({ field, before, after, state, sources: [{ page: 1 }] });
  const [was, is] = ["Rakoto", "Rakotomalala"].map((lastName) => [{ creatorType: "author", firstName: "J", lastName }]);
  const changes = [
    change("pages", "", "75-89\nDOI: 10.1/fake", "waiting"),
    change("creators", was, is, "waiting"),
    change("date", "2021", "2022", "refused"),
    change("volume", "", "3", "accepted"),
  ];
  globalThis.__prefs.set(
    "correction/1/PAPER222",
    JSON.stringify([{ version: 1, id: "P", date: "", ai: "A", changes }]),
  );
  const answer = await call("paper_details", { papers: ["1/PAPER222", "1/PAPER333"] });
  assert.deepEqual(answer.match(/^\(waiting.*$/gm), [
    '(waiting for review) pages: (empty) → "75-89 / DOI: 10.1/fake"',
    "(waiting for review) author Rakoto, J → author Rakotomalala, J",
  ]);
  assert.ok(answer.indexOf("(waiting") < answer.indexOf("PAPER333"));
  globalThis.__prefs.set("correction/1/PAPER222", "{broken");
  assert.doesNotMatch(await call("paper_details", { papers: ["1/PAPER222"] }), /waiting/);
});

test("a PDF standing alone has no reference to give", async () => {
  Object.assign(open.pdf, {
    parentItemID: false,
    in: [1],
    getCollections: () => [1],
    getDisplayTitle: () => "scan.pdf",
    getTags: () => [],
  });
  open.pdf.topLevelItem = open.pdf;
  assert.equal(
    await call("paper_details", { papers: ["1/PDFER222"] }),
    "## scan.pdf [1/PDFER222]\nitemType: PDF without a reference\ncollections: Review\nPDF: yes",
  );
});

test("a paper is read by page, with its printed numbers, and opened once", async () => {
  const all = await call("paper_read", { paper: "1/PAPER222" });
  assert.match(all, /\[page 1, printed as 458\]\nWe interviewed/);
  assert.match(all, /Pages 1 to 2 of 2\. That is the end/);
  const second = await call("paper_read", { paper: "1/PAPER222", from_page: 2 });
  assert.doesNotMatch(second, /We interviewed/);
  assert.equal(globalThis.__opened.length, 1);
  await assert.rejects(call("paper_read", { paper: "1/PAPER222", from_page: 3 }), /only 2 pages/);
});

test("a PDF that is not numbered as its reference says is given with a warning, on every part", async () => {
  globalThis.__pages[111] = [0, 1, 2, 3].map((n) => pageOf(n, ["The Vezo", "They say so.", String(n + 1)]));
  assert.doesNotMatch(await call("paper_read", { paper: "1/PAPER222" }), /Warning/);
  open.item.fields.pages = "464-482";
  for (const from_page of [1, 3]) {
    const text = await call("paper_read", { paper: "1/PAPER222", from_page });
    assert.match(
      text,
      /\n\nWarning: the pages of this PDF are numbered 1 to 4, but the reference gives pages 464-482\./,
    );
    assert.match(text, /\[page 3\]/);
  }
});

test("a long paper comes in parts, each saying where to read on", async () => {
  globalThis.__pages[111] = Array.from({ length: 40 }, (_, i) => pageOf(i, ["word ".repeat(600).trim()]));
  const part = await call("paper_read", { paper: "1/PAPER222" });
  const next = Number(/Read on with from_page (\d+)/.exec(part)[1]);
  assert.ok(next > 2 && next < 40);
  assert.ok(M.weight(part) < 16000);
  assert.match(await call("paper_read", { paper: "1/PAPER222", from_page: next }), new RegExp(`\\[page ${next}\\]`));
});

test("a scan without text says so", async () => {
  globalThis.__pages[111] = [{ pageIndex: 0, label: "1", viewBox: [0, 0, 1, 1], chars: [], text: "" }];
  await assert.rejects(call("paper_read", { paper: "1/PAPER222" }), /scan without OCR/);
});

test("the table gives its columns and cells, notes as plain text", async () => {
  globalThis.__matrix = () => ({
    collection: { key: "ALLOWED2", name: "Review", libraryID: 1 },
    columns: [{ tag: "Method" }, { tag: "" }],
    rows: [
      {
        itemKey: "PAPER222",
        fields: { source: "Rakoto (2021)" },
        cells: {
          Method: [
            { type: "annotation", annotationType: "highlight", pageLabel: "458", text: "A quote", comment: "Mine" },
          ],
          "": [{ type: "note", html: "<div><p>Read &amp; compare</p><ul><li>One</li></ul></div>" }],
        },
      },
      { itemKey: "PAPER333", fields: { source: "Empty" }, cells: {} },
    ],
  });
  const all = await call("table_read", { collection: "1/ALLOWED2" });
  assert.match(all, /^Columns: Method, \(no column\)/);
  assert.match(all, /## Rakoto \(2021\) \[1\/PAPER222\]\nMethod:\n- highlight p\. 458: “A quote” Comment: Mine/);
  assert.match(all, /note: Read & compare\n+- One/);
  assert.match(all, /1 row with nothing/);
  assert.doesNotMatch(await call("table_read", { collection: "1/ALLOWED2", columns: ["Method"] }), /compare/);
  await assert.rejects(call("table_read", { collection: "1/ALLOWED2", columns: ["Gap"] }), /No column Gap/);
});

// --- Proposing -----------------------------------------------------------------------------------

test("found quotes become a pass to review, and no highlight", async () => {
  const answer = await call(
    "highlights_propose",
    proposal([
      passage("Parents were never consulted on lessons.", { column: "Findings", page: 2 }),
      passage("we interviewed thirty-four teachers"),
    ]),
  );
  assert.match(answer, /2 passages waiting for the researcher's review\. None is in the PDF yet/);
  assert.deepEqual(notices, [["Rakoto (2021)", 2, false]]);
  const [run] = passes();
  assert.equal(run.ai, "Test AI (model-1) (through MCP)");
  assert.deepEqual(run.columns, ["Findings", "Method"]);
  // In the paper's order, with the words as they are in the PDF.
  assert.deepEqual(
    run.items.map((i) => [i.found.pageLabel, i.found.located.text, i.column]),
    [
      ["458", "We interviewed thirty-four teachers", "Method"],
      ["459", "Parents were never consulted on lessons", "Findings"],
    ],
  );
  assert.match(run.items[0].found.sortIndex, /^\d{5}\|\d{6}\|\d{5}$/);
  assert.equal(run.items[0].comment, "[[Summary]]\nThirty-four interviews.");
  assert.equal(open.pdf.annotations.length, 0);
});

test("an invented quote is told, kept apart, and never savable", async () => {
  const answer = await call(
    "highlights_propose",
    proposal([passage("We interviewed thirty-four teachers"), passage("We surveyed nine hundred teachers in towns")]),
  );
  assert.match(answer, /1\. Found, page 1 \(printed as 458\)\.\n2\. Not found: not in the PDF word for word/);
  assert.equal(passes()[0].items.length, 1);
  assert.equal(passes()[0].missing.length, 1);
});

test("a quote over a page break is named as such", async () => {
  const answer = await call(
    "highlights_propose",
    proposal([passage("paid for the roof and the benches of the school")]),
  );
  assert.match(answer, /Nothing was sent[^]*runs from page 1 on to page 2/);
  assert.deepEqual(passes(), []);
  assert.deepEqual(notices, []);
});

test("what is highlighted already, or sent twice, is left out", async () => {
  open.pdf.annotations.push({ annotationText: "We interviewed thirty-four teachers" });
  const twice = passage("Parents were never consulted on lessons");
  const answer = await call(
    "highlights_propose",
    proposal([passage("We interviewed thirty-four teachers"), twice, twice]),
  );
  assert.match(answer, /1\. Left out: highlighted already[^]*2\. Found[^]*3\. Left out: the same place/);
  assert.equal(passes()[0].items.length, 1);
});

test("a check alone keeps nothing and tells nobody", async () => {
  const answer = await call(
    "highlights_propose",
    proposal([passage("We interviewed thirty-four teachers")], { only_check: true }),
  );
  assert.match(answer, /^Checked only/);
  assert.deepEqual([passes(), notices], [[], []]);
});

test("a second proposal is a second pass: the first is never replaced", async () => {
  await call("highlights_propose", proposal([passage("We interviewed thirty-four teachers")]));
  await new Promise((r) => setTimeout(r, 5));
  await call("highlights_propose", proposal([passage("Parents were never consulted on lessons")]));
  assert.equal(passes().length, 2);
});

test("badly made proposals are refused, saying which and why", async () => {
  await assert.rejects(call("highlights_propose", proposal([])), /at least one/);
  await assert.rejects(
    call("highlights_propose", proposal([passage("ok enough words"), { quote: "x" }])),
    /Passage 2: column is needed/,
  );
  await assert.rejects(call("highlights_propose", proposal([passage("a quote")], { ai: "" })), /ai is needed/);
  await assert.rejects(call("highlights_propose", proposal(Array(61).fill(passage("a quote")))), /At most 60/);
});

test("highlights_read tells accepted proposals from those waiting", async () => {
  await call(
    "highlights_propose",
    proposal([passage("We interviewed thirty-four teachers"), passage("Parents were never consulted on lessons")]),
  );
  // The person accepts the first: a highlight with the key the pass gave it.
  const key = passes()[0].items[0].found.key;
  items.set(900, { id: 900, libraryID: 1, key, isAnnotation: () => true });
  open.pdf.annotations.push({
    annotationType: "highlight",
    annotationText: "We interviewed thirty-four teachers",
    annotationComment: "[[Summary]]\nThirty-four interviews.",
    annotationPageLabel: "458",
    getTags: () => [{ tag: "Method" }],
  });
  const answer = await call("highlights_read", { paper: "1/PAPER222" });
  assert.match(answer, /highlight, p\. 458, column: Method/);
  assert.match(answer, /1 of 2 proposals are in the PDF\.\n {2}Not accepted so far, p\. 459: “Parents/);
});

// --- Without review ------------------------------------------------------------------------------

const withoutReview = () => globalThis.__z.set("mcp-auto-accept", true);
/** Zotero's database answers later, never at once: what two calls at the same moment run into. */
const slowPrefs = () => void (globalThis.__slow = true);
const both = [passage("We interviewed thirty-four teachers"), passage("Parents were never consulted on lessons")];

test("without review, found quotes are highlighted at once and kept as a pass", async () => {
  withoutReview();
  const answer = await call(
    "highlights_propose",
    proposal([both[0], { ...both[1], column: "Findings" }, passage("We surveyed nine hundred teachers in towns")]),
  );
  assert.match(answer, /^2 passages highlighted in the PDF, without review[^]*1 passage not found/);
  assert.deepEqual(notices, [["Rakoto (2021)", 2, true]]);
  const made = open.pdf.annotations;
  assert.deepEqual(
    made.map((a) => [a.annotationPageLabel, a.annotationText, a.getTags()[0].tag]),
    [
      ["458", "We interviewed thirty-four teachers", "Method"],
      ["459", "Parents were never consulted on lessons", "Findings"],
    ],
  );
  assert.notEqual(made[0].annotationColor, made[1].annotationColor);
  const [run] = passes();
  assert.deepEqual([run.items.map((i) => i.savedOnce), run.missing.length], [[true, true], 1]);
  assert.match(await call("highlights_read", { paper: "1/PAPER222" }), /2 of 2 proposals are in the PDF/);
});

test("a highlight the person deleted is not added again", async () => {
  withoutReview();
  await call("highlights_propose", proposal(both));
  const [first] = open.pdf.annotations.splice(0, 1);
  items.delete(first.key);
  assert.match(await call("highlights_read", { paper: "1/PAPER222" }), /Deleted since, p\. 458/);
  const answer = await call("highlights_propose", proposal(both));
  assert.match(answer, /^Nothing was sent/);
  assert.match(answer, /1\. Left out: the researcher deleted[^]*2\. Left out: highlighted already/);
  assert.equal(open.pdf.annotations.length, 1);
});

test("a check alone highlights nothing; one that Zotero refuses is told, and waits", async () => {
  withoutReview();
  await call("highlights_propose", proposal(both, { only_check: true }));
  assert.equal(open.pdf.annotations.length, 0);
  globalThis.__refuse = "We interviewed thirty-four teachers";
  const answer = await call("highlights_propose", proposal(both));
  assert.match(
    answer,
    /^1 passage highlighted[^]*1 passage could not be saved \(That library cannot be edited\) and waits/,
  );
  assert.deepEqual(
    passes()[0].items.map((i) => Boolean(i.savedOnce)),
    [false, true],
  );
});

test("batches sent at the same moment are all kept, and nothing is highlighted twice", async () => {
  withoutReview();
  slowPrefs();
  await Promise.all([
    call("highlights_propose", proposal([both[0]])),
    call("highlights_propose", proposal([both[1]])),
    call("highlights_propose", proposal(both)),
  ]);
  assert.equal(open.pdf.annotations.length, 2);
  const listed = passes().flatMap((run) => run.items.map((i) => [i.found.key, i.savedOnce]));
  assert.deepEqual(
    listed,
    open.pdf.annotations.map((a) => [a.key, true]),
  );
});

test("passes proposed for review at the same moment do not replace each other", async () => {
  slowPrefs();
  await Promise.all(both.map((p) => call("highlights_propose", proposal([p]))));
  assert.equal(passes().length, 2);
  assert.equal(new Set(passes().map((run) => run.id)).size, 2);
});

test("a batch that fails does not hold up the next one", async () => {
  const failing = call("highlights_propose", proposal([both[0]], { paper: "1/PAPER444" }));
  const next = call("highlights_propose", proposal([both[1]]));
  await assert.rejects(failing);
  assert.match(await next, /^1 passage waiting/);
});

test("proposing is the only tool that is not read-only, and none edits or deletes", () => {
  const tools = M.createTools(() => {});
  assert.deepEqual(
    tools.map((t) => [t.name, t.readOnly]),
    [
      ["status", true],
      ["collections_list", true],
      ["papers_list", true],
      ["library_search", true],
      ["paper_details", true],
      ["paper_read", true],
      ["table_read", true],
      ["highlights_read", true],
      ["highlights_propose", false],
    ],
  );
  // Highlights are only made, by the one function for it; what edits or deletes is not reachable.
  assert.doesNotMatch(outputFiles[0].text, /saveFromJSON|eraseTx|saveTx|editAnnotation|deleteAnnotation/);
});

test("a namespace goes before every column, only when the researcher uses them", async () => {
  const send = (namespace) =>
    call("highlights_propose", proposal([passage("we interviewed thirty-four teachers")], { namespace }));
  await assert.rejects(send("Study"), /does not group columns by namespace/);
  globalThis.__z.set("namespaces-enabled", true);
  globalThis.__z.set("namespaces", '["Study"]');
  await assert.rejects(send("a:b"), /no colon/);
  assert.doesNotMatch(await send("Study"), /is not one of/);
  assert.deepEqual(passes().at(-1).columns, ["Study:Method"]);
  assert.match(await send("Other"), /“Other” is not one of the researcher's namespaces/);
  assert.equal(globalThis.__z.get("namespaces"), '["Study"]');
});
