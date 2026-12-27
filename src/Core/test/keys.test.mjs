// The API keys are protected by the computer where it can, and none is ever lost by it.
//   node --test src/Core/test/keys.test.mjs
// Zotero's preferences, its key store and Ze-Notes' database are stood in for. The keys are invented.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as ZPrefs, KEYS } from "./ZPrefs";
      export { default as KeyStore } from "./KeyStore";
      export { default as Crypto } from "./Crypto";
      export { default as Config } from "../Config";
      export { default as CustomAI } from "./Ai/CustomAI";
      export { default as Providers } from "./Ai/Providers";
      export { McpPrefs } from "./Mcp/prefs";
      export { BridgePrefs, SECRET_PREFS } from "./Bridge/prefs";
      export { authorise } from "./Bridge/security";`,
    resolveDir: here(".."),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /\/Prefs$/ }, () => ({ path: "Prefs", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export default globalThis.__Prefs;" }));
      },
    },
  ],
  logOverride: { "import-is-undefined": "silent" },
});
const code = `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`;

const SECRET = "invented-key-é漢";
const CUSTOM = "custom-ai-settings/";
let stored;
let database;
let logs;
let store;
let M;
let starts = 0;

/** The computer's store: what it protects is only read by the same one. */
function computer(name = "mine") {
  return {
    name,
    available: true,
    locked: false,
    reads: 0,
    count: 0,
    async encrypt(text) {
      await null;
      if (this.locked) throw new Error("locked " + text);
      return `oskv1:${this.name}:${++this.count}:${Buffer.from(text).toString("base64")}`;
    },
    async decrypt(value) {
      await null;
      this.reads += 1;
      const [, name, , text] = value.split(":");
      if (this.locked || name !== this.name) throw new Error("not readable " + value);
      return Buffer.from(text, "base64").toString();
    },
  };
}

/** Starts the plugin again, with nothing in memory. */
async function start(system) {
  store = system;
  if (system) globalThis.Zotero.OSKeyStore = system;
  else delete globalThis.Zotero.OSKeyStore;
  M = await import(`${code}#${(starts += 1)}`);
}

globalThis.__Prefs = {
  get: async (key) => database.get(key),
  set: async (key, value) => void database.set(key, value),
  remove: async (key) => void database.delete(key),
  search: async (word) => Object.fromEntries([...database].filter(([key]) => key.includes(word))),
};

beforeEach(async () => {
  [stored, database, logs] = [new Map(), new Map(), []];
  globalThis.Zotero = {
    Prefs: {
      get: (key) => stored.get(key),
      set: (key, value) => void stored.set(key, value),
      clear: (key) => void stored.delete(key),
    },
    log: (text) => void logs.push(String(text)),
    logError: (error) => void logs.push(String(error)),
    Translate: {
      SandboxManager: class {
        sandbox = {};
        eval() {}
      },
    },
  };
  await start(computer());
});

const raw = (key) => M.ZPrefs.get(key);
const older = (text) => M.Crypto.encrypt(text, M.Config.znkey);
const isprotected = (value) => String(value).startsWith("oskv1:");
const customai = (name, apikey) => JSON.stringify({ name, apikey, format: "(data) => data", use: true });
const nosecret = () => assert.ok(!logs.join("\n").includes(SECRET), "a key is in the log");

test("a key of the older form is read, and stays as it is until its owner changes it", async () => {
  const before = older(SECRET);
  M.ZPrefs.set("openai-api-key", before);
  assert.equal(await M.ZPrefs.getb("openai-api-key"), SECRET);
  assert.equal(M.ZPrefs.haskey("openai-api-key"), true);
  assert.equal(raw("openai-api-key"), before);

  await M.ZPrefs.setb("openai-api-key", "changed");
  assert.ok(isprotected(raw("openai-api-key")));
  assert.equal(await M.ZPrefs.getb("openai-api-key"), "changed");
  assert.equal(M.ZPrefs.haskey("openai-api-key"), true);
});

test("a protected key is read after a restart, and the system is asked once", async () => {
  await M.ZPrefs.setb("openai-api-key", SECRET);
  await start(store);
  store.reads = 0;
  for (let i = 0; i < 5; i += 1) assert.equal(await M.ZPrefs.getb("openai-api-key"), SECRET);
  assert.equal(store.reads, 1);
  nosecret();
});

test("an emptied key is known to be none at once", async () => {
  await M.ZPrefs.setb("openai-api-key", SECRET);
  for (const nothing of ["", "  "]) {
    await M.ZPrefs.setb("openai-api-key", nothing);
    assert.equal(M.ZPrefs.haskey("openai-api-key"), false);
    assert.ok(!isprotected(raw("openai-api-key")));
  }
});

