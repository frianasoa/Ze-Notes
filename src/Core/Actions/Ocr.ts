import Tesseract, { MISSING } from "../Ocr/Tesseract";
import TextDialog from "./TextDialog";
import { whyfailed } from "./AiPrompt";
import { showwaiting } from "./waiting";

const WAIT = "Reading the text in the picture, please wait...";

/** Says why no text was read. */
function tellfailed(e: any) {
  const why = String(e?.message || e);
  Zotero.getMainWindow().alert(why === MISSING ? why : "The text in the picture could not be read.\n\n" + why);
}

/** Says why the text was not corrected. Called once the dialog is open, so that the text is there in any case. */
async function tellnotcorrected(failure: zty.OcrResult["notcorrected"]) {
  if (!failure) return;
  try {
    const why = await whyfailed(failure.provider, failure.error);
    Zotero.getMainWindow().alert("The text was read, but not corrected.\n\n" + why);
  } catch (e) {
    Zotero.logError(e as Error);
  }
}

const Ocr = {
  async ocrnote(item: zty.ContextMenuData, celldata: zty.CellData) {
    const img = (item.data.event.currentTarget || item.data.event.target) as HTMLElement;
    const imagekey = img.dataset.attachmentKey || "";
    const attachmentid = Zotero.Items.getIDFromLibraryAndKey(Number(celldata.libraryid), imagekey);

    let attachment = null;
    if (!attachmentid) {
      return;
    }
    attachment = Zotero.Items.get(attachmentid);
    const image = attachment?.getFilePath();
    const note = attachment.parentItem;
    if (!note || !image) {
      return;
    }
    const loaded = showwaiting(item.data.context, WAIT);
    Tesseract.run(image)
      .then(({ text: ocrtext, notcorrected }) => {
        loaded();
        const title = "OCR dialog [" + item.data.service + "]";
        TextDialog.open(celldata.collectionid, title, [ocrtext], async (text) => {
          await TextDialog.changenote(note.id, (doc) => {
            // Locate the image element by its data-attachment-key.
            const targetImage = doc.querySelector(`img[data-attachment-key="${imagekey}"]`);

            // Create a document fragment containing the OCR text exactly as desired.
            const ocrFragment = doc.createDocumentFragment();
            ocrFragment.appendChild(doc.createElement("br"));
            const boldEl = doc.createElement("b");
            boldEl.textContent = "[OCR]";
            ocrFragment.appendChild(boldEl);
            ocrFragment.appendChild(doc.createElement("br"));
            ocrFragment.appendChild(doc.createTextNode(text));
            ocrFragment.appendChild(doc.createElement("br"));

            if (targetImage) {
              // Insert the OCR content immediately before the image element.
              if (targetImage.parentNode) {
                targetImage.parentNode.insertBefore(ocrFragment, targetImage.nextSibling);
              }
            } else {
              // If the image wasn't found, just append the OCR content to the body.
              doc.body.appendChild(ocrFragment);
            }
          });
        });
        void tellnotcorrected(notcorrected);
      })
      .catch((e) => {
        loaded();
        tellfailed(e);
      });
  },

  ocrannotation(item: zty.ContextMenuData, celldata: zty.CellData) {
    const loaded = showwaiting(item.data.context, WAIT);
    Tesseract.run(item.data.annotationimage)
      .then(({ text: ocrtext, notcorrected }) => {
        loaded();
        const title = "OCR dialog [" + item.data.service + "]";
        TextDialog.open(celldata.collectionid, title, [ocrtext], (text) =>
          TextDialog.addtoannotation(item.data.annotationid, "OCR", text),
        );
        void tellnotcorrected(notcorrected);
      })
      .catch((e) => {
        loaded();
        tellfailed(e);
      });
  },
};

export default Ocr;
