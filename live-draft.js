// Live draft advice: who to take now, from real draft positions, season projections and what your roster still needs.
// Draft Room in app.js does the syncing; this file does the maths and draws the "who to take now" panel.
(() => {
  const POSITIONS = ["QB", "RB", "WR", "TE", "K", "DEF"];
  // How many of each position are worth carrying in a one-quarterback league.
  const DEPTH = { QB: 2, RB: 7, WR: 7, TE: 2, K: 1, DEF: 1 };

  // Sleeper publishes a separate average draft position for each kind of league.
  function adpKeys({ type, scoring, superflex }) {
    const format = scoring === "standard" ? "std" : scoring === "half" ? "half_ppr" : "ppr";
    return type === "dynasty"
      ? [superflex ? "adp_dynasty_2qb" : `adp_dynasty_${format}`, "adp_dynasty_ppr"]
      : [superflex ? "adp_2qb" : `adp_${format}`, "adp_ppr"];
  }
  function readAdp(row, settings) {
    for (const key of adpKeys(settings)) {
      const value = Number(row?.[key]);
      if (Number.isFinite(value) && value > 0 && value < 999) return value;
    }
    return null;
  }

  // Which draft slot is up. Snake drafts turn around every round; a reversal round (usually the third) repeats the previous direction.
  function slotAt(overall, { teams, order = "snake", reversalRound = 0 }) {
    const round = Math.floor((overall - 1) / teams) + 1, place = (overall - 1) % teams + 1;
    if (order === "linear") return place;
    const backwards = (round % 2 === 0) !== (reversalRound > 1 && round >= reversalRound);
    return backwards ? teams - place + 1 : place;
  }
  // Same as slotAt, but a traded pick belongs to the team that now holds it.
  const ownerAt = (overall, settings) => settings.pickOwners?.[overall] || slotAt(overall, settings);

  function picksFor(slot, settings, from = 1) {
    const mine = [];
    for (let pick = from; pick <= settings.teams * settings.rounds; pick++) if (ownerAt(pick, settings) === slot) mine.push(pick);
    return mine;
  }

  // Chance a player is still there at a later pick. Drafts stray further from the average as they go on.
  function survival(adp, pick) {
    if (adp === null) return 1;
    return 1 / (1 + Math.exp((pick - adp) / Math.max(1.5, adp * 0.1)));
  }

  // The same chance for someone who is known to be available right now.
  const reach = (adp, now, pick) => pick <= now ? 1 : Math.min(1, survival(adp, pick) / Math.max(1e-6, survival(adp, now)));

  function replacementPoints(players, slots, teams, eligible) {
    const used = new Set(), sorted = [...players].sort((a, b) => b.points - a.points);
    for (const slot of [...slots].sort((a, b) => POSITIONS.filter(p => eligible(p, a)).length - POSITIONS.filter(p => eligible(p, b)).length)) {
      let left = teams;
      for (const player of sorted) {
        if (!left) break;
        if (!used.has(player.id) && eligible(player.position, slot)) { used.add(player.id); left--; }
      }
    }
    return Object.fromEntries(POSITIONS.map(position => [position, sorted.find(p => p.position === position && !used.has(p.id))?.points || 0]));
  }

  // Weights were chosen by replaying seven finished Sleeper drafts from every seat.
  const WEIGHTS = { market: 20, drop: 1, bench: 0.5 };

  // players: [{ id, position, points, adp }] still available. everyone: the same rows before anyone was picked.
  function rank({ players, everyone, mine = [], slots, teams, currentPick, nextPick, picksLeft, openSlots, eligible, dynasty = false }) {
    const counts = {};
    mine.forEach(player => { counts[player.position] = (counts[player.position] || 0) + 1; });
    const fills = position => openSlots.some(slot => eligible(position, slot));
    const mustFill = !dynasty && openSlots.length >= picksLeft;
    const startable = position => slots.some(slot => eligible(position, slot));
    const quarterbackSlots = slots.filter(slot => eligible("QB", slot)).length;
    const pool = players.filter(player => {
      if (!startable(player.position)) return false;
      if (dynasty) return player.adp !== null;
      if (mustFill && !fills(player.position)) return false;
      const late = ["K", "DEF"].includes(player.position);
      // Kickers and defenses wait until the last picks that can still fill every open spot.
      if (late && (!fills(player.position) || picksLeft > openSlots.filter(slot => eligible("K", slot) || eligible("DEF", slot)).length)) return false;
      const cap = player.position === "QB" ? DEPTH.QB + quarterbackSlots - 1 : DEPTH[player.position];
      return (counts[player.position] || 0) < cap;
    });
    if (dynasty) {
      return pool.sort((a, b) => a.adp - b.adp).map(player => ({ ...player, score: -player.adp, fills: fills(player.position), stays: nextPick ? reach(player.adp, currentPick, nextPick) : null }));
    }
    const baseline = replacementPoints(everyone, slots, teams, eligible);
    const over = player => player.points - baseline[player.position];
    const later = {};
    for (const position of POSITIONS) {
      // What you could expect to get at this position if you wait for your next turn.
      let chance = 1, expected = 0;
      for (const player of pool.filter(row => row.position === position).sort((a, b) => over(b) - over(a)).slice(0, 40)) {
        const there = nextPick ? reach(player.adp, currentPick, nextPick) : 0;
        expected += chance * there * over(player);
        chance *= 1 - there;
        if (chance < 0.01) break;
      }
      later[position] = expected;
    }
    const market = player => player.adp === null ? -60 : Math.max(-60, Math.min(60, (currentPick - player.adp) / teams * WEIGHTS.market));
    return pool.map(player => {
      const filling = fills(player.position);
      const value = over(player);
      const drop = value - later[player.position];
      const surplus = Math.max(0, (counts[player.position] || 0) - slots.filter(slot => slot === player.position).length);
      const score = (filling ? value : value * WEIGHTS.bench - surplus * 4) + drop * (filling ? WEIGHTS.drop : WEIGHTS.drop * WEIGHTS.bench) + market(player);
      return { ...player, score, fills: filling, value, drop, stays: nextPick ? reach(player.adp, currentPick, nextPick) : null };
    }).sort((a, b) => b.score - a.score);
  }
  // Sleeper's lineup slots as written on the draft itself, for drafts that are not in the connected league.
  function slotsFromDraft(settings = {}) {
    const names = { slots_qb: "QB", slots_rb: "RB", slots_wr: "WR", slots_te: "TE", slots_flex: "FLEX", slots_super_flex: "SUPER_FLEX", slots_rec_flex: "REC_FLEX", slots_wrrb_flex: "WRRB_FLEX", slots_k: "K", slots_def: "DEF" };
    return Object.entries(names).flatMap(([key, slot]) => Array(Math.max(0, Math.min(10, Number(settings[key]) || 0))).fill(slot));
  }

  // { overall pick: slot that now owns it } from Sleeper's traded pick list.
  function pickOwners(trades, draft, settings) {
    const slotOf = new Map(Object.entries(draft.slot_to_roster_id || {}).map(([slot, roster]) => [Number(roster), Number(slot)]));
    const owners = {};
    for (const trade of trades) {
      if (trade.season !== undefined && String(trade.season) !== String(draft.season)) continue;
      const from = slotOf.get(Number(trade.roster_id)), to = slotOf.get(Number(trade.owner_id));
      if (!from || !to || !Number.isInteger(trade.round)) throw new Error("This draft has traded picks that could not be matched to a team yet.");
      if (trade.round > settings.rounds) continue;
      for (let pick = (trade.round - 1) * settings.teams + 1; pick <= trade.round * settings.teams; pick++) {
        if (slotAt(pick, settings) === from) owners[pick] = to;
      }
    }
    return owners;
  }

  const esc = value => draftEscapeHtml(value);
  const face = player => `<img src="${esc(avatarUrl(player))}" alt="" onerror="this.style.visibility='hidden'" />`;
  const slotName = slot => ({ SUPER_FLEX: "SUPERFLEX", REC_FLEX: "WR/TE", WRRB_FLEX: "RB/WR" })[slot] || slot;

  function reasons(row, { pick, nextPick, teams, classRank }) {
    const notes = [];
    if (row.player.injuryStatus && !["Healthy", "Active"].includes(row.player.injuryStatus)) notes.push(["warn", row.player.injuryStatus]);
    if (!classRank) notes.push(row.fills ? ["good", `Starts for you`] : ["", "Bench depth"]);
    if (row.adp !== null) {
      const fallen = Math.round(pick - row.adp), usual = `#${Math.max(1, Math.round(row.adp))}`;
      if (classRank) notes.push(["", `Ranked ${usual} in this draft`]);
      else notes.push(fallen >= teams / 2 ? ["good", `Slid ${fallen} spots, usually ${usual}`] : fallen <= -teams ? ["warn", `Early, usually ${usual}`] : ["", `Usually goes ${usual}`]);
    }
    if (nextPick && row.stays !== null) {
      if (row.stays < 0.3) notes.push(["warn", `Likely gone by your #${nextPick}`]);
      else if (row.stays > 0.75) notes.push(["", `Should last to your #${nextPick}`]);
    }
    return notes;
  }

  const meta = player => `${player.position} · ${player.team || "FA"}${player.byeWeek ? ` · Bye ${player.byeWeek}` : ""}`;

  function clockText(live, now = Date.now()) {
    if (!live) return "";
    if (live.status === "paused") return "Paused";
    if (live.status === "pre_draft") return live.startTime > now ? `Starts ${new Date(live.startTime).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}` : "Not started";
    if (live.status !== "drafting" || !live.timer || !live.since) return "";
    const left = Math.max(0, Math.min(live.timer, Math.ceil(live.timer - (now - live.since) / 1000)));
    return left >= 3600 ? `${Math.floor(left / 3600)}h ${Math.floor(left % 3600 / 60)}m` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  }
  function syncText(live, now = Date.now()) {
    if (!live) return "";
    const ago = Math.max(0, Math.round((now - live.checkedAt) / 1000));
    if (live.error) return `Reconnecting. Picks are from ${ago < 90 ? `${ago}s` : `${Math.round(ago / 60)}m`} ago`;
    if (live.status === "complete") return "Draft finished";
    if (!live.following) return "Not following";
    return ago < 3 ? "Live" : `Live · ${ago}s ago`;
  }

  // view: what Draft Room knows right now. Returns the panel's HTML.
  function panelHtml(view) {
    const { board, settings, ranked, mine, openSlots, live, canPick, classRank } = view;
    const upcoming = picksFor(settings.slot, settings, board.nextPick).filter(pick => !board.takenPicks?.has(pick));
    const [pick, nextPick] = upcoming, away = pick ? board.picksBefore(pick) : 0;
    const turn = !pick || board.complete ? "Your picks are done" : live?.status === "pre_draft" ? `You pick #${pick}` : away === 0 ? "You're on the clock" : away === 1 ? "You're up next" : `You pick in ${away}`;
    const round = Math.floor((board.nextPick - 1) / settings.teams) + 1;
    const head = `<header class="ld-head${away === 0 && pick && live?.status !== "pre_draft" ? " is-mine" : ""}">
      <div><strong>${turn}</strong><small>${board.complete ? "Draft complete" : `Round ${round}, pick #${board.nextPick} is up${away && pick ? ` · yours is #${pick}` : ""}`}</small></div>
      <div class="ld-time"><b id="draftLiveClock">${esc(clockText(live))}</b><small id="draftLiveSync"${live?.error ? ' class="is-late"' : ""}>${esc(syncText(live))}</small></div></header>`;
    if (!pick || board.complete) return head;
    const context = { pick, nextPick, teams: settings.teams, classRank };
    // While others pick, lead with someone who should still be there at your turn.
    const withReach = ranked.slice(0, 60).map(row => ({ ...row, reach: reach(row.adp, board.nextPick, pick) }));
    const likely = away > 1 ? withReach.filter(row => row.reach >= 0.5) : withReach;
    const list = (likely.length ? likely : withReach).slice(0, 5), top = list[0];
    if (!top) return `${head}<p class="draft-empty">${esc(view.emptyText || "No players left to suggest.")}</p>`;
    // The runners-up only need what sets them apart.
    const chips = (row, brief) => `${away > 1 ? `<span>${Math.round(row.reach * 100)}% to reach you</span>` : ""}${reasons(row, context).filter(([, text]) => !brief || !(text === "Starts for you" || away > 1 && /by your/.test(text))).map(([tone, text]) => `<span${tone ? ` class="is-${tone}"` : ""}>${esc(text)}</span>`).join("")}`;
    const button = row => canPick ? `<button type="button" class="ld-pick" data-draft-pick="${esc(row.player.id)}">Draft</button>` : "";
    const best = ["QB", "RB", "WR", "TE"].map(position => withReachOf(ranked, position)).filter(Boolean);
    const recent = board.picks.slice(-6).reverse();
    return `${head}
      <article class="ld-top">${face(top.player)}<div><small>${away > 1 ? `Plan for your #${pick}` : "Take"}</small><strong>${esc(top.player.name)}</strong><span>${esc(meta(top.player))}</span></div>${button(top)}<p class="ld-chips">${chips(top)}</p></article>
      <ol class="ld-next" start="2" aria-label="Next best">${list.slice(1).map(row => `<li>${face(row.player)}<div><strong>${esc(row.player.name)}</strong><span>${esc(meta(row.player))}</span></div>${button(row)}<p class="ld-chips">${chips(row, true)}</p></li>`).join("")}</ol>
      <div class="ld-side">
        <section><h3>Best left by position</h3><div class="ld-best">${best.map(row => `<div>${face(row.player)}<span><b>${esc(row.player.position)}</b> ${esc(playerSurname(row.player.name))}</span></div>`).join("")}</div></section>
        <section><h3>${classRank ? "Your draft picks" : "Still to fill"}</h3><p class="ld-slots">${classRank ? upcoming.map(number => `<span>#${number}</span>`).join("") : openSlots.length ? openSlots.map(slot => `<span>${esc(slotName(slot))}</span>`).join("") : "Every starting spot is filled"}</p></section>
        ${recent.length ? `<section><h3>Just picked</h3><ul class="ld-recent">${recent.map(row => `<li class="${row.isUserPick ? "is-mine" : ""}"><small>#${row.overallPick}</small>${face(row.player)}<span>${esc(playerSurname(row.player.name))}</span><small>${esc(row.player.position)}</small></li>`).join("")}</ul></section>` : ""}
      </div>`;
  }
  const withReachOf = (ranked, position) => ranked.find(row => row.player.position === position);

  window.FFOLiveDraft = { readAdp, slotAt, ownerAt, picksFor, survival, reach, replacementPoints, rank, slotsFromDraft, pickOwners, reasons, clockText, syncText, panelHtml, WEIGHTS };
})();
