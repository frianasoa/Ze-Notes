/**
 * How a cell's notes and highlights look in the table: the setting "Display".
 *
 * Until it is chosen, a person who had ticked one of the two older settings ("Legacy display", "Hide
 * note/annotation icons") keeps what they had. Those two are only read here, never changed.
 */
import ZPrefs from "./ZPrefs";

const MODES = ["flat", "boxes", "no-icons", "legacy"] as const;
export type DisplayMode = (typeof MODES)[number];

const isOn = (key: string): boolean => String(ZPrefs.get(key, false)).toLowerCase() === "true";

const Display = {
  mode(): DisplayMode {
    const chosen = MODES.find((mode) => mode === ZPrefs.get("display"));
    if (chosen) return chosen;
    if (isOn("legacy-display")) return "legacy";
    return isOn("hide-main-legend") ? "no-icons" : "flat";
  },
};

export default Display;
