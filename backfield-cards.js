(() => {
  const SITUATIONS = [["all", "All chances"], ["early", "1st & 2nd down"], ["passing", "3rd/4th, 3+ to go"], ["short", "3rd/4th, 1–2 to go"], ["inside10", "Inside the 10"], ["twoMinute", "Last 2 min of half"]];
  const OUT = ["Out", "IR", "PUP", "Suspended"];
  const SMALL_SAMPLE = 10, STALE_MS = 3 * 86400000;
  const escape = value => String(value ?? "").replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
  const percent = value => `${Math.round(value * 100)}%`;
  const ordinal = value => `${value}${value % 100 >= 11 && value % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[value % 10] || "th"}`;
  const signed = value => value > 0 ? `+${value}` : value === 0 ? "pick'em" : String(value);

  // Splits the backfield's touchdown chances among whoever is active, so an absent starter's work moves to the others.
  function touchdownChance({ teamTouchdowns, backShare, shares }, playerId, activeIds) {
    const total = activeIds.reduce((sum, id) => sum + (shares[id] || 0), 0);
    if (!Number.isFinite(teamTouchdowns) || !(total > 0) || !(shares[playerId] >= 0)) return null;
    return 1 - Math.exp(-teamTouchdowns * backShare * shares[playerId] / total);
  }

  // The top few on a card, keeping the selected roster's players when there are more.
  function pickShown(ranked, limit) {
    const kept = new Set([...ranked.filter(player => player.live?.onRoster), ...ranked.filter(player => !player.live?.onRoster)].slice(0, limit));
    return ranked.filter(player => kept.has(player));
  }

  // lookup(sleeperId) returns the app's live { team, injuryStatus, projection, projectionLabel, onRoster, photo }, or null when no league is loaded.
  function summarize(data, code, lookup = () => null) {
    const team = data.teams[code];
    const players = team.players.map(player => {
      const live = player.sleeperId ? lookup(player.sleeperId) : null;
      const moved = Boolean(live?.team && live.team !== code);
      const out = live?.injuryStatus && OUT.includes(live.injuryStatus) ? live.injuryStatus : player.rosterStatus !== "ACT" ? "Not on active roster" : "";
      return { ...player, live, moved, out };
    }).filter(player => !player.moved);
    const active = players.filter(player => !player.out);
    const shares = Object.fromEntries(active.map(player => [player.id, player.share]));
    const ids = active.map(player => player.id);
    active.forEach(player => { player.touchdownChance = touchdownChance({ ...team, shares }, player.id, ids); });
    const shown = pickShown(active.filter(player => player.recent?.all > 0 || player.live?.projection >= 3)
      .sort((a, b) => (b.live?.projection ?? -1) - (a.live?.projection ?? -1) || (b.recent?.all || 0) - (a.recent?.all || 0) || b.touchdownChance - a.touchdownChance), 3);
    const absent = players.filter(player => player.out && player.recent && player.recent.all >= 0.15 * team.totals.all);
    return { code, team, active, shown, absent };
  }

  function leader(summary, key) {
    const total = summary.team.totals[key];
    const top = [...summary.shown].sort((a, b) => (b.recent?.[key] || 0) - (a.recent?.[key] || 0))[0];
    return top?.recent && total ? { name: top.name, count: top.recent[key], total, share: top.recent[key] / total } : null;
  }

  function reads(data, summary) {
    const { team, code } = summary, lines = [];
    summary.absent.forEach(player => lines.push(`${player.name} is unavailable (${player.out}). The touchdown chances here split that work among the active backs.`));
    const implied = Object.values(data.teams).map(entry => entry.implied).filter(Number.isFinite);
    if (Number.isFinite(team.implied)) {
      const rank = 1 + implied.filter(value => value > team.implied).length;
      if (rank <= 8 || rank > implied.length - 8) lines.push(`Oddsmakers imply ${team.implied.toFixed(1)} points for ${code}, ${ordinal(rank)} of ${implied.length} teams this week.`);
    }
    const goal = leader(summary, "inside10");
    if (goal && goal.total >= SMALL_SAMPLE && goal.share >= 0.6) lines.push(`${goal.name} has ${goal.count} of ${goal.total} backfield chances inside the 10.`);
    const blocking = data.offense[code]?.ranks.lineYards, front = data.defense[team.opponent]?.ranks.lineYards;
    if (blocking <= 10 && front <= 10) lines.push(`Run blocking edge: a top-10 line faces one of the 10 softest fronts.`);
    if (blocking >= 23 && front >= 23) lines.push(`Tough on the ground: a bottom-10 line faces one of the 10 stingiest fronts.`);
    const late = leader(summary, "twoMinute");
    if (late && late.total >= SMALL_SAMPLE && late.share >= 0.6) lines.push(`${late.name} gets most of the two-minute work (${late.count} of ${late.total}).`);
    return lines.slice(0, 4);
  }

  // One bar per kind of work, split by player. rows: [{ label, total, count(player), share }]; share rows are parts of 100.
  function workHtml(subtitle, names, workRows) {
    const rows = workRows.map(({ label, total, count: countOf, share }) => {
      const parts = names.map((player, index) => ({ name: player.name, count: countOf(player), slot: index + 1 })), unit = share ? "%" : "";
      const others = total - parts.reduce((sum, part) => sum + part.count, 0);
      if (others > 0) parts.push({ name: "Others", count: others, slot: 0 });
      const text = parts.filter(part => part.count).map(part => `${part.name} ${part.count}${unit}`).join(", ");
      return `<div class="backfield-row${total < SMALL_SAMPLE ? " is-small" : ""}"><span>${escape(label)}</span><div class="backfield-bar" role="img" aria-label="${escape(`${label}: ${total ? text : "none"}`)}">${
        parts.filter(part => part.count).map(part => `<i class="backfield-slot-${part.slot}" style="flex-grow:${part.count}" title="${escape(`${part.name}: ${share ? `${part.count}%` : `${part.count} of ${total}`}`)}">${part.count / total >= 0.12 ? `${part.count}${unit}` : ""}</i>`).join("")
      }</div><small>${share ? "share" : total}${total < SMALL_SAMPLE ? " · few plays" : ""}</small></div>`;
    }).join("");
    const legend = names.map((player, index) => `<span><i class="backfield-slot-${index + 1}"></i>${escape(player.name)}</span>`).join("") + `<span><i class="backfield-slot-0"></i>Others</span>`;
    return `<h4>Who gets the work <small>${escape(subtitle)}</small></h4><div class="backfield-legend">${legend}</div>${rows}`;
  }

  function usageHtml(summary) {
    const { totals, recentWeeks } = summary.team;
    return workHtml(`carries + targets, weeks ${recentWeeks.join(", ")}`, summary.shown.filter(player => player.recent?.all > 0),
      SITUATIONS.map(([key, label]) => ({ label, total: totals[key], count: player => player.recent[key] })));
  }

  function matchupHtml(data, summary) {
    const own = data.offense[summary.code], opponent = data.defense[summary.team.opponent];
    if (!own || !opponent) return "";
    const cell = (entry, key, format) => {
      const rank = entry.ranks[key], tone = rank <= 10 ? "good" : rank >= 23 ? "bad" : "even";
      return `<td>${format(entry[key])} <span class="backfield-rank is-${tone}">${ordinal(rank)}</span></td>`;
    };
    const decimal = digits => value => value.toFixed(digits);
    const rows = [["Line yards per carry", "lineYards", decimal(2)], ["Runs for no gain or a loss", "stuffRate", percent], ["Yards per carry", "yardsPerCarry", decimal(1)],
      ["RB touchdowns per game", "touchdownsPerGame", decimal(2)], ["RB targets per game", "targetsPerGame", decimal(1)]];
    return `<h4>Blocking and matchup <small>season to date; 1st is best for the back</small></h4><table class="backfield-table"><thead><tr><th scope="col"><span class="sr-only">Measure</span></th><th scope="col">${escape(summary.code)} backs</th><th scope="col">${escape(summary.team.opponent)} allows</th></tr></thead><tbody>${
      rows.map(([label, key, format]) => `<tr><th scope="row">${label}</th>${cell(own, key, format)}${cell(opponent, key, format)}</tr>`).join("")}</tbody></table>`;
  }

  const ROLE_TEXT = { steady: "Lasting role", growing: "Growing role", spike: "One-week spike", dip: "Recent dip", uneven: "Up-and-down role", small: "Small role", new: "Too few games" };
  function roleHtml(role) {
    return role ? `<span class="role-tag is-${escape(role.role)}">${escape(ROLE_TEXT[role.role] || "")}</span>` : "";
  }

  // extras is { tags, advice } HTML from Player Cards, which then says who owns the player instead of the line under the name.
  function playerHtml(data, player, hasLeague, weekly, extras) {
      const status = player.live?.injuryStatus && !["Healthy", "Active"].includes(player.live.injuryStatus) ? ` · ${player.live.injuryStatus}` : "";
    return `<li${player.live?.onRoster ? ' class="is-mine"' : ""}><span class="matchup-photo" aria-hidden="true">${escape(player.name.charAt(0))}${player.live?.photo ? `<img src="${escape(player.live.photo)}" alt="" loading="lazy" onerror="this.hidden=true">` : ""}</span>
        <div><strong>${escape(player.name)}</strong><small>${player.live?.onRoster && !extras ? "Your roster · " : ""}${escape(weekly)}${escape(status)}</small>${extras ? `<div class="rank-tags">${extras.tags}</div>${extras.advice}` : roleHtml(data.roles?.[player.sleeperId])}</div>
        ${hasLeague ? `<div class="backfield-number"><strong>${Number.isFinite(player.live?.projection) ? player.live.projection.toFixed(1) : "–"}</strong><small>${escape(player.live?.projectionLabel || "proj pts")}</small></div>` : ""}
        <div class="backfield-number"><strong>${Number.isFinite(player.touchdownChance) ? percent(player.touchdownChance) : "–"}</strong><small>TD chance</small></div></li>`;
  }

  function cardHtml(data, summary, hasLeague, { extras = () => null, notes = [] } = {}) {
    const facts = reads(data, summary).concat(notes);
    const players = summary.shown.map(player => playerHtml(data, player, hasLeague,
      player.recent ? `Chances by week: ${player.recent.byWeek.map(count => count ?? "out").join(", ")}` : "No chances in the last four games", extras(player))).join("");
    return `<article class="comparison-card backfield-card" data-backfield="${escape(summary.code)}"><h3>${escape(summary.code)} backfield <small>${Number.isFinite(summary.team.implied) ? `${summary.team.implied.toFixed(1)} implied points` : "No betting line yet"}</small></h3>
      <ul class="backfield-players">${players || "<li>No active back has recent work.</li>"}</ul>
      ${facts.length ? `<ul class="backfield-reads">${facts.map(line => `<li>${escape(line)}</li>`).join("")}</ul>` : ""}
      ${usageHtml(summary)}${matchupHtml(data, summary)}</article>`;
  }

  const WINDY = 15, RAINY = 60;
  // Stadium and forecast in a few words. Older data files only say whether the game is indoors.
  function venueText(game) {
    const { kind, forecast } = game.venue || { kind: game.indoors ? "dome" : null };
    if (kind === "dome") return "Dome";
    if (kind === "retractable") return "Retractable roof";
    if (!forecast) return kind === "outdoors" ? "Outdoors" : "";
    return ["Outdoors", `${Math.round(forecast.temp)}°F`, `wind ${forecast.wind} mph`, forecast.rain >= 20 ? `${forecast.rain}% chance of ${forecast.snow ? "snow" : "rain"}` : ""].filter(Boolean).join(", ");
  }

  // Only conditions that moved results beyond the projection in 2021-2026 games are called out (see FEATURE-COVERAGE.md).
  function weatherNote(game, position) {
    const { kind, forecast } = game?.venue || {}, catcher = ["WR", "TE"].includes(position);
    if (forecast?.wind >= WINDY) return catcher ? { label: "Windy", text: `Wind near ${forecast.wind} mph is forecast. In past games with 15+ mph, receivers and tight ends scored about 1 point less than projected, compared with calm games.` }
      : { label: "", text: `Wind near ${forecast.wind} mph is forecast. In past games with 15+ mph, running backs showed no reliable change.` };
    if (catcher && forecast?.rain >= RAINY) return { label: forecast.snow ? "Snow likely" : "Rain likely", text: "In past wet games, receivers and tight ends scored about 1 point less than projected, compared with dry ones." };
    return position === "WR" && kind === "dome" ? { label: "", text: "In domes, wide receivers have scored about half a point more than projected, compared with outdoor games in good weather." } : null;
  }

  function gameHeading(game) {
    const [year, month, day] = game.date.split("-").map(Number), [hour, minute] = game.time.split(":").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
    const kickoff = Number.isFinite(hour) ? ` ${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"} ET` : "";
    const line = lines => `${game.home} ${signed(-lines.spread)}, total ${lines.total}`;
    const moved = game.lines && game.firstLines && (game.lines.spread !== game.firstLines.spread || game.lines.total !== game.firstLines.total);
    return `<h3>${escape(game.away)} at ${escape(game.home)}</h3><p>${[`${date}${kickoff}`, game.lines ? line(game.lines) : "No betting line yet",
      moved ? `was ${line(game.firstLines)} on ${new Date(game.firstSeen).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "", venueText(game)].filter(Boolean).map(escape).join(" · ")}</p>`;
  }

  // filter: "ALL", "ROSTER" or a team code.
  function render(data, { filter = "ALL", lookup, hasLeague = false } = {}) {
    const html = data.games.map(game => {
      const summaries = [game.away, game.home].map(code => summarize(data, code, lookup))
        .filter(summary => filter === "ALL" || (filter === "ROSTER" ? summary.shown.concat(summary.absent).some(player => player.live?.onRoster) : [game.away, game.home].includes(filter)));
      return summaries.length ? `<section class="backfield-game">${gameHeading(game)}<div class="backfield-pair">${summaries.map(summary => cardHtml(data, summary, hasLeague)).join("")}</div></section>` : "";
    }).join("");
    return html || `<p class="comparison-note">${filter === "ROSTER" ? "No running back on the selected roster plays this week." : "No games to show."}</p>`;
  }

  function describeSource(data, now = Date.now()) {
    const age = now - Date.parse(data.generatedAt);
    return `Week ${data.week} · usage through week ${data.throughWeek} · updated ${new Date(data.generatedAt).toLocaleString()}.${age > STALE_MS ? " This data is more than three days old, so lines and roles may have changed." : ""}`;
  }

  function describeBacktest(result) {
    if (!result) return "Not enough completed games to check the touchdown estimate yet.";
    const high = result.bins.at(-1);
    return `Checked on weeks ${result.weeks[0]}–${result.weeks[1]} using earlier games, the closing line and who was active: across ${result.predictions} backs, its average squared error was ${result.brier.toFixed(3)}, against ${result.baselineBrier.toFixed(3)} for giving every back the same chance.${high.count ? ` Backs given 50% or more averaged ${percent(high.predicted)} and scored ${percent(high.actual)} of the time.` : ""}`;
  }

  function validate(data) {
    if (data?.version !== 1 || !Array.isArray(data.games) || !data.teams || !data.offense || !data.defense) throw new Error("The backfield data file has an unexpected format.");
    return data;
  }

  const helpers = Object.freeze({ escape, percent, ordinal, gameHeading, venueText, weatherNote, roleHtml, pickShown, playerHtml, workHtml, OUT, SMALL_SAMPLE });
  const api = Object.freeze({ helpers, cardHtml, touchdownChance, summarize, reads, render, describeSource, describeBacktest, validate });
  if (typeof window !== "undefined") window.FFOBackfields = api;
  if (typeof module !== "undefined") module.exports = api; // the nightly data build backtests this same formula
})();
