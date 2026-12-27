import Actions from "../../Core/Actions";
import { FaListCheck } from "react-icons/fa6";

const MenuUtils = {
  /** A menu's lists of entries, to be changed apart: the actions and the icons are the same ones. */
  copy(data: any): any {
    if (Array.isArray(data)) return data.map(MenuUtils.copy);
    if (!data || Object.getPrototypeOf(data) !== Object.prototype || data.$$typeof) return data;
    return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, MenuUtils.copy(value)]));
  },

  aidata(context: any, target: any) {
    context.MenuItems.main["aidatasettings"] = {
      label: "AI data settings",
      onClick: Actions.showaidatasettings,
      icon: FaListCheck,
      data: {
        callback: (value: any) => {
          context.setCommonDialogState?.(value);
        },
        table: target?.closest(".main-table"),
      },
    };

    context.MenuItems.main["sepai"] = {
      label: "---",
    };
  },

  insertitems(menu: any, resetkeys: any, event: React.MouseEvent<HTMLElement, MouseEvent>, params: any[]) {
    const target = event.currentTarget || event.target;
    for (const param of params) {
      MenuUtils.insert(menu, resetkeys, target, param);
    }
  },

  insert(menu: any, resetkeys: any, target: any, param: any) {
    const keys = param.keys.split("/");
    let currentLevel = menu;
    for (const key of keys) {
      if (!currentLevel[key]) {
        currentLevel[key] = {};
      }
      currentLevel = currentLevel[key];
    }

    if (param.init != "true") {
      currentLevel.label = param.label;
      currentLevel.icon = param.icon;
      currentLevel.onClick = param.onClick;
      currentLevel.data = param.data;
      currentLevel.title = param.data?.title;
      resetkeys.push(param.keys);
    }
  },

  resetitems(menu: any, resetkeys: any, event: React.MouseEvent<HTMLElement, MouseEvent>, params: any[]) {
    const target = event.currentTarget || event.target;
    for (const param of params) {
      MenuUtils.reset(menu, resetkeys, target, param);
    }
  },

  reset(menu: any, resetkeys: any, target: any, param: any) {
    MenuUtils.insert(menu, resetkeys, target, {
      label: "",
      key: param.key,
      keys: param.keys,
    });
  },
};

export default MenuUtils;
