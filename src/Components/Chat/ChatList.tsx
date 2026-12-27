import React, { useCallback, useEffect, useRef, useState } from "react";
import { FaPencil, FaRegTrashCan } from "react-icons/fa6";
import { reasonOf } from "../../Core/Ai/errors";
import Chat from "../../Core/Chat";
import type { ChatInfo } from "../../Core/Chat/store";
import ChatDelete from "./ChatDelete";
import styles from "./Chat.module.css";

type ChatListProps = {
  collectionid: string;
  onOpen: (chatid: number) => void;
  onRenamed: () => void;
  onDeleted: (chatid: number) => void;
};

/** How long typing pauses before the chats are searched, in milliseconds. */
const PAUSE = 200;

const nameOf = ({ title }: ChatInfo): string => title || "Chat without a question";

/** The chats about a table: to search, open, rename or delete. */
const ChatList: React.FC<ChatListProps> = ({ collectionid, onOpen, onRenamed, onDeleted }) => {
  const [search, setSearch] = useState("");
  const [chats, setChats] = useState<ChatInfo[] | null>(null);
  const [renaming, setRenaming] = useState<{ id: number; title: string } | null>(null);
  /** Leaving the field gives the name too, but not once Enter or Esc has closed it. */
  const isTyping = useRef(false);
  /** The chat to delete, with how many items it has in "Ze-Notes AI". */
  const [deleting, setDeleting] = useState<{ id: number; items: number } | null>(null);
  const [problem, setProblem] = useState("");
  /** Changes when the list is to be read again. */
  const [version, setVersion] = useState(0);

  const failed = useCallback((what: string, e: unknown) => {
    Zotero.logError(e as Error);
    setProblem(`${what}\n\n${reasonOf(e)}`);
  }, []);

  useEffect(() => {
    let isover = false;
    const read = () =>
      Chat.list(collectionid, search).then(
        (found) => !isover && setChats(found),
        (e) => !isover && failed("The chats could not be read.", e),
      );
    const timer = setTimeout(read, search ? PAUSE : 0);
    return () => {
      isover = true;
      clearTimeout(timer);
    };
  }, [collectionid, search, version, failed]);

  /** Does `work`, tells when it fails, and reads the list again. */
  const change = async (what: string, work: () => Promise<void>) => {
    setProblem("");
    try {
      await work();
    } catch (e) {
      failed(what, e);
    }
    setVersion((now) => now + 1);
  };

  const type = ({ id, title }: ChatInfo) => {
    isTyping.current = true;
    setRenaming({ id, title });
  };
  const rename = (isgiven: boolean) => {
    if (!renaming || !isTyping.current) return;
    isTyping.current = false;
    const { id, title } = renaming;
    setRenaming(null);
    if (!isgiven || !title.trim()) return;
    void change("The chat could not be renamed.", async () => {
      await Chat.rename(id, title);
      onRenamed();
    });
  };

  const askdelete = async ({ id }: ChatInfo) => {
    setProblem("");
    try {
      setDeleting({ id, items: (await Chat.items(id)).length });
    } catch (e) {
      failed("The chat was not deleted: what it has in “Ze-Notes AI” could not be found.", e);
    }
  };
  const remove = (id: number, withitems: boolean) => {
    setDeleting(null);
    const what = "The chat was not deleted: its items could not be moved to the trash.";
    // Nothing more is deleted once something fails
    void change("The chat could not be deleted.", async () => {
      if (withitems) {
        try {
          await Chat.trashitems(id);
        } catch (e) {
          return failed(what, e);
        }
      }
      await Chat.delete(id);
      onDeleted(id);
    });
  };

  return (
    <div className={styles.messages}>
      <input
        type="search"
        className={styles.search}
        placeholder="Search in the chats of this table"
        aria-label="Search in the chats of this table"
        value={search}
        onInput={(event) => setSearch(event.currentTarget.value)}
      />
      {problem && <p className={styles.warning}>{problem}</p>}
      {chats?.length === 0 && (
        <p className={styles.quiet}>{search.trim() ? "No chat has these words." : "No chat about this table yet."}</p>
      )}
      <ul className={styles.list}>
        {chats?.map((one) => (
          <li key={one.id}>
            {renaming?.id === one.id ? (
              <input
                type="text"
                autoFocus
                aria-label="New name of the chat"
                value={renaming.title}
                onInput={(event) => setRenaming({ id: one.id, title: event.currentTarget.value })}
                onBlur={() => rename(true)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === "Escape") rename(event.key === "Enter");
                }}
              />
            ) : (
              <button type="button" className={styles.entry} title={nameOf(one)} onClick={() => onOpen(one.id)}>
                <span className={styles.name}>{nameOf(one)}</span>
                <span className={styles.quiet}>{new Date(one.changed).toLocaleString()}</span>
              </button>
            )}
            <button
              type="button"
              className={styles.icon}
              title="Rename"
              aria-label={`Rename ${nameOf(one)}`}
              onClick={() => type(one)}
            >
              <FaPencil />
            </button>
            <button
              type="button"
              className={styles.icon}
              title="Delete"
              aria-label={`Delete ${nameOf(one)}`}
              onClick={() => void askdelete(one)}
            >
              <FaRegTrashCan />
            </button>
            {deleting?.id === one.id && (
              <ChatDelete
                name={nameOf(one)}
                items={deleting.items}
                onDelete={(withitems) => remove(one.id, withitems)}
                onCancel={() => setDeleting(null)}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default ChatList;
