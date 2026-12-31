// Turns nflverse play-by-play into per-backfield usage, blocking and touchdown estimates.
// Pure functions only: scripts/build-backfields.js does the downloading and writing.
const { touchdownChance } = require("../backfield-cards.js");

const RECENT_GAMES = 4;
const DECAY = 0.85; // each older game counts 15% less toward a player's touchdown share
const SITUATIONS = ["all", "early", "passing", "short", "inside10", "twoMinute"];
const teamCode = value => ({ JAC: "JAX", LA: "LAR", WSH: "WAS", OAK: "LV", SD: "LAC", STL: "LAR" }[value] || value);
const round = (value, digits = 3) => Number.isFinite(value) ? Number(value.toFixed(digits)) : null;
const number = value => value === "" || value === undefined || value === "NA" ? null : Number(value);

// Reads only the named columns; play-by-play has 370+ and most are not needed.
function parseCsv(text, columns) {
  const rows = [];
  let header = null, wanted = null, cells = [], index = 0, field = "", position = 0;
  const endField = () => { if (!header || wanted.has(index)) cells[index] = field; index++; field = ""; };
  const endRow = () => {
    endField();
    if (!header) {
      header = cells;
      wanted = new Map(header.map((name, i) => [i, name]).filter(([, name]) => !columns || columns.includes(name)));
      const missing = (columns || []).filter(name => !header.includes(name));
      if (missing.length) throw new Error(`CSV is missing columns: ${missing.join(", ")}`);
    } else if (index === header.length) {
      const row = {};
      for (const [i, name] of wanted) row[name] = cells[i];
      rows.push(row);
    } else if (index > 1) throw new Error(`CSV row ${rows.length + 2} has ${index} fields; expected ${header.length}.`);
    cells = []; index = 0;
  };
  while (position < text.length) {
    if (text[position] === '"') {
      let end = position + 1;
      while (true) {
        const quote = text.indexOf('"', end);
        if (quote < 0) throw new Error("CSV has an unterminated quoted field.");
        field += text.slice(end, quote);
        if (text[quote + 1] !== '"') { position = quote + 1; break; }
        field += '"';
        end = quote + 2;
      }
      continue;
    }
    let end = position;
    while (end < text.length && text[end] !== "," && text[end] !== "\n" && text[end] !== '"') end++;
    field += text.slice(position, end).replace(/\r$/, "");
    if (text[end] === '"') { position = end; continue; }
    if (text[end] === ",") endField();
    else endRow();
    position = end + 1;
    if (end >= text.length) return rows;
  }
  if (index || field) endRow();
  return rows;
}

const PBP_COLUMNS = ["game_id", "season_type", "week", "posteam", "defteam", "play_type", "down", "ydstogo", "yardline_100",
  "half_seconds_remaining", "two_point_attempt", "qb_kneel", "sack", "air_yards", "rusher_player_id", "receiver_player_id", "passer_player_id",
  "rushing_yards", "receiving_yards", "complete_pass", "rush_touchdown", "pass_touchdown", "lateral_rusher_player_id", "lateral_receiver_player_id"];

// One record per carry or target.
function toOpportunities(pbp) {
  const result = [];
  for (const play of pbp) {
    if (play.season_type !== "REG" || !["run", "pass"].includes(play.play_type) || play.two_point_attempt === "1" || play.qb_kneel === "1") continue;
    const carry = play.play_type === "run" && play.rusher_player_id;
    const target = play.play_type === "pass" && play.receiver_player_id;
    if (!carry && !target) continue;
    const down = number(play.down), toGo = number(play.ydstogo), yardline = number(play.yardline_100), air = number(play.air_yards);
    const late = down >= 3;
    result.push({
      gameId: play.game_id, week: Number(play.week), team: teamCode(play.posteam), defense: teamCode(play.defteam),
      playerId: carry || target, carry: Boolean(carry), yards: number(carry ? play.rushing_yards : play.receiving_yards) || 0,
      caught: play.complete_pass === "1", touchdown: carry ? play.rush_touchdown === "1" : play.pass_touchdown === "1",
      lateral: Boolean(play.lateral_rusher_player_id || play.lateral_receiver_player_id),
      air, late, yardline, passerId: play.passer_player_id || null,
      early: down === 1 || down === 2, passing: late && toGo >= 3, short: late && toGo <= 2,
      inside10: yardline <= 10, twoMinute: number(play.half_seconds_remaining) <= 120,
      zone: `${carry ? "r" : air !== null && air >= yardline ? "e" : "t"}${yardline <= 2 ? 2 : yardline <= 5 ? 5 : yardline <= 10 ? 10 : yardline <= 20 ? 20 : 99}`
    });
  }
  return result;
}

