import ZPrefs from "../ZPrefs";
import Ai from "../Ai";

/** Told when there is no Tesseract on this computer. */
export const MISSING =
  "Tesseract was not found on this computer. It is the free program that reads the text in pictures.\n\n" +
  "Install it: https://tesseract-ocr.github.io/tessdoc/Downloads.html\n" +
  "If it is installed already, give its place in the settings of Ze Notes, under Tesseract.";

/** Where Tesseract is on Windows when it was installed for one person only. */
function ownfolders(): string[] {
  const local = typeof Services === "undefined" ? "" : Services.env.get("LOCALAPPDATA");
  return local ? ["Programs\\Tesseract-OCR", "Tesseract-OCR"].map((name) => `${local}\\${name}\\tesseract.exe`) : [];
}

/** The names of the languages in a folder of Tesseract's, or null when it is not there. */
async function languagesin(folder: string): Promise<string[] | null> {
  const files = await IOUtils.getChildren(folder).catch(() => null);
  return (
    files &&
    files
      .map((file) => PathUtils.filename(file))
      .filter((name) => name.includes("traineddata") && !name.includes("osd."))
      .map((name) => name.replace(".traineddata", ""))
  );
}

/** The lines of the page end in the middle of sentences: a line that goes on with a small letter is joined to the one before. */
export const joinlines = (text: string): string =>
  text.replace(/([^\s.!?:;])[ \t]*\r?\n(?=\p{Ll})/gu, (_, last: string) => (last === "-" ? last : `${last} `));

