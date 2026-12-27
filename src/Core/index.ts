import Page from "./Page";
import Data from "./Data";
import Display from "./Display";
import Duplicates from "./Duplicates";
import Migrator from "./Migrator";
import Database from "./Database";
import Ai from "./Ai";
import Format from "./Format";
import Translation from "./Translation";
import Ocr from "./Ocr";
import ZPrefs from "./ZPrefs";
import Prefs from "./Prefs";
import TablePrefs from "./TablePrefs";
import Utils from "./Utils";
import Crypto from "./Crypto";
import Server from "./Server";
import Bridge from "./Bridge";
import Extensions from "./Extensions";
import Garbage from "./Garbage";
import Cloud from "./Cloud";
import Chat from "./Chat";
import Actions from "./Actions";
import SettingsPage from "./SettingsPage";

type CoreType = {
  Page: typeof Page;
  Data: typeof Data;
  Display: typeof Display;
  Duplicates: typeof Duplicates;
  Migrator: typeof Migrator;
  Ai: typeof Ai;
  Database: typeof Database;
  Format: typeof Format;
  Translation: typeof Translation;
  Ocr: typeof Ocr;
  Prefs: typeof Prefs;
  ZPrefs: typeof ZPrefs;
  TablePrefs: typeof TablePrefs;
  Utils: typeof Utils;
  Crypto: typeof Crypto;
  Server: typeof Server;
  Bridge: typeof Bridge;
  Extensions: typeof Extensions;
  Garbage: typeof Garbage;
  Cloud: typeof Cloud;
  Chat: typeof Chat;
  Actions: typeof Actions;
  SettingsPage: typeof SettingsPage;
  init(config: { rootURI: string }): void;
};

const Core: CoreType = {
  Page,
  Data,
  Display,
  Duplicates,
  Migrator,
  Ai,
  Database,
  Format,
  Translation,
  Ocr,
  Prefs,
  ZPrefs,
  TablePrefs,
  Utils,
  Crypto,
  Server,
  Bridge,
  Extensions,
  Garbage,
  Cloud,
  Chat,
  Actions,
  SettingsPage,
  init({ rootURI }: { rootURI: string }) {
    this.Page.init({ rootURI });
  },
};

export default Core;
