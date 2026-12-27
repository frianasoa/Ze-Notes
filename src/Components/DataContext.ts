import type { TableChat } from "./Chat/state";
import React, { createContext, useContext } from "react";

interface DataContextType {
  win?: Window & typeof globalThis;
  collectionid?: string;
  collectionname?: string;
  MenuItems?: any;
  /** "Ask AI": what is chosen in the table, and its panel. */
  chat?: TableChat;
  initColumnWidths?: () => void;
  setCommonDialogState?: (value: any) => void;
  setLoadingMessage?: (value: string) => void;
  setIsLoading?: (value: boolean) => void;
}

const DataContext = createContext<DataContextType | null>(null);

/** The window the table is in. The global one is that of the last table used. */
export const useTableWindow = () => useContext(DataContext)?.win ?? window;

export default DataContext;
