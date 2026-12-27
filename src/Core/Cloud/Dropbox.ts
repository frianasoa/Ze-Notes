const { OS } = ChromeUtils.importESModule("chrome://zotero/content/osfile.mjs") as { OS: any };
const { FilePicker } = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs") as {
  FilePicker: any;
};

import Crypto from "../Crypto";
import KeyStore from "../KeyStore";
import ZPrefs, { KEYS } from "../ZPrefs";
import Utils from "../Utils";
import Page from "../Page";
import Server from "../Server";

const NO_ACCESS = "Ze Notes has no access to Dropbox. Sign in on the page that has opened, then try again.";
const REFUSED =
  "Dropbox refused access. Check the keys in the Dropbox settings and the permissions of your Dropbox app, then try again.";
const UNREACHABLE = "Dropbox could not be reached. Check your connection, then try again.";

/** Opens the account for good: "Export to file" leaves it out, as the file is made for others. */
const LASTING = "dropbox-refresh-token";

/** The keys that "Load from file" reads. A file made by an older version can also have the lasting one. */
const SHARED = ["dropbox-access-token", LASTING, "dropbox-client-id", "dropbox-client-secret"];

/** `window.fetch`, with plain words when there is no answer. */
async function post(url: string, options: RequestInit): Promise<Response> {
  try {
    return await window.fetch(url, { ...options, method: "POST" });
  } catch (error: any) {
    // Not its message, which may quote a header, with the token.
    Zotero.log("Dropbox: no answer, " + error?.name);
    throw UNREACHABLE;
  }
}

/** Whether Dropbox refuses the token. For a malformed one it answers 400, as for any other wrong request. */
async function isRefused(response: Response): Promise<boolean> {
  if (response.status !== 400) return response.status === 401;
  return /access token|authorization/i.test(await response.clone().text());
}

/** Throws what Dropbox says when it does not do what it was asked. */
async function accepted(response: Response): Promise<Response> {
  if (response.ok) return response;
  const contentType = response.headers.get("content-type");
  if (!contentType?.includes("application/json")) throw await response.text();
  const errorData: any = await response.json();
  throw errorData.error_description || errorData.error_summary || JSON.stringify(errorData);
}

