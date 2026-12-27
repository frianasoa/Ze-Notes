function createXULElement(document: Document, tag: string): Element {
  const XUL_NS = "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul";
  return document.createElementNS(XUL_NS, tag);
}

globalThis.console = Zotero.getMainWindow().console;

export { createXULElement };
