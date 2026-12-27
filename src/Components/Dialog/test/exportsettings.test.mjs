// "Export setting": the notes and comments are ticked until some are chosen, and a choice made is kept.
//   node --test "src/Components/Dialog/test/*.test.mjs"
// React draws for real, on a page made for the tests; the settings are stood in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { newPage } from "../../../Core/Ocr/test/page.mjs";

const KEY = "export-fields/7";
const PARTS = ["display-data-Gap", "display-data-Main comment"];
const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));
async function until(test) {
  for (const end = Date.now() + 5000; !test() && Date.now() < end; ) await pause(2);
  await pause();
}
let stored;
globalThis.__prefs = {
  get: async (key, missing) => stored[key] ?? missing,
  set: async (key, value) => void (stored[key] = value),
};
const last = (page) => void Object.assign(globalThis, { window: page, document: page.document });
last(newPage());

const { outputFiles } = await build({
  stdin: {
    contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import ExportSettingDialog from "./ExportSettingDialog";
      import DataSettings from "../../Core/Actions/DataSettings";
      import TableSettings from "../../Core/Actions/TableSettings";
      export const optionsOf = () => TableSettings.generate({});
      export const tablesettings = optionsOf();
      export const draw = (container, labels, onUpdate) => {
        const table = { querySelectorAll: () => labels.map((innerText) => ({ innerText })) };
        const datasettings = DataSettings.generate({ data: { table } });
        createRoot(container).render(
          <ExportSettingDialog datasettings={datasettings} tablesettings={tablesettings} onUpdate={onUpdate} collectionid="7" />,
        );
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
        b.onResolve({ filter: /\/(Prefs|Display)$|\.css$/ }, ({ path }) => ({ path, namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
          contents: path.endsWith(".css")
            ? "export default {};"
            : path.endsWith("Display")
              ? "export default { mode: () => globalThis.__display };"
              : "export default globalThis.__prefs;",
        }));
      },
    },
  ],
});
globalThis.__display = "boxes";
const { draw, tablesettings, optionsOf } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

/** Opens the dialog on a table with these parts. */
async function open(...labels) {
  const page = newPage();
  last(page);
  let exported;
  draw(page.root, labels, (settings) => (exported = settings));
  const box = (key) => page.root.all("input").find((input) => input.attributes["data-key"] === key);
  await until(() => box("checkall") && exported);
  return {
    page,
    /** The parts ticked, and whether "Check all" is. */
    ticked: () => [
      page.root
        .all("input")
        .filter((input) => input.checked && input.attributes["data-key"]?.startsWith("display-data-"))
        .map((input) => input.attributes["data-key"]),
      box("checkall").checked,
    ],
    /** The kind of file chosen in the window, and the one an export made now would have. */
    kind: () => [page.root.all("input").find((e) => e.type === "radio" && e.checked)?.value, exported.filetype],
    choose: async (ending) => {
      const before = exported;
      const radio = page.root.all("input").find((e) => e.type === "radio" && e.value === ending);
      radio.checked = true;
      page.does("click", radio);
      await until(() => exported !== before);
    },
    /** What an export made now would keep. */
    kept: () => Object.keys(exported).filter((key) => key.startsWith("display-data-") && exported[key] === "true"),
    click: async (key) => {
      const before = exported;
      box(key).checked = !box(key).checked;
      page.does("click", box(key));
      await until(() => exported !== before);
    },
  };
}
const store = (choices) => (stored[KEY] = JSON.stringify(choices));

beforeEach(() => {
  stored = {};
});

const untouched = { displayquote: "true", checkall: "true", [PARTS[0]]: "false", [PARTS[1]]: "false" };
for (const [what, choices] of Object.entries({
  "nothing stored": undefined,
  "only what opening the dialog stored before": untouched,
})) {
  test(`with ${what}, all the notes and comments are ticked and exported`, async () => {
    if (choices) store(choices);
    const dialog = await open("Gap", "Main comment");
    assert.deepEqual(dialog.ticked(), [PARTS, true]);
    assert.deepEqual(dialog.kept(), PARTS);
  });
}

test("damaged settings do not keep the dialog from opening", async () => {
  stored[KEY] = "{damaged";
  assert.deepEqual((await open("Gap", "Main comment")).kept(), PARTS);
});

test("a choice stored is kept, and Check all shows that not all is ticked", async () => {
  store({ ...untouched, [PARTS[1]]: "true" });
  const dialog = await open("Gap", "Main comment");
  assert.deepEqual(dialog.ticked(), [[PARTS[1]], false]);
});

