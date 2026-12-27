// "My AIs" in the settings: what was set before appears by itself and stays as it is; an AI saved for a service is asked
// with its own model and the key of the service, wherever AIs are used; nothing typed or saved is lost without asking.
//   node --test src/Core/Ai/test/myais.test.mjs
// See page.mjs for what is stood in for. The keys are invented.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import * as page_ from "./page.mjs";

const { FAILURE, KEY, PREFIX, clear, computer, engine, getkey, older, pref, read, saved, setkey, setpref, settings } =
  page_;
const { settle, until, world } = page_;
const { Ai, ReaderMenu, catalogue, readingAis, whyAbsent, whyfailed } = engine;

const CUSTOM = {
  url: "https://custom.invalid/",
  model: "mine",
  options: '{"method": "POST", "body": {"m": "${model}", "k": "${apikey}", "s": "${systemmessage}", "u": "${data}"}}',
  systemmessage: "S",
  userprompt: "U",
  format: "(data) => [data.text]",
};
const CAREFUL = { service: "claude", model: "claude-own", maxtoken: "500", systemmessage: "Be careful.", use: true };
const ID = `custom:${PREFIX}Careful`;
const LIST = ["claude-a", "claude-b", "claude-sonnet-4-6"];

let asked;
let reply;
beforeEach(() => {
  clear();
  asked = [];
  reply = () => ({ text: "Fine", content: [{ type: "text", text: "Fine" }] });
  globalThis.fetch = async (url, options = {}) => {
    asked.push({ url, headers: options.headers, body: options.body && JSON.parse(options.body) });
    if (url.endsWith("/models")) return new Response(JSON.stringify({ data: LIST.map((id) => ({ id })) }));
    return new Response(JSON.stringify(reply()));
  };
});

/** Without a list of models asked for in passing. */
const requests = () => asked.filter(({ body }) => body);
/** The services that have a key. */
const getkeys = () => Object.keys(Ai.Providers.configs).filter((service) => pref(`${service}-api-key`));
const snapshot = () => JSON.stringify([[...world.prefs], [...world.database]]);

test("what was set before appears by itself, and nothing of it is written again", async () => {
  setkey("claude");
  setpref("claude-model", "claude-chosen");
  setpref("gemini-model", "models/gemini-old");
  setpref("deepseek-apikey", older(KEY));
  setpref("custom-ai-url", "http://localhost:9/v1");
  setpref("custom-ai-model", "local");
  saved("Old one", { ...CUSTOM, apikey: older(KEY), use: true });
  saved("Not used", { ...CUSTOM, url: "" });
  world.database.set(`${PREFIX}Broken`, `{"apikey":"${KEY}`);
  saved("Later", { service: "someday", model: "m" });
  const before = snapshot();
  const page = await settings();
  assert.deepEqual(page.names().map(page.line), [
    ["Gemini", "Gemini", "gemini-old", "no key"],
    ["DeepSeek", "DeepSeek", "deepseek-flash", ""],
    ["Claude", "Claude", "claude-chosen", ""],
    ["Custom AI (default)", "Custom", "local", ""],
    ["Broken", "", "", "cannot be read ⓘ"],
    ["Later", "someday", "m", "unknown service"],
    ["Not used", "Custom", "mine", "no URL"],
    ["Old one", "Custom", "mine", ""],
  ]);
  const boxes = page.names().map((name) => {
    const { box, edit } = page.cells(name);
    return [box.checked, box.disabled, page.isoff(box), page.isoff(edit)].map(Number).join("");
  });
  assert.deepEqual(boxes, ["0100", "1100", "1100", "1100", "0011", "0000", "0000", "1000"]);
  assert.equal(snapshot(), before);
  assert.deepEqual([asked, page.said, page.fields()], [[], [], []]);
});

test("with nothing set there is no line, and it is said", async () => {
  const page = await settings();
  assert.deepEqual([page.names(), page.isoff(page.at("table")), page.isoff(page.at("none"))], [[], true, false]);
});

test("a saved Custom AI is asked exactly as before", async () => {
  saved("Old one", { ...CUSTOM, apikey: older(KEY), use: true });
  assert.deepEqual(await Ai.CustomAI.prompt("data", `${PREFIX}Old one`), ["Fine"]);
  assert.deepEqual(await Ai.correct("data", `custom:${PREFIX}Old one`), "Fine");
  const body = { m: "mine", k: KEY, s: "S", u: "data" };
  assert.deepEqual(asked, Array(2).fill({ url: CUSTOM.url, headers: undefined, body }));
});

