const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

// ESPN lists slot 23 for RB, WR and TE but never QB, and slot 7 for QB as well (checked 2026-12-31).
test("ESPN's standard flex does not accept a quarterback, and its offensive player slot does", () => {
  const cut = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));
  const [slotsFor, fits] = vm.runInNewContext(`${cut("function isPosEligible(", "\nfunction replacementPpg(")}
    ${cut("function normalizeEspnRosterPositions(", "\nfunction normalizeEspnScoring(")}; [normalizeEspnRosterPositions, isPosEligible]`);
  const accepts = slot => ["QB", "RB", "WR", "TE"].filter(position => fits(position, slotsFor({ [slot]: 1 })[0]));
  assert.deepEqual(accepts(23), ["RB", "WR", "TE"]);
  assert.deepEqual(accepts(7), ["QB", "RB", "WR", "TE"]);
  assert.deepEqual(accepts(3), ["RB", "WR"]);
});
