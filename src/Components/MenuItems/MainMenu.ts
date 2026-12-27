import Actions from "../../Core/Actions";
import Icons from "./Icons";
import { FaArrowsRotate, FaEyeSlash, FaRegSquare, FaTableColumns, FaTableList, FaTableCells } from "react-icons/fa6";

const Main: any = {
  data: {
    showentry: { label: "Show entry", icon: Icons.data["journal-article"], onClick: Actions.showitem },
    showannotation: {},
    editannotationcomment: {},
    ocrannotationimage: {},
    showattachedfile: {},
    sep1: { label: "---" },
    editnote: {},
    ocrnoteimage: {},
    createnote: {},
    deletenote: {},
    sepnote: { label: "---" },

    translatewithgoogle: {},
    translatewithdeepl: {},
    translateannotationcomment: {},
    translateannotationpart: {},
    translateannotation: {},
    translateannotationwithdeepl: {},
    septranslate: {},

    askai: {
      submenu: {
        asktext: {},
        askhighlight: {},
        asknote: {},
        askcell: {},
        askpaper: {},
        askcolumn: {},
        asktable: {},
      },
      label: "",
    },

    claude: {
      submenu: {
        claudenote: { data: { target: "note" } },
        claudenotepart: { data: { target: "notepart" } },
        claudecomment: { data: { target: "comment" } },
        claudecommentpart: { data: { target: "commentpart" } },
        claudequote: { data: { target: "quote" } },
        claudenotesep: { label: "" },
        claudecell: {
          label: "Prompt on cell",
          icon: FaRegSquare,
          onClick: Actions.claudeprompt,
          data: { target: "cell" },
        },
        clauderow: {
          label: "Prompt on row",
          icon: FaTableColumns,
          onClick: Actions.claudeprompt,
          data: { target: "row" },
        },
        claudecolumn: {
          label: "Prompt on column",
          icon: FaTableList,
          onClick: Actions.claudeprompt,
          data: { target: "column" },
        },
        claudetable: {
          label: "Prompt on table",
          icon: FaTableCells,
          onClick: Actions.claudeprompt,
          data: { target: "table" },
        },
      },
      label: "",
    },

    openai: {
      submenu: {
        openainote: { data: { target: "note" } },
        openainotepart: { data: { target: "notepart" } },
        openaicomment: { data: { target: "comment" } },
        openaicommentpart: { data: { target: "commentpart" } },
        openaiquote: { data: { target: "quote" } },
        openainotesep: { label: "" },
        openaicell: {
          label: "Prompt on cell",
          icon: FaRegSquare,
          onClick: Actions.openaiprompt,
          data: { target: "cell" },
        },
        openairow: {
          label: "Prompt on row",
          icon: FaTableColumns,
          onClick: Actions.openaiprompt,
          data: { target: "row" },
        },
        openaicolumn: {
          label: "Prompt on column",
          icon: FaTableList,
          onClick: Actions.openaiprompt,
          data: { target: "column" },
        },
        openaitable: {
          label: "Prompt on table",
          icon: FaTableCells,
          onClick: Actions.openaiprompt,
          data: { target: "table" },
        },
      },
      label: "",
    },

    gemini: {
      submenu: {
        gemininote: { data: { target: "note" } },
        gemininotepart: { data: { target: "notepart" } },
        geminicomment: { data: { target: "comment" } },
        geminicommentpart: { data: { target: "commentpart" } },
        geminiquote: { data: { target: "quote" } },
        gemininotesep: { label: "" },
        geminicell: {
          label: "Prompt on cell",
          icon: FaRegSquare,
          onClick: Actions.geminiprompt,
          data: { target: "cell" },
        },
        geminirow: {
          label: "Prompt on row",
          icon: FaTableColumns,
          onClick: Actions.geminiprompt,
          data: { target: "row" },
        },
        geminicolumn: {
          label: "Prompt on column",
          icon: FaTableList,
          onClick: Actions.geminiprompt,
          data: { target: "column" },
        },
        geminitable: {
          label: "Prompt on table",
          icon: FaTableCells,
          onClick: Actions.geminiprompt,
          data: { target: "table" },
        },
      },
      label: "",
    },

    deepseek: {
      submenu: {
        deepseeknote: { data: { target: "note" } },
        deepseeknotepart: { data: { target: "notepart" } },
        deepseekcomment: { data: { target: "comment" } },
        deepseekcommentpart: { data: { target: "commentpart" } },
        deepseekquote: { data: { target: "quote" } },
        deepseeknotesep: { label: "" },
        deepseekcell: {
          label: "Prompt on cell",
          icon: FaRegSquare,
          onClick: Actions.deepseekprompt,
          data: { target: "cell" },
        },
        deepseekrow: {
          label: "Prompt on row",
          icon: FaTableColumns,
          onClick: Actions.deepseekprompt,
          data: { target: "row" },
        },
        deepseekcolumn: {
          label: "Prompt on column",
          icon: FaTableList,
          onClick: Actions.deepseekprompt,
          data: { target: "column" },
        },
        deepseektable: {
          label: "Prompt on table",
          icon: FaTableCells,
          onClick: Actions.deepseekprompt,
          data: { target: "table" },
        },
      },
      label: "",
    },

    customai: {
      submenu: {
        customainote: { data: { target: "note" } },
        customainotepart: { data: { target: "notepart" } },
        customaiquote: { data: { target: "quote" } },
        customaicomment: { data: { target: "comment" } },
        customaicommentpart: { data: { target: "commentpart" } },
        customainotesep: { label: "" },
        customaicell: {
          label: "Prompt on cell",
          icon: FaRegSquare,
          onClick: Actions.customaiprompt,
          data: { target: "cell", key: "custom-ai" },
        },
        customairow: {
          label: "Prompt on row",
          icon: FaTableColumns,
          onClick: Actions.customaiprompt,
          data: { target: "row", key: "custom-ai" },
        },
        customaicolumn: {
          label: "Prompt on column",
          icon: FaTableList,
          onClick: Actions.customaiprompt,
          data: { target: "column", key: "custom-ai" },
        },
        customaitable: {
          label: "Prompt on table",
          icon: FaTableCells,
          onClick: Actions.customaiprompt,
          data: { target: "table", key: "custom-ai" },
        },
      },
      label: "",
    },

    aidatasettings: {},

    sepcustomai: {},
    customai00: {},
    customai01: {},
    customai02: {},
    customai03: {},
    customai04: {},
    customai05: {},
    customai06: {},
    customai07: {},
    customai08: {},
    customai09: {},
    customai10: {},
    customai11: {},
    customai12: {},
    customai13: {},
    customai14: {},
    customai15: {},
    customai16: {},
    customai17: {},
    customai18: {},
    customai19: {},
    sepai: {},

    hidecolumn: { label: "Hide column", icon: FaEyeSlash, iconColor: "red", onClick: Actions.hidecolumn },
    hiderow: { label: "Hide row", icon: FaEyeSlash, iconColor: "red", onClick: Actions.hiderow },
    sep: { label: "---" },
    exportas: {},
    sep2: { label: "---" },
    reloadpage: { label: "Reload page", icon: FaArrowsRotate, onClick: Actions.reload },
    settings: { label: "Open settings", icon: Icons.data["settings"], onClick: Actions.opensettings },
  } as any,

  resetkeys: [
    "showannotation",
    "editnote",
    "ocrnoteimage",
    "deletenote",
    "showattachedfile",
    "createnote",
    "sepnote",
    "translatewithgoogle",
    "translatewithdeepl",
    "translateannotationcomment",
    "translateannotationpart",
    "translateannotation",
    "translateannotationwithdeepl",
    "septranslate",
    "editannotationcomment",
    "ocrannotationimage",
    "askai",
    "askai/submenu/asktext",
    "askai/submenu/askhighlight",
    "askai/submenu/asknote",
    "askai/submenu/askcell",
    "askai/submenu/askpaper",
    "claude",
    "claude/submenu/claudecell",
    "claude/submenu/clauderow",
    "openai",
    "openai/submenu/openaicell",
    "openai/submenu/openairow",
    "gemini",
    "gemini/submenu/geminicell",
    "gemini/submenu/geminirow",
    "deepseek",
    "deepseek/submenu/deepseekcell",
    "deepseek/submenu/deepseekrow",
    "customai",
    "customai/submenu/customaicell",
    "customai/submenu/customairow",
  ],

  /** `resetkeys` is the list of the same menu: `Main.resetkeys`, or a copy that goes with a copy of `Main.data`. */
  reset(menu: any, resetkeys: string[]) {
    // add customai items
    for (let i = 0; i < 20; i++) {
      const key = `customai${String(i).padStart(2, "0")}`;
      if (!resetkeys.includes(key)) {
        resetkeys.push("aidatasettings");
        resetkeys.push(key);
        resetkeys.push(key + "/submenu/customainote");
        resetkeys.push(key + "/submenu/customainotepart");
        resetkeys.push(key + "/submenu/customaiquote");
        resetkeys.push(key + "/submenu/customaicomment");
        resetkeys.push(key + "/submenu/customaicommentpart");
        resetkeys.push(key + "/submenu/customaipartsep");
        resetkeys.push(key + "/submenu/customaicell");
        resetkeys.push(key + "/submenu/customairow");
        resetkeys.push(key + "/submenu/customaicolumn");
        resetkeys.push(key + "/submenu/customaitable");
      }
    }

    // dynamically reset initialized menuitems
    for (const k of resetkeys) {
      const keys = k.split("/");
      let currentLevel = menu;

      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (!currentLevel[key]) {
          // return;
          currentLevel[key] = {};
        }
        currentLevel = currentLevel[key];
        if (i === keys.length - 1 && currentLevel.label) {
          currentLevel.label = "";
        }
      }
    }
  },
};

export default Main;
