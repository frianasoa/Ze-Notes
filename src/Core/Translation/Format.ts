/** The text of each part of a reply. A reply of another form is an error, for the callers to tell: never a text to save. */
function textsof(parts: unknown, textof: (part: any) => unknown): string[] {
  const texts: unknown[] = Array.isArray(parts) ? parts.map(textof) : [null];
  if (!texts.every((text) => typeof text === "string")) throw new Error("The reply holds no translation.");
  return texts as string[];
}

/** Only a sentence without text has a translation without text. */
function mustbefilled(texts: string[], sentence: string) {
  if (sentence.trim() && !texts.join("").trim()) throw new Error("The translation is empty.");
}

/** The translation in a reply to `sentence`. */
const Format = {
  google(data: any, sentence: string): string[] {
    const texts = Array.isArray(data)
      ? // Without a key: null for no text at all, else segments that begin with their text, or with null if they have none
        textsof(data[0] === null ? [] : data[0], (e) => (Array.isArray(e) ? (e[0] ?? "") : null))
      : textsof(data?.data?.translations, (e) => e?.translatedText);
    mustbefilled(texts, sentence);
    return [texts.join(" ")];
  },

  deepl(data: any, sentence: string): string[] {
    const texts = textsof(data?.translations, (e) => e?.text);
    mustbefilled(texts, sentence);
    return texts;
  },
};

export default Format;
