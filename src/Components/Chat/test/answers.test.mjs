// Asking in the panel, and what becomes of the answers: nothing is lost, and what is left out is said.
//   node --test "src/Components/Chat/test/*.test.mjs"
// The real table, panel and chats (see `stand.mjs`). The same is tried in Zotero by the jobs `chat` and `chat-note`.
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import * as stood from "./stand.mjs";
import { Chat, answerwith, fresh, keepitem, note, opentable, problems, rows, until } from "./stand.mjs";

beforeEach(fresh);
afterEach(() => assert.deepEqual(problems(), []));

const CTRL = { ctrlKey: true };
const newframe = () => ({ isConnected: true, dataset: {} });
const opened = async (frame) => {
  const table = await opentable(frame);
  await table.open();
  return table;
};
const chats = () => Chat.list("12", "");
const warned = (table, words) =>
  until(() => table.all(".warning, .message").some((e) => e.textContent.includes(words)), `"${words}"`);
/** What was logged is this, and nothing else. */
function only(words) {
  const [first, ...others] = problems();
  assert.ok(first?.includes(words) && others.length === 0, [first, ...others].join("\n"));
}
/** An answer that comes when the test says. */
function later() {
  let come;
  const waited = new Promise((resolve) => (come = resolve));
  answerwith(() => waited);
  return come;
}

test("a question about what is chosen, and its answer, with what was sent", async () => {
  const table = await opened();
  table.page.clicks(table.title("Method"));
  await table.chose("Column: Method");
  await table.ask("Which methods?");
  assert.match((await table.answered())[0], /So it is/);
  assert.equal(stood.asked.length, 1);
  assert.match(stood.asked[0], /Rabe \(2020\) · Method · note: Interviews/);
  assert.doesNotMatch(stood.asked[0], /It worked/);
  // The field is free again, and the choice stays
  assert.equal(table.one(".composer textarea").value, "");
  await table.chose("Column: Method");
  await table.press("The AI, the model, the date and what was sent");
  const details = await until(() => table.one(".details"), "the details");
  const [chat] = await chats();
  const { messages, data } = await Chat.read(chat.id);
  assert.equal(details.all("pre")[0].textContent, data[messages[0].data].text);
  assert.match(details.textContent, /claude-real/);

  await table.press("Ask again");
  await table.answered(2);
  assert.equal(stood.asked.length, 2);
});

test("a frame that goes inside the table, as the comment editor's, leaves the chat working", async () => {
  const frame = newframe();
  const table = await opened(frame);
  table.page.frameGoes();
  await table.ask("How long?");
  await table.answered();
  assert.ok(JSON.parse(frame.dataset.zechat).chatid);
});

test("an answer that comes after the tab was closed is there when it is opened again", async () => {
  const come = later();
  const frame = newframe();
  const table = await opened(frame);
  await table.ask("How long?");
  await until(() => table.one(".waiting"), "waiting");
  // Another question must wait for this one
  table.page.types(table.one(".composer textarea"), "And then?");
  await until(() => table.button("Ask")?.disabled, "no second question");
  table.page.leave();
  come("Two years.");
  const [{ id }] = await until(async () => ((await chats()).length ? chats() : null));
  await until(async () => (await Chat.read(id)).messages[1]?.state === "answered", "the answer stored");

  // Loaded again, the panel comes back by itself
  assert.match((await (await opentable(frame)).answered())[0], /Two years/);
  // In a new tab, from the list
  const other = await opened();
  assert.equal(other.one(".answer"), null);
  await other.press("The chats of this table");
  other.page.clicks(await until(() => other.one(".entry"), "the chat"));
  assert.match((await other.answered())[0], /Two years/);
});

test("an answer that comes while the panel is closed or another chat is shown is not lost", async () => {
  const come = later();
  const table = await opened();
  await table.ask("One?");
  await until(() => table.one(".waiting"), "waiting");
  await table.press("New chat");
  await until(() => !table.one(".waiting"), "a new chat");
  await table.press("Close");
  come("First.");
  await until(async () => (await Chat.read((await chats())[0].id)).messages[1]?.state === "answered", "stored");
  await table.open();
  assert.equal(table.one(".answer"), null);
  await table.press("The chats of this table");
  table.page.clicks(await until(() => table.one(".entry"), "the chat"));
  assert.match((await table.answered())[0], /First/);
});

