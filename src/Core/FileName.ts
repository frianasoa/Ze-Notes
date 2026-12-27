/** What an exported page cannot hold: controls, and halves of a sign of two parts. */
const NOT_SHOWN = /[\p{Cc}\p{Cs}\uFFFE\uFFFF]/gu;

const clean = (name: unknown): string => String(name || "").replace(NOT_SHOWN, "");
const titleOf = (attachment: any): string => clean(attachment?.getField?.("title"));
/** A link to a page has no file: its title says what it is. */
const nameOf = (attachment: any): string => clean(attachment?.attachmentFilename) || titleOf(attachment);

/** The name of an attachment, read when it is shown: the rows have its key only, as they are read by others too. */
const FileName = {
  /** With its title, or its key, when another file of the paper has the same name. The key when there is no name. */
  of({ id, key = "" }: zty.ItemData): string {
    try {
      const attachment: any = Zotero.Items.get(id);
      const name = nameOf(attachment);
      if (!name) return key;
      const ids: number[] = attachment.parentItem?.getAttachments() ?? [];
      const others: any[] = ids.filter((other) => other !== attachment.id).map((other) => Zotero.Items.get(other));
      const same = others.filter((other) => nameOf(other) === name);
      if (same.length === 0) return name;
      const title = titleOf(attachment);
      const istold = title && title !== name && !same.some((other) => titleOf(other) === title);
      return `${name} (${istold ? title : key})`;
    } catch {
      // Not loaded, or no longer there
      return key;
    }
  },

  /** For a menu: its beginning and its end, where names differ. */
  short(name: string, longest = 60): string {
    const signs = [...name];
    if (signs.length <= longest) return name;
    const end = Math.floor(longest / 2);
    return `${signs.slice(0, longest - end - 1).join("")}…${signs.slice(-end).join("")}`;
  },
};

export default FileName;
