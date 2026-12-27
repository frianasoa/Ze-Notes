/**
 * Namespaces: a table's columns grouped by the study their tags name.
 *
 * `Study1:analysis` is the column "analysis" of the namespace "Study1" (`split.ts` says when).
 * Off, or with no namespace ticked, the table is as it always was. On, the original table
 * (`Components/Table.tsx`) asks here for the order of its columns, their titles, and the row of group
 * titles; the namespaces hidden are kept per collection, and chosen in the header's menu.
 *
 * The row of group titles has a cell for each column, only the first of a group with the name in it
 * and no lines between them. A cell spanning several columns would break what counts cells to find a
 * column: resizing, and the exports (`exports.ts` puts such cells in where a format has them).
 *
 * The group's colour is laid over the page's own background, so it suits light and dark alike.
 */
import { FaCheck, FaLayerGroup, FaRegSquare } from "react-icons/fa6";
import Reload from "../Actions/Reload";
import TablePrefs from "../TablePrefs";
import ZPrefs from "../ZPrefs";
import { names, tick, ticked } from "./names";
import type { Extent } from "./rename";
import { extent, rename } from "./rename";
import type { Group } from "./split";
import { groupsOf, isEmptyRow, isShown, moved, prefixesIn, split } from "./split";

const HIDDEN = "namespace-hide-key";
export const GROUP_CLASS = "zn-namespace";
/** Midtones, seen on white and on black. */
export const COLOURS = [
  "46, 168, 229",
  "241, 152, 55",
  "95, 178, 54",
  "162, 138, 229",
  "229, 110, 238",
  "255, 102, 102",
];

/** How the table shows its columns now: nothing here when none of them has a namespace. */
export interface View {
  groups: Group[];
  /** Two header rows; else the namespace is in the column's title. */
  stacked: boolean;
  /** The one namespace shown, when it is said once above the table and not in each title. */
  caption: string;
  css: string;
  titleOf(column: string): string;
  /** For the cell of `column` in the row of group titles. */
  groupCell(column: string): { name: string; first: boolean; last: boolean; alone: boolean };
  /** A CSS image of the group's colour, or none for simple tags. */
  tintOf(column: string): string | undefined;
}

