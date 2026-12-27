import React, { useEffect, useRef, useState } from "react";
import TextDialog from "../../Core/Actions/TextDialog";
import { onpagegone } from "../pagegone";
import Dialog from "./Dialog";
import TranslationElement from "./TranslationElement";

interface WaitingTextsProps {
  collectionid: string;
}

/** The dialog of a table's texts, read or translated. They wait in the engine: here they are only shown. */
const WaitingTexts: React.FC<WaitingTextsProps> = ({ collectionid }) => {
  const mark = useRef<HTMLSpanElement>(null);
  const [texts, setTexts] = useState<zty.DialogText[]>([]);

  // Only a person closes it: the page being loaded again does not come here.
  const close = () => TextDialog.dismiss(collectionid);

  useEffect(() => {
    const page = mark.current?.ownerDocument;
    const view = page?.defaultView;
    if (!page || !view) return;
    const forget = TextDialog.watch(collectionid, page, setTexts);
    const stop = onpagegone(view, forget);
    return () => {
      stop();
      forget();
    };
  }, [collectionid]);

  return (
    <>
      <span ref={mark} hidden />
      <Dialog title={texts[0]?.title ?? ""} isOpen={texts.length > 0} onClose={close} buttons={[]}>
        <TranslationElement texts={texts} onAdd={(text) => TextDialog.add(collectionid, text)} />
      </Dialog>
    </>
  );
};

export default WaitingTexts;
