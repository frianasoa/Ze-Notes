/**
 * Ze-Notes for AI programs, over MCP (see `../Extensions.ts`).
 *
 * `POST http://127.0.0.1:23121/mcp`, for a program on this computer such as Claude Code. It reads
 * the papers of the collections the person allowed and proposes passages to highlight; the person
 * reviews them in the Reading pass window, or has them highlighted at once (`accept.ts`) and
 * deletes there what does not fit. With a switch for each, it also adds references and PDFs
 * (`adding.ts`) and proposes corrections of references (`editing.ts`). Off by default.
 *
 * A server of its own rather than a route of the browser bridge (`../Bridge/`), so either can run
 * without the other and neither's permissions say anything about the other's. It is the same
 * server class the bridge uses, Mozilla's `httpd.sys.mjs`, which Zotero ships.
 *
 * Who gets in: a program on this computer (the socket is loopback only, and the Host must say so),
 * with this server's own token. A request with an Origin is a web page's and is always refused.
 */
import pkg from "../../../package.json";
import AiLibrary from "../AiLibrary";
import { header, readBody, sendEmpty, sendError, sendJson } from "../Bridge/http";
import type { BridgeRequest, BridgeResponse } from "../Bridge/http";
import { createAddingTools } from "./adding";
import { PROGRAMS } from "./connect";
import { createEditingTools } from "./editing";
import { allowedCollections, forgetPages, pathOf } from "./library";
import { McpPrefs } from "./prefs";
import type { CollectionRef } from "./prefs";
import { createProtocol } from "./protocol";
import { createTools, INSTRUCTIONS } from "./tools";

interface HttpServerInstance {
  registerPrefixHandler(prefix: string, handler: (req: any, res: any) => void): void;
  start(port: number): void;
  stop(): Promise<void>;
}

/** A collection as the settings list it. */
export interface CollectionChoice extends CollectionRef {
  /** "My Library › Thesis › Chapter 2". */
  label: string;
}

const PATH = "/mcp";

const log = (message: string): void => Zotero.log(`ZeNotes MCP: ${message}`);

/** A note in the corner of Zotero: what an AI program just sent or added. */
function tell(message: string): void {
  try {
    const win = new (Zotero as any).ProgressWindow({ closeOnClick: true });
    win.changeHeadline("Ze-Notes");
    win.addDescription(message);
    win.show();
    win.startCloseTimer(10000);
  } catch (e) {
    // What was done is done either way, and can be seen in Zotero.
    log(`no notice shown - ${e}`);
  }
}

const notify = (paper: string, count: number, saved: boolean): void =>
  tell(
    `${count} highlight${count === 1 ? "" : "s"} ${saved ? "added to" : "proposed for"} ${paper}. To ${saved ? "change or delete" : "review"}: open the PDF, right-click, Ze-Notes › Reading pass…`,
  );

const protocol = createProtocol({
  tools: [...createTools(notify), ...createAddingTools(tell), ...createEditingTools(tell)],
  version: pkg.version,
  instructions: INSTRUCTIONS,
  log,
});

/** The answer to one request, written to `response`. */
async function handle(request: BridgeRequest, response: BridgeResponse, port: number): Promise<void> {
  const refuse = (status: number, code: string, message: string): void =>
    sendError(response, status, code, message, null);

  const host = header(request, "Host") ?? "";
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
    return refuse(403, "bad_host", "Only for programs on this computer");
  }
  if (header(request, "Origin") !== null) return refuse(403, "no_pages", "Not for web pages");
  if (request.path !== PATH) return refuse(404, "no_route", `Only ${PATH} is here`);

  const authorization = header(request, "Authorization") ?? "";
  const token = /^Bearer +(\S+)$/i.exec(authorization)?.[1] ?? "";
  if (!(await McpPrefs.tokenIs(token))) {
    return refuse(
      401,
      "unauthorized",
      "Missing or wrong token: copy it from Zotero, Settings, Ze Notes, AI programs (MCP)",
    );
  }
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST", false);
    return refuse(405, "post_only", "Only POST is answered: there is no event stream");
  }
  // The server reads a body by its Content-Length alone, so one sent without looks empty.
  if (!request.hasHeader("Content-Length")) return refuse(411, "length_required", "Content-Length is needed");

  const body = readBody(request);
  if (body === null) return refuse(413, "too_large", "The request is over 2 MB");
  const answer = await protocol.answer(body);
  if (answer === null) return sendEmpty(response, 202, null);
  sendJson(response, 200, answer, null);
}

