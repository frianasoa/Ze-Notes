// The lists of models in the settings: why there is none is said, and the saved model is never lost.
//   node --test src/Core/Ai/test/models.test.mjs
// The form of a service's line in "My AIs" is opened: see page.mjs for what is stood in for. The keys are invented.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { KEY, clear, pref, setkey, setpref, settings, settle, until, world } from "./page.mjs";

const AGAIN = "The list is asked for again when this form is opened, or the key changed.";
const answers = (status, body) => async () => new Response(JSON.stringify(body), { status });
const portal = async () => new Response("<html>Sign in to the network</html>");
const offline = async () => {
  throw new TypeError("NetworkError when attempting to fetch resource.");
};
const refuses = (status, message) => answers(status, { error: { message } });
const gemini = (name, more) => ({ name, displayName: name, supportedGenerationMethods: ["generateContent"], ...more });

// For each service that is asked: its name, a saved model, a list, and what the select shows of it.
const SERVICES = {
  openai: {
    name: "OpenAI",
    saved: "gpt-saved",
    list: {
      data: [
        { id: "gpt-old", created: 1 },
        { id: "gpt-new", created: 9 },
        { id: "gpt-audio", created: 5 },
        { id: "whisper", created: 7 },
        { id: "gpt-saved", created: 4 },
      ],
    },
    shown: ["gpt-new", "gpt-saved", "gpt-old"],
  },
  claude: {
    name: "Claude",
    saved: "claude-saved",
    list: { data: [{ id: "claude-new" }, { id: "claude-saved" }] },
    shown: ["claude-new", "claude-saved"],
  },
  gemini: {
    name: "Gemini",
    saved: "models/saved",
    list: {
      models: [
        gemini("models/R&D <x>", { description: "Fast" }),
        gemini("models/saved"),
        gemini("models/old", { description: "Now deprecated" }),
        gemini("models/picture", { description: "Makes an Image" }),
        gemini("models/other", { supportedGenerationMethods: ["embedContent"] }),
      ],
    },
    shown: ["R&D <x>", "saved"],
  },
};

/** The last entry of each list. */
const TYPE = "Type a name ...";
const LINES = { openai: "OpenAI", claude: "Claude", gemini: "Gemini", deepseek: "DeepSeek" };
const kept = (saved) => saved.replace("models/", "");

let page;
let asked;
beforeEach(() => {
  clear();
  asked = [];
  for (const [id, { saved }] of Object.entries(SERVICES)) {
    setkey(id);
    setpref(`${id}-model`, saved);
  }
});

const answer = (how) => {
  globalThis.fetch = async (url, options) => {
    asked.push(url);
    return how(url, options);
  };
};
/** What the form of a service shows once it is opened, in settings just opened. */
async function draw(id, how) {
  answer(how);
  const before = JSON.stringify([...world.prefs]);
  page = await settings();
  await page.press(LINES[id], "edit");
  await until(() => page.models().text !== "Loading ...");
  assert.deepEqual([JSON.stringify([...world.prefs]), page.said], [before, []], "showing it saves nothing");
  return page.models();
}

test("why there is no list is said, and the saved model stays, chosen and stored", async () => {
  for (const [id, { name, saved }] of Object.entries(SERVICES)) {
    const unread = `The answer of ${name} could not be read. ⓘ`;
    for (const [how, text, more] of [
      [offline, `${name} could not be reached. Check the connection, then try again. ⓘ`, AGAIN],
      [refuses(401, "Wrong key."), `${name} refused this key. ⓘ`, "Wrong key."],
      [answers(401, {}), `${name} refused this key.`, ""],
      [async () => new Response("", { status: 401 }), `${name} refused this key.`, ""],
      [refuses(403, "No scope."), `${name} does not let this key list its models. ⓘ`, `No scope.\n\n${AGAIN}`],
      [refuses(429, "Too many."), `The limit at ${name} is reached. Try again later. ⓘ`, `Too many.\n\n${AGAIN}`],
      [refuses(503, "Overloaded."), `${name} gave no list of its models. ⓘ`, `Overloaded.\n\n${AGAIN}`],
      [portal, unread, AGAIN],
      [answers(200, {}), unread, AGAIN],
      [answers(200, null), unread, AGAIN],
      [answers(200, { data: [{}] }), unread, AGAIN],
      [answers(200, { models: [null] }), unread, AGAIN],
    ]) {
      const entries = [kept(saved), TYPE];
      assert.deepEqual(await draw(id, how), { text, more, entries, chosen: saved }, `${id}: ${text}`);
    }
  }
});

