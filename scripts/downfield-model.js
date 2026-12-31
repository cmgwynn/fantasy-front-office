// Target, air-yard and scoring-area data for wide receivers and tight ends, kept apart by position.
const base = require("./backfield-model.js");
const { roles, schedule } = require("./role-model.js");
const { teamCode, round, activeKey } = base;

const DEEP_YARDS = 20;
// Chosen on the 2025 season, then checked on 2026: receivers' end-zone targets are too few to lean on,
// so three quarters of the touchdown share comes from plain target volume.
const VOLUME = 0.75;
const COVERAGE = ["targetsPerGame", "yardsPerGame", "yardsPerTarget", "touchdownsPerGame"];

function groupOf(position) {
  return position === "WR" || position === "TE" ? position : ["RB", "FB"].includes(position) ? "RB" : "OTHER";
}

// What each defense allows to one position. Rank 1 is always the easiest matchup.
function coverage(targets, group) {
  const teams = {};
  for (const item of targets) {
    const team = teams[item.defense] ||= { games: new Set(), targets: 0, yards: 0, touchdowns: 0 };
    team.games.add(item.gameId);
    if (item.group !== group) continue;
    team.targets++;
    team.yards += item.yards;
    team.touchdowns += item.touchdown ? 1 : 0;
  }
  const table = Object.fromEntries(Object.entries(teams).map(([code, sum]) => [code, {
    targetsPerGame: sum.targets / sum.games.size, yardsPerGame: sum.yards / sum.games.size,
    yardsPerTarget: sum.targets ? sum.yards / sum.targets : 0, touchdownsPerGame: sum.touchdowns / sum.games.size, ranks: {}
  }]));
  for (const key of COVERAGE) {
    const values = Object.values(table).map(entry => entry[key]);
    for (const entry of Object.values(table)) entry.ranks[key] = 1 + values.filter(value => value > entry[key]).length;
  }
  for (const entry of Object.values(table)) for (const key of COVERAGE) entry[key] = round(entry[key]);
  return table;
}

// The last four team games. A player's shares only count games he was active for.
function targetUsage(targets, team, active) {
  const own = targets.filter(item => item.team === team);
  const weeks = [...new Set(own.map(item => item.week))].sort((a, b) => a - b).slice(-base.RECENT_GAMES);
  const recent = own.filter(item => weeks.includes(item.week));
  const byWeek = new Map(weeks.map(week => [week, { targets: 0, air: 0 }]));
  const groups = { WR: 0, TE: 0, RB: 0, OTHER: 0 }, passers = {}, players = {};
  let endZone = 0, deep = 0, redZone = 0;
  for (const item of recent) {
    byWeek.get(item.week).targets++;
    byWeek.get(item.week).air += item.air || 0;
    groups[item.group]++;
    if (item.passerId) passers[item.passerId] = (passers[item.passerId] || 0) + 1;
    const player = players[item.playerId] ||= { targets: 0, catches: 0, yards: 0, air: 0, deep: 0, thirdDown: 0, endZone: 0, redZone: 0, byWeek: weeks.map(week => active.has(activeKey(item.playerId, week, team)) ? 0 : null) };
    const inEndZone = item.air !== null && item.air >= item.yardline;
    player.targets++;
    player.byWeek[weeks.indexOf(item.week)]++;
    player.catches += item.caught ? 1 : 0;
    player.yards += item.yards;
    player.air += item.air || 0;
    player.deep += item.air >= DEEP_YARDS ? 1 : 0;
    player.thirdDown += item.late ? 1 : 0;
    player.endZone += inEndZone ? 1 : 0;
    player.redZone += item.yardline <= 20 ? 1 : 0;
    redZone += item.yardline <= 20 ? 1 : 0;
    endZone += inEndZone ? 1 : 0;
    deep += item.air >= DEEP_YARDS ? 1 : 0;
  }
  for (const player of Object.values(players)) {
    const played = weeks.filter((week, index) => player.byWeek[index] !== null).map(week => byWeek.get(week));
    const teamTargets = played.reduce((sum, week) => sum + week.targets, 0), teamAir = played.reduce((sum, week) => sum + week.air, 0);
    player.targetShare = teamTargets ? round(player.targets / teamTargets) : null;
    player.airShare = teamAir > 0 ? round(player.air / teamAir) : null;
    delete player.air;
  }
  return { weeks, targets: recent.length, groups, endZone, deep, redZone, passers, players };
}

