/**
 * The AI-written features of Ze-Notes, started and stopped in one place.
 *
 * **AI zones.** Code written with an AI assistant lives in its own folders and uses the original
 * Ze-Notes code only by importing it; the original files are not edited for it:
 *
 * - `src/Core/Extensions.ts` (this file)
 * - `src/Core/Bridge/` — the HTTP bridge for pages such as Clew
 * - `src/Core/Annotate/` — making highlights, shared by the bridge and the reading pass
 * - `src/Core/Mcp/` — the MCP server: an AI program reads papers and proposes highlights
 * - `src/Core/Reading/` — the reading pass: an AI proposes highlights, a person accepts them
 * - `src/Core/Namespaces/` — the table's columns grouped by the namespace in their tags
 * - `app/chrome/content/xhtml/reading/` — the reading pass's own window
 * - `app/chrome/content/xhtml/preferences/parts/mcp.*` — the MCP server's part of the settings
 * - `app/chrome/content/xhtml/preferences/parts/namespaces.*` — the namespaces' part of the settings
 *
 * The original code reaches them through this file alone, at three touch points:
 * `src/Core/index.ts` (it lists `Extensions`), `src/index.ts` (`Extensions.init()`), and
 * `app/chrome/core/appbase.js` (`Extensions.stop()`). `Core.Bridge` stays listed too, because the
 * settings page reads it; `Extensions.Mcp` is read there too. `npm run check:zones` lists every
 * changed file outside the zones. The table and the exporters also import `Namespaces` themselves.
 */
import Bridge from "./Bridge";
import Duplicates from "./Duplicates";
import Mcp from "./Mcp";
import Namespaces from "./Namespaces";
import Reading from "./Reading";

const Extensions = {
  Mcp,
  Namespaces,

  init(): void {
    Bridge.init();
    Reading.init();
    Mcp.init();
  },

  async stop(): Promise<void> {
    Duplicates.close();
    // Each on its own: one failing to stop must not keep the other running.
    await Promise.allSettled([Bridge.stop(), Reading.stop(), Mcp.stop()]);
  },
};

export default Extensions;
