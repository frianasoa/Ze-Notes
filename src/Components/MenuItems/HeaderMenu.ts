import Actions from "../../Core/Actions";
import Shortcut from "../../Core/Shortcut";
import Icons from "./Icons";
import {
  FaArrowsRotate,
  FaEye,
  FaEyeSlash,
  FaVectorSquare,
  FaBan,
  FaHashtag,
  FaTableCells,
  FaFilter,
  FaMagnifyingGlass,
} from "react-icons/fa6";

const Header = {
  data: {
    datafilter: {
      label: "Filter data",
      state: "active",
      icon: FaFilter,
      submenu: {
        dataall: {
          label: "Show all",
          icon: FaTableCells,
          data: { filter: "all" },
          onClick: Actions.filterdata,
        },
        datawithtags: {
          label: "With notes or highlights",
          icon: FaHashtag,
          data: { filter: "withtags" },
          onClick: Actions.filterdata,
        },
        datawithouttags: {
          icon: FaBan,
          label: "Without notes or highlights",
          data: { filter: "withouttags" },
          onClick: Actions.filterdata,
        },
      },
    },
    namespaces: {},
    subcollections: {},
    showcolumns: {
      label: "Show columns",
      state: "active",
      icon: FaEye,
      submenu: {} as Record<string, zty.ContextMenuData>,
    },
    showrows: {
      label: "Show rows",
      state: "active",
      icon: FaEye,
      submenu: {} as Record<string, zty.ContextMenuData>,
    },
    hidecolumns: {
      label: "Hide column",
      iconColor: "red",
      state: "active",
      icon: FaEyeSlash,
      onClick: Actions.hidecolumn,
    },

    sep0: { label: "---" },

    tablesort: {},

    columnsort: {},

    duplicates: {},
    askai: {},

    sep1: { label: "---" },

    resetdefaultwidths: {
      label: "Reset default widths",
      iconColor: "red",
      state: "active",
      icon: FaVectorSquare,
      data: {},
      onClick: Actions.resetwidths,
    },
    sep: { label: "---" },
    exportas: {},
    dropboxupload: {},
    dropboxdownload: {},
    sep2: { label: "---" },
    findinpage: {
      label: `Find in page [${Shortcut.key().toUpperCase()}+F]`,
      icon: FaMagnifyingGlass,
      onClick: Actions.opentextfinder,
    },
    reloadpage: { label: "Reload page", icon: FaArrowsRotate, onClick: Actions.reload },
    settings: { label: "Open settings", icon: Icons.data["settings"], onClick: Actions.opensettings },
  },
};

export default Header;
