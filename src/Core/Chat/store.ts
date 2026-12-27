/**
 * The chats about a table, in Ze-Notes' own database: nothing of them is in the Zotero library.
 *
 * A question and its answers have the same position in their chat; "Ask again" adds an answer to it. What was sent
 * with a question is kept apart, once for each different set. Nothing is erased: a chat deleted is marked so.
 *
 * A table is known by its library and its collection's key, as numbers change from one computer to another. That of
 * a whole library has no key.
 */
import Crypto from "../Crypto";
import Database from "../Database";
import { turns } from "../Reading/turns";
import type { Choice, Piece } from "./context";

export interface ChatInfo {
  id: number;
  libraryID: number;
  /** "" for the table of a whole library. */
  collectionkey: string;
  /** The beginning of the first question, until the person gives another. */
  title: string;
  created: string;
  changed: string;
}

export interface Message {
  id: number;
  chatid: number;
  /** Shared by a question and its answers. */
  position: number;
  role: "question" | "answer";
  text: string;
  /** Of a question: what it is about. */
  choice: Choice;
  /** Of a question: what was sent with it, by its key in `Contents.data`. */
  data: string;
  /** Of an answer, as the next ones: the id of its AI, as in `../Reading/ai.ts`. */
  ai: string;
  model: string;
  system: string;
  state: "asked" | "waiting" | "answered" | "error" | "unanswered";
  /** Why there is no answer; or, with one, what the person must know of it, such as that it was cut off. */
  error: string;
  date: string;
  /** As counted by the service; null when it did not say. */
  tokens: zty.AiReply["tokens"];
}

/** What was sent with a question: the exact text, and what each of its numbers points to. */
export interface SentData {
  text: string;
  pieces: Piece[];
}

export interface Contents {
  chat: ChatInfo;
  messages: Message[];
  data: Record<string, SentData>;
}

const TITLE_LENGTH = 60;

const inTurn = turns();

/** The answers this Zotero waits for. Another one stored as waiting was cut by closing Zotero. */
const awaited = new Set<number>();

const now = (): string => new Date().toISOString();

const query = async (sql: string, values: (string | number)[]): Promise<any[]> =>
  ((await Database.DB.queryAsync(sql, values)) as any[] | undefined) ?? [];

/** What a row holds as JSON; `missing` when it is damaged, so that the chat opens all the same. */
function parsed<T>(text: unknown, isright: (value: any) => boolean, missing: T): T {
  try {
    const value: unknown = JSON.parse(String(text));
    return isright(value) ? (value as T) : missing;
  } catch {
    return missing;
  }
}

const chatfrom = (row: any): ChatInfo => ({
  id: row.id,
  libraryID: row.libraryid,
  collectionkey: row.collectionkey,
  title: row.title,
  created: row.created,
  changed: row.changed,
});

function choicefrom(text: unknown): Choice {
  const kept = parsed<Partial<Choice>>(text, (value) => Array.isArray(value?.labels), {});
  return { ...kept, labels: (kept.labels ?? []).filter((label) => typeof label?.kind === "string") };
}

function messagefrom(row: any): Message {
  const cut = row.state === "waiting" && !awaited.has(row.id);
  return {
    id: row.id,
    chatid: row.chatid,
    position: row.position,
    role: row.role,
    text: row.text,
    choice: choicefrom(row.labels),
    data: row.data,
    ai: row.ai,
    model: row.model,
    system: row.system,
    state: cut ? "unanswered" : row.state,
    error: cut ? "Not answered: Zotero was closed before the answer came." : row.error,
    date: row.date,
    tokens: parsed<Message["tokens"]>(row.tokens, (value) => typeof value?.sent === "number", null),
  };
}

const datafrom = (row: any): SentData => ({
  text: row.text,
  pieces: parsed<Piece[]>(row.pieces, Array.isArray, []).filter((piece) => typeof piece?.number === "number"),
});

const MESSAGE = "SELECT id, chatid, position, role, text, labels, data, ai, model, system, state, error, date, tokens";

/** Zotero does not say which id a new row was given: it is the last one, as those of a chat are added in turn. */
async function lastadded(chatid: number): Promise<Message> {
  const sql = `${MESSAGE} FROM chatmessages WHERE chatid = ? ORDER BY id DESC LIMIT 1`;
  return messagefrom((await query(sql, [chatid]))[0]);
}

/** The library and the collection's key of a table, by its ID: "12", or "library-1" and "group-5" for a library. */
function placeOf(collectionid: string): { libraryID: number; collectionkey: string } {
  const library = /^(?:library|group)-(\d+)$/.exec(String(collectionid))?.[1];
  if (library) return { libraryID: Number(library), collectionkey: "" };
  const collection: any = Zotero.Collections.get(Number(collectionid));
  if (!collection) throw new Error("The collection of this table is no longer in Zotero.");
  return { libraryID: collection.libraryID, collectionkey: collection.key };
}

/** The ID of a chat's table, the other way round; "" when its collection or library is no longer in Zotero. */
export function tableOf({ libraryID, collectionkey }: ChatInfo): string {
  if (!collectionkey) {
    const library: any = Zotero.Libraries.get(libraryID);
    return library ? `${library.isGroup ? "group" : "library"}-${libraryID}` : "";
  }
  const collection: any = Zotero.Collections.getByLibraryAndKey(libraryID, collectionkey);
  return collection && !collection.deleted ? String(collection.id) : "";
}

