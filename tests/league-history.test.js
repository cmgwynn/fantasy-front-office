const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const sandbox = { window: {}, console };
vm.createContext(sandbox);
for (const file of ["league-records.js", "playoff-results.js", "league-history.js"]) vm.runInContext(read(file), sandbox);
vm.runInContext("var FFORecords = window.FFORecords;", sandbox);
const { buildHistory, rivalry } = sandbox.window.FFOHistory;
const { teamStatus } = sandbox.window.FFOPlayoffResults;

const game = (week, homeId, awayId, homeScore, awayScore) => ({ week, completed: true, homeId, awayId, homeScore, awayScore });
const team = (rosterId, ownerId, name = ownerId) => ({ rosterId, ownerId, name });
const seasons = [
  // Roster numbers swap between years, so results must follow the account.
  { season: "2026", leagueId: "b", errors: [], teams: [team("1", "ann", "Ann 26"), team("2", "bob"), team("3", "cat"), team("4", "dee")],
    games: [game(1, "1", "2", 110, 90), game(1, "3", "4", 80, 70), game(2, "1", "3", 100, 95), game(2, "2", "4", 60, 50)] },
  { season: "2025", leagueId: "a", errors: [], teams: [team("2", "ann", "Ann 25"), team("1", "bob"), team("3", "cat"), team("4", "eve")],
    games: [game(1, "2", "1", 120, 119), game(1, "3", "4", 80, 70), game(2, "1", "3", 100, 40), game(2, "2", "4", 90, 50)] }
];
const brackets = {
  a: [{ m: 1, r: 1, p: 1, t1: 2, t2: 1, w: 1, l: 2 }],
  b: [{ m: 1, r: 1, p: 1, t1: 1, t2: 3, w: null, l: null }]
};
const build = (settled = () => true) => buildHistory(seasons, id => brackets[id], settled, teamStatus);
const find = (history, id) => history.managers.find(manager => manager.id === id);

test("titles, finals and playoff trips follow accounts across roster numbers", () => {
  const history = build();
  assert.equal(find(history, "bob").titles.join(), "2025");
  assert.deepEqual([find(history, "ann").finals, find(history, "ann").playoffs, find(history, "ann").ranked, find(history, "ann").best], [2, 2, 2, 2]);
  assert.equal(find(history, "ann").titles.length, 0);
  assert.equal(find(history, "eve").current, false);
  assert.equal(find(history, "dee").playoffs, 0);
});

test("the timeline names past champions and only the finalists while a final is unplayed", () => {
  const [now, then] = build().timeline;
  assert.equal(now.season, "2026");
  assert.equal(now.champion, null);
  assert.equal(now.finalists.map(side => side.managerId).join(), "ann,cat");
  assert.deepEqual([then.champion.managerId, then.runnerUp.managerId, then.leader.managerId, then.leader.record], ["bob", "ann", "ann", "2-0"]);
});

test("a season whose playoff field is not final adds no playoff trip or finalist", () => {
  const history = build(season => season.season !== "2026");
  assert.equal(find(history, "ann").playoffs, 1);
  assert.equal(find(history, "cat").finals, 0);
  assert.equal(history.timeline[0].finalists.length, 0);
});

test("all-time records cover streaks across seasons and high scores that lost", () => {
  const { records } = build();
  assert.deepEqual([records.streak.managerId, records.streak.length, records.streak.fromSeason, records.streak.toSeason], ["ann", 4, "2025", "2026"]);
  assert.deepEqual([records.highLoss.managerId, records.highLoss.points, records.highLoss.opponentId], ["bob", 119, "ann"]);
  assert.equal(records.highest.points, 120);
});

test("a rivalry reads the same from either side and adds playoff meetings", () => {
  const history = build();
  const one = rivalry(history, seasons, "ann", "bob"), two = rivalry(history, seasons, "bob", "ann");
  assert.deepEqual([one.winsA, one.winsB, one.playoffA, one.playoffB, one.pointsA], [2, 0, 0, 1, 230]);
  assert.deepEqual([two.winsA, two.winsB, two.playoffA, two.playoffB, two.pointsB], [0, 2, 1, 0, 230]);
  assert.equal(one.meetings.map(item => `${item.season}:${item.a}-${item.b}`).join(), "2026:110-90,2025:120-119");
  assert.equal(rivalry(history, seasons, "ann", "ann"), null);
});

test("missing brackets leave titles out instead of guessing a champion", () => {
  const history = buildHistory(seasons, () => null, () => true, teamStatus);
  assert.ok(history.managers.every(manager => !manager.titles.length && !manager.ranked));
  assert.ok(history.timeline.every(item => !item.champion && !item.finalists.length));
});

test("each manager keeps one finish per ranked season", () => {
  const history = build();
  assert.deepEqual(find(history, "ann").finishes.map(item => [item.season, item.state].join()), ["2025,done", "2026,alive"]);
  assert.equal(find(history, "bob").finishes[0].place, 1);
  assert.equal(history.owners.get("2025:2"), "ann");
});
