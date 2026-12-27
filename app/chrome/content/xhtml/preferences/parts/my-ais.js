// The settings' "My AIs" section (parts/my-ais.xhtml): a line for each AI, and one form, opened under its line or under
// "Add an AI". What is saved, and where: src/Core/Ai/MyAis.ts. A line is saved as it is typed, a new one all at once.
/* global window, document, Services, Zotero, ZeNotes_Preferences */

// Loaded again in the same window, it takes the place of the one before.
window.ZeNotes_MyAis?.release();
window.ZeNotes_MyAis = {
  /** The entry of the list of models that lets one type a name. */
  TYPE: "type:",

  lines: [],
  /** The row and the cells of each line, by its ID. */
  rows: new Map(),
  /** What the form is about: `id` is "" for a new one. Null when it is closed. */
  opened: null,
  /** The fields typed and not saved. */
  unsaved: new Set(),
  /** Ends once what was typed in a line is saved, or refused. */
  saving: Promise.resolve(),
  /** The lists of models that came, by service, for the key that is saved. */
  lists: {},
  /** The window is held open until what was typed is saved, or left. */
  closing: false,

  engine() {
    return Zotero.AppBase.Engine.Core.Ai.MyAis;
  },

  at(name) {
    return document.getElementById("my-ais-" + name);
  },

  /** Not with the attribute `hidden`: Zotero's search in the settings passes over what has it. */
  show(element, shown) {
    element.classList.toggle("my-ais-off", !shown);
  },

  isshown(element) {
    return !element.classList.contains("my-ais-off");
  },

  async init() {
    if (!this.engine()) {
      // The pane's files are served as they are, the engine only once built.
      this.at("problem").textContent = "This part needs the rebuilt plugin.";
      this.show(this.at("add"), false);
      return;
    }
    this.services = this.engine().services();
    for (const { id, label } of this.services) this.at("service").appendChild(this.option(label, id));
    this.at("service").addEventListener("change", () => this.choose(this.at("service").value));
    // Before the others, which read what it leaves.
    this.at("maxtoken").addEventListener("input", (event) => {
      if (event.target.value) ZeNotes_Preferences.validatenumber(event, 1, this.serviceof().maxtokenlimit);
    });
    const inputs = ["name", "url", "apikey", "model", "typed", "maxtoken", "options", "format"];
    for (const name of [...inputs, "systemmessage", "userprompt"]) {
      const field = name === "typed" ? "model" : name;
      this.at(name).addEventListener("input", () => this.unsaved.add(field));
      this.at(name).addEventListener("change", () => {
        this.saving = Promise.all([this.saving, this.changed(field)]);
      });
    }
    this.watchclosing();
    await this.refresh();
    this.initsearch();
  },

  option(label, value, title) {
    const option = document.createElement("option");
    option.textContent = label;
    option.value = value;
    if (title) option.title = title;
    return option;
  },

  serviceof(id = this.opened.service) {
    return this.services.find((service) => service.id === id) || { id, label: id, fields: [], maxtokenlimit: 0 };
  },

  line(id) {
    return this.lines.find((line) => line.id === id);
  },

  // The table

  /** Reads what is saved again. Never fails: what cannot be read is said. */
  async refresh() {
    const asked = {};
    this.asked = asked;
    let found = { lines: [], complete: false };
    try {
      found = await this.engine().list();
    } catch (e) {
      Zotero.log("ZeNotes AI settings: the list could not be made.");
    }
    // Asked again meanwhile: that answer counts.
    if (this.asked !== asked) return;
    // Those that cannot be read for a moment are not gone.
    this.lines = found.complete ? found.lines : [...found.lines, ...this.lines.filter((line) => line.saved)];
    this.at("problem").textContent = found.complete
      ? ""
      : "The saved AIs could not be read. Close the settings and open them again.";
    if (this.opened && this.opened.id && !this.line(this.opened.id)) this.close();
    this.draw();
    this.show(this.at("table"), this.lines.length > 0);
    this.show(this.at("none"), found.complete && !this.lines.length);
  },

  /** Each row stays the same element: the one with the form under it keeps what is being typed. */
  draw() {
    for (const [id, { row }] of [...this.rows]) {
      if (this.line(id)) continue;
      row.remove();
      this.rows.delete(id);
    }
    const body = this.at("lines");
    let last = null;
    for (const line of this.lines) {
      if (!this.rows.has(line.id)) this.rows.set(line.id, this.newrow(line.id));
      this.fill(line);
      const { row } = this.rows.get(line.id);
      const next = last ? last.nextSibling : body.firstChild;
      if (row !== next) body.insertBefore(row, next);
      last = this.opened && this.opened.id === line.id ? row.nextSibling : row;
    }
  },

  newrow(id) {
    const row = document.createElement("tr");
    const cell = (classes) => {
      const td = document.createElement("td");
      if (classes) td.className = classes;
      row.appendChild(td);
      return td;
    };
    const button = (text, act) => {
      const element = document.createElement("button");
      element.textContent = text;
      element.addEventListener("click", act);
      cell("my-ais-tight").appendChild(element);
      return element;
    };
    const cells = { row, name: cell(), service: cell(), model: cell(), state: cell("my-ais-tight my-ais-state") };

    cells.box = document.createElement("input");
    cells.box.type = "checkbox";
    cells.box.addEventListener("change", () => this.setuse(id));
    cell("my-ais-tight").appendChild(cells.box);

    cells.edit = button("Edit", () => this.toggle(id));
    cells.edit.setAttribute("aria-expanded", "false");
    cells.edit.setAttribute("aria-controls", "my-ais-form");
    cells.remove = button("Delete", () => this.remove(id));
    return cells;
  },

  fill(line) {
    const { name, service, model, state, box, edit, remove } = this.rows.get(line.id);
    name.textContent = line.name;
    service.textContent = line.servicelabel;
    model.textContent = line.model.replace(/^models\//, "");
    state.textContent = line.state + (line.damaged ? " ⓘ" : "");
    state.title = line.damaged
      ? "What was saved is damaged, so it is not in the menus. Add one under the same name to replace it, or delete it."
      : "";
    box.checked = line.use;
    box.disabled = !line.saved;
    box.setAttribute("aria-label", "Use " + line.name);
    edit.setAttribute("aria-label", "Edit " + line.name);
    remove.setAttribute("aria-label", "Delete " + line.name);
    this.show(box, !line.damaged);
    this.show(edit, !line.damaged);
  },

  async setuse(id) {
    const { box } = this.rows.get(id);
    const checked = box.checked;
    try {
      await this.engine().setuse(id, checked);
    } catch (e) {
      box.checked = !checked;
      alert('"Use" could not be changed for "' + this.line(id).name + '". Try again.');
      return;
    }
    await this.updated();
  },

  /** After any change: the lines, the choice of the AI that corrects the OCR, and how the keys are saved. */
  async updated() {
    await this.refresh();
    try {
      await ZeNotes_Preferences.inittesseractcorrectionaimodel();
    } catch (e) {
      Zotero.log("ZeNotes AI settings: the AIs that can correct the OCR could not be listed.");
    }
    window.ZeNotes_Keys?.refresh();
  },

  /** The names of the lines that use the key of this service, but the one with this ID. */
  sharing(service, id) {
    if (service === "custom") return [];
    return this.lines.filter((line) => line.service === service && line.id !== id).map((line) => '"' + line.name + '"');
  },

  async remove(id) {
    const { name, service, servicelabel, saved, damaged } = this.line(id);
    const shared = service !== "custom" && !damaged;
    let question = 'Delete "' + name + '"? Its API key and prompts are deleted too.';
    if (shared && saved) {
      question = 'Delete "' + name + '"? Its model and prompts are deleted too. The key of ' + servicelabel + " stays.";
    } else if (!saved) {
      question = 'Delete "' + name + '"? Its API key and all its settings are deleted too.';
      const others = this.sharing(service, id).join(", ");
      if (others) question += "\n\nThis key is also that of " + others + ", which will not work without it.";
    }
    if (this.engine().correctsocr(id)) {
      question += "\n\nIt corrects the text of the OCR, which will no longer be corrected.";
    }
    if (!window.confirm(question)) return;
    try {
      await this.engine().remove(id);
    } catch (e) {
      // Not the error itself: it can quote what is saved.
      alert('"' + name + '" could not be deleted. Try again.');
      return;
    }
    delete this.lists[service];
    await this.updated();
    this.at("add").focus();
  },

  // The form

  /** Opens the form of a line, or of a new one (""). Closes it when it is open there. */
  async toggle(id) {
    if (this.opened && this.opened.id === id) return this.leave();
    if (!(await this.canleave())) return;
    if (id && !this.line(id)) return;
    this.open(id, id ? this.line(id).service : this.services[0].id);
    if (!id) this.at("service").focus();
  },

  /** What was typed and is not saved is not dropped without asking. */
  async canleave() {
    // One that failed left what was typed as not saved.
    await this.saving.catch(() => {});
    if (!this.istyped()) return true;
    const name = this.opened.id ? '"' + this.line(this.opened.id).name + '"' : "the new AI";
    return window.confirm("What you typed for " + name + " is not saved. Leave it?");
  },

  istyped() {
    if (!this.opened) return false;
    const { shown, drafts } = this.opened;
    // One typed, then put back as it was, has nothing to lose.
    const differs = (field) => this.value(field) !== ((shown && shown.values[field]) || "");
    return [...this.unsaved].some(differs) || Object.values(drafts).some((draft) => draft.typed);
  },

  async leave() {
    if (!(await this.canleave()) || !this.opened) return;
    const { id } = this.opened;
    this.close();
    (id ? this.rows.get(id).edit : this.at("add")).focus();
  },

  close() {
    this.opened = null;
    this.unsaved.clear();
    const form = this.at("form");
    this.show(form, false);
    this.at("new").appendChild(form);
    const place = this.at("opened");
    if (place) place.remove();
    // No key stays in the page, and Zotero's search finds every label again.
    for (const input of form.querySelectorAll("input, textarea")) input.value = "";
    this.at("model").textContent = "";
    for (const row of form.querySelectorAll("tr[data-field]")) this.show(row, true);
    for (const { edit } of this.rows.values()) edit.setAttribute("aria-expanded", "false");
    this.at("add").setAttribute("aria-expanded", "false");
  },

  open(id, service) {
    this.close();
    const form = this.at("form");
    if (id) {
      const { row, edit } = this.rows.get(id);
      const place = document.createElement("tr");
      const cell = document.createElement("td");
      place.id = "my-ais-opened";
      cell.setAttribute("colspan", "7");
      cell.appendChild(form);
      place.appendChild(cell);
      row.parentNode.insertBefore(place, row.nextSibling);
      edit.setAttribute("aria-expanded", "true");
    } else {
      this.at("add").setAttribute("aria-expanded", "true");
    }
    form.setAttribute("aria-label", id ? "Edit " + this.line(id).name : "Add an AI");
    this.show(form, true);
    this.show(this.at("save"), !id);
    this.at("close").textContent = id ? "Close" : "Cancel";
    this.opened = { id, drafts: {} };
    return this.prepare(service);
  },

  /** Another service for the new one. The key and the model typed for the first come back with it. */
  choose(service) {
    const { drafts, service: before } = this.opened;
    const typed = ["apikey", "model"].filter((field) => this.unsaved.delete(field));
    drafts[before] = { typed: typed.length > 0 };
    for (const field of typed) drafts[before][field] = this.value(field);
    return this.prepare(service);
  },

  /** Shows the fields of a service, then what is saved in them. */
  async prepare(service) {
    const { opened } = this;
    const { id } = opened;
    const { label, fields } = this.serviceof(service);
    const custom = service === "custom";
    const draft = opened.drafts[service] || {};
    delete opened.drafts[service];
    // The first of a service is the service's own line, which has its name.
    opened.first = !id && !custom && !this.engine().issetup(service);
    opened.service = service;
    opened.shown = null;
    const wanted = (opened.wanted = {});

    const asked = [...fields, ...(id ? [] : ["service"]), ...(id || opened.first ? [] : ["name"])];
    for (const row of this.at("form").querySelectorAll("tr[data-field]")) {
      this.show(row, asked.includes(row.dataset.field));
    }
    this.at("service").value = service;
    this.at("apikey-label").title = custom
      ? "The key of this AI alone."
      : "One key for " + label + ": all your AIs of this service use it, and a change is for all of them.\n\n" +
        "A subscription, such as ChatGPT Plus or Claude Pro, is not a key: " + label + " bills what is asked with a key apart.";
    const { keysurl } = this.serviceof(service);
    this.show(this.at("getkey"), Boolean(keysurl));
    this.at("getkey").title = keysurl ? "Opens " + keysurl.split("/")[2] + " in your browser. Sign in there, make a key, and paste it here." : "";
    this.at("apikey").value = draft.apikey || "";
    this.show(this.at("model"), !custom);
    this.show(this.at("typed"), custom);
    this.at("typed").value = "";
    this.at("model").textContent = "";
    for (const field of ["apikey", "model"]) if (draft[field]) this.unsaved.add(field);
    this.showmodels(draft.model || "", null, custom ? null : { text: "Loading ...", details: "" });

    let shown;
    try {
      shown = await (id ? this.engine().read(id) : this.engine().start(service));
    } catch (e) {
      if (opened.wanted !== wanted || this.opened !== opened) return;
      // Not the error itself: it can quote what is saved.
      alert("What is saved could not be read. Try again.");
      this.close();
      return;
    }
    if (opened.wanted !== wanted || this.opened !== opened) return;
    opened.shown = shown;
    for (const field of fields) {
      const input = this.at(field === "model" ? "typed" : field);
      input.placeholder = (field !== "model" && shown.empty[field]) || "";
      // What was typed meanwhile, or for another service, stays.
      if (!this.unsaved.has(field) && (field !== "model" || custom)) input.value = shown.values[field] || "";
    }
    if (shown.unreadable) this.at("apikey").placeholder = "Saved, but cannot be read here";
    if (!custom) await this.loadmodels(draft.model || shown.values.model || shown.empty.model || "");
  },

  /** Opens the page where the service gives its keys. */
  getkey() {
    if (this.opened) Zotero.launchURL(this.serviceof().keysurl);
  },

  /** What a field holds; the model is chosen in the list, or typed. */
  value(field) {
    if (field !== "model") return this.at(field).value;
    const select = this.at("model");
    return this.isshown(select) && select.value !== this.TYPE ? select.value : this.at("typed").value.trim();
  },

  /** A field was changed. In a line it is saved at once; one that cannot be stays in the form, as not saved. */
  async changed(field) {
    const { opened } = this;
    if (!opened) return;
    if (field === "model" && opened.service !== "custom") {
      const typing = this.at("model").value === this.TYPE;
      this.show(this.at("typed"), typing);
      if (typing && !this.value(field)) {
        this.unsaved.delete(field);
        this.at("typed").focus();
        return;
      }
    }
    if (!opened.id) {
      if (field === "apikey") void this.loadmodels(this.value("model"));
      return;
    }

    const { name } = this.line(opened.id);
    const value = this.value(field);
    const before = opened.shown ? opened.shown.values[field] || "" : null;
    if (value === before) {
      this.unsaved.delete(field);
      return;
    }
    if (field === "apikey" && !this.agreed(before, value)) {
      this.at(field).value = before;
      this.unsaved.delete(field);
      return;
    }
    try {
      await this.engine().change(opened.id, field, value);
    } catch (e) {
      alert('"' + name + '" could not be changed. Try again.');
      return;
    }
    if (field === "apikey") delete this.lists[opened.service];
    if (this.opened === opened && this.value(field) === value) this.unsaved.delete(field);
    if (opened.shown) opened.shown.values[field] = value;
    const typed = field === "model" && this.isshown(this.at("typed"));
    ZeNotes_Preferences.validated(this.at(typed ? "typed" : field));
    await this.updated();
    if (this.opened !== opened) return;
    // The lists are not waited for: a slow service must not keep another line from being opened.
    if (field === "apikey") void this.loadmodels(this.value("model"));
    if (typed && opened.service !== "custom" && this.value(field) === value) {
      // As its service takes it: Gemini's names have "models/" before them.
      const { model } = this.line(opened.id);
      if (opened.shown) opened.shown.values.model = model;
      this.show(this.at("typed"), false);
      this.at("model").textContent = "";
      void this.loadmodels(model);
    }
  },

  /** A key is not replaced for the other AIs of its service without asking. */
  agreed(before, value) {
    const { id, service } = this.opened;
    const others = this.sharing(service, id).join(", ");
    if (!before || value === before || !others) return true;
    const what = value.trim() ? "It is replaced" : "It is removed";
    return window.confirm(this.serviceof(service).label + " has one key. " + what + " for " + others + " too. Continue?");
  },

  /** Says what is missing, and goes to its field. */
  missing(field, what) {
    alert(what + " is needed: nothing was saved.");
    this.at(field).focus();
  },

  /** Saves the new one. Until it is, the form stays open. */
  add() {
    this.saving = Promise.all([this.saving, this.addnew()]);
    return this.saving;
  },

  async addnew() {
    const { opened } = this;
    if (!opened || opened.id || opened.adding) return;
    const { service, first } = opened;
    const custom = service === "custom";
    const name = first ? "" : this.at("name").value.trim();
    const values = {};
    for (const field of this.serviceof(service).fields) values[field] = this.value(field);
    if (!first && !name) return this.missing("name", "A name");
    if (first && !values.apikey.trim()) return this.missing("apikey", "A key");
    if (!custom && !values.model) return this.missing("model", "A model");
    // The one shown when none was chosen can be another in a later version.
    if (first && !this.unsaved.has("model")) delete values.model;

    opened.adding = true;
    let id;
    try {
      id = await this.save(service, name, values);
    } finally {
      opened.adding = false;
    }
    if (!id) return;
    if (values.apikey) delete this.lists[service];
    if (this.opened === opened) this.close();
    await this.updated();
    if (!this.opened && this.rows.has(id)) this.rows.get(id).edit.focus();
  },

  /** The ID of the new one; none when it was not saved, which is told, or was the person's choice. */
  async save(service, name, values) {
    let used = "";
    try {
      if (name) used = await this.engine().usedname(name);
    } catch (e) {
      alert("The saved AIs could not be read, so nothing was saved. Try again.");
      return "";
    }
    if (used) {
      const line = this.line("custom:custom-ai-settings/" + used);
      const lost = line && line.service && line.service !== "custom" ? "model" : "API key";
      const question = '"' + name + '" already exists. Replace it? Its ' + lost + " and prompts are replaced too.";
      if (!window.confirm(question)) return "";
    }
    const { shown } = this.opened;
    const before = shown ? shown.values.apikey : "";
    if (service !== "custom" && values.apikey.trim() && !this.agreed(before, values.apikey)) return "";
    try {
      return await this.engine().add(service, used || name, values);
    } catch (e) {
      alert('"' + (name || this.serviceof(service).label) + '" could not be saved. Try again.');
      return "";
    }
  },

  // The list of models

  /** Asks the service for its models, with the key in the form. Without a list, the reason is said under it. */
  async loadmodels(chosen) {
    const { opened } = this;
    const { service, shown } = opened;
    const loading = (opened.loading = {});
    const apikey = this.at("apikey").value;
    if (this.lists[service] && !this.unsaved.has("apikey")) {
      this.showlist(chosen, this.lists[service], null);
      return;
    }
    this.showmodels(chosen, null, { text: "Loading ...", details: "" });

    let list = [];
    let problem = null;
    if (!apikey && shown && shown.unreadable) {
      problem = { text: "Without its key, the service gives no list.", details: "" };
    } else {
      try {
        const models = await this.engine().models(service, apikey);
        problem = models.problem;
        if (!problem) list = this.entries[service](models);
        if (!problem && !list.length) problem = { text: "There is no model to choose with this key.", details: "" };
      } catch (e) {
        problem = { text: "The list of models could not be read.", details: "" };
      }
    }
    // Closed, or asked again meanwhile, with another key or service: that answer counts.
    if (this.opened !== opened || opened.loading !== loading || opened.service !== service) return;
    if (!problem && !this.unsaved.has("apikey")) this.lists[service] = list;
    // One can have been chosen meanwhile.
    this.showlist(this.value("model") || chosen, problem ? null : list, problem);
  },

  /** Draws what came. A model proposed for a new AI, which the service no longer has, would only fail once asked. */
  showlist(chosen, list, problem) {
    const proposed = !this.opened.id && !this.unsaved.has("model");
    const gone = proposed && list && !list.some((model) => model.value === chosen);
    this.showmodels(gone ? "" : chosen, list, problem);
  },

  /** Draws the list, `chosen` in it. Drawing it saves nothing. */
  showmodels(chosen, list, problem) {
    const select = this.at("model");
    const typing = select.value === this.TYPE;
    select.textContent = "";
    // One that the service does not list, or no longer, stays chosen, and is said to be so.
    const absent = chosen && !(list || []).some((model) => model.value === chosen);
    const kept = absent ? [{ label: list ? chosen + " (not in the list)" : chosen, value: chosen }] : [];
    const type = { label: "Type a name ...", value: this.TYPE };
    const none = list && !chosen && !typing ? [{ label: "Choose a model", value: "" }] : [];
    for (const { label, value, title } of [...none, ...(list || []), ...(typing ? [] : kept), type]) {
      select.appendChild(this.option(label.replace(/^models\//, ""), value, title));
    }
    select.value = typing ? this.TYPE : chosen;

    const state = this.at("model-state");
    const details = problem ? problem.details : "";
    state.textContent = problem ? problem.text + (details ? " ⓘ" : "") : "";
    state.title = details;
  },

  /** What can be chosen in the answer of each service. */
  entries: {
    openai: (models) =>
      models.data
        .filter((e) => e.id.toLowerCase().includes("gpt"))
        .filter((e) => !e.id.toLowerCase().includes("audio"))
        .sort((a, b) => (b.created || 0) - (a.created || 0))
        .map((e) => ({ label: e.id, value: e.id })),
    deepseek: (models) => models.data.map((e) => ({ label: e.id, value: e.id })),
    claude: (models) => models.data.map((e) => ({ label: e.id, value: e.id })),
    gemini: (models) =>
      models.models
        .filter((e) => e.supportedGenerationMethods.includes("generateContent"))
        .filter((e) => !e.description || !e.description.includes("deprecated"))
        .filter((e) => !e.description || !e.description.toLowerCase().includes("image"))
        .map((e) => ({ label: e.displayName || e.name, value: e.name, title: e.description })),
  },

  // The settings' window

  /** Its own button sends "close"; a shortcut, or `window.close()`, sends "DOMWindowClose". Each can be refused. */
  watchclosing() {
    this.release();
    const kinds = ["close", "DOMWindowClose"];
    const hold = (event) => this.hold(event);
    for (const kind of kinds) window.addEventListener(kind, hold);
    this.release = () => {
      for (const kind of kinds) window.removeEventListener(kind, hold);
    };
  },

  /** Takes the listeners off the window. Set by `watchclosing`. */
  release() {},

  /** Keeps the window open while something typed is not saved, and asks. */
  hold(event) {
    if (!this.at("form")) return this.release();
    // When Zotero quits, its windows close whatever is answered.
    if (Services.startup.shuttingDown) return;
    if (!this.closing && !this.istyped()) return;
    event.preventDefault();
    if (!this.closing) void this.leavewindow();
  },

  async leavewindow() {
    this.closing = true;
    try {
      // As when one goes elsewhere: a field of a line is saved once it is left.
      const field = document.activeElement;
      const typing = field && this.at("form").contains(field);
      if (typing) field.blur();
      const leave = await this.canleave();
      if (window.closed) return;
      if (!leave) {
        if (typing) field.focus();
        return;
      }
      if (this.opened) this.close();
    } finally {
      this.closing = false;
    }
    window.close();
  },

  // Zotero's search in the settings

  initsearch() {
    const search = document.getElementById("prefs-search");
    if (!search) return;
    const follow = () => this.find(search.value.trim().toLowerCase());
    search.addEventListener("command", follow);
    follow();
  },

  /** It finds the labels of the closed form, but leaves it closed: it is open while they are searched. */
  find(words) {
    if (this.opened && !this.opened.found) return;
    const place = words ? this.placeof(words) : null;
    if (this.opened) {
      if (place && place.id === this.opened.id && place.service === this.opened.service) return;
      // Something was typed there since.
      if (this.istyped()) return;
      this.close();
    }
    if (!place) return;
    this.open(place.id, place.service);
    this.opened.found = true;
  },

  /** The first line whose form has these words, or a new one of their service; null when the table shows them. */
  placeof(words) {
    const has = (text) => text.toLowerCase().includes(words);
    const cells = [...this.rows.values()].flatMap(({ name, service, model, state }) => [name, service, model, state]);
    if (cells.some((cell) => has(cell.textContent))) return null;
    const labels = [...this.at("form").querySelectorAll("tr[data-field]")].filter((row) =>
      has(row.querySelector("label").textContent),
    );
    const fields = labels.map((row) => row.dataset.field);
    const fits = (service) => this.serviceof(service).fields.some((field) => fields.includes(field));
    const line = this.lines.find((one) => !one.damaged && fits(one.service));
    if (line) return line;
    const service = this.services.find(({ id, label }) => has(label) || fits(id));
    return service ? { id: "", service: service.id } : null;
  },
};
