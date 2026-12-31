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

// Each player can carry the points projected for the weeks after this one.
const later = (player, future, value) => ({ ...player, future, value });
const squad = () => [later(p("qb", "QB", 20), [20, 20], 5000), later(p("rb1", "RB", 15), [15, 15], 6000), later(p("rb2", "RB", 9), [9, 9], 3000), later(p("wr1", "WR", 12), [12, 12], 4000), later(p("wr2", "WR", 6), [6, 6], 900), later(p("def", "DEF", 5), [5, 5], 300)];

test("a star on bye or with a low week is never the drop, even when nothing else is", () => {
  const star = later(p("star", "RB", 0, { bye: true }), [18, 18], 7000);
  const low = later(p("low", "WR", 1), [14, 14], 6500);
  const bench = later(p("depth", "WR", 0, { bye: true }), [1, 1], 100);
  const players = [...squad().filter(player => !["wr2"].includes(player.id)), star, low, bench];
  for (const options of [{}, { winNow: true }, { longTerm: true }]) {
    const { moves } = plan({ slots, team: team(players), pool: [later(p("x", "WR", 16), [1, 1], 800)], rosterLimit: 8, ...options });
    assert.ok(moves.every(move => !["star", "low", "depth"].includes(move.drop?.id)));
  }
});

test("a one-week fill-in costs no lasting value in season, and only a redraft playoff changes that", () => {
  const players = squad().map(player => player.id === "wr2" ? later(player, [6, 6], 2000) : player.id === "def" ? { ...player, proj: 12 } : player);
  const fill = later(p("fill", "WR", 14), [0, 0], 500);
  const move = options => plan({ slots, team: team(players), pool: [fill], rosterLimit: 6, ...options }).moves[0];
  assert.equal(move({}), undefined);
  assert.equal(move({ longTerm: true }), undefined);
  assert.equal(move({ winNow: true }).drop.id, "wr2");
  // The same fill-in is fine in season when waivers hold players as good as the drop.
  const spares = ["a", "b", "c"].map(id => later(p(id, "WR", 1), [1, 1], 2100));
  assert.equal(plan({ slots, team: team(players), pool: [fill, ...spares], rosterLimit: 6 }).moves[0].drop.id, "wr2");
});

test("a pickup for later weeks is a hold with its season gain, not a starter this week", () => {
  const { moves, after, best } = plan({ slots, team: team(squad()), pool: [later(p("next", "WR", 3), [16, 16], 2500)], rosterLimit: 6 });
  assert.deepEqual([moves[0].kind, moves[0].add.id, moves[0].drop.id, moves[0].slot], ["hold", "next", "wr2", ""]);
  assert.equal(Math.round(moves[0].season), 14);
  assert.equal(after, best);
});

test("a second kicker or defense never takes a bench spot, but fills in for a bye", () => {
  const def2 = later(p("def2", "DEF", 9), [9, 9], 400);
  assert.equal(plan({ slots, team: team(squad()), pool: [def2], rosterLimit: 6 }).moves[0].drop.id, "def");
  const bye = squad().map(player => player.id === "def" ? later({ ...player, proj: 0, bye: true }, [30, 30], 300) : player.id === "wr2" ? { ...player, value: 0 } : player);
  const move = plan({ slots, team: team(bye), pool: [def2], rosterLimit: 6 }).moves[0];
  assert.deepEqual([move.drop.id, move.replaces], ["wr2", null]);
});

test("leagues that keep players get stashes by long-term value; redraft leagues do not", () => {
  const pool = [{ ...later(p("young", "RB", 2), [], 3500), role: { role: "steady" } }, { ...later(p("faded", "RB", 2), [], 5000), role: { role: "small" } }, later(p("x", "K", 1), [], 0)];
  const stash = plan({ slots, team: team(squad().map(player => ({ ...player, future: [] }))), pool, rosterLimit: 6, longTerm: true }).moves;
  assert.deepEqual(stash.map(move => [move.kind, move.add.id, move.drop.id, move.gain]), [["stash", "young", "wr2", 0]]);
  assert.equal(plan({ slots, team: team(squad()), pool, rosterLimit: 6, winNow: true }).moves.length, 0);
});

