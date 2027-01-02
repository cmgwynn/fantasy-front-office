const test = require("node:test");
const assert = require("node:assert/strict");
const { plan, verdict, marks, worthSwitching, usualRange, sharedBacks, backRisk, riskText } = require("../lineup-calls.js");

const p = (id, position, projectedPoints, extra = {}) => ({ id, name: id, position, projectedPoints, injuryStatus: "Healthy", ...extra });
const fits = (player, slot) => player.position === slot || (slot === "FLEX" && ["RB", "WR", "TE"].includes(player.position));
const out = player => player.injuryStatus === "Out";

// A small exhaustive stand-in for the app's lineup solver.
function calls(slots, starters, bench, times = {}) {
  const roster = [...starters.filter(Boolean), ...bench];
  const solve = ({ require = [], exclude = [], fixed = {} } = {}) => {
    let best = { total: -1 };
    const walk = (index, filled, total) => {
      if (index === slots.length) { if (total > best.total) best = { total, filled: [...filled] }; return; }
      walk(index + 1, [...filled, null], total);
      roster.filter(player => fits(player, slots[index]) && !filled.includes(player) && !out(player) && !exclude.includes(player.id) && (!fixed[index] || fixed[index] === player.id))
        .forEach(player => walk(index + 1, [...filled, player], total + player.projectedPoints + (require.includes(player.id) ? 1e6 : 0)));
    };
    walk(0, [], 0);
    return { slots, filled: best.filled };
  };
  const replacedBy = (inBest, index) => {
    let current = starters[index];
    while (current && inBest.has(current.id)) current = starters[inBest.get(current.id)];
    return current;
  };
  return plan({ starters, bench, solve, blocked: out, kickoff: player => times[player.id] || 0, replacedBy });
}

test("a better bench player starts over the one who really leaves the lineup", () => {
  const result = calls(["RB", "WR", "FLEX"], [p("rb1", "RB", 15), p("wr1", "WR", 14), p("wilson", "WR", 10.4)], [p("brown", "RB", 12.1), p("deep", "WR", 2)]);
  assert.deepEqual(result.changes.map(change => [change.player.id, change.out.id, change.mustDo]), [["brown", "wilson", false]]);
  assert.ok(Math.abs(result.gain - 1.7) < 1e-9);
  assert.deepEqual([...marks(result)], [["brown", "Start"], ["wilson", "Sit"]]);
  assert.equal(result.keeps.length, 0, "The player already told to sit is not listed again as a close call.");
});

test("a starter who is out is a must, and an unfillable spot is called out", () => {
  const result = calls(["QB", "RB"], [p("qb", "QB", 0, { injuryStatus: "Out" }), p("rb", "RB", 9, { injuryStatus: "Out" })], [p("rb2", "RB", 6)]);
  assert.deepEqual(result.changes.map(change => [change.player.id, change.out.id, change.mustDo, change.gain]), [["rb2", "rb", true, 6]]);
  assert.deepEqual(result.gaps.map(gap => [gap.slot, gap.player.id]), [["QB", "qb"]]);
});

test("a set lineup still lists its closest calls and who covers a questionable starter", () => {
  const result = calls(["RB", "WR"], [p("rb", "RB", 12, { injuryStatus: "Questionable" }), p("wr", "WR", 15)], [p("rb2", "RB", 11), p("wr2", "WR", 8)]);
  assert.equal(result.changes.length + result.gaps.length, 0);
  assert.deepEqual(result.keeps.map(keep => [keep.player.id, keep.out.id, keep.gain]), [["rb", "rb2", 1]]);
  assert.deepEqual(result.checks.map(check => [check.player.id, check.backup.id]), [["rb", "rb2"]]);
});

test("small projection gaps are never called clear", () => {
  assert.deepEqual([0.4, 2.9, 3, 5].map(gain => verdict(gain).label), ["Coin flip", "Close call", "Good call", "Clear call"]);
  assert.equal(verdict(0.4, true).label, "Must do");
});

test("a coin flip never moves anyone, and a questionable tag counts against the switch", () => {
  const flip = calls(["QB"], [p("rattler", "QB", 16.8)], [p("winston", "QB", 17.7)]);
  assert.equal(flip.changes.length, 0);
  assert.deepEqual(flip.flips.map(item => [item.out.id, item.player.id]), [["rattler", "winston"]]);
  assert.equal(marks(flip).size, 0);
  assert.equal(worthSwitching(1.3), true);
  assert.equal(worthSwitching(1.3, "Questionable"), false);
  assert.equal(worthSwitching(1.3, "Questionable", "Questionable"), true);
});

