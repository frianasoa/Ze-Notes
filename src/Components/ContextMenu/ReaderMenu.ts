import AiNotes from "../../Core/Ai/AiNotes";
import CustomAI from "../../Core/Ai/CustomAI";
import OpenAI from "../../Core/Ai/OpenAI";
import { messageOf } from "../../Core/Ai/errors";
import { whyfailed } from "../../Core/Actions/AiPrompt";
import { changecomment } from "../../Core/Comments";
import Config from "../../Config";
import Prefs from "../../Core/Prefs";
import ZPrefs from "../../Core/ZPrefs";
import Google from "../../Core/Translation/Google";
import DeepL from "../../Core/Translation/DeepL";
import Languages from "../../Core/Translation/Languages";

// One entry of the reader annotation context menu.
type ReaderMenuEntry = {
  label: string;
  key: string;
  annotationType: string;
  disabled?: boolean;
  onCommand: () => void;
  callback: (annotation: Zotero.Item) => Promise<void>;
};

// Shape of the createAnnotationContextMenu reader event.
type AnnotationContextMenuEvent = {
  reader: { _item: Zotero.Item };
  params: { ids: string[]; itemGroups?: ReaderMenuEntry[][] };
  append: (...menus: ReaderMenuEntry[]) => void;
};

// The entries of the saved Custom AI, as last read. Zotero takes entries only at once, while the menu opens: there is no
// time then to read the database. They are read again each time one is saved or deleted.
let customaimenu: ReaderMenuEntry[] = [];
let lastread = 0;

const tell = (message: string): void => Zotero.getMainWindow().alert(message);

