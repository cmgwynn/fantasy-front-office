const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const sandbox = { window: {}, document: { getElementById: () => null, querySelectorAll: () => [] } };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(`${read("league-records.js")}\nvar FFORecords = window.FFORecords;\n${read("season-wrapped.js")}`, sandbox);
const { buildReport, championFromBracket } = sandbox.window.FFOWrapped;
const app = read("app.js");
const assignSource = app.slice(app.indexOf("function assignLineupPlayersToSlots"), app.indexOf("function calcOptimalLineup"));
const assign = vm.runInNewContext(`const isPosEligible = (pos, slot) => pos === slot; ${assignSource}; assignLineupPlayersToSlots`);

const game = (week, homeScore, awayScore, homeId = "1", awayId = "2") => ({ week, completed: true, homeId, awayId, homeScore, awayScore });
const row = (roster_id, starters, players_points) => ({ roster_id, starters, players: Object.keys(players_points), players_points });
const positions = { q1: "QB", q2: "QB", r1: "RB", x1: "QB", y1: "RB" };
const base = {
  games: [game(1, 30, 20), game(2, 25, 40)], teamIds: [1, 2], slots: ["QB", "RB"], positionOf: id => positions[id] || "", assign,
  lineups: [
    { week: 1, rows: [row(1, ["q1", "r1"], { q1: 20, r1: 10, q2: 5 }), row(2, ["x1", "y1"], { x1: 12, y1: 8 })] },
    { week: 2, rows: [row(1, ["q1", "r1"], { q1: 5, r1: 20, q2: 30 }), row(2, ["x1", "0"], { x1: 40 })] }
  ]
};
const teamOf = (report, id) => report.teams.find(team => team.id === id);
const awardOf = (report, key) => report.awards.find(award => award.key === key);

test("wrapped reports record, best week, MVP and hindsight bench points", () => {
  const team = teamOf(buildReport(base), "1");
  assert.deepEqual([team.wins, team.losses, team.bestWeek.week, team.worstWeek.week], [1, 1, 1, 2]);
  assert.equal(team.mvp.playerId, "r1");
  assert.equal(team.mvp.points, 30);
  assert.equal(team.lineup.left, 25);
  assert.equal(team.lineup.worstWeek.week, 2);
  assert.ok(Math.abs(team.lineup.efficiency - 55 / 80) < 1e-9);
});

test("pickups count only starts made after the add, and only completed moves", () => {
  const add = (playerId, rosterId, leg, status = "complete", type = "waiver") => ({ type, status, leg, adds: { [playerId]: rosterId } });
  const report = buildReport({ ...base, transactions: [
    add("r1", 1, 2), add("q1", 1, 1, "failed"), add("q2", 1, 1),
    { type: "trade", status: "complete", leg: 1, roster_ids: [1, 2], adds: { x1: 2 } }
  ] });
  const moves = teamOf(report, "1").moves;
  assert.deepEqual([moves.adds, moves.trades], [2, 1]);
  assert.deepEqual([moves.pickup.playerId, moves.pickup.points, moves.pickup.starts], ["r1", 20, 1]);
  assert.equal(teamOf(report, "2").moves.pickup, null, "Traded players are not pickups.");
});

test("score-only providers get no invented player, bench, move or champion facts", () => {
  const report = buildReport({ games: base.games, teamIds: [1, 2] });
  const team = teamOf(report, "1");
  assert.deepEqual([team.mvp, team.lineup, team.moves, report.champion], [null, null, null, null]);
  for (const key of ["champion", "coach", "bench", "mvp", "pickup", "active"]) assert.equal(awardOf(report, key), undefined);
  assert.equal(awardOf(report, "points").teamIds.join(), "2");
  assert.equal(buildReport({ games: [], teamIds: [1, 2] }), null);
});

test("champion requires a decided final, and tied leaders share an award", () => {
  assert.equal(championFromBracket([{ r: 1, m: 1, w: 1 }, { r: 2, m: 2, p: 1, w: null }]), null);
  assert.equal(championFromBracket([{ r: 2, m: 2, p: 1, w: 2 }, { r: 2, m: 3, p: 3, w: 1 }]), "2");
  assert.equal(championFromBracket(null), null);
  const tied = buildReport({ games: [game(1, 50, 50)], teamIds: [1, 2] });
  assert.equal(awardOf(tied, "points").teamIds.length, 2);
  assert.equal(awardOf(tied, "closest"), undefined);
  assert.equal(awardOf(tied, "blowout"), undefined);
});

test("wrapped shows faces: player photos with NFL logos, team pictures, and initials when a picture is missing", () => {
  const nodes = { wrappedResults: { innerHTML: "", setAttribute() {} }, wrappedStatus: { textContent: "" }, teamSelect: { value: "0" } };
  const managers = [{ rosterId: 1, teamName: "Mine (me)", ownerAvatar: "https://img/me" }, { rosterId: 2, teamName: "Other <Team> (you)", ownerAvatar: "" }];
  const ui = {
    window: {}, console, document: { getElementById: id => nodes[id] || null, querySelectorAll: () => [] },
    state: { activeLeague: { name: "L", season: 2026, provider: "sleeper", rosterPositions: base.slots }, managers,
      players: { r1: { id: "r1", name: "Run Back", position: "RB", team: "SEA" }, q1: { id: "q1", name: "Q One", position: "QB", team: "KC" }, x1: { id: "x1", name: "X One", position: "QB", team: "KC" } } },
    leagueRecordsCache: new Map([["k", { games: base.games, errors: [] }]]), sleeperWeekRows: new Map([["k", base.lineups]]),
    getLeagueRecordsKey: () => "k", assignLineupPlayersToSlots: assign, ordinalSuffix: n => `${n}th`,
    draftEscapeHtml: value => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    setPageNote() {}, avatarUrl: player => `photo:${player.id}`, teamLogoUrl: team => `logo:${team}`
  };
  vm.createContext(ui);
  const helpers = app.slice(app.indexOf("function splitTeamLabel"), app.indexOf("function renderTeamAvatarHTML")) + app.slice(app.indexOf("function renderTeamAvatarHTML")).split("\n}\n")[0] + "\n}\n";
  vm.runInContext(`${helpers}\n${read("league-records.js")}\nvar FFORecords = window.FFORecords;\n${read("season-wrapped.js")}`, ui);
  ui.window.FFOWrapped.render();
  const html = nodes.wrappedResults.innerHTML;
  assert.match(html, /photo:r1/);
  assert.match(html, /logo:SEA/);
  assert.match(html, /https:\/\/img\/me/);
  assert.match(html, /<span class="team-initials" aria-hidden="true">O&lt;<\/span>/);
  assert.doesNotMatch(html, /<Team>/);
  const rows = ui.window.FFOWrapped.teamSpec().rows;
  assert.equal(rows[0].image, "photo:r1");
  assert.ok(rows.every(row => row.image || row.initials), "Every shared row needs a picture or initials.");
});