test("without a protection that works, keys are saved in the older form", async () => {
  const wrong = computer();
  wrong.decrypt = async () => "another text";
  const locked = Object.assign(computer(), { locked: true });
  const absent = Object.assign(computer(), { available: false });
  const odd = computer();
  odd.encrypt = async (text) => text;
  for (const system of [null, absent, locked, wrong, odd]) {
    await start(system);
    await M.ZPrefs.setb("openai-api-key", SECRET);
    assert.ok(raw("openai-api-key") && !isprotected(raw("openai-api-key")));
    assert.ok(!raw("openai-api-key").includes(SECRET));
    assert.equal(await M.ZPrefs.getb("openai-api-key"), SECRET);
    assert.equal(await M.ZPrefs.canprotect(), false);
  }
  nosecret();
});

test("the saved key stays until the new one is read back", async () => {
  const before = older("before");
  M.ZPrefs.set("openai-api-key", before);
  const seen = [];
  const { decrypt } = store;
  store.decrypt = async function (value) {
    seen.push(raw("openai-api-key"));
    return decrypt.call(this, value);
  };
  await M.ZPrefs.setb("openai-api-key", SECRET);
  assert.deepEqual(seen, [before]);
});

test("of two changes at once, the last one counts, also when it empties the key", async () => {
  // The first one takes longer.
  const { encrypt } = store;
  store.encrypt = async function (text) {
    if (text === "first") await new Promise((done) => setTimeout(done, 20));
    return encrypt.call(this, text);
  };
  await Promise.all([M.ZPrefs.setb("openai-api-key", "first"), M.ZPrefs.setb("openai-api-key", "second")]);
  assert.equal(await M.ZPrefs.getb("openai-api-key"), "second");
  await Promise.all([M.ZPrefs.setb("openai-api-key", "first"), M.ZPrefs.setb("openai-api-key", "")]);
  assert.equal(M.ZPrefs.haskey("openai-api-key"), false);
  const saving = M.ZPrefs.setb("openai-api-key", "first");
  M.ZPrefs.clear("openai-api-key");
  await saving;
  assert.equal(raw("openai-api-key"), "");
});

test("a key of another computer is kept, told, and read again where it can be", async () => {
  await M.ZPrefs.setb("openai-api-key", SECRET);
  const kept = raw("openai-api-key");
  const mine = store;
  await start(computer("another"));
  assert.equal(await M.ZPrefs.getb("openai-api-key", "none"), "none");
  assert.deepEqual(await M.ZPrefs.keystates(), [{ key: "openai-api-key", name: "OpenAI", state: "unreadable" }]);
  assert.deepEqual(await M.ZPrefs.protectkeys(), { done: 0, failed: [] });
  assert.equal(raw("openai-api-key"), kept);
  await start(null);
  assert.equal(await M.ZPrefs.getb("openai-api-key"), "");
  assert.equal(raw("openai-api-key"), kept);

  await start(Object.assign(mine, { locked: true }));
  assert.equal(await M.ZPrefs.getb("openai-api-key"), "");
  mine.locked = false;
  assert.equal(await M.ZPrefs.getb("openai-api-key"), SECRET);
  nosecret();
});

test("a token that cannot be read is kept, and lets nobody in", async () => {
  const tokens = {
    "mcp-token": () => M.McpPrefs.token(),
    "bridge-token": () => M.BridgePrefs.ensureToken(),
  };
  for (const [key, token] of Object.entries(tokens)) {
    // Asked twice at once, the first time: one token.
    const [first, second] = await Promise.all([token(), token()]);
    assert.ok(first.length > 40 && first === second);
    assert.equal(await token(), first);
    const kept = raw(key);
    assert.ok(isprotected(kept));
    const mine = store;
    await start(computer("another"));
    assert.equal(await token(), "");
    assert.equal(raw(key), kept);
    assert.equal(await M.McpPrefs.tokenIs(""), false);
    await start(mine);
    assert.equal(await token(), first);
  }
  const old = await M.McpPrefs.token();
  assert.equal(await M.McpPrefs.tokenIs(old), true);
  await M.McpPrefs.newToken();
  assert.equal(await M.McpPrefs.tokenIs(old), false);
});

