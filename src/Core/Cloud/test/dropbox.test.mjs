// When Dropbox refuses access: one new attempt at most, the sign-in page opened once, and the user told once.
//   node --test "src/Core/Cloud/test/*.test.mjs"
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";

const REFRESH = "https://api.dropboxapi.com/oauth2/token";
const SIGN_IN = "https://api.dropbox.com/oauth2/token";
const SECRETS = ["old-access", "new-access", "signed-access", "my-refresh", "signed-refresh", "my-secret"];
const NO_ACCESS = "Ze Notes has no access to Dropbox. Sign in on the page that has opened, then try again.";
const REFUSED =
  "Dropbox refused access. Check the keys in the Dropbox settings and the permissions of your Dropbox app, then try again.";
const UNREACHABLE = "Dropbox could not be reached. Check your connection, then try again.";

let prefs;
let requests;
let pages;
let said;
let logs;
let progress;
let answers;
let files;
/** What is called when the sign-in window is closed. */
let closing;
/** The file chosen in the window to save one, and the files written. */
let chosen;
let written;

const alert = (text) => void said.push(String(text));
const mainWindow = {
  console,
  alert,
  confirm: () => true,
  Zotero_File_Exporter: class {},
  Zotero_File_Interface: {
    Progress: { show: () => void (progress = true), close: () => void (progress = false) },
  },
};
class FilePicker {
  returnCancel = 1;
  init() {}
  appendFilter() {}
  async show() {
    this.file = chosen;
    return chosen ? 0 : this.returnCancel;
  }
}
globalThis.ChromeUtils = { importESModule: () => ({ FilePicker }) };
globalThis.window = {
  alert,
  URLSearchParams,
  async fetch(url, options) {
    const token = new Headers(options.headers).get("Authorization")?.replace("Bearer ", "");
    requests.push(token ?? url);
    // The endless case ends here.
    if (requests.length > 10) throw new Error("too many requests");
    return (answers[url] ?? answers.api)(token, options);
  },
};
globalThis.Ci = { nsIFile: { DIRECTORY_TYPE: 1 } };
globalThis.PathUtils = { join: (...parts) => parts.join("\\") };
globalThis.IOUtils = { remove: async () => {} };
globalThis.Zotero = {
  getMainWindow: () => mainWindow,
  getActiveZoteroPane: () => ({ getSelectedCollections: () => [{ id: 3, libraryID: 1, name: "Thesis" }] }),
  openInViewer: (url) => (pages.push(url), { addEventListener: (_, listener) => void closing.push(listener) }),
  log: (text) => void logs.push(String(text)),
  logError: (error) => void logs.push(String(error)),
  getString: (key) => key,
  getTempDirectory: () => ({
    path: "C:\\Temp",
    append(name) {
      this.path += "\\" + name;
    },
    createUnique() {},
  }),
  updateZoteroPaneProgressMeter: () => {},
  Prefs: {
    get: (key) => (key.endsWith("server.username") ? "me" : prefs.get(key)),
    set: (key, value) => void prefs.set(key, value),
  },
  Libraries: { get: () => ({ editable: true, filesEditable: true }) },
  Collections: {
    get: () => ({
      getName: () => "Thesis",
      getChildItems: () => [{ isAttachment: () => false, getAttachments: () => [] }],
      getChildCollections: () => [],
    }),
  },
  File: {
    pathToFile: (path) => ({ path }),
    pathToFileURI: (path) => path,
    zipDirectory: async () => {},
    putContentsAsync: async (path, data) => void written.push([path, data]),
  },
  HTTP: { request: async () => ({ response: new Uint8Array([1, 2, 3]).buffer }) },
  Server: { Endpoints: {}, init: () => {} },
  Translate: {
    Export: class {
      getTranslators = async () => [{ translatorID: "14763d24-8ba0-45df-8f52-b8d1108e7ac9" }];
      setCollection() {}
      setLocation() {}
      setTranslator() {}
      setDisplayOptions() {}
      setHandler() {}
      async translate() {}
    },
  },
};
globalThis.__setFiles = (value) => void (files = value);

