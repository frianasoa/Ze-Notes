// The text read in an image is kept when the AI that should correct it fails, and the person is told why.
//   node --test src/Core/Ocr/test/
// Zotero, Tesseract and `fetch` are stood in for; the keys are invented.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const KEY = "trial-0123456789-invented";
const CUSTOM = "custom:custom-ai-settings/My model";
const READ = "Tbe comrnunity paid.";
const WAITING = "Reading the text in the picture, please wait...";
const NOT_CORRECTED = "The text was read, but not corrected.\n\n";
let prefs;
let settings;
let events;
let asked;
let files;
let tesseract;
let answer;
let annotation;

const said = () => events.filter(([what]) => what === "said").map(([, text]) => text);
const dialogs = () => events.filter(([what]) => what === "dialog").map(([, dialog]) => dialog);
/** The text in each dialog opened. */
const shown = () => dialogs().map(({ data }) => data[0]);

const alert = (text) => void events.push(["said", text]);
globalThis.window = { alert };
globalThis.fetch = async (url, options) => {
  asked.push(url);
  return answer(url, options);
};
globalThis.PathUtils = { join: (...parts) => parts.join("/") };
globalThis.IOUtils = { exists: async (path) => path === "/usr/bin/tesseract" };
globalThis.__trial = {
  pref: (name) => prefs[name],
  setting: (name) => settings[name],
};
const image = { getFilePath: () => "note.png", parentItem: {} };
globalThis.Zotero = {
  getMainWindow: () => ({ alert }),
  log: () => {},
  logError: (e) => assert.fail(e),
  getTempDirectory: () => ({ path: "temp" }),
  File: {
    pathToFile: (path) => ({ path }),
    getContentsAsync: async (path) => files.get(path),
  },
  Utilities: { Internal: { exec: async (exe, params) => tesseract(params) } },
  Collections: { get: () => ({ libraryID: 1 }) },
  Items: { getIDFromLibraryAndKey: () => 7, get: (id) => (id === 7 ? image : annotation) },
  Translate: {
    SandboxManager: class {
      sandbox = {};
      eval = (code) => void new Function(code).call(this);
    },
  },
};

