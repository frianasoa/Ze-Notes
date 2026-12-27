import Config from "../Config";
import Crypto from "./Crypto";

/** Zotero's own access to the computer's key store. Older versions of Zotero have none. */
interface SystemStore {
  available: boolean;
  encrypt(text: string): Promise<string>;
  decrypt(value: string): Promise<string>;
}

/** What is saved of a key: nothing, one in the older form, a protected one, or a protected one that cannot be read now. */
export type KeyState = "none" | "old" | "protected" | "unreadable";

/** How Zotero marks what its store protects. */
const MARK = "oskv1:";

/** The protected keys already read, by saved value: the system is asked once for each. A failed read is not kept. */
const known = new Map<string, string>();

const system = () => (Zotero as unknown as { OSKeyStore?: SystemStore }).OSKeyStore;

/** The two forms a key is saved in: protected by the computer, or the older one, readable by any copy of the plugin. */
const KeyStore = {
  /** The keys being protected by `ZPrefs.setb`, by their name: they are saved a moment later. */
  writing: new Map<string, Promise<string | null>>(),

  isprotected(value: unknown): value is string {
    return typeof value === "string" && value.startsWith(MARK);
  },

  /** The form to save, already read back and compared, or null when this computer cannot protect it. Never asks anything. */
  async protect(text: string): Promise<string | null> {
    try {
      const store = system();
      if (!store?.available) return null;
      const value = await store.encrypt(text);
      if (KeyStore.isprotected(value) && (await store.decrypt(value)) === text) {
        known.set(value, text);
        return value;
      }
    } catch {
      // The error is dropped: Zotero has logged its own.
    }
    Zotero.log("Ze-Notes: the computer's key store could not protect a key.");
    return null;
  },

  /** The form to save: protected where it can be, else the older one. Fails rather than lose the key. */
  async seal(text: string): Promise<string> {
    if (!text.trim()) return "";
    const value = (await KeyStore.protect(text)) ?? Crypto.encrypt(text, Config.znkey);
    if (!value) throw new Error("This key could not be saved.");
    return value;
  },

  /** The key in a saved value of either form, "" when there is none; null when it is protected and cannot be read now. */
  async read(value: unknown): Promise<string | null> {
    if (!KeyStore.isprotected(value)) return value ? Crypto.decrypt(String(value), Config.znkey) : "";
    const found = known.get(value);
    if (found !== undefined) return found;
    try {
      const text = await system()?.decrypt(value);
      if (text) {
        known.set(value, text);
        return text;
      }
    } catch {
      // Another computer or account, or a locked store. It is tried again next time.
    }
    Zotero.log("Ze-Notes: a protected key could not be read. It is kept as it is.");
    return null;
  },

  /** Whether there is a key, told at once: a protected one is never empty. */
  haskey(value: unknown): boolean {
    if (KeyStore.isprotected(value)) return true;
    return Boolean(value && Crypto.decrypt(String(value), Config.znkey).trim());
  },

  async state(value: unknown): Promise<KeyState> {
    if (!KeyStore.haskey(value)) return "none";
    if (!KeyStore.isprotected(value)) return "old";
    return (await KeyStore.read(value)) === null ? "unreadable" : "protected";
  },

  /** Whether this computer protects keys, tried for real. */
  async works(): Promise<boolean> {
    return (await KeyStore.protect("Ze-Notes")) !== null;
  },
};

export default KeyStore;
