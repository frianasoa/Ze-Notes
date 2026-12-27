// Standalone so action submodules can trigger a reload without importing
// the Actions index (avoids import cycles).
const Reload = {
  reload(item: zty.ContextMenuData | null = null, celldata: zty.CellData = {}) {
    const main = Zotero.getMainWindow();
    // Closed, and its tables with it
    if (!main) return;
    const { Zotero_Tabs } = main;
    const browserid = "browser" + Zotero_Tabs._getTab(Zotero_Tabs.selectedID).tab.id;
    const browser = main.document.getElementById(browserid);
    if (browser) {
      (browser as any).reload();
    }
  },
};

export default Reload;
