// Start or sit calls for My Roster. They come from the same projected-best lineup as Lineup Optimizer, so the two agree.
// Pure functions also run in Node. The page part reads the open league.
((root, factory) => {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FFOLineupCalls = Object.freeze(api);
})(typeof globalThis !== "undefined" ? globalThis : this, root => {
  const MIN_GAIN = 0.05; // Lineup Optimizer's own cutoff for an upgrade.
  const CLOSE_CALL = 3; // Under 3 points apart, the higher projection has won only a little over half the time.
  const MAX_KEEPS = 2;
  const CANNOT_PLAY = ["Out", "IR", "PUP", "Suspended"];

  // How sure to sound about a gap in projected points.
  function verdict(gain, mustDo = false) {
    if (mustDo) return { key: "must", label: "Must do" };
    if (gain < 1) return { key: "flip", label: "Coin flip" };
    if (gain < CLOSE_CALL) return { key: "close", label: "Close call" };
    return gain < 5 ? { key: "good", label: "Good call" } : { key: "clear", label: "Clear call" };
  }

  // Players listed Questionable who played scored about a point less than projected, so their edge shrinks by that much.
  const INJURY_COST = { Questionable: 1, Doubtful: 5 };
  const edge = (gain, inStatus, outStatus) => gain - (INJURY_COST[inStatus] || 0) + (INJURY_COST[outStatus] || 0);
  // Under a point of edge, the higher projection has won 52% of the time, which is no reason to change a lineup.
  const worthSwitching = (gain, inStatus, outStatus) => edge(gain, inStatus, outStatus) >= 1;

  // Where a player's score usually lands: 6 weeks in 10 between the two, 2 below, 2 above. As shares of the projection, from
  // 13,600 games projected 6+ in 2021 to Week 16 of 2026 (half PPR). A player's own season range predicted the next week worse.
  const USUAL_RANGE = {
    QB: [[13.5, 0.5, 1.38], [19, 0.53, 1.18]],
    RB: [[7.5, 0.33, 1.59], [10.5, 0.45, 1.52], [13.5, 0.52, 1.48], [17, 0.5, 1.36]],
    WR: [[7.5, 0.29, 1.57], [10.5, 0.4, 1.47], [13.5, 0.46, 1.44], [17, 0.5, 1.36]],
    TE: [[7.5, 0.34, 1.5], [10.5, 0.41, 1.43], [13.5, 0.51, 1.26]]
  };
  function usualRange(position, points) {
    const steps = USUAL_RANGE[position];
    if (!steps || !(points >= 6)) return null;
    const next = steps.findIndex(step => step[0] >= points), high = steps[next < 0 ? steps.length - 1 : next], low = steps[Math.max(0, (next < 0 ? steps.length : next) - 1)];
    const share = high[0] === low[0] ? 0 : (points - low[0]) / (high[0] - low[0]);
    const at = index => points * (low[index] + (high[index] - low[index]) * share);
    return { floor: at(1), ceiling: at(2) };
  }

  // Running backs in one lineup who share an NFL team. This never changes a call: in 457 such pairs since 2021, both projected
  // 8+, the two scores did not move against each other (correlation 0.02) and the pair scored as much as backs on two teams.
  function sharedBacks(players) {
    const teams = new Map();
    players.filter(player => player?.position === "RB" && player.team && player.team !== "FA").forEach(player => teams.set(player.team, [...(teams.get(player.team) || []), player]));
    return [...teams].filter(([, backs]) => backs.length > 1).map(([team, backs]) => ({ team, backs }));
  }

  // Starting backs whose work is less certain than the projection suggests. This never changes a call. Checked on about 3,000
  // games by backs projected 8+ since 2021: see riskText for what happened next.
  // weeks: completed weeks, oldest first, as { week, rows } of Sleeper stat rows. team: this week's team. seasonShare: snaps over the season.
  const RISK_MIN_POINTS = 8, RISK_MIN_SHARE = 0.4, RISK_DROP = 0.1;
  function backRisk({ id, team, weeks, seasonShare = null, available = () => true }) {
    const code = value => ({ JAC: "JAX", LA: "LAR", WSH: "WAS" }[value] || value), mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
    const games = weeks.map(({ rows }) => {
      const all = rows.filter(row => row.stats?.off_snp > 0 && row.stats.tm_off_snp > 0).map(row => ({ id: String(row.player_id), team: code(row.team),
        name: `${row.player?.first_name || ""} ${row.player?.last_name || ""}`.trim(), share: row.stats.off_snp / row.stats.tm_off_snp, chances: (row.stats.rush_att || 0) + (row.stats.rec_tgt || 0) }));
      return { own: all.find(row => row.id === String(id)) || null, mates: all.filter(row => row.team === code(team) && row.id !== String(id)) };
    }).filter(game => game.mates.length || game.own); // A week without either is a bye.
    const last = games.at(-1);
    if (!last) return null;
    const shares = games.filter(game => game.own).map(game => game.own.share);
    if (!last.own) {
      const missed = games.length - 1 - games.findLastIndex(game => game.own), usual = shares.length ? mean(shares.slice(-4)) : seasonShare;
      if (!(usual >= RISK_MIN_SHARE)) return null;
      const mate = last.mates.filter(row => available(row.id)).sort((a, b) => b.chances - a.chances)[0];
      return { kind: "returning", missed, atLeast: !shares.length, usual, mate: mate?.chances >= 10 ? mate : null };
    }
    const before = shares.slice(-4, -1), now = last.own.share;
    if (before.length < 2 || now >= 0.5 || mean(before) - now < RISK_DROP) return null;
    const earlier = games.slice(-4, -1), gain = row => row.share - mean(earlier.map(game => game.mates.find(mate => mate.id === row.id)?.share || 0));
    const mate = last.mates.filter(row => gain(row) >= RISK_DROP && available(row.id)).sort((a, b) => gain(b) - gain(a))[0];
    return mate ? { kind: "losing", firstBack: !games.at(-2).own, usual: mean(before), now, mate } : null;
  }
  // One wording for My Roster, Lineup Optimizer and Start or sit. In 95 first games back, scores matched the projection on average,
  // but 36% had a snap share 10+ points under usual, against 20% for other backs. Of 191 losing snaps, 54% got their share back.
  function riskText({ player, risk }) {
    const share = value => `${Math.round(value * 100)}%`, { mate } = risk;
    return risk.kind === "returning"
      ? { title: `${player.name} is back after missing ${risk.atLeast ? "at least " : ""}${risk.missed} game${risk.missed === 1 ? "" : "s"}`,
        detail: `${mate ? `${mate.name} had ${mate.chances} carries and targets last game. ` : ""}Backs like this still scored their projection on average, but 1 in 3 played clearly less than usual.` }
      : { title: risk.firstBack ? `${player.name} had a small role in the first game back` : `${player.name} is losing snaps to ${mate.name}`,
        detail: `${share(risk.now)} of snaps last game, down from ${share(risk.usual)}, while ${mate.name} had ${share(mate.share)}.${risk.firstBack ? "" : " About half of backs like this get their share back the next game."}` };
  }
  const teamName = team => typeof NFL_TEAM_NAMES === "undefined" ? team : (NFL_TEAM_NAMES[team] || team).split(" ").pop();
  // One wording for My Roster, Lineup Optimizer and GM Inbox.
  const sharedBacksText = ({ team, backs }) => ({ title: `${backs.map(back => back.name).join(" and ")} share the ${teamName(team)}' carries`,
    detail: "Starting both is fine. Their projections already split the work, and since 2021 pairs like this scored as much as backs from two teams." });

  // The best lineup without coin flips: a bench player only takes a spot with a point of edge or when the starter cannot play.
  // solve(exclude) returns the best lineup as { slots, filled }, leaving out the ids in exclude. swapsIn(best) lists { id, forced, worth }.
  function settle(solve, swapsIn) {
    const exclude = [];
    for (;;) {
      const best = solve(exclude), flips = swapsIn(best).filter(swap => !swap.forced && !swap.worth && !exclude.includes(swap.id));
      if (!flips.length) return best;
      exclude.push(...flips.map(swap => swap.id));
    }
  }

  // Backups for starters who might not play. lineup: players or null by slot, each { id, position, points, status, kickoff, locked, out }.
  // Moving a questionable starter into a flex spot can let a better bench player take over. Returns the best such swap, or null.
  function slotSwap({ slots, lineup, bench, eligible }) {
    const doubt = player => ["Questionable", "Doubtful"].includes(player?.status);
    const value = player => player ? player.points - (INJURY_COST[player.status] || 0) : 0;
    const backupFor = (layout, player) => {
      const early = item => item.locked || Boolean(player.kickoff && item.kickoff && item.kickoff < player.kickoff);
      const filled = layout.map(item => item && item !== player && early(item) ? item : null), fixed = filled.map(Boolean);
      const place = (item, seen) => slots.some((slot, index) => {
        if (fixed[index] || seen.has(index) || !eligible(item.position, slot)) return false;
        seen.add(index);
        if (filled[index] && !place(filled[index], seen)) return false;
        filled[index] = item;
        return true;
      });
      layout.filter(item => item && item !== player && !early(item)).forEach(item => place(item, new Set()));
      return [...bench].filter(item => !item.out && !early(item) && value(item) > 0).sort((a, b) => value(b) - value(a)).find(item => place(item, new Set())) || null;
    };
    const unsure = lineup.filter(player => doubt(player) && !player.locked);
    const cover = layout => unsure.reduce((total, player) => total + value(backupFor(layout, player)), 0);
    if (!unsure.length) return null;
    const now = cover(lineup);
    let best = null;
    unsure.forEach(player => lineup.forEach((other, to) => {
      const from = lineup.indexOf(player);
      if (!other || other === player || other.locked || slots[from] === slots[to] || !eligible(player.position, slots[to]) || !eligible(other.position, slots[from])) return;
      const layout = [...lineup];
      layout[from] = other;
      layout[to] = player;
      const gain = cover(layout) - now, times = [player.kickoff, other.kickoff].filter(Boolean), deadline = times.length ? Math.min(...times) : 0;
      if (gain < 1 || (best && (gain < best.gain - 0.05 || (gain < best.gain + 0.05 && deadline <= best.deadline)))) return;
      best = { player, other, playerSlot: slots[to], otherSlot: slots[from], gain, deadline, before: backupFor(lineup, player), after: backupFor(layout, player) };
    }));
    return best;
  }

  // starters: player or null by slot. solve(overrides) returns the best lineup as { slots, filled }, where overrides can
  // hold players in (require), out (exclude) or in one slot (fixed: slot index to id). blocked says a player cannot be used this week at all.
  function plan({ starters, bench, solve, blocked = () => false, locked = () => false, kickoff = () => 0, replacedBy }) {
    const points = player => player && !blocked(player) ? Number(player.projectedPoints) || 0 : 0;
    const starting = new Set(starters.filter(Boolean).map(player => player.id));
    const spots = lineup => new Map(lineup.filled.flatMap((player, index) => player ? [[String(player.id), index]] : []));
    // A bench player who only ties a starter stays on the bench, so every call below talks about the lineup as it is set.
    const ties = [];
    let best = solve(), inBest = spots(best);
    for (;;) {
      const even = best.filled.flatMap((player, index) => {
        const out = player && !starting.has(player.id) && !ties.includes(player.id) ? replacedBy(inBest, index) : null;
        return out && !blocked(out) && points(player) - points(out) < MIN_GAIN ? [player.id] : [];
      });
      if (!even.length) break;
      ties.push(...even);
      best = solve({ exclude: ties });
      inBest = spots(best);
    }
    const swaps = best.filled.flatMap((player, index) => {
      if (!player || starting.has(player.id)) return [];
      const out = replacedBy(inBest, index) || null, gain = points(player) - points(out);
      return gain < MIN_GAIN ? [] : [{ kind: "change", player, out, slot: best.slots[index], gain, edge: edge(gain, player.injuryStatus, out?.injuryStatus), mustDo: !out || blocked(out) }];
    }).sort((a, b) => b.mustDo - a.mustDo || b.gain - a.gain);
    const changes = swaps.filter(swap => swap.mustDo || worthSwitching(swap.gain, swap.player.injuryStatus, swap.out.injuryStatus));
    const flips = swaps.filter(swap => !changes.includes(swap));
    const handled = new Set(swaps.flatMap(swap => [swap.player.id, swap.out?.id]));
    // The lineup these calls lead to: the best one, with coin flips left as they are.
    const chosen = best.filled.filter(Boolean).map(player => flips.find(flip => flip.player === player)?.out || player);

    // A slot nobody on the roster can fill.
    const gaps = best.filled.flatMap((player, index) => player && (locked(player) || !blocked(player)) ? [] : [{ kind: "gap", slot: best.slots[index], player: starters[index] && blocked(starters[index]) && !locked(starters[index]) ? starters[index] : null }]);

    // Starters who might not play, and who takes over if they don't. By then earlier games have locked, so a backup
    // has to play at the same time or later, in a spot that is still open.
    const layout = changes.length ? best.filled : starters, roster = [...new Set([...starters.filter(Boolean), ...bench])];
    const checks = chosen.filter(player => !locked(player) && ["Questionable", "Doubtful"].includes(player.injuryStatus)).map(player => {
      const early = item => locked(item) || Boolean(kickoff(player) && kickoff(item) && kickoff(item) < kickoff(player));
      const fixed = Object.fromEntries(layout.flatMap((item, index) => item && item !== player && chosen.includes(item) && early(item) ? [[index, item.id]] : []));
      const filled = solve({ fixed, require: chosen.filter(item => item !== player).map(item => item.id),
        exclude: [player, ...roster.filter(item => early(item) && !chosen.includes(item))].map(item => item.id) }).filled;
      return { kind: "check", player, backup: filled.find(item => item && !chosen.includes(item) && points(item) > 0) || null };
    });

    // Bench players who nearly start. Holding one in shows who they would really push out.
    const pushed = new Set();
    const keeps = bench.filter(player => !handled.has(player.id) && !inBest.has(String(player.id)) && !locked(player) && points(player) > 0).flatMap(rival => {
      const filled = solve({ require: [rival.id], exclude: ties.filter(id => id !== rival.id) }).filled, ids = new Set(filled.filter(Boolean).map(player => player.id));
      const player = best.filled.find(item => item && !ids.has(item.id));
      if (!ids.has(rival.id) || !player || locked(player) || handled.has(player.id)) return [];
      const gap = points(player) - points(rival);
      return gap < CLOSE_CALL ? [{ kind: "keep", player, out: rival, gain: gap, edge: Math.max(0, edge(gap, player.injuryStatus, rival.injuryStatus)) }] : [];
    }).sort((a, b) => a.gain - b.gain).filter(keep => !pushed.has(keep.player.id) && pushed.add(keep.player.id)).slice(0, MAX_KEEPS);
    return { changes, flips, gaps, checks, keeps, starting: chosen, shared: sharedBacks(chosen.filter(player => !blocked(player))).filter(pair => !pair.backs.every(locked)), gain: changes.reduce((total, change) => total + change.gain, 0) };
  }

  // Page part ---------------------------------------------------------------

  const esc = value => draftEscapeHtml(String(value ?? ""));
  const isLocked = player => getPlayerGameDayStatus(player).locked;
  const cannotPlay = player => CANNOT_PLAY.includes(player.injuryStatus) || (player.byeWeek > 0 && player.byeWeek === state.week) || !Number.isFinite(player.projectedPoints);

  // The calls for one team, or the reason there are none.
  function forTeam(manager) {
    if (!manager || !state.activeLeague || Number(state.week) < Number(state.currentNflWeek)) return null;
    const issue = getScoringDecisionIssue(manager.players);
    if (issue) return { issue: "Start or sit calls are paused, because some of this league's scoring could not be applied." };
    const ids = getPlannerRosterIds(manager), base = getDecisionLineupConstraints(manager, ids);
    const slots = (state.activeLeague.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot));
    if (!slots.length) return { issue: "This league's starting spots are missing, so no lineup can be suggested." };
    const roster = ids.map(id => state.players[id]).filter(Boolean);
    const starters = slots.map((slot, index) => state.players[manager.starters?.[index]] || null);
    if (roster.length && !roster.some(player => player.projectedPoints > 0)) return { issue: "This week's projections have not loaded, so no lineup can be suggested yet." };
    const starting = new Set(starters.filter(Boolean).map(player => player.id));
    const calls = plan({
      starters, bench: roster.filter(player => !starting.has(player.id)), blocked: cannotPlay, locked: isLocked, kickoff,
      solve: ({ require = [], exclude = [], fixed = {} } = {}) => calcOptimalLineup(ids, false, { ...base, lockedSlots: { ...base.lockedSlots, ...fixed },
        requiredPlayerIds: base.requiredPlayerIds.concat(require), excludedPlayerIds: base.excludedPlayerIds.concat(exclude) }),
      replacedBy: (inBest, index) => getOutgoingLineupPlayer(manager, inBest, index)
    });
    // Slots are worth arranging once the right players are in them.
    const simple = player => player && { id: player.id, name: player.name, position: player.position, points: Number(player.projectedPoints) || 0, status: player.injuryStatus, kickoff: kickoff(player), locked: isLocked(player), out: cannotPlay(player) };
    calls.slotSwap = calls.changes.length || calls.gaps.length ? null
      : slotSwap({ slots, lineup: starters.map(simple), bench: roster.filter(player => !starting.has(player.id)).map(simple), eligible: isPosEligible });
    calls.risks = calls.starting.filter(player => !isLocked(player) && !cannotPlay(player)).map(player => ({ player, risk: riskFor(player) })).filter(item => item.risk);
    return calls;
  }

  // A running back's workload warning for this week, or null. The snap counts load on first use.
  function riskFor(player) {
    if (player.position !== "RB" || !(player.projectedPoints >= RISK_MIN_POINTS) || Number(state.week) !== Number(state.currentNflWeek)) return null;
    const weeks = getRecentBackWeeks(player);
    if (!weeks) return null;
    const season = state.rawStats[player.id] || {};
    return backRisk({ id: player.id, team: player.team, weeks, seasonShare: season.tm_off_snp > 0 ? season.off_snp / season.tm_off_snp : null,
      available: id => state.players[id]?.team === player.team && ![...CANNOT_PLAY, "Doubtful"].includes(state.players[id].injuryStatus) });
  }

  // The lineup worth setting for any team: the projected best, with coin flips left as the manager has them.
  function settledLineup(manager, ids, constraints = {}) {
    const starting = new Set((manager.starters || []).map(String));
    return settle(exclude => calcOptimalLineup(ids, false, { ...constraints, excludedPlayerIds: [...(constraints.excludedPlayerIds || []), ...exclude] }), best => {
      const inBest = new Map(best.filled.flatMap((player, index) => player ? [[String(player.id), index]] : []));
      return best.filled.flatMap((player, index) => {
        if (!player || starting.has(String(player.id))) return [];
        const out = getOutgoingLineupPlayer(manager, inBest, index);
        return [{ id: String(player.id), forced: !out || cannotPlay(out) || !ids.includes(String(out.id)) || Boolean(constraints.excludedPlayerIds?.includes(String(out.id))), worth: Boolean(out) && worthSwitching(player.projectedPoints - out.projectedPoints, player.injuryStatus, out.injuryStatus) }];
      });
    });
  }

  const slotName = slot => ROSTER_SLOT_LABELS[slot] === "FLX" ? "flex" : ROSTER_SLOT_LABELS[slot] === "SF" ? "superflex" : slot;
  const kickoff = player => { const status = getPlayerGameDayStatus(player); return !status.locked && status.kickoff || 0; };
  const when = time => new Date(time).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }).replace(":00", "");

  // The usual range of a player who has not kicked off, or null.
  const rangeFor = player => isLocked(player) || cannotPlay(player) ? null : usualRange(player.position, player.projectedPoints);
  const rangeText = player => { const range = rangeFor(player); return range ? `${range.floor.toFixed(0)} to ${range.ceiling.toFixed(0)}` : ""; };

  function face(player, verb, tone, log) {
    const logo = teamLogoUrl(player.team), game = getRosterGame(player), status = player.injuryStatus && player.injuryStatus !== "Healthy" ? player.injuryStatus : "";
    return `<div class="rw-player">${renderComparisonPortrait(player)}<div><small class="is-${tone}">${verb}</small><strong><span>${esc(player.name)}</span>${logo ? `<img src="${esc(logo)}" alt="${esc(player.team)}" onerror="this.replaceWith(this.alt)">` : ""}</strong>
      <small>${Number.isFinite(player.projectedPoints) ? `<b>${player.projectedPoints.toFixed(1)}</b> proj` : esc(player.position)}${game?.bye ? " · bye" : game ? ` · ${esc(game.opponent)} ${esc(game.when)}` : ""}${status ? ` · ${esc(status)}` : ""}</small>
      ${rangeText(player) ? `<small>Floor <b>${rangeFor(player).floor.toFixed(0)}</b> · ceiling <b>${rangeFor(player).ceiling.toFixed(0)}</b></small>` : ""}
      ${log?.games ? `<small>Season low ${log.low.toFixed(0)} · high ${log.high.toFixed(0)} · ${log.bad} bad week${log.bad === 1 ? "" : "s"} of ${log.games}</small>` : ""}</div></div>`;
  }

  // What backs each side, from the same numbers as Start or sit.
  function reasons(a, b, logs) {
    const side = (player, log) => ({ position: player.position, projection: player.projectedPoints, teamPoints: getTeamExpectedPoints(player) ?? NaN, rank: getSeasonMatchupRank(player), log: log.log && log });
    const edges = root.FFOWeeklyMatchups.edges(side(a, logs[0]), side(b, logs[1]));
    const names = { teamPoints: "team expected to score more", matchup: "easier matchup", steadier: "fewer bad weeks" };
    const list = key => Object.keys(names).filter(name => edges[name] === key).map(name => names[name]).join(", ");
    return [[a, list("a")], [b, list("b")]].filter(([, text]) => text).map(([player, text]) => `<p><b>For ${esc(player.position === "DEF" ? player.name : playerSurname(player.name))}:</b> ${text}</p>`).join("");
  }

  function pairRow(call) {
    const { player, out, gain } = call, keep = call.kind !== "change", tone = verdict(call.edge, call.mustDo);
    const logs = out && !call.mustDo ? [player, out].map(getPlayerSeasonLog) : [{}, {}];
    const why = call.mustDo ? `<p>${out ? `${esc(out.name)} ${out.byeWeek > 0 && out.byeWeek === state.week ? "is on bye" : CANNOT_PLAY.includes(out.injuryStatus) ? "can't play" : "has no projection"}.` : `Your ${esc(slotName(call.slot))} spot is empty.`}</p>` : reasons(player, out, logs);
    return `<li>${face(player, keep ? "Keep starting" : "Start", "add", logs[0])}${out ? face(out, keep ? "Over" : "Sit", keep ? "over" : "drop", logs[1]) : `<div class="rw-player is-open"><div><small>Sit</small><strong>Nobody</strong><small>Empty ${esc(slotName(call.slot))} spot</small></div></div>`}
      <div class="rw-value">${keep ? `<strong class="lc-verdict is-${tone.key}">${tone.label}</strong><small>${Math.abs(gain) < 0.05 ? "even projections" : `${Math.abs(gain).toFixed(1)} apart`}</small>` : `<strong>+${gain.toFixed(1)}</strong><small class="lc-verdict is-${tone.key}">${tone.label}</small>`}</div>
      <div class="lc-why">${why}${out ? `<button type="button" class="link-btn" data-lineup-compare="${esc(player.id)},${esc(out.id)}">Compare</button>` : ""}</div></li>`;
  }

  const checkRow = ({ player, backup }) => `<li class="lc-check"><p><b>Check ${esc(player.name)}</b> (${esc(player.injuryStatus)})${kickoff(player) ? ` before ${esc(when(kickoff(player)))}` : ""}. ${backup ? `If out, start <b>${esc(backup.name)}</b>, ${backup.projectedPoints.toFixed(1)} projected.` : "Nobody on your bench can take over, so have a pickup ready."}</p></li>`;
  const spot = slot => slotName(slot) === "flex" ? "FLEX" : slotName(slot);
  // One wording for My Roster and GM Inbox.
  function slotSwapText({ player, other, playerSlot, otherSlot, deadline, before, after }) {
    return { title: `Swap spots: ${player.name} to ${spot(playerSlot)}, ${other.name} to ${spot(otherSlot)}`,
      when: deadline ? when(deadline) : "",
      detail: `If ${player.name} is out, ${after.name} (${after.points.toFixed(1)}) can take over${before ? ` instead of ${before.name} (${before.points.toFixed(1)})` : ". Nobody can right now"}.` };
  }
  function slotRow(swap) {
    const text = slotSwapText(swap);
    return `<li class="lc-check lc-slot"><p><b>${esc(text.title)}</b>${text.when ? ` before ${esc(text.when)}` : ""}. ${esc(text.detail)} Same points either way.</p></li>`;
  }
  const sharedRow = pair => { const text = sharedBacksText(pair); return `<li class="lc-check lc-shared"><p><b>${esc(text.title)}.</b> ${esc(text.detail)}</p></li>`; };
  const riskRow = item => { const text = riskText(item); return `<li class="lc-check lc-risk"><p><b>Risk: ${esc(text.title)}.</b> ${esc(text.detail)}</p></li>`; };
  const gapRow = ({ slot, player }) => `<li>${player ? face(player, "Can't play", "drop") : `<div class="rw-player is-open"><div><small class="is-drop">Empty</small><strong>${esc(slotName(slot))} spot</strong></div></div>`}
      <div class="rw-player is-open"><div><small>Replacement</small><strong>Nobody</strong><small>Look at the waiver suggestions</small></div></div><div class="rw-value"><small class="lc-verdict is-must">Must do</small></div><div class="lc-why"></div></li>`;

  // Coin flips and near misses, folded into one line that already says who to keep.
  function closeCalls(calls, open) {
    const rows = [...calls.flips.map(flip => ({ ...flip, kind: "flip", player: flip.out, out: flip.player })), ...calls.keeps];
    if (!rows.length) return "";
    return `<details class="lc-close"${open ? " open" : ""}><summary><b>Too close to change:</b> keep ${rows.map(call => [call.player, call.out].map(player => `${esc(player.name)}${rangeText(player) ? ` (${rangeText(player)})` : ""}`).join(" over ")).join(", ")}</summary><ol class="rw-moves">${rows.map(pairRow).join("")}</ol></details>`;
  }

  function html(calls, { open = false } = {}) {
    const link = '<button type="button" class="link-btn" data-lineup-open="tab-opt">Lineup Optimizer</button>';
    if (calls.issue) return `<div class="rw-head"><h3>Start or sit</h3>${link}</div><p class="rw-note" role="status">${esc(calls.issue)}</p>`;
    const todo = calls.changes.length + calls.gaps.length;
    const deadline = Math.min(...calls.changes.flatMap(call => [call.player, call.out]).filter(Boolean).map(kickoff).filter(Boolean));
    const provider = todo && !state.activeLeague.isDemo ? getProviderLeagueUrl() : "";
    const swap = calls.slotSwap;
    const headline = !todo && swap ? `<strong class="lc-todo">Right players, 1 spot swap to make</strong>${swap.deadline ? ` before ${esc(when(swap.deadline))}` : ""}` : todo ? `<strong class="lc-todo">${todo} change${todo === 1 ? "" : "s"} to make${calls.gain ? ` · +${calls.gain.toFixed(1)} points` : ""}</strong>${Number.isFinite(deadline) ? ` before ${esc(when(deadline))}` : ""}`
      : `<strong class="lc-set">✓ Your lineup is set</strong>${calls.checks.length ? `, with ${calls.checks.length} player${calls.checks.length === 1 ? "" : "s"} to check` : ""}`;
    const rows = [...calls.gaps.map(gapRow), ...calls.changes.map(pairRow), ...(swap ? [slotRow(swap)] : []), ...calls.checks.map(checkRow), ...calls.risks.map(riskRow), ...calls.shared.map(sharedRow)].join("");
    return `<div class="rw-head"><h3>Start or sit</h3><span>${headline}${provider ? ` · <a href="${esc(provider)}" target="_blank" rel="noopener">Set it in your league</a>` : ""}</span>${link}</div>
      ${rows ? `<ol class="rw-moves">${rows}</ol>` : ""}
      ${closeCalls(calls, open)}`;
  }

  // Marks for the roster table, so the change shows on the player's own row too.
  const marks = calls => new Map((calls?.changes || []).flatMap(call => [[call.player.id, "Start"], ...(call.out ? [[call.out.id, "Sit"]] : [])]));

  return { verdict, worthSwitching, usualRange, rangeFor, sharedBacks, sharedBacksText, backRisk, riskText, riskFor, settle, slotSwap, slotSwapText, settledLineup, plan, forTeam, html, marks };
});
