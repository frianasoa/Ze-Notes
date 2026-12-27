/**
 * The tools that add to the library and sort it: a reference, an RIS file's references, a paper's
 * PDF, a collection, papers put in one or moved from one to another.
 *
 * Off until the person turns on "Add and organise" (`prefs.ts`), and only within the collections
 * allowed. None deletes anything: `add.ts` does the work, this reads what is asked and says what was
 * done.
 */
import AiLibrary from "../AiLibrary";
import {
  addingTo,
  attachPdf,
  baseOf,
  collectionIn,
  compare,
  described,
  firstWords,
  lookUp,
  missingIn,
  putPapers,
  readRis,
  resembling,
  saveReferences,
} from "./add";
import type { Compared, Near, Reference } from "./add";
import { COLLECTION, isObject, PAPER, plural, schema, text, whole } from "./args";
import type { Args } from "./args";
import * as Library from "./library";
import { McpPrefs } from "./prefs";
import { ToolError } from "./protocol";
import type { Tool } from "./protocol";
import { take } from "./text";

/** References saved in one call: their list then fits in one answer. */
const MAX_REFERENCES = 100;
const MAX_MOVED = 100;
const MAX_NEAR = 3;
/** A value shown so that it is known: the program has the whole of it. */
const MAX_SHOWN = 200;

/** Tells the person, in Zotero, what was added. */
export type Tell = (message: string) => void;

function allowed(): void {
  if (McpPrefs.canAdd()) return;
  throw new ToolError(
    "The researcher has not let AI programs add to the library. They can in Zotero: Settings, Ze Notes, AI programs (MCP), Add and organise.",
  );
}

/** "Blokker et al. (2023): Title", for a reference that is not an item yet. */
function nameOf(reference: Reference): string {
  const names = ((reference["creators"] ?? []) as any[]).map((c) => c.lastName ?? c.name).filter(Boolean);
  const year = /\b(1[5-9]|20)\d\d\b/.exec(baseOf(reference, "date"))?.[0];
  const credit = [names[0] ? `${names[0]}${names.length > 1 ? " et al." : ""}` : "", year ? `(${year})` : ""];
  return [credit.filter(Boolean).join(" "), baseOf(reference, "title") || "Untitled"].filter(Boolean).join(": ");
}

const shortened = (value: string): string => {
  const line = Library.oneLine(value);
  return line.length > MAX_SHOWN ? `${line.slice(0, MAX_SHOWN)}…` : line;
};

/** Lines on what a new reference looks like, for the researcher to judge. */
function nearLines(near: Near[], first: number): string[] {
  const lines = near.flatMap((one) => {
    if ("place" in one) return [`number ${first + one.place} of this list (${one.how})`];
    if (AiLibrary.isRecord(one.item)) return [];
    if (!Library.isWithin(one.item) && !Library.isListed(one.item)) {
      return [`one in the library, outside the collections you may use (${one.how})`];
    }
    const name = [Library.creditOf(one.item), Library.titleOf(one.item)].filter(Boolean).join(": ");
    return [`${shortened(name)} [${Library.refOf(one.item)}] (${one.how})`];
  });
  return [...new Set(lines)].slice(0, MAX_NEAR).map((line) => `   looks like ${line}`);
}

/** Lines on what a reference would fill in the one there is; none for one whose details may not be given. */
function missingLines(compared: Compared): string[] {
  if (compared.status !== "held" || !(Library.isWithin(compared.item) || Library.isListed(compared.item))) return [];
  return missingIn(compared.item, compared.reference).map(
    ([name, value]) => `   empty there, given here: ${name}: ${shortened(value)}`,
  );
}

/** What became of one reference, told in some lines. */
interface Told {
  fresh: boolean;
  near: boolean;
  lines: string;
}

/**
 * Saves what is new of these references, and says what became of each, numbered from `first`. A check saves
 * nothing, and says more: what the new ones look like, and what those there already lack.
 */
async function add(
  references: Reference[],
  collection: any,
  tell: Tell,
  { onlyCheck = false, withMissing = false, first = 1 } = {},
): Promise<Told[]> {
  return addingTo(collection.libraryID, async () => {
    const compared = await compare(references, collection.libraryID);
    const fresh = compared.filter((c) => c.status === "new").map((c) => c.reference);
    const items = fresh.length && !onlyCheck ? await saveReferences(fresh, collection) : [];
    const keys = new Map(fresh.map((r, i) => [r, items[i]]));
    if (items.length) tell(`${plural(items.length, "reference")} added to ${collection.name}, tagged “added by AI”.`);
    const near = onlyCheck ? await resembling(compared, collection.libraryID) : new Map<Reference, Near[]>();
    return compared.map((c, i) => {
      const looksLike = nearLines(near.get(c.reference) ?? [], first);
      const lines = [
        `${first + i}. ${nameOf(c.reference)}: ${whatBecame(c, keys.get(c.reference))}`,
        ...looksLike,
        ...(withMissing ? missingLines(c) : []),
      ];
      return { fresh: c.status === "new", near: looksLike.length > 0, lines: lines.join("\n") };
    });
  });
}

