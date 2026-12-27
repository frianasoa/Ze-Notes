/**
 * Subcollections in the table: together, in sections, or in tabs.
 *
 * The table of a collection has the papers of its subcollections too. Together, the default, they are one
 * list. In sections, a title stands above the papers of each first-level subcollection; in tabs, each has its
 * own, after "All". For a whole library, the first level is its collections. The rows themselves are those
 * of `Data.items` in all three, so what is read from there (Clew, AI programs) does not depend on this.
 */
import { FaCheck, FaFolderTree, FaRegSquare } from "react-icons/fa6";
import Reload from "../Actions/Reload";
import AiLibrary from "../AiLibrary";
import { COLOURS } from "../Namespaces";
import TablePrefs from "../TablePrefs";
import ZPrefs from "../ZPrefs";
import { once, partsOf } from "./plan";
import type { Part, Section } from "./plan";

const MODES = { together: "Together", sections: "Sections", tabs: "Tabs" };
export type Mode = keyof typeof MODES;

const TAB = "section-tab";

/** How a table is divided; there is none of these when its papers are together. */
export interface Grouping {
  mode: Exclude<Mode, "together">;
  sections: Section[];
  /** The part for papers in none of them. */
  restName: string;
  /** The tab open last, by its section's key; `""` for "All". */
  tab: string;
}

type Row = Record<string, any>;
const idOf = (row: Row): number => Number(row["id"]?.[0]?.text);

function mode(): Mode {
  const kept = String(ZPrefs.get("subcollections", "together"));
  return kept in MODES ? (kept as Mode) : "together";
}

/** The collections right under a collection, or a library (`library-1`, `group-5`), by name as in Zotero. */
function firstLevel(collectionid: string): { name: string; collections: any[] } {
  const library = /^(?:library|group)-(\d+)$/.exec(collectionid);
  const parent: any = library ? null : Zotero.Collections.get(Number(collectionid));
  const collections: any[] = library
    ? Zotero.Collections.getByLibrary(Number(library[1]))
    : (parent?.getChildCollections() ?? []);
  return {
    name: parent?.name ?? "",
    collections: collections
      .filter((c) => !AiLibrary.holds(c) || AiLibrary.holds(parent))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
  };
}

/** The ids of what is in a collection and in all those inside it. */
export function itemsIn(collection: any, seen = new Set<number>()): Set<number> {
  if (seen.has(collection.id)) return new Set();
  seen.add(collection.id);
  const inside: any[] = collection.getChildCollections();
  return new Set([...collection.getChildItems(true), ...inside.flatMap((c) => [...itemsIn(c, seen)])]);
}

const Sections = {
  mode,

  /** How this table is to be divided; `null` when it is one list. */
  async of(collectionid: string): Promise<Grouping | null> {
    const chosen = mode();
    if (chosen === "together") return null;
    const { name, collections } = firstLevel(collectionid);
    if (collections.length === 0) return null;
    return {
      mode: chosen,
      sections: collections.map((c) => ({ key: c.key, name: c.name, items: itemsIn(c) })),
      restName: name ? `${name} (no subcollection)` : "No collection",
      tab: String(await TablePrefs.get(collectionid, TAB, "")),
    };
  },

  once: (rows: Row[]): Row[] => once(rows, idOf),

  parts: (rows: Row[], { sections, restName }: Grouping): Part<Row>[] => partsOf(rows, sections, restName, idOf),

  rememberTab(collectionid: string, key: string): void {
    TablePrefs.set(collectionid, TAB, key).catch((e: unknown) => Zotero.logError(e as Error));
  },

  /** The colour of the section at this place, laid over the page's own so that it suits light and dark. */
  colourOf: (index: number): string => COLOURS[index % COLOURS.length]!,

  /** The header menu's "Subcollections" entry, for a table that has some. */
  menu(collectionid: string): zty.ContextMenuData {
    if (firstLevel(collectionid).collections.length === 0) return {};
    const now = mode();
    const entry = (value: string, label: string): zty.ContextMenuData => ({
      label,
      icon: value === now ? FaCheck : FaRegSquare,
      onClick: () => {
        ZPrefs.set("subcollections", value);
        Reload.reload();
      },
    });
    return {
      label: "Subcollections",
      state: "active",
      icon: FaFolderTree,
      submenu: Object.fromEntries(Object.entries(MODES).map(([value, label]) => [value, entry(value, label)])),
    };
  },
};

export default Sections;
