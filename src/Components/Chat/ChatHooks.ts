import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { placeOf } from "../../Core/Ai/place";
import Chat from "../../Core/Chat";
import type { ChatTable } from "../../Core/Chat/context";
import type { Contents, Message } from "../../Core/Chat/store";
import { readingAis } from "../../Core/Reading/ai";
import type { ReadingAis } from "../../Core/Reading/ai";
import { onpagegone } from "../pagegone";
import type { Seen } from "./choosing";
import { createtablechat } from "./state";
import type { ChatState, TableChat } from "./state";

/** The chat of a table, which is told what the table shows. Its changes do not draw the table again. */
export function useTableChat(win: Window, seen: Seen): TableChat {
  const [chat] = useState(() => createtablechat(win));
  // At each drawing: the columns, the filter or the tab may be others
  useEffect(() => chat.look(seen));
  return chat;
}

export const useChatState = (chat: TableChat): ChatState => useSyncExternalStore(chat.subscribe, chat.get);

/** Does `start`, and what it returns once the component goes, or the page: React is not told of the latter. */
function useWhileOpen(win: Window, start: () => () => void) {
  useEffect(() => {
    const stop = start();
    const forget = onpagegone(win, stop);
    return () => {
      forget();
      stop();
    };
  }, [win, start]);
}

/** The messages stored, but for those told meanwhile: an answer that could not be stored is only there. */
function withTold(contents: Contents, told: Map<number, Message>): Contents {
  const stored = contents.messages.filter(({ id }) => !told.has(id));
  const messages = [...stored, ...told.values()].sort((a, b) => a.position - b.position || a.id - b.id);
  return { ...contents, messages };
}

/**
 * A chat with all it holds, read again at each of its messages, and when `version` changes. Null until it is there,
 * or when there is none.
 */
export function useChatContents(
  chat: TableChat,
  chatid: number | null,
  version: number,
  failed: (e: unknown) => void,
): Contents | null {
  const [contents, setContents] = useState<Contents | null>(null);
  const start = useCallback(() => {
    if (chatid === null) return () => {};
    let isover = false;
    const told = new Map<number, Message>();
    const read = async () => {
      try {
        const found = await Chat.read(chatid);
        if (isover) return;
        if (found) setContents(withTold(found, told));
        else if (chat.get().chatid === chatid) chat.set({ chatid: null });
      } catch (e) {
        if (isover) return;
        setContents((now) => now && withTold(now, told));
        failed(e);
      }
    };
    const stop = Chat.subscribe(chatid, (message) => {
      told.set(message.id, message);
      void read();
    });
    void read();
    return () => {
      isover = true;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` only asks to read again
  }, [chat, chatid, version, failed]);
  useWhileOpen(chat.win, start);
  return contents?.chat.id === chatid ? contents : null;
}

/** The table as it is in Zotero, for the names of the labels and the size of what is sent. `load` reads it again. */
export function useChatTable(collectionid: string, libraryid: string, failed: (e: unknown) => void) {
  const [table, setTable] = useState<ChatTable | null>(null);
  const load = useCallback(async () => {
    const found = await Chat.loadtable(collectionid, placeOf({ collectionid, libraryid }).libraryID);
    setTable(found);
    return found;
  }, [collectionid, libraryid]);
  useEffect(() => {
    load().catch(failed);
  }, [load, failed]);
  return { table, load };
}

/** The AIs of the settings; null until they are known. */
export function useAis(failed: (e: unknown) => void): ReadingAis | null {
  const [ais, setAis] = useState<ReadingAis | null>(null);
  useEffect(() => {
    readingAis().then(setAis, failed);
  }, [failed]);
  return ais;
}
