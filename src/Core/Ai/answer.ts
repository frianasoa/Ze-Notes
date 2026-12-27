/**
 * An AI's answer as it is kept in a note. Pure.
 */
import { tohtml } from "../Chat/markdown";

/** An answer that is HTML from end to end, as a prompt can ask for it. */
const HTML = /^<(p|div|h[1-6]|ul|ol|table|blockquote|pre|b|i|u|strong|em|span)\b[^>]*>[^]*<\/[a-z][a-z1-6]*>$/i;
/** Small tags that AIs write in the middle of Markdown, such as CO<sub>2</sub>, but for those shown as code. */
const SMALL = /&lt;(sub|sup|b|i|u|strong|em)&gt;((?:(?!&lt;)[^<])*)&lt;\/\1&gt;(?![^<]*<\/code>)/g;

/** Made smaller: a title of the first level fills a cell of the table by itself. */
const HEADINGS = /<(\/?)h([1-6])>/g;

/** All the texts of an answer: a service can give several. */
export const textOf = (data: unknown): string =>
  [data]
    .flat()
    .map((text) => String(text ?? ""))
    .join("\n\n")
    .trim();

/** The HTML of a note, from an answer in Markdown. What is in [[ ]] stays, as it makes the parts of a note. */
export function notehtml(answer: string): string {
  if (HTML.test(answer)) return answer;
  // Numbers in square brackets are sources only in "Ask AI"
  const html = tohtml(answer).replace(/<span data-notfound[^>]*>([^<]*)<\/span>/g, "$1");
  return html.replace(SMALL, "<$1>$2</$1>").replace(HEADINGS, (_, end, level) => `<${end}h${level === "1" ? 3 : 4}>`);
}
