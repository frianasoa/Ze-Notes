import ZPrefs from "../ZPrefs";
import Request from "../Request";
import { nolistOf } from "./errors";

export const CORRECTION_PROMPT = `You are an OCR correction specialist.

Given raw OCR output from a scanned document, output ONLY the corrected text — no explanations, no commentary, no preamble, no labels. Do not describe what you changed. If the text needs no correction, output it as-is.

Corrections to apply:
1. Fix OCR errors and typos
2. Remove erroneous spaces or line breaks inserted by OCR
3. Preserve the original meaning and structure
4. Preserve the original language — do not translate. Do not paraphrase.`;

const ACADEMIC_SYSTEM = "You are an academic assistant helping in literature review.";
const SUMMARIZE_USER = "Summarize the following information (the input format is json).";

/** OpenAI's and DeepSeek's answer to a conversation. */
const readchat = (data: any): zty.AiReply => {
  const [{ message, finish_reason }] = data.choices;
  const { prompt_tokens, completion_tokens } = data.usage ?? {};
  return {
    text: message.content || message.refusal || "",
    model: data.model ?? "",
    tokens: data.usage ? { sent: prompt_tokens ?? 0, received: completion_tokens ?? 0 } : null,
    stopped: finish_reason === "stop" ? "" : (finish_reason ?? ""),
  };
};

