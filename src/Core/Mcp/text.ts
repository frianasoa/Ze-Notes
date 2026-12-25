/**
 * Turning what Zotero holds into text for a program, in pieces it can take — AI zone. Pure.
 */

/**
 * About how many tokens a text costs a model: one per character of Japanese, Chinese or Korean, one
 * per three and a half characters otherwise. A guide for cutting, not a measure.
 */
export function weight(text: string): number {
  const wide = (text.match(/[\u1100-\u11ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]/g) ?? []).length;
  return Math.ceil(wide + (text.length - wide) / 3.5);
}

/**
 * The most one answer carries. Claude Code refuses a tool's answer over 25,000 tokens by default;
 * this stays well under it, as the estimate above is rough.
 */
export const MAX_WEIGHT = 14000;

/** How many of `pieces`, from the first, fit in one answer; always at least one when there is one. */
export function take(pieces: string[], max = MAX_WEIGHT): number {
  let total = 0;
  for (let i = 0; i < pieces.length; i++) {
    total += weight(pieces[i]!);
    if (total > max) return Math.max(i, 1);
  }
  return pieces.length;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** A Zotero note's HTML as plain text: blocks on lines of their own, the markup dropped. */
export function plain(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>|<\/(p|div|h[1-6]|tr|blockquote|ul|ol)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
