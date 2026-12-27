// The AI last chosen, when it can no longer be used: the windows say so, none is taken in its place, a batch stops.
// Then the batches sent: the service's name, forgetting one that cannot be canceled, a key emptied while one is read.
//   node --test "src/Core/Reading/test/*.test.mjs"
// The windows' own code (reading.js, batch.js) with the real controllers and CustomAI.ts; the page, the database, the
// PDFs and the AIs' answers are stood in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const stubs = {
  ZPrefs: `const settings = () => globalThis.__settings;
    export default {
      get: (key, fallback = "") => settings()[key] ?? fallback,
      getb: async (key, fallback = "") => settings()[key] ?? fallback,
      set: (key, value) => void (settings()[key] = value),
    };`,
  Database: "export default { DB: { queryAsync: (...query) => globalThis.__query(...query) } };",
  Request: "export default { send: async (url) => globalThis.__ask(url) };",
  Annotate: "export const createAnnotations = 0, deleteAnnotation = 0, editAnnotation = 0;",
  AiNotes: "export default {};",
  MainMenu: "export default {};",
  globals: "export const createXULElement = 0;",
  host: "export const showTab = (tab) => void (globalThis.__tab = tab); export const closeHost = () => {};",
  background: "export const withReader = (id, fn) => fn(globalThis.__reader(id)); export const showReader = 0;",
  text: `export const isPdfReader = () => true;
    export const readPages = async () => globalThis.__pages;`,
};
const { outputFiles } = await build({
  stdin: {
    contents: 'export { default as Reading } from "./index"; export { forSelection } from "./batch";',
    resolveDir: here(".."),
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  logLevel: "silent",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        const filter = /\/(ZPrefs|Database|Request|AiNotes|Annotate|MainMenu|globals|host|background)$|^\.\/text$/;
        b.onResolve({ filter }, ({ path }) => ({ path: path.split("/").at(-1), namespace: "stub" }));
        b.onResolve({ filter: /^crypto$/ }, () => ({ path: "crypto", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
          contents: stubs[path] ?? "module.exports = {};",
        }));
      },
    },
  ],
});
const { Reading, forSelection } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
const page = (name) => readFile(here(`../../../../app/chrome/content/xhtml/reading/${name}.js`), "utf8");
const sources = { common: await page("common"), pdf: await page("reading"), batch: await page("batch") };

const PREFIX = "custom-ai-settings/";
const idof = (name) => `custom:${PREFIX}${name}`;
const GONE = `"Mine" is no longer saved in Ze Notes' settings. Choose another AI.`;
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
let stored;
let failing;
let asked;
let onask;
let openpdf;
let questions;
/** What the person says to the questions after the first. */
let agreed;

const save = (name, more = {}) =>
  stored.set(PREFIX + name, JSON.stringify({ name, url: `https://${name}.org/`, options: "{}", use: true, ...more }));

beforeEach(() => {
  stored = new Map();
  [failing, asked, onask, questions, agreed] = [false, [], () => {}, [], false];
  globalThis.__settings = { "claude-api-key": "invented" };
  globalThis.__pages = [{ pageIndex: 0, label: "1", text: "Some words.", viewBox: [0, 0, 1, 1] }];
  globalThis.__query = async (sql, [key, value]) => {
    if (failing) throw new Error("database is locked");
    const verb = sql.split(" ")[0];
    if (verb === "INSERT") stored.set(key, value);
    if (verb === "DELETE") stored.delete(key);
    if (verb !== "SELECT") return [];
    const matches = (k) => (sql.includes("LIKE") ? k.includes(key.replaceAll("%", "")) : k === key);
    return [...stored].filter(([k]) => matches(k)).map(([k, v]) => ({ key: k, value: v }));
  };
  globalThis.__ask = (url) => {
    asked.push(url);
    onask(url);
    return "[]";
  };
  const pdfs = [1, 2, 3].map((n) => ({
    id: n + 100,
    key: `PDF${n}`,
    libraryID: 1,
    isPDFAttachment: () => true,
    fileExists: async () => true,
    getField: () => `Paper ${n}`,
  }));
  globalThis.__reader = (id) => ({ _item: pdfs.find((pdf) => pdf.id === id) });
  const papers = pdfs.map((pdf, i) => ({
    id: i + 1,
    key: `ITEM${i + 1}`,
    libraryID: 1,
    firstCreator: `Author ${i + 1}`,
    isRegularItem: () => true,
    getField: () => "",
    getBestAttachment: async () => pdf,
  }));
  globalThis.__selection = { ZoteroPane: { getSelectedItems: () => papers } };
  globalThis.Zotero = {
    log() {},
    getMainWindows: () => [],
    DataObjectUtilities: { generateKey: () => "NEWKEY01" },
    Reader: { registerEventListener: (_, listener) => (openpdf = listener) },
    Items: { getByLibraryAndKey: () => false },
    Relations: {},
    Translate: {
      SandboxManager: class {
        sandbox = {};
        eval() {}
      },
    },
  };
  Reading.init();
});

