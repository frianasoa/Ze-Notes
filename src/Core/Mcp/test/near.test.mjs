// Works that look alike: what is pointed out, and what is not.
//   node --test src/Core/Mcp/test/near.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../near.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const M = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const how = ([title, author = "Rakoto", year = "2021"], [title2, author2 = author, year2 = year]) => {
  const [a, b] = [M.likeness({ title, author, year }), M.likeness({ title: title2, author: author2, year: year2 })];
  assert.equal(M.alike(a, b), M.alike(b, a), "the order does not count");
  return M.alike(a, b);
};

test("a subtitle in one of them, or a title written otherwise, is similar", () => {
  for (const [a, b] of [
    ["Elders in the classroom", "Elders in the classroom: Teaching fihavanana in Madagascar"],
    ["Elders in the classroom: a study", "Elders in the classroom – Teaching fihavanana"],
    ["Plan sectoriel de l'éducation 2018-2022", "Plan Sectoriel de l’Education (2018-2022), Madagascar"],
    ["The Vezo are not a kind of people", "The Vezo are not a kind of a people"],
    ["地域と学校の協働", "地域と学校の協働―マダガスカルの事例から"],
  ]) {
    assert.equal(how([a], [b]), "similar title", b);
  }
});

test("the same title is said, with another year when there is one", () => {
  assert.equal(how(["Deschooling society", "Illich", "1973"], ["Deschooling Society", "Illich", "1989"]), M_YEAR);
  assert.equal(how(["Deschooling society", "Illich", "1973"], ["Deschooling Society", "Illich", ""]), "same title");
  // Known by the title alone when it says enough, or when one has no author.
  assert.equal(
    how(["Plan sectoriel de l'éducation", "MEN"], ["Plan sectoriel de l'éducation", "UNESCO"]),
    "same title",
  );
  assert.equal(how(["Fihavanana", "Rakoto"], ["Fihavanana", ""]), "same title");
});
const M_YEAR = "same title, another year";

test("an institution's name may have more after it", () => {
  const [a, b] = ["Ministère de l'Éducation nationale", "Ministère de l'Education Nationale (Madagascar)"];
  assert.equal(how(["Politique éducative", a], ["Politique éducative: orientations", b]), "similar title");
});

test("works that only have something in common are not pointed out", () => {
  for (const [a, b] of [
    [
      ["Introduction", "Rakoto"],
      ["Introduction", "Rabe"],
    ],
    [
      ["Elders in the classroom", "Rakoto"],
      ["Elders in the classroom: a study", "Rabe"],
    ],
    [["Elders in the classroom"], ["Teachers and roofs in rural schools"]],
    [
      ["Annuaire statistique 2018", "MEN"],
      ["Annuaire statistique 2019", "MEN"],
    ],
    [
      ["Loi 2004-004", ""],
      ["Loi 2008-011", ""],
    ],
    [["Notes"], ["Notes on the state"]],
    [[""], [""]],
  ]) {
    assert.equal(how(a, b), null, `${a} / ${b}`);
  }
});
