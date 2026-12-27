/**
 * An answer as an AI writes it, in Markdown, made into HTML that the table's page can show. Pure.
 *
 * Only what AIs commonly write is known; anything else, HTML included, shows as the text it is. The page is XHTML,
 * so what comes out is well-formed. Nothing in it runs or is loaded: a picture is only a link to it.
 */
import sanitizeHtml from "sanitize-html";

/** As in `../Utils.ts`: the signs XHTML refuses. */
export const NOT_XML = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;

/** Lists and quotes inside others: deeper ones are shown as text. */
const MAX_DEPTH = 8;

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}> ?/;
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)(?=\S)/;
/** The line under the titles of a table. */
const UNDER_TITLES = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

const ADDRESS = String.raw`https?:\/\/(?:[^\s<>()]|\([^\s<>()]*\))+`;
/** What has a meaning inside a line, the first found first. */
const INLINE = new RegExp(
  [
    String.raw`\\(?<escaped>[!-/:-@[-\`{-~])`,
    "(?<!`)(?<ticks>`+)(?!`)(?<code>[\\s\\S]*?[^`])\\k<ticks>(?!`)",
    String.raw`!?\[(?<label>(?:[^[\]\\]|\\.|\[[^[\]]*\])*)\]\([ \t]*<?(?<url>${ADDRESS})>?(?:[ \t]+"[^"\n]*")?[ \t]*\)`,
    String.raw`\[(?<numbers>\d+(?:[ ]*[,;–-][ ]*\d+)*)\]`,
    String.raw`<(?<address>${ADDRESS})>`,
    String.raw`(?<bare>${ADDRESS})`,
    String.raw`(?<br><br[ ]*/?>)`,
    String.raw`\*\*(?=\S)(?<strong>[\s\S]*?\S)\*\*(?!\*)`,
    String.raw`(?<!\w)__(?=\S)(?<strong2>[\s\S]*?\S)__(?!\w)`,
    String.raw`\*(?=[^\s*])(?<em>(?:\*\*[^*]+\*\*|[^*])*?[^\s*]|(?:\*\*[^*]+\*\*|[^*])*?\*\*)\*(?!\*)`,
    String.raw`(?<!\w)_(?=[^\s_])(?<em2>[^_]*?[^\s_])_(?!\w)`,
    String.raw`~~(?=\S)(?<del>[\s\S]*?\S)~~`,
  ].join("|"),
  "g",
);

export const escape = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Known = (number: number) => boolean;

/** `[3]`, or `[3, 5]`: a mark for each number, which the panel makes a link to what was sent under it. */
const sources = (numbers: string, isknown: Known): string =>
  numbers.replace(/\d+/g, (number) =>
    isknown(Number(number))
      ? `<a data-source="${Number(number)}">[${number}]</a>`
      : `<span data-notfound="${Number(number)}" title="Source not found">[${number}]</span>`,
  );

