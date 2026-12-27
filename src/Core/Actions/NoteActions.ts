import React from "react";
import AnnotationCommentEditor from "../../Components/Dialog/AnnotationCommentEditor";
import { addcolumn, noteWith, paperOf, placeOf } from "../Ai/place";
import Format from "../Format";
import { changecomment, withadded } from "../Comments";
import Windows from "../Windows";
import Reload from "./Reload";

/** What a new note says until something is written. */
const PLACEHOLDER = "New Note";

/** How long the note's window may take to be ready, and how long the selection must hold then, in milliseconds. */
const WINDOW_WAIT = 10000;
const HOLD = 500;

/**
 * The page of an annotation in its PDF, counted from 0, as Zotero wants it; undefined in a file without pages. It is not
 * the page printed in the paper.
 */
function pageindexof(attachment: Zotero.Item, key: string): number | undefined {
  try {
    const annotation = Zotero.Items.getByLibraryAndKey(attachment.libraryID, key);
    const { pageIndex } = JSON.parse((annotation as Zotero.Item).annotationPosition);
    return Number.isInteger(pageIndex) ? pageIndex : undefined;
  } catch (e) {
    Zotero.log(`The page of the annotation ${key} cannot be read: ${e}`);
    return undefined;
  }
}

/** How long Zotero's reader may take to settle once its tab is in front, in milliseconds. */
const READER_SETTLES = 300;

/**
 * Brings the tab of a file already open in Zotero in front. Its side panel then becomes as in the tab used last, and the
 * page moves with it: what is asked to be shown at the same time would be lost.
 */
async function selecttab(attachment: Zotero.Item) {
  const tabs = (Zotero.getMainWindow() as any)?.Zotero_Tabs;
  const reader = (Zotero.Reader as any)?._readers?.find((one: any) => one.itemID === attachment.id && one.tabID);
  if (!tabs || !reader || tabs.selectedID === reader.tabID) return;
  tabs.select(reader.tabID);
  await Zotero.Promise.delay(READER_SETTLES);
}

/** The "New Note" that a note starts with, in its editor; null once something was written. */
function placeholderof(editor: Element | null | undefined): { text: Text; at: number } | null {
  const text = editor?.lastElementChild?.lastChild;
  if (text?.nodeType !== 3 || !text.nodeValue?.endsWith(PLACEHOLDER)) return null;
  return { text: text as Text, at: text.nodeValue.length - PLACEHOLDER.length };
}

/**
 * Selects the "New Note" of a note just opened: what is typed takes its place. Zotero puts the cursor at the start,
 * before the column's mark, once its window is ready: it is selected again then, until the person writes or clicks.
 */
async function selectplaceholder(win: any) {
  let isSeen = false;
  let since = 0;
  for (const end = Date.now() + WINDOW_WAIT; Date.now() < end && !win.closed; await Zotero.Promise.delay(50)) {
    const page: Window | undefined = win.document.getElementById("zotero-note-editor")?._iframe?.contentWindow;
    const editor = page?.document.querySelector(".ProseMirror");
    const found = placeholderof(editor);
    const selection = page?.getSelection();
    if (!page || !editor || !found || !selection) {
      if (isSeen) return;
      continue;
    }
    isSeen = true;
    if (String(selection) === PLACEHOLDER) {
      if (page.document.hasFocus() && Date.now() - since > HOLD) return;
      continue;
    }
    const before = page.document.createRange();
    before.selectNodeContents(editor);
    if (selection.rangeCount > 0 && selection.anchorNode) before.setEnd(selection.anchorNode, selection.anchorOffset);
    const isAtStart = selection.isCollapsed && (selection.rangeCount === 0 || String(before) === "");
    if (!isAtStart) return;
    selection.setBaseAndExtent(found.text, found.at, found.text, found.at + PLACEHOLDER.length);
    since = Date.now();
  }
}

