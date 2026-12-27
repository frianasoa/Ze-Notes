import Actions from "../../Core/Actions";
import Tesseract from "../../Core/Ocr/Tesseract";
import { FaT } from "react-icons/fa6";

const NoteImageMenu = {
  show(event: Event, context: any, item: Record<string, any>) {
    const lang = Tesseract.language();
    const language = Tesseract.langname(lang) || lang;

    context.MenuItems.main["ocrnoteimage"] = {
      label: "OCR note image",
      title: "language used: " + language,
      icon: FaT,
      onClick: Actions.ocrnote,
      data: {
        context: context,
        itemkey: item.itemkey,
        collectionid: context.collectionid,
        event: event,
        noteid: item.noteid,
        notetext: item.text,
        service: "Tesseract",
      },
    };
  },
};

export default NoteImageMenu;
