// The reading pass for many papers (see src/Core/Reading/batch.ts).
//
// It holds no logic of its own: the controller lists the papers, runs them one by one and opens a
// paper for review. This draws the list, ticks, progress and outcome. Every piece of text from
// Zotero or the AI goes in through `textContent`, never as markup.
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
    $("status").textContent = "This window has to be opened from Zotero's library.";
    return;
  }

  let running = false;
  let stopAsked = false;
  /** The rows on screen, by item id. */
  const rows = new Map();

  $("scope").textContent = io.title;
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
  const commentInputs = { language: $("language"), paraphrase: $("paraphrase"), translation: $("translation") };
  $("close").addEventListener("click", () => (host ? host.close() : window.close()));
  // Thinking, for Claude only, and the Batch API, for Claude, OpenAI and Gemini: hidden until one
  // of them is the AI chosen.
  const claude = window.ZeReading.mountClaude(
    {
      box: $("claude-box"),
      thinking: $("thinking"),
      batchInput: $("batch-api"),
      batchBox: $("batch-box"),
      batchName: $("batch-api-name"),
      batchTime: $("batch-api-time"),
      batchInfo: $("batch-info"),
      batchSend: $("batch-send"),
    },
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

  // --- Which AI (as in the reading window) ------------------------------------------------------

  let provider = null;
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
      setValue: (v) => inputs.forEach((i) => (i.checked = i.value === v)),
    };
  }

  /** The AIs offered, as the controller gave them, to put a saved set's AI back. */
  let usableAis = [];
  const aiChosen = window.ZeReading.mountAiChosen(io, $("ai-gone"));
  /** Shows the AI chosen; when it is not offered none is selected, and Read waits for a choice. */
  function showAi() {
    const missing = aiChosen.missing(usableAis);
    if (provider) provider.setValue(missing ? "" : aiChosen.id());
    claude.show(isClaude(), batchApiName(), batchHours());
    updateSettingsLine();
    updateButtons();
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
        $("no-provider").hidden = false;
        $("provider-box").hidden = true;
        provider = null;
        $("status").textContent = `The list of AIs could not be read: ${e && e.message ? e.message : e}`;
        updateButtons();
      });
  }
  loadProviders();
  $("settings-big").addEventListener("click", () => io.openSettings());
  $("settings-small").addEventListener("click", () => io.openSettings());
  $("recheck").addEventListener("click", () => loadProviders());
  window.addEventListener("focus", () => loadProviders());

  // --- Saved settings, shared with every PDF's reading window ------------------------------------

  const say = (text) => {
    $("status").textContent = text;
  };
  const { BATCH_APIS } = window.ZeReading;
  /** The batch API of the AI chosen, by name, or "" when it has none. */
  function batchApiName() {
    const ai = usableAis.find((u) => provider && u.id === provider.value());
    return ai && ai.batch ? BATCH_APIS[ai.id] || `${ai.label}'s batch API` : "";
  }
  /** The hours its batches may take, or 0 when it has no batch API. */
  const batchHours = () => (batchApiName() ? io.batchHours[provider.value()] : 0);
  /** Whether the AI chosen is Claude, for which alone thinking is offered. */
  function isClaude() {
    const ai = usableAis.find((u) => provider && u.id === provider.value());
    return Boolean(ai && ai.claude);
  }
  /** Whether Read sends a batch rather than asking paper by paper. */
  const batchMode = () => Boolean(batchApiName()) && claude.batchApi();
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
        ...(batchApiName()
          ? { batchApi: claude.batchApi(), ...(claude.batchApi() ? { batchSend: claude.batchSend() } : {}) }
          : {}),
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
  const presets = window.ZeReading.mountPresets(io, { list: $("presets"), saveButton: $("save-preset"), form, say });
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

  window.ZeReading.rememberFolds(io, [[$("settings-acc"), "batch.settings"]]);

  /** The closed fold's one line: which AI, which columns, what a comment holds. */
  function updateSettingsLine() {
    const f = form.get();
    $("settings-summary").textContent = window.ZeReading.settingsLine({
      aiLabel: f.ai || ($("ai-gone").hidden ? "" : "no AI chosen"),
      columns: f.columns.join(", "),
      comment: f.comment,
      extras: window.ZeReading.claudeExtras(isClaude(), claude, batchHours()),
    });
  }
  columns.onChange(updateSettingsLine);
  for (const id of ["instruction", "language", "paraphrase", "translation", "provider"]) {
    $(id).addEventListener("input", updateSettingsLine);
    $(id).addEventListener("change", updateSettingsLine);
  }
  $("provider").addEventListener("change", () => {
    aiChosen.set(provider.value());
    showAi();
  });
  claude.onChange(() => {
    updateSettingsLine();
    updateButtons();
  });

  // --- The papers -------------------------------------------------------------------------------

  const ticked = () => [...rows.values()].filter((r) => r.check.checked && !r.check.disabled);

  /**
   * The ticked papers' size, to judge the time and the cost before pressing Read. Tokens are a
   * rough range, not a quote (the provider's bill is the measure): from the words when Zotero has
   * counted them (some 1.3 to 1.6 tokens a word), else from the pages (some 600 to 900 a page).
   */
  function showEstimate(list) {
    if (list.length === 0) {
      $("estimate").textContent = "";
      return;
    }
    let low = 0;
    let high = 0;
    let pages = 0;
    let unknown = 0;
    for (const r of list) {
      const p = r.paper;
      if (p.pages > 0) pages += p.pages;
      if (p.words > 0) {
        low += p.words * 1.3;
        high += p.words * 1.6;
      } else if (p.pages > 0) {
        low += p.pages * 600;
        high += p.pages * 900;
      } else {
        unknown += 1;
      }
    }
    const k = (n) => `${Math.max(1, Math.round(n / 1000))}k`;
    const tokens = k(low) === k(high) ? k(low) : `${k(low)} to ${k(high)}`;
    $("estimate").textContent =
      `${pages} page${pages === 1 ? "" : "s"}` + (high ? `, about ${tokens} tokens` : "") + (batchMode() ? ", half price" : "");
    $("estimate").title =
      "An estimate of the text sent." +
      (unknown ? ` Not counted: ${unknown} paper${unknown === 1 ? "" : "s"} of unknown length.` : "");
  }

  /** The ticks, kept for this collection a moment after the last change. */
  let tickTimer = null;
  function rememberTicksSoon() {
    if (tickTimer) window.clearTimeout(tickTimer);
    tickTimer = window.setTimeout(() => {
      tickTimer = null;
      io.rememberTicked(ticked().map((r) => r.paper.itemID)).catch(() => {});
    }, 300);
  }

  $("half-price").addEventListener("change", () => {
    claude.setBatch($("half-price").checked);
    updateSettingsLine();
    updateButtons();
  });

  function updateButtons() {
    const n = ticked().length;
    $("half-price-label").hidden = running || !batchApiName();
    $("half-price").checked = batchMode();
    $("half-price-time").textContent = `Half price, within ${batchHours()} hours`;
    $("half-price-info").title = `${batchApiName()}.\n${$("batch-info").title}`;
    showEstimate(ticked());
    $("run").disabled = running || n === 0 || !provider || !provider.value();
    $("run").textContent = batchMode()
      ? `Send ${n} paper${n === 1 ? "" : "s"}`
      : n === 1
        ? "Read 1 paper"
        : `Read ${n} papers`;
    const eligible = [...rows.values()].filter((r) => !r.check.disabled);
    $("all").checked = eligible.length > 0 && eligible.every((r) => r.check.checked);
    $("all").disabled = running || eligible.length === 0;
  }

  /** What the "Last reading pass" cell says, and whether Review is offered. */
  function showLast(r, paper) {
    r.lastCell.replaceChildren();
    if (paper.why) {
      r.lastCell.append(el("span", { className: "muted", textContent: paper.why }));
      r.review.hidden = true;
      return;
    }
    if (!paper.last) {
      r.lastCell.append(el("span", { className: "muted", textContent: "Not read yet" }));
      r.review.hidden = true;
      return;
    }
    const { date, found, saved, ai, passes } = paper.last;
    const more = passes > 1 ? ` (${passes} passes)` : "";
    r.lastCell.append(
      el("span", { textContent: `${found} found, ${saved} saved${more}` }),
      el("span", { className: "title", textContent: `${when(date)} · ${ai}` }),
    );
    r.review.hidden = found === 0;
  }

  const countText = (n, paper) => (n > 0 ? n.toLocaleString() : paper.why ? "" : "?");

  /**
   * The words Zotero had not counted, filled in one paper at a time once the list is shown: the
   * controller has Zotero index the PDF, then counts. It waits while papers are being read, so the
   * two do not take turns on the same PDF worker.
   */
  async function countMissing() {
    for (const r of rows.values()) {
      if (r.paper.why || r.paper.words > 0) continue;
      while (running) await new Promise((resolve) => window.setTimeout(resolve, 1000));
      r.wordsCell.textContent = "…";
      try {
        const counts = await io.count(r.paper.itemID);
        if (counts && counts.words > 0) r.paper.words = counts.words;
        if (counts && counts.pages > 0) r.paper.pages = counts.pages;
      } catch (e) {
        // Left as "?": the paper can still be read.
      }
      r.pagesCell.textContent = countText(r.paper.pages, r.paper);
      r.wordsCell.textContent = countText(r.paper.words, r.paper);
      updateButtons();
    }
  }

  /**
   * A row. Ticked as it was last left for this collection, else, the first time, every paper with
   * a PDF that has not been read yet.
   */
  function addRow(paper, remembered) {
    const ticked = remembered ? remembered.has(paper.itemID) : !paper.last;
    const check = el("input", { type: "checkbox", checked: !paper.why && ticked, disabled: Boolean(paper.why) });
    check.setAttribute("aria-label", `Read ${paper.label}`);
    check.addEventListener("change", () => {
      updateButtons();
      rememberTicksSoon();
    });
    const lastCell = el("td");
    const review = el("button", { type: "button", textContent: "Review" });
    const pagesCell = el("td", { className: "pages", textContent: countText(paper.pages, paper) });
    const wordsCell = el("td", { className: "pages", textContent: countText(paper.words, paper) });
    const tr = el("tr", { className: paper.why ? "unavailable" : "" }, [
      el("td", {}, [check]),
      el("td", {}, [el("span", { textContent: paper.label }), el("span", { className: "title", textContent: paper.title })]),
      pagesCell,
      wordsCell,
      lastCell,
      el("td", {}, [review]),
    ]);
    const r = { paper, check, lastCell, review, tr, pagesCell, wordsCell };
    review.addEventListener("click", () => {
      io.review(paper.itemID).catch((e) => {
        $("status").textContent = `Could not open it for review: ${e && e.message ? e.message : e}`;
      });
    });
    showLast(r, paper);
    rows.set(paper.itemID, r);
    $("paper-rows").append(tr);
  }

  $("all").addEventListener("change", () => {
    for (const r of rows.values()) if (!r.check.disabled) r.check.checked = $("all").checked;
    updateButtons();
    rememberTicksSoon();
  });

  $("status").textContent = "Looking at the papers…";
  Promise.all([io.papers(), io.ticked().catch(() => null)])
    .then(([papers, remembered]) => {
      const set = remembered ? new Set(remembered) : null;
      papers.forEach((paper) => addRow(paper, set));
      const withPdf = papers.filter((p) => !p.why).length;
      $("status").textContent = `${papers.length} paper${papers.length === 1 ? "" : "s"}, ${withPdf} with a PDF.`;
      updateButtons();
      countMissing();
    })
    .catch((e) => {
      $("status").textContent = `The papers could not be listed: ${e && e.message ? e.message : e}`;
    });

  // --- Reading, one by one, or as batches -----------------------------------------------------

  /**
   * A paper's outcome in its row: read (or sent, or not read), so unticked, and the ticks kept that
   * way: reopening does not read it again. A paper of another collection's batch has no row here.
   */
  function showOutcome(itemID, outcome) {
    const r = rows.get(itemID);
    if (!r) return;
    r.tr.classList.remove("working");
    r.check.checked = false;
    rememberTicksSoon();
    if (outcome.row) {
      // Counted here while the list was open, the words are not in the fresh row when
      // Zotero's index still has none.
      if (!(outcome.row.words > 0)) outcome.row.words = r.paper.words;
      if (!(outcome.row.pages > 0)) outcome.row.pages = r.paper.pages;
      r.paper = outcome.row;
      showLast(r, outcome.row);
    }
    const text = outcome.waiting ? outcome.message : outcome.ok ? `Just now: ${outcome.message}` : `Not read: ${outcome.message}`;
    r.lastCell.append(el("span", { className: `title ${outcome.waiting ? "muted" : outcome.ok ? "ok" : "failed"}`, textContent: text }));
    updateButtons();
  }

  $("stop").addEventListener("click", () => {
    stopAsked = true;
    $("stop").disabled = true;
    $("stop").textContent = !sending
      ? "Stopping after this paper…"
      : sending === "together"
        ? "Stopping: nothing will be sent…"
        : "Stopping: no more papers will be sent…";
  });

  /** How the run under way sends batches ("paper" or "together"), or false when it asks directly. */
  let sending = false;

  $("run").addEventListener("click", async () => {
    const chosen = ticked();
    if (chosen.length === 0 || !provider) return;
    running = true;
    stopAsked = false;
    sending = batchMode() ? claude.batchSend() : false;
    $("stop").hidden = false;
    $("stop").disabled = false;
    $("stop").textContent = !sending
      ? "Stop after this paper"
      : sending === "together"
        ? "Stop (nothing is sent)"
        : "Stop (papers sent stay sent)";
    updateButtons();
    let done = 0;
    let failed = 0;
    try {
      const job = await io.run(
        {
          provider: provider.value(),
          instruction: $("instruction").value.trim(),
          columns: columns.get().join(", "),
          namespace: columns.namespace(),
          ...window.ZeReading.commentOf(commentInputs),
          thinking: claude.thinking(),
          batchApi: claude.batchApi(),
          batchSend: claude.batchSend(),
        },
        chosen.map((r) => r.paper.itemID),
        {
          onProgress(itemID, message) {
            const r = rows.get(itemID);
            for (const other of rows.values()) other.tr.classList.toggle("working", other === r);
            const verb = sending ? "Preparing paper" : "Paper";
            $("status").textContent = `${verb} ${done + failed + 1} of ${chosen.length}, ${r ? r.paper.label : ""}: ${message}`;
          },
          onPaper(itemID, outcome) {
            if (outcome.ok) done += 1;
            else failed += 1;
            showOutcome(itemID, outcome);
            // Sent one by one, the sending is listed from its first paper on.
            if (outcome.waiting) loadJobs();
          },
          shouldStop: () => stopAsked,
        },
      );
      if (sending) {
        const n = job ? job.papers.length : 0;
        $("status").textContent = job
          ? `Sent ${n} paper${n === 1 ? "" : "s"}${failed ? `, ${failed} could not be sent` : ""}.` +
            (stopAsked ? " Stopped: the rest were not sent." : "") +
            ` The answers come within ${io.batchHours[job.provider]} hours. You can close this window: open it again within 4 weeks to receive them.`
          : stopAsked
            ? "Stopped: nothing was sent."
            : "Nothing was sent: no text to read in the ticked papers.";
        loadJobs();
      } else {
        const stopped = stopAsked ? " Stopped." : "";
        $("status").textContent =
          `Read ${done} paper${done === 1 ? "" : "s"}${failed ? `, ${failed} could not be read` : ""}.${stopped}`;
      }
    } catch (e) {
      const kept = done ? ` The papers already ${sending ? "sent stay sent" : "read are kept"}.` : "";
      $("status").textContent = `The reading pass stopped: ${e && e.message ? e.message : e}${kept}`;
    } finally {
      history.reload();
      running = false;
      sending = false;
      $("stop").hidden = true;
      for (const r of rows.values()) r.tr.classList.remove("working");
      updateButtons();
      // Not looked at while reading: the AI may be gone since.
      loadProviders();
    }
  });

  // --- Batches waiting for their answers ---------------------------------------------------------

  /** The batches on show, by id, with their list item. */
  const jobItems = new Map();
  /**
   * A sending's lines: what it is, the settings it keeps (whatever the form says now), and how far
   * its batches have got.
   */
  function describe(job) {
    const states = Object.values(job.batches || {});
    const sum = (key) => states.reduce((n, b) => n + ((b.counts && b.counts[key]) || 0), 0);
    const total = job.papers.reduce((n, p) => n + p.parts, 0);
    const answered = sum("succeeded") + sum("errored") + sum("canceled") + sum("expired");
    const status = states.every((b) => b.status === "ended")
      ? "answered"
      : states.some((b) => b.status === "canceling")
        ? "being canceled"
        : "being answered";
    const read = job.papers.filter((p) => p.done).length;
    const papers = `${job.papers.length} paper${job.papers.length === 1 ? "" : "s"}`;
    const how = job.mode === "paper" ? "one batch per paper" : "one batch for all";
    const c = job.choice || {};
    // Tried again only when the person presses "Check now".
    const waiting = io.notRead(job).map((p) => `${p.label}: ${p.why}`);
    const thinking = c.thinking && c.thinking !== "default" ? ` · thinking: ${c.thinking}` : "";
    return {
      title: `${job.title} · ${papers}, ${how} · sent ${when(job.created)}`,
      settings:
        `${job.ai || `Claude (${job.model})`}${thinking} · ${(c.columns || []).join(", ")}` +
        (c.comment ? ` · ${window.ZeReading.settingsLine({ aiLabel: "", columns: "", comment: c.comment })}` : ""),
      instruction: c.instruction || "",
      state:
        `${status}: ${answered} of ${total} part${total === 1 ? "" : "s"}` +
        (sum("errored") ? `, ${sum("errored")} failed` : "") +
        (sum("expired") ? `, ${sum("expired")} expired` : "") +
        (sum("canceled") ? `, ${sum("canceled")} canceled` : "") +
        (read ? ` · ${read} of ${job.papers.length} paper${job.papers.length === 1 ? "" : "s"} read` : "") +
        (waiting.length ? ` · Not read yet: ${waiting.join(" ")}` : ""),
    };
  }

  function drawJob(job) {
    let item = jobItems.get(job.id);
    if (!item) {
      const title = el("span");
      const state = el("span", { className: "job-state muted" });
      const check = el("button", {
        type: "button",
        textContent: "Check now",
        title: "Looks whether it is answered, and tries again what could not be read.",
      });
      const cancel = el("button", {
        type: "button",
        textContent: "Cancel",
        title: "What is answered already is billed, and read as usual.",
      });
      const discard = el("button", {
        type: "button",
        className: "link",
        textContent: "Forget",
        title: "Cancels it, and does not read its answers. What is answered already is billed.",
      });
      check.addEventListener("click", () => checkAgain(job.id));
      cancel.addEventListener("click", async () => {
        if (!window.confirm("Cancel what is not answered yet? What is answered already is billed, and read as usual.")) return;
        try {
          const updated = await io.cancelJob(job.id);
          if (updated) drawJob(updated);
        } catch (e) {
          // Others of its batches may have been canceled.
          await loadJobs();
          $("status").textContent = `Not canceled: ${e && e.message ? e.message : e}`;
        }
      });
      discard.addEventListener("click", async () => {
        if (!window.confirm("Forget this batch without reading its answers? What is answered already is billed.")) return;
        try {
          const why = await io.discardJob(job.id);
          if (why) {
            const risk =
              "It may go on and be billed, and its answers will not be read here.";
            const choice = "Forget it all the same?";
            if (!window.confirm(`${why}\n\n${risk}\n\n${choice}`)) {
              await loadJobs();
              $("status").textContent = `Not forgotten. ${why}`;
              return;
            }
            await io.discardJob(job.id, true);
          }
          dropJob(job.id);
        } catch (e) {
          $("status").textContent = `Not forgotten: ${e && e.message ? e.message : e}`;
        }
      });
      const settings = el("span", { className: "job-settings muted" });
      item = { li: el("li", {}, [title, check, cancel, discard, settings, state]), title, settings, state, cancel };
      jobItems.set(job.id, item);
      $("jobs").append(item.li);
    }
    const d = describe(job);
    item.title.textContent = d.title;
    item.settings.textContent = d.settings;
    item.settings.title = `What to look for: ${d.instruction}`;
    item.state.textContent = d.state;
    item.cancel.hidden = !Object.values(job.batches || {}).some((b) => b.status === "in_progress");
    $("jobs-box").hidden = false;
  }

  function dropJob(id) {
    const item = jobItems.get(id);
    if (item) item.li.remove();
    jobItems.delete(id);
    $("jobs-box").hidden = jobItems.size === 0;
  }

  /** "Check now": the papers that could not be read are tried again; failing that, the person may do without the rest. */
  async function checkAgain(id) {
    const job = await checkJob(id, "again");
    const partly = job ? io.notRead(job).filter((p) => p.partly) : [];
    if (partly.length === 0) return;
    const papers = partly.map((p) => `${p.label}: ${p.why}`).join("\n");
    const choice =
      "Read what was answered, and leave out the rest for good? Cancel keeps it in this list, to try again later.";
    if (window.confirm(`${papers}\n\n${choice}`)) await checkJob(id, "without");
  }

  /**
   * Asks the provider how far a sending's batches have got; once ended, its answers are read and kept as passes.
   * `again`: see `checkJob` in src/Core/Reading/batch.ts. Gives the sending when papers are still waiting.
   */
  async function checkJob(id, again) {
    if (running) return null;
    const item = jobItems.get(id);
    if (item) item.state.textContent = "Asking how far it has got…";
    let reading = false;
    let read = 0;
    let failure = "";
    try {
      const job = await io.checkJob(id, {
        onProgress(itemID, message) {
          if (!reading) {
            // Its answers are in: reading them takes the PDFs, so nothing else runs meanwhile.
            reading = true;
            running = true;
            updateButtons();
          }
          const r = rows.get(itemID);
          for (const other of rows.values()) other.tr.classList.toggle("working", other === r);
          if (item) item.state.textContent = `Reading the answers: ${r ? r.paper.label : `item ${itemID}`}: ${message}`;
        },
        onPaper(itemID, outcome) {
          if (outcome.ok) read += 1;
          else failure = outcome.message;
          showOutcome(itemID, outcome);
        },
      }, again);
      if (job) drawJob(job);
      else {
        dropJob(id);
        if (read) $("status").textContent = "The answers of a batch were read.";
        else if (failure) $("status").textContent = `A batch has ended without answers: ${failure}`;
      }
      return job;
    } catch (e) {
      if (item) item.state.textContent = `Could not be checked: ${e && e.message ? e.message : e}`;
    } finally {
      if (reading) {
        running = false;
        for (const r of rows.values()) r.tr.classList.remove("working");
        updateButtons();
      }
    }
    return null;
  }

  async function loadJobs() {
    try {
      const jobs = await io.jobs();
      for (const job of jobs) drawJob(job);
      for (const id of [...jobItems.keys()]) if (!jobs.some((j) => j.id === id)) dropJob(id);
    } catch (e) {
      // The list stays as it was; the next look tries again.
    }
  }

  /** Every minute while the window is open: each batch is asked how far it has got, one at a time. */
  async function pollJobs() {
    await loadJobs();
    for (const id of [...jobItems.keys()]) await checkJob(id);
  }
  pollJobs();
  window.setInterval(pollJobs, 60000);
})();
