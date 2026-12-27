/**
 * What to give each program so that it connects: a command, or a piece of its settings file. Pure.
 *
 * All of them need the same two things, the address and the token; only the form differs. A program that is
 * not here is set up by hand with those.
 */

/** The name this server goes by in a program's settings. */
const NAME = "zenotes";

export interface Program {
  id: string;
  label: string;
  /** What to do with what was copied. */
  then: string;
  setup(url: string, token: string): string;
}

const TERMINAL = "Copied. Run it once in a terminal.";

const bearer = (token: string): { Authorization: string } => ({ Authorization: `Bearer ${token}` });
const json = (value: unknown): string => JSON.stringify(value, null, 2);

/** Cursor's format, which LM Studio follows. */
const mcpServers = (url: string, token: string): string =>
  json({ mcpServers: { [NAME]: { url, headers: bearer(token) } } });

export const PROGRAMS: Program[] = [
  {
    id: "claude-code",
    label: "Claude Code",
    then: TERMINAL,
    setup: (url, token) =>
      `claude mcp add --scope user --transport http ${NAME} ${url} --header "Authorization: Bearer ${token}"`,
  },
  {
    id: "codex",
    label: "Codex",
    then: "Copied. Paste it at the end of .codex/config.toml, in your user folder.",
    setup: (url, token) =>
      `[mcp_servers.${NAME}]\nurl = "${url}"\nhttp_headers = { "Authorization" = "Bearer ${token}" }\n`,
  },
  {
    id: "gemini-cli",
    label: "Gemini CLI",
    then: TERMINAL,
    setup: (url, token) =>
      `gemini mcp add --scope user --transport http --header "Authorization: Bearer ${token}" ${NAME} ${url}`,
  },
  {
    id: "vscode",
    label: "VS Code",
    then: "Copied. In VS Code, run “MCP: Open User Configuration” and paste it there.",
    setup: (url, token) => json({ servers: { [NAME]: { type: "http", url, headers: bearer(token) } } }),
  },
  {
    id: "cursor",
    label: "Cursor",
    then: "Copied. Paste it in .cursor/mcp.json, in your user folder.",
    setup: mcpServers,
  },
  {
    id: "lm-studio",
    label: "LM Studio",
    then: "Copied. Paste it in LM Studio's mcp.json.",
    setup: mcpServers,
  },
];
