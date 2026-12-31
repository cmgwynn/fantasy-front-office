// Ranks your players at a position against each other and against the free agents in that league.
// Add and drop advice always comes from the Waiver Planner's plan, so the two tools never disagree.
(() => {
  const { escape, ordinal, roleHtml, OUT } = (typeof window !== "undefined" ? window.FFOBackfields : require("./backfield-cards.js")).helpers;
  const AVAILABLE_SHOWN = 5;
  const TITLES = { WR: "Wide receivers", TE: "Tight ends", RB: "Running backs" };
  const signed = value => `${value >= 0 ? "+" : ""}${value.toFixed(1)}`;

  // players: [{ id, name, position, team, mine, points, rest, injury, locked }]. points is this week, rest is the remaining league weeks.
  function rank(players, { position, sort = "week", includeAvailable = true, plan = null, roles = {} }) {
    const value = player => sort === "rest" ? player.rest : player.points;
    const known = player => Number.isFinite(value(player));
    const order = (a, b) => (known(b) - known(a)) || (known(a) ? value(b) - value(a) : 0) || a.name.localeCompare(b.name);
    const pool = players.filter(player => player.position === position);
    const mine = pool.filter(player => player.mine).sort(order);
    const planned = new Map((plan?.moves || []).map((move, index) => [move.add.id, { ...move, index }]));
    const single = new Map((plan?.singles || []).map(move => [move.add.id, move]));
    const ranked = pool.filter(player => !player.mine && known(player) && value(player) > 0 && !OUT.includes(player.injury)).sort(order);
    const available = !includeAvailable ? [] : ranked.filter((player, index) => index < AVAILABLE_SHOWN || planned.has(player.id));
    const weakest = mine.filter(known).at(-1);
    return mine.concat(available).sort(order).map((player, index) => ({ ...player, rank: index + 1, value: known(player) ? value(player) : null, role: roles[player.id] || null,
      advice: player.mine ? null : advise(player, { planned: planned.get(player.id), single: single.get(player.id), plan, sort, weakest, role: roles[player.id] }) }));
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
    if (planned) return { tone: caution ? "warn" : "good", text: `Pickup ${planned.index + 1} in Waiver Planner: ${signed(planned.gain)} to your lineup, ${drop(planned)}.${caution}` };
    if (single) return { tone: "warn", text: `Would add ${signed(single.gain)} alone (${drop(single)}), but Waiver Planner's picks come first.${caution}` };
    const over = weakest ? player.points - weakest.points : 0;
    return { tone: "", text: over >= 1 ? `Would not start for you this week, but projects ${signed(over)} over ${weakest.name}.${caution}` : "Would not improve your lineup this week." };
  }

  function matchups(data, team, position) {
    const table = data.defense[position] || data.defense, field = position === "RB" ? "yardsPerCarry" : "yardsPerGame";
    return (data.schedule?.[team] || []).slice(0, 4).map(([week, opponent]) => {
      const place = table[opponent]?.ranks[field];
      return `Wk ${week} ${opponent}${place ? ` (${ordinal(place)})` : ""}`;
    }).join(", ");
  }

  function rowHtml(data, row, position, unit) {
    const role = row.role, work = position === "RB" ? "chances" : "targets";
    const detail = role ? `${role.recent.toFixed(1)} ${work} a game lately, ${role.season.toFixed(1)} this season. Last ${role.last.length}: ${role.last.join(", ")}.${role.big ? ` ${role.big} of ${role.games} games with 15+ PPR points.` : ""}` : "No work in the games we have.";
    const next = matchups(data, row.team, position);
    return `<li class="${row.mine ? "is-mine" : "is-available"}"><span class="rank-place">${row.rank}</span>
      <span class="matchup-photo" aria-hidden="true">${escape(row.name.charAt(0))}${row.photo ? `<img src="${escape(row.photo)}" alt="" loading="lazy" onerror="this.hidden=true">` : ""}</span>
      <div class="rank-body"><strong>${escape(row.name)}</strong> <small>${escape(row.team)}${row.injury && row.injury !== "Healthy" ? ` · ${escape(row.injury)}` : ""}</small>
        <p class="rank-tags"><span class="rank-owner">${row.mine ? "Your roster" : "Available"}</span>${roleHtml(role)}</p>
        ${row.advice ? `<p class="rank-advice${row.advice.tone ? ` is-${row.advice.tone}` : ""}">${escape(row.advice.text)}</p>` : ""}
        <details><summary>Recent work and next opponents<span class="sr-only"> for ${escape(row.name)}</span></summary><p>${escape(detail)}</p>${next ? `<p>Next: ${escape(next)}. 1st is the easiest matchup.</p>` : ""}</details></div>
      <div class="backfield-number"><strong>${row.value === null ? "–" : row.value.toFixed(1)}</strong><small>${escape(row.estimated && unit === "proj pts" ? row.label : unit)}</small></div></li>`;
  }

  // note: why something is missing or limited, in plain words.
  function render(data, players, { positions, sort, includeAvailable, plan, note = "", restLabel = "rest of season" }) {
    const unit = sort === "rest" ? restLabel : "proj pts";
    const lists = positions.map(position => {
      const rows = rank(players, { position, sort, includeAvailable, plan, roles: data.roles });
      return `<section class="rank-group downfield-group is-${position}"><h4><span class="downfield-tag">${position}</span>${TITLES[position]}</h4>${
        rows.length ? `<ol class="rank-list">${rows.map(row => rowHtml(data, row, position, unit)).join("")}</ol>` : `<p class="comparison-note">No ${TITLES[position].toLowerCase()} to rank.</p>`}</section>`;
    }).join("");
    return `${note ? `<p class="comparison-note">${escape(note)}</p>` : ""}<div class="rank-groups">${lists}</div>`;
  }

  // What happened after each label this season, so the reader can judge it.
  function describeRoles(data) {
    const parts = Object.entries(data.roleCheck || {}).flatMap(([position, check]) => check.spike?.count >= 20 && check.steady?.count >= 20
      ? [`${TITLES[position].toLowerCase()} marked as a one-week spike averaged ${check.spike.after} ${position === "RB" ? "chances" : "targets"}, against ${check.steady.after} for those with a lasting role`] : []);
    return parts.length ? `This season, over their next three games, ${parts.join("; ")}.` : "There are not enough games yet this season to check these labels.";
  }

  const api = Object.freeze({ rank, render, matchups, describeRoles });
  if (typeof window !== "undefined") window.FFOPlayerRanks = api;
  if (typeof module !== "undefined") module.exports = api;
})();