test("two tables: each shows its own chat, and the same chat open in both is the same", async () => {
  const [one, two] = [await opened(), await opened()];
  answerwith("For one.");
  await one.ask("One?");
  await one.answered();
  assert.equal(two.one(".answer"), null);
  await two.press("The chats of this table");
  two.page.clicks(await until(() => two.one(".entry"), "the chat"));
  await two.answered();
  answerwith("For both.");
  await two.ask("Two?");
  await two.answered(2);
  assert.match((await one.answered(2))[1], /For both/);
});

test("a failed answer says why, stays in the chat, and can be asked again", async () => {
  answerwith(() => Promise.reject(new TypeError("NetworkError")));
  const table = await opened();
  await table.ask("One?");
  await until(() => table.all(".answer .warning")[0]?.textContent, "why");
  const [kept] = await chats();
  assert.equal((await Chat.read(kept.id)).messages[1].state, "error");
  answerwith("Now it is.");
  await table.press("Ask again");
  assert.match((await table.answered())[0], /Now it is/);
  assert.equal(table.all(".answer").length, 2);
  problems();
});

test("a question that could not be stored is not lost: nothing is sent, and the words stay", async () => {
  const table = await opened();
  stood.failing.sql = /INSERT INTO chatmessages/;
  await table.ask("Do not lose me");
  await warned(table, "disk is full");
  assert.equal(stood.asked.length, 0);
  assert.equal(table.one(".composer textarea").value, "Do not lose me");
  // Nor an empty chat left behind
  assert.deepEqual(await chats(), []);
  delete stood.failing.sql;
  problems();
  await table.press("Ask");
  await table.answered();
});

test("the reason an answer has no copy in Zotero, told later, is shown and stays", async () => {
  stood.setpref("ai-keep-in-zotero", true);
  stood.failing.items = "The library is locked";
  const table = await opened();
  await table.ask("One?");
  assert.match((await table.answered())[0], /So it is/);
  await warned(table, "could not be copied");
  await warned(table, "It is kept in this chat");
  problems();
});

test("what is left out is said: earlier answers of an AI, hidden papers, what is gone", async () => {
  rows[0].Method.push(note("<p>[[AI output on column]] Old answer</p>"));
  const table = await opened();
  const { page, title, handle, all, chose } = table;
  page.clicks(title("Method"));
  await chose("Column: Method");
  const option = await until(() => all("label").find((e) => e.textContent.includes("1 left out")), "what is left out");
  await table.ask("One?");
  await table.answered();
  assert.doesNotMatch(stood.asked[0], /Old answer/);
  page.clicks(option.querySelector("input"));
  await until(() => !all("label").some((e) => e.textContent.includes("left out")), "nothing left out");
  await table.ask("Two?");
  await table.answered(2);
  assert.match(stood.asked[1], /Old answer/);

  // A paper that goes away between the choice and the question: said first, and nothing is sent
  page.clicks(handle(3), CTRL);
  await chose("Column: Method", "Solo (2019)");
  rows.splice(2, 1);
  await table.ask("Three?");
  await warned(table, "The table has changed in Zotero");
  await warned(table, "Not sent: A paper (no longer in the table)");
  assert.equal(stood.asked.length, 2);
  assert.equal(table.one(".composer textarea").value, "Three?");
  // Told, it can be asked all the same
  await table.press("Ask");
  await table.answered(3);
});

