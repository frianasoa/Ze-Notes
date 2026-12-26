/**
 * The PDFs another one replaced when duplicates were merged.
 *
 * Zotero's "Merge Items" moves the highlights of the PDF it does not keep to the one it keeps, puts
 * the first in the trash, and notes on the second which it replaced (`dc:replaces`), those of
 * earlier merges included. Reading passes are kept by their PDF's key, so this is how the passes of
 * a PDF merged away are found again (`store.ts`).
 */

/** Keys of the PDFs merged into this one, in the same library and no longer in use. */
export function replacedKeys(libraryID: number, attachmentKey: string): string[] {
  try {
    const item: any = Zotero.Items.getByLibraryAndKey(libraryID, attachmentKey);
    if (!item) return [];
    const uris: string[] = item.getRelationsByPredicate((Zotero as any).Relations.replacedItemPredicate);
    const keys = uris.flatMap((uri) => {
      const at = (Zotero as any).URI.getURIItemLibraryKey(uri);
      return at && at.libraryID === libraryID && at.key !== attachmentKey ? [String(at.key)] : [];
    });
    // One put back from the trash is a PDF of its own again, and keeps the passes it still has.
    return keys.filter((key) => {
      const replaced: any = Zotero.Items.getByLibraryAndKey(libraryID, key);
      return !replaced || replaced.deleted;
    });
  } catch {
    // Without Zotero's note of the merge, the PDF's own passes are still shown.
    return [];
  }
}
