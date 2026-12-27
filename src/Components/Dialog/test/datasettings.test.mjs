// "AI data settings": what is ticked is what is sent, and nothing is stored before the person changes something.
//   node --test "src/Components/Dialog/test/*.test.mjs"
// React draws for real, on a page made for the tests; the settings are stood in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { newPage } from "../../../Core/Ocr/test/page.mjs";

const KEY = "data-settings-fields/7";
const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));
/** What is drawn takes longer on a busy computer. Then a moment more, for what should not come. */
async function until(test) {
  for (const end = Date.now() + 5000; !test() && Date.now() < end; ) await pause(2);
  await pause();
}
let stored;
let told;
let reading;
globalThis.__prefs = {
  get: async (key, missing) => (reading ? reading() : (stored[key] ?? missing)),
  set: async (key, value) => void (stored[key] = value),
};
globalThis.Zotero = { logError() {}, getMainWindow: () => ({ alert: (text) => void told.push(text) }) };
const last = (page) => void Object.assign(globalThis, { window: page, document: page.document });
last(newPage());

const { outputFiles } = await build({
  stdin: {
    contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import DataSettingDialog from "./DataSettingDialog";
      import DataSettings from "../../Core/Actions/DataSettings";
      const datasettings = (labels) =>
        DataSettings.generate({ data: { table: { querySelectorAll: () => labels.map((innerText) => ({ innerText })) } } });
      export const draw = (container, labels) => {
        const root = createRoot(container);
        root.render(<DataSettingDialog datasettings={datasettings(labels)} onUpdate={() => {}} collectionid="7" />);
        return root;
      };`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "tsx",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /\/Prefs$|\.css$/ }, ({ path }) => ({ path, namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
          contents: path.endsWith(".css") ? "export default {};" : "export default globalThis.__prefs;",
        }));
      },
    },
  ],
});
const { draw } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

/** Opens the dialog on a table with these parts. */
async function open(...labels) {
  const page = newPage();
  last(page);
  draw(page.root, labels);
  const boxes = () => page.root.all("input");
  const box = (key) => boxes().find((input) => input.attributes["data-key"] === key);
  // The settings are read first. None is ticked when they cannot be: this is told.
  await until(() => told.length || boxes().some((input) => input.checked));
  return {
    ticked: () => boxes().flatMap((input) => (input.checked ? [input.attributes["data-key"]] : [])),
    click: async (key) => {
      box(key).checked = !box(key).checked;
      const before = stored[KEY];
      page.does("click", box(key));
      await until(() => stored[KEY] !== before);
    },
  };
}
const GENERAL = ["displayquote", "displaycitation", "displayauthor"];
const saved = () => JSON.parse(stored[KEY]);

beforeEach(() => {
  stored = {};
  told = [];
  reading = null;
});

for (const settings of [undefined, '{"Default":"","Tags and parts":""}', "{damaged"]) {
  test(`with ${settings ?? "nothing"} stored, all is ticked, and opening stores nothing`, async () => {
    if (settings) stored[KEY] = settings;
    const dialog = await open("Gap", "Main comment");
    assert.deepEqual(dialog.ticked(), [...GENERAL, "checkall", "display-data-Gap", "display-data-Main comment"]);
    assert.equal(stored[KEY], settings);
    // The first change keeps the others
    await dialog.click("display-data-Gap");
    assert.equal(saved()["display-data-Gap"], "false");
    assert.equal(saved()["display-data-Main comment"], "true");
    assert.deepEqual(dialog.ticked(), [...GENERAL, "display-data-Main comment"]);
  });
}

test("unticking the quotes first leaves out no note", async () => {
  await (await open("Gap")).click("displayquote");
  assert.deepEqual([saved()["displayquote"], saved()["display-data-Gap"]], ["false", "true"]);
});

test("a choice stored is shown as it is", async () => {
  stored[KEY] = '{"display-data-Gap":"true","displayauthor":"false"}';
  const dialog = await open("Gap", "Main comment");
  assert.deepEqual(dialog.ticked(), ["displayquote", "displaycitation", "display-data-Gap"]);
  assert.equal(stored[KEY], '{"display-data-Gap":"true","displayauthor":"false"}');
});

test("settings that cannot be read are told, and cannot be replaced", async () => {
  reading = () => Promise.reject(new Error("database is locked"));
  const dialog = await open("Gap");
  assert.deepEqual([dialog.ticked(), told.length, stored], [[], 1, {}]);
});