test("a source shows its place in the table; a link opens outside, and nothing else does", async () => {
  const table = await opened();
  table.page.clicks(table.title("Method"));
  await table.chose("Column: Method");
  answerwith("Interviews [2], see <https://example.org/> and [99]. <script>alert(1)</script>");
  await table.ask("One?");
  const [html] = await table.answered();
  assert.match(html, /<a role="button" tabindex="0" title="Rabe \(2020\) · Method" data-source="2">/);
  assert.match(html, /data-notfound="99"/);
  assert.doesNotMatch(html, /<script/);

  const { page, one } = table;
  /** The HTML is not read by the page of these tests: the link is put there. */
  const link = (attributes) => {
    const a = page.document.createElement("a");
    Object.assign(a.attributes, attributes);
    return one(".answer .text").appendChild(a);
  };
  const source = link({ "data-source": "2" });
  assert.equal(page.clicks(source), undefined);
  await until(() => page.sought.length === 1, "the cell");
  assert.equal(page.sought[0].closest("td"), table.cell(2, "Method"));
  assert.equal(page.sought[0].sought, "center");
  // The frame is seen over the colour of a quote
  assert.match(page.sought[0].flash.outline, /^4px solid/);
  // What is higher than the screen: from its beginning
  page.innerHeight = 30;
  page.clicks(source);
  await until(() => page.sought.length === 2, "the cell again");
  assert.equal(page.sought[1].sought, "start");
  assert.equal(page.does("click", link({ href: "https://example.org/" })).defaultPrevented, true);
  assert.deepEqual(stand.launched, ["https://example.org/"]);
});

test("copy and export name the sources, and an export given up is no error", async () => {
  const table = await opened();
  table.page.clicks(table.title("Method"));
  await table.chose("Column: Method");
  await table.ask("One?");
  await table.answered();
  await table.press("Copy");
  await until(() => table.button("Copied"), "that it is copied");
  assert.deepEqual(stand.copied, ["So it is [2].\n\nSources: [2] Rabe (2020) · Method"]);
  stand.saves = false;
  await table.press("Export chat (Markdown)");
  stand.saves = true;
  await table.press("Export chat (Markdown)");
  await warned(table, "Exported to C:/Chats/chat.md");
  assert.equal(stand.files.length, 1);
  const [[, markdown]] = stand.files;
  assert.match(markdown, /^# One\?\n\nTable: Thesis\n\n## Question 1\n\nOne\?\n\nAbout: Column: Method/);
  assert.match(markdown, /So it is \[2\]\.\n\n## Sources\n\n- \[2\] Rabe \(2020\) · Method\n$/);
});

test("saved as a note: of the paper it is about, or else in the collection; nothing is replaced", async () => {
  const table = await opened();
  const { page, one, handle, chose } = table;
  page.clicks(handle(2));
  await chose("Rabe (2020)");
  await table.ask("<b>One</b>?");
  await table.answered();
  await table.press("Save as note");
  const tag = await until(() => one(".form input"), "the tag");
  assert.equal(tag.value, "AI");
  page.types(tag, "Method");
  stood.failing.note = "The library is read-only";
  await table.press("Save as a note of Rabe (2020)");
  await warned(table, "The library is read-only");
  assert.equal(stood.notes.length, 0);
  problems();
  delete stood.failing.note;
  await table.press("Save as a note of Rabe (2020)");
  await until(() => table.button("Show in the table"), "saved");
  const [saved] = stood.notes;
  assert.deepEqual([saved.parentID, saved.tags, saved.collections], [2, ["Method"], []]);
  // Known as an AI's answer: it is left out of the next questions
  assert.match(saved.html, /^<p>\[\[AI output on this question\]\] <strong>&lt;b&gt;One&lt;\/b&gt;\?<\/strong>/);
  // Its sources lead to Zotero, in the answer and in their list
  const [, cited] = /So it is <a href="(zotero:[^"]+)">\[2\]<\/a>/.exec(saved.html) ?? [];
  assert.match(cited ?? saved.html, /^zotero:\/\/select\/library\/items\/NOTE\d+$/);
  assert.ok(saved.html.includes(`<p>Sources: <a href="${cited}">[2] Rabe (2020) · Method</a></p>`), saved.html);
  assert.match(saved.html, /Claude · claude-real/);

  // About two papers
  await table.press("New chat");
  page.clicks(handle(1), CTRL);
  await chose("Rabe (2020)", "Rakoto (2021)");
  await table.ask("Two?");
  await until(() => table.says(".question").some((e) => e.endsWith("Two?")), "the new chat");
  await table.answered();
  await table.press("Save as note");
  await table.press("Save as a note in “Thesis”");
  await table.press("Show in the table");
  const [, other] = stood.notes;
  assert.deepEqual([other.parentID, other.tags, other.collections], [undefined, ["AI"], [12]]);
  assert.equal(page.reloads, 1);
  assert.equal(JSON.parse(page.frameElement.dataset.zechat).show.key, other.key);
});