const configs: Record<string, zty.AiProviderConfig> = {
  openai: {
    id: "openai",
    label: "OpenAI",
    keysurl: "https://platform.openai.com/api-keys",
    apikeypref: "openai-api-key",
    modelpref: "openai-model",
    defaultmodel: "",
    maxtokenpref: "openai-max-token",
    maxtokenlimit: 10000,
    systempref: "openai-system-message",
    defaultsystem: ACADEMIC_SYSTEM,
    userpref: "openai-user-prompt",
    defaultuser: SUMMARIZE_USER,
    url: () => "https://api.openai.com/v1/chat/completions",
    headers: (apikey) => ({
      Authorization: "Bearer " + apikey,
      "Content-Type": "application/json",
    }),
    payload: ({ model, system, usercontents, maxtoken }) => {
      const payload: any = {
        model: model,
        messages: [{ role: "system", content: system }, ...usercontents.map((content) => ({ role: "user", content }))],
      };
      // `max_tokens` is deprecated there, and refused by the models that reason.
      if (maxtoken > 0) {
        payload["max_completion_tokens"] = maxtoken;
      }
      return payload;
    },
    format: (data: any) => data.choices.map((e: any) => e.message.content),
    conversation: ({ model, system, messages, maxtoken }) => ({
      model,
      messages: [{ role: "system", content: system }, ...messages],
      ...(maxtoken > 0 ? { max_completion_tokens: maxtoken } : {}),
    }),
    read: readchat,
    modelsurl: () => "https://api.openai.com/v1/models",
    modelsheaders: (apikey) => ({
      Authorization: "Bearer " + apikey,
      "Content-Type": "application/json",
    }),
  },

  gemini: {
    id: "gemini",
    label: "Gemini",
    keysurl: "https://aistudio.google.com/apikey",
    apikeypref: "gemini-api-key",
    modelpref: "gemini-model",
    defaultmodel: "models/gemini-3.6-flash",
    systempref: "gemini-system-message",
    defaultsystem: ACADEMIC_SYSTEM,
    userpref: "gemini-user-prompt",
    defaultuser: SUMMARIZE_USER,
    url: (model, apikey) => `https://generativelanguage.googleapis.com/v1beta/${model}:generateContent?key=${apikey}`,
    headers: () => ({
      "Content-Type": "application/json",
    }),
    payload: ({ system, usercontents }) => ({
      system_instruction: { parts: [{ text: system }] },
      contents: [{ parts: usercontents.map((text) => ({ text })) }],
    }),
    format: (data: any) => {
      if (data.candidates && data.candidates.length > 0) {
        return data.candidates.map((e: any) => e.content?.parts?.map((p: any) => p.text).join("") || "");
      }
      return [];
    },
    conversation: ({ system, messages }) => ({
      system_instruction: { parts: [{ text: system }] },
      contents: messages.map(({ role, content }) => ({
        role: role === "assistant" ? "model" : "user",
        parts: [{ text: content }],
      })),
    }),
    read: (data: any) => {
      // Without candidates, the question itself was refused.
      const candidate = data.candidates?.[0];
      const reason = candidate?.finishReason ?? data.promptFeedback?.blockReason ?? "";
      const usage = data.usageMetadata;
      const parts = (candidate?.content?.parts ?? []).filter((e: any) => e.text && !e.thought);
      return {
        text: parts.map((e: any) => e.text).join(""),
        model: data.modelVersion ?? "",
        tokens: usage
          ? {
              sent: usage.promptTokenCount ?? 0,
              received: (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0),
            }
          : null,
        stopped: reason === "STOP" ? "" : reason === "MAX_TOKENS" ? "length" : reason,
      };
    },
    modelsurl: (apikey) => `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${apikey}`,
    modelsheaders: () => ({
      "Content-Type": "application/json",
    }),
  },

  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    keysurl: "https://platform.deepseek.com/api_keys",
    apikeypref: "deepseek-api-key",
    legacyapikeypref: "deepseek-apikey",
    modelpref: "deepseek-model",
    defaultmodel: "deepseek-flash",
    systempref: "deepseek-system-message",
    defaultsystem: "You are a helpful assistant.",
    userpref: "deepseek-user-prompt",
    defaultuser: SUMMARIZE_USER,
    url: () => "https://api.deepseek.com/chat/completions",
    headers: (apikey) => ({
      Authorization: "Bearer " + apikey,
      "Content-Type": "application/json",
    }),
    payload: ({ model, system, usercontents }) => ({
      model: model,
      messages: [{ role: "system", content: system }, ...usercontents.map((content) => ({ role: "user", content }))],
      stream: false,
    }),
    format: (data: any) => data.choices.map((e: any) => e.message.content),
    conversation: ({ model, system, messages }) => ({
      model,
      messages: [{ role: "system", content: system }, ...messages],
      stream: false,
    }),
    read: readchat,
    staticmodels: { data: [{ id: "deepseek-flash" }, { id: "deepseek-v4-pro" }] },
  },

  claude: {
    id: "claude",
    label: "Claude",
    keysurl: "https://platform.claude.com/settings/keys",
    apikeypref: "claude-api-key",
    modelpref: "claude-model",
    defaultmodel: "claude-sonnet-4-6",
    maxtokenpref: "claude-max-token",
    maxtokenlimit: 100000,
    systempref: "claude-system-message",
    defaultsystem: ACADEMIC_SYSTEM,
    userpref: "claude-user-prompt",
    defaultuser: SUMMARIZE_USER,
    url: () => "https://api.anthropic.com/v1/messages",
    headers: (apikey) => ({
      "x-api-key": apikey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    }),
    payload: ({ usercontents, ...settings }) =>
      configs.claude.conversation({
        ...settings,
        messages: [{ role: "user", content: usercontents.join("\n\n") }],
      }),
    conversation: ({ model, system, messages, maxtoken }) => ({
      model,
      // Thinking counts against this limit, and current models (Haiku 5.5, Opus 5.5…) think by
      // default: at 1024 the thinking alone could use it all, leaving no answer.
      max_tokens: maxtoken > 0 ? maxtoken : 16000,
      system: system,
      messages,
    }),
    format: (data: any) => {
      // A model that thinks answers with `thinking` blocks before the text; only the text is the answer.
      const texts = (data.content ?? []).filter((e: any) => e.type === "text").map((e: any) => e.text);
      if (texts.length === 0 && data.stop_reason === "max_tokens") {
        throw new Error(
          `Claude used all the tokens it was allowed (${data.usage?.output_tokens ?? "?"}, its thinking included) ` +
            "before answering. Raise its maximum of tokens in Ze-Notes' settings.",
        );
      }
      return texts;
    },
    read: (data: any) => {
      const texts = (data.content ?? []).filter((e: any) => e.type === "text").map((e: any) => e.text);
      const usage = data.usage;
      const reason = data.stop_reason ?? "";
      return {
        text: texts.join("\n\n"),
        model: data.model ?? "",
        tokens: usage
          ? {
              // What goes through its cache is counted apart.
              sent:
                (usage.input_tokens ?? 0) +
                (usage.cache_read_input_tokens ?? 0) +
                (usage.cache_creation_input_tokens ?? 0),
              received: usage.output_tokens ?? 0,
            }
          : null,
        stopped: ["end_turn", "stop_sequence"].includes(reason) ? "" : reason === "max_tokens" ? "length" : reason,
      };
    },
    modelsurl: () => "https://api.anthropic.com/v1/models",
    modelsheaders: (apikey) => ({
      "x-api-key": apikey,
      "anthropic-version": "2023-06-01",
    }),
  },
};

