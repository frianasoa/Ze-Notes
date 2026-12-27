import React, { useState, useEffect, useRef } from "react";
import { useTableWindow } from "../DataContext";
import InfoMark from "./InfoMark";
import Dropbox from "../../Core/Cloud/Dropbox";
import Importer from "../../Core/Importer";

interface DropboxDownloadDialogProps {
  collectionid: string;
  download: (username: string) => void;
}

/** The files sent to a name; null while they are looked for. */
type Found = { name: string; files: any[] } | null;

const HELP =
  'The name that your co-researcher typed under "Send to": your Zotero user name, or your e-mail address. ' +
  "Change it here if nothing is found.";

const BORDER = { border: "1px solid black", padding: "4px" };

const DropboxDownloadDialog: React.FC<DropboxDownloadDialogProps> = () => {
  const win = useTableWindow();
  const username = String(Zotero.Prefs.get("extensions.zotero.sync.server.username", true) || "");
  const [typed, setTyped] = useState(username);
  const [found, setFound] = useState<Found>({ name: "", files: [] });
  // Only the last name asked for is shown
  const asked = useRef(0);

  const look = async (text: string) => {
    const name = text.trim();
    const mine = ++asked.current;
    if (!name) return setFound({ name, files: [] });
    setFound(null);
    try {
      const files = (await Dropbox.list(name)) || [];
      if (mine === asked.current) setFound({ name, files });
    } catch (e) {
      if (mine === asked.current) setFound({ name: "", files: [] });
      // The table may have been closed meanwhile.
      (win.closed ? Zotero.getMainWindow() : win).alert("Error listing Dropbox files: " + e);
    }
  };

  useEffect(() => void look(username), []);

  const format = (d: string) => {
    const date = new Date(d);
    const pad = (n: number) => n.toString().padStart(2, "0");
    return (
      `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ` +
      `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    );
  };

  const handleDownload = (path: string) => {
    // Asks first, then downloads. It tells its own errors.
    void Importer.start(() => Dropbox.download(path, () => {}));
  };

  return (
    <div>
      <div style={{ display: "flex", gap: "0.5em", alignItems: "center", marginBottom: "1em" }}>
        <label htmlFor="dropbox-sent-to">Sent to</label>
        <InfoMark text={HELP} />
        <input
          id="dropbox-sent-to"
          type="text"
          value={typed}
          style={{ width: "18em" }}
          placeholder="Zotero user name, or e-mail"
          onInput={(e) => setTyped((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) void look(typed);
          }}
        />
        <button onClick={() => void look(typed)}>Show</button>
      </div>
      {found === null && <p role="status">Looking in Dropbox...</p>}
      {found && found.files.length === 0 && (
        <p role="status">
          {found.name
            ? `Nothing was sent to "${found.name}" yet. If another name was typed when sending, type it above.`
            : "Type the name that your co-researcher sent it to, then click Show."}
        </p>
      )}
      {found && found.files.length > 0 && (
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              <th style={BORDER}>Name</th>
              <th style={BORDER}>Date</th>
              <th style={BORDER}></th>
            </tr>
          </thead>
          <tbody>
            {found.files.map((file: any, index: number) => (
              <tr key={index}>
                <td style={BORDER}>{file.name}</td>
                <td style={BORDER}>{format(file.server_modified)}</td>
                <td style={BORDER}>
                  <button onClick={() => handleDownload(file.path_lower)}>Download</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

export default DropboxDownloadDialog;
