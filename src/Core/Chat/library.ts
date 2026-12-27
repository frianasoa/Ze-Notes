/**
 * The answers of the chats kept in "Ze-Notes AI" (`../AiLibrary`) too, for who has turned it on: an item for each, with
 * the whole of it in a file, `answer.html`.
 *
 * They are copies. Ze-Notes' own database stays the original: an answer is stored and shown before its item is made,
 * and what becomes of the item changes nothing in the chat. What cannot be copied is said with the answer, and
 * "Copy earlier answers", in the settings, tries again.
 *
 * An item is known by a line of its "Extra", so it can be renamed or moved, and is found on another computer.
 */
import pkg from "../../../package.json";
import CustomAI from "../Ai/CustomAI";
import { reasonOf } from "../Ai/errors";
import Providers from "../Ai/Providers";
import AiLibrary, { COLLECTION_NAME, myLibrary } from "../AiLibrary";
import AiWriter from "../AiLibrary/write";
import type { AiRecord } from "../AiLibrary/write";
import { timeOf } from "../Corrections/record";
import Database from "../Database";
import { plain } from "../Mcp/text";
import { turns } from "../Reading/turns";
import type { Piece } from "./context";
import { NOT_XML, escape, tohtml } from "./markdown";
import { readchat } from "./store";
import type { ChatInfo, Contents, Message } from "./store";

export const ANSWER_TAG = "AI answer";
const WARNING = "Not a source. Check against the papers.";
const ANSWER_FILE = "answer.html";
const DATA_FILE = "data-sent.html";

/** Zotero does not sync a field that is too long; the whole is in the file. */
const MAX_FIELD = 2000;
const MAX_TITLE = 80;

const HIDDEN = "(key hidden)";
/** A shorter key is a word such as "none", given to a program on this computer: it can be in any text. */
const MIN_KEY = 12;

/** An item of an answer in "Ze-Notes AI". */
export interface KeptItem {
  id: number;
  key: string;
  title: string;
}

/** What came of copying the earlier answers. `there`: they had their item already. `why`: of the first that failed. */
export interface Copied {
  made: number;
  there: number;
  failed: number;
  why: string;
}

/** One item made or looked for at a time: the same answer can be asked for from two sides. */
const inTurn = turns();

/** The items made since Ze-Notes was started, by the mark of their answer. */
const made = new Map<string, number>();

/** Why the copy of an answer could not be made, by the answer's id: until it is, or Zotero is closed. */
const failures = new Map<number, string>();

const query = async (sql: string, values: (string | number)[] = []): Promise<any[]> =>
  ((await Database.DB.queryAsync(sql, values)) as any[] | undefined) ?? [];

const line = (text: string): string => text.replace(/\s+/g, " ").trim();

function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  // Not in the middle of a sign of two parts, which Zotero could not sync
  const beginning = text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");
  return `${beginning.trimEnd()}…`;
}

/** What tells an answer: with its date, as another computer, whose items are synced here, numbers its own from 1 too. */
const markOf = ({ id, date }: Pick<Message, "id" | "date">): string => `${id} (${date})`;
const MARK = /^Answer: (\d+ \(\S+\))$/m;

/** The key of an answer's AI, which a service can repeat in what it says; "" when it is not known any more. */
async function keyof(ai: string): Promise<string> {
  const config = Providers.configs[ai];
  try {
    if (config) return (await Providers.apikey(config)).trim();
    return String((await CustomAI.params(ai.slice("custom:".length)))["apikey"] ?? "").trim();
  } catch {
    return "";
  }
}

