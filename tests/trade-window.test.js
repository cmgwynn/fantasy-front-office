const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));

function harness(week = 11, season = "2026") {
  const state = { week, currentNflSelection: { season, week }, players: {}, managers: [], rawStats: {}, activeLeague: null };
  const context = vm.createContext({ state, sleeperNflStateCache: { data: null },
    getScoringDecisionIssue: () => "", getNewsletterLeagueKey: () => "", getPlayoffWeeksForActiveLeague: () => [15, 16, 17],
    getWaiverRosterNeeds: () => ({ fitByPosition: {} }), getWaiverRankMetric: () => null,
    getPlayerGameDayStatus: player => ({ locked: Boolean(player.locked) }) });
  vm.runInContext(`${slice("function parseNflWeek", "function renderCurrentWeekLabel")}
    ${slice("function getLiveNflWeek", "const isViewingOtherWeek")}
    ${slice("const sleeperTradeRules", "function renderTradeWindow")}
    ${slice("function canSuggestDrop", "function getFaabDropCandidates")}
    ${slice("const SIDELINED", "function renderWaiversTab")}
    this.rules = sleeperTradeRules;`, context);
  const league = (settings, leagueType = 0, status = "in_season") => ({ provider: "sleeper", name: "Home", season: "2026", leagueType, ...context.rules({ settings, status }) });
  return { context, state, league };
}

test("trades stay open through the deadline week and close the week after", () => {
  const { context, state, league } = harness(10);
  const home = league({ trade_deadline: 11 });
  assert.equal(context.getTradeWindow(home).closed, false);
  state.currentNflSelection.week = 11;
  assert.match(context.getTradeWindow(home).text, /Last chance/);
  assert.equal(context.getTradeWindow(home).closed, false);
  state.currentNflSelection.week = 12;
  assert.equal(context.getTradeWindow(home).closed, true);
  state.week = 5;
  assert.equal(context.getTradeWindow(home).closed, true, "Looking at an old week does not reopen trading");
});

test("no deadline, an unknown week and unknown settings all leave trading open", () => {
  const { context, state, league } = harness(17);
  for (const value of [0, 99, undefined]) assert.equal(context.getTradeWindow(league({ trade_deadline: value })).closed, false);
  state.currentNflSelection = null;
  assert.equal(context.getTradeWindow(league({ trade_deadline: 11 })).closed, false);
  assert.equal(context.getTradeWindow({ provider: "yahoo", name: "Y", season: "2026", leagueType: 0 }).closed, false);
});

test("leagues with trades off are closed, and only keeper leagues reopen after the season", () => {
  const { context, state, league } = harness(3);
  assert.equal(context.getTradeWindow(league({ trade_deadline: 99, disable_trades: 1 })).closed, true);
  state.currentNflSelection.week = 18;
  assert.equal(context.getTradeWindow(league({ trade_deadline: 11 }, 2)).closed, true);
  assert.equal(context.getTradeWindow(league({ trade_deadline: 11 }, 2, "complete")).closed, false);
  assert.equal(context.getTradeWindow(league({ trade_deadline: 99 }, 0, "complete")).closed, true);
});

test("ESPN deadlines are a moment in time", () => {
  const { context } = harness();
  const league = { provider: "espn", name: "E", season: "2026", leagueType: 0, tradeDeadlineAt: 1000 };
  assert.equal(context.getTradeWindow(league, 999).closed, false);
  assert.equal(context.getTradeWindow(league, 1000).closed, true);
});

function waivers(week, leagueType) {
  const h = harness(week);
  h.state.activeLeague = h.league({}, leagueType);
  const add = (id, injuryStatus, baseValue, extra = {}) => { h.state.players[id] = { id, name: id, position: "RB", team: "KC", isCurrentNfl: true, injuryStatus, baseValue, byeWeek: 0, projectedPoints: 8, seasonPpg: 8, vorpScore: 1, ...extra }; };
  add("healthy", "Healthy", 1000); add("star", "IR", 4000, { projectedPoints: 0 }); add("scrub", "Out", 500, { projectedPoints: 0 });
  add("byeDefense", "Healthy", 900, { position: "DEF", byeWeek: week });
  add("doubt", "Doubtful", 900); add("played", "Healthy", 800, { locked: true });
  const ids = list => Array.from(list, player => player.id);
  return { ...h, targets: pin => ids(h.context.getWaiverCandidates({ players: [] }, "ALL", pin)), stashes: () => ids(h.context.getWaiverStashes({ players: [] })) };
}

test("waiver targets leave out injured players, and only valuable ones are stashes", () => {
  const { targets, stashes } = waivers(8, 0);
  assert.deepEqual(targets().sort(), ["healthy", "played"]);
  assert.deepEqual(stashes(), ["star"]);
  assert.ok(targets("star").includes("star"), "A player opened from another page still shows");
});

test("a redraft league's last week has no stashes and nobody who already played; dynasty keeps both", () => {
  const redraft = waivers(17, 0), dynasty = waivers(17, 2);
  assert.deepEqual(redraft.targets(), ["healthy"]);
  assert.deepEqual(redraft.stashes(), []);
  assert.deepEqual(dynasty.stashes(), ["star"]);
  assert.ok(dynasty.targets().includes("played"));
});

test("suggested drops spare bye players and anyone worth more than the pickup", () => {
  const { context, state } = waivers(8, 0), add = { baseValue: 1000 };
  const ok = player => context.canSuggestDrop({ position: "WR", baseValue: 500, byeWeek: 0, ...player }, add);
  assert.equal(ok({}), true);
  assert.equal(ok({ byeWeek: 8 }), false);
  assert.equal(ok({ baseValue: 3000 }), false);
  assert.equal(ok({ position: "DEF", byeWeek: 8 }), true);
  state.week = 17; add.projectedPoints = 8;
  assert.equal(ok({ baseValue: 3000, projectedPoints: 0 }), true, "Only points count in a redraft league's last week");
  assert.equal(ok({ baseValue: 300, projectedPoints: 9 }), false);
});