/** As much of a page's element as the windows use; an event goes up to those it is in. */
class Element {
  children = [];
  listeners = {};
  style = {};
  hidden = false;
  textContent = "";
  value = "";
  classList = { add() {}, remove() {}, toggle() {} };
  addEventListener(type, listener) {
    (this.listeners[type] ??= []).push(listener);
  }
  fire(type) {
    for (const listener of this.listeners[type] ?? []) listener({ preventDefault() {} });
    this.parent?.fire(type);
  }
  append(...nodes) {
    for (const node of nodes) if (node instanceof Element) node.parent = this;
    this.children.push(...nodes);
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }
  replaceWith() {}
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
  }
  setAttribute() {}
  scrollIntoView() {}
  focus() {}
  querySelector() {
    return new Element();
  }
  all() {
    return [this, ...this.children.flatMap((child) => (child instanceof Element ? child.all() : []))];
  }
}

async function open(kind) {
  if (kind === "batch") forSelection(globalThis.__selection);
  else openpdf({ reader: globalThis.__reader(101), append: ({ groups }) => groups[0][0].onCommand() });
  const ids = {};
  const window = vm.createContext({
    frameElement: { zeIO: globalThis.__tab.controller, zeHost: { close() {} } },
    document: {
      body: new Element(),
      getElementById: (id) => (ids[id] ??= new Element()),
      createElement: () => new Element(),
    },
    addEventListener: (type, listener) => (window[`on${type}`] = listener),
    setTimeout,
    clearTimeout,
    setInterval() {},
    confirm: (text) => {
      questions.push(text);
      return questions.length === 1 || agreed;
    },
  });
  window.window = window;
  vm.runInContext(sources.common, window);
  vm.runInContext(sources[kind], window);
  await settle();
  const $ = window.document.getElementById;
  const inputs = () =>
    $("provider")
      .all()
      .filter((e) => e.name === "provider");
  return {
    $,
    said: () => ($("ai-gone").hidden ? "" : $("ai-gone").textContent),
    status: () => $("status").textContent,
    offered: () => inputs().map((i) => i.value),
    selected: () => inputs().flatMap((i) => (i.checked ? [i.value] : [])),
    canread: () => !$("run").disabled,
    async choose(id) {
      for (const input of inputs()) input.checked = input.value === id;
      inputs()
        .find((i) => i.checked)
        .fire("change");
      await settle();
    },
    async back() {
      window.onfocus();
      await settle();
    },
    async click(id) {
      $(id).fire("click");
      await settle();
    },
    /** The sendings listed, the state of the first, and pressing one of its buttons. */
    jobs: () => $("jobs").children,
    jobstate: () => $("jobs").children[0].children.at(-1).textContent,
    async press(label) {
      $("jobs")
        .all()
        .find((e) => e.textContent === label)
        .fire("click");
      await settle();
    },
    async use(list) {
      $(list)
        .all()
        .find((e) => e.textContent === "Use")
        .fire("click");
      await settle();
    },
  };
}
const last = () => globalThis.__settings["reading-provider"];