const stubs = {
  "../ZPrefs": `export default {
    get: (name, d = "") => globalThis.__trial.pref(name) ?? d,
    getb: async (name, d = "") => globalThis.__trial.pref(name) ?? d,
    set() {},
  };`,
  "../Prefs": `export default { get: async (name) => globalThis.__trial.setting(name) };`,
  "../Crypto": `export default { decrypt: (value) => value };`,
  "../Exporter/PromptFormat": `export default {};`,
  "../Ai/AiNotes": `export default {};`,
  "./AiNotes": `export default {};`,
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as Ocr } from "./Ocr";
      export { default as TextDialog } from "./TextDialog";`,
    resolveDir: fileURLToPath(new URL("../../Actions", import.meta.url)),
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
        b.onResolve({ filter: /.*/ }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { Ocr, TextDialog } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const gives =
  (body, status = 200) =>
  async () => ({ ok: status < 300, status, json: async () => body });
const refuses = (message) => gives({ error: { message } }, 401);
const says = (content) => gives({ choices: [{ message: { content } }] });
const offline = async () => {
  throw new TypeError("NetworkError when attempting to fetch resource.");
};

// The table, drawn: it is told all the texts there are, each time.
const table = { defaultView: { location: { reload() {} } } };
TextDialog.watch("3", table, (texts) => {
  if (texts.length > 0) events.push(["dialog", texts.at(-1)]);
});
/** The sign of waiting over the table: what it said, and whether it is there. */
let waiting;
const context = {
  setLoadingMessage: (message) => void waiting.push(message),
  setIsLoading: (on) => void waiting.push(on),
};
const callers = {
  "a note's image": () =>
    Ocr.ocrnote(
      { data: { service: "Tesseract", context, event: { target: { dataset: { attachmentKey: "ABCD2345" } } } } },
      { collectionid: "3" },
    ),
  "an image annotation": () =>
    Ocr.ocrannotation(
      { data: { service: "Tesseract", context, annotationid: 9, annotationimage: "annotation.png" } },
      { collectionid: "3" },
    ),
};
/** The actions are not awaited by the menu, nor what they start: this waits for as many messages, or dialogs. */
async function read(names, messages = 1) {
  events = [];
  asked = [];
  waiting = [];
  for (const name of [names].flat()) callers[name]();
  const ended = () => said().length >= messages && (messages > 0 || dialogs().length > 0);
  for (const end = Date.now() + 10000; !ended() && Date.now() < end; ) await pause(1);
  // Time for one too many
  await pause(5);
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  prefs = { "tesseract-language": "eng", "tesseract-correction-ai-model": "openai" };
  for (const id of ["openai", "gemini", "deepseek", "claude"]) prefs[`${id}-api-key`] = KEY;
  settings = {
    "custom-ai-settings/My model": JSON.stringify({
      url: "https://custom.invalid/",
      apikey: KEY,
      options: '{"method": "POST", "body": {"data": "${data}"}}',
      format: "(data) => {return [data]}",
    }),
  };
  files = new Map();
  tesseract = ([, output]) => void files.set(`${output}.txt`, READ);
  answer = says("The community paid.");
  annotation = { annotationComment: "Mine", saveTx: async () => {} };
});

for (const caller of Object.keys(callers)) {
  test(`${caller}: a refused correction leaves the text read, and is told after the dialog is open`, async () => {
    for (const [provider, name] of [
      ["openai", "OpenAI"],
      ["gemini", "Gemini"],
      ["deepseek", "DeepSeek"],
      ["claude", "Claude"],
      [CUSTOM, "My model"],
    ]) {
      prefs["tesseract-correction-ai-model"] = provider;
      answer = refuses(`Incorrect API key provided: ${KEY}.`);
      await read(caller);
      assert.deepEqual(shown(), [READ]);
      assert.deepEqual(said(), [
        `${NOT_CORRECTED}${name} gave no answer:\n\nIncorrect API key provided: (key hidden).`,
      ]);
      assert.deepEqual(
        events.map(([what]) => what),
        ["dialog", "said"],
      );
    }
  });

  test(`${caller}: no connection`, async () => {
    answer = offline;
    await read(caller);
    assert.deepEqual(shown(), [READ]);
    assert.deepEqual(said(), [`${NOT_CORRECTED}OpenAI could not be reached. Check the connection, then try again.`]);
  });

  test(`${caller}: an empty answer, or one that is not text, does not replace the text read`, async () => {
    for (const [provider, body, why] of [
      ["openai", { choices: [{ message: { content: " \n" } }] }, "OpenAI gave no answer:\n\nThe answer was empty."],
      ["openai", { choices: [{ message: { content: null } }] }, "OpenAI gave no answer:\n\nThe answer was empty."],
      ["gemini", { promptFeedback: {} }, "Gemini gave no answer:\n\nThe answer was empty."],
      ["claude", { content: [] }, "Claude gave no answer:\n\nThe answer was empty."],
      [CUSTOM, { text: "The" }, "My model gave no answer:\n\nWhat came back was not text."],
    ]) {
      prefs["tesseract-correction-ai-model"] = provider;
      answer = gives(body);
      await read(caller);
      assert.deepEqual([shown(), said()], [[READ], [NOT_CORRECTED + why]]);
    }
  });

  test(`${caller}: settings that are gone, or a missing key, are told too`, async () => {
    settings = {};
    prefs["tesseract-correction-ai-model"] = CUSTOM;
    await read(caller);
    assert.deepEqual([shown(), asked], [[READ], []]);
    const gone = `"My model" is no longer saved in Ze Notes' settings. Choose another there.`;
    assert.deepEqual(said(), [`${NOT_CORRECTED}My model gave no answer:\n\n${gone}`]);

    prefs = { "tesseract-correction-ai-model": "openai" };
    answer = refuses("You didn't provide an API key.");
    await read(caller);
    assert.deepEqual(shown(), [READ]);
    assert.deepEqual(said(), [`${NOT_CORRECTED}There is no key for OpenAI. Add one in Zotero: Settings, Ze Notes.`]);
  });

  test(`${caller}: a good correction is shown, and nothing is said`, async () => {
    await read(caller, 0);
    assert.deepEqual([shown(), said(), asked.length], [["The community paid."], [], 1]);
  });

  test(`${caller}: without a correction set, no service is asked`, async () => {
    prefs["tesseract-correction-ai-model"] = "";
    await read(caller, 0);
    assert.deepEqual([shown(), said(), asked], [[READ], [], []]);
  });

  test(`${caller}: when Tesseract fails there is nothing to show`, async () => {
    tesseract = () => {
      throw new Error("Tesseract could not read it.");
    };
    await read(caller);
    assert.deepEqual(shown(), []);
    assert.deepEqual(said(), ["The text in the picture could not be read.\n\nTesseract could not read it."]);
    assert.deepEqual(asked, []);
    assert.deepEqual(waiting, [WAITING, true, false]);
  });

  test(`${caller}: without Tesseract, it says what to install`, async () => {
    const { exists } = IOUtils;
    IOUtils.exists = async () => false;
    try {
      await read(caller);
    } finally {
      IOUtils.exists = exists;
    }
    assert.deepEqual([shown(), said().length, asked], [[], 1, []]);
    assert.match(said()[0], /^Tesseract was not found on this computer\./);
    assert.match(said()[0], /https:\/\/tesseract-ocr\.github\.io/);
    assert.deepEqual(waiting, [WAITING, true, false]);
  });

  test(`${caller}: the table says that it is being read, until the text is there`, async () => {
    prefs["tesseract-correction-ai-model"] = "";
    await read(caller, 0);
    assert.deepEqual([shown(), waiting], [[READ], [WAITING, true, false]]);
  });
}

