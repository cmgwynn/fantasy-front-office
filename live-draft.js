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

  // How far real seasons land from a projection, and the share of weeks a typical starter misses (injury plus the bye).
  const SPREAD = { QB: 0.25, RB: 0.38, WR: 0.34, TE: 0.36, K: 0.15, DEF: 0.25 };
  const MISSED_WEEKS = 0.21, SEASONS = 80;
  // Past injuries barely predict new ones: each game missed a year, over the last three, adds about 0.12 of a game.
  const missChance = past => past === null || past === undefined ? MISSED_WEEKS : MISSED_WEEKS + 0.12 * (past - 2.2) / 17;

  // The same imagined weeks for a player every time, so advice does not flicker between refreshes.
  const drawn = new Map();
  function imagine(player) {
    const key = `${player.id}|${player.points}|${player.past ?? ""}`;
    if (drawn.has(key)) return drawn.get(key);
    let hash = 2166136261;
    for (const letter of String(player.id)) { hash ^= letter.charCodeAt(0); hash = Math.imul(hash, 16777619); }
    hash = hash >>> 0 || 1;
    const random = () => { hash ^= hash << 13; hash >>>= 0; hash ^= hash >>> 17; hash ^= hash << 5; hash >>>= 0; return hash / 4294967296; };
    for (let warm = 0; warm < 5; warm++) random();
    const weeks = Array.from({ length: SEASONS }, () => {
      const swing = Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());
      return random() < missChance(player.past) ? 0 : player.points * Math.max(0.1, 1 + SPREAD[player.position] * swing) / (1 - MISSED_WEEKS);
    });
    if (drawn.size > 3000) drawn.clear();
    drawn.set(key, weeks);
    return weeks;
  }

  // Average points of the best lineup a roster can field. Empty spots get what the waiver wire offers.
  function lineupValue(roster, spots) {
    const weeks = roster.map(imagine);
    let total = 0;
    for (let week = 0; week < SEASONS; week++) {
      const used = new Set();
      for (const spot of spots) {
        let best = -1, points = spot.floor;
        for (let index = 0; index < roster.length; index++) {
          if (!used.has(index) && spot.takes[roster[index].position] && weeks[index][week] > points) { points = weeks[index][week]; best = index; }
        }
        if (best >= 0) used.add(best);
        total += points;
      }
    }
    return total / SEASONS;
  }

  // Half the site's projection, half what the market's order implies. In 2025 drafts neither was better alone.
  function blendPoints(rows) {
    const blended = new Map();
    for (const position of POSITIONS) {
      const listed = rows.filter(row => row.position === position && row.adp !== null).sort((a, b) => a.adp - b.adp);
      const points = listed.map(row => row.points).sort((a, b) => b - a);
      // A projection far below the market means news (a torn ligament, a suspension) that draft positions have not caught up with.
      listed.forEach((row, index) => blended.set(row.id, row.points < points[index] / 2 ? row.points : (row.points + points[index]) / 2));
    }
    return rows.map(row => ({ ...row, points: blended.get(row.id) ?? row.points }));
  }

  // What is still on waivers once the draft ends, with a little added because you can pick the best match-up each week.
  function waiverPoints(everyone, picks) {
    const left = [...everyone].sort((a, b) => (a.adp ?? 999) - (b.adp ?? 999)).slice(picks);
    return Object.fromEntries(POSITIONS.map(position => [position, WAIVER_LIFT * Math.max(0, ...left.filter(row => row.position === position).map(row => row.points))]));
  }
  const WAIVER_LIFT = 1.1;

  // A pull toward when players really go. Ten spots early is a big reach at pick 4 and nothing at pick 120, so it works on the ratio.
  const PULL = { early: 140, late: 10 };
  const pull = (adp, pick) => adp > pick ? -PULL.early * Math.log((adp + 2) / (pick + 2)) : Math.min(20, PULL.late * Math.log((pick + 2) / (adp + 2)) * 2);

  // players: [{ id, position, points, adp }] still available. everyone: the same rows before anyone was picked.
  function rank({ players, everyone, mine = [], slots, teams, rounds = 15, currentPick, nextPick, picksLeft, openSlots, eligible, dynasty = false }) {
    const counts = {};
    mine.forEach(player => { counts[player.position] = (counts[player.position] || 0) + 1; });
    const fills = position => openSlots.some(slot => eligible(position, slot));
    const mustFill = !dynasty && openSlots.length >= picksLeft;
    const startable = position => slots.some(slot => eligible(position, slot));
    const quarterbackSlots = slots.filter(slot => eligible("QB", slot)).length;
    const capped = position => (counts[position] || 0) >= (position === "QB" ? DEPTH.QB + quarterbackSlots - 1 : DEPTH[position]);
    const lateSlots = openSlots.filter(slot => eligible("K", slot) || eligible("DEF", slot)).length;
    const candidates = players.filter(player => startable(player.position) && (!dynasty || player.adp !== null));
    let pool = dynasty ? candidates : candidates.filter(player => {
      if (mustFill && !fills(player.position)) return false;
      // Kickers and defenses wait until the last picks that can still fill every open spot.
      if (["K", "DEF"].includes(player.position) && (!fills(player.position) || picksLeft > lateSlots)) return false;
      return !capped(player.position);
    });
    // Never go blank on the clock: if the rules above leave nobody, offer the best of who is left.
    if (!pool.length) pool = candidates.filter(player => !["K", "DEF"].includes(player.position));
    if (!pool.length) pool = candidates;
    if (dynasty) {
      return pool.sort((a, b) => a.adp - b.adp).map(player => ({ ...player, score: -player.adp, fills: fills(player.position), stays: nextPick ? reach(player.adp, currentPick, nextPick) : null }));
    }
    const baseline = waiverPoints(everyone, teams * rounds);
    const spots = slots.map(slot => {
      const allowed = POSITIONS.filter(position => eligible(position, slot));
      return { takes: Object.fromEntries(allowed.map(position => [position, true])), size: allowed.length, floor: Math.max(0, ...allowed.map(position => baseline[position])) };
    }).sort((a, b) => a.size - b.size);
    const known = new Map(everyone.map(row => [row.id, row]));
    const roster = mine.map(player => known.get(player.id) || { ...player, points: 0 }).filter(player => SPREAD[player.position]);
    const now = lineupValue(roster, spots);
    const shelf = {};
    for (const row of [...pool].sort((a, b) => b.points - a.points)) {
      const list = shelf[row.position] ||= [];
      if (list.length < 12) list.push({ ...row, gain: lineupValue([...roster, row], spots) - now });
    }
    // What you could still add at your next turn if you wait, and how much less a second player at the same position is worth.
    const wait = {}, second = {};
    for (const [position, list] of Object.entries(shelf)) {
      list.sort((a, b) => b.gain - a.gain);
      let chance = 1, expected = 0;
      for (const row of list) {
        const there = nextPick ? reach(row.adp, currentPick, nextPick) : 0;
        expected += chance * there * row.gain;
        chance *= 1 - there;
      }
      wait[position] = expected + chance * list.at(-1).gain * 0.8;
      const first = list[0], other = list[Math.min(list.length - 1, 2)];
      second[position] = list.length > 1 && other.gain > 0 ? Math.max(0, (lineupValue([...roster, first, other], spots) - now - first.gain) / other.gain) : 0;
    }
    const scored = Object.values(shelf).flat().map(row => {
      const next = nextPick ? Math.max(0, ...Object.keys(wait).map(position => wait[position] * (position === row.position ? second[position] : 1))) : 0;
      // A gentle pull toward when players really go, so it does not reach rounds early.
      const market = pull(row.adp ?? currentPick + 3 * teams, currentPick);
      return { ...row, score: row.gain + next + market, fills: fills(row.position), stays: nextPick ? reach(row.adp, currentPick, nextPick) : null };
    });
    return scored.sort((a, b) => b.score - a.score);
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

  // Games missed in each of the last three seasons, when any of them was long enough to matter.
  function injuryNote(missed, seasons) {
    if (!missed || !missed.some(games => games >= 4)) return null;
    const known = missed.map((games, index) => [games, seasons[index]]).filter(([games]) => games !== null);
    return `Missed ${known.map(([games, season]) => `${games} in ${season}`).join(", ")}`;
  }

  const esc = value => draftEscapeHtml(value);
  const face = player => `<img src="${esc(avatarUrl(player))}" alt="" onerror="this.style.visibility='hidden'" />`;
  const slotName = slot => ({ SUPER_FLEX: "SUPERFLEX", REC_FLEX: "WR/TE", WRRB_FLEX: "RB/WR" })[slot] || slot;

  function reasons(row, { pick, nextPick, teams, classRank }) {
    const notes = [];
    if (row.player.injuryStatus && !["Healthy", "Active"].includes(row.player.injuryStatus)) notes.push(["warn", row.player.injuryStatus]);
    if (!classRank) notes.push(row.fills ? ["good", `Starts for you`] : ["", "Bench depth"]);
    if (row.history) notes.push(["warn", row.history]);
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
    const { settings, ranked, openSlots, live, canPick, classRank } = view;
    // Sleeper can close a draft with picks left over.
    const board = live?.status === "complete" ? { ...view.board, complete: true } : view.board;
    const upcoming = picksFor(settings.slot, settings, board.nextPick).filter(pick => !board.takenPicks?.has(pick));
    const [pick, nextPick] = upcoming, away = pick ? board.picksBefore(pick) : 0;
    const turn = !pick || board.complete ? "Your picks are done" : live?.status === "pre_draft" ? `You pick #${pick}` : away === 0 ? "You're on the clock" : away === 1 ? "You're up next" : `You pick in ${away}`;
    const round = Math.floor((board.nextPick - 1) / settings.teams) + 1;
    const head = `<header class="ld-head${away === 0 && pick && live?.status !== "pre_draft" ? " is-mine" : ""}">
      <div><strong>${view.practice ? "Practice: " : ""}${view.practice ? turn[0].toLowerCase() + turn.slice(1) : turn}</strong><small>${board.complete ? "Draft complete" : `Round ${round}, pick #${board.nextPick} is up${away && pick ? ` · yours is #${pick}` : ""}`}</small></div>
      <div class="ld-time"><b id="draftLiveClock">${esc(clockText(live))}</b><small id="draftLiveSync"${live?.error ? ' class="is-late"' : ""}>${esc(syncText(live))}</small></div></header>`;
    if (!pick || board.complete) return head;
    const context = { pick, nextPick, teams: settings.teams, classRank };
    // While others pick, lead with someone who should still be there at your turn.
    const withReach = ranked.slice(0, 60).map(row => ({ ...row, reach: reach(row.adp, board.nextPick, pick) }));
    const likely = away > 1 ? withReach.filter(row => row.reach >= 0.5) : withReach;
    const list = (likely.length ? likely : withReach).slice(0, 5), top = list[0];
    if (!top) return `${head}<p class="draft-empty">${esc(view.emptyText || "No players left to suggest.")}</p>`;
    // The runners-up only need what sets them apart.
    const chips = (row, brief) => `${away > 1 ? `<span>${Math.round(row.reach * 100)}% to reach you</span>` : ""}${reasons(row, context).filter(([, text]) => !brief || !(text === "Starts for you" || away > 1 && /by your|last to your/.test(text))).map(([tone, text]) => `<span${tone ? ` class="is-${tone}"` : ""}>${esc(text)}</span>`).join("")}`;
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

  window.FFOLiveDraft = { readAdp, slotAt, ownerAt, picksFor, survival, reach, waiverPoints, rank, PULL, blendPoints, missChance, injuryNote, slotsFromDraft, pickOwners, reasons, clockText, syncText, panelHtml };
})();
