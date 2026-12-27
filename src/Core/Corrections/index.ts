/**
 * Corrections that AI programs propose for references: kept until the person accepts or refuses them.
 *
 * Nothing is written in a reference before that. What is accepted for a paper is one save. The old values stay
 * in Ze-Notes' database (`store.ts`) and, for who keeps AI answers in Zotero, in an item of "Ze-Notes AI"
 * (`record.ts`), saved with the reference: both, or neither. The rules are in `change.ts`.
 */
import AiLibrary from "../AiLibrary";
import AiWriter from "../AiLibrary/write";
import { addingTo } from "../Mcp/add";
import { acceptable, CORRECTED_TAG, find, news, PEOPLE, standing } from "./change";
import type { Change, Chosen, Proposal, Source, Standing, Value } from "./change";
import { RECORD_TAG, recordOf, timeOf } from "./record";
import { load, loadAll, update } from "./store";
import type { PaperRef } from "./store";

const Z = Zotero as any;

/** A change as it is proposed, the value there is now left to be read here. */
export interface Wanted {
  field: string;
  after: Value;
  sources: Source[];
}

/** A paper and its proposals, with how each change stands now. */
export interface Paper extends PaperRef {
  title: string;
  /** "Rakoto (2021)" */
  credit: string;
  /** What "Accept all" takes of it. */
  acceptable: Chosen[];
  /** Why nothing can be done with it, such as being in the trash. */
  problem: string;
  proposals: (Omit<Proposal, "changes"> & { changes: (Change & { standing: Standing; held: Value | null })[] })[];
}

export interface AllAccepted {
  changes: number;
  papers: number;
  /** Changes left waiting: their value has changed since, or there are two for one field. */
  left: number;
  failed: { title: string; why: string }[];
}

export function nameOf(field: string): string {
  if (field === PEOPLE) return "Authors and others";
  try {
    return String(Z.ItemFields.getLocalizedString(field)) || field;
  } catch {
    return field;
  }
}

/** What a paper holds in a field; `null` when its type has no such field. */
export function heldIn(paper: any, field: string): Value | null {
  if (field === PEOPLE) return paper.getCreatorsJSON();
  const id: number | false = Z.ItemFields.getID(field);
  if (!id || !Z.ItemFields.isValidForType(id, paper.itemTypeID)) return null;
  return String(paper.getField(id) || "").trim();
}

function put(paper: any, field: string, value: Value): void {
  if (typeof value === "string") paper.setField(field, value);
  else paper.setCreators(value, { strict: true });
}

const itemAt = async ({ libraryID, key }: PaperRef): Promise<any> => {
  await Z.Libraries.get(libraryID)?.waitForDataLoad?.("item");
  return Z.Items.getByLibraryAndKey(libraryID, key) || null;
};

const titleOf = (paper: any): string => String(paper.getDisplayTitle() || "Untitled");

function creditOf(paper: any): string {
  const year = String(paper.getField("date", true, true) || "").slice(0, 4);
  return [paper.getField("firstCreator", true), Number(year) ? `(${year})` : ""].filter(Boolean).join(" ");
}

function problemOf(paper: any): string {
  if (!paper) return "This paper is not in Zotero any more.";
  if (paper.deleted) return "This paper is in the trash.";
  return Z.Libraries.get(paper.libraryID)?.editable ? "" : "This library cannot be changed.";
}

function linkTo({ libraryID, key }: PaperRef): string {
  const group = libraryID === Z.Libraries.userLibraryID ? null : Z.Groups.getGroupIDFromLibraryID(libraryID);
  return `zotero://select/${group ? `groups/${group}` : "library"}/items/${key}`;
}

async function paperAt(ref: PaperRef): Promise<any> {
  const paper = await itemAt(ref);
  const problem = problemOf(paper);
  if (problem) throw new Error(problem);
  return paper;
}

