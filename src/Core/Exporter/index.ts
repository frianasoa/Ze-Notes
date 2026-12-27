const { OS } = ChromeUtils.importESModule("chrome://zotero/content/osfile.mjs") as { OS: any };
const { FilePicker } = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs") as {
  FilePicker: any;
};

import Html from "./Html";
import Xls from "./Xls";
import Xlsx from "./Xlsx";
import Docx from "./Docx";
import YDocx from "./YDocx";
import Markdown from "./Markdown";
import { chosenfirst } from "./kinds";
import { flatten } from "../Namespaces/exports";
import { arrange, isByTab, split } from "../Sections/exports";

type ExporterType = {
  Html: typeof Html;
  Xls: typeof Xls;
  Xlsx: typeof Xlsx;
  Docx: typeof Docx;
  YDocx: typeof YDocx;
  Markdown: typeof Markdown;
  savefiles: (files: Map<string, Blob>, directory: string) => Promise<void>;
  start: (table: HTMLTableElement, filename: string, settings: Record<string, string>) => Promise<string | null>;
};

/** Runs `save`. When it fails, says what to do about the file at `path`. */
async function saving(path: string, save: () => Promise<unknown>) {
  try {
    await save();
  } catch (e) {
    Zotero.logError(e as Error);
    throw new Error(
      `This could not be saved:\n${path}\n\n` +
        "Close it if it is open in another program. Else check that the disk is not full, or choose another folder.",
    );
  }
}

/** Written beside its place first, then moved there: a save that fails leaves an older file as it was. */
async function write(path: string, data: string | Blob) {
  const tmpPath = `${path}.${Zotero.Utilities.randomString(8)}.tmp`;
  await saving(path, async () => {
    try {
      if (typeof data === "string") await IOUtils.writeUTF8(path, data, { tmpPath });
      else await IOUtils.write(path, new Uint8Array(await data.arrayBuffer()), { tmpPath });
    } catch (e) {
      await IOUtils.remove(tmpPath, { ignoreAbsent: true }).catch(() => {});
      throw e;
    }
  });
}

const Exporter: ExporterType = {
  Html,
  Xls,
  Xlsx,
  Docx,
  YDocx,
  Markdown,
  async start(table: HTMLTableElement, filename: string, settings: Record<string, string>) {
    let data: any = "";
    let htmldata: any = "";
    let files = new Map<string, Blob>();
    const fp = new FilePicker();
    fp.init(window, "Export to", fp.modeSave);
    const kinds = chosenfirst(settings.filetype);
    // On a Mac, choosing another there would not change the ending of the name (Mozilla bug 514491)
    for (const { filter } of Zotero.isMac ? kinds.slice(0, 1) : kinds) fp.appendFilter(...filter);

    fp.defaultString = `${filename}.${kinds[0].ending}`;
    // For a name typed without its ending
    fp.defaultExtension = kinds[0].ending;
    const rv = await fp.show();
    if (rv === fp.returnCancel) return null;

    let filepath = fp.file;
    filename = OS.Path.basename(filepath);
    const directory = filepath.replace(/\.[^/.]+$/, "");
    const ext = filename?.split(".")?.pop()?.toLowerCase();

    if (settings.createfolder === "true") {
      filepath = OS.Path.join(directory, filename);
    }

    // By subcollection, when the table is shown so
    const arranged = arrange(table, ext == "xlsx");
    const byTab = isByTab(table);

    if (ext == "html" || ext == "xhtml") {
      const toObject = false;
      ({ htmldata, files } = (await this.Html.start(arranged, fp.file, settings, toObject)) as {
        htmldata: any;
        files: any;
      });
      data = htmldata;
    } else if (ext == "xls") {
      const toObject = false;
      ({ htmldata, files } = (await this.Html.start(arranged, fp.file, settings, toObject)) as {
        htmldata: any;
        files: any;
      });
      data = this.Xls.start(htmldata);
    } else if (ext == "xlsx") {
      const toObject = true;
      ({ htmldata, files } = (await this.Html.start(arranged, fp.file, settings, toObject)) as {
        htmldata: any;
        files: any;
      });
      data = await this.Xlsx.start(htmldata, byTab);
    } else if (ext == "docx") {
      settings.createfolder = "false";
      const toObject = true;
      ({ htmldata, files } = (await this.Html.start(arranged, fp.file, settings, toObject)) as {
        htmldata: any;
        files: any;
      });

      data = await this.Docx.start(htmldata, byTab);
    } else if (ext == "zip") {
      settings.createfolder = "false";
      const toObject = true;
      ({ htmldata, files } = (await this.Html.start(arranged, fp.file, settings, toObject)) as {
        htmldata: any;
        files: any;
      });

      data = await this.YDocx.start(arranged, flatten(htmldata), settings);
    } else if (ext == "md") {
      const toObject = true;
      ({ htmldata, files } = (await this.Html.start(arranged, fp.file, settings, toObject)) as {
        htmldata: any;
        files: any;
      });
      const parts = split(flatten(htmldata));
      data = parts
        ? (
            await Promise.all(parts.map(async (part) => `## ${part.name}\n\n${await this.Markdown.start(part.table)}`))
          ).join("\n\n")
        : await this.Markdown.start(flatten(htmldata));
    } else {
      window.alert("Extension is not supported: " + ext);
      return null;
    }

    const withfolder = settings.createfolder === "true";
    if (withfolder) await saving(directory, () => IOUtils.makeDirectory(directory));
    await write(filepath, data);
    if (withfolder) await Exporter.savefiles(files, directory);
    return filepath;
  },
  async savefiles(files: Map<string, Blob>, directory: string) {
    for (const [filename, filedata] of files) {
      await write(OS.Path.join(directory, filename), filedata);
    }
  },
};

export default Exporter;
