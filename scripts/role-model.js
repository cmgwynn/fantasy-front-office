// Is a player's workload lasting or a one-week spike? Counts targets (receivers) or carries plus targets (backs)
// in every game the player was active for, then checks the labels against what happened next.
const { round } = require("./backfield-model.js");

const BIG_GAME = 15, SHOWN_GAMES = 6, LOOK_AHEAD = 3, FIRST_CHECK_WEEK = 6;
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

// volumes: oldest first. step: a starter-sized game (4 targets for receivers, 8 chances for backs).
function classify(volumes, step) {
  if (volumes.length < 4) return "new";
  const last = volumes.slice(-3), others = volumes.slice(-6), peak = Math.max(...volumes.slice(-2));
  others.splice(others.lastIndexOf(peak), 1);
  // A one-week spike is the only starter-sized game of the last three, from someone who was not getting that work before.
  if (last.filter(value => value >= step).length === 1 && mean(others) < step && peak >= 2 * mean(others) && peak - mean(others) >= step * 0.75) return "spike";
  const before = mean(volumes.slice(0, -3).slice(-8)), now = mean(last);
  if (now >= step && now >= 1.3 * before && now - before >= step * 0.4 && last.filter(value => value >= 1.2 * before).length >= 2) return "growing";
  if (before >= step && now <= 0.7 * before) return "dip";
  if (volumes.slice(-4).filter(value => value >= step).length >= 3) return "steady";
  return mean(volumes.slice(-6)) >= step ? "uneven" : "small";
}

// people: Map of gsis_id -> roster row. counts(item) says whether an opportunity belongs to the role.
function roles({ opportunities, active, people, step, counts = () => true, through }) {
  const games = new Map(), entry = id => games.get(id) || games.set(id, new Map()).get(id);
  for (const key of active) {
    const [id, week] = key.split(":");
    if (people.has(id) && Number(week) <= through) entry(id).set(Number(week), { volume: 0, points: 0 });
  }
  for (const item of opportunities) {
    if (!people.has(item.playerId)) continue;
    const weeks = entry(item.playerId), game = weeks.get(item.week) || { volume: 0, points: 0 };
    game.volume += counts(item) ? 1 : 0;
    game.points += item.yards / 10 + (item.touchdown ? 6 : 0) + (item.caught ? 1 : 0);
    weeks.set(item.week, game);
  }
  const players = {}, checks = {};
  for (const [id, weeks] of games) {
    const list = [...weeks].sort((a, b) => a[0] - b[0]), volumes = list.map(([, game]) => game.volume);
    if (!volumes.some(Boolean)) continue;
    for (let index = 4; index < volumes.length; index++) {
      if (list[index][0] < FIRST_CHECK_WEEK) continue;
      const known = volumes.slice(0, index), check = checks[classify(known, step)] ||= { count: 0, before: 0, after: 0 };
      check.count++;
      check.before += mean(known.slice(-2));
      check.after += mean(volumes.slice(index, index + LOOK_AHEAD));
    }
    const sleeperId = people.get(id).sleeper_id;
    if (sleeperId) players[sleeperId] = { role: classify(volumes, step), season: round(mean(volumes), 1), recent: round(mean(volumes.slice(-3)), 1),
      games: volumes.length, last: volumes.slice(-SHOWN_GAMES), big: list.filter(([, game]) => game.points >= BIG_GAME).length };
  }
  return { players, check: Object.fromEntries(Object.entries(checks).map(([role, { count, before, after }]) =>
    [role, { count, before: round(before / count, 1), after: round(after / count, 1) }])) };
}

// Each team's opponents from this week on.
function schedule(games, week, teamCode) {
  const result = {};
  for (const game of games.filter(item => Number(item.week) >= week).sort((a, b) => a.week - b.week)) {
    const home = teamCode(game.home_team), away = teamCode(game.away_team);
    (result[home] ||= []).push([Number(game.week), away]);
    (result[away] ||= []).push([Number(game.week), home]);
  }
  return result;
}

module.exports = { classify, roles, schedule };