test("Gemini's refusal of a key, which comes as 400, is told from its other refusals", async () => {
  const wrong = "API key not valid. Please pass a valid API key.";
  assert.equal((await draw("gemini", refuses(400, wrong))).text, "Gemini refused this key. ⓘ");
  const place = "User location is not supported for the API use.";
  assert.equal((await draw("gemini", refuses(400, place))).text, "Gemini gave no list of its models. ⓘ");
});

test("without a key none is asked for, and that is said", async () => {
  for (const [id, { name, saved }] of Object.entries(SERVICES)) {
    for (const none of ["", "  "]) {
      setkey(id, none);
      const entries = [kept(saved), TYPE];
      const text = `There is no key for ${name} yet.`;
      assert.deepEqual(await draw(id, offline), { text, more: "", entries, chosen: saved });
      assert.equal(page.line(name)[3], "no key");
    }
  }
  assert.deepEqual(asked, []);
});

test("a key that no request can carry is a wrong one, not a lost connection", async () => {
  setkey("claude", "cl\u00e9");
  assert.equal((await draw("claude", offline)).text, "Claude refused this key.");
  assert.deepEqual(asked, []);
});

test("without a saved model, the one used instead is shown; without either, none", async () => {
  for (const id of Object.keys(SERVICES)) setpref(`${id}-model`, undefined);
  assert.deepEqual((await draw("openai", refuses(401, "No."))).entries, [TYPE]);
  assert.deepEqual([page.models().chosen, page.line("OpenAI")[3]], ["", "no model"]);
  assert.equal((await draw("claude", refuses(401, "No."))).chosen, "claude-sonnet-4-6");
  const { list, shown } = SERVICES.gemini;
  const { entries } = await draw("gemini", answers(200, list));
  assert.deepEqual(entries, [...shown, "gemini-3.6-flash (not in the list)", TYPE]);
});

test("a new AI begins with no model that its service does not have; one that was typed is kept", async () => {
  clear();
  const { list, shown } = SERVICES.gemini;
  answer(answers(200, list));
  page = await settings();
  await page.click("add");
  await page.type("service", "gemini");
  await page.type("apikey", KEY);
  assert.deepEqual(page.models(), { text: "", more: "", entries: ["Choose a model", ...shown, TYPE], chosen: "" });
  await page.click("save");
  assert.deepEqual(page.said, ["A model is needed: nothing was saved."]);
  // Not refused: a list can leave out a model that works
  await page.type("model", "type:");
  await page.type("typed", "gemini-new");
  await page.click("save");
  assert.deepEqual([page.said.length, pref("gemini-model")], [1, "models/gemini-new"]);

  clear();
  answer(answers(200, { models: [...list.models, gemini("models/gemini-3.6-flash")] }));
  page = await settings();
  await page.click("add");
  await page.type("service", "gemini");
  await page.type("apikey", KEY);
  assert.equal(page.models().chosen, "models/gemini-3.6-flash");
  assert.ok(!page.models().entries.includes("Choose a model"));
});

test("a service without a default model asks for one", async () => {
  setpref("openai-model", undefined);
  const { list, shown } = SERVICES.openai;
  assert.deepEqual((await draw("openai", answers(200, list))).entries, ["Choose a model", ...shown, TYPE]);
});

test("no key and no raw answer are shown", async () => {
  for (const id of Object.keys(SERVICES)) {
    for (const how of [
      refuses(401, `Incorrect API key provided: ${KEY}.`),
      refuses(401, "Incorrect API key provided: sk-inve****nted."),
      refuses(500, { code: 42, key: KEY }),
      answers(500, { code: 42 }),
      answers(429, [{ code: 42 }]),
      refuses(503, 'Upstream said {"code": 42}'),
      async () => new Response("<html>code 42</html>", { status: 502 }),
    ]) {
      const { text, more } = await draw(id, how);
      assert.match(text, /^\w+ (refused this key|gave no list)|^The limit/);
      assert.doesNotMatch(text + more, /inve|nted|42|[{}<>[\]]/, id);
    }
  }
});