for (const kind of ["pdf", "batch"]) {
  test(`${kind}: never chosen, the first AI is selected and nothing is said`, async () => {
    save("Mine");
    const w = await open(kind);
    assert.deepEqual([w.selected(), w.said(), w.canread()], [["claude"], "", true]);
  });

  test(`${kind}: the AI last chosen is selected`, async () => {
    save("Mine");
    globalThis.__settings["reading-provider"] = idof("Mine");
    const w = await open(kind);
    assert.deepEqual([w.selected(), w.said(), w.canread()], [[idof("Mine")], "", true]);
  });

  test(`${kind}: one that is gone is named, no other is selected, and it is kept until one is chosen`, async () => {
    globalThis.__settings["reading-provider"] = idof("Mine");
    const w = await open(kind);
    assert.deepEqual([w.offered(), w.selected(), w.said(), w.canread()], [["claude"], [], GONE, false]);
    assert.match(w.$("settings-summary").textContent, /^no AI chosen · /);
    await w.back();
    assert.deepEqual([w.selected(), w.said(), last()], [[], GONE, idof("Mine")]);
    await w.choose("claude");
    assert.deepEqual([w.selected(), w.said(), w.canread(), last()], [["claude"], "", true, idof("Mine")]);
    await w.click("run");
    assert.deepEqual([last(), asked.length], ["claude", kind === "pdf" ? 1 : 3]);
  });

  test(`${kind}: saved again, it is selected again`, async () => {
    globalThis.__settings["reading-provider"] = idof("Mine");
    const w = await open(kind);
    save("Mine");
    await w.back();
    assert.deepEqual([w.selected(), w.said(), w.canread()], [[idof("Mine")], "", true]);
  });

  test(`${kind}: deleted while the window is open, no other takes its place`, async () => {
    save("Mine");
    const w = await open(kind);
    await w.choose(idof("Mine"));
    stored.delete(PREFIX + "Mine");
    await w.back();
    assert.deepEqual([w.selected(), w.said(), w.canread()], [[], GONE, false]);
  });

  test(`${kind}: each reason is told`, async () => {
    const settings = "in Ze Notes' settings. Choose another AI.";
    const damaged = 'The saved settings of "Mine" are unreadable. Choose another AI.';
    const reasons = [
      [idof("Mine"), () => save("Mine", { use: false }), `"Use" is no longer ticked for "Mine" ${settings}`],
      [idof("Mine"), () => save("Mine", { url: "" }), `"Mine" has no URL ${settings}`],
      [idof("Mine"), () => stored.set(PREFIX + "Mine", "{damaged"), damaged],
      ["custom:custom-ai", () => {}, `The default Custom AI has no URL ${settings}`],
      ["gemini", () => {}, `Gemini has no API key ${settings}`],
      ["openai", () => (globalThis.__settings["openai-api-key"] = "x"), `OpenAI has no model chosen ${settings}`],
    ];
    for (const [id, change, message] of reasons) {
      globalThis.__settings["reading-provider"] = id;
      change();
      const w = await open(kind);
      assert.deepEqual([w.selected(), w.said(), w.canread()], [[], message, false]);
    }
  });

  test(`${kind}: a list that cannot be read for a moment does not make it gone`, async () => {
    save("Mine");
    globalThis.__settings["reading-provider"] = idof("Mine");
    failing = true;
    const w = await open(kind);
    assert.deepEqual([w.selected(), last()], [[], idof("Mine")]);
    assert.match(w.said(), /^"Mine" cannot be found now: the saved Custom AIs could not be read\./);
    failing = false;
    await w.back();
    assert.deepEqual([w.selected(), w.said()], [[idof("Mine")], ""]);
  });

  test(`${kind}: deleted since the window looked, nothing is asked and the choice is not replaced`, async () => {
    save("Mine");
    globalThis.__settings["reading-provider"] = "claude";
    const w = await open(kind);
    await w.choose(idof("Mine"));
    stored.delete(PREFIX + "Mine");
    await w.click("run");
    assert.deepEqual([asked, last(), w.status()], [[], "claude", `The reading pass stopped: ${GONE}`]);
    assert.deepEqual([w.selected(), w.said()], [[], GONE]);
  });

  test(`${kind}: settings used before, whose AI is gone, leave no other AI selected`, async () => {
    save("Mine");
    const w = await open(kind);
    await w.choose(idof("Mine"));
    await w.click("run");
    await w.choose("claude");
    stored.delete(PREFIX + "Mine");
    await w.back();
    assert.deepEqual([w.selected(), w.said()], [["claude"], ""]);
    await w.use("history-here");
    assert.deepEqual([w.selected(), w.said(), w.canread()], [[], GONE, false]);
    assert.match(w.status(), /are in the form\. Its AI cannot be used now\.$/);
  });
}

test("batch: an AI deleted on the way stops it, and what is read is kept", async () => {
  save("Mine");
  const w = await open("batch");
  await w.choose(idof("Mine"));
  onask = () => stored.delete(PREFIX + "Mine");
  await w.click("run");
  assert.equal(w.status(), `The reading pass stopped: ${GONE} The papers already read are kept.`);
  assert.deepEqual([asked, w.selected(), w.said()], [["https://Mine.org/"], [], GONE]);
  const kept = [...stored.keys()].filter((key) => key.startsWith("reading-pass") && key.includes("PDF"));
  assert.equal(kept.length, 1, [...stored.keys()].join());
  assert.equal(w.$("run").textContent, "Read 2 papers");
});

test("batch: a list that cannot be read for a moment does not stop it", async () => {
  save("Mine");
  const w = await open("batch");
  await w.choose(idof("Mine"));
  const { __query } = globalThis;
  // Only the list: the one asked is read by its key.
  globalThis.__query = (sql, [key, ...rest]) => {
    if (sql.includes("LIKE") && key.includes(PREFIX)) throw new Error("database is locked");
    return __query(sql, [key, ...rest]);
  };
  await w.click("run");
  assert.equal(asked.length, 3);
});

