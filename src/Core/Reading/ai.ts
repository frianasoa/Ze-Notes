/**
 * Which AIs the reading pass can use, and how it asks each one.
 *
 * The same AIs Ze-Notes' own menus offer, from the person's settings, read-only:
 *
 * - the built-in providers (`../Ai/Providers.ts`), each usable when it has an API key **and** a
 *   model (OpenAI, for one, has no default model, and a key alone would fail on the first request);
 * - the default Custom AI, when its URL is set, and every saved Custom AI preset with "Use" ticked,
 *   the list `ReaderMenu.ts` and the bridge's commands offer. Those saved for a built-in service are asked
 *   as it is, with a model and a longest answer of their own; no thinking nor batch, which are read
 *   from the service's own settings (`claude.ts`, `jobs.ts`).
 *
 * A Custom AI is reached through its own request template: the reading pass's prompt goes into
 * the template's `${systemmessage}`, `${userprompt}` and `${data}`, exactly where the preset's own
 * texts would go, and the preset's `format` reads the answer.
 *
 * What cannot be used is not offered: it is named, with the reason, so the person finds out
 * before running rather than after.
 *
 * Claude alone takes a level of thinking (`claude.ts`), which `claude` says; Claude, OpenAI and
 * Gemini can be sent a batch (`batchapi.ts`), which `batch` says.
 */
import Ai from "../Ai";
import Request from "../Request";
import ZPrefs from "../ZPrefs";
import { batchApiFor } from "./batchapi";
import { askClaude } from "./claude";
import type { Thinking } from "./claude";

export interface ReadingAi {
  id: string;
  label: string;
  /** The model or the endpoint, so the person sees what will run. */
  detail: string;
  /** Ze-Notes' Claude provider: thinking is offered for it alone. */
  claude?: boolean;
  /** A provider with a batch API (`batchapi.ts`): Claude, OpenAI, Gemini. */
  batch?: boolean;
  /** A built-in provider's model as its settings name it (Gemini's with `models/`). */
  model?: string;
  /** Of a saved one: the built-in provider it asks, and its longest answer, 0 when it has none. */
  service?: string;
  maxtoken?: number;
  /** `thinking` is read by Claude only; the others ignore it. */
  ask(system: string, user: string, options?: { thinking?: Thinking }): Promise<string>;
}

export interface NotUsable {
  label: string;
  why: string;
}

export interface ReadingAis {
  usable: ReadingAi[];
  notUsable: NotUsable[];
  /** Why each AI that is set up but not offered is not, by id, in words for the person. */
  absent: Record<string, string>;
  /** False when the saved Custom AIs could not be read: one that is missing is then not known to be gone. */
  customsRead: boolean;
}

const joined = (reply: unknown): string => (Array.isArray(reply) ? reply.join("\n") : String(reply ?? ""));

/** A Custom AI, asked through its own template with the reading pass's texts put in. */
function customAi(key: string, label: string, detail: string): ReadingAi {
  return {
    id: `custom:${key}`,
    label,
    detail,
    async ask(system, user) {
      const params: any = await Ai.CustomAI.params(key);
      params.systemmessage = system;
      params.userprompt = "Reply with the JSON array only, as the system message says.";
      params.data = user;
      let options: any;
      try {
        options = JSON.parse(String(params.options ?? "").split("\n").join(" "));
      } catch (e) {
        throw new Error(`The request options of "${label}" are not valid JSON: ${e}`);
      }
      options = Ai.CustomAI.applyvar(options, params);
      options.body = JSON.stringify(options.body);
      return joined(await Request.send(params.url, options, params.format));
    },
  };
}

/** One saved for a built-in provider: asked with that provider's key, and its own model and longest answer. */
function savedAi(key: string, preset: Record<string, any>, config: zty.AiProviderConfig): ReadingAi {
  const model = String(preset.model);
  const maxtoken = parseInt(preset.maxtoken) || 0;
  return {
    id: `custom:${key}`,
    label: String(preset.name ?? key),
    detail: `${config.label}, ${model.replace(/^models\//, "")}`,
    ...{ model, service: config.id, maxtoken },
    async ask(system, user) {
      return joined(await Ai.Providers.request(config, { system, usercontents: [user], model, maxtoken }));
    },
  };
}

function hostOf(url: string): string {
  const m = /^[a-z]+:\/\/([^/]+)/i.exec(url);
  return m ? m[1]! : url;
}

/**
 * A built-in provider asked with a given model: the one in its settings, or, to ask again a part a
 * batch left cut off, the one the batch was sent with.
 */
