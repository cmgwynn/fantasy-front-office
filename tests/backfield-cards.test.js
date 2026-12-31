const test = require("node:test");
const assert = require("node:assert/strict");
const { touchdownChance, summarize, render, reads } = require("../backfield-cards.js");

const recent = (all, inside10) => ({ all, early: all, passing: 0, short: 0, inside10, twoMinute: 0, carries: all, targets: 0, byWeek: [all] });
const table = rank => ({ yardsPerCarry: 4, lineYards: 3, stuffRate: 0.2, touchdownsPerGame: 1, targetsPerGame: 5,
  ranks: { yardsPerCarry: rank, lineYards: rank, stuffRate: rank, touchdownsPerGame: rank, targetsPerGame: rank } });
const team = (opponent, players) => ({ opponent, implied: 24, teamTouchdowns: 2.5, backShare: 0.4, recentWeeks: [16],
  totals: { all: 30, early: 30, passing: 0, short: 0, inside10: 10, twoMinute: 0 }, players });
const data = () => ({ version: 1, week: 17,
  games: [{ id: "g", date: "2026-12-31", time: "20:15", home: "CIN", away: "BAL", indoors: false, lines: { spread: 11.5, total: 51.5 }, firstLines: { spread: 9.5, total: 51.5 }, firstSeen: "2026-12-29T12:00:00Z" }],
  teams: {
    BAL: team("CIN", [{ id: "a", sleeperId: "1", name: "Starter <b>", rosterStatus: "ACT", share: 0.3, recent: recent(20, 8) }, { id: "b", sleeperId: "2", name: "Backup", rosterStatus: "ACT", share: 0.1, recent: recent(10, 2) }]),
    CIN: team("BAL", [{ id: "c", sleeperId: "3", name: "Other Back", rosterStatus: "ACT", share: 0.4, recent: recent(30, 10) }])
  },
  offense: { BAL: table(5), CIN: table(16) }, defense: { BAL: table(16), CIN: table(4) } });

test("touchdown chances split the backfield total and stay withheld without a line", () => {
  const model = { teamTouchdowns: 2.5, backShare: 0.4, shares: { a: 0.3, b: 0.1 } };
  assert.ok(Math.abs(touchdownChance(model, "a", ["a", "b"]) - (1 - Math.exp(-0.75))) < 1e-9);
  assert.equal(touchdownChance({ ...model, teamTouchdowns: null }, "a", ["a", "b"]), null);
});

test("an injured starter's work moves to the active backs", () => {
  const healthy = summarize(data(), "BAL").shown.find(player => player.id === "b").touchdownChance;
  const summary = summarize(data(), "BAL", id => id === "1" ? { injuryStatus: "Out" } : null);
  assert.deepEqual(summary.shown.map(player => player.id), ["b"]);
  assert.ok(summary.shown[0].touchdownChance > healthy);
  assert.deepEqual(summary.absent.map(player => player.id), ["a"]);
  assert.match(reads(data(), summary)[0], /unavailable \(Out\)/);
});

test("a back who changed teams is dropped from his old card", () => {
  assert.deepEqual(summarize(data(), "BAL", id => id === "1" ? { team: "NYG" } : null).shown.map(player => player.id), ["b"]);
});

test("cards show line movement, escape names, mark small samples and filter to the roster", () => {
  const html = render(data());
  assert.match(html, /CIN -11\.5, total 51\.5 · was CIN -9\.5, total 51\.5 on Dec 29/);
  assert.match(html, /Thu, Dec 31 8:15 PM ET/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(html, /few plays/);
  assert.doesNotMatch(html, /proj pts/);
  const lookup = id => ({ onRoster: id === "3", projection: 12.34 });
  const mine = render(data(), { filter: "ROSTER", lookup, hasLeague: true });
  assert.match(mine, /data-backfield="CIN"/);
  assert.doesNotMatch(mine, /data-backfield="BAL"/);
  assert.match(mine, /12\.3/);
  assert.match(render(data(), { filter: "ROSTER" }), /No running back/);
});
