import Format from "./Format";
import Request from "../Request";
import { Translator } from "./Translator";
import ZPrefs from "../ZPrefs";

/** What the service says of a key. With its limit reached, a key is good all the same. */
export type KeyState = "valid" | "limit" | "refused" | "unreachable";

/** A free key ends in ":fx". Free and paid keys each have their own address, and are refused at the other. */
function urlof(apikey: string, path: string) {
  const host = apikey.endsWith(":fx") ? "api-free.deepl.com" : "api.deepl.com";
  return `https://${host}/v2/${path}`;
}

const DeepL: Translator & { checkkey(apikey: string): Promise<KeyState> } = {
  /** Asked with `fetch` itself: `Request.send` gives an error's text, not its status, which tells the cases apart. */
  async checkkey(typed) {
    const apikey = typed.trim();
    // Else it could not be sent at all, which would pass for a service out of reach.
    if (/[^\x21-\x7e]/.test(apikey)) return "refused";
    const url = urlof(apikey, "usage");
    const options = {
      method: "POST",
      headers: {
        Authorization: "DeepL-Auth-Key " + apikey,
        "Content-Type": "application/json",
      },
    };
    try {
      const response = await fetch(url, options);
      if (response.status === 403) return "refused";
      if (response.status === 456) return "limit";
      const usage = (await response.json()) as unknown as { character_count?: number; character_limit?: number };
      if (!response.ok || typeof usage.character_count !== "number") return "unreachable";
      return usage.character_count >= (usage.character_limit ?? Infinity) ? "limit" : "valid";
    } catch {
      return "unreachable";
    }
  },

  async translate(sentence: string, language: string) {
    const apikey = (await ZPrefs.getb("deepl-api-key")).trim();
    const url = urlof(apikey, "translate");
    const payload = { text: [sentence], target_lang: language.toUpperCase() };

    const options = {
      method: "POST",
      headers: {
        Authorization: "DeepL-Auth-Key " + apikey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    };
    return Request.send(url, options, (data: any) => Format.deepl(data, sentence));
  },
};

export default DeepL;
