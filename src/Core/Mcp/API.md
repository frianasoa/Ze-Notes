# Ze-Notes for AI programs (MCP)

> **TL;DR** A small MCP server Ze-Notes runs on `http://127.0.0.1:23121/mcp`. An AI program on this
> computer, such as Claude Code, reads the papers of the collections you allow and proposes
> passages to highlight. They wait in the Reading pass window until you save them there, or, if you
> choose so, are highlighted at once. Off by default, and closed to every collection by default.

## Turning it on

Zotero settings › Ze Notes › **AI programs (MCP)**:

| Setting | Default | Meaning |
|---|---|---|
| Let AI programs connect | **off** | Off closes the port. |
| Collections allowed | *(none)* | Each one with the collections inside it. What is in the rest of the library is not read. |
| List whole library | **off** | On: all of My Library can be searched, for the papers' details alone. |
| Highlight without review | **off** | On: passages go into the PDF as they arrive, and a program can move those it sent to other columns and correct their page numbers. |
| Add and organise | **off** | On: references, PDFs and subcollections may be added within the collections allowed, and papers put in them or moved between them. |
| Correct references | **off** | On: corrections may be proposed for the fields, authors and editors of references in the collections allowed. They wait for your review. |
| Correct outside these collections | **off** | On: for every paper of My Library too. Needs the two switches Correct references and List whole library. |
| Corrections | | How many wait, and the window to review them. |
| Keep AI answers in a collection | **off** | On: each correction accepted is also kept as an item of the collection "Ze-Notes AI". |
| Connect a program | | Copies what Claude Code, Codex, Gemini CLI, VS Code, Cursor or LM Studio needs: a command, or text for its settings file. It holds the token. |
| Address | `http://127.0.0.1:23121/mcp` | For any other program: an MCP server over Streamable HTTP. |
| Token | generated | Sent as `Authorization: Bearer <token>`. After **Regenerate**, programs already connected are refused until they are given the new one. |
| Port | `23121` | Loopback only. |

A program that reads a paper may send its text to its AI provider. Allow only what may go there.

## Tools

| Tool | What it does |
|---|---|
| `status` | The collections allowed, and which switches are on. |
| `collections_list` | The allowed collections, with keys and numbers of papers. |
| `papers_list` | The papers of a collection, with those of the collections inside it, and the type of each. |
| `library_search` | Papers anywhere in My Library, by words of the title, people, year or DOI. With "List whole library" on. |
| `paper_details` | Everything filled in for papers, 50 at a time, with or without a PDF: type, people by role, every field, tags, collections; then the corrections waiting for review. |
| `paper_read` | The text of a paper's PDF, page by page, with the printed page numbers. Warns when the PDF is not numbered as the reference says, as an advance copy may be. |
| `table_read` | The Ze-Notes table of a collection. |
| `highlights_read` | A paper's highlights and notes, with their keys, and what became of earlier proposals. |
| `highlights_propose` | Sends passages, to review or to highlight at once, as you chose. `only_check` looks for the quotes and sends nothing. |
| `highlights_move` | Moves highlights a program sent to another column, 60 at a time. |
| `columns_rename` | Renames columns in all the papers of a collection, for the highlights a program sent. `only_check` counts them and changes nothing. |
| `labels_correct` | Gives the highlights a program sent the page numbers printed in the PDF. `only_check` lists them and changes nothing. |
| `item_add` | Adds a reference: from its DOI, ISBN, PMID or arXiv ID, which Zotero looks up, or from its details. |
| `ris_import` | Adds the references of an RIS file or text, 100 at a time, and gives their keys. `only_check` adds nothing. |
| `pdf_attach` | Adds a PDF on this computer to a reference that has none. |
| `collection_add` | Makes a collection inside one allowed, or gives the one of that name there is. |
| `papers_add` | Puts papers the library has already in an allowed collection, 100 at a time, and takes them out of none. |
| `papers_move` | Moves papers from one allowed collection to another, 100 at a time. |
| `item_update` | Proposes corrections of a reference, each with its source: its fields, and its authors, editors and others. |

Papers and collections are named `library/KEY`, as the lists give them. Types, fields and roles go by
Zotero's internal names (`thesis`, `publicationTitle`), the ones `item_add` takes, whatever language
Zotero is in. `paper_details` gives each field on one line and cuts one over 4,000 characters.

