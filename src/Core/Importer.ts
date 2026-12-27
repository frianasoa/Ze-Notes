const Zotero_File_Interface = Zotero.getMainWindow().Zotero_File_Interface as any;

import JSZip from "jszip";
import Utils from "./Utils";

const RDF = "zenotes-export.rdf";
const MAX_NAMES = 10;

/** What went wrong while importing. */
interface Report {
  /** How many entries of the zip were refused for their name. */
  refused: number;
  /** The files that could not be extracted, or that Zotero did not take. */
  notAdded: Set<string>;
  /** The PDFs whose annotations could not be moved into Zotero. */
  notMoved: string[];
}

/** The parts of the name of a zip's entry, or null when it could be written outside the import's folder. */
function partsOf(name: string): string[] | null {
  const parts = name.split(/[\\/]/);
  // The spaces: Windows may drop them.
  if (name.includes(":") || parts[0] === "" || parts.some((part) => part.trim() === "..")) return null;
  return parts.filter((part) => part !== "" && part !== ".");
}

const leafOf = (path: string): string => path.split(/[\\/]/).pop() || path;

const reasonOf = (e: any): string => String(e?.message || e);

const listOf = (names: string[]): string => {
  const lines = names.slice(0, MAX_NAMES).map((name) => `- ${name}`);
  if (names.length > MAX_NAMES) lines.push(`and ${names.length - MAX_NAMES} more`);
  return lines.join("\n");
};

const tell = (...paragraphs: string[]): void => Zotero.getMainWindow().alert(paragraphs.filter(Boolean).join("\n\n"));

