const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const app = read("app.js");
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));
const plain = value => JSON.parse(JSON.stringify(value));

// A six-team bracket going into its final: 6 and 2 play for the title, 8 and 1 for third.
const bracket = [
  { m: 1, r: 1, t1: 9, t2: 8, w: 8, l: 9 }, { m: 2, r: 1, t1: 7, t2: 2, w: 2, l: 7 },
  { m: 3, r: 2, t1: 6, t2: 8, w: 6, l: 8, t2_from: { w: 1 } }, { m: 4, r: 2, t1: 1, t2: 2, w: 2, l: 1, t2_from: { w: 2 } },
  { m: 5, r: 2, p: 5, t1: 9, t2: 7, w: 9, l: 7 },
  { m: 6, r: 3, p: 1, t1: 6, t2: 2, w: null, l: null }, { m: 7, r: 3, p: 3, t1: 8, t2: 1, w: null, l: null }
];

function setup({ week = 17, fetchJson, provider = "sleeper" } = {}) {
  const elements = new Map();
  const element = id => { if (!elements.has(id)) elements.set(id, { id, innerHTML: "", textContent: "", hidden: false, className: "" }); return elements.get(id); };
  const managers = Array.from({ length: 10 }, (_, index) => ({ rosterId: index + 1, teamName: `Team ${index + 1}`, wins: 5, losses: 9, players: [], playoffPct: 69 }));
  const calls = { renders: 0 };
  const sandbox = {
    window: {}, console: { error() {} }, setTimeout, Date, URL,
    document: { getElementById: element, querySelector: () => null, addEventListener() {} },
    state: { managers, players: {}, week, currentNflSelection: { season: "2026", week }, activeLeague: { provider, leagueId: "1", season: "2026", playoffWeekStart: 15, playoffRoundType: 0 } },
    getLeagueRecordsKey: () => "key", draftEscapeHtml: String, splitTeamLabel: manager => [manager.teamName, ""], renderTeamAvatarHTML: () => "",
    calcPlayoffWeekProjection: () => ({ total: 100 }), computeHeadToHeadWinProb: () => 50, getSetLineupSide: () => null, getConsolationMode: () => "toilet",
    renderPlayoffBracketTab: () => { calls.renders++; }, renderStandingsTab() {}, renderPowerTab() {}
  };
  sandbox.FFOData = { fetchJson: fetchJson || (async url => url.endsWith("winners_bracket") ? bracket : url.endsWith("losers_bracket") ? [] : [{ roster_id: 6, points: 125.7, starters: [] }, { roster_id: 8, points: 113.3, starters: [] }]) };
  vm.createContext(sandbox);
  vm.runInContext(`${read("playoff-results.js")}\nvar FFOPlayoffResults = window.FFOPlayoffResults;\n${slice("function playoffStanding(", "function rankManagersByCurrentStanding")}`, sandbox);
  return { sandbox, api: sandbox.window.FFOPlayoffResults, element, calls, managers };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

test("each team's playoff status follows the real bracket", () => {
  const { api } = setup();
  const label = id => api.teamStatus(bracket, id).label;
  assert.deepEqual([6, 2, 8, 1, 9, 7, 3].map(label), ["In the final", "In the final", "3rd place game", "3rd place game", "Finished 5th", "Finished 6th", "Missed"]);
  const done = bracket.map(game => game.p === 1 ? { ...game, w: 2, l: 6 } : game.p === 3 ? { ...game, w: 1, l: 8 } : game);
  assert.deepEqual([2, 6, 1, 8].map(id => api.teamStatus(done, id).label), ["Champion", "Runner-up", "Finished 3rd", "Finished 4th"]);
  const early = bracket.filter(game => game.r === 1).map(game => ({ ...game, w: null, l: null }));
  assert.equal(api.teamStatus(early, 9).label, "Still in");
});

test("rounds follow the league's playoff length and byes come from the bracket", () => {
  const { api } = setup();
  assert.deepEqual(plain(api.roundWeeks(15, 3, 0)), [[15], [16], [17]]);
  assert.deepEqual(plain(api.roundWeeks(15, 2, 1)), [[15], [16, 17]]);
  assert.deepEqual(plain(api.roundWeeks(14, 2, 2)), [[14, 15], [16, 17]]);
  assert.deepEqual(plain(api.byeTeams(bracket)).sort(), ["1", "6"]);
});

test("odds become results once the regular season ends, and never a made-up percentage", async () => {
  const early = setup({ week: 14 });
  assert.equal(early.sandbox.playoffStanding(early.managers[5]).text, "69%");
  const late = setup();
  assert.equal(late.sandbox.playoffStanding(late.managers[5]).text, "--");
  late.api.ensure();
  await settle();
  assert.equal(late.sandbox.playoffStanding(late.managers[5]).text, "In the final");
  assert.equal(late.sandbox.playoffStanding(late.managers[2]).text, "Missed");
  const espn = setup({ provider: "espn" });
  assert.equal(espn.sandbox.playoffStanding(espn.managers[5]).text, "--");
  assert.equal(espn.api.applies(), false);
  const { api } = early;
  assert.equal(api.regularSeasonOver({ season: "2026", playoffWeekStart: 15 }, { season: "2027", week: 1 }), true);
  assert.equal(api.regularSeasonOver({ season: "2027", playoffWeekStart: 15 }, { season: "2026", week: 17 }), false);
});

test("the page shows real scores and finalists, not a projected champion", async () => {
  const { api, element } = setup();
  const grid = element("bracketGridContainer");
  const options = { seeds: new Map([["6", 1]]), myRosterId: 6 };
  assert.equal(api.render(grid, options), true);
  assert.match(grid.innerHTML, /Loading/);
  await settle();
  api.render(grid, options);
  assert.match(grid.innerHTML, /125\.7/);
  assert.match(grid.innerHTML, /Final · /);
  assert.doesNotMatch(grid.innerHTML, /Projected champion|champ-callout/);
});

test("a failed load says so, offers a retry and does not loop", async () => {
  let requests = 0;
  const { api, element, calls } = setup({ fetchJson: async () => { requests++; throw new Error("offline"); } });
  const grid = element("bracketGridContainer");
  api.render(grid, { seeds: new Map() });
  await settle();
  for (let i = 0; i < 20; i++) api.render(grid, { seeds: new Map() });
  await settle();
  assert.match(grid.innerHTML, /data-playoff-retry/);
  assert.equal(requests, 2, "Only the first look asks Sleeper, once per bracket.");
  assert.equal(calls.renders, 1);
});

test("GM Inbox does not freeze when league data cannot load", async () => {
  const host = { hidden: false, childNodes: [], innerHTML: "" };
  let asks = 0;
  const gameday = { data: null, freshness: { error: "" }, ensureData: async () => { asks++; if (asks > 50) throw new Error("loop"); gameday.freshness.error = "Scores are down."; return null; } };
  const context = { document: { getElementById: id => id === "gmAllLeagues" ? host : null }, window: { FFOGameday: gameday }, draftEscapeHtml: String, renderContextBar() {} };
  vm.createContext(context);
  vm.runInContext(slice("function renderInboxAllLeagues()", "\ndocument.addEventListener"), context);
  context.renderInboxAllLeagues();
  await settle();
  assert.equal(asks, 1);
  assert.match(host.innerHTML, /Scores are down\. Open Gameday to retry/);
});
