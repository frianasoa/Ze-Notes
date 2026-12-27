// Shared by the reading pass's two windows (see src/Core/Reading/presets.ts).
//
// The settings to use again: the pinned sets (named, offered in every window) with Use and Unpin,
// a way to pin the form; and the settings used before, here and anywhere, with Use, Pin and Forget.
// Every name and text goes in through `textContent`.
/* global window, document */
(function () {
  "use strict";

  function el(tag, props, children) {
    const node = document.createElement(tag);
    Object.assign(node, props || {});
    for (const child of children || []) node.append(child);
    return node;
  }

  /** An (i) with its explanation, for `mountHints` to show. */
  const info = (text) => el("span", { className: "info", textContent: "ⓘ", title: text, tabIndex: 0 });

  /** A date and its time, without the seconds. */
  const when = (date) => new Date(date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

  /** How long the mouse rests on something before its explanation shows. */
  const HINT_DELAY = 350;

  /**
   * Shows the `title` of what the mouse is over, and of an (i) reached by the keyboard or clicked: Zotero shows none in
   * the frame of a tab. It is taken out of `title`, so that no version of Zotero shows it a second time.
   */
  function mountHints() {
    const hint = el("div", { id: "hint", hidden: true });
    hint.setAttribute("role", "tooltip");
    document.body.append(hint);
    let over = null;
    let timer = null;
    const hide = () => {
      window.clearTimeout(timer);
      over = null;
      hint.hidden = true;
    };
    function show(target) {
      hint.textContent = target.dataset.hint;
      hint.hidden = false;
      const box = target.getBoundingClientRect();
      const { offsetWidth, offsetHeight } = hint;
      const below = box.bottom + 6;
      const isLow = below + offsetHeight > window.innerHeight;
      hint.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - offsetWidth - 8))}px`;
      hint.style.top = `${isLow ? Math.max(8, box.top - offsetHeight - 6) : below}px`;
    }
    /** What has an explanation, from an event inside it. */
    function hinted({ target }) {
      const found = target && target.closest ? target.closest("[title], [data-hint]") : null;
      if (!found) return null;
      if (found.hasAttribute("title")) {
        found.dataset.hint = found.title;
        found.removeAttribute("title");
        found.setAttribute("aria-description", found.dataset.hint);
      }
      return found.dataset.hint ? found : null;
    }
    const isInfo = (target) => Boolean(target) && target.classList.contains("info");
    window.addEventListener("mouseover", (event) => {
      const target = hinted(event);
      if (target === over) return;
      hide();
      if (!target) return;
      over = target;
      timer = window.setTimeout(() => show(target), HINT_DELAY);
    });
    window.addEventListener("focusin", (event) => {
      const target = hinted(event);
      if (isInfo(target)) show(target);
    });
    window.addEventListener("click", (event) => {
      const target = hinted(event);
      if (!isInfo(target)) return;
      // Inside a label or the title of a fold, which would take the click.
      event.preventDefault();
      show(target);
    });
    for (const type of ["mousedown", "keydown", "focusout", "blur", "resize"]) window.addEventListener(type, hide);
    window.addEventListener("scroll", hide, true);
  }

  /**
   * Draws the saved settings into `list` and wires `saveButton`.
   *
   * `form.get()` returns the form as `{ aiId, ai, columns, instruction }`; `form.set(settings)`
   * puts a set into it and returns what is to be said of its AI. `say(text)` reports what happened.
   */
  function mountPresets(io, { list, saveButton, form, say }) {
    async function reload() {
      let presets = [];
      try {
        presets = await io.presets();
      } catch (e) {
        say(`The saved settings could not be read: ${e && e.message ? e.message : e}`);
      }
      list.replaceChildren();
      if (presets.length === 0) {
        list.append(
          el("li", {
            className: "muted",
            textContent: "None yet",
          }),
        );
        return;
      }
      for (const p of presets) {
        const use = el("button", { type: "button", className: "link", textContent: "Use" });
        const remove = el("button", { type: "button", className: "link", textContent: "Unpin" });
        use.addEventListener("click", () => {
          say(`"${p.name}" is in the form. ${form.set(p)}`.trim());
        });
        remove.addEventListener("click", async () => {
          if (!window.confirm(`Unpin "${p.name}"?`)) return;
          await io.deletePreset(p.name);
          reload();
        });
        list.append(
          el("li", {}, [
            el("span", { className: "preset-name", textContent: p.name }),
            el("span", { className: "muted", textContent: ` ${p.columns.join(", ")} · ${p.ai || "any AI"} `, title: p.instruction || "" }),
            use,
            el("span", { textContent: " · " }),
            remove,
          ]),
        );
      }
    }

    /** Pins `settings` (the form's, a pass's, or a set used before) under a name asked for. */
    async function saveAs(settings, suggested) {
      const name = window.prompt("Pin these settings as:", suggested || "");
      if (name === null) return;
      try {
        const kept = await io.savePreset({ ...settings, name });
        say(`Pinned as "${kept.name}".`);
        reload();
      } catch (e) {
        say(`Not pinned: ${e && e.message ? e.message : e}`);
      }
    }

    saveButton.addEventListener("click", () => saveAs(form.get()));
    reload();
    return { reload, saveAs };
  }

  /** A set's one line: the AI, the columns, what a comment holds, Claude's settings. */
  function setLine(s) {
    const extras = [];
    if (s.thinking && s.thinking !== "default") extras.push(`thinking: ${s.thinking}`);
    if (s.batchApi) extras.push(s.batchSend === "together" ? "one batch for all" : "one batch per paper");
    return settingsLine({
      aiLabel: s.ai || "",
      columns: (s.columns || []).join(", "),
      comment: s.comment || { language: "English" },
      extras,
    });
  }

  /**
   * The settings used before: this window's own (`here`), and, when the tick box asks for them,
   * those used anywhere. Each with Use, Pin (to have it in every window) and Forget. `pin(settings,
   * name)` is the pinned list's `saveAs`. Returns `reload`, for after a Read.
   */
  function mountHistory(io, { here, anywhere, anywhereBox, showAnywhere, form, pin, say }) {
    function draw(list, entries, withWhere, isAnywhere) {
      list.replaceChildren();
      if (entries.length === 0) {
        list.append(el("li", { className: "muted", textContent: "None yet" }));
        return;
      }
      for (const e of entries) {
        const use = el("button", { type: "button", className: "link", textContent: "Use" });
        const pinIt = el("button", { type: "button", className: "link", textContent: "Pin" });
        const drop = el("button", { type: "button", className: "link", textContent: "Forget" });
        use.addEventListener("click", () => {
          say(`These settings are in the form. ${form.set(e)}`.trim());
        });
        pinIt.addEventListener("click", () => pin(e, (e.columns || []).join(", ")));
        drop.addEventListener("click", async () => {
          await io.forgetHistory(e, isAnywhere);
          reload();
        });
        const used = when(e.used);
        list.append(
          el("li", {}, [
            el("span", { className: "preset-name", textContent: withWhere ? `${e.where} · ${used}` : used }),
            el("span", { className: "muted", textContent: ` ${setLine(e)} `, title: `What to look for: ${e.instruction || ""}` }),
            use,
            el("span", { textContent: " · " }),
            pinIt,
            el("span", { textContent: " · " }),
            drop,
          ]),
        );
      }
    }

    async function reload() {
      try {
        const h = await io.history();
        draw(here, h.here.slice(0, 10), false, false);
        draw(anywhere, h.anywhere.slice(0, 20), true, true);
        return h;
      } catch (e) {
        say(`The settings used before could not be read: ${e && e.message ? e.message : e}`);
        return null;
      }
    }

    // Hidden unless asked for, and kept as it was left.
    const kept = io.layout ? io.layout.get("history.anywhere") : null;
    showAnywhere.checked = kept === true;
    anywhereBox.hidden = !showAnywhere.checked;
    showAnywhere.addEventListener("change", () => {
      anywhereBox.hidden = !showAnywhere.checked;
      if (io.layout) io.layout.set("history.anywhere", showAnywhere.checked);
    });
    return { reload };
  }

  /**
   * The AI chosen, by its id ("" when none ever was), kept while it cannot be found: `notice` then
   * says why, and the window selects no other in its place.
   */
  function mountAiChosen(io, notice) {
    let id = io.defaults.provider;
    return {
      id: () => id,
      set: (value) => (id = value),
      /** Whether it is missing from the AIs offered; the notice is shown or hidden accordingly. */
      missing(usable) {
        const gone = Boolean(id) && !usable.some((u) => u.id === id);
        notice.textContent = gone ? io.whyAbsent(id) : "";
        notice.hidden = !notice.textContent;
        return gone;
      },
    };
  }

  /**
   * Puts a set of settings into a window's form: the columns, the instruction, and the AI, by its
   * id, chosen even when it is no longer offered: `mountAiChosen` says so. A set without the id goes
   * by the AI's name, and leaves the AI as it is when none has it. Returns what is to be said of the
   * AI, "" when it is offered; the window then shows the AI chosen.
   */
  function applySettings(settings, { columns, instructionInput, comment, aiChosen, usable, claude }) {
    columns.set(settings.columns || []);
    instructionInput.value = settings.instruction || "";
    // Claude's thinking, when the set has one; a set from another AI or from before leaves it.
    if (settings.thinking && claude) claude.setThinking(settings.thinking);
    // The Batch API's choices, in the batch window, when the set has them.
    if (claude && typeof settings.batchApi === "boolean") claude.setBatch(settings.batchApi, settings.batchSend);
    // A set saved before comments had options leaves those as they are.
    if (settings.comment && comment) {
      comment.language.value = settings.comment.language || comment.language.value;
      comment.paraphrase.checked = Boolean(settings.comment.paraphrase);
      comment.translation.checked = Boolean(settings.comment.translation);
    }
    const match = usable.find((u) => (settings.aiId ? u.id === settings.aiId : `${u.label} (${u.detail})` === settings.ai));
    if (match || settings.aiId) aiChosen.set(match ? match.id : settings.aiId);
    if (match || !(settings.aiId || settings.ai)) return "";
    return settings.aiId ? "Its AI cannot be used now." : `${settings.ai} is not set up here; the AI was left as it was.`;
  }

  /**
   * The columns and their namespace: `get()` gives the whole tags, `set(tags)` puts them back as a
   * namespace and the names after it when they all have the same one. Without namespaces
   * (`io.namespaces` is null) it is the plain field it always was.
   */
  function mountColumns(io, { input, box, choices }) {
    const known = io.namespaces || [];
    const name = el("input", { type: "text", className: "new-name" });
    name.setAttribute("aria-label", "New namespace");
    const radio = (value, ...parts) => {
      const button = el("input", { type: "radio", name: "namespace", value });
      choices.append(el("label", {}, [button, ...parts]));
      return button;
    };
    const none = radio("", el("span", { textContent: "None" }));
    const ones = known.map((n) => radio(n, el("span", { textContent: n })));
    const other = radio("", el("span", { textContent: "New:" }), name);
    none.checked = true;
    name.addEventListener("focus", () => (other.checked = true));
    box.hidden = !io.namespaces;

    /** The one chosen; of a new name, what can be one: the field below is cut at commas, a tag at its colon. */
    const chosen = () => (other.checked ? name.value.split(/[:,]/)[0].trim() : (ones.find((o) => o.checked) || none).value);
    return {
      namespace: chosen,
      get() {
        const typed = input.value.split(",").map((c) => c.trim()).filter(Boolean);
        return io.inNamespace ? typed.map((c) => io.inNamespace(c, chosen())) : typed;
      },
      set(tags) {
        // A space after the colon is part of the tag, and would be lost by cutting it off.
        const same = known.find((n) => tags.length && tags.every((t) => t.startsWith(`${n}:`) && /\S/.test(t[n.length + 1] || "")));
        (ones[known.indexOf(same)] || none).checked = true;
        input.value = tags.map((t) => (same ? t.slice(same.length + 1) : t)).join(", ");
      },
      onChange(fn) {
        for (const e of [input, box]) for (const type of ["input", "change"]) e.addEventListener(type, fn);
      },
    };
  }

  /** The comment options as the form has them. */
  function commentOf(comment) {
    return {
      language: comment.language.value.trim() || "English",
      paraphrase: comment.paraphrase.checked,
      translation: comment.translation.checked,
    };
  }

  /** One line saying what the settings fold holds, for when it is closed. `extras` are added at the end. */
  function settingsLine({ aiLabel, columns, comment, extras }) {
    const extra = [comment.paraphrase && "paraphrase", comment.translation && "translation"].filter(Boolean);
    return [
      aiLabel,
      columns,
      extra.length ? `summary + ${extra.join(" + ")} in ${comment.language}` : `summary in ${comment.language}`,
      ...(extras || []),
    ]
      .filter(Boolean)
      .join(" · ");
  }

  // --- Claude only: thinking and the Batch API (see src/Core/Reading/claude.ts) -------------------

  const THINKING_TIP =
    "How much Claude reasons before it answers. More costs more, as output tokens, and takes longer.\n" +
    "Default: Claude 4.6 to 4.8 do not think; Claude 5 and later choose for themselves.\n" +
    "Light, Medium, Deep: answers may be up to 8,000, 16,000 or 32,000 tokens long, even when your limit is lower.";

  const THINKING_CHOICES = [
    { value: "default", label: "Default" },
    { value: "light", label: "Light" },
    { value: "medium", label: "Medium" },
    { value: "deep", label: "Deep" },
  ];

  /** `hours`: after these the service gives up. */
  const batchTip = (hours) =>
    `Half the price, but not at once: often within an hour, at most ${hours} hours. What is not answered by then expires.\n` +
    "You can close this window meanwhile. The answers are read while a window such as this one is open.\n" +
    "One batch per paper: papers finish one by one. One batch for all: all together, when the slowest is done.\n" +
    "An answer cut off is asked again at the usual price.\n" +
    "Open it again within 4 weeks: then the answers are deleted (Claude after 29 days, OpenAI after 30).\n" +
    "For many papers, Gemini needs one batch per paper.";

  /** Each batch API's name, by the AI's id (src/Core/Reading/batchapi.ts). */
  const BATCH_APIS = { claude: "Claude's Batch API", openai: "OpenAI's Batch API", gemini: "Gemini's Batch Mode" };

  const SEND_CHOICES = [
    { value: "paper", label: "One batch per paper" },
    { value: "together", label: "One batch for all" },
  ];

  /**
   * The Claude-only settings, shown while Claude is the AI chosen: thinking as radio buttons, and
   * in the batch window the Batch API's tick box, each with an (i).
   *
   * `parts` holds the fieldset (`box`), the radios' container (`thinking`), and, in the batch window,
   * the tick box and what goes with it (`batchInfo`: its (i)).
   */
  function mountClaude(parts, current) {
    const { box, thinking, batchBox, batchName, batchTime, batchInfo, batchInput, batchSend } = parts;
    box.querySelector("legend").append(info(THINKING_TIP));
    const inputs = THINKING_CHOICES.map((choice) => {
      const input = el("input", { type: "radio", name: "thinking", value: choice.value, checked: choice.value === current.thinking });
      thinking.append(el("label", {}, [input, el("span", { textContent: choice.label })]));
      return input;
    });
    if (!inputs.some((i) => i.checked)) inputs[0].checked = true;
    if (batchInput) batchInput.checked = Boolean(current.batchApi);
    // One batch per paper or one for all, offered while the Batch API is ticked.
    const sendInputs = batchSend
      ? SEND_CHOICES.map((choice) => {
          const input = el("input", { type: "radio", name: "batch-send", value: choice.value, checked: choice.value === current.batchSend });
          batchSend.append(el("label", {}, [input, el("span", { textContent: choice.label })]));
          return input;
        })
      : [];
    if (sendInputs.length && !sendInputs.some((i) => i.checked)) sendInputs[0].checked = true;
    const showSend = () => {
      if (batchSend) batchSend.hidden = !(batchInput && batchInput.checked);
    };
    showSend();
    if (batchInput) batchInput.addEventListener("change", showSend);

    return {
      /**
       * Thinking shown for Claude only; the Batch API for an AI that has one (`apiLabel`: "Claude's
       * Batch API", its limit in hours: `within`).
       */
      show(isClaude, apiLabel, within) {
        box.hidden = !isClaude;
        if (batchBox) batchBox.hidden = !apiLabel;
        if (batchName && apiLabel) batchName.textContent = apiLabel;
        if (batchTime && apiLabel) batchTime.textContent = `half price, within ${within} hours`;
        if (batchInfo && apiLabel) batchInfo.title = batchTip(within);
      },
      thinking: () => (inputs.find((i) => i.checked) || inputs[0]).value,
      setThinking: (v) => inputs.forEach((i) => (i.checked = i.value === v)),
      batchApi: () => Boolean(batchInput && batchInput.checked),
      batchSend: () => (sendInputs.find((i) => i.checked) || { value: "paper" }).value,
      setBatch(api, send) {
        if (!batchInput) return;
        batchInput.checked = Boolean(api);
        if (send) sendInputs.forEach((i) => (i.checked = i.value === send));
        showSend();
      },
      onChange(fn) {
        inputs.forEach((i) => i.addEventListener("change", fn));
        sendInputs.forEach((i) => i.addEventListener("change", fn));
        if (batchInput) batchInput.addEventListener("change", fn);
      },
    };
  }

  /**
   * What the closed fold's line adds: Claude's thinking, and the Batch API when the AI has one
   * (`batchHours`: its limit, 0 when it has none) and it is ticked; nothing for the defaults.
   */
  function claudeExtras(isClaude, claude, batchHours) {
    if (!claude) return [];
    const out = [];
    const t = claude.thinking();
    if (isClaude && t !== "default") out.push(`thinking: ${t}`);
    if (batchHours && claude.batchApi()) {
      out.push(claude.batchSend() === "together" ? "one batch for all" : "one batch per paper");
    }
    return out;
  }

  /**
   * Keeps folds open or closed as they were last left: each `[details, key]` is put back when a
   * state was kept, and kept whenever it is opened or closed, by hand or by the page.
   */
  function rememberFolds(io, folds) {
    for (const [details, key] of folds) {
      const kept = io.layout ? io.layout.get(key) : null;
      if (kept !== null) details.open = kept;
      details.addEventListener("toggle", () => {
        if (io.layout) io.layout.set(key, details.open);
      });
    }
  }

  window.ZeReading = { el, info, when, mountHints, BATCH_APIS, mountPresets, mountHistory, mountAiChosen, applySettings, mountColumns, commentOf, settingsLine, rememberFolds, mountClaude, claudeExtras };
})();
