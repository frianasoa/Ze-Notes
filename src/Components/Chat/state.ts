/**
 * What the chat panel of one table holds: whether it is open, the chat it shows, what is chosen in the table. Each
 * table has its own, given to its components by `DataContext`.
 *
 * It is kept on the frame of the table's tab, so that loading the page again loses nothing of it; closing the tab
 * does. Only the panel's width is stored.
 */
import type { Choice, Label } from "../../Core/Chat/context";
import ZPrefs from "../../Core/ZPrefs";
import { onpagegone } from "../pagegone";
import { choiceWith, chosen, idOfRow, labelsOf, markOf, NOTHING_SEEN, withLabels, withoutLabels } from "./choosing";
import type { How, Seen, Target } from "./choosing";

const WIDTH = "chat-panel-width";
const DEFAULT_WIDTH = 380;
const MIN_WIDTH = 280;

/** A place in the table, by names and keys; `key` is that of a note or highlight in the cell. */
export interface Place {
  itemKey: string;
  column: string;
  key: string;
}

export interface ChatState {
  open: boolean;
  /** Null before the first question of a new chat. */
  chatid: number | null;
  choice: Choice;
  /** The AI the person chose; "" for that of the chat's last answer. */
  ai: string;
  width: number;
  /** Changes when the question is to be typed. */
  focus: number;
  /** Changes when the table shows something else. */
  looks: number;
  /** To be shown once the page is loaded again. */
  show: Place | null;
}

const NOTHING: ChatState = {
  ...{ open: false, chatid: null, choice: { labels: [] }, ai: "" },
  ...{ width: DEFAULT_WIDTH, focus: 0, looks: 0, show: null },
};

/** What was kept on the frame; nothing when it is damaged. */
function restored(text: string | undefined): Partial<ChatState> & { draft?: string } {
  try {
    const { open, chatid, choice, ai, show, draft } = JSON.parse(text ?? "{}");
    return {
      open: open === true,
      chatid: typeof chatid === "number" ? chatid : null,
      choice: Array.isArray(choice?.labels) ? choice : NOTHING.choice,
      ai: String(ai ?? ""),
      show: show ?? null,
      draft: String(draft ?? ""),
    };
  } catch {
    return {};
  }
}

export function createtablechat(win: Window) {
  const frame = win.frameElement as HTMLElement | null;
  const { draft: typed = "", ...kept } = restored(frame?.dataset?.zechat);
  let draft = typed;
  let state: ChatState = { ...NOTHING, ...kept, width: Number(ZPrefs.get(WIDTH, DEFAULT_WIDTH)) || DEFAULT_WIDTH };
  let seen = NOTHING_SEEN;
  let look = "";
  let last: Label | null = null;
  let marks = new Set(state.choice.labels.map(markOf));
  let isleft = false;
  const listeners = new Set<() => void>();
  // What is still waited for then can end later: it is no longer to change what the next page has kept.
  onpagegone(win, () => void (isleft = true));

  const keep = () => {
    if (isleft || !frame?.dataset) return;
    const { open, chatid, choice, ai, show } = state;
    frame.dataset.zechat = JSON.stringify({ open, chatid, choice, ai, show, draft });
  };
  const tell = () => [...listeners].forEach((listener) => listener());

  const chat = {
    win,

    get: (): ChatState => state,

    set(change: Partial<ChatState>) {
      state = { ...state, ...change };
      if (change.choice) marks = new Set(state.choice.labels.map(markOf));
      keep();
      tell();
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** The question being typed. Apart from the rest, as the whole table hears of a change there. */
    draft: (): string => draft,
    keepdraft(text: string) {
      draft = text;
      keep();
    },

    seen: (): Seen => seen,
    /** What the table shows, each time it is drawn. */
    look(now: Seen) {
      seen = now;
      const { shown, columns, sections, tab } = now;
      const looknow = JSON.stringify([shown.map(idOfRow), columns, sections, tab]);
      if (looknow === look) return;
      look = looknow;
      state = { ...state, looks: state.looks + 1 };
      tell();
    },

    labels: (target: Target): Label[] => labelsOf(target, seen),
    /** For a handle: "" while the panel is closed. */
    status(target: Target): "" | "free" | "chosen" {
      if (!state.open) return "";
      const labels = labelsOf(target, seen);
      return labels.length > 0 && labels.every((label) => marks.has(markOf(label))) ? "chosen" : "free";
    },

    /** A click in the table. */
    take(target: Target, how: How = {}) {
      const taken = labelsOf(target, seen);
      if (taken.length === 0) return;
      chat.choose(chosen(state.choice.labels, taken, how, last, seen));
      if (!how.between) last = taken[taken.length - 1];
    },
    choose(labels: Label[]) {
      chat.set({ choice: choiceWith(state.choice, labels) });
    },
    remove(label: Label) {
      chat.choose(withoutLabels(state.choice.labels, [label]));
    },
    clear() {
      last = null;
      if (state.choice.labels.length > 0) chat.choose([]);
    },

    /** "Ask AI > ...": opens the panel with this too, ready for the question. */
    ask(labels: Label[]) {
      const choice = choiceWith(state.choice, withLabels(state.choice.labels, labels));
      chat.set({ open: true, choice, focus: state.focus + 1 });
    },

    resize(width: number, isdone = false) {
      const most = Math.max(MIN_WIDTH, Math.round(win.innerWidth * 0.7));
      const now = Math.min(most, Math.max(MIN_WIDTH, Math.round(width)));
      if (now !== state.width) chat.set({ width: now });
      if (isdone) ZPrefs.set(WIDTH, String(now));
    },
  };
  return chat;
}

export type TableChat = ReturnType<typeof createtablechat>;
