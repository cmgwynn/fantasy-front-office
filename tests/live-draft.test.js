const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const app = read("app.js");
const between = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));
const sandbox = { window: {}, state: { players: {} }, draftState: { settings: {} }, draftEscapeHtml: String, avatarUrl: player => player.id, playerSurname: name => name.split(" ").at(-1) };
vm.createContext(sandbox);
vm.runInContext(`${between("function isPosEligible", "function replacementPpg")}\n${read("live-draft.js")}\nvar FFOLiveDraft = window.FFOLiveDraft;
${between("// An error the next check cannot fix.", "const LIVE_DRAFT_SECONDS")}`, sandbox);
const L = sandbox.window.FFOLiveDraft;
const plain = value => JSON.parse(JSON.stringify(value));

const league = { leagueId: "L", season: "2027", leagueType: 0, rosterPositions: ["QB", "RB", "FLEX", "BN"], scoringSettings: { rec: 1 } };
const manager = { ownerId: "u2", rosterId: 20 };
const draft = { draft_id: "D", league_id: "L", season: "2027", sport: "nfl", type: "snake", status: "drafting", settings: { teams: 4, rounds: 4, reversal_round: 0 },
  metadata: { scoring_type: "ppr" }, draft_order: { u1: 1, u2: 2, u3: 3, u4: 4 }, slot_to_roster_id: { 1: 10, 2: 20, 3: 30, 4: 40 } };
const record = (pick, slot, extra = {}) => ({ draft_id: "D", player_id: `p${pick}`, pick_no: pick, draft_slot: slot, metadata: { first_name: "A", last_name: `B${pick}`, position: "RB" }, ...extra });
const normalize = (changes = {}, records = [], trades = [], lg = league) => plain(sandbox.normalizeSleeperDraft({ ...draft, ...changes }, records, trades, manager, lg));

test("each kind of draft order gives the right seat", () => {
  const seats = settings => Array.from({ length: 16 }, (_, index) => L.slotAt(index + 1, { teams: 4, ...settings })).join("");
  assert.equal(seats({}), "1234432112344321");
  assert.equal(seats({ order: "linear" }), "1234123412341234");
  assert.equal(seats({ reversalRound: 3 }), "1234432143211234");
});

test("traded picks move to the team that holds them now", () => {
  const { settings } = normalize({ type: "linear" }, [], [
    { season: "2027", round: 1, roster_id: 10, owner_id: 20 }, { season: "2027", round: 2, roster_id: 20, owner_id: 30 }, { season: "2028", round: 1, roster_id: 40, owner_id: 20 }]);
  assert.deepEqual(plain(L.picksFor(2, settings)), [1, 2, 10, 14]);
  assert.throws(() => normalize({ slot_to_roster_id: null }, [], [{ season: "2027", round: 1, roster_id: 10, owner_id: 20 }]), /traded picks/);
});

test("the feed is checked, and only keepers may sit ahead of the draft", () => {
  assert.equal(normalize({}, [record(2, 2), record(1, 1)]).picks.map(pick => pick.playerId).join(), "p1,p2");
  assert.equal(normalize({}, [record(1, 1), record(7, 2, { is_keeper: true })]).picks.length, 2);
  assert.throws(() => normalize({}, [record(1, 1), record(3, 3)]), /missing or repeated/);
  assert.throws(() => normalize({}, [record(1, 1), record(2, 2, { player_id: "p1" })]), /missing or repeated/);
  assert.equal(normalize({}, [record(1, 1)]).picks[0].name, "A B1", "a player the site has not loaded keeps the name on the pick");
});

test("auctions stop the following, an unset draft order only waits", () => {
  const error = changes => { try { normalize(changes); } catch (caught) { return caught; } };
  assert.equal(error({ type: "auction" }).unsupported, true);
  assert.equal(error({ draft_order: null, slot_to_roster_id: null }).unsupported, undefined);
});

test("a linked draft outside the league uses its own lineup and scoring", () => {
  const { settings } = normalize({ league_id: null, season: "2026", settings: { ...draft.settings, slots_qb: 1, slots_wr: 2, slots_super_flex: 1, slots_bn: 3 }, metadata: { scoring_type: "half_ppr" } });
  assert.deepEqual([settings.starterSlots.join(), settings.scoring, settings.type], ["QB,WR,WR,SUPER_FLEX", "half", "redraft"]);
});

test("draft position follows the league's format and never uses a weekly number", () => {
  const row = { adp_ppr: 20, adp_2qb: 4, adp_dynasty_half_ppr: 9, adp_dd_ppr: 2 };
  assert.equal(L.readAdp(row, { type: "redraft", scoring: "ppr" }), 20);
  assert.equal(L.readAdp(row, { type: "redraft", scoring: "ppr", superflex: true }), 4);
  assert.equal(L.readAdp(row, { type: "dynasty", scoring: "half" }), 9);
  assert.equal(L.readAdp({ adp_dd_ppr: 2, adp_ppr: 999 }, { type: "redraft", scoring: "ppr" }), null);
  assert.ok(!/rawProj\[pid\]\?\.adp_dd/.test(app));
});