const Importer = {
  /** Extracts the files of a zip under `extractTo`. One that fails does not stop the others. */
  async unzip(zipPath: string, extractTo: string, report: Report) {
    Zotero_File_Interface.Progress.show("Extracting files ...");
    const zipFile = Zotero.File.pathToFile(zipPath);
    const zipData = await Zotero.File.getBinaryContentsAsync(zipFile);
    const zip = await JSZip.loadAsync(zipData as any);
    for (const [relativePath, file] of Object.entries(zip.files)) {
      if (!file.dir) {
        // JSZip has already taken "../" out of the other name.
        const parts = partsOf(file.unsafeOriginalName ?? relativePath);
        if (!parts) {
          Zotero.log("Importer.unzip: refused " + relativePath);
          report.refused += 1;
          continue;
        }
        try {
          Zotero_File_Interface.Progress.show("Extracting " + relativePath + " ...");
          const outputPath = PathUtils.join(extractTo, ...parts);
          await IOUtils.makeDirectory(PathUtils.parent(outputPath)!);
          await IOUtils.write(outputPath, await file.async("uint8array"));
        } catch (e: any) {
          Zotero.logError(e);
          report.notAdded.add(leafOf(relativePath));
        }
      }
    }
  },

  /** Imports the export found in `folder` into the collection, and gives the items this has made. */
  async write(folder: string, collection: Zotero.Collection, report: Report): Promise<Zotero.Item[]> {
    // Not `importFile`: it adds to the collection selected when it is called, and does not give the items.
    const translation = new (Zotero as any).Translate.Import();
    translation.setLocation(Zotero.File.pathToFile(PathUtils.join(folder, RDF)));
    const [translator] = await translation.getTranslators();
    if (!translator) throw new Error("Zotero cannot read this file.");
    translation.setTranslator(translator);
    translation.setHandler("attachmentProgress", (_: any, attachment: any, progress: number | false) => {
      if (progress === false) report.notAdded.add(leafOf(attachment.path || attachment.title || attachment.url || "?"));
    });

    Zotero_File_Interface.Progress.show("Importing all items to Zotero ...");
    const notifierQueue = new (Zotero as any).Notifier.Queue();
    try {
      return await translation.translate({
        libraryID: collection.libraryID,
        collections: [collection.id],
        linkFiles: false,
        saveOptions: { notifierQueue },
      });
    } finally {
      await (Zotero as any).Notifier.commit(notifierQueue);
    }
  },

  /** Moves the annotations of the PDFs just imported into Zotero. No other PDF is touched. */
  async activate(imported: Zotero.Item[], report: Report) {
    const attachments = imported
      .flatMap((item) => (item.isAttachment() ? [item.id] : item.isRegularItem() ? item.getAttachments() : []))
      .map((id) => Zotero.Items.get(id))
      // A linked file was not copied by the import: it is the user's own.
      .filter((attachment) => attachment && attachment.isPDFAttachment() && attachment.isStoredFileAttachment());

    for (const attachment of attachments) {
      const name = attachment.attachmentFilename || String(attachment.id);
      try {
        Zotero_File_Interface.Progress.show("Refreshing annotations " + name + " ... ");
        const transfer = true;
        const ispriority = true;
        const pw = "";
        await Zotero.PDFWorker.import(attachment.id, ispriority, pw, transfer);
      } catch (error: any) {
        Zotero.logError(error);
        report.notMoved.push(name);
      }
    }
  },

  /** The collection to import into, once the user has agreed; null when there is nothing to do. */
  confirm(): Zotero.Collection | null {
    const collection = Utils.selectedCollection();
    if (!collection) {
      tell("Please select a collection before importing!");
      return null;
    }
    const library = Zotero.Libraries.get(collection.libraryID);
    if (!library || !library.editable || !library.filesEditable) {
      tell(`You are not allowed to add files to the collection "${collection.name}".`, "Nothing was imported.");
      return null;
    }
    const question =
      `Import into the collection "${collection.name}"?\n\n` +
      "- The papers and their files are added to this collection.\n" +
      "- The annotations in the imported PDFs are moved out of the files and into Zotero.\n" +
      "- The PDFs already there are not touched.\n" +
      '- Papers that you have already are added a second time. "Merge duplicates" makes them one again.';
    return Zotero.getMainWindow().confirm(question) ? collection : null;
  },

  /** Asks first, then imports what `download` gives. Every error is told here. */
  async start(download: () => Promise<Blob | void>): Promise<void> {
    // Kept from now on: another collection may be selected in the meantime.
    const collection = Importer.confirm();
    if (!collection) return;
    const { id, name } = collection;

    const report: Report = { refused: 0, notAdded: new Set(), notMoved: [] };
    let failure = "The file could not be downloaded.";
    let folder = "";
    let done = false;
    try {
      Zotero_File_Interface.Progress.show("Downloading ...");
      const blob = await download();
      if (!blob) throw new Error("Nothing was received.");

      failure = "The downloaded file could not be read. Nothing was imported.";
      // A new folder each time, so that all in it comes from this import.
      const place = Zotero.getTempDirectory();
      place.append("zenotes-import");
      place.createUnique(Ci.nsIFile.DIRECTORY_TYPE!, 0o755);
      folder = place.path;
      const outfile = PathUtils.join(folder, "zenotes-import.zip");
      await Zotero.File.putContentsAsync(outfile, blob as any);
      await Importer.unzip(outfile, folder, report);
      if (!(await IOUtils.exists(PathUtils.join(folder, RDF)))) throw new Error(`It has no ${RDF}.`);

      failure = "Nothing was imported.";
      if (!Zotero.Collections.exists(id) || collection.deleted) {
        throw new Error(`The collection "${name}" was deleted in the meantime.`);
      }

      failure = "The import could not be finished. Some papers may have been added.";
      const imported = await Importer.write(folder, collection, report);
      await Importer.activate(imported, report);
      done = true;
    } catch (e: any) {
      Zotero.logError(e);
      failure += "\n\n" + reasonOf(e);
    }

    // What Zotero has not taken stays, for the user to find it.
    const keep = !done || report.notAdded.size > 0;
    if (folder && !keep) await IOUtils.remove(folder, { recursive: true }).catch((e) => Zotero.logError(e));
    Zotero_File_Interface.Progress.close();

    const { refused, notAdded, notMoved } = report;
    tell(
      done ? "Import complete!" : failure,
      refused
        ? `${refused} ${refused === 1 ? "file" : "files"} of the zip refused, for a name that leads outside the import's folder.`
        : "",
      notAdded.size ? `Files that could not be added:\n${listOf([...notAdded])}` : "",
      notMoved.length ? `PDFs whose annotations could not all be moved into Zotero:\n${listOf(notMoved)}` : "",
      folder && keep ? `The downloaded files are kept until Zotero is closed, in:\n${folder}` : "",
    );
  },

  process(blob: Blob): Promise<void> {
    return Importer.start(async () => blob);
  },
};

export default Importer;
