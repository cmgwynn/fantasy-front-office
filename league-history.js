// League History: champions, manager cards, all-time records and rivalries across linked Sleeper seasons.
(() => {
  const FRESH_MS = 15 * 60000;
  const brackets = new Map();
  const loads = new Map();
  const loadedAt = new Map();
  const picks = new Map();
  const scopes = new Map();

  const decided = game => game && game.w !== null && game.w !== undefined;
  const idsIn = bracket => new Set(bracket.flatMap(game => [game.t1, game.t2]).filter(id => id !== null && id !== undefined).map(String));

  // Pure summary. brackets: leagueId -> winners bracket. settled(season) says whether its playoff field is final.
  function buildHistory(seasons, bracketOf, settled, teamStatus) {
    const ordered = [...seasons].sort((a, b) => Number(a.season) - Number(b.season));
    const report = FFORecords.summarizeHistory(ordered);
    const managers = new Map(report.careers.map(career => [career.id, { ...career, playoffs: 0, ranked: 0, titles: [], finishes: [], finals: 0, inFinal: false, best: null, weeklyHighs: 0, luck: 0, streak: { length: 0 }, high: null }]));
    const runs = new Map();
    const playoffPairs = new Map();
    const pairKey = (a, b) => JSON.stringify([a, b].sort());
    const timeline = [];
    const owners = new Map();
    let highLoss = null, streak = null, unlucky = null, lucky = null;

    for (const season of ordered) {
      const seen = new Map();
      season.teams.forEach(team => { if (team.ownerId) seen.set(team.ownerId, (seen.get(team.ownerId) || 0) + 1); });
      const owner = new Map(season.teams.filter(team => team.ownerId && seen.get(team.ownerId) === 1).map(team => [String(team.rosterId), team.ownerId]));
      const teamName = new Map(season.teams.map(team => [String(team.rosterId), team.name]));
      owner.forEach((managerId, rosterId) => owners.set(`${season.season}:${rosterId}`, managerId));
      const totals = new Map();
      for (const game of [...season.games].sort((a, b) => a.week - b.week)) {
        for (const [id, points, against, opponent] of [[game.homeId, game.homeScore, game.awayScore, game.awayId], [game.awayId, game.awayScore, game.homeScore, game.homeId]]) {
          const total = totals.get(String(id)) || { wins: 0, losses: 0, ties: 0, points: 0 };
          const result = points > against ? "wins" : points < against ? "losses" : "ties";
          total[result]++; total.points += points;
          totals.set(String(id), total);
          const managerId = owner.get(String(id));
          const manager = managers.get(managerId);
          if (!manager) continue;
          const fact = { points, season: season.season, week: game.week, managerId, opponentId: owner.get(String(opponent)) || null };
          if (!manager.high || points > manager.high.points) manager.high = fact;
          if (result === "losses" && (!highLoss || points > highLoss.points)) highLoss = { ...fact, against };
          const previous = runs.get(managerId);
          const continues = previous && result === "wins" && Number(season.season) - Number(previous.toSeason) <= 1;
          const run = result !== "wins" ? null : continues ? { ...previous, length: previous.length + 1, toSeason: season.season, toWeek: game.week }
            : { managerId, length: 1, fromSeason: season.season, fromWeek: game.week, toSeason: season.season, toWeek: game.week };
          runs.set(managerId, run);
          if (run && run.length > manager.streak.length) manager.streak = run;
          if (run && (!streak || run.length > streak.length)) streak = run;
        }
      }
      const insights = season.games.length ? FFORecords.scoringInsights(season.games) : { teams: [], awards: [] };
      insights.awards.forEach(award => award.highest.forEach(id => { const manager = managers.get(owner.get(String(id))); if (manager) manager.weeklyHighs++; }));
      insights.teams.forEach(team => {
        const managerId = owner.get(String(team.id));
        const manager = managers.get(managerId);
        if (!manager) return;
        manager.luck += team.luck;
        const fact = { managerId, season: season.season, luck: team.luck, wins: team.wins, losses: team.losses, ties: team.ties, expected: team.expectedWins };
        if (!unlucky || team.luck < unlucky.luck) unlucky = fact;
        if (!lucky || team.luck > lucky.luck) lucky = fact;
      });

      const bracket = bracketOf(season.leagueId);
      const final = bracket?.find(game => game.p === 1);
      const over = Boolean(bracket) && settled(season);
      if (over) {
        const field = idsIn(bracket);
        owner.forEach((managerId, rosterId) => {
          const manager = managers.get(managerId);
          manager.ranked++;
          const status = teamStatus(bracket, rosterId);
          manager.finishes.push({ season: String(season.season), label: status.label, state: status.state, place: Number.isInteger(status.sort) && status.sort <= 12 ? status.sort : null });
          if (!field.has(rosterId)) return;
          manager.playoffs++;
          if (final && [final.t1, final.t2].some(id => String(id) === rosterId)) { manager.finals++; if (!decided(final)) manager.inFinal = true; }
          const place = Number.isInteger(status.sort) && status.sort <= 12 ? status.sort : null;
          if (place && (!manager.best || place < manager.best)) manager.best = place;
          if (status.state === "champion") manager.titles.push(String(season.season));
        });
        bracket.filter(decided).forEach(game => {
          const winner = owner.get(String(game.w)), loser = owner.get(String(game.l));
          if (!winner || !loser) return;
          const pair = playoffPairs.get(pairKey(winner, loser)) || {};
          pair[winner] = (pair[winner] || 0) + 1;
          playoffPairs.set(pairKey(winner, loser), pair);
        });
      }
      const side = id => id === null || id === undefined ? null : { managerId: owner.get(String(id)) || null, name: teamName.get(String(id)) || `Team ${id}` };
      const leader = [...totals].sort(([, a], [, b]) => (b.wins + b.ties / 2) - (a.wins + a.ties / 2) || b.points - a.points)[0];
      timeline.push({
        season: String(season.season), champion: over && decided(final) ? side(final.w) : null, runnerUp: over && decided(final) ? side(final.l) : null,
        finalists: over && final && !decided(final) ? [side(final.t1), side(final.t2)].filter(Boolean) : [],
        leader: leader ? { ...side(leader[0]), record: `${leader[1].wins}-${leader[1].losses}${leader[1].ties ? `-${leader[1].ties}` : ""}` } : null
      });
    }

    const latest = new Set((ordered[ordered.length - 1]?.teams || []).map(team => team.ownerId).filter(Boolean));
    const list = [...managers.values()].map(manager => {
      const opponents = report.pairs.filter(pair => pair.a === manager.id || pair.b === manager.id).map(pair => ({
        id: pair.a === manager.id ? pair.b : pair.a, wins: pair.a === manager.id ? pair.winsA : pair.winsB, losses: pair.a === manager.id ? pair.winsB : pair.winsA, ties: pair.ties, games: pair.games
      }));
      const toughest = opponents.filter(item => item.games >= 2 && item.losses > item.wins).sort((a, b) => (b.losses - b.wins) - (a.losses - a.wins) || b.games - a.games)[0] || null;
      const rival = [...opponents].sort((a, b) => b.games - a.games || Math.abs(a.wins - a.losses) - Math.abs(b.wins - b.losses))[0] || null;
      return { ...manager, current: latest.has(manager.id), winRate: manager.games ? (manager.wins + manager.ties / 2) / manager.games : null, toughest, rival };
    }).sort((a, b) => b.titles.length - a.titles.length || (b.winRate ?? -1) - (a.winRate ?? -1) || b.pointsFor - a.pointsFor);
    const present = list.filter(manager => manager.current && manager.games);
    const top = (value, floor) => { const best = Math.max(...present.map(value)); return best > floor ? best : null; };
    const marks = { highs: top(m => m.weeklyHighs, 1), rate: top(m => m.winRate ?? 0, 0.5), unlucky: top(m => -m.luck, 1), lucky: top(m => m.luck, 1) };
    list.forEach(manager => { manager.tag = tagFor(manager, marks); });
    return { managers: list, timeline: timeline.reverse(), pairs: report.pairs, playoffPairs, owners, gamesCount: report.gamesCount, excludedGames: report.excludedGames,
      records: { highest: report.highest, highLoss, closest: report.closest, blowout: report.blowout, streak: streak?.length > 1 ? streak : null, unlucky: unlucky?.luck < 0 ? unlucky : null, lucky: lucky?.luck > 0 ? lucky : null } };
  }

  function tagFor(manager, marks) {
    if (manager.titles.length > 1) return "Runs this league";
    if (manager.titles.length === 1) return "Has a ring";
    if (manager.inFinal) return "One win away";
    if (manager.finals) return "Lost the big one";
    if (manager.winRate !== null && manager.winRate === marks.rate) return "Best record, no ring yet";
    if (manager.weeklyHighs === marks.highs) return "Owns the big weeks";
    if (-manager.luck === marks.unlucky) return "Robbed by the schedule";
    if (manager.luck === marks.lucky) return "The schedule's favorite";
    if (manager.ranked && manager.playoffs === manager.ranked) return "Always gets in";
    if (manager.ranked > 1 && !manager.playoffs) return "Due for a run";
    return "Building something";
  }

  function rivalry(history, seasons, a, b) {
    if (!a || !b || a === b) return null;
    const pair = history.pairs.find(item => (item.a === a && item.b === b) || (item.a === b && item.b === a));
    const meetings = seasons.flatMap(season => {
      const roster = id => season.teams.find(team => team.ownerId === id)?.rosterId;
      const first = String(roster(a)), second = String(roster(b));
      return season.games.filter(game => [game.homeId, game.awayId].map(String).sort().join() === [first, second].sort().join())
        .map(game => ({ season: String(season.season), week: game.week, a: String(game.homeId) === first ? game.homeScore : game.awayScore, b: String(game.homeId) === first ? game.awayScore : game.homeScore }));
    }).sort((x, y) => Number(y.season) - Number(x.season) || y.week - x.week);
    const flipped = pair && pair.a !== a;
    const playoff = history.playoffPairs.get(JSON.stringify([a, b].sort())) || {};
    return { games: pair?.games || 0, winsA: pair ? (flipped ? pair.winsB : pair.winsA) : 0, winsB: pair ? (flipped ? pair.winsA : pair.winsB) : 0, ties: pair?.ties || 0,
      pointsA: pair ? (flipped ? pair.pointsB : pair.pointsA) : 0, pointsB: pair ? (flipped ? pair.pointsA : pair.pointsB) : 0,
      playoffA: playoff[a] || 0, playoffB: playoff[b] || 0, meetings };
  }

  const isLive = () => state.activeLeague?.provider === "sleeper" && !state.activeLeague.isDemo && !state.workspaceSnapshot;
  const settled = season => String(season.leagueId) !== String(state.activeLeague?.leagueId) || Boolean(window.FFOPlayoffResults?.seasonOver());

  async function loadBrackets(seasons) {
    await Promise.all(seasons.map(async season => {
      const id = String(season.leagueId);
      const known = brackets.get(id);
      if (known && decided(known.find(game => game.p === 1))) return;
      try {
        const bracket = await FFOData.fetchJson(`https://api.sleeper.app/v1/league/${encodeURIComponent(id)}/winners_bracket`);
        if (Array.isArray(bracket) && bracket.length) brackets.set(id, bracket);
      } catch (error) {
        console.error(`Playoff bracket for ${season.season} failed to load:`, error);
      }
    }));
  }

  const stillOpen = key => getLeagueRecordsKey() === key && document.getElementById("tab-records")?.classList.contains("active");

  function load({ force = false } = {}) {
    render();
    const key = getLeagueRecordsKey();
    Promise.resolve(leagueRecordsLoads.get(key)).then(render);
    if (!isLive()) return Promise.resolve(loadCareerHistory()).then(render);
    if (loads.has(key)) return loads.get(key);
    if (!force && Date.now() - (loadedAt.get(key) || 0) < FRESH_MS) return Promise.resolve();
    // This season's records go first, so the two loads never compete for requests.
    const pending = Promise.resolve(leagueRecordsLoads.get(key)).then(() => new Promise(resolve => setTimeout(resolve)))
      .then(() => stillOpen(key) ? loadCareerHistory() : null).then(async () => {
      const entry = careerHistoryCache.get(key);
      if (!entry?.seasons.length) return;
      await loadBrackets(entry.seasons);
      if (!entry.errors.length && entry.seasons.every(season => brackets.has(String(season.leagueId)))) loadedAt.set(key, Date.now());
    }).catch(error => console.error("League history failed to load:", error)).finally(() => {
      loads.delete(key);
      if (getLeagueRecordsKey() === key) render();
    });
    loads.set(key, pending);
    render();
    return pending;
  }

  function currentHistory() {
    const entry = careerHistoryCache.get(getLeagueRecordsKey());
    if (!entry?.seasons.length) return null;
    return { entry, history: buildHistory(entry.seasons, id => brackets.get(String(id)) || null, settled, window.FFOPlayoffResults.teamStatus) };
  }

  const pct = value => value === null ? "--" : `${Math.round(value * 100)}%`;
  const recordOf = item => `${item.wins}-${item.losses}${item.ties ? `-${item.ties}` : ""}`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const profile = id => managerProfiles.get(String(id));
  const TROPHY = '<svg class="lh-trophy" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v2h4v3a5 5 0 0 1-4.6 5A5.5 5.5 0 0 1 13 15.8V19h4v2H7v-2h4v-3.2A5.5 5.5 0 0 1 7.6 13 5 5 0 0 1 3 8V5h4Zm0 4H5v1a3 3 0 0 0 2 2.8Zm10 3.8A3 3 0 0 0 19 8V7h-2Z"/></svg>';

  // This season alone, from the results already loaded for any provider.
  function seasonOnlyEntry() {
    const league = state.activeLeague;
    const games = leagueRecordsCache.get(getLeagueRecordsKey())?.games;
    if (!league || !games?.length || !state.managers?.length) return null;
    const owners = state.managers.map(manager => manager.ownerId ? String(manager.ownerId) : "");
    const teams = state.managers.map((manager, index) => ({ rosterId: String(manager.rosterId), name: splitTeamLabel(manager)[0],
      ownerId: owners[index] && owners.filter(owner => owner === owners[index]).length === 1 ? owners[index] : `team:${manager.rosterId}` }));
    return { seasons: [{ season: String(league.season), leagueId: String(league.leagueId), errors: [], teams, games }], errors: [] };
  }

  // What the page shows: every linked season, or just this one.
  function currentView() {
    const all = currentHistory();
    const linked = all?.history.gamesCount && all.history.timeline.length > 1;
    const seasonEntry = seasonOnlyEntry();
    const scope = linked && scopes.get(getLeagueRecordsKey()) !== "season" ? "all" : "season";
    if (scope === "all") return { ...all, scope, linked };
    if (!seasonEntry) return all?.history.gamesCount ? { ...all, scope, linked } : null;
    return { entry: seasonEntry, history: buildHistory(seasonEntry.seasons, id => brackets.get(String(id)) || window.FFOPlayoffResults?.get()?.winners || null, settled, window.FFOPlayoffResults.teamStatus), scope, linked };
  }

  // All time uses account names, because team names change every year. One season uses its team names.
  function lookups(view) {
    const byId = new Map(view.history.managers.map(manager => [manager.id, manager]));
    const live = new Map((state.managers || []).map(manager => [String(manager.ownerId || `team:${manager.rosterId}`), manager.ownerAvatar]));
    const team = id => byId.get(id)?.name || "Unknown team";
    const name = id => view.scope === "all" ? profile(id)?.name || team(id) : team(id);
    const avatar = id => renderTeamAvatarHTML({ teamName: name(id), ownerAvatar: profile(id)?.avatar || live.get(String(id)) || live.get(String(id).replace(/^team:/, "")) || "" });
    return { team, name, avatar };
  }

  function trophyCase(history, { name, avatar }) {
    const escape = draftEscapeHtml;
    const who = side => side.managerId ? name(side.managerId) : side.name;
    const face = side => side.managerId ? avatar(side.managerId) : "";
    return `<section aria-labelledby="lhTrophyTitle"><h3 id="lhTrophyTitle">Trophy case</h3><ol class="lh-case" style="--lh-columns:${history.timeline.length > 5 ? Math.ceil(history.timeline.length / 2) : history.timeline.length}">${history.timeline.map(item => item.champion
      ? `<li class="lh-title is-won">${TROPHY}<b class="lh-year">${escape(item.season)}</b>${face(item.champion)}<strong>${escape(who(item.champion))}</strong>${item.champion.name === who(item.champion) ? "" : `<small>${escape(item.champion.name)}</small>`}<small>beat ${escape(who(item.runnerUp))}</small></li>`
      : item.finalists.length === 2
        ? `<li class="lh-title is-open">${TROPHY}<b class="lh-year">${escape(item.season)}</b><div class="lh-finalists">${face(item.finalists[0])}<span>vs</span>${face(item.finalists[1])}</div><strong>${escape(item.finalists.map(who).join(" vs "))}</strong><small>Playing for the title</small></li>`
        : `<li class="lh-title is-open">${TROPHY}<b class="lh-year">${escape(item.season)}</b><strong>Up for grabs</strong></li>`).join("")}</ol></section>`;
  }

  // One line of a two-sided score, with a bar scaled to the larger number.
  const duelRow = ({ name, avatar }, id, value, top, won, label, digits = 1) => `<div class="lh-duel-row${won ? " is-won" : ""}">${id ? avatar(id) : ""}<div><span>${draftEscapeHtml(label || (id ? name(id) : "Unknown"))}</span><i style="width:${Math.max(3, value / top * 100).toFixed(1)}%"></i></div><b>${value.toFixed(digits)}</b></div>`;

  function recordCards(history, look, scope) {
    const r = history.records;
    const when = (season, week) => `${scope === "all" ? `${season} · ` : ""}Week ${week}`;
    const duel = (a, pointsA, b, pointsB) => { const top = Math.max(pointsA, pointsB, 1); const digits = Math.abs(pointsA - pointsB) < 1 ? 2 : 1; return duelRow(look, a, pointsA, top, pointsA > pointsB, "", digits) + duelRow(look, b, pointsB, top, pointsB > pointsA, "", digits); };
    const gameDuel = fact => { const flip = fact.game.awayScore > fact.game.homeScore; const home = [fact.homeId, fact.game.homeScore], away = [fact.awayId, fact.game.awayScore]; return duel(...(flip ? [...away, ...home] : [...home, ...away])); };
    const card = (label, big, unit, body, foot) => `<li class="lh-record"><span class="lh-label">${label}</span><p class="lh-big">${big}<small>${unit}</small></p>${body}<small class="lh-when">${foot}</small></li>`;
    const h = r.highest;
    const opponent = h && ownerIn(history, h.season, String(h.game.homeScore === h.points ? h.game.awayId : h.game.homeId));
    return [
      h && card("Highest score", h.points.toFixed(1), "points", duel(h.managerId, h.points, opponent, h.game.homeScore === h.points ? h.game.awayScore : h.game.homeScore), when(h.season, h.game.week)),
      r.highLoss && card("Best score that still lost", r.highLoss.points.toFixed(1), "points", duel(r.highLoss.opponentId, r.highLoss.against, r.highLoss.managerId, r.highLoss.points), when(r.highLoss.season, r.highLoss.week)),
      r.blowout && card("Biggest blowout", r.blowout.margin.toFixed(1), "point win", gameDuel(r.blowout), when(r.blowout.season, r.blowout.game.week)),
      r.closest && card("Closest game", r.closest.margin.toFixed(r.closest.margin < 1 ? 2 : 1), r.closest.margin === 1 ? "point" : "points apart", gameDuel(r.closest), when(r.closest.season, r.closest.game.week)),
      r.streak && card("Longest win streak", r.streak.length, "straight wins", `<div class="lh-solo">${look.avatar(r.streak.managerId)}<div><span>${draftEscapeHtml(look.name(r.streak.managerId))}</span><p class="lh-pips" aria-hidden="true">${"<i></i>".repeat(Math.min(20, r.streak.length))}</p></div></div>`,
        `${when(r.streak.fromSeason, r.streak.fromWeek)} to ${scope === "all" && r.streak.fromSeason !== r.streak.toSeason ? `${r.streak.toSeason} · ` : ""}Week ${r.streak.toWeek}`),
      r.unlucky && card("Unluckiest season", Math.abs(r.unlucky.luck).toFixed(1), "wins short", (() => {
        const actual = r.unlucky.wins + (r.unlucky.ties || 0) / 2, top = Math.max(r.unlucky.expected, actual, 1);
        return duelRow(look, r.unlucky.managerId, r.unlucky.expected, top, true, `${look.name(r.unlucky.managerId)} deserved`) + duelRow(look, r.unlucky.managerId, actual, top, false, "Actually won");
      })(), scope === "all" ? r.unlucky.season : "This season")
    ].filter(Boolean).join("");
  }

  function ownerIn(history, season, rosterId) {
    return history.owners.get(`${season}:${rosterId}`) || null;
  }

  function managerRows(managers, look, scope, myId) {
    const escape = draftEscapeHtml;
    return `<ol class="lh-managers">${managers.map(manager => `<li class="${manager.id === myId ? "is-mine" : ""}">
      ${look.avatar(manager.id)}
      <div class="lh-who"><strong>${escape(look.name(manager.id))}${manager.titles.map(year => `<span class="lh-cup" title="${escape(year)} champion">${TROPHY}<span class="sr-only">${escape(year)} champion</span></span>`).join("")}</strong><small>${escape([scope === "all" ? look.team(manager.id) : profile(manager.id)?.name].find(text => text && text !== look.name(manager.id)) || "")}</small>
        <p class="lh-chips">${scope === "all" ? `<span class="lh-chip is-tag">${escape(manager.tag)}</span>` : ""}${manager.finishes.slice(-6).map(finish => `<span class="lh-chip is-${finish.place && finish.place <= 3 ? "podium" : finish.state}">${scope === "all" ? `’${escape(finish.season.slice(2))} ` : ""}${escape(finish.label.replace("Finished ", ""))}</span>`).join("")}</p></div>
      <div class="lh-rate"><p><b>${pct(manager.winRate)}</b> <span>${recordOf(manager)}</span></p><div class="lh-split" role="img" aria-label="${manager.wins} wins, ${manager.losses} losses${manager.ties ? `, ${manager.ties} ties` : ""}"><i style="flex-grow:${manager.wins + manager.ties / 2}"></i><i style="flex-grow:${manager.losses + manager.ties / 2}"></i></div></div>
      <div class="lh-num"><b>${manager.games ? (manager.pointsFor / manager.games).toFixed(1) : "--"}</b><small>points a game</small></div>
      <div class="lh-num"><b>${manager.high ? manager.high.points.toFixed(1) : "--"}</b><small>best week</small></div></li>`).join("")}</ol>`;
  }

  function gridHtml(history, look, ids, pick) {
    const escape = draftEscapeHtml;
    const rows = FFORecords.buildRivalryMatrix(history.pairs, ids).filter(row => ids.includes(row.teamId));
    return `<div class="lh-grid-scroll" role="region" aria-label="Head-to-head grid" tabindex="0"><table class="lh-grid"><thead><tr><td></td>${ids.map(id => `<th scope="col" title="${escape(look.name(id))}">${look.avatar(id)}<span class="sr-only">${escape(look.name(id))}</span></th>`).join("")}</tr></thead><tbody>${rows.map(row => `<tr><th scope="row"><span class="lh-grid-name">${look.avatar(row.teamId)}<span>${escape(look.name(row.teamId))}</span></span></th>${row.cells.filter(cell => ids.includes(cell.opponentId)).map(cell => {
      if (cell.kind === "self") return '<td class="is-self"></td>';
      if (cell.kind === "unplayed") return '<td class="is-self"><span class="sr-only">Not played</span></td>';
      const chosen = pick.a === row.teamId && pick.b === cell.opponentId;
      return `<td><button type="button" class="rivalry-${cell.kind}" data-history-a="${escape(row.teamId)}" data-history-b="${escape(cell.opponentId)}" aria-pressed="${chosen}" aria-label="${escape(`${look.name(row.teamId)} against ${look.name(cell.opponentId)}: ${recordOf(cell)}`)}">${recordOf(cell)}</button></td>`;
    }).join("")}</tr>`).join("")}</tbody></table></div>`;
  }

  function rivalryHtml(view, look, { a, b }) {
    const escape = draftEscapeHtml;
    const data = rivalry(view.history, view.entry.seasons, a, b);
    if (!data?.games) return "";
    const top = Math.max(...data.meetings.flatMap(game => [game.a, game.b]), 1);
    const playoffs = data.playoffA + data.playoffB;
    return `<div class="lh-versus"><div>${look.avatar(a)}<span>${escape(look.name(a))}</span></div><p><b>${data.winsA}</b><span>${data.ties ? plural(data.ties, "tie") : "wins"}</span><b>${data.winsB}</b></p><div>${look.avatar(b)}<span>${escape(look.name(b))}</span></div></div>
      <div class="lh-split is-two" aria-hidden="true"><i style="flex-grow:${data.winsA + data.ties / 2}"></i><i style="flex-grow:${data.winsB + data.ties / 2}"></i></div>
      <ol class="lh-meetings">${data.meetings.slice(0, 8).map(game => `<li><span class="lh-side${game.a > game.b ? " is-won" : ""}"><b>${game.a.toFixed(1)}</b><i style="width:${Math.max(2, game.a / top * 100).toFixed(1)}%"></i></span><small>${view.scope === "all" ? `${game.season}<br>` : ""}Week ${game.week}</small><span class="lh-side is-right${game.b > game.a ? " is-won" : ""}"><i style="width:${Math.max(2, game.b / top * 100).toFixed(1)}%"></i><b>${game.b.toFixed(1)}</b></span></li>`).join("")}</ol>
      ${data.meetings.length > 8 ? `<p class="lh-playoff-note">Latest 8 of ${data.meetings.length} meetings</p>` : ""}${playoffs ? `<p class="lh-playoff-note">Playoff meetings: ${escape(look.name(a))} ${data.playoffA}, ${escape(look.name(b))} ${data.playoffB}</p>` : ""}`;
  }

  function choosePick(view, ids, myId) {
    const saved = picks.get(getLeagueRecordsKey());
    if (saved && ids.includes(saved.a) && ids.includes(saved.b)) return saved;
    const a = ids.includes(myId) ? myId : ids[0];
    const manager = view.history.managers.find(item => item.id === a);
    const b = [manager?.toughest?.id, manager?.rival?.id].find(id => ids.includes(id)) || ids.find(id => id !== a);
    return { a, b };
  }

  function render() {
    const root = document.getElementById("leagueHistory");
    const status = document.getElementById("leagueHistoryStatus");
    if (!root || !status) return;
    const key = getLeagueRecordsKey();
    const league = state.activeLeague;
    const loading = loads.has(key);
    root.setAttribute("aria-busy", String(loading));
    const share = document.querySelector('[data-share-card="history"]');
    const toggle = document.getElementById("leagueHistoryScope");
    const about = document.getElementById("leagueHistoryAbout");
    const view = currentView();
    if (share) share.hidden = !view || loading;
    if (toggle) toggle.hidden = !view?.linked;
    if (about) about.textContent = "";
    const retry = '<button type="button" class="btn-builder-action" data-history-retry>Try again</button>';
    const seasonErrors = leagueRecordsCache.get(key)?.errors || [];
    if (!view) {
      root.innerHTML = "";
      status.innerHTML = !league ? "Connect a league to see its history."
        : loading || leagueRecordsLoads.has(key) ? "Loading your league's history…"
        : state.workspaceSnapshot ? "This saved copy has no past results. Reconnect the league to load them."
        : league.provider === "yahoo" ? "Yahoo files need completedMatchups to show records."
        : seasonErrors.length || careerHistoryCache.get(key)?.errors.length ? `Your league's results could not be loaded. ${retry}`
        : "No finished games yet. History starts after your first completed week.";
      return;
    }
    const { entry, history, scope } = view;
    const look = lookups(view);
    const linkedEntry = careerHistoryCache.get(key);
    const missing = (isLive() && linkedEntry ? linkedEntry.seasons : []).filter(season => settled(season) && !brackets.has(String(season.leagueId))).map(season => season.season);
    const trouble = [linkedEntry?.errors.length || seasonErrors.length ? "Some results could not be loaded, so totals may be low." : "", missing.length ? `Playoff results for ${missing.join(", ")} could not be loaded, so titles may be missing.` : ""].filter(Boolean).join(" ");
    status.innerHTML = loading ? "Adding past seasons and champions…" : trouble ? `${draftEscapeHtml(trouble)} ${retry}` : "";
    document.querySelectorAll("[data-history-scope]").forEach(button => {
      const active = button.dataset.historyScope === scope;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
      if (button.dataset.historyScope === "season") button.textContent = String(league.season);
    });
    const myTeam = state.managers?.find(manager => state.userId && String(manager.ownerId) === String(state.userId));
    const myId = myTeam ? String(state.userId) : "";
    const current = history.managers.filter(manager => manager.current && manager.games);
    const former = history.managers.filter(manager => !manager.current);
    const ids = current.map(manager => manager.id);
    const pick = choosePick(view, ids, myId);
    root.innerHTML = `
      ${scope === "all" || !view.linked && history.timeline[0]?.finalists.length ? trophyCase(history, look) : ""}
      <section aria-labelledby="lhRecordsTitle"><h3 id="lhRecordsTitle">Record book</h3><ul class="lh-records">${recordCards(history, look, scope)}</ul></section>
      <section aria-labelledby="lhManagersTitle"><h3 id="lhManagersTitle">${scope === "all" ? "Managers" : "Teams"}</h3>${managerRows(current, look, scope, myId)}
        ${former.length ? `<details class="tool-disclosure"><summary>Former managers (${former.length})</summary>${managerRows(former, look, scope, myId)}</details>` : ""}</section>
      ${ids.length > 1 ? `<section aria-labelledby="lhRivalryTitle"><h3 id="lhRivalryTitle">Head to head</h3><div class="lh-h2h">${gridHtml(history, look, ids, pick)}<div id="lhRivalry" class="lh-rivalry" aria-live="polite">${rivalryHtml(view, look, pick)}</div></div></section>` : ""}`;
    if (about) about.textContent = `Covers ${scope === "all" ? `${plural(history.timeline.length, "linked Sleeper season")}, up to 10` : `the ${league.season} season`}. Records, scores and streaks use finished regular-season games. Titles and finishes come from Sleeper's playoff brackets. Managers are matched by account, so a team that changed hands mid-season counts for whoever held it last. "Deserved" wins are what those scores would earn against every other team each week.${history.excludedGames ? ` ${plural(history.excludedGames, "game")} left out because a team had no clear owner.` : ""}`;
  }

  function shareSpec() {
    const view = currentView();
    if (!view) throw new Error("Your league's history has not finished loading yet.");
    const { history, scope } = view;
    const { name } = lookups(view);
    const live = new Map((state.managers || []).map(manager => [String(manager.ownerId || `team:${manager.rosterId}`), manager.ownerAvatar]));
    const latest = scope === "all" && history.timeline.find(item => item.champion);
    return {
      eyebrow: state.activeLeague.name || "My league", title: scope === "all" ? "League History" : `${state.activeLeague.season} Records`,
      subtitle: scope === "all" ? `${plural(history.timeline.length, "season")}${latest ? ` · ${latest.season} champion: ${latest.champion.managerId ? name(latest.champion.managerId) : latest.champion.name}` : ""}` : "Finished regular-season games",
      rows: history.managers.filter(manager => manager.current && manager.games).map((manager, index) => ({
        rank: index + 1, rankTone: manager.titles.length ? "accent" : null, image: profile(manager.id)?.avatar || live.get(manager.id) || "", title: name(manager.id),
        subtitle: scope === "all" ? manager.tag : manager.finishes.at(-1)?.label || "", value: recordOf(manager), valueSub: manager.titles.length ? plural(manager.titles.length, "title") : pct(manager.winRate), highlight: manager.id === String(state.userId || "")
      }))
    };
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("click", event => {
      const target = event.target;
      if (target.closest?.("[data-history-retry]")) { loadLeagueRecords(); load({ force: true }); return; }
      const scope = target.closest?.("[data-history-scope]");
      if (scope) { scopes.set(getLeagueRecordsKey(), scope.dataset.historyScope); render(); return; }
      const cell = target.closest?.("[data-history-a]");
      const view = cell && currentView();
      if (!view) return;
      const pick = { a: cell.dataset.historyA, b: cell.dataset.historyB };
      picks.set(getLeagueRecordsKey(), pick);
      document.querySelectorAll("[data-history-a]").forEach(button => button.setAttribute("aria-pressed", String(button === cell)));
      document.getElementById("lhRivalry").innerHTML = rivalryHtml(view, lookups(view), pick);
    });
  }

  window.FFOHistory = Object.freeze({ buildHistory, rivalry, load, render, shareSpec });
})();