function whatBecame(compared: Compared, item: any): string {
  if (compared.status === "repeated") return "left out, the same as one above.";
  if (compared.status === "new") return item ? `added [${Library.refOf(item)}].` : "new.";
  const ref = Library.refOf(compared.item);
  if (Library.isWithin(compared.item)) return `left out, there already [${ref}].`;
  return Library.isListed(compared.item)
    ? `left out, in the library already [${ref}]. papers_add can put it in this collection.`
    : "left out, in the library already but outside the collections you may use. The researcher can put it in this one.";
}

function creatorsFrom(raw: unknown): { role: string; first: string; last: string }[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || !raw.every(isObject)) throw new ToolError("creators must be a list of objects.");
  return raw.map((c) => ({
    role: text(c, "role", 40) || "author",
    first: text(c, "first", 200),
    last: text(c, "last", 400, true),
  }));
}

function referenceFrom(raw: unknown): Reference {
  if (!isObject(raw)) throw new ToolError("item must be an object.");
  const fields = raw["fields"];
  if (!isObject(fields)) throw new ToolError("item needs fields, with at least a title.");
  const clean = Object.fromEntries(Object.keys(fields).map((name) => [name, text(fields, name, 20000)]));
  const type = text(raw, "type", 40, true);
  if (!baseOf({ ...clean, itemType: type }, "title")) throw new ToolError("item needs a title in its fields.");
  return described(type, clean, creatorsFrom(raw["creators"]));
}

async function itemAdd(args: Args, tell: Tell): Promise<string> {
  allowed();
  const collection = await Library.collectionOf(text(args, "collection", 40, true));
  const identifier = text(args, "identifier", 300);
  if (Boolean(identifier) === (args["item"] !== undefined)) throw new ToolError("Give either identifier or item.");
  const reference = identifier ? await lookUp(identifier) : referenceFrom(args["item"]);
  const [told] = await add([reference], collection, tell, { withMissing: true });
  return told!.lines.replace(/^1\. /, "");
}

async function risImport(args: Args, tell: Tell): Promise<string> {
  allowed();
  const collection = await Library.collectionOf(text(args, "collection", 40, true));
  const file = text(args, "file", 1000);
  const ris = text(args, "ris", 1_000_000);
  if (Boolean(file) === Boolean(ris)) throw new ToolError("Give either file or ris.");
  const onlyCheck = args["only_check"] === true;
  const start = whole(args, "start", 1);
  const all = await readRis(file ? { file } : { ris });
  if (start > all.length) throw new ToolError(`There are only ${plural(all.length, "reference")}.`);
  const references = all.slice(start - 1, start - 1 + MAX_REFERENCES);
  const told = await add(references, collection, tell, { onlyCheck, withMissing: onlyCheck, first: start });
  // A check says more of each, so fewer may fit. What was added is always told whole: its keys are needed.
  const shown = onlyCheck ? told.slice(0, take(told.map((t) => t.lines))) : told;
  const end = start - 1 + shown.length;
  const fresh = shown.filter((t) => t.fresh).length;
  const near = shown.filter((t) => t.near).length;
  const head = onlyCheck
    ? `Checked only, nothing added. ${fresh} of ${plural(shown.length, "reference")} would be.`
    : `${fresh} of ${plural(shown.length, "reference")} added to ${collection.name}.`;
  const doubt = near
    ? ` ${near} of them ${near === 1 ? "looks" : "look"} like another one: ask the researcher before adding.`
    : "";
  const lines = shown.map((t) => t.lines).join("\n");
  const more =
    end < all.length ? `\n\n(${start} to ${end} of ${all.length}. For more, ask again with start ${end + 1}.)` : "";
  return `${head}${doubt}\n${lines}${more}`;
}

