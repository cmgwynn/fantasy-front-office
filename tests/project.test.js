const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("Yahoo import downloads are editable examples linked from provider guidance", () => {
  const json = JSON.parse(read("downloads/yahoo-roster-example.json"));
  assert.ok(json.teams.length > 0 && json.teams[0].players.length > 0);
  assert.equal(json.teams[0].players[0].projectedPoints, 0);
  assert.ok(json.rosterPositions.includes("FLEX"));
  const csv = read("downloads/yahoo-roster-template.csv").trim().split(/\r?\n/);
  assert.ok(csv[0].includes("projected_points") && csv[0].includes("season_ppg"));
  assert.equal(csv[0].split(",").length, csv[1].split(",").length);
  const guide = read("app.js");
  assert.ok(guide.includes("/downloads/yahoo-roster-template.csv"));
  assert.ok(guide.includes("/downloads/yahoo-roster-example.json"));
});

test("browser JavaScript entry points parse", () => {
  for (const file of ["app.js", "scoring.js", "pwa.js", "service-worker.js", "data-fetch.js", "demo-league.js", "league-records.js", "workspace-backup.js", "playoff-simulator.js", "monetization-config.js", "gameday.js", "league-schedule.js", "share-cards.js", "feedback.js", "playoff-results.js", "league-history.js", "playoff-push.js", "waiver-day.js", "pickup-planner.js", "weekly-recap.js", "usage-metrics.js", "release-updates.js"]) {
    const result = spawnSync(process.execPath, ["--check", file], {
      cwd: root,
      encoding: "utf8"
    });

    assert.equal(result.status, 0, `${file} failed syntax validation:\n${result.stderr}`);
  }
});

test("demo league has fictional, unique players and valid starter counts", () => {
  const sandbox = { window: {} };
  vm.runInNewContext(read("demo-league.js"), sandbox);
  const payload = sandbox.window.FFODemo.createDemoLeague();
  assert.equal(payload.teams.length, 4);
  const players = payload.teams.flatMap(team => team.players).concat(payload.freeAgents);
  assert.equal(new Set(players.map(player => player.playerId)).size, players.length);
  assert.ok(players.every(player => player.name.startsWith("Sample ")));
  assert.ok(payload.teams.every(team => team.players.filter(player => player.starter).length === 7));
  assert.equal(payload.freeAgents.length, 4);
  const history = sandbox.window.FFODemo.createDemoHistory();
  assert.equal(history.seasons.length, 2);
  assert.ok(history.source.includes("Fictional"));
});

test("HTML references existing local assets in the expected script order", () => {
  const html = read("index.html");
  const assets = [
    ...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)
  ].map(match => match[1]).filter(asset => !/^(?:[a-z]+:)?\/\//i.test(asset));

  assert.ok(assets.length > 0, "Expected local CSS or JavaScript assets.");
  assert.ok(assets.filter(asset => /\.(?:css|js)\?/.test(asset)).every(asset => asset.endsWith("?v=20261231-roster-waivers-2")), "CSS and JavaScript assets must use the current release version.");
  for (const asset of assets) {
    assert.ok(fs.existsSync(path.join(root, asset.split("?")[0])), `Missing local asset: ${asset}`);
  }

  const configIndex = html.indexOf('<script src="monetization-config.js?');
  const dataFetchIndex = html.indexOf('<script src="data-fetch.js?');
  const demoIndex = html.indexOf('<script src="demo-league.js?');
  const recordsIndex = html.indexOf('<script src="league-records.js?');
  const workspaceIndex = html.indexOf('<script src="workspace-backup.js?');
  const appIndex = html.indexOf('<script src="app.js?');
  const scoringIndex = html.indexOf('<script src="scoring.js?');
  assert.ok(scoringIndex > dataFetchIndex && scoringIndex < appIndex, "Shared scoring must load before app and Gameday.");
  const playoffIndex = html.indexOf('<script src="playoff-simulator.js?');
  assert.ok(configIndex >= 0, "Monetization configuration script is missing.");
  assert.ok(dataFetchIndex > configIndex, "Data-fetch module must load after configuration.");
  assert.ok(demoIndex > dataFetchIndex, "Demo module must load before the app.");
  assert.ok(recordsIndex > demoIndex, "Records module must load after the demo module.");
  assert.ok(workspaceIndex > recordsIndex && appIndex > workspaceIndex, "Workspace must load after records and before the app.");
  assert.ok(playoffIndex > workspaceIndex && appIndex > playoffIndex, "Playoff engine must load before the app.");
  const scheduleIndex = html.indexOf('<script src="league-schedule.js?');
  assert.ok(scheduleIndex > dataFetchIndex && appIndex > scheduleIndex, "League schedule module must load before the app.");
  const shareIndex = html.indexOf('<script src="share-cards.js?');
  assert.ok(shareIndex > dataFetchIndex && appIndex > shareIndex, "Share cards module must load before the app.");
  const pushIndex = html.indexOf('<script src="playoff-push.js?');
  assert.ok(pushIndex > dataFetchIndex && appIndex > pushIndex, "Playoff push module must load before the app.");
  assert.ok(html.indexOf('<script src="feedback.js?') > 0, "Feedback module must be loaded.");
  const waiverDayIndex = html.indexOf('<script src="waiver-day.js?');
  assert.ok(waiverDayIndex > dataFetchIndex && appIndex > waiverDayIndex, "Waiver day module must load before the app.");
  const gamedayIndex = html.indexOf('<script src="gameday.js?');
  assert.ok(gamedayIndex > appIndex, "Gameday must load after the app helpers it reuses.");
  assert.match(html, /data-tab="tab-intel"><svg[^>]*>.*?<span>Gameday<\/span>/s, "Gameday must be a top-level navigation item.");
  assert.doesNotMatch(html, />Across My Leagues</, "The old Across My Leagues label must be removed from navigation.");
});

