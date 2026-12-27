import React, { useState, useEffect, useMemo, useRef } from "react";
import Shortcuts from "./Shortcuts";
import Loading from "./Loading";
import DataContext from "./DataContext";
import Cell from "./Cell";
import Color from "./Color";
import ChatBoundary from "./Chat/ChatBoundary";
import ChatHandle from "./Chat/ChatHandle";
import { useTableChat } from "./Chat/ChatHooks";
import TablePanel from "./Chat/TablePanel";
import Actions from "../Core/Actions";
import ColumnNames from "../Core/ColumnNames";
import Data from "../Core/Data";
import Display from "../Core/Display";
import Duplicates from "../Core/Duplicates";
import ZPrefs from "../Core/ZPrefs";
import Namespaces, { GROUP_CLASS } from "../Core/Namespaces";
import Sections from "../Core/Sections";
import type { Grouping } from "../Core/Sections";
import Menu from "./ContextMenu/Menu";
import ColumnResizer from "./ColumnResizer";
import MenuItems from "./MenuItems";
import AskAiMenu from "./MenuItems/AskAiMenu";
import Dialog from "./Dialog/Dialog";
import WaitingTexts from "./Dialog/WaitingTexts";
import EmptyMessage from "./EmptyMessage";
import PaperCount from "./PaperCount";
import SectionTabs from "./SectionTabs";
import SectionTitle from "./SectionTitle";
import TableBar from "./TableBar";
import type { TableEntries } from "./TableBar";
import TableList from "../Core/TableList";
import TablePrefs from "../Core/TablePrefs";
import {
  useChanges,
  useColumnDrag,
  useColumnWidths,
  useScrollPersistence,
  useTableFilter,
  useTitlesHeight,
} from "./TableHooks";
import styles from "./Table.module.css";

import {
  FaArrowsRotate,
  FaEye,
  FaRegEye,
  FaEyeSlash,
  FaArrowDownAZ,
  FaFilePdf,
  FaHtml5,
  FaFile,
  FaVectorSquare,
  FaFileExport,
  FaDropbox,
  FaTableColumns,
} from "react-icons/fa6";

type TableProps = {
  win: Window;
  data: Array<Record<string, any>>;
  sortkeys: Array<string>;
  hidekeys: Array<string>;
  rowhidekeys: Array<string>;
  hidenamespaces: Array<string>;
  grouping: Grouping | null;
  collectionid: string;
  collectionname: string;
  libraryid: string;
};

