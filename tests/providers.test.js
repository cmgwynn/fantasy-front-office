const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function providers() {
  const sandbox = { window: {} };
  vm.runInNewContext(read("providers.js"), sandbox);
  return sandbox.window.FFOProviders;
}

test("only Sleeper can be connected, and the form selects it without asking", () => {
  const api = providers();
  assert.deepEqual([...api.enabled], ["sleeper"]);
  assert.ok(api.isPaused("espn") && api.isPaused("yahoo") && !api.isPaused("sleeper"));
  assert.ok(!api.isPaused("") && !api.isPaused(null), "No provider is not a paused provider.");
  assert.equal(api.pick("espn"), "sleeper");
  assert.equal(api.pick(""), "sleeper");
  api.enabled = ["sleeper", "espn"];
  assert.equal(api.pick(""), "", "With two providers the visitor chooses.");
  assert.equal(api.pick("espn"), "espn");
});

test("the switch loads before the scripts that read it", () => {
  const html = read("index.html"), at = file => html.indexOf(`<script src="${file}?`);
  assert.ok(at("providers.js") > 0 && at("providers.js") < at("app.js") && at("app.js") < at("gameday.js"));
});

test("Gameday keeps saved ESPN and Yahoo connections but loads only Sleeper", async () => {
  const requests = [], list = { innerHTML: "" };
  const sandbox = {
    URL, URLSearchParams, location: { search: "" }, navigator: {}, setInterval() {}, CustomEvent: class {}, console,
    localStorage: {
      value: JSON.stringify({ version: 1, hidden: [], sources: [
        { type: "sleeper", userId: "u1", username: "me" }, { type: "espn", leagueId: "5", name: "Work" }, { type: "yahoo", leagueId: "y", name: "Old", payload: { teams: [] } }
      ] }),
      getItem(key) { return key.includes("saved-leagues") ? this.value : null; }, setItem(key, value) { if (key.includes("saved-leagues")) this.value = value; }
    },
    window: { FFOUsage: { isAllowed: () => true, mountConnectionChoices() {} }, FFOProviders: providers() },
    document: { addEventListener() {}, dispatchEvent() {}, getElementById: id => id === "connectedSourcesList" ? list : null },
    requestConnectedBetaAccess: async () => true, state: { players: {}, portfolioRosterSelections: {} },
    fetchSleeperWeekProjections: async () => ({}),
    fetchJson: async url => {
      requests.push(String(url));
      if (String(url).endsWith("/state/nfl")) return { season: "2026", display_week: 9, season_type: "regular" };
      if (String(url).includes("/scoreboard")) return { events: [] };
      return [];
    }
  };
  vm.runInNewContext(read("gameday.js"), sandbox);
  const gameday = sandbox.window.FFOGameday;
  await gameday.refresh();
  assert.ok(requests.some(url => url.includes("u1")), "The Sleeper account still loads.");
  assert.ok(!requests.some(url => url.includes("lm-api-reads")), "No ESPN league request is made.");
  assert.ok(gameday.data.leagues.every(league => league.provider === "sleeper"));
  assert.equal(gameday.readStore().sources.length, 3, "Saved connections are not deleted.");
  assert.equal(gameday.activeSources().length, 1);
  assert.equal(list.innerHTML.match(/Paused\. Only Sleeper/g).length, 2);
  assert.equal(list.innerHTML.match(/data-connection-sync/g).length, 1);
});

test("public pages do not offer ESPN or Yahoo leagues", () => {
  const pages = fs.readdirSync(root).filter(file => file.endsWith(".html") && !["espn-fantasy-football-tools.html", "privacy.html", "terms.html", "index.html"].includes(file));
  for (const file of pages) assert.doesNotMatch(read(file), /espn|yahoo/i, file);
  assert.doesNotMatch(read("sitemap.xml"), /espn/);
  assert.match(read("espn-fantasy-football-tools.html"), /name="robots" content="noindex"/);
  assert.doesNotMatch(read("index.html").match(/<head>[\s\S]*<\/head>/)[0], /ESPN|Yahoo/);
});
