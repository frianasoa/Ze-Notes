import { createContext } from "react";

/** What the contents of a dialog can ask of it. */
export interface DialogHandle {
  /** Closes it, as its × does. */
  close: () => void;
  /** Before the person closes it, in any way, `ask` is called: false keeps it open. Gives what ends that. */
  guard: (ask: () => boolean) => () => void;
}

const DialogContext = createContext<DialogHandle | null>(null);

export default DialogContext;