test("an entry of a service is asked with its own model, longest answer and texts, and the service's key", async () => {
  setkey("claude");
  setpref("claude-model", "claude-chosen");
  setpref("claude-max-token", "9");
  setpref("claude-system-message", "The service's own.");
  saved("Careful", CAREFUL);
  assert.deepEqual(await Ai.CustomAI.prompt("data", `${PREFIX}Careful`), ["Fine"]);
  assert.equal(asked[0].url, "https://api.anthropic.com/v1/messages");
  assert.equal(asked[0].headers["x-api-key"], KEY);
  const content = "Summarize the following information (the input format is json).\n\ndata";
  assert.deepEqual(asked[0].body, {
    ...{ model: "claude-own", max_tokens: 500, system: "Be careful." },
    messages: [{ role: "user", content }],
  });
  // The one of the service, for the same: nothing of the entry is in it
  await Ai.Claude.prompt("data");
  assert.deepEqual([asked[1].body.model, asked[1].body.max_tokens], ["claude-chosen", 9]);
  // A longest answer that is not given is not that of the service
  saved("Careful", { ...CAREFUL, maxtoken: "", userprompt: "Mine." });
  await Ai.CustomAI.prompt("data", `${PREFIX}Careful`);
  assert.deepEqual([asked[2].body.max_tokens, asked[2].body.messages[0].content], [16000, "Mine.\n\ndata"]);
});

test("each service is asked in its own form", async () => {
  for (const id of ["openai", "gemini", "deepseek"]) {
    setkey(id);
    saved(id, { service: id, model: "own", maxtoken: "500", systemmessage: "S", userprompt: "U" });
    reply = () => ({
      choices: [{ message: { content: "Fine" } }],
      candidates: [{ content: { parts: [{ text: "Fine" }] } }],
    });
    assert.deepEqual(await Ai.CustomAI.prompt("data", PREFIX + id), ["Fine"], id);
  }
  const chat = ["system", "user", "user"].map((role, i) => ({ role, content: ["S", "U", "data"][i] }));
  assert.deepEqual(
    asked.map(({ body }) => body),
    [
      { model: "own", messages: chat, max_completion_tokens: 500 },
      { system_instruction: { parts: [{ text: "S" }] }, contents: [{ parts: [{ text: "U" }, { text: "data" }] }] },
      { model: "own", messages: chat, stream: false },
    ],
  );
});

test("the OCR is corrected with the texts of the entry, or those of a correction, never those of a summary", async () => {
  setkey("claude");
  saved("Careful", { service: "claude", model: "claude-own", systemmessage: "", userprompt: "" });
  assert.equal(await Ai.correct("Tbe text", ID), "Fine");
  assert.match(asked[0].body.system, /^You are an OCR correction specialist/);
  assert.deepEqual([asked[0].body.model, asked[0].body.messages[0].content], ["claude-own", "Tbe text"]);
  saved("Careful", { ...CAREFUL, userprompt: "Correct this." });
  await Ai.correct("Tbe text", ID);
  assert.deepEqual(
    [asked[1].body.system, asked[1].body.messages[0].content],
    ["Be careful.", "Correct this.\n\nTbe text"],
  );
});

test("the reading pass, the bridge and the reader's menu offer it, and ask as it says", async () => {
  setkey("claude");
  saved("Careful", CAREFUL);
  const { usable } = await readingAis();
  const ai = usable.find(({ id }) => id === ID);
  assert.deepEqual([ai.label, ai.detail, ai.model], ["Careful", "Claude, claude-own", "claude-own"]);
  // Thinking and batches are read from the service's own settings
  assert.deepEqual([ai.claude, ai.batch], [undefined, undefined]);
  assert.equal(await ai.ask("Find.", "Pages"), "Fine");
  assert.deepEqual(asked[0].body, {
    ...{ model: "claude-own", max_tokens: 500, system: "Find." },
    messages: [{ role: "user", content: "Pages" }],
  });

  const command = (await catalogue()).find(({ id }) => id === "ai.custom.Careful");
  assert.deepEqual([command.label, command.available, "why" in command], ["Careful", true, false]);
  assert.equal(await command.run([{ element: "", value: "x" }], () => {}), "Fine");

  const [entry] = await ReaderMenu.addcustomai();
  await entry.callback({ id: 1, isEditable: () => true, annotationText: "Words" });
  assert.deepEqual([entry.label, globalThis.__comments], ["Careful", ["[[Careful]]\nFine"]]);
  assert.deepEqual(
    asked.map(({ body }) => [body.model, body.max_tokens]),
    Array(3).fill(["claude-own", 500]),
  );
});

