// A saved Custom AI is neither deleted nor replaced without asking, and a damaged one spoils nothing else.
//   node --test src/Core/Translation/test/customai.test.mjs
// The settings' own code with the real engine: see page.mjs for what is stood in for. The keys are invented.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import * as page_ from "../../Ai/test/page.mjs";

const { PREFIX, clear, engine, older, pref, read, saved, setkey, setpref, settings, settle, world } = page_;
const { CustomAI } = engine.Ai;

const SECRET = "invented-key";
const CHOICE = "tesseract-correction-ai-model";

/** One saved before: its key, and what tells it from a new one. */
const old = (name, more) =>
  saved(name, { apikey: older(SECRET), url: "https://x.invalid/", userprompt: "old", ...more });
const promptof = (name) => read(name).userprompt;
const names = () => [...world.database.keys()].map((key) => key.replace(PREFIX, ""));

let page;
beforeEach(() => clear());

/** Adds a Custom AI with this name, the form left open when it is not saved. */
async function save(name, userprompt = "new") {
  if (!page.mine.opened) await page.click("add");
  await page.type("service", "custom");
  await page.type("name", name);
  await page.type("userprompt", userprompt);
  await page.click("save");
}
async function tick(name) {
  page.cells(name).box.click();
  await settle();
}

test("deleting asks first, by name; Cancel changes nothing", async () => {
  for (const name of ["One", "Two"]) old(name);
  page = await settings();
  await page.press("One", "remove");
  assert.deepEqual([names(), page.asked], [["One", "Two"], ['Delete "One"? Its API key and prompts are deleted too.']]);
  page.agreed = true;
  await page.press("One", "remove");
  assert.deepEqual([names(), page.names(), page.said], [["Two"], ["Two"], []]);
});

test("a delete that fails is told, without what the database says", async () => {
  old("One");
  page = await settings();
  [world.failing, page.agreed] = ["DELETE", true];
  await page.press("One", "remove");
  assert.deepEqual([names(), page.said], [["One"], ['"One" could not be deleted. Try again.']]);
});

test("a new name is saved without a question, in the same form as before, and is in the menus", async () => {
  page = await settings();
  await save("New");
  assert.deepEqual([names(), page.names(), page.asked, page.said], [["New"], ["New"], [], []]);
  const { apikey, ...data } = read("New");
  assert.equal(apikey, "");
  assert.deepEqual(data, {
    ...{ name: "New", url: "", model: "", options: "", format: "(data) => {return [data]}" },
    ...{ systemmessage: "You are an academic assistant helping in literature review.", userprompt: "new", use: true },
  });
});

test("a name already used asks; Cancel changes nothing, and what was typed stays", async () => {
  old("One");
  const before = world.database.get(`${PREFIX}One`);
  page = await settings();
  await save("One");
  assert.equal(world.database.get(`${PREFIX}One`), before);
  assert.deepEqual(page.asked, ['"One" already exists. Replace it? Its API key and prompts are replaced too.']);
  assert.deepEqual([page.at("name").value, page.at("userprompt").value], ["One", "new"]);
  page.agreed = true;
  await page.click("save");
  assert.deepEqual([names(), promptof("One"), page.said, page.fields()], [["One"], "new", [], []]);
});

test("spaces around a name do not make it another", async () => {
  old("One");
  page = await settings();
  await save("  One ");
  assert.deepEqual([page.asked.length, promptof("One"), names()], [1, "old", ["One"]]);
  // One saved with its spaces before is the one replaced.
  world.database.clear();
  old("Two ");
  page.agreed = true;
  await save("Two");
  assert.deepEqual([page.asked.length, names(), promptof("Two ")], [2, ["Two "], "new"]);
  await save("  Three ");
  assert.deepEqual([page.asked.length, names()], [2, ["Two ", "Three"]]);
});

test("a part of a used name, or another setting's key, is not a used name", async () => {
  old("One and more");
  world.database.set(`other/${PREFIX}One`, "{}");
  page = await settings();
  await save("One");
  assert.deepEqual([page.asked, promptof("One"), promptof("One and more")], [[], "new", "old"]);
});

test("a damaged one counts as used", async () => {
  saved("One", "{damaged");
  page = await settings();
  await save("One");
  assert.deepEqual([page.asked.length, world.database.get(`${PREFIX}One`)], [1, "{damaged"]);
  page.agreed = true;
  await page.click("save");
  assert.deepEqual([promptof("One"), page.line("One")[3]], ["new", "no URL"]);
});

