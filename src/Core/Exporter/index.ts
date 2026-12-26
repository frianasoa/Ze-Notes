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
import { flatten } from "../Namespaces/exports";
import { arrange, isByTab, split } from "../Sections/exports";

type ExporterType = {
  Html: typeof Html;
  Xls: typeof Xls;
  Xlsx: typeof Xlsx;
  Docx: typeof Docx;
  YDocx: typeof YDocx;
  Markdown: typeof Markdown;
  savefiles: (files: Map<string, Blob>, directory: string) => void;
  start: (table: HTMLTableElement, filename: string, settings: Record<string, string>) => Promise<string | null>;
};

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
    fp.appendFilter("HTML/XHTML", "*.html *.xhtml");
    fp.appendFilter("Markdown", "*.md");
    fp.appendFilter("Microsoft Excel Workbook", "*.xlsx");
    fp.appendFilter("Microsoft Excel 97-2003 Workbook", "*.xls");
    fp.appendFilter("Microsoft Word", "*.docx");
    fp.appendFilter("Word Documents (Flat, ZIP)", "*.zip");

    fp.defaultString = filename + ".html";
    const rv = await fp.show();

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

    return Zotero.File.putContentsAsync(filepath, data).then(() => {
      if (settings.createfolder === "true") {
        Exporter.savefiles(files, directory);
      }
      return filepath;
    });
  },
  async savefiles(files: Map<string, Blob>, directory: string) {
    for (const [filename, filedata] of files) {
      await Zotero.File.putContentsAsync(OS.Path.join(directory, filename), filedata as unknown as nsIInputStream);
    }
  },
};

export default Exporter;