test("a list that can be read is shown, with the saved model chosen", async () => {
  for (const [id, { saved, list, shown }] of Object.entries(SERVICES)) {
    const entries = [...shown, TYPE];
    assert.deepEqual(await draw(id, answers(200, list)), { text: "", more: "", entries, chosen: saved }, id);
    if (id === "gemini") assert.equal(page.at("model").options[0].title, "Fast");
  }
});

test("a saved model that is not in the list stays chosen, and is said not to be there", async () => {
  for (const [id, { list, shown }] of Object.entries(SERVICES)) {
    setpref(`${id}-model`, "gone");
    const entries = [...shown, "gone (not in the list)", TYPE];
    assert.deepEqual(await draw(id, answers(200, list)), { text: "", more: "", entries, chosen: "gone" }, id);
  }
});

test("a list without any model that can be used is said", async () => {
  const now = await draw("openai", answers(200, { data: [{ id: "whisper" }] }));
  assert.deepEqual([now.text, now.chosen], ["There is no model to choose with this key.", "gpt-saved"]);
});

test("DeepSeek's list needs no connection", async () => {
  setkey("deepseek");
  setpref("deepseek-model", "deepseek-v4-pro");
  const now = await draw("deepseek", offline);
  const entries = ["deepseek-flash", "deepseek-v4-pro", TYPE];
  assert.deepEqual([now, asked], [{ text: "", more: "", entries, chosen: "deepseek-v4-pro" }, []]);
});

test("a model that is not in the list can be typed, and is saved as its service names it", async () => {
  for (const [id, typed, stored] of [
    ["claude", " claude-next ", "claude-next"],
    ["gemini", "gemini-next", "models/gemini-next"],
  ]) {
    await draw(id, answers(200, SERVICES[id].list));
    assert.equal(page.isoff(page.at("typed")), true);
    await page.type("model", "type:");
    assert.deepEqual([page.isoff(page.at("typed")), page.focused === page.at("typed")], [false, true]);
    assert.equal(pref(`${id}-model`), SERVICES[id].saved);
    await page.type("typed", typed);
    assert.equal(pref(`${id}-model`), stored);
    const { chosen, entries } = page.models();
    assert.deepEqual([chosen, entries.at(-2)], [stored, `${kept(stored)} (not in the list)`]);
    assert.equal(page.isoff(page.at("typed")), true);
    // Nothing typed after all
    await page.type("model", "type:");
    await page.click("close");
    assert.deepEqual([pref(`${id}-model`), page.asked], [stored, []]);
  }
});

test("once the key is put right, the list comes and the reason goes", async () => {
  for (const [id, { saved, list, shown }] of Object.entries(SERVICES)) {
    await draw(id, refuses(401, "Wrong key."));
    answer(answers(200, list));
    await page.type("apikey", "right");
    assert.deepEqual(page.models(), { text: "", more: "", entries: [...shown, TYPE], chosen: saved }, id);
    assert.equal(pref(`${id}-model`), saved);
  }
});

test("a slow answer to the key before does not replace the one to the new key", async () => {
  const { list, shown, saved } = SERVICES.claude;
  let late;
  answer(() => new Promise((resolve) => (late = resolve)));
  page = await settings();
  await page.press("Claude", "edit");
  await until(() => late);
  assert.deepEqual(page.models(), { text: "Loading ...", more: "", entries: [saved, TYPE], chosen: saved });
  answer(answers(200, list));
  await page.type("apikey", "new");
  late(await refuses(401, "Wrong key.")());
  await settle();
  assert.deepEqual(page.models(), { text: "", more: "", entries: [...shown, TYPE], chosen: saved });
});

test("a service that does not answer keeps neither the settings nor another line closed", async () => {
  answer(() => new Promise(() => {}));
  page = await settings();
  assert.deepEqual([page.names(), asked], [["OpenAI", "Gemini", "Claude"], []]);
  await page.press("Claude", "edit");
  await page.type("apikey", "new");
  await page.press("Gemini", "edit");
  assert.deepEqual([page.mine.opened.id, page.models().text, asked.length], ["gemini", "Loading ...", 3]);
});
