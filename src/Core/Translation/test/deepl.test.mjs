// Which address a DeepL key goes to: a free one (":fx") and a paid one each have their own.
//   node --test src/Core/Translation/test/deepl.test.mjs
// `fetch` is stood in for; the keys are invented.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../DeepL.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /ZPrefs$/ }, () => ({ path: "ZPrefs", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: "export default { getb: async () => globalThis.__saved };",
        }));
      },
    },
  ],
});
const { default: DeepL } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const FREE = "invented-free:fx";
const PAID = "invented-paid";
let asked;
beforeEach(() => {
  asked = [];
  globalThis.fetch = async (url, { headers, body }) => {
    asked.push([url, headers.Authorization, body && JSON.parse(body)]);
    const usage = { character_count: 3, character_limit: 500000 };
    return new Response(JSON.stringify(url.endsWith("/usage") ? usage : { translations: [{ text: "Hello" }] }));
  };
});

const cases = [
  ["a free key", FREE, "https://api-free.deepl.com", FREE],
  ["a paid key", PAID, "https://api.deepl.com", PAID],
  ["a free key with spaces around it", `  ${FREE} \n`, "https://api-free.deepl.com", FREE],
  ["a paid key with spaces around it", `  ${PAID} \n`, "https://api.deepl.com", PAID],
  ["a paid key with :fx elsewhere", "a:fx-b", "https://api.deepl.com", "a:fx-b"],
];
for (const [name, key, address, sent] of cases) {
  test(`${name} is checked, then used, at its own address`, async () => {
    assert.equal(await DeepL.checkkey(key), "valid");
    globalThis.__saved = key;
    await DeepL.translate("Manahoana", "en");
    assert.deepEqual(asked, [
      [`${address}/v2/usage`, `DeepL-Auth-Key ${sent}`, undefined],
      [`${address}/v2/translate`, `DeepL-Auth-Key ${sent}`, { text: ["Manahoana"], target_lang: "EN" }],
    ]);
  });
}

test("a key refused at its address is not tried at the other", async () => {
  for (const key of [FREE, PAID]) {
    asked = [];
    globalThis.fetch = async (url) => {
      asked.push(url);
      return new Response("{}", { status: 403 });
    };
    assert.equal(await DeepL.checkkey(key), "refused");
    assert.equal(asked.length, 1);
  }
});
