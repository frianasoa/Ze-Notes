// A reply that holds no translation is an error, told once: never a text to add to a note.
//   node --test "src/Core/Translation/test/*.test.mjs"
// Google.ts, DeepL.ts, the actions of the table's menus and the bridge's commands themselves; `fetch`, Zotero, the
// settings and the dialog are stood in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "../ZPrefs": `export default {
    get: (key, d = "") => (key === "translation-language" ? "en" : d),
    getb: async () => globalThis.__key,
  };`,
  "./TextDialog": `export default {
    open(_, title, data, save) {
      globalThis.__offered.push([title, data]);
      globalThis.__save = save;
    },
    addtonote: async (id, title, html) => void globalThis.__added.push(html),
  };`,
  "../Ai/AiNotes": `export default {
    cellnote: async (_, html) => (globalThis.__added.push(html), { id: 1 }),
  };`,
  "./AiPrompt": `export default { resolvetarget: (_, { target }) => target };`,
  "../Ai": `export default { Providers: { configs: {} }, CustomAI: { settinglist: async () => ({}) } };`,
  "./changes": `export default { push() {} };`,
};
const empty = ["./NoteActions", "../Utils"];
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as DeepL } from "./DeepL";
      export { default as Google } from "./Google";
      export { default as Translate } from "../Actions/Translate";
      export { catalogue, start } from "../Bridge/commands";`,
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
        b.onResolve({ filter: /^\.\.?\// }, ({ path }) =>
          stubs[path] || empty.includes(path) ? { path, namespace: "stub" } : undefined,
        );
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
          contents: stubs[path] ?? "export default {};",
        }));
      },
    },
  ],
});
const { DeepL, Google, Translate, catalogue, start } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

let reply;
let said;
let states;
globalThis.Zotero = {
  getMainWindow: () => ({ alert: (text) => void said.push([text, states.at(-1)]) }),
  logError: () => {},
  Utilities: { randomString: () => "JOB" },
};
beforeEach(() => {
  [said, states] = [[], []];
  globalThis.__offered = [];
  globalThis.__added = [];
  globalThis.__key = "invented-key";
  globalThis.fetch = async () => new Response(typeof reply === "string" ? reply : JSON.stringify(reply));
});
const settle = () => new Promise((r) => setTimeout(r, 20));
const UNKNOWN = "The reply holds no translation.";
const EMPTY = "The translation is empty.";

const deepl = (...texts) => ({ translations: texts.map((text) => ({ detected_source_language: "FR", text })) });
const withkey = (...texts) => ({ data: { translations: texts.map((translatedText) => ({ translatedText })) } });

test("a good reply gives the same text as before", async () => {
  for (const [service, given, texts] of [
    [Google, [[["Hello.", "Salut.", null, null, 10]], null, "fr"], ["Hello."]],
    [
      Google,
      [
        [
          ["One. ", "Un. "],
          ["Two.", "Deux."],
        ],
        null,
        "fr",
      ],
      ["One.  Two."],
    ],
    [
      Google,
      [
        [
          ["One. ", "Un. "],
          [null, null, null, "translit"],
        ],
        null,
        "fr",
      ],
      ["One.  "],
    ],
    [Google, withkey("Hello."), ["Hello."]],
    [Google, withkey("One.", "Two."), ["One. Two."]],
    [DeepL, deepl("Hello."), ["Hello."]],
    [DeepL, deepl("One.", "", "Two."), ["One.", "", "Two."]],
  ]) {
    reply = given;
    assert.deepEqual(await service.translate("Salut.", "en"), texts);
  }
});

