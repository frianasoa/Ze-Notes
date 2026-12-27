// What each program is given to connect: the address and the token, in the form its own documentation asks for.
//   node --test src/Core/Mcp/test/connect.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../connect.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const M = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const URL_ = "http://127.0.0.1:23121/mcp";
const given = Object.fromEntries(M.PROGRAMS.map((p) => [p.id, p.setup(URL_, "a-B_1")]));
const headers = { Authorization: "Bearer a-B_1" };

test("each program is there once, with the address, the token and what to do next", () => {
  assert.equal(new Set(M.PROGRAMS.map((p) => p.label)).size, M.PROGRAMS.length);
  for (const { id, then } of M.PROGRAMS) {
    assert.ok(given[id].includes(URL_) && given[id].includes("Bearer a-B_1"), id);
    assert.match(then, /^Copied\. /);
  }
});

test("commands are one line, to run in any terminal", () => {
  for (const id of ["claude-code", "gemini-cli"]) {
    assert.match(given[id], /^(claude|gemini) mcp add --scope user --transport http /);
    assert.doesNotMatch(given[id], /\n|'/);
  }
});

test("settings are whole files in each program's own format", () => {
  assert.deepEqual(JSON.parse(given.vscode), { servers: { zenotes: { type: "http", url: URL_, headers } } });
  for (const id of ["cursor", "lm-studio"]) {
    assert.deepEqual(JSON.parse(given[id]), { mcpServers: { zenotes: { url: URL_, headers } } });
  }
  assert.equal(
    given.codex,
    `[mcp_servers.zenotes]\nurl = "${URL_}"\nhttp_headers = { "Authorization" = "Bearer a-B_1" }\n`,
  );
});
