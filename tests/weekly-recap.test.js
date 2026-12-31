const test = require("node:test");
const assert = require("node:assert/strict");
const { build, toText, weeks } = require("../weekly-recap.js");
const names = { 1: "Ants", 2: "Bees", 3: "Cats", 4: "Dogs", 5: "Elks", 6: "Foxes" };
const name = id => names[id];
const g = (week, homeId, homeScore, awayId, awayScore) => ({ week, homeId, homeScore, awayId, awayScore, completed: true });
const season = [
  g(1, 1, 120, 2, 100), g(1, 3, 110, 4, 90), g(1, 5, 105, 6, 95),
  g(2, 1, 121, 3, 100), g(2, 2, 110, 5, 90), g(2, 4, 105, 6, 95),
  g(3, 1, 119, 4, 100), g(3, 2, 111, 6, 90), g(3, 3, 105, 5, 95),
  g(4, 2, 118, 1, 117), g(4, 3, 80, 6, 70), g(4, 4, 92, 5, 91)
];

test("the recap covers every game and builds its storylines from completed scores", () => {
  const story = build({ games: season, name, teamId: 1, next: [{ homeId: 1, awayId: 2 }] });
  assert.equal(story.week, 4);
  assert.equal(story.games.length, 3);
  assert.equal(story.headline, "Bees survives Ants by 1.0");
  const text = title => story.stories.find(item => item.title === title)?.text;
  assert.match(text("Streak over"), /Ants had won 3 straight before losing to Bees/);
  assert.match(text("Payback"), /Ants won their Week 1 meeting 120.0 to 100.0. Bees took this one/);
  assert.match(text("Tough luck"), /Ants scored 117.0, more than 4 of the other 5 teams/);
  assert.match(text("Got away with one"), /Cats won with 80.0. Only 1 other team scored less/);
  assert.match(text("Hot"), /Bees has won 3 straight/);
  assert.match(text("Cold"), /Foxes has lost 4 straight/);
  assert.match(text("Season low"), /Cats \(80.0\)/);
  assert.match(story.yours, /You scored 117.0 and lost to Bees by 1.0.*3-1 this season/);
  assert.match(story.upNext[0].text, /season series tied 1-1/);
});

test("earlier weeks ignore later games, ties are told as ties, and no scores means no story", () => {
  assert.deepEqual(weeks(season), [4, 3, 2, 1]);
  const first = build({ games: season, week: 1, name });
  assert.equal(first.stories.some(item => item.title === "Hot"), false);
  assert.equal(first.yours, "");
  const tie = build({ games: [g(1, 1, 100, 2, 100)], name });
  assert.match(tie.games[0].text, /Ants and Bees tied at 100.0/);
  assert.equal(build({ games: [], name }), null);
});

test("the shared text leaves out the personal paragraph", () => {
  const text = toText(build({ games: season, name, teamId: 1 }), "Zoo League");
  assert.match(text, /^Zoo League: Week 4 recap/);
  assert.doesNotMatch(text, /You scored/);
  assert.match(text, /fantasyfo\.com$/);
});
