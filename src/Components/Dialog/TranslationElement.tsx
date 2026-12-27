import React from "react";
import TextToAdd from "./TextToAdd";

interface TranslationElementProps {
  texts: zty.DialogText[];
  onAdd: (text: zty.DialogText) => void;
}

/** The texts read or translated that wait to be added, each with its own place to go. */
const TranslationElement: React.FC<TranslationElementProps> = ({ texts, onAdd }) => (
  <div
    style={{
      height: "100%",
      display: "flex",
      flexDirection: "column",
      gap: "1em",
    }}
  >
    {texts.map((text) => (
      <TextToAdd
        key={text.id}
        text={text}
        alone={texts.length === 1}
        saving={texts.some(({ state }) => state === "saving")}
        onAdd={onAdd}
      />
    ))}
  </div>
);

export default TranslationElement;