test("batch: sent paper by paper, an emptied key stops it; what is sent stays, and waits for the key", async () => {
  Object.assign(globalThis.__settings, { "reading-provider": "claude", "reading-batch-api": "true" });
  let sent = 0;
  globalThis.fetch = async () => {
    sent += 1;
    globalThis.__settings["claude-api-key"] = "";
    return new Response(JSON.stringify({ id: "batch1", processing_status: "in_progress", request_counts: {} }));
  };
  const w = await open("batch");
  await w.click("run");
  const message = "Claude has no API key in Ze Notes' settings. Choose another AI.";
  assert.equal(w.status(), `The reading pass stopped: ${message} The papers already sent stay sent.`);
  assert.deepEqual([sent, asked.length, w.said()], [1, 0, message]);
  const { controller } = globalThis.__tab;
  const jobs = await controller.jobs();
  assert.equal(jobs.flatMap((job) => job.papers).length, 1);
  await assert.rejects(controller.checkJob(jobs[0].id, {}), /Claude has no API key/);
  assert.equal((await controller.jobs()).length, 1);
});

// --- The batches sent ---------------------------------------------------------------------------

const BATCH = "reading-claude-batch/zn-1";
const apis = { claude: "Claude's Batch API", openai: "OpenAI's Batch API", gemini: "Gemini's Batch Mode" };
const names = { claude: "Claude", openai: "OpenAI", gemini: "Gemini" };
/** A sending as `jobs.ts` stores it: a paper for each batch named. */
function sent(provider, batches = ["batch1"]) {
  const counts = { processing: 1, succeeded: 0, errored: 0, canceled: 0, expired: 0 };
  Object.assign(globalThis.__settings, { "openai-api-key": "invented", "gemini-api-key": "invented" });
  const job = {
    version: 1,
    id: "zn-1",
    provider,
    ai: `${names[provider]} (m)`,
    mode: "paper",
    created: "2026-12-26T08:00:00.000Z",
    title: "Matrix",
    model: "m",
    choice: { instruction: "Look.", columns: ["A"], comment: { language: "English" }, thinking: "default" },
    papers: batches.map((batchId, i) => ({ itemID: i + 1, attachmentID: i + 101, label: "Author", parts: 1, batchId })),
    batches: Object.fromEntries(batches.map((id) => [id, { status: "in_progress", counts }])),
  };
  stored.set(BATCH, JSON.stringify(job));
}
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
const refusal = (status) => reply({ error: { message: "invented refusal" } }, status);
/** How each service says that a batch is still running, or has ended. */
const running = {
  claude: { processing_status: "in_progress", request_counts: {} },
  openai: { status: "in_progress", request_counts: {} },
  gemini: { metadata: { state: "BATCH_STATE_RUNNING" } },
};
const ended = {
  claude: { processing_status: "ended", request_counts: {} },
  openai: { status: "completed", request_counts: {} },
  gemini: { done: true, metadata: { state: "BATCH_STATE_SUCCEEDED" } },
};
let cancels;
/** Answers a cancel, and any other request. */
function services(cancel, check) {
  cancels = 0;
  globalThis.fetch = async (url) => {
    if (!/[/:]cancel$/.test(url)) return check(url);
    cancels += 1;
    return cancel(url);
  };
}
const nonetwork = () => {
  throw new TypeError("NetworkError when attempting to fetch resource.");
};

