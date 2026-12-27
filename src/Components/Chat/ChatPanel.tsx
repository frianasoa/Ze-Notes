import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { FaFileExport, FaListUl, FaPlus, FaXmark } from "react-icons/fa6";
import { reasonOf } from "../../Core/Ai/errors";
import Chat from "../../Core/Chat";
import type { Preview } from "../../Core/Chat/ask";
import { useTableWindow } from "../DataContext";
import ChatComposer from "./ChatComposer";
import { useAis, useChatContents, useChatState, useChatTable } from "./ChatHooks";
import ChatInfo from "./ChatInfo";
import ChatList from "./ChatList";
import ChatMessages from "./ChatMessages";
import { savechat } from "./save";
import type { From } from "./save";
import { showinTable } from "./show";
import type { TableChat } from "./state";
import { tomarkdown } from "./written";
import styles from "./Chat.module.css";

type ChatPanelProps = {
  chat: TableChat;
  from: From;
  /** The name of the table's collection or library. */
  name: string;
};

/** The table goes back to where it was scrolled once it is drawn: what is to be shown comes after, in milliseconds. */
const SETTLED = 400;

const ABOUT =
  "An AI can be wrong: check its answers against the papers. The chats of each table are kept on this computer.";

/** What must be told of a question before it is sent. */
const toldOf = (sent: Preview | null): string => JSON.stringify([sent?.aianswers ?? 0, sent?.missing ?? []]);

