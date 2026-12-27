# Ze Notes

**Your Zotero highlights, in one table.** Tag what you highlight, and each tag becomes a column, with one row for each paper. Ze Notes is a free plugin that works inside Zotero, made for literature reviews.

**[Download](https://github.com/frianasoa/Ze-Notes/releases/latest)** · [Website](https://frianasoa.github.io/Ze-Notes/) · [Guide](https://frianasoa.github.io/Ze-Notes/guide.html) · [日本語](README-JA.md)

[![A passage is highlighted in a PDF and given a tag; the table opens with a column for each tag; the table is exported to Word](./docs/images/how-it-works.gif)](https://youtu.be/-k7j4ndPsRc)

*Click the picture for the full video (7 min). The papers shown are invented.*

## Installation

You need Zotero 7 to 11.

1. [Download](https://github.com/frianasoa/Ze-Notes/releases/latest) the `.xpi` file. If your browser tries to install it, right-click the link and choose "Save as".
2. In Zotero, open "Tools → Plugins" ("Add-ons" in some versions).
3. Drag the file onto that window, then restart Zotero.

## Your first table

1. Highlight a passage in a PDF of your library, and give the highlight a tag, such as `Method`. Notes can have tags too.
2. Right-click the collection of the paper and choose "Show notes".

The table opens in a tab, with a column "Method". [More first steps](https://frianasoa.github.io/Ze-Notes/guide.html#your-first-table)

## What you can do

- **[Work in the table](https://frianasoa.github.io/Ze-Notes/guide.html#work-in-the-table).** Edit notes; move, hide, color and resize columns; filter, sort and find words.
- **[Follow a larger review](https://frianasoa.github.io/Ze-Notes/guide.html#larger-reviews).** Group the columns of several studies, show subcollections in sections or tabs, and merge the papers that you have twice.
- **[Translate and read pictures](https://frianasoa.github.io/Ze-Notes/guide.html#translate-and-read-pictures).** Google or DeepL for quotes and notes, Tesseract for the text in pictures.
- **[Ask an AI](https://frianasoa.github.io/Ze-Notes/guide.html#ask-an-ai).** Ask about columns, papers or cells. Have a PDF read and choose which highlights to keep. Let an AI program work with the collections you allow.
- **[Save and share](https://frianasoa.github.io/Ze-Notes/guide.html#save-and-share).** Export to Word, Excel, a web page or Markdown, or send a collection to a co-researcher with Dropbox.

![Two columns are chosen and a question is typed in the Ask AI panel; a number in the answer leads to its source in the table](./docs/images/ask-ai.gif)

*Ask AI: each number in the answer leads to its source. The papers are invented, and the answer was prepared for this example.*

## Your data

- **Your notes and highlights stay in Zotero.** Ze Notes shows them and saves your changes there. If you remove it, they are still in your library.
- **AI is optional.** It works with your own API key (OpenAI, Gemini, DeepSeek, Claude or another service). What you ask about is sent to that service, which bills you: set a spending limit there.
- **API keys** are saved so that only your account on this computer can read them, where the computer allows it.

[Where everything is kept](https://frianasoa.github.io/Ze-Notes/guide.html#where-your-data-is)

## Videos

In English, with chapters.

| [![Ze-Notes for beginners](./docs/images/video-1.jpg)](https://youtu.be/-k7j4ndPsRc) | [![Ze-Notes for larger reviews](./docs/images/video-2.jpg)](https://youtu.be/iYhULAOvECs) | [![Ask AI about your notes](./docs/images/video-3.jpg)](https://youtu.be/FKo5hb5EwC0) |
|---|---|---|
| **For beginners** (7 min): install, first table, export | **For larger reviews** (9 min): folders, studies, duplicates, translation | **Ask AI about your notes** (9 min): API key, Ask AI, reading pass |

## Getting help

Look in the [guide](https://frianasoa.github.io/Ze-Notes/guide.html), which has a search, or [report an issue](https://github.com/frianasoa/Ze-Notes/issues) with your Zotero version, your operating system, and the steps to reproduce the problem.

## For developers

The plugin is written in TypeScript with React and bundled with esbuild.

```bash
git clone https://github.com/frianasoa/Ze-Notes.git
cd Ze-Notes
npm install
node commands/build.mjs
node commands/postbuild.mjs
```

This makes `app/chrome/core/engine.js`; `npm run dev` makes a development build. To install it, zip what is inside the `app` folder and name the file `zenotes.xpi`. (`npm run build` also calls a packaging script of the author, which is not in the repository.)

To connect another program to the tables: [browser bridge](src/Core/Bridge/API.md) for web pages, [MCP server](src/Core/Mcp/API.md) for AI programs.