test("one that cannot be used is said so everywhere, in plain words, and nothing is sent", async () => {
  const nokey = "There is no key for Claude. Add one in Zotero: Settings, Ze Notes.";
  const later = '"Careful" uses a service that this Ze Notes does not have. Update Ze Notes, or choose another AI.';
  for (const [change, state, why, sent] of [
    [{}, "no key", "no API key", nokey],
    [{ service: "someday" }, "unknown service", "a service that this Ze Notes does not have", later],
    [{ model: "" }, "no model", "no model chosen", `"Careful" has no model. Choose one in Ze Notes' settings.`],
  ]) {
    clear();
    if (state === "no model") setkey("claude");
    saved("Careful", { ...CAREFUL, ...change });
    const page = await settings();
    assert.equal(page.line("Careful")[3], state);
    const found = await readingAis();
    assert.equal(
      found.usable.some(({ id }) => id === ID),
      false,
    );
    assert.equal(whyAbsent(found, ID), `"Careful" has ${why} in Ze Notes' settings. Choose another AI.`);
    const error = await Ai.CustomAI.prompt("data", `${PREFIX}Careful`).catch((e) => e);
    assert.equal(error, sent);
    assert.equal(await whyfailed(ID, error), `Careful gave no answer:\n\n${sent}`);
    const command = (await catalogue()).find(({ id }) => id === "ai.custom.Careful");
    assert.equal(command.available, state === "no model");
  }
  assert.deepEqual(asked, []);
});

test("a key of another computer is said, not taken for none", async () => {
  setpref("claude-api-key", await computer("another").encrypt(KEY));
  saved("Careful", CAREFUL);
  const page = await settings();
  assert.deepEqual(page.line("Claude")[3], "key cannot be read");
  assert.deepEqual(page.line("Careful")[3], "key cannot be read");
  const error = await Ai.CustomAI.prompt("data", `${PREFIX}Careful`).catch((e) => e);
  assert.match(error, /^The key of Claude cannot be read\./);
  await page.press("Careful", "edit");
  assert.equal(page.at("apikey").placeholder, "Saved, but cannot be read here");
  assert.deepEqual([page.models().text, asked], ["Without its key, the service gives no list.", []]);
});

test("adding the first AI of a service sets the service up, in the same preferences as before", async () => {
  const page = await settings();
  await page.click("add");
  assert.equal(page.focused, page.at("service"));
  await page.type("service", "claude");
  assert.deepEqual(page.fields(), ["service", "apikey", "model", "maxtoken", "systemmessage", "userprompt"]);
  assert.equal(page.models().text, "There is no key for Claude yet.");
  await page.type("apikey", KEY);
  assert.deepEqual(page.models().entries.slice(0, 2), ["claude-a", "claude-b"]);
  assert.deepEqual([await getkey("claude"), page.names()], ["", []]);
  await page.type("userprompt", "Mine.");
  await page.click("save");
  assert.deepEqual(page.said, []);
  assert.deepEqual([page.line("Claude"), page.fields()], [["Claude", "Claude", "claude-sonnet-4-6", ""], []]);
  assert.equal(await getkey("claude"), KEY);
  // Only what was typed is stored: the rest stays as it comes with Ze Notes
  assert.deepEqual(
    [pref("claude-user-prompt"), pref("claude-system-message"), pref("claude-model")],
    ["Mine.", undefined, undefined],
  );
  assert.equal(world.database.size, 0);
  assert.equal(page.focused, page.cells("Claude").edit);
  assert.deepEqual(page.ocr().entries, ["None", "Claude"]);
});

test("where a key is had is one click away, and that a subscription is none is said", async () => {
  const page = await settings();
  await page.click("add");
  const pages = {};
  for (const { id, label } of page.mine.services) {
    await page.type("service", id);
    if (id === "custom") break;
    assert.match(page.at("apikey-label").title, /subscription, such as ChatGPT Plus or Claude Pro, is not a key/);
    await page.click("getkey");
    pages[label] = page.launched.pop();
  }
  assert.deepEqual(pages, {
    OpenAI: "https://platform.openai.com/api-keys",
    Gemini: "https://aistudio.google.com/apikey",
    DeepSeek: "https://platform.deepseek.com/api_keys",
    Claude: "https://platform.claude.com/settings/keys",
  });
  // Its page is not known
  assert.equal(page.isoff(page.at("getkey")), true);
});

