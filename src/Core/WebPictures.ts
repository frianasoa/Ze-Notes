/**
 * The pictures of a note that are on the web, not in Zotero: drawing one asks its site for it, which can tell the site
 * that the table was opened. The setting "Pictures from the web" says whether they are drawn at once or when clicked.
 */
import ZPrefs from "./ZPrefs";

const IMAGE = /<img\b[^>]*>/gi;
const SOURCES = /\s(src|srcset)="[^"]*"/gi;

const attribute = (tag: string, name: string): string => new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag)?.[1] ?? "";

const WebPictures = {
  onclick: (): boolean => ZPrefs.get("web-pictures") === "click",

  /** The class of the link that stands for a picture until it is clicked. */
  held: "web-picture",

  /** A note's text, already made safe by `Utils.toxhtml`, with a link in place of each picture from the web. */
  hold(html: string): string {
    return html.replace(IMAGE, (tag) => {
      // "srcset" lists several, each followed by its size
      const addresses = [attribute(tag, "src"), ...attribute(tag, "srcset").split(/,\s+/)];
      const address = addresses.map((one) => one.trim().split(/\s/)[0]!).find((one) => /^(https?:)?\/\//i.test(one));
      if (!address) return tag;
      // One that is in Zotero as well is drawn from there
      if (attribute(tag, "data-attachment-key")) return tag.replace(SOURCES, "");
      const site = /\/\/([^/?#]+)/.exec(address)?.[1] ?? "the web";
      return `<a class="${WebPictures.held}" href="${address}" title="Click to load it from ${site}">[Picture on ${site}]</a>`;
    });
  },
};

export default WebPictures;
