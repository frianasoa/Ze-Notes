import ZPrefs from "../ZPrefs";
import Prefs from "../Prefs";
import Request from "../Request";
import Config from "../../Config";
import Crypto from "../Crypto";
import KeyStore from "../KeyStore";
import Providers, { CORRECTION_PROMPT } from "./Providers";

const PREFIX = "custom-ai-settings/";

/** The texts of the default Custom AI that were never typed. */
export const DEFAULT_TEXTS = {
  systemmessage: "You are an academic assistant helping in literature review.",
  userprompt: "Summarize the following information (the format is json).",
  format: "(data) => {return [data]}",
};

/** What was saved, or null when it is unreadable. The error is dropped: it can quote what was saved, the key included. */
function read(text: unknown): Record<string, any> | null {
  try {
    const data: unknown = JSON.parse(String(text));
    return data && typeof data === "object" && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

/** What to say of a protected key that cannot be read. Without it, the service would only answer that there is none. */
const cannotread = (name: string) =>
  `The key of ${name} cannot be read. It was protected on another computer or account, or this computer's key store is locked. Unlock it, or type the key again in Ze Notes' settings and save.`;

/** Those saved, by whole key: the search also gives keys that only contain the prefix. */
async function saved(): Promise<[string, Record<string, any> | null][]> {
  return Object.entries(await Prefs.search(PREFIX))
    .filter(([key]) => key.startsWith(PREFIX))
    .map(([key, text]) => {
      const data = read(text);
      // Without a name, nothing could show it.
      return [key, data && typeof data.name === "string" && data.name ? data : null];
    });
}

/** An entry of a built-in service as it is asked, with the key that the service has in the settings. */
async function serviceparams(name: string, data: Record<string, any>): Promise<Record<string, any>> {
  const config = Providers.find(data.service);
  if (!config)
    throw `"${name}" uses a service that this Ze Notes does not have. Update Ze Notes, or choose another AI.`;
  const apikey = await Providers.apikey(config);
  if (!apikey) {
    if (KeyStore.isprotected(ZPrefs.get(config.apikeypref, ""))) throw cannotread(config.label);
    throw `There is no key for ${config.label}. Add one in Zotero: Settings, Ze Notes.`;
  }
  if (!data.model) throw `"${name}" has no model. Choose one in Ze Notes' settings.`;
  return { ...data, config, apikey, maxtoken: parseInt(data.maxtoken) || 0 };
}

let last: Promise<unknown> = Promise.resolve();

/** One change at a time: each reads what is saved before writing it, and could undo another made meanwhile. */
function inturn<T>(change: () => Promise<T>): Promise<T> {
  const done = last.then(change);
  last = done.catch(() => {});
  return done;
}

/**
 * The AIs saved under a name. A Custom AI has all it needs, its key included. One with a `service`, the ID of a built-in
 * service, has a model, a longest answer and texts of its own, and never a key: it is asked with that of the service.
 */
const CustomAi = {
  /** The built-in service of a saved one; "" for a Custom AI. */
  serviceof(data: Record<string, any> | null | undefined): string {
    return typeof data?.service === "string" ? data.service : "";
  },

  async params(key: string) {
    let data: Record<string, any> = {};
    if (key == "custom-ai") {
      data["url"] = ZPrefs.get("custom-ai-url", "");
      data["apikey"] = await ZPrefs.getb("custom-ai-api-key", "");
      if (!data["apikey"] && KeyStore.isprotected(ZPrefs.get("custom-ai-api-key", ""))) throw cannotread("Custom AI");
      data["model"] = ZPrefs.get("custom-ai-model", "");
      data["options"] = ZPrefs.get("custom-ai-options", "");
      data["systemmessage"] = ZPrefs.get("custom-ai-system-message", DEFAULT_TEXTS.systemmessage);
      data["userprompt"] = ZPrefs.get("custom-ai-user-prompt", DEFAULT_TEXTS.userprompt);
      data["format"] = ZPrefs.get("custom-ai-format", DEFAULT_TEXTS.format);
    } else if (key.startsWith("custom-ai-settings/")) {
      const text = await Prefs.get(key);
      const name = key.slice(PREFIX.length);
      if (text === undefined) throw `"${name}" is no longer saved in Ze Notes' settings. Choose another there.`;
      const found = read(text);
      if (!found) throw `The saved settings of "${name}" are unreadable. Replace or delete it in Ze Notes' settings.`;
      if (CustomAi.serviceof(found)) return serviceparams(name, found);
      data = found;
      if (KeyStore.isprotected(data["apikey"])) {
        const apikey = await KeyStore.read(data["apikey"]);
        if (apikey === null) throw cannotread(`"${name}"`);
        data["apikey"] = apikey;
      } else {
        try {
          data["apikey"] = Crypto.decrypt(data["apikey"], Config.znkey);
        } catch (e) {
          Zotero.log(e);
        }
      }
    }

    try {
      data["format"] = this.eval(data["format"], []);
    } catch (e) {
      throw "Please check Custom AI Format settings: \n" + e;
    }

    return data;
  },

  applyvar(obj: any, params: Record<string, string>): any {
    if (typeof obj === "string") {
      return Object.keys(params).reduce(
        (str, key) => str.replace(new RegExp(`\\$\\{${key}\\}`, "g"), () => params[key]),
        obj,
      );
    } else if (Array.isArray(obj)) {
      return obj.map((item) => CustomAi.applyvar(item, params));
    } else if (typeof obj === "object" && obj !== null) {
      return Object.fromEntries(Object.entries(obj).map(([key, value]) => [key, CustomAi.applyvar(value, params)]));
    }
    return obj;
  },

  async prompt(data: string, key: string) {
    const params = (await this.params(key)) as any;
    if (params.config) {
      const { config, model, maxtoken, systemmessage, userprompt } = params;
      const usercontents = [userprompt || config.defaultuser, data];
      return Providers.request(config, {
        system: systemmessage || config.defaultsystem,
        usercontents,
        model,
        maxtoken,
      });
    }
    params.data = data;
    let options = {} as any;
    try {
      options = JSON.parse(params["options"].split("\n").join(" "));
    } catch (e) {
      throw "Please check Custom AI options settings: \n" + e;
    }
    options = this.applyvar(options, params) as any;
    options["body"] = JSON.stringify(options["body"]);
    return Request.send(params["url"], options, params["format"]);
  },

  /** Corrects a text read in an image, with the texts of the saved one; those it leaves empty are of a correction. */
  async correct(text: string, key: string) {
    const { config, model, maxtoken, systemmessage, userprompt } = await CustomAi.params(key);
    if (!config) return CustomAi.prompt(text, key);
    const usercontents = userprompt ? [userprompt, text] : [text];
    return Providers.request(config, { system: systemmessage || CORRECTION_PROMPT, usercontents, model, maxtoken });
  },

  async deletesetting(name: string) {
    return await inturn(() => Prefs.remove(name));
  },

  /** The saved name that is the same as this one but for the spaces around it, exactly as saved; "" when none is. */
  async usedname(name: string) {
    const names = (await saved()).map(([key]) => key.slice(PREFIX.length));
    return names.find((used) => used === name) ?? names.find((used) => used.trim() === name.trim()) ?? "";
  },

  /** Replacing one keeps its "Use". The fields are read at once: the caller may change them without waiting. */
  async savesettings(name: string) {
    const url = ZPrefs.get("custom-ai-url", "");
    // The key just typed may still be on its way to where it is saved.
    const typed = KeyStore.writing.get("custom-ai-api-key");
    const apikey = typed ? typed.then(() => ZPrefs.get("custom-ai-api-key", "")) : ZPrefs.get("custom-ai-api-key", "");
    const model = ZPrefs.get("custom-ai-model", "");
    const options = ZPrefs.get("custom-ai-options", "");
    const format = ZPrefs.get("custom-ai-format", "");

    const systemmessage = ZPrefs.get("custom-ai-system-message", "");
    const userprompt = ZPrefs.get("custom-ai-user-prompt", "");
    const fields = { name, url, apikey, model, options, systemmessage, userprompt, format };
    const key = PREFIX + name;
    return inturn(async () => {
      const data = { ...fields, apikey: await apikey };
      const use = read(await Prefs.get(key))?.use;
      await Prefs.set(key, JSON.stringify(typeof use === "boolean" ? { ...data, use } : data));
    });
  },

  /**
   * Saves one as typed in the settings, all at once, and gives its key. A new one is in the menus; replacing one keeps
   * its "Use". The key of a service is not kept in it.
   */
  async saveentry(name: string, { apikey = "", ...fields }: Record<string, string>): Promise<string> {
    const key = PREFIX + name;
    const kept = CustomAi.serviceof(fields) ? {} : { apikey: await KeyStore.seal(apikey) };
    await inturn(async () => {
      const before = read(await Prefs.get(key));
      const use = before ? before.use : true;
      await Prefs.set(key, JSON.stringify({ name, ...fields, ...kept, ...(typeof use === "boolean" ? { use } : {}) }));
    });
    return key;
  },

  /** Changes one field of a saved one; its key is given as typed. */
  async setfield(key: string, field: string, value: string) {
    return inturn(async () => {
      const data = read(await Prefs.get(key));
      if (!data) throw new Error("This AI is unreadable, or no longer saved.");
      if (field === "apikey" && CustomAi.serviceof(data)) throw new Error("Its key is that of its service.");
      const kept = field === "apikey" ? await KeyStore.seal(value) : value;
      await Prefs.set(key, JSON.stringify({ ...data, [field]: kept }));
    });
  },

  /** Ticks or unticks the "Use" of a saved one. */
  async setuse(key: string, use: boolean) {
    return inturn(async () => {
      const data = read(await Prefs.get(key));
      if (!data) throw new Error("This Custom AI is unreadable, or no longer saved.");
      await Prefs.set(key, JSON.stringify({ ...data, use }));
    });
  },

  /** Those that can be used. The unreadable ones are left out: see `unreadable`. */
  async settinglist() {
    const settings: Record<string, Record<string, any>> = {};
    for (const [key, data] of await saved()) if (data) settings[key] = data;
    return settings;
  },

  /** The same for a menu, which must open without them when they cannot be read. Never fails. */
  async menulist() {
    try {
      return await CustomAi.settinglist();
    } catch (e) {
      // Of a failed read: it holds nothing of what is saved.
      Zotero.log("Ze-Notes: the saved Custom AI could not be read for a menu: " + e);
      return {};
    }
  },

  /** The names of the saved ones that cannot be read, by key, for the settings to show. */
  async unreadable(): Promise<Record<string, string>> {
    const damaged = (await saved()).filter(([, data]) => !data);
    return Object.fromEntries(damaged.map(([key]) => [key, key.slice(PREFIX.length)]));
  },

  /** The saved ones that have a key, for the settings. */
  async keystates() {
    const states = [];
    for (const [key, data] of await saved()) {
      const state = await KeyStore.state(data?.apikey);
      if (state !== "none") states.push({ key, name: `"${key.slice(PREFIX.length)}"`, state });
    }
    return states;
  },

  /** Protects the keys of the saved ones, one by one. One that cannot be protected stays as it is. */
  async protectkeys(): Promise<{ done: number; failed: string[] }> {
    const failed: string[] = [];
    let done = 0;
    for (const { key, name, state } of await CustomAi.keystates()) {
      if (state !== "old") continue;
      await inturn(async () => {
        const data = read(await Prefs.get(key));
        // Deleted or replaced meanwhile
        if (!data || (await KeyStore.state(data.apikey)) !== "old") return;
        const text = await KeyStore.read(data.apikey);
        const apikey = text && (await KeyStore.protect(text));
        if (!apikey) throw new Error("not protected");
        await Prefs.set(key, JSON.stringify({ ...data, apikey }));
        done += 1;
      }).catch(() => failed.push(name));
    }
    return { done, failed };
  },

  escapejson(str: string) {
    str = str.split('"').join('\\"');
    return str;
  },

  escapedata(str: string) {
    str = str.split("'").join("\'");
    str = str.split('"').join("'");
    return str;
  },

  eval(code: string, data: any) {
    const sb = new Zotero.Translate.SandboxManager();
    sb.sandbox.data = data;
    sb.eval("this.sandbox.data=" + code, []);
    return sb.sandbox.data;
  },
};

export default CustomAi;