test("another AI of the same service is saved under a name, without the key", async () => {
  setkey("claude");
  const page = await settings();
  await page.click("add");
  await page.type("service", "claude");
  assert.deepEqual(page.fields(), ["service", "name", "apikey", "model", "maxtoken", "systemmessage", "userprompt"]);
  assert.match(page.at("apikey-label").title, /^One key for Claude: all your AIs of this service use it/);
  assert.equal(page.at("apikey").value, KEY);
  await page.click("save");
  assert.deepEqual([page.said, world.database.size], [["A name is needed: nothing was saved."], 0]);
  await page.type("name", " Careful ");
  await page.type("model", "claude-b");
  await page.type("maxtoken", "50x0");
  await page.type("systemmessage", "Be careful.");
  await page.click("save");
  assert.deepEqual(read("Careful"), {
    ...{ name: "Careful", service: "claude", model: "claude-b", maxtoken: "500" },
    ...{ systemmessage: "Be careful.", userprompt: "", use: true },
  });
  assert.deepEqual(page.names(), ["Claude", "Careful"]);
  assert.doesNotMatch(JSON.stringify([...world.database]), new RegExp(`apikey|oskv1|${KEY}`));
  await Ai.CustomAI.prompt("data", `${PREFIX}Careful`);
  assert.deepEqual([requests()[0].headers["x-api-key"], requests()[0].body.model], [KEY, "claude-b"]);
});

test("a Custom AI is added with its own key, starting from the default one", async () => {
  setpref("custom-ai-url", CUSTOM.url);
  setpref("custom-ai-api-key", older("first"));
  setpref("custom-ai-options", CUSTOM.options);
  const page = await settings();
  await page.click("add");
  await page.type("service", "custom");
  const fields = ["url", "apikey", "model", "options", "format", "systemmessage", "userprompt"];
  assert.deepEqual(page.fields(), ["service", "name", ...fields]);
  assert.deepEqual([page.at("url").value, page.at("format").value], [CUSTOM.url, "(data) => {return [data]}"]);
  await page.type("name", "R&D <x>");
  await page.type("apikey", KEY);
  await page.type("typed", "mine");
  await page.click("save");
  assert.deepEqual([page.said, page.line("R&D <x>")], [[], ["R&D <x>", "Custom", "mine", ""]]);
  const data = read("R&D <x>");
  assert.ok(data.apikey.startsWith("oskv1:"));
  assert.deepEqual(Object.keys(data), ["name", ...fields.filter((field) => field !== "apikey"), "apikey", "use"]);
  assert.equal(await getkey("custom-ai"), "first");
  assert.deepEqual(await Ai.CustomAI.prompt("data", `${PREFIX}R&D <x>`), [{ text: "Fine", content: reply().content }]);
  assert.equal(requests()[0].body.k, KEY);
});

test("a field of a line is saved as it is typed, where it was, and only that one", async () => {
  setkey("claude");
  saved("Old one", { ...CUSTOM, apikey: older("old"), use: false, more: "kept" });
  saved("Careful", CAREFUL);
  const page = await settings();
  await page.press("Claude", "edit");
  assert.deepEqual(page.fields(), ["apikey", "model", "maxtoken", "systemmessage", "userprompt"]);
  assert.match(page.at("systemmessage").placeholder, /^You are an academic assistant/);
  await page.type("systemmessage", "Mine.");
  await page.type("model", "claude-b");
  assert.deepEqual([pref("claude-system-message"), pref("claude-model")], ["Mine.", "claude-b"]);
  assert.equal(page.line("Claude")[2], "claude-b");

  await page.press("Old one", "edit");
  assert.deepEqual([page.at("apikey").value, page.at("url").value], ["old", CUSTOM.url]);
  await page.type("userprompt", "Another.");
  assert.deepEqual(read("Old one"), {
    ...{ name: "Old one", ...CUSTOM, userprompt: "Another.", use: false, more: "kept" },
    apikey: read("Old one").apikey,
  });
  await page.type("apikey", KEY);
  assert.equal((await Ai.CustomAI.params(`${PREFIX}Old one`)).apikey, KEY);

  await page.press("Careful", "edit");
  await page.type("maxtoken", "70");
  assert.deepEqual(read("Careful"), { name: "Careful", ...CAREFUL, maxtoken: "70" });
  assert.deepEqual([page.said, page.asked], [[], []]);
  await page.click("close");
  assert.deepEqual([page.fields(), page.focused], [[], page.cells("Careful").edit]);
  assert.equal(page.at("apikey").value, "");
});

