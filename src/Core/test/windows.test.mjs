// What is done once a window is closed, however it is closed; and Zotero without its main window, as on a Mac.
//   node --test src/Core/test/windows.test.mjs
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const load = async (name) => {
  const entry = fileURLToPath(new URL(`../${name}.ts`, import.meta.url));
  const { outputFiles } = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm" });
  return (await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`)).default;
};
const Windows = await load("Windows");
const Shortcut = await load("Shortcut");

let observers;
let main;
let settings;
const tell = (win, topic = "domwindowclosed") => [...observers].forEach((o) => o.observe(win, topic));
beforeEach(() => {
  observers = new Set();
  main = null;
  settings = {};
  globalThis.Zotero = { getMainWindow: () => main };
  globalThis.Services = {
    startup: { shuttingDown: false },
    wm: { getMostRecentWindow: () => settings },
    ww: { registerNotification: (o) => observers.add(o), unregisterNotification: (o) => observers.delete(o) },
  };
});

test("it is done once, for that window only, and then nothing listens", () => {
  const win = {};
  let times = 0;
  Windows.whenclosed(win, () => times++);
  tell({});
  tell(win, "domwindowopened");
  assert.deepEqual([times, observers.size], [0, 1]);
  tell(win);
  tell(win);
  assert.deepEqual([times, observers.size], [1, 0]);
});

test("when Zotero quits, nothing is done", () => {
  Windows.whenclosed(settings, () => assert.fail());
  Services.startup.shuttingDown = true;
  tell(settings);
  assert.equal(observers.size, 0);
});

test("without a main window, another is used to open one, and what needs it says so", () => {
  assert.equal(Windows.any(), settings);
  assert.throws(() => Windows.main(), /main window is closed. Open it/);
  main = {};
  assert.deepEqual([Windows.any() === main, Windows.main() === main], [true, true]);
});

test("the key of shortcuts is Cmd on a Mac, where Ctrl still works, and Ctrl elsewhere", () => {
  const pressed = () => [
    Shortcut.ispressed({ ctrlKey: true, metaKey: false }),
    Shortcut.ispressed({ ctrlKey: false, metaKey: true }),
    Shortcut.ispressed({ ctrlKey: false, metaKey: false }),
  ];
  assert.deepEqual([Shortcut.key(), pressed()], ["Ctrl", [true, false, false]]);
  Zotero.isMac = true;
  assert.deepEqual([Shortcut.key(), pressed()], ["Cmd", [true, true, false]]);
});
