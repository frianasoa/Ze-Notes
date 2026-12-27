// The settings page: the order of its sections, the language used shown as chosen, the browser bridge's token, the words of
// "My AIs", and one place for the fields of every section.
//   node --test src/Core/test/settings.test.mjs
// The settings' own files, put together by their own code; see Ai/test/page.mjs for what is stood in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";
import { Element, clear, engine, file, parse, pref, setkey, setpref, settings, world } from "../Ai/test/page.mjs";

const { ZPrefs } = engine;
const PARTS = [
  ...["table-display", "namespaces", "subcollections", "contextmenu-display", "translation", "tesseract"],
  ...["my-ais", "keys", "mcp", "bridge", "dropbox"],
];
const TOKEN = "invented-token";

globalThis.ChromeUtils = { importESModule: () => ({ OS: {} }) };
globalThis.__ZPrefs = ZPrefs;
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as Tesseract } from "./Ocr/Tesseract";
      export { default as Languages } from "./Translation/Languages";`,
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
        b.onResolve({ filter: /\/(ZPrefs|Ai)$/ }, ({ path }) => ({ path: path.split("/").at(-1), namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
          contents: `export default ${path === "ZPrefs" ? "globalThis.__ZPrefs" : "{}"};`,
        }));
      },
    },
  ],
});
const { Tesseract, Languages } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

beforeEach(() => clear());

/** The page with all its sections, as `prefs.js` puts them in it. `installed`: the languages of Tesseract, null without it. */
async function wholepage({ installed = { eng: "English", fra: "French" } } = {}) {
  const page = { copied: [], renewed: 0, asked: [], agreed: false };
  const body = new Element("body", page);
  parse(file("prefs.xhtml"), body, page);
  const create = (tag) => {
    const element = new Element(tag, page);
    // The title of a section is put in the page as HTML.
    if (tag === "label") {
      Object.defineProperty(element, "innerHTML", {
        set: (html) => void (element.textContent = html.replace(/<\/?h2>/g, "")),
      });
    }
    return element;
  };
  const Core = {
    ZPrefs,
    Translation: { Languages },
    Ocr: {
      Tesseract: {
        ...Tesseract,
        languages: async () => {
          if (!installed) throw new Error("No folder");
          return { ...installed };
        },
      },
    },
    Bridge: {
      token: async () => TOKEN,
      regenerateToken: async () => void (page.renewed += 1),
      restart: async () => {},
      rules: () => [],
      setRules() {},
      capabilities: () => ["read", "write"],
      status: () => ({ state: "stopped" }),
    },
  };
  const window = vm.createContext({
    document: {
      createElement: create,
      getElementById: (id) => body.querySelector(`#${id}`),
      querySelector: (selector) => body.querySelector(selector),
      querySelectorAll: (selector) => body.querySelectorAll(selector),
      importNode: (node) => node,
    },
    DOMParser: class {
      parseFromString(xml) {
        const root = new Element("root", page);
        parse(xml, root, page);
        const elements = root.children;
        assert.equal(elements.length, 1);
        return { documentElement: { childNodes: [...elements[0].nodes] } };
      }
    },
    fetch: async (path) => ({ text: async () => file(path.split("/preferences/")[1]) }),
    console: { error: assert.fail },
    confirm: (question) => {
      page.asked.push(question);
      return page.agreed;
    },
    setTimeout() {},
    Zotero: {
      AppBase: { rootURI: "", Engine: { Core } },
      Utilities: { Internal: { copyTextToClipboard: (text) => void page.copied.push(text) } },
      log() {},
    },
  });
  window.window = window;
  vm.runInContext(file("prefs.js"), window);
  const pane = window.ZeNotes_Preferences;
  await pane.include();
  pane.inittranslationlanguage();
  await pane.inittesseractlanguage();
  await pane.initvalues();
  await window.ZeNotes_Bridge.init();
  return Object.assign(page, {
    ...{ body, window, bridge: window.ZeNotes_Bridge },
    chosen: (key) => body.querySelector(`[data-key=${key}]`).chosen?.textContent,
  });
}

test("the table's own sections come first, then what uses a service, then what connects from outside", async () => {
  const { body } = await wholepage();
  const boxes = body.querySelectorAll("groupbox");
  assert.deepEqual(
    boxes.map((box) => box.getAttribute("include")),
    PARTS.map((part) => `parts/${part}.xhtml`),
  );
  assert.deepEqual(
    boxes.map((box) => box.children[0].textContent),
    [
      ...["Table display", "Namespaces", "Subcollections", "Context menu display", "Translation", "Tesseract"],
      ...["My AIs", "API keys", "AI programs (MCP)", "Browser bridge", "Dropbox"],
    ],
  );
});

test("the language used is shown as chosen, and nothing is stored by showing it", async () => {
  const { chosen } = await wholepage();
  assert.deepEqual([chosen("translation-language"), chosen("tesseract-language")], ["English", "English"]);
  assert.equal(world.prefs.size, 0);
});

