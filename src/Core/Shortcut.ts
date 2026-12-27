/** The key of shortcuts, and of choosing several: Ctrl, or Cmd on a Mac, where Ctrl + click opens the menu. */
const isMac = (): boolean => typeof Zotero !== "undefined" && Boolean(Zotero.isMac);

const Shortcut = {
  /** Its name, for a label. */
  key: (): string => (isMac() ? "Cmd" : "Ctrl"),

  /** Ctrl works everywhere. Not the Windows key, which Windows keeps for itself. */
  ispressed: (event: { ctrlKey: boolean; metaKey: boolean }): boolean => event.ctrlKey || (isMac() && event.metaKey),
};

export default Shortcut;
