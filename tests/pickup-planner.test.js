const test = require("node:test");
const assert = require("node:assert/strict");
const { bestLineup, plan, nextMoves } = require("../pickup-planner.js");

const p = (id, position, proj, extra = {}) => ({ id, name: id, position, team: "KC", proj, injury: "", bye: false, locked: false, value: proj, ...extra });
const slots = ["QB", "RB", "WR", "FLEX", "DEF"];
const roster = () => [p("qb", "QB", 20), p("rb1", "RB", 15), p("rb2", "RB", 9), p("wr1", "WR", 12), p("wr2", "WR", 6), p("def", "DEF", 5)];
const team = (players = roster(), starters = ["qb", "rb1", "wr1", "rb2", "def"]) => ({ roster: players, starters });

test("best lineup fits flex players around fixed positions", () => {
  const result = bestLineup(["FLEX", "RB", "SUPER_FLEX"], [p("a", "RB", 10), p("b", "RB", 9), p("c", "QB", 8), p("d", "WR", 7)]);
  assert.equal(result.total, 27);
  assert.deepEqual(new Set(result.filled.map(player => player.id)), new Set(["a", "b", "c"]));
});

test("a weak starting defense can be the drop for a better one", () => {
  const result = plan({ slots, team: team(), pool: [p("def2", "DEF", 12)], rosterLimit: 6 });
  assert.equal(result.moves.length, 1);
  assert.equal(result.moves[0].drop.id, "def");
  assert.equal(result.moves[0].replaces.id, "def");
  assert.equal(result.moves[0].gain, 7);
  assert.equal(result.after, result.best + 7);
});

test("moves stack instead of counting the same open slot twice", () => {
  const result = plan({ slots, team: team(), pool: [p("wrA", "WR", 13), p("wrB", "WR", 12.8), p("def2", "DEF", 8)], rosterLimit: 6 });
  const total = result.moves.reduce((sum, move) => sum + move.gain, 0);
  assert.ok(Math.abs(result.best + total - result.after) < 1e-9);
  assert.equal(result.moves[0].add.id, "wrA");
  assert.deepEqual(result.moves[0].backups.map(item => item.add.id), ["wrB"]);
  assert.ok(new Set(result.moves.map(move => move.drop.id)).size === result.moves.length);
});

test("an injured star is the last costless drop, and an open spot needs none", () => {
  const players = [...roster(), p("star", "RB", 0, { injury: "Out", value: 9000 }), p("scrub", "WR", 1, { value: 5 })];
  assert.equal(plan({ slots, team: team(players), pool: [p("x", "WR", 14)], rosterLimit: 8 }).moves[0].drop.id, "scrub");
  assert.equal(plan({ slots, team: team(players), pool: [p("x", "WR", 14)], rosterLimit: 9 }).moves[0].drop, null);
});

test("players whose games started are never added, dropped or moved", () => {
  const players = roster().map(player => player.id === "def" ? { ...player, locked: true } : player);
  const result = plan({ slots, team: team(players), pool: [p("def2", "DEF", 12), p("wrL", "WR", 30, { locked: true })], rosterLimit: 6 });
  assert.equal(result.moves.length, 0);
  assert.equal(result.lineup[4].player.id, "def");
});

test("missing projections pause advice, and one unscored player is never dropped", () => {
  const zero = roster().map(player => ({ ...player, proj: 0 }));
  assert.match(plan({ slots, team: team(zero), pool: [p("x", "WR", 14)], rosterLimit: 6 }).issue, /no projection/);
  assert.match(plan({ slots, team: team(), pool: [p("x", "WR", 0)], rosterLimit: 6 }).issue, /not loaded/);
  const players = [...roster(), p("mystery", "WR", 0, { unknown: true, value: 0 })];
  const result = plan({ slots, team: team(players), pool: [p("x", "WR", 14)], rosterLimit: 7 });
  assert.notEqual(result.moves[0].drop.id, "mystery");
  assert.deepEqual(result.unknown.map(player => player.id), ["mystery"]);
});

test("a block is worth only what the next free agent cannot replace, and startable reserves count for the opponent", () => {
  const opponent = team(roster().map(player => ({ ...player, id: `o${player.id}` })), ["oqb", "orb1", "owr1", "orb2", "odef"]);
  const result = plan({ slots, team: team(), opponent, pool: [p("def2", "DEF", 12), p("def3", "DEF", 11), p("def4", "DEF", 8)], rosterLimit: 6 });
  assert.equal(result.opponent.total, 61);
  assert.equal(result.opponent.threat.add.id, "def3");
  assert.equal(result.opponent.threat.gain, 3);
  const reserve = [p("rq", "WR", 20, { injury: "Questionable" }), p("ro", "WR", 30, { injury: "IR" })];
  const stacked = { ...opponent, roster: [...opponent.roster, ...reserve], reserve: ["rq", "ro"] };
  assert.equal(plan({ slots, team: team(), opponent: stacked, pool: [p("def2", "DEF", 12)], rosterLimit: 6 }).opponent.total, 72);
});

test("a questionable starter's teammate is kept when another drop is free", () => {
  const players = roster().map(player => player.id === "wr1" ? { ...player, injury: "Questionable", team: "DAL" } : player)
    .concat(p("cover", "WR", 5, { team: "DAL", value: 1 }), p("other", "RB", 6, { value: 50 }));
  const result = plan({ slots, team: team(players), pool: [p("x", "WR", 14)], rosterLimit: 8 });
  assert.notEqual(result.moves[0].drop.id, "cover");
});

test("the next-moves list adds up to the whole plan and folds an injured starter into the pickup", () => {
  const players = roster().map(player => player.id === "wr1" ? { ...player, injury: "Out" } : player);
  const result = plan({ slots, team: team(players), pool: [p("wrX", "WR", 13), p("def2", "DEF", 9)], rosterLimit: 6 });
  const moves = nextMoves(result, 0);
  assert.ok(Math.abs(moves.reduce((sum, move) => sum + (move.gain || 0), 0) - (result.after - result.current)) < 1e-9);
  assert.equal(moves[0].player.id, "wrX");
  assert.equal(moves[0].kind, "pickup");
  assert.equal(moves[0].out.id, "wr1");
  assert.equal(moves[0].gain, 13);
  assert.equal(moves[0].urgent, true);
});

test("a bench swap, an empty slot, a hopeless starter and a questionable one are each listed", () => {
  const swap = nextMoves(plan({ slots, team: team(roster(), ["qb", "rb2", "wr2", "wr1", "def"]), pool: [p("x", "K", 1)], rosterLimit: 6 }));
  assert.deepEqual(swap.map(move => [move.kind, move.player.id, move.out.id, move.gain]), [["swap", "rb1", "wr2", 9]]);
  const empty = nextMoves(plan({ slots, team: team(roster(), ["qb", "rb1", "wr1", "0", "def"]), pool: [p("x", "K", 1)], rosterLimit: 6 }));
  assert.deepEqual([empty[0].player.id, empty[0].out], ["rb2", null]);
  const hurt = roster().map(player => player.id === "def" ? { ...player, injury: "Out" } : player.id === "qb" ? { ...player, injury: "Questionable" } : player);
  assert.deepEqual(nextMoves(plan({ slots, team: team(hurt), pool: [p("x", "K", 1)], rosterLimit: 6 })).map(move => [move.kind, move.player.id]), [["problem", "def"], ["check", "qb"]]);
});
