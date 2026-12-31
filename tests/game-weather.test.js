const test = require("node:test");
const assert = require("node:assert/strict");
const { kickoffTime, stadium, summarize, venues } = require("../scripts/game-weather.js");

const hour = (start, fields = {}) => ({ startTime: new Date(start).toISOString(), endTime: new Date(start + 3600000).toISOString(), temperature: 40, windSpeed: "10 mph", probabilityOfPrecipitation: { value: 10 }, shortForecast: "Cloudy", ...fields });
const kickoff = Date.UTC(2027, 0, 3, 18, 0);
const game = { game_id: "g", gameday: "2027-01-03", gametime: "13:00", roof: "outdoors", stadium_id: "CLE00", stadium: "Field" };

test("Eastern kickoff times convert in and out of daylight saving time", () => {
  assert.equal(kickoffTime("2027-01-03", "13:00"), kickoff);
  assert.equal(kickoffTime("2026-10-11", "13:00"), Date.UTC(2026, 9, 11, 17, 0));
  assert.equal(kickoffTime("2026-12-31", "20:15"), Date.UTC(2027, 0, 1, 1, 15));
});

test("roofs are described without guessing whether a retractable one is open", () => {
  assert.equal(stadium({ roof: "", stadium_id: "ATL97" }).kind, "retractable");
  assert.equal(stadium({ roof: "closed", stadium_id: "ATL97" }).kind, "dome");
  assert.equal(stadium({ roof: "", stadium_id: "XXX" }).kind, null);
});

test("the forecast covers the hours of the game only", () => {
  const periods = [hour(kickoff - 3600000, { windSpeed: "50 mph" }), hour(kickoff, { temperature: 30, windSpeed: "15 to 20 mph" }), hour(kickoff + 3600000, { probabilityOfPrecipitation: { value: 70 }, shortForecast: "Snow Showers" }), hour(kickoff + 7200000), hour(kickoff + 10800000, { windSpeed: "50 mph" })];
  assert.deepEqual(summarize(periods, kickoff), { temp: 30, wind: 13, rain: 70, text: "Cloudy", snow: true });
  assert.equal(summarize([hour(kickoff + 3600000)], kickoff), null, "A forecast that starts after kickoff is not used.");
});

test("a failed forecast keeps the last one and never stops the build", async () => {
  const warn = console.warn; console.warn = () => {};
  const old = { temp: 20, wind: 5, rain: 0 }, fail = async () => { throw new Error("down"); };
  const result = await venues([game], { now: new Date(kickoff - 86400000), previous: { g: { forecast: old } }, load: fail });
  console.warn = warn;
  assert.deepEqual(result.g.forecast, old);
  const fresh = await venues([game], { now: new Date(kickoff - 86400000), load: async url => url.includes("/points/") ? { properties: { forecastHourly: "h" } } : { properties: { periods: [hour(kickoff)] } } });
  assert.equal(fresh.g.forecast.temp, 40);
});
