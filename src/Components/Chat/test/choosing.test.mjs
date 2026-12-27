// Choosing in the table what to ask about, by clicking, by keyboard or by the menus.
//   node --test "src/Components/Chat/test/*.test.mjs"
// The real table and panel (see `stand.mjs`). The same is tried in Zotero by the job `chat-choose`.
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { COLLECTION, TablePrefs, drawn, fresh, opentable, problems, rows, setpref, until } from "./stand.mjs";

beforeEach(fresh);
afterEach(() => assert.deepEqual(problems(), []));

const CTRL = { ctrlKey: true };
const SHIFT = { shiftKey: true };
const opened = async (frame) => {
  const table = await opentable(frame);
  await table.open();
  return table;
};
/** How many handles are pressed, as the screen readers are told. */
const pressed = (table, kind) => table.all(`.${kind}[aria-pressed="true"]`).length;

test("closed, the panel leaves the table as it is without it", async () => {
  const table = await opentable();
  const { page, one, all, title } = table;
  const before = drawn(one(".main-table"));
  const listening = () => page.document.listeners.map(([type]) => type).sort();
  const heard = listening();
  assert.deepEqual([".strip", ".plus", ".title", "th button"].flatMap(all), []);
  page.clicks(title("Method"));
  assert.equal(page.does("mousedown", title("Method"), SHIFT).defaultPrevented, false);
  const styles = () => all("style").length;
  const withoutpanel = styles();

  await table.open();
  assert.deepEqual(table.chips(), []);
  page.clicks(title("Method"));
  await table.chose("Column: Method");
  assert.ok(one(".strip") && one(".plus") && styles() > withoutpanel);
  assert.notDeepEqual(drawn(one(".main-table")), before);
  // What is added is no text of the table, and is left out of what is exported
  assert.equal(one(".main-table").textContent.includes("Choose"), false);
  assert.ok([".strip", ".plus", ".title"].flatMap(all).every((e) => e.matches(".no-export") && !e.textContent));
  await table.press("Close");
  await until(() => one(".opener"), "the button");
  assert.deepEqual(drawn(one(".main-table")), before);
  assert.equal(styles(), withoutpanel);
  assert.deepEqual(listening(), heard);
});

test("a click takes one thing, with Ctrl one more or one less", async () => {
  const table = await opened();
  const { page, title, handle, chose } = table;
  page.clicks(title("Method"));
  await chose("Column: Method");
  page.clicks(title("Result"));
  await chose("Column: Result");
  page.clicks(title("Method"), CTRL);
  await chose("Column: Result", "Column: Method");
  page.clicks(handle(2), CTRL);
  await chose("Column: Result", "Column: Method", "Rabe (2020)");
  page.clicks(title("Result"), CTRL);
  await chose("Column: Method", "Rabe (2020)");
  page.clicks(handle(3, "Result"));
  await chose("Solo (2019) · Result");
  assert.deepEqual([pressed(table, "plus"), pressed(table, "strip"), pressed(table, "title")], [1, 0, 0]);
  await table.press("Choose the whole table");
  await chose("Table: 3 papers");
  await table.press("Remove Table: 3 papers");
  await chose();
  // Rabe has nothing in Result: no + there
  assert.equal(handle(2, "Result"), null);
});

test("Shift + click takes all between, and keeps the rest", async () => {
  const table = await opened();
  const { page, title, handle, chose } = table;
  page.clicks(title("Result"));
  page.clicks(handle(3), CTRL);
  page.clicks(handle(1), SHIFT);
  await chose("Column: Result", "Solo (2019)", "Rakoto (2021)", "Rabe (2020)");
  assert.equal(page.does("mousedown", title("Method"), SHIFT).defaultPrevented, true);
  page.clicks(title("source"));
  page.clicks(title("Result"), SHIFT);
  await chose("Column: Source", "Column: Method", "Column: Result");
  // A rectangle, without the empty cell
  page.clicks(handle(2, "Method"));
  page.clicks(handle(3, "Result"), SHIFT);
  await chose("Rabe (2020) · Method", "Solo (2019) · Method", "Solo (2019) · Result");
});