test("the backup for a questionable starter has not already played", () => {
  const result = calls(["WR", "FLEX"], [p("lamb", "WR", 18, { injuryStatus: "Questionable" }), p("mcconkey", "WR", 13)], [p("meyers", "WR", 9.9), p("flournoy", "WR", 8)],
    { lamb: 20, mcconkey: 10, meyers: 9, flournoy: 20 });
  assert.equal(result.checks[0].backup.id, "flournoy");
});

const { settle, slotSwap } = require("../lineup-calls.js");
const flexFits = (position, slot) => position === slot || (slot === "FLEX" && ["RB", "WR", "TE"].includes(position));
const s = (id, position, points, kickoff, extra = {}) => ({ id, name: id, position, points, kickoff, status: "Healthy", locked: false, out: false, ...extra });

test("a settled lineup leaves coin flips out and keeps the changes worth making", () => {
  const solve = exclude => ({ slots: ["QB", "RB"], filled: [["winston", "rattler"], ["brown", "wilson"]].map(ids => ids.find(id => !exclude.includes(id))) });
  const swaps = { winston: { id: "winston", worth: false }, brown: { id: "brown", worth: true } };
  assert.deepEqual(settle(solve, best => best.filled.flatMap(id => swaps[id] || [])).filled, ["rattler", "brown"]);
  swaps.winston.forced = true;
  assert.deepEqual(settle(solve, best => best.filled.flatMap(id => swaps[id] || [])).filled, ["winston", "brown"], "A starter who cannot play is always replaced.");
});

test("a questionable receiver moves to flex when that lets a better back take over", () => {
  const lamb = s("lamb", "WR", 18.7, 30, { status: "Questionable" }), mcconkey = s("mcconkey", "WR", 12.7, 20), williams = s("williams", "WR", 10.9, 10);
  const bench = [s("estime", "RB", 11.3, 30, { status: "Questionable" }), s("meyers", "WR", 10.6, 10), s("flournoy", "WR", 8.3, 30)];
  const input = { slots: ["WR", "FLEX", "FLEX"], lineup: [lamb, mcconkey, williams], bench, eligible: flexFits };
  const swap = slotSwap(input);
  assert.deepEqual([swap.other.id, swap.playerSlot, swap.before.id, swap.after.id, swap.deadline], ["mcconkey", "FLEX", "flournoy", "estime", 20], "The later kickoff leaves more time, and Meyers has already played.");
  assert.equal(slotSwap({ ...input, lineup: [mcconkey, lamb, williams] }), null, "Nothing to do once Lamb is in flex.");
  assert.equal(slotSwap({ ...input, lineup: [lamb, { ...mcconkey, locked: true }, { ...williams, locked: true }] }), null, "A player whose game started cannot move.");
  assert.equal(slotSwap({ ...input, lineup: [{ ...lamb, status: "Healthy" }, mcconkey, williams] }), null);
  assert.equal(slotSwap({ ...input, bench: bench.slice(1) }), null, "No swap without a better backup.");
});

test("two backs from one team are flagged without changing the call", () => {
  const backs = [p("love", "RB", 11.3, { team: "ARI" }), p("allgeier", "RB", 9.8, { team: "ARI" })];
  const bench = [p("meyers", "WR", 10.6, { team: "JAX" })];
  const result = calls(["RB", "FLEX"], backs, bench);
  assert.equal(result.changes.length, 0);
  assert.deepEqual(result.shared.map(pair => [pair.team, pair.backs.map(back => back.id)]), [["ARI", ["love", "allgeier"]]]);
  const apart = calls(["RB", "FLEX"], [backs[0], p("henry", "RB", 11.5, { team: "BAL" })], bench);
  assert.deepEqual(apart.shared, []);
  assert.deepEqual(sharedBacks([p("a", "RB", 9, { team: "FA" }), p("b", "RB", 9, { team: "FA" }), null, p("c", "WR", 9, { team: "ARI" }), backs[0]]), []);
});

test("the usual floor and ceiling surround the projection and rise with it", () => {
  for (const position of ["QB", "RB", "WR", "TE"]) {
    let last = { floor: 0, ceiling: 0 };
    for (let points = 6; points <= 28; points += 0.5) {
      const range = usualRange(position, points);
      assert.ok(range.floor < points && range.ceiling > points, `${position} ${points}`);
      assert.ok(range.floor >= last.floor && range.ceiling >= last.ceiling, `${position} ${points} rises`);
      last = range;
    }
  }
  assert.equal(usualRange("RB", 5.9), null);
  assert.equal(usualRange("K", 9), null);
  assert.equal(usualRange("WR", undefined), null);
});

