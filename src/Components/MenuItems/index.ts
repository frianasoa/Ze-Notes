import { FaEye } from "react-icons/fa6";
import Actions from "../../Core/Actions";
import MainMenu from "./MainMenu";
import HeaderMenu from "./HeaderMenu";
import Icons from "./Icons";
import MenuUtils from "./MenuUtils";

const MenuItems: any = {
  /** The menus of one table. Each table has its own: their entries are changed at every right-click. */
  create() {
    return {
      ...MenuItems,
      icons: Icons.data,
      hiddencolumns: [] as string[],
      hiddenrows: [] as string[],
      main: MenuUtils.copy(MainMenu.data),
      header: MenuUtils.copy(HeaderMenu.data),
      resetkeys: [...MainMenu.resetkeys],
    };
  },

  init(
    hiddencolumns: string[],
    hiddenrows: string[],
    initColumnWidths: () => void,
    collectionid: string,
    nameof: (column: string) => string,
  ) {
    this.resetmain();
    this.hiddencolumns = hiddencolumns;
    this.hiddenrows = hiddenrows;
    this.header.data = { callback: initColumnWidths };
    // Left out of the menu when there is nothing in them
    this.header.showcolumns.label = hiddencolumns.length > 0 ? "Show columns" : "";
    this.header.showrows.label = hiddenrows.length > 0 ? "Show rows" : "";
    this.header.showcolumns.submenu = this.hiddencolumns.reduce(
      (acc: any, h: string) => {
        acc[h] = {
          label: nameof(h),
          icon: FaEye,
          data: { column: h },
          onClick: Actions.showcolumn,
        };
        return acc;
      },
      {} as Record<string, zty.ContextMenuData>,
    );

    // Rows
    this.header.showrows.submenu = this.hiddenrows.reduce(
      (acc: any, h: any) => {
        acc[h.itemid] = {
          label: h.source,
          title: h.title,
          icon: FaEye,
          data: { itemid: h.itemid },
          onClick: Actions.showrow,
        };
        return acc;
      },
      {} as Record<string, zty.ContextMenuData>,
    );
  },

  resetmain() {
    MainMenu.reset(this.main, this.resetkeys);
  },
};

export default MenuItems;
