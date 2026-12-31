// Downfield Cards: every team's receivers and tight ends, kept in separate sections because their usage and matchups differ.
(() => {
  const backfields = typeof window !== "undefined" ? window.FFOBackfields : require("./backfield-cards.js");
  const { escape, percent, ordinal, gameHeading, roleHtml, pickShown, workHtml, OUT, SMALL_SAMPLE } = backfields.helpers;
  const POSITIONS = [["WR", "Wide receivers", 4], ["TE", "Tight ends", 2]];
  const PLURAL = { WR: "wide receivers", TE: "tight ends" };

  function summarize(data, code, lookup = () => null) {
    const team = data.teams[code];
    const players = team.players.map(player => {
      const live = player.sleeperId ? lookup(player.sleeperId) : null;
      const out = live?.injuryStatus && OUT.includes(live.injuryStatus) ? live.injuryStatus : player.rosterStatus !== "ACT" ? "Not on active roster" : "";
      return { ...player, live, out, moved: Boolean(live?.team && live.team !== code) };
    }).filter(player => !player.moved);
    const active = players.filter(player => !player.out);
    const shares = Object.fromEntries(active.map(player => [player.id, player.share])), ids = active.map(player => player.id);
    active.forEach(player => { player.touchdownChance = backfields.touchdownChance({ ...team, shares }, player.id, ids); });
    const ranked = active.filter(player => player.recent?.targets > 0 || player.live?.projection >= 3)
      .sort((a, b) => (b.live?.projection ?? -1) - (a.live?.projection ?? -1) || (b.recent?.targets || 0) - (a.recent?.targets || 0) || b.touchdownChance - a.touchdownChance);
    return { code, team, active, shown: Object.fromEntries(POSITIONS.map(([position, , limit]) => [position, pickShown(ranked.filter(player => player.position === position), limit)])),
      absent: players.filter(player => player.out && player.recent?.targetShare >= 0.12 && player.recent.targets >= 5) };
  }

  function reads(data, summary, position = "ALL") {
    const { team, code } = summary, lines = [], wanted = POSITIONS.map(([key]) => key).filter(key => position === "ALL" || key === position);
    summary.absent.forEach(player => lines.push(`${player.name} (${player.position}) is unavailable: ${player.out}. The touchdown chances here split that work among the active receivers and tight ends.`));
    if (team.quarterback?.recentShare < 0.5) lines.push(`${team.quarterback.name} is the listed quarterback but threw only ${percent(team.quarterback.recentShare)} of these targets, so roles may shift.`);
    const implied = Object.values(data.teams).map(entry => entry.implied).filter(Number.isFinite);
    if (Number.isFinite(team.implied)) {
      const rank = 1 + implied.filter(value => value > team.implied).length;
      if (rank <= 6 || rank > implied.length - 6) lines.push(`Oddsmakers imply ${team.implied.toFixed(1)} points for ${code}, ${ordinal(rank)} of ${implied.length} teams this week.`);
    }
    for (const key of wanted) {
      const defense = data.defense[key][team.opponent], rank = defense?.ranks.yardsPerGame;
      if (rank <= 5 || rank >= 28) lines.push(`${team.opponent} allows ${defense.yardsPerGame.toFixed(0)} yards a game to ${PLURAL[key]}, ${rank <= 5 ? `${rank === 1 ? "the" : ordinal(rank)} most` : `${rank === 32 ? "the" : ordinal(33 - rank)} fewest`} in the league.`);
    }
    const everyone = wanted.flatMap(key => summary.shown[key]);
    const scoring = [...everyone].sort((a, b) => (b.recent?.endZone || 0) - (a.recent?.endZone || 0))[0];
    if (scoring?.recent && team.endZone >= 6 && scoring.recent.endZone / team.endZone >= 0.4) lines.push(`${scoring.name} (${scoring.position}) has ${scoring.recent.endZone} of the team's ${team.endZone} end-zone targets.`);
    return lines.slice(0, 5);
  }

  function targetBar(summary) {
    const { groups, targets, recentWeeks } = summary.team;
    const parts = [["WR", "Wide receivers"], ["TE", "Tight ends"], ["RB", "Running backs"], ["OTHER", "Others"]].filter(([key]) => groups[key]);
    const label = parts.map(([key, name]) => `${name} ${percent(groups[key] / targets)}`).join(", ");
    return `<h4>Where the targets go <small>${targets} targets, weeks ${recentWeeks.join(", ")}</small></h4>
      <div class="backfield-bar downfield-split" role="img" aria-label="${escape(label)}">${parts.map(([key, name]) => `<i class="downfield-${key}" style="flex-grow:${groups[key]}" title="${escape(`${name}: ${groups[key]} of ${targets}`)}">${groups[key] / targets >= 0.1 ? percent(groups[key] / targets) : ""}</i>`).join("")}</div>
      <div class="backfield-legend">${parts.map(([key, name]) => `<span><i class="downfield-${key}"></i>${name}</span>`).join("")}</div>`;
  }

  function playerHtml(data, player, hasLeague) {
    const status = player.live?.injuryStatus && !["Healthy", "Active"].includes(player.live.injuryStatus) ? player.live.injuryStatus : "";
    const recent = player.recent, share = value => value === null || value === undefined ? "–" : percent(value);
    const meta = [player.live?.onRoster ? "Your roster" : "", status, recent ? `Targets by week: ${recent.byWeek.map(count => count ?? "out").join(", ")}` : "No targets in the last four games"].filter(Boolean).join(" · ");
    return `<li${player.live?.onRoster ? ' class="is-mine"' : ""}><div class="downfield-player"><span class="matchup-photo" aria-hidden="true">${escape(player.name.charAt(0))}${player.live?.photo ? `<img src="${escape(player.live.photo)}" alt="" loading="lazy" onerror="this.hidden=true">` : ""}</span>
      <div><strong>${escape(player.name)}</strong><small>${escape(meta)}</small>${roleHtml(data.roles?.[player.sleeperId])}</div>
      ${hasLeague ? `<div class="backfield-number"><strong>${Number.isFinite(player.live?.projection) ? player.live.projection.toFixed(1) : "–"}</strong><small>${escape(player.live?.projectionLabel || "proj pts")}</small></div>` : ""}
      <div class="backfield-number"><strong>${Number.isFinite(player.touchdownChance) ? percent(player.touchdownChance) : "–"}</strong><small>TD chance</small></div></div>
      ${recent ? `<dl class="downfield-stats${recent.targets < SMALL_SAMPLE ? " is-small" : ""}">${[["Targets", share(recent.targetShare)], ["Air yards", share(recent.airShare)], ["Deep", recent.deep], ["End zone", recent.endZone]]
        .map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("")}${recent.targets < SMALL_SAMPLE ? `<div class="downfield-few">Only ${recent.targets} target${recent.targets === 1 ? "" : "s"}</div>` : ""}</dl>` : ""}</li>`;
  }

  function matchupHtml(data, summary, position) {
    const wanted = POSITIONS.filter(([key]) => position === "ALL" || key === position);
    const cell = (key, field, digits) => {
      const entry = data.defense[key][summary.team.opponent];
      if (!entry) return "<td>–</td>";
      const rank = entry.ranks[field];
      return `<td>${entry[field].toFixed(digits)} <span class="backfield-rank is-${rank <= 10 ? "good" : rank >= 23 ? "bad" : "even"}">${ordinal(rank)}</span></td>`;
    };
    const rows = [["Yards per game", "yardsPerGame", 0], ["Targets per game", "targetsPerGame", 1], ["Yards per target", "yardsPerTarget", 1], ["Touchdowns per game", "touchdownsPerGame", 2]];
    return `<h4>What ${escape(summary.team.opponent)} allows <small>season to date; 1st is best for the player</small></h4><table class="backfield-table"><thead><tr><th scope="col"><span class="sr-only">Measure</span></th>${
      wanted.map(([key]) => `<th scope="col">To ${key}s</th>`).join("")}</tr></thead><tbody>${rows.map(([label, field, digits]) => `<tr><th scope="row">${label}</th>${wanted.map(([key]) => cell(key, field, digits)).join("")}</tr>`).join("")}</tbody></table>`;
  }

  function cardHtml(data, summary, hasLeague, position = "ALL") {
    const facts = reads(data, summary, position), { team, code } = summary;
    const sections = POSITIONS.filter(([key]) => position === "ALL" || key === position).map(([key, title]) =>
      `<section class="downfield-group is-${key}"><h4><span class="downfield-tag">${key}</span>${title} <small>${team.targets ? `${percent(team.groups[key] / team.targets)} of targets` : ""}</small></h4>
      <ul class="downfield-players">${summary.shown[key].map(player => playerHtml(data, player, hasLeague)).join("") || `<li class="comparison-note">No active ${key === "WR" ? "wide receiver" : "tight end"} has recent targets.</li>`}</ul></section>`).join("");
    return `<article class="comparison-card backfield-card" data-downfield="${escape(code)}"><h3>${escape(code)} downfield <small>${Number.isFinite(team.implied) ? `${team.implied.toFixed(1)} implied points` : "No betting line yet"}${team.quarterback ? ` · QB ${escape(team.quarterback.name)}` : ""}</small></h3>
      ${sections}${facts.length ? `<ul class="backfield-reads">${facts.map(line => `<li>${escape(line)}</li>`).join("")}</ul>` : ""}
      ${team.targets ? targetBar(summary) : ""}${matchupHtml(data, summary, position)}</article>`;
  }

  // The Backfield Cards layout for one position: players, what stands out, who gets the work, and the matchup.
  function positionCardHtml(data, summary, hasLeague, position, { extras = () => null, notes = [] } = {}) {
    const { team, code } = summary, shown = summary.shown[position], working = shown.filter(player => player.recent?.targets > 0);
    const facts = reads(data, summary, position).concat(notes);
    const players = shown.map(player => backfields.helpers.playerHtml(data, player, hasLeague,
      player.recent ? `Targets by week: ${player.recent.byWeek.map(count => count ?? "out").join(", ")}` : "No targets in the last four games", extras(player))).join("");
    const work = [{ label: "All targets", total: team.targets, count: player => player.recent.targets },
      { label: "Air yards", total: 100, share: true, count: player => Math.max(0, Math.round((player.recent.airShare || 0) * 100)) },
      { label: "Deep, 20+ yards", total: team.deep, count: player => player.recent.deep },
      { label: "Red zone", total: team.redZone || 0, count: player => player.recent.redZone || 0 },
      { label: "End zone", total: team.endZone, count: player => player.recent.endZone }];
    return `<article class="comparison-card backfield-card" data-downfield="${escape(code)}"><h3>${escape(code)} ${PLURAL[position]} <small>${Number.isFinite(team.implied) ? `${team.implied.toFixed(1)} implied points` : "No betting line yet"}${team.quarterback ? ` · QB ${escape(team.quarterback.name)}` : ""}</small></h3>
      <ul class="backfield-players">${players || `<li>No active ${PLURAL[position].slice(0, -1)} has recent targets.</li>`}</ul>
      ${facts.length ? `<ul class="backfield-reads">${facts.map(line => `<li>${escape(line)}</li>`).join("")}</ul>` : ""}
      ${team.targets ? workHtml(`targets, weeks ${team.recentWeeks.join(", ")}`, working, work) : ""}${matchupHtml(data, summary, position)}</article>`;
  }

  // filter: "ALL", "ROSTER" or a team code. position: "ALL", "WR" or "TE".
  function render(data, { filter = "ALL", position = "ALL", lookup, hasLeague = false } = {}) {
    const mine = summary => summary.absent.concat(summary.shown.WR, summary.shown.TE).some(player => player.live?.onRoster && (position === "ALL" || player.position === position));
    return data.games.map(game => {
      const summaries = [game.away, game.home].map(code => summarize(data, code, lookup))
        .filter(summary => filter === "ALL" || (filter === "ROSTER" ? mine(summary) : [game.away, game.home].includes(filter)));
      return summaries.length ? `<section class="backfield-game">${gameHeading(game)}<div class="backfield-pair">${summaries.map(summary => cardHtml(data, summary, hasLeague, position)).join("")}</div></section>` : "";
    }).join("") || `<p class="comparison-note">${filter === "ROSTER" ? "No matching player on the selected roster plays this week." : "No games to show."}</p>`;
  }

  function describeBacktest(result) {
    const parts = POSITIONS.filter(([key]) => result?.[key]).map(([key]) => `${result[key].brier.toFixed(3)} for ${PLURAL[key]} (${result[key].baselineBrier.toFixed(3)} if every one got the same chance)`);
    if (!parts.length) return "Not enough completed games to check the touchdown estimate yet.";
    return `Checked on weeks ${result.WR.weeks.join("–")} using earlier games only, its average squared error was ${parts.join(" and ")}. That is a real but small edge, and smaller than for running backs, because receiver touchdowns are harder to predict.`;
  }

  function validate(data) {
    if (data?.version !== 1 || !Array.isArray(data.games) || !data.teams || !data.defense?.WR || !data.defense?.TE) throw new Error("The downfield data file has an unexpected format.");
    return data;
  }

  const api = Object.freeze({ cardHtml, positionCardHtml, summarize, reads, render, describeBacktest, validate });
  if (typeof window !== "undefined") window.FFODownfield = api;
  if (typeof module !== "undefined") module.exports = api;
})();
