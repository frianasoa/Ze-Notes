/**
 * The tool that corrects a reference: its fields, and its authors and editors — AI zone.
 *
 * Off until the person turns on "Correct references" (`prefs.ts`), a switch apart from "Add and
 * organise": this one writes over what they typed. So each change says what the record holds now,
 * and one that is wrong about it stops the whole call: a program cannot write over a value it has
 * not read, nor one changed since. The answer gives every old value, to put back, and the reference
 * is tagged `CORRECTED_TAG`. The type of a reference is left alone: changing it can drop fields.
 */
import { addingTo, creatorFor, fieldFor } from "./add";
import type { Person } from "./add";
import type { Tell } from "./adding";
import { isObject, PAPER, plural, schema, text } from "./args";
import type { Args } from "./args";
import * as Library from "./library";
import { McpPrefs } from "./prefs";
import { ToolError } from "./protocol";
import type { Tool } from "./protocol";

/** On every reference corrected here, so it can be found and checked in Zotero. */
export const CORRECTED_TAG = "corrected by AI";

const MAX_VALUE = 20000;

/** One change, checked and ready: what it says, and how it is made. */
interface Change {
  line: string;
  make: () => void;
}

/** A change's `now` or `to`: needed, but may be empty. */
function valueOf(change: Args, name: string): string {
  if (typeof change[name] !== "string") throw new ToolError(`Each field needs ${name}, "" when it is empty.`);
  return text(change, name, MAX_VALUE);
}

function listOf(args: Args, name: string): Args[] {
  const list = args[name] ?? [];
  if (!Array.isArray(list) || !list.every(isObject)) throw new ToolError(`${name} must be a list of objects.`);
  return list;
}

const quoted = (value: string): string => (value ? `"${Library.oneLine(value)}"` : "(empty)");

function fieldChange(paper: any, change: Args): Change & { id: number } {
  const name = text(change, "field", 60, true);
  const id = fieldFor(String(paper.itemType), name);
  const now = valueOf(change, "now");
  const to = valueOf(change, "to");
  const held = String(paper.getField(id) || "").trim();
  // One that paper_details had to cut was never read whole.
  if (Library.isCut(held)) throw new ToolError(`${name} is too long to be changed here: the researcher can in Zotero.`);
  // Compared as paper_details gives it: on one line.
  if (Library.oneLine(held) !== Library.oneLine(now)) {
    throw new ToolError(`Nothing was changed: ${name} is now ${quoted(held)}, not ${quoted(now)}.`);
  }
  if (!to && id === fieldFor(String(paper.itemType), "title"))
    throw new ToolError("Nothing was changed: a reference keeps a title.");
  if (to === held) throw new ToolError(`Nothing was changed: ${name} is ${quoted(to)} already.`);
  return { id, line: `${name}: ${quoted(held)} → ${quoted(to)}`, make: () => paper.setField(id, to) };
}

function personFrom(raw: unknown, what: string): Person {
  if (!isObject(raw)) throw new ToolError(`${what} must be an object with role, last and first.`);
  return { role: text(raw, "role", 40, true), first: text(raw, "first", 200), last: text(raw, "last", 400, true) };
}

const named = (p: Person): string => `${p.role} ${[p.last, p.first].filter(Boolean).join(", ")}`;

/** The people of a paper, by role, as paper_details names them. */
const peopleOf = (paper: any): Person[] =>
  paper.getCreators().map((c: any) => ({
    role: String((Zotero as any).CreatorTypes.getName(c.creatorTypeID)),
    first: String(c.firstName ?? ""),
    last: String(c.lastName ?? ""),
  }));

/** Changes to people, each at the place they have in the list; those without `now` go at the end. */
function peopleChanges(paper: any, changes: Args[]): Change[] {
  const people = peopleOf(paper);
  const taken = new Set<number>();
  let end = people.length;
  return changes.map((change) => {
    const to = personFrom(change["to"], "to");
    const data = creatorFor(String(paper.itemType), to);
    if (change["now"] === undefined) {
      const at = end++;
      return { line: `added: ${named(to)}`, make: () => paper.setCreator(at, data) };
    }
    const now = personFrom(change["now"], "now");
    const at = people.findIndex((p, i) => !taken.has(i) && named(p) === named(now));
    if (at < 0) {
      const there = people.map(named).join("; ") || "nobody";
      throw new ToolError(`Nothing was changed: there is no ${named(now)}. There is: ${there}.`);
    }
    if (named(now) === named(to)) throw new ToolError(`Nothing was changed: ${named(to)} is there already.`);
    taken.add(at);
    return { line: `${named(now)} → ${named(to)}`, make: () => paper.setCreator(at, data) };
  });
}

