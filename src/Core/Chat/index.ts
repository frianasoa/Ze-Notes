/**
 * A chat with an AI about a table: what is kept of it (`store.ts`), what of the table is sent (`context.ts`), how it
 * is asked (`ask.ts`), how an answer is shown (`markdown.ts`), and its copy in Zotero (`library.ts`).
 */
import { ainame, ask, askagain, isasking, preview, subscribe } from "./ask";
import { describe, loadtable } from "./context";
import type { Piece } from "./context";
import { copyearlier, itemsof, linkOf, trashitems, withfailure } from "./library";
import type { Copied } from "./library";
import { tohtml } from "./markdown";
import { createchat, deletechat, listchats, readchat, renamechat } from "./store";
import type { Contents } from "./store";

const Chat = {
  create: createchat,
  list: listchats,
  /** An answer whose copy could not be made in Zotero says so in `error`. */
  async read(chatid: number): Promise<Contents | null> {
    const contents = await readchat(chatid);
    return contents && { ...contents, messages: contents.messages.map(withfailure) };
  },
  rename: renamechat,
  delete: deletechat,

  loadtable,
  describe,
  preview,

  ask,
  askagain,
  isasking,
  subscribe,
  ainame,

  /** The items of a chat's answers in "Ze-Notes AI", without those in the trash: before or after `delete`. */
  items: itemsof,
  /** Puts these items in Zotero's trash, and gives how many. */
  trashitems,
  /** Makes the items of the answers without one; `progress` is told how many were looked at, and of how many. */
  copyearlier: (progress?: (done: number, total: number) => void): Promise<Copied> => copyearlier(ainame, progress),

  /** What each number sent in a chat points to. */
  sources(contents: Contents): Map<number, Piece> {
    const pieces = Object.values(contents.data).flatMap((sent) => sent.pieces);
    return new Map(pieces.map((piece) => [piece.number, piece]));
  },

  /** Where Zotero shows what a piece was taken from; "" when it is known no more. */
  linkof: linkOf,

  /** An answer as HTML for the table's page; `sources` as given by the function of this name. */
  tohtml: (answer: string, sources: Map<number, Piece>): string => tohtml(answer, (number) => sources.has(number)),
};

export default Chat;