for (const provider of ["claude", "openai", "gemini"]) {
  /** The window with a batch waiting; it asks at once how far the batch has got. */
  const waiting = async () => {
    sent(provider);
    services(nonetwork, () => reply(running[provider]));
    const w = await open("batch");
    assert.equal(w.jobs().length, 1);
    return w;
  };

  test(`${provider}: forgetting a batch that is canceled asks once`, async () => {
    const w = await waiting();
    services(
      () => reply(running[provider]),
      () => reply(running[provider]),
    );
    await w.press("Forget");
    assert.deepEqual([questions.length, cancels, stored.has(BATCH), w.jobs().length], [1, 1, false, 0]);
  });

  test(`${provider}: one that has ended is forgotten without another question`, async () => {
    for (const [cancel, check] of [
      [() => refusal(400), () => reply(ended[provider])],
      [() => refusal(409), () => reply(ended[provider])],
    ]) {
      questions = [];
      const w = await waiting();
      services(cancel, check);
      await w.press("Forget");
      assert.deepEqual([questions.length, stored.has(BATCH), w.jobs().length], [1, false, 0]);
    }
  });

  test(`${provider}: one that cannot be canceled is kept, or forgotten when the person says so`, async () => {
    const unreached = `${apis[provider]} could not be reached. Check the connection, then try again.`;
    const refused = `${apis[provider]}: invented refusal`;
    const unknown =
      `${apis[provider]} does not know this batch. It may have been sent with another account's key, or no longer be ` +
      "kept there.";
    for (const [cancel, check, key, why] of [
      [nonetwork, nonetwork, "invented", unreached],
      [nonetwork, nonetwork, "", `${names[provider]} has no API key in Ze-Notes' settings.`],
      [() => refusal(500), () => reply(running[provider]), "invented", refused],
      [() => refusal(401), () => refusal(401), "invented", refused],
      [() => refusal(403), () => refusal(403), "invented", refused],
      [() => refusal(404), nonetwork, "invented", unknown],
      [() => refusal(400), () => refusal(404), "invented", unknown],
    ]) {
      [questions, agreed] = [[], false];
      const w = await waiting();
      globalThis.__settings[`${provider}-api-key`] = key;
      services(cancel, check);
      const before = stored.get(BATCH);
      await w.press("Forget");
      const told = `The batch could not be canceled: ${why}`;
      const question =
        `${told}\n\nIt may go on and be billed, and its answers will not be read here.\n\n` + "Forget it all the same?";
      assert.deepEqual(questions.slice(1), [question]);
      assert.deepEqual([stored.get(BATCH), w.jobs().length, w.status()], [before, 1, `Not forgotten. ${told}`]);

      [questions, agreed] = [[], true];
      await w.press("Forget");
      assert.deepEqual([questions.length, stored.has(BATCH), w.jobs().length], [2, false, 0]);
    }
  });

  test(`${provider}: while a paper is sent, the service's own name is said`, async () => {
    const choice = { "reading-provider": provider, "reading-batch-api": "true" };
    Object.assign(globalThis.__settings, choice, { [`${provider}-api-key`]: "invented", [`${provider}-model`]: "m" });
    const w = await open("batch");
    const said = [];
    globalThis.fetch = async () => {
      said.push(w.status());
      return reply({ id: "b", name: "b", ...running[provider] });
    };
    await w.click("run");
    assert.equal(said[0], `Preparing paper 1 of 3, Author 1: Sending it to ${apis[provider]}…`);
    // The service's own limit, wherever it is said
    const hours = provider === "gemini" ? 48 : 24;
    assert.equal(w.$("batch-api-time").textContent, `half price, within ${hours} hours`);
    assert.ok(w.$("settings-summary").textContent.endsWith(" · one batch per paper"));
    assert.ok(w.status().includes(` The answers come within ${hours} hours. `), w.status());
  });
}

