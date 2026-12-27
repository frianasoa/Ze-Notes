import Config from "../Config";
import Crypto from "./Crypto";
import KeyStore, { type KeyState } from "./KeyStore";

/** Every key saved with `setb`, and its name for the settings. */
export const KEYS: Record<string, string> = {
  "openai-api-key": "OpenAI",
  "gemini-api-key": "Gemini",
  "deepseek-api-key": "DeepSeek",
  "deepseek-apikey": "DeepSeek (older)",
  "claude-api-key": "Claude",
  "custom-ai-api-key": "Custom AI",
  "deepl-api-key": "DeepL",
  "google-translate-api-key": "Google Translate",
  "dropbox-client-id": "Dropbox client ID",
  "dropbox-client-secret": "Dropbox client secret",
  "dropbox-refresh-token": "Dropbox refresh token",
  "dropbox-access-token": "Dropbox access token",
  "dropbox-last-target": "Dropbox last address",
  "bridge-token": "Browser bridge token",
  "mcp-token": "AI programs token",
};

/** The keys being protected, before they are saved. Another change to the same one takes its place. */
const { writing } = KeyStore;

const ZPrefs = {
  prefix: "extensions." + Config.slug + ".v1.",
  set(key: string, value: string) {
    writing.delete(key);
    return Zotero.Prefs.set(this.prefix + key, value, true);
  },

  get(key: string, default_value: any = "") {
    return Zotero.Prefs.get(this.prefix + key, true) ?? default_value;
  },

  clear(key: string) {
    writing.delete(key);
    Zotero.Prefs.clear(this.prefix + key, true);
  },

  /** Saves a key, protected by the computer where it can be. One that is emptied is not, for `haskey` to know at once. */
  async setb(key: string, value: string) {
    try {
      if (value?.trim()) {
        const protecting = KeyStore.protect(value);
        writing.set(key, protecting);
        const kept = await protecting;
        // Changed again meanwhile: that change counts.
        if (writing.get(key) !== protecting) return;
        if (kept) return this.set(key, kept);
      }
      const encryptedValue = Crypto.encrypt(value, Config.znkey);
      return this.set(key, encryptedValue);
    } catch (e) {
      Zotero.log(e);
      return false;
    }
  },

  /** The default also stands for a protected key that cannot be read now: `keystates` tells them apart. */
  async getb(key: string, default_value: string = "") {
    const value = this.get(key);
    if (!value) {
      return default_value;
    }
    try {
      return (await KeyStore.read(value)) ?? default_value;
    } catch (e) {
      Zotero.log(e);
      return default_value;
    }
  },

  /** Whether there is a key, told at once. One that was emptied can still be saved, as an encrypted empty text. */
  haskey(key: string): boolean {
    return KeyStore.haskey(this.get(key));
  },

  /** Whether this computer protects the keys saved from now on. */
  async canprotect(): Promise<boolean> {
    return KeyStore.works();
  },

  /** The keys saved, for the settings. */
  async keystates(): Promise<{ key: string; name: string; state: KeyState }[]> {
    const states = [];
    for (const [key, name] of Object.entries(KEYS)) {
      const state = await KeyStore.state(this.get(key));
      if (state !== "none") states.push({ key, name, state });
    }
    return states;
  },

  /** Protects the keys saved in the older form, one by one. One that cannot be protected stays as it is. */
  async protectkeys(): Promise<{ done: number; failed: string[] }> {
    const failed: string[] = [];
    let done = 0;
    for (const [key, name] of Object.entries(KEYS)) {
      const before = this.get(key);
      if ((await KeyStore.state(before)) !== "old") continue;
      const text = await KeyStore.read(before);
      const kept = text && (await KeyStore.protect(text));
      // Changed by its owner meanwhile: that change counts.
      if (writing.has(key) || this.get(key) !== before) continue;
      if (kept) {
        this.set(key, kept);
        done += 1;
      } else failed.push(name);
    }
    return { done, failed };
  },
};

export default ZPrefs;
