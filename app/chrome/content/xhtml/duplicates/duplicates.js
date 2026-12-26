// The window that merges the copies of papers (see src/Core/Duplicates/index.ts).
//
// It holds no logic of its own: the controller finds the copies, compares them and merges. This shows a fold
// per paper, simple ones first, with what differs to choose from. Every text goes in through `textContent`.
/* global window, document */
(function () {
  "use strict";
  const io = window.arguments && window.arguments[0] && window.arguments[0].wrappedJSObject;
  const $ = (id) => document.getElementById(id);
  if (!io) {
    $("status").textContent = "This window has to be opened from Zotero's library.";
    return;
  }

  function el(tag, props, children) {
    const node = document.createElement(tag);
    Object.assign(node, props || {});
    for (const child of children || []) node.append(child);
    return node;
  }
  const say = (text) => ($("status").textContent = text);
  const count = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
  const messageOf = (e) => (e && e.message ? e.message : String(e));

  /** The papers on screen: what was found, and what has been chosen for each. */
  let cards = [];
  let busy = false;

  function setBusy(on) {
    busy = on;
    refresh();
  }

  function refresh() {
    const simple = cards.filter((card) => card.tick && !card.done);
    const ticked = simple.filter((card) => card.tick.checked).length;
    $("merge-ticked").disabled = busy || ticked === 0;
    $("merge-ticked").textContent = ticked ? `Merge the ${ticked} ticked` : "Merge the ticked";
    $("again").disabled = busy;
    for (const card of cards) card.button.disabled = busy || card.done;
  }

  /** "2 highlights, 1 note, 1 reading pass", or "" */
  const workOf = (copy) =>
    [
      copy.highlights.length && count(copy.highlights.length, "highlight"),
      copy.notes.length && count(copy.notes.length, "note"),
      copy.passes && count(copy.passes, "reading pass", "reading passes"),
    ]
      .filter(Boolean)
      .join(", ");

  /** What was written on a copy, to read before deciding. */
  function workCell(copy) {
    if (!workOf(copy)) return el("span", { className: "muted", textContent: "none" });
    const lines = [
      ...copy.highlights.map(({ text, comment, columns }) =>
        el("li", {}, [
          columns.length ? el("span", { className: "column", textContent: columns.join(", ") }) : "",
          el("q", { textContent: text }),
          comment ? el("div", { className: "muted", textContent: comment }) : "",
        ]),
      ),
      ...copy.notes.map((note) => el("li", { textContent: note })),
    ];
    return el("details", { open: lines.length <= 3 }, [
      el("summary", { textContent: workOf(copy) }),
      el("ul", {}, lines),
    ]);
  }

  const pdfCell = (copy) =>
    copy.pdfs.length === 0
      ? el("span", { className: "muted", textContent: "none" })
      : el(
          "div",
          {},
          copy.pdfs.map(({ name, hash }) =>
            el("div", { textContent: hash ? name : `${name} (not on this computer)`, className: "file" }),
          ),
        );

  /** Whether a copy takes part: it is kept, or merged. */
  const part = (card, id) => id === card.keep || card.merged.has(id);

  /** The table of one paper: a column per copy, and a choice in each row where they differ. */
  function choices(card, index) {
    const { paper } = card;
    const { copies } = paper;
    const body = el("tbody");
    const row = (label, cells, title) => {
      const th = el("th", { scope: "row", textContent: label, title: title || "" });
      if (title) th.append(el("span", { className: "info", textContent: " ⓘ" }));
      const tr = el("tr", {}, [th, ...cells.map((cell) => el("td", {}, [cell]))]);
      body.append(tr);
      return tr;
    };
    const radio = (name, checked, onChange, id, label) => {
      const input = el("input", { type: "radio", name: `${name}-${index}`, checked });
      input.dataset.choice = id;
      input.addEventListener("change", onChange);
      return el("label", { className: "pick" }, [input, el("span", { textContent: label })]);
    };

    row(
      "Keep",
      copies.map((copy) =>
        radio(
          "keep",
          copy.id === card.keep,
          () => {
            card.merged.add(card.keep);
            card.merged.delete(copy.id);
            card.keep = copy.id;
            card.chosen = {};
            draw(card, index, `keep/${copy.id}`);
          },
          `keep/${copy.id}`,
          copy.here ? "This one (in this collection)" : "This one",
        ),
      ),
      "The copy that stays. One in this collection is proposed, so that links to it stay good.",
    );
    row(
      "Merge into it",
      copies.map((copy) => {
        if (copy.id === card.keep) return el("span", { className: "muted", textContent: "kept" });
        const input = el("input", { type: "checkbox", checked: card.merged.has(copy.id) });
        input.addEventListener("change", () => {
          if (input.checked) card.merged.add(copy.id);
          else card.merged.delete(copy.id);
          draw(card, index, `merge/${copy.id}`);
        });
        input.dataset.choice = `merge/${copy.id}`;
        return el("label", { className: "pick" }, [input, el("span", { textContent: "Same paper" })]);
      }),
      "Untick one that is another paper, such as a chapter with the title of the article: it is left alone.",
    );
    for (const { field, values } of paper.differences) {
      // Of the copies that take part: the one chosen, else the one kept, else the first that has it
      const having = copies.map(({ id }) => id).filter((id) => part(card, id) && values.some(({ ids }) => ids.includes(id)));
      const first = having.find((id) => id === card.chosen[field]) || having.find((id) => id === card.keep) || having[0];
      const tr = row(
        io.nameOf(field),
        copies.map((copy) => {
          const value = values.find(({ ids }) => ids.includes(copy.id));
          if (!value) return el("span", { className: "muted", textContent: "empty" });
          if (!part(card, copy.id)) return el("span", { className: "muted", textContent: copy.fields[field] });
          return radio(field, copy.id === first, () => (card.chosen[field] = copy.id), `${field}/${copy.id}`, copy.fields[field]);
        }),
      );
      tr.className = "differs";
    }
    if (new Set(copies.map(({ kind }) => kind)).size > 1) {
      row(
        "Kind",
        copies.map((copy) => el("span", { textContent: copy.kind })),
      ).className = "differs";
    }
    row(
      "PDF",
      copies.map(pdfCell),
      paper.differentPdfs
        ? "Not the same files. Zotero makes one of two with the same text; else both stay with the paper."
        : "",
    ).className = paper.differentPdfs ? "differs" : "";
    row("Notes and highlights", copies.map(workCell), "All of them go to the copy kept, those with the same words too.");
    row(
      "Collections",
      copies.map((copy) =>
        el("div", {}, copy.collections.map((name) => el("div", { textContent: name }))),
      ),
      "The paper kept is then in all of them.",
    );
    row(
      "Added",
      copies.map((copy) => el("span", { textContent: copy.added.slice(0, 10) })),
    );
    row(
      "",
      copies.map((copy) => {
        const show = el("button", { type: "button", className: "link", textContent: "Show in Zotero" });
        show.addEventListener("click", () => io.show(copy.id).catch((e) => say(messageOf(e))));
        return show;
      }),
    );
    return el("div", { className: "scroll" }, [el("table", { className: "copies" }, [body])]);
  }

  /** Draws a paper's choices, again after one that changes the others; `focus` is the one just made. */
  function draw(card, index, focus) {
    const added = io.added(
      card.paper.copies.filter(({ id }) => part(card, id)),
      card.keep,
    );
    card.body.replaceChildren(
      choices(card, index),
      el("p", {
        className: "muted small",
        textContent: added.length ? `Empty in the copy kept, taken from another: ${added.join(", ")}.` : "",
      }),
      el("div", { className: "actions" }, [card.button, card.said]),
    );
    if (focus) [...card.body.querySelectorAll("input")].find((input) => input.dataset.choice === focus).focus();
  }

  async function merge(card) {
    card.said.className = "";
    card.said.textContent = "Merging…";
    try {
      await io.merge(card.paper.copies, card.keep, [...card.merged], card.chosen);
      card.done = true;
      card.fold.classList.add("done");
      card.fold.open = false;
      card.state.textContent = "merged";
      card.said.textContent = "";
      if (card.tick) card.tick.disabled = true;
      return true;
    } catch (e) {
      card.said.className = "problem";
      card.said.textContent = messageOf(e);
      card.fold.open = true;
      return false;
    }
  }

  function cardOf(paper, index) {
    const [first] = paper.copies;
    const merged = paper.copies.map(({ id }) => id).filter((id) => id !== paper.keep);
    const card = { paper, keep: paper.keep, merged: new Set(merged), chosen: {}, done: false };
    card.said = el("span", { role: "status" });
    card.state = el("span", { className: "muted", textContent: paper.reasons.join(" · ") || count(paper.copies.length, "copy", "copies") });
    card.button = el("button", { type: "button", textContent: "Merge this paper" });
    card.button.addEventListener("click", async () => {
      setBusy(true);
      const ok = await merge(card);
      setBusy(false);
      if (ok) said(1, 0);
    });
    const head = [
      el("span", { className: "label", textContent: first.title }),
      el("span", { className: "muted", textContent: ` ${first.source} · ` }),
      card.state,
    ];
    if (paper.reasons.length === 0) {
      card.tick = el("input", { type: "checkbox", checked: true, ariaLabel: `Merge ${first.title}` });
      card.tick.addEventListener("change", refresh);
      head.unshift(card.tick);
    }
    card.body = el("div");
    card.fold = el("details", { className: "accordion" }, [el("summary", {}, head), card.body]);
    draw(card, index);
    return card;
  }

  const said = (merged, failed) =>
    say(
      [
        merged && `${count(merged, "paper")} merged. ${io.canUndo ? "To take back the last merge: Edit › Undo in Zotero. " : ""}Reload the table to see it.`,
        failed && `${failed} not merged: see why in red.`,
      ]
        .filter(Boolean)
        .join(" "),
    );

  async function find() {
    setBusy(true);
    say("Looking for duplicates…");
    $("simple").replaceChildren();
    $("to-see").replaceChildren();
    try {
      cards = (await io.find()).map(cardOf);
      for (const card of cards) $(card.tick ? "simple" : "to-see").append(card.fold);
      say(cards.length ? "" : "No paper of this collection is twice in the library.");
    } catch (e) {
      cards = [];
      say(`The duplicates could not be looked for: ${messageOf(e)}`);
    }
    $("simple-box").hidden = !cards.some((card) => card.tick);
    $("to-see-box").hidden = !cards.some((card) => !card.tick);
    setBusy(false);
  }

  $("scope").textContent = io.title;
  document.title = `Merge duplicates: ${io.title} · Ze-Notes`;
  $("close").addEventListener("click", () => window.close());
  $("again").addEventListener("click", find);
  $("merge-ticked").addEventListener("click", async () => {
    setBusy(true);
    const ticked = cards.filter((card) => card.tick && card.tick.checked && !card.done);
    let merged = 0;
    for (const card of ticked) {
      say(`Merging ${merged + 1} of ${ticked.length}…`);
      if (await merge(card)) merged += 1;
    }
    setBusy(false);
    said(merged, ticked.length - merged);
  });
  find();
})();