test("the bridge refuses a request while its token cannot be read", async () => {
  await M.BridgePrefs.regenerateToken();
  M.ZPrefs.set("bridge-require-token", true);
  M.ZPrefs.set("bridge-origin-rules", JSON.stringify([{ origin: "https://page.example" }]));
  await start(computer("another"));
  for (const offered of [{}, { Authorization: "Bearer " }, { Authorization: "Bearer" }]) {
    const headers = { Host: `127.0.0.1:${M.BridgePrefs.port()}`, Origin: "https://page.example", ...offered };
    const request = {
      method: "GET",
      path: "/",
      queryString: "",
      hasHeader: (name) => name in headers,
      getHeader: (name) => headers[name],
    };
    const answer = await M.authorise(request, M.BridgePrefs.port(), false);
    assert.equal(answer.ok, false);
    assert.equal(answer.status, 401);
  }
});

test("a saved Custom AI is used with a key of either form; one that cannot be read is told", async () => {
  await M.ZPrefs.setb("custom-ai-api-key", SECRET);
  database.set(CUSTOM + "Old", customai("Old", older(SECRET)));
  database.set(CUSTOM + "New", customai("New", raw("custom-ai-api-key")));
  for (const key of ["custom-ai", CUSTOM + "Old", CUSTOM + "New"]) {
    assert.equal((await M.CustomAI.params(key)).apikey, SECRET);
  }
  const before = [...database];
  await start(computer("another"));
  assert.equal((await M.CustomAI.params(CUSTOM + "Old")).apikey, SECRET);
  for (const [key, name] of [
    ["custom-ai", "Custom AI"],
    [CUSTOM + "New", '"New"'],
  ]) {
    await assert.rejects(M.CustomAI.params(key), (why) => why.startsWith(`The key of ${name} cannot be read.`));
  }
  assert.deepEqual([...database], before);
  nosecret();
});

test("a Custom AI saved just after its key was typed has that key", async () => {
  M.ZPrefs.set("custom-ai-api-key", older("before"));
  const typing = M.ZPrefs.setb("custom-ai-api-key", SECRET);
  await M.CustomAI.savesettings("Mine");
  await typing;
  assert.equal((await M.CustomAI.params(CUSTOM + "Mine")).apikey, SECRET);
});

/** One key of each kind there is, all of the older form. */
function manykeys() {
  for (const key of Object.keys(M.KEYS)) M.ZPrefs.set(key, older(`${key} ${SECRET}`));
  for (const name of ["One", "Two", "Three"]) database.set(CUSTOM + name, customai(name, older(`${name} ${SECRET}`)));
  database.set(CUSTOM + "No key", customai("No key", ""));
  database.set(CUSTOM + "Damaged", `{"apikey":"`);
}
async function allread() {
  for (const key of Object.keys(M.KEYS)) assert.equal(await M.ZPrefs.getb(key), `${key} ${SECRET}`);
  for (const name of ["One", "Two", "Three"]) {
    const data = JSON.parse(database.get(CUSTOM + name));
    assert.deepEqual([data.name, data.use, data.format], [name, true, "(data) => data"]);
    assert.equal((await M.CustomAI.params(CUSTOM + name)).apikey, `${name} ${SECRET}`);
  }
}

test("protecting all the keys: each is done, and nothing else changes", async () => {
  manykeys();
  const count = Object.keys(M.KEYS).length;
  assert.deepEqual(await M.ZPrefs.protectkeys(), { done: count, failed: [] });
  assert.deepEqual(await M.CustomAI.protectkeys(), { done: 3, failed: [] });
  for (const key of Object.keys(M.KEYS)) assert.ok(isprotected(raw(key)));
  assert.equal(database.get(CUSTOM + "Damaged"), `{"apikey":"`);
  assert.equal(database.get(CUSTOM + "No key"), customai("No key", ""));
  const states = [...(await M.ZPrefs.keystates()), ...(await M.CustomAI.keystates())];
  assert.ok(states.length === count + 3 && states.every(({ state }) => state === "protected"));
  await start(store);
  await allread();
  assert.deepEqual(await M.ZPrefs.protectkeys(), { done: 0, failed: [] });
  nosecret();
});

test("protecting that stops half way loses nothing, and says which were not done", async () => {
  manykeys();
  const { encrypt } = store;
  let left = 4;
  store.encrypt = async function (text) {
    if ((left -= 1) < 0) throw new Error("the store is closed");
    return encrypt.call(this, text);
  };
  const names = Object.values(M.KEYS);
  assert.deepEqual(await M.ZPrefs.protectkeys(), { done: 4, failed: names.slice(4) });
  left = 1;
  assert.deepEqual(await M.CustomAI.protectkeys(), { done: 1, failed: ['"Two"', '"Three"'] });
  await allread();
  await start(store);
  await allread();
});

