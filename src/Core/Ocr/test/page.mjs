// A page small enough for these tests, on which React draws and a person types and clicks.

class PageNode {
  childNodes = [];
  parentNode = null;
  listeners = [];
  attributes = {};
  scrollTop = 0;
  scrollHeight = 0;
  clientHeight = 0;
  offsetHeight = 0;
  style = { setProperty() {} };
  namespaceURI = "http://www.w3.org/1999/xhtml";

  constructor(ownerDocument, nodeType, name, text = "") {
    Object.assign(this, { ownerDocument, nodeType, nodeName: name.toUpperCase(), localName: name, nodeValue: text });
  }
  get tagName() {
    return this.nodeName;
  }
  get disabled() {
    return "disabled" in this.attributes;
  }
  /** Of a text area: what was typed, else what it was drawn with. */
  get value() {
    return this.typed ?? this.defaultValue ?? this.textContent;
  }
  set value(text) {
    this.typed = text;
  }
  /** Of a select. */
  get options() {
    return this.all("option");
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild() {
    return this.childNodes.at(-1) ?? null;
  }
  get nextSibling() {
    const { childNodes } = this.parentNode;
    return childNodes[childNodes.indexOf(this) + 1] ?? null;
  }
  get textContent() {
    return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((e) => e.textContent).join("");
  }
  set textContent(text) {
    this.childNodes = [];
    if (text) this.appendChild(this.ownerDocument.createTextNode(text));
  }
  get innerHTML() {
    return this.childNodes.map((e) => e.outerHTML).join("");
  }
  set innerHTML(html) {
    this.childNodes = [];
    // Kept as it is: these tests do not read HTML.
    if (html) this.appendChild(new PageNode(this.ownerDocument, 3, "#html", html));
  }
  get outerHTML() {
    if (this.nodeName === "#HTML") return this.nodeValue;
    if (this.nodeType === 3) return this.nodeValue.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    return this.localName === "br" ? "<br>" : `<${this.localName}>${this.innerHTML}</${this.localName}>`;
  }
  insertBefore(node, before) {
    const nodes = node.nodeType === 11 ? [...node.childNodes] : [node];
    for (const one of nodes) {
      one.parentNode?.removeChild(one);
      const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
      this.childNodes.splice(at, 0, one);
      one.parentNode = this;
    }
    return node;
  }
  appendChild(node) {
    return this.insertBefore(node, null);
  }
  append(...nodes) {
    for (const node of nodes) this.appendChild(node);
  }
  removeChild(node) {
    this.childNodes = this.childNodes.filter((one) => one !== node);
    node.parentNode = null;
    return node;
  }
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  removeAttribute(name) {
    delete this.attributes[name];
  }
  addEventListener(type, act) {
    this.listeners.push([type, act]);
  }
  removeEventListener(type, act) {
    this.listeners = this.listeners.filter(([t, a]) => t !== type || a !== act);
  }
  contains(node) {
    for (let one = node; one; one = one.parentNode) if (one === this) return true;
    return false;
  }
  focus() {}
  setSelectionRange() {}
  /** By a name, or "*" for all. */
  querySelectorAll(name) {
    const parts = this.childNodes.flatMap((e) => [e, ...e.querySelectorAll("*")]);
    return parts.filter((e) => e.nodeType === 1 && (name === "*" || e.localName === name));
  }
  all(name) {
    return this.childNodes.flatMap((e) => [...(e.localName === name ? [e] : []), ...e.all(name)]);
  }
}

function newDocument() {
  const doc = new PageNode(null, 9, "#document");
  Object.assign(doc, {
    ownerDocument: null,
    createElement: (name) => new PageNode(doc, 1, name),
    createElementNS: (_, name) => new PageNode(doc, 1, name),
    createTextNode: (text) => new PageNode(doc, 3, "#text", text),
    createDocumentFragment: () => new PageNode(doc, 11, "#fragment"),
    querySelector: () => null,
  });
  doc.documentElement = doc.appendChild(doc.createElement("html"));
  doc.body = doc.documentElement.appendChild(doc.createElement("body"));
  doc.activeElement = doc.body;
  return doc;
}

/** Reads nothing in the HTML: what is added goes after it. */
export class DOMParser {
  parseFromString(html) {
    const doc = newDocument();
    doc.body.innerHTML = html;
    return doc;
  }
}

/** A window of its own, in the frame of a tab, counting how often it is asked to load again. */
export function newPage(frame = { isConnected: true }) {
  const document = newDocument();
  const heard = [];
  const page = {
    document,
    heard,
    frameElement: frame,
    reloads: 0,
    location: { protocol: "http:", reload: () => void page.reloads++ },
    navigator: { userAgent: "" },
    innerWidth: 1000,
    innerHeight: 800,
    HTMLIFrameElement: class {},
    // Nothing has a size here, and what changes is not told: a test that needs them puts its own
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    getComputedStyle: () => ({}),
    addEventListener: (type, act) => void heard.push([type, act]),
    removeEventListener() {},
    getSelection: () => null,
  };
  document.defaultView = page;
  page.root = document.body.appendChild(document.createElement("div"));
  /** Its document has no window any more, and React is not told. */
  page.leave = () => {
    for (const [type, act] of heard) if (type === "pagehide") act({ type, target: document });
    document.defaultView = null;
  };
  /** A frame inside it goes: the page is told as well, about the document of the frame. */
  page.frameGoes = () => {
    for (const [type, act] of heard) if (type === "pagehide") act({ type, target: {} });
  };
  /** Told to who listens to the whole page. */
  page.hears = (type, more = {}) => {
    for (const [heard, act] of document.listeners) if (heard === type) act({ type, ...more });
  };
  page.presses = (key) => page.hears("keydown", { key });
  /** Done by the person: heard by React on the root, wherever it happens. */
  page.does = (type, target, more = {}) => {
    const event = { type, target, bubbles: true, button: 0, timeStamp: Date.now(), preventDefault() {}, ...more };
    Object.assign(event, { stopPropagation: () => void (event.cancelBubble = true) });
    if (!(type === "click" && target.disabled)) {
      for (const [heard, act] of page.root.listeners) if (heard === type) act(event);
    }
  };
  page.types = (target, text) => {
    target.value = text;
    page.does("input", target);
  };
  return page;
}
