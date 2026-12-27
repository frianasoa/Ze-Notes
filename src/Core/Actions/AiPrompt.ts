import PromptFormat from "../Exporter/PromptFormat";
import CustomAI from "../Ai/CustomAI";
import AiNotes from "../Ai/AiNotes";
import { notehtml, textOf } from "../Ai/answer";
import Claude from "../Ai/Claude";
import DeepSeek from "../Ai/DeepSeek";
import Gemini from "../Ai/Gemini";
import OpenAI from "../Ai/OpenAI";
import Providers from "../Ai/Providers";
import { messageOf, reasonOf } from "../Ai/errors";
import Reload from "./Reload";

type TargetResolver = (celldata: zty.CellData) => HTMLElement | null;

type RunOptions = {
  // Per-target overrides of the default resolvers; null disables a target.
  resolvers?: Record<string, TargetResolver | null>;
  loadingmessage?: string;
  // The answer with its title, from the answer as it is to be kept.
  makecontents?: (answer: string, item: zty.ContextMenuData) => string;
  // What to say when the service gave no answer.
  whyfailed?: (e: any) => Promise<string>;
};

const STANDARD_LOADING =
  "Loading, please wait...<br/> Or close this window, <br/> and continue working while waiting for a note window to open!";
const CUSTOM_LOADING =
  "Loading, please wait...<br/> Or close this window if you want, <br/> and continue working while waiting for a note window to open!";

/** What is asked on a highlight, whose answer goes into its comment. */
const ON_HIGHLIGHTS = ["comment", "commentpart", "quote"];

const EMPTY = "The answer was empty. The service may have refused the prompt.";

const tell = (message: string): void => Zotero.getMainWindow().alert(message);

/** The ID of a standard provider in `Providers.configs`; "" when it is not one. */
function idof(provider: { prompt(data: string): Promise<any> }): string {
  const providers = { openai: OpenAI, gemini: Gemini, deepseek: DeepSeek, claude: Claude };
  return Object.entries(providers).find(([, known]) => known === provider)?.[0] ?? "";
}

/**
 * What to say when a service gave no answer, without its key. `provider` is written as in the settings and for
 * `Ai.correct`: an ID of `Providers.configs`, or `custom:<key of its settings>`.
 */
