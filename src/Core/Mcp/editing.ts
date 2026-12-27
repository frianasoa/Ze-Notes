/**
 * The tool that corrects a reference: its fields, and its authors and editors.
 *
 * Off until the person turns on "Correct references" (`prefs.ts`). It writes nothing in Zotero: what it is
 * given waits in the Corrections window (`../Corrections/`) until the person accepts it, and each change
 * comes with what it is based on, for them to judge it by. Each also says what the record holds now, and
 * one that is wrong about it stops the whole call: a program cannot correct a value it has not read. The
 * type of a reference is left alone: changing it can drop fields.
 *
 * It reaches the collections allowed; with "Correct outside these collections" on, all of My Library.
 */
import Corrections from "../Corrections";
import type { Wanted } from "../Corrections";
import { PEOPLE, personText, webAddress } from "../Corrections/change";
import type { Change, Person, Source } from "../Corrections/change";
import { load } from "../Corrections/store";
import { addingTo, creatorFor, fieldFor } from "./add";
import type { Tell } from "./adding";
import { isObject, PAPER, plural, schema, text, whole } from "./args";
import type { Args } from "./args";
import { fieldName, linesOf, quoted } from "./changes";
import * as Library from "./library";
import { McpPrefs } from "./prefs";
import { ToolError } from "./protocol";
import type { Tool } from "./protocol";

const MAX_VALUE = 20000;
const MAX_ADDRESS = 2000;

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

/** What a change is based on: a web page, a page of the paper's PDF, or both. */
function sourcesOf(paper: any, change: Args, what: string): Source[] {
  const address = text(change, "source_url", MAX_ADDRESS);
  const url = webAddress(address);
  if (address && !url) {
    throw new ToolError(`Nothing was proposed: "${address}" is not a web address such as https://doi.org/10.1000/182.`);
  }
  const sources: Source[] = url ? [{ url }] : [];
  if (change["source_page"] !== undefined) {
    const page = whole(change, "source_page", 1);
    if (!Library.isWithin(paper)) {
      throw new ToolError(
        "Nothing was proposed: this paper is in no collection you may read, its PDF included. Give source_url instead of source_page.",
      );
    }
    if (!Library.hasPdf(paper)) {
      throw new ToolError("Nothing was proposed: this paper has no PDF, so source_page cannot be given.");
    }
    sources.push({ page });
  }
  if (sources.length === 0) {
    throw new ToolError(
      `Nothing was proposed: ${what} needs its source, for the researcher to check: source_url, or source_page for a page of the paper's PDF.`,
    );
  }
  return sources;
}

function fieldChange(paper: any, change: Args): Wanted {
  const type = String(paper.itemType);
  const name = text(change, "field", 60, true);
  const id = fieldFor(type, name);
  const now = valueOf(change, "now");
  const to = valueOf(change, "to");
  const held = String(paper.getField(id) || "").trim();
  // One that paper_details had to cut was never read whole.
  if (Library.isCut(held)) throw new ToolError(`${name} is too long to be changed here: the researcher can in Zotero.`);
  // Compared as paper_details gives it: on one line.
  if (Library.oneLine(held) !== Library.oneLine(now)) {
    throw new ToolError(`Nothing was proposed: ${name} is now ${quoted(held)}, not ${quoted(now)}.`);
  }
  if (!to && id === fieldFor(type, "title")) throw new ToolError("Nothing was proposed: a reference keeps a title.");
  if (to === held) throw new ToolError(`Nothing was proposed: ${name} is ${quoted(to)} already.`);
  const field = String((Zotero as any).ItemFields.getName(id));
  return { field, after: to, sources: sourcesOf(paper, change, name) };
}

/** A person as given, in the form Zotero lists them in. */
function personFrom(paper: any, raw: unknown, what: string): Person {
  if (!isObject(raw)) throw new ToolError(`${what} must be an object with role, last and first.`);
  const role = text(raw, "role", 40, true);
  const first = text(raw, "first", 200);
  const last = text(raw, "last", 400, true);
  creatorFor(String(paper.itemType), { role, first, last });
  return first ? { creatorType: role, firstName: first, lastName: last } : { creatorType: role, name: last };
}

/** The whole list as it would be. Each keeps their place; those without `now` go at the end. */
function peopleChange(paper: any, changes: Args[]): Wanted[] {
  if (changes.length === 0) return [];
  const people: Person[] = paper.getCreatorsJSON();
  const after = [...people];
  const taken = new Set<number>();
  const sources = new Map<string, Source>();
  for (const change of changes) {
    const to = personFrom(paper, change["to"], "to");
    if (change["now"] === undefined) after.push(to);
    else {
      const now = personText(personFrom(paper, change["now"], "now"));
      const at = people.findIndex((p, i) => !taken.has(i) && personText(p) === now);
      if (at < 0) {
        const there = people.map(personText).join("; ") || "nobody";
        throw new ToolError(`Nothing was proposed: there is no ${now}. There is: ${there}.`);
      }
      if (now === personText(to)) throw new ToolError(`Nothing was proposed: ${now} is there already.`);
      taken.add(at);
      after[at] = to;
    }
    for (const source of sourcesOf(paper, change, personText(to))) sources.set(JSON.stringify(source), source);
  }
  return [{ field: PEOPLE, after, sources: [...sources.values()] }];
}

const namesOf = (changes: Change[]): string => changes.map((c) => fieldName(c.field)).join(", ");

