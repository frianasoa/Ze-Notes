import React from "react";
import DataExporter from "../Exporter/DataExporter";
import DropboxUploadDialog from "../../Components/Dialog/DropboxUploadDialog";
import DropboxDownloadDialog from "../../Components/Dialog/DropboxDownloadDialog";

const MAX_NAMES = 10;

const Cloud = {
  dropboxupload(item: zty.ContextMenuData, celldata: zty.CellData) {
    // The global `window` is that of the last table opened. This one may be closed before the upload ends.
    const tell = (text: string) => {
      const view = celldata.target?.ownerDocument?.defaultView;
      (view && !view.closed ? view : Zotero.getMainWindow()).alert(text);
    };
    try {
      // The dialog needs a collection
      DataExporter.collection(celldata.collectionid);
    } catch (e: any) {
      tell(String(e?.message || e));
      return;
    }
    const children = React.createElement(DropboxUploadDialog, {
      collectionid: celldata.collectionid,
      upload: (typed: string) => {
        const name = typed.trim();
        if (!name) {
          tell("Type the Zotero user name of the person you send it to, or their e-mail address.");
          return;
        }
        if (/[/\\]/.test(name)) {
          tell("This name cannot be used: it has a / or a \\.");
          return;
        }
        DataExporter.exportall(celldata.collectionid, name)
          .then((missing) => {
            item?.data?.callback({ isOpen: false });
            if (missing.length === 0) return tell(`Uploaded. ${name} can now download it from Dropbox, in Ze Notes.`);
            const names = missing.slice(0, MAX_NAMES).map((name) => `- ${name}`);
            if (missing.length > MAX_NAMES) names.push(`and ${missing.length - MAX_NAMES} more`);
            tell(
              "The collection was uploaded without these files, which are not on this computer or could not be copied:" +
                `\n\n${names.join("\n")}`,
            );
          })
          .catch((e: any) => {
            Zotero.log("Actions.dropboxupload: " + e);
            tell("Dropbox upload failed: " + e);
          });
      },
    });

    item?.data?.callback({
      title: "Upload to Dropbox",
      children: children,
      isOpen: true,
    });
  },

  dropboxdownload(item: zty.ContextMenuData, celldata: zty.CellData) {
    const children = React.createElement(DropboxDownloadDialog, {
      collectionid: celldata.collectionid,
      download: (email: string) => {
        window.alert(email);
      },
    });

    item?.data?.callback({
      title: "Download from Dropbox",
      children: children,
      isOpen: true,
    });
  },
};

export default Cloud;