async function pdfAttach(args: Args, tell: Tell): Promise<string> {
  allowed();
  const paper = await Library.paperOf(text(args, "paper", 40, true));
  const path = text(args, "file", 1000, true);
  // One at a time, for the same reason: a second call for this paper must see the PDF of the first.
  const { attachment, zotmoov } = await addingTo(paper.libraryID, () => attachPdf(paper, path));
  const name = attachment.attachmentFilename;
  tell(`PDF added to ${Library.creditOf(paper) || Library.titleOf(paper)}: ${name}`);
  const words = await firstWords(attachment);
  return [
    `PDF added to ${Library.titleOf(paper)} [${Library.refOf(paper)}] as ${name}. The original file is still where it was.`,
    zotmoov === "done" ? "ZotMoov has filed it in the researcher's folder." : "",
    zotmoov === "waiting"
      ? "ZotMoov has not filed it yet, perhaps because Zotero is syncing. Propose no highlights for this paper until it has: they would be lost from the Reading pass window."
      : "",
    words
      ? `It begins: “${words}”\nCheck that this is the right paper; if not, tell the researcher, who can delete it.`
      : "It has no text to read: it may be a scan without OCR.",
  ]
    .filter(Boolean)
    .join("\n");
}

async function collectionAdd(args: Args, tell: Tell): Promise<string> {
  allowed();
  const parent = await Library.collectionOf(text(args, "inside", 40, true));
  const name = text(args, "name", 200, true);
  const { collection, made } = await addingTo(parent.libraryID, () => collectionIn(parent, name));
  const where = `${Library.pathOf(collection)} [${Library.refOf(collection)}]`;
  if (!made) return `There already: ${where}. Nothing was made.`;
  tell(`Collection made: ${Library.pathOf(collection)}`);
  return `Made: ${where}.`;
}

function refsFrom(args: Args): string[] {
  const refs = args["papers"];
  if (!Array.isArray(refs) || refs.length === 0 || !refs.every((r) => typeof r === "string")) {
    throw new ToolError("papers must be a list of papers' keys.");
  }
  if (refs.length > MAX_MOVED) throw new ToolError(`At most ${MAX_MOVED} papers at a time.`);
  return refs as string[];
}

async function papersAdd(args: Args, tell: Tell): Promise<string> {
  allowed();
  const to = await Library.collectionOf(text(args, "to", 40, true));
  const refs = refsFrom(args);
  return addingTo(to.libraryID, async () => {
    // Every key is looked at before anything is added: one that is wrong stops the whole call.
    const papers = new Map<number, any>();
    for (const ref of refs) {
      const paper = await Library.listedPaperOf(ref);
      if (paper.libraryID !== to.libraryID) throw new ToolError("Papers can only be added within one library.");
      papers.set(paper.id, paper);
    }
    const fresh = [...papers.values()].filter((p) => !p.getCollections().includes(to.id));
    if (fresh.length) {
      // Noted first: once in the collection, nothing else tells them from the papers that were there.
      const outside = fresh.filter((p) => !Library.isWithin(p));
      if (outside.length) McpPrefs.addBroughtIn(outside.map(Library.refOf));
      await putPapers(fresh, to);
      tell(`${plural(fresh.length, "paper")} of your library added to ${to.name}.`);
    }
    const held = papers.size - fresh.length;
    return [
      `${plural(fresh.length, "paper")} added to ${Library.pathOf(to)}. Nothing was copied, or taken out of another collection.`,
      held ? `${plural(held, "paper")} there already.` : "",
    ]
      .filter(Boolean)
      .join("\n");
  });
}

async function papersMove(args: Args, tell: Tell): Promise<string> {
  allowed();
  const from = await Library.collectionOf(text(args, "from", 40, true));
  const to = await Library.collectionOf(text(args, "to", 40, true));
  if (from.id === to.id) throw new ToolError("from and to are the same collection.");
  if (from.libraryID !== to.libraryID) throw new ToolError("Papers can only be moved within one library.");
  const refs = refsFrom(args);
  return addingTo(to.libraryID, async () => {
    // Every key is looked at before anything moves: one that is wrong stops the whole call.
    const papers = new Map<number, any>();
    for (const ref of refs) {
      const paper = await Library.paperOf(ref);
      papers.set(paper.id, paper);
    }
    const here = [...papers.values()].filter((p) => p.getCollections().includes(from.id));
    const elsewhere = [...papers.values()].filter((p) => !here.includes(p));
    if (here.length) {
      await putPapers(here, to, from);
      tell(`${plural(here.length, "paper")} moved from ${from.name} to ${to.name}.`);
    }
    return [
      `${plural(here.length, "paper")} moved from ${Library.pathOf(from)} to ${Library.pathOf(to)}.`,
      ...elsewhere.map(
        (p) =>
          `Not moved, as it is not in ${from.name} itself: ${Library.creditOf(p) || Library.titleOf(p)} [${Library.refOf(p)}], in ${Library.placesOf(p).join(", ")}.`,
      ),
    ].join("\n");
  });
}

const FILE = "full path on this computer";