test("a Custom AI that cannot be saved again keeps its key", async () => {
  manykeys();
  const { set } = globalThis.__Prefs;
  globalThis.__Prefs.set = async () => {
    throw new Error("disk full");
  };
  try {
    assert.deepEqual(await M.CustomAI.protectkeys(), { done: 0, failed: ['"One"', '"Two"', '"Three"'] });
  } finally {
    globalThis.__Prefs.set = set;
  }
  await allread();
});

test("a key changed while the keys are being protected keeps the change", async () => {
  M.ZPrefs.set("openai-api-key", older(SECRET));
  const all = M.ZPrefs.protectkeys();
  await M.ZPrefs.setb("openai-api-key", "changed");
  await all;
  assert.equal(await M.ZPrefs.getb("openai-api-key"), "changed");

  M.ZPrefs.set("openai-api-key", older(SECRET));
  const again = M.ZPrefs.protectkeys();
  M.ZPrefs.clear("openai-api-key");
  assert.deepEqual([await again, raw("openai-api-key")], [{ done: 0, failed: [] }, ""]);
});

test("every key there is, is in the list", () => {
  const parts = "../../../app/chrome/content/xhtml/preferences/parts/";
  const files = "translation dropbox tesseract mcp bridge".split(" ");
  const fields = files.flatMap((name) => {
    const inputs = readFileSync(here(`${parts}${name}.xhtml`), "utf-8").match(/<(html:)?input[^>]*>/g) ?? [];
    return inputs.filter((input) => input.includes('type="password"')).map((i) => /data-key="([^"]+)"/.exec(i)?.[1]);
  });
  assert.ok(fields.length >= 6);
  // Those typed in "My AIs"
  const services = Object.values(M.Providers.configs).flatMap((config) => [config.apikeypref, config.legacyapikeypref]);
  for (const key of [...fields, ...services, ...M.SECRET_PREFS].filter(Boolean))
    assert.ok(M.KEYS[key], `${key} is not in KEYS`);
});

/** The "API keys" section of the settings, run as it is. */
async function pane() {
  const element = () => ({ textContent: "", hidden: true, disabled: false });
  const lines = Object.fromEntries(
    ["status", "unreadable", "protect", "result"].map((name) => [`keys-${name}`, element()]),
  );
  const field = { dataset: { key: "openai-api-key" }, placeholder: "" };
  const window = vm.createContext({
    Zotero: { AppBase: { Engine: { Core: { ZPrefs: M.ZPrefs, Ai: { CustomAI: M.CustomAI } } } }, log: Zotero.log },
    document: { getElementById: (id) => lines[id], querySelectorAll: () => [field] },
  });
  window.window = window;
  vm.runInContext(readFileSync(here("../../../app/chrome/content/xhtml/preferences/parts/keys.js"), "utf-8"), window);
  await window.ZeNotes_Keys.init();
  const text = (name) => lines[`keys-${name}`].textContent;
  return { keys: window.ZeNotes_Keys, button: lines["keys-protect"], field, text };
}

test("the settings offer to protect the keys only while there is something to do", async () => {
  let { keys, button, text } = await pane();
  assert.deepEqual([button.hidden, text("status")], [true, "On: keys are protected by this computer."]);

  M.ZPrefs.set("openai-api-key", older(SECRET));
  database.set(CUSTOM + "One", customai("One", older(SECRET)));
  await keys.refresh();
  assert.deepEqual([button.hidden, text("status")], [false, 'Not protected yet: OpenAI, "One".']);
  await keys.protect();
  assert.deepEqual([button.hidden, button.disabled, text("result")], [true, false, "2 keys protected."]);
  assert.equal(text("status"), "On: keys are protected by this computer.");

  const kept = raw("openai-api-key");
  await start(computer("another"));
  let field;
  ({ field, text } = await pane());
  assert.match(text("unreadable"), /^Saved, but cannot be read here: OpenAI, "One"\./);
  assert.equal(field.placeholder, "Saved, but cannot be read here");
  assert.equal(raw("openai-api-key"), kept);

  M.ZPrefs.set("openai-api-key", older(SECRET));
  await start(null);
  ({ button, text } = await pane());
  assert.deepEqual(
    [button.hidden, text("status")],
    [true, "Not available on this computer: keys are saved in the older form."],
  );
});

test("a text put in a Custom AI's request is put in as it is", () => {
  const data = "It costs $& or $1, $$5 and $`x$'";
  const asked = M.CustomAI.applyvar({ body: { messages: ["Read: ${data} (${data})"] } }, { data });
  assert.deepEqual(asked, { body: { messages: [`Read: ${data} (${data})`] } });
});
