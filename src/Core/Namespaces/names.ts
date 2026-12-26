/**
 * The namespaces the person uses. Apart from the table, for the reading pass and the MCP
 * server, which only put a namespace before a column's name.
 */
import ZPrefs from "../ZPrefs";

export const isOn = (): boolean => String(ZPrefs.get("namespaces-enabled", false)).toLowerCase() === "true";

/** The namespaces ticked, whether or not the feature is on. */
export function ticked(): string[] {
  try {
    const list: unknown = JSON.parse(String(ZPrefs.get("namespaces", "[]") || "[]"));
    return Array.isArray(list) ? list.filter((n): n is string => typeof n === "string" && n !== "") : [];
  } catch {
    return [];
  }
}

export function tick(name: string, on: boolean): void {
  const rest = ticked().filter((n) => n !== name);
  ZPrefs.set("namespaces", JSON.stringify(on ? [...rest, name] : rest));
}

/** The namespaces in use: none when the feature is off. */
export const names = (): string[] => (isOn() ? ticked() : []);
