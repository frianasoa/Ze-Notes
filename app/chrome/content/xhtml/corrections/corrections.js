// The window of the corrections proposed for references (see src/Core/Corrections/window.ts).
//
// It holds no logic of its own: the controller finds them, says how each stands, and accepts, refuses or undoes.
// What a program wrote goes in through `textContent`, and a source is opened only by a click.
/* global window, document */
(function () {
  "use strict";
  const io = window.arguments && window.arguments[0] && window.arguments[0].wrappedJSObject;
  const $ = (id) => document.getElementById(id);
  if (!io) {
    $("status").textContent = "This window has to be opened from Zotero.";
    return;
  }

  /** Only the latest are drawn: the list of what was done grows for ever. */
  const MAX_DONE = 200;

  function el(tag, props, children) {
    const node = document.createElement(tag);
    Object.assign(node, props || {});
    for (const child of children || []) node.append(child);
    return node;
  }
  function say(text, problem) {
    $("status").textContent = text;
    $("status").className = problem ? "problem" : "";
  }
  const count = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
  const messageOf = (e) => (e && e.message ? e.message : String(e));
  const when = (date) => new Date(date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

  let papers = [];
  let busy = false;
  /** The papers folded by hand, to stay so when the list is drawn again. */
  const folded = new Set();

  function setBusy(on) {
    busy = on;
    for (const button of document.querySelectorAll("button.act, #accept-all, #again")) {
      button.disabled = on || button.dataset.off === "yes";
    }
  }

  /** Does something, then draws the list as it is now; the focus goes to what took the place of the button. */
  async function run(work, done) {
    if (busy) return;
    const places = () => [...document.querySelectorAll("button.act")].filter((b) => b.dataset.off !== "yes");
    const at = places().indexOf(document.activeElement);
    setBusy(true);
    let problem = "";
    let text = "";
    try {
      text = done(await work());
    } catch (e) {
      problem = messageOf(e);
    }
    await find();
    if (problem || text) say(problem || text, problem);
    const now = places();
    if (at >= 0) (now[Math.min(at, now.length - 1)] || $("close")).focus();
  }

  function button(label, off, why, work, done) {
    const node = el("button", { type: "button", className: "act", textContent: label, title: why || "" });
    node.dataset.off = off ? "yes" : "";
    node.addEventListener("click", () => run(work, done));
    return node;
  }

  const lines = (list, className) => el("div", { className }, list.map((line) => el("div", { textContent: line })));

  function sources(paper, change) {
    return el(
      "div",
      {},
      change.sources.map((source) => {
        const { text, title } = io.linkOf(source);
        const link = el("button", { type: "button", className: "link", textContent: text, title });
        link.addEventListener("click", () => io.openSource(paper, source).catch((e) => say(messageOf(e), true)));
        return el("div", {}, [link]);
      }),
    );
  }

  function table(rows, first) {
    const head = [
      ["field", first],
      ["", "Before"],
      ["", "Proposed"],
      ["source", "Based on"],
      ["decide", ""],
    ].map(([className, textContent]) => el("th", { scope: "col", className, textContent }));
    head[3].title = "Given by the program. Ze-Notes does not check that it says so: open it to see.";
    head[3].append(el("span", { className: "info", textContent: " ⓘ" }));
    return el("table", { className: "changes" }, [el("thead", {}, [el("tr", {}, head)]), el("tbody", {}, rows)]);
  }

  function row(paper, change, name, state, buttons) {
    const { before, after } = io.sides(change.before, change.after);
    return el("tr", {}, [
      el("th", { scope: "row" }, [name]),
      el("td", {}, [lines(before, "value"), state]),
      el("td", {}, [lines(after, "value new")]),
      el("td", {}, [sources(paper, change)]),
      el("td", {}, [el("div", { className: "buttons" }, buttons)]),
    ]);
  }

  const chosen = (proposal, change) => [{ proposal: proposal.id, field: change.field }];

  function acceptButton(paper, proposal, change) {
    const off = Boolean(paper.problem) || change.standing === "changed";
    return button(
      "Accept",
      off,
      off ? paper.problem || "Its value has changed since: it can only be refused." : "",
      () => io.accept(paper, chosen(proposal, change)),
      () => `${io.nameOf(change.field)} corrected. To take it back: Done, Undo.`,
    );
  }

  function waitingRow(paper, proposal, change) {
    let state = "";
    if (change.standing === "changed" && !paper.problem) {
      state = el("div", { className: "problem", textContent: `Changed since. Now: ${io.text(change.held)}` });
    } else if (change.standing === "there") {
      state = el("div", { className: "muted", textContent: "In Zotero already." });
    }
    const name = el("span", { textContent: io.nameOf(change.field) });
    return row(paper, change, name, state, [
      acceptButton(paper, proposal, change),
      button(
        "Refuse",
        false,
        "It is not proposed again.",
        () => io.refuse(paper, chosen(proposal, change)),
        () => `${io.nameOf(change.field)} refused.`,
      ),
    ]);
  }

  function waitingPaper(paper, proposals) {
    const place = `${paper.libraryID}/${paper.key}`;
    const parts = proposals.flatMap(({ proposal, changes }) => [
      el("p", { className: "by", textContent: `${proposal.ai} · ${when(proposal.date)}` }),
      table(
        changes.map((change) => waitingRow(paper, proposal, change)),
        "Field",
      ),
    ]);
    const show = el("button", { type: "button", className: "link", textContent: "Show in Zotero" });
    show.addEventListener("click", () => io.show(paper).catch((e) => say(messageOf(e), true)));
    const actions = [];
    if (paper.acceptable.length > 1) {
      const n = paper.acceptable.length;
      actions.push(
        button(
          `Accept these ${n}`,
          false,
          document.getElementById("accept-all").title,
          () => io.accept(paper, paper.acceptable),
          () => `${count(n, "correction")} made. To take one back: Done, Undo.`,
        ),
      );
    }
    actions.push(show);
    if (paper.problem) actions.push(el("span", { className: "problem", textContent: paper.problem }));
    const fold = el("details", { className: "accordion", open: !folded.has(place) }, [
      el("summary", {}, [
        el("span", { className: "label", textContent: paper.title }),
        el("span", { className: "muted", textContent: paper.credit ? ` ${paper.credit}` : "" }),
        paper.outside
          ? el("div", { className: "muted outside", textContent: `Outside the collections allowed, in ${paper.outside}` })
          : "",
      ]),
      ...parts,
      el("div", { className: "actions" }, actions),
    ]);
    fold.addEventListener("toggle", () => (fold.open ? folded.delete(place) : folded.add(place)));
    return fold;
  }

  const STATES = { accepted: "Accepted", refused: "Refused", undone: "Undone" };

  function doneRow({ paper, proposal, change }) {
    const name = el("div", {}, [
      el("div", { textContent: io.nameOf(change.field) }),
      el("div", { className: "muted small", textContent: paper.title }),
    ]);
    const state = el("div", {
      className: "muted small",
      textContent: `${STATES[change.state]} ${when(change.decided || proposal.date)} · ${proposal.ai}`,
    });
    const buttons = [];
    if (change.state === "accepted") {
      const off = Boolean(paper.problem) || change.standing !== "undoable";
      buttons.push(
        button(
          "Undo",
          off,
          off ? paper.problem || "Its value has changed since." : "Puts back what was there before.",
          () => io.undo(paper, chosen(proposal, change)),
          () => `${io.nameOf(change.field)} is as it was before.`,
        ),
      );
    } else if (change.state === "refused") {
      buttons.push(acceptButton(paper, proposal, change));
    }
    return row(paper, change, name, state, buttons);
  }

  function draw() {
    const waiting = [];
    const done = [];
    for (const paper of papers) {
      const proposals = [];
      for (const proposal of paper.proposals) {
        const changes = proposal.changes.filter(({ state }) => state === "waiting");
        if (changes.length) proposals.push({ proposal, changes });
        for (const change of proposal.changes) if (change.state !== "waiting") done.push({ paper, proposal, change });
      }
      if (proposals.length) waiting.push(waitingPaper(paper, proposals));
    }
    $("waiting").replaceChildren(
      ...(waiting.length ? waiting : [el("p", { className: "muted", textContent: "Nothing is waiting." })]),
    );
    done.sort((a, b) => String(b.change.decided).localeCompare(String(a.change.decided)));
    $("done-box").hidden = done.length === 0;
    $("done-count").textContent = done.length > MAX_DONE ? `the last ${MAX_DONE} of ${done.length}` : String(done.length);
    $("done").replaceChildren(table(done.slice(0, MAX_DONE).map(doneRow), "Field and paper"));

    const all = papers.reduce((n, { acceptable }) => n + acceptable.length, 0);
    $("accept-all").textContent = all ? `Accept all ${all}` : "Accept all";
    $("accept-all").dataset.off = all ? "" : "yes";
  }

  async function find() {
    setBusy(true);
    try {
      papers = await io.find();
      draw();
      say("");
    } catch (e) {
      say(`The corrections could not be read: ${messageOf(e)}`, true);
    }
    setBusy(false);
  }

  function saidOfAll({ changes, papers: n, left, failed }) {
    return [
      `${count(changes, "correction")} made in ${count(n, "paper")}.`,
      left && `${left} left for you to look at.`,
      failed.length && `Not done: ${failed.map(({ title, why }) => `${title} (${why})`).join("; ")}`,
    ]
      .filter(Boolean)
      .join(" ");
  }

  $("accept-all").addEventListener("click", () => {
    const some = papers.filter(({ acceptable }) => acceptable.length);
    const all = some.reduce((n, { acceptable }) => n + acceptable.length, 0);
    const outside = some.filter((paper) => paper.outside).length;
    const question = [
      `Accept ${count(all, "correction")} in ${count(some.length, "paper")}?`,
      outside && `${count(outside, "paper")} outside the collections allowed.`,
      "Each can be undone here.",
    ]
      .filter(Boolean)
      .join(" ");
    if (window.confirm(question)) run(() => io.acceptAll(), saidOfAll);
  });
  $("again").addEventListener("click", find);
  $("close").addEventListener("click", () => window.close());
  find();
})();