test("Esc, or removing the labels, leaves nothing chosen; then the whole table is offered", async () => {
  const table = await opened();
  const { page, title, chose, one } = table;
  page.clicks(title("Method"));
  await chose("Column: Method");
  // In a field, Esc is for the field
  page.does("keydown", one(".composer textarea"), { key: "Escape" });
  await chose("Column: Method");
  page.does("keydown", page.document.body, { key: "Escape" });
  await chose();
  await table.press("Whole table: 3 papers");
  await chose("Table: 3 papers");
});

test("by keyboard: Space on a handle, with Ctrl too", async () => {
  const table = await opened();
  const { page, chose, handle } = table;
  const space = (target, more) => page.does("keydown", target, { key: " ", ...more });
  assert.equal(space(table.button("Choose the column Method")).defaultPrevented, true);
  await chose("Column: Method");
  space(handle(1), CTRL);
  await chose("Column: Method", "Rakoto (2021)");
  // A key held down is pressed once
  space(handle(1), { ...CTRL, repeat: true });
  await chose("Column: Method", "Rakoto (2021)");
});

test("only where they cross: the cells that are in both", async () => {
  const table = await opened();
  const { page, title, handle, chose, all, says } = table;
  const crossing = () => all("label").find((label) => label.textContent.includes("Only where they cross"));
  const size = async () => {
    const line = await until(() => says("p").find((p) => p.startsWith("To be sent")), "the size");
    return Number(/about ([\d,]+) tokens/.exec(line)[1].replace(",", ""));
  };
  page.clicks(title("Method"));
  await chose("Column: Method");
  assert.equal(crossing(), undefined);
  page.clicks(handle(1), CTRL);
  await until(crossing, "the choice");
  const both = await size();
  page.clicks(crossing().querySelector("input"));
  await until(async () => (await size()) < both, "less to send");
  const coloured = () =>
    all("style")
      .map((e) => e.textContent)
      .join("");
  assert.match(coloured(), /td\[data-itemid="1"\]\[data-column="Method"\]/);
  // Without a paper, it has no meaning
  await table.press("Remove Rakoto (2021)");
  await until(() => !crossing(), "no choice");
  assert.doesNotMatch(coloured(), /td\[data-itemid="1"\]/);
  assert.match(coloured(), /tr > td\[data-column="Method"\]/);
});

test("the choice and the question typed stay when the page is loaded again, by name and key", async () => {
  const frame = { isConnected: true, dataset: {} };
  let table = await opened(frame);
  table.page.clicks(table.title("Result"));
  table.page.clicks(table.handle(3, "Method"), CTRL);
  await table.chose("Column: Result", "Solo (2019) · Method");
  table.page.types(table.one(".composer textarea"), "How many?");
  table.page.leave();
  // Sorted, and a column hidden
  rows.reverse();
  await TablePrefs.set("12", "hide-key", '["id","key","itemid","itemtype","Result"]');

  table = await opentable(frame);
  await table.chose("Column: Result (hidden)", "Solo (2019) · Method");
  await until(() => table.one(".composer textarea").value === "How many?", "the question");
  assert.equal(pressed(table, "plus"), 1);
  assert.equal(table.handle(3, "Method").getAttribute("aria-pressed"), "true");
  // A tab opened anew begins with nothing
  const other = await opentable();
  assert.equal(other.one(".panel"), null);
});

test("each of two tables has its own choice and panel", async () => {
  const one = await opened();
  const two = await opentable();
  one.page.clicks(one.title("Method"));
  await one.chose("Column: Method");
  assert.equal(two.one(".panel"), null);
  await two.open();
  assert.deepEqual(two.chips(), []);
  two.page.clicks(two.handle(2));
  await two.chose("Rabe (2020)");
  two.page.does("keydown", two.page.document.body, { key: "Escape" });
  await two.chose();
  await one.chose("Column: Method");
});