// Average touchdown rate for a carry, target or end-zone target from that part of the field.
// volume (0 to 1) blends each target's rate toward the average target, for players whose field position is mostly noise.
function touchdownRates(opportunities, volume = 0) {
  const zones = {};
  for (const item of opportunities) {
    const zone = zones[item.zone] ||= { tries: 0, scores: 0 };
    zone.tries++;
    zone.scores += item.touchdown ? 1 : 0;
  }
  const targets = opportunities.filter(item => !item.carry);
  const average = targets.length ? targets.filter(item => item.touchdown).length / targets.length : 0;
  return Object.fromEntries(Object.entries(zones).map(([zone, { tries, scores }]) =>
    [zone, zone[0] === "r" ? scores / tries : (1 - volume) * scores / tries + volume * average]));
}

function impliedTotals(game) {
  const spread = number(game.spread_line), total = number(game.total_line);
  if (spread === null || total === null) return null;
  return { home: (total + spread) / 2, away: (total - spread) / 2 }; // nflverse: positive spread_line favors the home team
}

// Least-squares line from a team's implied points to its rushing plus receiving touchdowns.
function fitTeamTouchdowns(games, opportunities) {
  const scored = new Map();
  for (const item of opportunities) scored.set(`${item.gameId}:${item.team}`, (scored.get(`${item.gameId}:${item.team}`) || 0) + (item.touchdown ? 1 : 0));
  const points = [];
  for (const game of games) {
    const implied = impliedTotals(game);
    if (!implied) continue;
    for (const side of ["home", "away"]) {
      const key = `${game.game_id}:${teamCode(game[`${side}_team`])}`;
      if (scored.has(key)) points.push([implied[side], scored.get(key)]);
    }
  }
  if (points.length < 60) return null;
  const mean = index => points.reduce((sum, point) => sum + point[index], 0) / points.length;
  const mx = mean(0), my = mean(1);
  const slope = points.reduce((sum, [x, y]) => sum + (x - mx) * (y - my), 0) / points.reduce((sum, [x]) => sum + (x - mx) ** 2, 0);
  return { slope, intercept: my - slope * mx, games: points.length / 2 };
}

const expectedTeamTouchdowns = (fit, implied) => fit && Number.isFinite(implied) ? Math.max(0.3, fit.intercept + fit.slope * implied) : null;

// Keys look like "playerId:week:team" for every game a back was active, including games where he never got the ball.
const activeKey = (id, week, team) => `${id}:${week}:${team}`;
function activeGames(weeklyRoster) {
  return new Set(weeklyRoster.filter(row => row.game_type === "REG" && row.status === "ACT" && row.gsis_id).map(row => activeKey(row.gsis_id, Number(row.week), teamCode(row.team))));
}

// backShare: the backs' part of the team's touchdown chances. shares: each back's part, over games he was active for.
function touchdownShares(opportunities, rates, team, backs, active) {
  const own = opportunities.filter(item => item.team === team);
  const weeks = [...new Set(own.map(item => item.week))].sort((a, b) => b - a);
  const weight = new Map(weeks.map((week, index) => [week, DECAY ** index]));
  let teamTotal = 0, backTotal = 0;
  const teamByWeek = new Map(), players = new Map();
  for (const item of own) {
    const value = (rates[item.zone] || 0) * weight.get(item.week);
    teamTotal += value;
    teamByWeek.set(item.week, (teamByWeek.get(item.week) || 0) + value);
    if (!backs.has(item.playerId)) continue;
    backTotal += value;
    const player = players.get(item.playerId) || { value: 0, weeks: new Set(weeks.filter(week => active.has(activeKey(item.playerId, week, team)))) };
    player.value += value;
    player.weeks.add(item.week);
    players.set(item.playerId, player);
  }
  const shares = {};
  for (const [id, player] of players) {
    const available = [...player.weeks].reduce((sum, week) => sum + teamByWeek.get(week), 0);
    shares[id] = available > 0 ? player.value / available : 0;
  }
  return { backShare: teamTotal > 0 ? backTotal / teamTotal : 0, shares };
}

// Replays earlier weeks using only what was known before each one.
function replay(opportunities, games, backs, active, firstWeek, lastWeek, volume = 0) {
  const results = [];
  for (let week = firstWeek; week <= lastWeek; week++) {
    const before = opportunities.filter(item => item.week < week);
    const rates = touchdownRates(before, volume);
    const fit = fitTeamTouchdowns(games, before);
    if (!fit) continue;
    for (const game of games.filter(item => Number(item.week) === week)) {
      const implied = impliedTotals(game);
      if (!implied) continue;
      for (const side of ["home", "away"]) {
        const team = teamCode(game[`${side}_team`]);
        const played = opportunities.filter(item => item.week === week && item.team === team && backs.has(item.playerId));
        const model = { ...touchdownShares(before, rates, team, backs, active), teamTouchdowns: expectedTeamTouchdowns(fit, implied[side]) };
        const ids = Object.keys(model.shares).filter(id => active.has(activeKey(id, week, team)));
        for (const id of ids) {
          const chance = touchdownChance(model, id, ids);
          if (chance !== null) results.push({ id, chance, scored: played.some(item => item.playerId === id && item.touchdown) });
        }
      }
    }
  }
  return results;
}