/** The changes chosen, each in a state that allows it and a value that has not moved; else nothing is done. */
function check(proposals: Proposal[], chosen: Chosen[], paper: any, states: string[], fit: Standing[]): Change[] {
  if (chosen.length === 0) throw new Error("No change is chosen.");
  if (new Set(chosen.map(({ field }) => field)).size < chosen.length) {
    throw new Error("Two of these changes are for the same field: choose one.");
  }
  return chosen.map((one) => {
    const change = find(proposals, one);
    if (!change || !states.includes(change.state)) throw new Error(`${nameOf(one.field)} was decided already.`);
    if (!fit.includes(standing(change, heldIn(paper, one.field)))) {
      throw new Error(`${nameOf(one.field)} has changed in Zotero since: nothing was done.`);
    }
    return change;
  });
}

/** Saves a paper with what goes with it. When it fails, the paper goes back to what is in the database. */
async function save(paper: any, work: () => Promise<void>): Promise<void> {
  try {
    await Z.DB.executeTransaction(work);
  } catch (e) {
    await paper.reload(null, true);
    throw e;
  }
}

/**
 * Makes the tags beforehand. Zotero remembers the number of a tag made in a save that then fails, though
 * the tag is gone: until it is restarted, the tag could not be put on anything.
 */
const makeTags = (): Promise<void> =>
  Z.DB.executeTransaction(async () => {
    for (const tag of [CORRECTED_TAG, RECORD_TAG]) await Z.Tags.create(tag);
  });

/** Marks what was done. Zotero has it by then: a failure here must not pass for one of the correction. */
async function mark(ref: PaperRef, change: (proposals: Proposal[]) => Proposal[]): Promise<void> {
  try {
    await update(ref, change);
  } catch (e) {
    Zotero.logError(e as Error);
    throw new Error("It is done in Zotero, but Ze-Notes could not write it in its list.");
  }
}

const isChosen = (chosen: Chosen[], proposal: string, field: string): boolean =>
  chosen.some((c) => c.proposal === proposal && c.field === field);

/** The proposals with the chosen changes remade. */
const remade = (proposals: Proposal[], chosen: Chosen[], make: (change: Change, p: Proposal) => Change): Proposal[] =>
  proposals.map((p) => ({ ...p, changes: p.changes.map((c) => (isChosen(chosen, p.id, c.field) ? make(c, p) : c)) }));

