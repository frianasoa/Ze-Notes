/** Ze Notes' page in Zotero's settings (`preferences/prefs.*`), opened at its top or at one of its sections. */
import Config from "../Config";

/** The ID of the section where AIs are added (`prefs.xhtml`). */
export const MY_AIS = "settings-my-ais";

/** The section to show once the page is drawn: its parts come after Zotero has scrolled. */
let wanted = "";

const SettingsPage = {
  open(section = ""): Window | null {
    // Zotero scrolls by itself in a page that is drawn already
    const win = Zotero.Utilities.Internal.openPreferences(Config.id, section ? { scrollTo: `#${section}` } : {});
    const container = win?.document?.getElementById("loading-container");
    wanted = container?.hasAttribute("hidden") ? "" : section;
    return win;
  },

  /** For the page, once it is drawn: the section to go to, once; "" for its top. */
  take(): string {
    const section = wanted;
    wanted = "";
    return section;
  },
};

export default SettingsPage;