const react = `
  export const useState = (value) => [value, globalThis.__setFiles];
  export const useEffect = (effect) => void effect();
  export const useRef = (current) => ({ current });
  export const createContext = (value) => value;
  export const useContext = (value) => value;
  export const createElement = (type, props) => ({ type, props });
  export const jsx = createElement;
  export const jsxs = createElement;
  export default { createElement };`;
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as Dropbox } from "./Cloud/Dropbox";
      export { default as Server } from "./Server";
      export { default as ZPrefs } from "./ZPrefs";
      export { default as Crypto } from "./Crypto";
      export { default as Importer } from "./Importer";
      export { default as Cloud } from "./Actions/Cloud";
      export { default as DownloadDialog } from "../Components/Dialog/DropboxDownloadDialog";`,
    resolveDir: fileURLToPath(new URL("../..", import.meta.url)),
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  platform: "browser",
  plugins: [
    {
      name: "react",
      setup(b) {
        b.onResolve({ filter: /^react(\/jsx-runtime)?$/ }, ({ path }) => ({ path, namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: react }));
      },
    },
  ],
});
const { Dropbox, Server, ZPrefs, Crypto, Importer, Cloud, DownloadDialog } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const file = { ".tag": "file", name: "a.zip" };
/** Takes only this token. */
const takes = (good) => (token) =>
  token === good
    ? new Response(JSON.stringify({ entries: [file] }), { headers: { "Dropbox-API-Result": '{"content_hash":"h"}' } })
    : json(401, { error_summary: "expired_access_token/" });
const never = takes("none");
const gives = () => json(200, { access_token: "new-access" });
const refuses = () => json(400, { error: "invalid_grant" });
const offline = () => {
  throw new TypeError("Bearer old-access is an invalid header value.");
};
/** Waits for `done`, then a little more: what would be told twice shows too. */
async function settle(done) {
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  for (let i = 0; i < 300 && !done(); i++) await pause(10);
  await pause(30);
}
const stored = async () => [await ZPrefs.getb("dropbox-access-token"), await ZPrefs.getb("dropbox-refresh-token")];
/** What Dropbox's page calls once the user has signed in, or not. */
const signedIn = (query) => {
  Server.init();
  return Zotero.Server.Endpoints["/zenotes/dropbox"].prototype.init({ searchParams: new URLSearchParams(query) });
};
/** No secret is shown or logged. */
const quiet = () => {
  for (const text of [...said, ...logs]) assert.ok(!SECRETS.some((secret) => text.includes(secret)), text);
};
const fails = (act, message) => assert.rejects(act, (error) => (assert.equal(error, message), true));

const actions = {
  list: () => Dropbox.list("me"),
  download: () => Dropbox.download("/me/a.zip", () => {}),
  upload: () => Dropbox.upload("/me/a.zip", "zip"),
};

beforeEach(async () => {
  prefs = new Map();
  requests = [];
  pages = [];
  said = [];
  logs = [];
  files = undefined;
  progress = false;
  [closing, chosen, written] = [[], "settings.dbs", []];
  delete Zotero.OSKeyStore;
  answers = { api: never, [REFRESH]: gives, [SIGN_IN]: () => json(200, { access_token: "signed-access" }) };
  await ZPrefs.setb("dropbox-access-token", "old-access");
  await ZPrefs.setb("dropbox-refresh-token", "my-refresh");
  await ZPrefs.setb("dropbox-client-id", "my-client");
  await ZPrefs.setb("dropbox-client-secret", "my-secret");
  await Dropbox.init();
});

for (const [name, act] of Object.entries(actions)) {
  test(`${name}: an expired token is renewed once, and the answer is given`, async () => {
    answers.api = takes("new-access");
    const answer = await act();
    assert.equal(typeof answer, "object");
    assert.deepEqual([requests, pages], [["old-access", REFRESH, "new-access"], []]);
    assert.deepEqual(await stored(), ["new-access", "my-refresh"]);
  });

  test(`${name}: refused again with the new token, it stops`, async () => {
    await fails(act, REFUSED);
    assert.deepEqual([requests, pages], [["old-access", REFRESH, "new-access"], []]);
    quiet();
  });

  test(`${name}: when the token cannot be renewed, one sign-in page and no new attempt`, async () => {
    for (const answer of [refuses, () => json(200, {}), () => new Response("<html>")]) {
      answers[REFRESH] = answer;
      requests = [];
      pages = [];
      await fails(act, NO_ACCESS);
      assert.deepEqual([requests, pages.length], [["old-access", REFRESH], 1]);
      assert.deepEqual(await stored(), ["old-access", "my-refresh"]);
    }
    quiet();
  });

  test(`${name}: without any token, one sign-in page and no request`, async () => {
    await ZPrefs.setb("dropbox-access-token", "");
    await ZPrefs.setb("dropbox-refresh-token", "");
    await fails(act, NO_ACCESS);
    assert.deepEqual([requests, pages.length], [[], 1]);
  });

  test(`${name}: without an access token, one is asked for once`, async () => {
    await ZPrefs.setb("dropbox-access-token", "");
    await fails(act, REFUSED);
    assert.deepEqual([requests, pages], [[REFRESH, "new-access"], []]);
  });

  test(`${name}: offline, no page is opened and nothing is lost`, async () => {
    answers.api = offline;
    await fails(act, UNREACHABLE);
    answers = { api: never, [REFRESH]: offline };
    await fails(act, UNREACHABLE);
    assert.deepEqual(pages, []);
    assert.deepEqual(await stored(), ["old-access", "my-refresh"]);
    quiet();
  });

  test(`${name}: a malformed token, that Dropbox quotes, is renewed and never shown`, async () => {
    answers.api = (token) =>
      new Response(`Invalid authorization value in HTTP header "Authorization": "Bearer ${token}".`, { status: 400 });
    await fails(act, REFUSED);
    assert.deepEqual(requests, ["old-access", REFRESH, "new-access"]);
    quiet();
  });

  test(`${name}: another wrong request is not taken for a refusal`, async () => {
    answers.api = () => new Response("path: did not match pattern", { status: 400 });
    await assert.rejects(act, (error) => error.includes("did not match pattern"));
    assert.deepEqual([requests, pages], [["old-access"], []]);
  });

  test(`${name}: once signed in, the next attempt uses the new token`, async () => {
    answers = { ...answers, api: takes("signed-access"), [REFRESH]: refuses };
    await fails(act, NO_ACCESS);
    assert.match((await signedIn("code=1"))[2], /saved successfully/);
    requests = [];
    await act();
    assert.deepEqual([requests, pages.length], [["signed-access"], 1]);
  });
}

test("a sign-in that fails is not said to be saved, and the stored token stays", async () => {
  answers[SIGN_IN] = refuses;
  for (const query of ["code=1", "error=access_denied"]) {
    const page = "Dropbox gave no access. Close this window, then try again from Ze Notes.";
    assert.deepEqual(await signedIn(query), [200, "text/html", page]);
  }
  assert.deepEqual(await stored(), ["old-access", "my-refresh"]);
  quiet();
});

test("the sign-in asks for a lasting key, saves it, and Dropbox does not ask to sign in again", async () => {
  await ZPrefs.setb("dropbox-refresh-token", "");
  await fails(actions.list, NO_ACCESS);
  const asked = new URL(pages[0]).searchParams;
  assert.deepEqual([asked.get("token_access_type"), asked.get("client_id")], ["offline", "my-client"]);
  answers[SIGN_IN] = () => json(200, { access_token: "signed-access", refresh_token: "signed-refresh" });
  assert.match((await signedIn("code=1"))[2], /saved successfully/);
  assert.deepEqual(await stored(), ["signed-access", "signed-refresh"]);

  // Some hours later: the access token has expired.
  let renewed;
  answers = { api: takes("new-access"), [REFRESH]: (_, { body }) => ((renewed = body.get("refresh_token")), gives()) };
  await actions.list();
  assert.deepEqual([renewed, pages.length], ["signed-refresh", 1]);
  quiet();
});

test("a sign-in that gives no lasting key leaves the one there is", async () => {
  await signedIn("code=1");
  assert.deepEqual(await stored(), ["signed-access", "my-refresh"]);
});

test("a file with a Japanese name can be asked for", async () => {
  let asked;
  answers.api = (token, { headers }) => ((asked = headers["Dropbox-API-Arg"]), takes("old-access")(token));
  await Dropbox.download("/me/教育.zip", () => {});
  assert.equal(asked, '{"path":"/me/\\u6559\\u80b2.zip"}');
});

test("the window of the list tells it once, and shows the files when it can", async () => {
  answers[REFRESH] = refuses;
  DownloadDialog({ collectionid: "3", download: () => {} });
  await settle(() => said.length);
  const nothing = { name: "", files: [] };
  assert.deepEqual([said, pages.length, files], [[`Error listing Dropbox files: ${NO_ACCESS}`], 1, nothing]);
  answers.api = takes("old-access");
  DownloadDialog({ collectionid: "3", download: () => {} });
  await settle(() => files?.files.length);
  assert.deepEqual([said.length, files], [1, { name: "me", files: [file] }]);
});

test("a name that nothing was sent to has no files: Dropbox's error is not shown", async () => {
  answers.api = () => json(409, { error_summary: "path/not_found/..", error: { ".tag": "path" } });
  assert.deepEqual(await Dropbox.list("nobody"), []);
  DownloadDialog({ collectionid: "3", download: () => {} });
  await settle(() => files);
  assert.deepEqual([said, files], [[], { name: "me", files: [] }]);
  // Another error is one
  answers.api = () => json(409, { error_summary: "path/malformed_path/..", error: {} });
  await assert.rejects(
    () => Dropbox.list("me"),
    (error) => error.includes("malformed_path"),
  );
});

test("a collection is sent to a name, without the spaces around it; one that is no folder's name is refused", () => {
  let dialog;
  Cloud.dropboxupload({ data: { callback: (shown) => (dialog = shown) } }, { collectionid: "3" });
  for (const typed of ["", "  ", "a/b", "a\\b"]) dialog.children.props.upload(typed);
  assert.equal(said.length, 4);
  assert.deepEqual([requests, said.filter((text) => /cannot be used/.test(text)).length], [[], 2]);
});

test("a download that is refused is told once, and the progress ends", async () => {
  answers[REFRESH] = refuses;
  await Importer.start(actions.download);
  assert.deepEqual(said, [`The file could not be downloaded.\n\n${NO_ACCESS}`]);
  assert.deepEqual([pages.length, progress], [1, false]);
});

test("an upload that is refused, or fails, is told once, and the progress ends", async () => {
  let dialog;
  Cloud.dropboxupload({ data: { callback: (shown) => (dialog = shown) } }, { collectionid: "3" });
  const { upload } = dialog.children.props;
  for (const [api, message] of [
    [never, REFUSED],
    [() => json(409, { error_summary: "path/insufficient_space/.", error: {} }), "path/insufficient_space/."],
    [offline, UNREACHABLE],
  ]) {
    answers.api = api;
    requests = [];
    said = [];
    upload("a@b.c");
    await settle(() => said.length);
    assert.deepEqual([said, progress], [[`Dropbox upload failed: ${message}`], false]);
  }
  said = [];
  dialog = undefined;
  answers.api = takes("new-access");
  upload(" a@b.c ");
  await settle(() => said.length);
  const done = "Uploaded. a@b.c can now download it from Dropbox, in Ze Notes.";
  assert.deepEqual([said, dialog, pages], [[done], { isOpen: false }, []]);
  quiet();
});

test("nothing is said when the sign-in window is closed", async () => {
  answers[REFRESH] = refuses;
  await fails(actions.list, NO_ACCESS);
  for (const listener of closing) listener();
  assert.deepEqual([pages.length, said], [1, []]);
});

const UPLOAD = "https://content.dropboxapi.com/2/files/upload";
/** Dropbox's upload sessions, as its documentation tells them. `refused` gives the answer to a request not taken. */
function sessions(refused = () => false) {
  const seen = [];
  const received = [];
  const answer =
    (name) =>
    async (token, { headers, body }) => {
      const arg = JSON.parse(headers["Dropbox-API-Arg"]);
      const bytes = [...new Uint8Array(body ?? new ArrayBuffer(0))];
      seen.push([name, arg.cursor?.offset, bytes.length]);
      const refusal = refused(seen.length, token);
      if (refusal) return refusal;
      if (name === "start") return json(200, { session_id: "s1" });
      if (name === "upload") return json(200, { name: "a.zip" });
      assert.equal(arg.cursor.session_id, "s1");
      if (arg.cursor.offset !== received.length) return json(409, { error_summary: "incorrect_offset/." });
      received.push(...bytes);
      return name === "finish" ? json(200, { name: arg.commit.path, mode: arg.commit.mode }) : json(200, null);
    };
  answers[UPLOAD] = answer("upload");
  for (const name of ["start", "append_v2", "finish"]) answers[`${UPLOAD}_session/${name}`] = answer(name);
  return { seen, received };
}
/** With small sizes, so as not to need large files. */
async function withsizes(sizes, act) {
  const before = Dropbox.sizes;
  Dropbox.sizes = sizes;
  try {
    return await act();
  } finally {
    Dropbox.sizes = before;
  }
}
const content = Uint8Array.from({ length: 25 }, (_, i) => i);
const uploadcontent = () => Dropbox.upload("/me/a.zip", content.buffer);
const PARTS = [
  ["start", undefined, 0],
  ["append_v2", 0, 10],
  ["append_v2", 10, 10],
  ["append_v2", 20, 5],
  ["finish", 25, 0],
];

test("a file too large for one request goes in parts, whole and in order", async () => {
  const { seen, received } = sessions();
  const answer = await withsizes({ request: 12, part: 10 }, uploadcontent);
  assert.deepEqual([seen, received], [PARTS, [...content]]);
  assert.deepEqual(answer, { name: "/me/a.zip", mode: "overwrite" });
});

test("a file that one request can take goes as before", async () => {
  const { seen } = sessions();
  await withsizes({ request: 25, part: 10 }, uploadcontent);
  assert.deepEqual(seen, [["upload", undefined, 25]]);
});

test("a token that expires between two parts is renewed, and only that part is sent again", async () => {
  const expired = json(401, { error_summary: "expired_access_token/" });
  const { seen, received } = sessions((count, token) => count >= 3 && token === "old-access" && expired);
  await withsizes({ request: 12, part: 10 }, uploadcontent);
  assert.deepEqual([seen, received], [[...PARTS.slice(0, 3), ...PARTS.slice(2)], [...content]]);
});

test("a part that is refused stops the upload, and the file is not saved", async () => {
  const { seen } = sessions((count) => count === 3 && json(409, { error_summary: "too_large/." }));
  await withsizes({ request: 12, part: 10 }, () => fails(uploadcontent, "too_large/."));
  assert.deepEqual(seen, PARTS.slice(0, 3));
});

test("the sizes are those that Dropbox takes", () => {
  const { request, part } = Dropbox.sizes;
  assert.ok(request <= 150e6 && part <= 150e6);
  assert.equal(part % (4 * 1024 * 1024), 0);
});

/** The button "Export to file ..." of the settings (prefs.js). */
async function exportsettings() {
  const pane = new URL("../../../../app/chrome/content/xhtml/preferences/prefs.js", import.meta.url);
  const Core = { Cloud: { Dropbox } };
  const page = vm.createContext({ document: {}, alert, Zotero: { AppBase: { Engine: { Core } } } });
  page.window = page;
  vm.runInContext(readFileSync(pane, "utf8"), page);
  await page.ZeNotes_Preferences.exportdropboxsettings();
}

test("the settings are exported without the lasting key, with the key to read them", async () => {
  await exportsettings();
  assert.equal(said.length, 1);
  const key = said[0].split("\n")[1];
  const [[path, data]] = written;
  assert.equal(path, "settings.dbs");
  assert.deepEqual(JSON.parse(Crypto.decrypt(data, key)), {
    "dropbox-access-token": "old-access",
    "dropbox-client-id": "my-client",
    "dropbox-client-secret": "my-secret",
  });
});

test("a key that cannot be read here is told, and no file is written", async () => {
  Zotero.OSKeyStore = {
    available: true,
    decrypt: async () => {
      throw new Error("another computer");
    },
  };
  // Not in the file: whether it can be read changes nothing.
  ZPrefs.set("dropbox-refresh-token", "oskv1:elsewhere");
  await exportsettings();
  assert.equal(written.length, 1);
  [written, said] = [[], []];
  ZPrefs.set("dropbox-client-secret", "oskv1:elsewhere");
  await exportsettings();
  assert.deepEqual(written, []);
  assert.deepEqual(said, [
    "The Dropbox settings could not be exported.\n\nThese are saved, but cannot be read on this computer:\n" +
      "- Dropbox client secret\n\n" +
      "Unlock this computer's key store and try again, or type them again in the Dropbox settings.",
  ]);
  assert.equal(ZPrefs.get("dropbox-client-secret"), "oskv1:elsewhere");
  quiet();
});

const FILE_KEY = Crypto.generatekey();

/** The button "Load from file ..." of the settings (prefs.js), with a file that holds this. */
async function loadsettings(settings, key = FILE_KEY) {
  Zotero.File.getContentsAsync = async () => {
    if (settings === null) throw new Error("no such file");
    return Crypto.encrypt(JSON.stringify(settings), FILE_KEY);
  };
  const pane = new URL("../../../../app/chrome/content/xhtml/preferences/prefs.js", import.meta.url);
  const Core = { Cloud: { Dropbox } };
  const page = vm.createContext({ document: {}, alert, prompt: () => key, Zotero: { AppBase: { Engine: { Core } } } });
  page.window = page;
  vm.runInContext(readFileSync(pane, "utf8"), page);
  await page.ZeNotes_Preferences.loaddropboxsettings();
}
const NAMES = ["dropbox-access-token", "dropbox-refresh-token", "dropbox-client-id", "dropbox-client-secret"];
const allsaved = () => Promise.all(NAMES.map((name) => ZPrefs.getb(name)));

test("a file replaces the keys it has; one it does not have, or has empty, stays, and it is told", async () => {
  await loadsettings({ [NAMES[0]]: "their-access", [NAMES[1]]: "", [NAMES[2]]: "their-client" });
  assert.deepEqual(await allsaved(), ["their-access", "my-refresh", "their-client", "my-secret"]);
  assert.equal(said.length, 1);
  assert.match(
    said[0],
    /^Settings loaded! These are not in the file, and stay as they were:\n- .*refresh.*\n- .*secret/i,
  );
});

test("a whole file is loaded", async () => {
  await loadsettings(Object.fromEntries(NAMES.map((name, i) => [name, `new${i}`])));
  assert.deepEqual([await allsaved(), said], [["new0", "new1", "new2", "new3"], ["Settings loaded!"]]);
});

test("a wrong key, a file without settings or that cannot be read change nothing, and are told in plain words", async () => {
  const before = await allsaved();
  await loadsettings({ [NAMES[0]]: "their-access" }, Crypto.generatekey());
  await loadsettings({});
  await loadsettings(null);
  assert.deepEqual(await allsaved(), before);
  assert.deepEqual(said, [
    "Impossible to decrypt file.\nPlease check encryption key!",
    "There are no Dropbox settings in this file. Nothing was changed.",
    "The file could not be read. Nothing was changed.",
  ]);
  quiet();
});

test("closing the window to choose the file to load says nothing, and changes nothing", async () => {
  chosen = undefined;
  const before = await allsaved();
  await loadsettings({ [NAMES[0]]: "their-access" });
  assert.deepEqual([said, await allsaved()], [[], before]);
});

test("closing the window to choose the file says nothing", async () => {
  chosen = undefined;
  await exportsettings();
  assert.deepEqual([said, written], [[], []]);
});
