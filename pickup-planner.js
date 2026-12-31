// Pickup planner: the add/drop moves that raise this week's best legal lineup the most, league by league.
// Pure planning functions also run in Node. The page part reads Gameday's saved Sleeper leagues.
((root, factory) => {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FFOPickups = Object.freeze(api);
})(typeof globalThis !== "undefined" ? globalThis : this, root => {
  const POSITIONS = new Set(["QB", "RB", "WR", "TE", "K", "DEF"]);
  const OUT = new Set(["Out", "IR", "PUP", "Suspended", "Sus", "NA", "COV", "DNR"]);
  const MIN_GAIN = 0.5;
  const MAX_MOVES = 4;
  const POOL_PER_POSITION = 20;
  const FLEX = { FLEX: ["RB", "WR", "TE"], WRRB_FLEX: ["RB", "WR"], REC_FLEX: ["WR", "TE"], SUPER_FLEX: ["QB", "RB", "WR", "TE"] };
  const eligible = (position, slot) => position === slot || Boolean(FLEX[slot]?.includes(position));
  const isOut = player => OUT.has(player.injury);
  const playable = player => !player.locked && !isOut(player) && player.proj > 0;

  // Points belong to players, not slots, so adding players best-first whenever they still fit is optimal.
  function bestLineup(slots, players, lockedSlots = {}) {
    const filled = slots.map(() => null);
    let total = 0;
    const fixed = new Set();
    Object.entries(lockedSlots).forEach(([index, player]) => { filled[index] = player; fixed.add(Number(index)); total += Number(player?.proj) || 0; });
    const place = (player, seen) => {
      for (let index = 0; index < slots.length; index++) {
        if (fixed.has(index) || seen.has(index) || !eligible(player.position, slots[index])) continue;
        seen.add(index);
        if (!filled[index] || place(filled[index], seen)) { filled[index] = player; return true; }
      }
      return false;
    };
    players.filter(playable).sort((a, b) => b.proj - a.proj).forEach(player => { if (place(player, new Set())) total += player.proj; });
    return { filled, total };
  }

  // team: { roster, starters (ids by slot), reserve (ids), taxi (ids) }
  function lockedStarters(team) {
    const byId = new Map(team.roster.map(player => [player.id, player]));
    return Object.fromEntries((team.starters || []).flatMap((id, index) => byId.get(id)?.locked ? [[index, byId.get(id)]] : []));
  }

  function unavailableReason(team, pool) {
    const expected = team.roster.filter(player => !isOut(player) && !player.bye);
    if (!team.roster.length) return "This roster is empty.";
    if (!pool.some(player => player.proj > 0)) return "This week's projections have not loaded, so no pickup can be ranked yet.";
    if (expected.filter(player => player.proj > 0).length < expected.length / 2) return "Most of your players have no projection right now, so pickup advice would be wrong. Refresh and try again.";
    return "";
  }

  function plan({ slots, team, opponent = null, pool, rosterLimit = Infinity, minGain = MIN_GAIN, maxMoves = MAX_MOVES }) {
    const issue = unavailableReason(team, pool);
    if (issue) return { issue, moves: [] };
    const locked = lockedStarters(team);
    const inactive = new Set([...(team.reserve || []), ...(team.taxi || [])]);
    const active = list => list.filter(player => !inactive.has(player.id));
    const lineup = list => bestLineup(slots, active(list), locked);
    const counts = {};
    const free = pool.filter(player => playable(player) && player.injury !== "Doubtful").sort((a, b) => b.proj - a.proj)
      .filter(player => (counts[player.position] = (counts[player.position] || 0) + 1) <= POOL_PER_POSITION);
    const start = lineup(team.roster);
    const current = (team.starters || []).reduce((sum, id) => {
      const player = team.roster.find(item => item.id === id);
      return sum + (player && (player.locked || !isOut(player)) ? Number(player.proj) || 0 : 0);
    }, 0);

    const options = (roster, before, candidates) => {
      const shaky = before.filled.filter(player => player && !player.locked && ["Questionable", "Doubtful"].includes(player.injury));
      const covers = drop => Number(Boolean(drop) && shaky.some(player => player.id !== drop.id && player.team === drop.team && player.position === drop.position));
      const open = active(roster).length < rosterLimit;
      const drops = open ? [null] : active(roster).filter(player => !player.locked && !player.unknown && !player.added);
      return candidates.map(add => {
        const tries = drops.map(drop => ({ add, drop, after: lineup(roster.filter(player => player !== drop).concat(add)) }));
        const top = Math.max(...tries.map(item => item.after.total));
        // Among drops that cost nothing this week, keep a doubtful starter's teammate, then let go of the least valuable player.
        const pick = tries.filter(item => item.after.total > top - 0.05)
          .sort((a, b) => covers(a.drop) - covers(b.drop) || (a.drop?.value ?? 0) - (b.drop?.value ?? 0) || (a.drop?.proj ?? 0) - (b.drop?.proj ?? 0))[0];
        return pick ? { ...pick, gain: pick.after.total - before.total } : null;
      }).filter(item => item && item.gain >= minGain).sort((a, b) => b.gain - a.gain);
    };

    const moves = [];
    // What each free agent would add as the only move. Downfield and Backfield Cards show these.
    let singles = null;
    let roster = team.roster, before = start, candidates = free;
    while (moves.length < maxMoves) {
      const ranked = options(roster, before, candidates);
      singles ||= ranked.map(({ add, drop, gain }) => ({ add, drop, gain }));
      const best = ranked[0];
      if (!best) break;
      const starters = new Set(best.after.filled.filter(Boolean).map(player => player.id));
      const benched = before.filled.find(player => player && !starters.has(player.id)) || null;
      const slot = slots[best.after.filled.findIndex(player => player?.id === best.add.id)];
      const backups = ranked.slice(1).filter(item => item.add.position === best.add.position).slice(0, 2);
      moves.push({ add: best.add, drop: best.drop, gain: best.gain, slot, replaces: benched, backups: backups.map(item => ({ add: item.add, gain: item.gain })) });
      const added = { ...best.add, added: true };
      roster = roster.filter(player => player !== best.drop).concat(added);
      candidates = candidates.filter(player => player.id !== best.add.id);
      before = lineup(roster);
    }

    // The free agent who would help the opponent most, worth taking only if a spot is spare.
    let opponentPlan = null;
    if (opponent?.roster?.length) {
      const oppLocked = lockedStarters(opponent);
      // An opponent can activate a reserve player who has not been ruled out.
      const oppTaxi = new Set(opponent.taxi || []);
      const oppActive = opponent.roster.filter(player => !oppTaxi.has(player.id));
      const base = bestLineup(slots, oppActive, oppLocked);
      const taken = new Set(moves.map(move => move.add.id));
      const helps = free.filter(player => !taken.has(player.id))
        .map(add => ({ add, gain: bestLineup(slots, oppActive.concat(add), oppLocked).total - base.total }))
        .sort((a, b) => b.gain - a.gain);
      // Blocking one player is only worth what the next-best free agent could not replace.
      const threat = helps[0] && { add: helps[0].add, gain: helps[0].gain - (helps[1]?.gain || 0) };
      opponentPlan = { total: base.total, threat: threat && threat.gain >= 1 ? threat : null };
    }
    const finalIds = new Set(before.filled.filter(Boolean).map(player => player.id));
    return {
      issue: "", current, best: start.total, after: before.total, moves, singles: singles || [], opponent: opponentPlan,
      lineup: before.filled.map((player, index) => ({ slot: slots[index], player })),
      starters: slots.map((slot, index) => ({ slot, player: team.roster.find(player => player.id === (team.starters || [])[index]) || null })),
      questionable: before.filled.filter(player => player && !player.locked && ["Questionable", "Doubtful"].includes(player.injury)),
      unknown: team.roster.filter(player => player.unknown),
      bench: roster.filter(player => !finalIds.has(player.id))
    };
  }

  // One "do this next" list from a finished plan: every change between the lineup set now and the planned one.
  // Pairs each new starter with the player they replace, so the gains add up to after - current.
  function nextMoves(result, minGain = MIN_GAIN) {
    if (result.issue) return [];
    const worth = player => player && (player.locked || !isOut(player)) ? Number(player.proj) || 0 : 0;
    const byWorth = (a, b) => worth(b) - worth(a);
    const planned = new Set(result.lineup.map(row => row.player?.id).filter(Boolean));
    const starting = new Set(result.starters.map(row => row.player?.id).filter(Boolean));
    const ins = result.lineup.filter(row => row.player && !starting.has(row.player.id)).sort((a, b) => byWorth(a.player, b.player));
    let outs = result.starters.map(row => row.player).filter(player => player && !planned.has(player.id)).sort(byWorth);
    const pairs = new Map();
    // Same position first, because that reads as a straight swap. The rest pair best with best.
    ins.forEach(row => {
      const match = outs.find(player => player.position === row.player.position && worth(player) <= worth(row.player));
      if (match) { pairs.set(row, match); outs = outs.filter(player => player !== match); }
    });
    ins.filter(row => !pairs.has(row)).forEach(row => { if (outs.length) pairs.set(row, outs.shift()); });
    const pickups = new Map(result.moves.map(move => [move.add.id, move]));
    const urgent = player => Boolean(player) && !player.locked && (isOut(player) || player.bye);
    const moves = ins.map(row => {
      const out = pairs.get(row) || null;
      const pickup = pickups.get(row.player.id);
      return { kind: pickup ? "pickup" : "swap", player: row.player, slot: row.slot, out, drop: pickup?.drop || null, urgent: !out || urgent(out), gain: worth(row.player) - worth(out) };
    }).filter(move => move.gain >= minGain);
    // Starters who will score nothing and have nobody better behind them still need attention.
    const problems = outs.filter(urgent).map(player => ({ kind: "problem", player, slot: "", out: null, drop: null, urgent: true, gain: null }));
    const checks = result.lineup.filter(row => row.player && !row.player.locked && ["Questionable", "Doubtful"].includes(row.player.injury) && !moves.some(move => move.player === row.player))
      .map(row => ({ kind: "check", player: row.player, slot: row.slot, out: null, drop: null, urgent: row.player.injury === "Doubtful", gain: null }));
    return [...problems, ...moves.sort((a, b) => b.gain - a.gain), ...checks];
  }

  // Page part ---------------------------------------------------------------

  const esc = value => draftEscapeHtml(String(value ?? ""));
  const fmt = value => Number(value).toFixed(1);
  const kickoffLabel = player => player.kickoff
    ? new Date(player.kickoff).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "kickoff time unavailable";

  function toPlayer(id, entry, data) {
    const player = state.players[id] || {};
    const position = player.position || (/^[A-Z]{2,3}$/.test(id) ? "DEF" : "");
    const team = player.team || (position === "DEF" ? id : "");
    const game = data.scoreboard.byTeam[normalizeTeamCode(team)];
    const stats = data.projections?.[id];
    const scored = scoreConfiguredStats(stats, entry.pickup.rules, position, "sleeper").points;
    const baseline = scored === null ? getSleeperBaselineProjection(stats, entry.pickup.rules) : null;
    const bye = !game || game.state === "bye";
    const locked = Boolean(game && (["in", "post"].includes(game.state) || (game.kickoff && game.kickoff <= Date.now())));
    const actual = entry.pickup.points?.[id];
    return {
      id, position, team, name: player.name || (position === "DEF" ? `${id} D/ST` : `Player ${id}`),
      injury: player.injuryStatus === "Healthy" ? "" : player.injuryStatus || "", bye, locked, kickoff: game?.kickoff || 0,
      proj: game?.state === "post" ? Number(actual) || 0 : bye ? 0 : Math.max(0, scored ?? baseline?.points ?? 0),
      estimated: scored === null && Boolean(baseline),
      unknown: !bye && Boolean(stats) && Object.keys(stats).some(key => !/^(?:adp|gp$|gms)/.test(key)) && scored === null && !baseline,
      value: 100000 - Math.min(99999, Number(player.searchRank) || 99999)
    };
  }

  function planLeague(entry, data) {
    const source = entry.pickup;
    const convert = team => team && { ...team, roster: team.players.map(id => toPlayer(String(id), entry, data)) };
    const owned = new Set(entry.rostered);
    const pool = Object.keys(data.projections || {}).filter(id => {
      const player = state.players[id];
      return player && !owned.has(id) && POSITIONS.has(player.position) && (player.isCurrentNfl || player.position === "DEF");
    }).map(id => toPlayer(id, entry, data));
    return plan({ slots: source.slots, team: convert(source.me), opponent: convert(source.opp), pool, rosterLimit: source.rosterLimit });
  }

  function moveCard(move, index, keeper) {
    const { add, drop, replaces, backups } = move;
    const status = add.injury ? ` · ${esc(add.injury)}` : "";
    return `<li class="pk-move"><span class="pk-rank" aria-hidden="true">${index + 1}</span><div class="pk-body">
      <p class="pk-add"><b>Add ${esc(add.name)}</b> <small>${esc(add.position)} · ${esc(add.team)} · ${fmt(add.proj)} proj${status}</small></p>
      <p class="pk-drop">${drop ? `Drop ${esc(drop.name)} <small>${esc(drop.position)} · ${esc(drop.injury || (drop.bye ? "on bye" : `${fmt(drop.proj)} proj`))}</small>` : "You have an open roster spot, so no drop is needed."}</p>
      <p class="pk-why">Start at ${esc(move.slot)}${replaces ? ` instead of ${esc(replaces.name)} (${fmt(replaces.proj)})` : ", which is empty or has no projected starter"}. Plays ${esc(kickoffLabel(add))}.</p>
      ${backups.length ? `<p class="pk-backup">If gone: ${backups.map(item => `${esc(item.add.name)} (+${fmt(item.gain)})`).join(", ")}</p>` : ""}
      ${keeper && drop ? '<p class="pk-backup">This league keeps players. Check the long-term cost of the drop.</p>' : ""}
    </div><strong class="pk-gain">+${fmt(move.gain)}</strong></li>`;
  }

  function leagueCard(entry, result) {
    const waiver = entry.waiver || {};
    const budget = waiver.faab ? `$${Math.max(0, waiver.budget - waiver.spent)} FAAB left` : waiver.priority ? `Waiver priority #${waiver.priority}` : "";
    const head = `<header class="pk-head"><h4>${esc(entry.name)}</h4><a href="${esc(entry.url.replace(/\/matchup$/, "/players"))}" target="_blank" rel="noopener noreferrer">Open in Sleeper</a></header>`;
    if (result.issue) return `<article class="pk-league">${head}<p class="pk-note">${esc(result.issue)}</p></article>`;
    const opponent = result.opponent;
    const lineupGain = result.best - result.current;
    const threat = opponent?.threat;
    const estimated = result.lineup.some(row => row.player?.estimated) || result.moves.some(move => move.add.estimated);
    return `<article class="pk-league">${head}
      <p class="pk-total"><b>${fmt(result.current)}</b> now <span aria-hidden="true">→</span><span class="sr-only">to</span> <b class="is-good">${fmt(result.after)}</b> ${result.moves.length ? "with these moves" : "with your best lineup"}${opponent ? `<small>${esc(entry.opp?.name || "Opponent")}: ${fmt(opponent.total)} at their best, if questionable players suit up${budget ? ` · ${esc(budget)}` : ""}</small>` : budget ? `<small>${esc(budget)}</small>` : ""}</p>
      ${lineupGain >= MIN_GAIN ? `<p class="pk-note">+${fmt(lineupGain)} of this comes from starting the right players you already have. The lineup is below.</p>` : ""}
      ${result.moves.length ? `<ol class="pk-moves">${result.moves.map((move, index) => moveCard(move, index, entry.pickup.leagueType > 0)).join("")}</ol>` : `<p class="pk-note">No free agent raises your best lineup by ${MIN_GAIN} points or more. Hold what you have.</p>`}
      ${result.questionable.length ? `<p class="pk-note is-warn">Questionable starters to recheck before kickoff: ${result.questionable.map(player => `${esc(player.name)} (${esc(kickoffLabel(player))})`).join(", ")}.</p>` : ""}
      ${threat ? `<p class="pk-note">Block option: ${esc(threat.add.name)} is worth ${fmt(threat.gain)} more to your opponent than anyone else available. Take them only if you have a spare spot.</p>` : ""}
      ${result.unknown.length ? `<p class="pk-note is-warn">No usable projection, so never suggested as a drop: ${result.unknown.map(player => esc(player.name)).join(", ")}.</p>` : ""}
      ${estimated ? '<p class="pk-note">Some players use Sleeper\'s standard estimate because your league\'s exact scoring could not be applied.</p>' : ""}
      <details><summary>Lineup after these moves</summary><ul class="pk-lineup">${result.lineup.map(row => `<li><span>${esc(row.slot)}</span><b>${esc(row.player?.name || "Empty")}</b><small>${row.player ? fmt(row.player.proj) : "--"}</small></li>`).join("")}</ul></details>
    </article>`;
  }

  const outReason = player => player.bye ? "on bye" : player.injury && isOut(player) ? player.injury : `${fmt(player.proj)} proj`;
  function moveText(move) {
    const { player, out, drop } = move;
    const plays = player.kickoff ? ` Plays ${kickoffLabel(player)}.` : "";
    if (move.kind === "problem") return { title: `Replace ${player.name}`, detail: `${player.position} · ${outReason(player)}. No bench player or free agent projects better.` };
    const over = out ? `instead of ${out.name} (${outReason(out)})` : `in your empty ${move.slot} slot`;
    return move.kind === "pickup"
      ? { title: `Pick up ${player.name}`, detail: `Start them ${over}.${drop && drop !== out ? ` Drop ${drop.name}.` : drop ? ` Drop ${drop.name} to make room.` : " No drop needed."}${player.injury ? ` ${player.injury}.` : ""}${plays}` }
      : { title: `Start ${player.name}`, detail: `${player.position} · ${over}.${player.injury ? ` ${player.injury}.` : ""}${plays}` };
  }

  // The first-screen list for one league. alerts covers providers without a pickup plan.
  function nextMovesHtml(entry, data, alerts = [], limit = 3) {
    const row = (title, detail, gain, urgent) => `<li class="next-move${urgent ? " is-urgent" : ""}"><div><b>${esc(title)}</b><small>${esc(detail)}</small></div>${gain == null ? "" : `<strong class="pk-gain">+${fmt(gain)}</strong>`}</li>`;
    if (!entry.pickup) {
      const rows = alerts.slice(0, limit).map(alert => row(alert.player.empty ? `Fill your ${alert.player.slot} slot` : `${alert.level === "danger" ? "Replace" : "Check"} ${alert.player.name}`, alert.player.empty ? "It is empty." : `${alert.text}.`, null, alert.level === "danger"));
      return `${rows.length ? `<ol class="next-moves">${rows.join("")}</ol>` : '<p class="next-clear">No injured, idle or missing starters.</p>'}<p class="comparison-note">Pickups with points are only here for Sleeper leagues so far. Open the league for its other advice.</p>`;
    }
    if (!data.projections) return '<p class="next-clear" role="status">Working out your best moves…</p>';
    const result = planLeague(entry, data);
    if (result.issue) return `<p class="next-clear">${esc(result.issue)}</p>`;
    const all = nextMoves(result);
    const moves = all.filter(move => move.kind !== "check");
    const checks = all.filter(move => move.kind === "check").map(move => move.player);
    const more = moves.length - limit;
    const pickups = moves.some(move => move.kind === "pickup");
    return `${moves.length ? `<ol class="next-moves">${moves.slice(0, limit).map(move => { const text = moveText(move); return row(text.title, text.detail, move.gain, move.urgent); }).join("")}</ol>` : '<p class="next-clear">You are set. No swap or pickup adds half a point.</p>'}
      ${result.after - result.current >= MIN_GAIN ? `<p class="next-total">All moves together: <b>${fmt(result.current)}</b> to <b>${fmt(result.after)}</b> projected${more > 0 ? `, including ${more} more not shown` : ""}.${pickups ? ` <button type="button" class="link-btn" data-gameday-manage="${esc(entry.key)}" data-gameday-tab="tab-waiver">See all pickups</button>` : ""}</p>` : ""}
      ${checks.length ? `<p class="next-total is-warn">Check before kickoff: ${checks.map(player => `${esc(player.name)} (${esc(player.injury)}${player.kickoff ? `, ${esc(kickoffLabel(player))}` : ""})`).join("; ")}.</p>` : ""}`;
  }

  let requestedAt = 0;
  function render() {
    const section = document.getElementById("pickupPlanner");
    if (!section || typeof state === "undefined" || !document.getElementById("tab-waiver")?.classList.contains("active")) return;
    const gd = root.FFOGameday;
    if (!gd?.readStore?.().sources.length) { section.hidden = true; return; }
    section.hidden = false;
    // A restored Gameday view has no projections, so it needs one refresh. Failed refreshes wait for the button.
    if (!gd.data?.projections) {
      const retry = Date.now() - requestedAt > 30000;
      section.innerHTML = `<h3>Best pickups this week</h3><p class="comparison-note" role="status">${retry ? "Checking your leagues..." : "Your leagues could not be loaded."}</p>${retry ? "" : '<button type="button" class="btn-builder-action" data-pickup-refresh>Try again</button>'}`;
      if (retry) { requestedAt = Date.now(); gd.refresh().catch(() => {}); }
      return;
    }
    const tracked = gd.data.leagues.filter(entry => !entry.hidden);
    const leagues = tracked.filter(entry => entry.pickup);
    const failed = tracked.filter(entry => entry.error);
    const other = tracked.filter(entry => !entry.pickup && !entry.error);
    section.innerHTML = `<div class="push-section-head"><h3>Best pickups this week</h3><span class="comparison-note">Week ${Number(gd.data.week)} · checked ${esc(new Date(gd.data.checkedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }))}</span><button type="button" class="btn-builder-action" data-pickup-refresh>Refresh</button></div>
      <div class="pk-leagues">${leagues.map(entry => leagueCard(entry, planLeague(entry, gd.data))).join("")}</div>
      ${failed.map(entry => `<p class="pk-note is-warn">${esc(entry.name)} could not be loaded: ${esc(entry.error)}</p>`).join("")}
      ${other.length ? `<p class="pk-note">Not covered yet, because this list needs Sleeper's free agents: ${other.map(entry => esc(entry.name)).join(", ")}. Use the planner below for those.</p>` : ""}
      <p class="comparison-note">Each move builds on the one above it and uses that league's own scoring. Projections are estimates. Make the moves in your league app, and check whether a player is on waivers, because a claim may not clear before kickoff.</p>`;
  }

  if (typeof document !== "undefined") {
    document.addEventListener("ffo:gameday-data", () => { if (document.getElementById("tab-waiver")?.classList.contains("active")) render(); });
    document.addEventListener("click", event => { if (event.target.closest?.("[data-pickup-refresh]")) root.FFOGameday?.refresh({ force: true }); });
  }
  return { bestLineup, plan, planLeague, nextMoves, nextMovesHtml, render };
});
