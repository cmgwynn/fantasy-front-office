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

  // starters: player or null by slot. solve(overrides) returns the best lineup as { slots, filled }, where overrides can
  // hold players in (require), out (exclude) or in one slot (fixed: slot index to id). blocked says a player cannot be used this week at all.
  function plan({ starters, bench, solve, blocked = () => false, locked = () => false, kickoff = () => 0, replacedBy }) {
    const points = player => player && !blocked(player) ? Number(player.projectedPoints) || 0 : 0;
    const best = solve(), inBest = new Map(best.filled.flatMap((player, index) => player ? [[String(player.id), index]] : []));
    const starting = new Set(starters.filter(Boolean).map(player => player.id));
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
      const filled = solve({ require: [rival.id] }).filled, ids = new Set(filled.filter(Boolean).map(player => player.id));
      const player = best.filled.find(item => item && !ids.has(item.id));
      if (!ids.has(rival.id) || !player || locked(player) || handled.has(player.id)) return [];
      const gap = points(player) - points(rival);
      return gap < CLOSE_CALL ? [{ kind: "keep", player, out: rival, gain: gap, edge: Math.max(0, edge(gap, player.injuryStatus, rival.injuryStatus)) }] : [];
    }).sort((a, b) => a.gain - b.gain).filter(keep => !pushed.has(keep.player.id) && pushed.add(keep.player.id)).slice(0, MAX_KEEPS);
    return { changes, flips, gaps, checks, keeps, gain: changes.reduce((total, change) => total + change.gain, 0) };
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
    return plan({
      starters, bench: roster.filter(player => !starting.has(player.id)), blocked: cannotPlay, locked: isLocked, kickoff,
      solve: ({ require = [], exclude = [], fixed = {} } = {}) => calcOptimalLineup(ids, false, { ...base, lockedSlots: { ...base.lockedSlots, ...fixed },
        requiredPlayerIds: base.requiredPlayerIds.concat(require), excludedPlayerIds: base.excludedPlayerIds.concat(exclude) }),
      replacedBy: (inBest, index) => getOutgoingLineupPlayer(manager, inBest, index)
    });
  }

  const slotName = slot => ROSTER_SLOT_LABELS[slot] === "FLX" ? "flex" : ROSTER_SLOT_LABELS[slot] === "SF" ? "superflex" : slot;
  const kickoff = player => { const status = getPlayerGameDayStatus(player); return !status.locked && status.kickoff || 0; };
  const when = time => new Date(time).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }).replace(":00", "");

  function face(player, verb, tone, log) {
    const logo = teamLogoUrl(player.team), game = getRosterGame(player), status = player.injuryStatus && player.injuryStatus !== "Healthy" ? player.injuryStatus : "";
    return `<div class="rw-player">${renderComparisonPortrait(player)}<div><small class="is-${tone}">${verb}</small><strong><span>${esc(player.name)}</span>${logo ? `<img src="${esc(logo)}" alt="${esc(player.team)}" onerror="this.replaceWith(this.alt)">` : ""}</strong>
      <small>${Number.isFinite(player.projectedPoints) ? `<b>${player.projectedPoints.toFixed(1)}</b> proj` : esc(player.position)}${game?.bye ? " · bye" : game ? ` · ${esc(game.opponent)} ${esc(game.when)}` : ""}${status ? ` · ${esc(status)}` : ""}</small>
      ${log?.games ? `<small>Low ${log.low.toFixed(0)} · high ${log.high.toFixed(0)} · ${log.bad} bad week${log.bad === 1 ? "" : "s"} of ${log.games}</small>` : ""}</div></div>`;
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
  const gapRow = ({ slot, player }) => `<li>${player ? face(player, "Can't play", "drop") : `<div class="rw-player is-open"><div><small class="is-drop">Empty</small><strong>${esc(slotName(slot))} spot</strong></div></div>`}
      <div class="rw-player is-open"><div><small>Replacement</small><strong>Nobody</strong><small>Look at the waiver suggestions</small></div></div><div class="rw-value"><small class="lc-verdict is-must">Must do</small></div><div class="lc-why"></div></li>`;

  // Coin flips and near misses, folded into one line that already says who to keep.
  function closeCalls(calls, open) {
    const rows = [...calls.flips.map(flip => ({ ...flip, kind: "flip", player: flip.out, out: flip.player })), ...calls.keeps];
    if (!rows.length) return "";
    return `<details class="lc-close"${open ? " open" : ""}><summary><b>Too close to change:</b> keep ${rows.map(call => `${esc(call.player.name)} over ${esc(call.out.name)}`).join(", ")}</summary><ol class="rw-moves">${rows.map(pairRow).join("")}</ol></details>`;
  }

  function html(calls, { open = false } = {}) {
    const link = '<button type="button" class="link-btn" data-lineup-open="tab-opt">Lineup Optimizer</button>';
    if (calls.issue) return `<div class="rw-head"><h3>Start or sit</h3>${link}</div><p class="rw-note" role="status">${esc(calls.issue)}</p>`;
    const todo = calls.changes.length + calls.gaps.length;
    const deadline = Math.min(...calls.changes.flatMap(call => [call.player, call.out]).filter(Boolean).map(kickoff).filter(Boolean));
    const provider = todo && !state.activeLeague.isDemo ? getProviderLeagueUrl() : "";
    const headline = todo ? `<strong class="lc-todo">${todo} change${todo === 1 ? "" : "s"} to make${calls.gain ? ` · +${calls.gain.toFixed(1)} points` : ""}</strong>${Number.isFinite(deadline) ? ` before ${esc(when(deadline))}` : ""}`
      : `<strong class="lc-set">✓ Your lineup is set</strong>${calls.checks.length ? `, with ${calls.checks.length} player${calls.checks.length === 1 ? "" : "s"} to check` : ""}`;
    const rows = [...calls.gaps.map(gapRow), ...calls.changes.map(pairRow), ...calls.checks.map(checkRow)].join("");
    return `<div class="rw-head"><h3>Start or sit</h3><span>${headline}${provider ? ` · <a href="${esc(provider)}" target="_blank" rel="noopener">Set it in your league</a>` : ""}</span>${link}</div>
      ${rows ? `<ol class="rw-moves">${rows}</ol>` : ""}
      ${closeCalls(calls, open)}`;
  }

  // Marks for the roster table, so the change shows on the player's own row too.
  const marks = calls => new Map((calls?.changes || []).flatMap(call => [[call.player.id, "Start"], ...(call.out ? [[call.out.id, "Sit"]] : [])]));

  return { verdict, worthSwitching, plan, forTeam, html, marks };
});