test("the key of a service is not changed for its other AIs without asking", async () => {
  setkey("claude");
  saved("Careful", CAREFUL);
  const page = await settings();
  await page.press("Careful", "edit");
  await page.type("apikey", "changed");
  assert.deepEqual(page.asked, ['Claude has one key. It is replaced for "Claude" too. Continue?']);
  assert.deepEqual([await getkey("claude"), page.at("apikey").value], [KEY, KEY]);
  page.agreed = true;
  await page.type("apikey", "changed");
  assert.equal(await getkey("claude"), "changed");
  assert.equal("apikey" in read("Careful"), false);

  page.agreed = false;
  await page.press("Careful", "edit");
  await page.click("add");
  await page.type("service", "claude");
  await page.type("name", "Third");
  await page.type("apikey", "again");
  await page.click("save");
  assert.match(page.asked.at(-1), /"Claude", "Careful"/);
  assert.deepEqual([await getkey("claude"), read("Third"), page.at("name").value], ["changed", null, "Third"]);
});

test("one form at a time, and what is typed in a new one is not lost by opening another", async () => {
  setkey("claude");
  setkey("openai");
  const page = await settings();
  await page.press("Claude", "edit");
  await page.press("OpenAI", "edit");
  assert.deepEqual([page.asked, page.mine.opened.id], [[], "openai"]);
  const expanded = () => ["Claude", "OpenAI"].map((name) => page.cells(name).edit.getAttribute("aria-expanded"));
  assert.deepEqual(expanded(), ["false", "true"]);
  assert.equal(page.at("lines").querySelectorAll("tr#my-ais-opened").length, 1);

  await page.click("add");
  assert.deepEqual([expanded(), page.at("add").getAttribute("aria-expanded")], [["false", "false"], "true"]);
  await page.press("Claude", "edit");
  assert.deepEqual(page.asked, []);
  await page.click("add");
  await page.type("name", "Half", false);
  await page.press("Claude", "edit");
  assert.deepEqual(page.asked, ["What you typed for the new AI is not saved. Leave it?"]);
  assert.deepEqual([page.mine.opened.id, page.at("name").value], ["", "Half"]);
  // What was typed for one service is there again when it is chosen again
  await page.type("service", "gemini");
  await page.type("apikey", "typed");
  await page.type("service", "custom");
  assert.deepEqual([page.at("apikey").value, page.at("name").value], ["", "Half"]);
  await page.type("service", "gemini");
  assert.equal(page.at("apikey").value, "typed");
  await page.type("service", "custom");
  await page.type("name", "");
  await page.press("Claude", "edit");
  assert.deepEqual([page.asked.length, page.mine.opened.id], [2, ""]);
  page.agreed = true;
  await page.press("Claude", "edit");
  assert.deepEqual([page.asked.length, page.mine.opened.id, world.database.size], [3, "claude", 0]);
});

test("closing the settings asks about what is not saved, and only then", async () => {
  const ways = {
    button: (page) => page.leave(),
    shortcut: async (page) => {
      page.window.close();
      await settle();
      return page.window.closed;
    },
  };
  for (const [way, close] of Object.entries(ways)) {
    clear();
    const idle = await settings();
    await idle.click("add");
    assert.deepEqual([await close(idle), idle.asked], [true, []], `${way}: an empty form`);

    const page = await settings();
    await page.click("add");
    await page.type("apikey", KEY);
    // Asked again before the question comes: there is one question.
    assert.equal(page.request("close"), false);
    assert.equal(await close(page), false, way);
    assert.deepEqual(page.asked, ["What you typed for the new AI is not saved. Leave it?"]);
    assert.equal(page.at("apikey").value, KEY);
    page.agreed = true;
    assert.equal(await close(page), true, way);
    assert.deepEqual([page.asked.length, page.said, getkeys()], [2, [], []]);
  }
});