test("unticking all of them one by one is a choice too", async () => {
  const dialog = await open("Gap", "Main comment");
  for (const key of PARTS) await dialog.click(key);
  assert.deepEqual(dialog.ticked(), [[], false]);
  assert.deepEqual((await open("Gap", "Main comment")).kept(), []);
});

test("a part that came since is ticked when all the others are, and only then", async () => {
  store({ checkall: "true", [PARTS[1]]: "true" });
  assert.deepEqual((await open("Gap", "Main comment")).kept(), PARTS);
  store({ checkall: "false", [PARTS[1]]: "true", "display-data-Gone": "false" });
  assert.deepEqual((await open("Gap", "Main comment")).kept(), [PARTS[1]]);
});

test("the advanced settings speak plain words, explained by an (i), and are stored as before", async () => {
  const dialog = await open("Gap");
  const { root } = dialog.page;
  const tab = root.all("button").find((button) => button.textContent.trim() === "Advanced settings");
  dialog.page.does("click", tab);
  await until(() => root.all("legend").some((e) => e.textContent === "Styles"));
  const words = [...root.all("legend"), ...root.all("label")].map((e) => e.textContent);
  assert.ok(words.includes("Remove cell colors"), words.join());
  assert.deepEqual(
    words.filter((word) => /\btd\b|legend|docx|metadata|element/i.test(word)),
    [],
  );
  const explained = Object.values(tablesettings)
    .flatMap(Object.values)
    .flatMap(({ info }) => info ?? []);
  const shown = () => root.all("span").filter((e) => e.attributes.role === "img");
  const infos = new Set(shown().map((e) => e.attributes.title));
  // Some are only for one kind of file
  for (const kind of ["zip", "html"]) {
    await dialog.choose(kind);
    for (const { attributes } of shown()) infos.add(attributes.title);
  }
  assert.ok(explained.length > 0);
  assert.deepEqual(
    explained.filter((info) => !infos.has(info)),
    [],
  );
  // What an export reads, and what was chosen before, go by these
  const choices = JSON.parse(stored[KEY]);
  const keys = Object.keys(choices).filter(
    (key) => /^(remove|create|ydocx(?!meta.))/.test(key) || key === "ydocxmetadata",
  );
  assert.deepEqual(Object.fromEntries(keys.map((key) => [key, choices[key]])), {
    removetdstyle: "false",
    removehighlights: "false",
    removeicons: "false",
    removemainlegends: "false",
    removesublegends: "false",
    removeempty: "true",
    createfolder: "false",
    ydocxstyle: "Normal",
    ydocxmetadata: "true",
  });
});

test("the kind of file is asked first: Word until another is chosen, which is remembered", async () => {
  const dialog = await open("Gap");
  assert.deepEqual(dialog.kind(), ["docx", "docx"]);
  await dialog.choose("xlsx");
  assert.deepEqual(dialog.kind(), ["xlsx", "xlsx"]);
  assert.deepEqual((await open("Gap")).kind(), ["xlsx", "xlsx"]);
  store({ ...JSON.parse(stored[KEY]), filetype: "odd" });
  assert.deepEqual((await open("Gap")).kind(), ["docx", "docx"]);
});

test("the options that do nothing for the kind of file are not shown", async () => {
  const dialog = await open("Gap");
  const { root } = dialog.page;
  const tab = root.all("button").find((button) => button.textContent.trim() === "Advanced settings");
  dialog.page.does("click", tab);
  await until(() => root.all("legend").some((e) => e.textContent === "Styles"));
  const groups = () => root.all("legend").map((e) => e.textContent.trim());
  const only = () => [groups().includes("Output"), groups().some((name) => name.startsWith("One Word file per paper"))];
  assert.deepEqual(only(), [false, false]);
  await dialog.choose("html");
  assert.deepEqual(only(), [true, false]);
  await dialog.choose("zip");
  assert.deepEqual(only(), [false, true]);
});

test("the options about icons are there only when the display has icons", () => {
  const keys = () => Object.values(optionsOf()).flatMap((group) => Object.keys(group));
  assert.ok(["removeicons", "removemainlegends"].every((key) => keys().includes(key)));
  for (const mode of ["flat", "no-icons", "legacy"]) {
    globalThis.__display = mode;
    assert.ok(!["removeicons", "removemainlegends"].some((key) => keys().includes(key)), mode);
    assert.ok(keys().includes("removesublegends"), mode);
  }
  globalThis.__display = "boxes";
});