function scoreReplay(results, firstWeek, lastWeek) {
  if (!results.length) return null;
  const base = results.filter(item => item.scored).length / results.length;
  const brier = predict => results.reduce((sum, item) => sum + (predict(item) - (item.scored ? 1 : 0)) ** 2, 0) / results.length;
  const edges = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 1.01];
  return {
    weeks: [firstWeek, lastWeek], predictions: results.length, brier: round(brier(item => item.chance), 4), baselineBrier: round(brier(() => base), 4),
    bins: edges.slice(0, -1).map((low, index) => {
      const bin = results.filter(item => item.chance >= low && item.chance < edges[index + 1]);
      return { from: low, to: Math.min(1, edges[index + 1]), count: bin.length,
        predicted: bin.length ? round(bin.reduce((sum, item) => sum + item.chance, 0) / bin.length) : null,
        actual: bin.length ? round(bin.filter(item => item.scored).length / bin.length) : null };
    })
  };
}

// Blocking credit: full for losses-to-4 yards (losses weighted 1.2), half for yards 5-10, none beyond.
const lineYards = yards => yards < 0 ? yards * 1.2 : Math.min(yards, 4) + Math.max(0, Math.min(yards, 10) - 4) * 0.5;

function rushing(opportunities, backs, side) {
  const teams = {};
  for (const item of opportunities) {
    if (!backs.has(item.playerId)) continue;
    const team = teams[item[side]] ||= { games: new Set(), carries: 0, yards: 0, line: 0, stuffed: 0, touchdowns: 0, targets: 0, receivingYards: 0 };
    team.games.add(item.gameId);
    team.touchdowns += item.touchdown ? 1 : 0;
    if (!item.carry) { team.targets++; team.receivingYards += item.yards; continue; }
    team.carries++;
    team.yards += item.yards;
    team.line += lineYards(item.yards);
    team.stuffed += item.yards <= 0 ? 1 : 0;
  }
  const table = Object.fromEntries(Object.entries(teams).map(([team, sum]) => [team, {
    games: sum.games.size, carries: sum.carries,
    yardsPerCarry: sum.yards / sum.carries, lineYards: sum.line / sum.carries, stuffRate: sum.stuffed / sum.carries,
    rushYardsPerGame: sum.yards / sum.games.size, targetsPerGame: sum.targets / sum.games.size,
    receivingYardsPerGame: sum.receivingYards / sum.games.size, touchdownsPerGame: sum.touchdowns / sum.games.size
  }]));
  // Rank 1 is always the best number for the running back.
  for (const key of ["yardsPerCarry", "lineYards", "stuffRate", "rushYardsPerGame", "targetsPerGame", "receivingYardsPerGame", "touchdownsPerGame"]) {
    const better = (a, b) => key === "stuffRate" ? a < b : a > b;
    const values = Object.values(table).map(entry => entry[key]);
    for (const entry of Object.values(table)) (entry.ranks ||= {})[key] = 1 + values.filter(value => better(value, entry[key])).length;
  }
  for (const entry of Object.values(table)) for (const key of Object.keys(entry)) if (typeof entry[key] === "number") entry[key] = round(entry[key]);
  return table;
}

function usage(opportunities, backs, team, active) {
  const own = opportunities.filter(item => item.team === team);
  const weeks = [...new Set(own.map(item => item.week))].sort((a, b) => a - b).slice(-RECENT_GAMES);
  const empty = () => Object.fromEntries(SITUATIONS.map(key => [key, 0]));
  const totals = empty(), players = {};
  for (const item of own) {
    if (!weeks.includes(item.week) || !backs.has(item.playerId)) continue;
    const player = players[item.playerId] ||= { ...empty(), carries: 0, targets: 0, byWeek: weeks.map(week => active.has(activeKey(item.playerId, week, team)) ? 0 : null) };
    player[item.carry ? "carries" : "targets"]++;
    player.byWeek[weeks.indexOf(item.week)]++;
    for (const key of SITUATIONS) if (key === "all" || item[key]) { player[key]++; totals[key]++; }
  }
  return { weeks, totals, players };
}

function pickWeek(games) {
  const weeks = [...new Set(games.map(game => Number(game.week)))].sort((a, b) => a - b);
  return weeks.find(week => games.some(game => Number(game.week) === week && game.home_score === "")) ?? weeks.at(-1);
}

