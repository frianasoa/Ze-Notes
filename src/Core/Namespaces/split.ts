/**
 * Tags with a namespace, `Study1:analysis`, and the columns they make. Pure.
 *
 * What comes before the first colon is a namespace only when the person has said so: colons are
 * common in ordinary tags ("Method: interviews"), so the names they ticked (`names` below) are
 * always given, and never guessed. Any other tag is a simple tag, its colon included, and belongs to
 * the namespace `""`. A column is known everywhere by its whole tag; only its title is cut.
 */

/** Row fields `Data.format` always sets; everything else on a row is a tag column. */
export const NATIVE_FIELDS = new Set([
  "id",
  "itemid",
  "itemtype",
  "key",
  "title",
  "date",
  "journal",
  "bookTitle",
  "publisher",
  "source",
  "zpaths",
  "NoTags",
]);

export interface Split {
  /** `""` for a simple tag. */
  namespace: string;
  column: string;
}

/** Columns side by side under one title. */
export interface Group {
  namespace: string;
  columns: string[];
}

/** What a tag would be cut into, whether or not its namespace is one: for the list to choose from. */
export function cut(tag: string): Split | null {
  const at = tag.indexOf(":");
  if (at < 1) return null;
  const namespace = tag.slice(0, at).trim();
  const column = tag.slice(at + 1).trim();
  return namespace && column ? { namespace, column } : null;
}

export function split(tag: string, names: string[]): Split {
  const parts = NATIVE_FIELDS.has(tag) ? null : cut(tag);
  return parts && names.includes(parts.namespace) ? parts : { namespace: "", column: tag };
}

/** A column's whole tag in `namespace`; one that has a namespace of the person's already keeps it. */
export const inNamespace = (column: string, namespace: string, names: string[]): string =>
  !namespace || split(column, [...names, namespace]).namespace ? column : `${namespace}:${column}`;

/** The columns in groups. A group stands where its first column did, and keeps its columns' order. */
export function groupsOf(columns: string[], names: string[]): Group[] {
  const groups = new Map<string, Group>();
  for (const column of columns) {
    const { namespace } = split(column, names);
    const group = groups.get(namespace) ?? { namespace, columns: [] };
    group.columns.push(column);
    groups.set(namespace, group);
  }
  return [...groups.values()];
}

/** Whether a column is kept by the filter: the paper's own details always are. */
export function isShown(column: string, names: string[], hidden: string[]): boolean {
  return NATIVE_FIELDS.has(column) || !hidden.includes(split(column, names).namespace);
}

/**
 * The columns' order once `source` is dropped on `target`: before it, or after it when it was just
 * before. With `whole`, all of `source`'s group is moved to where `target`'s is. `null` when nothing
 * is to change; a column is not dropped into another group, since its tag says which is its own.
 */
export function moved(
  columns: string[],
  source: string,
  target: string,
  whole: boolean,
  names: string[],
): string[] | null {
  const from = split(source, names).namespace;
  const to = split(target, names).namespace;
  if (source === target || (from === to) === whole) return null;
  const groups = groupsOf(columns, names);
  const place = <T>(list: T[], a: number, b: number): void => {
    const [item] = list.splice(a, 1);
    list.splice(a + 1 === b ? b : a < b ? b - 1 : b, 0, item!);
  };
  if (whole) {
    place(
      groups,
      groups.findIndex((g) => g.namespace === from),
      groups.findIndex((g) => g.namespace === to),
    );
  } else {
    const { columns: own } = groups.find((g) => g.namespace === from)!;
    place(own, own.indexOf(source), own.indexOf(target));
  }
  return groups.flatMap((g) => g.columns);
}

/** Whether a paper has nothing to show: no note or highlight at all, or none the filter keeps. */
export function isEmptyRow(row: Record<string, unknown>, names: string[], hidden: string[]): boolean {
  if (row["NoTags"] === "true") return true;
  if (hidden.length === 0) return false;
  return !Object.keys(row).some((key) => !NATIVE_FIELDS.has(key) && isShown(key, names, hidden));
}

/**
 * The prefixes found in `tags`, by name, with the columns each would have. `twice` has the tags that make several
 * columns with the same title, such as `Study1:Method` and `Study1: Method`.
 */
export function prefixesIn(tags: string[]): Array<{ name: string; columns: string[]; twice: string[][] }> {
  const found = new Map<string, Map<string, Set<string>>>();
  for (const tag of tags) {
    const parts = cut(tag);
    if (!parts) continue;
    const columns = found.get(parts.namespace) ?? new Map<string, Set<string>>();
    columns.set(parts.column, (columns.get(parts.column) ?? new Set()).add(tag));
    found.set(parts.namespace, columns);
  }
  return [...found]
    .map(([name, columns]) => ({
      name,
      columns: [...columns.keys()].sort((a, b) => a.localeCompare(b)),
      twice: [...columns.values()].filter((written) => written.size > 1).map((written) => [...written].sort()),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Whether a namespace can have this name: what is before the first colon of a tag, as `cut` reads it. */
export const isName = (name: string): boolean => name !== "" && name === name.trim() && !name.includes(":");

/** A tag, or a column, once the namespace `from` is called `to`; what follows the colon is not touched. */
export const renamedTag = (tag: string, from: string, to: string): string =>
  cut(tag)?.namespace === from ? to + tag.slice(tag.indexOf(":")) : tag;

const LISTS = ["hide-key", "column-sort-key", "table-sort-key"];
const BY_COLUMN = ["column-bgcolor", "column-fgcolor"];

/** A table's setting (`TablePrefs`) once `from` is called `to`; as it was when it names no such column. */
export function renamedIn(key: string, value: string, from: string, to: string, merges = false): string {
  let data: any;
  try {
    data = JSON.parse(value);
  } catch {
    return value;
  }
  const change = (column: string): string => renamedTag(column, from, to);
  let now = data;
  if (key === "namespace-hide-key" && Array.isArray(data)) {
    // Two that become one are hidden only when both were: nothing goes out of sight by a renaming.
    const hidden = data.includes(from) && (!merges || data.includes(to));
    now = [...data.filter((name) => name !== from && name !== to), ...(hidden ? [to] : [])];
  } else if (LISTS.includes(key) && Array.isArray(data)) {
    // Plain names, or `{ value }` with what else is kept of a column.
    const nameOf = (entry: any): unknown => (typeof entry === "string" ? entry : entry?.value);
    const list = data.map((entry) => {
      if (typeof entry === "string") return change(entry);
      return typeof entry?.value === "string" ? { ...entry, value: change(entry.value) } : entry;
    });
    const names = list.map(nameOf);
    now = list.filter((_, i) => names[i] === undefined || names.indexOf(names[i]) === i);
  } else if (BY_COLUMN.includes(key) && data && typeof data === "object") {
    const entries = Object.entries(data);
    const kept = entries.filter(([column]) => change(column) === column);
    now = Object.fromEntries([...entries.map(([column, colour]) => [change(column), colour]), ...kept]);
  }
  return JSON.stringify(now) === JSON.stringify(data) ? value : JSON.stringify(now);
}
