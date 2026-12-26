// The display of the table's cells: the one chosen, else the one of the older settings, else Flat.
//   node --test src/Core/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../Display.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  external: ["crypto"],
});
let stored = {};
globalThis.Zotero = { Prefs: { get: (key) => stored[key.replace("extensions.zenotes.v1.", "")] }, log() {} };
const { default: Display } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
const mode = (prefs) => {
  stored = prefs;
  return Display.mode();
};

test("Flat when nothing was ever chosen, or the older settings are off", () => {
  assert.equal(mode({}), "flat");
  assert.equal(mode({ "legacy-display": "false", "hide-main-legend": false }), "flat");
});

test("who had ticked an older setting keeps it, stored as a word or not", () => {
  assert.equal(mode({ "legacy-display": true }), "legacy");
  assert.equal(mode({ "legacy-display": "true", "hide-main-legend": true }), "legacy");
  assert.equal(mode({ "hide-main-legend": "TRUE" }), "no-icons");
});

test("the choice goes before the older settings, Flat too", () => {
  for (const display of ["flat", "boxes", "no-icons", "legacy"]) {
    assert.equal(mode({ display, "legacy-display": true, "hide-main-legend": true }), display);
  }
});

test("a value that is no display counts as none", () => {
  assert.equal(mode({ display: "constructor" }), "flat");
  assert.equal(mode({ display: "", "legacy-display": true }), "legacy");
});
