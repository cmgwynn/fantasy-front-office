const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../weekly-matchups.js"), "utf8"), sandbox);
const { aggregate, compare, shortlist, projectionMinimums } = sandbox.window.FFOWeeklyMatchups;
const teams = Array.from({ length: 32 }, (_, index) => `T${index}`);
const options = { season: "2026", weeks: [1, 2, 3], position: "WR", receptionPoints: 1, teams };
const fixtures = () => teams.flatMap((opponent, index) => [1, 2, 3].map(week => ({
  player_id: `wr${index}`, player: { position: "WR", team: "WRONG_CURRENT_TEAM" }, team: teams[(index + 1) % 32],
  opponent, week, season: "2026", season_type: "regular", game_id: `${week}:${index}`,
  stats: { gp: 1, off_snp: 20, pts_ppr: index + 10, pts_half_ppr: index + 5, pts_std: index }
})));

test("shortlists enforce exact position-aware projection minimums and keep low output last", () => {
  for (const [position, minimum] of Object.entries(projectionMinimums)) {
    const entry = (id, projection, rating = 100, adjustment = 0.1) => ({
      player: { id, position, projectedPoints: projection }, matchup: { rating, adjustment }
    });
    const entries = [entry("low", minimum - 0.01), entry("boundary", minimum, 0, -0.1),
      entry("high", minimum + 6, 40, 0), entry("zero", 0), entry("invalid", NaN)];
    assert.deepEqual(Array.from(shortlist(entries, position), row => row.player.id), ["high", "boundary"]);
    assert.deepEqual(Array.from(shortlist(entries, position, true), row => row.player.id), ["high", "boundary", "low"]);
    assert.equal(shortlist(entries, position, true).at(-1).lowOutput, true);
    assert.equal(shortlist(entries, position).at(-1).lowOutput, false);
  }
});

test("shortlist ranks scoring potential ahead of matchup alone, bounds adjustment and rejects missing evidence", () => {
  const entry = (id, projectedPoints, rating, adjustment) => ({
    player: { id, position: "WR", projectedPoints }, matchup: { rating, adjustment }
  });
  const result = shortlist([entry("easy-low", 8, 100, 0.1), entry("tough-star", 20, 0, -0.1),
    entry("missing", 30, null, null), entry("bounded", 10, 100, 50)], "WR");
  assert.deepEqual(Array.from(result, row => row.player.id), ["tough-star", "bounded", "easy-low"]);
  assert.equal(result[1].score, 11);
  assert.throws(() => shortlist([], "K"), /Unsupported/);
});

test("weekly positional matchup ratings use historical row opponents, not current player teams", () => {
  const result = aggregate(fixtures(), options);
  assert.equal(result.qualifiedTeams, 32);
  assert.equal(result.ratings.T0.rating, 0);
  assert.equal(result.ratings.T31.rating, 100);
  assert.equal(result.ratings.T31.average, 41);
  assert.equal(result.ratings.T31.games, 3);
  assert.equal(result.ratings.T31.confidence, "Low");
  assert.equal(result.ratings.T31.adjustment, 0.1);
  assert.equal(result.ratings.T0.adjustment, -0.1);
});

test("matchup aggregation preserves zero/negative fantasy scores, sums position groups, and uses exact scoring presets", () => {
  const rows = fixtures();
  rows[0].stats.pts_ppr = -5;
  rows[1].stats.pts_ppr = 0;
  rows[2].stats.pts_ppr = 2;
  rows.push({ ...rows[2], player_id: "secondWR", stats: { gp: 1, off_snp: 5, pts_ppr: 6 } });
  assert.equal(aggregate(rows, options).ratings.T0.average, 1);
  assert.equal(aggregate(fixtures(), { ...options, receptionPoints: 0.5 }).ratings.T31.average, 36);
  assert.equal(aggregate(fixtures(), { ...options, receptionPoints: 0 }).ratings.T31.average, 31);
  assert.throws(() => aggregate(rows, { ...options, receptionPoints: 0.75 }), /Unsupported/);
});