test("the quick lineup math matches rebuilding every lineup", () => {
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const positions = ["QB", "RB", "WR", "TE", "DEF"], shape = ["QB", "RB", "WR", "TE", "FLEX", "SUPER_FLEX", "DEF"];
  for (let round = 0; round < 40; round++) {
    const make = (id, position) => p(id, position, 1 + random() * 20);
    const players = Array.from({ length: 11 }, (_, index) => make(`m${index}`, positions[index % 5]));
    const pool = Array.from({ length: 8 }, (_, index) => make(`f${index}`, positions[index % 4]));
    const { singles, best } = plan({ slots: shape, team: { roster: players, starters: [] }, pool, rosterLimit: 11, winNow: true });
    singles.forEach(({ add, drop, gain }) => {
      const total = bestLineup(shape, players.filter(player => player !== drop).concat(add)).total;
      assert.ok(Math.abs(total - best - gain) < 1e-6);
    });
  }
});

test("a stash drops a replaceable spare defense first, never a top one", () => {
  const add = { ...later(p("young", "RB", 2), [], 3500), role: { role: "growing" } };
  const pool = [add, ...[7, 7, 7].map((ppg, index) => ({ ...p(`d${index}`, "DEF", 4), ppg, value: 0 }))];
  const dropFor = ppg => plan({ slots, team: team([...squad().map(player => ({ ...player, future: [], ppg: 10 })), { ...p("spare", "DEF", 4), ppg, value: 0 }]), pool, rosterLimit: 7, longTerm: true }).moves[0]?.drop.id;
  assert.equal(dropFor(6.7), "spare");
  assert.equal(dropFor(10.1), "wr2");
});

test("a dynasty playoff week keeps backups who beat waivers and players with a real role", () => {
  const add = { ...later(p("young", "RB", 2), [], 3500), role: { role: "steady" } };
  const waiver = ["a", "b", "c"].map(id => later(p(id, "WR", 3), [], 100));
  const moves = (extra, change = {}) => plan({ slots, team: team(squad().map(player => ({ ...player, future: [], ...(player.id === "wr2" ? change : {}) }))), pool: [add, ...waiver], rosterLimit: 6, longTerm: true, ...extra }).moves;
  assert.equal(moves({})[0].drop.id, "wr2");
  assert.deepEqual(moves({ playoffs: true }), []);
  assert.deepEqual(moves({}, { role: { role: "steady" } }), []);
  assert.deepEqual(moves({}, { rookie: true }), []);
});

test("no stash where you already have enough better players", () => {
  const te = { ...later(p("te3", "TE", 2), [], 2500), role: { role: "steady" } };
  const players = [...squad(), later(p("te1", "TE", 11), [], 6000), later(p("te2", "TE", 9), [], 4500)].map(player => ({ ...player, future: [] }));
  assert.deepEqual(plan({ slots: [...slots, "TE"], team: team(players), pool: [te], rosterLimit: 8, longTerm: true }).moves, []);
});

test("the planned lineup leaves coin flips alone, so it matches My Roster", () => {
  const own = roster().concat({ ...roster().find(player => player.id === "qb"), id: "qb2" });
  own.find(player => player.id === "qb2").proj += 0.9;
  const pool = [p("x", "K", 1)], result = plan({ slots, team: team(own), pool, rosterLimit: own.length });
  assert.equal(result.lineup[0].player.id, "qb");
  assert.ok(Math.abs(result.after - result.current) < 1e-9);
  own.find(player => player.id === "qb2").proj += 0.2;
  assert.equal(plan({ slots, team: team(own), pool, rosterLimit: own.length }).lineup[0].player.id, "qb2");
});