const Corrections = {
  /** Keeps what a program proposes for a paper. Those waiting already, or refused before, are left out. */
  async propose(paper: any, ai: string, wanted: Wanted[]): Promise<ReturnType<typeof news>> {
    const ref: PaperRef = { libraryID: paper.libraryID, key: paper.key };
    const changes = wanted.map(({ field, after, sources }): Change => {
      const before = heldIn(paper, field);
      if (before === null) throw new Error(`This type of reference has no ${field}.`);
      return { field, before, after, sources, state: "waiting" };
    });
    let sorted = news([], []);
    await update(ref, (proposals) => {
      sorted = news(proposals, changes);
      if (sorted.fresh.length === 0) return proposals;
      const id: string = Z.DataObjectUtilities.generateKey();
      return [...proposals, { version: 1, id, date: new Date().toISOString(), ai, changes: sorted.fresh }];
    });
    return sorted;
  },

  /** Writes the changes chosen for one paper: all of them, or none. One refused before can still be taken. */
  accept(ref: PaperRef, chosen: Chosen[]): Promise<void> {
    return addingTo(ref.libraryID, async () => {
      const paper = await paperAt(ref);
      const proposals = await load(ref);
      const changes = check(proposals, chosen, paper, ["waiting", "refused"], ["ready", "there"]);
      const fresh = new Set(changes.filter((c) => standing(c, heldIn(paper, c.field)) === "ready"));
      const now = new Date();
      const records = new Map<string, string>();
      const tagged = !paper.hasTag(CORRECTED_TAG);
      if (fresh.size) {
        const collection = AiLibrary.isOn() ? await AiWriter.ready() : null;
        await makeTags();
        const about = { title: titleOf(paper), credit: creditOf(paper), link: linkTo(ref) };
        await save(paper, async () => {
          for (const change of fresh) put(paper, change.field, change.after);
          paper.addTag(CORRECTED_TAG);
          await paper.save({ skipSelect: true });
          for (const proposal of collection ? proposals : []) {
            const own = proposal.changes.filter((c) => fresh.has(c));
            if (own.length === 0) continue;
            const record = recordOf(about, proposal, own, now, nameOf);
            records.set(proposal.id, await AiWriter.add(collection, record));
          }
        });
      }
      await mark(ref, (list) =>
        remade(list, chosen, (change, { id }) => ({
          ...change,
          // As Zotero keeps it, which can differ by a space: undoing looks for this very value.
          after: heldIn(paper, change.field) ?? change.after,
          state: "accepted",
          decided: now.toISOString(),
          record: records.get(id),
        })).map((p) => (tagged && fresh.size && chosen.some((c) => c.proposal === p.id) ? { ...p, tagged } : p)),
      );
    });
  },

  /** Sets changes aside. They stay in the list, so that they are not proposed again. */
  refuse(ref: PaperRef, chosen: Chosen[]): Promise<void> {
    return update(ref, (proposals) =>
      remade(proposals, chosen, (change) =>
        change.state === "waiting" ? { ...change, state: "refused", decided: new Date().toISOString() } : change,
      ),
    );
  },

  /** Puts back what there was before, for changes accepted that nobody has touched since. */
  undo(ref: PaperRef, chosen: Chosen[]): Promise<void> {
    return addingTo(ref.libraryID, async () => {
      const paper = await paperAt(ref);
      const proposals = await load(ref);
      const changes = check(proposals, chosen, paper, ["accepted"], ["undoable"]);
      const now = new Date();
      const others = proposals.flatMap((p) => p.changes).some((c) => c.state === "accepted" && !changes.includes(c));
      await save(paper, async () => {
        for (const change of changes) put(paper, change.field, change.before);
        // The tag goes with the last correction, unless the person had put it there.
        if (!others && proposals.some((p) => p.tagged)) paper.removeTag(CORRECTED_TAG);
        await paper.save({ skipSelect: true });
        for (const record of new Set(changes.map((c) => c.record))) {
          const names = changes.filter((c) => c.record === record).map((c) => nameOf(c.field));
          if (record) await AiWriter.addLine(record, `Undone ${timeOf(now)}: ${names.join(", ")}`);
        }
      });
      await mark(ref, (list) =>
        remade(list, chosen, (change) => ({ ...change, state: "undone", decided: now.toISOString() })).map((p) =>
          others ? p : { ...p, tagged: false },
        ),
      );
    });
  },

  /** Accepts all that waits and can be, paper by paper: one that fails does not stop the others. */
  async acceptAll(): Promise<AllAccepted> {
    const done: AllAccepted = { changes: 0, papers: 0, left: 0, failed: [] };
    for (const { paper: ref, proposals } of await loadAll()) {
      const waiting = proposals.flatMap((p) => p.changes).filter((c) => c.state === "waiting").length;
      if (waiting === 0) continue;
      const item = await itemAt(ref);
      const problem = problemOf(item);
      const chosen = problem ? [] : acceptable(proposals, (field) => heldIn(item, field));
      try {
        if (problem) throw new Error(problem);
        done.left += waiting - chosen.length;
        if (chosen.length === 0) continue;
        await this.accept(ref, chosen);
        done.changes += chosen.length;
        done.papers += 1;
      } catch (e) {
        done.failed.push({ title: item ? titleOf(item) : ref.key, why: (e as Error).message });
      }
    }
    return done;
  },

  /** Every paper with proposals, and how each change stands now. */
  async list(): Promise<Paper[]> {
    const papers = (await loadAll()).map(async ({ paper: ref, proposals }): Promise<Paper> => {
      const item = await itemAt(ref);
      const problem = problemOf(item);
      return {
        ...ref,
        title: item ? titleOf(item) : ref.key,
        credit: item ? creditOf(item) : "",
        acceptable: problem ? [] : acceptable(proposals, (field) => heldIn(item, field)),
        problem,
        proposals: proposals.map((p) => ({
          ...p,
          changes: p.changes.map((c) => {
            const held = item ? heldIn(item, c.field) : null;
            return { ...c, held, standing: standing(c, held) };
          }),
        })),
      };
    });
    return Promise.all(papers);
  },

  /** How many changes wait. */
  async waiting(): Promise<number> {
    const all = (await loadAll()).flatMap(({ proposals }) => proposals.flatMap((p) => p.changes));
    return all.filter((c) => c.state === "waiting").length;
  },
};

export default Corrections;
