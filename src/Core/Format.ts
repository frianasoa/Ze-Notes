import he from "he";
import Utils from "./Utils";
import ZPrefs from "./ZPrefs";

const Format = {
  /** The column of the notes and highlights without a tag. */
  untaggedlabel(): string {
    return String(ZPrefs.get("untagged-column-label", "") || "Untagged");
  },

  zpaths(item: _ZoteroTypes.Items): string {
    if (item.isAttachment()) {
      return "";
    }

    return item.getAttachments().map((id: number) => {
      const attachment = Zotero.Items.get(id);
      const library: any = Zotero.Libraries.get(item.libraryID);
      if (library.isGroup) {
        return {
          type: "file",
          value: "zotero://open-pdf/groups/" + library.groupID + "/items/" + attachment.key,
          key: attachment.key,
          filetype: attachment.attachmentContentType,
          id: attachment.id,
        };
      } else {
        return {
          type: "file",
          value: "zotero://open-pdf/library/items/" + attachment.key,
          key: attachment.key,
          filetype: attachment.attachmentContentType,
          id: attachment.id,
        };
      }
    });
  },

  /** The year, or what was typed when there is none in it, such as "in press". */
  date(item: _ZoteroTypes.Items): string {
    const date =
      item.getField("date", true) ||
      item.getField("issueDate", true) ||
      item.getField("dateEnacted", true) ||
      item.getField("dateDecided", true) ||
      "n.d ";
    // Zotero puts its own form first: "0000-00-00 in press"
    if (date.startsWith("0000")) return date.substring(11).trim() || "n.d";
    return date.substring(0, 4).trim();
  },

  author(item: _ZoteroTypes.Items): string {
    return Zotero.Items.getFirstCreatorFromData(item.itemTypeID, item.getCreators())
      .split("\u2068")
      .join("")
      .split("\u2069")
      .join("");
  },

  source(item: _ZoteroTypes.Items, page: string = "", inline: boolean = true): string {
    let s = this.author(item);
    if (inline) {
      if (page) {
        s += " (" + this.date(item) + ", p. " + page + ")";
      } else {
        s += " (" + this.date(item) + ")";
      }
    } else {
      if (page) {
        s += " " + this.date(item) + ", p. " + page + "";
      } else {
        s += " " + this.date(item) + "";
      }
      s = "(" + s + ")";
    }
    return Utils.toxhtml(s);
  },

  async addnotes(data: any, note: any, tags: any, item: _ZoteroTypes.Items, attachmentid: string = "") {
    for (const tag of tags) {
      if (!Object.keys(data).includes(tag.tag)) {
        data[tag.tag] = [];
      }

      if (note.isAnnotation()) {
        const image = this.image(note);
        data[tag.tag].push({
          type: "annotation",
          id: note.id,
          libraryid: item.libraryID,
          text: Format.clean(note.annotationText),
          comment: Format.clean(note.annotationComment),
          attachmentid: attachmentid,
          annotationkey: note.key,
          annotationid: note.id,
          pagelabel: note.annotationPageLabel,
          color: note.annotationColor,
          position: note.annotationPosition,
          source: Format.source(item, note.annotationPageLabel, false),
          image: image,
        });
      } else if (note.isNote()) {
        data[tag.tag].push({
          type: "note",
          noteid: note.id,
          itemid: item.id,
          itemkey: item.key,
          text: Utils.toxhtml(note.getNote()),
          libraryid: item.libraryID,
        });
      } else {
        data[tag.tag].push({ type: "empty" });
      }
    }
    return data;
  },

  image(item: any) {
    const filename = Zotero.Annotations.getCacheImagePath(item);
    return filename;
  },

  clean(txt: string): string {
    if (!txt) {
      return "";
    }
    txt = he.decode(txt);
    txt = txt.replace("<<", "[[").replace(">>", "]]");
    txt = Utils.toxhtml(txt);
    return txt;
  },

  async tagged(item: _ZoteroTypes.Items) {
    const untaggedlabel = Format.untaggedlabel();

    // Without a prototype: a tag can be called "__proto__"
    let data = Object.create(null);

    // do not include item tags
    // data = await this.addnotes(data, item, item.getTags());

    if (!item.isNote()) {
      const noteids = item.getNotes(false);
      for (const noteid of noteids) {
        const note = Zotero.Items.get(noteid);
        // Erased while the table was being read
        if (!note) continue;
        const tags = note.getTags();
        if (tags && tags.length > 0) {
          data = await this.addnotes(data, note, tags, item);
        } else {
          data = await this.addnotes(data, note, [{ tag: untaggedlabel }], item);
        }
      }
    } else {
      const note = Zotero.Items.get(item.id);
      const tags = note.getTags();
      if (tags && tags.length > 0) {
        data = await this.addnotes(data, note, tags, item);
      } else {
        data = await this.addnotes(data, note, [{ tag: untaggedlabel }], item);
      }
    }

    // From attachments
    if (!item.isAttachment()) {
      const attachmentids = item.getAttachments(false);
      for (const attachmentid of attachmentids) {
        const attachment = Zotero.Items.get(attachmentid);
        if (attachment && attachment.isFileAttachment()) {
          const annotations = attachment.getAnnotations(false);
          for (const annotation of annotations) {
            const tags = annotation.getTags();
            if (tags && tags.length > 0) {
              data = await this.addnotes(data, annotation, tags, item, attachmentid);
            } else {
              data = await this.addnotes(data, annotation, [{ tag: untaggedlabel }], item, attachmentid);
            }
          }
        }
      }
    }
    return data;
  },
};

export default Format;