/** The chats about a table, at its right. */
const ChatPanel: React.FC<ChatPanelProps> = ({ chat, from, name }) => {
  const win = useTableWindow();
  const { collectionid, libraryid } = from;
  const { chatid, choice, ai: chosenAi, width, show } = useChatState(chat);
  const [isListing, setIsListing] = useState(false);
  const [message, setMessage] = useState("");
  /** From the click on "Ask" until the answer is waited for. */
  const [isStarting, setIsStarting] = useState(false);
  const starting = useRef(false);
  const [version, setVersion] = useState(0);

  const failed = useCallback((e: unknown) => {
    Zotero.logError(e as Error);
    setMessage(reasonOf(e) || "Something went wrong. Ze Notes could not say what.");
  }, []);
  const contents = useChatContents(chat, chatid, version, failed);
  const { table, load } = useChatTable(collectionid, libraryid, failed);
  const ais = useAis(failed);

  // The colours in the table do not wait for it
  const about = useDeferredValue(choice);
  const sent = useMemo(() => (table ? Chat.preview(contents, table, "", about) : null), [contents, table, about]);

  const answers = contents?.messages.filter(({ role }) => role === "answer") ?? [];
  const usable = ais?.usable ?? [];
  const known = [chosenAi, answers[answers.length - 1]?.ai].find((id) => usable.some((one) => one.id === id));
  const ai = known ?? usable[0]?.id ?? "";
  const isBusy = isStarting || answers.some(({ state }) => state === "waiting");

  useEffect(() => {
    if (!show) return;
    const timer = win.setTimeout(() => {
      chat.set({ show: null });
      if (!showinTable(chat, show)) setMessage("It is saved, but its paper or its column is hidden in the table.");
    }, SETTLED);
    return () => win.clearTimeout(timer);
  }, [chat, show, win]);

  /** Runs one question at a time, from its click. `started` is to be called once its answer is waited for. */
  const alone = async (work: (started: () => void) => Promise<unknown>) => {
    if (starting.current || isBusy) return;
    const start = (is: boolean) => {
      starting.current = is;
      setIsStarting(is);
    };
    setMessage("");
    start(true);
    try {
      await work(() => start(false));
    } catch (e) {
      failed(e);
    }
    start(false);
  };

  const ask = (question: string, stored: () => void) =>
    alone(async (started) => {
      if (choice.labels.length > 0) {
        // What is left out was said of the table as it was read: it may have changed since. Not `sent`, which can still
        // be that of the choice before.
        const told = table && Chat.preview(contents, table, question, choice);
        const now = Chat.preview(contents, await load(), question, choice);
        if (toldOf(now) !== toldOf(told)) {
          setMessage("The table has changed in Zotero. See above your question what is left out, then ask again.");
          return;
        }
      }
      const id = chatid ?? (await Chat.create(collectionid)).id;
      let isstored = false;
      // Not that of the panel, which can be closed meanwhile
      const stop = Chat.subscribe(id, ({ role, state }) => {
        if (role === "question") {
          isstored = true;
          stored();
        } else if (state === "waiting") {
          started();
        }
      });
      if (chatid === null) chat.set({ chatid: id });
      try {
        await Chat.ask(id, ai, question, choice);
      } catch (e) {
        // A new chat without its question is of no use
        if (chatid === null && !isstored) {
          chat.set({ chatid: null });
          await Chat.delete(id).catch((other) => Zotero.logError(other));
        }
        throw e;
      } finally {
        stop();
      }
    });

  const askagain = (position: number) =>
    alone(async (started) => {
      if (chatid === null) return;
      const stop = Chat.subscribe(chatid, ({ state }) => state === "waiting" && started());
      await Chat.askagain(chatid, position, ai).finally(stop);
    });

  /** Opens another chat, about what its last question was when nothing is chosen. */
  const open = async (id: number | null) => {
    setIsListing(false);
    setMessage("");
    chat.set({ chatid: id, ai: "" });
    if (id === null) return;
    try {
      const questions = (await Chat.read(id))?.messages.filter(({ role }) => role === "question") ?? [];
      const last = questions[questions.length - 1];
      const now = chat.get();
      if (last && now.chatid === id && now.choice.labels.length === 0) chat.set({ choice: last.choice });
    } catch (e) {
      failed(e);
    }
  };

  const exportchat = async () => {
    if (!contents) return;
    try {
      const { title } = contents.chat;
      const markdown = tomarkdown(contents, name, Chat.sources(contents), Chat.ainame);
      const file = await savechat(win, title || "Chat", markdown);
      if (file) setMessage(`Exported to ${file}`);
    } catch (e) {
      Zotero.logError(e as Error);
      setMessage(`The chat could not be exported.\n\n${reasonOf(e)}`);
    }
  };

  const buttons = [
    { title: "New chat", icon: FaPlus, onClick: () => void open(null) },
    { title: "The chats of this table", icon: FaListUl, isOn: isListing, onClick: () => setIsListing(!isListing) },
    { title: "Export chat (Markdown)", icon: FaFileExport, isOff: !contents, onClick: () => void exportchat() },
    { title: "Close", icon: FaXmark, onClick: () => chat.set({ open: false }) },
  ];

  const drag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.buttons !== 1) return;
    chat.resize(win.innerWidth - event.clientX);
  };

  return (
    <div
      className={styles.panel}
      style={{ width }}
      role="complementary"
      aria-label="Ask AI"
      // "Find in page" takes Enter for itself, wherever it is typed
      onKeyDown={(event) => event.key === "Enter" && event.stopPropagation()}
    >
      <div
        className={styles.edge}
        role="separator"
        aria-orientation="vertical"
        aria-label="Width of the panel"
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={drag}
        onPointerUp={(event) => chat.resize(win.innerWidth - event.clientX, true)}
        onKeyDown={(event) => {
          const step = event.key === "ArrowLeft" ? 20 : event.key === "ArrowRight" ? -20 : 0;
          if (step !== 0) chat.resize(width + step, true);
        }}
      />
      <div className={styles.top}>
        <strong className={styles.name} title={contents?.chat.title}>
          {isListing ? "Chats" : contents?.chat.title || "Ask AI"}
        </strong>
        {buttons.map(({ title, icon: Icon, isOn, isOff, onClick }) => (
          <button
            key={title}
            type="button"
            className={styles.icon}
            title={title}
            aria-label={title}
            aria-pressed={isOn}
            disabled={isOff}
            onClick={onClick}
          >
            <Icon />
          </button>
        ))}
      </div>
      {isListing ? (
        <ChatList
          collectionid={collectionid}
          onOpen={(id) => void open(id)}
          onRenamed={() => setVersion(version + 1)}
          onDeleted={(id) => id === chat.get().chatid && chat.set({ chatid: null })}
        />
      ) : contents ? (
        <ChatMessages
          chat={chat}
          contents={contents}
          table={table}
          from={from}
          onAskAgain={isBusy || !ai ? undefined : (position) => void askagain(position)}
        />
      ) : (
        <div className={styles.messages}>
          {chatid === null && (
            <p className={styles.quiet}>
              Choose something in the table, then ask. <ChatInfo text={ABOUT} />
            </p>
          )}
        </div>
      )}
      {message && (
        <p className={styles.message} role="alert">
          {message}
        </p>
      )}
      {!isListing && (
        <ChatComposer
          chat={chat}
          table={table}
          sent={sent}
          ais={ais}
          ai={ai}
          isBusy={isBusy}
          onAsk={(question, stored) => void ask(question, stored)}
        />
      )}
    </div>
  );
};

export default ChatPanel;
