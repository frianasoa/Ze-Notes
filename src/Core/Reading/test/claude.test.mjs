// What the reading pass sends Claude for each level of thinking.
//   node --test src/Core/Reading/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// `claude.ts` reaches Ze-Notes' settings through `ZPrefs` and the provider through `Providers`;
// both are stood in for: no maximum of tokens is set.
const stubs = {
  ZPrefs: "export default { get: (key, fallback) => fallback };",
  Providers: `export default { configs: { claude: { modelpref: "claude-model", defaultmodel: "", maxtokenpref: "claude-max-token" } } };`,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../claude.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  logLevel: "silent",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /(ZPrefs|Providers)$/ }, (args) => ({
          path: args.path.split("/").pop(),
          namespace: "stub",
        }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({ contents: stubs[args.path], loader: "js" }));
      },
    },
  ],
});
const { takesAdaptive, thinkingFields, asThinking } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("Claude 4.6 and later take adaptive thinking; older models a budget", () => {
  for (const model of [
    "claude-opus-4-6",
    "claude-sonnet-4-6",
    "claude-opus-4-8",
    "claude-sonnet-5-5",
    "claude-opus-5-5",
    "claude-haiku-5-5",
    "claude-fable-5-1",
    "claude-something-new",
  ]) {
    assert.equal(takesAdaptive(model), true, model);
  }
  for (const model of [
    "claude-sonnet-4-20250514",
    "claude-opus-4-1-20250805",
    "claude-sonnet-4-5-20250929",
    "claude-haiku-4-5-20251001",
    "claude-haiku-4-5",
    "claude-3-7-sonnet-latest",
    "claude-3-5-haiku-20241022",
  ]) {
    assert.equal(takesAdaptive(model), false, model);
  }
});

test("the model's default sends nothing, as Ze-Notes always did", () => {
  assert.deepEqual(thinkingFields("claude-opus-5-5", "default"), {});
});

test("a level becomes adaptive thinking and an effort, with room for the thinking", () => {
  assert.deepEqual(thinkingFields("claude-sonnet-4-6", "deep"), {
    max_tokens: 32000,
    thinking: { type: "adaptive" },
    output_config: { effort: "high" },
  });
  assert.equal(thinkingFields("claude-opus-5-5", "light").output_config.effort, "low");
});

test("an older model gets a budget below its maximum of tokens", () => {
  const fields = thinkingFields("claude-haiku-4-5", "deep");
  assert.deepEqual(fields.thinking, { type: "enabled", budget_tokens: 16000 });
  assert.ok(fields.max_tokens > fields.thinking.budget_tokens);
  assert.equal(fields.output_config, undefined);
});

test("an unknown level reads as the default", () => {
  assert.equal(asThinking("loud"), "default");
  assert.equal(asThinking("medium"), "medium");
});
