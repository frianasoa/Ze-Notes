// DeepL is offered in the table's menus only while there is a key for it.
//   node --test "src/Components/MenuItems/test/*.test.mjs"
// The menu's own code, with the real settings and keys; Zotero, the icons and the actions are stood in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as TranslationMenu } from "./TranslationMenu";
      export { default as ZPrefs } from "../../Core/ZPrefs";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^react|\/Actions$/ }, () => ({ path: "other", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: "module.exports = new Proxy({}, { get: () => undefined });",
        }));
      },
    },
  ],
});
globalThis.require = createRequire(import.meta.url);
const { TranslationMenu, ZPrefs } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const KEY = "deepl-api-key";
const settings = new Map();
globalThis.Zotero = {
  Prefs: {
    get: (key) => settings.get(key),
    set: (key, value) => void settings.set(key, value),
    clear: (key) => void settings.delete(key),
  },
  log: () => {},
};
beforeEach(() => settings.clear());

/** What the menu of a cell offers. */
function offered() {
  const context = { MenuItems: { main: {}, resetkeys: [] } };
  TranslationMenu.insert(context, { currentTarget: {} }, [{ key: "cell", label: "Cell" }]);
  return Object.values(context.MenuItems.main).flatMap(({ label, submenu }) => (submenu ? [label] : []));
}

test("the language is said in full", () => {
  const context = { MenuItems: { main: {}, resetkeys: [] } };
  const quote = () => {
    TranslationMenu.insert(context, { currentTarget: {} }, [{ key: "quote", label: "Quote" }]);
    return context.MenuItems.main.translatewithgoogle.submenu.quote.label;
  };
  assert.equal(quote(), "Quote to English");
  ZPrefs.set("translation-language", "fr");
  assert.equal(quote(), "Quote to French");
});

test("DeepL is offered with a key, and no longer once it is emptied, however that is stored", async () => {
  assert.deepEqual(offered(), ["Google translate"]);
  await ZPrefs.setb(KEY, "invented");
  assert.deepEqual(offered(), ["Google translate", "DeepL translate"]);
  for (const emptied of ["", "  "]) {
    await ZPrefs.setb(KEY, emptied);
    assert.notEqual(ZPrefs.get(KEY), "", "something is stored");
    assert.deepEqual(offered(), ["Google translate"]);
  }
  ZPrefs.set(KEY, "damaged");
  assert.deepEqual(offered(), ["Google translate"]);
  assert.equal(ZPrefs.get(KEY), "damaged");
  ZPrefs.clear(KEY);
  assert.deepEqual(offered(), ["Google translate"]);
});