test("matchup evidence excludes future weeks, other seasons, missing historical teams and duplicate rows", () => {
  const rows = fixtures();
  const extra = [
    { ...rows[0], week: 4, stats: { gp: 1, off_snp: 5, pts_ppr: 999 } },
    { ...rows[0], season: "2025" }, { ...rows[0], team: null }, { ...rows[0], season_type: "post" }, rows[0]
  ];
  const result = aggregate([...rows, ...extra], options);
  assert.equal(result.ratings.T0, undefined);
  assert.equal(result.ratings.T1.average, 11);
  assert.equal(result.excluded, 5);
});

test("missing individual scores invalidate the game; missing defenses do not receive invented neutral ratings", () => {
  const rows = fixtures();
  rows[0].stats.pts_ppr = undefined;
  const partial = aggregate(rows, options);
  assert.equal(partial.ratings.T0, undefined);
  assert.equal(partial.qualifiedTeams, 31);
  const tooSmall = aggregate(fixtures().filter(row => Number(row.opponent.slice(1)) < 23), options);
  assert.equal(tooSmall.qualifiedTeams, 23);
  assert.equal(tooSmall.ratings.T1.rating, null);
});

test("provider sparse zero-score participants count only with all unranked sentinels and no scoring counters", () => {
  const rows = fixtures();
  rows.push({ ...rows[0], player_id: "zero", stats: { gp: 1, off_snp: 2, pos_rank_ppr: 999, pos_rank_half_ppr: 999, pos_rank_std: 999 } });
  assert.equal(aggregate(rows, options).ratings.T0.average, 10);
  rows.at(-1).stats.rec_yd = 15;
  assert.equal(aggregate(rows, options).ratings.T0, undefined);
});

test("equal defensive allowances share a neutral percentile rather than arbitrary tiebreak ranks", () => {
  const rows = fixtures().map(row => ({ ...row, stats: { gp: 1, off_snp: 5, pts_ppr: 10 } }));
  const result = aggregate(rows, options);
  assert.ok(Object.values(result.ratings).every(entry => entry.rating === 50 && entry.adjustment === 0));
});

test("conflicting historical game metadata fails explicitly", () => {
  const rows = fixtures();
  rows.push({ ...rows[0], player_id: "conflict", team: "T5" });
  assert.throws(() => aggregate(rows, options), /Conflicting/);
});

test("start/sit considers availability before matchup and never invents missing projections", () => {
  const a = { projection: 20, adjustment: 0.1, unavailable: true };
  const b = { projection: 10, adjustment: -0.1, unavailable: false };
  assert.equal(compare(a, b).preferred, "b");
  assert.equal(compare(a, { ...b, unavailable: true }).reason, "Neither player is an available starter this week.");
  assert.match(compare({ ...a, projection: undefined }, b).reason, /missing or invalid/);
});

test("start/sit uses bounded sensitivity only with both matchup inputs and marks close calls", () => {
  const a = { projection: 12, adjustment: -0.1, unavailable: false };
  const b = { projection: 11, adjustment: 0.1, unavailable: false };
  const advice = compare(a, b);
  assert.equal(advice.preferred, "b");
  assert.ok(Math.abs(advice.adjusted.a - 10.8) < 0.000001);
  assert.ok(Math.abs(advice.adjusted.b - 12.1) < 0.000001);
  const partial = compare(a, { ...b, adjustment: null });
  assert.equal(partial.preferred, "a");
  assert.equal(partial.adjusted, null);
  assert.match(partial.basis, /coverage incomplete/);
  assert.equal(compare(a, { ...a, adjustment: -0.09 }).close, true);
});

const { seasonRank, playerLog, edges } = sandbox.window.FFOWeeklyMatchups;

