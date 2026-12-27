// The settings' "AI programs (MCP)" section (parts/mcp.xhtml) (see src/Core/Extensions.ts
// and src/Core/Mcp/). The switch and the port are saved by the pane's own `.zenotes-values`
// handler; everything here is the part that has to talk to the server.
/* global window, document, Zotero */
window.ZeNotes_Mcp = {
  timer: null,
  copying: false,

  get mcp() {
    return Zotero.AppBase.Engine.Core.Extensions.Mcp;
  },

  async init() {
    this.enableTips();
    this.drawReach();
    this.drawKept();
    if (!this.mcp) {
      // The pane's files are served as they are, the engine only once built.
      document.getElementById("mcp-status").textContent =
        "This part needs the rebuilt plugin: run npm run build in Ze-Notes, then restart Zotero.";
      return;
    }
    await this.drawCollections();
    this.drawPrograms();
    await this.drawConnection();
    this.drawStatus();
    this.drawCorrections();
    // The status says when a program last asked something, so it is kept fresh while it is seen.
    const clock = window.setInterval(() => {
      if (document.getElementById("mcp-status")) {
        this.drawStatus();
        this.drawCorrections();
      } else window.clearInterval(clock);
    }, 3000);
  },

  /** Zotero's settings window shows no `title` without this element, which its main window has. */
  enableTips() {
    if (!document.getElementById("html-tooltip")) {
      const tooltip = document.createXULElement("tooltip");
      tooltip.id = "html-tooltip";
      tooltip.setAttribute("page", "true");
      document.documentElement.append(tooltip);
    }
    document.getElementById("mcp-settings").closest("groupbox").setAttribute("tooltip", "html-tooltip");
  },

  /** Greyed while it does nothing: it rests on two other switches. */
  drawReach() {
    const on = ["mcp-can-edit", "mcp-can-list"].every((id) => document.getElementById(id).checked);
    document.getElementById("mcp-can-edit-all").disabled = !on;
    document.getElementById("mcp-reach").classList.toggle("off", !on);
  },

  /** Greyed while no answer is kept, and the button while it works. */
  drawKept() {
    const on = document.getElementById("ai-keep-in-zotero").checked;
    document.getElementById("ai-attach-data").disabled = !on;
    document.getElementById("ai-copy-earlier").disabled = !on || this.copying;
    for (const row of document.querySelectorAll("#mcp-settings .mcp-kept")) row.classList.toggle("off", !on);
  },

  async copyEarlier() {
    const say = (text) => void (document.getElementById("ai-copied").textContent = text);
    this.copying = true;
    this.drawKept();
    say("Copying\u2026");
    try {
      const { made, there, failed, why } = await Zotero.AppBase.Engine.Core.Chat.copyearlier((done, total) =>
        say("Copying\u2026 " + done + " of " + total),
      );
      let text = made + (made === 1 ? " answer copied" : " answers copied");
      if (there) text += ", " + there + " there already";
      if (failed) text += ", " + failed + " not copied: " + why;
      say(/[.!?\u2026]$/.test(text) ? text : text + ".");
    } catch (e) {
      Zotero.logError(e);
      say("The answers could not be copied: " + (e.message || e));
    }
    this.copying = false;
    this.drawKept();
  },

  async drawCollections() {
    const list = document.getElementById("mcp-collections");
    list.replaceChildren();
    const allowed = this.mcp.collections();
    for (const collection of allowed) {
      const item = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = collection.label;
      const remove = document.createElement("button");
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove " + collection.label);
      remove.addEventListener("click", async () => {
        this.mcp.disallow(collection);
        await this.drawCollections();
      });
      item.append(label, remove);
      list.append(item);
    }

    const select = document.getElementById("mcp-collection-new");
    select.replaceChildren();
    const first = document.createElement("option");
    first.value = "";
    first.textContent = "Choose a collection";
    select.append(first);
    this.choices = await this.mcp.choices();
    this.choices.forEach((choice, i) => {
      const option = document.createElement("option");
      option.value = String(i);
      option.textContent = choice.label;
      select.append(option);
    });
    this.drawStatus();
  },

  async allow() {
    const value = document.getElementById("mcp-collection-new").value;
    if (value === "") return;
    this.mcp.allow(this.choices[Number(value)]);
    await this.drawCollections();
  },

  drawPrograms() {
    const select = document.getElementById("mcp-program");
    select.replaceChildren();
    for (const { id, label } of this.mcp.programs()) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = label;
      select.append(option);
    }
  },

  async drawConnection() {
    document.getElementById("mcp-address").value = this.mcp.address();
    document.getElementById("mcp-token").value = await this.mcp.token();
    // What was copied before holds the old address or token.
    this.said("");
  },

  said(text) {
    document.getElementById("mcp-copied").textContent = text;
  },

  async drawCorrections() {
    let text;
    try {
      const n = await Zotero.AppBase.Engine.Core.Extensions.Corrections.waiting();
      text = n === 0 ? "None waiting" : n + " waiting";
    } catch (e) {
      Zotero.logError(e);
      text = "Could not be read";
    }
    const line = document.getElementById("mcp-corrections");
    if (line) line.textContent = text;
  },

  review() {
    Zotero.AppBase.Engine.Core.Extensions.CorrectionsWindow.open();
  },

  /** Worded as the bridge's status is. */
  drawStatus() {
    const line = document.getElementById("mcp-status");
    const status = this.mcp.status();
    let text = "Stopped";
    let colour = "";
    if (status.state === "listening") {
      const n = this.mcp.collections().length;
      text = "Listening on 127.0.0.1:" + status.port;
      text += n === 0 ? " \u00b7 no collection allowed yet" : " \u00b7 " + n + (n === 1 ? " collection" : " collections");
      if (status.lastRequest) text += " \u00b7 last request " + status.lastRequest.toLocaleTimeString();
      colour = n === 0 ? "#8a6d1f" : "#2f5d50";
    } else if (status.state === "error") {
      text = "Error: " + status.message;
      colour = "#9c2c2c";
    }
    line.textContent = text;
    line.style.color = colour;
  },

  // The pane's own handler saves the preference without saying when; waited for, as the bridge does.
  changed() {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(async () => {
      await this.mcp.restart();
      await this.drawConnection();
      this.drawStatus();
    }, 400);
  },

  async copySetup() {
    const { text, then } = await this.mcp.setup(document.getElementById("mcp-program").value);
    Zotero.Utilities.Internal.copyTextToClipboard(text);
    this.said(then);
  },

  copyAddress() {
    Zotero.Utilities.Internal.copyTextToClipboard(this.mcp.address());
  },

  async copyToken() {
    Zotero.Utilities.Internal.copyTextToClipboard(await this.mcp.token());
  },

  async renew() {
    if (!window.confirm("Regenerate the token? Programs already connected will need the new one.")) return;
    await this.mcp.newToken();
    await this.drawConnection();
  },
};