export function createAddingTools(tell: Tell): Tool[] {
  return [
    {
      name: "item_add",
      title: "Add a reference",
      description:
        "Adds one reference to a collection. Give its DOI, ISBN, PMID or arXiv ID whenever it has one: Zotero then looks up the details. Otherwise give the details yourself, only as a source you have read states them; leave out what you do not know. A reference in the library already is not added again.",
      inputSchema: schema(
        {
          collection: COLLECTION,
          identifier: { type: "string", description: "A DOI, ISBN, PMID or arXiv ID." },
          item: {
            ...schema(
              {
                type: {
                  type: "string",
                  description: "Zotero's type: journalArticle, book, bookSection, thesis, report…",
                },
                fields: {
                  type: "object",
                  additionalProperties: { type: "string" },
                  description:
                    "Zotero's fields by name: title, date, publicationTitle, volume, issue, pages, DOI, publisher, place, url, language, abstractNote… title is needed.",
                },
                creators: {
                  type: "array",
                  items: schema(
                    {
                      last: { type: "string", description: "Family name, or the whole name of an organisation." },
                      first: { type: "string", description: "Given name; none for an organisation." },
                      role: { type: "string", description: "author by default; editor, translator…" },
                    },
                    ["last"],
                  ),
                },
              },
              ["type", "fields"],
            ),
            description: "The details, when there is no identifier.",
          },
        },
        ["collection"],
      ),
      readOnly: false,
      online: true,
      run: (args) => itemAdd(args, tell),
    },
    {
      name: "ris_import",
      title: "Import RIS",
      description: `Adds the references of an RIS file to a collection, at most ${MAX_REFERENCES} at a time, and gives each one's key, to add its PDF with pdf_attach. Those in the library already are left out, so it can be run again safely. Links to files in the RIS are not followed.`,
      inputSchema: schema(
        {
          collection: COLLECTION,
          file: { type: "string", description: `The RIS file's ${FILE}.` },
          ris: { type: "string", description: "Or the RIS text itself." },
          start: { type: "integer", minimum: 1, description: "The reference to start from, 1 by default." },
          only_check: {
            type: "boolean",
            description:
              "True to see what would be added, without adding. It also tells which new ones look like one there is, such as another edition, and what those there already have empty that this RIS gives.",
          },
        },
        ["collection"],
      ),
      readOnly: false,
      run: (args) => risImport(args, tell),
    },
    {
      name: "pdf_attach",
      title: "Add a paper's PDF",
      description:
        "Adds a PDF on this computer to a reference that has none, named and filed as the researcher's Zotero does (ZotMoov included, which takes some seconds). One PDF a call. The answer gives the PDF's first words: check that it is the right paper.",
      inputSchema: schema({ paper: PAPER, file: { type: "string", description: `The PDF's ${FILE}.` } }, [
        "paper",
        "file",
      ]),
      readOnly: false,
      run: (args) => pdfAttach(args, tell),
    },
    {
      name: "collection_add",
      title: "Make a collection",
      description:
        "Makes a collection inside one that is allowed, to sort papers by kind. When there is one of that name there already, it gives its key and makes none.",
      inputSchema: schema(
        {
          inside: { type: "string", description: "The key of the collection to make it in." },
          name: { type: "string", description: "Its name, in the manner of those there are." },
        },
        ["inside", "name"],
      ),
      readOnly: false,
      run: (args) => collectionAdd(args, tell),
    },
    {
      name: "papers_add",
      title: "Add papers to a collection",
      description: `Puts papers that are in the library already in a collection, at most ${MAX_MOVED} at a time: from another collection allowed, or from library_search. Nothing is copied or taken out: it is the same record, with its PDF, notes and highlights, in one more collection. Only papers the work needs: no tool takes them out again.`,
      inputSchema: schema(
        {
          papers: { type: "array", minItems: 1, maxItems: MAX_MOVED, items: PAPER },
          to: { type: "string", description: "The key of the collection to put them in." },
        },
        ["papers", "to"],
      ),
      readOnly: false,
      run: (args) => papersAdd(args, tell),
    },
    {
      name: "papers_move",
      title: "Move papers",
      description: `Moves papers from one collection to another, at most ${MAX_MOVED} at a time, with their PDFs, notes and highlights. Any other collection they are in stays. The researcher's own papers: only when they asked for it. To undo, move them back.`,
      inputSchema: schema(
        {
          papers: { type: "array", minItems: 1, maxItems: MAX_MOVED, items: PAPER },
          from: { type: "string", description: "The key of the collection they are in now." },
          to: { type: "string", description: "The key of the collection to put them in." },
        },
        ["papers", "from", "to"],
      ),
      readOnly: false,
      run: (args) => papersMove(args, tell),
    },
  ];
}