test("no name saves nothing", async () => {
  page = await settings();
  for (const name of ["", "   "]) await save(name);
  assert.deepEqual([world.database.size, page.said], [0, Array(2).fill("A name is needed: nothing was saved.")]);
  assert.equal(page.focused, page.at("name"));
});

test("names that cannot be read, or a failed save, change nothing and are told", async () => {
  old("One");
  page = await settings();
  page.agreed = true;
  world.failing = "SELECT";
  await save("One");
  world.failing = "INSERT";
  await save("One");
  assert.equal(promptof("One"), "old");
  assert.deepEqual(page.said, [
    "The saved AIs could not be read, so nothing was saved. Try again.",
    '"One" could not be saved. Try again.',
  ]);
});

test("replacing one keeps its Use, and nothing else of it", async () => {
  page = await settings();
  page.agreed = true;
  for (const use of [true, false]) {
    old("One", { use, more: "old" });
    await save("One");
    assert.deepEqual([read("One").use, promptof("One"), page.cells("One").box.checked], [use, "new", use]);
    assert.equal("more" in read("One"), false);
  }
  old("Never ticked");
  await save("Never ticked");
  assert.deepEqual([promptof("Never ticked"), "use" in read("Never ticked")], ["new", false]);
});

test("ticking Use while the same one is replaced loses neither", async () => {
  setpref("custom-ai-user-prompt", "new");
  for (const tickedfirst of [true, false]) {
    old("One");
    page = await settings();
    const changes = [async () => page.cells("One").box.click(), () => CustomAI.savesettings("One")];
    await Promise.all((tickedfirst ? changes : changes.reverse()).map((change) => change()));
    await settle();
    assert.deepEqual([read("One").use, promptof("One"), page.said], [true, "new", []]);
  }
});

test("several saved without waiting each keep the fields of their time", async () => {
  const saving = ["first", "second"].map((prompt) => {
    setpref("custom-ai-user-prompt", prompt);
    return CustomAI.savesettings(prompt);
  });
  await Promise.all(saving);
  assert.deepEqual([promptof("first"), promptof("second")], ["first", "second"]);
});

test("a Use that cannot be saved is told, and shown as it is", async () => {
  old("One");
  page = await settings();
  world.failing = "INSERT";
  await tick("One");
  assert.deepEqual([read("One").use, page.cells("One").box.checked], [undefined, false]);
  assert.deepEqual(page.said, ['"Use" could not be changed for "One". Try again.']);
  world.failing = "";
  await tick("One");
  assert.deepEqual([read("One").use, page.said.length], [true, 1]);
  // Deleted meanwhile: ticking does not bring it back.
  world.database.clear();
  await tick("One");
  assert.deepEqual([world.database.size, page.said.length], [0, 2]);
});

const DAMAGED = {
  "not JSON": `{"name":"not JSON","apikey":"${SECRET}`,
  null: "null",
  "a list": `["${SECRET}"]`,
  "a number": "3",
  "no name": JSON.stringify({ apikey: SECRET, use: true }),
  "a name that is not text": JSON.stringify({ name: {}, use: true }),
};

test("damaged ones are left out of the menus, listed in the settings, and stay as they are", async () => {
  old("Good");
  for (const [name, text] of Object.entries(DAMAGED)) saved(name, text);
  world.database.set(`${PREFIX}no text`, null);
  const before = [...world.database];
  assert.deepEqual(await CustomAI.settinglist(), { [`${PREFIX}Good`]: read("Good") });
  page = await settings();
  const damaged = [...Object.keys(DAMAGED), "no text"];
  assert.deepEqual(page.names(), ["Good", ...damaged].sort());
  for (const name of damaged) {
    assert.equal(page.line(name)[3], "cannot be read ⓘ");
    assert.deepEqual(
      ["box", "edit", "remove"].map((cell) => page.isoff(page.cells(name)[cell])),
      [true, true, false],
      name,
    );
  }
  await page.press("null", "remove");
  assert.deepEqual(page.asked, ['Delete "null"? Its API key and prompts are deleted too.']);
  assert.deepEqual([...world.database], before);
  page.agreed = true;
  await page.press("null", "remove");
  assert.deepEqual(
    [...world.database],
    before.filter(([key]) => key !== `${PREFIX}null`),
  );
  assert.deepEqual(page.said, []);
});

