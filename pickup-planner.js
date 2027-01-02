// Pickup planner: the add/drop moves worth making, league by league. In season it counts every week left, so a star on bye
// or in a bad matchup keeps their value. Only the playoffs of a redraft league put this week first.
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
  const MAX_STASHES = 2;
  const LASTING_ROLES = new Set(["steady", "growing", "uneven"]); // From the role labels on Player Cards.
  const USEFUL_EDGE = 0.5;
  const STASH_EDGE = 600; // On the trade tools' scale, where a star is 6,000 or more.
  const CLOSE_CALL = 3; // Under 3 points apart, the higher projection has won only a little over half the time.
  const POOL_PER_POSITION = 20;
  const PLAYOFF_FUTURE_WEIGHT = 0.5; // Later playoff weeks only count if you win this one.
  const NO_LASTING_VALUE = new Set(["K", "DEF"]);
  const SPARE_RANK = 3; // The third-best free agent at a position is who you could still get after a drop.
  const BIG = 1e6;
  const FLEX = { FLEX: ["RB", "WR", "TE"], WRRB_FLEX: ["RB", "WR"], REC_FLEX: ["WR", "TE"], SUPER_FLEX: ["QB", "RB", "WR", "TE"] };
  const { worthSwitching, settle, slotSwap, slotSwapText, sharedBacks, sharedBacksText } = typeof module === "object" && module.exports ? require("./lineup-calls.js") : root.FFOLineupCalls;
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

  const outOrBye = player => Boolean(player) && !player.locked && (isOut(player) || player.bye);
  const worth = player => player && (player.locked || !isOut(player)) ? Number(player.proj) || 0 : 0;

  // Pairs each new starter with the player they replace. Same position first, because that reads as a straight swap. The rest pair best with best.
  function pairSwaps(lineup, starters) {
    const byWorth = (a, b) => worth(b) - worth(a);
    const planned = new Set(lineup.map(row => row.player?.id).filter(Boolean)), starting = new Set(starters.map(row => row.player?.id).filter(Boolean));
    const ins = lineup.filter(row => row.player && !starting.has(row.player.id)).sort((a, b) => byWorth(a.player, b.player));
    let outs = starters.map(row => row.player).filter(player => player && !planned.has(player.id)).sort(byWorth);
    const pairs = new Map();
    ins.forEach(row => {
      const match = outs.find(player => player.position === row.player.position && worth(player) <= worth(row.player));
      if (match) { pairs.set(row, match); outs = outs.filter(player => player !== match); }
    });
    ins.filter(row => !pairs.has(row)).forEach(row => { if (outs.length) pairs.set(row, outs.shift()); });
    return { ins, outs, pairs };
  }

  // The lineup worth setting from these players: the projected best, with coin flips left as they are now.
  function settledLineup(slots, players, locked, starters, keep = new Set()) {
    return settle(exclude => bestLineup(slots, players.filter(player => !exclude.includes(player.id)), locked), best => {
      const { ins, pairs } = pairSwaps(best.filled.map((player, index) => ({ slot: slots[index], player })), starters);
      return ins.map(row => {
        const out = pairs.get(row);
        return { id: row.player.id, forced: keep.has(row.player.id) || !out || outOrBye(out) || !players.some(player => player.id === out.id), worth: Boolean(out) && worthSwitching(worth(row.player) - worth(out), row.player.injury, out.injury) };
      });
    });
  }

  function unavailableReason(team, pool) {
    const expected = team.roster.filter(player => !isOut(player) && !player.bye);
    if (!team.roster.length) return "This roster is empty.";
    if (!pool.some(player => player.proj > 0)) return "This week's projections have not loaded, so no pickup can be ranked yet.";
    if (expected.filter(player => player.proj > 0).length < expected.length / 2) return "Most of your players have no projection right now, so pickup advice would be wrong. Refresh and try again.";
    return "";
  }

  const lasting = player => NO_LASTING_VALUE.has(player.position) ? 0 : Number(player.value) || 0;
  const sum = list => list.reduce((total, value) => total + value, 0);

  // How much a free agent adds to one week's best lineup. All that matters is their position and points, so each
  // position's bar to clear is worked out once per drop instead of rebuilding the lineup for every free agent.
  function weekModel(slots, players, locked) {
    const base = bestLineup(slots, players, locked), used = new Set(base.filled.filter(Boolean)), cases = new Map();
    return (add, addPoints, drop) => {
      const key = drop && used.has(drop) ? drop : null;
      if (!cases.has(key)) {
        const left = key ? players.filter(player => player !== key) : players;
        cases.set(key, { left, total: key ? bestLineup(slots, left, locked).total : base.total, bars: {} });
      }
      const item = cases.get(key);
      if (!(addPoints > 0)) return item.total - base.total;
      item.bars[add.position] ??= item.total + BIG - bestLineup(slots, item.left.concat({ id: "", position: add.position, proj: BIG, injury: "" }), locked).total;
      return item.total - base.total + Math.max(0, addPoints - item.bars[add.position]);
    };
  }

  // Players can carry future, their projected points for each week left after this one.
  // winNow: a redraft league's playoffs. Otherwise nobody worth more than what waivers offer is ever dropped.
  function plan({ slots, team, opponent = null, pool, rosterLimit = Infinity, minGain = MIN_GAIN, maxMoves = MAX_MOVES, winNow = false, longTerm = false, playoffs = winNow }) {
    const issue = unavailableReason(team, pool);
    if (issue) return { issue, moves: [] };
    const locked = lockedStarters(team);
    const inactive = new Set([...(team.reserve || []), ...(team.taxi || [])]);
    const active = list => list.filter(player => !inactive.has(player.id));
    const lineup = list => bestLineup(slots, active(list), locked);
    const futureTotal = player => sum(player.future || []);
    const top = (list, score) => {
      const counts = {};
      return [...list].sort((a, b) => score(b) - score(a)).filter(player => (counts[player.position] = (counts[player.position] || 0) + 1) <= POOL_PER_POSITION);
    };
    const free = top(pool.filter(player => playable(player) && player.injury !== "Doubtful"), player => player.proj);
    const weeksLeft = Math.max(0, ...team.roster.map(player => player.future?.length || 0));
    const later = weeksLeft ? top(pool.filter(player => !player.locked && !isOut(player) && futureTotal(player) > 0), futureTotal) : [];
    const start = lineup(team.roster);
    const current = (team.starters || []).reduce((total, id) => {
      const player = team.roster.find(item => item.id === id);
      return total + (player && (player.locked || !isOut(player)) ? Number(player.proj) || 0 : 0);
    }, 0);

    // What you could still pick up at each position after a drop.
    const spare = {};
    pool.filter(player => !player.locked && !isOut(player)).sort((a, b) => lasting(b) - lasting(a)).forEach(player => (spare[player.position] ||= []).push(lasting(player)));
    const spareValue = position => spare[position]?.[SPARE_RANK - 1] || 0;
    const coreSize = slots.filter(slot => !NO_LASTING_VALUE.has(slot)).length;
    const futureWeight = winNow ? PLAYOFF_FUTURE_WEIGHT : 1;
    const holdGain = Math.max(3, weeksLeft);

    function droppable(roster) {
      // Your best players, by lasting value, are never a drop, whatever this week looks like.
      const core = new Set([...roster].filter(player => !NO_LASTING_VALUE.has(player.position)).sort((a, b) => lasting(b) - lasting(a)).slice(0, coreSize));
      return active(roster).filter(player => !player.locked && !player.unknown && !player.added && !core.has(player) && !(longTerm && player.rookie) && (!player.bye || NO_LASTING_VALUE.has(player.position)));
    }
    // One kicker and one defense are enough: another replaces the one you have, unless yours cannot play this week.
    const swapOnly = (add, squad) => NO_LASTING_VALUE.has(add.position) && squad.some(player => player.position === add.position && (playable(player) || player.locked));
// Kickers and defenses are judged on points a game: a top one is worth more than whatever is on waivers.
    const nth = (position, score, test = () => true) => pool.filter(player => player.position === position && !player.locked && !isOut(player) && test(player)).map(score).sort((x, y) => y - x)[SPARE_RANK - 1] || 0;
    const memo = new Map(), once = (key, work) => memo.has(key) ? memo.get(key) : (memo.set(key, work()), memo.get(key));
    const perGame = player => Number(player?.ppg) || 0;
    const replaceable = (drop, add) => perGame(drop) <= USEFUL_EDGE + Math.max(add?.position === drop.position ? perGame(add) : 0, once(`ppg${drop.position}`, () => nth(drop.position, perGame)));
    const affordable = (add, drop) => winNow || !drop || (NO_LASTING_VALUE.has(drop.position) ? replaceable(drop, add) : lasting(drop) <= Math.max(lasting(add), spareValue(drop.position)));
    // In the playoffs a backup who projects better than waivers is cover for a late scratch.
    const backup = drop => Boolean(drop) && playoffs && !NO_LASTING_VALUE.has(drop.position) && playable(drop) && drop.proj > USEFUL_EDGE + once(`proj${drop.position}`, () => nth(drop.position, player => player.proj, playable));

    // Whether a player is the teammate behind a starter who might not play.
    const covers = (before, drop) => Number(Boolean(drop) && before.filled.some(player => player && !player.locked && ["Questionable", "Doubtful"].includes(player.injury) &&
      player.id !== drop.id && player.team === drop.team && player.position === drop.position));

    const options = (roster, before, candidates) => {
      const squad = active(roster);
      const spareSpot = squad.length < rosterLimit, bench = droppable(roster);
      const drops = spareSpot ? [null, ...bench.filter(player => NO_LASTING_VALUE.has(player.position))] : bench;
      const now = weekModel(slots, squad, locked);
      const future = Array.from({ length: weeksLeft }, (_, week) => {
        const byPlayer = new Map(squad.map(player => [player, { id: player.id, position: player.position, proj: player.future?.[week] || 0, injury: "" }]));
        const model = weekModel(slots, [...byPlayer.values()], {});
        return (add, drop) => model(add, add.future?.[week] || 0, drop && byPlayer.get(drop));
      });
      return candidates.map(add => {
        const swap = swapOnly(add, squad);
        const tries = drops.filter(drop => (!swap || drop?.position === add.position) && affordable(add, drop) && !(longTerm && backup(drop))).map(drop => {
          const gain = now(add, playable(add) && add.injury !== "Doubtful" ? add.proj : 0, drop), rest = sum(future.map(week => week(add, drop)));
          return { add, drop, gain, season: gain + rest, score: gain + rest * futureWeight };
        });
        // An open spot is always used before anyone is let go.
        if (!swap && tries[0]?.drop === null) tries.length = 1;
        const best = Math.max(...tries.map(item => item.score));
        // Among drops that cost nothing, keep a doubtful starter's teammate, then let go of the least valuable player.
        return tries.filter(item => item.score > best - 0.05)
          .sort((a, b) => covers(before, a.drop) - covers(before, b.drop) || backup(a.drop) - backup(b.drop) || lasting(a.drop || {}) - lasting(b.drop || {}) || (a.drop?.proj ?? 0) - (b.drop?.proj ?? 0))[0];
      }).filter(item => item && item.score >= minGain && (item.gain >= minGain || (item.gain > -0.05 && item.season >= holdGain && !NO_LASTING_VALUE.has(item.add.position))))
        .sort((a, b) => b.score - a.score);
    };

    const candidatesByValue = longTerm ? pool.filter(player => !player.locked && !isOut(player) && !NO_LASTING_VALUE.has(player.position)).sort((a, b) => lasting(b) - lasting(a)).slice(0, POOL_PER_POSITION * 5) : [];
    const moves = [];
    // What each free agent would add as the only move. Downfield and Backfield Cards show these.
    let singles = null;
    let roster = team.roster, before = start, candidates = [...new Set([...free, ...later])];
    while (moves.length < maxMoves) {
      const ranked = options(roster, before, candidates);
      singles ||= ranked.filter(item => item.gain >= minGain).sort((a, b) => b.gain - a.gain).map(({ add, drop, gain }) => ({ add, drop, gain }));
      const best = ranked[0];
      if (!best) break;
      const added = { ...best.add, added: true };
      roster = roster.filter(player => player !== best.drop).concat(added);
      const after = lineup(roster);
      const starters = new Set(after.filled.filter(Boolean).map(player => player.id));
      const starts = best.gain >= minGain;
      // Filling an empty slot replaces nobody, even when the drop came out of another slot.
      const out = before.filled.filter(player => player && !starters.has(player.id));
      const fillsGap = before.filled.filter(Boolean).length < after.filled.filter(Boolean).length;
      const benched = starts && !fillsGap ? out.find(player => player.position === best.add.position) || out[0] || null : null;
      const slot = starts ? slots[after.filled.findIndex(player => player?.id === best.add.id)] : "";
      const backups = ranked.slice(1).filter(item => item.add.position === best.add.position && (item.gain >= minGain) === starts).slice(0, 2);
      // hold: someone to pick up for the weeks ahead, not for this week's lineup.
      moves.push({ add: best.add, drop: best.drop, gain: best.gain, season: best.season, kind: starts ? "start" : "hold", slot, replaces: benched, backups: backups.map(item => ({ add: item.add, gain: starts ? item.gain : item.season })) });
      candidates = candidates.filter(player => player.id !== best.add.id);
      before = after;
    }

    // Leagues that keep players: a free agent worth clearly more than your least valuable player, even if they never start this year.
    for (let count = 0; longTerm && moves.length < maxMoves && count < MAX_STASHES; count++) {
      const room = active(roster).length < rosterLimit;
      const held = position => roster.filter(player => player.position === position);
      const playing = new Set(before.filled.filter(Boolean).map(player => player.id));
      // A spare kicker or defense goes first unless waivers have nothing as good. Then the least valuable player without a real role.
      const spareParts = player => NO_LASTING_VALUE.has(player.position) && !playing.has(player.id) && replaceable(player) && held(player.position).some(other => playing.has(other.id));
      const drop = room ? null : droppable(roster).filter(player => NO_LASTING_VALUE.has(player.position) ? spareParts(player) : !covers(before, player) && !backup(player) && !["steady", "growing"].includes(player.role?.role))
        .sort((a, b) => lasting(a) - lasting(b) || perGame(a) - perGame(b))[0];
      if (!room && !drop) break;
      // Enough is your starters at quarterback, one more at tight end, and every slot they fit at running back and receiver.
      const enough = position => slots.filter(slot => position === "TE" ? slot === "TE" : position === "QB" ? slot === "QB" || slot === "SUPER_FLEX" : eligible(position, slot)).length + (position === "TE" ? 1 : 0);
      const hasRole = player => player.position === "QB" ? player.proj >= 10 : LASTING_ROLES.has(player.role?.role);
      const add = candidatesByValue.find(player => !roster.some(own => own.id === player.id) && hasRole(player) && lasting(player) >= Math.max(1.5 * lasting(drop || {}), lasting(drop || {}) + STASH_EDGE) &&
        held(player.position).filter(own => lasting(own) >= lasting(player)).length < enough(player.position));
      if (!add) break;
      const kept = roster.filter(player => player !== drop), after = lineup(kept);
      if (after.total < before.total - 0.05) break;
      moves.push({ add, drop, gain: 0, season: 0, kind: "stash", slot: "", replaces: null, backups: [], value: lasting(add), dropValue: drop ? lasting(drop) : 0,
        behind: add.position === "RB" ? roster.find(own => own.position === "RB" && own.team === add.team) || null : null });
      roster = kept.concat({ ...add, added: true });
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
    // What to set: a coin flip between two of your own players is no reason to change, the same rule as My Roster.
    const starters = slots.map((slot, index) => ({ slot, player: team.roster.find(player => player.id === (team.starters || [])[index]) || null }));
    const bestSet = settledLineup(slots, active(team.roster), locked, starters);
    before = settledLineup(slots, active(roster), locked, starters, new Set(moves.map(move => move.add.id)));
    const finalIds = new Set(before.filled.filter(Boolean).map(player => player.id));
    return {
      issue: "", weeksLeft, winNow, current, best: bestSet.total, after: before.total, moves, singles: singles || [], opponent: opponentPlan,
      lineup: before.filled.map((player, index) => ({ slot: slots[index], player })),
      starters, slotSwap: spotSwap(slots, starters, active(team.roster), moves, before),
      questionable: before.filled.filter(player => player && !player.locked && ["Questionable", "Doubtful"].includes(player.injury)),
      unknown: team.roster.filter(player => player.unknown),
      bench: roster.filter(player => !finalIds.has(player.id))
    };
  }

  // Where to put a questionable starter, once the players in the lineup are right.
  function spotSwap(slots, starters, roster, moves, lineup) {
    const starting = new Set(starters.map(row => row.player?.id));
    if (starters.some(row => !row.player || outOrBye(row.player)) || lineup.filled.some(player => player && !starting.has(player.id))) return null;
    const leaving = new Set(moves.map(move => move.drop?.id));
    const simple = player => ({ id: player.id, name: player.name, position: player.position, points: Number(player.proj) || 0, status: player.injury, kickoff: player.kickoff || 0, locked: player.locked, out: !playable(player) });
    return slotSwap({ slots, lineup: starters.map(row => simple(row.player)), bench: roster.filter(player => !starting.has(player.id) && !leaving.has(player.id)).map(simple), eligible });
  }

  // One "do this next" list from a finished plan: every change between the lineup set now and the planned one.
  // Pairs each new starter with the player they replace, so the gains add up to after - current.
  function nextMoves(result, minGain = MIN_GAIN) {
    if (result.issue) return [];
    const { ins, outs, pairs } = pairSwaps(result.lineup, result.starters);
    const pickups = new Map(result.moves.map(move => [move.add.id, move]));
    const urgent = outOrBye;
    const moves = ins.map(row => {
      const out = pairs.get(row) || null;
      const pickup = pickups.get(row.player.id);
      return { kind: pickup ? "pickup" : "swap", player: row.player, slot: row.slot, out, drop: pickup?.drop || null, urgent: !out || urgent(out), gain: worth(row.player) - worth(out) };
    }).filter(move => move.gain >= minGain && (move.kind === "pickup" || move.urgent || worthSwitching(move.gain, move.player.injury, move.out.injury)));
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

  const pointsFor = (stats, entry, position) => {
    const scored = stats ? scoreConfiguredStats(stats, entry.pickup.rules, position, "sleeper").points : null;
    return Math.max(0, scored ?? (stats ? getSleeperBaselineProjection(stats, entry.pickup.rules)?.points : 0) ?? 0);
  };

  const seasonPerGame = (id, entry, position) => {
    const season = state.rawStats[id], games = Number(season?.gp) || 0;
    return games ? pointsFor(season, entry, position) / games : 0;
  };

  // Player Cards' role labels: is a back or receiver still getting work?
  const roleSources = () => typeof cardFiles === "undefined" ? [] : Object.values(cardFiles);
  const roleOf = id => roleSources().map(source => source.data?.roles?.[id]).find(Boolean) || null;
  let rolesLoading = false;
  function rolesReady() {
    const waiting = Object.entries(cardFiles).filter(([, source]) => !source.data && !(source.error && Date.now() - source.failedAt < FUTURE_RETRY));
    if (waiting.length && !rolesLoading) {
      rolesLoading = true;
      Promise.all(waiting.map(([key]) => loadCardFile(key, () => {}))).finally(() => {
        rolesLoading = false;
        future.version++;
        document.dispatchEvent(new CustomEvent("ffo:gameday-data"));
      });
    }
    return !waiting.length;
  }

  // The trade tools' value, from season scoring instead of one week's projection, so a bye or a bad matchup changes nothing.
  // In dynasty and keeper leagues it also counts age, and a short injury does not lower it.
  function lastingValue(id, player, entry) {
    const { rules, slots, leagueType } = entry.pickup;
    const settled = leagueType > 0 || ["Questionable", "Doubtful"].includes(player.injuryStatus);
    // A player on injured reserve still belongs to their team, so they are not valued like someone out of the league.
    const value = calcTradeValue({ ...player, isPick: false, isCurrentNfl: player.isCurrentNfl || Boolean(player.team && player.team !== "FA"), projectedPoints: 0, seasonPpg: seasonPerGame(id, entry, player.position), injuryStatus: settled ? "Healthy" : player.injuryStatus },
      { leagueType, rosterPositions: slots, scoringSettings: rules });
    // The trade value already ages running backs and receivers. Older tight ends and quarterbacks are short on years too.
    const extraYears = leagueType === 2 ? Math.max(0, (Number(player.age) || 0) - ({ TE: 28, QB: 34 }[player.position] ?? 99)) : 0;
    return Math.round(value * Math.max(0.3, 1 - extraYears * 0.12));
  }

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
      // A game under way counts its points so far plus the projection for the rest, as Gameday does.
      proj: game?.state === "post" ? Number(actual) || 0 : bye ? 0 : game?.state === "in" ? (Number(actual) || 0) + Math.max(0, scored ?? baseline?.points ?? 0) * (Number(game.remaining) || 0) : Math.max(0, scored ?? baseline?.points ?? 0),
      estimated: scored === null && Boolean(baseline),
      unknown: !bye && Boolean(stats) && Object.keys(stats).some(key => !/^(?:adp|gp$|gms)/.test(key)) && scored === null && !baseline,
      ppg: seasonPerGame(id, entry, position), role: roleOf(id), rookie: player.exp === 0 && Boolean(player.name) && !NO_LASTING_VALUE.has(position),
      value: player.position ? lastingValue(id, player, entry) : 0
    };
  }

  // Projections for the weeks left in each league's season. Loaded once, then the open tools redraw.
  const future = { weeks: new Map(), loading: new Set(), version: 0 };
  const FUTURE_AGE = 60 * 60000, FUTURE_RETRY = 5 * 60000;
  function futureWeeks(entry, data) {
    const last = Math.min(18, entry.finalWeek || 17), result = { ready: true, failed: false, weeks: [] };
    for (let week = Number(data.week) + 1; week <= last; week++) {
      const key = `${data.season}:${week}`, saved = future.weeks.get(key);
      if (!saved || Date.now() - saved.at > (saved.values ? FUTURE_AGE : FUTURE_RETRY)) loadFuture(key, data.season, week);
      if (!saved) result.ready = false;
      else if (saved.values) result.weeks.push(saved.values);
      else result.failed = true;
    }
    return result;
  }
  function loadFuture(key, season, week) {
    if (future.loading.has(key)) return;
    future.loading.add(key);
    fetchSleeperWeekProjections(season, week).then(values => { future.weeks.set(key, { values, at: Date.now() }); }, error => {
      console.error(`Week ${week} projections could not be loaded:`, error);
      future.weeks.set(key, { values: future.weeks.get(key)?.values || null, at: Date.now() });
    }).finally(() => {
      future.loading.delete(key);
      if (future.loading.size) return;
      future.version++;
      document.dispatchEvent(new CustomEvent("ffo:gameday-data"));
    });
  }

  // Several tools ask for the same plan on one page, so keep it until its data or the minute changes (games lock at kickoff).
  const plans = new WeakMap();
  function planLeague(entry, data) {
    const key = `${data.checkedAt}:${future.version}:${Math.floor(Date.now() / 60000)}`, saved = plans.get(entry);
    if (saved?.key === key) return saved.plan;
    const result = buildPlan(entry, data);
    if (!result.pending) plans.set(entry, { key, plan: result });
    return result;
  }

  function buildPlan(entry, data) {
    const source = entry.pickup, season = futureWeeks(entry, data);
    if (!season.ready) return { issue: "Checking the rest of your season…", pending: true, moves: [] };
    const longTerm = source.leagueType > 0, playoffs = Boolean(entry.playoffStart) && Number(data.week) >= entry.playoffStart;
    // Long-term pickups depend on a player's role, so wait for it.
    if (longTerm && !rolesReady()) return { issue: "Checking player roles…", pending: true, moves: [] };
    const withFuture = player => ({ ...player, future: season.weeks.map(week => player.position ? pointsFor(week[player.id], entry, player.position) : 0) });
    const convert = team => team && { ...team, roster: team.players.map(id => toPlayer(String(id), entry, data)) };
    const owned = new Set(entry.rostered);
    let pool = Object.keys(data.projections || {}).filter(id => {
      const player = state.players[id];
      return player && !owned.has(id) && POSITIONS.has(player.position) && (player.isCurrentNfl || player.position === "DEF");
    }).map(id => toPlayer(id, entry, data));
    if (season.weeks.length) {
      // Score the weeks ahead only for free agents who could matter in them.
      const rough = new Map(pool.map(player => [player, sum(season.weeks.map(week => Number(week[player.id]?.pts_half_ppr ?? week[player.id]?.pts_std) || 0))]));
      const near = new Set([player => player.proj, player => rough.get(player)].flatMap(score => [...POSITIONS].flatMap(position =>
        pool.filter(player => player.position === position).sort((a, b) => score(b) - score(a)).slice(0, POOL_PER_POSITION * 2))));
      pool = pool.map(player => near.has(player) ? withFuture(player) : player);
    }
    const me = convert(source.me);
    me.roster = me.roster.map(withFuture);
    const winNow = !longTerm && playoffs;
    return { ...plan({ slots: source.slots, team: me, opponent: convert(source.opp), pool, rosterLimit: source.rosterLimit, winNow, longTerm, playoffs }), longTerm, seasonMissing: season.failed };
  }

  const seasonGain = (move, result) => result.weeksLeft && move.season >= MIN_GAIN ? `+${fmt(move.season)} ${result.winNow ? "through the playoffs" : "rest of season"}` : "";

  const whole = value => Math.round(value).toLocaleString("en-US");
  const amount = move => move.kind === "stash" ? whole(move.value - move.dropValue) : fmt(move.kind === "hold" ? move.season : move.gain);
  const stashText = move => {
    const work = move.add.role ? `${fmt(move.add.role.recent)} ${move.add.position === "RB" ? "carries and targets" : "targets"} a game lately` : `${fmt(move.add.ppg)} points a game`;
    const drop = !move.drop ? "" : NO_LASTING_VALUE.has(move.drop.position) ? ` ${move.drop.name} is a spare you could replace from waivers.` : ` Trade value ${whole(move.value)} against ${whole(move.dropValue)}.`;
    return `Long-term pickup: ${work}${move.behind ? `, in the same backfield as your ${move.behind.name}` : ""}.${drop}`;
  };

  function moveCard(move, index, result) {
    const { add, drop, replaces, backups } = move;
    const status = add.injury ? ` · ${esc(add.injury)}` : "";
    return `<li class="pk-move"><span class="pk-rank" aria-hidden="true">${index + 1}</span><div class="pk-body">
      <p class="pk-add"><b>Add ${esc(add.name)}</b> <small>${esc(add.position)} · ${esc(add.team)} · ${fmt(add.proj)} proj${status}</small></p>
      <p class="pk-drop">${drop ? `Drop ${esc(drop.name)} <small>${esc(drop.position)} · ${esc(drop.injury || (drop.bye ? "on bye" : `${fmt(drop.proj)} proj`))}</small>` : "You have an open roster spot, so no drop is needed."}</p>
      <p class="pk-why">${move.kind === "stash" ? esc(stashText(move)) : move.kind === "hold" ? "For the weeks ahead, not this week's lineup." : `Start at ${esc(move.slot)}${replaces ? ` instead of ${esc(replaces.name)} (${fmt(replaces.proj)})` : ", which is empty or has no projected starter"}. Plays ${esc(kickoffLabel(add))}.${seasonGain(move, result) ? ` ${seasonGain(move, result)}.` : ""}`}</p>
      ${backups.length ? `<p class="pk-backup">If gone: ${backups.map(item => `${esc(item.add.name)} (+${fmt(item.gain)})`).join(", ")}</p>` : ""}
    </div><strong class="pk-gain">+${amount(move)}${move.kind === "start" ? "" : `<small>${move.kind === "hold" ? "season" : "value"}</small>`}</strong></li>`;
  }

  const noMoveText = result => result.winNow ? "No free agent raises your lineup by half a point or more. Hold what you have."
    : "No free agent is worth a drop right now. Hold what you have.";
  const goalText = result => {
    const text = result.longTerm ? "Long-term value comes first, even in the playoffs"
      : result.winNow ? (result.weeksLeft ? "Playoffs: this week counts most" : "Last week of the season: only this week counts")
      : result.weeksLeft ? `Counts all ${result.weeksLeft + 1} weeks left` : "Best season value";
    return result.seasonMissing ? `${text}. Some later weeks could not be loaded` : text;
  };

  // My Roster's list: who to add, what they bring and who to drop, as one row per move.
  function rosterMovesHtml(entry, result) {
    if (result.issue) return `<p class="rw-note" role="status">${esc(result.issue)}</p>`;
    const face = (player, verb) => {
      const known = state.players[player.id] || player, logo = teamLogoUrl(player.team);
      return `<div class="rw-player">${renderComparisonPortrait(known)}<div><small class="is-${verb.toLowerCase()}">${verb}</small><strong><span>${esc(player.name)}</span>${logo ? `<img src="${esc(logo)}" alt="${esc(player.team)}" onerror="this.replaceWith(this.alt)">` : ""}</strong><small>${esc(player.position)} · ${player.bye ? "bye" : `${fmt(player.proj)} proj`}${player.injury ? ` · ${esc(player.injury)}` : ""}</small></div></div>`;
    };
    const why = move => {
      if (move.kind === "stash") return stashText(move);
      if (move.kind === "hold") return "A stash for the weeks ahead.";
      const out = move.replaces, close = out && !out.bye && !isOut(out) && move.add.proj - out.proj < CLOSE_CALL;
      return `Starts at ${ROSTER_SLOT_LABELS[move.slot] || move.slot}${out ? ` over ${out.name} (${fmt(out.proj)})` : ", where you have nobody playing"}.${close ? " Close call." : ""}`;
    };
    const rows = result.moves.map(move => {
      const season = seasonGain(move, result);
      return `<li>${face(move.add, "Add")}${move.drop ? face(move.drop, "Drop") : '<div class="rw-player is-open"><div><small>Drop</small><strong>Nobody</strong><small>You have an open spot</small></div></div>'}
        <div class="rw-value"><strong>+${amount(move)}</strong><small>${{ start: "points this week", hold: "points, rest of season", stash: "long-term trade value" }[move.kind]}</small>${move.kind === "start" && season ? `<small>${season}</small>` : ""}</div>
        <p>${esc(why(move))}</p></li>`;
    }).join("");
    return `<div class="rw-head"><h3>Waiver suggestions</h3><span>${esc(goalText(result))}</span><button type="button" class="link-btn" data-gameday-manage="${esc(entry.key)}" data-gameday-tab="tab-waiver">Waiver Planner</button></div>
      ${rows ? `<ol class="rw-moves">${rows}</ol>` : `<p class="rw-note">${esc(noMoveText(result))}</p>`}`;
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
      <p class="pk-total${result.moves.length || result.after - result.current >= 0.05 ? "" : " is-flat"}"><b>${fmt(result.current)}</b> now <span aria-hidden="true">→</span><span class="sr-only">to</span> <b class="is-good">${fmt(result.after)}</b> ${result.moves.length ? "with these moves" : result.after - result.current < 0.05 ? "with your lineup as it is" : "with your best lineup"} <small>${esc(goalText(result))}</small>${opponent ? `<small>${esc(entry.opp?.name || "Opponent")}: ${fmt(opponent.total)} at their best, if questionable players suit up${budget ? ` · ${esc(budget)}` : ""}</small>` : budget ? `<small>${esc(budget)}</small>` : ""}</p>
      ${lineupGain >= MIN_GAIN ? `<p class="pk-note">+${fmt(lineupGain)} of this comes from starting the right players you already have. The lineup is below.</p>` : ""}
      ${result.moves.length ? `<ol class="pk-moves">${result.moves.map((move, index) => moveCard(move, index, result)).join("")}</ol>` : `<p class="pk-note">${esc(noMoveText(result))}</p>`}
      ${result.slotSwap ? (text => `<p class="pk-note"><b>${esc(text.title)}</b>${text.when ? ` before ${esc(text.when)}` : ""}. ${esc(text.detail)}</p>`)(slotSwapText(result.slotSwap)) : ""}
      ${result.questionable.length ? `<p class="pk-note is-warn">Questionable starters to recheck before kickoff: ${result.questionable.map(player => `${esc(player.name)} (${esc(kickoffLabel(player))})`).join(", ")}.</p>` : ""}
      ${threat ? `<p class="pk-note">Block option: ${esc(threat.add.name)} is worth ${fmt(threat.gain)} more to your opponent than anyone else available. Take them only if you have a spare spot.</p>` : ""}
      ${result.unknown.length ? `<p class="pk-note is-warn">No usable projection, so never suggested as a drop: ${result.unknown.map(player => esc(player.name)).join(", ")}.</p>` : ""}
      ${estimated ? '<p class="pk-note">Some players use Sleeper\'s standard estimate because your league\'s exact scoring could not be applied.</p>' : ""}
      <details data-pk="${esc(entry.key)}"><summary><span class="wide-only">Lineup after these moves</span><span class="phone-only">Lineup and matchup</span></summary><p class="pk-note phone-only">${[`${fmt(result.after)} projected`, opponent ? `${esc(entry.opp?.name || "Opponent")} ${fmt(opponent.total)} at their best` : "", esc(budget)].filter(Boolean).join(" · ")}. ${esc(goalText(result))}.</p><ul class="pk-lineup">${result.lineup.map(row => `<li><span>${esc(row.slot)}</span><b>${esc(row.player?.name || "Empty")}</b><small>${row.player ? fmt(row.player.proj) : "--"}</small></li>`).join("")}</ul></details>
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
    const more = moves.length - limit, gain = sum(moves.map(move => move.gain || 0));
    const pickups = moves.some(move => move.kind === "pickup");
    const swap = result.slotSwap && slotSwapText(result.slotSwap);
    const swapRow = swap ? row(swap.title, `${swap.when ? `Before ${swap.when}. ` : ""}${swap.detail}`, null, false) : "";
    const shared = sharedBacks(result.lineup.map(row => row.player)).filter(pair => !pair.backs.every(back => back.locked)).map(sharedBacksText);
    return `${moves.length || swapRow ? `<ol class="next-moves">${swapRow}${moves.slice(0, limit).map(move => { const text = moveText(move); return row(text.title, text.detail, move.gain, move.urgent); }).join("")}</ol>` : '<p class="next-clear">You are set. No pickup adds half a point, and any lineup change is a coin flip at best.</p>'}
      ${moves.length && gain >= MIN_GAIN ? `<p class="next-total">All moves together: <b>${fmt(result.current)}</b> to <b>${fmt(result.current + gain)}</b> projected${more > 0 ? `, including ${more} more not shown` : ""}.${pickups ? ` <button type="button" class="link-btn" data-gameday-manage="${esc(entry.key)}" data-gameday-tab="tab-waiver">See all pickups</button>` : ""}</p>` : ""}
      ${checks.length ? `<p class="next-total is-warn">Check before kickoff: ${checks.map(player => `${esc(player.name)} (${esc(player.injury)}${player.kickoff ? `, ${esc(kickoffLabel(player))}` : ""})`).join("; ")}.</p>` : ""}
      ${shared.map(text => `<p class="next-total"><b>${esc(text.title)}.</b> ${esc(text.detail)}</p>`).join("")}`;
  }

  // Gameday's short list. players holds everyone a move mentions, so the same problem is not listed twice.
  function gamedayMoves(entry, data) {
    if (!entry.pickup || !data.projections) return { pending: false, moves: [] };
    const result = planLeague(entry, data);
    if (result.issue) return { pending: Boolean(result.pending), moves: [] };
    const moves = nextMoves(result).filter(move => move.kind !== "check").map(move => ({
      ...moveText(move), gain: move.gain, urgent: move.urgent, fills: move.kind !== "problem" && !move.out, face: move.player, tab: move.kind === "pickup" ? "tab-waiver" : "tab-opt",
      players: [move.player, move.out, move.drop].filter(Boolean).map(player => String(player.id))
    }));
    const swap = result.slotSwap && slotSwapText(result.slotSwap);
    if (swap) moves.push({ title: swap.title, detail: `${swap.when ? `Before ${swap.when}. ` : ""}${swap.detail}`, gain: null, urgent: false, face: null, tab: "tab-opt", players: [] });
    return { pending: false, moves };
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
    const open = new Set([...section.querySelectorAll("details[data-pk][open]")].map(item => item.dataset.pk));
    section.innerHTML = `<div class="push-section-head"><h3>Best pickups this week</h3><span class="comparison-note">Week ${Number(gd.data.week)} · checked ${esc(new Date(gd.data.checkedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }))}</span><button type="button" class="btn-builder-action" data-pickup-refresh>Refresh</button></div>
      <div class="pk-leagues">${leagues.map(entry => leagueCard(entry, planLeague(entry, gd.data))).join("")}</div>
      ${failed.map(entry => `<p class="pk-note is-warn">${esc(entry.name)} could not be loaded: ${esc(entry.error)}</p>`).join("")}
      ${other.length ? `<p class="pk-note">Not covered yet, because this list needs Sleeper's free agents: ${other.map(entry => esc(entry.name)).join(", ")}. Use the planner below for those.</p>` : ""}
      <p class="comparison-note pk-method">Each move builds on the one above it and uses that league's own scoring. Projections are estimates. Make the moves in your league app, and check whether a player is on waivers, because a claim may not clear before kickoff.</p>`;
    section.querySelectorAll("details[data-pk]").forEach(item => { item.open = open.has(item.dataset.pk); });
  }

  if (typeof document !== "undefined") {
    document.addEventListener("ffo:gameday-data", () => { if (document.getElementById("tab-waiver")?.classList.contains("active")) render(); });
    document.addEventListener("click", event => { if (event.target.closest?.("[data-pickup-refresh]")) root.FFOGameday?.refresh({ force: true }); });
  }
  return { bestLineup, plan, planLeague, nextMoves, nextMovesHtml, gamedayMoves, rosterMovesHtml, render };
});
