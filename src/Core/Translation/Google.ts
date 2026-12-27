import type { KeyState } from "./DeepL";
import Format from "./Format";
import Request from "../Request";
import { Translator } from "./Translator";
import ZPrefs from "../ZPrefs";

/** The tags of Zotero's comments. Only a text with some is sent as HTML, for them to come back as they were. */
const TAGS = /<\/?(b|i|sub|sup|br)\s*\/?>/i;

/** The signs that Google writes otherwise in HTML. */
const SIGNS: Record<string, string> = { "&#39;": "'", "&quot;": '"', "&lt;": "<", "&gt;": ">", "&amp;": "&" };

/** Reads each sign once: the `&amp;` that a person typed comes back as `&amp;amp;`. */
const readsigns = (text: string) => text.replace(/&(#39|quot|lt|gt|amp);/g, (sign) => SIGNS[sign]);

/** A translation asked with a key. */
function requestof(sentence: string, language: string, apikey: string) {
  const url = `https://translation.googleapis.com/language/translate/v2?key=${apikey}`;
  const html = TAGS.test(sentence);
  const payload = {
    q: html ? sentence.replace(/&/g, "&amp;") : sentence,
    target: language,
    // Else Google takes any text for HTML, and answers with `&#39;` for an apostrophe.
    format: html ? "html" : "text",
  };

  const options = {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  };
  return { url, options, html };
}

const Google: Translator & { checkkey(apikey: string): Promise<KeyState> } = {
  /** Asked with `fetch` itself: `Request.send` gives an error's text, not its status, which tells the cases apart. */
  async checkkey(apikey) {
    if (/[^\x21-\x7e]/.test(apikey.trim())) return "refused";
    const { url, options } = requestof("Manahoana", "en", apikey);
    try {
      const response = await fetch(url, options);
      if (response.status === 429) return "limit";
      const answer = (await response.json()) as unknown as {
        data?: { translations?: unknown };
        error?: { message?: string };
      };
      if (response.ok) return answer.data?.translations ? "valid" : "unreachable";
      // A limit comes as 403 at times: only its words tell it from a key that may not translate.
      if (response.status === 403 && /limit exceeded|quota exceeded/i.test(String(answer.error?.message)))
        return "limit";
      return [400, 401, 403].includes(response.status) ? "refused" : "unreachable";
    } catch {
      return "unreachable";
    }
  },

  async translatewithkey(sentence: string, language: string, apikey: string | null = null) {
    if (!apikey) {
      apikey = await ZPrefs.getb("google-translate-api-key");
    }

    const { url, options, html } = requestof(sentence, language, apikey);
    return Request.send(url, options, (data: any) => {
      const texts = Format.google(data, sentence);
      return html ? texts.map(readsigns) : texts;
    });
  },

  async translate(sentence: string, language: string) {
    const apikey = (await ZPrefs.getb("google-translate-api-key")).trim();
    const asked = apikey ? Google.translatewithkey!(sentence, language, apikey) : Promise.reject(new Error("no key"));
    return asked.catch(() => {
      const url =
        "https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=auto&tl=" +
        language +
        "&q=" +
        encodeURIComponent(sentence);
      const options = { method: "POST", headers: {} };
      return Request.send(url, options, (data: any) => Format.google(data, sentence));
    });
  },
};

export default Google;
