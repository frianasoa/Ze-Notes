declare namespace zty {
  type Row = {
    id: any;
    itemid: any;
    key: any;
    title: any;
    date: any;
    journal: any;
    source: any;
    zpaths: string;
    [key: string]: any;
  };

  type ContextMenuData = {
    state?: string;
    label?: string;
    icon?: any;
    title?: string;
    iconColor?: string;
    textColor?: string;
    bgColor?: string;
    data?: any;
    type?: string;
    options?: any;
    onClick?: (item: ContextMenuData, celldata: Record<string, any>, event?: any) => void;
    onClose?: () => void;
    submenu?: Record<string, zty.ContextMenuData>;
  };

  type ItemData = {
    type?: string;
    key?: string;
    value?: string;
    text?: string;
    comment?: string;
    pagelabel?: string;
    image?: string;
    [key: string]: any;
  };

  // Data describing the cell a context menu / action was invoked on.
  // Fields stay loosely typed while call sites are migrated; they document
  // the shape produced from the cell's data-* attributes.
  type CellData = {
    target?: any; // HTMLElement the menu was opened on
    collectionid?: any; // string
    itemid?: any; // number | string
    key?: any; // string
    column?: any; // string
    [key: string]: any;
  };

  // The context object threaded from Table.tsx through menus and actions.
  type MenuContext = {
    MenuItems?: any;
    setIsLoading?: (value: boolean) => void;
    setLoadingMessage?: (message: string) => void;
    [key: string]: any;
  };

  // The text read in an image. `notcorrected`: the AI chosen to correct it, and what it failed with.
  type OcrResult = {
    text: string;
    notcorrected?: { provider: string; error: unknown };
  };

  // A text in the OCR and translation dialog, with where "Add" saves it. `save` may give how to show what it
  // saved, when it is not by loading the table again.
  type DialogText = {
    id: number;
    title: string;
    data: string[]; // as typed so far
    contents: string; // what "Add" saves
    state: "waiting" | "saving" | "added";
    save: (text: string) => Promise<(() => void) | void>;
  };

  // Configuration describing one AI provider (OpenAI, Gemini, DeepSeek, Claude).
  type AiProviderConfig = {
    id: string;
    label: string;
    // The page of the service where one gets a key.
    keysurl: string;
    apikeypref: string;
    // Older versions stored the key under a different name; read as fallback.
    legacyapikeypref?: string;
    modelpref: string;
    defaultmodel: string;
    maxtokenpref?: string;
    // The most the settings let one type there.
    maxtokenlimit?: number;
    systempref: string;
    defaultsystem: string;
    userpref: string;
    defaultuser: string;
    url: (model: string, apikey: string) => string;
    headers: (apikey: string) => Record<string, string>;
    // usercontents holds the user-role contents in order; prompt() passes
    // [userprompt, data] while correct() passes [text] only.
    payload: (params: { model: string; system: string; usercontents: string[]; maxtoken: number }) => unknown;
    format: (data: any) => string[];
    // The same for a conversation, with what else the service says of its answer.
    conversation: (params: { model: string; system: string; messages: AiMessage[]; maxtoken: number }) => unknown;
    read: (data: any) => AiReply;
    modelsurl?: (apikey: string) => string;
    modelsheaders?: (apikey: string) => Record<string, string>;
    staticmodels?: { data: { id: string }[] };
  };

  // A message of a conversation with an AI, whatever each service calls the two roles.
  type AiMessage = { role: "user" | "assistant"; content: string };

  // `model` is the one that answered, "" when not said. `stopped`: "" when the answer is whole, "length" when it was
  // cut off at the longest allowed, else the service's own word, such as "refusal".
  type AiReply = {
    text: string;
    model: string;
    tokens: { sent: number; received: number } | null;
    stopped: string;
  };

  // Why there is no list of models: a line for the settings, and more for its tooltip ("" when there is none).
  type AiModelsProblem = { text: string; details: string };

  // One AI menu entry target (cell, row, column, table, note, ...).
  type AiMenuTarget = {
    key: string;
    label: string;
    target: string;
    icon?: any;
    data?: Record<string, any>;
  };

  // A sortable column entry used by the sort dialogs.
  type SortColumn = {
    value: string;
    reversed?: boolean;
    hidden?: boolean;
    bgcolor?: string;
    textcolor?: string;
    [key: string]: any;
  };
}

type Position = "absolute" | "relative" | "fixed" | "sticky" | "static";