const ALLOW_ALL =
  "They can let you in Zotero: Settings, Ze Notes, AI programs (MCP), Correct outside these collections, which needs List whole library on.";

/** The paper, when corrections of it may be proposed. */
async function correctable(ref: string): Promise<any> {
  const paper = await Library.listedPaperOf(ref);
  if (McpPrefs.canEditAll()) return paper;
  if (!Library.isWithin(paper)) {
    throw new ToolError(
      `${Library.titleOf(paper)} [${Library.refOf(paper)}] is in no collection you may read, so it is not corrected from here. Tell the researcher what to correct. ${ALLOW_ALL}`,
    );
  }
  if (McpPrefs.broughtIn().includes(Library.refOf(paper))) {
    throw new ToolError(
      `This paper was added from the researcher's library, where other work may rest on it, so it is not corrected from here. Tell the researcher what to correct. ${ALLOW_ALL}`,
    );
  }
  return paper;
}

async function itemUpdate(args: Args, tell: Tell): Promise<string> {
  if (!McpPrefs.canEdit()) {
    throw new ToolError(
      "The researcher has not let AI programs correct references. They can in Zotero: Settings, Ze Notes, AI programs (MCP), Correct references.",
    );
  }
  const paper = await correctable(text(args, "paper", 40, true));
  const ai = text(args, "ai", 80, true);
  if (!paper.isRegularItem()) throw new ToolError("That is a PDF by itself, not a reference: it has no details.");
  if (!(Zotero as any).Libraries.get(paper.libraryID)?.editable) throw new ToolError("That library cannot be edited.");
  // Not while a correction is being accepted, so that each is held to the value there is.
  return addingTo(paper.libraryID, async () => {
    // Every change is checked before the first is kept: all of them or none.
    const fields = listOf(args, "fields").map((change) => fieldChange(paper, change));
    if (new Set(fields.map((f) => f.field)).size < fields.length) {
      throw new ToolError("Nothing was proposed: a field is there twice.");
    }
    const wanted = [...fields, ...peopleChange(paper, listOf(args, "creators"))];
    if (wanted.length === 0) throw new ToolError("Give fields or creators to change.");
    const earlier = (await load(paper)).flatMap((p) => p.changes).filter((c) => c.state === "waiting");
    const { fresh, waiting, refused } = await Corrections.propose(paper, ai, wanted);
    const rivals = fresh.filter((c) => earlier.some((e) => e.field === c.field));
    const about = `${Library.titleOf(paper)} [${Library.refOf(paper)}]`;
    const count = plural(fresh.length, "correction");
    if (fresh.length) {
      tell(
        `${count} proposed for ${Library.creditOf(paper) || Library.titleOf(paper)}. To review: Tools › Ze Notes › Corrections…`,
      );
    }
    return [
      fresh.length
        ? `${count} waiting for the researcher's review, for ${about}. Nothing is changed in Zotero yet.`
        : `Nothing new to propose for ${about}.`,
      ...fresh.flatMap(linesOf).map((line) => `- ${line}`),
      rivals.length &&
        `Another correction of ${namesOf(rivals)} was waiting already: the researcher will have to choose one.`,
      waiting.length && `Waiting for review already, so not sent again: ${namesOf(waiting)}.`,
      refused.length &&
        `Refused by the researcher before, so not sent again: ${namesOf(refused)}. They can still accept it in the Corrections window, under Done.`,
    ]
      .filter(Boolean)
      .join("\n");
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

const SOURCES = {
  source_url: {
    type: "string",
    description: "The web page that states it, https or http, as direct as possible: the researcher opens it to check.",
  },
  source_page: {
    type: "integer",
    minimum: 1,
    description: "Or the page of the paper's own PDF that states it, as counted by paper_read.",
  },
};

export function createEditingTools(tell: Tell): Tool[] {
  return [
    {
      name: "item_update",
      title: "Propose corrections of a reference",
      description:
        "Proposes corrections of one reference's details: its fields, and its authors, editors and others. Nothing is changed in Zotero until the researcher accepts it there. Read the reference with paper_details first: each change gives the value there is now, and if one is wrong nothing is proposed. Each change needs source_url or source_page: a source you have read that states it, which the researcher opens to judge. Only what the researcher asked for. A paper that library_search finds outside the collections allowed can be corrected only when the researcher has chosen that, and with source_url. Send a paper's corrections together in one call. The type, tags, notes and files cannot be changed, nor a person taken out.",
      inputSchema: schema(
        {
          paper: PAPER,
          ai: {
            type: "string",
            description: "Your own name and model, shown to the researcher, such as Claude Code (claude-opus-5-5).",
          },
          fields: {
            type: "array",
            items: schema(
              {
                field: { type: "string", description: "Its name in paper_details: title, date, pages, DOI, url…" },
                now: { type: "string", description: 'What it holds now, as paper_details gives it; "" when empty.' },
                to: { type: "string", description: 'What it should hold; "" to empty it.' },
                ...SOURCES,
              },
              ["field", "now", "to"],
            ),
          },
          creators: {
            type: "array",
            description:
              "People to correct, their role included. They keep their place in the list, and are accepted or refused together.",
            items: schema(
              {
                now: { ...PERSON, description: "The person as they are now; leave out to add one at the end." },
                to: PERSON,
                ...SOURCES,
              },
              ["to"],
            ),
          },
        },
        ["paper", "ai"],
      ),
      readOnly: false,
      run: (args) => itemUpdate(args, tell),
    },
  ];
}