/** What stands in for the settings of the service, or adds to its payload. */
type Overrides = { model?: string; maxtoken?: number; extra?: Record<string, unknown> };

/** Sends a payload made with the model and the longest answer of the settings, or those given. */
async function send<T>(
  config: zty.AiProviderConfig,
  params: Overrides,
  payloadof: (settings: { model: string; maxtoken: number }) => unknown,
  format: (data: any) => T,
): Promise<T> {
  const apikey = await Providers.apikey(config);
  const model = params.model || ZPrefs.get(config.modelpref, config.defaultmodel);
  const maxtoken = params.maxtoken ?? (config.maxtokenpref ? parseInt(ZPrefs.get(config.maxtokenpref, "0")) : 0);

  const options = {
    method: "POST",
    headers: config.headers(apikey),
    body: JSON.stringify({ ...(payloadof({ model, maxtoken }) as object), ...params.extra }),
  };
  return Request.send(config.url(model, apikey), options, format);
}

const Providers = {
  configs,

  /** The service with this ID; null when there is none. */
  find(id: string): zty.AiProviderConfig | null {
    return Object.values(configs).find((config) => config.id === id) ?? null;
  },

  async apikey(config: zty.AiProviderConfig): Promise<string> {
    const apikey = await ZPrefs.getb(config.apikeypref);
    if (!apikey && config.legacyapikeypref) {
      return ZPrefs.getb(config.legacyapikeypref);
    }
    return apikey;
  },

  /**
   * One request. `model` and `maxtoken` (0: no limit asked) stand in for those in the settings, and `extra` adds to
   * (or replaces) fields of the provider's payload: the reading pass's thinking settings for Claude.
   */
  async request(
    config: zty.AiProviderConfig,
    params: { system: string; usercontents: string[] } & Overrides,
  ): Promise<string[]> {
    const { system, usercontents } = params;
    return send(config, params, (settings) => config.payload({ ...settings, system, usercontents }), config.format);
  },

  /**
   * One request with a whole conversation: `messages` start and end with one of the "user", and the two roles
   * alternate. The rest as for `request`.
   */
  async converse(
    config: zty.AiProviderConfig,
    params: { system: string; messages: zty.AiMessage[] } & Overrides,
  ): Promise<zty.AiReply> {
    const { system, messages } = params;
    return send(config, params, (settings) => config.conversation({ ...settings, system, messages }), config.read);
  },

  async prompt(config: zty.AiProviderConfig, data: string): Promise<string[]> {
    const system = ZPrefs.get(config.systempref, config.defaultsystem);
    const user = ZPrefs.get(config.userpref, config.defaultuser);
    return Providers.request(config, { system, usercontents: [user, data] });
  },

  async correct(config: zty.AiProviderConfig, text: string): Promise<string> {
    const result = await Providers.request(config, { system: CORRECTION_PROMPT, usercontents: [text] });
    return Array.isArray(result) ? result[0] : result;
  },

  /**
   * The list as the service gives it, or a `problem`: why there is none, to be shown in the settings.
   * Asked with `fetch` itself: `Request.send` gives an error's text, not its status, which tells the cases apart.
   * `typed`: a key not saved yet, to ask with.
   */
  async models(config: zty.AiProviderConfig, typed?: string): Promise<any> {
    if (!config.modelsurl) {
      return config.staticmodels ?? { data: [] };
    }
    const apikey = (typed ?? (await Providers.apikey(config))).trim();
    if (!apikey) return { problem: { text: `There is no key for ${config.label} yet.`, details: "" } };
    const nolist = (status: number, answer?: unknown) => ({
      problem: nolistOf(config.label, status, answer, apikey),
    });
    // Else it could not be sent at all, which would pass for a service out of reach.
    if (/[^\x21-\x7e]/.test(apikey)) return nolist(401);

    let status = 0;
    try {
      const response = await fetch(config.modelsurl(apikey), { headers: config.modelsheaders?.(apikey) ?? {} });
      status = response.status;
      const answer = (await response.json()) as any;
      const list = answer?.data ?? answer?.models;
      const readable = Array.isArray(list) && list.every((e) => typeof (e?.id ?? e?.name) === "string");
      return response.ok && readable ? answer : nolist(status, answer);
    } catch {
      return nolist(status);
    }
  },
};

export default Providers;
