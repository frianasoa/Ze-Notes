import React, { useState, useRef, useEffect, useContext } from "react";
import { fromeditor, toeditor } from "../../Core/Comments";
import pkg from "../../../package.json";
import DialogContext from "./DialogContext";
import InfoMark from "./InfoMark";

const PARTS =
  "A comment can have several parts. Write the name of a part between two pairs of brackets, such as [[Summary]], " +
  "then its text below. In the table, each part has its name as a title.";

interface AnnotationCommentEditorProps {
  annotationid: number;
  html: string;
  /** Tells whether it was saved. */
  save: (value: string) => Promise<boolean>;
  /** Something to say beside the buttons. */
  notice?: string;
  /** Called when the editor is closed; not after a save, which loads the table again. */
  closed?: () => void;
}

const noteurl = "chrome://" + pkg.config.slug + "/content/xhtml/annotationeditor.xhtml";

/** How long the editor may take to load before the person is told. */
const PATIENCE = 10000;

/** Only "ready" can be saved: before, the page holds a text of its own, not the comment. */
type EditorState = "loading" | "ready" | "saving" | "failed";

const AnnotationCommentEditor: React.FC<AnnotationCommentEditorProps> = ({ html, save, notice, closed }) => {
  const iframeref = useRef<HTMLIFrameElement>(null);
  // Where the comment was put. Should the page load again, it has another one, without the comment.
  const filled = useRef<HTMLElement | null>(null);
  // What was put in the editor, or saved since, in the form it is saved in.
  const kept = useRef("");
  const [state, setState] = useState<EditorState>("loading");
  const dialog = useContext(DialogContext);

  const contentdiv = () => iframeref.current?.contentDocument?.getElementById("annotation-content") ?? null;

  /** What is in the editor now, in the form it is saved in; null when the comment is not there. */
  const typed = () => {
    const div = contentdiv();
    return div && div === filled.current ? fromeditor(div.innerHTML) : null;
  };

  /** Asks before what was typed is lost. An editor leaves empty lines at the end by itself: these are no change. */
  const mayclose = () => {
    const value = typed();
    if (value === null || value.trimEnd() === kept.current.trimEnd()) return true;
    return Zotero.getMainWindow().confirm("Close without saving what you typed?");
  };

  const fill = () => {
    const div = contentdiv();
    if (!div || div.ownerDocument.readyState !== "complete") return false;
    div.innerHTML = toeditor(html);
    div.contentEditable = "true";
    filled.current = div;
    kept.current = fromeditor(div.innerHTML);
    // The keys pressed in this page go on to the table's, where the dialog would hear Esc a second time. Esc can also be
    // for the choice of a Japanese word.
    div.ownerDocument.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (!e.isComposing) dialog?.close();
    });
    setState("ready");
    div.focus();
    return true;
  };

  useEffect(() => {
    const view = iframeref.current?.ownerDocument.defaultView;
    if (!view) return;
    const start = Date.now();
    // Looked at again and again: a page that cannot be loaded gives no event.
    const timer = view.setInterval(() => {
      try {
        if (fill()) view.clearInterval(timer);
        else if (Date.now() - start > PATIENCE) setState("failed");
      } catch (e) {
        view.clearInterval(timer);
        Zotero.logError(e as Error);
        setState("failed");
      }
    }, 50);
    return () => view.clearInterval(timer);
  }, []);

  useEffect(() => dialog?.guard(mayclose), [dialog]);

  useEffect(() => (closed ? () => closed() : undefined), [closed]);

  const handleSave = async () => {
    if (state !== "ready") return;
    const value = typed();
    if (value === null) {
      setState("failed");
      return;
    }
    setState("saving");
    try {
      if (await save(value)) kept.current = value;
    } finally {
      setState("ready");
    }
  };

  return (
    <div
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        gap: "1em",
      }}
    >
      <iframe style={{ flex: "1", border: "0" }} ref={iframeref} src={noteurl}></iframe>
      <div style={{ textAlign: "right" }}>
        <span style={{ float: "left" }}>
          Parts <InfoMark text={PARTS} />
        </span>
        {notice && <span style={{ marginRight: "1em" }}>{notice}</span>}
        {state === "failed" && (
          <span role="alert" style={{ marginRight: "1em" }}>
            The editor could not be loaded. The comment is as it was last saved. To change it, close this window and
            open it again.
          </span>
        )}
        <button disabled={state !== "ready"} onClick={handleSave}>
          Save
        </button>
        <button style={{ marginLeft: "8px" }} onClick={() => dialog?.close()}>
          Cancel
        </button>
      </div>
    </div>
  );
};

export default AnnotationCommentEditor;
