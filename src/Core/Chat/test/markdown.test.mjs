// An answer in Markdown as HTML for the table's page: well-formed, and harmless whatever is in it.
//   node --test "src/Core/Chat/test/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// The library that cleans a text asks for modules of node.
const require = (globalThis.require = createRequire(import.meta.url));
const { SaxesParser } = require("saxes");
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../markdown.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  target: "es2022",
});
const { tohtml } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

/** What XHTML refuses makes this fail. Returns the elements and their attributes. */
function parse(html) {
  const elements = [];
  const parser = new SaxesParser({ xmlns: false });
  parser.on("error", (e) => {
    throw e;
  });
  parser.on("opentag", ({ name, attributes }) => elements.push({ name, ...attributes }));
  parser.write(`<div>${html}</div>`).close();
  return elements.slice(1);
}
const known = (number) => number <= 3;
const show = (markdown) => {
  const html = tohtml(markdown, known);
  parse(html);
  return html;
};

test("paragraphs, headings, emphasis, line breaks and rules", () => {
  assert.equal(show("One\ntwo  \r\nthree\n\nFour"), "<p>One<br />two<br />three</p><p>Four</p>");
  assert.equal(show("## A *title* ##\ntext"), "<h2>A <em>title</em></h2><p>text</p>");
  assert.equal(
    show("**bold *both* bold**, ***all***, __b__ _i_ ~~no~~"),
    "<p><strong>bold <em>both</em> bold</strong>, <strong><em>all</em></strong>, <strong>b</strong> <em>i</em> <del>no</del></p>",
  );
  assert.equal(show("**two\nlines**\n\n---\n\nend"), "<p><strong>two<br />lines</strong></p><hr /><p>end</p>");
  assert.equal(show("a<br>b"), "<p>a<br />b</p>");
});

test("signs that are no Markdown stay as they are", () => {
  for (const text of [
    "2 * 3 * 4",
    "snake_case_name",
    "a ** b",
    "#tag",
    "1.5 points",
    "*",
    "[x] [ ]",
    "5 < 6 & 7 > 2",
  ]) {
    const shown = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    assert.equal(show(text), `<p>${shown}</p>`);
  }
  assert.equal(show("\\*not\\* \\[3\\]"), "<p>*not* [3]</p>");
  assert.equal(show("In\n2021. The end"), "<p>In<br />2021. The end</p>");
});

test("lists, one in another, tight or not", () => {
  assert.equal(
    show("Text:\n- a\n  - b\n    - c\n- d\n\nafter"),
    "<p>Text:</p><ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul><p>after</p>",
  );
  assert.equal(
    show("1. a\n   - b\n   - c\n2. d\n\n3. e"),
    "<ol><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li><li>e</li></ol>",
  );
  assert.equal(show("3) a\nmore"), '<ol start="3"><li>a<br />more</li></ol>');
  assert.equal(show("- a\n\n  b\n- c"), "<ul><li><p>a</p><p>b</p></li><li>c</li></ul>");
  assert.equal(show("- a\n1. b"), "<ul><li>a</li></ul><ol><li>b</li></ol>");
  assert.equal(show("- a\n\t- b"), "<ul><li>a<ul><li>b</li></ul></li></ul>");
});

test("a table, with what is inside its cells", () => {
  const html = show("Here:\n| Paper | Method |\n|:--|--:|\n| Rakoto [1] | **survey**<br>and `a|b` |\n| x \\| y |\nend");
  assert.equal(
    html,
    "<p>Here:</p><table><thead><tr><th>Paper</th><th>Method</th></tr></thead><tbody>" +
      '<tr><td>Rakoto <a data-source="1">[1]</a></td><td><strong>survey</strong><br />and <code>a|b</code></td></tr>' +
      "<tr><td>x | y</td><td></td></tr></tbody></table><p>end</p>",
  );
  assert.equal(show("a | b"), "<p>a | b</p>");
});

