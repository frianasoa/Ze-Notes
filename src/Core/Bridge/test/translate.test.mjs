// The bridge translates to the language the settings show: English while none was chosen.
//   node --test src/Core/Bridge/test/
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

globalThis.prefs = {};
globalThis.asked = [];

const nothing = `export default {};`;
const stubs = {
  "../Ai": `export default { Providers: { configs: {} }, CustomAI: { settinglist: async () => ({}) } };`,
  "../Translation": `const translate = async (text, language) => (asked.push([text, language]), text);
    export default { DeepL: { translate }, Google: { translate } };`,
  "../Utils": nothing,
  "../ZPrefs": `export default { get: (key, d = "") => prefs[key] ?? d, getb: async (key, d = "") => prefs[key] ?? d };`,
  "./changes": nothing,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../commands.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^\.\.?\// }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { catalogue } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

beforeEach(() => {
  asked.length = 0;
  prefs = { "deepl-api-key": "invented" };
});

const deepl = async () => (await catalogue()).find(({ id }) => id === "translate.deepl");
const pieces = [{ element: "", value: "Bonjour" }];

for (const [what, stored] of [
  ["never chosen", undefined],
  ["stored empty", ""],
]) {
  test(`a language ${what}: English, as the settings show`, async () => {
    if (stored !== undefined) prefs["translation-language"] = stored;
    const command = await deepl();
    assert.deepEqual([command.label, command.available, command.why], ["DeepL → en", true, undefined]);
    await command.run(pieces, () => {});
    assert.deepEqual(asked, [["Bonjour", "en"]]);
  });
}

test("the language chosen is used", async () => {
  prefs["translation-language"] = "fr";
  const command = await deepl();
  assert.equal(command.label, "DeepL → fr");
  await command.run(pieces, () => {});
  assert.deepEqual(asked, [["Bonjour", "fr"]]);
});

test("without a key it is still said to be unavailable", async () => {
  delete prefs["deepl-api-key"];
  const command = await deepl();
  assert.deepEqual([command.available, command.why], [false, "No API key for DeepL"]);
});
