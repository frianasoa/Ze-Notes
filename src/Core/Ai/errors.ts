/**
 * What to tell when an AI service gives no answer: which one, and why, in plain words. Pure.
 *
 * What fails comes in many forms: a text or an object from the service, the browser's own words for a lost
 * connection, a page of HTML. Some repeat the key, or part of it: it is never shown.
 */
import { plain } from "../Mcp/text";

const MAX_LENGTH = 500;
const HIDDEN = "(key hidden)";

/** The browser's words when nothing came back. */
const NOT_REACHED =
  /^(NetworkError\b|Failed to fetch|Load failed|NS_ERROR_(NET|UNKNOWN_HOST|CONNECTION|OFFLINE|PROXY))/;
/** The code's own words when the answer is not of the form expected, such as a page of HTML. */
const NOT_READ = /^(JSON\.parse: |Unexpected (token|end of JSON)|can't access property |\S+ is (undefined|null)$)/;

const unreached = (service: string) => `${service} could not be reached. Check the connection, then try again.`;

/** The words in whatever was thrown; "" when there are none. */
function wordsOf(error: any): string {
  if (error === null || error === undefined) return "";
  if (Array.isArray(error)) return wordsOf(error[0]);
  if (typeof error === "object") {
    const words = [error.error, error.message, error.detail].map(wordsOf).find(Boolean);
    if (words) return words;
    const json = JSON.stringify(error) ?? "";
    return json === "{}" ? "" : json;
  }
  const text = String(error).trim();
  // `Request.send` turns what it does not know into JSON.
  if (/^[[{"]/.test(text)) {
    try {
      const inside: unknown = JSON.parse(text);
      if (typeof inside === "string" || Array.isArray(inside)) return wordsOf(inside);
    } catch {
      // Only a text that begins so
    }
  }
  return ["[object Object]", "{}"].includes(text) ? "" : text;
}

/** Without the key: the one used, and what looks like one, whole or with stars in the middle. */
function withoutKeys(text: string, key: string): string {
  const known = key.length >= 4 ? text.split(key).join(HIDDEN) : text;
  return known
    .replace(/([?&]key=)[^\s&"']+/gi, `$1${HIDDEN}`)
    .replace(/(\bBearer )[\w.~+/-]+=*/g, `$1${HIDDEN}`)
    .replace(/\b(sk-|AIza)[\w*-]{4,}/g, HIDDEN)
    .replace(/[\w-]*\*{3,}[\w*-]*/g, HIDDEN);
}

/** Why it failed, short enough for a message, and without any key. */
export function reasonOf(error: any, key = ""): string {
  const words = wordsOf(error);
  const text = /<(!doctype|html|head|body)\b/i.test(words) ? plain(words) : words;
  // Before it is cut, or part of a key could be left at the end.
  const safe = withoutKeys(text, key);
  return safe.length > MAX_LENGTH ? `${safe.slice(0, MAX_LENGTH).trimEnd()}…` : safe;
}

/** What to say when `service` gave no answer. */
export function messageOf(service: string, error: any, key = ""): string {
  const reason = reasonOf(error, key);
  if (!reason) return `${service} gave no answer, and no reason.`;
  if (NOT_REACHED.test(reason)) return unreached(service);
  if (NOT_READ.test(reason)) return `The answer of ${service} could not be read:\n\n${reason}`;
  return `${service} gave no answer:\n\n${reason}`;
}

/**
 * Why there is no list of the models of `service`: a line for the settings, and more for its tooltip, such as the
 * service's own words. `status` is 0 when nothing came back.
 */
export function nolistOf(service: string, status: number, answer?: unknown, key = ""): zty.AiModelsProblem {
  const reason = status >= 300 ? reasonOf(answer, key) : "";
  const words = /^[[{<]|\{\s*"/.test(reason) ? "" : reason;
  // Gemini says it with 400, and only its words tell it from another refusal.
  if (status === 401 || (status === 400 && /\bAPI[ _]key\b/i.test(words))) {
    return { text: `${service} refused this key.`, details: words };
  }
  const again = "The list is asked for again when this form is opened, or the key changed.";
  let text = `${service} gave no list of its models.`;
  if (!status) text = unreached(service);
  else if (status < 300) text = `The answer of ${service} could not be read.`;
  else if (status === 403) text = `${service} does not let this key list its models.`;
  else if (status === 429) text = `The limit at ${service} is reached. Try again later.`;
  return { text, details: words ? `${words}\n\n${again}` : again };
}
