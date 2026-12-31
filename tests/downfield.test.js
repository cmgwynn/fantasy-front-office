const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const cards = require("../downfield-cards.js");
const ranks = require("../player-ranks.js");
const { classify, roles } = require("../scripts/role-model.js");
const { targetUsage, coverage } = require("../scripts/downfield-model.js");
const { plan } = require("../pickup-planner.js");

const read = () => cards.validate(JSON.parse(fs.readFileSync(path.join(__dirname, "../data/downfield.json"), "utf8")));
const target = (playerId, week, fields = {}) => ({ playerId, week, team: "BAL", defense: "CIN", gameId: `g${week}`, group: "WR", yards: 10, caught: true, touchdown: false, air: 8, yardline: 50, late: false, passerId: "q", ...fields });

test("a one-week spike is told apart from lasting and growing work", () => {
  assert.equal(classify([1, 1, 2, 1, 2, 11], 4), "spike");
  assert.equal(classify([6, 7, 6, 7, 6, 15], 4), "steady", "One huge game does not turn a starter into a one-week spike.");
  assert.equal(classify([1, 2, 1, 6, 7, 6], 4), "growing");
  assert.equal(classify([8, 9, 8, 3, 2, 4], 4), "dip");
  assert.equal(classify([8, 8, 3, 10, 3, 7], 4), "uneven");
  assert.equal(classify([1, 2, 1, 2, 1, 2], 4), "small");
  assert.equal(classify([9, 9], 4), "new");
});

test("roles count idle active games as zero and skip missed ones", () => {
  const active = new Set([1, 2, 3, 4, 5].map(week => `a:${week}:BAL`));
  const { players } = roles({ opportunities: [target("a", 1), target("a", 5, { yards: 100, touchdown: true })], active, people: new Map([["a", { sleeper_id: "7" }]]), step: 4, through: 6 });
  assert.deepEqual(players[7].last, [1, 0, 0, 0, 1]);
  assert.equal(players[7].big, 1);
});

test("target shares only count games the player was active for", () => {
  const items = [target("a", 1), target("b", 1), target("b", 2, { air: 55, yardline: 50 }), target("b", 2)];
  const usage = targetUsage(items, "BAL", new Set(["a:1:BAL", "b:1:BAL", "b:2:BAL"]));
  assert.equal(usage.players.a.targetShare, 0.5);
  assert.deepEqual(usage.players.a.byWeek, [1, null]);
  assert.deepEqual([usage.players.b.deep, usage.players.b.endZone], [1, 1]);
});

test("defenses are ranked separately against receivers and tight ends", () => {
  const items = [target("a", 1), target("t", 1, { group: "TE", defense: "KC", yards: 40, gameId: "k" })];
  assert.equal(coverage(items, "WR").CIN.ranks.yardsPerGame, 1);
  assert.equal(coverage(items, "TE").KC.ranks.yardsPerGame, 1);
  assert.equal(coverage(items, "TE").CIN.yardsPerGame, 0);
});

test("cards keep wide receivers and tight ends in separate sections and filter by position", () => {
  const data = read(), html = cards.render(data);
  assert.equal(html.match(/data-downfield=/g).length, data.games.length * 2);
  for (const code of Object.keys(data.teams)) {
    const { shown } = cards.summarize(data, code);
    assert.ok(shown.WR.every(player => player.position === "WR") && shown.TE.every(player => player.position === "TE"));
  }
  const tight = cards.render(data, { position: "TE" });
  assert.doesNotMatch(tight, /downfield-group is-WR|To WRs/);
  assert.match(tight, /To TEs/);
});

test("an unavailable receiver's touchdown share moves to the others, tight ends included", () => {
  const data = read(), code = data.games[0].home, top = cards.summarize(data, code).shown.WR[0];
  const after = cards.summarize(data, code, id => id === top.sleeperId ? { injuryStatus: "Out" } : null);
  const before = cards.summarize(data, code).shown.TE[0];
  assert.ok(after.shown.TE[0].touchdownChance > before.touchdownChance);
  assert.ok(!after.shown.WR.some(player => player.id === top.id));
});

const player = (id, points, extra = {}) => ({ id, name: id, position: "WR", team: "BAL", mine: false, points, rest: points * 2, injury: "", locked: false, ...extra });

test("the ranking repeats Waiver Planner's moves instead of making its own", () => {
  const p = (id, position, proj) => ({ id, name: id, position, team: "BAL", proj, injury: "", bye: false, locked: false, value: proj });
  const roster = [p("wr1", "WR", 12), p("wr2", "WR", 6)];
  const result = plan({ slots: ["WR"], team: { roster, starters: ["wr1"] }, pool: [p("fa1", "WR", 15), p("fa2", "WR", 14), p("fa3", "WR", 3)], rosterLimit: 2 });
  assert.deepEqual(result.singles.map(move => [move.add.id, move.gain]), [["fa1", 3], ["fa2", 2]]);
  const list = [player("wr1", 12, { mine: true }), player("wr2", 6, { mine: true }), player("fa1", 15), player("fa2", 14), player("fa3", 3)];
  const rows = ranks.rank(list, { position: "WR", plan: result, roles: { fa1: { role: "spike" } } });
  assert.deepEqual(rows.map(row => row.id), ["fa1", "fa2", "wr1", "wr2", "fa3"]);
  assert.match(rows[0].advice.text, /Pickup 1 in Waiver Planner: \+3\.0 to your lineup, drop wr2\..*short-term/);
  assert.match(rows[1].advice.text, /picks come first/);
  assert.match(rows[4].advice.text, /Would not improve/);
  assert.deepEqual(ranks.rank(list, { position: "WR", includeAvailable: false }).map(row => row.id), ["wr1", "wr2"]);
});