test("a namespace's title takes its columns, that of a subcollection its papers", async () => {
  setpref("namespaces-enabled", "true");
  setpref("namespaces", '["Main"]');
  setpref("subcollections", "sections");
  const inside = (id, name, ids) => ({
    ...{ id, key: `SUB${id}`, name, libraryID: 1 },
    ...{ getChildItems: () => ids, getChildCollections: () => [] },
  });
  COLLECTION.getChildCollections = () => [inside(21, "Asia", [2]), inside(22, "Europe", [1, 3])];
  for (const row of rows) Object.assign(row, { "Main:Aim": row.Method, "Main:Limit": row.Method });
  const table = await opened();
  const { page, chose, all } = table;
  page.clicks(all("th[data-namespace]").find((th) => th.dataset.namespace === "Main"));
  await chose("Column: Main:Aim", "Column: Main:Limit");
  page.clicks(all("tr.zn-section")[1]);
  await chose("Table, Europe: 2 papers");
  // From one section to the next, as they are on the screen
  page.clicks(table.handle(2));
  page.clicks(table.handle(1), SHIFT);
  await chose("Rabe (2020)", "Rakoto (2021)");
});

test("in tabs, the whole table is the tab that is open, and says so", async () => {
  setpref("subcollections", "tabs");
  const europe = { id: 22, key: "SUB22", name: "Europe", libraryID: 1, getChildCollections: () => [] };
  COLLECTION.getChildCollections = () => [{ ...europe, getChildItems: () => [1, 3] }];
  const table = await opened();
  const { page, chose, all } = table;
  page.clicks(all("[data-tabkey]").find((tab) => tab.dataset.tabkey === "SUB22"));
  await table.press("Whole table, Europe: 2 papers");
  await chose("Table, Europe: 2 papers");
  // The tab's own menu takes another one
  await table.rightclick(all("[data-tabkey]")[0]);
  page.clicks(all("li").find((li) => li.textContent.includes("Ask AI about this subcollection")));
  await chose("Table, Europe: 2 papers", "Table: 3 papers");
});

test("the menus: Ask AI about what is right-clicked, beside the entries there were", async () => {
  const table = await opentable();
  const { page, all, chose } = table;
  const entry = (name) => all("li").find((li) => li.textContent.trim().replace(/\s*>.*$/, "") === name);
  const names = async (target) => {
    await table.rightclick(target);
    page.does("mouseover", await until(() => entry("Ask AI"), "the menu's entry"));
    await until(() => entry("This column"), "what is under it");
    const known = ["This text", "This highlight", "This note", "This cell", "This row", "This column", "This table"];
    return known.filter(entry);
  };

  assert.deepEqual(await names(table.cell(1, "Method")), ["This cell", "This row", "This column", "This table"]);
  assert.ok(
    entry("Using Claude"),
    all("li")
      .map((li) => li.textContent)
      .join(" | "),
  );
  const onnote = await names(table.cell(1, "Method").querySelector("[data-noteid]"));
  assert.ok(onnote.includes("This note"));
  page.clicks(entry("This note"));
  // It opens the panel, with the note named
  await chose("Note, Rakoto (2021)");
  // Not left in the menu of the next cell; an empty one has nothing of its own
  assert.deepEqual(await names(table.cell(2, "Result")), ["This row", "This column", "This table"]);
  page.clicks(entry("This row"));
  await chose("Note, Rakoto (2021)", "Rabe (2020)");
  assert.deepEqual(await names(table.title("Result")), ["This column", "This table"]);
  page.clicks(entry("This column"));
  await chose("Note, Rakoto (2021)", "Rabe (2020)", "Column: Result");
});

test("words selected in the table can be asked about", async () => {
  const table = await opened();
  const { page, chose, cell } = table;
  const [words] = cell(1, "Method").all("div");
  const range = { commonAncestorContainer: words, getBoundingClientRect: () => ({ left: 5, bottom: 20 }) };
  page.selection = {
    ...{ isCollapsed: false, rangeCount: 1, getRangeAt: () => range, toString: () => "only this" },
    removeAllRanges: () => void (page.selection = null),
  };
  page.does("mouseup", words);
  await table.press("Ask about this text");
  await chose("“only this”");
  await until(() => !table.button("Ask about this text"), "no button");
  assert.equal(page.selection, null);
  assert.equal(page.focused, table.one(".composer textarea"));
});
