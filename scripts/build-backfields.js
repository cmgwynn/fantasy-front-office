// Usage: node scripts/build-backfields.js [season]
// Downloads free nflverse files and writes data/backfields.json and data/downfield.json. No keys or packages needed.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { PBP_COLUMNS, parseCsv, pickWeek, build } = require("./backfield-model.js");
const downfield = require("./downfield-model.js");
const { venues } = require("./game-weather.js");

const OUTPUT = path.join(__dirname, "../data");
const RELEASES = "https://github.com/nflverse/nflverse-data/releases/download";

async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!response.ok) throw new Error(`${url} returned ${response.status}`);
      const body = Buffer.from(await response.arrayBuffer());
      return (url.endsWith(".gz") ? zlib.gunzipSync(body) : body).toString("utf8");
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise(resolve => setTimeout(resolve, attempt * 5000));
    }
  }
}

async function main() {
  const now = new Date();
  // The NFL season is named for the year it starts; January and February belong to the previous one.
  const season = Number(process.argv[2]) || (now.getUTCMonth() < 2 ? now.getUTCFullYear() - 1 : now.getUTCFullYear());
  const games = parseCsv(await download("https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"),
    ["game_id", "season", "game_type", "week", "gameday", "gametime", "home_team", "away_team", "home_score", "spread_line", "total_line", "roof",
      "home_qb_id", "away_qb_id", "home_qb_name", "away_qb_name", "stadium_id", "stadium"]);
  const schedule = games.filter(game => game.season === String(season) && game.game_type === "REG");
  if (!schedule.length || pickWeek(schedule) === 1) {
    console.log(`${season} has no completed week yet; keeping the current files.`);
    return;
  }
  const [pbp, roster, weeklyRoster] = await Promise.all([
    download(`${RELEASES}/pbp/play_by_play_${season}.csv.gz`),
    download(`${RELEASES}/rosters/roster_${season}.csv`),
    download(`${RELEASES}/weekly_rosters/roster_weekly_${season}.csv`)
  ]);
  const input = {
    season, now, games,
    pbp: parseCsv(pbp, PBP_COLUMNS),
    roster: parseCsv(roster, ["gsis_id", "sleeper_id", "full_name", "position", "team", "status"]),
    weeklyRoster: parseCsv(weeklyRoster, ["gsis_id", "game_type", "week", "team", "status"])
  };
  // Build both before writing either, so the two pages never describe different weeks.
  const results = [["backfields.json", build], ["downfield.json", downfield.build]].map(([name, make]) => {
    const file = path.join(OUTPUT, name);
    const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
    return [file, make({ ...input, previous }), previous];
  });
  const [, first, last] = results[0], ids = new Set(first.games.map(game => game.id));
  const places = await venues(schedule.filter(game => ids.has(game.game_id)), { now, previous: Object.fromEntries((last?.games || []).map(game => [game.id, game.venue])) });
  for (const [, result] of results) result.games.forEach(game => { game.venue = places[game.id]; });
  console.log(`Forecasts: ${Object.values(places).filter(place => place.forecast).length} of ${Object.values(places).filter(place => place.kind === "outdoors").length} outdoor games`);
  fs.mkdirSync(OUTPUT, { recursive: true });
  for (const [file, result] of results) {
    fs.writeFileSync(file, `${JSON.stringify(result)}\n`);
    console.log(`${path.basename(file)}: ${result.season} week ${result.week}, ${result.games.length} games, data through week ${result.throughWeek}, ${fs.statSync(file).size} bytes`);
    console.log("Touchdown backtest:", JSON.stringify(result.backtest));
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