const Dropbox = {
  accessToken: "",
  refreshToken: "",
  clientId: "",
  clientSecret: "",
  refreshUrl: "https://api.dropboxapi.com/oauth2/token",
  uploadUrl: "https://content.dropboxapi.com/2/files/upload",
  uploadSessionUrl: "https://content.dropboxapi.com/2/files/upload_session/",
  downloadUrl: "https://content.dropboxapi.com/2/files/download",
  listFolderUrl: "https://api.dropboxapi.com/2/files/list_folder",

  /** In bytes: the most that Dropbox takes in one request, and the parts of a larger file (it advises multiples of 4 MiB). */
  sizes: { request: 150 * 1000 * 1000, part: 100 * 1024 * 1024 },

  async refreshFromOAuth() {
    const redirectUri = "http://localhost:23119/zenotes/dropbox";
    const oauthUrl = `https://www.dropbox.com/oauth2/authorize?client_id=${Dropbox.clientId}&response_type=code&token_access_type=offline&redirect_uri=${encodeURIComponent(redirectUri)}`;
    Zotero.openInViewer(oauthUrl);
  },

  /** Gets a new access token. Without one, opens the sign-in page and throws what to tell the user. */
  async refresh(): Promise<void> {
    if (Dropbox.refreshToken) {
      const response = await post(Dropbox.refreshUrl, {
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new window.URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: Dropbox.refreshToken,
          client_id: Dropbox.clientId,
          client_secret: Dropbox.clientSecret,
        }),
      });
      const data: any = response.ok ? await response.json().catch(() => null) : null;
      if (data?.access_token) {
        Dropbox.accessToken = data.access_token;
        await ZPrefs.setb("dropbox-access-token", Dropbox.accessToken);
        return;
      }
    }
    await Dropbox.refreshFromOAuth();
    throw NO_ACCESS;
  },

  async init() {
    Dropbox.accessToken = await ZPrefs.getb("dropbox-access-token", "");
    Dropbox.refreshToken = await ZPrefs.getb("dropbox-refresh-token", "");
    Dropbox.clientId = await ZPrefs.getb("dropbox-client-id", "");
    Dropbox.clientSecret = await ZPrefs.getb("dropbox-client-secret", "");
  },

  /** Sends a request with the access token. If Dropbox refuses it, sends it once more with a new one, then gives up. */
  async send(url: string, headers: Record<string, string>, body?: any): Promise<Response> {
    // Read each time: the user may have signed in since.
    await Dropbox.init();
    const attempt = () => post(url, { headers: { Authorization: `Bearer ${Dropbox.accessToken}`, ...headers }, body });

    const hadToken = Dropbox.accessToken !== "";
    if (!hadToken) await Dropbox.refresh();
    let response = await attempt();
    if (hadToken && (await isRefused(response))) {
      await Dropbox.refresh();
      response = await attempt();
    }
    if (await isRefused(response)) throw REFUSED;
    return response;
  },

  /** Sends a part of a file, or the whole of it, and gives Dropbox's answer. */
  async sendfile(url: string, arg: object, content?: any): Promise<Response> {
    const headers = {
      "Content-Type": "application/octet-stream",
      "Dropbox-API-Arg": Utils.headersafe(JSON.stringify(arg)),
    };
    return accepted(await Dropbox.send(url, headers, content));
  },

  async upload(filePath: string, fileContent: any): Promise<any> {
    const commit = {
      path: filePath,
      mode: "overwrite", //Add if you want to add
      autorename: true,
      mute: false,
      strict_conflict: false,
    };
    const response =
      fileContent.byteLength > Dropbox.sizes.request
        ? await Dropbox.uploadinparts(commit, fileContent)
        : await Dropbox.sendfile(Dropbox.uploadUrl, commit, fileContent);
    return await response.json();
  },

  /** For a file too large for one request. Dropbox saves it with the last one: cut short, it leaves nothing there. */
  async uploadinparts(commit: object, content: ArrayBuffer): Promise<Response> {
    const url = Dropbox.uploadSessionUrl;
    const { session_id }: any = await (await Dropbox.sendfile(url + "start", { close: false })).json();
    for (let offset = 0; offset < content.byteLength; offset += Dropbox.sizes.part) {
      const part = content.slice(offset, offset + Dropbox.sizes.part);
      await Dropbox.sendfile(url + "append_v2", { cursor: { session_id, offset }, close: false }, part);
    }
    return Dropbox.sendfile(url + "finish", { cursor: { session_id, offset: content.byteLength }, commit });
  },

  /** The files sent to this name. There are none when nothing was sent to it: Dropbox then has no such folder. */
  async list(name: string): Promise<any> {
    const filepath = "/" + name;
    try {
      const response = await Dropbox.send(
        Dropbox.listFolderUrl,
        { "Content-Type": "application/json" },
        JSON.stringify({
          path: filepath,
          recursive: false,
          include_media_info: false,
          include_deleted: false,
        }),
      );

      if (!response.ok) {
        const text = await response.text();
        if (response.status === 409 && text.includes("path/not_found")) return [];
        throw text;
      }

      const data = await response.json();
      return (data as any).entries?.filter((entry: any) => entry[".tag"] === "file");
    } catch (error) {
      Zotero.log("Error listing files: " + error);
      throw error;
    }
  },

  async download(filepath: string, callback: (blob: Blob, contentHash: string) => void): Promise<Blob | void> {
    try {
      const response = await Dropbox.send(Dropbox.downloadUrl, {
        "Dropbox-API-Arg": Utils.headersafe(JSON.stringify({ path: filepath })),
      });

      if (!response.ok) {
        const errorMessage = await response.text();
        throw `File download failed: ${errorMessage}`;
      }

      const metadataHeader = response.headers.get("Dropbox-API-Result");
      if (!metadataHeader) {
        throw "Missing Dropbox-API-Result header";
      }

      const metadata = JSON.parse(metadataHeader);
      const fileBlob = await response.blob();
      callback(fileBlob, metadata.content_hash);
      Zotero.log("File downloaded successfully!");
      return fileBlob;
    } catch (error: any) {
      Zotero.log("Error downloading file: " + (error?.message || error));
      throw error;
    }
  },

  /** Gives the encryption key of the file, or nothing when no file was chosen. Throws what to tell the user. */
  async exportsettings(win: Window): Promise<string | undefined> {
    const key = Crypto.generatekey();

    const values: Record<string, string> = {};
    const unreadable: string[] = [];
    for (const name of SHARED.filter((name) => name !== LASTING)) {
      const value = await KeyStore.read(ZPrefs.get(name));
      if (value === null) unreadable.push(KEYS[name]);
      else values[name] = value;
    }
    if (unreadable.length > 0) {
      throw (
        `These are saved, but cannot be read on this computer:\n${unreadable.map((name) => `- ${name}`).join("\n")}` +
        "\n\nUnlock this computer's key store and try again, or type them again in the Dropbox settings."
      );
    }
    const data = Crypto.encrypt(JSON.stringify(values), key);

    const fp = new FilePicker();
    fp.init(win, "Export dropbox settings", fp.modeSave);
    fp.appendFilter("Dropbox settings", "*.dbs");
    fp.defaultString = "zenotes-dropbox-settings.dbs";
    const rv = await fp.show();
    if (rv === fp.returnCancel) return;
    const filepath = fp.file;
    return Zotero.File.putContentsAsync(filepath, data).then(() => {
      return key;
    });
  },

  /** Gives what to tell the person; nothing when no file was chosen. A key saved is not replaced by an empty one. */
  async loadsettings(win: Window, key: string): Promise<string> {
    const fp = new FilePicker();
    fp.init(win, "Import dropbox settings", fp.modeOpen);
    fp.appendFilter("Dropbox settings", "*.dbs");
    fp.defaultString = "zenotes-dropbox-settings.dbs";
    const rv = await fp.show();
    if (rv === fp.returnCancel) return "";

    let encrypted: string;
    try {
      encrypted = (await Zotero.File.getContentsAsync(fp.file)) as string;
    } catch (e) {
      Zotero.logError(e as Error);
      return "The file could not be read. Nothing was changed.";
    }
    let settings: Record<string, unknown> | null = null;
    try {
      settings = JSON.parse(Crypto.decrypt(encrypted, key));
    } catch {
      // Another key gives no text, or one that is no list of settings.
    }
    if (!settings || typeof settings !== "object") return "Impossible to decrypt file.\nPlease check encryption key!";

    const kept: string[] = [];
    let loaded = 0;
    for (const name of SHARED) {
      const value = settings[name];
      if (typeof value === "string" && value.trim()) {
        await ZPrefs.setb(name, value);
        loaded += 1;
      } else if (ZPrefs.haskey(name)) kept.push(KEYS[name]);
    }
    if (loaded === 0) return "There are no Dropbox settings in this file. Nothing was changed.";
    if (kept.length === 0) return "Settings loaded!";
    return `Settings loaded! These are not in the file, and stay as they were:\n${kept.map((name) => `- ${name}`).join("\n")}`;
  },
};

export default Dropbox;