const Tessearct = {
  /** The language of the texts to read: the one in the settings, else English. */
  language(): string {
    return String(ZPrefs.get("tesseract-language", "") || "eng");
  },

  run(filename: string, lang = "") {
    const params = ["-l", lang || this.language()];
    return this.command(params, filename);
  },

  async getexe() {
    const userpath = ZPrefs.get("tesseract-path", "");
    const paths = [
      // User path
      userpath,

      // Linux paths
      "/usr/bin/tesseract",
      "/usr/local/bin/tesseract",

      // Windows paths
      "C:\\Program Files\\Tesseract-OCR\\tesseract.exe",
      "C:\\Program Files (x86)\\Tesseract-OCR\\tesseract.exe",
      "C:\\Tesseract-OCR\\tesseract.exe",
      ...ownfolders(),

      // macOS paths
      "/opt/homebrew/bin/tesseract",
      "/usr/local/homebrew/bin/tesseract",
      "/opt/local/bin/tesseract",
    ];

    for (const p of paths) {
      try {
        const exists = await IOUtils.exists(p);
        if (exists) {
          ZPrefs.set("tesseract-path", p);
          return p;
        }
      } catch (e) {
        Zotero.log("Tesseract.getexe: " + e);
      }
    }
    return "";
  },

  /** Where its languages may be: beside the program on Windows, in "share" with Homebrew, MacPorts and Linux. */
  async folders(): Promise<string[]> {
    const place = PathUtils.parent(await this.getexe());
    if (!place) return [];
    const above = PathUtils.parent(place);
    return [
      PathUtils.join(place, "tessdata"),
      ...(above ? [PathUtils.join(above, "share", "tessdata")] : []),
      "/usr/share/tesseract-ocr/5/tessdata",
      "/usr/share/tesseract-ocr/4.00/tessdata",
    ];
  },

  async languages() {
    const entries: Record<string, string> = {};
    let main: string[] | null = null;
    let scripts: string[] = [];
    for (const folder of await this.folders()) {
      main = await languagesin(folder);
      if (!main) continue;
      // Installed apart: often it is not there
      scripts = (await languagesin(PathUtils.join(folder, "script"))) ?? [];
      break;
    }
    if (!main) throw new Error("The languages of Tesseract were not found.");

    for (const m of main) {
      entries[m] = this.langcodes()[m] || m;
    }

    for (const s of scripts) {
      entries["script/" + s] = s.replace("_", " ") + " [Script]";
    }
    return entries;
  },

  randomfilename() {
    const now = new Date();
    const timestamp = now.toISOString().replace(/[-:.TZ]/g, ""); // YYYYMMDDHHMMSSmmm
    const randomPart = Math.random().toString(36).substring(2, 10);
    return `${timestamp}-${randomPart}`;
  },

  async command(params: string[], filepath: string): Promise<zty.OcrResult> {
    return new Promise(async (resolve, reject) => {
      try {
        const exe = await this.getexe();
        if (!exe) return reject(new Error(MISSING));
        const filename = this.randomfilename();
        let tempoutput = PathUtils.join(Zotero.getTempDirectory().path, "annotation-cache-" + filename);
        if (filepath != null) {
          params = [filepath, tempoutput, ...params];
          tempoutput = tempoutput + ".txt";
        } else {
          tempoutput = tempoutput + ".txt";
          params = [...params];
        }

        const r = await Zotero.Utilities.Internal.exec(exe, params);

        let txt = await Zotero.File.getContentsAsync(tempoutput);
        txt = joinlines(txt as string)
          .split("\n\n")
          .join("\n");
        txt = txt.split("  ").join(" ");
        const correctionProvider = ZPrefs.get("tesseract-correction-ai-model", "");
        if (correctionProvider && txt.trim()) {
          try {
            const corrected: unknown = (await Ai.correct(txt, correctionProvider)) ?? "";
            if (typeof corrected !== "string") throw new Error("What came back was not text.");
            if (!corrected.trim()) throw new Error("The answer was empty.");
            txt = corrected;
          } catch (error) {
            // The text read is good without the correction: the caller shows it, and says why it is not corrected.
            return resolve({ text: txt, notcorrected: { provider: correctionProvider, error } });
          }
        }
        resolve({ text: txt });
      } catch (error) {
        reject(error);
      }
    });
  },

  langname(code: string): string {
    const suffix = "";
    if (code.includes("script/")) {
      if (code.endsWith("_vert")) {
        code = code.replace("_vert", "_vertical");
      }
      return code.replace("_", " ");
    }
    const codes = this.langcodes();
    return codes[code] || "";
  },

  langcodes(): Record<string, string> {
    return {
      afr: "Afrikaans",
      amh: "Amharic",
      ara: "Arabic",
      asm: "Assamese",
      aze: "Azerbaijani",
      aze_cyrl: "Azerbaijani - Cyrilic",
      bel: "Belarusian",
      ben: "Bengali",
      bod: "Tibetan",
      bos: "Bosnian",
      bre: "Breton",
      bul: "Bulgarian",
      cat: "Catalan; Valencian",
      ceb: "Cebuano",
      ces: "Czech",
      chi_sim: "Chinese - Simplified",
      chi_tra: "Chinese - Traditional",
      chr: "Cherokee",
      cos: "Corsican",
      cym: "Welsh",
      dan: "Danish",
      dan_frak: "Danish - Fraktur (contrib)",
      deu: "German",
      deu_frak: "German - Fraktur (contrib)",
      deu_latf: "German (Fraktur Latin)",
      dzo: "Dzongkha",
      ell: "Greek, Modern (1453-)",
      eng: "English",
      enm: "English, Middle (1100-1500)",
      epo: "Esperanto",
      equ: "Math / equation detection module",
      est: "Estonian",
      eus: "Basque",
      fao: "Faroese",
      fas: "Persian",
      fil: "Filipino (old - Tagalog)",
      fin: "Finnish",
      fra: "French",
      frk: "German - Fraktur (now deu_latf)",
      frm: "French, Middle (ca.1400-1600)",
      fry: "Western Frisian",
      gla: "Scottish Gaelic",
      gle: "Irish",
      glg: "Galician",
      grc: "Greek, Ancient (to 1453) (contrib)",
      guj: "Gujarati",
      hat: "Haitian; Haitian Creole",
      heb: "Hebrew",
      hin: "Hindi",
      hrv: "Croatian",
      hun: "Hungarian",
      hye: "Armenian",
      iku: "Inuktitut",
      ind: "Indonesian",
      isl: "Icelandic",
      ita: "Italian",
      ita_old: "Italian - Old",
      jav: "Javanese",
      jpn: "Japanese",
      jpn_vert: "Japanese Vertical",
      kan: "Kannada",
      kat: "Georgian",
      kat_old: "Georgian - Old",
      kaz: "Kazakh",
      khm: "Central Khmer",
      kir: "Kirghiz; Kyrgyz",
      kmr: "Kurmanji (Kurdish - Latin Script)",
      kor: "Korean",
      kor_vert: "Korean (vertical)",
      kur: "Kurdish (Arabic Script)",
      lao: "Lao",
      lat: "Latin",
      lav: "Latvian",
      lit: "Lithuanian",
      ltz: "Luxembourgish",
      mal: "Malayalam",
      mar: "Marathi",
      mkd: "Macedonian",
      mlt: "Maltese",
      mon: "Mongolian",
      mri: "Maori",
      msa: "Malay",
      mya: "Burmese",
      nep: "Nepali",
      nld: "Dutch; Flemish",
      nor: "Norwegian",
      oci: "Occitan (post 1500)",
      ori: "Oriya",
      osd: "Orientation and script detection module",
      pan: "Panjabi; Punjabi",
      pol: "Polish",
      por: "Portuguese",
      pus: "Pushto; Pashto",
      que: "Quechua",
      ron: "Romanian; Moldavian; Moldovan",
      rus: "Russian",
      san: "Sanskrit",
      sin: "Sinhala; Sinhalese",
      slk: "Slovak",
      slk_frak: "Slovak - Fraktur (contrib)",
      slv: "Slovenian",
      snd: "Sindhi",
      spa: "Spanish; Castilian",
      spa_old: "Spanish; Castilian - Old",
      sqi: "Albanian",
      srp: "Serbian",
      srp_latn: "Serbian - Latin",
      sun: "Sundanese",
      swa: "Swahili",
      swe: "Swedish",
      syr: "Syriac",
      tam: "Tamil",
      tat: "Tatar",
      tel: "Telugu",
      tgk: "Tajik",
      tgl: "Tagalog (new - Filipino)",
      tha: "Thai",
      tir: "Tigrinya",
      ton: "Tonga",
      tur: "Turkish",
      uig: "Uighur; Uyghur",
      ukr: "Ukrainian",
      urd: "Urdu",
      uzb: "Uzbek",
      uzb_cyrl: "Uzbek - Cyrilic",
      vie: "Vietnamese",
      yid: "Yiddish",
      yor: "Yoruba",
    };
  },
};

export default Tessearct;
