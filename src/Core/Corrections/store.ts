/**
 * The corrections proposed for each paper, in Ze-Notes' own database, under `correction/<libraryID>/<key>`.
 *
 * It is not synced: a correction is decided once, on the computer the program runs on, and the corrected
 * reference is what is synced. What was accepted can be told in Zotero too (`record.ts`). What cannot be
 * read is left out, and put aside before the paper's list is written again.
 */
import Prefs from "../Prefs";
import { turns } from "../Reading/turns";
import { isProposal } from "./change";
import type { Proposal } from "./change";

const PREFIX = "correction/";
const ASIDE = "correction-unread/";

/** A paper, by its library and key. */
export interface PaperRef {
  libraryID: number;
  key: string;
}

const placeOf = ({ libraryID, key }: PaperRef): string => `${libraryID}/${key}`;

function parse(raw: unknown): { proposals: Proposal[]; whole: boolean } {
  if (!raw) return { proposals: [], whole: true };
  try {
    const list: unknown = JSON.parse(String(raw));
    if (!Array.isArray(list)) return { proposals: [], whole: false };
    const proposals = list.filter(isProposal);
    return { proposals, whole: proposals.length === list.length };
  } catch {
    return { proposals: [], whole: false };
  }
}

/** The proposals for a paper, oldest first. */
export async function load(paper: PaperRef): Promise<Proposal[]> {
  return parse(await Prefs.get(PREFIX + placeOf(paper))).proposals;
}

/** Every paper with proposals. */
export async function loadAll(): Promise<{ paper: PaperRef; proposals: Proposal[] }[]> {
  const found: Record<string, unknown> = await Prefs.search(PREFIX);
  return Object.entries(found).flatMap(([name, raw]) => {
    const [, libraryID, key] = /^correction\/(\d+)\/(\w+)$/.exec(name) ?? [];
    const { proposals } = parse(raw);
    return libraryID && key && proposals.length ? [{ paper: { libraryID: Number(libraryID), key }, proposals }] : [];
  });
}

const inTurn = turns();

/** Changes a paper's proposals, one change at a time. */
export function update(paper: PaperRef, change: (proposals: Proposal[]) => Proposal[]): Promise<void> {
  const place = placeOf(paper);
  return inTurn(place, async () => {
    const raw = await Prefs.get(PREFIX + place);
    const { proposals, whole } = parse(raw);
    if (!whole) await Prefs.set(`${ASIDE}${place}/${Date.now()}`, String(raw));
    await Prefs.set(PREFIX + place, JSON.stringify(change(proposals)));
  });
}
