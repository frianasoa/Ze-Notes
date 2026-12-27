import { nameOf, noteWith, placeOf } from "../../Core/Ai/place";

/** The table an answer is kept from. */
export interface From {
  collectionid: string;
  libraryid: string;
}

/** The paper a note can go under, by its key: none when it is a note or a PDF by itself, or is in the trash. */
function paperOf(from: From, itemKey: string): any {
  const paper: any = itemKey && Zotero.Items.getByLibraryAndKey(placeOf(from).libraryID, itemKey);
  return paper && paper.isRegularItem() && !paper.deleted ? paper : null;
}

/** Whether `savenote` puts a note under this paper; else it stands by itself in the table's collection. */
export const canHold = (from: From, itemKey: string): boolean => paperOf(from, itemKey) !== null;

/** "Thesis", or "My Library". */
export const placeName = (from: From): string => nameOf(placeOf(from));

/** A new note: of the paper, or by itself in the table's collection. The tag is its column. */
export async function savenote(html: string, from: From, itemKey: string, tag: string): Promise<any> {
  const note = noteWith(html, placeOf(from), paperOf(from, itemKey));
  if (tag.trim()) note.addTag(tag.trim());
  await note.saveTx();
  return note;
}

/** Saves a chat where the person says. Gives the file, or "" when they changed their mind. */
export async function savechat(win: Window, title: string, markdown: string): Promise<string> {
  const { FilePicker } = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs") as {
    FilePicker: any;
  };
  const picker = new FilePicker();
  picker.init(win, "Export chat", picker.modeSave);
  picker.appendFilter("Markdown", "*.md");
  picker.defaultString = `${Zotero.File.getValidFileName(title)}.md`;
  if ((await picker.show()) === picker.returnCancel) return "";
  // Beside its place first: a save that fails leaves an older file as it was
  const tmpPath = `${picker.file}.${Zotero.Utilities.randomString(8)}.tmp`;
  try {
    await IOUtils.writeUTF8(picker.file, markdown, { tmpPath });
  } catch (e) {
    await IOUtils.remove(tmpPath, { ignoreAbsent: true }).catch(() => {});
    throw e;
  }
  return picker.file;
}

/** To the clipboard, formatted where it can be pasted so. */
export function copy({ text, html }: { text: string; html: string }): void {
  try {
    const transferable: any = (Cc as any)["@mozilla.org/widget/transferable;1"].createInstance(Ci.nsITransferable);
    transferable.init(null);
    for (const [flavour, data] of Object.entries({ "text/html": html, "text/plain": text })) {
      const string: any = (Cc as any)["@mozilla.org/supports-string;1"].createInstance(Ci.nsISupportsString);
      string.data = data;
      transferable.addDataFlavor(flavour);
      transferable.setTransferData(flavour, string);
    }
    const { clipboard } = Services as any;
    clipboard.setData(transferable, null, clipboard.kGlobalClipboard);
  } catch {
    (Zotero as any).Utilities.Internal.copyTextToClipboard(text);
  }
}