const Namespaces = {
  ticked,
  tick,

  /** The prefixes on the notes and highlights of every library, and those ticked already. */
  async found(): Promise<Array<{ name: string; columns: string[]; twice: string[][]; ticked: boolean }>> {
    const types = ["note", "annotation"].map((type) => Zotero.ItemTypes.getID(type));
    const tags: string[] = await (Zotero as any).DB.columnQueryAsync(
      "SELECT DISTINCT name FROM tags JOIN itemTags USING (tagID) JOIN items USING (itemID) " +
        "WHERE itemTypeID IN (?, ?) AND name LIKE ? AND itemID NOT IN (SELECT itemID FROM deletedItems)",
      [...types, "%:%"],
    );
    const on = ticked();
    const list = prefixesIn(tags);
    const unused = on
      .filter((name) => !list.some((p) => p.name === name))
      .map((name) => ({ name, columns: [], twice: [] }));
    return [...list, ...unused].map((p) => ({ ...p, ticked: on.includes(p.name) }));
  },

  /** What renaming a namespace would change: shown to the person before `rename`. */
  extent: (from: string, to: string): Promise<Extent> => extent(from, to),

  async rename(from: string, to: string): Promise<void> {
    await rename(from, to);
    ZPrefs.set("namespaces", JSON.stringify([...new Set(ticked().map((n) => (n === from ? to : n)))]));
    Reload.reload();
  },

  /** The namespaces hidden in this collection's table (`""` for simple tags). */
  async hidden(collectionid: string): Promise<string[]> {
    if (names().length === 0) return [];
    try {
      const list: unknown = JSON.parse(await TablePrefs.get(collectionid, HIDDEN, "[]"));
      return Array.isArray(list) ? list.map(String) : [];
    } catch {
      return [];
    }
  },

  /** The table's columns, those of hidden namespaces out and each group's side by side. */
  arrange(columns: string[], hidden: string[]): string[] {
    const on = names();
    if (on.length === 0) return columns;
    return groupsOf(
      columns.filter((c) => isShown(c, on, hidden)),
      on,
    ).flatMap((g) => g.columns);
  },

  isEmptyRow: (row: Record<string, unknown>, hidden: string[]): boolean => isEmptyRow(row, names(), hidden),

  view(columns: string[], hidden: string[]): View | null {
    const on = names();
    const groups = groupsOf(columns, on);
    const named = groups.filter((g) => g.namespace !== "");
    if (named.length === 0) return null;
    const stacked = String(ZPrefs.get("namespaces-header", "stacked")) !== "single";
    const caption = !stacked && named.length === 1 && hidden.includes("") ? named[0]!.namespace : "";
    const colourOf = (namespace: string): string => COLOURS[on.indexOf(namespace) % COLOURS.length]!;
    let at = 0;
    const lines = groups.map((group, i) => {
      const first = at + 1;
      at += group.columns.length;
      const colour = colourOf(group.namespace || groups[i - 1]?.namespace || named[0]!.namespace);
      return i === 0
        ? ""
        : `table.main-table tr > :nth-child(${first}) { border-left: 3px solid rgb(${colour}) !important; }`;
    });
    return {
      groups,
      stacked,
      caption,
      // The two rows stay in sight together: the head is what sticks, not each cell to the same place.
      css: `${lines.join("\n")}
        table.zn-stacked thead { position: sticky; top: 0; z-index: 7; }
        table.main-table.zn-stacked th { top: auto; }
        table.main-table th.${GROUP_CLASS} { text-align: left; padding: 0.1em 0.5em; border-bottom: 0; }
        table.main-table.zn-names caption { text-align: left; font-weight: bold; padding: 0.3em 0.5em; }
        @media (prefers-color-scheme: dark) { table.main-table.zn-names caption { color: white; } }`,
      titleOf(column) {
        const parts = split(column, on);
        return stacked || caption || !parts.namespace ? parts.column : `${parts.namespace}: ${parts.column}`;
      },
      groupCell(column) {
        const group = groups.find((g) => g.columns.includes(column))!;
        const index = group.columns.indexOf(column);
        const alone = group.columns.length === 1;
        return { name: group.namespace, first: index === 0, last: index === group.columns.length - 1, alone };
      },
      tintOf(column) {
        const { namespace } = split(column, on);
        if (!namespace) return undefined;
        const colour = `rgba(${colourOf(namespace)}, 0.22)`;
        return `linear-gradient(${colour}, ${colour})`;
      },
    };
  },

  /** Keeps the order after a drop, columns not shown now included, then draws the table again. */
  async drop(collectionid: string, columns: string[], source: string, target: string, whole: boolean): Promise<void> {
    const order = moved(columns, source, target, whole, names());
    if (!order) return;
    const kept: string[] = JSON.parse(await TablePrefs.get(collectionid, "column-sort-key", "[]"));
    const rest = kept.filter((c) => !order.includes(c));
    await TablePrefs.set(collectionid, "column-sort-key", JSON.stringify([...order, ...rest]));
    Reload.reload();
  },

  /** The header menu's "Namespaces" entry: a tick for each, and one for the simple tags. */
  menu(collectionid: string, hidden: string[]): zty.ContextMenuData {
    const on = names();
    if (on.length === 0) return {};
    const toggle = async (name: string): Promise<void> => {
      const list = hidden.includes(name) ? hidden.filter((n) => n !== name) : [...hidden, name];
      await TablePrefs.set(collectionid, HIDDEN, JSON.stringify(list));
      Reload.reload();
    };
    const entry = (name: string): zty.ContextMenuData => ({
      label: name || "No namespace",
      icon: hidden.includes(name) ? FaRegSquare : FaCheck,
      onClick: () => void toggle(name),
    });
    return {
      label: "Namespaces",
      state: "active",
      icon: FaLayerGroup,
      submenu: Object.fromEntries(["", ...on].map((name) => [`namespace-${name}`, entry(name)])),
    };
  },
};

export default Namespaces;
