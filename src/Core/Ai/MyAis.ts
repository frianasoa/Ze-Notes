/**
 * The AIs of the settings' table "My AIs" (`preferences/parts/my-ais.*`): the built-in services set up in the
 * preferences, the default Custom AI, then those saved under a name (`CustomAI.ts`). Each is named by the same ID as
 * elsewhere: "claude", "custom:custom-ai", "custom:custom-ai-settings/<name>".
 *
 * A built-in service has one key, in the preferences, for its own line and for all those saved with it.
 */
import CustomAI, { DEFAULT_TEXTS } from "./CustomAI";
import Providers from "./Providers";
import KeyStore from "../KeyStore";
import type { KeyState } from "../KeyStore";
import ZPrefs from "../ZPrefs";

export type Field = "url" | "apikey" | "model" | "maxtoken" | "options" | "format" | "systemmessage" | "userprompt";

export type Values = Partial<Record<Field, string>>;

export interface MyAi {
  id: string;
  name: string;
  /** An ID of `Providers.configs`, or "custom"; "" when it cannot be told. */
  service: string;
  servicelabel: string;
  model: string;
  /** Why it cannot be used, in a few words; "" when it can. */
  state: string;
  /** Whether the menus offer it. */
  use: boolean;
  /** Saved under a name: "Use" can be changed. The others are offered as soon as they can be used. */
  saved: boolean;
  damaged: boolean;
}

export interface Service {
  id: string;
  label: string;
  /** The page where one gets a key; "" when it is not known. */
  keysurl: string;
  fields: Field[];
  /** What is sent when these are left empty. */
  empty: Values;
  maxtokenlimit: number;
}

/** What the form shows of one of them. */
export interface Shown {
  values: Values;
  /** The texts used in place of those never typed. */
  empty: Values;
  /** There is a key, but it cannot be read here. */
  unreadable: boolean;
}

const CUSTOM = "custom";
const DEFAULT = "custom-ai";
const DEFAULT_ID = `custom:${DEFAULT}`;
const OCR = "tesseract-correction-ai-model";

const CUSTOM_PREFS: Values = {
  url: "custom-ai-url",
  apikey: "custom-ai-api-key",
  model: "custom-ai-model",
  options: "custom-ai-options",
  format: "custom-ai-format",
  systemmessage: "custom-ai-system-message",
  userprompt: "custom-ai-user-prompt",
};

/** Where the preferences keep each field of a built-in service. */
function prefsof(config: zty.AiProviderConfig): Values {
  const { apikeypref: apikey, modelpref: model, maxtokenpref: maxtoken } = config;
  const texts = { systemmessage: config.systempref, userprompt: config.userpref };
  return { apikey, model, ...(maxtoken ? { maxtoken } : {}), ...texts };
}

const fieldsof = (prefs: Values) => Object.entries(prefs) as [Field, string][];
const stored = (pref: string) => String(ZPrefs.get(pref, "") ?? "");
const emptyof = (config: zty.AiProviderConfig): Values => ({
  model: config.defaultmodel,
  systemmessage: config.defaultsystem,
  userprompt: config.defaultuser,
});
const savedkey = (id: string) => id.slice("custom:".length);

/** Something of it was typed in the settings. */
function issetup(prefs: Values, legacykey = ""): boolean {
  if (legacykey && ZPrefs.haskey(legacykey)) return true;
  return fieldsof(prefs).some(([field, pref]) =>
    field === "apikey" ? ZPrefs.haskey(pref) : stored(pref).trim() !== "",
  );
}

async function keystate(config: zty.AiProviderConfig): Promise<KeyState> {
  const state = await KeyStore.state(ZPrefs.get(config.apikeypref));
  return state === "none" && config.legacyapikeypref ? KeyStore.state(ZPrefs.get(config.legacyapikeypref)) : state;
}

const NOKEY: Partial<Record<KeyState, string>> = { none: "no key", unreadable: "key cannot be read" };

async function stateof(config: zty.AiProviderConfig, model: string): Promise<string> {
  return NOKEY[await keystate(config)] ?? (model ? "" : "no model");
}

async function customstate(url: unknown, apikey: unknown): Promise<string> {
  if (!String(url ?? "").trim()) return "no URL";
  return (await KeyStore.state(apikey)) === "unreadable" ? "key cannot be read" : "";
}