export async function whyfailed(provider: string, e: unknown): Promise<string> {
  if (provider.startsWith("custom:")) {
    const key = provider.substring("custom:".length);
    const name = key.replace(/^custom-ai-settings\//, "");
    // Its settings can be what fails: then its key was not sent either.
    const params = await CustomAI.params(key).catch(() => null);
    return messageOf(name === "custom-ai" || !name ? "Custom AI" : name, e, String(params?.["apikey"] ?? ""));
  }
  const config = Providers.configs[provider];
  if (!config) return messageOf("The AI service", e);
  const key = await Providers.apikey(config);
  return key
    ? messageOf(config.label, e, key)
    : `There is no key for ${config.label}. Add one in Zotero: Settings, Ze Notes.`;
}

// Shared implementation behind the per-provider AI prompt actions; replaces
// five near-identical handlers that previously lived in Actions/index.ts.
const AiPrompt = {
  resolvers: {
    comment: (c) => c.target.closest(".comment"),
    commentpart: (c) => c.target,
    quote: (c) => c.target.closest(".zcontent"),
    note: (c) => c.target.closest(".zcontent"),
    notepart: (c) => c.target.closest(".zcontent"),
    cell: (c) => c.target.closest("td"),
    row: (c) => c.target.closest("tr"),
    column: (c) => AiPrompt.columntarget(c),
    table: (c) => c.target.closest("table"),
  } as Record<string, TargetResolver>,

  // Builds a detached row holding a clone of every cell of the column, but those of the papers not shown.
  columntarget(celldata: zty.CellData): HTMLElement {
    const tr = document.createElement("tr");
    const td = celldata.target.closest("td");
    const table = td.closest("table");
    const columnIndex = td.cellIndex;

    table.querySelectorAll("tr:not(.zn-section):not([data-repeated])").forEach((row: any) => {
      const targettd = PromptFormat.isshown(row) ? row.cells[columnIndex] : null;
      if (targettd) {
        tr.appendChild(targettd.cloneNode(true));
      }
    });
    return tr;
  },

  resolvetarget(
    targettype: string,
    celldata: zty.CellData,
    custom: Record<string, TargetResolver | null> = {},
  ): HTMLElement | null {
    const map = { ...AiPrompt.resolvers, ...custom };
    const resolver = map[targettype];
    return resolver ? resolver(celldata) : null;
  },

  async run(
    promptfn: (data: string) => Promise<any>,
    item: zty.ContextMenuData,
    celldata: zty.CellData,
    options: RunOptions = {},
  ) {
    if (!item.data) {
      return;
    }

    const context = item.data.context;
    if (!context) {
      return;
    }

    const makecontents =
      options.makecontents ??
      ((answer: string, item: zty.ContextMenuData) => {
        let contents = "[[AI output on this " + item.data.target + "]]<br/>\n" + answer;
        if (item.data.target == "notepart") {
          contents = '[[AI output on "' + item.data.title + '"]]<br/>\n' + answer;
        }
        return contents;
      });

    try {
      let promptdata: any;
      try {
        const target = AiPrompt.resolvetarget(item.data.target, celldata, options.resolvers ?? {});
        if (!target) {
          return;
        }
        context.setLoadingMessage(options.loadingmessage ?? STANDARD_LOADING);
        context.setIsLoading(true);
        promptdata = await PromptFormat.data(target, celldata.collectionid);
      } catch (e) {
        return tell("The prompt could not be prepared:\n\n" + (reasonOf(e) || "no reason was given."));
      }

      let data: any;
      try {
        data = await promptfn(JSON.stringify(promptdata));
      } catch (e) {
        return tell((await options.whyfailed?.(e)) ?? messageOf("The AI service", e));
      }
      // How Gemini and Claude refuse: an answer with no text. There is nothing to keep.
      if (![data].flat().some((text) => String(text ?? "").trim())) {
        return tell((await options.whyfailed?.(EMPTY)) ?? messageOf("The AI service", EMPTY));
      }

      try {
        const answer = textOf(data);
        // A highlight's comment is only text: there the answer stays as the AI wrote it.
        const kept = ON_HIGHLIGHTS.includes(item.data.target) ? answer : notehtml(answer);
        await AiNotes.create(item, celldata, makecontents(kept, item), () => Reload.reload(), answer);
      } catch (e) {
        // Keeping the answer has its own messages: only the window it opens in is left to fail.
        Zotero.logError(e as Error);
        tell("The answer has come, but its window could not be opened:\n\n" + reasonOf(e));
      }
    } finally {
      context.setIsLoading(false);
    }
  },

  // Standard providers (OpenAI, Gemini, DeepSeek, Claude).
  async runstandard(
    provider: { prompt(data: string): Promise<any> },
    item: zty.ContextMenuData,
    celldata: zty.CellData,
  ) {
    return AiPrompt.run((data) => provider.prompt(data), item, celldata, {
      whyfailed: (e) => whyfailed(idof(provider), e),
    });
  },

  // Custom AI keeps its historical quirks: notepart targets the element
  // itself, without a notepart title.
  async runcustom(item: zty.ContextMenuData, celldata: zty.CellData) {
    return AiPrompt.run((data) => CustomAI.prompt(data, item.data.key), item, celldata, {
      resolvers: { notepart: (c) => c.target },
      loadingmessage: CUSTOM_LOADING,
      makecontents: (answer, item) => "[[AI output on this " + item.data.target + "]]<br/>" + answer,
      whyfailed: (e) => whyfailed("custom:" + (item.data.key ?? ""), e),
    });
  },
};

export default AiPrompt;
