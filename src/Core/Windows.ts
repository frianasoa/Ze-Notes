/** Zotero's windows. On a Mac, Zotero goes on when its main window is closed: there may be none. */
const Windows = {
  /** The main window. Says what to do when there is none. */
  main(): any {
    const win = Zotero.getMainWindow();
    if (!win) throw new Error("Zotero's main window is closed. Open it, then try again.");
    return win;
  },

  /** One to open another from: the main one, else the settings, or whichever is there. */
  any(): any {
    return Zotero.getMainWindow() ?? Services.wm.getMostRecentWindow(null as any);
  },

  /** Calls `done` once `win` is closed, however it is: its button, a shortcut or `win.close()`. */
  whenclosed(win: Window, done: () => void): void {
    const observer = {
      observe(subject: unknown, topic: string) {
        if (topic !== "domwindowclosed" || subject !== win) return;
        Services.ww.unregisterNotification(observer as any);
        // When Zotero quits, there is nothing left to show it in
        if (!Services.startup.shuttingDown) done();
      },
    };
    Services.ww.registerNotification(observer as any);
  },
};

export default Windows;
