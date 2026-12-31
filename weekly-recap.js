// Weekly recap: turns a league's completed scores into a short story. Pure, so it also runs in Node.
((root, factory) => {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FFORecap = Object.freeze(api);
})(typeof globalThis !== "undefined" ? globalThis : this, () => {
  const pts = value => Number(value).toFixed(1);
  const verb = margin => margin < 3 ? "squeaked past" : margin < 10 ? "edged" : margin < 25 ? "beat" : margin < 45 ? "handled" : "crushed";
  const recordText = r => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}`;

  // One entry per team per week, oldest first: { week, points, against, opp, result }
  function histories(games, throughWeek) {
    const teams = new Map();
    const add = (id, entry) => { if (!teams.has(id)) teams.set(id, []); teams.get(id).push(entry); };
    games.filter(game => game.week <= throughWeek).sort((a, b) => a.week - b.week).forEach(game => {
      const home = String(game.homeId), away = String(game.awayId);
      const result = (a, b) => a > b ? "W" : a < b ? "L" : "T";
      add(home, { week: game.week, points: game.homeScore, against: game.awayScore, opp: away, result: result(game.homeScore, game.awayScore) });
      add(away, { week: game.week, points: game.awayScore, against: game.homeScore, opp: home, result: result(game.awayScore, game.homeScore) });
    });
    return teams;
  }
  const tally = list => ({ wins: list.filter(x => x.result === "W").length, losses: list.filter(x => x.result === "L").length, ties: list.filter(x => x.result === "T").length });
  function streak(list) {
    const last = list.at(-1)?.result;
    let count = 0;
    for (let index = list.length - 1; index >= 0 && list[index].result === last; index--) count++;
    return { result: last, count };
  }

  function weeks(games) { return [...new Set(games.map(game => game.week))].sort((a, b) => b - a); }

  // next: optional pairings for the following week, [{ homeId, awayId }]
  function build({ games = [], week = null, name = id => `Team ${id}`, teamId = null, next = [] }) {
    const target = week ?? weeks(games)[0];
    const now = games.filter(game => game.week === target);
    if (!now.length) return null;
    const history = histories(games, target);
    const before = id => (history.get(id) || []).filter(entry => entry.week < target);
    const results = now.map(game => {
      const homeWon = game.homeScore >= game.awayScore;
      const winner = String(homeWon ? game.homeId : game.awayId), loser = String(homeWon ? game.awayId : game.homeId);
      const high = Math.max(game.homeScore, game.awayScore), low = Math.min(game.homeScore, game.awayScore);
      return { winner, loser, high, low, margin: high - low, tie: high === low };
    }).sort((a, b) => b.high - a.high);
    const sides = results.flatMap(game => [{ id: game.winner, points: game.high, game, won: !game.tie }, { id: game.loser, points: game.low, game, won: false }]);
    const decided = results.filter(game => !game.tie);
    const top = sides.reduce((best, side) => side.points > best.points ? side : best);
    const closest = decided.reduce((best, game) => !best || game.margin < best.margin ? game : best, null);
    const blowout = decided.reduce((best, game) => !best || game.margin > best.margin ? game : best, null);
    const outscored = side => sides.filter(other => other !== side && other.points < side.points).length;
    const allBefore = [...history.keys()].flatMap(before);
    const leagueHigh = allBefore.length ? Math.max(...allBefore.map(entry => entry.points)) : Infinity;
    const upset = decided.map(game => ({ game, gap: tally(before(game.loser)).wins - tally(before(game.winner)).wins }))
      .filter(item => item.gap >= 3).sort((a, b) => b.gap - a.gap)[0];
    const ended = decided.map(game => ({ game, run: streak(before(game.loser)) }))
      .filter(item => item.run.result === "W" && item.run.count >= 3).sort((a, b) => b.run.count - a.run.count)[0];

    let headline;
    if (top.points > leagueHigh) headline = `${name(top.id)} posts the league's best score of the season`;
    else if (ended?.run.count >= 5) headline = `${name(ended.game.winner)} ends ${name(ended.game.loser)}'s ${ended.run.count}-game winning streak`;
    else if (closest?.margin < 2) headline = `${name(closest.winner)} survives ${name(closest.loser)} by ${pts(closest.margin)}`;
    else if (upset) headline = `${name(upset.game.winner)} stuns ${name(upset.game.loser)}`;
    else if (blowout?.margin >= 50) headline = `${name(blowout.winner)} runs away from ${name(blowout.loser)}`;
    else headline = `${name(top.id)} sets the pace in Week ${target}`;

    const average = sides.reduce((sum, side) => sum + side.points, 0) / sides.length;
    const lead = `${name(top.id)} had the week's top score with ${pts(top.points)}, ${pts(top.points - average)} above the league average of ${pts(average)}${top.won ? "." : top.game.tie ? ", and only got a tie." : ", and still lost."}`;

    const stories = [];
    const tell = (title, text, ids) => stories.push({ title, text, ids });
    if (ended && !headline.includes("winning streak")) tell("Streak over", `${name(ended.game.loser)} had won ${ended.run.count} straight before losing to ${name(ended.game.winner)}.`, [ended.game.loser, ended.game.winner]);
    if (upset) tell("Upset", `${name(upset.game.winner)} came in ${recordText(tally(before(upset.game.winner)))} and beat ${name(upset.game.loser)}, who was ${recordText(tally(before(upset.game.loser)))}.`, [upset.game.winner, upset.game.loser]);
    const unlucky = sides.filter(side => !side.won && !side.game.tie).sort((a, b) => b.points - a.points)[0];
    if (unlucky && sides.length >= 6 && outscored(unlucky) >= sides.length / 2) tell("Tough luck", `${name(unlucky.id)} scored ${pts(unlucky.points)}, more than ${outscored(unlucky)} of the other ${sides.length - 1} teams, and lost anyway.`, [unlucky.id]);
    const lucky = sides.filter(side => side.won).sort((a, b) => a.points - b.points)[0];
    if (lucky && sides.length >= 6 && outscored(lucky) < sides.length / 2 - 1) tell("Got away with one", `${name(lucky.id)} won with ${pts(lucky.points)}. Only ${outscored(lucky)} other team${outscored(lucky) === 1 ? "" : "s"} scored less.`, [lucky.id]);
    const payback = decided.find(game => {
      const meetings = before(game.winner).filter(entry => entry.opp === game.loser);
      return meetings.length && meetings.at(-1).result === "L";
    });
    if (payback) {
      const last = before(payback.winner).filter(entry => entry.opp === payback.loser).at(-1);
      tell("Payback", `${name(payback.loser)} won their Week ${last.week} meeting ${pts(last.against)} to ${pts(last.points)}. ${name(payback.winner)} took this one.`, [payback.winner, payback.loser]);
    }
    const runs = sides.map(side => ({ id: side.id, ...streak(history.get(side.id)) })).filter(run => run.count >= 3);
    const phrase = (list, word) => list.sort((a, b) => b.count - a.count).slice(0, 3).map(run => `${name(run.id)} has ${word} ${run.count} straight`).join(". ") + ".";
    const hot = runs.filter(run => run.result === "W"), cold = runs.filter(run => run.result === "L");
    if (hot.length) tell("Hot", phrase(hot, "won"), hot.map(run => run.id));
    if (cold.length) tell("Cold", phrase(cold, "lost"), cold.map(run => run.id));
    if (target >= 4) {
      const best = sides.filter(side => before(side.id).length >= 3 && before(side.id).every(entry => entry.points < side.points));
      const worst = sides.filter(side => before(side.id).length >= 3 && before(side.id).every(entry => entry.points > side.points));
      if (best.length) tell("Season high", `${best.map(side => `${name(side.id)} (${pts(side.points)})`).join(", ")} had ${best.length === 1 ? "its" : "their"} best week yet.`, best.map(side => side.id));
      if (worst.length) tell("Season low", `${worst.map(side => `${name(side.id)} (${pts(side.points)})`).join(", ")} had ${worst.length === 1 ? "its" : "their"} worst week yet.`, worst.map(side => side.id));
    }

    let yours = "";
    const mine = teamId === null ? null : sides.find(side => side.id === String(teamId));
    if (mine) {
      const other = mine.game.winner === mine.id ? mine.game.loser : mine.game.winner;
      yours = `You scored ${pts(mine.points)} and ${mine.game.tie ? "tied" : mine.won ? "beat" : "lost to"} ${name(other)}${mine.game.tie ? "" : ` by ${pts(mine.game.margin)}`}. That beat ${outscored(mine)} of the other ${sides.length - 1} scores, and you are ${recordText(tally(history.get(mine.id)))} this season.`;
    }
    const upNext = next.map(game => {
      const a = String(game.homeId), b = String(game.awayId);
      const met = (history.get(a) || []).filter(entry => entry.opp === b);
      const wins = met.filter(entry => entry.result === "W").length, losses = met.filter(entry => entry.result === "L").length;
      const series = !met.length ? "first meeting this season" : wins === losses ? `season series tied ${wins}-${losses}` : `${name(wins > losses ? a : b)} leads the season series ${Math.max(wins, losses)}-${Math.min(wins, losses)}`;
      return { a, b, text: `${name(a)} vs ${name(b)}: ${series}.`, mine: teamId !== null && [a, b].includes(String(teamId)) };
    }).sort((x, y) => Number(y.mine) - Number(x.mine));

    return {
      week: target, headline, lead, yours,
      games: results.map(game => ({ ...game, text: game.tie ? `${name(game.winner)} and ${name(game.loser)} tied at ${pts(game.high)}.` : `${name(game.winner)} ${verb(game.margin)} ${name(game.loser)}, ${pts(game.high)} to ${pts(game.low)}.` })),
      stories, upNext, top, closest, blowout
    };
  }

  // The shared copy speaks to the whole league, so it leaves out the personal paragraph.
  function toText(story, leagueName) {
    return [`${leagueName}: Week ${story.week} recap`, "", story.headline, story.lead, "", "Scores", ...story.games.map(game => `• ${game.text}`),
      ...(story.stories.length ? ["", ...story.stories.map(item => `${item.title}: ${item.text}`)] : []),
      ...(story.upNext.length ? ["", "Next up", ...story.upNext.map(item => `• ${item.text}`)] : []),
      "", "Made free at fantasyfo.com"].join("\n");
  }
  return { build, toText, weeks };
});
