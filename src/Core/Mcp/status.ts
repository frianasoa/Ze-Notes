/**
 * The tool that says what the person allows, so that a program does not learn it by being refused.
 */
import * as Library from "./library";
import { McpPrefs } from "./prefs";

/** The switches by their names in the settings, and what each lets a program do. */
const switches = (): [name: string, on: boolean, what: string][] => [
  ["List whole library", McpPrefs.canList(), "library_search, and paper_details for any paper of My Library"],
  [
    "Highlight without review",
    McpPrefs.autoAccept(),
    "when on, highlights_propose highlights at once, highlights_move and columns_rename can move what it highlighted, and labels_correct can correct its page numbers; when off, passages wait for the researcher",
  ],
  [
    "Add and organise",
    McpPrefs.canAdd(),
    "item_add, ris_import, pdf_attach, collection_add, papers_move; papers_add needs List whole library too for papers from elsewhere",
  ],
  [
    "Correct references",
    McpPrefs.canEdit(),
    "item_update in the collections allowed; corrections wait for the researcher",
  ],
  [
    "Correct outside these collections",
    McpPrefs.canEditAll(),
    "item_update for any paper of My Library; needs Correct references and List whole library",
  ],
];

export async function status(): Promise<string> {
  const chosen = new Set(McpPrefs.collections().map(Library.refOf));
  const collections = (await Library.allowedCollections()).filter((c) => chosen.has(Library.refOf(c)));
  return [
    collections.length ? "Collections allowed, with those inside them:" : "Collections allowed: none yet.",
    ...collections.map((c) => `- ${Library.pathOf(c)} [${Library.refOf(c)}]`),
    "",
    "Switches:",
    ...switches().map(([name, on, what]) => `- ${name}: ${on ? "on" : "off"} (${what})`),
    "",
    "Only the researcher can change these, in Zotero: Settings, Ze Notes, AI programs (MCP).",
  ].join("\n");
}