export function directAi(providerID: string, model: string): ReadingAi {
  const config = Ai.Providers.configs[providerID]!;
  const batch = batchApiFor(providerID) !== null;
  if (providerID === "claude") {
    return {
      id: providerID,
      label: config.label,
      detail: model,
      model,
      claude: true,
      batch,
      ask: (system, user, options) => askClaude(model, system, user, options?.thinking ?? "default"),
    };
  }
  return {
    id: providerID,
    label: config.label,
    detail: model.replace(/^models\//, ""),
    model,
    batch,
    async ask(system, user) {
      return joined(await Ai.Providers.request(config, { system, usercontents: [user], model }));
    },
  };
}

export async function readingAis(): Promise<ReadingAis> {
  const usable: ReadingAi[] = [];
  const notUsable: NotUsable[] = [];
  const absent: Record<string, string> = {};
  let customsRead = false;

  for (const config of Object.values(Ai.Providers.configs)) {
    const apikey = await Ai.Providers.apikey(config);
    const model = String(ZPrefs.get(config.modelpref, config.defaultmodel) || "");
    if (!apikey) {
      notUsable.push({ label: config.label, why: "no API key" });
      absent[config.id] = `${config.label} has no API key in Ze Notes' settings. Choose another AI.`;
      continue;
    }
    if (!model) {
      notUsable.push({ label: config.label, why: "no model chosen" });
      absent[config.id] = `${config.label} has no model chosen in Ze Notes' settings. Choose another AI.`;
      continue;
    }
    usable.push(directAi(config.id, model));
  }

  const url = String(ZPrefs.get("custom-ai-url", "") || "").trim();
  if (url) {
    const model = String(ZPrefs.get("custom-ai-model", "") || "");
    usable.push(customAi("custom-ai", "Custom AI (default)", model || hostOf(url)));
  } else {
    absent["custom:custom-ai"] = "The default Custom AI has no URL in Ze Notes' settings. Choose another AI.";
  }

  try {
    const presets = await Ai.CustomAI.settinglist();
    for (const key of Object.keys(presets).sort()) {
      const preset = presets[key];
      if (!preset?.use) {
        absent[`custom:${key}`] =
          `"Use" is no longer ticked for "${preset?.name}" in Ze Notes' settings. Choose another AI.`;
        continue;
      }
      const service = Ai.CustomAI.serviceof(preset);
      if (service) {
        const config = Ai.Providers.find(service);
        let why = "";
        if (!config) why = "a service that this Ze Notes does not have";
        else if (!(await Ai.Providers.apikey(config))) why = "no API key";
        else if (!preset.model) why = "no model chosen";
        if (config && !why) {
          usable.push(savedAi(key, preset, config));
          continue;
        }
        notUsable.push({ label: String(preset.name ?? key), why });
        absent[`custom:${key}`] = `"${preset.name}" has ${why} in Ze Notes' settings. Choose another AI.`;
        continue;
      }
      if (!String(preset.url ?? "").trim()) {
        notUsable.push({ label: String(preset.name ?? key), why: "no URL" });
        absent[`custom:${key}`] = `"${preset.name}" has no URL in Ze Notes' settings. Choose another AI.`;
        continue;
      }
      usable.push(
        customAi(key, String(preset.name ?? key), String(preset.model || hostOf(String(preset.url)))),
      );
    }
    for (const [key, name] of Object.entries(await Ai.CustomAI.unreadable())) {
      absent[`custom:${key}`] = `The saved settings of "${name}" are unreadable. Choose another AI.`;
    }
    customsRead = true;
  } catch {
    // A preset list that will not load costs those entries and nothing else.
  }

  return { usable, notUsable, absent, customsRead };
}

/** Why an AI chosen before, by its id, is not among those offered, in words for the person. */
export function whyAbsent(found: ReadingAis, id: string): string {
  if (found.absent[id]) return found.absent[id];
  const name = id.replace(/^custom:/, "").replace(/^custom-ai-settings\//, "");
  if (id.startsWith("custom:") && !found.customsRead) {
    return `"${name}" cannot be found now: the saved Custom AIs could not be read. Try again later, or choose another AI.`;
  }
  return `"${name}" is no longer saved in Ze Notes' settings. Choose another AI.`;
}

/**
 * Throws, with the reason, when an AI chosen can no longer be used. A list that cannot be read for a
 * moment is no reason to stop: asking the AI then says what is wrong, if anything is.
 */
export async function checkUsable(id: string): Promise<void> {
  let found: ReadingAis;
  try {
    found = await readingAis();
  } catch {
    return;
  }
  if (found.usable.some((ai) => ai.id === id)) return;
  if (!found.absent[id] && id.startsWith("custom:") && !found.customsRead) return;
  throw new Error(whyAbsent(found, id));
}