const slots = ["QB", "RB", "WR", "K"];
const pool = [["q1", "QB", 330, 20], ["q2", "QB", 325, 60], ["q3", "QB", 320, 70], ["r1", "RB", 280, 5], ["r2", "RB", 150, 30], ["r3", "RB", 120, 50], ["w1", "WR", 250, 8], ["w2", "WR", 200, 20], ["w3", "WR", 190, 30], ["k1", "K", 150, 100], ["k2", "K", 140, 110], ["k3", "K", 130, 120]]
  .map(([id, position, points, adp]) => ({ id, position, points, adp, player: { id, name: id, position } }));
const rank = extra => plain(L.rank({ players: pool, everyone: pool, mine: [], slots, teams: 2, currentPick: 2, nextPick: 3, picksLeft: 6, openSlots: slots, eligible: sandbox.isPosEligible, ...extra })).map(row => row.id);

test("advice prefers scarce value, leaves kickers late and fills the lineup at the end", () => {
  assert.ok(["r1", "w1"].includes(rank()[0]), rank()[0]);
  assert.ok(!rank().some(id => id.startsWith("k")));
  assert.deepEqual(rank({ picksLeft: 1, openSlots: ["K"], mine: [{ position: "QB" }, { position: "RB" }, { position: "WR" }], nextPick: undefined }), ["k1", "k2", "k3"]);
});

test("the clock counts down from the last pick and stale picks say so", () => {
  const live = { status: "drafting", timer: 90, since: 1000, checkedAt: 1000, following: true };
  assert.equal(L.clockText(live, 31000), "1:00");
  assert.equal(L.clockText(live, 500000), "0:00");
  assert.equal(L.clockText({ ...live, status: "paused" }), "Paused");
  assert.equal(L.syncText({ ...live, error: true }, 21000), "Reconnecting. Picks are from 20s ago");
});

test("a player still here now is judged only on the picks that remain", () => {
  assert.equal(L.reach(10, 25, 25), 1);
  assert.ok(L.reach(40, 30, 32) > L.reach(40, 30, 45));
});

test("advice never goes blank on the clock", () => {
  const only = pool.filter(row => row.position === "QB");
  assert.ok(rank({ players: only, picksLeft: 1, openSlots: ["K"], mine: pool.filter(row => row.position === "QB") }).length);
});

test("a second quarterback waits once the only quarterback spot is filled", () => {
  const mine = [pool.find(row => row.id === "q1")];
  assert.notEqual(rank({ players: pool.filter(row => row.id !== "q1"), mine, openSlots: ["RB", "WR", "K"] })[0][0], "q");
});

test("the top of the draft does not reach", () => {
  const close = [["a", "RB", 300, 4], ["b", "RB", 310, 14], ["c", "WR", 290, 5]].map(([id, position, points, adp]) => ({ id, position, points, adp, player: { id, name: id, position } }));
  assert.notEqual(rank({ players: close, everyone: [...close, ...pool], currentPick: 4, nextPick: 21, teams: 12 })[0], "b");
});

test("projections meet the market halfway, unless the projection collapsed on news", () => {
  const points = rows => plain(L.blendPoints(rows)).map(row => row.points);
  assert.deepEqual(points([{ id: "a", position: "RB", points: 200, adp: 1 }, { id: "b", position: "RB", points: 260, adp: 9 }]), [230, 230]);
  assert.equal(points([{ id: "a", position: "RB", points: 0, adp: 11 }, { id: "b", position: "RB", points: 260, adp: 20 }])[0], 0);
});

test("injury history is shown when it mattered and only nudges the ranking", () => {
  assert.equal(L.injuryNote([6, 1, 8], [2024, 2025, 2026]), "Missed 6 in 2024, 1 in 2025, 8 in 2026");
  assert.equal(L.injuryNote([null, 2, 3], [2024, 2025, 2026]), null);
  assert.ok(L.missChance(8) > L.missChance(0) && L.missChance(8) - L.missChance(0) < 0.1);
  const { countMissed, combine } = require("../scripts/build-missed-games.js");
  const rows = Array.from({ length: 18 }, (_, index) => ({ sleeper_id: "9", position: "WR", game_type: "REG", week: String(index + 1), status: index < 3 ? "RES" : index === 4 ? "SUS" : "ACT" }));
  assert.deepEqual(countMissed(rows, 17), { 9: 3 });
  assert.deepEqual(combine({ 2025: {}, 2026: { 9: 3, 8: 0 } }, [2025, 2026]), { 9: [null, 3] });
});

test("a saved draft opens even when its players are not loaded", () => {
  const board = between("function buildCompanionBoard(", "function recordCompanionPick(");
  const context = vm.createContext({ state: { players: {} }, draftCompanion: { mode: "sleeper", livePicks: [{ playerId: "1", overallPick: 1, teamSlot: 1, name: "Ja'Marr Chase", position: "WR" }, { playerId: "2", overallPick: 2, teamSlot: 2 }] } });
  vm.runInContext(board, context);
  assert.deepEqual(plain(context.buildCompanionBoard({ teams: 4, rounds: 2, slot: 1 }).picks.map(pick => pick.player.name)), ["Ja'Marr Chase", "Drafted player"]);
});
