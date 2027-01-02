// Season Wrapped: end-of-season story for one team plus league awards.
// buildReport is pure; rendering and loading read app.js globals only when the tab is opened.
(() => {
  const round2 = value => Math.round(value * 100) / 100;
  const finite = value => typeof value === "number" && Number.isFinite(value);
  const best = (items, score) => items.reduce((top, item) => top === null || score(item) > score(top) ? item : top, null);

  function championFromBracket(bracket) {
    const final = Array.isArray(bracket) ? bracket.find(game => game?.p === 1) : null;
    return final && final.w !== null && final.w !== undefined ? String(final.w) : null;
  }

  // Player-level totals. Requires provider lineups for the week; weeks without them are simply not counted.
  function summarizeLineups(lineups, slots, positionOf, assign) {
    const teams = new Map();
    const starts = new Map();
    for (const { week, rows } of lineups) {
      for (const row of rows) {
        if (!Array.isArray(row.starters) || !row.players_points || typeof row.players_points !== "object") continue;
        const id = String(row.roster_id);
        const points = playerId => finite(row.players_points[playerId]) ? row.players_points[playerId] : 0;
        const actual = row.starters.filter(playerId => playerId && playerId !== "0").reduce((sum, playerId) => sum + points(playerId), 0);
        const candidates = (row.players || []).filter(playerId => positionOf(playerId))
          .map(playerId => ({ m: { id: playerId, position: positionOf(playerId) }, score: points(playerId) }));
        const optimal = slots.length ? assign(slots, candidates).reduce((sum, item) => sum + (item ? item.score : 0), 0) : actual;
        if (!teams.has(id)) teams.set(id, { weeks: 0, actual: 0, optimal: 0, worstWeek: null });
        const team = teams.get(id);
        // A set lineup can beat the model when a player held a second position; never report negative points left.
        const left = Math.max(0, optimal - actual);
        team.weeks++;
        team.actual += actual;
        team.optimal += actual + left;
        if (!team.worstWeek || left > team.worstWeek.left) team.worstWeek = { week, left };
        if (!starts.has(id)) starts.set(id, new Map());
        const byPlayer = starts.get(id);
        row.starters.filter(playerId => playerId && playerId !== "0").forEach(playerId => {
          if (!byPlayer.has(playerId)) byPlayer.set(playerId, { playerId, points: 0, starts: 0, weeks: [] });
          const entry = byPlayer.get(playerId);
          entry.points += points(playerId);
          entry.starts++;
          entry.weeks.push({ week, points: points(playerId) });
        });
      }
    }
    return { teams, starts };
  }

  function summarizeMoves(transactions, starts) {
    const moves = new Map();
    const team = id => {
      if (!moves.has(id)) moves.set(id, { adds: 0, trades: 0, pickup: null });
      return moves.get(id);
    };
    const firstAdds = new Map();
    for (const transaction of transactions) {
      if (transaction?.status !== "complete") continue;
      if (transaction.type === "trade") {
        new Set((transaction.roster_ids || []).map(String)).forEach(id => { team(id).trades++; });
        continue;
      }
      if (!["waiver", "free_agent"].includes(transaction.type)) continue;
      Object.entries(transaction.adds || {}).forEach(([playerId, rosterId]) => {
        const id = String(rosterId);
        team(id).adds++;
        const key = JSON.stringify([id, playerId]);
        const week = Number(transaction.leg) || 1;
        if (!firstAdds.has(key) || week < firstAdds.get(key)) firstAdds.set(key, week);
      });
    }
    firstAdds.forEach((week, key) => {
      const [id, playerId] = JSON.parse(key);
      const played = (starts.get(id)?.get(playerId)?.weeks || []).filter(item => item.week >= week);
      if (!played.length) return;
      const pickup = { playerId, week, starts: played.length, points: played.reduce((sum, item) => sum + item.points, 0) };
      const entry = team(id);
      if (!entry.pickup || pickup.points > entry.pickup.points) entry.pickup = pickup;
    });
    return moves;
  }

  function longestStreak(results) {
    let run = 0, longest = 0, end = 0;
    results.forEach(item => {
      run = item.result === "W" ? run + 1 : 0;
      if (run > longest) { longest = run; end = item.week; }
    });
    return { length: longest, endWeek: end };
  }

  function buildReport({ games, teamIds, lineups = null, transactions = null, bracket = null, slots = [], positionOf = () => "", assign = () => [] }) {
    const valid = FFORecords.validateGames(games);
    if (!valid.length) return null;
    const summary = FFORecords.summarize(valid);
    const insights = FFORecords.scoringInsights(valid);
    const players = lineups?.length ? summarizeLineups(lineups, slots, positionOf, assign) : null;
    const moves = transactions ? summarizeMoves(transactions, players?.starts || new Map()) : null;
    const champion = championFromBracket(bracket);
    const medians = new Map(insights.awards.map(award => [award.week, award.median]));

    const teams = teamIds.map(String).map(id => {
      const scoring = insights.teams.find(team => team.id === id);
      if (!scoring) return null;
      const results = valid.filter(game => game.homeId === id || game.awayId === id).map(game => {
        const home = game.homeId === id;
        const points = home ? game.homeScore : game.awayScore, against = home ? game.awayScore : game.homeScore;
        return { week: game.week, points, against, opponentId: home ? game.awayId : game.homeId,
          result: points > against ? "W" : points < against ? "L" : "T", median: medians.get(game.week) };
      });
      const opponents = new Map();
      results.forEach(item => {
        if (!opponents.has(item.opponentId)) opponents.set(item.opponentId, { id: item.opponentId, wins: 0, losses: 0, ties: 0, margin: 0 });
        const row = opponents.get(item.opponentId);
        row[item.result === "W" ? "wins" : item.result === "L" ? "losses" : "ties"]++;
        row.margin += item.points - item.against;
      });
      const rivals = [...opponents.values()];
      const mvp = players?.starts.has(id) ? best([...players.starts.get(id).values()], item => item.points) : null;
      const lineup = players?.teams.get(id) || null;
      return {
        id, wins: scoring.wins, losses: scoring.losses, ties: scoring.ties, pointsFor: scoring.pointsFor,
        average: scoring.pointsFor / scoring.weeks, luck: scoring.luck, expectedWins: scoring.expectedWins,
        weeklyHighs: insights.awards.filter(award => award.highest.includes(id)).length,
        results, bestWeek: best(results, item => item.points), worstWeek: best(results, item => -item.points),
        streak: longestStreak(results),
        nemesis: best(rivals.filter(item => item.losses > item.wins), item => (item.losses - item.wins) * 1000 - item.margin),
        victim: best(rivals.filter(item => item.wins > item.losses), item => (item.wins - item.losses) * 1000 + item.margin),
        mvp: mvp && { playerId: mvp.playerId, points: mvp.points, starts: mvp.starts },
        lineup: lineup && { ...lineup, left: lineup.optimal - lineup.actual, efficiency: lineup.optimal > 0 ? lineup.actual / lineup.optimal : null },
        moves: moves ? moves.get(id) || { adds: 0, trades: 0, pickup: null } : null,
        champion: champion === id
      };
    }).filter(Boolean);

    const scoringOrder = [...teams].sort((a, b) => b.pointsFor - a.pointsFor);
    const recordOrder = [...teams].sort((a, b) => (b.wins + b.ties / 2) - (a.wins + a.ties / 2) || b.pointsFor - a.pointsFor);
    teams.forEach(team => {
      team.scoringRank = 1 + scoringOrder.filter(other => round2(other.pointsFor) > round2(team.pointsFor)).length;
      team.recordRank = recordOrder.indexOf(team) + 1;
    });
    return { weeks: [...new Set(valid.map(game => game.week))], gamesCount: valid.length, teams, champion, awards: buildAwards(teams, summary) };
  }

  function buildAwards(teams, summary) {
    const awards = [];
    const add = (key, title, teamIds, value, detail = {}) => awards.push({ key, title, teamIds: teamIds.map(String), value, ...detail });
    // Co-winners share an award instead of the first roster in provider order winning a tie.
    const leaders = (rows, score) => {
      const top = Math.max(...rows.map(score));
      return rows.filter(row => Math.abs(score(row) - top) < 0.005);
    };
    const award = (key, title, rows, score, format, detail) => {
      if (!rows.length) return;
      const winners = leaders(rows, score);
      add(key, title, winners.map(row => row.id), format(winners[0]), detail?.(winners[0]) || {});
    };
    const champion = teams.find(team => team.champion);
    if (champion) add("champion", "League champion", [champion.id], `${champion.wins}-${champion.losses}${champion.ties ? `-${champion.ties}` : ""}`, { note: "regular season" });
    award("points", "Scoring king", teams, team => team.pointsFor, team => `${team.pointsFor.toFixed(1)}`, team => ({ note: `${team.average.toFixed(1)} a week` }));
    const high = summary.highest;
    add("high", "Biggest week", [high.teamId], high.points.toFixed(1), { note: `Week ${high.game.week}` });
    if (teams.some(team => team.luck > 0.05)) award("lucky", "Luckiest", teams, team => team.luck, team => `+${team.luck.toFixed(1)} wins`, () => ({ note: "above what the scores earned" }));
    if (teams.some(team => team.luck < -0.05)) award("unlucky", "Unluckiest", teams, team => -team.luck, team => `${team.luck.toFixed(1)} wins`, () => ({ note: "below what the scores earned" }));
    const lined = teams.filter(team => team.lineup && team.lineup.efficiency !== null);
    award("coach", "Best lineup setter", lined, team => Math.round(team.lineup.efficiency * 1000) / 10, team => `${(team.lineup.efficiency * 100).toFixed(1)}%`, () => ({ note: "of the best possible points" }));
    award("bench", "Most points on the bench", lined, team => team.lineup.left, team => team.lineup.left.toFixed(1), team => ({ note: `worst in Week ${team.lineup.worstWeek.week}` }));
    award("mvp", "Season MVP", teams.filter(team => team.mvp), team => team.mvp.points, team => team.mvp.points.toFixed(1), team => ({ playerId: team.mvp.playerId, note: `${team.mvp.starts} starts` }));
    award("pickup", "Pickup of the year", teams.filter(team => team.moves?.pickup), team => team.moves.pickup.points, team => team.moves.pickup.points.toFixed(1), team => ({ playerId: team.moves.pickup.playerId, note: `added in Week ${team.moves.pickup.week}` }));
    award("active", "Busiest manager", teams.filter(team => team.moves?.adds), team => team.moves.adds, team => `${team.moves.adds} adds`);
    const versus = (key, title, fact) => {
      const home = fact.game.homeScore > fact.game.awayScore;
      add(key, title, [home ? fact.game.homeId : fact.game.awayId], `${fact.margin.toFixed(2)} pts`, { opponentId: home ? fact.game.awayId : fact.game.homeId, note: `Week ${fact.game.week}` });
    };
    if (summary.closest) versus("closest", "Closest win", summary.closest);
    if (summary.blowout?.margin > 0) versus("blowout", "Biggest blowout", summary.blowout);
    return awards;
  }

  // ---- App integration ----
  const extras = new Map();
  const loads = new Map();
  let current = null;

  function getReport() {
    const league = state.activeLeague;
    const key = getLeagueRecordsKey();
    const record = leagueRecordsCache.get(key);
    if (!league || !record?.games?.length) return null;
    const extra = extras.get(key);
    const lineups = sleeperWeekRows.get(key);
    if (current && current.key === key && current.games === record.games && current.extra === extra && current.lineups === lineups && current.players === state.players) return current;
    const report = buildReport({
      games: record.games, teamIds: state.managers.map(manager => manager.rosterId), lineups, transactions: extra?.transactions, bracket: extra?.bracket,
      slots: (league.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot)),
      positionOf: id => state.players[id]?.position || "", assign: assignLineupPlayersToSlots
    });
    current = { key, games: record.games, extra, lineups, players: state.players, report };
    return current;
  }

  async function loadExtras(league, key) {
    if (league.provider !== "sleeper" || state.workspaceSnapshot || extras.has(key)) return;
    const base = `https://api.sleeper.app/v1/league/${encodeURIComponent(league.leagueId)}`;
    const errors = [];
    const end = Math.max(0, ...(leagueRecordsCache.get(key)?.games || []).map(game => game.week));
    if (!end) return;
    const feeds = await Promise.all(Array.from({ length: end }, (_, index) => FFOData.fetchJson(`${base}/transactions/${index + 1}`).catch(() => null)));
    const complete = feeds.every(Array.isArray);
    if (!complete) errors.push("Some transactions could not be loaded, so pickup and roster-move awards are hidden.");
    const bracket = await FFOData.fetchJson(`${base}/winners_bracket`).catch(() => null);
    if (!Array.isArray(bracket)) errors.push("The playoff bracket could not be loaded, so no champion is shown.");
    extras.set(key, { transactions: complete ? feeds.flat() : null, bracket: Array.isArray(bracket) ? bracket : null, errors });
  }

  function load() {
    const league = state.activeLeague;
    const key = getLeagueRecordsKey();
    if (!league) { render(); return Promise.resolve(); }
    if (loads.has(key)) return loads.get(key);
    if (extras.get(key)?.errors.length || extras.get(key)?.bracket && !championFromBracket(extras.get(key).bracket)) extras.delete(key);
    const pending = Promise.resolve(loadLeagueRecords()).then(() => loadExtras(league, key)).catch(error => {
      console.error("Season Wrapped extras failed:", error);
    }).finally(() => {
      loads.delete(key);
      if (getLeagueRecordsKey() === key) render();
    });
    loads.set(key, pending);
    render();
    return pending;
  }

  const manager = id => state.managers.find(item => String(item.rosterId) === String(id));
  const teamName = id => manager(id) ? splitTeamLabel(manager(id))[0] : `Team ${id}`;
  const playerName = id => state.players[id]?.name || "Unknown player";
  const ordinal = n => ordinalSuffix(n);
  const recordText = team => `${team.wins}-${team.losses}${team.ties ? `-${team.ties}` : ""}`;
  const seasonOver = report => Math.max(...report.weeks) >= Math.min(18, (Number(state.activeLeague?.playoffWeekStart) || 15) - 1);
  const selectedTeam = report => report.teams.find(team => team.id === String(state.managers[Number(document.getElementById("teamSelect")?.value || "0")]?.rosterId));

  function headline(team, size) {
    if (team.champion) return "You won the whole thing.";
    if (team.luck <= -1.5) return "You deserved a better record.";
    if (team.luck >= 1.5) return "The schedule was on your side.";
    if (team.scoringRank === 1) return "Nobody scored more than you.";
    if (team.recordRank <= Math.ceil(size / 3)) return "You were one of the teams to beat.";
    if (team.recordRank > Math.floor(size * 2 / 3)) return "There is always next year.";
    return "You were in the thick of it.";
  }

  const escapeHtml = value => draftEscapeHtml(value);
  const teamIcon = id => manager(id) ? renderTeamAvatarHTML(manager(id)) : '<span class="team-initials" aria-hidden="true">?</span>';

  // Player photo with their NFL team's logo in the corner. Defenses already use the logo as their photo.
  function playerFace(player) {
    const defense = ["DEF", "D/ST"].includes(player?.position);
    const photo = player ? avatarUrl(player) : "";
    const logo = player && !defense ? teamLogoUrl(player.team) : "";
    return `<span class="wrapped-player${defense ? " is-defense" : ""}" aria-hidden="true"><span class="wrapped-photo"><span>${escapeHtml(initials(player?.name || "Unknown player"))}</span>${photo ? `<img src="${escapeHtml(photo)}" alt="" onerror="this.remove()">` : ""}</span>${logo ? `<img class="wrapped-logo" src="${escapeHtml(logo)}" alt="" onerror="this.remove()">` : ""}</span>`;
  }

  const playerIcon = id => playerFace(state.players[id]);

  function barRows(rows) {
    const top = Math.max(1, ...rows.map(row => row.value));
    return `<div class="wrapped-duel" aria-hidden="true">${rows.map(row => `<div class="${row.strong ? "is-strong" : ""}">${row.teamId ? teamIcon(row.teamId) : ""}<p><span>${escapeHtml(row.name)}</span><i style="width:${Math.max(2, row.value / top * 100).toFixed(1)}%"></i></p><b>${row.value.toFixed(1)}</b></div>`).join("")}</div>`;
  }

  // "who" cards lead with a face, "score" cards carry a small chart, "count" cards are a single number.
  function facts(team) {
    const list = [];
    const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
    const versus = item => `${item.wins}-${item.losses}${item.ties ? `-${item.ties}` : ""}`;
    const week = item => barRows([
      { teamId: team.id, name: "You", value: item.points, strong: item.result === "W" },
      { teamId: item.opponentId, name: teamName(item.opponentId), value: item.against, strong: item.result === "L" }
    ]);
    if (team.mvp) list.push({ group: "who", label: "Your MVP", playerId: team.mvp.playerId, value: playerName(team.mvp.playerId), detail: `${team.mvp.points.toFixed(1)} points in ${plural(team.mvp.starts, "start")}`, tone: "accent" });
    if (team.moves?.pickup) list.push({ group: "who", label: "Best pickup", playerId: team.moves.pickup.playerId, value: playerName(team.moves.pickup.playerId), detail: `Added Week ${team.moves.pickup.week}, ${team.moves.pickup.points.toFixed(1)} points as a starter`, tone: "accent" });
    if (team.nemesis) list.push({ group: "who", label: "Your nemesis", teamId: team.nemesis.id, value: teamName(team.nemesis.id), detail: `You went ${versus(team.nemesis)}`, tone: "bad" });
    if (team.victim) list.push({ group: "who", label: "Your favorite opponent", teamId: team.victim.id, value: teamName(team.victim.id), detail: `You went ${versus(team.victim)}`, tone: "good" });
    list.push({ group: "score", label: "Best week", teamId: team.bestWeek.opponentId, value: team.bestWeek.points.toFixed(1), detail: `Week ${team.bestWeek.week} against ${teamName(team.bestWeek.opponentId)}`, short: `Week ${team.bestWeek.week}`, visual: week(team.bestWeek), tone: "good" });
    list.push({ group: "score", label: "Luck", value: `${team.luck >= 0 ? "+" : ""}${team.luck.toFixed(1)} wins`, detail: `Your scores were worth ${team.expectedWins.toFixed(1)} wins`, tone: team.luck >= 0 ? "good" : "bad",
      visual: barRows([{ name: "Wins you got", value: team.wins + team.ties / 2, strong: true }, { name: "Wins you earned", value: team.expectedWins }]) });
    if (team.lineup?.efficiency) list.push({ group: "score", label: "Left on the bench", value: `${team.lineup.left.toFixed(1)} pts`, detail: `You got ${(team.lineup.efficiency * 100).toFixed(1)}% of your best. Worst: Week ${team.lineup.worstWeek.week} (${team.lineup.worstWeek.left.toFixed(1)})`, tone: "warn",
      visual: barRows([{ name: "You scored", value: team.lineup.actual, strong: true }, { name: "Your best possible", value: team.lineup.optimal }]) });
    list.push({ group: "score", label: "Worst week", teamId: team.worstWeek.opponentId, value: team.worstWeek.points.toFixed(1), detail: `Week ${team.worstWeek.week}. We won't mention it again`, visual: week(team.worstWeek), tone: "" });
    if (team.streak.length > 1) {
      const beaten = team.results.filter(item => item.week <= team.streak.endWeek && item.result === "W").slice(-team.streak.length);
      list.push({ group: "count", label: "Longest win streak", value: `${team.streak.length} games`, detail: `Through Week ${team.streak.endWeek}`, tone: "good", visual: `<div class="wrapped-beaten" aria-hidden="true">${beaten.map(item => teamIcon(item.opponentId)).join("")}</div>` });
    }
    list.push({ group: "count", label: "Weekly high scores", value: String(team.weeklyHighs), detail: team.weeklyHighs ? "Weeks you led the whole league" : "You never led the league in a week", tone: team.weeklyHighs ? "good" : "" });
    if (team.moves) list.push({ group: "count", label: "Roster moves", value: String(team.moves.adds + team.moves.trades), detail: `${plural(team.moves.adds, "add")}, ${plural(team.moves.trades, "trade")}`, tone: "" });
    return list;
  }

  function renderFacts(team) {
    const list = facts(team);
    return ["who", "score", "count"].map(group => {
      const items = list.filter(item => item.group === group);
      return items.length ? `<dl class="wrapped-facts is-${group}">${items.map(item => {
        const icon = group !== "who" ? "" : item.playerId ? playerIcon(item.playerId) : teamIcon(item.teamId);
        return `<div class="${item.tone ? `is-${item.tone}` : ""}"><dt>${escapeHtml(item.label)}</dt><dd>${icon}<strong>${escapeHtml(item.value)}</strong><span class="wrapped-detail">${escapeHtml(item.short || item.detail)}</span>${item.visual || ""}</dd></div>`;
      }).join("")}</dl>` : "";
    }).join("");
  }

  // Player awards are about the player, so they lead with the player and name the fantasy team below.
  function awardName(award) {
    return award.playerId ? playerName(award.playerId) : award.teamIds.map(teamName).join(", ");
  }
  function awardDetail(award) {
    return [award.playerId ? award.teamIds.map(teamName).join(", ") : "", award.opponentId ? `over ${teamName(award.opponentId)}` : "", award.note || ""].filter(Boolean).join(" · ");
  }

  function awardIcon(award) {
    if (award.playerId) return playerIcon(award.playerId);
    return `<span class="wrapped-winners">${award.teamIds.slice(0, 3).map(teamIcon).join("")}</span>`;
  }
  const iconUrl = (playerId, teamId) => playerId ? state.players[playerId] ? avatarUrl(state.players[playerId]) : "" : manager(teamId)?.ownerAvatar || "";

  function renderWeeks(team) {
    const top = Math.max(1, ...team.results.flatMap(item => [item.points, item.median || 0]));
    const escape = draftEscapeHtml;
    const label = { W: "win", L: "loss", T: "tie" };
    return `<ol class="wrapped-weeks" aria-label="Score by week">${team.results.map(item => {
      const text = `Week ${item.week}: ${item.points.toFixed(1)} to ${item.against.toFixed(1)} against ${teamName(item.opponentId)}, ${label[item.result]}. League median ${item.median.toFixed(1)}.`;
      return `<li class="is-${label[item.result]}" title="${escape(text)}"><span class="wrapped-bar" aria-hidden="true"><i style="height:${Math.max(2, item.points / top * 100).toFixed(1)}%"></i><b style="bottom:${Math.max(0, item.median / top * 100).toFixed(1)}%"></b></span><span aria-hidden="true">${item.week}</span><strong aria-hidden="true">${item.result}</strong>${teamIcon(item.opponentId)}<span class="sr-only">${escape(text)}</span></li>`;
    }).join("")}</ol><p class="wrapped-key" aria-hidden="true"><span class="is-win">Win</span><span class="is-loss">Loss</span><span class="is-median">League median</span></p>`;
  }

  function render() {
    const container = document.getElementById("wrappedResults");
    const status = document.getElementById("wrappedStatus");
    if (!container || !status) return;
    const league = state.activeLeague;
    const key = getLeagueRecordsKey();
    const loading = loads.has(key);
    container.setAttribute("aria-busy", String(loading));
    const buttons = document.querySelectorAll('[data-share-card="wrapped"], [data-share-card="awards"]');
    const entry = getReport();
    const report = entry?.report;
    const team = report && selectedTeam(report);
    buttons.forEach(button => { button.hidden = !team; });
    if (!team) {
      container.innerHTML = "";
      setPageNote("wrappedNotes", "");
      const errors = leagueRecordsCache.get(key)?.errors || [];
      status.textContent = !league ? "Connect a league to see your season." : loading ? "Adding up your season…" :
        league.provider === "yahoo" ? "Wrapped needs week-by-week scores. Add completedMatchups to your Yahoo JSON file, then import it again." :
        state.workspaceSnapshot ? "This saved copy has no weekly scores. Reconnect the league to build your Wrapped." :
        errors.length ? `Your season could not be loaded. ${errors[0]}` : "No finished weeks yet. Your Wrapped fills in as the season goes.";
      return;
    }
    const escape = draftEscapeHtml;
    const size = report.teams.length;
    const over = seasonOver(report);
    const record = leagueRecordsCache.get(key);
    const problems = [...(record.errors.length ? ["Some weeks could not be loaded, so totals may be low."] : []), ...(entry.extra?.errors || [])];
    status.textContent = loading ? "Adding player and roster-move awards…" : problems.join(" ");
    container.innerHTML = `
      <section class="wrapped-hero" aria-labelledby="wrappedHeadline">
        <div class="wrapped-hero-team">${teamIcon(team.id)}<span>${escape(teamName(team.id))}</span></div>
        <h3 id="wrappedHeadline">${escape(headline(team, size))}</h3>
        <dl class="wrapped-hero-stats">
          <div><dt>${over ? "Regular season" : "Record so far"}</dt><dd>${recordText(team)}</dd></div>
          <div><dt>Points scored</dt><dd>${team.pointsFor.toFixed(1)}</dd></div>
          <div><dt>Scoring rank</dt><dd>${ordinal(team.scoringRank)} <small>of ${size}</small></dd></div>
        </dl>
        ${renderWeeks(team)}
      </section>
      ${renderFacts(team)}
      <section class="wrapped-awards" aria-labelledby="wrappedAwardsTitle">
        <h3 id="wrappedAwardsTitle">League awards</h3>
        <ul>${report.awards.map(award => `<li class="${award.teamIds.includes(team.id) ? "is-mine" : ""}">${awardIcon(award)}<span class="wrapped-award-team"><span class="wrapped-award-title">${escape(award.title)}</span><strong>${escape(awardName(award))}</strong><small>${escape(awardDetail(award))}</small></span><span class="wrapped-award-value">${escape(award.value)}</span></li>`).join("")}</ul>
      </section>`;
    setPageNote("wrappedNotes", `<p class="comparison-note">Covers ${report.weeks.length} finished regular-season week${report.weeks.length === 1 ? "" : "s"}${over ? "" : " so far"}. Playoff games are not counted. Luck compares your wins with the wins your scores would earn against every other team each week. Bench points compare your lineup with the best legal lineup from everyone on your roster that week, in hindsight. ${league.provider === "sleeper" ? "Pickups count points only in weeks you started the player after adding them. The champion appears once Sleeper records the final." : "MVP, bench, pickup and champion awards need Sleeper data."}</p>`);
  }

  const initials = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("");

  function shareContext() {
    const report = getReport()?.report;
    const team = report && selectedTeam(report);
    if (!team) throw new Error("Your Wrapped has not finished loading yet.");
    return { report, team, eyebrow: `${state.activeLeague.name || "My league"} · ${state.activeLeague.season}` };
  }

  function teamSpec() {
    const { report, team, eyebrow } = shareContext();
    return {
      eyebrow: `${eyebrow} Wrapped`, title: teamName(team.id), subtitle: headline(team, report.teams.length),
      callouts: [
        { label: seasonOver(report) ? "Record" : "So far", value: recordText(team), tone: "accent" },
        { label: "Points", value: team.pointsFor.toFixed(1), tone: "accent" },
        { label: "Scoring rank", value: `${ordinal(team.scoringRank)} of ${report.teams.length}`, tone: "accent" }
      ],
      rows: facts(team).slice(0, 7).map(item => ({ plain: true, image: iconUrl(item.playerId, item.teamId || team.id), initials: initials(item.playerId ? item.value : teamName(item.teamId || team.id)), title: item.label, subtitle: item.detail, value: item.value, tone: item.tone || null }))
    };
  }

  function awardsSpec() {
    const { report, team, eyebrow } = shareContext();
    return {
      eyebrow, title: "League Awards", subtitle: seasonOver(report) ? "Regular season" : `Through Week ${Math.max(...report.weeks)}`,
      rows: report.awards.map(award => ({
        plain: true, image: iconUrl(award.playerId, award.teamIds[0]), initials: initials(award.playerId ? playerName(award.playerId) : teamName(award.teamIds[0])), title: awardName(award), subtitle: [award.title, awardDetail(award)].filter(Boolean).join(" · "), value: award.value, tone: "accent", highlight: award.teamIds.includes(team.id)
      }))
    };
  }

  window.FFOWrapped = Object.freeze({ buildReport, championFromBracket, load, render, teamSpec, awardsSpec, ui: Object.freeze({ playerFace, teamIcon, teamName, initials }) });
})();
