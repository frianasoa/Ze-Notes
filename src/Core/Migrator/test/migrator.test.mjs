// Coming from the first version: a key that was emptied is not taken for one, and no key that is there is replaced.
//   node --test src/Core/Migrator/test/migrator.test.mjs
// Zotero's preferences, its key store and Ze-Notes' database are stood in for. The keys are invented.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  Database: "export default { version: 'v1' };",
  Prefs: "export default globalThis.__Prefs;",
  TablePrefs: "export default { migrate: async () => {} };",
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as Migrator } from "./Migrator";
      export { default as ZPrefs } from "./ZPrefs";
      export { default as KeyStore } from "./KeyStore";
      export { default as Crypto } from "./Crypto";
      export { default as Config } from "../Config";`,
    resolveDir: fileURLToPath(new URL("../..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /\/(Database|Prefs|TablePrefs)$/ }, ({ path }) => ({
          path: path.split("/").at(-1),
          namespace: "stub",
        }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
  logOverride: { "import-is-undefined": "silent" },
});

const stored = new Map();
const database = new Map();
globalThis.__Prefs = {
  get: async (key) => database.get(key),
  set: async (key, value) => void database.set(key, value),
};
globalThis.Zotero = {
  Prefs: {
    get: (key) => stored.get(key),
    set: (key, value) => void stored.set(key, value),
    clear: (key) => void stored.delete(key),
  },
  log() {},
};
/** The computer's store: what it protects is only read by the same one. */
const computer = (name = "mine") => ({
  available: true,
  encrypt: async (text) => `oskv1:${name}:${Buffer.from(text).toString("base64")}`,
  decrypt: async (value) => {
    const [, owner, text] = value.split(":");
    if (owner !== name) throw new Error("not readable");
    return Buffer.from(text, "base64").toString();
  },
});
const { Migrator, ZPrefs, KeyStore, Crypto, Config } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const older = (text) => Crypto.encrypt(text, Config.znkey);
const CUSTOM = "custom-ai-api-key";
const [OPENAI, GEMINI] = ["openai-api-key", "gemini-api-key"];
/** What the first version had, as `migrate.js` gives it. */
const had = (keys) =>
  Object.fromEntries(Object.entries(keys).map(([key, value]) => [key, { key, value, encrypt: true }]));
/** The keys of the Custom AI made, by name. */
async function made() {
  // They are saved a moment after the migration ends.
  await new Promise((resolve) => setTimeout(resolve, 20));
  const names = [...database.keys()].filter((key) => key.startsWith("custom-ai-settings/"));
  const entries = names.map(async (key) => {
    const { name, apikey } = JSON.parse(database.get(key));
    return [name, await KeyStore.read(apikey)];
  });
  return Object.fromEntries(await Promise.all(entries));
}

beforeEach(() => {
  stored.clear();
  database.clear();
  globalThis.Zotero.OSKeyStore = computer();
});

test("without any key, no Custom AI is made and no key is saved", async () => {
  await Migrator.migrateprefs(had({ [OPENAI]: "", [GEMINI]: "", [CUSTOM]: "" }));
  assert.deepEqual([await made(), stored.size], [{}, 0]);
  assert.equal(await Migrator.ismigrated(), true);
});

test("an emptied key of OpenAI does not hide that of Gemini", async () => {
  for (const system of [computer(), undefined]) {
    stored.clear();
    database.clear();
    globalThis.Zotero.OSKeyStore = system;
    ZPrefs.set(OPENAI, older(""));
    await Migrator.migrateprefs(had({ [OPENAI]: "", [GEMINI]: "invented-gemini" }));
    assert.deepEqual(await made(), {
      "Summarize (Gemini)": "invented-gemini",
      "Paraphrase (Gemini)": "invented-gemini",
    });
    assert.equal(await ZPrefs.getb(CUSTOM), "invented-gemini");
    assert.equal(KeyStore.isprotected(ZPrefs.get(CUSTOM)), Boolean(system));
  }
});

test("a key that is there is neither replaced nor removed, protected or not", async () => {
  for (const kept of [older("mine-now"), await computer().encrypt("mine-now"), await computer("other").encrypt("x")]) {
    for (const before of ["", "from-the-first-version"]) {
      stored.clear();
      database.clear();
      for (const key of [OPENAI, CUSTOM, "deepl-api-key"]) ZPrefs.set(key, kept);
      await Migrator.migrateprefs(had({ [OPENAI]: before, "deepl-api-key": before, [CUSTOM]: before }));
      for (const key of [OPENAI, CUSTOM, "deepl-api-key"]) assert.equal(ZPrefs.get(key), kept, key);
      assert.deepEqual(await made(), {});
    }
  }
});

test("the key of the Custom AI of the first version is not lost to that of OpenAI", async () => {
  await Migrator.migrateprefs(had({ [OPENAI]: "invented-openai", [CUSTOM]: "invented-own" }));
  assert.deepEqual([await ZPrefs.getb(OPENAI), await ZPrefs.getb(CUSTOM)], ["invented-openai", "invented-own"]);
});

test("a key of OpenAI makes its two Custom AI, as before", async () => {
  await Migrator.migrateprefs(had({ [OPENAI]: "invented-openai", [GEMINI]: "invented-gemini" }));
  assert.deepEqual(await made(), {
    "Summarize (OpenAI)": "invented-openai",
    "Paraphrase (OpenAI)": "invented-openai",
  });
});
