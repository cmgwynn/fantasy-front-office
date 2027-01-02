// Draft report card: grades every pick in a league's draft against how the season turned out.
// gradeDraft is pure; loading and rendering read app.js globals only when the tab is opened.
(() => {
  const FRESH_MS = 10 * 60000;
  const LETTERS = [["A+", 1.25], ["A", 0.6], ["B", 0.15], ["C", -0.45], ["D", -1], ["F", -Infinity]];
  const letterFor = score => LETTERS.find(([, floor]) => score >= floor)[0];
  const spread = values => Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length) || 1;
  const best = (items, score) => items.reduce((top, item) => top === null || score(item) > score(top) ? item : top, null);

  // Points of the best player left at each position once every team has filled its starting lineup.
  // A rookie draft stocks a bench, not a lineup, so its bar sits about twice as deep.
  function replacementLevels(players, slots, teams, eligible, deep) {
    const byPosition = new Map();
    players.forEach(player => {
      if (!byPosition.has(player.position)) byPosition.set(player.position, []);
      byPosition.get(player.position).push(player.points);
    });
    byPosition.forEach(points => points.sort((a, b) => b - a));
    const used = new Map([...byPosition.keys()].map(position => [position, 0]));
    const next = position => byPosition.get(position)[used.get(position)] ?? -Infinity;
    const choices = slots.map(slot => [...byPosition.keys()].filter(position => eligible(position, slot))).filter(list => list.length).sort((a, b) => a.length - b.length);
    for (const list of choices) {
      for (let team = 0; team < teams; team++) {
        const position = list.reduce((top, item) => next(item) > next(top) ? item : top);
        used.set(position, used.get(position) + 1);
      }
    }
    return new Map([...byPosition].map(([position, points]) => {
      const depth = used.get(position) * (deep && !["K", "DEF"].includes(position) ? 2 : 1);
      return [position, Math.max(0, points[depth] ?? 0)];
    }));
  }

  // What a pick at each spot returned on average in this same draft: a straight line against the log of the pick number.
  function expectedByOrder(rows) {
    const xs = rows.map(row => Math.log(row.order));
    const meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length, meanY = rows.reduce((sum, row) => sum + row.value, 0) / rows.length;
    const variance = xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0);
    const slope = variance ? Math.min(0, rows.reduce((sum, row, index) => sum + (xs[index] - meanX) * (row.value - meanY), 0) / variance) : 0;
    return order => Math.max(0, meanY + slope * (Math.log(order) - meanX));
  }

  // picks: { pick, round, teamId, playerId, keeper, price }. players: { id, position, points, games } for everyone who scored.
  function gradeDraft({ picks, players, slots, teams, eligible = (position, slot) => position === slot, positionOf = () => "" }) {
    const known = new Map(players.map(player => [String(player.id), player]));
    const finish = new Map(), taken = new Map(), counts = new Map();
    [...players].sort((a, b) => b.points - a.points).forEach(player => {
      counts.set(player.position, (counts.get(player.position) || 0) + 1);
      finish.set(String(player.id), counts.get(player.position));
    });
    const auction = picks.some(pick => pick.price > 0);
    const short = picks.length / Math.max(1, teams) < slots.length;
    const levels = replacementLevels(players, slots, teams, eligible, short);
    const rows = [...picks].sort((a, b) => a.pick - b.pick).map(pick => {
      const id = String(pick.playerId), player = known.get(id);
      const position = player?.position || positionOf(id);
      const points = player?.points ?? 0;
      return { ...pick, teamId: String(pick.teamId), playerId: id, position, points, games: player ? player.games : 0, finish: player?.points > 0 ? finish.get(id) : null,
        value: Math.max(0, points - (levels.get(position) || 0)), letter: null };
    });
    const graded = rows.filter(row => !row.keeper);
    // In an auction the price is the cost, so the priciest player counts as the first pick.
    (auction ? [...graded].sort((a, b) => (b.price || 0) - (a.price || 0) || a.pick - b.pick) : graded).forEach((row, index) => {
      row.order = auction ? index + 1 : row.pick;
      taken.set(row.position, (taken.get(row.position) || 0) + 1);
      row.draftedAs = taken.get(row.position);
    });
    if (graded.length < 2 || !graded.some(row => row.value > 0)) return null;
    const expected = expectedByOrder(graded);
    graded.forEach(row => { row.expected = expected(row.order); row.surplus = row.value - row.expected; });
    const pickSpread = spread(graded.map(row => row.surplus));
    graded.forEach(row => { row.letter = letterFor(row.surplus / pickSpread); });

    const byTeam = new Map();
    graded.forEach(row => {
      if (!byTeam.has(row.teamId)) byTeam.set(row.teamId, { id: row.teamId, total: 0, picks: 0 });
      const team = byTeam.get(row.teamId);
      team.total += row.surplus;
      team.picks++;
    });
    const list = [...byTeam.values()];
    const mean = list.reduce((sum, team) => sum + team.total, 0) / list.length;
    const teamSpread = spread(list.map(team => team.total - mean));
    list.sort((a, b) => b.total - a.total).forEach((team, index) => {
      const own = graded.filter(row => row.teamId === team.id);
      team.rank = index + 1;
      team.letter = letterFor((team.total - mean) / teamSpread);
      team.best = best(own, row => row.surplus);
      team.worst = own.length > 1 ? best(own, row => -row.surplus) : null;
    });
    const order = [...graded].sort((a, b) => b.surplus - a.surplus);
    return { picks: rows, teams: list, fullSeason: Math.max(...rows.map(row => row.games || 0)), auction, short, steals: order.slice(0, 8).filter(row => row.surplus > 0), busts: order.slice(-8).reverse().filter(row => row.surplus < 0) };
  }

  // ---- Providers ----
  // Sleeper leaves out counters that are zero, so in finished stats a missing counter is a zero.
  function scoreSeason(stats, rules, position) {
    const options = { provider: "sleeper", position };
    const first = FFOScoring.scoreStatLine(stats, rules, options);
    if (first.points !== null) return first.points;
    const filled = { ...stats };
    first.missing.forEach(key => { filled[key] ??= 0; });
    const supported = Object.fromEntries(Object.entries(rules).filter(([key]) => !first.unsupported.includes(key)));
    return FFOScoring.scoreStatLine(filled, supported, options).points ?? 0;
  }

  async function loadSleeper(league) {
    const drafts = await FFOData.fetchJson(`https://api.sleeper.app/v1/league/${encodeURIComponent(league.leagueId)}/drafts`);
    const size = draft => (Number(draft.settings?.rounds) || 0) * (Number(draft.settings?.teams) || 0);
    const draft = best((Array.isArray(drafts) ? drafts : []).filter(item => item.status === "complete"), size);
    if (!draft) return { reason: "This league has no finished draft yet. Grades show up once it does." };
    const [rows, stats] = await Promise.all([
      FFOData.fetchJson(`https://api.sleeper.app/v1/draft/${encodeURIComponent(draft.draft_id)}/picks`),
      FFOData.fetchJson(`https://api.sleeper.app/v1/stats/nfl/regular/${encodeURIComponent(league.season)}`)
    ]);
    if (!Array.isArray(rows) || !stats || typeof stats !== "object") throw new Error("Sleeper returned an incomplete draft.");
    const info = new Map(rows.map(row => [String(row.player_id), { id: String(row.player_id), name: `${row.metadata?.first_name || ""} ${row.metadata?.last_name || ""}`.trim(), position: row.metadata?.position || "", team: row.metadata?.team || "" }]));
    const describe = id => state.players[id] || info.get(String(id));
    const auction = draft.type === "auction";
    const players = Object.entries(stats).map(([id, entry]) => {
      const line = entry?.stats || entry || {}, position = describe(id)?.position;
      return position && Number(line.gp) > 0 ? { id, position, points: scoreSeason(line, league.scoringSettings || {}, position), games: Number(line.gp) } : null;
    }).filter(Boolean);
    return {
      describe, players, rounds: Number(draft.settings?.rounds) || 0,
      picks: rows.filter(row => row.player_id).map(row => ({ pick: Number(row.pick_no), round: Number(row.round), teamId: row.roster_id ?? draft.slot_to_roster_id?.[row.draft_slot], playerId: row.player_id, keeper: row.is_keeper === true, price: auction ? Number(row.metadata?.amount) || 0 : 0 }))
        .filter(row => row.teamId !== undefined && row.teamId !== null)
    };
  }

  // ESPN already totals the season in the league's own scoring.
  async function loadEspn(league) {
    const base = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${encodeURIComponent(league.season)}/segments/0/leagues/${encodeURIComponent(league.leagueId)}`;
    const split = `00${league.season}`;
    const fetchPlayers = async filter => {
      const data = await FFOData.fetchJson(`${base}?view=kona_player_info`, { credentials: "include", headers: { "X-Fantasy-Filter": JSON.stringify({ players: { ...filter, filterStatsForTopScoringPeriodIds: { value: 1, additionalValue: [split] } } }) } });
      if (!Array.isArray(data?.players)) throw new Error("ESPN returned no player totals.");
      return data.players;
    };
    const detail = league.espnData?.draftDetail?.picks ? league.espnData : await FFOData.fetchJson(`${base}?view=mDraftDetail`, { credentials: "include" });
    const rows = detail?.draftDetail?.picks || [];
    if (!rows.length || detail.draftDetail.drafted === false) return { reason: "This league has no finished draft yet. Grades show up once it does." };
    const loaded = await fetchPlayers({ limit: 400, sortAppliedStatTotal: { sortAsc: false, sortPriority: 1, value: split } });
    const have = new Set(loaded.map(item => String(item.id)));
    // ESPN gives defenses negative ids and refuses them in this filter.
    const missing = [...new Set(rows.map(row => Number(row.playerId)).filter(id => id > 0 && !have.has(String(id))))];
    if (missing.length) loaded.push(...await fetchPlayers({ filterIds: { value: missing } }));
    const info = new Map();
    const players = loaded.map(item => {
      const player = item.player || {}, position = ESPN_POSITION_CODES[player.defaultPositionId] || "";
      const season = (player.stats || []).find(row => String(row.id) === split);
      const points = Number(season?.appliedTotal) || 0, average = Number(season?.appliedAverage) || 0;
      const team = ESPN_TEAM_CODES[player.proTeamId] || "FA";
      info.set(String(item.id), { id: position === "DEF" ? team : String(item.id), espnId: position === "DEF" ? "" : String(item.id), name: player.fullName || "Unknown player", position, team });
      return position ? { id: String(item.id), position, points, games: average ? Math.round(points / average) : null } : null;
    }).filter(Boolean);
    const auction = rows.some(row => Number(row.bidAmount) > 0);
    return {
      describe: id => info.get(String(id)), players, rounds: Math.max(...rows.map(row => Number(row.roundId) || 0)),
      picks: rows.filter(row => row.playerId && Number(row.playerId) !== -1).map(row => ({ pick: Number(row.overallPickNumber), round: Number(row.roundId), teamId: row.teamId, playerId: row.playerId, keeper: Boolean(row.keeper), price: auction ? Number(row.bidAmount) || 0 : 0 }))
    };
  }

  // ---- App integration ----
  const reports = new Map();
  const loads = new Map();

  function load() {
    const league = state.activeLeague, key = getLeagueRecordsKey();
    const entry = reports.get(key);
    if (!league || state.workspaceSnapshot || !["sleeper", "espn"].includes(league.provider) || (entry && !entry.error && Date.now() - entry.at < FRESH_MS)) { render(); return Promise.resolve(); }
    if (loads.has(key)) return loads.get(key);
    const pending = (league.provider === "espn" ? loadEspn(league) : loadSleeper(league)).then(data => {
      const report = data.reason ? null : gradeDraft({
        picks: data.picks, players: data.players, teams: state.managers.length || Number(league.totalTeams) || 12,
        slots: (league.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot)), eligible: isPosEligible, positionOf: id => data.describe(id)?.position || ""
      });
      reports.set(key, { at: Date.now(), report, describe: data.describe, rounds: data.rounds, reason: data.reason || (report ? "" : "No points yet this season. Grades fill in once games are played.") });
    }).catch(error => {
      console.error("Draft report card failed:", error);
      if (!entry?.report) reports.set(key, { at: Date.now(), error: true });
    }).finally(() => {
      loads.delete(key);
      if (getLeagueRecordsKey() === key) render();
    });
    loads.set(key, pending);
    render();
    return pending;
  }

  const escape = value => draftEscapeHtml(value);
  const ui = () => FFOWrapped.ui;
  const player = (entry, row) => entry.describe(row.playerId) || { id: row.playerId, name: "Unknown player", position: row.position, team: "" };
  const tone = letter => ({ "A+": "a", A: "a", B: "b", C: "c", D: "d", F: "f" })[letter] || "none";
  const badge = (letter, size = "") => `<span class="dr-grade is-${tone(letter)}${size}"><span class="sr-only">Grade </span>${letter || "–"}</span>`;
  const spot = (report, row) => report.auction ? `$${row.price}` : `Round ${row.round}, pick ${row.pick}`;
  // Games are worth the room only when a player missed a good part of the season.
  const pointsText = (report, row) => `${row.points.toFixed(row.points < 100 ? 1 : 0)} pts${row.games && row.games < report.fullSeason * 0.8 ? ` in ${row.games} game${row.games === 1 ? "" : "s"}` : ""}`;
  // In a rookie draft the order at a position says little, so only the finish is shown.
  const finishText = (report, row) => {
    const place = row.finish ? `${row.position}${row.finish}` : "";
    if (row.keeper) return place ? `Kept, finished ${place}` : "Kept";
    if (report.short) return place ? `Finished ${place}` : "No points";
    return `Drafted ${row.position}${row.draftedAs}, ${place ? `finished ${place}` : "never scored"}`;
  };
  const selectedId = () => String(state.managers[Number(document.getElementById("teamSelect")?.value || "0")]?.rosterId);

  function headline(team, size) {
    if (team.rank === 1) return "Best draft in the league.";
    if (team.rank === size) return "We don't talk about this draft.";
    return { "A+": "This draft was a heist.", A: "A draft worth bragging about.", B: "A good day's work.", C: "Right in the middle.", D: "The waiver wire had to help.", F: "Burn the cheat sheet." }[team.letter];
  }

  const pickRow = (entry, row, { owner = false } = {}) => {
    const person = player(entry, row);
    return `<li>${ui().playerFace(person)}<span class="dr-pick"><strong>${escape(person.name)}</strong><small>${escape(spot(entry.report, row))} · ${escape(pointsText(entry.report, row))}</small><small>${escape(owner ? ui().teamName(row.teamId) : finishText(entry.report, row))}</small></span>${badge(row.letter)}</li>`;
  };

  function renderBoard(entry, mine) {
    const { report } = entry;
    const columns = report.teams.map(team => ({ team, picks: report.picks.filter(row => row.teamId === team.id) }));
    const depth = Math.max(...columns.map(column => column.picks.length));
    return `<div class="dr-board" tabindex="0" role="region" aria-label="Every pick, by team"><table><thead><tr>${columns.map(({ team }) => `<th scope="col" class="${team.id === mine ? "is-mine" : ""}">${ui().teamIcon(team.id)}<span>${escape(ui().teamName(team.id))}</span></th>`).join("")}</tr></thead><tbody>${Array.from({ length: depth }, (_, index) => `<tr>${columns.map(({ picks }) => {
      const row = picks[index];
      if (!row) return "<td></td>";
      const person = player(entry, row);
      return `<td class="is-${tone(row.letter)}" title="${escape(`${person.name}: ${spot(report, row)}, ${pointsText(report, row)}. ${finishText(report, row)}.`)}"><strong>${escape(person.position === "DEF" ? `${person.team} DEF` : playerSurname(person.name))}</strong><small>${escape(report.auction ? `$${row.price}` : String(row.pick))} · ${escape(row.position)}</small><b>${row.letter || "Kept"}</b></td>`;
    }).join("")}</tr>`).join("")}</tbody></table></div>`;
  }

  function render() {
    const container = document.getElementById("draftReport"), status = document.getElementById("draftReportStatus");
    if (!container || !status) return;
    const league = state.activeLeague, key = getLeagueRecordsKey(), entry = reports.get(key), loading = loads.has(key);
    const report = entry?.report, mine = selectedId();
    const team = report?.teams.find(item => item.id === mine);
    container.setAttribute("aria-busy", String(loading));
    document.querySelectorAll('[data-share-card="draft"], [data-share-card="draftLeague"]').forEach(button => { button.hidden = !report || (button.dataset.shareCard === "draft" && !team); });
    if (!report) {
      container.innerHTML = "";
      setPageNote("draftReportNotes", "");
      status.textContent = !league ? "Connect a league to grade its draft." : loading ? "Grading every pick…" :
        league.provider === "yahoo" ? "Draft grades need a Sleeper or ESPN league. Yahoo files do not include the draft." :
        state.workspaceSnapshot ? "This saved copy has no draft. Reconnect the league to grade it." :
        entry?.error ? "The draft could not be loaded. Open this page again to retry." : entry?.reason || "";
      return;
    }
    status.textContent = "";
    const size = report.teams.length, kept = report.picks.some(row => row.keeper);
    const card = (label, row) => row ? `<div><dt>${label}</dt><dd>${ui().playerFace(player(entry, row))}<strong>${escape(player(entry, row).name)}</strong><small>${escape(spot(report, row))}</small><small>${escape(finishText(report, row))}</small></dd></div>` : "";
    container.innerHTML = `${team ? `
      <section class="dr-hero" aria-labelledby="draftReportHeadline">
        ${badge(team.letter, " is-big")}
        <div class="dr-hero-text">
          <div class="wrapped-hero-team">${ui().teamIcon(team.id)}<span>${escape(ui().teamName(team.id))}</span></div>
          <h3 id="draftReportHeadline">${escape(headline(team, size))}</h3>
          <p>Ranked ${ordinalSuffix(team.rank)} of ${size} drafts</p>
        </div>
        <dl class="dr-hero-picks">${card("Best pick", team.best)}${card("Worst pick", team.worst)}</dl>
      </section>
      <section aria-labelledby="draftReportPicks"><h3 id="draftReportPicks">Every pick ${escape(ui().teamName(team.id))} made</h3>
        <ol class="dr-picks">${report.picks.filter(row => row.teamId === team.id).map(row => pickRow(entry, row)).join("")}</ol>
      </section>` : '<p class="comparison-note">This team made no picks in this draft. Here is how everyone else did.</p>'}
      <div class="dr-columns">
        <section aria-labelledby="draftReportLeague"><h3 id="draftReportLeague">League grades</h3>
          <ol class="dr-teams">${report.teams.map(item => `<li><button type="button" data-draft-team="${escape(item.id)}" class="${item.id === mine ? "is-mine" : ""}" aria-pressed="${item.id === mine}"><b>${item.rank}</b>${ui().teamIcon(item.id)}<span><strong>${escape(ui().teamName(item.id))}</strong><small>Best pick: ${escape(player(entry, item.best).name)}</small></span>${badge(item.letter)}</button></li>`).join("")}</ol>
        </section>
        <section aria-labelledby="draftReportSteals"><h3 id="draftReportSteals">Steals of the draft</h3><ol class="dr-picks is-single">${report.steals.map(row => pickRow(entry, row, { owner: true })).join("")}</ol></section>
        <section aria-labelledby="draftReportBusts"><h3 id="draftReportBusts">Biggest busts</h3><ol class="dr-picks is-single">${report.busts.map(row => pickRow(entry, row, { owner: true })).join("")}</ol></section>
      </div>
      <details class="phone-fold" data-phone-fold="draft-board"${phoneFoldOpen("draft-board") ? " open" : ""}><summary>Full draft board</summary>
        <section aria-labelledby="draftReportBoard"><h3 id="draftReportBoard">Full draft board</h3>${renderBoard(entry, mine)}</section>
      </details>`;
    setPageNote("draftReportNotes", `<p class="comparison-note"><strong>How picks are graded.</strong> Each player's NFL season points, in your league's scoring, are compared with the best player at that position left over once every team has filled its starting lineup. Anything above that is what the pick was worth. The grade compares that with what ${report.auction ? "players at that price" : "picks around the same spot"} returned on average in this same draft, so an early pick has more to live up to. A C is about what the ${report.auction ? "price" : "spot"} usually gives, and a late pick that came to nothing cost little.</p>
      <p class="comparison-note"><strong>Team grades</strong> add up all of a team's picks and compare the teams with each other. Points count for the team that drafted the player, even after a trade or drop, and even while on the bench. Grades can move until the NFL season ends.${report.short ? " This was a short draft, such as a rookie draft, so it is graded on this season only. Young players can still pay off later." : ""}${kept ? " Kept players are not graded." : ""}</p>`);
  }

  document.addEventListener?.("click", event => {
    const button = event.target.closest?.("[data-draft-team]");
    if (!button) return;
    const select = document.getElementById("teamSelect");
    const index = state.managers.findIndex(manager => String(manager.rosterId) === button.dataset.draftTeam);
    if (!select || index < 0) return;
    select.value = String(index);
    select.dispatchEvent(new Event("change", { bubbles: true }));
    const top = document.getElementById("draftReportHeadline");
    top?.scrollIntoView({ block: "center" });
  });

  // ---- Share pictures ----
  const letterTone = letter => ({ a: "good", b: "accent", d: "warn", f: "bad" })[tone(letter)] || null;
  function shareContext() {
    const entry = reports.get(getLeagueRecordsKey()), report = entry?.report;
    if (!report) throw new Error("The draft has not been graded yet.");
    return { entry, report, eyebrow: `${state.activeLeague.name || "My league"} · ${state.activeLeague.season} draft` };
  }
  const image = person => person ? avatarUrl(person) : "";

  function teamSpec() {
    const { entry, report, eyebrow } = shareContext();
    const team = report.teams.find(item => item.id === selectedId());
    if (!team) throw new Error("This team made no picks in this draft.");
    return {
      eyebrow, title: ui().teamName(team.id), subtitle: headline(team, report.teams.length),
      callouts: [
        { label: "Draft grade", value: team.letter, tone: letterTone(team.letter) || "text" },
        { label: "Draft rank", value: `${ordinalSuffix(team.rank)} of ${report.teams.length}`, tone: "accent" },
        { label: "Best pick", value: playerSurname(player(entry, team.best).name), tone: "good" }
      ],
      rows: report.picks.filter(row => row.teamId === team.id).map(row => {
        const person = player(entry, row);
        return { plain: true, image: image(person), initials: ui().initials(person.name), title: person.name, subtitle: `${spot(report, row)} · ${finishText(report, row)}`, value: row.letter || "Kept", tone: letterTone(row.letter) };
      })
    };
  }

  function leagueSpec() {
    const { entry, report, eyebrow } = shareContext();
    const callout = (label, row, toneName) => row ? [{ label, value: player(entry, row).name, sub: `${spot(report, row)} · ${ui().teamName(row.teamId)}`, tone: toneName }] : [];
    return {
      eyebrow, title: "Draft Report Card", subtitle: "Every pick, graded by how the season turned out",
      callouts: [...callout("Steal of the draft", report.steals[0], "good"), ...callout("Biggest bust", report.busts[0], "bad")],
      rows: report.teams.map(team => ({
        rank: team.rank, image: state.managers.find(manager => String(manager.rosterId) === team.id)?.ownerAvatar || "", title: ui().teamName(team.id),
        subtitle: `Best: ${player(entry, team.best).name}${team.worst ? ` · Worst: ${player(entry, team.worst).name}` : ""}`, value: team.letter, tone: letterTone(team.letter), highlight: team.id === selectedId()
      }))
    };
  }

  window.FFODraftReport = Object.freeze({ gradeDraft, scoreSeason, load, render, teamSpec, leagueSpec });
})();