test("public information pages and footer expose working local links without loading the app", () => {
  const pages = ["index.html", "privacy.html", "terms.html", "contact.html"];
  for (const file of pages) {
    const html = read(file);
    assert.match(html, /<footer class="site-footer" aria-label="Site information">/);
    for (const route of ["privacy", "terms", "contact"]) {
      assert.ok(html.includes(`href="/${route}"`), `${file} must link to ${route}.`);
    }
    for (const [, href] of html.matchAll(/\bhref="([^"]+)"/g)) {
      if (/^(?:https?:|mailto:|#)/.test(href)) continue;
      const route = href.split("?")[0];
      const local = route.replace(/^\//, "");
      const target = route === "/" ? "index.html" : path.extname(local) ? local : `${local}.html`;
      assert.ok(fs.existsSync(path.join(root, target)), `${file} has a missing local link: ${href}`);
    }
    if (file === "index.html") continue;
    assert.match(html, /<html lang="en">/);
    assert.match(html, /name="viewport"/);
    assert.match(html, /<main class="info-content">/);
    assert.match(html, /href="mailto:support@fantasyfo\.com"/);
    assert.match(html, /<!--email_off--><a\b[^>]*href="mailto:support@fantasyfo\.com"[^>]*>support@fantasyfo\.com<\/a><!--\/email_off-->/, "Public contact must not depend on Cloudflare email decoding.");
    assert.match(html, /Chavous Gwynn/);
    assert.match(html, /United States adults aged 18/);
    assert.doesNotMatch(html, /<script\b/, "Information pages must work without app initialization or provider requests.");
    assert.match(html, /styles\.css\?v=20261231-roster-waivers-2/);
  }
  const sandbox = { window: {} };
  vm.runInNewContext(read("monetization-config.js"), sandbox);
  assert.equal(sandbox.window.FFO_MONETIZATION.privacyUrl, "https://fantasyfo.com/privacy");
  assert.equal(sandbox.window.FFO_MONETIZATION.adsense.enabled, false);
  assert.equal(sandbox.window.FFO_MONETIZATION.adsense.consentManagementConfigured, false);
  assert.match(read("privacy.html"), /Cloudflare automatically adds a Web Analytics beacon/);
});

test("side panel extension is downloadable and limited to opening provider pages from fantasyfo.com", () => {
  const html = read("side-panel.html");
  for (const [, href] of html.matchAll(/\bhref="([^"]+)"/g)) {
    if (/^(?:https?:|mailto:|#)/.test(href)) continue;
    const local = href.split("?")[0].replace(/^\//, "");
    const target = local === "" ? "index.html" : path.extname(local) ? local : `${local}.html`;
    assert.ok(fs.existsSync(path.join(root, target)), `side-panel.html has a missing local link: ${href}`);
  }
  assert.match(html, /styles\.css\?v=20261231-roster-waivers-2/);
  assert.match(read("index.html"), /<a id="companionToggle"[^>]*href="\/side-panel"/);
  assert.doesNotMatch(read("app.js"), /window\.open\([^)]*"popup"/, "Provider pages must not open in pop-up windows.");
  const manifest = JSON.parse(read("extension/manifest.json"));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["sidePanel"]);
  assert.deepEqual(manifest.host_permissions, ["https://fantasyfo.com/*"]);
  assert.equal(manifest.homepage_url, "https://fantasyfo.com/side-panel");
  for (const file of [manifest.side_panel.default_path, manifest.background.service_worker, ...Object.values(manifest.icons)]) {
    assert.ok(fs.existsSync(path.join(root, "extension", file)), `Extension file is missing: ${file}`);
  }
  assert.match(read("extension/sidepanel.html"), /src="https:\/\/fantasyfo\.com\/\?view=panel"/);
  const panel = read("extension/sidepanel.js");
  assert.match(panel, /event\.origin !== APP_ORIGIN/);
  assert.match(panel, /sleeper\\\.com/);
});

test("static interface IDs, labels, and tab navigation targets are consistent", () => {
  const html = read("index.html");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  const idSet = new Set(ids);
  const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
  const missingLabelTargets = [...html.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)]
    .map(match => match[1])
    .filter(id => !idSet.has(id));
  const tabIds = new Set([...html.matchAll(/\bid="(tab-[^"]+)"/g)].map(match => match[1]));
  const missingNavTargets = [...html.matchAll(/\bdata-tab="([^"]+)"/g)]
    .map(match => match[1])
    .filter(tab => !tabIds.has(tab));
  const missingMobileTabTargets = [...html.matchAll(/<option\b[^>]*\bvalue="(tab-[^"]+)"/g)]
    .map(match => match[1])
    .filter(tab => !tabIds.has(tab));

  assert.deepEqual(duplicateIds, [], "HTML IDs must be unique.");
  assert.deepEqual(missingLabelTargets, [], "Every explicit label target must exist.");
  assert.deepEqual(missingNavTargets, [], "Every navigation button must target a tab.");
  assert.deepEqual(missingMobileTabTargets, [], "Every mobile navigation option must target a tab.");
  const desktopTargets = [...html.matchAll(/\bdata-tab="([^"]+)"/g)].map(match => match[1]);
  const mobileTargets = [...html.matchAll(/<option\b[^>]*\bvalue="(tab-[^"]+)"/g)].map(match => match[1]);
  assert.deepEqual([...desktopTargets].sort(), [...tabIds].sort(), "Every page must have exactly one desktop navigation entry.");
  // Views that share a menu entry keep a hidden desktop button, and must be reachable from the switch in app.js.
  const sharedViews = [...html.matchAll(/<button class="nav-btn" hidden data-tab="([^"]+)"/g)].map(match => match[1]);
  const families = read("app.js").match(/const TOOL_FAMILIES = \[[\s\S]*?\n\];/)[0];
  const familyTools = [...families.matchAll(/tools: \[(.*)\] \}/g)].map(match => [...match[1].matchAll(/"(tab-[^"]+)"/g)].map(tool => tool[1]));
  assert.deepEqual(familyTools.flatMap(tools => tools.slice(1)).sort(), [...sharedViews].sort(), "Every hidden view must be on a page switch, and nothing else may be hidden.");
  assert.ok(familyTools.every(([entry]) => mobileTargets.includes(entry)), "Each shared entry must be in the menu.");
  assert.deepEqual([...mobileTargets, ...sharedViews].sort(), [...tabIds].sort(), "Mobile and desktop navigation must expose identical pages.");
  assert.equal((html.match(/name="sidebar-section"/g) || []).length, 4, "Only multi-item groups should have disclosure navigation.");
  assert.equal((html.match(/<optgroup label=/g) || []).length, 4, "Mobile navigation must preserve the same four groups.");
  assert.deepEqual([...html.matchAll(/<optgroup label="([^"]+)"/g)].map(match => match[1]), ["My Team", "League", "Players", "Extras"], "Single tools should not have wrapper groups.");
  const groups = [...html.matchAll(/<details class="nav-group[^"]*"[^>]*>[\s\S]*?<\/details>/g)];
  assert.ok(groups.every(([group]) => (group.match(/class="nav-btn"/g) || []).length > 1), "Every collapsible navigation group must contain multiple destinations.");
  assert.match(html, /<button class="nav-btn nav-direct" data-tab="tab-draft">[\s\S]*?<span>Draft Room<\/span><\/button>/, "Draft Room should be a direct destination.");
  for (const label of ["My Roster", "Schedule &amp; Coverage", "Waiver Planner", "Trade Analyzer", "Team Grade", "Playoff Scenarios", "Start/Sit &amp; Matchups", "Power &amp; Grades", "Strength of Schedule"]) {
    assert.ok(html.includes(`>${label}</option>`) || html.includes(`>${label}</button>`), `Navigation should use a clear label for ${label}.`);
  }
  assert.match(html, /<button class="nav-btn nav-direct" data-tab="tab-inbox">/, "GM Inbox must be a direct navigation item.");
  assert.match(html, /<option value="tab-connect" selected>/, "Initial mobile navigation must match the connection page.");
  assert.match(html, /<div id="tab-connect" class="tab-page active">/, "New visitors start in main-area connection setup.");
  assert.match(html, /<div id="tab-roster" class="tab-page">/, "Roster Overview must not start active.");
  assert.doesNotMatch(html, /id="demoLeagueBtn"|data-try-demo|connection-demo|>Explore demo</, "Demo entry points must not appear in the app.");
  assert.match(html, /data-tab="tab-connect"[^>]*>[\s\S]*?<\/button>\s*<\/div>\s*<\/nav>/, "Connect leagues must be the final desktop navigation destination.");
  assert.match(html, /<option value="tab-connect" selected>Connect leagues<\/option>\s*<\/select>/, "Connect leagues must be the final mobile navigation destination.");
  assert.doesNotMatch(html, /tab-workspace|Workspace &amp; Backups|id="(?:saveWorkspaceBtn|exportWorkspaceBtn|restoreWorkspaceBtn)"/, "Manual backup tools must not appear in the app.");
  assert.doesNotMatch(html.slice(0, html.indexOf('<main id="mainContent"')), /id="(?:leagueSelect|teamSelect|weekSelect)"/, "League, team and week selectors belong on the page, not in the header.");
  assert.match(html, /<div id="contextBar" class="context-bar" hidden>[\s\S]*?id="leagueSelect"[\s\S]*?id="teamSelect"[\s\S]*?id="weekSelect"/, "The page context bar must hold the league, team and week selectors.");
});

test("page reload updates connected leagues without manual refresh controls", () => {
  const app = read("app.js");
  assert.doesNotMatch(read("index.html"), /id="(?:retryDataBtn|refresh[^"]*Btn)"|>Refresh analysis</);
  assert.match(app, /await initApp\(true, false, true\);/, "Resuming a league must update player statuses rather than relying solely on the 24-hour cache.");
  assert.match(app, /await initApp\(false, false, true\);/, "A normal page load must also request fresh player statuses.");
  assert.match(app, /const data = await fetchEspnLeague\(league\.leagueId, league\.season\)/, "ESPN refresh must fetch current league data instead of reusing its saved response.");
  assert.match(app, /Yahoo roster data is a file snapshot\. Re-import the file to refresh it\./, "File-import leagues should explain how their data is refreshed.");
  assert.match(app, /markDataSource\("league", error\)/, "League refresh failures should be surfaced in data freshness.");
});

test("phone landscape layout and player chart provide responsive reading affordances", () => {
  const html = read("index.html");
  const css = read("styles.css");
  const app = read("app.js");

  assert.match(css, /@media \(max-width:960px\) and \(orientation:landscape\) and \(max-height:500px\)/, "Phone landscape must use a compact horizontal layout.");
  assert.match(css, /\.body-layout \{ flex-direction:row;/, "Landscape layout must keep navigation beside the content.");
  assert.match(html, /id="analyticsChartHelp"/, "Chart should explain how to read its plotted points.");
  assert.match(html, /class="analytics-chart" role="img"/, "Chart should have an accessible description.");
  assert.match(app, /FFOAnalyticsChart\.draw\(/, "The chart must use the shared layout, which keeps faces and names apart.");
  assert.match(app, /FFOAnalyticsChart\.describe\(/, "The page must explain moved faces, dots and missing players.");
});

test("connected layout and page hierarchy avoid redundant introductory cards", () => {
  const html = read("index.html");
  const app = read("app.js");
  const panels = [...html.matchAll(/<div id="(tab-[^"]+)" class="tab-page(?: active)?">([\s\S]*?)(?=<div id="tab-|<\/main>)/g)];
  assert.equal(panels.length, 21);
  for (const [, id, content] of panels) assert.match(content, /<h2\b/, `${id} must have a proper page heading.`);
  assert.match(html, /<section id="connectionSettings"[^>]*aria-labelledby="connectionSettingsLabel">/);
  assert.doesNotMatch(html.slice(0, html.indexOf('<main id="mainContent"')), /id="(?:connectionSettings|providerSelect|usernameInput|syncBtn)"/, "Sync controls belong in the main area, not the header.");
  assert.match(html, /id="connectionForm"/);
  assert.match(app, /"tab-connect": null/, "Connection setup does not show team/week controls.");
  assert.doesNotMatch(app, /"Your next moves"/, "Inbox must not reintroduce a duplicate introductory banner.");
  assert.doesNotMatch(html + app, /Scoring and projection sources/, "Sources stay out of the way of the tools.");
  assert.ok(html.indexOf('id="scoringCoverage"') > html.indexOf('id="tab-draft"'), "Source caveats remain accessible below every tool.");
  assert.ok(html.indexOf('id="scoringWarning"') < html.indexOf('id="tab-connect"'), "Incomplete scoring is still flagged above the tools.");
  assert.match(html, /<span data-credit-for="tab-cards" hidden> · Data: <a href="https:\/\/github\.com\/nflverse/, "nflverse data requires a visible credit.");
  const footer = html.slice(html.indexOf('<footer class="site-footer"'));
  assert.match(footer, /id="pageNotesToggle" aria-expanded="false" aria-controls="pageNotes"/, "Method notes open from the footer.");
  for (const id of ["leagueHistoryAbout", "recordsStatus", "careerHistoryPanel", "wrappedNotes", "plannerNotes", "playoffNotes", "scheduleNotes", "cardsSource", "scoringCoverage"]) assert.ok(footer.includes(`id="${id}"`), `${id} belongs in the footer notes.`);
  assert.match(read("styles.css"), /\.connection-fields \.account-field \{ grid-column:1; grid-row:2; \}/);
});

test("browser regression harness is wired to the app and includes saved-state coverage", () => {
  const html = read("tests/optimizer-regression.html");
  const appHtml = read("index.html");

  assert.match(html, /src="\.\.\/index\.html\?v=20261231-roster-waivers-2&amp;resume=0"/, "Regression harness must load the current app release without resuming personal snapshots.");
  assert.doesNotMatch(appHtml, /id="loadRecordsBtn"/, "Records must load automatically without a manual refresh button.");
  assert.match(html, /runOptimizerFixtures/, "Regression harness must execute its fixtures.");
  assert.match(html, /Cross-league queue saves to target budget/, "Saved FAAB state should remain covered.");
  assert.match(html, /Newsletter standings movement uses saved issue/, "Saved newsletter state should remain covered.");
  assert.match(appHtml, /id="gmInboxFilter"/, "GM Inbox must provide action filters.");
  assert.match(html, /GM Inbox action filters group recommendation types/, "GM Inbox action categories should remain covered.");
  assert.match(appHtml, /id="tab-compare"/, "Dedicated player comparison must remain accessible.");
  assert.match(html, /Player comparison blocks moves involving kickoff-locked players/, "Player comparison must retain lock regression coverage.");
  assert.match(appHtml, /id="tab-grades"/, "Team grades must remain accessible.");
  assert.match(html, /Team grades use exact documented thresholds/, "Team grade thresholds must retain regression coverage.");
  assert.match(appHtml, /id="draftGrades"/, "Draft review must be available in the Draft Room.");
  assert.match(html, /Draft ADP grades use exact round-value thresholds/, "Draft grade boundaries must remain covered.");
  assert.match(appHtml, /id="tab-planner"/, "Multiweek planning must remain accessible.");
  assert.match(html, /Multiweek planner never counts one player in two starter slots/, "Multiweek slot coverage must remain covered.");
});

test("Inbox integrates a compact recap and keeps recreational tools secondary", () => {
  const html = read("index.html");
  const app = read("app.js");
  assert.doesNotMatch(html, /(?:id|data-tab|value)="tab-newsletter"/, "Newsletter must not remain a duplicate destination.");
  assert.match(html, /<details id="inboxRecap" class="gm-secondary">/, "The recap should be collapsed within Inbox.");
  assert.match(html, /id="gmSchedule"/, "Upcoming coverage belongs alongside decisions.");
  assert.match(app, /matching\.slice\(0, 3\)/, "Only three actions should be shown initially.");
  assert.match(app, /summary: summary\.slice\(0, 3\)/, "Recaps should have at most three highlights.");
  assert.match(app, /leagueRecordsCache\.get\(getLeagueRecordsKey\(league\)\)/, "Recaps must use completed results, not current live scores.");
  assert.match(app, /gmSchedule"\)\?\.addEventListener\("click", handleGMInboxClick\)/, "Schedule shortcuts must actually navigate.");
});

test("navigation provides an accessible content landmark and consistent destination order", () => {
  const html = read("index.html");
  assert.match(html, /<a class="skip-to-tool" href="#mainContent">/, "Keyboard users need a shortcut past navigation.");
  assert.match(html, /<main id="mainContent" class="content-stack" tabindex="-1" aria-label="Current tool">/, "The current tool needs a focusable main landmark.");
  const desktop = [...html.matchAll(/(?<!hidden )data-tab="(tab-[^"]+)"/g)].map(match => match[1]);
  const mobile = [...html.matchAll(/<option value="(tab-[^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(desktop, mobile, "Desktop and mobile destinations should appear in exactly the same order.");
});

test("decision tools use existing destinations and disclose unverified provider data", () => {
  const html = read("index.html");
  assert.equal([...html.matchAll(/class="tab-page(?: active)?"/g)].length, 21);
  assert.match(html, /id="decisionDataStatus"[^>]*role="status"/);
  assert.match(html, /id="gmChecklist"[^>]*aria-label="Game-day checklist"/);
  assert.match(html, /id="optimizerChecklist"[^>]*aria-label="Game-day checklist"/);
  assert.match(html, /provider balance and waiver deadline are not verified/);
  assert.doesNotMatch(html, /<option value="custom">Custom<\/option>|ADP consensus/);
});

test("shared fetch helper reports network, HTTP, JSON, timeout and successful responses", async () => {
  const sandbox = {
    window: {},
    location: { href: "https://fantasy.example/" },
    URL,
    AbortController, AbortSignal, setTimeout, clearTimeout,
    fetch: async () => ({ ok: true, json: async () => ({ ready: true }) })
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(read("data-fetch.js"), context, { filename: "data-fetch.js" });
  const fetchJson = sandbox.window.FFOData.fetchJson;

  assert.deepEqual(await fetchJson("https://api.example/v1/success"), { ready: true });

  sandbox.fetch = async () => ({ ok: false, status: 404 });
  await assert.rejects(fetchJson("https://api.example/v1/missing"), /api\.example returned 404 for \/v1\/missing/);

  sandbox.fetch = async () => { throw vm.runInContext('new TypeError("Failed to fetch")', context); };
  await assert.rejects(fetchJson("https://api.example/v1/offline"), /Request to api\.example\/v1\/offline failed: Failed to fetch/);

  sandbox.fetch = async () => ({ ok: true, json: async () => { throw new SyntaxError("Invalid JSON"); } });
  await assert.rejects(fetchJson("https://api.example/v1/malformed"), /api\.example returned invalid JSON for \/v1\/malformed/);
  let triggerTimeout;
  let timeoutCleared = false;
  sandbox.setTimeout = (callback, delay) => { triggerTimeout = callback; assert.equal(delay, 20000); return 42; };
  sandbox.clearTimeout = id => { timeoutCleared = id === 42; };
  sandbox.fetch = (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  });
  const pendingRequest = fetchJson("https://api.example/v1/hung");
  triggerTimeout();
  await assert.rejects(pendingRequest, /timed out after 20 seconds/);
  assert.equal(timeoutCleared, true);
});

test("standings tab, consolation bracket and tracked-league switching are wired", () => {
  const html = read("index.html");
  const app = read("app.js");
  const gameday = read("gameday.js");
  assert.match(html, /<button class="nav-btn" data-tab="tab-standings">Standings<\/button>/);
  assert.match(html, /<option value="tab-standings">Standings<\/option>/);
  assert.match(html, /id="standingsTbl"/);
  assert.match(html, /id="myLeaguesStandings"/);
  assert.match(html, /id="consolationSection"[^>]*hidden/);
  assert.match(app, /playoffType: Number\.isFinite\(st\.playoff_type\)/);
  assert.match(app, /league\.playoffType === 0\) return "toilet"/);
  assert.match(app, /placementRowHTML\("3rd place game"/);
  assert.match(app, /window\.openTrackedLeague = async function/);
  assert.match(gameday, /data-gameday-manage=/);
  assert.match(gameday, /function computeStanding\(/);
});

test("SEO landing pages, sitemap and robots are consistent and script-free", () => {
  const sitemap = read("sitemap.xml");
  const locs = [...sitemap.matchAll(/<loc>https:\/\/fantasyfo\.com\/([^<]*)<\/loc>/g)].map(m => m[1]);
  assert.ok(locs.includes("") && locs.includes("tools"), "Sitemap must list the home and tools hub pages.");
  for (const slug of locs) {
    const file = slug ? `${slug}.html` : "index.html";
    assert.ok(fs.existsSync(path.join(root, file)), `Sitemap URL /${slug} has no page.`);
  }
  assert.match(read("robots.txt"), /^Sitemap: https:\/\/fantasyfo\.com\/sitemap\.xml$/m);
  assert.match(read("robots.txt"), /^Disallow: \/tests\/$/m);
  const app = read("app.js");
  const landing = locs.filter(slug => slug && read(`${slug}.html`).includes("landing-page"));
  assert.ok(landing.length >= 8, "Expected the tools hub and landing pages in the sitemap.");
  for (const slug of landing) {
    const html = read(`${slug}.html`);
    assert.match(html, /<html lang="en">/);
    assert.ok(html.includes(`<link rel="canonical" href="https://fantasyfo.com/${slug}" />`), `${slug} canonical mismatch.`);
    assert.match(html, /<meta name="description" content="[^"]{60,160}" \/>/, `${slug} needs a 60–160 character description.`);
    assert.match(html, /property="og:image" content="https:\/\/fantasyfo\.com\/icons\/og-image\.jpg"/);
    assert.equal((html.match(/<h1>/g) || []).length, 1, `${slug} must have exactly one h1.`);
    for (const [, attrs] of html.matchAll(/<script\b([^>]*)>/g)) assert.match(attrs, /type="application\/ld\+json"/, `${slug} must not load app scripts.`);
    for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(json);
    for (const [, href] of html.matchAll(/\bhref="([^"]+)"/g)) {
      if (/^(?:https?:|mailto:|#)/.test(href)) continue;
      const [route, query = ""] = href.split("?");
      const local = route.replace(/^\//, "");
      const target = route === "/" ? "index.html" : path.extname(local) ? local : `${local}.html`;
      assert.ok(fs.existsSync(path.join(root, target)), `${slug} has a missing local link: ${href}`);
      const tool = new URLSearchParams(query).get("tool");
      if (tool) assert.match(app, new RegExp(`\\b${tool}: "tab-`), `${slug} links to unknown tool ${tool}.`);
    }
  }
  assert.ok(fs.existsSync(path.join(root, "icons/og-image.jpg")));
  const index = read("index.html");
  assert.match(index, /<meta name="description" content="[^"]{60,160}" \/>/);
  assert.match(index, /<link rel="canonical" href="https:\/\/fantasyfo\.com\/" \/>/);
  assert.match(index, /property="og:image" content="https:\/\/fantasyfo\.com\/icons\/og-image\.jpg"/);
  assert.ok(index.includes('href="/tools"'), "App footer must link to the tools hub.");
  for (const [, json] of index.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(json);
});