const NoteActions = {
  showitem(item: zty.ContextMenuData, celldata: zty.CellData) {
    Zotero.getMainWindow().ZoteroPane.selectItems([parseInt(celldata.itemid)]);
  },

  deletenote(item: zty.ContextMenuData, celldata: zty.CellData) {
    const window_ = Zotero.getMainWindow();
    if (window_.confirm("Move this note to the trash?")) {
      Zotero.Items.trashTx([parseInt(item.data.noteid)]).then(
        function () {
          Reload.reload();
        },
        function (e: any) {
          Zotero.logError(e);
          window_.alert(`The note could not be moved to the trash.\n\n${e?.message || e}`);
        },
      );
    }
  },

  async createnote(
    item: zty.ContextMenuData,
    celldata: zty.CellData,
    event: any = null,
    contents: string | null = null,
    tags: string[] = [],
    noparent: boolean = false,
  ) {
    const column = celldata.column;
    let text = "<p>&lt;&lt;" + celldata.column + "&gt;&gt;</p>\n<p>" + PLACEHOLDER + "</p>";
    if (contents) {
      text = contents;
    }

    let note: any;
    try {
      // A PDF or a note by itself cannot have notes: the new one stands in the table's collection.
      note = noteWith(text, placeOf(celldata), noparent ? null : paperOf(celldata));

      if (tags.length > 0) {
        for (const tag of tags) {
          note.addTag(tag);
        }
      } else {
        addcolumn(note, column);
      }

      await note.saveTx();
    } catch (e: any) {
      Zotero.logError(e);
      Zotero.getMainWindow().alert(`The note could not be saved.\n\n${e?.message || e}`);
      return;
    }
    const win = NoteActions.editnote({ data: { noteid: note.id } }, celldata);
    if (win && !contents) selectplaceholder(win).catch((e) => Zotero.logError(e));
  },

  editnote(item: zty.ContextMenuData, celldata: zty.CellData) {
    const window_ = Zotero.getMainWindow();
    const noteurl = "chrome://zotero/content/note.xhtml";
    const noteid = item.data.noteid;

    const io = { itemID: item.data.noteid, collectionID: item.data.collectionid, parentItemKey: item.data.itemkey };

    const name = "zotero-note-" + item.data.itemid;

    const win = window_.openDialog(noteurl, name, "chrome,resizable,centerscreen,dialog=false", io);

    if (win) Windows.whenclosed(win, () => Reload.reload());
    return win;
  },

  updateannotation(annotationid: number, title: string, contents: string) {
    const annotation = Zotero.Items.get(annotationid);
    const currentcomment = annotation.annotationComment || "";
    annotation.annotationComment = currentcomment + "\n\n<b>[[" + title + "]]</b>\n" + contents + "\n";
    annotation.saveTx({ skipSelect: true }).then((e) => {
      Reload.reload();
    });
  },

  // Saving a note's HTML, with nothing around it: no dialog, no reload, no formatting.
  // updatenote() below is the interactive wrapper; the browser bridge calls this directly,
  // because it replaces a note's contents rather than appending to them.
  applynote(noteid: number, html: string) {
    const note = Zotero.Items.get(noteid);
    note.setNote(html);
    return note.saveTx();
  },

  updatenote(noteid: number, title: string, contents: string) {
    const note = Zotero.Items.get(noteid);
    const currentNoteHTML = note.getNote() || "";

    const parser = new DOMParser();
    const doc = parser.parseFromString(currentNoteHTML, "text/html");
    const fragment = doc.createDocumentFragment();
    const p = doc.createElement("p");
    p.innerHTML = contents;
    fragment.appendChild(doc.createElement("br"));
    const boldEl = doc.createElement("b");
    boldEl.textContent = "[[" + title + "]]";
    fragment.appendChild(boldEl);
    fragment.appendChild(doc.createElement("br"));
    fragment.appendChild(p);
    fragment.appendChild(doc.createElement("br"));
    doc.body.appendChild(fragment);
    const updatedHTML = doc.body.innerHTML || "";

    NoteActions.applynote(noteid, updatedHTML).then(() => {
      Reload.reload();
    });
  },

  async showannotation(item: zty.ContextMenuData, celldata: zty.CellData) {
    const { attachmentid, annotationkey } = item.data;
    const attachment = Zotero.Items.get(attachmentid);
    if (!attachment || !annotationkey) {
      Zotero.log("Unable to open attachment");
      return;
    }
    try {
      await selecttab(attachment);
      const pageIndex = pageindexof(attachment, annotationkey);
      const location = pageIndex === undefined ? {} : { pageIndex };
      await (Zotero as any).FileHandlers.open(attachment, { location: { annotationID: annotationkey, ...location } });
    } catch (e: any) {
      Zotero.logError(e);
      Zotero.getMainWindow().alert(`The highlight could not be shown.\n\n${e?.message || e}`);
    }
  },

  showattachment(item: zty.ContextMenuData, celldata: zty.CellData) {
    const attachment = Zotero.Items.get(item.data.id);

    /**
        launchURL if linked url instead of imported url
        if(attachment.attachmentLinkMode==Zotero.Attachments.LINK_MODE_LINKED_URL)
      **/
    (Zotero as any).FileHandlers.open(attachment).then((opened: boolean) => {
      if (!opened) {
        const url = attachment.getField("url");
        Zotero.launchURL(url);
      }
    });
  },

  /**
   * Saves what was typed in the comment editor, opened when the comment was `opened`: an answer added to it since is
   * kept. When it cannot be saved, the person is told and the editor stays open. Tells whether it was saved.
   */
  async savecomment(annotationid: number, html: string, opened: string): Promise<boolean> {
    try {
      await changecomment(annotationid, (comment) => withadded(html, opened, comment));
    } catch (e: any) {
      Zotero.logError(e);
      Zotero.getMainWindow().alert(
        `The comment could not be saved. What you typed is still in the editor.\n\n${e?.message || e}`,
      );
      return false;
    }
    Reload.reload();
    return true;
  },

  /**
   * Opens the comment an answer was saved in, with `show`, the table's own setter; `reload` is for when it is closed.
   * A comment editor open already stays, with what was typed in it.
   */
  editanswer(annotationid: number, comment: string, show: (change: (dialog: any) => any) => void, reload: () => void) {
    const callback = (value: any) =>
      show((dialog) => {
        const there = dialog?.isOpen && dialog.children?.type === AnnotationCommentEditor ? dialog.children : null;
        if (!there) return { ...value, children: React.cloneElement(value.children, { closed: reload }) };
        const notice =
          Number(there.props.annotationid) === Number(annotationid)
            ? "An answer was added to this comment meanwhile. Save keeps it."
            : "An answer was added to the comment of another highlight.";
        return {
          ...dialog,
          children: React.cloneElement(there, { notice, closed: there.props.closed ?? reload }),
        };
      });
    NoteActions.opencomment(annotationid, comment, callback);
  },

  editannotationcomment(item: zty.ContextMenuData, celldata: zty.CellData) {
    const { annotationid, annotationcomment, callback } = item.data;
    const annotation = Zotero.Items.get(annotationid);
    // Not the table's own text: an answer may have been added since the table was drawn.
    NoteActions.opencomment(
      annotationid,
      annotation ? Format.clean(annotation.annotationComment || "") : annotationcomment,
      callback,
    );
  },

  opencomment(annotationid: number, html: string, callback?: (dialog: any) => void) {
    const opened = Zotero.Items.get(annotationid)?.annotationComment || "";
    const children = React.createElement(AnnotationCommentEditor, {
      annotationid,
      html,
      save: (html) => NoteActions.savecomment(annotationid, html, opened),
    });

    callback?.({
      title: "Annotation comment editor",
      children: children,
      isOpen: true,
    });
  },
};

export default NoteActions;
