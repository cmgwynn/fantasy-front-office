(() => {
  const positions = ["QB", "RB", "WR", "TE"];
  const teamCode = value => ({ JAC: "JAX", LA: "LAR", WSH: "WAS" }[value] || value);
  const projectionMinimums = Object.freeze({ QB: 14, RB: 8, WR: 8, TE: 6 });

  function shortlist(entries, position, showAll = false) {
    const minimum = projectionMinimums[position];
    if (minimum === undefined) throw new Error("Unsupported shortlist position.");
    return entries.filter(({ player, matchup }) => player.position === position && Number.isFinite(player.projectedPoints) &&
      player.projectedPoints > 0 && Number.isFinite(matchup.rating) && Number.isFinite(matchup.adjustment))
      .map(entry => ({ ...entry, lowOutput: entry.player.projectedPoints < minimum,
        score: entry.player.projectedPoints * (1 + Math.max(-0.1, Math.min(0.1, entry.matchup.adjustment))) }))
      .filter(entry => showAll || !entry.lowOutput)
      .sort((a, b) => Number(a.lowOutput) - Number(b.lowOutput) || b.score - a.score ||
        b.player.projectedPoints - a.player.projectedPoints || b.matchup.rating - a.matchup.rating ||
        String(a.player.id).localeCompare(String(b.player.id)));
  }

  function aggregate(rows, { season, weeks, position, receptionPoints = 1, teams }) {
    if (!positions.includes(position) || ![0, 0.5, 1].includes(receptionPoints)) throw new Error("Unsupported matchup position or reception scoring.");
    const validTeams = new Set(teams);
    const allowedWeeks = new Set(weeks);
    const games = new Map(), seen = new Set(), incomplete = new Set();
    let excluded = 0;
    for (const row of rows) {
      if (row.player?.position !== position) continue;
      const week = Number(row.week), opponent = teamCode(row.opponent), team = teamCode(row.team);
      if (String(row.season) !== String(season) || row.season_type !== "regular" || !allowedWeeks.has(week) ||
          !validTeams.has(team) || !validTeams.has(opponent) || team === opponent || !row.player_id || !row.game_id) {
        if (String(row.season) === String(season) && row.season_type === "regular" && allowedWeeks.has(week) && validTeams.has(opponent)) incomplete.add(`${week}:${opponent}`);
        excluded++;
        continue;
      }
      const key = `${week}:${row.player_id}`;
      if (seen.has(key)) { excluded++; continue; }
      seen.add(key);
      const stats = row.stats || {};
      if (!(stats.gp > 0)) continue;
      const gameKey = `${week}:${opponent}`;
      const field = receptionPoints === 1 ? "pts_ppr" : receptionPoints === 0.5 ? "pts_half_ppr" : "pts_std";
      const noScoringCounters = ["pass_yd", "pass_td", "pass_int", "rush_yd", "rush_td", "rec", "rec_yd", "rec_td",
        "fum_lost", "pass_2pt", "rush_2pt", "rec_2pt", "st_td"].every(key => stats[key] === undefined || stats[key] === 0);
      // Sleeper omits totals for played, unranked, zero-scoring participants.
      const sparseZero = stats.off_snp > 0 && ["pts_ppr", "pts_half_ppr", "pts_std"].every(key => stats[key] === undefined) &&
        ["pos_rank_ppr", "pos_rank_half_ppr", "pos_rank_std"].every(key => stats[key] === 999) && noScoringCounters;
      if (!stats.off_snp && !["pts_ppr", "pts_half_ppr", "pts_std"].some(key => typeof stats[key] === "number")) continue;
      const points = sparseZero ? 0 : stats[field];
      if (typeof points !== "number" || !Number.isFinite(points)) { excluded++; incomplete.add(gameKey); continue; }
      const game = games.get(gameKey);
      if (game && (game.team !== team || game.id !== String(row.game_id))) throw new Error("Conflicting opponent/game metadata in weekly stats.");
      const entry = game || { team, id: String(row.game_id), points: 0, opponent };
      entry.points += points;
      games.set(gameKey, entry);
    }
    const byTeam = new Map();
    for (const [key, game] of games) {
      if (incomplete.has(key)) continue;
      const entry = byTeam.get(game.opponent) || { team: game.opponent, total: 0, games: 0 };
      entry.total += game.points;
      entry.games++;
      byTeam.set(game.opponent, entry);
    }
    const qualified = [...byTeam.values()].filter(entry => entry.games >= 3)
      .map(entry => ({ ...entry, average: entry.total / entry.games })).sort((a, b) => a.average - b.average || a.team.localeCompare(b.team));
    const mean = qualified.length ? qualified.reduce((sum, entry) => sum + entry.average, 0) / qualified.length : null;
    const ratings = {};
    for (const entry of qualified) {
      const below = qualified.filter(other => other.average < entry.average).length;
      const above = qualified.filter(other => other.average > entry.average).length;
      const tied = qualified.filter(other => other.average === entry.average).length;
      const rating = qualified.length >= 24 ? Math.round(100 * (below + (tied - 1) / 2) / (qualified.length - 1)) : null;
      ratings[entry.team] = { ...entry, rating, rank: above + 1, confidence: entry.games >= 6 ? "Moderate" : "Low",
        adjustment: rating === null || !(mean > 0) ? null : Math.max(-0.1, Math.min(0.1, (entry.average / mean - 1) * 0.25)) };
    }
    return { ratings, qualifiedTeams: qualified.length, excluded, mean };
  }

  function compare(a, b) {
    if (!Number.isFinite(a.projection) || !Number.isFinite(b.projection)) return { reason: "Weekly projections are missing or invalid." };
    if (a.unavailable && b.unavailable) return { reason: "Neither player is an available starter this week." };
    if (a.unavailable || b.unavailable) return { preferred: a.unavailable ? "b" : "a", basis: "Availability", adjusted: null, close: false };
    const complete = a.adjustment !== null && b.adjustment !== null && Number.isFinite(a.adjustment) && Number.isFinite(b.adjustment);
    const bounded = value => Math.max(-0.1, Math.min(0.1, value));
    const adjusted = complete ? { a: a.projection * (1 + bounded(a.adjustment)), b: b.projection * (1 + bounded(b.adjustment)) } : null;
    const scoreA = adjusted?.a ?? a.projection, scoreB = adjusted?.b ?? b.projection;
    // The matchup may tip a close call but not turn one into a clear pick: past results do not support that.
    const near = (x, y) => Math.abs(x - y) <= Math.max(1, Math.max(Math.abs(x), Math.abs(y)) * 0.05);
    const close = near(scoreA, scoreB) || near(a.projection, b.projection);
    return { preferred: scoreA === scoreB ? null : scoreA > scoreB ? "a" : "b", basis: complete ? "Projection + matchup sensitivity" : "Projection only; matchup coverage incomplete", adjusted, close };
  }

  // Season rank of a defense in fantasy points allowed to one position; 1 allows the most, so it is the easiest matchup.
  // Reads the season totals Sleeper keeps on each team's defense row.
  function seasonRank(statsById, teams, opponent, position) {
    const field = `fan_pts_allow_${String(position).toLowerCase()}`;
    const rows = teams.map(team => ({ team, games: Number(statsById[team]?.gp), total: statsById[team]?.[field] }))
      .filter(row => row.games >= 3 && Number.isFinite(row.total)).map(row => ({ ...row, average: row.total / row.games }));
    const own = rows.find(row => row.team === teamCode(opponent));
    if (!own || rows.length < 24) return null;
    return { rank: rows.filter(row => row.average > own.average).length + 1, of: rows.length, average: own.average };
  }

  // Good and bad weeks follow the player's finish at their position. Kickers and defenses have no finish, so points decide.
  const weekLimits = Object.freeze({ QB: [12, 24], TE: [12, 24], RB: [24, 48], WR: [24, 48] });
  function gradeWeek(position, points, finish) {
    const limits = weekLimits[position];
    if (!limits) return points >= 10 ? "good" : points < 5 ? "bad" : "ok";
    return finish <= limits[0] ? "good" : finish > limits[1] ? "bad" : "ok";
  }

  // One entry per game played before the selected week. A quarterback who played under half the snaps is shown but not counted.
  function playerLog({ stats, projections, position, beforeWeek, receptionPoints = 1, score }) {
    const preset = receptionPoints >= 0.75 ? "ppr" : receptionPoints >= 0.25 ? "half_ppr" : "std";
    const games = Object.values(stats || {}).filter(row => row?.stats?.gp > 0 && Number(row.week) < beforeWeek).sort((a, b) => a.week - b.week);
    const presetPoints = line => {
      const value = line[`pts_${preset}`];
      return Number.isFinite(value) ? value : 0; // Sleeper omits the total of a player who played and did not score.
    };
    const build = points => games.map(row => {
      const line = row.stats, forecast = projections?.[row.week]?.stats;
      const actual = points(line);
      const projected = forecast && Number.isFinite(forecast[`pts_${preset}`]) ? points(forecast) : null;
      const snaps = line.off_snp > 0 && line.tm_off_snp > 0 ? line.off_snp / line.tm_off_snp : null;
      return { week: Number(row.week), opponent: teamCode(row.opponent), isAway: row.is_away_team === true, points: actual, projected,
        partial: position === "QB" && (snaps === null ? !(line.pass_att >= 10) : snaps < 0.5),
        finish: line[`pos_rank_${preset}`] < 999 ? line[`pos_rank_${preset}`] : null,
        grade: gradeWeek(position, actual, line[`pos_rank_${preset}`] ?? 999) };
    });
    // A player who took the field and has no total scored nothing, which scoring rules cannot prove on their own.
    const scoreless = line => !["pts_ppr", "pts_half_ppr", "pts_std"].some(key => Number.isFinite(line[key]));
    const league = build(line => scoreless(line) ? 0 : score(line));
    const usesLeagueScoring = league.every(game => Number.isFinite(game.points));
    const log = usesLeagueScoring ? league : build(presetPoints);
    const counted = log.filter(game => !game.partial);
    const compared = counted.filter(game => Number.isFinite(game.projected) && game.projected > 0);
    const points = counted.map(game => game.points);
    const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    return { log, usesLeagueScoring, preset, games: counted.length, good: counted.filter(game => game.grade === "good").length,
      bad: counted.filter(game => game.grade === "bad").length, average: mean(points),
      low: points.length ? Math.min(...points) : null, high: points.length ? Math.max(...points) : null,
      compared: compared.length, beat: compared.filter(game => game.points >= game.projected).length,
      versusProjection: mean(compared.map(game => game.points - game.projected)) };
  }

  // Which player each kind of evidence favors: "a", "b", "even", or null when one side is unknown.
  function edges(a, b) {
    const pick = (x, y, margin) => !Number.isFinite(x) || !Number.isFinite(y) ? null : Math.abs(x - y) < margin ? "even" : x > y ? "a" : "b";
    const steady = side => side.log?.games >= 3 ? -side.log.bad / side.log.games : NaN;
    return { projection: pick(a.projection, b.projection, 1),
      // Our study found betting lines useful for quarterbacks and running backs only.
      teamPoints: [a, b].every(side => ["QB", "RB"].includes(side.position)) ? pick(a.teamPoints, b.teamPoints, 3) : "unreliable",
      matchup: pick(a.rank ? -a.rank.rank : NaN, b.rank ? -b.rank.rank : NaN, 5),
      steadier: pick(steady(a), steady(b), 0.15) };
  }

  window.FFOWeeklyMatchups = Object.freeze({ aggregate, compare, shortlist, projectionMinimums, seasonRank, playerLog, edges });
})();