test("a note's sources: a link where Zotero still has them, else only their name", () => {
  const sources = new Map([
    [1, { number: 1, source: "Rakoto & Rabe (2021)", column: "Findings", key: "MARK1" }],
    [2, { number: 2, source: "Rabe (2020)", column: "Method", key: "GONE" }],
  ]);
  const linkof = ({ key }) => (key === "GONE" ? "" : `zotero://open-pdf/library/items/PDF1?annotation=${key}&x="`);
  const html = stood.written.tonote(
    "Why?",
    Chat.tohtml("So [1, 2], and [1] but [7].", sources),
    sources,
    "Claude",
    linkof,
  );
  const to = "zotero://open-pdf/library/items/PDF1?annotation=MARK1&amp;x=&quot;";
  assert.ok(html.includes(`So <a href="${to}">[1]</a>, [2], and <a href="${to}">[1]</a> but [7].`), html);
  const line = `<a href="${to}">[1] Rakoto &amp; Rabe (2021) · Findings</a>; [2] Rabe (2020) · Method; [7] source not found`;
  assert.ok(html.includes(`<p>Sources: ${line}</p>`), html);
  assert.doesNotMatch(html, /data-(source|notfound)/);
});

/** The list of chats, with one that has an item in "Ze-Notes AI". */
async function withitem() {
  const table = await opened();
  await table.ask("One?");
  await table.answered();
  const [chat] = await chats();
  const answer = (await Chat.read(chat.id)).messages[1];
  const item = keepitem(answer);
  await table.press("The chats of this table");
  await table.press("Delete One?");
  await until(() => table.one(".form"), "the question");
  return { table, item, chat };
}

test("chats are searched and renamed; Esc leaves the name", async () => {
  const table = await opened();
  await table.ask("One?");
  await table.answered();
  await table.press("The chats of this table");
  const { page, one, says } = table;
  const type = async (text, key) => {
    await until(() => table.all(".list button").find((b) => b.getAttribute("title") === "Rename"), "the button");
    page.clicks(table.all(".list button").find((b) => b.getAttribute("title") === "Rename"));
    const field = await until(() => one(".list input"), "the name");
    page.types(field, text);
    page.does("keydown", field, { key });
    await until(() => !one(".list input"), "the name given");
  };
  await type("Not this", "Escape");
  assert.equal((await chats())[0].title, "One?");
  await type("Methods", "Enter");
  await until(() => says(".list .name").join() === "Methods", "the new name");
  page.types(one(".search"), "zebra");
  await until(() => says(".quiet").includes("No chat has these words."), "nothing found");
  page.types(one(".search"), "meth");
  await until(() => says(".list .name").join() === "Methods", "found");
});

test("deleting a chat asks first, and keeps its items when asked to", async () => {
  const { table, chat } = await withitem();
  await table.press("Cancel");
  await until(() => !table.one(".form"), "no question");
  assert.equal((await chats()).length, 1);
  await table.press("Delete One?");
  await table.press("Delete, but keep its item");
  await until(async () => (await chats()).length === 0, "deleted");
  assert.deepEqual(stood.trash, []);
  // The panel no longer shows it
  await table.press("The chats of this table");
  await until(() => table.one(".composer") && !table.one(".answer"), "an empty panel");
  assert.equal(await Chat.read(chat.id), null);
});

test("deleting a chat with its items puts them in the trash", async () => {
  const { table, item } = await withitem();
  await table.press("Delete, and move its item to the trash");
  await until(async () => (await chats()).length === 0, "deleted");
  assert.deepEqual(stood.trash, [item]);
});

test("a chat stays when its items cannot be moved to the trash, or cannot be counted", async () => {
  const { table } = await withitem();
  stood.failing.trash = "The library is read-only";
  await table.press("Delete, and move its item to the trash");
  await warned(table, "The library is read-only");
  assert.equal((await chats()).length, 1);
  only("read-only");

  stood.failing.items = "The library is locked";
  await table.press("Delete One?");
  await warned(table, "The library is locked");
  assert.equal(table.one(".form"), null);
  assert.equal((await chats()).length, 1);
  only("locked");
});
