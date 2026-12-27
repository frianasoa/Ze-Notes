// The reading pass's window (see src/Core/Extensions.ts and src/Core/Reading/).
//
// It holds no logic of its own: the controller from `src/Core/Reading/index.ts` reads the PDF,
// asks the AI, checks the quotes, keeps every pass, and saves, edits and deletes highlights. This
// draws the form, the passes, one pass's proposals and the results. Every piece of text from the
// AI or the PDF goes in through `textContent`, never as markup.
/* global window, document */
(function () {
  "use strict";
  // In a tab of the Reading pass window, the frame element hands over the controller and a way
  // to close the tab; in a window of its own, `window.arguments` does.
  const frame = window.frameElement;
  const io =
    (frame && frame.zeIO) ||
    (window.arguments && window.arguments[0] && window.arguments[0].wrappedJSObject);
  const host = frame && frame.zeHost;
  if (host) document.body.classList.add("framed");
  const $ = (id) => document.getElementById(id);
  if (!io) {
    $("status").textContent = "This window has to be opened from a PDF in Zotero's reader.";
    return;
  }

  /** The pass on screen, and its proposals as rows. */
  let pass = null;
  let rows = [];
  let running = false;

  $("paper").textContent = io.title;
  const columns = window.ZeReading.mountColumns(io, {
    input: $("columns"),
    box: $("namespace-box"),
    choices: $("namespace"),
  });
  columns.set(io.defaults.columns.split(",").map((c) => c.trim()).filter(Boolean));
  $("instruction").value = io.defaults.instruction;
  $("language").value = io.defaults.language;
  $("paraphrase").checked = io.defaults.paraphrase;
  $("translation").checked = io.defaults.translation;
  $("close").addEventListener("click", () => (host ? host.close() : window.close()));
  const commentInputs = { language: $("language"), paraphrase: $("paraphrase"), translation: $("translation") };
  // Thinking, for Claude only: hidden until Claude is the AI chosen.
  const claude = window.ZeReading.mountClaude(
    { box: $("claude-box"), thinking: $("thinking") },
    io.defaults,
  );
  window.ZeReading.mountHints();
  const { when } = window.ZeReading;

  function el(tag, props, children) {
    const node = document.createElement(tag);
    Object.assign(node, props || {});
    for (const child of children || []) node.append(child);
    return node;
  }

  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const reason = (e) => (e && e.message ? e.message : String(e));

  /**
   * A row of radio buttons: `choices` as `{ value, label, detail? }`, `current` checked. Returned
   * with what a <select> was used for, and a way to switch the whole row on and off.
   */
  function radios(name, choices, current) {
    const box = el("div", { className: "choices" });
    box.setAttribute("role", "radiogroup");
    const inputs = choices.map((choice) => {
      const input = el("input", { type: "radio", name, value: choice.value, checked: choice.value === current });
      const parts = [input, el("span", { textContent: choice.label })];
      if (choice.detail) parts.push(el("span", { className: "detail", textContent: `(${choice.detail})` }));
      box.append(el("label", {}, parts));
      return input;
    });
    if (!inputs.some((i) => i.checked) && inputs[0]) inputs[0].checked = true;
    return {
      box,
      value: () => (inputs.find((i) => i.checked) || { value: "" }).value,
      onChange: (fn) => inputs.forEach((i) => i.addEventListener("change", fn)),
      setDisabled: (off) => inputs.forEach((i) => (i.disabled = off)),
      setValue: (v) => inputs.forEach((i) => (i.checked = i.value === v)),
    };
  }

  // --- Which AI ---------------------------------------------------------------------------------

  let provider = null;
  /** The AIs offered, as the controller gave them, to put a saved set's AI back. */
  let usableAis = [];
  const aiChosen = window.ZeReading.mountAiChosen(io, $("ai-gone"));
  /** Shows the AI chosen; when it is not offered none is selected, and Read waits for a choice. */
  function showAi() {
    const missing = aiChosen.missing(usableAis);
    if (provider) provider.setValue(missing ? "" : aiChosen.id());
    $("run").disabled = running || !provider || missing;
    claude.show(isClaude());
    updateSettingsLine();
  }
  function loadProviders() {
    if (running) return Promise.resolve();
    return io
      .providers()
      .then(({ usable, notUsable }) => {
        usableAis = usable;
        const none = usable.length === 0;
        $("no-provider").hidden = !none;
        $("provider-box").hidden = none;
        provider = none
          ? null
          : radios(
              "provider",
              usable.map((p) => ({ value: p.id, label: p.label, detail: p.detail })),
              aiChosen.id(),
            );
        $("provider").replaceChildren(...(provider ? [provider.box] : []));
        // Never chosen before: the first of the list.
        if (provider && !aiChosen.id()) aiChosen.set(provider.value());
        showAi();
        $("not-usable").hidden = none || notUsable.length === 0;
        $("not-usable-list").textContent = `Not set up: ${notUsable.map((n) => n.label).join(", ")} `;
        $("not-usable-list").title = notUsable.map((n) => `${n.label}: ${n.why}`).join("\n");
        restoreLastUsed();
      })
      .catch((e) => {
        // Said, never left blank: an empty AI section with nothing to press is no answer.
        $("no-provider").hidden = false;
        $("provider-box").hidden = true;
        provider = null;
        $("run").disabled = true;
        $("status").textContent = `The list of AIs could not be read: ${reason(e)}`;
      });
  }
  loadProviders();
  $("settings-big").addEventListener("click", () => io.openSettings());
  $("settings-small").addEventListener("click", () => io.openSettings());
  $("recheck").addEventListener("click", () => loadProviders());
  // Coming back from the settings window: look again, so a key just added is offered at once.
  window.addEventListener("focus", () => loadProviders());

  // --- Saved settings, for any PDF ----------------------------------------------------------------

  const say = (text) => {
    $("status").textContent = text;
  };
  /** Whether the AI chosen is Claude, for which alone thinking is offered. */
  function isClaude() {
    const ai = usableAis.find((u) => provider && u.id === provider.value());
    return Boolean(ai && ai.claude);
  }
  const form = {
    get() {
      const ai = usableAis.find((u) => provider && u.id === provider.value());
      return {
        aiId: ai ? ai.id : "",
        ai: ai ? `${ai.label} (${ai.detail})` : "",
        columns: columns.get(),
        instruction: $("instruction").value.trim(),
        comment: window.ZeReading.commentOf(commentInputs),
        ...(isClaude() ? { thinking: claude.thinking() } : {}),
      };
    },
    set(settings) {
      const note = window.ZeReading.applySettings(settings, {
        columns,
        instructionInput: $("instruction"),
        comment: commentInputs,
        aiChosen,
        usable: usableAis,
        claude,
      });
      showAi();
      return note;
    },
  };
  const presets = window.ZeReading.mountPresets(io, {
    list: $("presets"),
    saveButton: $("save-preset"),
    form,
    say,
  });
  // The settings used before, here and anywhere; the window opens with the newest used here.
  const history = window.ZeReading.mountHistory(io, {
    here: $("history-here"),
    anywhere: $("history-anywhere"),
    anywhereBox: $("history-anywhere-box"),
    showAnywhere: $("show-anywhere"),
    form,
    pin: presets.saveAs,
    say,
  });
  history.reload();
  /** Puts the settings last used here into the form, once, when the AIs are known. */
  let restored = false;
  function restoreLastUsed() {
    if (restored || !provider) return;
    restored = true;
    history.reload().then((h) => {
      if (h && h.here[0] && !running) form.set(h.here[0]);
    });
  }

  /** The closed fold's one line: which AI, which columns, what a comment holds. */
  function updateSettingsLine() {
    const f = form.get();
    $("settings-summary").textContent = window.ZeReading.settingsLine({
      aiLabel: f.ai || ($("ai-gone").hidden ? "" : "no AI chosen"),
      columns: f.columns.join(", "),
      comment: f.comment,
      extras: window.ZeReading.claudeExtras(isClaude(), claude, 0),
    });
  }
  columns.onChange(updateSettingsLine);
  for (const id of ["instruction", "language", "paraphrase", "translation"]) {
    $(id).addEventListener("input", updateSettingsLine);
    $(id).addEventListener("change", updateSettingsLine);
  }
  $("provider").addEventListener("change", () => {
    aiChosen.set(provider.value());
    showAi();
  });
  claude.onChange(updateSettingsLine);

  // How the window opens: in front of Zotero by default, so it stays in sight while "Go to" moves
  // the PDF. Modal was dropped: with Zotero blocked, "Go to" waited for the window to close.
  const windowMode = radios(
    "window-mode",
    [
      { value: "front", label: "In front of Zotero" },
      { value: "normal", label: "Separate window" },
    ],
    io.windowMode,
  );
  $("window-mode").replaceChildren(windowMode.box);
  windowMode.onChange(() => io.setWindowMode(windowMode.value()));

  // The folds as they were last left; the settings' own first-time rule only when none was kept.
  const settingsKept = io.layout ? io.layout.get("pdf.settings") : null;
  window.ZeReading.rememberFolds(io, [
    [$("settings-acc"), "pdf.settings"],
    [$("passes-acc"), "pdf.passes"],
    [$("review-acc"), "pdf.review"],
  ]);

  // --- The passes on this PDF -------------------------------------------------------------------

  let passChoice = null;
  /** Lists the passes, newest first, and opens `openID` (else the one open, else the newest). */
  let firstLoad = true;
  async function loadPasses(openID) {
    const list = await io.passes();
    $("passes-box").hidden = list.length === 0;
    $("passes-count").textContent = list.length ? `(${list.length})` : "";
    // Never set before: the settings fold is open while there is nothing to review, folded once
    // there is. After that, it stays as the person left it.
    if (firstLoad && settingsKept === null) $("settings-acc").open = list.length === 0;
    // With nothing to review, the settings are what there is to see, whatever was kept.
    if (firstLoad && list.length === 0) $("settings-acc").open = true;
    firstLoad = false;
    if (list.length === 0) {
      pass = null;
      rows = [];
      $("review").hidden = true;
      updateButtons();
      return;
    }
    const known = list.some((p) => p.id === (openID || (pass && pass.id)));
    const want = known ? openID || pass.id : list[0].id;
    $("passes").replaceChildren();
    const inputs = list.map((p) => {
      const input = el("input", { type: "radio", name: "pass", value: p.id, checked: p.id === want });
      input.addEventListener("change", () => openPass(p.id));
      const remove = el("button", { type: "button", className: "link pass-delete", textContent: "Delete" });
      remove.addEventListener("click", (event) => {
        event.preventDefault();
        deletePass(p);
      });
      $("passes").append(
        el("label", {}, [
          input,
          el("span", {}, [
            el("span", { textContent: `${when(p.date)} · ${p.ai}` }),
            el("span", {
              className: "title",
              textContent: `${p.columns.join(", ")} · ${p.found} found, ${p.saved} saved · ${p.instruction}`,
            }),
          ]),
          remove,
        ]),
      );
      return input;
    });
    passChoice = inputs;
    if (!pass || pass.id !== want) await openPass(want);
  }

  /**
   * Forgets a pass. Highlights it saved stay in Zotero unless the person also says to delete them,
   * which is asked apart, so a highlight is never lost by answering the first question.
   */
  async function deletePass(p) {
    if (!window.confirm(`Delete the pass of ${when(p.date)}, with its ${plural(p.found, "proposal")}?`)) return;
    const withHighlights =
      p.saved > 0 &&
      window.confirm(
        `Delete its ${plural(p.saved, "highlight")} from the PDF too?\n\nCancel keeps them.`,
      );
    try {
      const deleted = await io.deletePass(p.id, withHighlights);
      if (pass && pass.id === p.id) pass = null;
      $("result").textContent = withHighlights
        ? `Pass deleted, with ${plural(deleted, "highlight")}.`
        : "Pass deleted.";
      await loadPasses();
    } catch (e) {
      $("result").textContent = `Not deleted: ${reason(e)}`;
    }
  }

  async function openPass(id) {
    const opened = await io.openPass(id);
    if (opened) draw(opened);
  }

  // --- One pass's proposals ---------------------------------------------------------------------

  const filter = radios(
    "filter",
    [
      { value: "all", label: "All" },
      { value: "ticked", label: "Ticked" },
      { value: "saved", label: "Saved" },
      { value: "unsaved", label: "Not saved" },
    ],
    "all",
  );
  $("filter").replaceWith(filter.box);
  filter.box.id = "filter";
  filter.onChange(applyFilter);

  function applyFilter() {
    const show = filter.value();
    for (const r of rows) {
      const visible =
        show === "all" ||
        (show === "ticked" && r.check.checked) ||
        (show === "saved" && r.saved) ||
        (show === "unsaved" && !r.saved);
      r.li.hidden = !visible;
    }
  }

  $("allow-edit").addEventListener("change", () => {
    rows.forEach(paintRow);
    updateButtons();
  });

  let rowCount = 0;
  function columnChoice(current) {
    const columns = pass.columns;
    const names = columns.includes(current) || !current ? columns : [current, ...columns];
    const choices = [...names.map((n) => ({ value: n, label: n })), { value: "", label: "No column" }];
    return radios(`column-${rowCount++}`, choices, current);
  }

  /** Unsaved edits, kept a moment after the last one, so closing the window loses none. */
  let rememberTimer = null;
  const edits = () =>
    rows.map((r) => ({ column: r.column.value(), comment: r.comment.value.trim(), checked: r.check.checked }));
  function rememberSoon() {
    if (!pass) return;
    if (rememberTimer) window.clearTimeout(rememberTimer);
    const id = pass.id;
    rememberTimer = window.setTimeout(() => {
      rememberTimer = null;
      io.remember(id, edits()).catch(() => {});
    }, 400);
  }
  window.addEventListener("unload", () => {
    if (rememberTimer && pass) io.remember(pass.id, edits()).catch(() => {});
  });

  /** What a row shows and allows: unsaved, saved (locked or editable), or deleted from the PDF. */
  function paintRow(r) {
    const editing = $("allow-edit").checked;
    const colour = io.colourOf(r.column.value());
    r.swatch.style.background = colour;
    r.quote.style.borderLeftColor = colour;
    r.li.classList.toggle("saved", r.saved && !editing);
    r.li.classList.toggle("deleted", r.deleted);
    const locked = r.saved && !editing;
    r.column.setDisabled(locked);
    r.comment.disabled = locked;
    // A saved highlight is ticked only to delete it, so only while editing is on.
    r.check.disabled = locked;
    if (locked) r.check.checked = false;
    // "Go to" is always there; changing or deleting a saved highlight only while editing is on.
    r.update.hidden = !(r.saved && editing);
    r.remove.hidden = !(r.saved && editing);
    r.update.disabled = r.column.value() === r.savedColumn && r.comment.value.trim() === r.savedComment;
    r.state.textContent = r.saved
      ? "Saved"
      : r.deleted
        ? "Deleted (tick to add again)"
        : "";
  }

  function draw(opened) {
    pass = opened;
    rows = [];
    $("found").replaceChildren();
    opened.items.forEach((item, index) => {
      // A tick selects a row for the action below: Save for one not in Zotero (ticked as it was
      // left), Delete for a saved one (never ticked on opening, so a delete is always chosen).
      const check = el("input", { type: "checkbox", checked: !opened.saved[index] && item.checked });
      const swatch = el("span", { className: "swatch" });
      const column = columnChoice(item.column);
      const comment = el("textarea", { rows: 2, value: item.comment });
      const quote = el("blockquote", { textContent: `“${item.found.located.text}”` });
      const state = el("span", { className: "muted state" });
      const goTo = el("button", { type: "button", textContent: "Go to" });
      const update = el("button", { type: "button", textContent: "Update" });
      const remove = el("button", { type: "button", textContent: "Delete" });
      const actions = el("div", { className: "item-actions" }, [goTo, update, remove]);
      goTo.addEventListener("click", () => {
        io.goTo(pass.id, index).catch((e) => {
          $("result").textContent = `Could not go there: ${reason(e)}`;
        });
      });
      const li = el("li", {}, [
        el("label", { className: "head" }, [
          check,
          swatch,
          el("span", { textContent: `p. ${item.found.pageLabel}` }),
          state,
        ]),
        quote,
        el("div", { className: "row" }, [column.box, comment]),
        actions,
      ]);
      const r = {
        index,
        check,
        swatch,
        column,
        comment,
        quote,
        state,
        update,
        remove,
        actions,
        li,
        saved: Boolean(opened.saved[index]),
        deleted: !opened.saved[index] && Boolean(item.savedOnce),
        savedColumn: item.column,
        savedComment: item.comment,
      };
      column.onChange(() => {
        paintRow(r);
        if (!r.saved) rememberSoon();
      });
      comment.addEventListener("input", () => {
        paintRow(r);
        if (!r.saved) rememberSoon();
      });
      check.addEventListener("change", () => {
        updateButtons();
        rememberSoon();
      });
      update.addEventListener("click", () => editRow(r));
      remove.addEventListener("click", () => removeRow(r));
      rows.push(r);
      paintRow(r);
      $("found").append(li);
    });

    const n = opened.items.length;
    $("summary").textContent =
      n === 0
        ? "No passage found"
        : `${plural(n, "passage")} found`;
    showSettings(opened.settings);

    $("missing").replaceChildren();
    for (const m of opened.missing) {
      $("missing").append(el("li", { textContent: `“${m.quote}” (${m.column || "no column"})` }));
    }
    $("missing-box").hidden = opened.missing.length === 0;
    $("missing-summary").textContent = `${opened.missing.length} not in the PDF`;
    $("problems").replaceChildren(...opened.problems.map((p) => el("li", { textContent: p })));
    $("problems-box").hidden = opened.problems.length === 0;

    $("review").hidden = false;
    applyFilter();
    updateButtons();
  }

  /** The settings a pass ran with, the prompt word for word, shown on request. */
  function showSettings(settings) {
    const s = settings || {};
    const entries = [
      ["AI", s.ai],
      ["Columns", (s.columns || []).join(", ")],
      ["What to look for", s.instruction],
      [
        "Comments",
        s.comment
          ? window.ZeReading.settingsLine({ aiLabel: "", columns: "", comment: s.comment })
          : "summary only (recorded before comments had options)",
      ],
      ...(s.thinking ? [["Thinking", `${s.thinking === "default" ? "model's default" : s.thinking} (Claude)`]] : []),
      ...(s.batchId ? [["Sent", `as a batch, through ${window.ZeReading.BATCH_APIS[s.aiId || "claude"] || "a batch API"} (${s.batchId})`]] : []),
      ["Prompt sent to the AI", s.systemPrompt],
      ["How it was sent", s.chunkChars ? `parts of up to ${s.chunkChars} characters, at most ${s.maxPerChunk} passages each` : "(not recorded)"],
    ];
    $("settings").replaceChildren(
      ...entries.flatMap(([k, v]) => [
        el("dt", { textContent: k }),
        el("dd", { className: k.startsWith("Prompt") ? "prompt" : "", textContent: v || "" }),
      ]),
    );
  }
  $("show-settings").addEventListener("click", () => {
    $("settings-box").hidden = !$("settings-box").hidden;
    $("show-settings").textContent = $("settings-box").hidden ? "Settings used" : "Hide settings";
  });
  // A pass's settings back into the form, ready to run again, here or (saved) on any PDF.
  $("use-settings").addEventListener("click", () => {
    if (!pass) return;
    const note = form.set(pass.settings);
    // The form and its Read button are in the settings fold, so it opens to show them.
    $("settings-acc").open = true;
    say(`These settings are in the form. ${note}`.trim());
    if (!$("ai-gone").hidden) {
      $("ai-gone").scrollIntoView();
      return;
    }
    $("instruction").scrollIntoView({ block: "center" });
    $("instruction").focus();
  });
  $("save-settings").addEventListener("click", () => {
    if (!pass) return;
    const s = pass.settings;
    presets.saveAs(
      {
        aiId: s.aiId || "",
        ai: s.ai || "",
        columns: s.columns || [],
        instruction: s.instruction || "",
        ...(s.comment ? { comment: s.comment } : {}),
        ...(s.thinking ? { thinking: s.thinking } : {}),
      },
      (s.columns || []).join(", "),
    );
  });

  function updateButtons() {
    const n = rows.filter((r) => !r.saved && r.check.checked).length;
    $("save").disabled = n === 0 || running;
    $("save").textContent = `Save ${plural(n, "highlight")}`;
    const d = rows.filter((r) => r.saved && r.check.checked).length;
    $("delete").hidden = d === 0;
    $("delete").disabled = running;
    $("delete").textContent = `Delete ${plural(d, "highlight")}`;
    applyFilter();
    const shown = rows.filter((r) => !r.li.hidden && !r.check.disabled);
    const ticked = shown.filter((r) => r.check.checked).length;
    $("select-all").checked = shown.length > 0 && ticked === shown.length;
    $("select-all").indeterminate = ticked > 0 && ticked < shown.length;
    $("select-all").disabled = shown.length === 0;
  }

  // What the filter shows, all ticked or none: "Saved", then this, then Delete clears a PDF
  // (saved highlights are tickable only while editing is on).
  $("select-all").addEventListener("change", () => {
    for (const r of rows) if (!r.li.hidden && !r.check.disabled) r.check.checked = $("select-all").checked;
    rememberSoon();
    updateButtons();
  });

  async function editRow(r) {
    r.update.disabled = true;
    const result = await io.edit(pass.id, r.index, { column: r.column.value(), comment: r.comment.value.trim() });
    if (result.ok) {
      r.savedColumn = r.column.value();
      r.savedComment = r.comment.value.trim();
      $("result").textContent = "Updated.";
      loadPasses(pass.id);
    } else {
      $("result").textContent = `Not updated: ${result.message || result.error}`;
    }
    paintRow(r);
  }

  function removeRow(r) {
    if (!window.confirm("Delete this highlight from the PDF? It can be added again from here.")) return;
    deleteRows([r]);
  }

  /** Deletes the rows' highlights from the PDF; the proposals stay, ready to be added again. */
  async function deleteRows(chosen) {
    $("delete").disabled = true;
    $("result").textContent = "Deleting…";
    try {
      const results = await io.remove(pass.id, chosen.map((r) => r.index));
      let deleted = 0;
      const refused = [];
      results.forEach((res, i) => {
        const r = chosen[i];
        if (res && res.ok) {
          deleted += 1;
          r.saved = false;
          r.deleted = true;
          r.check.checked = false;
          paintRow(r);
        } else if (res) {
          refused.push(res.message || res.error);
        }
      });
      $("result").textContent =
        `Deleted ${plural(deleted, "highlight")}.` +
        (refused.length ? ` ${refused.length} not deleted: ${refused[0]}` : "");
      loadPasses(pass.id);
    } catch (e) {
      $("result").textContent = `Nothing was deleted: ${reason(e)}`;
    } finally {
      updateButtons();
    }
  }

  $("delete").addEventListener("click", () => {
    const chosen = rows.filter((r) => r.saved && r.check.checked);
    if (chosen.length === 0) return;
    const question =
      `Delete ${plural(chosen.length, "highlight")} from the PDF? ` +
      "They can be added again from here.";
    if (!window.confirm(question)) return;
    deleteRows(chosen);
  });

  // This PDF's passes, newest open, so nothing a run cost is ever lost.
  loadPasses().catch(() => {});

  // --- Reading and saving -----------------------------------------------------------------------

  $("run").addEventListener("click", async () => {
    running = true;
    $("run").disabled = true;
    updateButtons();
    $("result").textContent = "";
    $("status").textContent = "Starting…";
    try {
      const opened = await io.run(
        {
          provider: provider ? provider.value() : "",
          instruction: $("instruction").value.trim(),
          columns: columns.get().join(", "),
          namespace: columns.namespace(),
          ...window.ZeReading.commentOf(commentInputs),
          thinking: claude.thinking(),
        },
        (message) => {
          $("status").textContent = message;
        },
      );
      $("status").textContent = "";
      draw(opened);
      // The new pass is added beside the others, never in place of one.
      await loadPasses(opened.id);
      history.reload();
      // On to the review: the settings fold away, the proposals open, and the focus leaves the
      // button, so a space or Enter meant for scrolling does not read again.
      $("settings-acc").open = false;
      $("review-acc").open = true;
      $("review-acc").querySelector("summary").focus();
    } catch (e) {
      $("status").textContent = `The reading pass stopped: ${reason(e)}`;
    } finally {
      running = false;
      showAi();
      updateButtons();
      // Not looked at while reading: the AI may be gone since.
      loadProviders();
    }
  });

  $("save").addEventListener("click", async () => {
    const chosen = rows.filter((r) => !r.saved && r.check.checked);
    if (chosen.length === 0) return;
    $("save").disabled = true;
    $("result").textContent = "Saving…";
    try {
      const results = await io.save(
        pass.id,
        chosen.map((r) => ({ index: r.index, column: r.column.value(), comment: r.comment.value.trim() })),
      );
      let saved = 0;
      const refused = [];
      results.forEach((res, i) => {
        const r = chosen[i];
        if (res && res.key) {
          saved += 1;
          r.saved = true;
          r.deleted = false;
          // Saved, it leaves the selection: ticked, it would be offered for deleting.
          r.check.checked = false;
          r.savedColumn = r.column.value();
          r.savedComment = r.comment.value.trim();
          paintRow(r);
        } else if (res) {
          refused.push(res.message || res.error);
        }
      });
      $("result").textContent =
        `Saved ${plural(saved, "highlight")}.` + (refused.length ? ` ${refused.length} not saved: ${refused[0]}` : "");
      loadPasses(pass.id);
    } catch (e) {
      $("result").textContent = `Nothing was saved: ${reason(e)}`;
    } finally {
      updateButtons();
    }
  });
})();
