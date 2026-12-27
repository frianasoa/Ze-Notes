import React from "react";
import TextDialog from "../../Core/Actions/TextDialog";

interface TextToAddProps {
  text: zty.DialogText;
  /** The only one in the dialog: its title is the dialog's. */
  alone: boolean;
  /** While any text of the dialog is being saved. */
  saving: boolean;
  onAdd: (text: zty.DialogText) => void;
}

/** One text of the dialog, with its own "Add". */
const TextToAdd: React.FC<TextToAddProps> = ({ text, alone, saving, onAdd }) => {
  const added = text.state === "added";

  return (
    <div
      style={{ flex: alone ? "1" : "1 0 11em", display: "flex", flexDirection: "column", gap: alone ? "1em" : "0.3em" }}
    >
      {!alone && <b>{text.title}</b>}
      <div style={{ flex: "1" }}>
        {text.data.map((item, index) => (
          <textarea
            key={index}
            defaultValue={item}
            readOnly={saving || added}
            onInput={(e: React.FormEvent<HTMLTextAreaElement>) =>
              TextDialog.type(text, index, (e.target as HTMLTextAreaElement).value || "")
            }
            style={{
              width: "100%",
              height: "100%",
              fontSize: "1.5em",
              padding: "0.5em",
              border: "1px solid #ccc",
              resize: "none",
              boxSizing: "border-box",
            }}
          />
        ))}
      </div>
      <div style={{ textAlign: "right" }}>
        <button disabled={saving || added} onClick={() => onAdd(text)}>
          {added ? "Added" : "Add"}
        </button>
      </div>
    </div>
  );
};

export default TextToAdd;