`highlights_propose` takes
at most 60 passages at a time. Each quote is looked for word for word with the reading pass's own
code (`Reading/locate.ts`); one that is not in the PDF is reported to the program, listed apart in
the window, and cannot be saved.

A note has a summary and, when you ask for them, a paraphrase and a translation. `parts` adds others
under names of your choice, such as `[[Keywords]]`: at most three names in a call, the same for all its
passages, never `Summary`, `Paraphrase` or `Translation`. An empty part is left out.

With **Group columns by namespace** on, `namespace` is put before every column of the call:
`Study1` makes `Results` the tag `Study1:Results`. A column that has one of your namespaces
already keeps it. A name not ticked in the settings is taken, and the program is told to ask you to tick it.

Batches sent at the same moment for one paper are taken one after the other (`Reading/turns.ts`), so
each is kept as its own pass and no passage is highlighted twice.

## Reviewing

Zotero shows a notice when proposals arrive. Open the PDF, right-click the page, **Ze-Notes ›
Reading pass…**; or right-click the collection the paper is in. The pass is marked "(through MCP)"
with the name the program gave itself, which Ze-Notes cannot verify.

With **Highlight without review** on, the highlights are in the PDF already and the same window is
where to take some out: tick them and **Delete**, or delete the whole pass with its
highlights. A highlight of a pass that you deleted, there or in the PDF, is not added again when a
program proposes the same words. Deleting the whole pass forgets that.

## Other columns

With **Highlight without review** on, `highlights_move` puts highlights in another column and
`columns_rename` renames whole columns, `Results` to `Study1:Results` for example. At once: the tag
`from` goes and `to` comes. The words, the comment and the other tags stay. The colour follows the
column, unless you had changed it. The passes in the Reading pass window follow too.

- **Yours are not moved**: a highlight you made, one from a reading pass of your own, one whose column
  you changed in Zotero. Nor are notes. They stay in the old column, and `columns_rename` counts the highlights.
- **Refused while the Reading pass window is open**, which would write the old column back.
- **The table's settings do not follow**: a renamed column starts with the default place, width and colours.
- `from` and `to` are whole tags, namespace included. A new namespace is still yours to tick in the settings.

## Page numbers

Zotero guesses the pages' numbers from the first pages of a PDF. When it cannot, it takes those stored
in the PDF or counts from 1, and an archive's cover sheet then makes all of them wrong by one. Ze-Notes
reads the numbers printed on the pages instead, when at least half of the pages show them and they agree
with the pages of the reference. Otherwise Zotero's stay. Reading passes in Ze-Notes do the same.

With **Highlight without review** on, `labels_correct` corrects highlights made before, a paper at a time:
only those a program sent and whose number you have not changed. Yours are listed when they differ:
Zotero numbers a new highlight after the one before it, so they may have followed a wrong one. To correct
one, right-click the highlight, **Edit Page Number**. Refused when the pages do not show their numbers
clearly, and while the Reading pass window is open.

## Listing the whole library

With **List whole library** on, `library_search` and `paper_details` reach every paper of My Library,
those in no collection included. Group libraries and the trash are left out.

The collection "Ze-Notes AI", where Ze-Notes keeps what AI programs did, is never given to a program,
wherever you move it: not listed, searched or read, even inside a collection you allow.

- **Details only**: type, people, fields, tags, whether there is a PDF. The PDF, the notes and the
  highlights are refused, and a collection that is not allowed is not named.
- **`papers_add`** needs **Add and organise** too. Zotero keeps one record for a paper, whatever
  collections it is in: nothing is copied, and its notes and highlights show in both. Once in an
  allowed collection the paper can be read like the others there. No tool takes it out again.
- **A paper brought in this way is not corrected** by `item_update`, unless **Correct outside these
  collections** is on: other work may rest on it, and a program could otherwise correct any paper by adding it first. Ze-Notes keeps the list of them
  (`mcp-brought-in`). A paper that was in an allowed collection before is not on it.

## Adding and organising

With **Add and organise** on. Within the collections allowed only, and at once: there is no review.
Every reference added is tagged `added by AI`, to find it, check it or take it out.