test("a field of a line that was not left is saved when the settings are closed", async () => {
  setkey("claude");
  const page = await settings();
  await page.press("Claude", "edit");
  await page.type("systemmessage", "Be brief.", false);
  assert.equal(await page.leave(), true);
  assert.deepEqual([pref("claude-system-message"), page.asked], ["Be brief.", []]);

  // One that cannot be saved is asked about.
  saved("Careful", CAREFUL);
  const other = await settings();
  await other.press("Careful", "edit");
  world.failing = "INSERT";
  await other.type("systemmessage", "Be quick.", false);
  assert.equal(await other.leave(), false);
  assert.equal(other.said.length, 1);
  assert.deepEqual(other.asked, ['What you typed for "Careful" is not saved. Leave it?']);
  assert.deepEqual([other.at("systemmessage").value, other.focused], ["Be quick.", other.at("systemmessage")]);
});

test("the settings close while what was typed is being saved, once it is", async () => {
  const page = await settings();
  await page.click("add");
  await page.type("service", "claude");
  await page.type("apikey", KEY);
  page.at("save").click();
  // Asked twice meanwhile
  assert.deepEqual([page.request("close"), page.request("DOMWindowClose")], [false, false]);
  await until(() => page.window.closed, "the window to close");
  assert.deepEqual([page.asked, await getkey("claude")], [[], KEY]);
});

test("the settings are not held when Zotero quits, nor without the form; they are watched once", async () => {
  const page = await settings();
  await page.click("add");
  await page.type("apikey", KEY);
  page.window.Services.startup.shuttingDown = true;
  assert.deepEqual([page.request("DOMWindowClose"), page.asked], [true, []]);
  page.window.Services.startup.shuttingDown = false;

  // Loaded and begun again in the same window
  page.reload();
  await page.window.ZeNotes_MyAis.init();
  page.window.ZeNotes_MyAis.watchclosing();
  assert.deepEqual(page.listeners.map(([kind]) => kind).sort(), ["DOMWindowClose", "close"]);

  page.at("form").remove();
  assert.equal(page.request("close"), true);
  assert.deepEqual(page.listeners, []);
});

test("what could not be saved is told, stays in the form, and is asked about", async () => {
  saved("Old one", { ...CUSTOM, apikey: older(KEY) });
  setkey("claude");
  const page = await settings();
  await page.press("Old one", "edit");
  world.failing = "INSERT";
  await page.type("userprompt", "Typed.");
  assert.deepEqual(page.said, ['"Old one" could not be changed. Try again.']);
  await page.press("Claude", "edit");
  assert.deepEqual(page.asked, ['What you typed for "Old one" is not saved. Leave it?']);
  assert.deepEqual([page.at("userprompt").value, read("Old one").userprompt], ["Typed.", "U"]);
  world.failing = "";
  await page.type("userprompt", "Typed again.");
  await page.press("Claude", "edit");
  assert.deepEqual([page.asked.length, page.mine.opened.id, read("Old one").userprompt], [1, "claude", "Typed again."]);

  world.failing = "INSERT";
  await page.click("add");
  await page.type("service", "claude");
  await page.type("name", "New");
  await page.click("save");
  assert.deepEqual([page.said.at(-1), page.at("name").value], ['"New" could not be saved. Try again.', "New"]);
  assert.doesNotMatch(page.said.join(), new RegExp(FAILURE));
});

