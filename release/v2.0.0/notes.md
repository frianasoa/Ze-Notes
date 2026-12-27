# Ze Notes v2.0.0

Works with Zotero 7 to 11.

This version has a clearer table, a panel to ask an AI about your notes, and video tutorials. Your notes and highlights stay in Zotero, as before. Please read [Before you update](#before-you-update).

## Video tutorials

- [Ze-Notes for beginners](https://youtu.be/-k7j4ndPsRc): start here
- [Ze-Notes for advanced users](https://youtu.be/iYhULAOvECs)
- [Ask AI about your notes](https://youtu.be/FKo5hb5EwC0)

The [documentation](https://frianasoa.github.io/Ze-Notes/) is up to date, and its sections link to their part of the videos.

## The table

- **A bar at the top**: **Columns**, **Filter**, **Sort**, **Export**, **Reload** and **Settings**. **Reload** turns blue when something changed in Zotero that the table does not show yet.
- **A new display, Flat**, with a line beside each note and highlight in place of the frames. The older ones are in **Settings → Table display → Display**.
- **"9 of 12 papers"** beside the title says when some are hidden. Click it to see them all.
- **Subcollections** in one list, in sections or in tabs.
- **Several studies in one collection**: with tags such as `Study1:Results`, the columns of each study can be grouped under its name. Turn it on in **Settings → Namespaces**.
- **Readable column names**, such as "Book title" in place of `bookTitle`, on the screen and in Word. Zotero's technical columns are hidden at first.
- The title and source of a paper stay in sight when you scroll. Dark mode is easier to read. Large tables are faster.

## Merge duplicates

Right-click a collection and choose **Merge duplicates…** to find its papers that are in your library more than once. Those with no difference are merged together. For the others, you choose the copy to keep and the right details. Notes, highlights and tags go to the copy kept, and the other copies go to Zotero's trash.

## Ask AI

- **Ask AI**, at the top right of the table, opens a panel. Click columns, papers or cells, and write your question.
- The numbers in an answer are its sources: click one to see the highlight or the note in the table. An AI can be wrong, so check them.
- **Save as note** keeps an answer in Zotero, with links to its sources.
- Before you send, the panel says about how much text goes to the AI. Your own API key is used, and the service bills you.

## AI settings

- **My AIs** has all your AIs in one table: OpenAI, Gemini, DeepSeek, Claude or another service. You can add the same service several times, with other models and prompts.
- **API keys** are now saved so that only your account on this computer can read them. For keys saved earlier, click **Protect my keys now**.

## Reading pass

- For several papers, **Half price** is beside the button that sends them (Claude, OpenAI and Gemini).
- The first columns proposed are now Method, Findings and Limits.
- Answers already paid for are kept when something fails, such as a paper that cannot be read or saved.

## AI programs (MCP)

- **Corrections wait for your review.** A program gives a source for each one, and you accept or refuse it in **Tools → Ze Notes → Corrections…**. In v1.2.4, references were changed at once. What you accepted can be undone.
- **List whole library** lets a program search My Library and see the details of the papers, but not the PDFs, notes or highlights. Off by default.
- **Connect a program** has what Claude Code, Codex, Gemini CLI, VS Code, Cursor and LM Studio need.
- **Keep AI answers in a collection** also saves answers and accepted corrections in the collection "Ze-Notes AI". Off by default.

## Export

- In Word, the table fits the page, pictures fit their column, and the titles are repeated on each page.
- Exported files look like the table on the screen.
- You choose the kind of file first, and it is remembered for each collection.

## Fixes

- **Dropbox:** an upload could send the wrong collection, or leave out some PDFs. If you shared a collection this way, please send it again. Large files, and names with "/", now work too. After you sign in once, Ze Notes keeps its access.
- **Delete note** moves the note to Zotero's trash. Before, it was erased.
- My Library and groups now show the papers that are in no collection.
- Titles of laws, court cases and emails are no longer empty.
- A translation or an AI answer that cannot be saved where it belongs is kept, or can be copied.
- Errors of the AI and translation services are told in plain words.
- In Zotero 11, the Ze Notes actions on a highlight in the PDF reader work again. They were greyed out.
- When Zotero's window is closed and opened again while Zotero keeps running, as on a Mac, the Ze Notes menus are still there and the table opens.
- **Keyboard on a Mac:** Cmd+F, Cmd+Plus and Cmd+Minus work in the table, and the menus say "Cmd".
- **Text recognition (Tesseract):** the list of languages is no longer empty with some installations, such as Homebrew's on a Mac.
- The table shows your changes when you close a note or the settings with the keyboard (Ctrl+W, or Cmd+W on a Mac).

## Before you update

- **Your API keys do not go back.** Keys protected by this version cannot be read by an older Ze Notes, or on another computer. You would have to type them again there.
- **Some tables will show fewer columns**: those where you never chose which columns to hide. Click **Columns** to bring them back.
- **Restart the AI programs** already connected, so that they see the new tools.
- The older AI prompts of the right-click menu still work. **Ask AI** is meant to replace them.

## For page developers (browser bridge, experimental)

`bridgeApi` stays at **9**. What changed in the answers:

- Deleting a note moves it to the trash. A note in the trash answers `404 not_found`.
- The collection "Ze-Notes AI" is not listed, and its key answers `404 not_found`.
- A table for which nothing was chosen reports its default `hiddenColumns` and `columnOrder`.
- A date is given as typed ("in press"), where it was "0000".
- A translation command without a language chosen translates to English, and a reply without a translation makes the job `failed`.

Details are in [API.md](https://github.com/frianasoa/Ze-Notes/blob/main/src/Core/Bridge/API.md).

---

### If you are updating from v1.2.3

v1.2.4 also included:

- **AI programs (MCP):** a program on your computer can work with the collections you allow. Off by default.
- **Reading pass:** batch APIs, a choice of thinking for Claude, and the settings used before.
- Highlights include the closing bracket of a bracket opened in them, and printed page numbers are waited for.
