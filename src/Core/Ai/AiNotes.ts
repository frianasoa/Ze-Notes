import TableList from "../TableList";
import TablePrefs from "../TablePrefs";
import NoteActions from "../Actions/NoteActions";
import { changecomment, withanswer } from "../Comments";
import Windows from "../Windows";
import { addcolumn, nameOf, noteWith, paperOf, placeOf } from "./place";

/** A highlight, and its comment with an answer in it. */
type SavedComment = { annotationid: number; comment: string };

const AiNotes = {
  editnote(item: zty.ContextMenuData, note: Zotero.Item, callback: () => void, discardable = true) {
    const window_ = Zotero.getMainWindow();
    const noteurl = "chrome://zotero/content/note.xhtml";

    const io = { itemID: note.id, collectionID: item.data.collectionid, parentItemKey: item.data.itemkey };

    const name = "zotero-note-" + item.data.id;

    const win = window_.openDialog(noteurl, name, "chrome,resizable,centerscreen,dialog=false", io);
    if (!win) {
      window_.alert("Could not open note!");
      return;
    }
    win.dataset = win.dataset || {};
    win.dataset.noteid = note.id;

    // Whether `callback` is called already: a shortcut that closes the window sends no "close". The note is then kept.
    let isdone = false;
    Windows.whenclosed(win, () => {
      if (!isdone) callback();
    });

    win.addEventListener("close", function (event) {
      isdone = true;
      const target = event.currentTarget || event.target;
      const noteid = (target as Window).dataset.noteid || "";
      if (discardable) {
        AiNotes.deletenote(win, noteid, callback);
      } else {
        callback();
      }
    });

    win.addEventListener("load", function (event) {
      const target = (event.currentTarget || event.target) as Window;
      target.focus();
      const noteeditor = target.document.getElementById("zotero-note-editor")?.querySelector("#note-editor");
      const ztoolbar = target.document.createElement("div");
      ztoolbar.setAttribute("style", "padding: 0.5em; text-align: right; border-top: solid 1px #ccc;");

      if (discardable) {
        const button = target.document.createElement("button");
        button.dataset.noteid = String(note.id);
        button.innerHTML = "Save";
        button.setAttribute("style", "margin-right: 0.3em;");
        button.addEventListener("click", function (e) {
          isdone = true;
          win?.close();
          callback();
        });

        const closebutton = target.document.createElement("button");
        closebutton.dataset.noteid = String(note.id);
        closebutton.innerHTML = "Discard";
        closebutton.setAttribute("style", "margin-right: 0.3em;");
        closebutton.addEventListener("click", function (e) {
          isdone = true;
          AiNotes.deletenote(win, (e.target as HTMLElement).dataset.noteid || "", callback);
          win?.close();
        });
        ztoolbar.appendChild(button);
        ztoolbar.appendChild(closebutton);
        noteeditor?.parentElement?.parentElement?.appendChild(ztoolbar);
      }
    });
  },

  deletenote(win: Window, noteid: string, callback: () => void) {
    const window_ = win || Zotero.getMainWindow();
    if (!noteid) {
      window_.alert("Note not found!");
      return;
    }

    if (window_.confirm("Are you sure you want to discard this result? It will be moved to the trash.")) {
      Zotero.Items.trashTx([parseInt(noteid)]).then(callback, function (e: any) {
        Zotero.logError(e);
        // The note's own window is closed by now.
        Zotero.getMainWindow().alert(
          `The result could not be moved to the trash. It is still in your library.\n\n${e?.message || e}`,
        );
        callback();
      });
    } else {
      callback();
    }
  },

  /**
   * Keeps an answer, then opens it. It was paid for: when it cannot go where it belongs, it is not dropped. `text` is
   * the answer as it can be pasted.
   */
  async create(
    item: zty.ContextMenuData,
    celldata: zty.CellData,
    contents: string,
    callback: () => void,
    text = contents,
  ) {
    let note: Zotero.Item | SavedComment | null;
    let discardable = true;
    try {
      note = await this.keep(item, celldata, contents);
      // Added to a note there was: discarding it would take that note too.
      if (item.data.target == "note" || item.data.target == "notepart") discardable = false;
    } catch (e) {
      Zotero.logError(e as Error);
      note = await this.rescue(celldata, contents, e, text);
    }
    if (note && "annotationid" in note) AiNotes.editcomment(item, celldata, note, callback);
    else if (note) AiNotes.editnote(item, note, callback, discardable);
  },

  /** Saves an answer where it belongs, and gives its note, or the comment it is in. */
  async keep(item: zty.ContextMenuData, celldata: zty.CellData, contents: string): Promise<Zotero.Item | SavedComment> {
    const target = item.data.target;
    if (target == "comment" || target == "commentpart" || target == "quote") {
      return this.appendtoannotation(celldata, contents);
    } else if (target == "note" || target == "notepart") {
      return this.note(item, celldata, contents);
    } else if (target == "cell") {
      return this.cellnote(celldata, contents);
    } else if (target == "row") {
      return this.rownote(celldata, contents);
    } else if (target == "column") {
      return this.columnnote(celldata, contents);
    } else if (target == "table") {
      return this.tablenote(celldata, contents);
    }
    throw new Error("There is no place for an answer on: " + target);
  },

  /** Keeps an answer as a note by itself, or offers to copy it, as `text`, when Zotero saves nothing. */
  async rescue(celldata: zty.CellData, contents: string, error: any, text = contents): Promise<Zotero.Item | null> {
    const window_ = Zotero.getMainWindow();
    const why = error?.message || String(error);
    try {
      const place = placeOf(celldata);
      // Without its tag: Zotero cannot use a new tag again when the save that made it failed.
      const note = noteWith(contents, place);
      await note.saveTx();
      window_.alert(
        `The answer could not be saved where it belongs. It is kept as a note by itself in “${nameOf(place)}”.\n\n${why}`,
      );
      return note;
    } catch (e) {
      Zotero.logError(e as Error);
      const question = `The answer could not be saved in Zotero. Copy it, to paste it somewhere else?\n\n${why}`;
      if (window_.confirm(question)) (Zotero as any).Utilities.Internal.copyTextToClipboard(text);
      return null;
    }
  },

  async cellnote(celldata: zty.CellData, contents: string): Promise<Zotero.Item> {
    const note = noteWith(contents, placeOf(celldata), paperOf(celldata));
    addcolumn(note, celldata.column);
    await note.saveTx();
    return note;
  },

  async note(item: zty.ContextMenuData, celldata: zty.CellData, contents: string): Promise<Zotero.Item> {
    const note: any = Zotero.Items.get(item.data.noteid);
    try {
      note.setNote(note.getNote() + "<br/><br/>\n\n" + contents);
      addcolumn(note, celldata.column);
      await note.saveTx();
    } catch (e) {
      // Not saved: the note goes back to what is in Zotero's database.
      await note?.reload?.(null, true);
      throw e;
    }
    return note;
  },

  async rownote(celldata: zty.CellData, contents: string): Promise<Zotero.Item> {
    const note = noteWith(contents, placeOf(celldata), paperOf(celldata));
    note.addTag("[AI row notes]");
    await note.saveTx();
    return note;
  },

  async columnnote(celldata: zty.CellData, contents: string): Promise<Zotero.Item> {
    const place = placeOf(celldata);
    // The row that holds these notes is found by its collection: a whole library has none.
    const parentrow = place.collectionID ? await this.getrow(place.collectionID, place.libraryID) : null;
    const note = noteWith(contents, place, parentrow);
    addcolumn(note, celldata.column);
    await note.saveTx();
    return note;
  },

  async tablenote(celldata: zty.CellData, contents: string): Promise<Zotero.Item> {
    const note = noteWith(contents, placeOf(celldata));
    note.addTag("[AI table notes]");
    await note.saveTx();
    return note;
  },

  /** Saves an answer at the end of a highlight's comment: for quote, comment and commentpart. */
  async appendtoannotation(celldata: zty.CellData, contents: string): Promise<SavedComment> {
    const annotationid = Number(celldata.target.closest("[data-annotationid]")?.dataset.annotationid);
    return { annotationid, comment: await changecomment(annotationid, (comment) => withanswer(comment, contents)) };
  },

  /** Opens the comment an answer was saved in. The table shows it once the editor is closed. */
  editcomment(item: zty.ContextMenuData, celldata: zty.CellData, saved: SavedComment, callback: () => void) {
    const page = celldata.target.ownerDocument;
    if (page && !page.defaultView) {
      // Closed, or loaded again, while the answer was awaited.
      Zotero.getMainWindow().alert("The answer is saved in the highlight's comment. Reload the table to see it.");
      return;
    }
    const show = item.data.context?.setCommonDialogState;
    if (show) NoteActions.editanswer(saved.annotationid, saved.comment, show, callback);
    else callback();
  },

  async getrow(collectionid: number, libraryid: number) {
    const scope = new Zotero.Search({ libraryID: libraryid });
    scope.addCondition("collectionID", "is", String(collectionid));

    const search = new Zotero.Search();
    search.addCondition("itemType", "is", "document");
    search.addCondition("title", "is", "[Ai column notes]");
    search.setScope(scope, true);

    const items = await search.search();
    if (items.length > 0) {
      const row = await Zotero.Items.getAsync(items[0]);
      await this.showrow(String(collectionid), row.id);
      return row;
    } else {
      return this.newrow(collectionid, libraryid);
    }
  },

  async showrow(collectionid: string, itemid: number) {
    const hkeys = await TableList.get(collectionid, "row-hide-key");
    // Nothing stored, or damaged: no row is hidden, and nothing is replaced without asking.
    if (!hkeys) return;
    const index = hkeys.indexOf(String(itemid));
    if (index > -1) {
      hkeys.splice(index, 1);
    }
    return TablePrefs.set(collectionid, "row-hide-key", JSON.stringify([...new Set(hkeys)]));
  },

  async newrow(collectionid: number, libraryid: number) {
    const row: any = new Zotero.Item("document");
    row.libraryID = libraryid;
    row.setField("title", "[Ai column notes]");
    row.addToCollection(collectionid);
    await row.saveTx();
    return row;
  },
};

export default AiNotes;
