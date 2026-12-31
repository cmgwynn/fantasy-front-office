const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const model = require("../scripts/backfield-model.js");
const cards = require("../backfield-cards.js");

const play = (fields = {}) => ({ game_id: "2026_01_BAL_CIN", season_type: "REG", week: "1", posteam: "BAL", defteam: "CIN", play_type: "run", down: "1", ydstogo: "10",
  yardline_100: "50", half_seconds_remaining: "900", two_point_attempt: "0", qb_kneel: "0", sack: "0", air_yards: "", rusher_player_id: "a", receiver_player_id: "",
  rushing_yards: "4", receiving_yards: "", complete_pass: "0", rush_touchdown: "0", pass_touchdown: "0", lateral_rusher_player_id: "", lateral_receiver_player_id: "", ...fields });

test("CSV parsing handles quotes, commas, line breaks and missing columns", () => {
  assert.deepEqual(model.parseCsv('a,b,c\n1,"x, ""y""\nz",3\r\n4,5,6', ["a", "b"]), [{ a: "1", b: 'x, "y"\nz' }, { a: "4", b: "5" }]);
  assert.deepEqual(model.parseCsv('a,b\n1,\n', ["a", "b"]), [{ a: "1", b: "" }]);
  assert.throws(() => model.parseCsv("a,b\n1,2", ["z"]), /missing columns: z/);
  assert.throws(() => model.parseCsv("a,b,c\n1,2", ["a"]), /expected 3/);
});

test("opportunities count carries and targets, and skip kneels, two-point tries and throwaways", () => {
  const items = model.toOpportunities([play(), play({ qb_kneel: "1" }), play({ two_point_attempt: "1" }), play({ play_type: "no_play" }), play({ season_type: "POST" }),
    play({ play_type: "pass", rusher_player_id: "", receiver_player_id: "b", air_yards: "12", yardline_100: "8", down: "3", ydstogo: "2", pass_touchdown: "1", receiving_yards: "8", complete_pass: "1", half_seconds_remaining: "30" }),
    play({ play_type: "pass", rusher_player_id: "", receiver_player_id: "" })]);
  assert.equal(items.length, 2);
  assert.deepEqual([items[1].carry, items[1].short, items[1].passing, items[1].inside10, items[1].twoMinute, items[1].touchdown, items[1].zone], [false, true, false, true, true, true, "e10"]);
});

test("a positive nflverse spread favors the home team", () => {
  assert.deepEqual(model.impliedTotals({ spread_line: "11.5", total_line: "51.5" }), { home: 31.5, away: 20 });
  assert.equal(model.impliedTotals({ spread_line: "", total_line: "" }), null);
});

test("line yards credit short gains fully, cap long runs and punish losses", () => {
  assert.deepEqual([-2, 0, 3, 4, 8, 60].map(model.lineYards), [-2.4, 0, 3, 4, 6, 7]);
});

test("missed games do not dilute a back's share", () => {
  const items = model.toOpportunities([play(), play({ rusher_player_id: "b" }), play({ week: "2", game_id: "g2", rusher_player_id: "b" })]);
  const { shares, backShare } = model.touchdownShares(items, { r99: 0.1 }, "BAL", new Map([["a", {}], ["b", {}]]), new Set(["a:1:BAL", "b:1:BAL", "b:2:BAL"]));
  assert.equal(backShare, 1);
  assert.ok(Math.abs(shares.a - 0.5) < 1e-9);
  const idle = model.touchdownShares(items, { r99: 0.1 }, "BAL", new Map([["a", {}], ["b", {}]]), new Set(["a:1:BAL", "a:2:BAL", "b:1:BAL", "b:2:BAL"]));
  assert.ok(idle.shares.a < 0.35, "A back who was active but unused must lose share.");
});

test("the build stops when a completed game is missing from play-by-play", () => {
  const game = (id, week, score) => ({ game_id: id, season: "2026", game_type: "REG", week, gameday: "2026-09-10", gametime: "20:15", home_team: "CIN", away_team: "BAL", home_score: score, spread_line: "3", total_line: "45", roof: "outdoors" });
  const games = [game("2026_01_BAL_CIN", "1", "20"), game("missing", "1", "10"), game("next", "2", "")];
  const roster = [{ gsis_id: "a", sleeper_id: "1", full_name: "Back A", position: "RB", team: "BAL", status: "ACT" }];
  const weeklyRoster = [{ gsis_id: "a", game_type: "REG", week: "1", team: "BAL", status: "ACT" }];
  assert.throws(() => model.build({ pbp: [play()], games, roster, weeklyRoster, season: 2026 }), /missing completed games: missing/);
  const result = model.build({ pbp: [play()], games: [games[0], games[2]], roster, weeklyRoster, season: 2026 });
  assert.equal(result.week, 2);
  assert.equal(result.teams.BAL.implied, 21);
  assert.equal(result.teams.BAL.players[0].recent.carries, 1);
  const moved = model.build({ pbp: [play()], games: [games[0], { ...games[2], spread_line: "6" }], roster, weeklyRoster, season: 2026, previous: result });
  assert.deepEqual([moved.games[0].lines.spread, moved.games[0].firstLines.spread], [6, 3]);
});

test("the published file is complete and internally consistent", () => {
  const data = cards.validate(JSON.parse(fs.readFileSync(path.join(__dirname, "../data/backfields.json"), "utf8")));
  assert.ok(data.throughWeek < data.week || data.week === 18);
  for (const game of data.games) for (const code of [game.home, game.away]) {
    const team = data.teams[code];
    assert.ok(team && data.offense[code] && data.defense[code], `${code} is incomplete.`);
    if (game.lines) assert.ok(Math.abs(team.implied + data.teams[team.opponent].implied - game.lines.total) < 0.02);
    for (const key of Object.keys(team.totals)) assert.ok(team.players.reduce((sum, player) => sum + (player.recent?.[key] || 0), 0) <= team.totals[key], `${code} ${key} exceeds the backfield total.`);
  }
  if (data.backtest) assert.ok(data.backtest.brier < data.backtest.baselineBrier, "The touchdown estimate must beat a flat rate.");
});
