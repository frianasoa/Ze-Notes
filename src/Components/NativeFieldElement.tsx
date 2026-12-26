import React from "react";
import Utils from "../Core/Utils";

type NativeFieldElementProps = {
  item: Record<string, any>;
};

const NativeFieldElement: React.FC<NativeFieldElementProps> = ({ item }) => {
  return (
    <div
      className="no-export-wrapper zcontent"
      data-legend="Field value"
      dangerouslySetInnerHTML={{ __html: Utils.sanitizefield(String(item.text ?? "")) }}
    />
  );
};

export default NativeFieldElement;
