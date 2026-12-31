// Player Cards' position tabs: ranks your players against each other and that league's free agents, or everyone.
// Add and drop advice always comes from the Waiver Planner's plan, so the two tools never disagree.
(() => {
  const { escape, percent, ordinal, roleHtml, venueText, weatherNote, gameHeading, OUT, SMALL_SAMPLE } = (typeof window !== "undefined" ? window.FFOBackfields : require("./backfield-cards.js")).helpers;
  const AVAILABLE_SHOWN = 5, ALL_SHOWN = 24;
  const TITLES = { WR: "Wide receivers", TE: "Tight ends", RB: "Running backs" };
  const signed = value => `${value >= 0 ? "+" : ""}${value.toFixed(1)}`;

  // players: [{ id, name, position, team, mine, opponent, taken, points, rest, injury, locked }]. points is this week, rest is the remaining league weeks.
  function rank(players, { position, sort = "week", scope = "mine", includeAvailable = true, plan = null, roles = {} }) {
    const value = player => sort === "rest" ? player.rest : sort === "work" ? roles[player.id]?.recent ?? null : player.points;
    const known = player => Number.isFinite(value(player));
    const order = (a, b) => (known(b) - known(a)) || (known(a) ? value(b) - value(a) : 0) || a.name.localeCompare(b.name);
    const pool = players.filter(player => player.position === position);
    const mine = pool.filter(player => player.mine).sort(order);
    const planned = new Map((plan?.moves || []).map((move, index) => [move.add.id, { ...move, index }]));
    const single = new Map((plan?.singles || []).map(move => [move.add.id, move]));
    const ranked = pool.filter(player => !player.mine && !player.taken && known(player) && value(player) > 0 && !OUT.includes(player.injury)).sort(order);
    const available = scope === "all" ? pool.filter(player => !player.mine && known(player) && value(player) > 0) : !includeAvailable ? [] : ranked.filter((player, index) => index < AVAILABLE_SHOWN || planned.has(player.id));
    const weakest = mine.filter(player => known(player) && value(player) > 0 && !OUT.includes(player.injury)).at(-1);
    // This week's opponent's players, so both sides of the matchup are on one list.
    const opponents = scope === "mine" && includeAvailable ? pool.filter(player => player.opponent && !player.mine) : [];
    return mine.concat(available, opponents).sort(order).map((player, index) => ({ ...player, rank: index + 1, value: known(player) ? value(player) : null, role: roles[player.id] || null,
      advice: player.mine || player.taken || !mine.length ? null : advise(player, { planned: planned.get(player.id), single: single.get(player.id), plan, sort, weakest, role: roles[player.id] }) }));
  }

  function advise(player, { planned, single, plan, sort, weakest, role }) {
    const caution = role?.role === "spike" ? " The recent jump was one game, so treat this as short-term." : "";
    if (sort === "rest") {
      if (!weakest) return { tone: "good", text: "You have no one at this position." };
      const edge = player.rest - weakest.rest;
      return edge > 0 ? { tone: role?.role === "spike" ? "warn" : "good", text: `${signed(edge)} points over ${weakest.name}, your lowest here, for the rest of your season.${caution}` }
        : { tone: "", text: "Not ahead of anyone you have here." };
    }
    if (!plan || plan.issue) return null;
    if (player.locked) return { tone: "", text: "Their game has started." };
    const drop = move => move.drop ? `drop ${move.drop.name}` : "use your open spot";
    if (planned?.kind === "stash") return { tone: "good", text: `Pickup ${planned.index + 1} in Waiver Planner for long-term value, ${drop(planned)}.` };
    if (planned?.kind === "hold") return { tone: caution ? "warn" : "good", text: `Pickup ${planned.index + 1} in Waiver Planner for the weeks ahead: ${signed(planned.season)} over the rest of your season, ${drop(planned)}.${caution}` };
    if (planned) return { tone: caution ? "warn" : "good", text: `Pickup ${planned.index + 1} in Waiver Planner: ${signed(planned.gain)} to your lineup, ${drop(planned)}.${caution}` };
    if (single) return { tone: "warn", text: `Would add ${signed(single.gain)} alone (${drop(single)}), but Waiver Planner's picks come first.${caution}` };
    const over = weakest ? player.points - weakest.points : 0;
    return { tone: "", text: over >= 1 ? `Would not start for you this week, but projects ${signed(over)} over ${weakest.name}.${caution}` : "Would not improve your lineup this week." };
  }

  const VS = { RB: ["yardsPerCarry", "RBs"], WR: ["yardsPerGame", "WRs"], TE: ["yardsPerGame", "TEs"] };
  const opponentRank = (data, opponent, position) => (data.defense[position] || data.defense)[opponent]?.ranks[VS[position][0]];

  // Rank 1 of 32 is the easiest opponent.
  const easeText = place => place <= 16 ? `${place === 1 ? "" : `${ordinal(place)} `}easiest` : `${place === 32 ? "" : `${ordinal(33 - place)} `}toughest`;

  function matchups(data, team, position) {
    return (data.schedule?.[team] || []).slice(0, 4).map(([week, opponent]) => {
      const place = opponentRank(data, opponent, position);
      return `Wk ${week} ${opponent}${place ? ` (${ordinal(place)})` : ""}`;
    }).join(", ");
  }

  // Shown for players projected for 4+ points, the group this was checked on.
  // Recent work well above or below what the projection assumes. work is the projected carries plus targets, or targets.
  function roleGap(role, position, work) {
    if (!role || role.role === "new" || !(work > 0)) return null;
    const gap = role.recent - work, least = position === "RB" ? 3 : 1.5, unit = position === "RB" ? "carries and targets" : "targets";
    const above = role.recent >= 1.3 * work && gap >= least, below = role.recent <= 0.7 * work && -gap >= least;
    if (!above && !below) return null;
    return { label: above ? "Role above projection" : "Role below projection", above,
      text: `Averaged ${role.recent.toFixed(1)} ${unit} over the last three games, but projected for ${work.toFixed(1)}. Check the news for why. In past cases like this, the projection was usually closer than the recent games.` };
  }

  // The numbers that matter for each position, from the team's last four games.
  function statCells(position, player, team) {
    const recent = player?.recent;
    if (!recent) return [];
    const share = value => value === null || value === undefined ? "–" : percent(value), of = (count, total) => total ? `${count} of ${total}` : "–";
    if (position === "RB") return [["Carries", recent.carries], ["Targets", recent.targets], ["Inside 10", of(recent.inside10, team.totals.inside10)], ["2-minute", of(recent.twoMinute, team.totals.twoMinute)]];
    if (position === "WR") return [["Targets", share(recent.targetShare)], ["Air yards", share(recent.airShare)], ["Deep", recent.deep], ["End zone", recent.endZone]];
    return [["Targets", share(recent.targetShare)], ["Red zone", of(recent.redZone || 0, team.redZone || 0)], ["End zone", recent.endZone], ["Air yards", share(recent.airShare)]];
  }

  // Every player in the data file with their team, game and touchdown chance, keyed by Sleeper id.
  function indexPlayers(data, summarize, lookup) {
    const index = new Map();
    for (const game of data.games) for (const code of [game.away, game.home]) {
      const { team, active } = summarize(data, code, lookup);
      active.forEach(player => player.sleeperId && index.set(String(player.sleeperId), { player, team, code, game }));
    }
    return index;
  }

  const ownerOf = row => row.mine ? "mine" : row.opponent ? "opponent" : row.taken ? "taken" : row.owned === false ? "available" : "";
  const gapFor = (row, position) => row.points >= 4 ? roleGap(row.role, position, row.work) : null;
  const adviceHtml = advice => advice ? `<p class="rank-advice${advice.tone ? ` is-${advice.tone}` : ""}">${escape(advice.text)}</p>` : "";
  function tagsHtml(row, gap, note) {
    const owner = ownerOf(row);
    return `${owner ? `<span class="rank-owner is-${owner}">${OWNERS[owner]}</span>` : ""}${roleHtml(row.role)}${gap ? `<span class="role-tag is-gap">${gap.label}</span>` : ""}${note?.label ? `<span class="role-tag is-weather">${escape(note.label)}</span>` : ""}`;
  }

  // The team cards for one position, in the Backfield Cards layout. rows are the ranked players to feature; players is everyone with an owner.
  function renderCards(data, { position, cards, lookup, hasLeague = false, rows = null, players = [], team = "", limit = 6, note = "" }) {
    const known = new Map(players.map(player => [player.id, player])), ranked = new Map((rows || []).map(row => [row.id, row]));
    const codes = rows && new Set(rows.map(row => row.team));
    // Games with your own players come first, then the best of the rest.
    const order = game => Math.min(...rows.filter(row => [game.away, game.home].includes(row.team)).map(row => row.rank + (row.mine ? 0 : 1000)));
    let games = data.games.filter(game => rows ? codes.has(game.away) || codes.has(game.home) : !team || [game.away, game.home].includes(team));
    if (rows) games = games.map(game => [order(game), game]).sort((a, b) => a[0] - b[0]).map(([, game]) => game);
    const sections = games.slice(0, limit).map(game => {
      const weather = position === "RB" ? null : weatherNote(game, position);
      const pair = [game.away, game.home].filter(code => !rows || codes.has(code)).map(code => {
        const summary = cards.summarize(data, code, lookup), notes = weather ? [weather.text] : [];
        const extras = player => {
          const id = String(player.sleeperId), row = { ...known.get(id), role: data.roles?.[id] || null }, gap = gapFor(row, position), advice = ranked.get(id)?.advice;
          if (gap) notes.push(`${player.name}: ${gap.label.toLowerCase()}. ${gap.text}`);
          return { tags: tagsHtml(row, gap, null), advice: advice?.tone ? adviceHtml(advice) : "" };
        };
        const shown = Array.isArray(summary.shown) ? summary.shown : summary.shown[position], found = new Map(shown.map(player => [player, extras(player)]));
        const options = { notes, extras: player => found.get(player) };
        return position === "RB" ? cards.cardHtml(data, summary, hasLeague, options) : cards.positionCardHtml(data, summary, hasLeague, position, options);
      });
      return { cards: pair.length, html: wide => `<section class="backfield-game${wide ? " is-wide" : ""}">${gameHeading(game)}<div class="backfield-pair">${pair.join("")}</div></section>` };
    });
    // Two games that each show one team share a row, so the next one moves up beside the first.
    const html = [];
    while (sections.length) {
      const section = sections.shift(), partner = section.cards === 1 ? sections.findIndex(item => item.cards === 1) : -1;
      html.push(section.html(partner < 0));
      if (partner >= 0) html.push(sections.splice(partner, 1)[0].html(false));
    }
    return `${note ? `<p class="comparison-note">${escape(note)}</p>` : ""}${html.length ? `<div class="cards-grid">${html.join("")}</div>` : `<p class="comparison-note">No ${TITLES[position].toLowerCase()} to show.</p>`}${
      games.length > limit ? `<button type="button" class="btn-builder-action" data-cards-more>Show ${Math.min(6, games.length - limit)} more games</button>` : ""}`;
  }

  const OWNERS = { mine: "Your roster", opponent: "Your opponent", available: "Available", taken: "Rostered" };
  function rowHtml(data, row, position, unit, index) {
    const role = row.role, info = index.get(row.id), work = position === "RB" ? "carries and targets" : "targets";
    const detail = role ? `${role.recent.toFixed(1)} ${work} a game lately, ${role.season.toFixed(1)} this season. Last ${role.last.length}: ${role.last.join(", ")}.${role.big ? ` ${role.big} of ${role.games} games with 15+ PPR points.` : ""}` : "No work in the games we have.";
    const next = matchups(data, row.team, position), gap = gapFor(row, position), game = info?.game, note = weatherNote(game, position);
    const place = info && opponentRank(data, info.team.opponent, position), chance = info?.player.touchdownChance;
    const cells = statCells(position, info?.player, info?.team), few = position !== "RB" && info?.player.recent?.targets < SMALL_SAMPLE;
    const owner = ownerOf(row);
    return `<li class="${row.mine ? "is-mine" : owner === "available" ? "is-available" : ""}"><span class="rank-place">${row.rank}</span>
      <span class="matchup-photo" aria-hidden="true">${escape(row.name.charAt(0))}${row.photo ? `<img src="${escape(row.photo)}" alt="" loading="lazy" onerror="this.hidden=true">` : ""}</span>
      <div class="rank-body"><strong>${escape(row.name)}</strong> <small>${escape(row.team)}${row.injury && row.injury !== "Healthy" ? ` · ${escape(row.injury)}` : ""}</small>
        ${info ? `<p>${info.team.isHome ? "vs" : "at"} ${escape(info.team.opponent)}${place ? `, ${easeText(place)} for ${VS[position][1]}` : ""}${venueText(game) ? ` · ${escape(venueText(game))}` : ""}</p>` : ""}
        <p class="rank-tags">${tagsHtml(row, gap, note)}</p>
        ${adviceHtml(row.advice)}</div>
      <div class="backfield-number"><strong>${row.value === null ? "–" : row.value.toFixed(1)}</strong><small>${escape(row.estimated && unit === "proj pts" ? row.label : unit)}</small>${Number.isFinite(chance) ? `<small class="rank-chance"><b>${percent(chance)}</b> TD chance</small>` : ""}</div>
      ${cells.length ? `<dl class="downfield-stats${few ? " is-small" : ""}">${cells.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("")}${few ? `<div class="downfield-few">Only ${info.player.recent.targets} target${info.player.recent.targets === 1 ? "" : "s"} in the last four games</div>` : ""}</dl>` : ""}
      <details data-keep="p${escape(row.id)}"><summary>${gap ? "Why the role flag, recent" : "Recent"} work and next opponents<span class="sr-only"> for ${escape(row.name)}</span></summary>${gap ? `<p><b>${gap.label}:</b> ${escape(gap.text)}</p>` : ""}${note ? `<p>${escape(note.text)}</p>` : ""}<p>${escape(detail)}</p>${next ? `<p>Next: ${escape(next)}. 1st is the easiest matchup.</p>` : ""}</details></li>`;
  }

  // scope "mine" ranks the roster (and free agents when includeAvailable is on); "all" ranks every player given.
  function render(data, players, { position, sort = "week", scope = "mine", includeAvailable = true, plan, note = "", restLabel = "", index = new Map(), limit = ALL_SHOWN }) {
    const unit = sort === "rest" ? restLabel : sort === "work" ? position === "RB" ? "chances a game" : "targets a game" : "proj pts";
    const rows = rank(players, { position, sort, scope, includeAvailable, plan, roles: data.roles }), shown = rows.slice(0, scope === "all" ? limit : undefined);
    return `${note ? `<p class="comparison-note">${escape(note)}</p>` : ""}${shown.length ? `<ol class="rank-list">${shown.map(row => rowHtml(data, row, position, unit, index)).join("")}</ol>` : `<p class="comparison-note">No ${TITLES[position].toLowerCase()} to show.</p>`}${
      rows.length > shown.length ? `<button type="button" class="btn-builder-action" data-cards-more>Show ${Math.min(ALL_SHOWN, rows.length - shown.length)} more</button>` : ""}`;
  }

  // What happened after each label this season, so the reader can judge it.
  function describeRoles(data) {
    const parts = Object.entries(data.roleCheck || {}).flatMap(([position, check]) => check.spike?.count >= 20 && check.steady?.count >= 20
      ? [`${TITLES[position].toLowerCase()} marked as a one-week spike averaged ${check.spike.after} ${position === "RB" ? "chances" : "targets"}, against ${check.steady.after} for those with a lasting role`] : []);
    return parts.length ? `This season, over their next three games, ${parts.join("; ")}.` : "There are not enough games yet this season to check these labels.";
  }

  const api = Object.freeze({ rank, render, renderCards, matchups, roleGap, indexPlayers, describeRoles });
  if (typeof window !== "undefined") window.FFOPlayerRanks = api;
  if (typeof module !== "undefined") module.exports = api;
})();
