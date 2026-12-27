// The settings' "API keys" section (parts/keys.xhtml): how the keys are saved (see src/Core/KeyStore.ts).
/* global window, document, Zotero */
window.ZeNotes_Keys = {
  core() {
    return Zotero.AppBase.Engine.Core;
  },

  async init() {
    if (!this.core().ZPrefs.keystates) {
      // The pane's files are served as they are, the engine only once built.
      this.say("keys-status", "This part needs the rebuilt plugin.");
      return;
    }
    await this.refresh();
  },

  /** Says how the keys are saved. Never fails: it is also called after another setting is saved. */
  async refresh() {
    const asked = {};
    this.asked = asked;
    try {
      const { ZPrefs, Ai } = this.core();
      const works = await ZPrefs.canprotect();
      const keys = await ZPrefs.keystates();
      const states = [...keys, ...(await Ai.CustomAI.keystates())];
      // Asked again meanwhile: that answer counts.
      if (this.asked === asked) this.draw(works, keys, states);
    } catch (e) {
      Zotero.log("ZeNotes keys settings: " + e);
      if (this.asked === asked) this.say("keys-status", "The saved keys could not be checked.");
    }
  },

  say(id, text) {
    const line = document.getElementById(id);
    if (line) line.textContent = text;
  },

  draw(works, keys, states) {
    const names = (state) => states.filter((key) => key.state === state).map((key) => key.name);
    const old = names("old");
    const unreadable = names("unreadable");

    let status = "Not available on this computer: keys are saved in the older form.";
    if (works) {
      status = old.length
        ? "Not protected yet: " + old.join(", ") + "."
        : "On: keys are protected by this computer.";
    }
    this.say("keys-status", status);
    this.say(
      "keys-unreadable",
      unreadable.length
        ? "Saved, but cannot be read here: " +
            unreadable.join(", ") +
            ". Unlock this computer's key store and open the settings again, or type them again (for a token, use Regenerate)."
        : "",
    );
    document.getElementById("keys-protect").hidden = !works || !old.length;

    for (const field of document.querySelectorAll('input[type="password"][data-key]')) {
      const found = keys.find(({ key }) => key === field.dataset.key);
      field.placeholder = found?.state === "unreadable" ? "Saved, but cannot be read here" : "";
    }
  },

  async protect() {
    const button = document.getElementById("keys-protect");
    button.disabled = true;
    this.say("keys-result", "");
    const { ZPrefs, Ai } = this.core();
    let done = 0;
    let failed = [];
    let stopped = false;
    for (const part of [ZPrefs, Ai.CustomAI]) {
      try {
        const result = await part.protectkeys();
        done += result.done;
        failed = failed.concat(result.failed);
      } catch (e) {
        Zotero.log("ZeNotes keys settings: " + e);
        stopped = true;
      }
    }
    let text = done + (done === 1 ? " key" : " keys") + " protected.";
    if (failed.length) text += " Not protected, and kept as before: " + failed.join(", ") + ".";
    if (stopped) text += " Some could not be done, and are kept as before. Try again later.";
    this.say("keys-result", text);
    button.disabled = false;
    await this.refresh();
  },
};
