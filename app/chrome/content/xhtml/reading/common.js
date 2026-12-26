// Shared by the reading pass's two windows — AI zone (see src/Core/Reading/presets.ts).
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

  /**
   * Draws the saved settings into `list` and wires `saveButton`.
   *
   * `form.get()` returns the form as `{ aiId, ai, columns, instruction }`; `form.set(settings)`
   * puts a set into it. `say(text)` reports what happened.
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
            textContent: "None yet. Pin the form's settings, or a set used before, to have it in every Reading pass window.",
          }),
        );
        return;
      }
      for (const p of presets) {
        const use = el("button", { type: "button", className: "link", textContent: "Use" });
        const remove = el("button", { type: "button", className: "link", textContent: "Unpin" });
        use.addEventListener("click", () => {
          form.set(p);
          say(`"${p.name}" is in the form.`);
        });
        remove.addEventListener("click", async () => {
          if (!window.confirm(`Unpin "${p.name}"? It is no longer offered everywhere; passes made with it, and the lists of settings used, keep it.`)) return;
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
        say(`Pinned as "${kept.name}": it is offered in every Reading pass window.`);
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
    if (s.batchApi) extras.push(s.batchSend === "together" ? "Batch API, one batch for all" : "Batch API, one batch per paper");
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
        list.append(el("li", { className: "muted", textContent: isAnywhere ? "Nothing yet." : "Nothing yet: each Read adds its settings here." }));
        return;
      }
      for (const e of entries) {
        const use = el("button", { type: "button", className: "link", textContent: "Use" });
        const pinIt = el("button", { type: "button", className: "link", textContent: "Pin" });
        const drop = el("button", { type: "button", className: "link", textContent: "Forget" });
        use.addEventListener("click", () => {
          form.set(e);
          say(`The settings used ${new Date(e.used).toLocaleString()} are in the form.`);
        });
        pinIt.addEventListener("click", () => pin(e, (e.columns || []).join(", ")));
        drop.addEventListener("click", async () => {
          await io.forgetHistory(e, isAnywhere);
          reload();
        });
        const when = new Date(e.used).toLocaleString();
        list.append(
          el("li", {}, [
            el("span", { className: "preset-name", textContent: withWhere ? `${e.where} · ${when}` : when }),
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
   * Puts a set of settings into a window's form: the columns, the instruction, and the AI, by its
   * id when that AI is offered here, else by its name; when neither is offered the AI is left as it
   * is and that is said.
   */
  function applySettings(settings, { columns, instructionInput, comment, provider, usable, say, claude }) {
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
    if (!provider) return;
    const byId = usable.find((u) => u.id === settings.aiId);
    const byName = usable.find((u) => `${u.label} (${u.detail})` === settings.ai);
    const match = byId || byName;
    if (match) provider.setValue(match.id);
    else if (settings.ai) say(`${settings.ai} is not set up here; the AI was left as it was.`);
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

  const THINKING_TIP = [
    "How much Claude reasons before it answers. Offered for Claude only.",
    "Thinking is billed as output tokens, on every part of every paper: more thinking costs more and takes longer.",
    "It can help with a subtle instruction (gaps, contradictions, a method only described in passing); to pick out plainly stated findings it is rarely needed.",
    "With thinking on, each request is allowed at least 8,000 (light), 16,000 (medium) or 32,000 (deep) output tokens, the thinking included, even when your maximum for Claude in Ze-Notes' settings is lower.",
  ];

  const THINKING_CHOICES = [
    {
      value: "default",
      label: "Model's default",
      tip: "Sends no thinking setting, as Ze-Notes always has. Claude 4.6 to 4.8 then answer without thinking; Claude 5 and later think by default at their own effort, and some cannot be told not to think.",
    },
    {
      value: "light",
      label: "Light",
      tip: "Adaptive thinking at low effort: Claude thinks briefly, or not at all when a part is easy. The cheapest way to turn thinking on. (Models before Claude 4.6: a budget of 2,048 thinking tokens.)",
    },
    {
      value: "medium",
      label: "Medium",
      tip: "Adaptive thinking at medium effort. (Models before Claude 4.6: a budget of 6,000 thinking tokens.)",
    },
    {
      value: "deep",
      label: "Deep",
      tip: "Adaptive thinking at high effort: the most careful, the slowest and the costliest; the thinking can be several times longer than the answer. (Models before Claude 4.6: a budget of 16,000 thinking tokens.)",
    },
  ];

  const BATCH_TIP = [
    "Sends the ticked papers through the AI's batch API instead of asking part by part: one batch per paper, or one for all (see below). Offered for Claude, OpenAI and Gemini; DeepSeek and Custom AIs have none here.",
    "Half the price, with each of the three: input and output tokens both cost 50% less.",
    "Not immediate. Claude: most batches end within an hour, all within 24 hours. OpenAI: within 24 hours. Gemini: aimed at 24 hours, expired after 48. Parts not answered in time expire.",
    "You can close this window, or Zotero: the batch is kept. Its answers are read, checked against the PDFs and kept as passes while a Reading pass window for papers is open (from any collection), which looks every minute.",
    "Each sending keeps its own settings (AI and model, columns, instruction, comments, thinking): changing the form, or sending another collection meanwhile, does not change a batch already sent.",
    "Stop, while the papers are being read: with one batch for all, nothing is sent; with one batch per paper, the papers already sent stay sent. Once sent, Cancel stops the parts not yet answered; those already answered are billed and kept.",
    "A part whose answer is cut off is asked again directly, at the usual price.",
    "Answers are kept 29 days by Claude, 30 days by OpenAI, 6 weeks by Gemini.",
    "A batch is limited in size: Gemini takes about 20 MB of text in one batch, so a large collection is better sent one batch per paper there.",
  ];

  const SEND_CHOICES = [
    {
      value: "paper",
      label: "One batch per paper",
      tip: "Each paper is sent as a batch of its own as soon as it has been read, and its answers are read as soon as its batch ends: papers finish one by one, and a slow part holds back only its own paper. Same half price.",
    },
    {
      value: "together",
      label: "One batch for all",
      tip: "Every ticked paper is read first, then all are sent as one batch. Claude gives the answers only when the whole batch has ended, so they come all together, when the slowest part is done. Same half price.",
    },
  ];

  const tipList = (lines) => el("ul", {}, lines.map((line) => el("li", { textContent: line })));

  /**
   * The Claude-only settings, shown while Claude is the AI chosen: thinking as radio buttons, and
   * in the batch window the Batch API's tick box. Each says what it does and costs in a tooltip,
   * and under "What do these mean?" for when a tooltip does not show.
   *
   * `parts` holds the fieldset (`box`), the radios' container (`thinking`), the explanation's box
   * (`hint`) and its toggle (`hintToggle`), and the batch tick box and its label when there is one.
   */
  function mountClaude(parts, current) {
    const { box, thinking, hint, hintToggle, hintBox, batchBox, batchName, batchInput, batchLabel, batchSend } = parts;
    box.querySelector("legend").title = THINKING_TIP.join("\n\n");
    const inputs = THINKING_CHOICES.map((choice) => {
      const input = el("input", { type: "radio", name: "thinking", value: choice.value, checked: choice.value === current.thinking });
      const label = el("label", { title: choice.tip }, [input, el("span", { textContent: choice.label })]);
      thinking.append(label);
      return input;
    });
    if (!inputs.some((i) => i.checked)) inputs[0].checked = true;
    thinking.title = THINKING_TIP.join("\n\n");

    const sections = [el("p", { className: "label", textContent: "Thinking" }), tipList(THINKING_TIP)];
    sections.push(
      el(
        "dl",
        {},
        THINKING_CHOICES.flatMap((c) => [el("dt", { textContent: c.label }), el("dd", { textContent: c.tip })]),
      ),
    );
    if (batchInput) {
      batchInput.checked = Boolean(current.batchApi);
      batchLabel.title = BATCH_TIP.join("\n\n");
      sections.push(el("p", { className: "label", textContent: "Batch API" }), tipList(BATCH_TIP));
      sections.push(
        el(
          "dl",
          {},
          SEND_CHOICES.flatMap((c) => [el("dt", { textContent: c.label }), el("dd", { textContent: c.tip })]),
        ),
      );
    }
    // One batch per paper or one for all, offered while the Batch API is ticked.
    const sendInputs = batchSend
      ? SEND_CHOICES.map((choice) => {
          const input = el("input", { type: "radio", name: "batch-send", value: choice.value, checked: choice.value === current.batchSend });
          batchSend.append(el("label", { title: choice.tip }, [input, el("span", { textContent: choice.label })]));
          return input;
        })
      : [];
    if (sendInputs.length && !sendInputs.some((i) => i.checked)) sendInputs[0].checked = true;
    const showSend = () => {
      if (batchSend) batchSend.hidden = !(batchInput && batchInput.checked);
    };
    showSend();
    if (batchInput) batchInput.addEventListener("change", showSend);
    hint.replaceChildren(...sections);
    hintToggle.addEventListener("click", () => {
      hint.hidden = !hint.hidden;
      hintToggle.textContent = hint.hidden ? "What do these mean?" : "Hide the explanation";
    });

    return {
      /**
       * Thinking shown for Claude only; the Batch API for an AI that has one (`apiLabel`: "Claude's
       * Batch API"), with the explanation while either is shown.
       */
      show(isClaude, apiLabel) {
        box.hidden = !isClaude;
        if (batchBox) batchBox.hidden = !apiLabel;
        if (batchName && apiLabel) batchName.textContent = apiLabel;
        if (hintBox) hintBox.hidden = !(isClaude || apiLabel);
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
   * (`withBatch`) and it is ticked; nothing for the defaults.
   */
  function claudeExtras(isClaude, claude, withBatch) {
    if (!claude) return [];
    const out = [];
    const t = claude.thinking();
    if (isClaude && t !== "default") out.push(`thinking: ${t}`);
    if (withBatch && claude.batchApi()) {
      out.push(`Batch API, ${claude.batchSend() === "together" ? "one batch for all" : "one batch per paper"} (half price, within 24 h)`);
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

  window.ZeReading = { el, mountPresets, mountHistory, applySettings, mountColumns, commentOf, settingsLine, rememberFolds, mountClaude, claudeExtras };
})();