async function itemUpdate(args: Args, tell: Tell): Promise<string> {
  if (!McpPrefs.canEdit()) {
    throw new ToolError(
      "The researcher has not let AI programs correct references. They can in Zotero: Settings, Ze Notes, AI programs (MCP), Correct references.",
    );
  }
  const paper = await Library.paperOf(text(args, "paper", 40, true));
  if (McpPrefs.broughtIn().includes(Library.refOf(paper))) {
    throw new ToolError(
      "This paper was added from the researcher's library, where other work may rest on it, so it is not corrected from here. Tell the researcher what to correct.",
    );
  }
  if (!paper.isRegularItem()) throw new ToolError("That is a PDF by itself, not a reference: it has no details.");
  if (!(Zotero as any).Libraries.get(paper.libraryID)?.editable) throw new ToolError("That library cannot be edited.");
  // One at a time, so that a second call is held to what the first one wrote.
  return addingTo(paper.libraryID, async () => {
    // Every change is checked before the first is made: all of them or none.
    const fields = listOf(args, "fields").map((change) => fieldChange(paper, change));
    if (new Set(fields.map((f) => f.id)).size < fields.length) {
      throw new ToolError("Nothing was changed: a field is there twice.");
    }
    const changes: Change[] = [...fields, ...peopleChanges(paper, listOf(args, "creators"))];
    if (changes.length === 0) throw new ToolError("Give fields or creators to change.");
    try {
      for (const change of changes) change.make();
      paper.addTag(CORRECTED_TAG);
      await paper.saveTx();
    } catch (e) {
      // Not saved: the paper goes back to what is in Zotero's database.
      await paper.reload(null, true);
      throw e;
    }
    const lines = changes.map((c) => c.line);
    tell(`${Library.creditOf(paper) || Library.titleOf(paper)}: ${lines.join(" · ")}. Tagged “${CORRECTED_TAG}”.`);
    return [
      `${plural(changes.length, "change")} made to ${Library.titleOf(paper)} [${Library.refOf(paper)}]:`,
      ...lines.map((line) => `- ${line}`),
    ].join("\n");
  });
}

const PERSON = schema(
  {
    role: { type: "string", description: "author, editor, translator, contributor…" },
    last: { type: "string", description: "Family name, or the whole name of an organisation." },
    first: { type: "string", description: "Given name; none for an organisation." },
  },
  ["role", "last"],
);

export function createEditingTools(tell: Tell): Tool[] {
  return [
    {
      name: "item_update",
      title: "Correct a reference",
      description:
        "Corrects one reference's details, at once: its fields, and its authors, editors and others. Read it with paper_details first: each change gives the value there is now, and if one is wrong nothing is changed. Only what the researcher asked for, and only as a source you have read states it. The type, tags, notes and files cannot be changed, nor a person taken out. The answer gives the old values; to undo, change them back.",
      inputSchema: schema(
        {
          paper: PAPER,
          fields: {
            type: "array",
            items: schema(
              {
                field: { type: "string", description: "Its name in paper_details: title, date, pages, DOI, url…" },
                now: { type: "string", description: 'What it holds now, as paper_details gives it; "" when empty.' },
                to: { type: "string", description: 'What it should hold; "" to empty it.' },
              },
              ["field", "now", "to"],
            ),
          },
          creators: {
            type: "array",
            description: "People to correct, their role included. They keep their place in the list.",
            items: schema(
              {
                now: { ...PERSON, description: "The person as they are now; leave out to add one at the end." },
                to: PERSON,
              },
              ["to"],
            ),
          },
        },
        ["paper"],
      ),
      readOnly: false,
      run: (args) => itemUpdate(args, tell),
    },
  ];
}