const ReaderMenu = {
  async init() {
    Zotero.Reader.registerEventListener(
      "createAnnotationContextMenu",
      (event: AnnotationContextMenuEvent) => {
        ReaderMenu.addgroup(event, ReaderMenu.addtranslate());
        ReaderMenu.addgroup(event, ReaderMenu.addmainai());
        ReaderMenu.addgroup(event, customaimenu);
      },
      // With it, Zotero takes the entries away when the plugin stops: they would stay as they were.
      Config.id,
    );
    Prefs.watch((key) => {
      if (key.startsWith("custom-ai-settings/")) void ReaderMenu.refresh();
    });
    await ReaderMenu.refresh();
  },

  /** Reads the saved Custom AI again. Never fails: see `CustomAI.menulist`. */
  async refresh() {
    const read = ++lastread;
    const menus = await ReaderMenu.addcustomai();
    if (read === lastread) customaimenu = menus;
  },

  /** Asks a service about a highlight, and saves its answer in the comment. What fails is told. */
  async ask(
    annotation: Zotero.Item,
    title: string,
    service: (text: string) => Promise<unknown>,
    whynot: (e: unknown) => Promise<string>,
  ) {
    // Else the answer would be paid for, and have no place.
    if (!annotation.isEditable()) {
      return tell(
        "This highlight cannot be changed in Zotero, so an answer could not be saved in its comment. Nothing was asked.",
      );
    }
    let answer: string;
    try {
      answer = String([await service(annotation.annotationText)].flat()[0] ?? "");
    } catch (e) {
      return tell(await whynot(e));
    }
    if (!answer.trim()) return tell(await whynot(""));
    await ReaderMenu.updateannotation(annotation, title, answer);
  },

  /** Adds an answer to a comment. When it cannot be saved there, it is kept as a note, or can be copied. */
  async updateannotation(annotation: Zotero.Item, title: string, text_: string) {
    const text = "[[" + title + "]]\n" + text_;
    try {
      await changecomment(annotation.id, (comment) => (comment ? comment + "\n\n" + text : text));
    } catch (e) {
      Zotero.logError(e as Error);
      const contents = (Zotero.Utilities as any).text2html(text);
      await AiNotes.rescue({ libraryid: annotation.libraryID }, contents, e, text);
    }
  },

  async addgroup(event: AnnotationContextMenuEvent, menus: ReaderMenuEntry[]) {
    const { reader, params, append } = event;
    const groupedMenus: ReaderMenuEntry[] = [];
    for (const menu of menus) {
      let annotation: Zotero.Item | undefined;
      for (const id of params.ids) {
        annotation = reader._item.getAnnotations().filter(function (e: Zotero.Item) {
          return e.key == id;
        })[0];
      }

      if (annotation && menu.annotationType == annotation.annotationType) {
        const target = annotation;
        // A copy: the same entry is offered on other highlights, and in other tabs.
        groupedMenus.push({
          ...menu,
          // To be said: without it, Zotero 11 shows the entry greyed (see `Core/Reading/index.ts`).
          disabled: false,
          onCommand: () => {
            menu.callback(target).catch((e) => Zotero.logError(e));
          },
        });
      }
    }
    if (!params.itemGroups) {
      params.itemGroups = [];
    }
    params.itemGroups.push(groupedMenus);
    append(...groupedMenus);
  },

  addtranslate() {
    const langiso = String(ZPrefs.get("translation-language", "en"));
    const langlabel = Languages.getlabel(langiso);
    const menus: ReaderMenuEntry[] = [];

    menus.push({
      label: "Translate with Google (" + langlabel + ")",
      key: "google-translate",
      annotationType: "highlight",
      onCommand: () => {},
      callback: (annotation) =>
        ReaderMenu.ask(
          annotation,
          "Translation",
          (text) => Google.translate(text, langiso),
          async (e) => messageOf("Google Translate", e, await ZPrefs.getb("google-translate-api-key")),
        ),
    });

    if (ZPrefs.haskey("deepl-api-key")) {
      menus.push({
        label: "Translate with DeepL (" + langlabel + ")",
        key: "deepl-translate",
        annotationType: "highlight",
        onCommand: () => {},
        callback: (annotation) =>
          ReaderMenu.ask(
            annotation,
            "Translation",
            (text) => DeepL.translate(text, langiso),
            async (e) => messageOf("DeepL", e, (await ZPrefs.getb("deepl-api-key")).trim()),
          ),
      });
    }
    return menus;
  },

  addmainai() {
    const menus: ReaderMenuEntry[] = [];

    if (ZPrefs.haskey("openai-api-key")) {
      menus.push({
        label: "Open AI",
        key: "openai",
        annotationType: "highlight",
        onCommand: () => {},
        callback: (annotation) =>
          ReaderMenu.ask(
            annotation,
            "Open AI",
            (text) => OpenAI.prompt(JSON.stringify({ quote: text })),
            (e) => whyfailed("openai", e),
          ),
      });
    }

    if (ZPrefs.get("custom-ai-url").trim()) {
      menus.push({
        label: "Custom AI [default]",
        key: "customai",
        annotationType: "highlight",
        onCommand: () => {},
        callback: (annotation) =>
          ReaderMenu.ask(
            annotation,
            "Custom AI default",
            (text) => CustomAI.prompt(JSON.stringify({ quote: text }), "custom-ai"),
            (e) => whyfailed("custom:custom-ai", e),
          ),
      });
    }
    return menus;
  },

  async addcustomai() {
    const menus: ReaderMenuEntry[] = [];
    const settings = await CustomAI.menulist();
    for (const key of Object.keys(settings).sort()) {
      const setting = settings[key];
      if (!setting.use) {
        continue;
      }

      menus.push({
        label: setting.name,
        key: key,
        annotationType: "highlight",
        onCommand: () => {},
        callback: (annotation) =>
          ReaderMenu.ask(
            annotation,
            setting.name,
            (text) => CustomAI.prompt(JSON.stringify({ quote: text }), key),
            (e) => whyfailed("custom:" + key, e),
          ),
      });
    }
    return menus;
  },
};

export default ReaderMenu;
