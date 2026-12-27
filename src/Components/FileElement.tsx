import React from "react";
import FileName from "../Core/FileName";

type FileElementProps = {
  item: Record<string, any>;
};

const FileElement: React.FC<FileElementProps> = ({ item }) => {
  return (
    <fieldset>
      <legend>Attachments</legend>
      <div data-type="file" className="zcontent" data-legend="Attachment">
        <a href={item.value}>{FileName.of(item)}</a>
      </div>
    </fieldset>
  );
};

export default FileElement;