test("code and quotes", () => {
  assert.equal(
    show("```js\nif (a < b) **x** [1]\n\n```\n> said\n> - so"),
    "<pre><code>if (a &lt; b) **x** [1]\n</code></pre><blockquote><p>said</p><ul><li>so</li></ul></blockquote>",
  );
  assert.equal(show("cut\n```\nin code"), "<p>cut</p><pre><code>in code</code></pre>");
  assert.equal(show("`` a`b `` and `[1]`"), "<p><code>a`b</code> and <code>[1]</code></p>");
});

test("numbers sent are links, the others are said not to be found", () => {
  const link = (number) => `<a data-source="${number}">[${number}]</a>`;
  const lost = (number) => `<span data-notfound="${number}" title="Source not found">[${number}]</span>`;
  assert.equal(show("So [1][3]."), `<p>So ${link(1)}${link(3)}.</p>`);
  assert.equal(show("**So [2, 9]**"), `<p><strong>So ${link(2)}, ${lost(9)}</strong></p>`);
  assert.equal(show("[1-3]"), `<p>${link(1)}-${link(3)}</p>`);
  assert.equal(parse(tohtml("[1]"))[1].name, "span");
});

test("links to the web only, and no picture is loaded", () => {
  assert.equal(
    show('[a *b* [1]](https://x.org/a_(b)?c=1&d=2 "t")'),
    '<p><a href="https://x.org/a_(b)?c=1&amp;d=2">a <em>b</em> [1]</a></p>',
  );
  assert.equal(
    show("See https://x.org/a. And <https://y.org/b.>"),
    '<p>See <a href="https://x.org/a">https://x.org/a</a>. And <a href="https://y.org/b.">https://y.org/b.</a></p>',
  );
  assert.equal(show("![chart](https://x.org/i.png)"), '<p><a href="https://x.org/i.png">chart</a></p>');
  for (const address of ["javascript:alert(1)", "data:text/html,x", "file:///c:/x", "zotero://open", "//x.org/a"]) {
    assert.deepEqual(
      parse(show(`[x](${address}) ![x](${address})`)).map(({ name }) => name),
      ["p"],
    );
  }
});

test("HTML in an answer is text, a script as the rest", () => {
  const bad = [
    "<script>alert(1)</script>",
    '<img src="https://x.org/i.png" onerror="alert(1)">',
    '<a href="javascript:alert(1)">x</a>',
    "<b>x",
    "<!-- x",
    "<svg/onload=alert(1)>",
    "&lt;script&gt; &nbsp; &#x3c;",
  ];
  for (const text of bad) {
    for (const markdown of [text, `# ${text}`, `- ${text}`, `|${text}|b|\n|-|-|\n|${text}|c|`, `> **${text}**`]) {
      for (const { name, href = "https://", ...others } of parse(show(markdown))) {
        assert.ok(!["script", "img", "svg", "b"].includes(name), markdown);
        assert.match(href, /^https:/);
        assert.deepEqual(others, {});
      }
    }
  }
  assert.equal(show("<script>alert(1)</script>"), "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
  assert.equal(show('[x](https://x.org/"onclick="alert(1))').includes(" onclick"), false);
});

test("signs that XHTML refuses are left out", () => {
  assert.equal(show("a\u0000b\u000bc\ud800d\uffff e"), "<p>abcd e</p>");
});

test("a long or odd answer takes no time, and does not fail", () => {
  const started = Date.now();
  for (const sign of [
    "*",
    "**a",
    "_a ",
    "`",
    "[",
    "[a](",
    "> ",
    "- ",
    "|",
    "\\",
    "<",
    "~~",
    "1. ",
    "#",
    "[1",
    "(",
    "https://(",
  ]) {
    show(sign.repeat(3000));
    show(`${sign}\n`.repeat(1000));
  }
  show(Array.from({ length: 60 }, (_, i) => `${"  ".repeat(i)}- item`).join("\n"));
  assert.ok(Date.now() - started < 10000, `${Date.now() - started} ms`);
});