const Table: React.FC<TableProps> = ({
  win,
  data,
  sortkeys,
  hidekeys,
  rowhidekeys,
  hidenamespaces,
  grouping,
  collectionid,
  collectionname,
  libraryid,
}) => {
  const [commonDialogState, setCommonDialogState] = useState<Record<string, any>>({
    title: "Annotation editor",
    children: <p>default</p>,
    isOpen: false,
    buttons: [],
  });

  const [tBodyStyle, setTBodyStyle] = useState<string>(styles.tbody);

  const closeCommonDialog = () => {
    setCommonDialogState({ title: "", children: <p>Default</p>, isOpen: false, buttons: [] });
  };

  const bySortKeys = (a: string, b: string) => {
    const indexA = sortkeys.indexOf(a);
    const indexB = sortkeys.indexOf(b);
    return (indexA === -1 ? Infinity : indexA) - (indexB === -1 ? Infinity : indexB);
  };

  /** Init column list */
  const createHeaders = () => {
    // set all existing columns, including tags
    const allheaders_ = [...new Set(data.flatMap(Object.keys))];

    // Filter
    let headers_ = allheaders_.filter((h: string) => !hidekeys.includes(h));

    // Sort
    headers_ = Namespaces.arrange(headers_.sort(bySortKeys), hidenamespaces);
    if (headers_.length == 0) {
      headers_ = ["__no_column_selected__"];
    }
    return { headers: headers_, allheaders: allheaders_ };
  };

  const makeDataUnique = (data: Array<Record<string, any>>) => {
    if (Data.allowsduplicates()) return data;

    const seen = new Set();
    const uniqueData: Array<Record<string, any>> = [];

    for (const item of data) {
      const key = JSON.stringify(item);
      if (!seen.has(key)) {
        seen.add(key);
        uniqueData.push(item);
      }
    }
    return uniqueData;
  };

  // The rows, and their cells below, are the same until the page is loaded again.
  const uniqueData = useMemo(() => (grouping ? Sections.once(data) : makeDataUnique(data)), [data, grouping]);
  /** What the lists of columns are told: how each is called, and which only repeat another */
  const nameOf = (column: string) => ColumnNames.of(column, uniqueData);
  const twins = ColumnNames.twins(uniqueData);
  const h = createHeaders();
  const [allHeaders, setAllHeaders] = useState<string[]>(h["allheaders"]);
  const [allRows, setAllRows] = useState<{ title?: string; itemid?: string; source?: string }[]>(
    uniqueData.map((row) => ({ title: row.title?.[0]?.text, itemid: row.id?.[0]?.text, source: row.source?.[0].text })),
  );
  const [headers, setHeaders] = useState<string[]>(h["headers"]);

  useEffect(() => {
    const columns = createHeaders();
    setAllHeaders(columns["allheaders"]);
    setHeaders(columns["headers"]);
    setAllRows(
      uniqueData.map((row) => ({
        title: row.title?.[0]?.text,
        itemid: row.id?.[0]?.text,
        source: row.source?.[0].text,
      })),
    );
  }, [data, sortkeys, hidekeys]);

  const tableRef = useRef<HTMLTableElement>(null);

  /** Column drag functions */
  const { handleDragStart, handleDragOver, handleDrop } = useColumnDrag(collectionid, headers);

  /** Column width settings */
  const { currentColumnWidth, leastWidth, initColumnWidths } = useColumnWidths(collectionid, tableRef);
  useTitlesHeight(win, tableRef);

  /** Scroll position persistence */
  useScrollPersistence(collectionid, tableRef);

  const isChanged = useChanges(win, collectionid, libraryid, data);

  // Filters
  const { filter } = useTableFilter(collectionid);

  /** Columns grouped by namespace, when some have one */
  const namespaced = Namespaces.view(headers, hidenamespaces);
  const draggedInGroups = useRef({ column: "", whole: false });
  const startDrag = (column: string, whole = false) => {
    draggedInGroups.current = { column, whole };
    handleDragStart(column);
  };
  const drop = (target: string) => {
    if (!namespaced) return handleDrop(target);
    const { column, whole } = draggedInGroups.current;
    Namespaces.drop(collectionid, [...allHeaders].sort(bySortKeys), column, target, whole);
  };

  /** All for now, those that the filter or the person hid too: what is stored stays as it is. */
  const [showall, setShowall] = useState(false);
  const isKept = (row: Record<string, any>) => {
    const untagged = Namespaces.isEmptyRow(row, hidenamespaces);
    return (
      ((filter === "withouttags" && untagged) ||
        (filter === "withtags" && !untagged) ||
        filter === "all" ||
        (filter === null && !untagged)) &&
      !rowhidekeys.includes(String(row.id[0].text))
    );
  };
  const isShown = (row: Record<string, any>) => showall || isKept(row);

  /** Papers by subcollection, when they are to be: a title above each, or a tab */
  const shownData = grouping ? uniqueData.filter(isShown) : [];
  const parts = grouping ? Sections.parts(shownData, grouping) : [];
  const [tab, setTab] = useState(grouping?.tab ?? "");
  const byTab = grouping?.mode === "tabs" && parts.length > 0;
  const activePart = byTab ? parts.find(({ key }) => key === tab) : undefined;
  const selectTab = (key: string) => {
    setTab(key);
    Sections.rememberTab(collectionid, key);
  };

  /** "Ask AI", told what is shown to choose from */
  const inParts = activePart ? [activePart] : parts;
  const chat = useTableChat(win, {
    rows: uniqueData,
    shown: inParts.length > 0 ? Sections.once(inParts.flatMap(({ rows }) => rows)) : uniqueData.filter(isShown),
    columns: headers.filter((i: string) => i !== "__no_column_selected__"),
    sections: parts.map(({ key, name }) => ({ key, name })),
    tab: activePart?.key ?? "",
    selectTab,
  });

  /** Why no paper is seen; nothing while the filter is not known yet. */
  const whyEmpty = () => {
    if (data.length === 0) return "empty";
    if (filter === "" || uniqueData.some(isShown)) return null;
    const bare = uniqueData.every((row) => row.NoTags === "true");
    const isRowHidden = (row: Record<string, any>) => rowhidekeys.includes(String(row.id[0].text));
    if (bare && !uniqueData.every(isRowHidden) && filter !== "withouttags") return "bare";
    // "Show rows" is in the menu only when there are some
    return uniqueData.some(isRowHidden) ? "hidden" : "filtered";
  };
  const emptyReason = whyEmpty();

  const [menuItems] = useState(() => MenuItems.create());

  const handleMenuClose = () => {
    menuItems.resetmain();
  };

  const handleClick = (event: React.MouseEvent<HTMLElement>) => {};

  const handleHeaderClick = async (event: React.MouseEvent<HTMLElement>) => {
    // const column = event.currentTarget.dataset.column;
  };

  const [mainMenuItems, setMainMenuItems] = useState<Record<string, zty.ContextMenuData>>({});
  const [headerMenuItems, setHeaderMenuItems] = useState<Record<string, zty.ContextMenuData>>({});
  // Mount-only: the menus are made once for a table.
  useEffect(() => {
    const hiddencolumns = hidekeys.filter((h) => allHeaders.includes(h) && !twins.includes(h));

    const hiddenrows = allRows.filter((r) => rowhidekeys.includes(String(r.itemid)));
    menuItems.init(hiddencolumns, hiddenrows, initColumnWidths, collectionid, nameOf);

    setMainMenuItems(menuItems.main);
    setHeaderMenuItems(menuItems.header);
  }, []);

  const [showSorter, setShowSorter] = useState(false);
  useEffect(() => {
    const displays = {
      flat: styles.flat,
      boxes: styles.tbody,
      "no-icons": styles.hidemainlegend,
      legacy: styles.legacytbody,
    };
    setTBodyStyle(displays[Display.mode()]);
  }, []);

  const openCommonDialog = (value: any) => {
    setCommonDialogState?.(value);
  };

  type PropsShowSorterLink = {
    collectionID: string;
  };

  const [currentHideKeys, setCurrentHideKeys] = useState<string[]>(hidekeys);

  useEffect(() => {
    (async () => {
      setCurrentHideKeys(((await TableList.get(collectionid, "hide-key")) ?? []) as string[]);
      const val = ZPrefs.get("always-show-column-sorter", false);
      const alwaysshowcolumnsorter = String(val).toUpperCase() === "TRUE";
      setShowSorter(alwaysshowcolumnsorter);
    })();
  }, [collectionid, headers]);

  /** Column sorter dialog */
  const sorterTriggered = useRef(false);
  useEffect(() => {
    (async () => {
      const hideKeys = ((await TableList.get(collectionid, "hide-key")) ?? []) as string[];
      setCurrentHideKeys(hideKeys);

      const val = ZPrefs.get("always-show-column-sorter", false);
      const alwaysShow = String(val).toUpperCase() === "TRUE";
      setShowSorter(alwaysShow);

      // Auto open sorter once
      if (data.length > 0 && hideKeys.length === 0 && alwaysShow && !sorterTriggered.current) {
        sorterTriggered.current = true;
        Actions.showcolumnsortdialog(
          {
            label: "Hide unnecessary columns, then close this window",
            state: "active",
            data: { headers: allHeaders, callback: setCommonDialogState, nameof: nameOf, twins },
            iconColor: "",
            textColor: "",
            bgColor: "",
          },
          { collectionid },
        );
      }
    })();
  }, [collectionid, headers, data.length]);

  /** The entries of the titles' menu that the bar beside the page's title has too */
  const tableEntries = (): TableEntries => {
    const data = { callback: openCommonDialog, headers: [...new Set(uniqueData.flatMap(Object.keys))] };
    return {
      columnsort: {
        label: "Columns ...",
        state: "active",
        icon: FaTableColumns,
        onClick: Actions.showcolumnsortdialog,
        data: { ...data, nameof: nameOf, twins },
      },
      tablesort: {
        label: "Sort ...",
        state: "active",
        icon: FaArrowDownAZ,
        onClick: Actions.showtablesortdialog,
        data: { ...data, nameof: nameOf, twins },
      },
      exportas: {
        label: "Export",
        onClick: Actions.exportas,
        icon: FaFileExport,
        data: { callback: openCommonDialog, table: tableRef.current },
      },
    };
  };

  const handleHeaderContextMenu = (event: React.MouseEvent<HTMLElement, MouseEvent>) => {
    // Until one is chosen, the papers without notes are hidden
    let index = "datawithtags";
    const f = event.currentTarget.dataset.filter;
    if (f == "all") {
      index = "dataall";
    } else if (f == "withouttags") {
      index = "datawithouttags";
    }
    // reset all first
    const datafiltermenu = headerMenuItems.datafilter?.submenu;
    if (datafiltermenu) {
      datafiltermenu["dataall"].iconColor = "";
      datafiltermenu["dataall"].textColor = "";
      datafiltermenu["datawithtags"].iconColor = "";
      datafiltermenu["datawithtags"].textColor = "";
      datafiltermenu["datawithouttags"].iconColor = "";
      datafiltermenu["datawithouttags"].textColor = "";

      datafiltermenu[index].textColor = "#0874ec";
      datafiltermenu[index].iconColor = "#0874ec";
    }

    headerMenuItems.namespaces = Namespaces.menu(collectionid, hidenamespaces);
    headerMenuItems.subcollections = Sections.menu(String(collectionid));
    headerMenuItems.duplicates = Duplicates.menu(String(collectionid));
    // A namespace's title is no column to hide, nor is the message shown when there is no paper
    const { column, namespace } = event.currentTarget.dataset;
    headerMenuItems.hidecolumns.label = column !== undefined && namespace === undefined ? "Hide column" : "";
    headerMenuItems.askai = AskAiMenu.header(chat, event.currentTarget.dataset);

    Object.assign(headerMenuItems, tableEntries());

    // If dropbox key exists
    const dropboxclientid = ZPrefs.get("dropbox-client-id", "");
    const dropboxsecret = ZPrefs.get("dropbox-client-secret", "");

    if (dropboxclientid && dropboxsecret) {
      headerMenuItems.dropboxupload = {
        label: "Upload to Dropbox",
        onClick: Actions.dropboxupload,
        icon: FaDropbox,
        data: { callback: openCommonDialog, table: event.currentTarget.closest(".main-table") },
      };

      headerMenuItems.dropboxdownload = {
        label: "Download from Dropbox",
        onClick: Actions.dropboxdownload,
        icon: FaDropbox,
        data: { callback: openCommonDialog, table: event.currentTarget.closest(".main-table") },
      };
    }

    // Nothing to export, and no column: sorting none would forget the order and the columns hidden
    if (data.length === 0) Object.assign(headerMenuItems, { exportas: {}, columnsort: {}, tablesort: {} });
  };

  // Column formatting
  const [columnPrefix, setColumnPrefix] = useState<string>("");
  const [columnSuffix, setColumnSuffix] = useState<string>("");

  useEffect(() => {
    (async () => {
      setColumnPrefix(ZPrefs.get("column-prefix", ""));
      setColumnSuffix(ZPrefs.get("column-suffix", ""));
    })();
  }, [collectionid, headers]);

  const getAffix = (t: "prefix" | "suffix", d: string | zty.ItemData[]) => {
    if (!Array.isArray(d)) return t === "prefix" ? columnPrefix : columnSuffix;
    const hasNativeField = d.some((item) => item.type === "native-field");
    if (hasNativeField) return "";
    return t === "prefix" ? columnPrefix : t === "suffix" ? columnSuffix : "";
  };

  const [columnBgColors, setColumnBgColors] = useState<Record<string, string>>({});
  const [columnFgColors, setColumnFgColors] = useState<Record<string, string>>({});

  useEffect(() => {
    (async () => {
      const bg = await TablePrefs.get(collectionid, "column-bgcolor", "{}");
      const fg = await TablePrefs.get(collectionid, "column-fgcolor", "{}");
      try {
        setColumnBgColors(JSON.parse(bg));
        setColumnFgColors(JSON.parse(fg));
      } catch {
        console.warn("Failed to parse column colors");
      }
    })();
  }, [collectionid]);

  /**
   * What the dark theme leaves to the person's choice in a column's title (Table.module.css). Its text suits the colour
   * chosen under it; a text colour chosen alone is for the light theme, unless it can be read on black.
   */
  const titleColours = (header: string) => {
    const [bg, fg] = [columnBgColors[header], columnFgColors[header]];
    const isTextChosen = fg && (bg || Color.lightondark(String(fg)));
    return {
      "data-colour": bg ? "chosen" : undefined,
      "data-textcolour": isTextChosen ? "chosen" : bg && Color.lightondark(String(bg)) ? "dark" : undefined,
    };
  };

  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState("");
  const mainCommentLabel = String(ZPrefs.get("main-comment-label", ""));
  const tableBgColor = String(ZPrefs.get("notes-bg-color", "#ffffff"));

  /**
   * The cells of each row, made once. Given the same ones, React leaves them as they are when a menu or a dialog opens:
   * drawing them all again takes seconds in a large table, and loses the words selected in a note.
   */
  const cells = useMemo(() => {
    const columns = headers.filter((i: string) => i !== "__no_column_selected__");
    const cellsOf = (row: Record<string, any>) =>
      columns.map((header: string, index: number) => (
        <Cell
          key={header}
          first={index === 0}
          data={row[header]}
          dataset={{
            column: header,
            collectionid: collectionid,
            libraryid: libraryid,
            itemid: row.id[0].text,
            itemtype: Data.typeOf(row),
            zpaths: JSON.stringify(row.zpaths),
            title: 'Resize column "' + nameOf(header) + '"',
          }}
        />
      ));
    return new Map(uniqueData.map((row) => [row, cellsOf(row)]));
  }, [uniqueData, headers, collectionid, libraryid]);

  const renderRow = (row: Record<string, any>, key: React.Key, attributes: Record<string, any> = {}) => (
    <tr
      className={styles.tr}
      key={key}
      style={{
        height: "1px",
        // Hide rows that don't match the filter, or are in another tab
        display: isShown(row) && (!activePart || activePart.rows.includes(row)) ? "" : "none",
      }}
      {...attributes}
    >
      {cells.get(row)}
    </tr>
  );

  const renderRows = () => {
    if (byTab) {
      return uniqueData.map((row, index) =>
        renderRow(row, index, {
          "data-sections": parts
            .filter(({ rows }) => rows.includes(row))
            .map(({ key }) => key)
            .join(" "),
        }),
      );
    }
    if (parts.length === 0) return uniqueData.map((row, index) => renderRow(row, index));
    return parts.flatMap(({ key, name, rows }, index) => [
      <SectionTitle
        key={key}
        name={name}
        count={rows.filter(Data.ispaper).length}
        index={index}
        columns={headers.filter((h) => h !== "__no_column_selected__")}
      />,
      ...rows.map((row) =>
        renderRow(row, `${key}-${row.id[0].text}`, {
          "data-section": index,
          // A paper of two sections is given once to what reads the whole table
          "data-repeated": parts.slice(0, index).some((part) => part.rows.includes(row)) ? "true" : undefined,
        }),
      ),
    ]);
  };

  // The same as long as it can be: each cell is drawn again when it changes
  const context = useMemo(
    () => ({
      collectionid,
      initColumnWidths,
      win: win as Window & typeof globalThis,
      MenuItems: menuItems,
      chat,
      setCommonDialogState,
      setLoadingMessage,
      setIsLoading,
    }),
    [collectionid, initColumnWidths, win, menuItems, chat],
  );

  return (
    <DataContext.Provider value={context}>
      <style>
        {`
          table.main-table {
            border-collapse: separate;
            border-spacing: 0 0;
            table-layout: fixed;
            width: 100%; /* Ensure the table takes up full width */
            min-width: ${leastWidth}px; /* Then it scrolls sideways */
            z-index: 1;
            overscroll-behavior: none;
          }

          table.main-table td, table.main-table th {
            border: solid 1px gray;
            padding: 0.3em;
            background: inherit;
            z-index: 3;
            overflow-wrap: break-word;
          }

          /* A fieldset is as wide as its longest word otherwise */
          table.main-table fieldset {
            min-width: 0;
          }

          table.main-table th {
            width: ${currentColumnWidth}px;
          }

          table.main-table th {
            position: sticky;
            top: 0;
            z-index: 4; /* Ensure the header row is above everything else */
            cursor: default;
          }

          /* Make the first column sticky, not that of a table in a note */
          table.main-table > thead > tr > th:first-child, table.main-table > tbody > tr > td:first-child {
            position: sticky;
            left: 0;
            background: ${tableBgColor};
            z-index: 5; /* Ensure the first column is above other table cells */
          }

          /* In a row higher than the screen, whose notes these are stays in sight */
          table.main-table > tbody > tr > td:is([data-column="title"], [data-column="source"]) > .no-export-wrapper {
            position: sticky;
            top: calc(var(--titles-height, 0px) + 0.3em);
          }

          table.main-table tr:first-child th:first-child {
              z-index: 6;
          }

          table.main-table td:not(:first-child)
          {
            position: relative;
          }

          .${styles.flat} .sub-legend[data-legend=${JSON.stringify(mainCommentLabel)}] {
            display: none;
          }

          ${parts
            .map(
              (_, index) =>
                `table.main-table tr[data-section="${index}"] > td:first-child {
                  border-left: 3px solid rgb(${Sections.colourOf(index)});
                }`,
            )
            .join("\n")}

          table.main-table tr.zn-section > td {
            border-left-width: 0;
            border-right-width: 0;
            font-weight: bold;
            white-space: nowrap;
          }

          ${namespaced?.css ?? ""}
        `}
      </style>
      {data.length === 0 ? null : currentHideKeys.length === 0 && showSorter ? (
        <table className="main-table" ref={tableRef} data-collectionname={collectionname} data-libraryid={libraryid}>
          <thead>
            <tr className={styles.tr}>
              {[headers[0]].map((header: string) => (
                <th
                  key={header}
                  className={header.replace(/[^a-zA-Z0-9-_]/g, "_")}
                  draggable
                  onDragStart={() => handleDragStart(header)}
                  onDragOver={handleDragOver}
                  onDrop={() => handleDrop(header)}
                  onContextMenu={handleHeaderContextMenu}
                  data-column={header}
                  data-filter={filter}
                  data-altcolumn="-all-columns-"
                  {...titleColours(header)}
                  data-collectionid={collectionid}
                  data-libraryid={libraryid}
                  style={{
                    backgroundColor: columnBgColors[header] || tableBgColor,
                    color: columnFgColors[header] || "inherit",
                    padding: "0.1em",
                  }}
                >
                  <div style={{ float: "left", width: "98%" }} className="no-export-wrapper">
                    __all_columns_selected__
                  </div>
                  <ColumnResizer
                    item={{
                      column: "-all-columns-",
                      originalcolumn: header,
                      collectionid: collectionid,
                      title: "Resize all columns",
                    }}
                  />
                </th>
              ))}
            </tr>
          </thead>
        </table>
      ) : (
        <table
          className={`main-table${namespaced ? (namespaced.stacked ? " zn-stacked" : " zn-names") : ""}`}
          ref={tableRef}
          data-collectionname={collectionname}
          data-libraryid={libraryid}
          data-tabs={byTab && !activePart ? JSON.stringify(parts.map(({ key, name }) => ({ key, name }))) : undefined}
        >
          {namespaced?.caption && <caption>{namespaced.caption}</caption>}
          <thead>
            {namespaced?.stacked && (
              <tr className={styles.tr}>
                {headers.map((header: string, index: number) => {
                  const { name, first, last, alone } = namespaced.groupCell(header);
                  return (
                    <th
                      key={header}
                      className={`${GROUP_CLASS}${first ? " zn-first" : ""}`}
                      draggable
                      onDragStart={() => startDrag(header, true)}
                      onDragOver={handleDragOver}
                      onDrop={() => drop(header)}
                      onContextMenu={handleHeaderContextMenu}
                      title={name}
                      data-column={header}
                      data-namespace={name}
                      data-filter={filter}
                      data-collectionid={collectionid}
                      data-libraryid={libraryid}
                      style={{
                        backgroundColor: tableBgColor,
                        backgroundImage: namespaced.tintOf(header),
                        borderLeft: first ? undefined : 0,
                        borderRight: last ? undefined : 0,
                        whiteSpace: alone ? "normal" : "nowrap",
                        zIndex: first && !alone ? 5 : undefined,
                      }}
                    >
                      {first ? name : ""}
                      {index === 0 && <ChatHandle target={{ kind: "table" }} name="Choose the whole table" />}
                      {first && name && (
                        <ChatHandle
                          target={{ kind: "namespace", column: header }}
                          name={`Choose the columns of ${name}`}
                        />
                      )}
                    </th>
                  );
                })}
              </tr>
            )}
            <tr className={styles.tr}>
              {headers.map((header: string, index: number) => (
                <th
                  key={header}
                  className={header.replace(/[^a-zA-Z0-9-_]/g, "_")}
                  draggable
                  onDragStart={() => startDrag(header)}
                  onDragOver={handleDragOver}
                  onDrop={() => drop(header)}
                  onContextMenu={handleHeaderContextMenu}
                  data-column={header}
                  data-filter={filter}
                  data-altcolumn="-all-columns-"
                  {...titleColours(header)}
                  data-collectionid={collectionid}
                  data-libraryid={libraryid}
                  style={{
                    color: columnFgColors[header] || "inherit",
                    padding: "0.1em",
                    backgroundColor: columnBgColors[header] || tableBgColor,
                    backgroundImage: columnBgColors[header] ? undefined : namespaced?.tintOf(header),
                    // Under its lines too, or what is scrolled behind shows at the edges
                    backgroundClip: "border-box",
                  }}
                >
                  <div
                    style={{ float: "left", margin: "auto", borderRadius: "0.1em", marginLeft: "0.5%", width: "99%" }}
                    className="no-export-wrapper"
                  >
                    {getAffix("prefix", data[0][header])}
                    {nameOf(header) !== header ? (
                      <span data-exported={header}>{nameOf(header)}</span>
                    ) : namespaced ? (
                      namespaced.titleOf(header)
                    ) : (
                      header
                    )}
                    {getAffix("suffix", data[0][header])}
                  </div>
                  <ColumnResizer
                    item={{
                      column: "-all-columns-",
                      originalcolumn: header,
                      collectionid: collectionid,
                      title: "Resize all columns",
                    }}
                  />
                  {index === 0 && !namespaced?.stacked && (
                    <ChatHandle target={{ kind: "table" }} name="Choose the whole table" />
                  )}
                  <ChatHandle
                    target={{ kind: "column", column: header }}
                    name={`Choose the column ${nameOf(header)}`}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={tBodyStyle}>{renderRows()}</tbody>
        </table>
      )}
      <TableBar
        win={win}
        collectionid={collectionid}
        filter={filter ?? "withtags"}
        entries={tableEntries}
        isempty={data.length === 0}
        ischanged={isChanged}
      />
      {filter !== "" && data.length > 0 && (
        <PaperCount
          win={win}
          shown={uniqueData.filter((row) => Data.ispaper(row) && isKept(row)).length}
          total={uniqueData.filter(Data.ispaper).length}
          notes={uniqueData.filter((row) => !Data.ispaper(row) && !isKept(row)).length}
          all={showall}
          onClick={() => setShowall(!showall)}
        />
      )}
      {emptyReason && (
        // The column titles' menu opens here too
        <div
          className="zn-empty"
          onContextMenu={handleHeaderContextMenu}
          data-filter={filter}
          data-collectionid={collectionid}
          data-libraryid={libraryid}
        >
          <EmptyMessage reason={emptyReason} collectionid={String(collectionid)} />
        </div>
      )}

      <Menu
        items={mainMenuItems}
        handleClick={handleClick}
        handleClose={handleMenuClose}
        targetSelector=".main-table .target-element"
      />
      <Menu items={headerMenuItems} handleClick={handleHeaderClick} targetSelector=".main-table th, .zn-empty" />

      <WaitingTexts collectionid={collectionid} />

      <Dialog
        title={commonDialogState.title}
        isOpen={commonDialogState.isOpen}
        onClose={closeCommonDialog}
        buttons={commonDialogState.buttons}
      >
        {commonDialogState.children}
      </Dialog>

      {byTab && (
        <SectionTabs
          parts={parts}
          total={shownData.filter(Data.ispaper).length}
          active={activePart?.key ?? ""}
          onSelect={selectTab}
          tableRef={tableRef}
        />
      )}

      <ChatBoundary chat={chat}>
        <TablePanel
          chat={chat}
          hasDialog={Boolean(commonDialogState.isOpen)}
          collectionid={collectionid}
          collectionname={collectionname}
          libraryid={libraryid}
        />
      </ChatBoundary>

      <Loading visible={isLoading} message={loadingMessage} />
      <Shortcuts />
    </DataContext.Provider>
  );
};

export default Table;