test("a sentence on several lines of the page is one line, and the other lines stay", async () => {
  prefs["tesseract-correction-ai-model"] = "";
  tesseract = async ([, output]) =>
    void files.set(
      `${output}.txt`,
      "Twenty-\nsix came on the day of our\r\nvisit. The rain,\nof course.\nAnother day.\nl'\u00c9cole\n\u00e9tait\n\nTable 1\n100\n",
    );
  await read("an image annotation", 0);
  assert.deepEqual(shown(), [
    "Twenty-six came on the day of our visit. The rain, of course.\nAnother day.\nl'\u00c9cole \u00e9tait\nTable 1\n100\n",
  ]);
});

test("an image without text is not sent to be corrected", async () => {
  tesseract = ([, output]) => void files.set(`${output}.txt`, " \n\f");
  answer = refuses("Nothing to correct.");
  for (const caller of Object.keys(callers)) {
    await read(caller, 0);
    assert.deepEqual([asked.length, dialogs().length, said()], [0, 1, []]);
  }
});

test("two images read at once each keep their own text and message", async () => {
  const texts = { "note.png": "First.", "annotation.png": "Second." };
  tesseract = ([file, output]) => void files.set(`${output}.txt`, texts[file]);
  answer = async (_, { body }) => {
    const first = body.includes("First.");
    while (first && dialogs().length === 0) await pause(1);
    return first ? refuses("Too long.")() : says("Second, corrected.")();
  };
  await read(Object.keys(callers));
  assert.deepEqual(shown(), ["Second, corrected.", "First."]);
  assert.deepEqual(said(), [`${NOT_CORRECTED}OpenAI gave no answer:\n\nToo long.`]);
});

test("the text that was not corrected can be added to the annotation", async () => {
  answer = offline;
  await read("an image annotation");
  const [{ data, save }] = dialogs();
  await save(data[0]);
  assert.equal(annotation.annotationComment, `Mine\n\n<b>[[OCR]]</b>\n${READ}\n`);
});