test("deleting asks first and says what goes; Cancel changes nothing", async () => {
  setkey("claude");
  for (const [key, value] of Object.entries({ model: "claude-b", "user-prompt": "Mine.", "max-token": "9" })) {
    setpref(`claude-${key}`, value);
  }
  setkey("openai");
  setpref("custom-ai-url", CUSTOM.url);
  saved("Careful", CAREFUL);
  saved("Old one", { ...CUSTOM, apikey: older(KEY) });
  setpref("tesseract-correction-ai-model", ID);
  const before = snapshot();
  const page = await settings();
  const names = ["OpenAI", "Claude", "Custom AI (default)", "Careful", "Old one"];
  assert.deepEqual(page.names(), names);
  for (const name of names) await page.press(name, "remove");
  const all = "Its API key and all its settings are deleted too.";
  assert.deepEqual(page.asked, [
    `Delete "OpenAI"? ${all}`,
    `Delete "Claude"? ${all}\n\nThis key is also that of "Careful", which will not work without it.`,
    `Delete "Custom AI (default)"? ${all}`,
    'Delete "Careful"? Its model and prompts are deleted too. The key of Claude stays.\n\n' +
      "It corrects the text of the OCR, which will no longer be corrected.",
    'Delete "Old one"? Its API key and prompts are deleted too.',
  ]);
  assert.equal(snapshot(), before);

  page.agreed = true;
  world.failing = "DELETE";
  await page.press("Careful", "remove");
  assert.deepEqual([page.said, page.names()], [['"Careful" could not be deleted. Try again.'], names]);
  assert.equal(pref("tesseract-correction-ai-model"), ID);
  world.failing = "";
  await page.press("Careful", "remove");
  assert.deepEqual([pref("tesseract-correction-ai-model"), page.ocr().shown], ["", "None"]);
  assert.equal(await getkey("claude"), KEY);

  saved("Careful", CAREFUL);
  await page.press("Claude", "edit");
  await page.press("Claude", "remove");
  assert.deepEqual([page.names(), page.fields()], [["OpenAI", "Custom AI (default)", "Careful", "Old one"], []]);
  assert.equal(page.line("Careful")[3], "no key");
  assert.deepEqual(
    [...world.prefs.keys()].filter((key) => key.includes("claude")),
    [],
  );
  await page.press("Custom AI (default)", "remove");
  await page.press("OpenAI", "remove");
  assert.deepEqual([page.names(), [...world.prefs.keys()].length], [["Careful", "Old one"], 1]);
  assert.deepEqual(read("Old one"), { name: "Old one", ...CUSTOM, apikey: read("Old one").apikey });
});

test("an older key of DeepSeek does not come back when it is removed", async () => {
  setpref("deepseek-apikey", older(KEY));
  const page = await settings();
  await page.press("DeepSeek", "edit");
  assert.equal(page.at("apikey").value, KEY);
  await page.type("apikey", "");
  assert.equal(await Ai.Providers.apikey(Ai.Providers.configs.deepseek), "");
});

test("Zotero's search opens the line that has what is searched, and closes it after", async () => {
  setkey("claude");
  setpref("custom-ai-url", CUSTOM.url);
  const page = await settings();
  // It passes over what has the attribute `hidden`
  for (const element of [page.at("form"), ...page.at("form").querySelectorAll("tr")]) {
    assert.equal(element.getAttribute("hidden"), null);
  }
  const open = () => page.mine.opened && [page.mine.opened.id, page.mine.opened.service];
  await page.find("system message");
  assert.deepEqual(open(), ["claude", "claude"]);
  await page.find("format");
  assert.deepEqual(open(), ["custom:custom-ai", "custom"]);
  await page.find("deepseek");
  assert.deepEqual(open(), ["", "deepseek"]);
  await page.find("tesseract");
  assert.equal(open(), null);
  // In sight already
  await page.find("claude");
  assert.equal(open(), null);
  await page.find("prompt");
  await page.type("userprompt", "Half", false);
  await page.find("");
  assert.deepEqual([open(), page.at("userprompt").value], [["claude", "claude"], "Half"]);
  await page.type("userprompt", "Whole");
  await page.press("Claude", "edit");
  await page.press("Claude", "edit");
  // Opened by the person: the search leaves it
  await page.find("format");
  assert.deepEqual(open(), ["claude", "claude"]);
});

test("no list of models is asked for before a form is opened, and one is not asked for twice", async () => {
  setkey("claude");
  saved("Careful", CAREFUL);
  const page = await settings();
  assert.deepEqual(asked, []);
  await page.press("Claude", "edit");
  await page.press("Careful", "edit");
  assert.deepEqual(
    asked.map(({ url }) => url),
    ["https://api.anthropic.com/v1/models"],
  );
  assert.deepEqual(page.models().entries, [...LIST, "claude-own (not in the list)", "Type a name ..."]);
});

test("a line changed while the lists cannot be read is not taken for gone", async () => {
  setkey("claude");
  saved("Careful", CAREFUL);
  const page = await settings();
  world.failing = "SELECT";
  await page.mine.refresh();
  assert.deepEqual(page.names(), ["Claude", "Careful"]);
  assert.match(page.at("problem").textContent, /^The saved AIs could not be read\./);
  world.failing = "";
  await page.mine.refresh();
  assert.equal(page.at("problem").textContent, "");
  await until(() => page.names().length === 2);
  await settle();
});
