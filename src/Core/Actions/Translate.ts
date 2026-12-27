import ZPrefs from "../ZPrefs";
import Google from "../Translation/Google";
import DeepL from "../Translation/DeepL";
import AiNotes from "../Ai/AiNotes";
import { messageOf } from "../Ai/errors";
import AiPrompt from "./AiPrompt";
import NoteActions from "./NoteActions";
import TextDialog from "./TextDialog";
import { showwaiting } from "./waiting";

const WAIT = "Loading translation, please wait...";

/** A translation as it goes into a note: `x<y` is no tag there. */
const ashtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").split("\n").join("<br/>");

const tell = (message: string): void => Zotero.getMainWindow().alert(message);

/** Tells that a service gave no translation, and why, without its key. */
async function tellfailed(service: string, e: unknown) {
  const [name, key] =
    service == "DeepL" ? ["DeepL", "deepl-api-key"] : ["Google Translate", "google-translate-api-key"];
  tell(messageOf(name, e, (await ZPrefs.getb(key)).trim()));
}

const Translate = {
  async translate(item: zty.ContextMenuData, celldata: zty.CellData, event: any) {
    if (!item.data) {
      return;
    }

    // Translation targets a narrower set of elements than the AI prompts.
    const target = AiPrompt.resolvetarget(item.data.target, celldata, {
      notepart: (c) => c.target,
      note: (c) => c.target.closest(".note"),
      quote: null,
      row: null,
      column: null,
      table: null,
    });

    if (target) {
      const context = item.data.context;
      if (!context) {
        return;
      }
      if (!target.innerText?.trim()) {
        return tell("There is no text to translate.");
      }
      const annotationid = celldata.target.dataset.annotationid;
      const noteid = item.data.noteid;

      const loaded = showwaiting(context, WAIT);
      let machine = Google;
      if (item.data.service == "DeepL") {
        machine = DeepL;
      }

      const lang = ZPrefs.get("translation-language", "en") as string;
      machine
        .translate(target.innerText, lang || "en")
        .then((data: any) => {
          loaded();
          const title = "Translation dialog [" + item.data.service + "]";
          TextDialog.open(celldata.collectionid, title, data, async (text) => {
            if (noteid) {
              await TextDialog.addtonote(noteid, "Translation: " + item.data.target, ashtml(text));
            } else if (annotationid) {
              await TextDialog.addtoannotation(annotationid, "Translation: " + item.data.target, text);
            } else {
              const contents = "[[Translation: " + item.data.target + "]]<br/>" + ashtml(text);
              const note = await AiNotes.cellnote(celldata, contents);
              return () => NoteActions.editnote({ data: { noteid: note.id } }, celldata);
            }
          });
        })
        .catch((e) => {
          loaded();
          return tellfailed(item.data.service, e);
        });
    }
  },

  translateannotation(item: zty.ContextMenuData, celldata: zty.CellData) {
    let machine = Google;
    if (item.data.service == "DeepL") {
      machine = DeepL;
    }

    const lang = ZPrefs.get("translation-language", "en") as string;
    const loaded = showwaiting(item.data.context, WAIT);
    machine
      .translate(item.data.annotationtext, lang || "en")
      .then((data: any) => {
        loaded();
        const title = "Translation dialog [" + item.data.service + "]";
        TextDialog.open(celldata.collectionid, title, data, (text) =>
          TextDialog.addtoannotation(item.data.annotationid, "Translation", text),
        );
      })
      .catch((e) => {
        loaded();
        return tellfailed(item.data.service, e);
      });
  },
};

export default Translate;
