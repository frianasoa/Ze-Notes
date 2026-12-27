import AiLibrary from "../AiLibrary";
import Dropbox from "../Cloud/Dropbox";
import ZPrefs from "../ZPrefs";

const Zotero_File_Interface = Zotero.getMainWindow().Zotero_File_Interface;

/** Zotero names the RDF after the folder it exports to, and the import looks for this name. */
const NAME = "zenotes-export";
const BUSY = "Another upload is still running. Wait until it has finished, then try again.";

/** One upload at a time: they would share Zotero's only progress window, and its queue of PDFs to copy. */
let uploading = false;

/** The files of an export: where Zotero copies those it has, and the names of those it does not have. */
interface ExportedFiles {
  expected: { name: string; path: string }[];
  absent: string[];
}

const FileExporter = {
  progress: (Zotero_File_Interface as any).Progress,

  async delay(ms: number) {
    return new Promise((resolve: any) => setTimeout(resolve, ms));
  },

  /** In ms: how often the copies are looked at, and how long nothing may change once, and before, the queue ends. */
  waits: { look: 100, ended: 10000, stuck: 300000 },

  /** The queue in which Zotero copies the PDFs. Nothing in Zotero waits for it: `done` once those asked so far are. */
  pdfqueue() {
    const worker = Zotero.PDFWorker as any;
    const queue = { done: false, length: (): number => worker?._queue?.length ?? 0 };
    const end = () => void (queue.done = true);
    Promise.resolve(worker?._enqueue?.(async () => {})).then(end, end);
    return queue;
  },

  /** What Zotero copies into `folderpath` when it exports this collection: "files/<id>/<name>". */
  async files(collection: any, folderpath: string): Promise<ExportedFiles> {
    const files: ExportedFiles = { expected: [], absent: [] };
    for (const id of new Set(FileExporter.attachments(collection))) {
      const attachment = Zotero.Items.get(id) as any;
      // A link to a page has no file, and the images of a note are not exported
      if (!attachment.isFileAttachment() || attachment.isEmbeddedImageAttachment()) continue;
      const source = attachment.getFilePath();
      if (source && (await IOUtils.exists(source))) {
        const name = PathUtils.filename(source);
        files.expected.push({ name, path: PathUtils.join(folderpath, "files", String(id), name) });
      } else {
        files.absent.push(attachment.attachmentFilename || attachment.getField("title"));
      }
    }
    return files;
  },

  /** Waits until Zotero has copied these files, and gives the names of those that it could not copy. */
  async copied(files: ExportedFiles["expected"]): Promise<string[]> {
    const { look, ended, stuck } = FileExporter.waits;
    // Zotero puts the last PDFs in the queue just after the end of the export
    await FileExporter.delay(0);
    const queue = FileExporter.pdfqueue();
    let left = files;
    let before = "";
    let since = Date.now();
    for (;;) {
      const there = await Promise.all(left.map(({ path }) => IOUtils.exists(path)));
      left = left.filter((_, i) => !there[i]);
      // A PDF may be there and still be written, until the end of the queue. The other files come in one go.
      if (queue.done && left.length === 0) return [];

      const now = [queue.done, queue.length(), left.length].join();
      if (now !== before) since = Date.now();
      before = now;
      const still = Date.now() - since;
      if (queue.done && still >= ended) return left.map(({ name }) => name);
      if (still >= stuck) throw new Error("Zotero does not finish copying the files.");
      await FileExporter.delay(look);
    }
  },

  /**
   * The name of a collection's zip in Dropbox, where "/" would make a folder and "\" is never allowed. Its key tells
   * apart two collections of the same name, and stays: a new upload has to replace the one before it. The import does
   * not use this name.
   */
  zipname(collection: any): string {
    return `${collection.getName().replace(/[/\\\p{Cc}]/gu, "_")} (${collection.key}).zip`;
  },

  /** The collections inside this one to send with it: not "Ze-Notes AI", unless it is what is sent. */
  children(collection: any): any[] {
    return collection
      .getChildCollections()
      .filter((child: any) => !AiLibrary.holds(child) || AiLibrary.holds(collection));
  },

  /** The papers and files to send, those of the collections inside included. */
  items(collection: any): any[] {
    return [
      collection.getChildItems(false, false),
      ...FileExporter.children(collection).map(FileExporter.items),
    ].flat();
  },

  attachments(collection: any): number[] {
    // Zotero throws when a file that has no paper is asked for its attachments
    return FileExporter.items(collection).flatMap((item) => (item.isAttachment() ? [item.id] : item.getAttachments()));
  },

  /** Whether "Ze-Notes AI" is somewhere inside a collection to send. */
  hasai(collection: any): boolean {
    const children = FileExporter.children(collection);
    return children.length < collection.getChildCollections().length || children.some(FileExporter.hasai);
  },

  /**
   * Leaves "Ze-Notes AI" out of what Zotero exports with a collection. Zotero has no option for it: this takes it
   * out of the lists the export has made, just before it writes them.
   */
  leaveoutai(translation: any, collection: any) {
    if (!FileExporter.hasai(collection)) return;
    const sent = new Set(FileExporter.items(collection).map(({ id }) => id));
    const isAi = (id: number) => AiLibrary.holds(Zotero.Collections.get(id));
    /** As Zotero lists what a collection holds: {type, id, children} */
    const without = (listed: any[]): any[] =>
      listed
        .filter(({ type, id }) => type !== "collection" || !isAi(id))
        .map((one) => (one.children ? { ...one, children: without(one.children) } : one));

    const prepare = translation._prepareTranslation;
    translation._prepareTranslation = async function (...args: any[]) {
      await prepare.apply(this, args);
      const getter = this._itemGetter;
      const nextCollection = getter.nextCollection;
      getter._itemsLeft = getter._itemsLeft.filter(({ id }: any) => sent.has(id));
      getter.numItems = getter._itemsLeft.length;
      getter._collectionsLeft = getter._collectionsLeft.filter(({ id }: any) => !isAi(id));
      getter.nextCollection = function () {
        const next = nextCollection.call(this);
        return next && { ...next, descendents: without(next.descendents) };
      };
    };
  },

  collectionsize(collection: any) {
    let size = 0;
    const attachments = FileExporter.attachments(collection);
    const count = attachments.length;
    for (const att of attachments) {
      try {
        const s = (Zotero.Items.get(att) as any).getFile().fileSize;
        if (s) {
          size += s;
        }
      } catch (e) {
        Zotero.log("FileExporter.collectionsize: " + e);
      }
    }
    return { sizeb: size, count };
  },

  processingtime(collection: any, exportspeedmbps: number) {
    const { sizeb, count } = FileExporter.collectionsize(collection);
    const size = sizeb / 1000000;
    const time = size / exportspeedmbps;
    return { time, count, size };
  },

  /**
   * Exports a collection, and sends it to the folder of this address. Gives the names of the files that are not in it.
   * When it fails, throws what to tell the user.
   */
  async exportdata(collection: any, email: string): Promise<string[]> {
    if (uploading) throw BUSY;
    uploading = true;

    let failure = "The collection could not be exported. Nothing was uploaded.";
    let folder = "";
    let copying = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    try {
      const translation = new Zotero.Translate.Export();
      const zoteroRDFTranslatorID = "14763d24-8ba0-45df-8f52-b8d1108e7ac9";
      const translator = (await translation.getTranslators()).find(
        (t: any) => t.translatorID === zoteroRDFTranslatorID,
      );

      if (!translator) {
        throw "Zotero RDF translator not found";
      }
      translation.setCollection(collection);
      FileExporter.leaveoutai(translation, collection);

      // A new folder each time, so that all in it comes from this upload. A short name: Windows limits the paths.
      const place = Zotero.getTempDirectory();
      place.append("zn-upload");
      place.createUnique(Ci.nsIFile.DIRECTORY_TYPE!, 0o700);
      folder = place.path;
      const folderpath = PathUtils.join(folder, NAME);
      const zippath = PathUtils.join(folder, NAME + ".zip");

      translation.setLocation(Zotero.File.pathToFile(folderpath));

      translation.setTranslator(translator);

      const options = {
        exportNotes: true, // Export all notes (includes annotations)
        exportFileData: true, // Export all attachments (e.g., PDFs, images)
        includeAnnotations: true, // If using Zotero's built-in annotations on PDFs
      };

      translation.setDisplayOptions(options);

      translation.setHandler("itemDone", function () {
        Zotero.updateZoteroPaneProgressMeter(translation.getProgress());
      });

      FileExporter.progress.show(Zotero.getString("fileInterface.itemsExported"));

      const { expected, absent } = await FileExporter.files(collection, folderpath);
      copying = true;
      await translation.translate();
      FileExporter.progress.show("Waiting for export to finish ...");
      const interval = 1000;
      const exportspeed = Number(ZPrefs.get("dropbox-mb-per-sec", 10));
      // Only to show: the zip waits for the files themselves
      const { time } = FileExporter.processingtime(collection, exportspeed);

      const startTime = Date.now(); // in ms
      timer = setInterval(() => {
        const timeElapsed = (Date.now() - startTime) / 1000; // convert to seconds
        const timeleft = Math.round(time - timeElapsed);
        FileExporter.progress.show(`Waiting for export to finish${timeleft > 0 ? `: ${timeleft} s` : " ..."}`);
      }, interval);

      const missing = [...absent, ...(await FileExporter.copied(expected))];
      copying = false;
      clearInterval(timer);

      failure = "The zip file could not be made. Nothing was uploaded.";
      FileExporter.progress.show("Zipping directory ... ");
      await Zotero.File.zipDirectory(folderpath, zippath, {
        // Zotero does not tell when a file stops the zip halfway. The RDF comes after the folder of the files.
        onStopRequest(_request: any, { zipWriter }: any) {
          if (!zipWriter.hasEntry(NAME + ".rdf")) throw new Error("It is not complete.");
        },
      });

      failure = "The zip file could not be read. Nothing was uploaded.";
      const xhr = await Zotero.HTTP.request("GET", Zotero.File.pathToFileURI(zippath), { responseType: "arraybuffer" });

      // Dropbox's own messages are enough
      failure = "";
      FileExporter.progress.show("Uploading the file ... ");
      await Dropbox.upload("/" + email + "/" + FileExporter.zipname(collection), xhr.response);
      return missing;
    } catch (e: any) {
      Zotero.log("FileExporter.exportdata: " + e);
      throw [failure, e ? String(e.message || e) : ""].filter(Boolean).join("\n\n");
    } finally {
      clearInterval(timer);
      // Empty until the folder is made, by this upload
      if (folder) {
        // Zotero may still be copying there. Without its folder, a later copy fails.
        const { look, ended } = FileExporter.waits;
        const queue = FileExporter.pdfqueue();
        for (let waited = 0; copying && !queue.done && waited < ended; waited += look) await FileExporter.delay(look);
        await IOUtils.remove(folder, { recursive: true }).catch((e) => Zotero.logError(e));
      }
      uploading = false;
      FileExporter.progress.close();
    }
  },
};

export default FileExporter;