- **What is there already is left out**: the same DOI, the same ISBN for a book, or the same title,
  first author and year, by whatever name the type has for them (a law's title is `nameOfAct`). Two works with different DOIs are two works. So an RIS can be imported again
  safely. One held outside the collections allowed is said to be there, without its key unless the library may be listed.
- **`only_check`** also says which new references look like one there is (a subtitle, another edition) or like an
  earlier one of the list, and which empty fields of a reference there already the RIS would fill. Nothing is
  filled in, and look-alikes are not left out. A long check comes in parts.
- **Collections** are made only inside one allowed, never at the top of the library.
- **A paper moved** goes out of the collection named and into the other, both allowed, with all it
  holds. Its other collections stay, and so does its date. The table of a collection includes those
  inside it, so sorting papers into subcollections leaves the table above whole; a subcollection's own
  table starts with its own order and colours of columns.
- **Links to files in an RIS are not followed.** PDFs are added one by one with `pdf_attach`.
- **A PDF** must be a file on this computer, by its full path, and a real PDF; network paths are
  refused. It is copied, so the original stays. Zotero's own rule names it, and the answer gives its
  first words, to see that it is the right paper.
- **ZotMoov**, when it moves new files by itself, files the PDF as it does any other. It makes a new
  attachment in place of the first, some seconds later. Reading passes are kept by the attachment's
  key, so the answer waits for that, at most 20 seconds past ZotMoov's own delay.

## Correcting references

With **Correct references** on. One reference a call. Nothing is changed in Zotero until you accept it.

- **To review**: the Ze-Notes menu, **Corrections…**, or **Review** in the settings. Each is accepted or
  refused by itself, or all at once.
- **Each change gives its source**: `source_url`, a web address, or `source_page`, a page of the paper's
  PDF. One without is refused. You open it from the window; Ze-Notes does not check what it says.
- **Each change gives the value there is now**, as `paper_details` does. If one is wrong, nothing is
  proposed. If you change the value after that, the correction can only be refused.
- **Outside the collections allowed**, only with the switch for it, and in My Library: no group. The window says
  where the paper is. The source must be a web address, as the program may not read the PDF.
- **What you refused** is not proposed again: the program is told so.
- **A person** keeps their place in the list; one given without `now` is added at the end. None is
  taken out. The people of a reference are accepted or refused together.
- **Not possible**: changing the type (Zotero can drop fields when it changes), tags, notes or files,
  or a field over 4,000 characters, which a program only reads in part.
- **To undo**: in the window, under Done, as long as the value is still the one accepted. Each reference
  corrected is tagged `corrected by AI`.
- **Where it is kept**: in Ze-Notes' own database, on this computer. With **Keep AI answers in a collection**, what
  you accept is also an item, with the old values and the source, which Zotero syncs.

## Why it is apart from the browser bridge

The bridge (23120) serves web pages by origin, and its pairing token lets a local program write
highlights directly, anywhere. This server has its own switch, port, token and list. It writes a
highlight only when you turned the review off, only for words found in the PDF, and always in a pass
you can undo. It adds and moves papers, and proposes corrections of references, each only
with a switch of its own. No tool deletes a paper, a file, a note or a highlight. A request that carries an `Origin`, as a web
page's does, is always refused.

## Limits

- A scan without a text layer cannot be read: run OCR first.
- An answer is cut at about 14,000 tokens and says how to go on.
- A request is at most 2 MB, in one piece (no chunked body). `GET` is refused: there is no stream.

| Answer | When |
|---|---|
| 401 | No token, or a wrong one |
| 403 | The request carries an `Origin` |
| 400 | The `Host` is not this server's |
| 404, 405 | Another path; a method other than `POST` |
| 411, 413 | No length given; over 2 MB |

## Files

`index.ts` the server and the functions for the settings · `protocol.ts` JSON-RPC · `tools.ts` the
tools · `library.ts` what is read from Zotero, limited to the allowed collections · `proposals.ts`
from passages to a pass · `accept.ts` saving a pass without review · `adding.ts` the tools that add ·
`editing.ts` the tool that proposes corrections · `changes.ts` how they are told · `connect.ts` what each program needs to connect ·
`status.ts` what is allowed · `printed.ts` the PDF's page numbers against the reference's · `labelling.ts` highlights' page numbers corrected ·
`add.ts` adding and moving · `near.ts` which works look alike · `args.ts` what the tools share ·
`prefs.ts` the settings · `text.ts` cutting long answers · `test/`.

Tests: `node --test src/Core/Mcp/test/*.mjs`