function gameRow(game, earlier, now) {
  const lines = impliedTotals(game) ? { spread: number(game.spread_line), total: number(game.total_line) } : null;
  return { id: game.game_id, date: game.gameday, time: game.gametime, home: teamCode(game.home_team), away: teamCode(game.away_team),
    indoors: ["dome", "closed"].includes(game.roof) ? true : game.roof === "outdoors" ? false : null,
    lines, firstLines: earlier?.firstLines || lines, firstSeen: earlier?.firstSeen || (lines ? now.toISOString() : null) };
}

// The season's games, the week to preview, and every carry and target before it.
function prepare({ pbp, games: allGames, weeklyRoster, season }) {
  const games = allGames.filter(game => game.season === String(season) && game.game_type === "REG");
  if (!games.length) throw new Error(`No ${season} regular-season schedule found.`);
  const week = pickWeek(games);
  const active = activeGames(weeklyRoster);
  const every = toOpportunities(pbp);
  const opportunities = every.filter(item => item.week < week);
  if (!opportunities.length) throw new Error(`No completed ${season} games before week ${week}.`);
  const through = Math.max(...opportunities.map(item => item.week));
  // Refuse to publish if the feed is missing games that have been played.
  const loaded = new Set(opportunities.map(item => item.gameId));
  const missing = games.filter(game => Number(game.week) < week && game.home_score !== "" && !loaded.has(game.game_id)).map(game => game.game_id);
  if (missing.length) throw new Error(`Play-by-play is missing completed games: ${missing.join(", ")}`);
  return { games, week, active, opportunities, through };
}

function build({ pbp, games: allGames, roster, weeklyRoster, season, now = new Date(), previous = null }) {
  const { games, week, active, opportunities, through } = prepare({ pbp, games: allGames, weeklyRoster, season });
  const backs = new Map(roster.filter(player => ["RB", "FB"].includes(player.position) && player.gsis_id).map(player => [player.gsis_id, player]));
  const rates = touchdownRates(opportunities);
  const fit = fitTeamTouchdowns(games, opportunities);
  const offense = rushing(opportunities, backs, "team"), defense = rushing(opportunities, backs, "defense");
  const earlier = new Map(previous?.season === season && previous.week === week ? previous.games.map(game => [game.id, game]) : []);
  const teams = {};

  const weekGames = games.filter(game => Number(game.week) === week).map(game => {
    const implied = impliedTotals(game);
    const home = teamCode(game.home_team), away = teamCode(game.away_team);
    for (const [side, team, opponent] of [["home", home, away], ["away", away, home]]) {
      const recent = usage(opportunities, backs, team, active);
      const { backShare, shares } = touchdownShares(opportunities, rates, team, backs, active);
      const players = [...backs.values()].filter(player => teamCode(player.team) === team && (recent.players[player.gsis_id] || shares[player.gsis_id] > 0))
        .map(player => ({ id: player.gsis_id, sleeperId: player.sleeper_id || null, name: player.full_name, rosterStatus: player.status,
          share: round(shares[player.gsis_id] || 0, 4), recent: recent.players[player.gsis_id] || null }))
        .sort((a, b) => (b.recent?.all || 0) - (a.recent?.all || 0) || b.share - a.share);
      teams[team] = { opponent, isHome: side === "home", implied: implied ? round(implied[side], 2) : null,
        teamTouchdowns: round(expectedTeamTouchdowns(fit, implied?.[side])), backShare: round(backShare, 4),
        recentWeeks: recent.weeks, totals: recent.totals, players };
    }
    return gameRow(game, earlier.get(game.game_id), now);
  });
  const { roles, schedule } = require("./role-model.js"); // loaded here because it uses this file's helpers
  const { players: roleByPlayer, check: roleCheck } = roles({ opportunities, active, people: backs, step: 8, through });
  return { version: 1, season, week, throughWeek: through, generatedAt: now.toISOString(),
    source: "nflverse play-by-play, schedules and rosters (CC BY 4.0)", games: weekGames, teams, offense, defense,
    roles: roleByPlayer, roleCheck: { RB: roleCheck }, schedule: schedule(games, week, teamCode),
    backtest: scoreReplay(replay(opportunities, games, backs, active, 6, through), 6, through) };
}

module.exports = { PBP_COLUMNS, SITUATIONS, RECENT_GAMES, prepare, gameRow, teamCode, round, number, activeKey, expectedTeamTouchdowns, replay, scoreReplay, parseCsv, toOpportunities, touchdownRates, impliedTotals, fitTeamTouchdowns, activeGames, touchdownShares, lineYards, rushing, usage, pickWeek, build };
