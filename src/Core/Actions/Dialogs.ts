import React from "react";
import TablePrefs from "../TablePrefs";
import Exporter from "../Exporter";
import SettingsPage, { MY_AIS } from "../SettingsPage";
import Windows from "../Windows";
import TableSettings from "./TableSettings";
import DataSettings from "./DataSettings";
import Visibility from "./Visibility";
import TableSortContents from "../../Components/Dialog/TableSortContents";
import ColumnSortContents from "../../Components/Dialog/ColumnSortContents";
import ExportSettingDialog from "../../Components/Dialog/ExportSettingDialog";
import DataSettingDialog from "../../Components/Dialog/DataSettingDialog";
import Reload from "./Reload";

import { emitter } from "../../Components/EventEmitter";

/** The table is loaded again once they are closed: it shows what was changed there. */
function opensettings(section = "") {
  const win = SettingsPage.open(section);
  if (win) Windows.whenclosed(win, () => Reload.reload());
}

const Dialogs = {
  async opensettings(item: zty.ContextMenuData, celldata: zty.CellData) {
    opensettings();
  },

  /** Where an AI is added. */
  openaisettings() {
    opensettings(MY_AIS);
  },

  opentextfinder(item: zty.ContextMenuData, celldata: zty.CellData) {
    // The page the menu was opened on: the same table can be open in two tabs.
    const page = celldata.target?.ownerDocument;
    setTimeout(() => {
      emitter.emit("toggleFinder", true, page);
    }, 10);
  },

  filterdata(item: zty.ContextMenuData, celldata: zty.CellData) {
    TablePrefs.set(celldata.collectionid, "data-filter", item.data.filter).then((k: any) => {
      Reload.reload();
    });
  },

  async showtablesortdialog(item: zty.ContextMenuData, celldata: zty.CellData) {
    const close = () => {
      item?.data?.callback({
        title: "",
        isOpen: false,
      });
    };

    const buttons = [
      {
        action: () => {
          close();
        },
        label: "Close",
      },
    ];

    const children = React.createElement(TableSortContents, { item: item, celldata: celldata, buttons: buttons });

    item?.data?.callback({
      title: "Sort",
      children: children,
      isOpen: true,
    });
  },

  async showcolumnsortdialog(item: zty.ContextMenuData, celldata: zty.CellData) {
    const close = () => {
      item?.data?.callback({
        title: "",
        isOpen: false,
      });
    };

    const allcolumns = item?.data?.headers ?? [];
    const buttons = [
      {
        action: async () => {
          return Visibility.hideallcolumns(celldata.collectionid, allcolumns);
        },
        label: "Hide all",
        apart: true,
      },
      {
        action: async () => {
          return Visibility.showallcolumns(celldata.collectionid);
        },
        label: "Show all",
      },
      {
        action: async () => {
          return Visibility.defaultcolumns(celldata.collectionid);
        },
        label: "Default columns",
      },
      {
        action: async () => {
          close();
        },
        label: "Close",
      },
    ];

    const children = React.createElement(ColumnSortContents, { item: item, celldata: celldata, buttons: buttons });

    item?.data?.callback({
      // Opened by itself the first time, it says what to do.
      title: !item.label || item.label.endsWith("...") ? "Columns" : item.label,
      children: children,
      isOpen: true,
    });
  },

  async showaidatasettings(item: zty.ContextMenuData, celldata: zty.CellData) {
    const datasettings = DataSettings.generate(item);

    const close = () => {
      item?.data?.callback({
        title: "",
        isOpen: false,
      });
    };

    const handleUpdate = (data: any) => {
      const buttons = [
        {
          action: () => {
            close();
          },
          label: "Close",
        },
      ];

      item?.data?.callback({
        title: "AI data settings",
        children: children,
        isOpen: true,
        buttons: buttons,
      });
    };

    const children = React.createElement(DataSettingDialog, {
      datasettings: datasettings,
      onUpdate: handleUpdate,
      collectionid: celldata.collectionid,
    });

    item?.data?.callback({
      title: "AI data settings",
      children: children,
      isOpen: true,
    });
  },

  async exportas(item: zty.ContextMenuData, celldata: zty.CellData) {
    const datasettings = DataSettings.generate(item);

    const tablesettings = TableSettings.generate(item);

    const close = () => {
      item?.data?.callback({
        title: "",
        isOpen: false,
      });
    };

    const save = async (settings: any) => {
      let filename;
      try {
        filename = await Exporter.start(item.data.table, item.data.table.dataset.collectionname, settings);
      } catch (e: any) {
        Zotero.logError(e);
        Zotero.getMainWindow().alert(`The table could not be exported.\n\n${e?.message || e}`);
      }
      if (filename) {
        try {
          Zotero.launchFile(filename);
        } catch (e) {
          Zotero.logError(e as Error);
          Zotero.getMainWindow().alert(`The file is saved, but it could not be opened.\n\n${filename}`);
        }
      }
    };

    const handleUpdate = (data: any) => {
      const buttons = [
        {
          action: () => {
            save(data);
            close();
          },
          label: "Export",
          primary: true,
        },
        {
          action: () => {
            close();
          },
          label: "Close",
        },
      ];

      item?.data?.callback({
        title: "Export",
        children: children,
        isOpen: true,
        buttons: buttons,
      });
    };

    const children = React.createElement(ExportSettingDialog, {
      datasettings: datasettings,
      tablesettings: tablesettings as Record<string, any>,
      onUpdate: handleUpdate,
      collectionid: celldata.collectionid,
    });

    item?.data?.callback({
      title: "Export",
      children: children,
      isOpen: true,
    });
  },
};

export default Dialogs;
