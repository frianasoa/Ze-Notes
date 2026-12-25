# Ze Notes v1.2.4

Works with Zotero 7 to 11.

## AI programs (MCP)

An AI program on your computer, such as Claude Code, can now work with the papers in the collections you choose. It is off by default, and no collection is open to it until you add one. Set it up in **Settings → Ze Notes → AI programs (MCP)**.

- **Let AI programs connect** turns it on. Under **Collections allowed**, add the collections the program may see. It also sees the collections inside them, and nothing else in your library.
- **Command for Claude Code** gives the command to run once in a terminal. It holds a secret token, so do not share it. **Regenerate** disconnects the programs already connected.
- The program can read the text of the PDFs, the details of the references, your highlights and notes, and the Ze Notes table.
- It can propose passages to highlight. Each quote is checked against the PDF word for word, and one that is not there is never saved. The proposals wait in the **Reading pass** window until you save them.

Three more switches, all off by default, let the program act without a review:

- **Highlight without review**: passages go into the PDF at once. They are still listed in the **Reading pass** window, where you can delete them.
- **Add and organise**: the program can add references and their PDFs, import an RIS file, make subcollections, and move papers between the collections allowed. References it adds are tagged `added by AI`.
- **Correct references**: the program can change the fields, authors and editors of a reference. References it corrects are tagged `corrected by AI`. Ze Notes does not keep a list of the old values.

No tool deletes a paper, a file, a note or a highlight.

> **Privacy:** the program may send what it reads to its AI provider: the text of the papers, your highlights and your notes. Allow only collections that may go there.

## Batch reading: half price with a batch API

- With Claude, OpenAI or Gemini, the batch window can now send papers through the provider's batch API. Tick **Send through …** under **Batch API**. The provider charges half the usual price, but the answers are not immediate: they usually come within 24 hours.
- Choose **One batch per paper**, so that papers finish one by one, or **One batch for all**.
- You can close the window, or Zotero, while you wait. The answers are read when a Reading pass window for papers is open. Then press **Review** on a paper, as usual.
- **Cancel** stops the parts not answered yet. Parts already answered are billed and kept.

## Reading pass: settings

- **Thinking (Claude only).** Choose how much Claude reasons before it answers: **Model's default**, **Light**, **Medium** or **Deep**. More thinking costs more and takes longer. **What do these mean?** explains each choice.
- **Settings used before.** Each reading now keeps its settings. The window opens with the ones last used on that PDF, collection or selection, and lists the earlier ones to use again. Tick **Show settings used elsewhere** to see those from other windows.
- **Pinned settings.** Saved settings are now called pinned settings. As before, they are offered in every Reading pass window. You can also pin settings you used before.

## Reading pass: fixes

- A highlight now includes the closing bracket of a bracket opened in it, for example "(Enkin, 2016)" instead of "(Enkin, 2016". Highlights already saved are not changed.
- Ze Notes now waits for Zotero to work out the printed page numbers before it reads a PDF. Before, a PDF that had just been opened could be read with "1" where the journal prints "458".

## For page developers (browser bridge, experimental)

- `bridgeApi` is now **9**.
- `GET /ze-notes/v1/collections/:key/settings` also returns `appearance`: `columnPrefix`, `columnSuffix` and `tableBackground`. It is read-only and is not part of `rev`.
- `POST /ze-notes/v1/collections/:key/notes` accepts an optional `requestId` of up to 64 characters. The same id sent again within ten minutes is answered with the note already made and `"created": false`, so a retry does not make a second note.

---

### If you are updating from v1.2.2

v1.2.3 also included:

- **Reading pass: delete several highlights at once.** With **Allow editing saved highlights** turned on, tick saved highlights and delete them together. **Select all shown** ticks everything the filter shows.
- **Cut-off answers are asked again.** When an AI's answer is cut off, Ze Notes asks again for smaller groups of pages. Each new request uses your own API key.
- **Batch reading: word counts.** Papers Zotero had not indexed are now counted after the list appears.
- **Claude fixes.** The default **Max token** is now 16,000, because Claude's thinking counts towards the limit.
