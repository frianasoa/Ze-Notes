/**
 * What the person has allowed AI programs to do.
 *
 * Apart from the browser bridge's settings in every way: its own switch, port, token and list. Off
 * at first, with no collection allowed. Read live on each request, so a change is in force at once.
 */
import { constantTimeEquals } from "../Bridge/security";
import KeyStore from "../KeyStore";
import ZPrefs from "../ZPrefs";

export const DEFAULT_PORT = 23121;

const PREF = {
  enabled: "mcp-enabled",
  port: "mcp-port",
  collections: "mcp-collections",
  canList: "mcp-can-list",
  broughtIn: "mcp-brought-in",
  token: "mcp-token",
  autoAccept: "mcp-auto-accept",
  canAdd: "mcp-can-add",
  canEdit: "mcp-can-edit",
  canEditAll: "mcp-can-edit-all",
} as const;

export interface CollectionRef {
  libraryID: number;
  key: string;
}

const isOn = (key: string): boolean => {
  const value: unknown = ZPrefs.get(key, false);
  return value === true || value === "true";
};

/** The first token, while it is being saved. */
let making: Promise<string> | null = null;

export const McpPrefs = {
  enabled: (): boolean => isOn(PREF.enabled),

  /** Whether passages are highlighted as they arrive, instead of waiting for a review, and may be moved or renumbered later. */
  autoAccept: (): boolean => isOn(PREF.autoAccept),

  /** Whether the collections allowed may be added to and sorted. */
  canAdd: (): boolean => isOn(PREF.canAdd),

  /** Whether all of My Library may be searched, for the papers' details alone. */
  canList: (): boolean => isOn(PREF.canList),

  /** Whether corrections may be proposed for references in the collections allowed. */
  canEdit: (): boolean => isOn(PREF.canEdit),

  /** Whether they may be for any paper of My Library: only one that may be listed is known to a program. */
  canEditAll: (): boolean => isOn(PREF.canEditAll) && isOn(PREF.canEdit) && isOn(PREF.canList),

  port(): number {
    const port = parseInt(String(ZPrefs.get(PREF.port, DEFAULT_PORT)), 10);
    return port > 0 && port < 65536 ? port : DEFAULT_PORT;
  },

  /** The collections allowed, with everything inside them. One that cannot be read is not allowed. */
  collections(): CollectionRef[] {
    try {
      const list: unknown = JSON.parse(String(ZPrefs.get(PREF.collections, "") || "[]"));
      if (!Array.isArray(list)) return [];
      return list.filter(
        (c): c is CollectionRef => Number.isInteger(c?.libraryID) && typeof c?.key === "string" && c.key !== "",
      );
    } catch {
      return [];
    }
  },

  /**
   * Papers a program put in a collection allowed from elsewhere in the library, as `library/KEY`.
   * Else it could correct any paper there is by adding it first: `editing.ts` leaves these alone, unless
   * papers outside the collections allowed may be corrected too.
   */
  broughtIn(): string[] {
    try {
      const list: unknown = JSON.parse(String(ZPrefs.get(PREF.broughtIn, "") || "[]"));
      return Array.isArray(list) ? list.filter((ref) => typeof ref === "string") : [];
    } catch {
      return [];
    }
  },

  addBroughtIn(refs: string[]): void {
    ZPrefs.set(PREF.broughtIn, JSON.stringify([...new Set([...this.broughtIn(), ...refs])]));
  },

  setCollections(list: CollectionRef[]): void {
    const once = new Map(list.map(({ libraryID, key }) => [`${libraryID}/${key}`, { libraryID, key }]));
    ZPrefs.set(PREF.collections, JSON.stringify([...once.values()]));
  },

  /** 32 random bytes, base64url, kept encrypted as Ze-Notes keeps its API keys. Replaces any other. */
  async newToken(): Promise<string> {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const token = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    await ZPrefs.setb(PREF.token, token);
    return token;
  },

  /** Made the first time. One that is saved but cannot be read now is kept, and given as "", which lets nobody in. */
  async token(): Promise<string> {
    const token = await ZPrefs.getb(PREF.token, "");
    if (token || KeyStore.isprotected(ZPrefs.get(PREF.token, ""))) return token;
    making ??= this.newToken().finally(() => (making = null));
    return making;
  },

  async tokenIs(offered: string): Promise<boolean> {
    const expected = await ZPrefs.getb(PREF.token, "");
    return expected !== "" && constantTimeEquals(offered, expected);
  },
};