/** Google with a key, as it treats what it is sent: its answer to HTML is HTML, whose signs it writes otherwise. */
function google(translated = (text) => text) {
  const sent = [];
  const SIGNS = { "&": "&amp;", "'": "&#39;", '"': "&quot;", "<": "&lt;", ">": "&gt;" };
  const plain = (html) =>
    html.replace(/&(amp|lt|gt|quot|#39);/g, (sign) => Object.entries(SIGNS).find(([, written]) => written === sign)[0]);
  const write = (text) => translated(plain(text)).replace(/[&'"<>]/g, (sign) => SIGNS[sign]);
  globalThis.fetch = async (_, { body }) => {
    const { q, format = "html" } = JSON.parse(body);
    sent.push(format);
    const tags = /(<\/?[a-z][^<>]*>)/i;
    const answer = q.split(tags).map((part) => (tags.test(part) ? part : write(part)));
    return new Response(JSON.stringify(withkey(format === "html" ? answer.join("") : translated(q))));
  };
  return sent;
}

test("with a key, Google's answer has the signs of the text, each read once", async () => {
  const sent = google();
  for (const text of [
    `It's "R&D": a < b, c > d, x<y and p<0.05.`,
    "Typed as such: &amp; &lt;b&gt; &#39; &amp;amp;",
    "One line.\nAnother.",
  ]) {
    assert.deepEqual(await Google.translate(text, "en"), [text]);
  }
  assert.deepEqual(sent, ["text", "text", "text"]);
});

test("the tags of a comment are kept, and the signs around them are right too", async () => {
  const sent = google((text) => text.toUpperCase());
  const comment = `<b>[[Mine]]</b> it's "r&d", a < b, &amp; H<sub>2</sub>O`;
  assert.deepEqual(await Google.translate(comment, "en"), [`<b>[[MINE]]</b> IT'S "R&D", A < B, &AMP; H<sub>2</sub>O`]);
  assert.deepEqual(sent, ["html"]);
});

test("without a key, Google is asked once, at the address that needs none", async () => {
  const asked = [];
  reply = [[["Hello.", "Salut."]]];
  globalThis.fetch = async (url) => (asked.push(new URL(url).host), new Response(JSON.stringify(reply)));
  for (const none of ["", " "]) {
    globalThis.__key = none;
    assert.deepEqual(await Google.translate("Salut.", "en"), ["Hello."]);
  }
  assert.deepEqual(asked, ["translate.googleapis.com", "translate.googleapis.com"]);
});

const PAGE = "<!DOCTYPE html><html><body>Sign in</body></html>";
const wrong = [
  ...[
    {},
    null,
    "[]",
    [[null]],
    [["Hello."]],
    ["Hello."],
    { error: "x" },
    { data: {} },
    withkey(null),
    deepl("Hello."),
  ].map((given) => ["Google", given, UNKNOWN]),
  ...[
    {},
    null,
    [],
    { message: "Wrong" },
    { translations: "Hello." },
    deepl(null),
    deepl("Hello.", 3),
    withkey("Hello."),
  ] //
    .map((given) => ["DeepL", given, UNKNOWN]),
  ...[[null, null, "fr"], [[]], [[["  "]]], withkey(""), withkey()].map((given) => ["Google", given, EMPTY]),
  ...[deepl(""), deepl(" \n"), deepl()].map((given) => ["DeepL", given, EMPTY]),
];

test("any other reply is an error in plain words, that repeats nothing of it", async () => {
  for (const [name, given, why] of wrong) {
    reply = given;
    await assert.rejects({ Google, DeepL }[name].translate("Salut.", "en"), (e) => e === why, JSON.stringify(given));
  }
});

test("only a sentence without text has a translation without text", async () => {
  reply = [null, null, "fr"];
  assert.deepEqual(await Google.translate(" ", "en"), [""]);
  reply = deepl("");
  assert.deepEqual(await DeepL.translate("", "en"), [""]);
});

/** Asks from the menu of a cell, or of a quote. */
async function ask(from, service, text = "Salut.") {
  const context = { setLoadingMessage() {}, setIsLoading: (busy) => void states.push(busy) };
  if (from === "quote") {
    Translate.translateannotation({ data: { service, annotationtext: text, context } }, { collectionid: "1" });
  } else {
    const target = { innerText: text, dataset: {} };
    void Translate.translate({ data: { service, target: "cell", context } }, { target, collectionid: "1" }, null);
  }
  await settle();
}

test("from a table, it is told once, when Loading has ended, and nothing is offered", async () => {
  const names = { Google: "Google Translate", DeepL: "DeepL" };
  for (const from of ["cell", "quote"]) {
    for (const [service, given, why] of wrong) {
      [said, states] = [[], []];
      reply = given;
      await ask(from, service);
      assert.deepEqual(said, [[`${names[service]} gave no answer:\n\n${why}`, false]]);
      assert.deepEqual(states, [true, false]);
    }
    reply = PAGE;
    said = [];
    await ask(from, "DeepL");
    assert.equal(said.length, 1);
    assert.match(said[0][0], /^The answer of DeepL could not be read:\n\n/);
    assert.doesNotMatch(said[0][0], /Sign in/);
  }
  assert.deepEqual(globalThis.__offered, []);
});

test("a service that refuses is told without its key", async () => {
  const refusal = JSON.stringify({ error: { message: "Wrong key: invented-key" } });
  globalThis.fetch = async () => new Response(refusal, { status: 400 });
  await ask("cell", "Google");
  await ask("quote", "DeepL");
  assert.deepEqual(
    said.map(([text]) => text),
    ["Google Translate", "DeepL"].map((name) => `${name} gave no answer:\n\nWrong key: (key hidden)`),
  );
});

test("a good reply is offered as before; a cell without text is not sent", async () => {
  reply = [[["Hello.", "Salut."]]];
  await ask("cell", "Google");
  await ask("quote", "Google");
  const offered = ["Translation dialog [Google]", ["Hello."]];
  assert.deepEqual([globalThis.__offered, said, states], [[offered, offered], [], [true, false, true, false]]);

  await ask("cell", "Google", " \n");
  assert.deepEqual(
    [globalThis.__offered.length, said, states.length],
    [2, [["There is no text to translate.", false]], 4],
  );
});

test("in a note, the signs of a translation stay as they were read", async () => {
  const text = "x<y and R&D\n<<aside>> &amp;";
  const html = "x&lt;y and R&amp;D<br/>&lt;&lt;aside&gt;&gt; &amp;amp;";
  reply = deepl(text);
  await ask("cell", "DeepL");
  await globalThis.__save(text);
  assert.deepEqual(globalThis.__added.splice(0), [`[[Translation: cell]]<br/>${html}`]);

  // Asked from a part of a note
  const context = { setLoadingMessage() {}, setIsLoading() {} };
  const target = { innerText: "Salut.", dataset: {} };
  void Translate.translate({ data: { service: "DeepL", target: "note", noteid: 5, context } }, { target }, null);
  await settle();
  await globalThis.__save(text);
  assert.deepEqual(globalThis.__added, [html]);
});

test("a command of the bridge fails with the reason, and gives no text", async () => {
  const pieces = ["Salut.", ""].map((value) => ({ element: "", value }));
  const run = async (id) => {
    const job = start(
      (await catalogue()).find((command) => command.id === id),
      pieces,
    );
    await settle();
    return [job.state, job.answer, job.message];
  };
  reply = { message: "Something went wrong" };
  for (const id of ["translate.google", "translate.deepl"]) assert.deepEqual(await run(id), ["failed", "", UNKNOWN]);
  // A piece without text, such as a note with only an image, does not cost the others.
  globalThis.fetch = async (_, { body }) =>
    new Response(JSON.stringify(deepl(JSON.parse(body).text[0] ? "Hello." : "")));
  assert.deepEqual(await run("translate.deepl"), ["done", "Hello.\n\n", ""]);
});
