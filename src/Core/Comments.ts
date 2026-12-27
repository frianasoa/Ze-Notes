/**
 * The comment of a highlight: its form in the editor and in Zotero, and how a change to it is saved.
 */
import Utils from "./Utils";

/** A comment as the editor's page shows it. */
export function toeditor(comment: string): string {
  return Utils.sanitizeannotation(comment).split("\n").join("<br/>");
}

/** A comment as it is saved, from the HTML of the editor's page. */
export function fromeditor(html: string): string {
  return Utils.sanitizeannotation(html)
    .split(' xmlns="http://www.w3.org/1999/xhtml"')
    .join("")
    .split("<br />")
    .join("\n")
    .split("</div><div>")
    .join("\n")
    .replace(/<[^>]+><\/[^>]+>/g, "\n")
    .replace(/<\/div><div>/g, "\n")
    .split("<div>")
    .join("")
    .split("</div>")
    .join("\n")
    .split("<p>")
    .join("")
    .split("</p>")
    .join("\n");
}

/** A comment with an AI answer after it, in the form the editor saves. The comment itself stays as it is. */
export function withanswer(comment: string, answer: string): string {
  const added = fromeditor(toeditor("<br/><br/>" + answer));
  return comment ? comment + added : added.trimStart();
}

/** What was typed, with what was added to the comment since the editor was opened on `opened`. */
export function withadded(typed: string, opened: string, comment: string): string {
  const added = comment.startsWith(opened) ? comment.slice(opened.length).trimStart() : "";
  return added ? [typed.trimEnd(), added].filter(Boolean).join("\n\n") : typed;
}

const indatabase = async (annotationid: number): Promise<string> =>
  String((await Zotero.DB.valueQueryAsync("SELECT comment FROM itemAnnotations WHERE itemID=?", [annotationid])) || "");

let last: Promise<unknown> = Promise.resolve();

/**
 * Saves a highlight's comment, made by `change` from what it is at that moment, and gives it as saved; or fails, and the
 * comment is as before. One at a time: when a save fails, Zotero drops the other changes waiting on the same highlight.
 */
export function changecomment(annotationid: number, change: (comment: string) => string): Promise<string> {
  const done = last.then(async () => {
    const annotation: any = Zotero.Items.get(annotationid);
    if (!annotation) throw new Error("The highlight is no longer in Zotero.");
    const before = annotation.annotationComment;
    annotation.annotationComment = change(before || "");
    const changed = annotation.annotationComment || "";
    try {
      await annotation.saveTx({ skipSelect: true });
      if ((await indatabase(annotationid)) !== changed) {
        // Zotero can forget that a comment has changed, when the highlight is loaded again meanwhile: it then saves
        // nothing, and says nothing. A text it holds already is no change either, so another one is set first.
        annotation.annotationComment = changed + ".";
        annotation.annotationComment = changed;
        await annotation.saveTx({ skipSelect: true });
        if ((await indatabase(annotationid)) !== changed) throw new Error("Zotero did not store the comment.");
      }
    } catch (e) {
      // Zotero puts the comment back itself when its save fails, but not in all cases. To load it again does not.
      if ((annotation.annotationComment || "") === changed) annotation.annotationComment = before;
      throw e;
    }
    return changed;
  });
  last = done.catch(() => {});
  return done;
}
