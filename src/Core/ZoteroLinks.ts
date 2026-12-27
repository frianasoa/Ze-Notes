/**
 * The links of a note that lead into Zotero (`zotero://`), such as the sources of an answer saved as a note. The
 * setting "Links in notes" says whether a click shows their highlight or note in the table, or opens it in Zotero.
 */
import ZPrefs from "./ZPrefs";

/** Where the address of a link is while it is written on the page. */
const CARRIED = "data-zotero";

const ZoteroLinks = {
  intable: (): boolean => ZPrefs.get("note-links") !== "zotero",

  /** A note's text for the table: its window removes the addresses of Zotero from a text it shows. */
  carry: (html: string): string => html.replace(/(<a\b[^>]*?\s)href="(zotero:\/\/[^"]*)"/g, `$1${CARRIED}="$2"`),

  /** Gives them back, once the text is on the page. */
  restore(element: Element | null): void {
    for (const link of Array.from(element?.querySelectorAll(`a[${CARRIED}]`) ?? []) as Element[]) {
      link.setAttribute("href", link.getAttribute(CARRIED) ?? "");
      link.removeAttribute(CARRIED);
    }
  },

  /** The highlight, note, file or paper a link leads to: null when it is gone, undefined for another kind of link. */
  itemof(url: string): any {
    const [, group, key, annotation] =
      /^zotero:\/\/(?:select|open-pdf|open)\/(?:library|groups\/(\d+))\/items\/(\w+)(?:\?(?:.*&)?annotation=(\w+))?/.exec(
        url,
      ) ?? [];
    if (!key) return undefined;
    const { userLibraryID } = Zotero.Libraries as any;
    const libraryID = group ? (Zotero.Groups as any).getLibraryIDFromGroupID(Number(group)) : userLibraryID;
    const item: any = libraryID && Zotero.Items.getByLibraryAndKey(libraryID, annotation ?? key);
    return item && !item.deleted ? item : null;
  },
};

export default ZoteroLinks;
