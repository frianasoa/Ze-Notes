/**
 * MCP (the Model Context Protocol) as JSON-RPC messages, and nothing else — AI zone.
 *
 * An AI program (Claude Code and others) speaks it to `index.ts`. Adapted from Clew Desktop's
 * `src/mcp.js`, which does the same for yaqatw's tools. Methods: `initialize`, `ping`,
 * `tools/list`, `tools/call`; notifications are taken and nothing is done with them. Answers are
 * plain JSON: no event stream, no session.
 *
 * Pure: it knows its tools by the list it is given and nothing of Zotero, so it is tested alone
 * (`test/protocol.test.mjs`).
 */

/** Newest first: an `initialize` asking for one of these gets it, any other the newest. */
export const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_BATCH = 20;

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const NO_METHOD = -32601;
const BAD_PARAMS = -32602;
const INTERNAL = -32603;

export interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** True when the tool changes nothing: a client may then run it without asking. */
  readOnly: boolean;
  /** True when it may ask a service outside this computer. */
  online?: boolean;
  /** The answer, as text for the program. */
  run(args: Record<string, unknown>): Promise<string>;
}

/** Something the program can act on (a wrong key, a page that is not there): told as the tool's answer. */
export class ToolError extends Error {}

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => v !== null && typeof v === "object" && !Array.isArray(v);

const failure = (id: unknown, code: number, message: string): Json => ({
  jsonrpc: "2.0",
  id,
  error: { code, message },
});

class RpcError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

export function createProtocol(options: {
  tools: Tool[];
  version: string;
  instructions: string;
  /** Told of an error nobody foresaw. */
  log?: (message: string) => void;
}): { answer(text: string): Promise<unknown> } {
  const byName = new Map(options.tools.map((t) => [t.name, t]));

  async function call(params: unknown): Promise<Json> {
    if (!isObject(params) || typeof params["name"] !== "string") {
      throw new RpcError(BAD_PARAMS, "tools/call needs a tool name.");
    }
    const tool = byName.get(params["name"]);
    if (!tool) throw new RpcError(BAD_PARAMS, `Unknown tool: ${params["name"]}`);
    const args = params["arguments"] ?? {};
    if (!isObject(args)) throw new RpcError(BAD_PARAMS, "Tool arguments must be an object.");
    try {
      return { content: [{ type: "text", text: await tool.run(args) }], isError: false };
    } catch (e) {
      if (!(e instanceof ToolError)) options.log?.(`${tool.name}: ${String((e as Error)?.message ?? e)}`);
      return { content: [{ type: "text", text: String((e as Error)?.message ?? e) }], isError: true };
    }
  }

  const methods = new Map<string, (params: unknown) => unknown>([
    [
      "initialize",
      (params) => {
        const asked = isObject(params) ? params["protocolVersion"] : undefined;
        return {
          protocolVersion: typeof asked === "string" && PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "ze-notes", title: "Ze-Notes", version: options.version },
          instructions: options.instructions,
        };
      },
    ],
    ["ping", () => ({})],
    [
      "tools/list",
      () => ({
        tools: options.tools.map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: {
            title: t.title,
            readOnlyHint: t.readOnly,
            destructiveHint: false,
            openWorldHint: t.online === true,
          },
        })),
      }),
    ],
    ["tools/call", call],
  ]);

  /** One message's answer; `null` for a notification or a response, which get none. */
  async function one(message: unknown): Promise<Json | null> {
    if (!isObject(message) || message["jsonrpc"] !== "2.0") {
      return failure(null, INVALID_REQUEST, "Not a JSON-RPC 2.0 message.");
    }
    const rawId = message["id"];
    const id = typeof rawId === "string" || typeof rawId === "number" ? rawId : null;
    const method = message["method"];
    if (typeof method !== "string") {
      return id === null || "result" in message || "error" in message
        ? null
        : failure(id, INVALID_REQUEST, "No method.");
    }
    if (!("id" in message)) return null;
    const fn = methods.get(method);
    if (!fn) return failure(id, NO_METHOD, `Unknown method: ${method}`);
    try {
      return { jsonrpc: "2.0", id, result: await fn(message["params"]) };
    } catch (e) {
      if (e instanceof RpcError) return failure(id, e.code, e.message);
      options.log?.(`${method}: ${String((e as Error)?.message ?? e)}`);
      return failure(id, INTERNAL, "Internal error.");
    }
  }

  return {
    /** A request body's answer, or `null` when there is nothing to answer (HTTP 202). */
    async answer(text) {
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return failure(null, PARSE_ERROR, "Not JSON.");
      }
      if (!Array.isArray(body)) return one(body);
      if (body.length === 0 || body.length > MAX_BATCH) {
        return failure(null, INVALID_REQUEST, `A batch holds 1 to ${MAX_BATCH} messages.`);
      }
      const answers: Json[] = [];
      for (const message of body) {
        const answer = await one(message);
        if (answer) answers.push(answer);
      }
      return answers.length > 0 ? answers : null;
    },
  };
}
