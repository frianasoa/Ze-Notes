/**
 * The window where the person accepts, refuses and undoes corrections: `app/chrome/content/xhtml/corrections/`.
 *
 * The window only shows and asks; what can be done, and the doing, are in `index.ts`.
 */
import Corrections, { nameOf } from ".";
import type { AllAccepted, Paper } from ".";
import * as Library from "../Mcp/library";
import Windows from "../Windows";
import { peopleChanged, personText, webAddress } from "./change";
import type { Chosen, Source, Value } from "./change";
import type { PaperRef } from "./store";

const WINDOW_URL = "chrome://zenotes/content/xhtml/corrections/corrections.xhtml";

/** A source as a link: a short text to judge it by, and all of it for the tooltip. */
export interface Link {
  text: string;
  title: string;
}

/** A paper, and where it is when AI programs may not read it there: "Thesis › Chapter 2". */
export type Shown = Paper & { outside: string | null };

/** What the window can ask. */
export interface CorrectionsController {
  find(): Promise<Shown[]>;
  nameOf(field: string): string;
  /** A change's two sides, a line for each thing: for people, only those who change. */
  sides(before: Value, after: Value): { before: string[]; after: string[] };
  text(value: Value | null): string;
  linkOf(source: Source): Link;
  /** Opens a source, in the browser or in the paper's PDF. */
  openSource(paper: PaperRef, source: Source): Promise<void>;
  accept(paper: PaperRef, chosen: Chosen[]): Promise<void>;
  refuse(paper: PaperRef, chosen: Chosen[]): Promise<void>;
  undo(paper: PaperRef, chosen: Chosen[]): Promise<void>;
  acceptAll(): Promise<AllAccepted>;
  /** Selects a paper in Zotero. */
  show(paper: PaperRef): Promise<void>;
}

const itemOf = ({ libraryID, key }: PaperRef): any => {
  const item = Zotero.Items.getByLibraryAndKey(libraryID, key);
  if (!item) throw new Error("This paper is not in Zotero any more.");
  return item;
};

async function openPage(paper: PaperRef, page: number): Promise<void> {
  const item = itemOf(paper);
  const pdf: any = item.isAttachment() ? item : await item.getBestAttachment();
  if (!pdf?.isPDFAttachment?.() || !(await pdf.fileExists())) {
    throw new Error("The PDF of this paper is not on this computer.");
  }
  await (Zotero as any).FileHandlers.open(pdf, { location: { pageIndex: page - 1 } });
}

function outside({ libraryID, key }: PaperRef): string | null {
  const item: any = Zotero.Items.getByLibraryAndKey(libraryID, key);
  if (!item || Library.isWithin(item)) return null;
  const places = (item.getCollections() as number[])
    .map((id): any => Zotero.Collections.get(id))
    .filter((c) => c && !c.deleted);
  return places.map(Library.pathOf).join("; ") || "no collection";
}

const controller: CorrectionsController = {
  find: async () => (await Corrections.list()).map((paper) => ({ ...paper, outside: outside(paper) })),
  nameOf,
  sides(before, after) {
    if (typeof before === "string" || typeof after === "string") {
      return { before: [this.text(before)], after: [this.text(after)] };
    }
    const changed = peopleChanged(before, after);
    return {
      before: changed.map(({ was }) => (was ? personText(was) : "(not there)")),
      after: changed.map(({ is }) => (is ? personText(is) : "(taken out)")),
    };
  },
  text: (value) =>
    (Array.isArray(value) ? value.map(personText).join("; ") : value) ||
    (value === null ? "(no such field)" : "(empty)"),
  linkOf: (source) =>
    "page" in source
      ? { text: `PDF, p. ${source.page}`, title: "Opens the paper's PDF at this page, counted from its first." }
      : { text: source.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""), title: source.url },
  async openSource(paper, source) {
    if ("page" in source) return openPage(paper, source.page);
    const address = webAddress(source.url);
    if (!address) throw new Error("This is not a web address.");
    Zotero.launchURL(address);
  },
  accept: (paper, chosen) => Corrections.accept(paper, chosen),
  refuse: (paper, chosen) => Corrections.refuse(paper, chosen),
  undo: (paper, chosen) => Corrections.undo(paper, chosen),
  acceptAll: () => Corrections.acceptAll(),
  async show(paper) {
    const win = Windows.main();
    await win.ZoteroPane.selectItem(itemOf(paper).id);
    win.focus();
  },
};

let opened: any = null;

const CorrectionsWindow = {
  /** Opens it, or brings it to the front. */
  open(): void {
    if (opened && !opened.closed) {
      // With what has come since
      opened.document.getElementById("again")?.click();
      return opened.focus();
    }
    opened = Windows.any().openDialog(
      WINDOW_URL,
      "",
      "chrome,resizable,dialog=false,centerscreen,width=1000,height=720",
      { wrappedJSObject: controller },
    );
  },

  close(): void {
    if (opened && !opened.closed) opened.close();
    opened = null;
  },
};

export default CorrectionsWindow;
