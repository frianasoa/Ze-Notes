// The settings' "Namespaces" section (parts/namespaces.xhtml) (see src/Core/Namespaces/).
// The switch and the header's shape are saved by the pane's own `.zenotes-values` handler; the list
// of prefixes found in the tags is drawn, ticked and renamed here.
/* global window, document, Zotero */
const NAMESPACE_COLUMNS_SHOWN = 30;
window.ZeNotes_Namespaces = {
  async init() {
    document.getElementById("namespaces-settings").closest("groupbox").setAttribute("tooltip", "html-tooltip");
    await this.draw();
  },

  el(name, properties = {}, children = []) {
    const e = Object.assign(document.createElement(name), properties);
    e.append(...children);
    return e;
  },

  /** Three columns under a header: what the tooltip lists. */
  icon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [name, value] of [["viewBox", "0 0 16 16"], ["width", "14"], ["height", "14"], ["aria-hidden", "true"]]) {
      svg.setAttribute(name, value);
    }
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M1.5 2.5h13v11h-13zM1.5 5.5h13M5.8 5.5v8M10.2 5.5v8");
    path.setAttribute("style", "fill: none; stroke: currentColor; stroke-width: 1.2");
    svg.append(path);
    return svg;
  },

  /** A namespace's columns, one a line, for its icon. */
  columnsOf(columns) {
    if (!columns.length) return "No tag has it now.";
    const rest = columns.length - NAMESPACE_COLUMNS_SHOWN;
    return [...columns.slice(0, NAMESPACE_COLUMNS_SHOWN), ...(rest > 0 ? [`… and ${rest} more`] : [])].join("\n");
  },

  /** Tags that differ by a space only: two columns with the same title, which looks like a fault. */
  twice(lists) {
    const lines = lists.map((tags) => tags.map((tag) => `“${tag}”`).join(" and "));
    const title = `${lines.join("\n")}\nThe space makes them two columns with the same title. To have one, rename one of the tags in Zotero, in the list at the bottom left.`;
    return this.el("span", { className: "ns-info ns-twice", title, textContent: "⚠ same column twice ⓘ" });
  },

  async draw() {
    const { Namespaces } = Zotero.AppBase.Engine.Core.Extensions;
    const { el } = this;
    const list = document.getElementById("namespaces-list");
    const found = await Namespaces.found();
    if (!found.length) {
      list.textContent = "No tag with a colon yet.";
      return;
    }
    list.replaceChildren(
      ...found.map(({ name, columns, twice, ticked }) => {
        const box = el("input", { type: "checkbox", checked: ticked });
        const info = el("span", { className: "ns-info ns-columns", title: this.columnsOf(columns) }, [this.icon()]);
        const edit = el("button", { textContent: "✎", title: "Rename", className: "ns-rename", hidden: !ticked });
        const item = el("li", {}, [el("label", {}, [box, el("span", { textContent: name })]), info, edit]);
        if (twice.length) item.append(this.twice(twice));
        box.addEventListener("change", () => {
          Namespaces.tick(name, box.checked);
          edit.hidden = !box.checked;
        });
        edit.addEventListener("click", () => this.rename(item, name));
        return item;
      }),
    );
  },

  /** What a renaming would do, in a line. */
  says({ problem, highlights, notes, others, readOnly, merges }, to) {
    if (problem) return problem;
    const some = (n, one) => (n ? [`${n} ${one}${n > 1 ? "s" : ""}`] : []);
    const all = [...some(highlights, "highlight"), ...some(notes, "note"), ...some(others, "other item")];
    return [
      `changes ${all.join(", ") || "no item"}.`,
      merges && `“${to}” exists: the two become one.`,
      readOnly && `${readOnly} in read-only libraries keep the old name.`,
    ]
      .filter(Boolean)
      .join(" ");
  },

  /** Turns a line of the list into a field for the new name, with what it would change said below. */
  rename(item, name) {
    const { Namespaces } = Zotero.AppBase.Engine.Core.Extensions;
    const { el } = this;
    const field = el("input", { type: "text", value: name });
    const go = el("button", { textContent: "Rename", disabled: true });
    const cancel = el("button", { textContent: "Cancel" });
    const line = el("div", { className: "ns-says" });
    let asked = 0;
    const look = async () => {
      const mine = ++asked;
      const to = field.value.trim();
      go.disabled = true;
      const extent = await Namespaces.extent(name, to);
      // An answer for a name typed since is not shown.
      if (mine !== asked) return;
      line.textContent = to === name ? "" : `“${name}”: ${this.says(extent, to)}`;
      go.disabled = Boolean(extent.problem);
    };
    field.addEventListener("input", look);
    field.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") cancel.click();
      else if (!go.disabled) go.click();
    });
    cancel.addEventListener("click", () => this.draw());
    go.addEventListener("click", async () => {
      const parts = [field, go, cancel];
      for (const e of parts) e.disabled = true;
      try {
        await Namespaces.rename(name, field.value.trim());
        await this.draw();
      } catch (error) {
        Zotero.logError(error);
        line.textContent = `Not finished: ${error.message}. Renaming it again does the rest.`;
        for (const e of parts) e.disabled = false;
      }
    });
    item.replaceChildren(el("div", { className: "ns-edit" }, [field, go, cancel]), line);
    field.focus();
    field.select();
  },
};
