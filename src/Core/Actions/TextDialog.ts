import { nameOf, placeOf } from "../Ai/place";

/** Where a table is drawn. Its page can be loaded again at any time: the frame stays until the tab is closed. */
type View = { frame: Element | null; page: Document | null; show: (texts: zty.DialogText[]) => void };

/** What waits for a table. It is kept here, in the engine, which outlives the table's page. */
type Waiting = {
  texts: zty.DialogText[];
  view: View | null;
  saving: boolean;
  // Something was added that the table does not show yet.
  unseen: boolean;
};

const tables = new Map<string, Waiting>();
let lastid = 0;

function waitingof(tableid: string): Waiting {
  const key = String(tableid);
  let table = tables.get(key);
  if (!table) {
    table = { texts: [], view: null, saving: false, unseen: false };
    tables.set(key, table);
  }
  return table;
}

/** Whether the table's tab is open, its page drawn or being loaded again. */
const isopen = ({ view }: Waiting): boolean => (view?.frame ? view.frame.isConnected : Boolean(view?.page));
const iswaiting = ({ texts }: Waiting): boolean => texts.some(({ state }) => state !== "added");
const tell = (table: Waiting): void => table.view?.show([...table.texts]);

/** Loads the table again, to show what was added. */
function reload(table: Waiting) {
  const page = table.view?.page?.defaultView;
  if (page) page.location.reload();
  // Being loaded already, maybe from before the save
  else table.unseen = isopen(table);
}

/** The dialog for the texts read in images, or translated: what waits in it, and adding it where it belongs. */
const TextDialog = {
  /**
   * Puts a text in the dialog of its table, under those already there. If the table is being loaded again, the text
   * is shown once it is drawn; if it was closed, when it is opened again.
   */
  open(tableid: string, title: string, data: string[], save: zty.DialogText["save"]) {
    const table = waitingof(tableid);
    table.texts.push({ id: ++lastid, title, data: [...data], contents: data[0] || "", state: "waiting", save });
    if (isopen(table)) return tell(table);
    const name = nameOf(placeOf({ collectionid: tableid }));
    Zotero.getMainWindow().alert(
      `A text is ready, but its table “${name}” was closed. Open that table again to see the text, before closing Zotero.`,
    );
  },

  /** Called by a table once drawn: `show` is given the texts of its dialog, now if some wait, then at each change. */
  watch(tableid: string, page: Document, show: View["show"]): () => void {
    const table = waitingof(tableid);
    const view: View = { frame: page.defaultView?.frameElement ?? null, page, show };
    table.view = view;
    // The page was just loaded: it shows what was added.
    table.texts = table.texts.filter(({ state }) => state !== "added");
    const again = table.unseen && !iswaiting(table);
    table.unseen = false;
    if (table.texts.length > 0) tell(table);
    if (again) reload(table);
    // Once the page is gone, nothing is asked of it any more.
    return () => void Object.assign(view, { page: null, show: () => {} });
  },

  /** Keeps what is typed in a text. */
  type(text: zty.DialogText, index: number, contents: string) {
    text.data[index] = contents;
    text.contents = contents;
  },

  /** Closed by the person: the texts left are not wanted. */
  dismiss(tableid: string) {
    const table = waitingof(tableid);
    if (table.texts.length === 0) return;
    table.texts = [];
    tell(table);
    if (table.unseen) reload(table);
  },

  /** Saves a text where it belongs, once. When it cannot be, the person is told and the text stays in the dialog. */
  async add(tableid: string, text: zty.DialogText) {
    const table = waitingof(tableid);
    // One at a time: two texts may go to the same note.
    if (table.saving || text.state !== "waiting") return;
    table.saving = true;
    text.state = "saving";
    tell(table);
    let show: (() => void) | void;
    try {
      show = await text.save(text.contents);
    } catch (e: any) {
      table.saving = false;
      text.state = "waiting";
      // Back, if the dialog was closed meanwhile
      if (!table.texts.includes(text)) table.texts.push(text);
      tell(table);
      Zotero.logError(e);
      Zotero.getMainWindow().alert(`The text could not be added. It is still in the dialog.\n\n${e?.message || e}`);
      return;
    }
    table.saving = false;
    text.state = "added";
    tell(table);
    // Not loaded again under the hands of someone who may be typing in another text.
    table.unseen = iswaiting(table);
    if (!table.unseen) (show ?? (() => reload(table)))();
  },

  /** Changes a note and saves it. When that fails Zotero puts the note back as it was, in `saveTx`. */
  async changenote(noteid: number, change: (doc: Document) => void) {
    const note = Zotero.Items.get(noteid);
    if (!note) throw new Error("The note is no longer in Zotero.");
    const doc = new DOMParser().parseFromString(note.getNote() || "", "text/html");
    change(doc);
    note.setNote(doc.body.innerHTML || "");
    await note.saveTx();
  },

  /** Adds HTML at the end of a note, under a title. */
  addtonote(noteid: number, title: string, contents: string) {
    return TextDialog.changenote(noteid, (doc) => {
      const bold = doc.createElement("b");
      bold.textContent = "[[" + title + "]]";
      const p = doc.createElement("p");
      p.innerHTML = contents;
      doc.body.append(doc.createElement("br"), bold, doc.createElement("br"), p, doc.createElement("br"));
    });
  },

  /** Adds a text at the end of an annotation's comment, under a title. As for a note, a failed save changes nothing. */
  async addtoannotation(annotationid: number, title: string, text: string) {
    const annotation = Zotero.Items.get(annotationid);
    if (!annotation) throw new Error("The annotation is no longer in Zotero.");
    const comment = annotation.annotationComment || "";
    annotation.annotationComment = comment + "\n\n<b>[[" + title + "]]</b>\n" + text + "\n";
    await annotation.saveTx({ skipSelect: true });
  },
};

export default TextDialog;