function build({ pbp, games: allGames, roster, weeklyRoster, season, now = new Date(), previous = null }) {
  const { games, week, active, opportunities, through } = base.prepare({ pbp, games: allGames, weeklyRoster, season });
  const people = new Map(roster.filter(player => player.gsis_id).map(player => [player.gsis_id, player]));
  const catchers = new Map([...people].filter(([, player]) => ["WR", "TE"].includes(player.position)));
  const targets = opportunities.filter(item => !item.carry).map(item => ({ ...item, group: groupOf(people.get(item.playerId)?.position) }));
  const rates = base.touchdownRates(opportunities, VOLUME), fit = base.fitTeamTouchdowns(games, opportunities);
  const earlier = new Map(previous?.season === season && previous.week === week ? previous.games.map(game => [game.id, game]) : []);
  const teams = {};
  const weekGames = games.filter(game => Number(game.week) === week).map(game => {
    const implied = base.impliedTotals(game), home = teamCode(game.home_team), away = teamCode(game.away_team);
    for (const [side, team, opponent] of [["home", home, away], ["away", away, home]]) {
      const recent = targetUsage(targets, team, active);
      const { backShare: groupShare, shares } = base.touchdownShares(opportunities, rates, team, catchers, active);
      const passes = Object.values(recent.passers).reduce((sum, count) => sum + count, 0);
      const passerId = game[`${side}_qb_id`];
      teams[team] = { opponent, isHome: side === "home", implied: implied ? round(implied[side], 2) : null,
        teamTouchdowns: round(base.expectedTeamTouchdowns(fit, implied?.[side])), backShare: round(groupShare, 4),
        quarterback: passerId && passes ? { name: game[`${side}_qb_name`], recentShare: round((recent.passers[passerId] || 0) / passes) } : null,
        recentWeeks: recent.weeks, targets: recent.targets, groups: recent.groups, endZone: recent.endZone, deep: recent.deep, redZone: recent.redZone,
        players: [...catchers.values()].filter(player => teamCode(player.team) === team && (recent.players[player.gsis_id] || shares[player.gsis_id] > 0))
          .map(player => ({ id: player.gsis_id, sleeperId: player.sleeper_id || null, name: player.full_name, position: player.position, rosterStatus: player.status,
            share: round(shares[player.gsis_id] || 0, 4), recent: recent.players[player.gsis_id] || null }))
          .sort((a, b) => (b.recent?.targets || 0) - (a.recent?.targets || 0) || b.share - a.share) };
    }
    return base.gameRow(game, earlier.get(game.game_id), now);
  });
  const results = base.replay(opportunities, games, catchers, active, 6, through, VOLUME);
  const score = position => base.scoreReplay(results.filter(item => catchers.get(item.id).position === position), 6, through);
  const role = Object.fromEntries(["WR", "TE"].map(position => [position, roles({ opportunities, active, step: 4, through, counts: item => !item.carry,
    people: new Map([...catchers].filter(([, player]) => player.position === position)) })]));
  return { version: 1, season, week, throughWeek: through, generatedAt: now.toISOString(),
    source: "nflverse play-by-play, schedules and rosters (CC BY 4.0)", games: weekGames, teams,
    roles: { ...role.WR.players, ...role.TE.players }, roleCheck: { WR: role.WR.check, TE: role.TE.check }, schedule: schedule(games, week, teamCode),
    defense: { WR: coverage(targets, "WR"), TE: coverage(targets, "TE") }, backtest: { WR: score("WR"), TE: score("TE") } };
}

module.exports = { COVERAGE, groupOf, coverage, targetUsage, build };