test("a bench player who only ties a starter is never described as starting", () => {
  // Allgeier sits, and projects level with Addison, who starts.
  const result = calls(["RB", "WR", "WR", "FLEX"], [p("love", "RB", 11.3, { team: "ARI" }), p("nabers", "WR", 16.4), p("addison", "WR", 9.8), p("meyers", "WR", 10.6)],
    [p("allgeier", "RB", 9.82, { team: "ARI" }), p("waddle", "WR", 9.75)]);
  assert.equal(result.changes.length + result.flips.length, 0);
  assert.deepEqual(result.shared, []);
  assert.deepEqual(result.keeps.map(keep => keep.player.id), ["addison"]);
});

// Each game lists [id, team, share of snaps, carries plus targets] for the backs who played.
const week = (number, ...backs) => ({ week: number, rows: backs.map(([id, team, share, chances]) => ({ player_id: id, team, player: { first_name: "", last_name: id }, stats: { off_snp: share * 100, tm_off_snp: 100, rush_att: chances } })) });
const both = (number, own, mate) => week(number, ["brown", "CIN", own, 15], ["perine", "CIN", mate, 6]);

test("a back in their first game back is flagged with the teammate who filled in", () => {
  const weeks = [both(13, 0.64, 0.35), both(14, 0.82, 0.3), both(15, 0.71, 0.3), week(16, ["perine", "CIN", 0.72, 24])];
  const risk = backRisk({ id: "brown", team: "CIN", weeks });
  assert.deepEqual([risk.kind, risk.missed, risk.atLeast, risk.mate.name, risk.mate.chances], ["returning", 1, false, "perine", 24]);
  assert.match(riskText({ player: { name: "brown" }, risk }).title, /back after missing 1 game$/);
  assert.equal(backRisk({ id: "brown", team: "CIN", weeks, available: id => id !== "perine" }).mate, null, "A teammate who is out now is not a threat.");
  assert.equal(backRisk({ id: "brown", team: "CIN", weeks: [...weeks.slice(0, 3), week(16, ["other", "DAL", 0.7, 20])] }), null, "A bye is not a missed game.");
  assert.equal(backRisk({ id: "brown", team: "DAL", weeks: [...weeks.slice(0, 3), both(16, 0.7, 0.3)] }), null, "A traded back who played last week did not miss a game.");
});

test("a back gone longer than the weeks we load needs a real role this season", () => {
  const weeks = [1, 2, 3].map(number => week(number, ["perine", "CIN", 0.7, 20]));
  const risk = backRisk({ id: "brown", team: "CIN", weeks, seasonShare: 0.6 });
  assert.match(riskText({ player: { name: "brown" }, risk }).title, /at least 3 games/);
  assert.equal(backRisk({ id: "brown", team: "CIN", weeks, seasonShare: 0.2 }), null);
  assert.equal(backRisk({ id: "brown", team: "CIN", weeks }), null);
});

test("a back is losing snaps only when a teammate takes them and the share falls under half", () => {
  const before = [both(13, 0.6, 0.3), both(14, 0.6, 0.3), both(15, 0.6, 0.3)];
  const risk = backRisk({ id: "brown", team: "CIN", weeks: [...before, both(16, 0.4, 0.55)] });
  assert.deepEqual([risk.kind, risk.mate.name], ["losing", "perine"]);
  assert.match(riskText({ player: { name: "brown" }, risk }).detail, /40% of snaps last game, down from 60%/);
  const limited = backRisk({ id: "brown", team: "CIN", weeks: [...before, week(16, ["perine", "CIN", 0.4, 20]), both(17, 0.2, 0.7)] });
  assert.match(riskText({ player: { name: "brown" }, risk: limited }).title, /small role in the first game back/, "Coming back slowly from an injury is not losing the job.");
  assert.equal(backRisk({ id: "brown", team: "CIN", weeks: [...before, both(16, 0.52, 0.45)] }), null);
  assert.equal(backRisk({ id: "brown", team: "CIN", weeks: [...before, both(16, 0.4, 0.32)] }), null);
  assert.equal(backRisk({ id: "brown", team: "CIN", weeks: [] }), null);
});
