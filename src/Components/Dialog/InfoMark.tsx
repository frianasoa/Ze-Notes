import React from "react";

type InfoMarkProps = {
  text: string;
};

/** An (i) with its explanation. As `ChatInfo`, without its style sheet: the dialogs of the actions have none. */
const InfoMark: React.FC<InfoMarkProps> = ({ text }) => (
  <span role="img" aria-label={text} title={text} style={{ opacity: 0.6, cursor: "help" }}>
    {"\u24d8"}
  </span>
);

export default InfoMark;