/** The text of a line or paragraph. Without `isknown` it is a link's own text, where there is no other link. */
function inline(text: string, isknown?: Known): string {
  let html = "";
  let at = 0;
  for (const match of text.matchAll(INLINE)) {
    const found = match.groups!;
    html += escape(text.slice(at, match.index));
    at = match.index + match[0].length;
    const strong = found.strong ?? found.strong2;
    const em = found.em ?? found.em2;
    if (found.escaped) html += escape(found.escaped);
    else if (found.code) html += `<code>${escape(found.code.replace(/^ (.*\S.*) $/, "$1"))}</code>`;
    else if (found.br) html += "<br />";
    else if (strong) html += `<strong>${inline(strong, isknown)}</strong>`;
    else if (em) html += `<em>${inline(em, isknown)}</em>`;
    else if (found.del) html += `<del>${inline(found.del, isknown)}</del>`;
    else if (!isknown) html += escape(match[0]);
    else if (found.numbers) html += sources(found.numbers, isknown);
    else if (found.url) html += `<a href="${escape(found.url)}">${inline(found.label || found.url)}</a>`;
    else {
      // The sign that ends a sentence is not of an address without brackets
      const [, url, rest] = found.address ? ["", found.address, ""] : /^(.*?)([.,;:!?'"*_~]*)$/.exec(found.bare)!;
      html += `<a href="${escape(url)}">${escape(url)}</a>${escape(rest)}`;
    }
  }
  return html + escape(text.slice(at));
}

/** The cells of a table's line. `\|` is a sign of the text, and so is what is between backticks. */
function cellsOf(line: string): string[] {
  const cells = [""];
  for (const [part] of line.trim().matchAll(/\\\||`[^`]*`|\||[^|\\`]+|[\\`]/g)) {
    if (part === "|") cells.push("");
    else cells[cells.length - 1] += part === "\\|" ? "|" : part;
  }
  if (!cells[0].trim()) cells.shift();
  if (cells.length > 1 && !cells[cells.length - 1].trim()) cells.pop();
  return cells.map((cell) => cell.trim());
}

const istable = (lines: string[], at: number): boolean =>
  lines[at].includes("|") &&
  UNDER_TITLES.test(lines[at + 1] ?? "") &&
  cellsOf(lines[at]).length === cellsOf(lines[at + 1]).length;

/** Whether a paragraph ends before this line. */
const starts = (lines: string[], at: number): boolean =>
  !lines[at].trim() ||
  [FENCE, HEADING, RULE, QUOTE].some((form) => form.test(lines[at])) ||
  // As a year at the beginning of a line is no list
  (ITEM.test(lines[at]) && !/^[ \t]*\d{2,}[.)]/.test(lines[at])) ||
  istable(lines, at);

const indentOf = (line: string): number => /^[ \t]*/.exec(line)![0].replace(/\t/g, "    ").length;

/** A list from the line `at`, and the line after it. What is more to the right than an item's sign is inside it. */
function list(lines: string[], at: number, isknown: Known, depth: number): [string, number] {
  const [, , sign] = ITEM.exec(lines[at])!;
  const indent = indentOf(lines[at]);
  const isnumbered = /\d/.test(sign);
  const items: string[] = [];
  let next = at;
  while (next < lines.length) {
    const item = ITEM.exec(lines[next]);
    if (!item || indentOf(lines[next]) > indent + 1 || /\d/.test(item[2]) !== isnumbered) break;
    const inside = [lines[next].slice(item[0].length)];
    let isloose = false;
    for (next++; next < lines.length; next++) {
      const line = lines[next];
      if (!line.trim()) {
        // Only what follows tells whether the item goes on
        const after = lines.slice(next).find((other) => other.trim());
        if (after === undefined || indentOf(after) <= indent) break;
        isloose = true;
      } else if (indentOf(line) <= indent && (ITEM.test(line) || starts(lines, next))) break;
      // Its own lines keep how far they are from one another
      inside.push(line.replace(/\t/g, "    ").replace(new RegExp(`^ {0,${item[0].length}}`), ""));
    }
    const html = blocks(inside, isknown, depth + 1);
    items.push(`<li>${isloose ? html : html.replace(/^<p>([\s\S]*?)<\/p>/, "$1")}</li>`);
    // A blank line between two items does not end the list
    const following = lines.findIndex((line, index) => index >= next && line.trim() !== "");
    if (following > next && ITEM.test(lines[following]) && Math.abs(indentOf(lines[following]) - indent) < 2) {
      next = following;
    }
  }
  const start = isnumbered && parseInt(sign) !== 1 ? ` start="${parseInt(sign)}"` : "";
  return [isnumbered ? `<ol${start}>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`, next];
}

function blocks(lines: string[], isknown: Known, depth = 0): string {
  const paragraph = (text: string[]): string =>
    `<p>${inline(text.map((line) => line.trim()).join("\n"), isknown).replace(/\n/g, "<br />")}</p>`;
  if (depth > MAX_DEPTH) return paragraph(lines);
  let html = "";
  let at = 0;
  while (at < lines.length) {
    const line = lines[at];
    const fence = FENCE.exec(line)?.[1];
    const heading = HEADING.exec(line);
    if (!line.trim()) {
      at++;
    } else if (fence) {
      // Without its end, the answer was cut off in it
      const end = lines.findIndex(
        (other, index) => index > at && other.trim().startsWith(fence) && !/[^`~\s]/.test(other),
      );
      const code = lines.slice(at + 1, end < 0 ? undefined : end);
      html += `<pre><code>${escape(code.join("\n"))}</code></pre>`;
      at = end < 0 ? lines.length : end + 1;
    } else if (heading) {
      const level = heading[1].length;
      html += `<h${level}>${inline(heading[2], isknown)}</h${level}>`;
      at++;
    } else if (RULE.test(line)) {
      html += "<hr />";
      at++;
    } else if (QUOTE.test(line)) {
      const from = at;
      while (at < lines.length && QUOTE.test(lines[at])) at++;
      const quoted = lines.slice(from, at).map((other) => other.replace(QUOTE, ""));
      html += `<blockquote>${blocks(quoted, isknown, depth + 1)}</blockquote>`;
    } else if (ITEM.test(line)) {
      const [items, next] = list(lines, at, isknown, depth);
      html += items;
      at = next;
    } else if (istable(lines, at)) {
      const titles = cellsOf(line);
      html += `<table><thead><tr>${titles.map((cell) => `<th>${inline(cell, isknown)}</th>`).join("")}</tr></thead><tbody>`;
      for (at += 2; at < lines.length && lines[at].includes("|"); at++) {
        const cells = cellsOf(lines[at]);
        const row = Array.from({ length: Math.max(titles.length, cells.length) }, (_, index) => cells[index] ?? "");
        html += `<tr>${row.map((cell) => `<td>${inline(cell, isknown)}</td>`).join("")}</tr>`;
      }
      html += "</tbody></table>";
    } else {
      const from = at++;
      while (at < lines.length && !starts(lines, at)) at++;
      html += paragraph(lines.slice(from, at));
    }
  }
  return html;
}

/** `isknown` tells whether a number was sent: an answer can cite one that was not. */
export function tohtml(markdown: string, isknown: Known = () => false): string {
  const html = blocks(markdown.replace(/\r\n?/g, "\n").replace(NOT_XML, "").split("\n"), isknown);
  // All of it was made above, with its texts escaped; this is for what may have been missed there
  return sanitizeHtml(html, {
    allowedTags: [
      ...["p", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "em", "del", "code", "pre", "br", "hr", "a", "span"],
      ...["ul", "ol", "li", "blockquote", "table", "thead", "tbody", "tr", "th", "td"],
    ],
    allowedAttributes: { a: ["href", "data-source"], span: ["data-notfound", "title"], ol: ["start"] },
    allowedSchemes: ["http", "https"],
    allowProtocolRelative: false,
    disallowedTagsMode: "recursiveEscape",
  }).replace(NOT_XML, "");
}
