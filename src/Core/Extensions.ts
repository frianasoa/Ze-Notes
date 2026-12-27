/**
 * The AI-written features of Ze-Notes, started and stopped in one place.
 *
 * These features live in their own folders:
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
 * They are started by `src/index.ts` (`Extensions.init()`) and stopped by `app/chrome/core/appbase.js`
 * (`Extensions.stop()`). `Core.Bridge` is listed in `src/Core/index.ts` too, because the settings page
 * reads it; `Extensions.Mcp` is read there too.
 */
import Bridge from "./Bridge";
import Corrections from "./Corrections";
import CorrectionsWindow from "./Corrections/window";
import Duplicates from "./Duplicates";
import Mcp from "./Mcp";
import Namespaces from "./Namespaces";
import Reading from "./Reading";

const Extensions = {
  Corrections,
  CorrectionsWindow,
  Mcp,
  Namespaces,

  init(): void {
    Bridge.init();
    Reading.init();
    Mcp.init();
  },

  /** For a main window opened later. */
  addMenus(): void {
    Reading.addMenus();
  },

  async stop(): Promise<void> {
    Duplicates.close();
    CorrectionsWindow.close();
    // Each on its own: one failing to stop must not keep the other running.
    await Promise.allSettled([Bridge.stop(), Reading.stop(), Mcp.stop()]);
  },
};

export default Extensions;
