const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const slice = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const app = read("app.js"), gameday = read("gameday.js");

const player = (id, team, projectedPoints) => ({ id, team, projectedPoints });
const PLAYERS = { a: player("a", "CIN", 20), b: player("b", "DAL", 10), c: player("c", "BAL", 15), d: player("d", "DAL", 12) };
const GAMES = { CIN: { state: "in", remaining: 0.5 }, BAL: { state: "in", remaining: 0.5 }, DAL: { state: "pre", remaining: 1 } };
const POINTS = { a: 18, c: 4 };

function setup({ games = {}, points = {}, sides = false, week = 17 } = {}) {
  const sandbox = {
    window: {}, normalizeTeamCode: String, teamCode: String, INACTIVE_STATUSES: ["Out"],
    state: { week: 17, players: PLAYERS, activeLeague: { provider: "sleeper", leagueId: "1", season: "2026" }, managers: [{ rosterId: 1, starters: ["a", "b"] }, { rosterId: 2, starters: ["c", "d"] }, { rosterId: 3, starters: [] }] }
  };
  vm.createContext(sandbox);
  vm.runInContext(slice(gameday, "  function playerGame(", "  function scoreSleeperProjection(") + slice(gameday, "  function finalizeLeague(", "  function buildAlerts(")
    + slice(app, "// Where a player's week stands", "// ESPN's originals are about 250 KB"), sandbox);
  const byTeam = { CIN: { state: "pre", remaining: 1 }, BAL: { state: "pre", remaining: 1 }, DAL: { state: "pre", remaining: 1 }, ...games };
  const side = (teamId, ids) => ({ teamId, points: null, players: ids.map(id => ({ id, team: PLAYERS[id].team, proj: PLAYERS[id].projectedPoints, points: points[id] || 0, injury: "" })) });
  const raw = { key: "sleeper:1", me: side("1", ["a", "b"]), opp: side("2", ["c", "d"]), pickup: { points } };
  if (sides) raw.sides = [side("1", ["a", "b"]), side("2", ["c", "d"])];
  const entry = sandbox.finalizeLeague(raw, { byTeam });
  sandbox.window.FFOGameday = { winProbability: sandbox.winProbability, data: { week, season: "2026", scoreboard: { byTeam }, leagues: [entry] } };
  return { sandbox, entry };
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} should equal ${b}`);

for (const [name, options] of [["before games", {}], ["with games underway", { games: GAMES, points: POINTS }], ["once every game is final", { games: Object.fromEntries(Object.keys(GAMES).map(team => [team, { state: "post", remaining: 0 }])), points: POINTS }]]) {
  test(`one win chance on every page ${name}`, () => {
    for (const sides of [true, false]) {
      const { sandbox, entry } = setup({ ...options, sides });
      near(sandbox.getMatchupOdds(1, 2).pct, entry.winPct);
      near(sandbox.getMatchupOdds("2", "1").pct, 100 - entry.winPct);
      near(sandbox.getLiveWinProb([PLAYERS.a, PLAYERS.b], [PLAYERS.c, PLAYERS.d]), entry.winPct);
    }
  });
}

test("the loaded starters give the same chance when Gameday holds another week, and a team without a lineup gets none", () => {
  const { sandbox, entry } = setup({ sides: true, week: 16 });
  near(sandbox.getMatchupOdds(1, 2).pct, entry.winPct);
  assert.equal(sandbox.getMatchupOdds(1, 3), null);
});

test("no page works out this week's chance with a second formula", () => {
  assert.doesNotMatch(slice(app, "function getLiveWinProb(", "// One team's set lineup"), /computeHeadToHeadWinProb/);
  for (const file of ["league-schedule.js", "share-cards.js"]) assert.match(read(file), /getScheduleLive\(game, week\)/);
  assert.match(read("playoff-results.js"), /getSetLineupSide\(manager\.rosterId\)/);
});
