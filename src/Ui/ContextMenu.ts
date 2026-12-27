import { createXULElement } from "../globals";
import pkg from "../../package.json";
import Garbage from "../Core/Garbage";

type ItemType = {
  id: string;
  label: string;
  icon: string;
  command: () => void;
  /** The id of the entry it goes before; last when there is none */
  before?: string;
};

type ContextMenuType = {
  rootURI: string | null;
  init(config: { rootURI: string }): void;
  additem(id: string, label: string, icon: string, command: () => void, before?: string, only?: Window): void;
  /** In all the main windows, or in `only`. */
  additems(items: ItemType[], only?: Window): void;
  addToAllWindows(callback: (win: Window) => void, only?: Window): void;
};

const ContextMenu: ContextMenuType = {
  rootURI: null,
  init({ rootURI }: { rootURI: string }) {
    this.rootURI = rootURI;
  },

  additems(items: ItemType[], only?: Window) {
    for (const { id, label, icon, command, before } of items) {
      this.additem(id, label, icon, command, before, only);
    }
  },

  additem(id: string, label: string, icon: string, command: (o: any) => void, before = "", only?: Window) {
    this.addToAllWindows(function (w) {
      if (!w || !w.document) {
        return;
      }

      const document = w.document;
      const menuitem = createXULElement(document, "menuitem");
      menuitem.setAttribute("id", pkg.config.slug + "-contextmenu-item" + id);
      menuitem.setAttribute("label", label);
      menuitem.setAttribute("image", ContextMenu.rootURI + "/chrome/content/icons/" + icon);
      menuitem.className = "menuitem-iconic";
      menuitem.addEventListener("command", command);
      Garbage.collect(menuitem);

      const collectionMenu = document.getElementById("zotero-collectionmenu");
      if (collectionMenu) {
        collectionMenu.insertBefore(menuitem, document.getElementById(before));
      }
    }, only);
  },

  addToAllWindows(callback: (win: Window) => void, only?: Window) {
    const windows = only ? [only] : (Zotero?.getMainWindows() ?? []);
    for (const win of windows) {
      if (win?.ZoteroPane) {
        callback(win);
      }
    }
  },
};

export default ContextMenu;
