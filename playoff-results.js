// Real playoff brackets for live Sleeper leagues: results, scores and who is still playing.
(() => {
  const STALE_MS = 60000;
  const cache = new Map();
  const loads = new Set();
  const failures = new Map();

  const decided = game => game.w !== null && game.w !== undefined;
  const validBracket = bracket => Array.isArray(bracket) && bracket.some(game => game?.p === 1) &&
    bracket.every(game => Number.isInteger(game?.m) && Number.isInteger(game?.r) && game.r > 0);

  // Sleeper playoff_round_type: 0 = one week each, 1 = two-week final, 2 = two weeks each.
  function roundWeeks(startWeek, rounds, type) {
    let week = startWeek;
    return Array.from({ length: rounds }, (_, index) => {
      const span = type === 2 || (type === 1 && index === rounds - 1) ? 2 : 1;
      return Array.from({ length: span }, () => week++).filter(value => value <= 18);
    });
  }

  // Teams with no first-round game that appear later had a bye.
  function byeTeams(bracket) {
    const teamsIn = games => new Set(games.flatMap(game => [game.t1, game.t2]).filter(id => id !== null && id !== undefined).map(String));
    const first = teamsIn(bracket.filter(game => game.r === 1));
    return [...teamsIn(bracket.filter(game => game.r === 2))].filter(id => !first.has(id));
  }

  const ordinal = n => `${n}${["th", "st", "nd", "rd"][(n % 100 - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th"}`;

  // One label per team, from the winners bracket. Lower sort is a better finish.
  function teamStatus(bracket, id) {
    const key = String(id);
    const games = bracket.filter(game => [game.t1, game.t2].some(team => String(team) === key)).sort((a, b) => b.r - a.r || (a.p || 99) - (b.p || 99));
    if (!games.length) return { label: "Missed", state: "missed", sort: 99 };
    const last = games[0];
    if (!decided(last)) {
      if (last.p === 1) return { label: "In the final", state: "alive", sort: 1.5 };
      if (last.p) return { label: `${ordinal(last.p)} place game`, state: "placement", sort: last.p + 0.5 };
      return { label: "Still in", state: "alive", sort: 2.4 };
    }
    const won = String(last.w) === key;
    if (last.p) {
      const place = won ? last.p : last.p + 1;
      return { label: place === 1 ? "Champion" : place === 2 ? "Runner-up" : `Finished ${ordinal(place)}`, state: place === 1 ? "champion" : "done", sort: place };
    }
    return won ? { label: "Still in", state: "alive", sort: 2.4 } : { label: "Knocked out", state: "done", sort: 50 - last.r };
  }

  function regularSeasonOver(league, current) {
    if (!league) return false;
    const start = Number(league.playoffWeekStart) || 15;
    const season = Number(league.season);
    if (current && season && Number(current.season) !== season) return Number(current.season) > season;
    return Number(current?.week) >= start;
  }

  const isLive = () => state.activeLeague?.provider === "sleeper" && !state.activeLeague.isDemo && !state.workspaceSnapshot;
  const seasonOver = () => Boolean(state.managers?.length) && regularSeasonOver(state.activeLeague, state.currentNflSelection || { season: state.activeLeague?.season, week: state.currentNflWeek || state.week });
  // True when the page should show real results instead of a projected bracket.
  const applies = () => isLive() && seasonOver();
  const get = () => applies() ? cache.get(getLeagueRecordsKey()) || null : null;
  const status = id => { const data = get(); return data ? teamStatus(data.winners, id) : null; };

  async function load(league) {
    const base = `https://api.sleeper.app/v1/league/${encodeURIComponent(league.leagueId)}`;
    const [winners, losers] = await Promise.all([FFOData.fetchJson(`${base}/winners_bracket`), FFOData.fetchJson(`${base}/losers_bracket`).catch(() => null)]);
    if (!validBracket(winners)) throw new Error("Sleeper has not published this league's playoff bracket.");
    const weeks = roundWeeks(Number(league.playoffWeekStart) || 15, Math.max(...winners.map(game => game.r)), Number(league.playoffRoundType) || 0);
    const current = state.currentNflSelection;
    const lastWeek = current && Number(current.season) === Number(league.season) ? current.week : 18;
    const played = weeks.flat().filter(week => week <= lastWeek);
    const rows = await Promise.all(played.map(week => FFOData.fetchJson(`${base}/matchups/${week}`).catch(() => null)));
    const scores = new Map();
    const starters = new Map();
    rows.forEach((list, index) => (Array.isArray(list) ? list : []).forEach(row => {
      const key = `${played[index]}:${row.roster_id}`;
      if (Number.isFinite(Number(row.points)) && row.points !== null) scores.set(key, Number(row.points));
      starters.set(key, Array.isArray(row.starters) ? row.starters : []);
    }));
    return { winners, losers: validBracket(losers) ? losers : null, weeks, scores, starters, loadedAt: Date.now() };
  }

  // Loads when missing or a minute old. A failure waits the same minute, unless the person asks again.
  function ensure({ force = false } = {}) {
    if (!applies()) return;
    const key = getLeagueRecordsKey();
    const checked = Math.max(cache.get(key)?.loadedAt || 0, failures.get(key)?.at || 0);
    if (loads.has(key) || (!force && Date.now() - checked < STALE_MS)) return;
    loads.add(key);
    load({ ...state.activeLeague }).then(data => { cache.set(key, data); failures.delete(key); }, error => {
      console.error("Playoff results failed to load:", error);
      failures.set(key, { at: Date.now(), message: error.message });
    }).finally(() => {
      loads.delete(key);
      if (getLeagueRecordsKey() !== key) return;
      renderPlayoffBracketTab(); renderStandingsTab(); renderPowerTab();
    });
  }

  // Starters' projections when that week is the one loaded, otherwise the site's playoff-week estimate.
  function projection(data, manager, week) {
    const lineup = (data.starters.get(`${week}:${manager.rosterId}`) || []).filter(id => id && id !== "0");
    if (Number(state.week) === week && lineup.length) return lineup.reduce((sum, id) => sum + (Number(state.players[id]?.projectedPoints) || 0), 0);
    return calcPlayoffWeekProjection(manager.players || [], week).total;
  }

  // A starter without a projection (out, on bye, doubtful or an empty slot) makes the total too low to base odds on.
  function lineupReady(data, manager, weeks) {
    return weeks.every(week => {
      const lineup = data.starters.get(`${week}:${manager.rosterId}`) || [];
      return Number(state.week) !== week || !lineup.length || lineup.every(id => id && id !== "0" && Number(state.players[id]?.projectedPoints) > 0);
    });
  }

  // Half of the spread, squared, that computeHeadToHeadWinProb gives a week still to come.
  const LATER_WEEK_VARIANCE = 21.5 ** 2 / 2;

  // Points and projection for a round. The current week comes from the same live lineup totals as every other page.
  function sideTotals(data, manager, weeks) {
    const live = weeks.includes(Number(state.week)) && Number(state.week) === Number(state.currentNflSelection?.week) ? getSetLineupSide(manager.rosterId) : null;
    if (live && live.projected !== null) {
      const others = weeks.filter(week => week !== Number(state.week)), past = others.filter(week => week < Number(state.week)), later = others.filter(week => week > Number(state.week));
      const before = past.reduce((sum, week) => sum + (data.scores.get(`${week}:${manager.rosterId}`) || 0), 0), after = later.reduce((sum, week) => sum + projection(data, manager, week), 0);
      return { ready: true, live: true, started: live.started || past.length > 0, hasPoints: true, points: before + live.points, projected: before + live.projected + after, variance: live.variance + later.length * LATER_WEEK_VARIANCE };
    }
    const scored = weeks.map(week => data.scores.get(`${week}:${manager.rosterId}`)).filter(value => value !== undefined);
    return { ready: lineupReady(data, manager, weeks), points: scored.reduce((sum, value) => sum + value, 0), hasPoints: scored.length > 0, projected: weeks.reduce((sum, week) => sum + projection(data, manager, week), 0) };
  }

  const roundTitle = (round, rounds) => ["Championship", "Semifinals", "Quarterfinals"][rounds - round] || `Round ${round}`;
  const weekLabel = weeks => !weeks.length ? "" : weeks.length > 1 ? `Weeks ${weeks[0]}–${weeks[weeks.length - 1]}` : `Week ${weeks[0]}`;

  function bracketHtml(data, bracket, { seeds, myRosterId, toilet = false, consolation = false }) {
    const escape = draftEscapeHtml;
    const managers = new Map(state.managers.map(manager => [String(manager.rosterId), manager]));
    const rounds = Math.max(...bracket.map(game => game.r));
    const total = state.managers.length;
    const firstPlace = consolation ? total - new Set(bracket.flatMap(game => [game.t1, game.t2]).filter(id => id !== null && id !== undefined)).size + 1 : 1;
    // Toilet bowl places count up from last; consolation places continue after the playoff field.
    const placeOf = p => toilet ? total - p : firstPlace + p - 1;
    // In a toilet bowl Sleeper records the team that keeps losing as the one that advances.
    const resultLabel = (game, won) => !game.p ? (toilet ? (won ? "Advances" : "Escaped") : (won ? "Won" : "Lost"))
      : ordinal(toilet ? total - game.p + (won ? 1 : 0) : placeOf(game.p) + (won ? 0 : 1));
    const slot = (id, game, totals, other) => {
      const manager = managers.get(String(id));
      if (!manager) return `<div class="bracket-slot is-result"><span class="bracket-team"><strong>To be decided</strong></span></div>`;
      const [name] = splitTeamLabel(manager);
      const won = decided(game) && String(game.w) === String(id);
      const started = totals && other && (totals.started || other.started || totals.points > 0 || other.points > 0);
      const odds = totals?.live && other?.live ? FFOGameday.winProbability(totals, other) : totals && other && !started && totals.ready && other.ready ? computeHeadToHeadWinProb(totals.projected, other.projected, data.weeks[game.r - 1]?.length || 1) : null;
      const chance = odds === null ? "" : `<small class="${odds >= 50 ? "good" : ""}">${odds.toFixed(0)}% to win</small>`;
      const score = !totals ? "" : decided(game)
        ? `<strong>${totals.hasPoints ? totals.points.toFixed(1) : "--"}</strong><small>${resultLabel(game, won)}</small>`
        : started ? `<strong>${totals.points.toFixed(1)}</strong><small>proj ${totals.projected.toFixed(1)}</small>${chance}`
        : `<strong>${totals.projected.toFixed(1)} proj</strong>${odds === null ? (totals.ready ? "" : "<small>Starter not projected</small>") : chance}`;
      const record = `${manager.wins || 0}-${manager.losses || 0}${manager.ties ? `-${manager.ties}` : ""}`;
      return `<div class="bracket-slot is-result${won ? " winner" : ""}${decided(game) && !won ? " is-out" : ""}${manager.rosterId === myRosterId ? " mine" : ""}">
        <span class="seed-pill">${seeds.get(String(id)) || "–"}</span>${renderTeamAvatarHTML(manager)}
        <span class="bracket-team"><strong>${escape(name)}</strong><small>${record}</small></span><span class="bracket-score">${score}</span></div>`;
    };
    const card = game => {
      const weeks = data.weeks[game.r - 1] || [];
      const sides = [game.t1, game.t2].map(id => managers.get(String(id)));
      const totals = sides.map(manager => manager ? sideTotals(data, manager, weeks) : null);
      const place = game.p > 1 ? `${ordinal(placeOf(game.p))} place game` : game.p === 1 ? (toilet ? "Last place" : consolation ? "Consolation final" : "Final") : "";
      const live = !decided(game) && totals.some(side => side?.started || side?.points > 0);
      const both = sides.every(Boolean);
      return `<div class="bracket-match-card${toilet ? " is-toilet" : ""}">
        <div class="bracket-match-hdr"><span>${escape([place, decided(game) ? "Result" : live ? "In progress" : "Not started"].filter(Boolean).join(" · "))}</span>${both && !decided(game) ? `<button type="button" class="bracket-h2h" onclick="openMatchupInSimulator(${Number(sides[0].rosterId)}, ${Number(sides[1].rosterId)})">Head-to-head</button>` : ""}</div>
        ${slot(game.t1, game, totals[0], totals[1])}${slot(game.t2, game, totals[1], totals[0])}</div>`;
    };
    const byes = byeTeams(bracket).map(id => managers.get(id)).filter(Boolean);
    const byeCard = byes.length ? `<div class="bracket-match-card"><div class="bracket-match-hdr"><span>First-round bye${byes.length > 1 ? "s" : ""}</span></div>${byes.map(manager => `<div class="bracket-slot bye-slot${manager.rosterId === myRosterId ? " mine" : ""}"><span class="seed-pill">${seeds.get(String(manager.rosterId)) || "–"}</span>${renderTeamAvatarHTML(manager)}<span class="bracket-team"><strong>${escape(splitTeamLabel(manager)[0])}</strong></span><span class="bracket-bye-tag">Bye</span></div>`).join("")}</div>` : "";
    const final = bracket.find(game => game.p === 1);
    const champion = decided(final) ? managers.get(String(final.w)) : null;
    const callout = champion ? `<div class="champ-callout${toilet ? " is-toilet" : consolation ? " is-consolation" : ""}">${renderTeamAvatarHTML(champion)}<div><small>${toilet ? "Last place" : consolation ? "Consolation winner" : "Champion"}</small><strong>${escape(splitTeamLabel(champion)[0])}</strong></div></div>` : "";
    return Array.from({ length: rounds }, (_, index) => {
      const round = index + 1;
      const games = bracket.filter(game => game.r === round).sort((a, b) => (a.p || 0) - (b.p || 0) || a.m - b.m);
      const title = toilet || consolation ? (round === rounds ? (toilet ? "Toilet Bowl final" : "Consolation final") : `Round ${round}`) : roundTitle(round, rounds);
      return `<div class="bracket-col"><div class="bracket-col-hdr"><strong>${title}</strong><span>${weekLabel(data.weeks[index] || [])}</span></div>
        ${round === rounds ? callout : ""}${round === 1 ? byeCard : ""}${games.map(card).join("")}</div>`;
    }).join("");
  }

  // Fills the bracket area with real results. Returns false when the page should project a bracket instead.
  function render(grid, { seeds, myRosterId }) {
    if (!applies()) return false;
    ensure();
    const key = getLeagueRecordsKey();
    const data = cache.get(key);
    const badge = document.getElementById("bracketFormatBadge");
    const section = document.getElementById("consolationSection");
    const consolationGrid = document.getElementById("consolationGrid");
    if (!data) {
      if (badge) badge.textContent = "";
      if (section) section.hidden = true;
      grid.className = "bracket-grid";
      const failed = !loads.has(key) && failures.get(key);
      grid.innerHTML = failed
        ? `<div class="card-banner bracket-empty" role="alert">Your league's playoff results could not be loaded. <button type="button" class="btn-builder-action" data-playoff-retry>Try again</button></div>`
        : `<div class="card-banner bracket-empty" role="status">Loading your league's playoff results…</div>`;
      return true;
    }
    const rounds = Math.max(...data.winners.map(game => game.r));
    if (badge) badge.textContent = `${weekLabel(data.weeks.flat())} · Results from Sleeper · checked ${new Date(data.loadedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
    grid.className = `bracket-grid is-results cols-${Math.min(3, rounds)}`;
    grid.innerHTML = bracketHtml(data, data.winners, { seeds, myRosterId });
    const mode = getConsolationMode();
    if (section) section.hidden = !data.losers || !mode;
    if (consolationGrid) {
      const toilet = mode === "toilet";
      consolationGrid.className = `bracket-grid cols-${data.losers ? Math.min(3, Math.max(...data.losers.map(game => game.r))) : 1}`;
      consolationGrid.innerHTML = data.losers && mode ? bracketHtml(data, data.losers, { seeds, myRosterId, toilet, consolation: !toilet }) : "";
      const title = document.getElementById("consolationTitle");
      const note = document.getElementById("consolationBadge");
      if (title) title.textContent = toilet ? "Toilet Bowl" : "Consolation bracket";
      if (note) note.textContent = toilet ? "Losers advance" : "Winners advance";
    }
    return true;
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("click", event => {
      if (!event.target.closest?.("[data-playoff-retry]")) return;
      ensure({ force: true });
      renderPlayoffBracketTab();
    });
  }

  window.FFOPlayoffResults = Object.freeze({ applies, seasonOver, ensure, get, status, render, roundWeeks, byeTeams, teamStatus, regularSeasonOver });
})();
