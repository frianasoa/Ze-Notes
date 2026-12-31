# Ze Notes v2.1.0

Works with Zotero 7 to 11.

This version corrects the page numbers of reading passes, and lets the AI programs you connect do more with the highlights they sent.

## Page numbers in reading passes

When a PDF begins with a cover sheet, as those of archives often do, Zotero can number all its pages wrong by one. A reading pass now uses the numbers printed on the pages, when at least half of the pages show them and they agree with the pages of the reference. Otherwise it uses Zotero's, as before.

This is for new highlights. Those you already have keep their number. To correct one, right-click the highlight and choose **Edit Page Number**.

## AI programs (MCP)

- **Your own parts in a note**: besides the summary, paraphrase and translation, you can ask a program for up to three other parts, such as `[[Keywords]]`.
- **Move highlights to another column**: when your columns change during the work, a program can move the highlights it sent.
- **Rename a column** in all the papers of a collection, for example `Results` to `Study1:Results`. The new column starts with the default place, width and colours.
- **Correct the page numbers** of the highlights a program sent before.

Moving, renaming and correcting need **Highlight without review**, in **Settings → AI programs (MCP)**, and the **Reading pass** window must be closed. They change only what a program sent. Your own highlights stay as they are.

**Restart the AI programs** already connected, so that they see the new tools.

## Documentation

- The [documentation site](https://frianasoa.github.io/Ze-Notes/) has a new front page, and a guide in [English](https://frianasoa.github.io/Ze-Notes/guide) and [Japanese](https://frianasoa.github.io/Ze-Notes/guide-ja).

---

### If you are updating from v1.2.4

[v2.0.0](https://github.com/frianasoa/Ze-Notes/releases/tag/v2.0.0) also included:

- **A bar above the table**: **Columns**, **Filter**, **Sort**, **Export**, **Reload** and **Settings**.
- **Ask AI**: a panel to ask an AI about your notes, with numbered sources.
- **Merge duplicates…**, in the menu of a collection.
- Some tables show fewer columns at first. Click **Columns** to bring them back.
- API keys are protected. An older Ze Notes, or another computer, cannot read them.