export async function createchat(collectionid: string, title = ""): Promise<ChatInfo> {
  const { libraryID, collectionkey } = placeOf(collectionid);
  const date = now();
  return inTurn("chats", async () => {
    await query(
      "INSERT INTO chats (libraryid, collectionkey, title, created, changed, deleted) VALUES (?, ?, ?, ?, ?, 0)",
      [libraryID, collectionkey, title.trim(), date, date],
    );
    return chatfrom((await query("SELECT * FROM chats ORDER BY id DESC LIMIT 1", []))[0]);
  });
}

/** The chats of a table, the last changed first; those with `search` in their title or in a text, whatever its case. */
export async function listchats(collectionid: string, search = ""): Promise<ChatInfo[]> {
  const { libraryID, collectionkey } = placeOf(collectionid);
  const mine = "libraryid = ? AND collectionkey = ? AND deleted = 0";
  const values = [libraryID, collectionkey];
  const rows = await query(`SELECT * FROM chats WHERE ${mine} ORDER BY changed DESC, id DESC`, values);
  const chats = rows.map(chatfrom);
  const words = search.trim().toLocaleLowerCase();
  if (!words) return chats;
  // Not with LIKE, which knows the case of plain Latin letters only.
  const has = (text: string): boolean => text.toLocaleLowerCase().includes(words);
  const inchats = `chatid IN (SELECT id FROM chats WHERE ${mine})`;
  const texts = await query(`SELECT chatid, text FROM chatmessages WHERE ${inchats}`, values);
  const found = new Set(texts.filter((row) => has(row.text)).map((row) => row.chatid));
  return chats.filter(({ id, title }) => has(title) || found.has(id));
}

export function renamechat(chatid: number, title: string): Promise<void> {
  return inTurn(`chat-${chatid}`, async () => {
    await query("UPDATE chats SET title = ? WHERE id = ?", [title.trim(), chatid]);
  });
}

/** Out of the list, and no longer to be opened; its rows stay. */
export function deletechat(chatid: number): Promise<void> {
  return inTurn(`chat-${chatid}`, async () => {
    await query("UPDATE chats SET deleted = 1 WHERE id = ?", [chatid]);
  });
}

/** A chat with all it holds, in order; null when there is none, or it was deleted. */
export function readchat(chatid: number): Promise<Contents | null> {
  return inTurn(`chat-${chatid}`, async () => {
    const [chat] = await query("SELECT * FROM chats WHERE id = ? AND deleted = 0", [chatid]);
    if (!chat) return null;
    const messages = await query(`${MESSAGE} FROM chatmessages WHERE chatid = ? ORDER BY position, id`, [chatid]);
    const data = await query(
      "SELECT hash, text, pieces FROM chatdata WHERE hash IN (SELECT data FROM chatmessages WHERE chatid = ?)",
      [chatid],
    );
    return {
      chat: chatfrom(chat),
      messages: messages.map(messagefrom),
      data: Object.fromEntries(data.map((row) => [row.hash, datafrom(row)])),
    };
  });
}

/** Stores a question with what is sent with it: to do before it is sent. */
export function addquestion(chatid: number, text: string, choice: Choice, sent: SentData): Promise<Message> {
  return inTurn(`chat-${chatid}`, async () => {
    const date = now();
    const pieces = JSON.stringify(sent.pieces);
    const hash = Crypto.SHA256(`${sent.text}\n${pieces}`);
    const set = [hash, sent.text, pieces, date];
    await query("INSERT OR IGNORE INTO chatdata (hash, text, pieces, date) VALUES (?, ?, ?, ?)", set);
    await query(
      "INSERT INTO chatmessages (chatid, position, role, text, labels, data, state, date) " +
        "SELECT ?, COALESCE(MAX(position), 0) + 1, 'question', ?, ?, ?, 'asked', ? FROM chatmessages WHERE chatid = ?",
      [chatid, text, JSON.stringify(choice), hash, date, chatid],
    );
    const line = text.replace(/\s+/g, " ").trim();
    const title = line.length > TITLE_LENGTH ? `${line.slice(0, TITLE_LENGTH).trimEnd()}…` : line;
    await query("UPDATE chats SET changed = ?, title = CASE title WHEN '' THEN ? ELSE title END WHERE id = ?", [
      date,
      title,
      chatid,
    ]);
    return lastadded(chatid);
  });
}

/** Stores that an answer is waited for, to the question at `position`. */
export function addanswer(
  chatid: number,
  position: number,
  { ai, model, system }: Pick<Message, "ai" | "model" | "system">,
): Promise<Message> {
  return inTurn(`chat-${chatid}`, async () => {
    await query(
      "INSERT INTO chatmessages (chatid, position, role, ai, model, system, state, date) " +
        "VALUES (?, ?, 'answer', ?, ?, ?, 'waiting', ?)",
      [chatid, position, ai, model, system, now()],
    );
    const added = await lastadded(chatid);
    awaited.add(added.id);
    return { ...added, state: "waiting", error: "" };
  });
}

/** Stores what came of an answer waited for: its text, or why there is none. */
export function finishanswer(
  answer: Message,
  end: Pick<Message, "text" | "model" | "state" | "error" | "tokens">,
): Promise<Message> {
  return inTurn(`chat-${answer.chatid}`, async () => {
    const date = now();
    try {
      await query(
        "UPDATE chatmessages SET text = ?, model = ?, state = ?, error = ?, tokens = ?, date = ? WHERE id = ?",
        [end.text, end.model, end.state, end.error, JSON.stringify(end.tokens), date, answer.id],
      );
    } finally {
      awaited.delete(answer.id);
    }
    // Only for the order of the list: the answer is stored, whatever comes of this.
    await query("UPDATE chats SET changed = ? WHERE id = ?", [date, answer.chatid]).catch((e) => Zotero.logError(e));
    return { ...answer, ...end, date };
  });
}
