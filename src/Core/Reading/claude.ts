/**
 * What the reading pass can ask of Claude and of no other AI here — AI zone.
 *
 * Offered only when the AI chosen is Ze-Notes' Claude provider (the user's request, 2026-10-28):
 *
 * - **Thinking**: how much Claude reasons before it answers. Newer models (Claude 4.6 and later)
 *   take adaptive thinking and an effort level; older ones (Claude 3, Claude 4.0 to 4.5) a budget
 *   of thinking tokens. "Model's default" sends neither, which is what Ze-Notes always sent.
 *
 * Claude's Message Batches API, with OpenAI's and Gemini's, is in `batchapi.ts`. Other providers
 * have reasoning settings too, each in its own shape; only Claude's thinking is built here.
 */
import Providers from "../Ai/Providers";
import ZPrefs from "../ZPrefs";

export type Thinking = "default" | "light" | "medium" | "deep";
export const THINKING: Thinking[] = ["default", "light", "medium", "deep"];

export const asThinking = (value: unknown): Thinking =>
  THINKING.includes(value as Thinking) ? (value as Thinking) : "default";

const config = (): zty.AiProviderConfig => Providers.configs.claude!;

/** The model Claude is set to in Ze-Notes' settings. */
export const claudeModel = (): string => String(ZPrefs.get(config().modelpref, config().defaultmodel) || "");

/**
 * Whether a model takes adaptive thinking and an effort level: Claude 4.6 and later, and names
 * this does not know (taken as newer). Claude 3 and Claude 4.0 to 4.5 take a token budget instead.
 */
export function takesAdaptive(model: string): boolean {
  if (/^claude-3/.test(model)) return false;
  const m = /^claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d{1,2}))?(?:-|$)/.exec(model);
  if (!m) return true;
  if (m[1] === "fable" || m[1] === "mythos") return true;
  const major = Number(m[2]);
  const minor = Number(m[3] ?? 0);
  return major > 4 || (major === 4 && minor >= 6);
}

const EFFORT: Record<Exclude<Thinking, "default">, string> = { light: "low", medium: "medium", deep: "high" };
/** The thinking budget on older models, in tokens. */
const BUDGET: Record<Exclude<Thinking, "default">, number> = { light: 2048, medium: 6000, deep: 16000 };
/**
 * The least `max_tokens` each level is given, the thinking counting against it: below this the
 * thinking could use it all and leave no answer.
 */
const ROOM: Record<Exclude<Thinking, "default">, number> = { light: 8000, medium: 16000, deep: 32000 };

/** The person's maximum of tokens for Claude, or 0 when not set. */
const maxTokenPref = (): number => parseInt(String(ZPrefs.get(config().maxtokenpref!, "0"))) || 0;

/** The fields added to a request for a level of thinking; none for "default". */
export function thinkingFields(model: string, thinking: Thinking): Record<string, unknown> {
  if (thinking === "default") return {};
  const max = Math.max(maxTokenPref() || 16000, ROOM[thinking]);
  if (takesAdaptive(model)) {
    return { max_tokens: max, thinking: { type: "adaptive" }, output_config: { effort: EFFORT[thinking] } };
  }
  const budget = BUDGET[thinking];
  return { max_tokens: Math.max(max, budget + 8000), thinking: { type: "enabled", budget_tokens: budget } };
}

/** What a level is called where a pass's settings are shown. */
export function thinkingLabel(thinking: Thinking | undefined): string {
  return { default: "model's default", light: "light", medium: "medium", deep: "deep" }[thinking ?? "default"];
}

/** One request to Claude's Messages API, with the level of thinking asked for. */
export async function askClaude(model: string, system: string, user: string, thinking: Thinking): Promise<string> {
  const reply = await Providers.request(config(), {
    system,
    usercontents: [user],
    model,
    extra: thinkingFields(model, thinking),
  });
  return Array.isArray(reply) ? reply.join("\n") : String(reply ?? "");
}

/** The body of one request, as a batch takes it under `params`. */
export function messageParams(
  model: string,
  system: string,
  user: string,
  thinking: Thinking,
): Record<string, unknown> {
  const payload = config().payload({ model, system, usercontents: [user], maxtoken: maxTokenPref() });
  return { ...(payload as Record<string, unknown>), ...thinkingFields(model, thinking) };
}