/** A text as it can go into Zotero: without a key, nor an address holding one, nor the signs a file refuses. */
const safe = (text: string, key: string): string =>
  (key.length >= MIN_KEY ? text.split(key).join(HIDDEN) : text)
    .replace(/([?&](?:api[-_]?)?key=)[^\s&"'<>()[\]]+/gi, `$1${HIDDEN}`)
    .replace(/\b(?:sk-|AIza)[\w-]{16,}/g, HIDDEN)
    .replace(NOT_XML, "");

/** A chat up to an answer, all its texts made safe. */
function safely({ chat, messages, data }: Contents, position: number, key: string): Contents {
  const clean = (text: string): string => safe(text, key);
  return {
    chat,
    messages: messages
      .filter((message) => message.position <= position)
      .map((m) => ({ ...m, text: clean(m.text), model: line(clean(m.model)), error: clean(m.error) })),
    data: Object.fromEntries(Object.entries(data).map(([hash, sent]) => [hash, { ...sent, text: clean(sent.text) }])),
  };
}

/** The part of a `zotero://` address that says which library; "" when it is no longer in Zotero. */
function placeOf(libraryID: number): string {
  const library: any = Zotero.Libraries.get(libraryID);
  if (!library) return "";
  return library.isGroup ? `groups/${library.groupID}` : "library";
}

/** Where Zotero shows what a piece was taken from; "" when it is known no more. */
export function linkOf({ libraryID, itemKey, key }: Piece): string {
  const place = placeOf(libraryID);
  if (!place) return "";
  const own: any = key && Zotero.Items.getByLibraryAndKey(libraryID, key);
  const file = own && own.isAnnotation() && own.parentItem;
  if (file) return `zotero://open-pdf/${place}/items/${file.key}?annotation=${key}`;
  const shown = own ? key : itemKey;
  return shown ? `zotero://select/${place}/items/${shown}` : "";
}

/** "Rakoto (2021) · Method · highlight, p. 12" */
function nameOf({ libraryID, source, column, kind, key }: Piece): string {
  const own: any = kind === "highlight" && Zotero.Items.getByLibraryAndKey(libraryID, key);
  const page = own && own.isAnnotation() ? line(String(own.annotationPageLabel ?? "")) : "";
  const what = {
    field: "",
    note: "note",
    highlight: page ? `highlight, p. ${page}` : "highlight",
    text: "words chosen",
  };
  return [source, column, what[kind]]
    .map((part) => line(String(part ?? "")))
    .filter(Boolean)
    .join(" · ");
}

/** The table of a chat: its name, "" when it is no longer in Zotero, and where Zotero shows it. */
function tableOf({ libraryID, collectionkey }: ChatInfo): { name: string; link: string } {
  const library: any = Zotero.Libraries.get(libraryID);
  const collection: any = collectionkey && Zotero.Collections.getByLibraryAndKey(libraryID, collectionkey);
  const link = `zotero://select/${placeOf(libraryID) || "library"}`;
  if (!collection) return { name: collectionkey ? "" : line(String(library?.name ?? "")), link };
  const group = library?.isGroup ? ` (${library.name})` : "";
  return { name: line(`${collection.name}${group}`), link: `${link}/collections/${collectionkey}` };
}

/** How what is sent ends (`gather`): "About: Column: Method, that is [1]-[4], [7]." */
const ABOUT = /(?:^|\n)About: ([^\n]*?)(?:, that is ((?:\[\d+\][-, ]*)+))?\.$/;

/** What a question was about, in words, and the pieces of it. */
function aboutOf(sent: string, pieces: Piece[]): { about: string; chosen: Piece[] } {
  const [, about = "", numbers = ""] = ABOUT.exec(sent) ?? [];
  const runs = [...numbers.matchAll(/\[(\d+)\](?:-\[(\d+)\])?/g)].map(([, from, to]) => [
    Number(from),
    Number(to ?? from),
  ]);
  return { about, chosen: pieces.filter(({ number }) => runs.some(([from, to]) => from <= number && number <= to)) };
}

const STYLE = `
body { max-width: 50em; margin: 2em auto; padding: 0 1em; font: 16px/1.5 sans-serif; overflow-wrap: anywhere; }
h1 { font-size: 1.4em; }
table { border-collapse: collapse; }
th, td { border: 1px solid #999; padding: 0.3em 0.6em; text-align: left; vertical-align: top; }
pre { white-space: pre-wrap; }
.warning { font-weight: bold; }
.text { white-space: pre-wrap; }
`;

/** A page that runs nothing and loads nothing: `body` is made here, with its texts escaped. */
const page = (title: string, body: string[]): string => `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'" />
<title>${escape(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${escape(title)}</h1>
${body.filter(Boolean).join("\n").replace(NOT_XML, "")}
</body>
</html>
`;

const paragraph = (text: string, name = "text"): string => (text ? `<p class="${name}">${escape(text)}</p>` : "");

type File = { name: string; html: string };

/** The item of an answer, and its files. `contents`: the chat up to it, its texts made safe. */
function copyOf(
  { chat, messages, data }: Contents,
  answer: Message,
  service: string,
): { record: AiRecord; files: File[] } {
  const questions = messages.filter(({ role }) => role === "question");
  const question = questions.find(({ position }) => position === answer.position);
  const asked = question?.text ?? "";
  // Those of the questions before too: the answer can cite them
  const pieces = [...new Set(questions.map((q) => q.data))].flatMap((hash) => data[hash]?.pieces ?? []);
  const numbered = new Map(pieces.map((piece) => [piece.number, piece]));
  const { about, chosen } = aboutOf(data[question?.data ?? ""]?.text ?? "", pieces);
  const papers = [...new Map(chosen.filter((piece) => piece.itemKey).map((piece) => [piece.itemKey, piece])).values()];

  const table = tableOf(chat);
  const date = timeOf(new Date(answer.date));
  const title = ["AI answer", date, cut(line(asked), MAX_TITLE), table.name].filter(Boolean).join(" · ");
  const model = answer.model || service;
  // None of these names is one that Zotero or a citation style reads in "Extra"
  const details = [
    ["Service", service],
    ["Model", model],
    ["Table", table.name || "(no longer in Zotero)"],
    ["About", about],
    ["Papers", papers.length ? String(papers.length) : ""],
    ["Chat", `${chat.id}, question ${answer.position}`],
    ["Tokens", answer.tokens ? `${answer.tokens.sent} sent, ${answer.tokens.received} received` : ""],
    ["Ze-Notes", pkg.version],
    ["Answer", markOf(answer)],
  ].filter(([, value]) => value);

  const html = tohtml(answer.text, (number) => numbered.has(number));
  const cited = [...new Set([...html.matchAll(/<a data-source="(\d+)">/g)].map(([, number]) => Number(number)))];
  const sources = cited
    .sort((a, b) => a - b)
    .map((number) => {
      const piece = numbered.get(number)!;
      const link = linkOf(piece);
      const name = `[${number}] ${escape(nameOf(piece))}`;
      return `<li id="source-${number}">${link ? `<a href="${escape(link)}">${name}</a>` : name}</li>`;
    });
  const columns = [...new Set(chosen.map(({ column }) => line(String(column ?? ""))))].filter(Boolean);

  const files = [
    {
      name: ANSWER_FILE,
      html: page(title, [
        paragraph(WARNING, "warning"),
        "<h2>Question</h2>",
        paragraph(asked),
        "<h2>Answer</h2>",
        paragraph(answer.error, "warning"),
        // A number leads to its source below: the text itself was escaped, and has no such mark of its own
        `<div>${html.replace(/<a data-source="(\d+)">/g, '<a href="#source-$1">')}</div>`,
        "<h2>Sources</h2>",
        sources.length ? `<ul>${sources.join("\n")}</ul>` : paragraph("The answer cites none of what was sent."),
        columns.length ? `<h2>Columns</h2>\n${paragraph(columns.join(", "))}` : "",
        "<h2>Details</h2>",
        `<ul>${details.map(([name, value]) => `<li>${escape(`${name}: ${value}`)}</li>`).join("\n")}</ul>`,
        "<h2>Instructions sent</h2>",
        paragraph(answer.system),
      ]),
    },
  ];
  if (AiLibrary.attachesData()) {
    const sent = questions.flatMap((q) => [
      `<h2>Question ${q.position}</h2>`,
      paragraph(q.text),
      `<pre>${escape(data[q.data]?.text ?? "")}</pre>`,
    ]);
    files.push({ name: DATA_FILE, html: page(`Data sent · ${title}`, sent) });
  }

  const text = [
    WARNING,
    `Question: ${cut(asked, MAX_FIELD)}`,
    `Answer: ${cut(plain(html.replace(/<\/t[dh]>/g, " ")), MAX_FIELD)}`,
  ].join("\n\n");
  const link = papers.length === 1 ? linkOf({ ...papers[0], key: "" }) || table.link : table.link;
  const extra = details.map(([name, value]) => `${name}: ${cut(value, MAX_FIELD)}`).join("\n");
  return { record: { title, ai: model, date, text, link, tag: ANSWER_TAG, extra }, files };
}

/** Attaches files to an item. They follow the person's own rules for files, as any other. */
async function attach(item: any, files: File[]): Promise<void> {
  const place = Zotero.getTempDirectory();
  place.append("zn-answer");
  place.createUnique(Ci.nsIFile.DIRECTORY_TYPE!, 0o700);
  const folder = place.path;
  try {
    for (const { name, html } of files) {
      const file = PathUtils.join(folder, name);
      await IOUtils.writeUTF8(file, html);
      await Zotero.Attachments.importFromFile({
        ...{ file, parentItemID: item.id, title: name, contentType: "text/html", charset: "utf-8" },
        saveOptions: { skipSelect: true },
      } as any);
    }
  } finally {
    await IOUtils.remove(folder, { recursive: true }).catch((e) => Zotero.logError(e));
  }
}

const madeFor = (mark: string): any => (made.has(mark) && Zotero.Items.get(made.get(mark)!)) || null;

/** Whether nothing is to be done for an item: it has its file, or the person put one of the two in the trash. */
const iswhole = (item: any): boolean => item.deleted || item.getAttachments(true).length > 0;

/** Makes the item of an answer with its files, or adds them to `item`, the one there is. */
async function copy(contents: Contents, answer: Message, service: string, item: any): Promise<void> {
  if (item && iswhole(item)) return;
  // The links ask Zotero for what is in the table's library, which can be a group not opened yet
  await (Zotero.Libraries.get(contents.chat.libraryID) as any)?.waitForDataLoad?.("item");
  const safeones = safely(contents, answer.position, await keyof(answer.ai));
  const own = safeones.messages.find(({ id }) => id === answer.id);
  if (!own) throw new Error("The answer is not in Ze-Notes' database.");
  const { record, files } = copyOf(safeones, own, service);
  let kept = item;
  if (!kept) {
    const collection = await AiWriter.ready();
    // Beforehand: Zotero remembers the number of a tag made in a save that then fails, though the tag is gone
    await Zotero.DB.executeTransaction(async () => void (await (Zotero.Tags as any).create(ANSWER_TAG)));
    const key = await Zotero.DB.executeTransaction(() => AiWriter.add(collection, record));
    kept = await (Zotero.Items as any).getByLibraryAndKeyAsync(myLibrary(), key);
    made.set(markOf(answer), kept.id);
  }
  await attach(kept, files);
}

const reasonFor = (error: unknown): string => reasonOf(error).split(" [QUERY:")[0];

/**
 * Makes the item of an answer that has just come, when the person wants it. Never fails: when it could not be made, the
 * answer is given back with what to say of it in `error`; else null.
 */
export async function keepanswer(answer: Message, service: string): Promise<Message | null> {
  const mark = markOf(answer);
  try {
    if (answer.state !== "answered" || !AiLibrary.isOn()) return null;
    await inTurn("items", async () => {
      const contents = await readchat(answer.chatid);
      // Else the chat was deleted meanwhile
      if (contents) await copy(contents, answer, service, madeFor(mark));
    });
    return null;
  } catch (e) {
    Zotero.logError(e as Error);
    const what = madeFor(mark) ? "was copied without its file" : "could not be copied";
    const how = `“Copy earlier answers”, in the settings, tries again.\n\n${reasonFor(e)}`;
    failures.set(answer.id, `This answer ${what} to “${COLLECTION_NAME}”. It is kept in this chat. ${how}`);
    return withfailure(answer);
  }
}

/** A message with what there is to say of its copy, after what it says already. */
export function withfailure(message: Message): Message {
  const failure = failures.get(message.id);
  return failure ? { ...message, error: [message.error, failure].filter(Boolean).join("\n\n") } : message;
}

/** The items of answers in My Library, wherever they are, by the mark of their answer; those in the trash too. */
async function allkept(): Promise<Map<string, any[]>> {
  await (Zotero.Libraries.get(myLibrary()) as any)?.waitForDataLoad?.("item");
  const found = new Map<string, any[]>();
  for (const item of (await Zotero.Items.getAll(myLibrary(), true, true)) as any[]) {
    if (item.itemType !== "instantMessage") continue;
    const mark = MARK.exec(String(item.getField("extra")))?.[1];
    if (mark) found.set(mark, [...(found.get(mark) ?? []), item]);
  }
  return found;
}

/** The items of a chat, deleted or not, without those in the trash. */
async function itemsin(chatid: number): Promise<any[]> {
  const sql = "SELECT id, date FROM chatmessages WHERE chatid = ? AND role = 'answer' AND state = 'answered'";
  const marks = (await query(sql, [chatid])).map((row) => markOf({ id: row.id, date: row.date }));
  if (marks.length === 0) return [];
  const found = await allkept();
  return marks.flatMap((mark) => found.get(mark) ?? []).filter((item) => !item.deleted);
}

export const itemsof = (chatid: number): Promise<KeptItem[]> =>
  inTurn("items", async () =>
    (await itemsin(chatid)).map((item) => ({ id: item.id, key: item.key, title: String(item.getField("title")) })),
  );

export const trashitems = (chatid: number): Promise<number> =>
  inTurn("items", async () => {
    const ids = (await itemsin(chatid)).map(({ id }) => id);
    if (ids.length > 0) await Zotero.Items.trashTx(ids);
    return ids.length;
  });

/**
 * Makes the items of the answers that have none, in the chats that are not deleted. One that is in the trash stays
 * there, and counts as made. One that fails does not stop the others; turning the switch off does.
 */
export async function copyearlier(
  serviceof: (ai: string) => string,
  progress?: (done: number, total: number) => void,
): Promise<Copied> {
  if (!AiLibrary.isOn()) throw new Error("Turn on “Keep AI answers in a collection” first.");
  const answers = await query(
    "SELECT id, chatid, date FROM chatmessages WHERE role = 'answer' AND state = 'answered' " +
      "AND chatid IN (SELECT id FROM chats WHERE deleted = 0) ORDER BY id",
  );
  const found = await inTurn("items", allkept);
  const done: Copied = { made: 0, there: 0, failed: 0, why: "" };
  for (const [index, { id, chatid, date }] of answers.entries()) {
    if (!AiLibrary.isOn()) break;
    try {
      await inTurn("items", async () => {
        const mark = markOf({ id, date });
        const others = found.get(mark) ?? [];
        const item = madeFor(mark) ?? others.find(iswhole) ?? others[0] ?? null;
        if (item && iswhole(item)) {
          done.there += 1;
          return;
        }
        const contents = await readchat(chatid);
        const answer = contents?.messages.find((message) => message.id === id);
        // Else the chat was deleted meanwhile
        if (!contents || !answer) return;
        await copy(contents, answer, serviceof(answer.ai), item);
        done.made += 1;
      });
      failures.delete(id);
    } catch (e) {
      Zotero.logError(e as Error);
      done.failed += 1;
      done.why ||= reasonFor(e);
    }
    try {
      progress?.(index + 1, answers.length);
    } catch (e) {
      // Such as that of a settings window closed meanwhile: the others are copied all the same
      Zotero.logError(e as Error);
    }
  }
  return done;
}