test("one batch of several that cannot be canceled is said, and the others are canceled", async () => {
  sent("claude", ["batch1", "batch2", "batch3"]);
  const check = () => reply(running.claude);
  services(nonetwork, check);
  const w = await open("batch");
  const canceling = { processing_status: "canceling", request_counts: {} };
  services((url) => (url.includes("batch2") ? refusal(500) : reply(canceling)), check);
  await w.press("Forget");
  assert.match(questions[1], /^1 of the 3 batches could not be canceled: Claude's Batch API: invented refusal\n/);
  const states = Object.values(JSON.parse(stored.get(BATCH)).batches).map((b) => b.status);
  assert.deepEqual([cancels, states], [3, ["canceling", "in_progress", "canceling"]]);
});

/** Claude's answers, ended: paper 1 has one cut off (`first`), paper 2 a whole one. Returns the PDFs that have a pass. */
function cutoff(first = '[{"quote": "word') {
  sent("claude", ["batch1", "batch1"]);
  const text = "word ".repeat(100);
  globalThis.__pages = [0, 1].map((i) => ({ pageIndex: i, label: `${i + 1}`, text, viewBox: [0, 0, 1, 1] }));
  const row = (paper, answer) => ({
    custom_id: `p10${paper}_0_1`,
    result: { type: "succeeded", message: { content: [{ type: "text", text: answer }] } },
  });
  const rows = [row(1, first), row(2, "[]")].map((r) => JSON.stringify(r)).join("\n");
  globalThis.fetch = async (url) =>
    url.endsWith("results")
      ? new Response(rows)
      : reply({ ...ended.claude, results_url: "https://trial.invalid/results" });
  return () =>
    [...stored.keys()]
      .filter((key) => /^reading-pass.*PDF/.test(key))
      .map((key) => key.split("/").at(-1))
      .sort();
}
const done = () => JSON.parse(stored.get(BATCH)).papers.map((p) => Boolean(p.done));

test("a key emptied while answers are read: a paper with one cut off waits, and is read once there is a key", async () => {
  const passes = cutoff();
  const { fetch } = globalThis;
  globalThis.fetch = async (url) => {
    if (url.endsWith("results")) globalThis.__settings["claude-api-key"] = "";
    return fetch(url);
  };
  const w = await open("batch");
  assert.deepEqual([asked, done(), passes()], [[], [false, true], ["PDF2"]]);
  const nokey = "Claude has no API key in Ze-Notes' settings.";
  const message = `Not read yet: an answer was cut off and has to be asked again. ${nokey}`;
  const row = w.$("paper-rows").children[0];
  assert.ok(row.all().some((e) => e.textContent === message));

  await w.press("Check now");
  assert.deepEqual([w.jobstate(), done()], [`Could not be checked: ${nokey}`, [false, true]]);

  globalThis.__settings["claude-api-key"] = "invented";
  globalThis.fetch = fetch;
  await w.press("Check now");
  // Both halves, once; then the sending is forgotten, all its papers read.
  assert.deepEqual([asked.length, stored.has(BATCH), passes()], [2, false, ["PDF1", "PDF2"]]);
});

test("a key emptied after a part was asked again: the paper counts as read, and nothing is paid for twice", async () => {
  const passes = cutoff();
  onask = () => (globalThis.__settings["claude-api-key"] = "");
  await open("batch");
  assert.deepEqual([asked.length, stored.has(BATCH), passes()], [2, false, ["PDF1", "PDF2"]]);
});

/** A page whose passages can be found. */
const pageOf = (pageIndex, text) => ({
  ...{ pageIndex, label: `${pageIndex + 1}`, text, viewBox: [0, 0, 1, 1] },
  chars: [...text].map((c, i) => ({ c, rect: [i, 0, i + 1, 1] })),
});
/** `cutoff`, where paper 1's answer had one whole passage, on its first page, before it was cut off. */
function halves() {
  const passes = cutoff('[{"quote": "Passage 0 here.", "column": "A", "summary": "s"}, {"quote": "word');
  globalThis.__pages = [0, 1].map((i) => pageOf(i, `Passage ${i} here. ${"word ".repeat(100)}`));
  return passes;
}
/** The passes kept for a PDF. */
function passesOf(key) {
  const found = [...stored].find(([k]) => k.startsWith("reading-pass") && k.endsWith(key));
  return found ? JSON.parse(found[1]).runs : [];
}
const quotes = (run) => run?.items.map((item) => item.found.quote);

test("a part cut off that cannot be asked again: the paper waits, and only what failed is asked again", async () => {
  const passes = halves();
  onask = () => {
    if (asked.length !== 1) throw new Error("too many requests");
  };
  const w = await open("batch");
  // The first half is answered, and stored; the second is not.
  assert.deepEqual([asked.length, done(), passes()], [2, [false, true], ["PDF2"]]);
  assert.deepEqual(JSON.parse(stored.get(BATCH)).papers[0].asked, { "0-0": "[]" });
  const why = "An answer was cut off, and asking again failed: too many requests.";
  const message = `Not read yet: ${why}`;
  const row = w.$("paper-rows").children[0];
  assert.ok(row.all().some((e) => e.textContent === message));
  assert.ok(w.jobstate().endsWith(`Not read yet: Author: ${why}`), w.jobstate());

  // Not every minute: it may cost
  await globalThis.__tab.controller.checkJob("zn-1", { onProgress() {}, onPaper() {} });
  assert.deepEqual([asked.length, questions], [2, []]);

  // It fails again, and the person says no
  questions = ["none"];
  await w.press("Check now");
  assert.deepEqual([asked.length, questions.length, done(), passes()], [3, 2, [false, true], ["PDF2"]]);
  assert.match(
    questions[1],
    /^Author: An answer was cut off.*\n\nRead what was answered, and leave out the rest for good\?/,
  );

  onask = () => {};
  await w.press("Check now");
  assert.deepEqual([asked.length, stored.has(BATCH), passes()], [4, false, ["PDF1", "PDF2"]]);
  assert.deepEqual([passesOf("PDF1")[0].problems, questions.length], [[], 2]);
});

test("the person can do without what cannot be asked again: what did arrive is kept", async () => {
  const passes = halves();
  onask = () => {
    throw new Error("model not found");
  };
  const w = await open("batch");
  assert.deepEqual([asked.length, done(), passes()], [2, [false, true], ["PDF2"]]);
  await w.press("Check now");
  assert.deepEqual([asked.length, questions.length, stored.has(BATCH)], [4, 1, false]);
  const [run] = passesOf("PDF1");
  assert.deepEqual([quotes(run), run.problems.length], [["Passage 0 here."], 2]);
});

test("asked directly, what did arrive of an answer cut off is kept when its halves fail", async () => {
  globalThis.__pages = [0, 1].map((i) => pageOf(i, `Passage ${i} here.`));
  save("Mine");
  globalThis.__settings["reading-provider"] = idof("Mine");
  const { __ask } = globalThis;
  globalThis.__ask = (url) => {
    __ask(url);
    if (asked.length > 1) throw new Error("too many requests");
    return '[{"quote": "Passage 1 here.", "column": "A", "summary": "s"}, {"quote": "Pass';
  };
  const w = await open("pdf");
  await w.click("run");
  const [run] = passesOf("PDF1");
  assert.deepEqual([asked.length, quotes(run), run?.problems.length], [3, ["Passage 1 here."], 2]);
});

test("a PDF that does not open, or a pass that cannot be stored: the answers are kept for later", async () => {
  const { __reader, __query } = globalThis;
  const shut = () => {
    throw new Error("The PDF did not finish loading.");
  };
  const full = (sql, [key, value]) => {
    if (sql.startsWith("INSERT") && key.startsWith("reading-pass")) throw new Error("disk full");
    return __query(sql, [key, value]);
  };
  for (const [broken, why] of [
    [{ __reader: shut }, /did not finish loading/],
    [{ __query: full }, /disk full/],
  ]) {
    stored.clear();
    const passes = cutoff();
    Object.assign(globalThis, broken);
    const w = await open("batch");
    assert.deepEqual([done(), passes()], [[false, false], []]);
    assert.match(w.jobstate(), why);
    Object.assign(globalThis, { __reader, __query });
    await w.press("Check now");
    assert.deepEqual([stored.has(BATCH), passes(), questions], [false, ["PDF1", "PDF2"], []]);
  }
});

test("a window closed while the answers are read loses none", async () => {
  cutoff();
  forSelection(globalThis.__selection);
  const closed = () => {
    throw new TypeError("can't access dead object");
  };
  await globalThis.__tab.controller.checkJob("zn-1", { onProgress: closed, onPaper: closed });
  assert.deepEqual([stored.has(BATCH), passesOf("PDF1").length, passesOf("PDF2").length], [false, 1, 1]);
});

test("an ended batch whose answers are not found, without a reason, is not taken as read", async () => {
  // A name of its own: which papers wait is remembered until Zotero stops.
  sent("gemini", ["batches/none"]);
  globalThis.fetch = async () => reply(ended.gemini);
  const w = await open("batch");
  assert.deepEqual([done(), passesOf("PDF1")], [[false], []]);
  assert.match(w.jobstate(), /The batch gave no answer for some pages, and no reason\./);
  await w.press("Check now");
  assert.deepEqual([stored.has(BATCH), questions], [true, []]);
});

test("a batch that failed, with its reason, is over, and the window says so", async () => {
  sent("openai");
  globalThis.fetch = async () => reply({ status: "failed", errors: { data: [{ message: "invalid model" }] } });
  const w = await open("batch");
  assert.deepEqual([stored.has(BATCH), passesOf("PDF1")], [false, []]);
  assert.match(w.status(), /^A batch has ended without answers: .*invalid model/);
});

test("answers for other pages than the PDF would be cut into now are read all the same", async () => {
  sent("claude");
  globalThis.__pages = [0, 1, 2].map((i) => pageOf(i, `Passage ${i} here. ${"word ".repeat(3000)}`));
  const row = (pages, i) => {
    const text = JSON.stringify([{ quote: `Passage ${i} here.`, column: "A", summary: "s" }]);
    return JSON.stringify({
      custom_id: `p101_${pages}`,
      result: { type: "succeeded", message: { content: [{ type: "text", text }] } },
    });
  };
  const rows = [row("0_0", 0), row("1_2", 2)].join("\n");
  globalThis.fetch = async (url) =>
    url.endsWith("results")
      ? new Response(rows)
      : reply({ ...ended.claude, results_url: "https://trial.invalid/results" });
  await open("batch");
  const [run] = passesOf("PDF1");
  assert.deepEqual([quotes(run), run?.problems], [["Passage 0 here.", "Passage 2 here."], []]);
  assert.deepEqual([asked, stored.has(BATCH)], [[], false]);
});

test("a batch the account does not know is kept and said, and does not hold back the others", async () => {
  sent("openai", ["batch1", "batch2"]);
  const body = { choices: [{ message: { content: "[]" } }] };
  globalThis.fetch = async (url) => {
    if (url.includes("batch1")) return refusal(404);
    if (url.includes("file-out")) return reply({ custom_id: "p102_0_0", response: { status_code: 200, body } });
    return reply({ ...ended.openai, output_file_id: "file-out" });
  };
  const w = await open("batch");
  assert.deepEqual([done(), passesOf("PDF2").length], [[false, true], 1]);
  assert.match(w.jobstate(), /^Could not be checked: OpenAI's Batch API does not know this batch\. It may have been/);
});

test("a batch that cannot be canceled does not hold back the others", async () => {
  sent("claude", ["batch1", "batch2"]);
  const check = () => reply(running.claude);
  services(nonetwork, check);
  const w = await open("batch");
  const canceling = { processing_status: "canceling", request_counts: {} };
  services((url) => (url.includes("batch1") ? refusal(500) : reply(canceling)), check);
  await w.press("Cancel");
  const states = Object.values(JSON.parse(stored.get(BATCH)).batches).map((b) => b.status);
  assert.deepEqual(states, ["in_progress", "canceling"]);
  assert.equal(w.status(), "Not canceled: Claude's Batch API: invented refusal");
});

test("a batch sent that could not be noted down is said, and noted with the next", async () => {
  Object.assign(globalThis.__settings, { "reading-provider": "claude", "reading-batch-api": "true" });
  const { __query } = globalThis;
  let refused = false;
  globalThis.__query = (sql, [key, value]) => {
    if (!refused && sql.startsWith("INSERT") && key.startsWith("reading-claude-batch/")) {
      refused = true;
      throw new Error("database is locked");
    }
    return __query(sql, [key, value]);
  };
  let made = 0;
  globalThis.fetch = async (url, init) =>
    reply({ ...running.claude, id: init?.method === "POST" ? `b${(made += 1)}` : "b" });
  const w = await open("batch");
  await w.click("run");
  const why = "Ze-Notes could not note it down (batch b1): database is locked";
  const row = w.$("paper-rows").children[0];
  assert.ok(row.all().some((e) => e.textContent === `Not read: Sent to Claude's Batch API, but ${why}`));
  const [job] = await globalThis.__tab.controller.jobs();
  const batches = ["b1", "b2", "b3"];
  assert.deepEqual([job.papers.map((p) => p.batchId), Object.keys(job.batches)], [batches, batches]);
});

/** Sends the three papers to Claude; the writings of the job's record that `refused` says fail. What is kept after. */
async function sendwhile(refused, mode) {
  const settings = { "reading-provider": "claude", "reading-batch-api": "true", "reading-batch-send": mode };
  Object.assign(globalThis.__settings, settings);
  Zotero.Promise = { delay: async () => {} };
  const { __query } = globalThis;
  let [tried, made] = [0, 0];
  globalThis.__query = (sql, [key, value]) => {
    const isRecord = sql.startsWith("INSERT") && key.startsWith("reading-claude-batch/");
    if (isRecord && refused((tried += 1))) throw new Error("database is locked");
    return __query(sql, [key, value]);
  };
  globalThis.fetch = async (url, init) =>
    reply({ ...running.claude, id: init?.method === "POST" ? `b${(made += 1)}` : "b" });
  const w = await open("batch");
  await w.click("run");
  await settle();
  const [job] = await globalThis.__tab.controller.jobs();
  return { w, made, kept: job?.papers.map((p) => p.batchId) };
}

test("the last batch sent, when it could not be noted down, is noted at the end", async () => {
  const { made, kept } = await sendwhile((n) => n === 3, "paper");
  assert.deepEqual([made, kept], [3, ["b1", "b2", "b3"]]);
});

test("one batch for all that could not be noted down at first is noted, and no failure is said", async () => {
  const { w, made, kept } = await sendwhile((n) => n === 1, "together");
  assert.deepEqual([made, kept], [1, ["b1", "b1", "b1"]]);
  assert.match(w.status(), /^Sent 3 papers\. .*open it again within 4 weeks/);
});

test("one that can never be noted down is said, with its id", async () => {
  const { w, kept } = await sendwhile(() => true, "together");
  assert.equal(kept, undefined);
  assert.match(w.status(), /could not note it down \(batch b1\): database is locked/);
});

test("pdf: a pass says which batch API it came through", async () => {
  const settings = { ai: "x", columns: ["A"], instruction: "Look.", systemPrompt: "", chunkChars: 1, maxPerChunk: 1 };
  for (const [aiId, name] of [...Object.entries(apis), [undefined, apis.claude]]) {
    globalThis.__tab = null;
    const w = await open("pdf");
    const run = {
      ...{ version: 2, id: "1", date: "2026-12-26T08:00:00.000Z", ai: "x", instruction: "Look.", columns: ["A"] },
      ...{ settings: { ...settings, aiId, batchId: "b1" }, items: [], missing: [], problems: [], saved: [] },
    };
    globalThis.__tab.controller.run = async () => run;
    await w.click("run");
    const texts = w
      .$("settings")
      .all()
      .map((e) => e.textContent);
    assert.ok(texts.includes(`as a batch, through ${name} (b1)`), texts.join(" | "));
  }
});
