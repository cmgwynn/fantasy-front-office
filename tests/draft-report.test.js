const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const app = read("app.js");
const eligibleSource = app.slice(app.indexOf("function isPosEligible"), app.indexOf("function replacementPpg"));

function runtime(fetchJson, extra = {}) {
  const nodes = Object.fromEntries(["draftReport", "draftReportStatus"].map(id => [id, { innerHTML: "", textContent: "", setAttribute() {} }]));
  nodes.teamSelect = { value: "0" };
  const notes = {};
  const sandbox = {
    window: {}, console, document: { getElementById: id => nodes[id] || null, querySelectorAll: () => [], addEventListener() {} }, FFOData: { fetchJson },
    state: { managers: [{ rosterId: 1, teamName: "One" }, { rosterId: 2, teamName: "<Two>" }], players: {}, activeLeague: null }, getLeagueRecordsKey: () => "k",
    draftEscapeHtml: value => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), ordinalSuffix: n => `${n}th`,
    setPageNote: (id, html) => { notes[id] = html; }, phoneFoldOpen: () => true, avatarUrl: player => `photo:${player.id}`, playerSurname: name => name.split(" ").at(-1),
    ESPN_POSITION_CODES: { 1: "QB", 2: "RB", 16: "DEF" }, ESPN_TEAM_CODES: { 8: "DET", 26: "SEA" },
    FFOWrapped: { ui: { playerFace: player => `[face:${player.id}]`, teamIcon: id => `[team:${id}]`, teamName: id => id === "1" ? "One" : "<Two>", initials: name => name[0] } }, ...extra
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`${eligibleSource}\n${read("scoring.js")}\n${read("draft-report.js")}`, sandbox);
  return { sandbox, nodes, notes, api: sandbox.window.FFODraftReport };
}
const { gradeDraft, scoreSeason } = runtime(() => Promise.reject(new Error("unused"))).api;

// Two teams, one QB and one RB slot each. The third-best player at a position is what is left over.
const players = [
  ["q1", "QB", 300], ["q2", "QB", 250], ["q3", "QB", 200], ["r1", "RB", 320], ["r2", "RB", 180], ["r3", "RB", 100], ["r4", "RB", 40]
].map(([id, position, points]) => ({ id, position, points, games: 10 }));
const pick = (number, teamId, playerId, extra = {}) => ({ pick: number, round: Math.ceil(number / 2), teamId, playerId, ...extra });
const draft = (picks, extra = {}) => gradeDraft({ picks, players, slots: ["QB", "RB"], teams: 2, ...extra });

test("picks are worth points above the best leftover at their position", () => {
  const report = draft([pick(1, 1, "q2"), pick(2, 2, "r4"), pick(3, 2, "r1"), pick(4, 1, "r3")]);
  const value = id => report.picks.find(row => row.playerId === id).value;
  assert.deepEqual([value("q2"), value("r4"), value("r1"), value("r3")], [50, 0, 220, 0]);
  const steal = report.steals[0];
  assert.equal(steal.playerId, "r1");
  assert.equal(steal.letter, "A+");
  assert.deepEqual([steal.draftedAs, steal.finish], [2, 1]);
  assert.ok(["r3", "r4"].includes(report.busts[0].playerId));
  assert.equal(report.teams[0].id, "2");
  assert.equal(report.teams[0].best.playerId, "r1");
  assert.ok(report.teams[0].worst.surplus <= 0);
});

test("an early miss is graded harder than a late one, and expectations never rise later in a draft", () => {
  const pool = Array.from({ length: 24 }, (_, index) => ({ id: `p${index + 1}`, position: "RB", points: 300 - index * 10, games: 12 }));
  const picks = pool.map((item, index) => pick(index + 1, index % 2 + 1, item.id));
  picks[1].playerId = "zero1"; picks[22].playerId = "zero2";
  const report = gradeDraft({ picks, players: pool, slots: ["RB", "RB"], teams: 2, positionOf: () => "RB" });
  const rows = report.picks;
  assert.ok(rows.every((row, index) => index === 0 || row.expected <= rows[index - 1].expected));
  assert.equal(rows[1].letter, "F");
  assert.equal(rows[22].letter, "C");
  assert.equal(rows[1].finish, null);
  assert.ok(Math.abs(report.teams.reduce((sum, team) => sum + team.picks, 0) - 24) < 1e-9);
});

