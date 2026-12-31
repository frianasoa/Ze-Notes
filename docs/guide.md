---
layout: guide
lang: en
title: Guide
description: "How to install Ze Notes, make a table from your Zotero highlights and notes, arrange it, ask an AI about it, and export it."
image: /images/social.jpg
---

Install Ze Notes, make a first table, then open the part you need. A ▶ link opens the video at the right place (in English).

<nav class="menu" aria-label="Contents" markdown="1">
<details open markdown="1">
<summary>Contents</summary>
<input id="find" type="search" placeholder="Find in the guide" aria-label="Find in the guide">
<p id="none" hidden>Nothing found. Try another word.</p>

* TOC
{:toc}

</details>
</nav>

## Start here

### Install Ze Notes

You need Zotero 7 to 11. Everything else is optional: a key from an AI or translation service, and Tesseract to read the text in pictures.

▶ Video: [Install Ze-Notes](https://youtu.be/-k7j4ndPsRc?t=47)

1. Go to the release page: <https://github.com/frianasoa/Ze-Notes/releases/>
2. Download the latest `.xpi` file. If your browser tries to install it and fails, right-click the link and choose "Save as".
3. In Zotero, open "Tools → Add-ons" (or "Plugins", depending on your Zotero version).
4. Drag the `.xpi` file onto that window. Alternatively, click the gear icon in the top right corner, choose "Install Add-on From File", and select the file.
5. Restart Zotero.

For more on Zotero plugins in general, see <https://www.zotero.org/support/plugins>

### Your first table

▶ Video: [Your first table](https://youtu.be/-k7j4ndPsRc?t=81)

1. In Zotero, keep your files in collections (folders).
2. Add notes to an item, or annotations and annotation comments to an attached file. Add tags to the notes or annotations. The tags become your table columns.
3. Right-click the collection and choose "Show notes". The same action is available under "Tools → Ze Notes → Show notes", and it also works with a group or a whole library selected.
4. A tab opens with a table containing your notes and annotations.

<picture><source media="(prefers-reduced-motion: reduce)" srcset="./images/how-it-works.png"><img src="./images/how-it-works.gif" alt="A passage is highlighted in a PDF and given a tag; the table opens with a column for each tag; the table is exported to Word" width="1000" height="610"></picture>

## Work in the table

### The bar above the table

▶ Video: [Arrange the table](https://youtu.be/-k7j4ndPsRc?t=252)

The most used actions are at the top left of the page. In a narrow window only their icons are shown; place your cursor on one to see what it does.

* **Columns.** Show, hide, order and color the columns.
* **Filter.** Show all papers, or only those with, or without, notes or highlights. The choice in use is ticked.
* **Sort.** Sort the papers.
* **Export.** Save the table as a file.
* **Reload.** Load the table again. The button turns blue when something changed in Zotero that the table does not show yet, such as a new highlight, note or tag.
* **Settings.** Open the settings of Ze Notes.

They are also in the heading context menu, with the others.

### Actions

* **Papers shown.** Papers without notes or highlights are hidden at first. "9 of 12 papers", beside the title, says so; click it to see them all, and click again to go back. Notes that you saved in the collection itself, without a paper, have a row but are not counted.
* **Column resize.** Place your cursor on the right border of a column to resize it.
* **Column batch resize.** Place your cursor on the right border of a column heading to resize all the columns.
* **Rearrange columns.** Drag and drop column headers to rearrange the columns. You can do the same with "Columns", in the bar or the heading context menu: a dialog shows where you can drag the elements around or use the arrows to move them. Click the eye icon to hide or show a column. "Show all" and "Hide all" buttons apply to every column at once. The table shows the changes when you close the dialog. The table keeps the order of its columns; the column of a new tag goes at the end.
* **Sort table.** Click "Sort" in the bar, or choose it from the heading context menu. Choose a column in "Sort by", ascending or descending, then others in "Then by" for the papers alike in the first. Use the arrows to change the order of the lines. "No sort" removes them all. The table is sorted when you close the dialog.

### Context menus

The other actions in the table run from two context menus.

**Cell context menu** (right click on a cell):

* Show entry, show the annotation, or open the attachment (PDF, HTML, or image)
* Edit the note or the annotation comment, create a new note, delete a note
* Translate with Google or DeepL
* Ask an AI about the cell, its row, its column or the table, run AI prompts, and open the "AI data settings" dialog
* OCR annotation images and note images
* Export, hide the column or the row, reload the page, open the settings

**Heading context menu** (right click on a column heading):

* **Filter data.** Show all, with notes or highlights, or without notes or highlights.
* **Namespaces / Subcollections.** Choose the namespaces shown, and how subcollections are displayed.
* **Show columns / Show rows / Hide column.** Bring back hidden columns and rows, or hide the current column.
* **Columns ... / Sort ...** Open the dialogs described in [Actions](#actions).
* **Merge duplicates ...** Open the window that [puts copies together](#merge-duplicates).
* **Ask AI.** Ask about the column or the table.
* **Reset default widths.** Restore the original column widths.
* Export, Dropbox upload and download, find in page, reload the page, open the settings.

### Parts of a comment

▶ Video: [Comments in parts](https://youtu.be/iYhULAOvECs?t=38)

A comment, or a note, can have several parts. Write the name of a part between two pairs of brackets, then its text:

```
To compare with the others.
[[Summary]]
Free school is not free for the families.
[[Question]]
Who pays the second teacher?
```

In the table, each part has its name as a small title, and you can choose which parts go in an exported file. Translations, the text read in a picture and the answers of an AI are added as parts too.

### Shortcuts

| Shortcut | Action |
|----------|--------|
| Ctrl+F | Open the find bar |
| Enter / F3 | Next match |
| Shift+Enter / Shift+F3 | Previous match |
| Escape | Close the find bar |
| Ctrl+Plus | Zoom in |
| Ctrl+Minus | Zoom out |

On a Mac, use Cmd in place of Ctrl.

## Larger reviews

### Subcollections

▶ Video: [Several folders in one table](https://youtu.be/iYhULAOvECs?t=79)

A table shows the papers of its collection and of the collections inside it. "Display" says how:

* **Together.** One list.
* **Sections.** A title above the papers of each subcollection.
* **Tabs.** A tab for each subcollection, after "All". When there is no room for them all, the arrows at both ends move along them, and so does the mouse wheel.

![A table with a tab for each subcollection](./images/table-tabs.png)

![The same table in sections](./images/table-sections.png)

Only the first level of subcollections counts, and those with nothing to show are left out. A paper in two of them is in both. "Subcollections" in the heading context menu changes the display too.

**Folders in zip**: with Sections or Tabs, the zip of one document per paper has a folder for each subcollection. Off, all the documents are side by side, each once.

![Subcollections settings: display and folders in zip](./images/settings-subcollections.png)

### Namespaces

▶ Video: [Several studies in one library](https://youtu.be/iYhULAOvECs?t=137)

When a collection serves several studies, put the name of the study before a colon in your tags: `Study1:Results`, `Study2:Definition`. The table can then show the columns of each study together, under its name. The tags themselves are not changed.

![A table with the columns of Study1 and Study2 grouped under their names](./images/table-namespaces.png)

| Field | Description |
|-------|-------------|
| Group columns by namespace | Turns the grouping on |
| Namespaces | What comes before the first colon in your tags. Tick those that are namespaces; the other tags stay as they are, colon included. The pencil renames a namespace. "Same column twice" is shown when tags differ by a space only, such as `Study1:Results` and `Study1: Results` |
| Header | **Two rows**: the namespace above its columns. **One row**: only the names of the columns |
| Headings in zip | In the zip of one document per paper: the namespace as a heading, its columns as subheadings. Leave it off for programs that read these documents by their headings, such as Clew |

![Namespaces settings: grouping turned on, two namespaces ticked, header on two rows](./images/settings-namespaces.png)

"Namespaces" in the heading context menu shows or hides the columns of each one in the current table.

### Merge duplicates

▶ Video: [Papers that you have twice](https://youtu.be/iYhULAOvECs?t=203)

Right click a collection and choose "Merge duplicates…", or use the heading context menu of a table. The window lists the papers of the collection, and of the collections inside it, that are in the library more than once.

* **Ready to merge.** No detail differs, the PDF is the same, and only one copy has notes or highlights. Untick those to leave alone, then merge the others together.
* **To look at.** Open a paper to compare its copies: choose the copy to keep and the details that are right, and read the notes and highlights of each. Untick a copy that is another paper.

Notes, highlights, tags and collections go to the copy kept, and so do the details it lacks. The other copies go to Zotero's trash. Where Zotero has it, "Edit → Undo" takes back the last merge. Zotero merges only copies of the same item type.

## Translate and read pictures

### Translation

▶ Video: [Translate a quote](https://youtu.be/iYhULAOvECs?t=285)

| Field | Description |
|-------|-------------|
| Language | The target language for translations. English until you choose another |
| DeepL API key | Required to use DeepL |
| Google translate API key | Optional Cloud Translation API key |

Google translation works without a key. If you provide a Cloud Translation API key, Ze Notes uses it; otherwise it falls back to the free endpoint. DeepL only works with a key.

The translation actions are in the context menu of the table and in the PDF reader.

![Translation settings: language and the two API keys](./images/settings-translation.png)

### In the PDF reader

Some actions are available directly in the Zotero PDF reader, from the context menu on highlighted text:

- Translate the highlight with Google or DeepL
- Run an AI prompt on the highlight, with OpenAI or an AI that you added under a name of its own in "My AIs"

The result is appended to the annotation comment, under a `[[Title]]` marker that identifies which service produced it.

A right-click on a page also has "Ze-Notes → Reading pass…": see [Reading pass](#reading-pass).

### Tesseract

▶ Videos: [Read the text in a picture](https://youtu.be/iYhULAOvECs?t=347), [Correct it with an AI](https://youtu.be/FKo5hb5EwC0?t=252)

Tesseract is a program for Optical Character Recognition (OCR). If it is installed on your machine, Ze Notes can turn images in your annotations and notes into text, and an OCR action appears in the context menu for annotation images and note images.

To download Tesseract, see [https://tesseract-ocr.github.io/tessdoc/Downloads.html](https://tesseract-ocr.github.io/tessdoc/Downloads.html). If Ze Notes does not find it, the settings say so. A sentence that is on several lines of the page is put back on one line.

| Field | Description |
|-------|-------------|
| Language | The recognition language, chosen from the available language list. English until you choose another |
| Executable path | Only needed if Tesseract is installed in a custom location (e.g. `C:\Program Files\Tesseract-OCR\tesseract.exe`). Ze Notes looks for the executable in the usual locations on Windows, Linux, and macOS |
| Correction AI Model | Optional. Pipes the OCR output through one of your AIs to fix recognition errors while keeping the original language and structure of the text. The text is sent to the company of this AI; the picture is not. The AI does not see the picture, so compare the text with it |

![Tesseract settings: language, executable path and correction AI model](./images/settings-tesseract.png)

## Ask an AI

### My AIs

▶ Video: [Before you start: the key, and adding an AI](https://youtu.be/FKo5hb5EwC0?t=23)

The AIs that Ze Notes can use: OpenAI, Gemini, DeepSeek, Claude, and any other service you describe yourself. They answer in ["Ask AI"](#ask-ai), in the [prompts of the menus](#prompts-from-the-menus) and in the [reading pass](#reading-pass).

![My AIs: a table with the name, service and model of three AIs, and the button "Add an AI"](./images/settings-my-ais.png)

To add one, click "Add an AI", choose the service, paste the API key from your account with that service, and choose a model. Then click "Add". "Edit" and "Delete" are on each line. The changes made to an AI already in the table are saved as you make them.

* **Several AIs of the same service.** Add the service again under another name, for example "Claude, one sentence", with its own model and prompts. The key is shared: you type it once.
* **Use.** Ticked, the AI is offered in the menus and in the reading pass. The first AI of each service is offered as soon as it can be used. The menus of the table show up to 20 of the others.
* **What is missing** is written on the line: "no key", "no model".

| Field | Description |
|-------|-------------|
| Service | OpenAI, Gemini, DeepSeek, Claude or Custom |
| Name | As the menus show it. It cannot be changed later |
| API key | From your account with the service: "Get a key" opens the right page. A subscription such as ChatGPT Plus or Claude Pro is not a key. Usage is billed by the service, so set a spending limit there. With a free Gemini key, Google may use your texts to improve its products |
| Model | The list comes from the service once it has your key; if it does not, check the key. "Type a name ..." takes a model that is not in the list. For OpenAI, or when the usual model is no longer offered, choose one |
| Longest answer | How long an answer can be, in tokens: about 3 for 2 words. What the model thinks before it answers counts too, and an answer that reaches the limit is cut. For OpenAI and Claude |
| System message | The role of the assistant |
| User prompt | What to do with the data sent from the table |

"System message" and "User prompt" can stay empty: the text used then is shown in grey.

#### Another service (Custom)

With the service "Custom", you describe the request yourself. It has three more fields:

* **URL.** The address of the service.
* **Options.** What is sent, in JSON, as the service's own documentation asks for it. `${apikey}`, `${model}`, `${systemmessage}` and `${userprompt}` are replaced by the fields of the form, and `${data}` by what you send from the table.
* **Format.** Where the answer is in what the service sends back: a JavaScript function that takes the whole reply and gives a list. The first element of the list is used.

![The form of a new AI, for the service Custom](./images/settings-my-ais-custom.png)

Here are values that work with a service that takes requests as OpenAI does. Adapt them to yours.

*Options*
```
{
  "method": "POST",
  "headers": {
    "Authorization": "Bearer ${apikey}",
    "Content-Type": "application/json"
  },
  "body": {
    "model": "${model}",
    "messages": [
      { "role": "system", "content": "${systemmessage}" },
      { "role": "user", "content": "${userprompt}" },
      { "role": "user", "content": "${data}" }
    ]
  }
}
```

*Format*
```
(data) => {
  return data.choices.map(function(e) {
      return e.message.content;
  });
};
```

### Ask AI

▶ Video: [Ask AI](https://youtu.be/FKo5hb5EwC0?t=132)

Ask an AI about your table, or a part of it. The button "Ask AI", at the top right of the table, opens a panel beside it. At least one AI has to be set up in ["My AIs"](#my-ais).

![The Ask AI panel beside a table: two columns are chosen, and the answer has numbers that lead to its sources](./images/ask-ai.png)

1. **Choose what the question is about**, by clicking in the table: the title of a column or of a subcollection, the strip at the left of a paper, the + of a cell, or the corner for the whole table. Ctrl + click adds one more, Shift + click takes all between, and Esc removes the choice. You can also select words and click "Ask about this text", or right-click and choose "Ask AI".
2. **Look at the size.** The panel says about how much text will be sent. Pictures are not sent. Papers and columns that are hidden are left out, unless you tick "With hidden papers and columns".
3. **Write your question** and press Enter. "Ready questions…" has the prompts written in your settings.

The numbers in an answer are its sources: click one to see the highlight or the note in the table. An AI can still be wrong, so check them.

Under an answer:

* **Copy** takes the answer with its sources.
* **Save as note** keeps it in Zotero, as a note of the paper or of the collection, in the column of the tag you choose. Its numbers are links: in the table, a click shows the highlight or the note; elsewhere in Zotero, it opens the PDF at the highlight, or selects the note or the paper. The setting "Links in notes" can make the table open them in Zotero too.
* **Ask again** asks the same question once more, of the AI chosen below. The first answer stays.
* The **(i)** shows the AI, the model, the date, and exactly what was sent.

You can close the tab while an answer is on its way: it is kept with the chat. The buttons at the top of the panel start a new chat, list the chats of this table, and export a chat to Markdown.

### Reading pass

▶ Video: [Reading pass](https://youtu.be/FKo5hb5EwC0?t=294)

An AI reads a PDF and proposes passages to highlight, each with a column and a short comment. Nothing is added to Zotero until you save it.

* **One paper.** Open the PDF, right-click a page and choose "Ze-Notes → Reading pass…".
* **Several papers.** Right-click a collection, or a selection of items, and choose "Reading pass…". Tick the papers to read and press "Read", then press "Review" on each. The text of the ticked PDFs is sent to the AI.

In "Settings", choose the AI, the columns, and what to look for, then press "Read this PDF". The text of the PDF is sent to that AI.

![The Reading pass window: two passages found, each with its page, column and comment](./images/reading-pass.png)

Every quote is looked for in the PDF, and one that is not there word for word cannot be saved. Untick the passages you do not want, change their columns or comments, then press "Save". The passages become highlights in the PDF, and appear in the table. Each pass is kept: open it again to save more of it, or to delete its highlights.

For several papers, Claude, OpenAI and Gemini offer a batch API at half price: tick "Half price", beside the button that sends. The answers come later, within 24 hours for Claude and OpenAI and 48 hours for Gemini, and are read while this window is open. Open it again within four weeks: then the companies delete the answers (Claude after 29 days, OpenAI after 30). Gemini's free use does not include the half price.

### AI programs (MCP)

▶ Video: [AI programs](https://youtu.be/FKo5hb5EwC0?t=422)

An AI program on your computer, such as Claude Code, can read the papers of the collections you allow, and propose highlights, new references and corrections. It connects through MCP, a common way for AI programs to use other software. This is off by default, and no collection is allowed until you add one.

A program may send what it reads to its AI provider: the text of the papers, your highlights and your notes. Allow only the collections that may go there.

![Settings for AI programs: one collection allowed, the switches, the program to connect, address, token and status](./images/settings-mcp.png)

To connect a program:

1. Tick "Let AI programs connect".
2. Under "Collections allowed", choose a collection and click "Add".
3. Under "Connect a program", choose yours (Claude Code, Codex, Gemini CLI, VS Code, Cursor or LM Studio) and click "Copy". This copies a command to run once, or text for the program's settings file.

For another program, use the address (an MCP server of the kind "Streamable HTTP") and the token.

| Field | Description |
|-------|-------------|
| Let AI programs connect | Starts or stops the server. It listens on your own computer only |
| Collections allowed | Programs read only what is in these collections and those inside them |
| List whole library | Programs can search My Library and see each paper's details, but not its PDF, notes or highlights |
| Highlight without review | On: the passages go into the PDF at once, and a program can move those it sent to other columns and correct their page numbers. Off: they wait in the [Reading pass](#reading-pass) window |
| Add and organise | Programs can add references, PDFs and subcollections in the collections allowed, and move papers between them. Done at once; the references are tagged "added by AI". Nothing is deleted |
| Correct references | Programs can propose corrections of a reference, each with its source. They wait for [your review](#corrections) |
| Correct outside these collections | The same for every paper of My Library. Needs "Correct references" and "List whole library" |
| Corrections | How many are waiting. "Review" opens their window |
| Keep AI answers in a collection | Each answer of "Ask AI" and each correction you accept is also kept as an item of the collection "Ze-Notes AI", which syncs like the rest of your library. AI programs, the browser bridge and Dropbox sharing leave this collection out |
| Attach the data sent | Adds to each of these answers a second file, with the exact text that was sent |
| Earlier answers | Puts the answers received before in the collection too |
| Connect a program | Copies what the program needs. It holds the token |
| Address, Port | For any other program. The port is 23121 by default |
| Token | Secret, like a password. "Regenerate" disconnects the programs already connected |
| Status | Whether the server is running, and on which port |

The tools given to programs are described in [this file](https://github.com/frianasoa/Ze-Notes/blob/main/src/Core/Mcp/API.md).

### Corrections

▶ Video: [Correct references](https://youtu.be/FKo5hb5EwC0?t=468)

AI programs that you allow to "Correct references" send their proposals here. Open the window from "Tools → Ze Notes → Corrections…", or with "Review" in the settings.

![The Corrections window: two fields, with the value before, the value proposed and the source](./images/corrections.png)

Each line shows the value there is now, the one proposed, and the source it is based on. Open the source to check it, then accept or refuse. A reference is changed only when you accept, and is then tagged "corrected by AI". What you accepted can be undone under "Done", as long as the value was not changed since.

### Prompts from the menus

This is the older way, which ["Ask AI"](#ask-ai) is meant to replace. The context menus of the table can also run the "User prompt" of an AI on a cell, a row, a column, the whole table, or a selected part of a cell. On notes and annotations, the prompt can target the note, the annotation comment, the annotation quote, or the selected part of one of them.

An "AI data settings" action, shown next to the AI actions in the context menu, opens a dialog where you choose which parts of your data are sent: quotes, sources, author, and the individual tags and annotation parts, with a "Check all" toggle. The selection is saved per collection, and "Ask AI" follows it for the parts of notes and comments.

### API keys

Your API keys and tokens are saved so that only your account on this computer can read them. "Protection" says whether this is on. If some keys were saved by an earlier version, "Protect my keys now" does it for them.

Protected keys do not follow your Zotero profile to another computer, or to an older Ze Notes: type them again there.

## Save and share

### Export

▶ Video: [Export the table](https://youtu.be/-k7j4ndPsRc?t=340)

Click "Export" in the bar above the table, or choose it from the heading or cell context menu. Choose the kind of file first: Word, Excel, a web page, one Word file per paper (in a zip), the older Excel, or Markdown. Word and web pages keep the pictures; Excel keeps the text only. Two tabs say what goes in the file:

* **What goes in the file.** The quotes, their sources, and the parts of your notes and comments: all of them, or those you tick. The (i) beside a line explains it.
* **Advanced settings.** Remove cell colors, highlights, icons, the headings of notes and highlights or of their parts, remove empty parts, and optionally create a save folder for linked resources next to the exported file.

In Word, the table fills the width of the page, which is turned sideways above four columns; a large picture is made as wide as its column. The files look like the table on the screen: without icons and frames, unless the display is "Boxes" (Settings, Display).

Click "Export" and pick a file name. The kind can still be changed there, under "Save as type". The file opens when the export finishes. The kind of file and what goes in it are remembered per collection.

### Dropbox

▶ Video: [Send a collection to a co-researcher](https://youtu.be/iYhULAOvECs?t=404)

With Dropbox, you can send a collection to a co-researcher. It needs a Dropbox app of your own, made once by one person of the group:

1. Sign in to Dropbox with the account that will hold the files. For a group, an account made for the project is best: whoever has these settings can open the files of the app.
2. Open [https://www.dropbox.com/developers/apps](https://www.dropbox.com/developers/apps) and choose "Create app", then "Scoped access" and "App folder", and give it a name.
3. Under "Permissions", tick `files.metadata.read`, `files.content.read` and `files.content.write`, then submit.
4. Under "Settings", add this address to "Redirect URIs": `http://localhost:23119/zenotes/dropbox`
5. Copy the "App key" to "Client ID" below, and the "App secret" to "Client secret".
6. The first time that you send a collection, the page of Dropbox opens: sign in, allow the app, close the page, and send again. This is asked once: Ze Notes then keeps its access.

Then the co-researchers need only the file of "Share settings". After a few hours, the page of Dropbox opens for them too: they sign in once, with the account that holds the files.

| Field | Description |
|-------|-------------|
| Client ID | The "App key" of your Dropbox app |
| Client secret | The "App secret" of your Dropbox app |
| Refresh token | Filled in when you sign in. Without it, Dropbox asks to sign in again after a few hours. If you signed in with an older version, it is empty until the next time |
| Access token | Filled in during the connection process |

The two buttons in the "Share settings" row let you share these settings with co-researchers:

* **Export to file.** Saves your Dropbox settings to an encrypted file, without the refresh token, which would open your Dropbox for good. A password is generated at export time; send the file and the password to your co-researchers separately.
* **Load from file.** Loads a file exported from another Ze Notes installation. You will need the password that was generated when it was exported.

With a client ID and a client secret, two actions show in the heading context menu of the table:

* **Upload to Dropbox.** Exports the current collection, including notes, attachments, and annotations, zips it, and uploads it to Dropbox. Under "Send to", type the Zotero user name of your co-researcher, or their e-mail address: it is the name of their folder. The dialog shows the number of attachments, the total size, and an estimated processing time that you can tune with an export speed slider. If some files are not on your computer, the rest is uploaded and those missing are listed. The file is named after the collection and its key, such as "Thesis (ABCD1234).zip": uploading the same collection again replaces it, and another collection of the same name gets its own file.
* **Download from Dropbox.** Lists the files that were sent to your Zotero user name, with the date of each. If they were sent to another name, such as your e-mail address, type it above the list and click "Show". Downloading a file adds its papers to the collection selected in Zotero, with their notes and highlights. What you receive is a copy, and nothing is compared with what you have: downloading twice adds the papers twice. ["Merge duplicates"](#merge-duplicates) makes them one again.

### Browser bridge (experimental)

▶ Video: [The browser bridge](https://youtu.be/FKo5hb5EwC0?t=492)

The browser bridge lets a web page you trust, such as [Clew](https://clew.alefa.net/#/p/literature), read your Ze Notes tables and, if you allow it, write back to them. Ze Notes runs a small server inside Zotero that listens on your own computer only (`127.0.0.1`), never on the network. The bridge is off by default; with "Enable bridge" unchecked, Ze Notes behaves as if it were not there.

| Field | Description |
|-------|-------------|
| Enable bridge | Starts or stops the server. Unchecking it stops all access at once |
| Port | The local port, 23120 by default. Zotero's own connector uses 23119 |
| Pages allowed in | The web pages that may connect, one per row, matched exactly (e.g. `https://clew.alefa.net`). Any page not listed is refused. Each row has its own permissions, described below |
| Require pairing token | Asks every request for the token below. It also lets local scripts, which do not identify as a web page, connect |
| Token | The pairing token to paste into the page you connect. "Regenerate" disconnects anything already paired |
| Status | Whether the server is running, and on which port |

Each allowed page has five permissions. A change takes effect on the page's next request.

| Permission | What the page may do |
|------------|----------------------|
| READ | View collections, tables, notes, annotations and their images, and follow changes live |
| ARRANGE | Change how the table is laid out: hidden and ordered columns, colours, widths and sorting. It cannot change your notes |
| WRITE | Edit notes and annotation comments, and create or delete notes |
| AI | Run AI and translation commands through your Zotero, using your API keys and quota. Never turned on automatically |
| FILES | Download attachment files (PDF only) |

Give each page only the permissions it needs. Treat the token like a password: if you shared it by mistake, click "Regenerate".

![Browser bridge settings: enable switch, port, one allowed page with its permissions, pairing token and status](./images/settings-bridge.png)

## Settings

### Opening the settings

Open the settings from "Edit → Settings" or "Tools → Ze Notes → Show settings". The same window is also reachable from the heading context menu of the table.

![Zotero Settings window with the Ze Notes pane open, from Table display to Translation](./images/settings-main-01.png)

An ⓘ beside a setting explains it when the mouse is over it. In the order of the window:

* [Table display](#table-display)
* [Namespaces](#namespaces)
* [Subcollections](#subcollections)
* [Context menu display](#context-menu-display)
* [Translation](#translation)
* [Tesseract](#tesseract)
* [My AIs](#my-ais)
* [API keys](#api-keys)
* [AI programs (MCP)](#ai-programs-mcp)
* [Browser bridge (experimental)](#browser-bridge-experimental)
* [Dropbox](#dropbox)

### Table display

| Field | Description |
|-------|-------------|
| Display | How notes and highlights look in the table. **Flat** (default): a line beside each. Under "Older", **Boxes**: a frame around each, with its icon; **Boxes without icons**; **Legacy**: similar to version 0, without the frames. If you had ticked "Legacy display" or "Hide note/annotation icons" in an earlier version, you keep that display until you choose another |
| Column names | How the columns of Zotero's own fields are called. **Readable, on screen and in Word** (default): "Book title", "Type" or "No notes" in the table, its menus and the Word file, while the other exported files, and those of "One Word file per paper", keep the names as stored (`bookTitle`, `itemtype`, `NoTags`), for the programs that read them. **Readable, in all exports**. **As stored**: as in the previous versions, everywhere. The columns of your tags always keep their names, the "Untagged column label" below too |
| Highlight opacity | The background opacity of highlighted quotes |
| Notes background color | The background color of notes |
| Pictures from the web | Some notes have pictures that are on a website, not in Zotero. To show one, the table asks that website for it, which can tell the website that you opened the table. With **Show when clicked**, a link takes the picture's place until you click it, and in the exported files |
| Links in notes | Where a link to a highlight, a note or a paper leads, such as the sources of an answer saved as a note. **Show in the table** (default): to its place in the table. **Open in Zotero**: to the PDF at the highlight, or to the note or the paper in Zotero. What the table does not show always opens in Zotero |

Under **Advanced**:

| Field | Description |
|-------|-------------|
| Main comment label | The label used for the main comment |
| Untagged column label | The label of the column holding notes and annotations without tags (default "Untagged") |
| Column prefix | Text added before each column heading |
| Column suffix | Text added after each column heading |
| Show column sorter | Keeps the column sorter visible even when no column is hidden. Useful when you have many tags |
| Allow duplicate rows | Allows the same row to appear more than once |

![Table display settings, with Advanced open](./images/settings-table-display.png)

### Context menu display

Here you can set the font size of the context menu.

![Context menu display settings: font size slider](./images/settings-contextmenu-display.png)

## Data and help

### Where your data is

- **Notes and annotations** live in Zotero, as always. Ze Notes does not move or duplicate them.
- **Plugin settings** are kept in a small SQLite database separate from Zotero. This includes your API keys and your per-collection table preferences (column order, hidden rows and columns, colors, sort order, export options).
- **API keys and tokens** are saved so that only your account on this computer can read them, where the computer allows it. On another computer, type them again.
- **Chats with "Ask AI"** are kept in the same database. If you choose so in the settings, the answers are also kept in Zotero, in the collection "Ze-Notes AI".
- **Settings do not sync** between computers logged in with the same Zotero account, because they are outside the Zotero database. Only the [Dropbox settings](#dropbox) can be exported and loaded on another computer.

### Get help

- **Report an issue:** <https://github.com/frianasoa/Ze-Notes/issues>

When reporting an issue, please include your Zotero version, your operating system, and the steps to reproduce the problem.
