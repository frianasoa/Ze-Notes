import CustomAI from "../../Core/Ai/CustomAI";
import Providers from "../../Core/Ai/Providers";
import ZPrefs from "../../Core/ZPrefs";

/** What the prompts of the settings say of the form the "Prompt on ..." menus send. The chat sends another. */
const FORMAT = /\s*\((?:the )?(?:input )?format is json\)/gi;

/** The prompts of the settings, each once, to be asked in the chat: those of each AI, and of the Custom AIs in use. */
export async function readyquestions(): Promise<string[]> {
  const prompts = Object.values(Providers.configs).map((ai) => ZPrefs.get(ai.userpref, ai.defaultuser));
  if (String(ZPrefs.get("custom-ai-url", "")).trim()) prompts.push(ZPrefs.get("custom-ai-user-prompt", ""));
  for (const custom of Object.values(await CustomAI.menulist())) if (custom.use) prompts.push(custom.userprompt);
  const questions = prompts.map((prompt) =>
    String(prompt ?? "")
      .replace(FORMAT, "")
      .trim(),
  );
  return [...new Set(questions.filter(Boolean))];
}
