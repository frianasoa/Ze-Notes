// The reading pass for many papers — AI zone (see src/Core/Reading/batch.ts).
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
      hint: $("claude-hint"),
      hintToggle: $("claude-hint-toggle"),
      batchInput: $("batch-api"),
      batchLabel: $("batch-api-label"),
      batchBox: $("batch-box"),
      batchName: $("batch-api-name"),
      hintBox: $("ai-hint-box"),
      batchSend: $("batch-send"),
    },
    io.defaults,
  );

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
              provider ? provider.value() : io.defaults.provider,
            );
        $("provider").replaceChildren(...(provider ? [provider.box] : []));
        claude.show(isClaude(), batchApiName());
        updateSettingsLine();
        $("not-usable").hidden = none || notUsable.length === 0;
        $("not-usable-list").textContent = `Not set up: ${notUsable.map((n) => `${n.label} (${n.why})`).join(", ")}. `;
        updateButtons();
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
  /** Each batch API's name, by the AI's id (src/Core/Reading/batchapi.ts). */
  const BATCH_APIS = { claude: "Claude's Batch API", openai: "OpenAI's Batch API", gemini: "Gemini's Batch Mode" };
  /** The batch API of the AI chosen, by name, or "" when it has none. */
  function batchApiName() {
    const ai = usableAis.find((u) => provider && u.id === provider.value());
    return ai && ai.batch ? BATCH_APIS[ai.id] || `${ai.label}'s batch API` : "";
  }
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
      window.ZeReading.applySettings(settings, {
        columns,
        instructionInput: $("instruction"),
        comment: commentInputs,
        provider,
        usable: usableAis,
        say,
        claude,
      });
      claude.show(isClaude(), batchApiName());
      updateSettingsLine();
      updateButtons();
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
      aiLabel: f.ai,
      columns: f.columns.join(", "),
      comment: f.comment,
      extras: window.ZeReading.claudeExtras(isClaude(), claude, Boolean(batchApiName())),
    });
  }
  columns.onChange(updateSettingsLine);
  for (const id of ["instruction", "language", "paraphrase", "translation", "provider"]) {
    $(id).addEventListener("input", updateSettingsLine);
    $(id).addEventListener("change", updateSettingsLine);
  }
  $("provider").addEventListener("change", () => {
    claude.show(isClaude(), batchApiName());
    updateButtons();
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
    let words = 0;
    let unknown = 0;
    for (const r of list) {
      const p = r.paper;
      if (p.pages > 0) pages += p.pages;
      if (p.words > 0) {
        words += p.words;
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
    $("estimate").textContent =
      `${pages} page${pages === 1 ? "" : "s"}` +
      (words ? `, ${k(words)} words` : "") +
      (unknown ? ` (+${unknown} paper${unknown === 1 ? "" : "s"} of unknown length)` : "") +
      (high ? `, roughly ${k(low)} to ${k(high)} tokens of text sent` : "") +
      (batchMode() ? ", at half price as a batch" : "");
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

  function updateButtons() {
    const n = ticked().length;
    showEstimate(ticked());
    $("run").disabled = running || n === 0 || !provider;
    $("run").textContent = batchMode()
      ? `Send ${n} paper${n === 1 ? "" : "s"} through ${batchApiName()}`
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
    const more = passes > 1 ? ` (latest of ${passes} passes)` : "";
    r.lastCell.append(
      el("span", { textContent: `${found} found, ${saved} saved${more}` }),
      el("span", { className: "title", textContent: `${new Date(date).toLocaleString()} · ${ai}` }),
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
        const how = job && job.mode === "paper" ? ", one batch per paper" : "";
        $("status").textContent = job
          ? `Sent ${n} paper${n === 1 ? "" : "s"} through ${BATCH_APIS[job.provider] || "the batch API"} (${job.ai || job.model})${how}${failed ? `; ${failed} could not be sent` : ""}.` +
            (stopAsked ? " Stopped as asked: the rest were not sent." : "") +
            " The answers usually come within an hour, at most within 24 hours. They are read when this window, " +
            "or any Reading pass window for papers, is open; you can close it meanwhile."
          : stopAsked
            ? "Stopped as asked: nothing was sent."
            : "Nothing was sent: none of the ticked papers had text to read.";
        loadJobs();
      } else {
        const stopped = stopAsked ? " Stopped as asked." : "";
        $("status").textContent =
          `Read ${done} paper${done === 1 ? "" : "s"}${failed ? `, ${failed} could not be read` : ""}.${stopped} ` +
          "Press Review on a paper to look over its proposals and save them.";
      }
    } catch (e) {
      $("status").textContent = `The reading pass stopped: ${e && e.message ? e.message : e}`;
    } finally {
      history.reload();
      running = false;
      sending = false;
      $("stop").hidden = true;
      for (const r of rows.values()) r.tr.classList.remove("working");
      updateButtons();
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
    const thinking = c.thinking && c.thinking !== "default" ? ` · thinking: ${c.thinking}` : "";
    return {
      title: `${job.title} · ${papers}, ${how} · sent ${new Date(job.created).toLocaleString()}`,
      settings:
        `${job.ai || `Claude (${job.model})`}${thinking} · ${(c.columns || []).join(", ")}` +
        (c.comment ? ` · ${window.ZeReading.settingsLine({ aiLabel: "", columns: "", comment: c.comment })}` : ""),
      instruction: c.instruction || "",
      state:
        `${status}: ${answered} of ${total} part${total === 1 ? "" : "s"} done` +
        (sum("errored") ? `, ${sum("errored")} failed` : "") +
        (sum("expired") ? `, ${sum("expired")} expired` : "") +
        (sum("canceled") ? `, ${sum("canceled")} canceled` : "") +
        (read ? ` · ${read} of ${job.papers.length} paper${job.papers.length === 1 ? "" : "s"} read` : ""),
    };
  }

  function drawJob(job) {
    let item = jobItems.get(job.id);
    if (!item) {
      const title = el("span");
      const state = el("span", { className: "job-state muted" });
      const check = el("button", { type: "button", textContent: "Check now" });
      const cancel = el("button", {
        type: "button",
        textContent: "Cancel",
        title: "Stops the parts not answered yet (not billed). Those already answered are billed, and read here as usual.",
      });
      const discard = el("button", {
        type: "button",
        className: "link",
        textContent: "Forget",
        title: "Cancels the batch if it is still running and forgets it here, without reading its answers. Parts already answered are billed all the same.",
      });
      check.addEventListener("click", () => checkJob(job.id));
      cancel.addEventListener("click", async () => {
        if (!window.confirm("Cancel the parts not answered yet? Those already answered are billed and will still be read.")) return;
        try {
          const updated = await io.cancelJob(job.id);
          if (updated) drawJob(updated);
        } catch (e) {
          $("status").textContent = `Not canceled: ${e && e.message ? e.message : e}`;
        }
      });
      discard.addEventListener("click", async () => {
        if (!window.confirm("Forget this batch without reading its answers? Parts already answered are billed all the same.")) return;
        try {
          await io.discardJob(job.id);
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
    item.settings.textContent = `Settings kept with it: ${d.settings}`;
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

  /** Asks the provider how far a sending's batches have got; once ended, its answers are read and kept as passes. */
  async function checkJob(id) {
    if (running) return;
    const item = jobItems.get(id);
    if (item) item.state.textContent = "Asking how far it has got…";
    let reading = false;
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
        onPaper: showOutcome,
      });
      if (job) drawJob(job);
      else {
        dropJob(id);
        if (reading) $("status").textContent = "A batch's answers were read. Press Review on a paper to look over its proposals and save them.";
      }
    } catch (e) {
      if (item) item.state.textContent = `Could not be checked: ${e && e.message ? e.message : e}`;
    } finally {
      if (reading) {
        running = false;
        for (const r of rows.values()) r.tr.classList.remove("working");
        updateButtons();
      }
    }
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