/** The model as its service takes it: Gemini's have "models/" before their name. */
const modelof = (service: string, name: string) =>
  service === "gemini" && name.trim() && !name.includes("/") ? `models/${name.trim()}` : name.trim();

async function setpref(field: Field, pref: string, value: string) {
  if (field === "apikey") {
    if ((await ZPrefs.setb(pref, value)) === false) throw new Error("This key could not be saved.");
  } else if (value === "") ZPrefs.clear(pref);
  else ZPrefs.set(pref, value);
}

const MyAis = {
  /** What can be added, with the fields to show for each. */
  services(): Service[] {
    const builtin = Object.values(Providers.configs).map((config) => ({
      id: config.id,
      label: config.label,
      keysurl: config.keysurl,
      fields: Object.keys(prefsof(config)) as Field[],
      empty: emptyof(config),
      maxtokenlimit: config.maxtokenlimit ?? 0,
    }));
    const custom = { id: CUSTOM, label: "Custom", fields: Object.keys(CUSTOM_PREFS) as Field[], empty: {} };
    return [...builtin, { ...custom, keysurl: "", maxtokenlimit: 0 }];
  },

  /** The lines of the table. `complete` is false when those saved under a name could not be read. */
  async list(): Promise<{ lines: MyAi[]; complete: boolean }> {
    const lines: MyAi[] = [];
    for (const config of Object.values(Providers.configs)) {
      if (!MyAis.issetup(config.id)) continue;
      const model = stored(config.modelpref) || config.defaultmodel;
      const state = await stateof(config, model);
      const kind = { service: config.id, servicelabel: config.label, saved: false, damaged: false };
      lines.push({ id: config.id, name: config.label, ...kind, model, state, use: !state });
    }
    if (issetup(CUSTOM_PREFS)) {
      const state = await customstate(stored(CUSTOM_PREFS.url!), stored(CUSTOM_PREFS.apikey!));
      const kind = { service: CUSTOM, servicelabel: "Custom", saved: false, damaged: false };
      const model = stored(CUSTOM_PREFS.model!);
      lines.push({ id: DEFAULT_ID, name: "Custom AI (default)", ...kind, model, state, use: !state });
    }

    let settings: Record<string, Record<string, any>>;
    let unreadable: Record<string, string>;
    try {
      [settings, unreadable] = [await CustomAI.settinglist(), await CustomAI.unreadable()];
    } catch {
      // The error is dropped: it can quote what is saved.
      return { lines, complete: false };
    }
    for (const key of [...Object.keys(settings), ...Object.keys(unreadable)].sort()) {
      const id = `custom:${key}`;
      const data = settings[key];
      if (!data) {
        const unknown = { service: "", servicelabel: "", model: "", state: "cannot be read", use: false };
        lines.push({ id, name: unreadable[key], ...unknown, saved: true, damaged: true });
        continue;
      }
      const service = CustomAI.serviceof(data) || CUSTOM;
      const config = Providers.find(service);
      const model = String(data.model ?? "");
      let state = "unknown service";
      if (config) state = await stateof(config, model);
      else if (service === CUSTOM) state = await customstate(data.url, data.apikey);
      const servicelabel = config?.label ?? (service === CUSTOM ? "Custom" : service);
      const kind = { service, servicelabel, saved: true, damaged: false };
      lines.push({ id, name: data.name, ...kind, model, state, use: data.use === true });
    }
    return { lines, complete: true };
  },

  /** A built-in service has a line of its own: another AI of it is saved under a name. */
  issetup(service: string): boolean {
    const config = Providers.find(service);
    return config ? issetup(prefsof(config), config.legacyapikeypref) : false;
  },

  /** What a line holds, for its form. Never fails for a key: it says when one cannot be read. */
  async read(id: string): Promise<Shown> {
    const config = Providers.find(id);
    if (config || id === DEFAULT_ID) {
      const values: Values = {};
      const empty: Values = config ? emptyof(config) : { ...DEFAULT_TEXTS };
      for (const [field, pref] of fieldsof(config ? prefsof(config) : CUSTOM_PREFS)) {
        if (field === "apikey") continue;
        values[field] = stored(pref);
        // One emptied in an older Ze Notes is sent empty.
        if (ZPrefs.get(pref, null) !== null) delete empty[field];
      }
      values.apikey = config ? await Providers.apikey(config) : await ZPrefs.getb(CUSTOM_PREFS.apikey!);
      const state = config ? await keystate(config) : await KeyStore.state(stored(CUSTOM_PREFS.apikey!));
      return { values, empty, unreadable: state === "unreadable" };
    }

    const data = (await CustomAI.settinglist())[savedkey(id)];
    if (!data) throw new Error("This AI is unreadable, or no longer saved.");
    const service = Providers.find(CustomAI.serviceof(data));
    const values: Values = {};
    for (const [field] of fieldsof(service ? prefsof(service) : CUSTOM_PREFS)) {
      if (field !== "apikey") values[field] = String(data[field] ?? "");
    }
    if (service) {
      const state = await keystate(service);
      values.apikey = await Providers.apikey(service);
      return { values, empty: emptyof(service), unreadable: state === "unreadable" };
    }
    const apikey = await KeyStore.read(data.apikey);
    return { values: { ...values, apikey: apikey ?? "" }, empty: {}, unreadable: apikey === null };
  },

  /** What the form of a new one begins with: the key of its service, or all that the default Custom AI has. */
  async start(service: string): Promise<Shown> {
    if (service === CUSTOM) {
      const { values, empty, unreadable } = await MyAis.read(DEFAULT_ID);
      return { values: { ...values, ...empty }, empty: {}, unreadable };
    }
    const config = Providers.find(service)!;
    const { values, unreadable } = await MyAis.read(service);
    const { apikey, model } = values;
    return { values: { apikey, model: model || config.defaultmodel }, empty: emptyof(config), unreadable };
  },

  /** Saves one field of a line as it is typed. The key of a service is kept once, for all its lines. */
  async change(id: string, field: Field, typed: string): Promise<void> {
    const direct = Providers.find(id);
    const data = direct || id === DEFAULT_ID ? null : (await CustomAI.settinglist())[savedkey(id)];
    const config = direct ?? Providers.find(CustomAI.serviceof(data));
    const value = field === "model" ? modelof(config?.id ?? CUSTOM, typed) : typed;
    if (config && field === "apikey") {
      await setpref(field, config.apikeypref, value);
      // Else the older one would be used in place of the one removed.
      if (config.legacyapikeypref && !value.trim()) ZPrefs.clear(config.legacyapikeypref);
    } else if (direct || id === DEFAULT_ID) {
      await setpref(field, (direct ? prefsof(direct) : CUSTOM_PREFS)[field]!, value);
    } else await CustomAI.setfield(savedkey(id), field, value);
  },

  /**
   * Adds one, and gives its ID. Without a name it is the service's own line, in the preferences; else it is saved under
   * that name, in place of the one that has it. The key of a built-in service goes to the preferences either way.
   */
  async add(service: string, name: string, typed: Values): Promise<string> {
    const config = Providers.find(service);
    const values: Values = { ...typed, model: modelof(service, typed.model ?? "") };
    if (!config) return `custom:${await CustomAI.saveentry(name, values)}`;
    const { apikey = "", ...others } = values;
    if (apikey.trim() && apikey !== (await Providers.apikey(config)))
      await setpref("apikey", config.apikeypref, apikey);
    if (name) return `custom:${await CustomAI.saveentry(name, { service, ...others })}`;
    for (const [field, pref] of fieldsof(prefsof(config))) {
      if (field !== "apikey" && others[field]) await setpref(field, pref, others[field]);
    }
    return config.id;
  },

  /** The saved name that is the same as this one, exactly as saved; "" when none is. */
  usedname: (name: string): Promise<string> => CustomAI.usedname(name),

  /** Deletes one: a built-in service or the default Custom AI with its key and all its settings. */
  async remove(id: string): Promise<void> {
    const config = Providers.find(id);
    if (config || id === DEFAULT_ID) {
      const prefs = fieldsof(config ? prefsof(config) : CUSTOM_PREFS).map(([, pref]) => pref);
      for (const pref of [...prefs, config?.legacyapikeypref]) if (pref) ZPrefs.clear(pref);
    } else await CustomAI.deletesetting(savedkey(id));
    if (MyAis.correctsocr(id)) ZPrefs.set(OCR, "");
  },

  setuse: (id: string, use: boolean): Promise<void> => CustomAI.setuse(savedkey(id), use),

  correctsocr: (id: string): boolean => ZPrefs.get(OCR) === id,

  /** The models of a service, as `Providers.models` gives them; `apikey` can be one not saved yet. */
  models: (service: string, apikey: string): Promise<any> => Providers.models(Providers.find(service)!, apikey),
};

export default MyAis;
