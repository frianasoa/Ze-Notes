# Ze Notes

[日本語版 / Japanese version](README-JA.md)

A Zotero plugin that displays your notes and annotations in editable tables, for literature reviews done directly inside Zotero.

[![A passage is highlighted in a PDF and given a tag; the table opens with a column for each tag; the table is exported to Word](./docs/images/how-it-works.gif)](https://youtu.be/-k7j4ndPsRc)

*Highlight, give a tag, open the table, export it. Click the picture for the full video (7 min).*

## Table of Contents

1. [What is Ze Notes?](#what-is-ze-notes)
2. [Video Tutorials](#video-tutorials)
3. [Prerequisites](#prerequisites)
4. [Installation](#installation)
5. [Getting Started](#getting-started)
6. [The Table](#the-table)
7. [Translation](#translation)
8. [Generative AI](#generative-ai)
9. [OCR with Tesseract](#ocr-with-tesseract)
10. [PDF Reader Integration](#pdf-reader-integration)
11. [Export](#export)
12. [Sharing with Dropbox](#sharing-with-dropbox)
13. [How Your Data Is Stored](#how-your-data-is-stored)
14. [Building from Source](#building-from-source)
15. [Getting Help](#getting-help)

---

## What is Ze Notes?

Ze Notes helps you manage and visualize your Zotero notes and annotations in tables. It is useful if you intend to make a systematic review directly in Zotero using notes and annotations from your attachments. Each collection gets its own table: rows are your items, columns are your tags, and cells hold the notes and annotations carrying those tags. You can edit notes right in the table or add new ones.

Your notes and annotations stay in Zotero. Ze Notes reads them, displays them, and writes your edits back through Zotero itself. There is no separate copy of your research data to maintain.

Beyond note management, the plugin can:

- Group the columns of several studies, and show the papers of each subcollection apart
- Merge the papers that you have twice, with their notes and highlights
- Translate notes and annotations with Google or DeepL
- Ask an AI about a cell, a row, a column, the whole table, or a selected part of a cell, with answers that lead back to their sources
- Have an AI read a PDF and propose highlights, which you review before they are saved
- Let an AI program on your computer, such as Claude Code, work with the collections you allow (MCP)
- Turn images in your annotations and notes into text with Tesseract OCR, with optional AI correction of the result
- Export the table as DOCX, XLSX, XLS, HTML, or Markdown

Translation and AI also work from inside the Zotero PDF reader.

---

## Video Tutorials

In English, with chapters:

| Video | What it shows |
|-------|---------------|
| [Ze-Notes for beginners](https://youtu.be/-k7j4ndPsRc) (7 min) | **Start here.** Install Ze-Notes, make your first table, arrange it, and export it to Word |
| [Ze-Notes for advanced users](https://youtu.be/iYhULAOvECs) (9 min) | Several folders or studies in one table, papers that you have twice, translation, OCR, sharing with Dropbox |
| [Ask AI about your notes](https://youtu.be/FKo5hb5EwC0) (9 min) | An API key, "Ask AI", the reading pass, AI programs, the browser bridge |

---

## Prerequisites

**Required:**

- Zotero 7 to 11 (minimum 7.0.0-beta.70)

**Optional, depending on the features you want:**

- A [Tesseract](https://tesseract-ocr.github.io/tessdoc/Downloads.html) installation for OCR
- API keys for the translation and AI services you plan to use (DeepL, OpenAI, Gemini, DeepSeek, Claude, or a custom provider).

---

## Installation

▶ Video: [Install Ze-Notes](https://youtu.be/-k7j4ndPsRc?t=47)

1. Go to the release page: https://github.com/frianasoa/Ze-Notes/releases/
2. Download the latest `.xpi` file. If your browser tries to install it and fails, right-click the link and choose "Save as".
3. In Zotero, open "Tools → Add-ons" (or "Plugins", depending on your Zotero version).
4. Drag the `.xpi` file onto that window. Alternatively, click the gear icon in the top right corner, choose "Install Add-on From File", and select the file.
5. Restart Zotero.

For more on Zotero plugins in general, see https://www.zotero.org/support/plugins

---

## Getting Started

▶ Video: [Your first table](https://youtu.be/-k7j4ndPsRc?t=81)

1. In Zotero, keep your files in collections (folders).
2. Add notes to an item, or annotations and annotation comments to an attached file. Add tags to the notes or annotations. The tags become your table columns.
3. Right-click the collection and choose "Show notes". The same action is available under "Tools → Ze Notes → Show notes", and it also works with a group or a whole library selected.
4. A tab opens with a table containing your notes and annotations.

![A table with a row for each paper and a column for each tag; the bar at the top left, "Ask AI" at the top right](./docs/images/screenshot-main-01.png)

A bar at the top left of the table has what you need most: Columns, Filter, Sort, Export, Reload and Settings. "Reload" turns blue when something changed in Zotero that the table does not show yet, such as a new highlight. Two context menus do the rest:

- **Cell context menu.** Right-click a cell for actions on its content: show the entry, edit the note, edit the annotation comment, create or delete a note, translate, run an AI prompt, OCR an image, show the attached file.
- **Heading context menu.** Right-click a column heading for actions on the table in general: sorting, hiding and showing columns and rows, export, Dropbox, settings.

Settings are available under "Edit → Settings" or "Tools → Ze Notes → Show settings", and from the table: "Settings" in the bar or the heading context menu.

---

## The Table

▶ Video: [Arrange the table](https://youtu.be/-k7j4ndPsRc?t=252)

**Editing.** Edit notes and annotation comments directly in the table. You can also create new notes from the cell context menu and delete the ones you no longer need.

**Layout.** Drag columns to reorder them, resize column widths, and hide or unhide columns and rows. Hidden rows and columns are remembered per collection. A "Reset default widths" action in the heading context menu restores the original column widths. Notes and annotations without tags go to an "Untagged" column, and you can change that label in the settings. Zotero's own columns have readable names, such as "Book title", in Word files too; the other exports keep the stored names (`bookTitle`) unless you choose otherwise in the settings.

**Filtering.** "Filter" in the bar, or "Filter data" in the heading context menu, switches the table between showing all items, only those with notes or highlights, or only those without.

**Sorting.** Sort by column, ascending or descending, and combine several columns through the table sort dialog. The "Display" choice in the table display settings also has the layouts of the previous versions, and you can keep the column sorter always visible if you prefer.

**Appearance.** Set a background color and a text color per column, and add a prefix or suffix to column headings.

**Several studies.** When a collection serves several studies, put the name of the study before a colon in your tags, such as `Study1:Results`. The table can then show the columns of each study together ([documentation](https://frianasoa.github.io/Ze-Notes/guide.html#namespaces), [video](https://youtu.be/iYhULAOvECs?t=137)).

**Subcollections.** The papers of the subcollections can be in one list, in sections, or in tabs ([documentation](https://frianasoa.github.io/Ze-Notes/guide.html#subcollections), [video](https://youtu.be/iYhULAOvECs?t=79)).

**Papers that you have twice.** "Merge duplicates", in the context menu of a collection or of a heading, finds them and puts their notes and highlights together ([documentation](https://frianasoa.github.io/Ze-Notes/guide.html#merge-duplicates), [video](https://youtu.be/iYhULAOvECs?t=203)).

**Parts of a comment.** Write `[[Summary]]` in a comment or a note, then your text below: each part has its own small title in the table ([documentation](https://frianasoa.github.io/Ze-Notes/guide.html#parts-of-a-comment), [video](https://youtu.be/iYhULAOvECs?t=38)).

**Search.** A find bar lets you search the table text.

**Keyboard shortcuts:**

| Shortcut | Action |
|----------|--------|
| Ctrl+F | Open the find bar |
| Enter / F3 | Next match |
| Shift+Enter / Shift+F3 | Previous match |
| Escape | Close the find bar |
| Ctrl+Plus | Zoom in |
| Ctrl+Minus | Zoom out |

---

## Translation

▶ Video: [Translate a quote](https://youtu.be/iYhULAOvECs?t=285)

Ze Notes can translate notes, annotations, and annotation comments with two services:

- **Google Translate.** Works without a key. If you provide a Cloud Translation API key in the settings, the plugin uses it; otherwise it falls back to the free endpoint.
- **DeepL.** Requires a DeepL API key.

Set the target language and any keys in the settings. Once configured, the translation actions appear in the context menu of the table and in the PDF reader.

---

## Generative AI

▶ Video: [Ask AI about your notes](https://youtu.be/FKo5hb5EwC0)

Set up your AIs in the settings, under "My AIs": OpenAI, Gemini, DeepSeek, Claude, or another service that you describe yourself (Custom). You need an API key from the service, and you can have several AIs of the same service, each with its own model and prompts.

**Ask AI.** A button at the top right of the table opens a panel beside it. Click a column, a paper, a cell or the whole table, and write your question. The numbers in the answer lead to its sources in the table, and an answer can be saved as a note.

![Two columns are chosen and a question is typed in the Ask AI panel; a number in the answer leads to its source in the table](./docs/images/ask-ai.gif)

*The papers are invented, and the answer was prepared for this example.*

**Prompts from the menus.** The context menus run a ready-made prompt on a single cell, a row, a column, the entire table, or just the part of a cell you selected. An "AI data settings" dialog, next to the AI actions, lets you choose which parts of your data (quotes, sources, author, and the individual tags and annotation parts) are sent. The selection is remembered per collection.

**Reading pass.** An AI reads a PDF, or those of a collection, and proposes passages to highlight, each with a column and a comment. Every quote is checked against the PDF, and nothing is added until you save it.

**AI programs (MCP).** A program on your computer, such as Claude Code, can read the collections you allow and propose highlights, new references and corrections. Off by default.

See the [guide](https://frianasoa.github.io/Ze-Notes/guide.html#my-ais) for each of them, and for a working example of a Custom service.

**A note on keys and cost.** API keys are saved on your machine, protected so that only your account on this computer can read them. What you ask is sent to the service you chose. Usage is billed by the provider, not by Ze Notes, so keep an eye on your provider dashboard and set spending limits there.

---

## OCR with Tesseract

▶ Video: [Read the text in a picture](https://youtu.be/iYhULAOvECs?t=347)

If Tesseract is installed on your machine, Ze Notes can turn images in your annotations and notes into text.

1. Install Tesseract: https://tesseract-ocr.github.io/tessdoc/Downloads.html
2. Ze Notes looks for the Tesseract executable in the usual locations on Windows, Linux, and macOS. If you installed it somewhere else, set the path in the settings.
3. Choose the recognition language from the available language list.

An OCR action then appears in the context menu for annotation images and note images.

**AI correction.** OCR output is rarely perfect. One of your AIs can correct it, while keeping the original language and structure of the text: choose it in the settings, under "Correction AI Model" ([video](https://youtu.be/FKo5hb5EwC0?t=252)). The text is sent to the company of this AI, the picture is not, so compare the result with the picture.

![Tesseract settings: language, executable path and correction AI model](./docs/images/settings-tesseract.png)

---

## PDF Reader Integration

Some actions are available directly in the Zotero PDF reader, from the context menu on highlighted text:

- Translate the highlight with Google or DeepL
- Run an AI prompt on the highlight, with OpenAI or an AI that you added under a name of its own in "My AIs"

The result is appended to the annotation comment, under a `[[Title]]` marker that identifies which service produced it.

A right-click on a page also has "Ze-Notes → Reading pass…": see [Generative AI](#generative-ai).

---

## Export

▶ Video: [Export the table](https://youtu.be/-k7j4ndPsRc?t=340)

When you finish, click "Export" in the bar above the table, or choose it from the heading or cell context menu. Choose the kind of file:

- Microsoft Word (`.docx`), in one file or one for each paper (`.zip`)
- Microsoft Excel (`.xlsx` and the older `.xls`); `.xlsx` keeps the text only, not the pictures
- HTML/XHTML (`.html`, `.xhtml`)
- Markdown (`.md`)

Two tabs say what goes in the file:

- **What goes in the file.** The quotes, their sources, and the parts of your notes and comments: all of them, or those you tick. The (i) beside a line explains it.
- **Advanced settings.** Remove table styles, highlights, icons, main and sub legends, filter out empty elements, and optionally create a folder for linked resources next to the exported file.

In Word, the table fills the width of the page, which is turned sideways above four columns; a large picture is made as wide as its column. The files look like the table on the screen: without icons and frames, unless the display is "Boxes" (Settings, Display).

Click "Export" and pick a file name. The exported file opens when the export finishes. The kind of file and what goes in it are remembered per collection.

---

## Sharing with Dropbox

▶ Video: [Send a collection to a co-researcher](https://youtu.be/iYhULAOvECs?t=404)

With a Dropbox app of your own ([how to make one](https://frianasoa.github.io/Ze-Notes/guide.html#dropbox)), two actions appear in the heading context menu:

- **Upload to Dropbox.** Exports the current collection, including notes, attachments, and annotations, zips it, and uploads it to Dropbox, for the co-researcher whose Zotero user name or e-mail address you type. The dialog shows the number of attachments, the total size, and an estimated processing time you can tune with an export speed slider.
- **Download from Dropbox.** Lists the files that were sent to your Zotero user name, or to another name that you type. Downloading a file adds its papers to the selected collection, with their notes and highlights. It is a copy: downloading twice adds the papers twice.

You can also export your Dropbox settings to an encrypted file and send it to your co-researchers, together with the password generated at export time. They can then load the file from their own settings instead of setting everything up from scratch, and sign in to Dropbox once.

---

## How Your Data Is Stored

- **Notes and annotations** live in Zotero, as always. Ze Notes does not move or duplicate them.
- **Plugin settings** are kept in a small SQLite database separate from Zotero. This includes your API keys and your per-collection table preferences (column order, hidden rows and columns, colors, sort order, export options).
- **API keys and tokens** are saved so that only your account on this computer can read them, where the computer allows it. On another computer, type them again.
- **Chats with "Ask AI"** are kept in the same database. If you choose so in the settings, the answers are also kept in Zotero, in the collection "Ze-Notes AI".
- **Settings do not sync** between computers logged in with the same Zotero account, because they are outside the Zotero database. The encrypted export and import described above is currently available for Dropbox settings.

---

## Building from Source

The plugin is written in TypeScript with React and bundled with esbuild.

```bash
git clone https://github.com/frianasoa/Ze-Notes.git
cd Ze-Notes
npm install
node commands/build.mjs
node commands/postbuild.mjs
```

This makes a minified bundle in `app/chrome/core/engine.js`; `npm run dev` makes a development build. To install it, zip what is inside the `app` folder and name the file `zenotes.xpi`. (`npm run build` also calls a packaging script of the author, which is not in the repository.)

---

## Getting Help

- **Documentation:** https://frianasoa.github.io/Ze-Notes/
- **Videos:** [the list above](#video-tutorials)
- **Report an issue:** https://github.com/frianasoa/Ze-Notes/issues

When reporting an issue, please include your Zotero version, your operating system, and the steps to reproduce the problem.