test("rest of season compares with your lowest player, and unknown projections rank last", () => {
  const rows = ranks.rank([player("a", 9, { mine: true }), player("b", null, { mine: true, rest: null }), player("c", 10), player("d", 20, { injury: "Out" })], { position: "WR", sort: "rest" });
  assert.deepEqual(rows.map(row => row.id), ["c", "a", "b"]);
  assert.match(rows[0].advice.text, /\+2\.0 points over a/);
});

test("the role flag needs a clear gap from the projected work", () => {
  const role = recent => ({ role: "steady", recent });
  assert.match(ranks.roleGap(role(8), "WR", 5).text, /Averaged 8\.0 targets .* projected for 5\.0/);
  assert.equal(ranks.roleGap(role(8), "WR", 5).above, true);
  assert.equal(ranks.roleGap(role(3), "TE", 6).above, false);
  assert.equal(ranks.roleGap(role(6), "WR", 5), null);
  assert.equal(ranks.roleGap(role(12), "RB", 10), null);
  assert.equal(ranks.roleGap({ role: "new", recent: 9 }, "WR", 3), null);
  assert.equal(ranks.roleGap(role(8), "WR", null), null, "No projection means no flag.");
});

test("the opponent's players join the list without pickup advice, and other teams' players stay out", () => {
  const list = [player("me", 9, { mine: true }), player("opp", 12, { opponent: true, taken: true }), player("other", 20, { taken: true }), player("free", 10)];
  const rows = ranks.rank(list, { position: "WR" });
  assert.deepEqual(rows.map(row => row.id), ["opp", "free", "me"]);
  assert.equal(rows[0].advice, null);
  assert.deepEqual(ranks.rank(list, { position: "WR", scope: "all" }).map(row => row.id), ["other", "opp", "free", "me"]);
});

test("each position shows its own numbers, with stadium and weather beside the projection", () => {
  const data = read(), game = data.games[0], index = () => ranks.indexPlayers(data, cards.summarize, () => null);
  const find = position => [...index()].find(([, item]) => item.game.id === game.id && item.player.position === position && item.player.recent);
  game.venue = { kind: "outdoors", forecast: { temp: 28, wind: 18, rain: 10 } };
  const html = position => { const [id, item] = find(position); return ranks.render(data, [{ id, name: item.player.name, position, team: item.code, points: 9 }], { position, scope: "all", index: index() }); };
  assert.match(html("WR"), /Outdoors, 28°F, wind 18 mph[\s\S]*Windy[\s\S]*>Deep</);
  assert.match(html("TE"), />Red zone</);
  assert.doesNotMatch(html("TE"), />Deep</);
  game.venue = { kind: "retractable" };
  assert.match(html("WR"), /Retractable roof/);
  assert.doesNotMatch(html("WR"), /is-weather/);
});

test("the published downfield file is complete and beats a flat guess", () => {
  const data = read();
  for (const game of data.games) for (const code of [game.home, game.away]) {
    const team = data.teams[code];
    assert.ok(team && data.defense.WR[code] && data.defense.TE[code] && data.schedule[code], `${code} is incomplete.`);
    assert.equal(Object.values(team.groups).reduce((sum, count) => sum + count, 0), team.targets);
  }
  for (const key of ["WR", "TE"]) if (data.backtest[key]) assert.ok(data.backtest[key].brier < data.backtest[key].baselineBrier, `${key} estimate must beat a flat rate.`);
});

test("position cards group a team's players, put your games first and always include your own player", () => {
  const data = read(), game = data.games.at(-1), code = game.home, wide = data.teams[code].players.filter(player => player.position === "WR" && player.sleeperId && player.rosterStatus === "ACT");
  const own = wide.at(-1);
  own.recent = own.recent || { ...wide[0].recent, targets: 1 };
  const lookup = id => ({ onRoster: id === own.sleeperId, projection: null });
  const summary = cards.summarize(data, code, lookup);
  assert.ok(summary.shown.WR.length <= 4 && summary.shown.WR.some(player => player.sleeperId === own.sleeperId));
  const other = data.games[0], rows = [
    { id: "x", name: "Free Agent", team: other.away, rank: 1 },
    { id: own.sleeperId, name: own.name, team: code, mine: true, rank: 2, advice: null }
  ];
  const html = ranks.renderCards(data, { position: "WR", cards, lookup, hasLeague: true, rows, players: rows });
  assert.deepEqual([...html.matchAll(/data-downfield="(\w+)"/g)].map(match => match[1]), [code, other.away]);
  assert.match(html, /is-mine[\s\S]*Your roster/);
  assert.match(html, /Who gets the work[\s\S]*All targets[\s\S]*End zone/);
  const everyone = ranks.renderCards(data, { position: "TE", cards, lookup: () => null, limit: 2 });
  assert.equal([...everyone.matchAll(/data-downfield=/g)].length, 4);
  assert.match(everyone, /tight ends[\s\S]*data-cards-more/);
});