test("season matchup rank counts 1 as the most points allowed, per game, and needs real coverage", () => {
  const stats = Object.fromEntries(teams.map((team, index) => [team, { gp: index === 0 ? 5 : 10, fan_pts_allow_qb: index === 0 ? 150 : 100 + index }]));
  assert.equal(seasonRank(stats, teams, "T0", "QB").rank, 1); // 30 a game from fewer games
  assert.equal(seasonRank(stats, teams, "T31", "QB").rank, 2);
  assert.equal(seasonRank(stats, teams, "T1", "QB").rank, 32);
  assert.equal(seasonRank(stats, teams, "T1", "WR"), null);
  assert.equal(seasonRank(Object.fromEntries(Object.entries(stats).slice(0, 20)), teams, "T0", "QB"), null);
});

const week = (number, points, finish, extra = {}) => ({ week: number, opponent: "WSH", is_away_team: false,
  stats: { gp: 1, off_snp: 60, tm_off_snp: 60, pts_ppr: points, pos_rank_ppr: finish, ...extra } });
const weekly = rows => Object.fromEntries(rows.map(row => [row.week, row]));

test("player log grades finishes, skips unplayed and future weeks, and leaves out relief appearances", () => {
  const stats = weekly([week(1, 25, 3), week(2, 12, 24), week(3, 4, 25), week(4, 1, 34, { off_snp: 5 }), week(5, 0, 999, { gp: 0 }), week(6, 40, 1)]);
  const projections = { 1: { stats: { pts_ppr: 20 } }, 2: { stats: { pts_ppr: 15 } }, 3: null };
  const result = playerLog({ stats, projections, position: "QB", beforeWeek: 6, score: line => line.pts_ppr });
  assert.deepEqual(Array.from(result.log, game => [game.week, game.grade, game.partial]), [[1, "good", false], [2, "ok", false], [3, "bad", false], [4, "bad", true]]);
  assert.deepEqual([result.games, result.good, result.bad, result.low, result.high], [3, 1, 1, 4, 25]);
  assert.deepEqual([result.compared, result.beat, result.versusProjection], [2, 1, 1]);
  assert.equal(result.log[0].opponent, "WAS");
});

test("player log keeps scores without projections and falls back to standard points as a whole", () => {
  const stats = weekly([week(1, 25, 3), week(2, 12, 15), week(3, undefined, 999)]);
  const result = playerLog({ stats, projections: null, position: "RB", beforeWeek: 17, score: line => line.pts_ppr === 12 ? null : line.pts_ppr });
  const scoreless = playerLog({ stats, projections: null, position: "RB", beforeWeek: 17, score: line => line.pts_ppr ?? null });
  assert.equal(scoreless.usesLeagueScoring, true);
  assert.equal(scoreless.log[2].points, 0);
  assert.equal(result.usesLeagueScoring, false);
  assert.deepEqual(Array.from(result.log, game => game.points), [25, 12, 0]);
  assert.equal(result.versusProjection, null);
});

test("edges call small gaps even and stay silent without evidence", () => {
  const log = (games, bad) => ({ games, bad });
  assert.deepEqual({ ...edges({ position: "QB", teamPoints: 20, projection: 17.7, rank: { rank: 5 }, log: log(5, 3) }, { position: "QB", teamPoints: 24, projection: 16.9, rank: { rank: 15 }, log: log(4, 0) }) },
    { projection: "even", teamPoints: "b", matchup: "a", steadier: "b" });
  assert.deepEqual({ ...edges({ position: "WR", teamPoints: 28, projection: 10, rank: null, log: log(2, 0) }, { position: "WR", teamPoints: 17, projection: 14, rank: { rank: 1 }, log: null }) },
    { projection: "b", teamPoints: "unreliable", matchup: null, steadier: null });
});

test("a matchup cannot turn a close projection into a clear pick", () => {
  const result = compare({ projection: 17.7, adjustment: 0.1 }, { projection: 16.9, adjustment: -0.1 });
  assert.equal(result.preferred, "a");
  assert.equal(result.close, true);
});