test("keepers are not graded, auctions are graded by price, and an unplayed season has no grades", () => {
  const kept = draft([pick(1, 1, "q1", { keeper: true }), pick(2, 2, "r1"), pick(3, 1, "r2"), pick(4, 2, "q3")]);
  assert.equal(kept.picks[0].letter, null);
  assert.ok(![...kept.steals, ...kept.busts].some(row => row.playerId === "q1"));
  const auction = draft([pick(1, 1, "r4", { price: 1 }), pick(2, 2, "r1", { price: 60 }), pick(3, 1, "q2", { price: 20 }), pick(4, 2, "r3", { price: 5 })]);
  assert.equal(auction.auction, true);
  assert.deepEqual([...auction.picks.map(row => row.order)], [4, 1, 2, 3]);
  assert.equal(gradeDraft({ picks: [pick(1, 1, "q1"), pick(2, 2, "r1")], players: [], slots: ["QB"], teams: 2, positionOf: () => "QB" }), null);
});

test("finished stats count a missing counter as zero and skip only rules that cannot be scored", () => {
  const rules = { rush_yd: 0.1, rush_td: 6, rec: 1, fum_lost: -2, made_up_rule: 5 };
  assert.ok(Math.abs(scoreSeason({ gp: 3, rush_yd: 100, rush_td: 1 }, rules, "RB") - 16) < 1e-9);
});

test("a Sleeper draft loads, grades and renders with names escaped", async () => {
  const league = { provider: "sleeper", leagueId: "9", season: "2026", name: "L", rosterPositions: ["QB", "RB", "BN"], scoringSettings: { rush_yd: 0.1 } };
  const meta = (first_name, position) => ({ first_name, last_name: "<b>", position, team: "SEA" });
  const feeds = {
    "https://api.sleeper.app/v1/league/9/drafts": [{ draft_id: "old", status: "complete", settings: { rounds: 1, teams: 2 } }, { draft_id: "d", status: "complete", type: "snake", settings: { rounds: 2, teams: 2 } }, { draft_id: "x", status: "pre_draft", settings: { rounds: 20, teams: 2 } }],
    "https://api.sleeper.app/v1/draft/d/picks": ["a", "b", "c", "e"].map((id, index) => ({ player_id: id, pick_no: index + 1, round: index < 2 ? 1 : 2, roster_id: index % 2 + 1, metadata: meta(id, "RB") })),
    "https://api.sleeper.app/v1/stats/nfl/regular/2026": { a: { gp: 10, rush_yd: 900 }, b: { gp: 2, rush_yd: 50 }, c: { gp: 12, rush_yd: 1500 }, e: { gp: 9, rush_yd: 300 } }
  };
  const { sandbox, nodes, notes, api } = runtime(url => url in feeds ? Promise.resolve(feeds[url]) : Promise.reject(new Error(url)));
  sandbox.state.activeLeague = league;
  await api.load();
  const html = nodes.draftReport.innerHTML;
  assert.match(html, /Every pick One made/);
  assert.match(html, /\[face:c\]/);
  assert.match(html, /&lt;Two&gt;/);
  assert.doesNotMatch(html, /<Two>|a <b>/);
  assert.match(notes.draftReportNotes, /How picks are graded/);
  assert.equal(api.leagueSpec().rows.length, 2);
  assert.ok(api.teamSpec().rows.every(row => row.image && row.value));
});

test("an ESPN draft uses ESPN's league-scored totals and asks for defenses only in the ranked list", async () => {
  const calls = [];
  const item = (id, position, points) => ({ id, player: { fullName: `P ${id}`, defaultPositionId: position, proTeamId: 26, stats: [{ id: "002026", appliedTotal: points, appliedAverage: points / 10 }] } });
  const { sandbox, nodes, api } = runtime((url, options) => {
    const filter = JSON.parse(options.headers["X-Fantasy-Filter"]).players;
    calls.push(filter);
    return Promise.resolve({ players: filter.filterIds ? [item(4, 2, 0)] : [item(1, 1, 300), item(2, 2, 250), item(-16026, 16, 120), item(5, 2, 90)] });
  });
  sandbox.state.activeLeague = { provider: "espn", leagueId: "7", season: "2026", name: "E", rosterPositions: ["QB", "RB"], espnData: { draftDetail: { drafted: true, picks: [1, 4, 2, -16026].map((playerId, index) => ({ playerId, overallPickNumber: index + 1, roundId: index < 2 ? 1 : 2, teamId: index % 2 + 1 })) } } };
  await api.load();
  assert.deepEqual(calls[1].filterIds.value, [4]);
  assert.match(nodes.draftReport.innerHTML, /\[face:SEA\]/);
  assert.match(nodes.draftReport.innerHTML, /P 1<\/strong><small>Round 1, pick 1 · 300 pts</);
});

test("a failed load says so and can be retried", async () => {
  let fail = true;
  const { sandbox, nodes, api } = runtime(() => fail ? Promise.reject(new Error("down")) : Promise.resolve([]), { console: { error() {} } });
  sandbox.state.activeLeague = { provider: "sleeper", leagueId: "9", season: "2026" };
  await api.load();
  assert.match(nodes.draftReportStatus.textContent, /could not be loaded/);
  fail = false;
  await api.load();
  assert.match(nodes.draftReportStatus.textContent, /no finished draft/);
});