test("a language chosen before is shown as it is", async () => {
  setpref("translation-language", "mg");
  setpref("tesseract-language", "fra");
  const { chosen } = await wholepage();
  assert.deepEqual([chosen("translation-language"), chosen("tesseract-language")], ["Malagasy", "French"]);
  assert.deepEqual([pref("translation-language"), pref("tesseract-language"), world.prefs.size], ["mg", "fra", 2]);
});

test("the language of Tesseract is shown without its list, or when it is not in it", async () => {
  assert.equal((await wholepage({ installed: null })).chosen("tesseract-language"), "English");
  assert.equal(
    (await wholepage({ installed: { fra: "French" } })).chosen("tesseract-language"),
    "English (not installed)",
  );
  setpref("tesseract-language", "script/Own");
  assert.equal((await wholepage()).chosen("tesseract-language"), "script/Own (not installed)");
});

test("the bridge's token is hidden, and can be copied without being renewed", async () => {
  const page = await wholepage();
  const field = page.body.querySelector("#bridge-token");
  const mcp = page.body.querySelector("#mcp-token");
  assert.deepEqual([field.type, field.value], [mcp.type, TOKEN]);
  assert.equal(field.type, "password");
  const button = (label) => field.parentNode.children.find((one) => one.textContent === label);
  await vm.runInContext(button("Copy").getAttribute("onclick"), page.window);
  assert.deepEqual([page.copied, page.renewed], [[TOKEN], 0]);
  await vm.runInContext(button("Regenerate").getAttribute("onclick"), page.window);
  assert.deepEqual([page.asked.length, page.renewed], [1, 0]);
});

test("the bridge's section is laid out by its own rules, and its explanations have a sign and are shown", async () => {
  const { body } = await wholepage();
  // The outer element of a part is left out of the page: a name on it is lost.
  const section = body.querySelector("#bridge-settings");
  assert.ok(section);
  assert.ok(section.querySelector("#bridge-enabled"));
  assert.equal(section.parentNode.getAttribute("tooltip"), "html-tooltip");
  for (const label of section.querySelectorAll("label")) {
    assert.ok(label.title && label.textContent.endsWith("ⓘ"), label.textContent);
  }
});

test("the fields of an AI are in plain words, each explained, and what is used while they are empty is in grey", async () => {
  setkey("claude");
  setpref("custom-ai-url", "https://custom.invalid/");
  const page = await settings();
  const label = (field) => page.at("form").querySelector(`[data-field=${field}]`).querySelector("label");
  assert.equal(label("maxtoken").textContent, "Longest answer ⓘ");
  for (const field of ["maxtoken", "options", "format"]) {
    assert.match(label(field).title, /Example/, field);
    assert.ok(label(field).textContent.endsWith("ⓘ"), field);
  }
  const { empty } = engine.Ai.MyAis.services().find(({ id }) => id === "claude");
  await page.press("Claude", "edit");
  for (const field of ["systemmessage", "userprompt"]) {
    assert.deepEqual([page.at(field).value, page.at(field).placeholder], ["", empty[field]]);
  }
  await page.press("Custom AI (default)", "edit");
  for (const field of ["systemmessage", "userprompt", "format"]) {
    assert.equal(page.at(field).value, "");
    assert.ok(page.at(field).placeholder, field);
  }
});

test("the correction by an AI says that the text is sent, and not the picture", () => {
  const rows = file("parts/tesseract.xhtml").split("<tr>");
  const row = rows.find((part) => part.includes("tesseract-correction-ai-model"));
  assert.match(row, /title="[^"]*is sent to the company[^"]*The picture is not sent/);
});

test("the examples of a Custom AI can be used as they are", async () => {
  const { body } = await wholepage();
  const example = (field) => {
    const { title } = body.querySelector(`[data-field=${field}]`).querySelector("label");
    return title.replaceAll("&quot;", '"').split(/Example[^:]*: /)[1];
  };
  const filled = engine.Ai.CustomAI.applyvar(JSON.parse(example("options")), { apikey: "k", model: "m", data: "d" });
  assert.deepEqual([filled.headers.Authorization, filled.body.model], ["Bearer k", "m"]);
  const format = engine.Ai.CustomAI.eval(example("format"), []);
  assert.deepEqual(format({ choices: [{ message: { content: "Fine" } }] }), ["Fine"]);
});

test("the labels of every section have the same width, given in one place", async () => {
  const { body } = await wholepage();
  for (const box of body.querySelectorAll("groupbox")) {
    const part = box.getAttribute("include");
    const tables = box.querySelectorAll("table").filter((table) => !table.id && !table.parentNode.id.endsWith("-form"));
    assert.ok(tables.length || part.includes("my-ais"), part);
    for (const table of tables) assert.ok(table.classList.has("zn-fields"), part);
    for (const [, rule] of file(part).matchAll(/td:first-child \{([^}]*)\}/g)) {
      if (/width/.test(rule)) assert.match(rule, /width: calc\(var\(--zn-label\)/, part);
      assert.doesNotMatch(rule, /nowrap/, part);
    }
  }
});
