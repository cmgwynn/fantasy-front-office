// Stadium type and kickoff forecast for the week's games. Forecasts come from the US National Weather Service,
// whose data is free to use for any purpose. Games outside the US get no forecast.
const HOURS = 3; // a game lasts about three hours
const RETRACTABLE = new Set(["ATL97", "DAL00", "HOU00", "IND00", "PHO00"]);
const PLACES = {
  BAL00: [39.278, -76.623], BOS00: [42.091, -71.264], BUF00: [42.774, -78.787], CAR00: [35.226, -80.853], CHI98: [41.862, -87.617],
  CIN00: [39.095, -84.516], CLE00: [41.506, -81.700], DEN00: [39.744, -105.020], GNB00: [44.501, -88.062], JAX00: [30.324, -81.637],
  KAN00: [39.049, -94.484], MIA00: [25.958, -80.239], NAS00: [36.166, -86.771], NYC01: [40.813, -74.074], PHI00: [39.901, -75.168],
  PIT00: [40.447, -80.016], SEA00: [47.595, -122.332], SFO01: [37.403, -121.970], TAM00: [27.976, -82.503], WAS00: [38.908, -76.864]
};

// The schedule lists kickoffs in US Eastern time.
function kickoffTime(date, time) {
  const guess = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(guess)) return null;
  const eastern = new Date(guess).toLocaleString("en-US", { timeZone: "America/New_York", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const [, month, day, year, hour, minute] = eastern.match(/(\d+)\/(\d+)\/(\d+), (\d+):(\d+)/).map(Number);
  return guess + (guess - Date.UTC(year, month - 1, day, hour % 24, minute));
}

function stadium(game) {
  const kind = ["dome", "closed"].includes(game.roof) ? "dome" : game.roof === "" && RETRACTABLE.has(game.stadium_id) ? "retractable" : ["outdoors", "open"].includes(game.roof) ? "outdoors" : null;
  return { name: game.stadium || "", kind };
}

// periods: the service's hourly forecast. Wind can read "10 mph" or "10 to 15 mph"; the higher number is used.
function summarize(periods, kickoff) {
  const during = periods.filter(period => Date.parse(period.endTime) > kickoff && Date.parse(period.startTime) < kickoff + HOURS * 3600000);
  if (!during.length || Date.parse(during[0].startTime) > kickoff) return null;
  const winds = during.map(period => Math.max(...(String(period.windSpeed).match(/\d+/g) || [0]).map(Number)));
  return { temp: during[0].temperature, wind: Math.round(winds.reduce((sum, wind) => sum + wind, 0) / winds.length),
    rain: Math.max(...during.map(period => Number(period.probabilityOfPrecipitation?.value) || 0)), text: during[0].shortForecast,
    snow: during.some(period => /snow|flurr|sleet|ice/i.test(period.shortForecast)) };
}

async function readJson(url) {
  const response = await fetch(url, { headers: { "User-Agent": "football-game-weather", Accept: "application/geo+json" }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

// games: schedule rows. previous: { game id: venue } from the last build, reused when a forecast cannot be loaded.
async function venues(games, { now = new Date(), previous = {}, load = readJson } = {}) {
  return Object.fromEntries(await Promise.all(games.map(async game => {
    const venue = stadium(game), place = PLACES[game.stadium_id], kickoff = kickoffTime(game.gameday, game.gametime);
    const old = previous[game.game_id]?.forecast || null;
    if (venue.kind !== "outdoors") return [game.game_id, venue];
    if (!place || !kickoff || kickoff < now.getTime()) return [game.game_id, { ...venue, forecast: old }];
    try {
      const point = await load(`https://api.weather.gov/points/${place.join(",")}`);
      const forecast = summarize((await load(point.properties.forecastHourly)).properties.periods, kickoff);
      return [game.game_id, { ...venue, forecast: forecast ? { ...forecast, checkedAt: now.toISOString() } : old }];
    } catch (error) {
      console.warn(`No forecast for ${game.game_id}: ${error.message}`);
      return [game.game_id, { ...venue, forecast: old }];
    }
  })));
}

module.exports = { kickoffTime, stadium, summarize, venues };
