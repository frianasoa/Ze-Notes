/**
 * A chat written for elsewhere: an answer for the clipboard or a note, a whole chat in Markdown. Pure.
 */
import type { Piece } from "../../Core/Chat/context";
import type { Contents, Message, SentData } from "../../Core/Chat/store";

type Sources = Map<number, Piece>;

/** The title of the answer's part in a note: such parts are known as an AI's, and left out of the next questions. */
const PART = "[[AI output on this question]]";

const escape = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const dateOf = ({ date }: Pick<Message, "date">): string => new Date(date).toLocaleString();

/** "Claude · claude-sonnet-4-6 · 26/12/2026, 14:03:27" */
export const byline = (name: string, answer: Pick<Message, "model" | "date">): string =>
  [name, answer.model, dateOf(answer)].filter(Boolean).join(" · ");

/** "Rakoto (2021) · Method" */
export const nameOf = ({ source, column }: Pick<Piece, "source" | "column">): string =>
  [source, column].filter(Boolean).join(" · ") || "Words chosen";

/** What a question was about, as it was said to the AI; "" when nothing of the table was chosen. */
export function aboutOf(sent: SentData | undefined): string {
  const about = /(?:^|\n)About: ([^\n]*)\.$/.exec(sent?.text ?? "")?.[1] ?? "";
  const names = about.replace(/, that is \[[\]\d, [-]*$/, "");
  return names === "nothing chosen in the table" ? "" : names;
}

/** The numbers an answer cites, each once. `html` is as `Chat.tohtml` gives it. */
function citedIn(html: string): number[] {
  const cited = [...html.matchAll(/ data-(?:source|notfound)="(\d+)"/g)].map(([, number]) => Number(number));
  return [...new Set(cited)].sort((a, b) => a - b);
}

/** "[3] Rakoto (2021) · Method" */
function numbered(number: number, sources: Sources): string {
  const source = sources.get(number);
  return `[${number}] ${source ? nameOf(source) : "source not found"}`;
}

/** An answer's sources named, each once. */
export const sourcesOf = (html: string, sources: Sources): string[] =>
  citedIn(html).map((number) => numbered(number, sources));

/** Without the marks that only the panel can follow. */
const unlinked = (html: string): string =>
  html.replace(/<a data-source="\d+">([^<]*)<\/a>/g, "$1").replace(/<span data-notfound[^>]*>([^<]*)<\/span>/g, "$1");

/** Without the signs that have a meaning of their own in a note: the title of a part, and what is hidden. */
const unmarked = (html: string): string => html.replace(/\[(?=\[)/g, "[ ").replace(/&lt;(?=&lt;)/g, "&lt; ");

const sourcesline = (html: string, sources: Sources): string => {
  const cited = sourcesOf(html, sources);
  return cited.length > 0 ? `<p>Sources: ${escape(cited.join("; "))}</p>` : "";
};

/** An answer for the clipboard, with its sources named. */
export function tocopy(text: string, html: string, sources: Sources): { text: string; html: string } {
  const cited = sourcesOf(html, sources);
  return {
    text: cited.length > 0 ? `${text}\n\nSources: ${cited.join("; ")}` : text,
    html: unlinked(html) + sourcesline(html, sources),
  };
}

/**
 * A note: the question, the answer, what it cites, then who answered and when. `linkof` gives where Zotero shows a
 * source, or "": the chat can be deleted, and the note still leads there.
 */
export function tonote(
  question: string,
  html: string,
  sources: Sources,
  by: string,
  linkof: (piece: Piece) => string,
): string {
  const linked = (number: number, shown: string): string => {
    const source = sources.get(number);
    const link = source ? linkof(source) : "";
    return link ? `<a href="${escape(link)}">${shown}</a>` : shown;
  };
  const cited = citedIn(html).map((number) => linked(number, escape(numbered(number, sources))));
  const line = cited.length > 0 ? `<p>Sources: ${cited.join("; ")}</p>` : "";
  const text = html.replace(/<a data-source="(\d+)">([^<]*)<\/a>/g, (_, number, mark) => linked(Number(number), mark));
  const asked = `<strong>${escape(question).replace(/\n/g, "<br />")}</strong></p>`;
  const answered = [asked, unlinked(text), line].filter(Boolean).join("\n");
  return `<p>${PART} ${unmarked(answered)}\n<p><em>${escape(by)}</em></p>`;
}

/** A whole chat, in Markdown. */
export function tomarkdown(contents: Contents, table: string, sources: Sources, ainame: (id: string) => string) {
  const { chat, messages, data } = contents;
  const parts = [`# ${chat.title || "Chat"}`, `Table: ${table}`];
  const cited = new Set<number>();
  for (const message of messages) {
    const { role, position, text, state, error } = message;
    if (role === "question") {
      const about = aboutOf(data[message.data]);
      parts.push(`## Question ${position}`, text, ...(about ? [`About: ${about}`] : []));
      continue;
    }
    parts.push(`### ${byline(ainame(message.ai), message)}`);
    if (text) parts.push(text);
    if (error) parts.push(`> ${error.replace(/\n/g, "\n> ")}`);
    else if (state === "waiting") parts.push("> Still waiting for this answer.");
    for (const [, numbers] of text.matchAll(/\[(\d+(?: *[,;–-] *\d+)*)\]/g)) {
      for (const number of numbers.match(/\d+/g) ?? []) cited.add(Number(number));
    }
  }
  const named = [...cited].sort((a, b) => a - b).flatMap((number) => sources.get(number) ?? []);
  if (named.length > 0) {
    parts.push("## Sources", named.map((piece) => `- [${piece.number}] ${nameOf(piece)}`).join("\n"));
  }
  return `${parts.join("\n\n")}\n`;
}
