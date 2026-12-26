import React, { useState, useEffect, useRef } from "react";
import Shortcuts from "./Shortcuts";
import Loading from "./Loading";
import DataContext from "./DataContext";
import Cell from "./Cell";
import Actions from "../Core/Actions";
import Display from "../Core/Display";
import Duplicates from "../Core/Duplicates";
import ZPrefs from "../Core/ZPrefs";
import Namespaces, { GROUP_CLASS } from "../Core/Namespaces";
import Sections from "../Core/Sections";
import type { Grouping } from "../Core/Sections";
import Menu from "./ContextMenu/Menu";
import ColumnResizer from "./ColumnResizer";
import MenuItems from "./MenuItems";
import Dialog from "./Dialog/Dialog";
import SectionTabs from "./SectionTabs";
import SectionTitle from "./SectionTitle";
import TablePrefs from "../Core/TablePrefs";
import { useColumnDrag, useColumnWidths, useScrollPersistence, useTableFilter } from "./TableHooks";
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
} from "react-icons/fa6";

type TableProps = {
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
  const [translationDialogState, setTranslationDialogState] = useState({
    title: "My dialog",
    children: <p>default</p>,
    isOpen: false,
    buttons: [],
  });

  const [commonDialogState, setCommonDialogState] = useState<Record<string, any>>({
    title: "Annotation editor",
    children: <p>default</p>,
    isOpen: false,
    buttons: [],
  });

  const [tBodyStyle, setTBodyStyle] = useState<string>(styles.tbody);

  const closeTranslationDialog = () => {
    setTranslationDialogState({ title: "", children: <p>Default</p>, isOpen: false, buttons: [] });
  };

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
    if (String(ZPrefs.get("allow-duplicate-rows", false)).toUpperCase() === "TRUE") return data;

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

  const uniqueData = grouping ? Sections.once(data) : makeDataUnique(data);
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
  const { handleDragStart, handleDragOver, handleDrop } = useColumnDrag(collectionid);

  /** Column width settings */
  const { currentColumnWidth, initColumnWidths } = useColumnWidths(collectionid, tableRef);

  /** Scroll position persistence */
  useScrollPersistence(collectionid, tableRef);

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

  /** Papers by subcollection, when they are to be: a title above each, or a tab */
  const isShown = (row: Record<string, any>) => {
    const untagged = Namespaces.isEmptyRow(row, hidenamespaces);
    return (
      ((filter === "withouttags" && untagged) ||
        (filter === "withtags" && !untagged) ||
        filter === "all" ||
        (filter === null && !untagged)) &&
      !rowhidekeys.includes(String(row.id[0].text))
    );
  };
  const shownData = grouping ? uniqueData.filter(isShown) : [];
  const parts = grouping ? Sections.parts(shownData, grouping) : [];
  const [tab, setTab] = useState(grouping?.tab ?? "");
  const byTab = grouping?.mode === "tabs" && parts.length > 0;
  const activePart = byTab ? parts.find(({ key }) => key === tab) : undefined;
  const selectTab = (key: string) => {
    setTab(key);
    Sections.rememberTab(collectionid, key);
  };

  const handleMenuClose = () => {
    MenuItems.resetmain(MenuItems.main);
  };

  const handleClick = (event: React.MouseEvent<HTMLElement>) => {};

  const handleHeaderClick = async (event: React.MouseEvent<HTMLElement>) => {
    // const column = event.currentTarget.dataset.column;
  };

  const [mainMenuItems, setMainMenuItems] = useState<Record<string, zty.ContextMenuData>>({});
  const [headerMenuItems, setHeaderMenuItems] = useState<Record<string, zty.ContextMenuData>>({});
  // Mount-only: the previous [MenuItems] dependency was a static module
  // object, which never changes, so this has always run once.
  useEffect(() => {
    const hiddencolumns = hidekeys.filter((h) => allHeaders.includes(h));

    const hiddenrows = allRows.filter((r) => rowhidekeys.includes(String(r.itemid)));
    MenuItems.init(hiddencolumns, hiddenrows, initColumnWidths, collectionid);

    setMainMenuItems(MenuItems.main);
    setHeaderMenuItems(MenuItems.header);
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

  const openTranslationDialog = (value: any) => {
    setTranslationDialogState?.(value);
  };

  const openCommonDialog = (value: any) => {
    setCommonDialogState?.(value);
  };

  type PropsShowSorterLink = {
    collectionID: string;
  };

  const [currentHideKeys, setCurrentHideKeys] = useState<string[]>(hidekeys);

  useEffect(() => {
    (async () => {
      setCurrentHideKeys(JSON.parse(await TablePrefs.get(collectionid, "hide-key", "[]")));
      const val = ZPrefs.get("always-show-column-sorter", false);
      const alwaysshowcolumnsorter = String(val).toUpperCase() === "TRUE";
      setShowSorter(alwaysshowcolumnsorter);
    })();
  }, [collectionid, headers]);

  /** Column sorter dialog */
  const sorterTriggered = useRef(false);
  useEffect(() => {
    (async () => {
      const hideKeys = JSON.parse(await TablePrefs.get(collectionid, "hide-key", "[]"));
      setCurrentHideKeys(hideKeys);

      const val = ZPrefs.get("always-show-column-sorter", false);
      const alwaysShow = String(val).toUpperCase() === "TRUE";
      setShowSorter(alwaysShow);

      // Auto open sorter once
      if (hideKeys.length === 0 && alwaysShow && !sorterTriggered.current) {
        sorterTriggered.current = true;
        Actions.showcolumnsortdialog(
          {
            label: "Hide unncessary columns then reload",
            state: "active",
            data: { headers, callback: setCommonDialogState },
            iconColor: "",
            textColor: "",
            bgColor: "",
          },
          { collectionid },
        );
      }
    })();
  }, [collectionid, headers]);

  const handleHeaderContextMenu = (event: React.MouseEvent<HTMLElement, MouseEvent>) => {
    let index = "dataall";
    const f = event.currentTarget.dataset.filter;
    if (f == "dataall") {
      index = "dataall";
    } else if (f == "withtags") {
      index = "datawithtags";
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
    // A namespace's title is no column to hide
    headerMenuItems.hidecolumns.label = event.currentTarget.dataset.namespace === undefined ? "Hide column" : "";

    headerMenuItems.exportas = {
      label: "Export",
      onClick: Actions.exportas,
      icon: FaFileExport,
      data: { callback: openCommonDialog, table: event.currentTarget.closest(".main-table") },
    };

    // If dropbox key exists
    const dropboxclientid = ZPrefs.get("dropbox-client-id", "");
    const dropboxsecret = ZPrefs.get("dropbox-client-secret", "");

    if (dropboxclientid && dropboxsecret) {
      headerMenuItems.dropboxupload = {
        label: "Upload to dropbox",
        onClick: Actions.dropboxupload,
        icon: FaDropbox,
        data: { callback: openCommonDialog, table: event.currentTarget.closest(".main-table") },
      };

      headerMenuItems.dropboxdownload = {
        label: "Download from dropbox",
        onClick: Actions.dropboxdownload,
        icon: FaDropbox,
        data: { callback: openCommonDialog, table: event.currentTarget.closest(".main-table") },
      };
    }

    headerMenuItems.columnsort = {
      label: "Column sort ...",
      state: "active",
      icon: FaArrowDownAZ,
      onClick: Actions.showcolumnsortdialog,
      data: { callback: openCommonDialog, headers: [...new Set(uniqueData.flatMap(Object.keys))] },
    };

    headerMenuItems.tablesort = {
      label: "Table sort ...",
      state: "active",
      icon: FaArrowDownAZ,
      onClick: Actions.showtablesortdialog,
      data: { callback: openCommonDialog, headers: [...new Set(uniqueData.flatMap(Object.keys))] },
    };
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

  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState("");
  const mainCommentLabel = String(ZPrefs.get("main-comment-label", ""));
  const tableBgColor = String(ZPrefs.get("notes-bg-color", "#ffffff"));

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
      {headers
        .filter((i: string) => i !== "__no_column_selected__")
        .map((header: string) => (
          <Cell
            key={header}
            data={row[header]}
            dataset={{
              column: header,
              collectionid: collectionid,
              libraryid: libraryid,
              itemid: row.id[0].text,
              itemtype: row.itemtype,
              zpaths: JSON.stringify(row.zpaths),
              title: 'Resize column "' + header + '"',
            }}
          />
        ))}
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
        count={rows.length}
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

  return (
    <DataContext.Provider
      value={{
        collectionid,
        initColumnWidths,
        MenuItems,
        translationDialogState,
        setTranslationDialogState,
        commonDialogState,
        setCommonDialogState,
        setLoadingMessage,
        setIsLoading,
      }}
    >
      <style>
        {`
          table.main-table {
            border-collapse: separate;
            border-spacing: 0 0;
            table-layout: fixed;
            width: 100%; /* Ensure the table takes up full width */
            z-index: 1;
            overscroll-behavior: none;
          }

          table.main-table td, table.main-table th {
            border: solid 1px gray;
            padding: 0.3em;
            background: inherit;
            z-index: 3;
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

          /* Make the first column sticky */
          table.main-table th:first-child, table.main-table td:first-child {
            position: sticky;
            left: 0;
            background: ${tableBgColor};
            z-index: 5; /* Ensure the first column is above other table cells */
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
      {currentHideKeys.length === 0 && showSorter ? (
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
                {headers.map((header: string) => {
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
                    </th>
                  );
                })}
              </tr>
            )}
            <tr className={styles.tr}>
              {headers.map((header: string) => (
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
                  data-collectionid={collectionid}
                  data-libraryid={libraryid}
                  style={{
                    color: columnFgColors[header] || "inherit",
                    padding: "0.1em",
                    backgroundColor: columnBgColors[header] || tableBgColor,
                    backgroundImage: columnBgColors[header] ? undefined : namespaced?.tintOf(header),
                    backgroundClip: "content-box",
                  }}
                >
                  <div
                    style={{ float: "left", margin: "auto", borderRadius: "0.1em", marginLeft: "0.5%", width: "99%" }}
                    className="no-export-wrapper"
                  >
                    {getAffix("prefix", data[0][header])}
                    {namespaced ? namespaced.titleOf(header) : header}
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
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={tBodyStyle}>{renderRows()}</tbody>
        </table>
      )}

      <Menu
        items={mainMenuItems}
        handleClick={handleClick}
        handleClose={handleMenuClose}
        targetSelector=".main-table .target-element"
      />
      <Menu items={headerMenuItems} handleClick={handleHeaderClick} targetSelector=".main-table th" />

      <Dialog
        title={translationDialogState.title}
        isOpen={translationDialogState.isOpen}
        onClose={closeTranslationDialog}
        buttons={translationDialogState.buttons}
      >
        {translationDialogState.children}
      </Dialog>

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
          total={shownData.length}
          active={activePart?.key ?? ""}
          onSelect={selectTab}
          tableRef={tableRef}
        />
      )}

      <Loading visible={isLoading} message={loadingMessage} />
      <Shortcuts />
    </DataContext.Provider>
  );
};

export default Table;