test("a damaged one still chosen somewhere is refused in plain words, without its content", async () => {
  for (const name of ["not JSON", "null", "a list", "a number"]) {
    saved(name, DAMAGED[name]);
    const why = await CustomAI.params(PREFIX + name).catch((e) => String(e));
    assert.equal(why, `The saved settings of "${name}" are unreadable. Replace or delete it in Ze Notes' settings.`);
  }
});

test("the settings open when the saved ones cannot be read, with the others", async () => {
  setkey("claude");
  old("One");
  world.failing = "SELECT";
  page = await settings();
  assert.deepEqual(page.names(), ["Claude"]);
  assert.equal(
    page.at("problem").textContent,
    "The saved AIs could not be read. Close the settings and open them again.",
  );
  assert.equal(page.isoff(page.at("none")), true);
});

const NOT_CORRECTED = "The OCR is not corrected with this one. Choose another, or None.";
const choice = () => page.body.querySelector(`[data-key=${CHOICE}]`);

test("any name can be in the OCR's list, and the next ones too", async () => {
  const strange = ["<x>", "A & B", "R&D", "Z"];
  for (const name of strange) old(name);
  setpref(CHOICE, `custom:${PREFIX}R&D`);
  page = await settings();
  assert.deepEqual([page.ocr(), choice().title], [{ entries: ["None", ...strange], shown: "R&D" }, ""]);
});

test("deleting the one that corrects the OCR says so, then nothing is chosen", async () => {
  for (const name of ["One", "Two"]) old(name);
  setpref(CHOICE, `custom:${PREFIX}One`);
  page = await settings();
  await page.press("One", "remove");
  assert.deepEqual(page.asked, [
    'Delete "One"? Its API key and prompts are deleted too.\n\n' +
      "It corrects the text of the OCR, which will no longer be corrected.",
  ]);
  assert.equal(pref(CHOICE), `custom:${PREFIX}One`);

  [world.failing, page.agreed] = ["DELETE", true];
  await page.press("One", "remove");
  assert.equal(pref(CHOICE), `custom:${PREFIX}One`);

  world.failing = "";
  await page.press("One", "remove");
  assert.deepEqual([pref(CHOICE), page.ocr()], ["", { shown: "None", entries: ["None", "Two"] }]);
  setpref(CHOICE, "openai");
  await page.press("Two", "remove");
  assert.equal(pref(CHOICE), "openai");
  assert.doesNotMatch(page.asked.at(-1), /OCR/);
});

test("saving follows in the OCR's list, and keeps the choice", async () => {
  old("One");
  setpref(CHOICE, `custom:${PREFIX}One`);
  page = await settings();
  page.agreed = true;
  await save("One");
  await save("New");
  assert.deepEqual(
    [pref(CHOICE), page.ocr()],
    [`custom:${PREFIX}One`, { shown: "One", entries: ["None", "New", "One"] }],
  );
});

test("a choice that cannot be used is shown with the reason, and kept", async () => {
  saved("Damaged", "{damaged");
  for (const [value, text] of [
    [`custom:${PREFIX}Gone`, "Gone (no longer saved)"],
    [`custom:${PREFIX}Damaged`, "Damaged (unreadable)"],
    ["openai", "OpenAI (no API key)"],
  ]) {
    setpref(CHOICE, value);
    page = await settings();
    assert.deepEqual([pref(CHOICE), page.ocr().shown, choice().title], [value, text, NOT_CORRECTED]);
  }
  // Not known to be gone.
  world.failing = "SELECT";
  setpref(CHOICE, `custom:${PREFIX}One`);
  page = await settings();
  assert.deepEqual([pref(CHOICE), page.ocr().shown], [`custom:${PREFIX}One`, "One"]);
});

test("two updates of the OCR's list at once do not mix", async () => {
  old("One");
  page = await settings();
  const { ZeNotes_Preferences: pane } = page.window;
  await Promise.all([pane.inittesseractcorrectionaimodel(), pane.inittesseractcorrectionaimodel()]);
  assert.deepEqual(page.ocr().entries, ["None", "One"]);
});

test("one that is no longer saved is said so when it is used", async () => {
  const why = await CustomAI.prompt("a text", `${PREFIX}Gone`).catch((e) => String(e));
  assert.equal(why, `"Gone" is no longer saved in Ze Notes' settings. Choose another there.`);
});