const Mcp = {
  server: null as HttpServerInstance | null,
  state: "stopped" as "stopped" | "listening" | "error",
  message: "",
  port: 0,
  lastRequest: null as Date | null,

  init(): void {
    if (McpPrefs.enabled()) this.start();
  },

  start(): void {
    if (this.server) return;
    const port = McpPrefs.port();
    try {
      const { HttpServer } = ChromeUtils.importESModule("chrome://remote/content/server/httpd.sys.mjs") as {
        HttpServer: new () => HttpServerInstance;
      };
      const server = new HttpServer();
      server.registerPrefixHandler("/", (request: BridgeRequest, response: BridgeResponse) => {
        // The server does not wait for a handler: the response is finished when the work is done.
        response.processAsync();
        void handle(request, response, port)
          .catch((e) => {
            log(`request failed - ${e}`);
            sendError(response, 500, "internal", "Ze-Notes failed to handle this request", null);
          })
          .catch(() => undefined)
          .then(() => {
            this.lastRequest = new Date();
            response.finish();
          })
          // The program went away before its answer: there is nobody left to tell.
          .catch(() => undefined);
      });
      server.start(port);
      this.server = server;
      this.port = port;
      this.state = "listening";
      this.message = "";
      log(`listening on 127.0.0.1:${port}`);
    } catch (e) {
      this.state = "error";
      this.message = String(e);
      log(`could not start - ${e}`);
    }
  },

  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    this.state = "stopped";
    this.message = "";
    forgetPages();
    try {
      await server?.stop();
    } catch (e) {
      log(`error while stopping - ${e}`);
    }
  },

  // --- For the settings pane (parts/mcp.js) -------------------------------------------------------

  /** Applies a change of the switch or the port. */
  async restart(): Promise<void> {
    await this.stop();
    if (McpPrefs.enabled()) this.start();
  },

  status(): { state: string; message: string; port: number; lastRequest: Date | null } {
    return { state: this.state, message: this.message, port: this.port, lastRequest: this.lastRequest };
  },

  token: () => McpPrefs.token(),
  newToken: () => McpPrefs.newToken(),

  address: (): string => `http://127.0.0.1:${McpPrefs.port()}${PATH}`,

  /** The programs whose setup is known, to choose from. */
  programs: (): { id: string; label: string }[] => PROGRAMS.map(({ id, label }) => ({ id, label })),

  /** What one of them needs to connect, and what to do with it. */
  async setup(id: string): Promise<{ text: string; then: string }> {
    const program = PROGRAMS.find((p) => p.id === id);
    if (!program) throw new Error(`No program ${id}`);
    return { text: program.setup(this.address(), await McpPrefs.token()), then: program.then };
  },

  /** The collections allowed. One deleted since is still listed, so it can be taken out. */
  collections(): CollectionChoice[] {
    return McpPrefs.collections().map((ref) => {
      const collection: any = Zotero.Collections.getByLibraryAndKey(ref.libraryID, ref.key);
      const gone = !collection || collection.deleted;
      return { ...ref, label: gone ? `(deleted collection ${ref.key})` : labelOf(collection) };
    });
  },

  /** Every collection there is, to choose from; those allowed already, or inside one, left out. */
  async choices(): Promise<CollectionChoice[]> {
    const taken = new Set((await allowedCollections()).map((c) => c.id));
    const all: any[] = Zotero.Libraries.getAll()
      .filter((library: any) => library.libraryType !== "feed")
      .flatMap((library: any) => Zotero.Collections.getByLibrary(library.libraryID, true) as any[]);
    return all
      .filter((c) => !c.deleted && !taken.has(c.id) && !AiLibrary.holds(c))
      .map((c) => ({ libraryID: c.libraryID, key: c.key, label: labelOf(c) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  },

  allow(ref: CollectionRef): void {
    McpPrefs.setCollections([...McpPrefs.collections(), ref]);
  },

  disallow(ref: CollectionRef): void {
    McpPrefs.setCollections(McpPrefs.collections().filter((c) => c.libraryID !== ref.libraryID || c.key !== ref.key));
  },
};

function labelOf(collection: any): string {
  const library: any = Zotero.Libraries.get(collection.libraryID);
  return `${library?.name ?? "Library"} › ${pathOf(collection)}`;
}

export default Mcp;
