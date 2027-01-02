// Usage: node scripts/build-missed-games.js
// Counts the games each quarterback, back, receiver and tight end missed in the last three seasons, from nflverse
// weekly rosters (CC BY 4.0), and writes data/missed-games.json for Draft Room.
const fs = require("node:fs");
const path = require("node:path");
const { parseCsv } = require("./backfield-model.js");

const OUT = new Set(["RES", "PUP", "NFI", "INA"]);

// rows: weekly roster rows of one season. Returns { sleeper id: games missed }, leaving out anyone on a roster for under half of it.
function countMissed(rows, throughWeek) {
  const seen = new Map();
  for (const row of rows) {
    const id = row.sleeper_id;
    if (!id || id === "NA" || row.game_type !== "REG" || Number(row.week) > throughWeek || !["QB", "RB", "WR", "TE"].includes(row.position)) continue;
    if (row.status !== "ACT" && !OUT.has(row.status)) continue; // suspended, practice squad or released
    const player = seen.get(id) || { weeks: 0, missed: 0 };
    player.weeks++;
    if (OUT.has(row.status)) player.missed++;
    seen.set(id, player);
  }
  return Object.fromEntries([...seen].filter(([, player]) => player.weeks >= Math.min(throughWeek, 17) / 2).map(([id, player]) => [id, player.missed]));
}

function combine(bySeason, seasons) {
  const ids = new Set(Object.values(bySeason).flatMap(Object.keys)), players = {};
  for (const id of ids) {
    const row = seasons.map(season => bySeason[season][id] ?? null);
    if (row.some(missed => missed > 0)) players[id] = row;
  }
  return players;
}

async function main() {
  const now = new Date(), load = async url => {
    const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error(`${url} returned ${response.status}`);
    return response.text();
  };
  const games = parseCsv(await load("https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"), ["season", "game_type", "week", "home_score"]);
  const finished = season => {
    const open = games.filter(game => game.season === String(season) && game.game_type === "REG" && ["", "NA"].includes(game.home_score)).map(game => Number(game.week));
    return open.length ? Math.min(...open) - 1 : games.some(game => game.season === String(season)) ? 18 : 0;
  };
  let latest = now.getUTCMonth() < 2 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
  if (finished(latest) < 12) latest--; // too early in the season to say anything new
  const seasons = [latest - 2, latest - 1, latest], bySeason = {};
  for (const season of seasons) {
    const rows = parseCsv(await load(`https://github.com/nflverse/nflverse-data/releases/download/weekly_rosters/roster_weekly_${season}.csv`), ["sleeper_id", "game_type", "week", "position", "status"]);
    bySeason[season] = countMissed(rows, finished(season));
  }
  const players = combine(bySeason, seasons);
  if (Object.keys(players).length < 200) throw new Error("Too few players; keeping the current file.");
  fs.writeFileSync(path.join(__dirname, "../data/missed-games.json"), JSON.stringify({ version: 1, seasons, throughWeek: finished(latest), source: "nflverse weekly rosters (CC BY 4.0)", players }) + "\n");
  console.log(`Missed games for ${Object.keys(players).length} players, ${seasons.join(", ")} (through week ${finished(latest)})`);
}

module.exports = { countMissed, combine };
if (require.main === module) main().catch(error => { console.error(error); process.exit(1); });
