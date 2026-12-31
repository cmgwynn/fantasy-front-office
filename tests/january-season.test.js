const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

test("January and February still belong to the season that kicked off the previous fall", () => {
  const source = app.slice(app.indexOf("function getCalendarNflSeason"), app.indexOf("const DEFAULT_SEASON"));
  const season = vm.runInNewContext(`${source}; getCalendarNflSeason`);
  assert.equal(season(new Date(2027, 0, 1)), "2026");
  assert.equal(season(new Date(2027, 1, 28)), "2026");
  assert.equal(season(new Date(2027, 2, 1)), "2027");
  assert.equal(season(new Date(2026, 11, 31)), "2026");
});
