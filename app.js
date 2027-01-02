// ============================================================================
// FANTASY FRONT OFFICE — PROVIDER-NEUTRAL FANTASY FOOTBALL ANALYTICS
// ============================================================================

// Tools that use only the site's own published data, so anyone can open them without a league.
const PUBLIC_TOOLS = new Set(["tab-cards"]);
let connectReturnTab = "";

// 1. Top-Level Tab & Sub-Tab Switcher
// Tools that share one menu entry. The first is the entry; the rest open from the switch at the top of the page.
const TOOL_FAMILIES = [
  { label: "My Roster", tools: [["tab-roster", "This week", "My Roster"], ["tab-opt", "Lineup", "Lineup Optimizer"], ["tab-planner", "Schedule", "Schedule & Coverage"], ["tab-inbox", "GM Inbox", "GM Inbox"]] },
  { label: "Moves", tools: [["tab-waiver", "Waivers", "Waiver Planner"], ["tab-trade", "Trades", "Trade Analyzer"]] },
  { label: "Players", tools: [["tab-cards", "Player cards", "Player Cards"], ["tab-compare", "Start or sit", "Compare Players"], ["tab-weekly-matchups", "Best matchups", "Weekly Matchups"], ["tab-sos", "Schedule ahead", "Strength of Schedule"], ["tab-analytics", "Analytics", "Player Analytics"]] },
  { label: "League", tools: [["tab-standings", "Standings", "Standings"], ["tab-matchup", "Matchup", "Matchup Simulator"], ["tab-bracket", "Playoffs", "Playoff Scenarios"], ["tab-power", "Power", "Power Rankings"], ["tab-grades", "Grades", "Team Grade"], ["tab-records", "History", "League History"]] },
  { label: "Season Wrapped", tools: [["tab-wrapped", "Your season", "Season Wrapped"], ["tab-report", "Draft report card", "Draft Report Card"]] }
];
// A shared menu entry has its own name, so the open view is named from here.
const getViewName = button => TOOL_FAMILIES.flatMap(family => family.tools).find(([id]) => id === button?.dataset?.tab)?.[2] || button?.textContent.trim() || "";
const getToolFamily = tabId => TOOL_FAMILIES.find(family => family.tools.some(([id]) => id === tabId));
const getMenuEntry = tabId => getToolFamily(tabId)?.tools[0][0] || tabId;

function renderToolFamily(tabId) {
  const host = document.getElementById("toolFamily");
  const family = getToolFamily(tabId);
  document.querySelectorAll(".nav-btn.has-active-view").forEach(button => button.classList.remove("has-active-view"));
  if (!host) return;
  // Without a league only Player Cards works, so there is nothing to switch to.
  host.hidden = !family || !state.activeLeague;
  if (!family) return;
  if (family.tools[0][0] !== tabId) document.querySelector(`.nav-btn[data-tab="${family.tools[0][0]}"]`)?.classList.add("has-active-view");
  host.setAttribute("aria-label", family.label);
  host.innerHTML = family.tools.map(([id, label]) => `<button type="button" data-family-tool="${id}" aria-pressed="${id === tabId}">${label}</button>`).join("");
  const pressed = host.querySelector('[aria-pressed="true"]');
  host.scrollLeft = pressed.offsetLeft - (host.clientWidth - pressed.offsetWidth) / 2;
}

document.addEventListener("click", event => {
  const view = event.target.closest("[data-family-tool]");
  if (!view) return;
  const tabId = view.dataset.familyTool;
  document.querySelector(`.nav-btn[data-tab="${tabId}"]`)?.click();
  document.querySelector(`[data-family-tool="${tabId}"]`)?.focus({ preventScroll: true });
});

function activateTab(tabId, { navigate = false, focus = false } = {}) {
  if (tabId !== "tab-connect" && (tabId === "tab-intel" || (state.activeLeague && !state.activeLeague.isDemo)) && !window.FFOUsage?.isAllowed()) {
    showConnectedBetaGate();
    return null;
  }
  if (tabId === "tab-newsletter") {
    tabId = "tab-inbox";
    document.getElementById("inboxRecap").open = true;
  }
  const targetPage = document.getElementById(tabId);
  if (!targetPage?.classList.contains("tab-page")) return null;
  if (tabId === "tab-connect" || (PUBLIC_TOOLS.has(tabId) && !state.activeLeague)) {
    connectedBetaPaused = false;
    document.documentElement.classList.remove("usage-beta-paused");
    const gate = document.getElementById("usageAccessGate");
    if (gate) gate.hidden = true;
  }
  renderDecisionDataStatus();
  const changed = !targetPage.classList.contains("active");
  if (changed) window.FFOUsage?.track("tool_open", { provider: state.activeLeague?.isDemo ? "demo" : state.provider || "none", tool: tabId });
  document.querySelectorAll(".nav-btn").forEach(button => {
    const active = button.dataset.tab === tabId;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  document.querySelectorAll(".tab-page").forEach(page => page.classList.toggle("active", page.id === tabId));
  updatePageNotes();
  const mobileTabSelect = document.getElementById("mobileTabSelect");
  if (mobileTabSelect) mobileTabSelect.value = getMenuEntry(tabId);
  renderToolFamily(tabId);
  document.querySelectorAll("[data-phone-tab]").forEach(button => {
    if (button.dataset.phoneTab === getMenuEntry(tabId)) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  const activeButton = document.querySelector(".nav-btn.active");
  targetPage.setAttribute("tabindex", "-1");
  targetPage.setAttribute("aria-label", getViewName(activeButton) || "Current tool");
  if (navigate && changed) {
    const content = document.getElementById("mainContent");
    content.scrollTop = 0;
    targetPage.scrollTop = 0;
    const sidebar = document.querySelector(".sidebar");
    const mobile = getComputedStyle(document.getElementById("mobileTabSelect")).display !== "none";
    const landscape = matchMedia("(orientation:landscape) and (max-height:500px)").matches;
    const offset = mobile && !landscape ? sidebar.getBoundingClientRect().height + 20 : 16;
    const top = content.getBoundingClientRect().top;
    if (top < offset) window.scrollBy({ top: top - offset, behavior: "instant" });
    if (focus) targetPage.focus({ preventScroll: true });
    if (!mobile && activeButton) {
      const bounds = sidebar.getBoundingClientRect(), buttonBounds = document.querySelector(`.nav-btn[data-tab="${getMenuEntry(tabId)}"]`).getBoundingClientRect();
      if (buttonBounds.bottom > bounds.bottom) sidebar.scrollTop += buttonBounds.bottom - bounds.bottom + 12;
      else if (buttonBounds.top < bounds.top) sidebar.scrollTop -= bounds.top - buttonBounds.top + 12;
    }
  }
  if (tabId === "tab-records") {
    loadLeagueRecords();
    window.FFOHistory?.load();
  }
  if (tabId === "tab-draft") {
    ensureWeeklyMatchups().then(() => { if (targetPage.classList.contains("active")) renderDraftRoom(); });
    openLiveDraft();
  }
  if (tabId === "tab-wrapped") FFOWrapped.load();
  if (tabId === "tab-report") FFODraftReport.load();
  if (tabId === "tab-power") ensurePowerTrajectory();
  if (tabId === "tab-bracket") ensurePlayoffForecast();
  if (tabId === "tab-intel") window.FFOGameday?.activate();
  if (tabId === "tab-standings") renderStandingsTab();
  if (tabId === "tab-trade") renderTradeWindow();
  if (tabId === "tab-trade" && changed && isTradeDatabaseOpen()) scheduleTradeDatabaseRender();
  if (tabId === "tab-trade" && changed) scheduleTradeFinderRender();
  if (ROSTER_TOOLS.has(tabId)) checkRosterChanges(ROSTER_REOPEN_MS);
  refreshLiveInputs();
  refreshLiveScores();
  if (tabId === "tab-roster") { renderRosterLineup(); renderRosterWaivers(); }
  if (tabId === "tab-waiver") { window.FFOPickups?.render(); window.FFOWaiverDay?.render(); }
  renderDecisionDataStatus();
  renderContextBar();
  rememberWorkspaceSelection();
  updateCompanionProviderControls();
  return targetPage;
}

document.addEventListener("keydown", event => {
  const more = document.querySelector(".header-more");
  if (event.key === "Escape" && more?.getAttribute("aria-expanded") === "true") {
    more.setAttribute("aria-expanded", "false");
    more.closest(".header-utilities").classList.remove("is-open");
    more.focus();
  }
});

document.addEventListener("click", e => {
  const more = document.querySelector(".header-more");
  if (e.target.closest(".header-more")) {
    const expanded = more.getAttribute("aria-expanded") !== "true";
    more.setAttribute("aria-expanded", String(expanded));
    more.closest(".header-utilities").classList.toggle("is-open", expanded);
    return;
  }
  if (more && !e.target.closest(".header-utilities")) {
    more.setAttribute("aria-expanded", "false");
    more.closest(".header-utilities").classList.remove("is-open");
  }
  if (e.target.closest("[data-review-first-lineup]")) {
    document.getElementById("connectionWelcome").hidden = true;
    document.querySelector('.nav-btn[data-tab="tab-opt"]').click();
    return;
  }
  if (e.target.closest("[data-dismiss-welcome]")) {
    document.getElementById("connectionWelcome").hidden = true;
    return;
  }
  if (e.target.closest("[data-refresh-connections]")) {
    window.FFOGameday?.refresh({ force: true });
    return;
  }
  const savedConnection = e.target.closest("[data-connection-sync]");
  if (savedConnection) {
    const source = window.FFOGameday.readStore().sources.find(item => FFOGameday.sourceKey(item) === savedConnection.dataset.connectionSync);
    if (!source) { setStatus("This saved connection is no longer available. Add it again."); return; }
    if (source.type === "yahoo" && !source.payload) { setStatus("The Yahoo file was not retained in browser storage. Re-import the file to open this league."); return; }
    document.getElementById("providerSelect").value = source.type;
    document.getElementById("usernameInput").value = source.type === "sleeper" ? source.username || source.userId : source.leagueId;
    updateProviderControls();
    if (source.type === "yahoo") importYahooRosterFile(new File([JSON.stringify(source.payload)], "saved-roster.json", { type: "application/json" }));
    else syncUserAccount({ season: source.season || state.season });
    return;
  }
  const publicTool = e.target.closest("[data-open-tool]");
  if (publicTool) {
    document.querySelector(`.sidebar .nav-btn[data-tab="${publicTool.dataset.openTool}"]`).click();
    return;
  }
  if (e.target.closest("[data-open-connections]")) {
    connectReturnTab = e.target.closest("[data-return-tool]")?.dataset.returnTool || "";
    activateTab("tab-connect", { navigate: true, focus: true });
    return;
  }
  if (e.target.closest("[data-open-gameday]")) {
    activateTab("tab-intel", { navigate: true, focus: true });
    return;
  }
  const sortButton = e.target.closest(".th-sort[data-sort-table]");
  if (sortButton) {
    handleTableSortClick(sortButton);
    return;
  }
  const compareButton = e.target.closest("[data-compare-a]");
  if (compareButton) {
    openPlayerComparison(compareButton.dataset.compareA, compareButton.dataset.compareB);
    return;
  }
  const navBtn = e.target.closest(".nav-btn");
  if (navBtn && navBtn.dataset.tab) {
    if (e.isTrusted || connectionSyncBusy) rememberNavChoice(navBtn.dataset.tab);
    if (connectionSyncBusy) return;
    const targetPage = activateTab(navBtn.dataset.tab, { navigate: true, focus: e.detail === 0 && document.activeElement !== document.getElementById("mobileTabSelect") });
    if (navBtn.dataset.tab === "tab-draft") {
      document.querySelector(".content-stack")?.scrollTo({ top: 0, behavior: "instant" });
      targetPage?.scrollTo({ top: 0, behavior: "instant" });
      const draftHistory = document.getElementById("draftHistoryWrap");
      if (draftHistory) {
        draftHistory.dataset.userScrolled = "";
        draftHistory.scrollTop = 0;
      }
    }
    switch (navBtn.dataset.tab) {
      case "tab-roster": refreshRosterGames(); break;
      case "tab-power": drawPowerChart(); break;
      case "tab-grades": renderTeamGrades(); break;
      case "tab-planner": renderRosterPlanner(); break;
      case "tab-waiver": drawWaiverChart(); break;
      case "tab-analytics": drawSingleAnalyticsChart(); break;
      case "tab-weekly-matchups": renderWeeklyMatchups(); ensureWeeklyMatchups(); break;
      case "tab-cards": ensurePlayerCards(); break;
      case "tab-compare":
        renderPlayerComparison();
        ensureWeeklyMatchups();
        refreshGameDaySchedule().then(() => {
          if (document.getElementById("tab-compare")?.classList.contains("active")) renderPlayerComparison(false);
        });

        break;
      case "tab-sos": renderSosTab(); break;
      case "tab-bracket": renderPlayoffBracketTab(); break;
      case "tab-draft": renderDraftRoom(); break;
      case "tab-opt": {
        const managerIndex = parseInt(document.getElementById("teamSelect")?.value || "0", 10);
        renderOptimizerTab(managerIndex);
        refreshGameDaySchedule().then(() => {
          if (document.getElementById("tab-opt")?.classList.contains("active")) {
            renderOptimizerTab(parseInt(document.getElementById("teamSelect")?.value || "0", 10));
          }
        });
        break;
      }
      case "tab-intel": renderLeagueIntelTab(); break;
      case "tab-inbox": renderGMInbox(); break;
    }
    return;
  }

  const segBtn = e.target.closest(".seg-btn");
  if (segBtn && segBtn.dataset.tmode !== undefined) {
    switchTradeMode(parseInt(segBtn.dataset.tmode, 10));
    return;
  }

  const sosBtn = e.target.closest(".sos-mode-btn");
  if (sosBtn && sosBtn.dataset.sosmode) {
    document.querySelectorAll(".sos-mode-btn").forEach(b => b.classList.remove("active"));
    sosBtn.classList.add("active");
    state.sosWindowMode = sosBtn.dataset.sosmode;
    renderSosTab();
  }
});

// 2. Constants & State
const NFL_TEAMS = ["ari","atl","bal","buf","car","chi","cin","cle","dal","den","det","gb","hou","ind","jax","kc","lv","lac","lar","mia","min","ne","no","nyg","nyj","phi","pit","sf","sea","tb","ten","was"];
const NFL_TEAM_NAMES = {
  ARI:"Arizona Cardinals", ATL:"Atlanta Falcons", BAL:"Baltimore Ravens", BUF:"Buffalo Bills",
  CAR:"Carolina Panthers", CHI:"Chicago Bears", CIN:"Cincinnati Bengals", CLE:"Cleveland Browns",
  DAL:"Dallas Cowboys", DEN:"Denver Broncos", DET:"Detroit Lions", GB:"Green Bay Packers",
  HOU:"Houston Texans", IND:"Indianapolis Colts", JAX:"Jacksonville Jaguars", KC:"Kansas City Chiefs",
  LV:"Las Vegas Raiders", LAC:"Los Angeles Chargers", LAR:"Los Angeles Rams", MIA:"Miami Dolphins",
  MIN:"Minnesota Vikings", NE:"New England Patriots", NO:"New Orleans Saints", NYG:"New York Giants",
  NYJ:"New York Jets", PHI:"Philadelphia Eagles", PIT:"Pittsburgh Steelers", SF:"San Francisco 49ers",
  SEA:"Seattle Seahawks", TB:"Tampa Bay Buccaneers", TEN:"Tennessee Titans", WAS:"Washington Commanders"
};
const ESPN_TEAM_CODES = { 1:"ATL", 2:"BUF", 3:"CHI", 4:"CIN", 5:"CLE", 6:"DAL", 7:"DEN", 8:"DET", 9:"GB", 10:"TEN", 11:"IND", 12:"KC", 13:"LV", 14:"LAR", 15:"MIA", 16:"MIN", 17:"NE", 18:"NO", 19:"NYG", 20:"NYJ", 21:"PHI", 22:"ARI", 23:"PIT", 24:"LAC", 25:"SF", 26:"SEA", 27:"TB", 28:"WAS", 29:"CAR", 30:"JAX", 33:"BAL", 34:"HOU" };
const ESPN_POSITION_CODES = { 1:"QB", 2:"RB", 3:"WR", 4:"TE", 5:"K", 16:"DEF" };
const ESPN_PLAYER_TO_INTERNAL_ID = new Map();
const DOME_TEAMS = new Set(["ARI","ATL","DAL","DET","HOU","IND","LAC","LAR","LV","MIN","NO"]);
// The NFL season keeps its starting year through the January playoffs and February.
function getCalendarNflSeason(date = new Date()) {
  return String(date.getMonth() < 2 ? date.getFullYear() - 1 : date.getFullYear());
}
const DEFAULT_SEASON = getCalendarNflSeason();
const normalizeTeamCode = (team) => {
  if (!team) return "";
  let code = String(team).toUpperCase().trim();
  if (code === "JAC") code = "JAX"; if (code === "WSH") code = "WAS"; if (code === "LA") code = "LAR";
  return code;
};
const DEFAULT_BYE_WEEKS = {
  CAR:5, KC:5, CIN:6, DET:6, MIA:6, MIN:6, BUF:7, JAX:7, LAC:7, WAS:7,
  HOU:8, NO:8, NYG:8, SF:8, PIT:9, TEN:9, CHI:10, DEN:10, PHI:10, TB:10,
  ATL:11, CLE:11, GB:11, LAR:11, LA:11, NE:11, SEA:11, BAL:13, IND:13, LV:13, NYJ:13, ARI:14, DAL:14
};
const SEASON_BYE_CACHE = {};
const SEASON_SCHEDULE_CACHE = {};
const plannerScheduleSources = new Map();
function getSeasonKey(seasonYear) {
  return String(seasonYear || state.season || DEFAULT_SEASON || new Date().getFullYear());
}
function getSeasonScheduleContext(seasonYear) {
  const key = getSeasonKey(seasonYear);
  if (!SEASON_SCHEDULE_CACHE[key]) {
    SEASON_SCHEDULE_CACHE[key] = (() => {
      const sched = {};
      Object.keys(NFL_TEAM_NAMES).forEach(t => sched[t] = {});
      const fullSeasonPairs = {
        1: [["NE","SEA"],["SF","LAR"],["ATL","PIT"],["BAL","IND"],["BUF","HOU"],["CHI","CAR"],["CLE","JAX"],["NO","DET"],["NYJ","TEN"],["TB","CIN"],["ARI","LAC"],["GB","MIN"],["MIA","LV"],["WAS","PHI"],["DAL","NYG"],["DEN","KC"]],
        2: [["DET","BUF"],["CAR","ATL"],["CIN","HOU"],["CLE","TB"],["GB","NYJ"],["MIN","CHI"],["NO","BAL"],["PHI","TEN"],["PIT","NE"],["JAX","DEN"],["LV","LAC"],["MIA","SF"],["SEA","ARI"],["WAS","DAL"],["IND","KC"],["NYG","LAR"]],
        3: [["ATL","GB"],["CAR","CLE"],["CIN","PIT"],["HOU","IND"],["KC","MIA"],["LAC","BUF"],["NE","JAX"],["NYJ","DET"],["SEA","WAS"],["TEN","NYG"],["ARI","SF"],["MIN","TB"],["BAL","DAL"],["LV","NO"],["LAR","DEN"],["PHI","CHI"]],
        4: [["PIT","CLE"],["IND","WAS"],["ARI","NYG"],["DAL","HOU"],["GB","TB"],["JAX","CIN"],["LAR","PHI"],["NE","BUF"],["NYJ","CHI"],["TEN","BAL"],["MIA","MIN"],["DEN","SF"],["KC","LV"],["LAC","SEA"],["DET","CAR"],["ATL","NO"]],
        5: [["TB","DAL"],["PHI","JAX"],["NYG","WAS"],["CLE","NYJ"],["IND","PIT"],["HOU","TEN"],["MIN","NO"],["LV","NE"],["CIN","MIA"],["CHI","GB"],["DEN","LAC"],["DET","ARI"],["SF","SEA"],["BAL","ATL"],["BUF","LAR"]],
        6: [["SEA","DEN"],["HOU","JAX"],["NYJ","NE"],["CAR","PHI"],["PIT","TB"],["BAL","CLE"],["CHI","ATL"],["NO","NYG"],["TEN","IND"],["ARI","LAR"],["LAC","KC"],["BUF","LV"],["DAL","GB"],["WAS","SF"]],
        7: [["NE","CHI"],["PIT","NO"],["TB","CAR"],["MIA","NYJ"],["NYG","HOU"],["CIN","BAL"],["CLE","TEN"],["IND","MIN"],["SF","ATL"],["DEN","ARI"],["GB","DET"],["LAR","LV"],["KC","SEA"],["DAL","PHI"]],
        8: [["CAR","GB"],["TEN","CIN"],["IND","JAX"],["CLE","PIT"],["BAL","BUF"],["ATL","TB"],["MIN","DET"],["LV","NYJ"],["KC","DEN"],["NE","MIA"],["PHI","WAS"],["CHI","SEA"],["ARI","DAL"],["LAR","LAC"]],
        9: [["JAX","BAL"],["CIN","ATL"],["NYJ","KC"],["CLE","NO"],["DEN","CAR"],["DAL","IND"],["DET","MIA"],["GB","NE"],["ARI","SEA"],["TB","CHI"],["BUF","MIN"],["HOU","NYG"],["SF","LAR"],["LV","LAC"]],
        10:[["WAS","NYG"],["NE","DET"],["BUF","NYJ"],["MIA","IND"],["KC","ATL"],["MIN","GB"],["JAX","TEN"],["PIT","CIN"],["LAC","BAL"],["LAR","ARI"],["SEA","LV"],["SF","DAL"],["NO","CAR"],["HOU","CLE"]],
        11:[["IND","HOU"],["MIA","BUF"],["BAL","CAR"],["NO","CHI"],["TEN","DAL"],["TB","DET"],["ARI","KC"],["JAX","NYG"],["NYJ","LAC"],["LV","DEN"],["PIT","PHI"],["MIN","SF"],["CIN","WAS"]],
        12:[["GB","LAR"],["CHI","DET"],["PHI","DAL"],["KC","BUF"],["DEN","PIT"],["NO","CIN"],["LV","CLE"],["BAL","HOU"],["WAS","ARI"],["SEA","SF"],["NE","LAC"],["CAR","TB"],["NYJ","MIA"],["TEN","JAX"],["MIN","ATL"],["IND","NYG"]],
        13:[["KC","LAR"],["HOU","PIT"],["DAL","SEA"],["SF","NYG"],["GB","NO"],["JAX","CHI"],["PHI","ARI"],["MIA","DEN"],["CAR","MIN"],["BUF","NE"],["CLE","TEN"],["TB","ATL"],["DET","WAS"],["CIN","LAC"]],
        14:[["MIN","NE"],["BUF","GB"],["PIT","JAX"],["IND","PHI"],["TB","BAL"],["NO","CAR"],["ATL","CLE"],["TEN","DET"],["CHI","MIA"],["LAC","LV"],["KC","CIN"],["LAR","SF"],["NYG","SEA"],["DEN","HOU"],["NYJ","WAS"]],
        15:[["SF","LAC"],["DAL","LAR"],["CIN","CAR"],["CHI","BUF"],["ATL","WAS"],["DET","MIN"],["NO","TB"],["SEA","PHI"],["NE","KC"],["CLE","NYG"],["IND","TEN"],["MIA","GB"],["BAL","PIT"],["JAX","HOU"],["NYJ","ARI"],["DEN","LV"]],
        16:[["CIN","IND"],["JAX","DAL"],["NYG","DET"],["LAR","SEA"],["SF","KC"],["ATL","TB"],["WAS","MIN"],["GB","CHI"],["ARI","NO"],["LAC","MIA"],["BUF","DEN"],["TEN","LV"],["NE","NYJ"],["CLE","BAL"],["HOU","PHI"],["CAR","PIT"]],
        17:[["BAL","CIN"],["DET","CHI"],["WAS","JAX"],["NYG","DAL"],["NO","ATL"],["LAR","TB"],["KC","LAC"],["PHI","SF"],["LV","ARI"],["BUF","MIA"],["MIN","NYJ"],["DEN","NE"],["SEA","CAR"],["HOU","GB"],["PIT","TEN"],["IND","CLE"]],
        18:[["SEA","LAR"],["ARI","SF"],["DAL","WAS"],["PHI","NYG"],["CHI","GB"],["DET","MIN"],["TB","ATL"],["CAR","NO"],["PIT","BAL"],["CIN","CLE"],["HOU","IND"],["JAX","TEN"],["BUF","NE"],["MIA","NYJ"],["KC","LV"],["DEN","LAC"]]
      };
      for (const [wkStr, pairs] of Object.entries(fullSeasonPairs)) {
        const wk = parseInt(wkStr, 10);
        pairs.forEach(([away, home]) => {
          if (DEFAULT_BYE_WEEKS[away] !== wk && DEFAULT_BYE_WEEKS[home] !== wk) {
            sched[away][wk] = { opp: home, isHome: false };
            sched[home][wk] = { opp: away, isHome: true };
          }
        });
      }
      return sched;
    })();
  }
  if (!SEASON_BYE_CACHE[key]) {
    SEASON_BYE_CACHE[key] = { ...DEFAULT_BYE_WEEKS };
    SEASON_BYE_CACHE[key].LA = SEASON_BYE_CACHE[key].LAR || 0;
  }
  return { schedule: SEASON_SCHEDULE_CACHE[key], byes: SEASON_BYE_CACHE[key] };
}
const currentSeasonContext = getSeasonScheduleContext(DEFAULT_SEASON);
const CURRENT_NFL_SCHEDULE = currentSeasonContext.schedule;
const CURRENT_BYE_WEEKS = currentSeasonContext.byes;
const SEASON_DVP_CACHE = {};

function refreshSeasonDerivedState(seasonYear) {
  const key = getSeasonKey(seasonYear);
  const context = getSeasonScheduleContext(key);
  Object.keys(NFL_TEAM_NAMES).forEach(team => {
    CURRENT_NFL_SCHEDULE[team] = context.schedule[team] || {};
    CURRENT_BYE_WEEKS[team] = context.byes[team] || 0;
  });
  CURRENT_BYE_WEEKS.LA = CURRENT_BYE_WEEKS.LAR || 0;
  CURRENT_DVP_RANKS = getDvpRanksForSeason(key);
}

const state = {
  season: DEFAULT_SEASON,
  week: 1, weekSelectionExplicit: false, userId: "", leagues: [], activeLeague: null,
  provider: "", portfolioRosterSelections: {}, managerTendencies: [],
  currentMatchups: [], currentMatchupsKey: "", currentMatchupsCheckedAt: 0, livePlayerPoints: {}, currentNflWeek: 0, gameDayByTeam: {}, gameDayScheduleKey: "", gameDayScheduleCheckedAt: 0, gameDayScheduleAvailable: false, historicalRows: [], historicalSeasons: [], weeklyReportText: "",
  players: {}, rawProj: {}, rawStats: {}, managers: [],
  tradeSideA: [], tradeSideB: [], dbTrades: [], waiverTargets: [],
  weakestPosByTeam: {}, sosWindowMode: "NEXT4", bracketOverrides: {}, bracketSeedMode: "CURRENT", playoffView: "bracket",
  dataFreshness: { season: 0, schedule: 0, players: 0, stats: 0, projections: 0, account: 0, matchups: 0, league: 0 }, dataErrors: {}
};
const portfolioState = { rostersByLeague: new Map(), loading: false };
const gmOutcomeCache = new Map();
const leagueRecordsCache = new Map();
// Weekly Sleeper lineups behind the verified results, kept in memory only for Season Wrapped.
const sleeperWeekRows = new Map();
let sleeperNflStateCache = { data: null, checkedAt: 0 };
const playerAlertState = { loaded: false, watchlist: [], events: [], snapshots: {} };
const DEFAULT_DRAFT_SETTINGS = { type: "redraft", teams: 12, slot: 6, rounds: 15, scoring: "ppr", rosterFormat: "standard", opponentStrategy: "adp", dynastyYears: 3, keeperSlots: 2, keeperYears: 2 };
const draftState = {
  settings: { ...DEFAULT_DRAFT_SETTINGS },
  userPicks: [], adpByName: {}, keepers: [], loadedSessionKey: ""
};
let draftCompanion = { mode: "practice", manualPicks: [], livePicks: [], liveSettings: null, draftId: "", status: "", checkedAt: 0 };
let draftLivePolling = null;
let draftLiveLoadVersion = 0;
let draftLiveBusy = false;
let draftLiveFollowing = false;
let draftLiveFailures = 0;
let draftLiveTrades = { draftId: "", at: 0, rows: [] };
let draftAutoChecked = "";
// Sleeper's season-long draft positions and projections, one entry per season.
const draftSeasonRows = new Map();
// Games missed through injury, by Sleeper player ID. Advice works without it.
let draftMissedGames = null;
const faabState = { budget: 100, weeksRemaining: 12, strategy: "balanced", claims: [], loadedKey: "" };
const weeklyMatchupLoads = new Map();
const weeklyMatchupData = new Map();

let dbSortKey = "rankScore", dbSortDir = -1;
let tradeHistoryStatus = { key: "", loading: false, errors: [], coverage: "" };
let tradeHistoryRequest = 0;
let tradeIdeasCache = { key: "", offers: [] };
let tradeDatabaseRenderRequest = 0;
let finderSortKey = "Composite", finderSortDir = -1;
let analyticsSortDir = -1;

// 3. Team Logo Preloader
const logoImgCache = {};
let logoRedrawTimer = null;
function scheduleLogoRedraw() {
  if (logoRedrawTimer) return;
  logoRedrawTimer = setTimeout(() => {
    logoRedrawTimer = null;
    if (document.getElementById("tab-analytics")?.classList.contains("active")) drawSingleAnalyticsChart();
  }, 60);
}
NFL_TEAMS.forEach(t => {
  const img = new Image();
  img.onload = scheduleLogoRedraw;
  img.src = `https://sleepercdn.com/images/team_logos/nfl/${t}.png`;
  logoImgCache[t] = img;
});
function getTeamLogoImage(team) {
  if (!team || team === "FA") return null;
  let k = team.toLowerCase().trim();
  if (k === "jac") k = "jax"; if (k === "la") k = "lar"; if (k === "wsh") k = "was";
  if (!logoImgCache[k]) {
    const img = new Image(); img.onload = scheduleLogoRedraw;
    img.src = `https://sleepercdn.com/images/team_logos/nfl/${k}.png`;
    logoImgCache[k] = img;
  }
  return logoImgCache[k];
}

// 4. Schedule, Dynamic Season Sync & DvP Rankings
const DEFAULT_DVP_RANKS = (() => {
  const orderedByPos = {
    RB: ["JAX","TB","HOU","ATL","MIN","NE","KC","WAS","SEA","CHI","SF","BAL","PIT","DET","BUF","MIA","TEN","CLE","PHI","NYJ","LAC","CIN","ARI","NYG","GB","LAR","IND","DEN","LV","NO","CAR","DAL"],
    QB: ["MIN","GB","SEA","DEN","HOU","PIT","CLE","SF","NYJ","BAL","KC","PHI","LAC","CHI","BUF","NE","NO","MIA","ATL","NYG","TEN","IND","LV","ARI","CIN","LAR","CAR","TB","JAX","DAL","WAS","DET"],
    WR: ["DEN","NYJ","HOU","CLE","KC","CHI","SF","PHI","SEA","GB","PIT","NE","LAC","BUF","MIA","NO","IND","ATL","TEN","LV","NYG","CIN","ARI","TB","CAR","DAL","LAR","BAL","JAX","MIN","WAS","DET"],
    TE: ["CLE","SF","PIT","NE","HOU","SEA","DEN","PHI","MIN","NYJ","DAL","CHI","BUF","GB","LAC","BAL","TB","MIA","NO","NYG","LAR","WAS","JAX","TEN","ATL","DET","ARI","IND","CAR","KC","CIN","LV"],
    DEF:["DET","BAL","SF","BUF","KC","GB","CIN","PHI","HOU","DAL","ATL","LAR","TB","SEA","MIN","WAS","LAC","ARI","IND","JAX","CHI","NO","PIT","DEN","NYJ","LV","NE","CAR","NYG","CLE","MIA","TEN"]
  };
  const map = {};
  for (const [pos, arr] of Object.entries(orderedByPos)) {
    map[pos] = {};
    arr.forEach((team, idx) => { map[pos][team] = idx + 1; });
  }
  return map;
})();
let CURRENT_DVP_RANKS = DEFAULT_DVP_RANKS;

function getDvpRanksForSeason(seasonYear) {
  const key = getSeasonKey(seasonYear);
  if (!SEASON_DVP_CACHE[key]) {
    SEASON_DVP_CACHE[key] = JSON.parse(JSON.stringify(DEFAULT_DVP_RANKS));
  }
  return SEASON_DVP_CACHE[key];
}

const ANALYTICS_CONFIGS = {
  QB: [
    { title: "Model Value vs. Weekly Projection", xKey: "projectedPoints", yKey: "baseValue", xLbl: "Weekly projected points", yLbl: "Model player value" },
    { title: "Passing Production vs. Fantasy Output", xKey: "passYdsPerGame", yKey: "seasonPpg", xLbl: "Passing yards per game", yLbl: "Season fantasy points per game" },
    { title: "Passing Efficiency: CPOE vs. EPA", xKey: "cpoeVal", yKey: "epaPerPlay", xLbl: "Completion % over expected", yLbl: "Expected points added per play" }
  ],
  RB: [
    { title: "Model Value vs. Weekly Projection", xKey: "projectedPoints", yKey: "baseValue", xLbl: "Weekly projected points", yLbl: "Model player value" },
    { title: "Touch Opportunity vs. Fantasy Output", xKey: "touchesPerGame", yKey: "seasonPpg", xLbl: "Touches per game", yLbl: "Season fantasy points per game" },
    { title: "Scoring-Opportunity Upside", xKey: "goldTouchesPerGame", yKey: "vorpScore", xLbl: "Red-zone touches per game", yLbl: "Value over replacement" }
  ],
  WR: [
    { title: "Model Value vs. Weekly Projection", xKey: "projectedPoints", yKey: "baseValue", xLbl: "Weekly projected points", yLbl: "Model player value" },
    { title: "Target Volume vs. Fantasy Output", xKey: "targetsPerGame", yKey: "seasonPpg", xLbl: "Targets per game", yLbl: "Season fantasy points per game" },
    { title: "Route Efficiency: TPRR vs. YPRR", xKey: "tprrPct", yKey: "yprrVal", xLbl: "Targets per route run (%)", yLbl: "Yards per route run" }
  ],
  TE: [
    { title: "Model Value vs. Weekly Projection", xKey: "projectedPoints", yKey: "baseValue", xLbl: "Weekly projected points", yLbl: "Model player value" },
    { title: "Target Volume vs. Fantasy Output", xKey: "targetsPerGame", yKey: "seasonPpg", xLbl: "Targets per game", yLbl: "Season fantasy points per game" },
    { title: "Route Participation vs. Target Rate", xKey: "snapSharePct", yKey: "tprrPct", xLbl: "Snap share (%)", yLbl: "Targets per route run (%)" }
  ],
  DEF: [
    { title: "Model Value vs. Weekly Projection", xKey: "projectedPoints", yKey: "baseValue", xLbl: "Weekly projected points", yLbl: "Model player value" },
    { title: "Disruption vs. Fantasy Output", xKey: "defPlaysPerGame", yKey: "seasonPpg", xLbl: "Sacks + takeaways per game", yLbl: "Season fantasy points per game" },
    { title: "Sacks vs. Takeaways", xKey: "sacksPerGame", yKey: "takeawaysPerGame", xLbl: "Sacks per game", yLbl: "Takeaways per game" }
  ]
};

function openPlayerCacheDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("FantasyFrontOfficeCacheV1", 1);
    req.onupgradeneeded = e => e.target.result.createObjectStore("kv");
    req.onsuccess = e => resolve(e.target.result);
    req.onerror = () => reject();
  });
}
// Sleeper serves the player list from a ten-minute cache, so asking again sooner returns the same 2.6 MB file.
const PLAYER_FEED_TTL_MS = 600000;
async function getCachedPlayers(maxAgeMs = 86400000) {
  try {
    const db = await openPlayerCacheDB();
    return new Promise(res => {
      const tx = db.transaction("kv", "readonly").objectStore("kv").get("nfl_players_v1");
      tx.onsuccess = () => {
        const d = tx.result;
        if (d && Date.now() - d.ts < maxAgeMs) { markDataSource("players", null, d.ts); res(d.payload); }
        else res(null);
      };
      tx.onerror = () => res(null);
    });
  } catch { return null; }
}
async function setCachedPlayers(payload) {
  try {
    const db = await openPlayerCacheDB();
    const tx = db.transaction("kv", "readwrite");
    const ts = Date.now();
    tx.objectStore("kv").put({ ts, payload }, "nfl_players_v1");
    markDataSource("players", null, ts);
  } catch {}
}

async function syncFullSeasonNflSchedule(seasonYear, forceRefresh = false) {
  const yr = String(seasonYear || state.season || new Date().getFullYear());
  const cacheKey = `nfl_sched_${yr}`;

  try {
    const db = await openPlayerCacheDB();
    const cached = await new Promise(res => {
      const tx = db.transaction("kv", "readonly").objectStore("kv").get(cacheKey);
      tx.onsuccess = () => {
        const d = tx.result;
        if (d && (Date.now() - d.ts < 43200000)) res({ ...d.payload, ts: d.ts }); else res(null);
      };
      tx.onerror = () => res(null);
    });
    if (cached && cached.sched && cached.byes && !forceRefresh) {
      plannerScheduleSources.set(yr, { schedule: cached.sched, timestamp: cached.ts });
      Object.keys(NFL_TEAM_NAMES).forEach(t => {
        CURRENT_NFL_SCHEDULE[t] = cached.sched[t] || {};
        CURRENT_BYE_WEEKS[t] = cached.byes[t] || 0;
      });
      CURRENT_BYE_WEEKS.LA = CURRENT_BYE_WEEKS.LAR || 0;
      markDataSource("schedule", null, cached.ts);
      return;
    }
  } catch {}

  const allWeeks = Array.from({ length: 18 }, (_, i) => i + 1);
  const tempSched = {};
  Object.keys(NFL_TEAM_NAMES).forEach(t => tempSched[t] = {});
  let validWeeksFetched = 0;
  const failedWeeks = [];
  let incompleteWeeks = 0;

  const weeksPerBatch = 6;
  for (let offset = 0; offset < allWeeks.length; offset += weeksPerBatch) {
    const batch = allWeeks.slice(offset, offset + weeksPerBatch);
    await Promise.all(batch.map(async wk => {
      try {
        const res = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=${yr}&seasontype=2&week=${wk}`);
        const events = res?.events || [];
        if (events.length >= 10) {
          validWeeksFetched++;
          events.forEach(ev => {
            const comp = ev.competitions?.[0];
            if (!comp || !comp.competitors || comp.competitors.length < 2) return;
            const homeObj = comp.competitors.find(c => c.homeAway === "home");
            const awayObj = comp.competitors.find(c => c.homeAway === "away");
            if (!homeObj || !awayObj) return;
            let h = (homeObj.team?.abbreviation || "").toUpperCase();
            let a = (awayObj.team?.abbreviation || "").toUpperCase();
            if (h === "WSH") h = "WAS"; if (a === "WSH") a = "WAS";
            if (h === "JAC") h = "JAX"; if (a === "JAC") a = "JAX";
            if (h === "LA") h = "LAR";  if (a === "LA") a = "LAR";
            if (tempSched[h] && tempSched[a]) {
              tempSched[h][wk] = { opp: a, isHome: true };
              tempSched[a][wk] = { opp: h, isHome: false };
            }
          });
        } else incompleteWeeks++;
      } catch (error) {
        failedWeeks.push({ week: wk, message: error instanceof Error ? error.message : String(error) });
      }
    }));
  }

  if (validWeeksFetched >= 12) {
    plannerScheduleSources.set(yr, { schedule: tempSched, timestamp: Date.now() });
    const detectedByes = {};
    Object.keys(NFL_TEAM_NAMES).forEach(t => {
      CURRENT_NFL_SCHEDULE[t] = tempSched[t];
      detectedByes[t] = 0;
      for (let w = 4; w <= 14; w++) {
        if (!tempSched[t][w]) { detectedByes[t] = w; break; }
      }
      CURRENT_BYE_WEEKS[t] = detectedByes[t];
    });
    CURRENT_BYE_WEEKS.LA = CURRENT_BYE_WEEKS.LAR || 0;

    try {
      const db = await openPlayerCacheDB();
      const tx = db.transaction("kv", "readwrite");
      const ts = Date.now();
      tx.objectStore("kv").put({ ts, payload: { sched: tempSched, byes: detectedByes } }, cacheKey);
      markDataSource("schedule", null, ts);
    } catch {}
  } else {
    plannerScheduleSources.delete(yr);
    const failureSummary = failedWeeks.length
      ? ` ${failedWeeks.length} week requests failed; first failure: ${failedWeeks[0].message}`
      : ` ${incompleteWeeks} weeks returned incomplete schedules.`;
    markDataSource("schedule", new Error(`Schedule feed returned valid schedules for only ${validWeeksFetched} of ${allWeeks.length} weeks.${failureSummary}`));
  }
}

async function syncLiveEspnSchedule() {
  const activeSeason = state.activeLeague?.season || state.season;
  refreshSeasonDerivedState(activeSeason);
  await syncFullSeasonNflSchedule(activeSeason);
  if (document.getElementById("tab-sos")?.classList.contains("active")) renderSosTab();
  if (document.getElementById("tab-bracket")?.classList.contains("active")) renderPlayoffBracketTab();
  if (document.getElementById("tab-planner")?.classList.contains("active")) renderRosterPlanner();
}

function recomputeDynamicDvpRanks() {
  const teams = Object.keys(NFL_TEAM_NAMES);
  if (!Object.keys(state.players).length) return;
  const activeSeason = String(state.activeLeague?.season || state.season || DEFAULT_SEASON);
  const seasonDvp = getDvpRanksForSeason(activeSeason);
  const defMetrics = {};

  teams.forEach(t => {
    const teamPlayers = PLAYER_INDEX_BY_TEAM.get(t) || [];
    const defPlayer = state.players[t] || teamPlayers.find(p => p.position === "DEF");
    const st = state.rawStats[t] || (defPlayer ? state.rawStats[defPlayer.id] : null) || {};
    const gp = Math.max(1, st.gp || st.gms_active || 1);

    const ptsAllowPg = st.pts_allow !== undefined ? (st.pts_allow / gp) : 21.5;
    const ydsAllowPg = st.yds_allow !== undefined ? (st.yds_allow / gp) : 335;
    const sacksPg = st.sack !== undefined ? (st.sack / gp) : 2.4;
    const takeawaysPg = ((st.int || 0) + (st.fum_rec || 0)) / gp;
    const defSr = defPlayer?.searchRank && defPlayer.searchRank < 500 ? defPlayer.searchRank : 165;

    const runToughness = (36 - ptsAllowPg) * 2.1 + (390 - ydsAllowPg) * 0.08 + sacksPg * 2.6 + (220 - defSr) * 0.12;
    const passToughness = (36 - ptsAllowPg) * 1.8 + sacksPg * 3.4 + takeawaysPg * 4.2 + (220 - defSr) * 0.14;

    const teamOffPlayers = teamPlayers.filter(p => !p.isPick && p.isCurrentNfl && ["QB","RB","WR","TE"].includes(p.position));
    teamOffPlayers.sort((a, b) => (b.seasonPpg || b.projectedPoints) - (a.seasonPpg || a.projectedPoints));
    const topOffPpg = teamOffPlayers.slice(0, 5).reduce((sum, p) => sum + (p.seasonPpg || p.projectedPoints || 8), 0);

    defMetrics[t] = {
      RB: runToughness,
      QB: passToughness,
      WR: passToughness * 0.95 + takeawaysPg * 1.8,
      TE: (runToughness * 0.45 + passToughness * 0.55),
      DEF: topOffPpg
    };
  });

  ["RB", "QB", "WR", "TE", "DEF"].forEach(pos => {
    const ranked = [...teams].sort((a, b) => {
      const baseA = (33 - (seasonDvp[pos]?.[a] || 16)) * 3.0;
      const baseB = (33 - (seasonDvp[pos]?.[b] || 16)) * 3.0;
      return (baseB + defMetrics[b][pos] * 0.25) - (baseA + defMetrics[a][pos] * 0.25);
    });
    ranked.forEach((team, idx) => { seasonDvp[pos][team] = idx + 1; });
  });
  CURRENT_DVP_RANKS = seasonDvp;
}

const PLAYER_INDEX_BY_TEAM = new Map();
function rebuildPlayerTeamIndex() {
  PLAYER_INDEX_BY_TEAM.clear();
  Object.values(state.players).forEach(player => {
    if (!player.team) return;
    if (!PLAYER_INDEX_BY_TEAM.has(player.team)) PLAYER_INDEX_BY_TEAM.set(player.team, []);
    PLAYER_INDEX_BY_TEAM.get(player.team).push(player);
  });
}

function calcDraftPickValue(season, round, slot, totalTeams, lg) {
  const baseVal = round === 1 ? 6200 : (round === 2 ? 2900 : (round === 3 ? 1350 : 550));
  const slotRatio = totalTeams > 1 ? (totalTeams - slot) / (totalTeams - 1) : 0.5;
  const slotMult = 0.76 + (slotRatio * 0.58);
  const curYr = parseInt(lg?.season || state.season || new Date().getFullYear(), 10);
  const yrDisc = Math.pow(0.88, Math.max(0, season - (curYr + 1)));
  const fmtMult = lg?.leagueType === 2 ? 1.0 : (lg?.leagueType === 1 ? 0.65 : 0.35);
  return Math.max(150, Math.round(baseVal * slotMult * yrDisc * fmtMult));
}

function switchTradeMode(modeIdx) {
  document.querySelectorAll(".seg-btn").forEach(b => b.classList.toggle("active", String(b.dataset.tmode) === String(modeIdx)));
  [0, 1, 2].forEach(i => {
    const el = document.getElementById(`tmode-${i}`);
    if (el) el.style.display = (i === modeIdx) ? (i === 0 ? "grid" : "flex") : "none";
  });
  if (modeIdx === 1) scheduleTradeDatabaseRender();
  if (modeIdx === 2) { renderTradeTargets({ preserveResults: true }); scheduleTradeFinderRender(); }
}

function updateAnalyticsDropdownOptions() {
  const pos = document.getElementById("analyticsPos")?.value || "QB";
  const sel = document.getElementById("analyticsGraphSelect");
  if (!sel) return;
  const curVal = sel.value || "0";
  sel.innerHTML = "";
  (ANALYTICS_CONFIGS[pos] || []).forEach((c, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx); opt.textContent = c.title;
    sel.appendChild(opt);
  });
  sel.value = ["0","1","2"].includes(curVal) ? curVal : "0";
}

function ensureDynamicTradeControls() {
  const dbPosEl = document.getElementById("dbPosFilter");
  if (dbPosEl && !document.getElementById("dbRosterScope")) {
    const sel = document.createElement("select");
    sel.id = "dbRosterScope";
    sel.style.cssText = "width:auto; min-width:225px; border-color:rgba(48,209,88,0.5);";
    sel.innerHTML = `<option value="MY_ROSTER">Involving My Selected Roster Only</option><option value="ALL">All League & Market Comps</option>`;
    dbPosEl.parentNode.insertBefore(sel, dbPosEl);
  }
  const fPkgEl = document.getElementById("finderPkgType");
  if (fPkgEl && !document.getElementById("finderPartnerType")) {
    const sel = document.createElement("select");
    sel.id = "finderPartnerType";
    sel.style.cssText = "width:auto; min-width:215px; border-color:rgba(255,214,10,0.45);";
    sel.innerHTML = `<option value="ALL">All Partners (Smart Archetype Fit)</option><option value="REBUILDER">Rebuilders / Sellers Only (Buy Vets)</option><option value="CONTENDER">Contenders / Buyers Only (Sell Vets)</option><option value="BUBBLE">Playoff Bubble Teams Only</option>`;
    fPkgEl.parentNode.insertBefore(sel, fPkgEl);
  }
}

function updateDynamicSeasonLabels() {
  const activeYr = String(state.activeLeague?.season || state.season || new Date().getFullYear());
  const nextYr1 = parseInt(activeYr, 10) + 1;
  const nextYr2Short = String(nextYr1 + 1).slice(-2);
  const pickLbl = document.querySelector('#finderPickModeWrap label');
  if (pickLbl) pickLbl.textContent = `${nextYr1}–${nextYr2Short} Picks:`;
}

function setStatus(txt) {
  const el = document.getElementById("statusLabel");
  if (el) {
    el.textContent = txt;
    // Phones hide the line once a league is synced, so it only takes space when there is something to say.
    el.classList.toggle("is-settled", /^Synced /.test(txt));
  }
  const result = document.getElementById("connectionResult");
  if (result && (connectionSyncBusy || document.getElementById("tab-connect")?.classList.contains("active"))) result.textContent = txt;
  renderDataFreshness();
}

const fetchJson = window.FFOData.fetchJson;

function getSafeMonetizationUrl(value) {
  try {
    const url = new URL(value, location.href);
    return url.protocol === "https:" ? url.href : "";
  } catch { return ""; }
}

function initMonetization() {
  const config = window.FFO_MONETIZATION || {};
  const area = document.getElementById("monetizationArea");
  const sponsorSlot = document.getElementById("sponsorPlacement");
  const affiliateSlot = document.getElementById("affiliatePlacement");
  const adSlot = document.getElementById("adsensePlacement");
  const disclosure = document.getElementById("monetizationDisclosure");
  if (!area || !sponsorSlot || !affiliateSlot || !adSlot || !disclosure) return;

  let hasPlacement = false;
  const sponsor = config.sponsor || {};
  const sponsorUrl = getSafeMonetizationUrl(sponsor.url);
  if (sponsor.name && sponsor.message && sponsorUrl) {
    const imageUrl = getSafeMonetizationUrl(sponsor.imageUrl);
    sponsorSlot.innerHTML = `<span class="monetization-label">Sponsored</span>${imageUrl ? `<img src="${imageUrl}" alt="${draftEscapeHtml(sponsor.name)}" loading="lazy" />` : ""}<div><strong>${draftEscapeHtml(sponsor.name)}</strong><p>${draftEscapeHtml(sponsor.message)}</p><a class="monetization-link" href="${sponsorUrl}" target="_blank" rel="sponsored nofollow noopener">Visit sponsor</a></div>`;
    sponsorSlot.hidden = false;
    hasPlacement = true;
  }

  const offers = (Array.isArray(config.affiliateOffers) ? config.affiliateOffers : []).map(offer => ({
    ...offer, safeUrl: getSafeMonetizationUrl(offer.url)
  })).filter(offer => offer.name && offer.safeUrl);
  if (offers.length) {
    affiliateSlot.innerHTML = `<span class="monetization-label">Partner offers</span><div class="affiliate-offers">${offers.map(offer => `<div class="affiliate-offer"><strong>${draftEscapeHtml(offer.name)}</strong><a class="monetization-link" href="${offer.safeUrl}" target="_blank" rel="sponsored nofollow noopener">View offer</a></div>`).join("")}</div>`;
    affiliateSlot.hidden = false;
    hasPlacement = true;
  }

  const ads = config.adsense || {};
  const productionHttps = location.protocol === "https:" && !["localhost", "127.0.0.1"].includes(location.hostname);
  const validClient = /^ca-pub-\d+$/.test(ads.clientId || "");
  const validSlot = /^\d+$/.test(ads.footerSlot || "");
  if (productionHttps && ads.enabled === true && ads.consentManagementConfigured === true && validClient && validSlot) {
    adSlot.innerHTML = `<span class="monetization-label">Advertisement</span><ins class="adsbygoogle" style="display:block" data-ad-client="${draftEscapeHtml(ads.clientId)}" data-ad-slot="${draftEscapeHtml(ads.footerSlot)}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
    adSlot.hidden = false;
    const scriptId = "google-adsense-script";
    const initializeAd = () => {
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch {}
    };
    let script = document.getElementById(scriptId);
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ads.clientId)}`;
      script.onload = initializeAd;
      document.head.appendChild(script);
    } else if (window.adsbygoogle) initializeAd();
    hasPlacement = true;
  }

  const privacyUrl = getSafeMonetizationUrl(config.privacyUrl);
  if (hasPlacement) {
    area.hidden = false;
    disclosure.hidden = false;
    disclosure.innerHTML = `Sponsored and affiliate links are labeled. Affiliate links may earn a commission.${privacyUrl ? ` <a class="monetization-link" href="${privacyUrl}" target="_blank" rel="noopener">Privacy</a>` : ""}`;
  }
}

function markDataSource(source, error = null, timestamp = Date.now()) {
  if (error) state.dataErrors[source] = error.message || String(error);
  else {
    state.dataFreshness[source] = timestamp;
    delete state.dataErrors[source];
    if (source === "league") state.leagueCheckedKey = getLeagueRecordsKey();
  }
  renderDataFreshness();
}

function renderDataFreshness() {
  const label = document.getElementById("dataFreshnessLabel");
  if (!label) return;
  const names = { season: "Season", schedule: "Schedule", players: "Players", stats: "Stats", projections: "Projections", account: "Account", matchups: "Matchups", league: "League", kickoffs: "Kickoffs" };
  const sources = Object.entries(state.dataFreshness)
    .filter(([, timestamp]) => timestamp)
    .map(([source, timestamp]) => `${names[source]} ${new Date(timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`);
  const failed = Object.keys(state.dataErrors).map(source => names[source] || source);
  label.textContent = failed.length
    ? `Unavailable: ${failed.join(", ")}${sources.length ? ` · Updated ${sources.join(" · ")}` : ""}`
    : (sources.length ? `Updated ${sources.join(" · ")}` : "Data sources waiting");
  label.classList.toggle("has-errors", failed.length > 0);
  renderDecisionDataStatus();
}

function getDecisionDataStatus(now = Date.now()) {
  const league = state.activeLeague;
  if (!league) return { text: "", warning: false };
  if (state.workspaceSnapshot || league.provider === "yahoo" || league.isDemo) {
    return { text: `${league.isDemo ? "Fictional demo" : "Saved/imported snapshot"} · Not live. Reconnect or re-import before acting.`, warning: true };
  }
  const checked = state.leagueCheckedKey === getLeagueRecordsKey() ? state.dataFreshness.league : 0;
  const age = checked ? Math.max(0, now - checked) : Infinity;
  const warnings = [];
  if (state.dataErrors.league || state.dataErrors.account) warnings.push("Sync failed; displayed roster may be outdated");
  if (!checked) warnings.push("Roster sync not verified");
  else if (age >= 15 * 60000) warnings.push("Roster over 15 minutes old; reload the page before acting");
  if (!state.dataFreshness.projections || state.dataErrors.projections) warnings.push("Projections unverified / may use model fallbacks");
  if (!state.dataFreshness.players || state.dataErrors.players || now - state.dataFreshness.players > STATUS_WARNING_MS) warnings.push("Injury statuses may be old; reload the page before acting");
  const nflWeek = getLiveNflWeek();
  if (nflWeek && Number(state.week) !== nflWeek) warnings.push(`Viewing Week ${state.week}, not current Week ${nflWeek}`);
  const injuries = state.dataFreshness.players ? `Injuries checked ${new Date(state.dataFreshness.players).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · ` : "";
  return { text: `Week ${state.week} · ${injuries}${checked ? `Roster checked ${new Date(checked).toLocaleString()} · ` : ""}${warnings.join(" · ") || "Roster synced; projections are estimates. Verify moves in your provider."}`, warning: warnings.length > 0 };
}

// The current NFL week for the open league's season, or 0 when it is unknown or the season is over.
function getLiveNflWeek() {
  const live = state.currentNflSelection || sleeperNflStateCache.data;
  if (!live || (state.activeLeague?.season && live.season && String(live.season) !== String(state.activeLeague.season))) return 0;
  return Number(live.week) || 0;
}

const isViewingOtherWeek = () => Boolean(getLiveNflWeek()) && Number(state.week) !== getLiveNflWeek() && !state.workspaceSnapshot;

// When trading stops. Sleeper closes trades after the last game of its deadline week; 0 and 99 mean there is no deadline.
const sleeperTradeRules = league => {
  const week = parseNflWeek(league.settings?.trade_deadline);
  return { tradeDeadlineWeek: week || 0, tradesOff: Number(league.settings?.disable_trades) === 1, seasonDone: league.status === "complete" };
};

// Whether the open league can still trade. An unknown deadline counts as open.
function getTradeWindow(league = state.activeLeague, now = Date.now()) {
  const open = (text = "") => ({ closed: false, text });
  if (!league || league.isDemo) return open();
  const keeps = Number(league.leagueType) > 0;
  const live = state.currentNflSelection || sleeperNflStateCache.data;
  const over = league.seasonDone || Number(live?.season) > Number(league.season);
  const closed = why => ({ closed: true, text: `Trading is closed in ${String(league.name).trim()}. ${why} ${keeps ? "Trade ideas are hidden until it reopens, but you can still compare values in the Trade Builder." : "Trade ideas are hidden for the rest of the season."}` });
  if (league.tradesOff) return closed("The league has trades turned off.");
  if (over) return keeps ? open() : closed("The season is over.");
  if (league.tradeDeadlineAt) {
    const day = new Date(league.tradeDeadlineAt).toLocaleDateString([], { month: "short", day: "numeric" });
    return now >= league.tradeDeadlineAt ? closed(`The deadline was ${day}.`) : open(`Trade deadline: ${day}.`);
  }
  const week = Number(league.tradeDeadlineWeek) || 0, current = getLiveNflWeek();
  if (!week) return open();
  if (current > week) return closed(`The deadline was Week ${week}.`);
  return open(current === week ? `Last chance to trade: trading closes after this week's final game (Week ${week}).` : `Trade deadline: the end of Week ${week}.`);
}

function renderTradeWindow() {
  const trade = getTradeWindow(), note = document.getElementById("tradeWindow"), filter = document.getElementById("dbSrcFilter");
  note.hidden = !trade.text;
  note.textContent = trade.text;
  note.classList.toggle("is-closed", trade.closed);
  document.getElementById("tab-trade").classList.toggle("trades-closed", trade.closed);
  const ideas = filter.querySelector('[value="MARKET"]');
  if (ideas.disabled === trade.closed) return;
  ideas.disabled = trade.closed;
  filter.value = trade.closed ? "LEAGUE" : "MARKET";
  filter.dispatchEvent(new Event("change"));
}

function goToCurrentWeek() {
  const select = document.getElementById("weekSelect"), week = getLiveNflWeek();
  if (!select || !week) return;
  select.value = String(week);
  select.dispatchEvent(new Event("change"));
}

function renderDecisionDataStatus() {
  renderConnectionLayout();
  const status = document.getElementById("decisionDataStatus");
  if (!status) return;
  const result = getDecisionDataStatus();
  status.hidden = !result.text || document.getElementById("tab-connect")?.classList.contains("active");
  status.textContent = result.text;
  if (!status.hidden && isViewingOtherWeek()) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-builder-action week-return";
    button.textContent = `Go to Week ${getLiveNflWeek()}`;
    button.addEventListener("click", goToCurrentWeek);
    status.append(" ", button);
  }
  status.classList.toggle("has-errors", result.warning);
  const warning = document.getElementById("scoringWarning");
  warning.hidden = true;
  if (!state.activeLeague) document.getElementById("scoringCoverageDetail").textContent = "";
  else {
    const report = state.activeLeague.provider === "yahoo" ? { summary: "Imported point totals must already reflect your league scoring. Re-import to update; these totals are not independently verified." } :
      FFOScoring.describe(state.activeLeague.scoringSettings || {}, state.activeLeague.provider);
    const issue = getScoringDecisionIssue();
    warning.hidden = !issue || document.getElementById("tab-connect").classList.contains("active");
    warning.textContent = issue;
    document.getElementById("scoringCoverageDetail").textContent = `${getProjectionGapNote()} ${report.summary} ${getProjectionSourceNote()} Suggestions are estimates. Review and submit changes in your league.`.trim();
  }
  updatePageNotes();
}

// "About the numbers" in the site footer: how the open tool works things out, shown only on request.
function setPageNote(id, html) {
  document.getElementById(id).innerHTML = html;
  updatePageNotes();
}
function updatePageNotes() {
  const tab = document.querySelector(".tab-page.active")?.id;
  const panel = document.getElementById("pageNotes"), toggle = document.getElementById("pageNotesToggle");
  if (panel.dataset.tab !== tab) { panel.dataset.tab = tab; delete panel.dataset.open; }
  panel.querySelectorAll("[data-note-for]").forEach(note => { note.hidden = note.dataset.noteFor !== tab || !note.textContent.trim(); });
  document.querySelectorAll("[data-credit-for]").forEach(credit => { credit.hidden = credit.dataset.creditFor !== tab; });
  // League History has its own note; projections and scoring rules play no part there.
  document.getElementById("scoringCoverage").hidden = ["tab-connect", "tab-records"].includes(tab) || !document.getElementById("scoringCoverageDetail").textContent;
  toggle.hidden = [...panel.children].every(note => note.hidden);
  panel.hidden = toggle.hidden || !panel.dataset.open;
  toggle.setAttribute("aria-expanded", String(!panel.hidden));
}
document.getElementById("pageNotesToggle").addEventListener("click", () => {
  const panel = document.getElementById("pageNotes");
  if (panel.dataset.open) delete panel.dataset.open;
  else panel.dataset.open = "true";
  updatePageNotes();
  if (!panel.hidden) panel.scrollIntoView({ block: "nearest" });
});

// Loading screen. A league sync hides half-updated tools, so menu clicks are kept and opened when it ends.
const LOAD_STEPS = 5;
let bootingWorkspace = false;
let navChoice = "";
let loadStripDepth = 0;
let loadSlowTimer = null;

function getToolName(tabId) {
  return getViewName(document.querySelector(`.sidebar .nav-btn[data-tab="${tabId}"]`)) || "Your tool";
}

function rememberNavChoice(tabId) {
  if (!connectionSyncBusy && !bootingWorkspace) return;
  navChoice = tabId;
  if (!connectionSyncBusy) return;
  // Leave the saved copy for the loading screen so the click visibly does something.
  showSavedDuringSync(false);
  document.querySelectorAll(".nav-btn").forEach(button => button.classList.toggle("is-queued", button.dataset.tab === getMenuEntry(tabId)));
  const select = document.getElementById("mobileTabSelect");
  if (select) select.value = getMenuEntry(tabId);
  const note = document.querySelector("#connectionSyncStatus [data-load-next]");
  if (note) note.textContent = `${getToolName(tabId)} opens as soon as your league is ready.`;
}

function openNavChoice() {
  const tabId = navChoice;
  navChoice = "";
  document.querySelectorAll(".nav-btn.is-queued").forEach(button => button.classList.remove("is-queued"));
  if (tabId) document.querySelector(`.sidebar .nav-btn[data-tab="${tabId}"]`)?.click();
}

function showSavedDuringSync(show) {
  document.documentElement.classList.toggle("sync-shows-saved", show);
  document.getElementById("mainContent").inert = show;
}

function setLoadProgress(step, text) {
  document.querySelectorAll("[data-load-text]").forEach(element => { element.textContent = text; });
  document.querySelectorAll("[data-load-bar]").forEach(element => { element.style.transform = `scaleX(${step / LOAD_STEPS})`; });
  document.querySelectorAll("[data-load-step]").forEach(element => { element.textContent = `Step ${step} of ${LOAD_STEPS}`; });
}

// Lets the browser draw the latest progress before a long calculation. Hidden tabs do not draw, so the timer also resolves.
function paintProgress() {
  return new Promise(resolve => {
    const timer = setTimeout(resolve, 60);
    requestAnimationFrame(() => setTimeout(() => { clearTimeout(timer); resolve(); }, 0));
  });
}

async function withLoadStrip(text, work) {
  const strip = document.getElementById("loadStrip");
  loadStripDepth++;
  strip.querySelector("[data-strip-text]").textContent = text;
  strip.hidden = false;
  try {
    await paintProgress();
    return await work();
  } finally {
    if (!--loadStripDepth) strip.hidden = true;
  }
}

let connectionSyncBusy = false;
let connectionSyncMinHeight = "";
let connectionTransaction = null;
function beginConnectionSync() {
  if (connectionSyncBusy) return false;
  connectionTransaction = {
    state: structuredClone(state),
    controls: ["leagueSelect", "teamSelect", "tradeTeamA", "tradeTeamB", "simTeamA", "simTeamB", "weekSelect", "plannerWeeks", "plannerSearch", "plannerAdd", "plannerDrop", "plannerHoldInjuries"].map(id => {
      const element = document.getElementById(id);
      return { id, html: element.innerHTML, value: element.value, checked: element.checked };
    }),
    faab: structuredClone(faabState), draft: structuredClone(draftState),
    schedule: structuredClone(CURRENT_NFL_SCHEDULE), byes: { ...CURRENT_BYE_WEEKS }, dvp: structuredClone(CURRENT_DVP_RANKS),
    rosters: structuredClone(portfolioState.rostersByLeague),
    records: structuredClone(leagueRecordsCache), committed: false
  };
  connectionSyncBusy = true;
  const main = document.getElementById("mainContent");
  connectionSyncMinHeight = main.style.minHeight;
  main.style.minHeight = `${Math.max(240, main.getBoundingClientRect().height)}px`;
  main.setAttribute("aria-busy", "true");
  let loading = document.getElementById("connectionSyncStatus");
  if (!loading) {
    loading = document.createElement("div");
    loading.id = "connectionSyncStatus";
    loading.className = "load-panel";
    loading.setAttribute("role", "status");
    loading.innerHTML = `<span class="load-spinner" aria-hidden="true"></span><h2>Loading your league</h2><p data-load-text>Connecting...</p>
      <div class="load-track" aria-hidden="true"><span data-load-bar></span></div><small data-load-step></small>
      <p class="load-next" data-load-next></p><p class="load-slow" data-load-slow></p>`;
    main.append(loading);
  }
  setLoadProgress(1, "Getting players and the NFL schedule...");
  showSavedDuringSync(resumingReloadWorkspace && !navChoice);
  loadSlowTimer = setTimeout(() => {
    const slow = loading.querySelector("[data-load-slow]");
    if (slow) slow.textContent = "This is taking longer than usual, but it is still working. You don't need to refresh.";
  }, 10000);
  document.documentElement.classList.add("connection-syncing");
  document.getElementById("providerSelect").disabled = true;
  document.getElementById("usernameInput").readOnly = true;
  document.querySelectorAll("#syncBtn, #yahooImportFile").forEach(button => {
    button.dataset.syncBusy = "true";
    button.disabled = true;
  });
  return true;
}

function endConnectionSync() {
  const transaction = connectionTransaction;
  if (transaction && !transaction.committed) {
    Object.assign(state, transaction.state);
    Object.assign(faabState, transaction.faab);
    Object.assign(draftState, transaction.draft);
    for (const [target, saved] of [[CURRENT_NFL_SCHEDULE, transaction.schedule], [CURRENT_BYE_WEEKS, transaction.byes]]) {
      Object.keys(target).forEach(key => { delete target[key]; });
      Object.assign(target, saved);
    }
    CURRENT_DVP_RANKS = transaction.dvp;
    portfolioState.rostersByLeague = transaction.rosters;
    leagueRecordsCache.clear();
    transaction.records.forEach((value, key) => leagueRecordsCache.set(key, value));
    transaction.controls.forEach(({ id, html, value, checked }) => {
      const element = document.getElementById(id);
      element.innerHTML = html;
      element.value = value;
      if (checked !== undefined) element.checked = checked;
    });
    rebuildPlayerTeamIndex();
    ESPN_PLAYER_TO_INTERNAL_ID.clear();
    Object.values(state.players).forEach(player => { if (player.espnId) ESPN_PLAYER_TO_INTERNAL_ID.set(String(player.espnId), player.id); });
    if (state.activeLeague && state.managers.length) renderAllViews(Number(document.getElementById("teamSelect").value) || 0);
    transaction.controls.filter(control => control.id.startsWith("planner")).forEach(({ id, value, checked }) => {
      const element = document.getElementById(id);
      element.value = value;
      if (checked !== undefined) element.checked = checked;
    });
    if (state.activeLeague && state.managers.length) renderRosterPlanner(false);
  }
  connectionTransaction = null;
  connectionSyncBusy = false;
  clearTimeout(loadSlowTimer);
  showSavedDuringSync(false);
  const main = document.getElementById("mainContent");
  main.style.minHeight = connectionSyncMinHeight;
  main.removeAttribute("aria-busy");
  document.getElementById("connectionSyncStatus")?.remove();
  document.documentElement.classList.remove("connection-syncing");
  document.getElementById("providerSelect").disabled = false;
  document.getElementById("usernameInput").readOnly = false;
  document.querySelectorAll("[data-sync-busy]").forEach(button => { delete button.dataset.syncBusy; });
  renderConnectionLayout();
  renderDataFreshness();
  window.FFOUsage?.mountConnectionChoices();
  if (transaction?.committed) saveReloadWorkspace();
  if (!bootingWorkspace) openNavChoice();
}

function finishConnection(isNew) {
  connectionTransaction.committed = true;
  const linked = new URLSearchParams(location.search).get("tool");
  const returnTab = connectReturnTab;
  connectReturnTab = "";
  if (returnTab && document.getElementById("tab-connect").classList.contains("active")) {
    document.querySelector(`.sidebar .nav-btn[data-tab="${returnTab}"]`).click();
  } else if (document.getElementById("tab-connect").classList.contains("active") && (!linked || linked === "connect")) {
    activateTab("tab-roster");
    refreshRosterGames();
  } else applyToolDeepLink();
  const welcome = document.getElementById("connectionWelcome");
  // Every page load syncs again, so only a connection this browser had not saved before gets the note.
  welcome.hidden = !isNew;
  if (!isNew) return;
  const manager = state.managers[Number(document.getElementById("teamSelect").value) || 0];
  welcome.querySelector("[data-connection-welcome]").textContent = `Connected ${state.activeLeague.name}. Your team: ${manager?.teamName || "not found"}. If that's wrong, open the league and change Team. Make lineup changes in your league app, not here.`;
}

// Set when a link or the last saved league belongs to a provider that is switched off.
let pausedProvider = "";

function renderProviderNotice(sources) {
  const notice = document.getElementById("providerNotice");
  const saved = sources.filter(source => FFOProviders.isPaused(source.type)).map(source => source.type);
  const names = [...new Set([pausedProvider, ...saved])].filter(FFOProviders.isPaused, FFOProviders).map(provider => FFOProviders.labels[provider]);
  notice.hidden = !names.length;
  const text = names.length ? `${names.join(" and ")} leagues are paused. Fantasy Front Office works with Sleeper only for now. Anything you saved here before is still in this browser.` : "";
  if (notice.textContent !== text) notice.textContent = text;
}

function renderConnectionLayout() {
  const sources = window.FFOGameday?.readStore().sources || [];
  renderProviderNotice(sources);
  const connected = sources.some(source => FFOProviders.isOn(source.type)) || Boolean(state.activeLeague && !state.activeLeague.isDemo);
  document.getElementById("connectionSettingsLabel").textContent = connected ? "Add or sync another league" : "Connect your first league";
  const saved = document.getElementById("connectedSources");
  saved.hidden = !sources.length;
  document.getElementById("publicTools").hidden = connected;
  window.FFOGameday?.renderSavedManager();
  renderContextBar();
}

// Page-level League / Team / Week controls. Each tool shows only what it uses.
var CONTEXT_CONTROLS = {
  "tab-inbox": "team week", "tab-intel": null, "tab-connect": null,
  "tab-roster": "team week", "tab-opt": "team week", "tab-planner": "team", "tab-waiver": "team week", "tab-trade": "team week",
  "tab-standings": "", "tab-matchup": "team week", "tab-bracket": "",
  "tab-analytics": "week", "tab-weekly-matchups": "team week", "tab-cards": "team week", "tab-compare": "team week", "tab-sos": "team week",
  "tab-draft": "", "tab-grades": "team week", "tab-power": "", "tab-records": "", "tab-wrapped": "team", "tab-report": "team"
};
var INBOX_SCOPE_KEY = "fantasy-front-office:inbox-scope";

function getInboxScope() {
  if (getContextLeagues().length < 2) return "league";
  try { return localStorage.getItem(INBOX_SCOPE_KEY) === "league" ? "league" : "all"; } catch { return "all"; }
}

function setInboxScope(scope) {
  try { localStorage.setItem(INBOX_SCOPE_KEY, scope); } catch {}
}

function getContextLeagues() {
  const items = [];
  const seen = new Set();
  state.leagues.forEach((league, index) => {
    const key = `${league.provider}:${league.leagueId}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ key, name: league.name, provider: league.provider, index });
  });
  (window.FFOGameday?.data?.leagues || []).forEach(league => {
    if (league.hidden || league.error || seen.has(league.key) || !/^(sleeper|espn):/.test(league.key)) return;
    seen.add(league.key);
    items.push({ key: league.key, name: league.name, provider: league.provider });
  });
  return items;
}

function renderContextBar() {
  const bar = document.getElementById("contextBar");
  if (!bar) return;
  const tabId = document.querySelector(".tab-page.active")?.id || "tab-inbox";
  const connected = Boolean(state.activeLeague && state.managers.length);
  document.body.classList.toggle("has-league", connected);
  if (!CONTEXT_CONTROLS) return;
  const controls = tabId in CONTEXT_CONTROLS ? CONTEXT_CONTROLS[tabId] : "team week";
  bar.hidden = !connected || controls === null;
  if (bar.hidden) return;
  const leagues = getContextLeagues();
  const inboxAll = tabId === "tab-inbox" && getInboxScope() === "all";
  const activeKey = state.activeLeague ? `${state.activeLeague.provider}:${state.activeLeague.leagueId}` : "";
  const providerLabel = { sleeper: "Sleeper", espn: "ESPN", yahoo: "Yahoo" };
  const pills = [];
  if (tabId === "tab-inbox" && leagues.length > 1) {
    pills.push(`<button type="button" class="ctx-league is-all${inboxAll ? " active" : ""}" data-ctx-scope="all" aria-pressed="${inboxAll}">All leagues <small>${leagues.length}</small></button>`);
  }
  if (leagues.length > 1 || tabId === "tab-inbox") {
    leagues.forEach(league => {
      const active = !inboxAll && league.key === activeKey;
      pills.push(`<button type="button" class="ctx-league${active ? " active" : ""}" data-ctx-league="${draftEscapeHtml(league.key)}"${league.index !== undefined ? ` data-ctx-index="${league.index}"` : ""} aria-pressed="${active}" title="${draftEscapeHtml(league.name)}"><i class="ctx-provider is-${draftEscapeHtml(league.provider)}" aria-label="${draftEscapeHtml(providerLabel[league.provider] || league.provider)}"></i>${draftEscapeHtml(league.name)}</button>`);
    });
  }
  const html = pills.join("");
  const host = document.getElementById("ctxLeagues");
  const redrawn = host.dataset.html !== html;
  if (redrawn) {
    host.innerHTML = html;
    host.dataset.html = html;
  }
  bar.classList.toggle("has-pills", pills.length > 0);
  bar.classList.toggle("is-inbox-all", inboxAll);
  bar.dataset.team = !inboxAll && controls.includes("team") ? "on" : "off";
  bar.dataset.week = !inboxAll && (controls.includes("week") || isViewingOtherWeek()) ? "on" : "off";
  // Phones scroll the whole bar sideways, so bring the open league into view beside the week.
  const current = redrawn && host.querySelector(".active");
  if (current) {
    const week = bar.querySelector(".ctx-week-field");
    bar.scrollLeft += current.getBoundingClientRect().left - bar.getBoundingClientRect().left - (bar.scrollWidth > bar.clientWidth ? week.offsetWidth : 0) - 18;
  }
  document.getElementById("tab-inbox")?.classList.toggle("is-all-leagues", inboxAll);
  const allHost = document.getElementById("gmAllLeagues");
  if (allHost) allHost.hidden = !inboxAll;
}

async function switchContextLeague(button) {
  const tabId = document.querySelector(".tab-page.active")?.id || "tab-inbox";
  if (tabId === "tab-inbox") setInboxScope("league");
  const key = button.dataset.ctxLeague;
  const activeKey = state.activeLeague ? `${state.activeLeague.provider}:${state.activeLeague.leagueId}` : "";
  if (key === activeKey) {
    renderContextBar();
    if (tabId === "tab-inbox") renderGMInbox();
    return;
  }
  document.querySelectorAll(".ctx-league").forEach(pill => pill.classList.toggle("is-loading", pill === button));
  try {
    if (button.dataset.ctxIndex !== undefined) {
      const select = document.getElementById("leagueSelect");
      select.value = button.dataset.ctxIndex;
      select.dispatchEvent(new Event("change"));
    } else if (window.FFOGameday) {
      await window.FFOGameday.manageLeague(key, tabId);
    }
  } finally {
    renderContextBar();
  }
}

// The planned moves for the open league, when Gameday tracks it as the person's own team. Returns whether the list is showing.
function renderInboxNextMoves() {
  const host = document.getElementById("gmNext");
  if (!host) return false;
  const gameday = window.FFOGameday;
  const league = state.activeLeague;
  host.hidden = true;
  if (getInboxScope() === "all" || league?.provider !== "sleeper" || league.isDemo || state.workspaceSnapshot || !gameday) return false;
  if (!gameday.data) { gameday.ensureData(); return false; }
  const entry = gameday.data.leagues.find(item => item.key === `sleeper:${league.leagueId}`);
  const manager = state.managers[Number(document.getElementById("teamSelect")?.value || 0)];
  if (!entry?.pickup) return false;
  requestNextMoveProjections(gameday);
  if (!gameday.data.projections || Number(gameday.data.week) !== Number(state.week) || String(entry.pickup.me?.rosterId) !== String(manager?.rosterId)) return false;
  host.innerHTML = `<h3>Do this next</h3>${window.FFOPickups.nextMovesHtml(entry, gameday.data, [], 5)}`;
  host.hidden = false;
  return true;
}

const PLANNED_MOVE_TYPES = new Set(["Open slot", "Start / sit", "Roster risk", "Bye week", "Waiver"]);
let nextMovesRequestedAt = 0;
// A restored view has no projections, so the move list needs one refresh. A failed one waits before trying again.
function requestNextMoveProjections(gameday) {
  if (gameday.data.projections || Date.now() - nextMovesRequestedAt < 60000) return;
  nextMovesRequestedAt = Date.now();
  gameday.refresh().catch(() => {});
}

function renderInboxAllLeagues() {
  const host = document.getElementById("gmAllLeagues");
  if (!host || host.hidden) return;
  const gameday = window.FFOGameday;
  const data = gameday?.data;
  if (!data) {
    const failed = gameday?.freshness.error;
    if (failed || !host.childNodes.length) host.innerHTML = `<p class="draft-empty">${failed ? `${draftEscapeHtml(failed)} Open Gameday to retry.` : "Loading your leagues…"}</p>`;
    // Redraw only with data. A failed load has none, and redrawing would ask again without a pause.
    gameday?.ensureData().then(() => {
      if (gameday.data) { renderContextBar(); renderInboxAllLeagues(); }
      else if (gameday.freshness.error) host.innerHTML = `<p class="draft-empty">${draftEscapeHtml(gameday.freshness.error)} Open Gameday to retry.</p>`;
    });
    return;
  }
  const leagues = data.leagues.filter(league => !league.hidden);
  const alerts = gameday.buildAlerts(leagues);
  if (leagues.some(league => league.pickup)) requestNextMoveProjections(gameday);
  const alertCount = key => alerts.filter(alert => alert.leagueKey === key).length;
  const providerLabel = { sleeper: "Sleeper", espn: "ESPN", yahoo: "Yahoo" };
  const fmt = value => value == null ? "--" : Number(value || 0).toFixed(1);
  const card = league => {
    const label = providerLabel[league.provider] || league.provider;
    const openButton = /^(sleeper|espn):/.test(league.key) ? `<button type="button" class="gm-all-open" data-ctx-league="${draftEscapeHtml(league.key)}">Open inbox</button>` : "";
    if (league.error) return `<article class="gm-all-card is-error"><header><span class="gd-provider is-${draftEscapeHtml(league.provider)}">${label}</span><strong>${draftEscapeHtml(league.name)}</strong></header><p class="draft-empty">${draftEscapeHtml(league.error)}</p></article>`;
    const standing = league.standing;
    const record = standing ? `${standing.wins}-${standing.losses}${standing.ties ? `-${standing.ties}` : ""}` : "";
    const gap = standing ? gameday.standingGapLabel(standing) : "";
    const inField = standing && standing.rank <= standing.playoffTeams;
    const pct = league.winPct;
    const tone = pct === null || pct === undefined ? "" : pct >= 60 ? " is-winning" : pct <= 40 ? " is-losing" : " is-close";
    const flags = alertCount(league.key);
    const side = (team, mine) => team ? `<div class="gm-all-side${mine ? " is-me" : ""}"><span title="${draftEscapeHtml(team.name)}">${draftEscapeHtml(team.name)}</span><b>${fmt(team.points)}</b>${team.projected == null ? "" : `<small>proj ${fmt(team.projected)}</small>`}</div>` : `<div class="gm-all-side"><span>No opponent</span></div>`;
    return `<article class="gm-all-card${tone}">
      <header><span class="gd-provider is-${draftEscapeHtml(league.provider)}">${label}</span><strong title="${draftEscapeHtml(league.name)}">${draftEscapeHtml(league.name)}</strong>${flags ? `<span class="gm-all-flags" title="Potential lineup issues">${flags} to review</span>` : `<span class="gm-all-ok">No detected flags</span>`}</header>
      ${standing ? `<p class="gm-all-standing"><b>${gameday.ordinal(standing.rank)}</b> of ${standing.teams || "—"} · ${record}${gap ? ` · <span class="${inField ? "is-in" : "is-out"}">${draftEscapeHtml(gap)}</span>` : ""}</p>` : ""}
      ${league.me ? `<div class="gm-all-score">${side(league.me, true)}<span class="gm-all-vs">vs</span>${side(league.opp, false)}</div>` : ""}
      ${pct === null || pct === undefined ? "" : `<div class="gd-win"><div class="gd-win-bar"><span style="width:${Number(pct).toFixed(1)}%"></span></div><small><b>${Math.round(pct)}%</b> to win</small></div>`}
      <section class="next-block" aria-label="Do this next in ${draftEscapeHtml(league.name)}"><h4>Do this next</h4>${window.FFOPickups.nextMovesHtml(league, data, alerts.filter(alert => alert.leagueKey === league.key))}</section>
      <footer>${openButton}${/^(sleeper|espn):/.test(league.key) ? `<button type="button" class="btn-builder-action" data-gameday-manage="${draftEscapeHtml(league.key)}">Set lineup</button>` : ""}</footer>
    </article>`;
  };
  const needs = leagues.filter(league => alertCount(league.key)).length;
  const live = data.scoreboard?.games?.filter(game => game.state === "in").length || 0;
  const freshness = gameday.freshness;
  const checkedAt = freshness?.checkedAt ? new Date(freshness.checkedAt).toLocaleString() : "unknown";
  const freshnessText = freshness?.error ? "Refresh failed; saved league data may be outdated."
    : freshness?.loading ? "Refreshing; previous results remain visible."
    : freshness?.restored || !freshness?.checkedAt || Date.now() - freshness.checkedAt >= 15 * 60000 ? "Saved or older league data; refresh Gameday before acting."
    : "League snapshot loaded; confirm moves in your provider.";
  host.innerHTML = `<div class="gm-all-grid">${leagues.length ? leagues.map(card).join("") : `<p class="draft-empty">No saved leagues yet. Connect a league and it appears here.</p>`}</div>
    <p class="comparison-note" role="status">Last loaded ${draftEscapeHtml(checkedAt)} · ${freshnessText} Points come from this week's projections in each league's scoring. Check whether a pickup is on waivers, because a claim may not clear before kickoff.</p>`;
  document.getElementById("gmInboxContext").textContent = `Week ${data.week} · ${leagues.length} league${leagues.length === 1 ? "" : "s"}${needs ? ` · ${needs} need${needs === 1 ? "s" : ""} attention` : " · no detected lineup flags"}${live ? ` · ${live} game${live === 1 ? "" : "s"} live` : ""}`;
  const portfolio = document.getElementById("gmPortfolioDetails");
  if (portfolio) portfolio.open = true;
}

document.addEventListener("click", event => {
  const phoneTab = event.target.closest("[data-phone-tab]");
  if (phoneTab) {
    document.querySelector(`.nav-btn[data-tab="${phoneTab.dataset.phoneTab}"]`)?.click();
    window.scrollTo(0, 0);
    return;
  }
  const scope = event.target.closest("[data-ctx-scope]");
  if (scope) {
    setInboxScope("all");
    renderContextBar();
    renderGMInbox();
    return;
  }
  const league = event.target.closest("[data-ctx-league]");
  if (league) switchContextLeague(league);
});
["leagueSelect", "teamSelect"].forEach(id => document.getElementById(id)?.addEventListener("change", () => setTimeout(renderContextBar)));
if (document.getElementById("leagueSelect")) new MutationObserver(() => renderContextBar()).observe(document.getElementById("leagueSelect"), { childList: true });
document.addEventListener("ffo:gameday-data", () => {
  renderConnectionLayout();
  if (document.getElementById("tab-inbox")?.classList.contains("active")) {
    renderInboxAllLeagues();
    // The rest of the inbox leaves out what this list covers, so redraw it when the list appears or goes.
    const showing = !document.getElementById("gmNext")?.hidden;
    if (renderInboxNextMoves() !== showing) renderGMInbox();
  }
  if (document.getElementById("tab-planner")?.classList.contains("active") && Number(document.getElementById("leagueScheduleWeek")?.value) === Number(state.week)) loadLeagueSchedule();
});

function captureLeagueView() {
  return {
    provider: state.activeLeague?.provider, leagueId: state.activeLeague?.leagueId, season: state.activeLeague?.season,
    rosterId: state.managers[Number(document.getElementById("teamSelect")?.value || "0")]?.rosterId,
    tabId: document.querySelector(".tab-page.active")?.id, week: state.week
  };
}

function restoreLeagueView(view) {
  const index = state.managers.findIndex(manager => String(manager.rosterId) === String(view.rosterId));
  if (index >= 0) {
    document.getElementById("teamSelect").value = String(index);
    document.getElementById("teamSelect").dispatchEvent(new Event("change"));
  }
  if (view.tabId) activateTab(view.tabId);
}

function getProviderLeagueUrl(league = state.activeLeague, tab = document.querySelector(".tab-page.active")?.id) {
  if (!league || league.isDemo) return null;
  if (league.provider === "sleeper") {
    if (tab === "tab-draft" && draftCompanion.draftId) return `https://sleeper.com/draft/nfl/${encodeURIComponent(draftCompanion.draftId)}`;
    return `https://sleeper.com/leagues/${encodeURIComponent(league.leagueId)}`;
  }
  if (league.provider === "espn") return `https://fantasy.espn.com/football/team?leagueId=${encodeURIComponent(league.leagueId)}&seasonId=${encodeURIComponent(league.season)}`;
  return null;
}

// Inside the Fantasy FO browser extension, the app runs in the browser's side panel
// next to the provider tab; provider links change that tab instead of opening windows.
const isExtensionPanel = new URLSearchParams(location.search).get("view") === "panel" && window.parent !== window;
let extensionPanelOrigin = null;

function initExtensionPanel() {
  if (!isExtensionPanel) return;
  document.body.classList.add("in-panel");
  document.getElementById("companionBar").hidden = false;
  window.addEventListener("message", event => {
    if (event.source !== window.parent || !/^chrome-extension:\/\/[a-p]{32}$/.test(event.origin)) return;
    const status = document.getElementById("companionStatus");
    if (event.data?.type === "ffo-panel:hello") {
      extensionPanelOrigin = event.origin;
      updateCompanionProviderControls();
    } else if (event.origin === extensionPanelOrigin && event.data?.type === "ffo-panel:opened") {
      status.textContent = "Opened in your current tab.";
    } else if (event.origin === extensionPanelOrigin && event.data?.type === "ffo-panel:failed") {
      status.textContent = "Couldn't change the current tab. Open your league there, then keep this panel open.";
    }
  });
  window.parent.postMessage({ type: "ffo-panel:ready" }, "*");
}

function updateCompanionProviderControls() {
  const button = document.getElementById("companionOpenLeague");
  if (!button || !isExtensionPanel) return;
  const url = getProviderLeagueUrl();
  const provider = FFOProviders.labels[state.activeLeague?.provider] || "Sleeper";
  const target = url?.includes("/draft/") ? "draft" : "league";
  button.textContent = url ? `Open ${provider} ${target}` : "Open league";
  button.disabled = !url;
  button.title = url ? `Show your ${provider} ${target} in the current tab` : "Connect a Sleeper league first";
}

function openProviderInCurrentTab() {
  const url = getProviderLeagueUrl();
  const status = document.getElementById("companionStatus");
  if (!url) { status.textContent = "Connect a Sleeper league first."; return; }
  if (extensionPanelOrigin) window.parent.postMessage({ type: "ffo-panel:open", url }, extensionPanelOrigin);
  else window.open(url, "_blank", "noopener,noreferrer");
}

function syncTradeRosterControls() {
  const value = document.getElementById("tradeTeamA").value;
  const options = state.managers.map((manager, index) => `<option value="${index}">${draftEscapeHtml(manager.teamName)}</option>`).join("");
  document.querySelectorAll("[data-trade-roster]").forEach(select => {
    if (select.innerHTML !== options) select.innerHTML = options;
    select.value = value;
  });
}

function renderTradeTargets({ preserveResults = false } = {}) {
  syncTradeRosterControls();
  const select = document.getElementById("tradeTargetPlayer");
  const myIndex = Number(document.getElementById("tradeTeamA").value);
  const query = normalizeDraftPlayerName(document.getElementById("tradeTargetSearch").value);
  const oldValue = select.value;
  const owners = state.managers.filter((_, index) => index !== myIndex);
  const seen = new Set();
  const targets = owners.flatMap(owner => (owner.players || []).map(id => ({ player: state.players[id], owner })))
    .filter(({ player, owner }) => player && !player.isPick && ["QB", "RB", "WR", "TE", "K", "DEF"].includes(player.position) &&
      Boolean(player.isDemo) === Boolean(state.activeLeague?.isDemo) &&
      normalizeDraftPlayerName(`${player.name} ${player.team} ${owner.teamName}`).includes(query))
    .filter(({ player }) => {
      if (seen.has(player.id)) return false;
      seen.add(player.id);
      return true;
    });
  targets.sort((a, b) => a.player.name.localeCompare(b.player.name));
  select.innerHTML = '<option value="">Choose a player from another roster</option>' +
    targets.map(({ player, owner }) => `<option value="${draftEscapeHtml(player.id)}">${draftEscapeHtml(`${player.name} · ${player.position} · ${owner.teamName}`)}</option>`).join("");
  if (targets.some(({ player }) => player.id === oldValue)) select.value = oldValue;
  document.getElementById("tradeTargetStatus").textContent = !state.managers.length ? "Connect a league to see rostered targets."
    : targets.length ? `${targets.length} matching players on other teams. Select one above.`
    : "No rostered players match this search. Clear or change your search.";
  if (!preserveResults || select.value !== oldValue) document.getElementById("tradeTargetResults").replaceChildren();
}

function getTradePackageValues(giveIds, getIds) {
  return getTradeValueMatch(giveIds.reduce((sum, id) => sum + (state.players[id]?.baseValue || 0), 0),
    getIds.reduce((sum, id) => sum + (state.players[id]?.baseValue || 0), 0), giveIds.length, getIds.length);
}

function getTradeValueMatch(giveValue, getValue, giveCount, getCount) {
  if (giveCount && getCount && giveCount !== getCount) {
    const factor = 1 - Math.min(0.18, Math.abs(giveCount - getCount) * 0.06);
    if (giveCount > getCount) giveValue = Math.round(giveValue * factor);
    else getValue = Math.round(getValue * factor);
  }
  const maxValue = Math.max(giveValue, getValue);
  return { giveValue, getValue, match: maxValue > 0 ? 100 * (1 - Math.abs(giveValue - getValue) / maxValue) : 0 };
}

function isTradeOfferOwned(offer) {
  const mine = state.managers[offer.myIndex], partner = state.managers[offer.partnerIndex];
  if (!mine || !partner || mine === partner) return false;
  if (new Set([...offer.giveIds, ...offer.getIds]).size !== offer.giveIds.length + offer.getIds.length) return false;
  return [[mine, offer.giveIds], [partner, offer.getIds]].every(([team, ids]) =>
    ids.length && ids.every(id => state.players[id] && team.players?.includes(id) &&
      state.managers.filter(owner => owner.players?.includes(id)).length === 1));
}

function getTradeRosterReview(teamA, teamB, sideA, sideB, checkCoverage = true) {
  if (!teamA || !teamB || teamA === teamB || String(teamA.rosterId) === String(teamB.rosterId)) return { reason: "Choose two different teams." };
  if (!sideA.length || !sideB.length) return { reason: "Select at least one asset on each side." };
  if (new Set([...sideA, ...sideB]).size !== sideA.length + sideB.length) return { reason: "An asset appears more than once." };
  for (const [team, ids] of [[teamA, sideA], [teamB, sideB]]) {
    if (ids.some(id => !state.players[id] || ![...(team.players || []), ...(team.ownedPicks || []).map(pick => pick.id)].includes(id) ||
      state.managers.filter(owner => state.players[id].isPick ? owner.ownedPicks?.some(pick => pick.id === id) : owner.players?.includes(id)).length !== 1)) {
      return { reason: "A selected asset is missing, ambiguously owned or no longer owned by its sending team. Refresh and revise the package." };
    }
  }
  if ([...sideA, ...sideB].some(id => state.players[id].isPick) && !isPickTradingAllowedInLeague()) return { reason: "Draft-pick trading is unavailable for this league." };
  if ([...sideA, ...sideB].some(id => !Number.isFinite(state.players[id].baseValue) || state.players[id].baseValue <= 0)) return { reason: "An asset's model value is missing or invalid. Refresh before evaluating." };
  if (!checkCoverage) return { warnings: [] };
  const slots = state.activeLeague?.rosterPositions || [];
  const capacity = slots.filter(slot => !["IR", "TAXI"].includes(slot)).length;
  const warnings = [];
  [[teamA, teamB, sideA, sideB], [teamB, teamA, sideB, sideA]].forEach(([team, partner, outgoing, incoming]) => {
    const before = getPlannerRosterIds(team);
    const sent = outgoing.filter(id => !state.players[id].isPick);
    const received = incoming.filter(id => !state.players[id].isPick);
    const after = before.filter(id => !sent.includes(id)).concat(received.filter(id => !before.includes(id)));
    const name = team.teamName.split(" (")[0];
    if (capacity && after.length > capacity) warnings.push(`${name}: ${after.length} players for ${capacity} active/bench spots; drop or reassign at least ${after.length - capacity} player(s). Displayed gains are before those moves.`);
    else if (received.length > sent.length) warnings.push(`${name}: receives ${received.length - sent.length} extra player(s). ${capacity ? `${Math.max(0, capacity - after.length)} active/bench spots remain.` : "Roster capacity is unavailable; verify space with your provider."}`);
    if (received.some(id => (partner.reserve || []).includes(id) || (partner.taxi || []).includes(id))) warnings.push(`${name}: receives IR/taxi assets. Their current inactive status is retained for lineup estimates, but destination eligibility must be checked.`);
    const eligibleAfter = before.filter(id => !sent.includes(id)).concat(received.filter(id => getPlannerRosterIds(partner).includes(id)));
    if (checkCoverage) {
      const starterSlots = slots.filter(slot => !["BN", "IR", "TAXI"].includes(slot));
      const coverage = ids => assignLineupPlayersToSlots(starterSlots, ids.map(id => state.players[id]).filter(Boolean).map(m => ({ m, score: 1 }))).filter(Boolean).length;
      const lostCoverage = coverage(before) - coverage(eligibleAfter);
      if (lostCoverage > 0) warnings.push(`${name}: loses coverage of ${lostCoverage} previously filled starter slot(s). Add an eligible replacement before setting a lineup.`);
    }
  });
  return { warnings };
}

function renderTradeRosterWarnings(review) {
  return (review.warnings || []).map(warning => `<p class="comparison-note trade-roster-warning">${draftEscapeHtml(warning)}</p>`).join("");
}

function buildTradePlayerPackages(ids, requiredId = "") {
  const players = [...new Set(ids)].map(id => state.players[id]).filter(player => player && !player.isPick &&
    Number.isFinite(player.baseValue) && player.baseValue > 0).sort((a, b) => b.baseValue - a.baseValue || a.id.localeCompare(b.id));
  const totalValue = players.reduce((sum, player) => sum + player.baseValue, 0) || 1;
  let packages = [requiredId ? [requiredId] : []];
  for (const player of players) {
    if (player.id === requiredId) continue;
    packages = packages.concat(packages.map(ids => ids.concat(player.id)));
    if (packages.length > 256) {
      // Retain varied sizes and value bands rather than exploring exponentially many roster subsets.
      const bands = new Map();
      packages.forEach(ids => {
        const value = ids.reduce((sum, id) => sum + state.players[id].baseValue, 0);
        const key = `${ids.length}:${Math.round(value / totalValue * 24)}`;
        if (!bands.has(key)) bands.set(key, ids);
      });
      const varied = [...bands.values()].sort((a, b) => a.length - b.length);
      packages = varied.length <= 256 ? varied : Array.from({ length: 256 }, (_, index) => varied[Math.floor(index * varied.length / 256)]);
    }
  }
  return packages.filter(ids => ids.length);
}

function rankTradeOffer(offer, goal) {
  // Neutral roster-wide exchanges should not outrank simpler, useful packages.
  const complexity = Math.pow(offer.giveIds.length + offer.getIds.length, 2) * 0.5;
  if (!offer.rosImpact) return offer.match * 0.1 - complexity;
  const { mine, partner } = offer.rosImpact;
  const gain = goal === "mine" ? mine : Math.min(mine, partner) * 2 + (mine + partner) * 0.5;
  return gain * 10 + offer.match * 0.1 - complexity;
}

function isTradeLineupUpgrade(offer, goal) {
  if (!offer.rosImpact) return true;
  return goal === "mine" ? offer.rosImpact.mine > 0.05
    : Math.min(offer.rosImpact.mine, offer.rosImpact.partner) >= -0.05 && Math.max(offer.rosImpact.mine, offer.rosImpact.partner) > 0.05;
}

function buildTargetTradeOffers(myIndex, targetId, size = "all", goal = "balanced", upgradesOnly = false) {
  if (!state.managers.length) return { reason: "Connect a league before generating offers." };
  if (!targetId) return { reason: "Choose a player to acquire before generating offers." };
  const mine = state.managers[myIndex], target = state.players[targetId];
  const owners = state.managers.map((team, index) => ({ team, index })).filter(({ team, index }) => index !== myIndex && team.players?.includes(targetId));
  if (!mine || !target || target.isPick || owners.length !== 1 || mine.players?.includes(targetId)) return { reason: "Choose a player uniquely owned by another team." };
  const { team: partner, index: partnerIndex } = owners[0];
  const candidates = [...new Set(mine.players || [])].map(id => state.players[id]).filter(player => player && !player.isPick &&
    Number.isFinite(player.baseValue) && player.baseValue > 0).sort((a, b) => b.baseValue - a.baseValue);
  if (!Number.isFinite(target.baseValue) || target.baseValue <= 0) return { reason: "Target value is unavailable. Refresh player data." };
  const givePackages = size === "one" ? candidates.map(player => [player.id])
    : size === "two" ? candidates.flatMap((player, index) => candidates.slice(index + 1).map(other => [player.id, other.id]))
    : buildTradePlayerPackages(mine.players || []);
  const getPackages = size === "all" ? buildTradePlayerPackages(partner.players || [], targetId) : [[targetId]];
  const ownerCounts = new Map();
  state.managers.forEach(team => [...new Set(team.players || [])].forEach(id => ownerCounts.set(id, (ownerCounts.get(id) || 0) + 1)));
  const validGivePackages = givePackages.filter(ids => ids.every(id => ownerCounts.get(id) === 1));
  const validGetPackages = getPackages.filter(ids => ids.every(id => ownerCounts.get(id) === 1));
  const packageTotals = packages => packages.map(ids => ids.reduce((sum, id) => sum + state.players[id].baseValue, 0));
  const giveTotals = packageTotals(validGivePackages), getTotals = packageTotals(validGetPackages);
  const scoringIssue = getScoringDecisionIssue([...(mine.players || []), ...(partner.players || [])]);
  const beforeMine = getPlannerRosterIds(mine), beforePartner = getPlannerRosterIds(partner);
  const canModel = !scoringIssue && [...beforeMine, ...beforePartner].every(id => Number.isFinite(state.players[id]?.seasonPpg) && Number.isFinite(state.players[id]?.projectedPoints));
  const mineBase = canModel ? calcOptimalLineup(beforeMine, true).total : 0;
  const partnerBase = canModel ? calcOptimalLineup(beforePartner, true).total : 0;
  // Profiles narrow the search; displayed impacts use the full lineup optimizer.
  const positionProfile = ids => {
    const bestByPosition = {};
    ids.forEach(id => {
      const player = state.players[id];
      if (player) bestByPosition[player.position] = Math.max(bestByPosition[player.position] || 0, player.seasonPpg);
    });
    return bestByPosition;
  };
  const profileTotal = profile => Object.values(profile).reduce((sum, points) => sum + points, 0);
  const mineProfileBase = canModel ? profileTotal(positionProfile(beforeMine)) : 0;
  const partnerProfileBase = canModel ? profileTotal(positionProfile(beforePartner)) : 0;
  const mineRemaining = canModel ? validGivePackages.map(ids => positionProfile(beforeMine.filter(id => !ids.includes(id)))) : [];
  const partnerRemaining = canModel ? validGetPackages.map(ids => positionProfile(beforePartner.filter(id => !ids.includes(id)))) : [];
  const mineIncoming = canModel ? validGetPackages.map(ids => positionProfile(ids.filter(id => beforePartner.includes(id)))) : [];
  const partnerIncoming = canModel ? validGivePackages.map(ids => positionProfile(ids.filter(id => beforeMine.includes(id)))) : [];
  const profileGain = (remaining, incoming, before) => profileTotal(remaining) - before +
    Object.entries(incoming).reduce((sum, [position, points]) => sum + Math.max(0, points - (remaining[position] || 0)), 0);
  const candidatesByShape = new Map();
  validGivePackages.forEach((giveIds, giveIndex) => validGetPackages.forEach((getIds, getIndex) => {
    const values = getTradeValueMatch(giveTotals[giveIndex], getTotals[getIndex], giveIds.length, getIds.length);
    if (values.match < 85 || new Set([...giveIds, ...getIds]).size !== giveIds.length + getIds.length) return;
    const offer = { giveIds, getIds, myIndex, partnerIndex, match: values.match, value: values.giveValue, getValue: values.getValue };
    const mineGain = canModel ? profileGain(mineRemaining[giveIndex], mineIncoming[getIndex], mineProfileBase) : 0;
    const partnerGain = canModel ? profileGain(partnerRemaining[getIndex], partnerIncoming[giveIndex], partnerProfileBase) : 0;
    offer.shortlistScore = values.match + (goal === "mine" ? mineGain : Math.min(mineGain, partnerGain) + (mineGain + partnerGain) * 0.5) * 5 -
      (giveIds.length + getIds.length) * 2;
    const shape = `${giveIds.length}:${getIds.length}`;
    const group = candidatesByShape.get(shape) || [];
    group.push(offer);
    group.sort((a, b) => b.shortlistScore - a.shortlistScore);
    if (group.length > 8) group.length = 8;
    candidatesByShape.set(shape, group);
  }));
  const groups = [...candidatesByShape.values()].sort((a, b) =>
    (a[0].giveIds.length + a[0].getIds.length) - (b[0].giveIds.length + b[0].getIds.length));
  const shortlist = groups.slice(0, 48).map(group => group[0]);
  const remaining = groups.flat().filter(offer => !shortlist.includes(offer)).sort((a, b) => b.shortlistScore - a.shortlistScore);
  shortlist.push(...remaining.slice(0, 96 - shortlist.length));
  const modeled = shortlist.map(offer => {
    const afterMine = beforeMine.filter(id => !offer.giveIds.includes(id)).concat(offer.getIds.filter(id => beforePartner.includes(id)));
    const afterPartner = beforePartner.filter(id => !offer.getIds.includes(id)).concat(offer.giveIds.filter(id => beforeMine.includes(id)));
    const rosImpact = canModel ? {
      mine: calcOptimalLineup(afterMine, true).total - mineBase,
      partner: calcOptimalLineup(afterPartner, true).total - partnerBase
    } : null;
    return { ...offer, rosImpact, rankScore: rankTradeOffer({ ...offer, rosImpact }, goal),
      impact: buildTradeLineupImpact(mine, partner, offer.giveIds, offer.getIds) };
  }).filter(offer => !upgradesOnly || isTradeLineupUpgrade(offer, goal)).sort((a, b) => b.rankScore - a.rankScore || b.match - a.match);
  // Keep distinct package shapes visible, including packages containing more than the target.
  const offers = [];
  const shapes = new Set();
  const practical = modeled.filter(offer => offer.rankScore >= (modeled[0]?.rankScore ?? 0) - 20);
  practical.forEach(offer => {
    const shape = `${offer.giveIds.length}:${offer.getIds.length}`;
    if (offers.length < 4 && !shapes.has(shape)) { offers.push(offer); shapes.add(shape); }
  });
  practical.forEach(offer => { if (offers.length < 6 && !offers.includes(offer)) offers.push(offer); });
  offers.sort((a, b) => b.rankScore - a.rankScore);
  return { offers, target, partner, scoringIssue: scoringIssue || (!canModel ? "Season PPG or player projections are unavailable; these are value-only comparisons." : "") };
}

function generateTargetTradeOffers() {
  if (getTradeWindow().closed) { renderTradeWindow(); document.getElementById("tradeTargetResults").replaceChildren(); return; }
  const result = buildTargetTradeOffers(Number(document.getElementById("tradeTeamA").value),
    document.getElementById("tradeTargetPlayer").value, document.getElementById("tradeTargetPackage").value,
    document.getElementById("tradeTargetGoal").value);
  const container = document.getElementById("tradeTargetResults");
  if (result.reason || !result.offers.length) {
    container.innerHTML = `<p class="comparison-note">${draftEscapeHtml(result.reason || "No packages meet the 85% model-value match for this preference. Try Automatic packages, another target, or the Trade Builder.")}</p>`;
    return;
  }
  container.innerHTML = `<p class="comparison-note">${result.offers.length} offers around ${draftEscapeHtml(result.target.name)} · ${draftEscapeHtml(result.partner.teamName)}. ${draftEscapeHtml(result.scoringIssue)}</p><div class="trade-target-offers">${result.offers.map((offer, index) =>
    `<article class="trade-target-offer"><strong>${offer.giveIds.length}-for-${offer.getIds.length} · ${offer.match.toFixed(0)}% model-value match</strong><div class="trade-offer-sides"><section class="trade-offer-side is-send"><h4>You send · Model value ${offer.value}</h4>${renderTradeAssetStackHTML(offer.giveIds)}</section><section class="trade-offer-side is-receive"><h4>You receive · Model value ${offer.getValue}</h4>${renderTradeAssetStackHTML(offer.getIds)}</section></div>${renderTradeOfferImpact(offer)}<button type="button" data-target-offer="${index}">Review in Builder</button></article>`).join("")}</div>`;
  container.querySelectorAll("[data-target-offer]").forEach(button => {
    button.addEventListener("click", () => {
      const offer = result.offers[Number(button.dataset.targetOffer)];
      const checked = buildTargetTradeOffers(offer.myIndex, result.target.id, document.getElementById("tradeTargetPackage").value,
        document.getElementById("tradeTargetGoal").value);
      if (!isTradeOfferOwned(offer) || Number(document.getElementById("tradeTeamA").value) !== offer.myIndex ||
        checked.reason || !checked.offers.some(candidate => candidate.partnerIndex === offer.partnerIndex &&
          candidate.giveIds.join() === offer.giveIds.join() && candidate.getIds.join() === offer.getIds.join())) {
        container.innerHTML = '<p class="comparison-note">The roster or target changed. Generate fresh offers.</p>'; return;
      }

      openTradeInBuilder(offer.giveIds, offer.getIds, offer.myIndex, offer.partnerIndex);
    });
  });
}

function renderTradeOfferImpact(offer) {
  const signed = value => `${value >= 0 ? "+" : ""}${value.toFixed(1)}`;
  const ros = offer.rosImpact ? `<p class="comparison-note">ROS lineup estimate: you ${signed(offer.rosImpact.mine)} PPG · partner ${signed(offer.rosImpact.partner)} PPG.${offer.rosImpact.mine <= 0 || offer.rosImpact.partner <= 0 ? " This is not an upgrade for both lineups." : ""}</p>` : "";
  const weekly = offer.impact.reason ? draftEscapeHtml(offer.impact.reason) : offer.impact.currentWeekLocked
    ? "A player has already kicked off; selected-week impact is unavailable."
    : `Selected-week lineup estimate: you ${signed(offer.impact.teamA.delta)} pts · partner ${signed(offer.impact.teamB.delta)} pts`;
  const explanation = !offer.rosImpact ? "Value comparison only: lineup benefits cannot be verified."
    : offer.rosImpact.mine > 0.05 && offer.rosImpact.partner > 0.05 ? "Both teams gain estimated starter points: complementary roster needs may justify this offer."
    : offer.rosImpact.mine > 0.05 ? `Your lineup improves; the partner ${offer.rosImpact.partner < -0.05 ? "loses estimated starter points and needs another reason to accept" : "gains no meaningful starter points; value or depth is the tradeoff"}.`
    : offer.rosImpact.partner > 0.05 ? "The partner improves, but your lineup does not. Consider only for asset value or depth, not as a lineup upgrade."
    : "Neither lineup meaningfully improves. This is an asset-value/depth comparison, not a starter upgrade.";
  const review = getTradeRosterReview(state.managers[offer.myIndex], state.managers[offer.partnerIndex], offer.giveIds, offer.getIds);
  return `${ros}<p class="comparison-note">${weekly}</p><p class="comparison-note">${explanation} Model-value match is not acceptance probability.</p>${renderTradeRosterWarnings(review)}`;
}

async function retryDataSync() {
  const usernameInput = document.getElementById("usernameInput");
  const username = usernameInput?.value.trim() || "";
  const view = captureLeagueView();
  if (!await requestConnectedBetaAccess()) return false;
  setStatus("Retrying data sources...");
  try {
    await initApp(true, true);
    if (state.weekSelectionExplicit) state.week = view.week;
    document.getElementById("weekSelect").value = String(state.week);
    if (username) {
      if (usernameInput) usernameInput.value = username;
      await syncUserAccount();
    }
    const index = state.leagues.findIndex(league => league.provider === view.provider && String(league.leagueId) === String(view.leagueId) && String(league.season) === String(view.season));
    if (index >= 0 && state.activeLeague !== state.leagues[index]) {
      document.getElementById("leagueSelect").value = String(index);
      await loadLeague(index);
    }
    restoreLeagueView(view);
    if (!Object.keys(state.dataErrors).length) {
      setStatus(state.activeLeague
        ? `Synced ${state.activeLeague.name} (${state.activeLeague.playoffTeams}-Team Playoff) • Week ${state.week}`
        : `Ready | ${state.season} NFL Season • ${Object.keys(state.players).length.toLocaleString()} profiles loaded`);
    }
  } catch (error) {
    markDataSource("league", error);
    setStatus(`Data sync failed: ${error.message}`);
  } finally {
    renderDataFreshness();
  }
}

async function refreshActiveLeagueData() {
  const league = state.activeLeague;
  if (!league) return retryDataSync();
  if (league.isDemo) {
    setStatus("The demo is a fixed fictional snapshot, not a live league.");
    return;
  }
  if (league.provider === "yahoo") {
    setStatus("Yahoo roster data is a file snapshot. Re-import the file to refresh it.");
    return;
  }
  if (!await requestConnectedBetaAccess()) return false;

  const leagueIndex = state.leagues.indexOf(league);
  const view = captureLeagueView();
  if (leagueIndex < 0) {
    const error = new Error("The active league is no longer in the connected league list. Reconnect the provider and try again.");
    markDataSource("league", error);
    setStatus(error.message);
    return;
  }

  setStatus(`Refreshing ${league.name}...`);
  try {
    await refreshPlayerStatuses();
    if (league.provider === "espn") {
      const data = await fetchEspnLeague(league.leagueId, league.season);
      state.leagues[leagueIndex] = { ...league, espnData: data, season: String(data.seasonId || league.season) };
    }
    await loadLeague(leagueIndex);
    restoreLeagueView(view);
    await refreshGameDaySchedule(true);
    markDataSource("league");
    setStatus(`Refreshed ${state.activeLeague.name} • Week ${state.week}`);
  } catch (error) {
    markDataSource("league", error);
    const message = error instanceof Error ? error.message : String(error);
    setStatus(`Could not refresh ${league.name}. ${message}`);
  } finally {
    renderDataFreshness();
  }
}

async function refreshPlayerStatuses() {
  let changed = false;
  try {
    const players = await fetchJson("https://api.sleeper.app/v1/players/nfl");
    if (!players || typeof players !== "object" || Array.isArray(players) || !Object.keys(players).length) throw new Error("Player status response is empty or invalid.");
    const checkedAt = Date.now();
    for (const [id, data] of Object.entries(players)) {
      const player = state.players[id];
      if (!player || player.isDemo || player.isPick) continue;
      const status = data.injury_status || (data.status === "Injured Reserve" ? "IR" : "Healthy");
      if (player.injuryStatus !== status) changed = true;
      player.injuryStatus = status;
      player.statusCheckedAt = checkedAt;
      player.statusSource = "Sleeper player database";
    }
    await setCachedPlayers(players);
    markDataSource("players", null, checkedAt);
  } catch (error) {
    markDataSource("players", error);
  }
  return changed;
}

// An open page would otherwise keep the injuries and projections it loaded with, through a late scratch.
const LIVE_TOOLS = new Set(["tab-roster", "tab-opt", "tab-waiver", "tab-inbox", "tab-cards", "tab-intel", "tab-matchup", "tab-compare", "tab-standings", "tab-planner"]);
const LIVE_RETRY_MS = 60000, STATUS_WARNING_MS = 30 * 60000;
const liveCheck = { at: 0, running: false, redraw: false, retry: false }; // retry: the last projection check failed, so the ones on screen are kept.
const activeTabId = () => document.querySelector(".tab-page.active")?.id || "";

function redrawLiveTools() {
  if (!liveCheck.redraw || !LIVE_TOOLS.has(activeTabId()) || document.hidden) return;
  liveCheck.redraw = false;
  recalcAllPlayers();
  renderAllViews(Number(document.getElementById("teamSelect")?.value || 0));
  if (activeTabId() === "tab-inbox") renderGMInbox();
}

async function refreshLiveInputs() {
  const league = state.activeLeague, gameday = window.FFOGameday, alerts = Boolean(gameday?.alertsEnabled());
  if (liveCheck.running || connectionSyncBusy || league?.provider !== "sleeper" || state.workspaceSnapshot || !state.managers.length || !window.FFOUsage?.isAllowed()) return;
  // Alerts promise to notice a ruled-out starter in the background too.
  if (!alerts && (document.hidden || !LIVE_TOOLS.has(activeTabId()))) return;
  redrawLiveTools();
  const now = Date.now();
  if ((!liveCheck.retry && now - (state.dataFreshness.players || 0) < PLAYER_FEED_TTL_MS) || now - liveCheck.at < LIVE_RETRY_MS) return;
  Object.assign(liveCheck, { running: true, at: now });
  try {
    const key = getLeagueRecordsKey(), week = state.week, season = league.season || state.season;
    if (Number(week) === Number(state.currentNflWeek)) scheduleProjectionCache.delete(`${season}:${week}`);
    const [changed, projections] = await Promise.all([refreshPlayerStatuses(), fetchSleeperWeekProjections(season, week).catch(error => { console.error("Projection check failed:", error); return null; })]);
    liveCheck.retry = !projections;
    if (getLeagueRecordsKey() !== key || state.week !== week || connectionSyncBusy) return;
    let moved = false;
    if (projections) {
      const ids = new Set(state.managers.flatMap(manager => manager.players || []));
      moved = [...ids].some(id => ["pts_std", "pts_half_ppr", "pts_ppr"].some(field => (projections[id]?.[field] ?? null) !== (state.rawProj[id]?.[field] ?? null)));
      state.rawProj = projections;
      markDataSource("projections");
    }
    if (changed || moved) {
      liveCheck.redraw = true;
      redrawLiveTools();
    }
    if (changed || moved || alerts) await gameday?.refresh();
  } finally {
    liveCheck.running = false;
    renderDecisionDataStatus();
  }
}

// Scores and win chances on these pages come from Gameday, which only updates itself while it is open.
const LIVE_SCORE_TOOLS = new Set(["tab-roster", "tab-matchup", "tab-inbox", "tab-waiver", "tab-bracket", "tab-planner", "tab-standings"]);
function refreshLiveScores() {
  const gameday = window.FFOGameday, data = gameday?.data;
  if (document.hidden || !LIVE_SCORE_TOOLS.has(activeTabId()) || !window.FFOUsage?.isAllowed() || !gameday || gameday.freshness.loading) return;
  if (!data) { if (state.activeLeague && !state.activeLeague.isDemo) gameday.ensureData(); return; }
  const now = Date.now(), playing = data.scoreboard?.games?.some(game => game.state === "in" || (game.state === "pre" && game.kickoff && game.kickoff <= now));
  if (now - gameday.freshness.checkedAt >= (playing ? 60000 : PLAYER_FEED_TTL_MS)) gameday.refresh();
}

// Where a player's week stands: points so far plus the projection for the rest. started is false before kickoff.
function getLiveProjection(player) {
  const projected = Number(player?.projectedPoints) || 0, before = { total: projected, scored: 0, left: projected, started: false, final: false };
  const data = window.FFOGameday?.data, league = state.activeLeague;
  if (!player || !data || league?.isDemo || state.workspaceSnapshot || Number(data.week) !== Number(state.week) || String(data.season) !== String(league?.season)) return before;
  const entry = data.leagues.find(item => item.key === `${league.provider}:${league.leagueId}`), game = data.scoreboard?.byTeam?.[normalizeTeamCode(player.team)];
  if (!entry?.pickup || !["in", "post"].includes(game?.state)) return before;
  const scored = Number(entry.pickup.points?.[player.id]) || 0, left = game.state === "post" ? 0 : projected * (Number(game.remaining) || 0);
  return { total: scored + left, scored, left, started: true, final: game.state === "post" };
}

// This league's Gameday entry, when Gameday holds the week on screen.
function getGamedayEntry() {
  const data = window.FFOGameday?.data, league = state.activeLeague;
  if (!data || !league || league.isDemo || state.workspaceSnapshot || Number(data.week) !== Number(state.week) || String(data.season) !== String(league.season)) return null;
  return data.leagues.find(item => item.key === `${league.provider}:${league.leagueId}`) || null;
}

// Totals for any set of players, in the shape Gameday's win chance formula takes.
function getLineupSide(players) {
  const items = players.filter(Boolean).map(player => ({ ...getLiveProjection(player), projected: Number(player.projectedPoints) || 0 }));
  return {
    points: items.reduce((sum, item) => sum + item.scored, 0), projected: items.reduce((sum, item) => sum + item.total, 0),
    variance: items.reduce((sum, item) => sum + (item.projected ? 0.2025 * item.projected * item.left : 0), 0), started: items.some(item => item.started)
  };
}

function getLiveWinProb(playersA, playersB) {
  return window.FFOGameday.winProbability(getLineupSide(playersA), getLineupSide(playersB));
}

// One team's set lineup this week: Gameday's own totals when it has them, otherwise the starters loaded with the league.
function getSetLineupSide(rosterId) {
  const entry = getGamedayEntry(), id = String(rosterId);
  const live = entry?.sides?.find(side => side.teamId === id) || [entry?.me, entry?.opp].find(side => side && String(side.teamId) === id);
  if (live) return { points: live.points, projected: live.projected, variance: live.variance, started: live.players.some(player => ["in", "post"].includes(player.gameState)) };
  const starters = (state.managers.find(manager => String(manager.rosterId) === id)?.starters || []).map(starter => state.players[starter]).filter(Boolean);
  return starters.length ? getLineupSide(starters) : null;
}

// Every page's win chance for a matchup this week, so the same game never shows two numbers.
function getMatchupOdds(rosterIdA, rosterIdB) {
  const a = getSetLineupSide(rosterIdA), b = getSetLineupSide(rosterIdB);
  return a && b ? { a, b, pct: window.FFOGameday?.winProbability(a, b) ?? null } : null;
}

// ESPN's originals are about 250 KB each; its resizer returns the same photo at the size shown here for about 20 KB.
function espnHeadshotUrl(id) {
  return `https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/${encodeURIComponent(id)}.png&w=240&h=174`;
}

function avatarUrl(m) {
  if (!m || !m.id || m.id === "0" || m.isPick) return "";
  if (m.isDemo) return "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 60'%3E%3Ccircle cx='30' cy='21' r='11' fill='%23888'/%3E%3Cpath d='M9 59V49a21 21 0 0 1 42 0v10' fill='%23888'/%3E%3C/svg%3E";
  if (m.photo) return m.photo;
  if (m.espnId) return espnHeadshotUrl(m.espnId);
  if (m.position === "DEF" || m.position === "D/ST") {
    let c = (m.id || m.team || "").toLowerCase().trim();
    if (c === "jac") c = "jax"; if (c === "la") c = "lar";
    return `https://sleepercdn.com/images/team_logos/nfl/${c}.png`;
  }

  return `https://sleepercdn.com/content/nfl/players/thumb/${m.id}.jpg`;
}

function playerSurname(name) {
  const parts = String(name || "").trim().split(/\s+/);
  const surname = parts.length > 1 ? parts.slice(1) : parts;
  return surname.map(part => /^junior$|^jr\.?$/i.test(part) ? "Jr." : /^senior$|^sr\.?$/i.test(part) ? "Sr." : part).join(" ");
}

function renderPlayerProfile(player, detail = "") {
  if (!player) return '<span class="comparison-note">Player unavailable</span>';
  return `<div class="visual-player-profile">${renderComparisonPortrait(player)}<div><strong>${draftEscapeHtml(player.name)}</strong><small>${draftEscapeHtml(`${player.position} · ${player.team || "FA"} · ${player.injuryStatus || "Status unknown"}`)}</small>${detail ? `<small>${draftEscapeHtml(detail)}</small>` : ""}</div></div>`;
}

function teamLogoUrl(team) {
  if (!team || team === "FA" || String(team).startsWith("via ")) return "";
  let k = team.toLowerCase().trim();
  if (k === "jac") k = "jax"; if (k === "la") k = "lar";
  return `https://sleepercdn.com/images/team_logos/nfl/${k}.png`;
}

function posBadgeStyle(pos) {
  if (pos === "RB") return "background:rgba(48,209,88,0.16);color:#30D158;";
  if (pos === "WR") return "background:rgba(10,132,255,0.16);color:#0A84FF;";
  if (pos === "TE") return "background:rgba(255,214,10,0.16);color:#FFD60A;";
  if (pos === "QB") return "background:rgba(255,69,58,0.16);color:#FF453A;";
  if (pos === "DEF") return "background:rgba(191,90,242,0.16);color:#BF5AF2;";
  return "background:rgba(100,210,255,0.16);color:#64D2FF;";
}

function isPosEligible(pos, slot) {
  const position = String(pos || "").trim().toUpperCase();
  const lineupSlot = String(slot || "").trim().toUpperCase();
  if (["BN", "IR", "TAXI"].includes(lineupSlot) || position === lineupSlot) return true;
  if (["FLEX", "W/R/T", "WRRB_FLEX"].includes(lineupSlot)) return ["RB", "WR", "TE"].includes(position);
  if (["SUPER_FLEX", "SUPERFLEX", "Q/W/R/T"].includes(lineupSlot)) return ["QB", "RB", "WR", "TE"].includes(position);
  if (["WR/RB", "W/R"].includes(lineupSlot)) return ["WR", "RB"].includes(position);
  if (["REC_FLEX", "W/T", "WR/TE"].includes(lineupSlot)) return ["WR", "TE"].includes(position);
  if (lineupSlot === "IDP_FLEX") return ["DL", "DE", "DT", "NT", "EDGE", "LB", "CB", "S", "DB", "IDP"].includes(position);
  if (["DEF", "D/ST"].includes(lineupSlot)) return ["DEF", "D/ST"].includes(position);
  return false;
}

function replacementPpg(pos) { return { QB:15.2, RB:7.8, WR:8.4, TE:6.2, DEF:6.5, K:7.0 }[pos] || 8.0; }

function normalizeGameDaySchedule(data, now = Date.now()) {
  const byTeam = {};
  (data.events || []).forEach(event => {
    const competition = event.competitions?.[0];
    if (!competition) return;
    const kickoff = Date.parse(event.date || competition.date || "");
    const eventStatus = event.status?.type || competition.status?.type || {};
    const startsAt = Number.isFinite(kickoff) ? kickoff : 0;
    const completed = Boolean(eventStatus.completed) || eventStatus.state === "post";
    const inProgress = eventStatus.state === "in" || /IN[_ ]?PROGRESS/i.test(eventStatus.name || "");
    const started = completed || inProgress || Boolean(startsAt && now >= startsAt);
    const status = completed ? "final" : inProgress ? "live" : started ? "locked" : "upcoming";
    (competition.competitors || []).forEach(competitor => {
      const team = normalizeTeamCode(competitor.team?.abbreviation);
      if (!team) return;
      byTeam[team] = {
        status, kickoff: startsAt || null, eventId: String(event.id || event.name || team),
        eventName: event.name || "NFL game", isHome: competitor.homeAway === "home" ? true : competitor.homeAway === "away" ? false : null,
        opponent: (competition.competitors || []).find(other => other !== competitor)?.team?.abbreviation || ""
      };
    });
  });
  return byTeam;
}

async function refreshGameDaySchedule(forceRefresh = false) {
  if (state.workspaceSnapshot) return false;
  const league = state.activeLeague;
  if (!league) return false;
  if (league.isDemo) return false;
  const key = `${league.season}:${state.week}`;
  if (!forceRefresh && state.gameDayScheduleKey === key && Date.now() - state.gameDayScheduleCheckedAt < 60000) return state.gameDayScheduleAvailable;
  state.gameDayScheduleKey = key;
  state.gameDayScheduleCheckedAt = Date.now();
  state.gameDayScheduleAvailable = false;
  state.gameDayByTeam = {};
  try {
    const endpoint = new URL("https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard");
    endpoint.searchParams.set("seasontype", "2");
    endpoint.searchParams.set("week", String(state.week));
    endpoint.searchParams.set("year", String(league.season));
    const data = await fetchJson(endpoint);
    if (state.activeLeague !== league || `${state.activeLeague.season}:${state.week}` !== key) return false;
    state.gameDayByTeam = normalizeGameDaySchedule(data);
    state.gameDayScheduleAvailable = Object.keys(state.gameDayByTeam).length > 0;
    if (!state.gameDayScheduleAvailable) throw new Error("No kickoff times returned for this week.");
    markDataSource("kickoffs");
  } catch (error) {
    if (state.activeLeague !== league || `${state.activeLeague.season}:${state.week}` !== key) return false;
    state.gameDayByTeam = {};
    markDataSource("kickoffs", error);
  }
  const lockStatus = document.getElementById("optimizerLockStatus");
  if (lockStatus) lockStatus.textContent = getGameDaySummary();
  return state.gameDayScheduleAvailable;
}

function getGameDaySummary() {
  if (!state.gameDayScheduleAvailable) return "Kickoff data unavailable · lock filtering disabled";
  const uniqueGames = [...new Map(Object.values(state.gameDayByTeam).map(game => [game.eventId, game])).values()];
  const now = Date.now();
  const locked = uniqueGames.filter(game => ["locked", "live", "final"].includes(game.status) || (game.kickoff && game.kickoff <= now)).length;
  const upcoming = uniqueGames.filter(game => game.status === "upcoming" && game.kickoff > now).sort((a, b) => a.kickoff - b.kickoff)[0];
  return `${locked} game${locked === 1 ? "" : "s"} locked${upcoming ? ` · next kickoff ${new Date(upcoming.kickoff).toLocaleString(undefined, { timeZoneName: "short" })}` : ""}`;
}

// Date formatting is slow and lineup models ask for the same few kickoffs thousands of times.
const kickoffLabels = new Map();
function formatKickoff(kickoff) {
  if (!kickoffLabels.has(kickoff)) kickoffLabels.set(kickoff, new Date(kickoff).toLocaleString(undefined, { timeZoneName: "short" }));
  return kickoffLabels.get(kickoff);
}

function getPlayerGameDayStatus(player) {
  if (player?.isDemo) return { status: "unknown", label: "Fictional player", locked: false };
  if (!player?.team || player.team === "FA") return { status: "unknown", label: "Kickoff unknown", locked: false };
  const game = state.gameDayByTeam[normalizeTeamCode(player.team)];
  if (!state.gameDayScheduleAvailable || !game) return { status: "unknown", label: "Kickoff unavailable", locked: false };
  if (game.status === "final") return { ...game, label: "Final", locked: true };
  if (game.status === "live") return { ...game, label: "Live", locked: true };
  if (game.status === "locked" || (game.kickoff && Date.now() >= game.kickoff)) return { ...game, status: "locked", label: "Locked", locked: true };
  const kickoffLabel = game.kickoff ? formatKickoff(game.kickoff) : "Scheduled";
  return { ...game, label: `Kickoff ${kickoffLabel}`, locked: false };
}

function getLineupLockConstraints(manager) {
  if (!manager || !state.gameDayScheduleAvailable) return { requiredPlayerIds: [], excludedPlayerIds: [], lockedSlots: {} };
  const starters = new Set((manager.starters || []).filter(Boolean).map(String));
  const requiredPlayerIds = [];
  const excludedPlayerIds = [];
  (manager.players || []).forEach(playerId => {
    const id = String(playerId);
    const player = state.players[id];
    if (!player || !getPlayerGameDayStatus(player).locked) return;
    if (starters.has(id)) requiredPlayerIds.push(id);
    else excludedPlayerIds.push(id);
  });
  const lockedSlots = Object.fromEntries((manager.starters || []).flatMap((id, index) =>
    requiredPlayerIds.includes(String(id)) ? [[index, String(id)]] : []));
  return { requiredPlayerIds, excludedPlayerIds, lockedSlots };
}

function getDecisionLineupConstraints(manager, rosterIds = manager?.players || []) {
  const locks = getLineupLockConstraints(manager);
  const required = new Set(locks.requiredPlayerIds.map(String));
  const inactive = new Set([...(manager?.reserve || []), ...(manager?.taxi || [])].map(String));
  const unavailable = rosterIds.filter(id => {
    const player = state.players[id];
    return player && !required.has(String(id)) &&
      (inactive.has(String(id)) || !Number.isFinite(player.projectedPoints) ||
        ["Out", "IR", "PUP", "Suspended"].includes(player.injuryStatus) || player.byeWeek === state.week);
  });
  return { ...locks, excludedPlayerIds: [...new Set([...locks.excludedPlayerIds, ...unavailable].map(String))] };
}

function getOutgoingLineupPlayer(manager, optimalSlots, index) {
  let current = state.players[manager.starters?.[index]];
  // Follow retained starters across slots to find who actually leaves the lineup.
  while (current && optimalSlots.has(String(current.id))) {
    current = state.players[manager.starters?.[optimalSlots.get(String(current.id))]];
  }
  return current;
}

function buildGameDayChecklist(manager, now = Date.now()) {
  if (!state.activeLeague || !manager) return { items: [], reason: "Connect a league and select a roster." };
  const slots = (state.activeLeague.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot));
  if (!slots.length) return { items: [], reason: "Starter-slot settings are missing." };
  const rosterIds = getPlannerRosterIds(manager);
  const optimal = calcOptimalLineup(rosterIds, false, getDecisionLineupConstraints(manager, rosterIds));
  const starters = new Set((manager.starters || []).map(String));
  const optimalSlots = new Map(optimal.filled.flatMap((player, index) => player ? [[String(player.id), index]] : []));
  const replacements = optimal.filled.flatMap((player, index) =>
    player && !starters.has(String(player.id)) && Number.isFinite(player.projectedPoints) && player.projectedPoints > 0
      ? [{ player, outgoing: getOutgoingLineupPlayer(manager, optimalSlots, index) }] : []);
  const usedReplacements = new Set();
  const items = [];
  slots.forEach((slot, index) => {
    const current = state.players[manager.starters?.[index]];
    const status = getPlayerGameDayStatus(current);
    const risk = !current || ["Out", "IR", "PUP", "Suspended", "Doubtful", "Questionable"].includes(current.injuryStatus) ||
      current.byeWeek === state.week || !isPosEligible(current.position, slot);
    if (!risk) return;
    const best = replacements.find(({ player, outgoing }) => !usedReplacements.has(String(player.id)) &&
      (current ? String(outgoing?.id) === String(current.id) : !outgoing && isPosEligible(player.position, slot)))?.player;
    const alternative = !status.locked && best && !getPlayerGameDayStatus(best).locked ? best : null;
    if (alternative) usedReplacements.add(String(alternative.id));
    const title = !current ? `${slot}: empty slot` : `${current.name}: ${current.byeWeek === state.week ? "bye" : !isPosEligible(current.position, slot) ? `not eligible for ${slot}` : current.injuryStatus}`;
    const action = status.locked ? "Kickoff passed; check provider rules" : alternative ? `Review ${alternative.name} (${Number(alternative.projectedPoints).toFixed(1)} projected)` : "Review lineup / find coverage";
    items.push({ title, action, locked: status.locked, playerId: current?.id || "", replacementId: alternative?.id || "", kickoff: status.kickoff || null });
  });
  const next = rosterIds.map(id => getPlayerGameDayStatus(state.players[id])).filter(status => !status.locked && status.kickoff > now)
    .sort((a, b) => a.kickoff - b.kickoff)[0];
  const unknown = rosterIds.filter(id => getPlayerGameDayStatus(state.players[id]).status === "unknown").length;
  return { items, nextKickoff: next?.kickoff || null, unknown, slots: slots.length };
}

function renderGameDayChecklist(manager) {
  const report = buildGameDayChecklist(manager);
  const demo = Boolean(state.activeLeague?.isDemo);
  for (const id of ["gmChecklist", "optimizerChecklist"]) {
    const container = document.getElementById(id);
    if (!container) continue;
    container.hidden = !state.activeLeague || !manager;
    if (container.hidden) continue;
    const limit = id === "gmChecklist" ? 3 : report.items.length;
    container.innerHTML = `<div class="draft-panel-heading"><h3>${demo ? "Sample availability scenario" : "Before kickoff"}${report.items.length ? ` · ${report.items.length} to check` : ""}</h3>${id === "gmChecklist" ? '<button type="button" class="btn-builder-action" data-gm-open="lineup">Review lineup</button>' : ""}</div>
      ${report.reason ? `<p class="comparison-note">${draftEscapeHtml(report.reason)}</p>` : report.items.length ? `<ul class="decision-checklist">${report.items.slice(0, limit).map(item => {
        const player = state.players[item.playerId];
        const update = player ? getPlayerStatusUpdate(player) : null;
        const game = player ? getPlayerGameDayStatus(player) : null;
        const matchup = game?.opponent ? `${game.isHome === true ? "vs" : game.isHome === false ? "at" : "Opponent"} ${game.opponent}` : "Opponent unverified";
        return `<li>${player ? renderPlayerProfile(player, `${Number.isFinite(player.projectedPoints) ? `${player.projectedPoints.toFixed(1)} projected · ` : ""}${matchup}`) : ""}<strong>${draftEscapeHtml(item.title)}</strong><span>${draftEscapeHtml(item.action)}${item.kickoff ? ` · ${new Date(item.kickoff).toLocaleString()}` : ""}</span>${item.replacementId ? renderPlayerProfile(state.players[item.replacementId], "Available lineup alternative; verify provider rules") : ""}${update ? `<small>${draftEscapeHtml(update.label)}${update.url ? ` · <a href="${draftEscapeHtml(update.url)}" target="_blank" rel="noopener">Player updates</a>` : ""}</small>` : ""}</li>`;
      }).join("")}</ul>${report.items.length > limit ? `<p class="comparison-note">${report.items.length - limit} more in Lineup Optimizer.</p>` : ""}` : '<p class="comparison-note">No starter flags.</p>'}
      ${demo ? '<p class="comparison-note">Fictional players and availability flags; no live kickoff checks.</p>' : report.nextKickoff || report.unknown ? `<p class="comparison-note">${report.nextKickoff ? `Next kickoff: ${new Date(report.nextKickoff).toLocaleString()}. ` : ""}${report.unknown ? `${report.unknown} kickoff${report.unknown === 1 ? "" : "s"} unverified.` : ""}</p>` : ""}
      <details class="gm-action-details" ${demo ? "hidden" : ""}><summary>Player status sources &amp; limits</summary><ul class="decision-checklist">${(manager.starters || []).map(id => state.players[id]).filter(player => player && !["Healthy", ""].includes(player.injuryStatus || "")).slice(0, 5).map(player => {
        const update = getPlayerStatusUpdate(player);
        return `<li><strong>${draftEscapeHtml(player.name)} · ${draftEscapeHtml(player.injuryStatus || "Unknown")}</strong><span>${draftEscapeHtml(update.label)}${update.url ? ` · <a href="${update.url}" target="_blank" rel="noopener">Check player source</a>` : ""}</span></li>`;
      }).join("")}</ul><p class="comparison-note">Reload for updates. Check official active lists and provider lock rules before kickoff. Flags cover empty, ineligible, bye and injury-flagged starters. Provider observations are not a licensed news feed; no closed-browser push alerts.</p></details>`;
  }
}

function getPlayerStatusUpdate(player) {
  if (player.isDemo) return { label: "Fictional demo status; not a real injury report", url: "", checkedAt: null };
  const snapshot = state.workspaceSnapshot || state.activeLeague?.provider === "yahoo" || player.isDemo;
  const timestamp = snapshot ? null : player.statusCheckedAt || state.dataFreshness.players;
  const label = snapshot ? "Snapshot status; freshness unverified" : `${player.statusSource || "Loaded player database"} · ${timestamp ? `checked ${new Date(timestamp).toLocaleString()}` : "check time unavailable"}`;
  const url = player.isDemo ? "" : player.espnId && /^\d+$/.test(player.espnId)
    ? `https://www.espn.com/nfl/player/_/id/${player.espnId}`
    : NFL_TEAM_NAMES[normalizeTeamCode(player.team)] ? `https://www.espn.com/nfl/team/injuries/_/name/${normalizeTeamCode(player.team).toLowerCase()}` : "";
  return { label, url, checkedAt: timestamp || null };
}

function defaultRealisticProj(m) {
  if (m.position !== "DEF" && (!m.team || m.team === "FA" || !m.isCurrentNfl || ["Out","IR","Suspended","PUP"].includes(m.injuryStatus))) return 0;
  if (m.byeWeek > 0 && m.byeWeek === state.week) return 0;
  if (m.position === "DEF") {
    const defRank = getDvpRanksForSeason(state.activeLeague?.season || state.season || DEFAULT_SEASON).RB[m.team] || 16;
    return Number((9.4 - (defRank - 1) * 0.11).toFixed(2));
  }
  if (m.searchRank > 800) return 0.5;
  let b = { QB:16.5, RB:11.5, WR:12.0, TE:8.2 }[m.position] || 7.6;
  if (m.searchRank < 35) b += 4.5;
  else if (m.searchRank < 90) b += 2.2;
  else if (m.searchRank > 260 && m.position !== "K") b *= 0.45;
  return b;
}

function computeLeagueProj(m, st, rules) {
  m.projectionScoringIssue = "";
  m.unprojectedRules = [];
  m.projectionSource = "stat projection";
  if (m.isDemo) return ["Out", "IR", "Suspended", "PUP"].includes(m.injuryStatus) ? 0 : Math.max(0, st?.pts_ppr || 0);
  const sleeperProjectionFeedIsAuthoritative = state.activeLeague?.provider === "sleeper"
    && Boolean(state.dataFreshness.projections)
    && !state.dataErrors.projections;
  if (m.position !== "DEF" && (!m.team || m.team === "FA" || !m.isCurrentNfl || ["Out","IR","Suspended","PUP"].includes(m.injuryStatus))) return 0;
  if (m.byeWeek > 0 && m.byeWeek === state.week) return 0;
  if (state.activeLeague?.provider === "yahoo") {
    m.projectionSource = "imported total";
    return Number.isFinite(st?.pts_ppr) ? st.pts_ppr : m.projectedPoints;
  }
  const coverage = scoreConfiguredStats(st, rules, m.position);
  const scored = coverage.points;
  if (scored !== null) {
    m.unprojectedRules = coverage.unprojected || [];
    if (st?.ffoContext === `${getLeagueRecordsKey()}:${state.week}`) m.projectionSource = "ESPN league-scored projection";
    return scored;
  }
  // Sleeper leaves a player's stats out entirely when it does not expect him to play.
  if (sleeperProjectionFeedIsAuthoritative && !coverage.unsupported.length && !Object.entries(st || {}).some(([key, value]) => value != null && /^(?:pts_|pass_|rush_|rec(?:_|$)|fg|xp|sack|int$)/.test(key))) {
    m.projectionScoringIssue = "no weekly projection";
    m.projectionSource = "not projected";
    return 0;
  }
  m.projectionScoringIssue = [...coverage.unsupported, ...coverage.missing].join(", ");
  m.projectionSource = sleeperProjectionFeedIsAuthoritative ? "unavailable" : "model fallback";
  if (sleeperProjectionFeedIsAuthoritative) return 0;
  return defaultRealisticProj(m);
}

function scoreConfiguredStats(stats, rules, position, provider = state.activeLeague?.provider || "sleeper") {
  if (provider === "yahoo") return { points: Number.isFinite(stats?.pts_ppr) ? stats.pts_ppr : null, unsupported: [], missing: ["Imported totals are not independently verified"] };
  if (provider === "espn" && rules === state.activeLeague?.scoringSettings && stats?.ffoContext === `${getLeagueRecordsKey()}:${state.week}` && Number.isFinite(stats.ffoAppliedTotal)) {
    return { points: stats.ffoAppliedTotal, unsupported: [], missing: [] };
  }
  // Older snapshots only retained the reception preset, not a full rule set.
  if (provider !== "espn" && Object.keys(rules || {}).every(key => key === "rec")) {
    const rec = rules?.rec ?? 1;
    const key = rec === 1 ? "pts_ppr" : rec === 0.5 ? "pts_half_ppr" : rec === 0 ? "pts_std" : "";
    if (key && Number.isFinite(stats?.[key])) return { points: stats[key], unsupported: [], missing: [] };
  }
  const nativeStats = provider === "espn" && rules === state.activeLeague?.scoringSettings &&
    stats?.ffoContext === `${getLeagueRecordsKey()}:${state.week}` ? stats.ffoEspnStats : null;
  return FFOScoring.scoreStatLine(nativeStats || stats, rules, { provider, position });
}

function scoreLeagueStatLine(stats, rules, position) {
  return scoreConfiguredStats(stats, rules, position).points;
}

function getScoringDecisionIssue(playerIds = state.managers.flatMap(manager => manager.players || [])) {
  if (!state.activeLeague || state.activeLeague.isDemo || state.activeLeague.provider === "yahoo") return "";
  const report = FFOScoring.describe(state.activeLeague.scoringSettings || {}, state.activeLeague.provider);
  const providerTotals = playerIds.length && playerIds.every(id => state.players[id]?.projectionSource === "ESPN league-scored projection");
  if (report.unsupported.length && !providerTotals) return `Unsupported scoring rules: ${report.unsupported.join(", ")}. Projection-based recommendations are unavailable; provider actual scores remain usable.`;
  const missing = [...new Set(playerIds)].filter(id => state.players[id]?.projectionScoringIssue && state.players[id].projectionSource !== "not projected");
  return missing.length ? `${missing.length} player projection${missing.length === 1 ? " has" : "s have"} incomplete scoring inputs. Custom-scored recommendations are paused; Lineup Optimizer still shows available provider baseline estimates.` : "";
}

// Says what a complete-looking projection leaves out: bonuses Sleeper does not project, and players it skipped.
function getProjectionGapNote() {
  if (state.activeLeague?.provider !== "sleeper") return "";
  const players = [...new Set(state.managers.flatMap(manager => manager.players || []))].map(id => state.players[id]).filter(Boolean);
  const bonuses = [...new Set(players.flatMap(player => player.unprojectedRules || []))].filter(key => /^bonus_|_(?:40p|50p|fd)$|^[kp]r_/.test(key));
  const skipped = players.filter(player => player.projectionSource === "not projected");
  return [bonuses.length ? `Sleeper does not project some of your league's bonuses, so they count as zero: ${bonuses.join(", ")}.` : "",
    skipped.length ? `Sleeper has no projection this week for ${skipped.length} rostered player${skipped.length === 1 ? "" : "s"}, who count${skipped.length === 1 ? "s" : ""} as zero: ${skipped.slice(0, 8).map(player => player.name).join(", ")}${skipped.length > 8 ? " and others" : ""}.` : ""].filter(Boolean).join(" ");
}

function getResolvedPlayoffTeamCount() {
  const override = document.getElementById("bracketTeamsOverride")?.value || "AUTO";
  const totManagers = state.managers.length || 12;
  let raw = override === "AUTO" ? (state.activeLeague?.playoffTeams || 6) : parseInt(override, 10);
  if (![4, 6, 7, 8].includes(raw)) raw = raw <= 4 ? 4 : (raw === 7 ? 7 : (raw >= 8 ? 8 : 6));
  return Math.min(raw, Math.max(4, totManagers));
}

function getResolvedBracketReseedMode() {
  const override = document.getElementById("bracketReseedMode")?.value || "AUTO";
  if (override !== "AUTO") return override;
  return state.activeLeague?.playoffSeedType === 1 ? "RESEED" : "FIXED";
}

function getPlayoffRoundWeeksStructure() {
  const lg = state.activeLeague;
  const pTeams = getResolvedPlayoffTeamCount();
  const numRounds = pTeams <= 4 ? 2 : 3;
  const rType = lg?.playoffRoundType || 0;
  let startWk = lg?.playoffWeekStart || (pTeams <= 4 ? 16 : 15);
  startWk = Math.min(17, Math.max(13, startWk));

  const rounds = [];
  let cur = startWk;
  for (let r = 0; r < numRounds; r++) {
    const isFinal = (r === numRounds - 1);
    const span = (rType === 2 || (rType === 1 && isFinal)) ? 2 : 1;
    const wks = [];
    for (let s = 0; s < span; s++) { if (cur <= 18) wks.push(cur++); }
    if (!wks.length) wks.push(17);
    rounds.push(wks);
  }
  return rounds;
}

function getPlayoffWeeksForActiveLeague() {
  const rounds = getPlayoffRoundWeeksStructure();
  const flat = [];
  rounds.forEach(rw => rw.forEach(w => { if (!flat.includes(w)) flat.push(w); }));
  return flat.length ? flat : [15, 16, 17];
}

function isPickTradingAllowedInLeague() {
  const lt = state.activeLeague?.leagueType || 0;
  return lt === 1 || lt === 2;
}

function computeSosWindowMetrics(teamAbbr, weeks, pos) {
  let normTeam = (teamAbbr || "").toUpperCase().trim();
  if (normTeam === "JAC") normTeam = "JAX"; if (normTeam === "LA") normTeam = "LAR";

  let sumRank = 0, activeGames = 0, smashCount = 0, domeCount = 0, hasBye = false;
  weeks.forEach(w => {
    if (CURRENT_BYE_WEEKS[normTeam] === w) { hasBye = true; return; }
    const m = CURRENT_NFL_SCHEDULE[normTeam]?.[w];
    const seasonDvp = getDvpRanksForSeason(state.activeLeague?.season || state.season || DEFAULT_SEASON);
    const r = m ? (seasonDvp[pos]?.[m.opp] || 16) : 16;
    const venueTeam = m ? (m.isHome ? normTeam : m.opp) : "";
    if (DOME_TEAMS.has(venueTeam)) domeCount++;
    sumRank += r; activeGames++;
    if (r >= 24) smashCount++;
  });
  const avgRank = activeGames > 0 ? sumRank / activeGames : 16;
  let grade = "B", badgeCls = "badge-blue";
  if (avgRank >= 24.5) { grade = "A+ (Smash Slate)"; badgeCls = "badge-green"; }
  else if (avgRank >= 20.5) { grade = "A (Easy Slate)"; badgeCls = "badge-green"; }
  else if (avgRank >= 16.5) { grade = "B+ (Favorable)"; badgeCls = "badge-blue"; }
  else if (avgRank >= 13.0) { grade = "C (Neutral)"; badgeCls = "badge-yellow"; }
  else if (avgRank >= 9.5) { grade = "D (Tough Slate)"; badgeCls = "badge-yellow"; }
  else { grade = "F (Brutal Slate)"; badgeCls = "badge-red"; }

  return { avgRank, activeGames, smashCount, domeCount, hasBye, grade, badgeCls };
}

function getPlayerPlayoffSosProfile(p) {
  if (!p || p.isPick || !p.team || p.team === "FA") {
    return { avgRank: 16, letter: "C", isElite: false, oppsStr: "--", boostMult: 1.0, pillCls: "sos-mini-avg", poWeeks: [15,16,17] };
  }
  const poWeeks = getPlayoffWeeksForActiveLeague();
  const posKey = ["QB","RB","WR","TE","DEF"].includes(p.position) ? p.position : "WR";
  const sos = computeSosWindowMetrics(p.team, poWeeks, posKey);
  let normTeam = p.team.toUpperCase().trim();
  if (normTeam === "JAC") normTeam = "JAX"; if (normTeam === "LA") normTeam = "LAR";

  const opps = poWeeks.map(w => {
    const m = CURRENT_NFL_SCHEDULE[normTeam]?.[w];
    return m ? ((m.isHome ? "vs " : "@") + m.opp) : "TBD";
  });

  let letter = "B", pillCls = "sos-mini-avg";
  if (sos.avgRank >= 24.5) { letter = "A+"; pillCls = "sos-mini-elite"; }
  else if (sos.avgRank >= 20.5) { letter = "A"; pillCls = "sos-mini-elite"; }
  else if (sos.avgRank >= 16.5) { letter = "B+"; pillCls = "sos-mini-avg"; }
  else if (sos.avgRank >= 13.0) { letter = "C"; pillCls = "sos-mini-avg"; }
  else if (sos.avgRank >= 9.5) { letter = "D"; pillCls = "sos-mini-tough"; }
  else { letter = "F"; pillCls = "sos-mini-tough"; }

  return {
    avgRank: sos.avgRank, letter, isElite: sos.avgRank >= 20.5,
    oppsStr: opps.join(", "), domeCount: sos.domeCount,
    boostMult: 1 + ((sos.avgRank - 16.5) / 15.5) * 0.09 + (sos.domeCount * 0.012),
    pillCls, poWeeks
  };
}

function renderTradeAssetStackHTML(pids) {
  return `<div class="trade-asset-stack">` + pids.map(pid => {
    const p = state.players[pid];
    if (!p) return "";
    if (p.isPick) {
      return `
        <div class="trade-asset-item">
          <span class="pos-pill" style="${posBadgeStyle('PICK')}">PICK</span>
          <div style="flex:1; min-width:0;">
            <div style="font-weight:700; font-size:13px; color:var(--text-main);">${p.name}</div>
            <div style="font-size:11px; color:var(--text-muted);">Original Owner: ${p.originalOwnerName}</div>
          </div>
          <span class="badge badge-blue" style="font-size:11px;">Model value ${p.baseValue}</span>
        </div>`;
    }
    const po = getPlayerPlayoffSosProfile(p);
    const wkRangeLbl = `W${po.poWeeks[0]}–${po.poWeeks[po.poWeeks.length - 1]}`;
    return `
      <div class="trade-asset-item">
        <img class="avatar" style="width:34px;height:34px;" src="${avatarUrl(p)}" onerror="this.style.display='none'" />
        <span class="pos-pill" style="${posBadgeStyle(p.position)}">${p.position}</span>
        <div style="flex:1; min-width:0;">
          <div style="font-weight:700; font-size:13px; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
            <img class="team-logo-sm" src="${teamLogoUrl(p.team)}" onerror="this.style.display='none'"/>${p.name}
          </div>
          <div style="font-size:11px; color:var(--text-muted); display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-top:2px;">
            <span>${p.position} #${p.posRank} • ${Number.isFinite(p.seasonPpg) ? p.seasonPpg.toFixed(1) : "Unavailable"} PPG</span>
            <span class="sos-mini-pill ${po.pillCls}">Playoff SOS: ${po.letter} (#${po.avgRank.toFixed(0)})</span>
          </div>
          <div style="font-size:10px; color:var(--text-muted); margin-top:1px;">${wkRangeLbl}: ${po.oppsStr}</div>
        </div>
        <span class="badge badge-blue" style="font-size:11px;">Model value ${p.baseValue}</span>
      </div>`;
  }).join("") + `</div>`;
}

function openTradeInBuilder(aIds, bIds, teamAIdx = null, teamBIdx = null) {
  if (teamAIdx !== null && teamAIdx >= 0 && teamAIdx < state.managers.length) document.getElementById("tradeTeamA").value = teamAIdx;
  if (teamBIdx !== null && teamBIdx >= 0 && teamBIdx < state.managers.length) document.getElementById("tradeTeamB").value = teamBIdx;
  else if (state.managers.length >= 2) {
    const oA = state.managers.findIndex(m => aIds.some(id => m.players.includes(id)));
    const oB = state.managers.findIndex(m => bIds.some(id => m.players.includes(id)));
    if (oA >= 0) document.getElementById("tradeTeamA").value = oA;
    if (oB >= 0 && oB !== oA) document.getElementById("tradeTeamB").value = oB;
  }
  state.tradeSideA = [...aIds]; state.tradeSideB = [...bIds];
  renderTradeBuilderSide(true); renderTradeBuilderSide(false);
  updateTradeEvaluation(); switchTradeMode(0);
}

function targetPlayerFromSos(playerId, pos) {
  activateTab("tab-trade", { navigate: true, focus: true });
  if (["QB","RB","WR","TE"].includes(pos)) document.getElementById("finderPos").value = pos;
  const ownerIdx = state.managers.findIndex(m => m.players.includes(playerId));
  const myIdx = parseInt(document.getElementById("tradeTeamA")?.value || "0", 10);
  if (ownerIdx >= 0 && ownerIdx !== myIdx) openTradeInBuilder([], [playerId], myIdx, ownerIdx);
  else switchTradeMode(2);
}

function openMatchupInSimulator(rosterIdA, rosterIdB) {
  const idxA = state.managers.findIndex(m => String(m.rosterId) === String(rosterIdA));
  const idxB = state.managers.findIndex(m => String(m.rosterId) === String(rosterIdB));
  if (idxA < 0 || idxB < 0) return;
  document.getElementById("simTeamA").value = idxA;
  document.getElementById("simTeamB").value = idxB;
  rememberSimTeamA();
  renderMatchupSim();
  activateTab("tab-matchup", { navigate: true, focus: true });
}

function calcTradeValue(m, lg) {
  if (m.isPick) return m.baseValue;
  if (m.position !== "DEF" && (!m.team || m.team === "FA" || !m.isCurrentNfl)) return 150;
  const isDyn = lg?.leagueType === 2, isKeep = lg?.leagueType === 1;
  const slots = lg?.rosterPositions || [];
  const isSF = slots.filter(s => s === "QB").length >= 2 || slots.some(s => ["SUPER_FLEX","Q/W/R/T"].includes(s));
  const recM = lg?.scoringSettings?.rec ?? 1.0;
  const teB = lg?.scoringSettings?.bonus_rec_te ?? 0.0;
  const isTEP = teB >= 0.5 || recM > 1.25;

  const effRank = (m.searchRank > 0 && m.searchRank < 2500) ? m.searchRank : 900;
  const rankComp = 7800 * Math.exp(-0.0105 * (effRank - 1));
  const basePpg = { QB:17.5, RB:12.0, WR:12.5, TE:8.5 }[m.position] || 7.2;
  const refPts = m.projectedPoints > 0.1 ? m.projectedPoints : m.seasonPpg;
  const prodComp = Math.min(6500, ((refPts > 0.1 ? refPts / basePpg : 0.45) * 3400));
  const rawBase = isDyn ? (rankComp * 0.68 + prodComp * 0.32) : (rankComp * 0.40 + prodComp * 0.60);

  let posMult = 1.0;
  if (m.position === "WR") posMult = isDyn ? 1.16 : 1.05;
  else if (m.position === "RB") posMult = isDyn ? 0.96 : 1.14;
  else if (m.position === "QB") posMult = isSF ? 1.38 : (isDyn ? 0.90 : 0.82);
  else if (m.position === "TE") posMult = isTEP ? 1.18 : 0.86;
  else if (m.position === "DEF") posMult = isDyn ? 0.16 : 0.32;
  else if (m.position === "K") posMult = isDyn ? 0.12 : 0.25;

  let ageMult = 1.0;
  if (m.age > 0 && (isDyn || isKeep) && !["DEF","K"].includes(m.position)) {
    const sc = isDyn ? 1.0 : 0.55;
    if (m.position === "RB") {
      if (m.age <= 24) ageMult = 1 + 0.18 * sc;
      else if (m.age >= 27) ageMult = Math.max(0.25, 1 - (0.28 + (m.age - 27) * 0.16) * sc);
    } else if (m.position === "WR") {
      if (m.age <= 26) ageMult = 1 + 0.15 * sc;
      else if (m.age >= 29) ageMult = Math.max(0.30, 1 - (m.age - 27) * 0.12 * sc);
    }
  }
  let statMult = 1.0;
  if (["IR","Out","PUP"].includes(m.injuryStatus)) statMult = isDyn ? 0.82 : 0.45;
  else if (["Questionable","Doubtful"].includes(m.injuryStatus)) statMult = isDyn ? 0.96 : 0.88;
  return Math.max(200, Math.min(9999, Math.round(rawBase * posMult * ageMult * statMult)));
}

function recalcAllPlayers() {
  const rules = state.activeLeague?.scoringSettings || {};
  const ids = Object.keys(state.players);

  for (const pid of ids) {
    const m = state.players[pid];
    if (m.isPick) continue;
    m.seasonScoringIssue = "";
    m.byeWeek = m.isDemo ? 0 : CURRENT_BYE_WEEKS[m.team] || 0;
    m.projectedPoints = computeLeagueProj(m, state.rawProj[pid], rules);
    const s = state.rawStats[pid];
    const seed = ((m.team || "NFL").charCodeAt(0) * 11 + (m.name || "P").charCodeAt(0) * 5) % 19;

    const nativeSeason = state.activeLeague?.provider === "espn" && s?.ffoContext === `${getLeagueRecordsKey()}:${state.week}`;
    if (s && (s.gp > 0 || s.gms_active > 0 || s.pts_ppr > 0 || s.pts_std > 0 || s.sack > 0 || nativeSeason)) {
      m.hasSeasonStats = s.gp > 0 || s.pts_ppr > 0 || s.pts_std > 0 || s.sack > 0 || Boolean(nativeSeason);
      const gp = Math.max(1, s.gp || s.gms_active || 1);
      const points = scoreLeagueStatLine(s, rules, m.position);
      m.seasonScoringIssue = points === null ? "Season stat coverage is incomplete; PPG is a projection-derived estimate." : "";
      m.seasonPpg = nativeSeason && Number.isFinite(s.ffoAppliedAverage) ? s.ffoAppliedAverage : points === null ? m.projectedPoints : points / gp;
      m.targetsPerGame = (s.rec_tgt || 0) / gp;
      m.receptionsPerGame = (s.rec || 0) / gp;
      const recYdsPg = s.rec_yd !== undefined ? (s.rec_yd / gp) : (m.receptionsPerGame * 11.2);
      m.rushAttPerGame = (s.rush_att || 0) / gp;
      const rushYdsPg = s.rush_yd !== undefined ? (s.rush_yd / gp) : (m.rushAttPerGame * 4.3);
      m.touchesPerGame = m.rushAttPerGame + m.receptionsPerGame;
      m.passYdsPerGame = (s.pass_yd || 0) / gp;
      m.passTdPerGame = (s.pass_td || 0) / gp;
      m.sacksPerGame = (s.sack || 0) / gp;
      m.takeawaysPerGame = ((s.int || 0) + (s.fum_rec || 0)) / gp;
      m.fgMadePerGame = (s.fgm || 0) / gp;

      const offSnpPg = (s.off_snp || 0) / gp;
      const tmSnpPg = Math.max(52, ((s.tm_off_snp || 0) / gp) || 63);
      m.snapSharePct = offSnpPg > 0 ? Math.min(99, Math.max(12, (offSnpPg / tmSnpPg) * 100)) : Math.min(94, Math.max(18, 26 + m.seasonPpg * 3.9));

      const routeRatio = m.position === "RB" ? 0.52 : (m.position === "TE" ? 0.76 : 0.88);
      const estRoutesPg = Math.max(8, (m.snapSharePct / 100) * 36 * routeRatio);
      m.tprrPct = Number(Math.min(42, Math.max(5, (m.targetsPerGame / estRoutesPg) * 100)).toFixed(2));
      m.yprrVal = Number(Math.min(4.2, Math.max(0.4, recYdsPg / estRoutesPg)).toFixed(2));
      const ypt = m.targetsPerGame > 0.3 ? (recYdsPg / m.targetsPerGame) : (m.position === "TE" ? 7.4 : 8.3);
      m.yptoeVal = Number((ypt - (m.position === "TE" ? 7.4 : 8.3)).toFixed(2));

      const rzRushPg = s.rush_rz_att !== undefined ? (s.rush_rz_att / gp) : (((s.rush_td || 0) / gp) * 2.3 + m.rushAttPerGame * 0.14);
      const rzRecPg = s.rec_rz_tgt !== undefined ? (s.rec_rz_tgt / gp) : (((s.rec_td || 0) / gp) * 1.9 + m.targetsPerGame * 0.15);
      m.goldTouchesPerGame = Number((rzRushPg + rzRecPg).toFixed(2));

      const ypc = m.rushAttPerGame > 0.5 ? (rushYdsPg / m.rushAttPerGame) : 4.15;
      m.ryoePerGame = Number(((ypc - 4.15) * m.rushAttPerGame).toFixed(2));

      const passAttPg = (s.pass_att || 0) / gp;
      const passCmpPg = (s.pass_cmp || 0) / gp;
      const cmpPct = passAttPg > 2 ? (passCmpPg / passAttPg) * 100 : (63.5 + m.seasonPpg * 0.22);
      const ypa = passAttPg > 2 ? (m.passYdsPerGame / passAttPg) : (6.8 + m.seasonPpg * 0.06);
      const intPg = (s.pass_int || 0) / gp;
      m.cpoeVal = Number((cmpPct - 64.2).toFixed(2));
      m.epaPerPlay = Number((((ypa - 6.8) * 0.09) + ((m.passTdPerGame - intPg * 1.3) * 0.06)).toFixed(2));
      m.defPlaysPerGame = Number((m.sacksPerGame + m.takeawaysPerGame).toFixed(2));
    } else {
      m.hasSeasonStats = false; // everything below is an estimate, not something the player did
      const ref = defaultRealisticProj({ ...m, injuryStatus: "Healthy", byeWeek: 0 });
      m.seasonPpg = m.projectedPoints > 0.1 ? m.projectedPoints * (0.91 + (seed % 7) * 0.02) : ref * 0.92;
      m.targetsPerGame = m.position === "RB" ? m.seasonPpg * 0.25 : m.seasonPpg * 0.56;
      m.receptionsPerGame = m.targetsPerGame * 0.68;
      m.rushAttPerGame = m.position === "RB" ? m.seasonPpg * 0.88 : (m.position === "QB" ? m.seasonPpg * 0.24 : 0.4);
      m.touchesPerGame = m.rushAttPerGame + m.receptionsPerGame;
      m.passYdsPerGame = m.position === "QB" ? m.seasonPpg * 13.8 : 0;
      m.passTdPerGame = m.position === "QB" ? m.seasonPpg * 0.105 : 0;
      const defRank = CURRENT_DVP_RANKS.RB[m.team] || 16;
      m.sacksPerGame = m.position === "DEF" ? Number((3.4 - (defRank - 1) * 0.055).toFixed(2)) : 0;
      m.takeawaysPerGame = m.position === "DEF" ? Number((1.8 - (defRank - 1) * 0.032).toFixed(2)) : 0;
      m.snapSharePct = Math.min(94, Math.max(20, 28 + m.seasonPpg * 3.8));
      const estRoutes = Math.max(10, (m.snapSharePct / 100) * 32);
      m.tprrPct = Number(Math.min(36, Math.max(8, (m.targetsPerGame / estRoutes) * 100)).toFixed(2));
      m.yprrVal = Number(Math.min(3.5, Math.max(0.6, (m.seasonPpg * 0.56) / (estRoutes / 10))).toFixed(2));
      m.yptoeVal = Number(((m.seasonPpg - 10.5) * 0.24).toFixed(2));
      m.goldTouchesPerGame = Number((m.rushAttPerGame * 0.21 + m.targetsPerGame * 0.24).toFixed(2));
      m.ryoePerGame = Number(((m.seasonPpg - 10.0) * 1.15).toFixed(2));
      m.cpoeVal = Number(((m.seasonPpg - 15.5) * 0.55).toFixed(2));
      m.epaPerPlay = Number(((m.seasonPpg - 14.5) * 0.025).toFixed(2));
      m.defPlaysPerGame = Number((m.sacksPerGame + m.takeawaysPerGame).toFixed(2));
    }

    m.baseValue = calcTradeValue(m, state.activeLeague);
    const activeRef = m.projectedPoints > 0.1 ? m.projectedPoints : m.seasonPpg * 0.85;
    m.vorpScore = Math.max(0.5, activeRef - replacementPpg(m.position) + 4.0);
  }

  const realPlayerIds = ids.filter(id => !state.players[id]?.isPick);
  realPlayerIds.sort((a, b) => (state.players[b].baseValue - state.players[a].baseValue) || (state.players[b].projectedPoints - state.players[a].projectedPoints));
  const posCnt = {};
  realPlayerIds.forEach((pid, idx) => {
    const m = state.players[pid];
    m.ovrRank = idx + 1;
    posCnt[m.position] = (posCnt[m.position] || 0) + 1;
    m.posRank = posCnt[m.position];
  });
}

function assignLineupPlayersToSlots(slots, candidates) {
  const rowCount = slots.length;
  if (!rowCount) return [];
  const players = candidates;
  const columnCount = players.length + rowCount;
  const weights = players.map(candidate => Number.isFinite(Number(candidate.assignmentScore ?? candidate.score)) ? Number(candidate.assignmentScore ?? candidate.score) : 0);
  const maxWeight = Math.max(0, ...weights);
  const ineligibleCost = maxWeight + 1000000;
  const emptySlotCost = maxWeight + 0.000001;
  // Looked up many times per lineup, so work each cost out once.
  const costs = slots.map(slot => {
    const eligible = new Map();
    const row = players.map(({ m }, column) => {
      if (!eligible.has(m.position)) eligible.set(m.position, isPosEligible(m.position, slot));
      return eligible.get(m.position) ? maxWeight - weights[column] : ineligibleCost;
    });
    return row.concat(new Array(rowCount).fill(emptySlotCost));
  });

  const rowPotential = new Array(rowCount + 1).fill(0);
  const columnPotential = new Array(columnCount + 1).fill(0);
  const matchedRow = new Array(columnCount + 1).fill(0);
  const previousColumn = new Array(columnCount + 1).fill(0);

  for (let row = 1; row <= rowCount; row++) {
    matchedRow[0] = row;
    let currentColumn = 0;
    const minReducedCost = new Array(columnCount + 1).fill(Infinity);
    const visited = new Array(columnCount + 1).fill(false);
    do {
      visited[currentColumn] = true;
      const currentRow = matchedRow[currentColumn];
      let delta = Infinity;
      let nextColumn = 0;
      for (let column = 1; column <= columnCount; column++) {
        if (visited[column]) continue;
        const reducedCost = costs[currentRow - 1][column - 1] - rowPotential[currentRow] - columnPotential[column];
        if (reducedCost < minReducedCost[column]) {
          minReducedCost[column] = reducedCost;
          previousColumn[column] = currentColumn;
        }
        if (minReducedCost[column] < delta) {
          delta = minReducedCost[column];
          nextColumn = column;
        }
      }
      for (let column = 0; column <= columnCount; column++) {
        if (visited[column]) {
          rowPotential[matchedRow[column]] += delta;
          columnPotential[column] -= delta;
        } else minReducedCost[column] -= delta;
      }
      currentColumn = nextColumn;
    } while (matchedRow[currentColumn] !== 0);

    do {
      const nextColumn = previousColumn[currentColumn];
      matchedRow[currentColumn] = matchedRow[nextColumn];
      currentColumn = nextColumn;
    } while (currentColumn !== 0);
  }

  const assignments = new Array(rowCount).fill(null);
  for (let column = 1; column <= columnCount; column++) {
    const row = matchedRow[column] - 1;
    const playerIndex = column - 1;
    if (row >= 0 && playerIndex < players.length && isPosEligible(players[playerIndex].m.position, slots[row])) {
      assignments[row] = players[playerIndex];
    }
  }
  return assignments;
}

function calcOptimalLineup(rosterIds, useRos = true, constraints = {}) {
  const requiredPlayerIds = new Set((constraints.requiredPlayerIds || []).map(String));
  const excludedPlayerIds = new Set((constraints.excludedPlayerIds || []).map(String));
  let slots = (state.activeLeague?.rosterPositions || []).filter(s => !["BN","IR","TAXI"].includes(s));
  if (!slots.length) slots = ["QB","RB","RB","WR","WR","TE","FLEX","K","DEF"];
  const fixedSlots = new Map(Object.entries(constraints.lockedSlots || {}).filter(([index, id]) =>
    Number.isInteger(Number(index)) && Number(index) >= 0 && Number(index) < slots.length && rosterIds.includes(id) && state.players[id]).map(([index, id]) => [Number(index), state.players[id]]));
  const fixedIds = new Set([...fixedSlots.values()].map(player => String(player.id)));
  const projectionFor = player => useRos ? (player.projectedPoints > 0.1 ? player.projectedPoints * 0.65 + player.seasonPpg * 0.35 : player.seasonPpg) : player.projectedPoints;
  const avail = rosterIds.map(id => state.players[id]).filter(m => m && !m.isPick && !excludedPlayerIds.has(String(m.id)) && !fixedIds.has(String(m.id))).map(m => {
    const score = projectionFor(m);
    return {
      m, score, assignmentScore: score + (requiredPlayerIds.has(String(m.id)) ? (Math.max(1, slots.length) * 1000000) : 0)
    };
  });
  const openIndexes = slots.map((_, index) => index).filter(index => !fixedSlots.has(index));
  const assignment = assignLineupPlayersToSlots(openIndexes.map(index => slots[index]), avail);
  const filled = slots.map((_, index) => fixedSlots.get(index) || assignment[openIndexes.indexOf(index)]?.m || null);
  const total = filled.reduce((sum, player) => sum + (player ? projectionFor(player) : 0), 0);
  return { slots, filled, total };
}

function calcPlayoffWeekProjection(rosterIds, weekNum) {
  let slots = (state.activeLeague?.rosterPositions || []).filter(s => !["BN","IR","TAXI"].includes(s));
  if (!slots.length) slots = ["QB","RB","RB","WR","WR","TE","FLEX","K","DEF"];

  const avail = rosterIds.map(id => state.players[id]).filter(m => m && !m.isPick).map(m => {
    if (CURRENT_BYE_WEEKS[m.team] === weekNum) return { m, score: 0 };
    const base = m.projectedPoints > 0.1 ? (m.projectedPoints * 0.62 + m.seasonPpg * 0.38) : m.seasonPpg;
    let normTeam = (m.team || "").toUpperCase().trim();
    if (normTeam === "JAC") normTeam = "JAX"; if (normTeam === "LA") normTeam = "LAR";
    const matchInfo = CURRENT_NFL_SCHEDULE[normTeam]?.[weekNum];
    let mult = 1.0;
    if (matchInfo) {
      const posKey = ["QB","RB","WR","TE","DEF"].includes(m.position) ? m.position : "WR";
      const dvp = CURRENT_DVP_RANKS[posKey]?.[matchInfo.opp] || 16.5;
      mult += ((dvp - 16.5) / 15.5) * 0.09;
      const venue = matchInfo.isHome ? normTeam : matchInfo.opp;
      if (DOME_TEAMS.has(venue)) mult += 0.02;
    }
    return { m, score: Math.max(0, base * mult) };
  });
  const filled = assignLineupPlayersToSlots(slots, avail);
  const total = filled.reduce((acc, candidate) => acc + (candidate ? candidate.score : 0), 0);
  const topNames = filled.filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 3).map(candidate => playerSurname(candidate.m.name));
  return { total, topNames };
}

function calcPlayoffWindowAvgLineupPpg(rosterIds) {
  const poWeeks = getPlayoffWeeksForActiveLeague();
  const sum = poWeeks.reduce((acc, w) => acc + calcPlayoffWeekProjection(rosterIds, w).total, 0);
  return sum / Math.max(1, poWeeks.length);
}

// 5. App Initialization & Account / League Sync
function parseNflWeek(value) {
  const text = String(value ?? "");
  const week = Number(text);
  return /^\d{1,2}$/.test(text) && Number.isInteger(week) && week >= 1 && week <= 18 ? week : null;
}

function renderCurrentWeekLabel() {
  const select = document.getElementById("weekSelect");
  if (!select) return;
  const current = state.currentNflSelection;
  const season = String(state.activeLeague?.season || state.season);
  for (const option of select.options) {
    const isCurrent = current && current.season === season && Number(option.value) === current.week;
    option.textContent = `Week ${option.value}${isCurrent ? " · Current" : ""}`;
  }
}

async function syncNflSeasonSelection() {
  try {
    const nfl = await fetchJson("https://api.sleeper.app/v1/state/nfl");
    const currentWeek = parseNflWeek(nfl.display_week) ?? parseNflWeek(nfl.week);
    if (!/^\d{4}$/.test(String(nfl.season)) || currentWeek === null) {
      throw new Error("NFL season/week feed is invalid. Select a week manually and retry sync.");
    }
    state.season = String(nfl.season);
    state.currentNflWeek = currentWeek;
    state.currentNflSelection = { season: String(nfl.season), week: currentWeek };
    if (!state.weekSelectionExplicit) state.week = currentWeek;
    const select = document.getElementById("weekSelect");
    if (select) select.value = String(state.week);
    markDataSource("season");
  } catch (error) {
    state.currentNflSelection = null;
    markDataSource("season", error);
  }
  renderCurrentWeekLabel();
}

let footballDataLoad = null;
function ensureFootballData() {
  if (Object.values(state.players).some(player => !player.isDemo && !player.yahooId)) return Promise.resolve();
  if (!footballDataLoad) {
    footballDataLoad = initApp(true).finally(() => { footballDataLoad = null; });
  }
  return footballDataLoad;
}

function prepareWelcomeShell() {
  const select = document.getElementById("weekSelect");
  if (select && !select.options.length) {
    for (let week = 1; week <= 18; week++) select.add(new Option(`Week ${week}`, String(week)));
  }
  select.value = String(state.week);
  ensureDynamicTradeControls();
  updateProviderControls();
  renderGMInbox();
  setStatus("Ready | Connect a league to get started.");
}

async function initApp(skipUrlAccountSync = false, forceRefreshSources = false, forcePlayerRefresh = false) {
  leaveWorkspaceSnapshot();
  const weekSelect = document.getElementById("weekSelect");
  if (weekSelect && !weekSelect.options.length) {
    for (let w = 1; w <= 18; w++) {
      const opt = document.createElement("option");
      opt.value = w; opt.textContent = `Week ${w}`;
      weekSelect.appendChild(opt);
    }
  }

  ensureDynamicTradeControls();
  updateAnalyticsDropdownOptions();
  const startupParams = new URLSearchParams(location.search);
  if (!skipUrlAccountSync) {
    const linkedWeek = parseNflWeek(startupParams.get("week"));
    state.weekSelectionExplicit = linkedWeek !== null;
    if (linkedWeek !== null) state.week = linkedWeek;
    if (weekSelect) weekSelect.value = String(state.week);
  }
  if (["sleeper", "espn", "yahoo"].includes(startupParams.get("provider"))) {
    const providerSelect = document.getElementById("providerSelect");
    if (providerSelect) providerSelect.value = FFOProviders.pick(startupParams.get("provider"));
    updateProviderControls();
  }
  state.season = getCalendarNflSeason();

  await syncNflSeasonSelection();

  refreshSeasonDerivedState(state.season);

  updateDynamicSeasonLabels();
  // These three feeds do not depend on each other, so request them together.
  const statsRequest = fetchJson(`https://api.sleeper.app/v1/stats/nfl/regular/${state.season}`);
  statsRequest.catch(() => {}); // reported where it is awaited below
  const scheduleSync = syncFullSeasonNflSchedule(state.season, forceRefreshSources || Boolean(state.dataErrors.schedule));

  const playerMaxAge = forceRefreshSources || state.dataErrors.players ? 0 : forcePlayerRefresh ? PLAYER_FEED_TTL_MS : undefined;
  let rawPlayers = await getCachedPlayers(playerMaxAge);
  let playersRequest;
  if (!rawPlayers) {
    setStatus(`Downloading ${state.season} NFL player database (cached for 24h)...`);
    playersRequest = fetchJson("https://api.sleeper.app/v1/players/nfl");
    playersRequest.catch(() => {});
  }
  await scheduleSync;
  if (playersRequest) {
    try {
      rawPlayers = await playersRequest;
      if (!rawPlayers || typeof rawPlayers !== "object" || Array.isArray(rawPlayers) || !Object.keys(rawPlayers).length) throw new Error("Player database response is empty or invalid.");
      await setCachedPlayers(rawPlayers);
    } catch (error) {
      rawPlayers = await getCachedPlayers();
      markDataSource("players", error);
      setStatus(rawPlayers ? "Player update failed; cached statuses are unverified. Reload the page to try again." : "Player database unavailable. Reload the page to try again.");
      if (!rawPlayers && !Object.keys(state.players).length) throw new Error("Player database unavailable. Try connecting again.");
    }
  }
  ESPN_PLAYER_TO_INTERNAL_ID.clear();
  for (const [pid, p] of Object.entries(rawPlayers || {})) {
    const name = `${p.first_name || ""} ${p.last_name || ""}`.trim();
    if (!name) continue;
    const pos = p.position || "";
    const team = p.team || (pos === "DEF" ? pid : "FA");
    const rawSr = p.search_rank || 9999999;
    const isDef = pos === "DEF";
    const isCurrentNfl = isDef ? (team !== "FA" && team !== "") : ((p.active === true) && (p.status !== "Retired" && p.status !== "Inactive") && (team !== "FA" && team !== "") && (rawSr > 0 && rawSr < 4500));
    if (p.espn_id) ESPN_PLAYER_TO_INTERNAL_ID.set(String(p.espn_id), pid);
    state.players[pid] = {
      id: pid, espnId: p.espn_id ? String(p.espn_id) : "", name, position: pos, team, status: p.status || "Active", isCurrentNfl,
      injuryStatus: p.injury_status || (p.status === "Injured Reserve" ? "IR" : "Healthy"),
      statusCheckedAt: state.dataFreshness.players || 0, statusSource: "Sleeper player database",
      age: p.age || 0, exp: p.years_exp || 0, byeWeek: CURRENT_BYE_WEEKS[team] || 0,
      searchRank: (rawSr > 0 && rawSr < 99999) ? rawSr : (isDef ? 160 : 99999),
      projectedPoints: 0, seasonPpg: 0, baseValue: 200, vorpScore: 1, posRank: 999, ovrRank: 999,
      depthOrder: Number(p.depth_chart_order) || 0
    };
  }

  rebuildPlayerTeamIndex();

  try {
    const stData = await statsRequest;
    for (const [k, v] of Object.entries(stData || {})) state.rawStats[k] = v.stats || v;
    markDataSource("stats");
  } catch (error) { markDataSource("stats", error); }

  recalcAllPlayers();
  recomputeDynamicDvpRanks();
  buildTradeDatabase();
  drawSingleAnalyticsChart();
  renderSosTab();
  renderPlayoffBracketTab();
  renderStandingsTab();
  setStatus(`Ready | ${state.season} NFL Season • ${Object.keys(state.players).length.toLocaleString()} profiles loaded`);
  renderGMInbox();

  const params = new URLSearchParams(location.search);
  const providerFromLink = params.get("provider") || (params.has("user") ? "sleeper" : "");
  if (["sleeper", "espn", "yahoo"].includes(providerFromLink)) {
    const providerSelect = document.getElementById("providerSelect");
    if (providerSelect) providerSelect.value = FFOProviders.pick(providerFromLink);
    updateProviderControls();
  }
  if (!skipUrlAccountSync && (params.get("user") || params.get("league"))) {
    const uIn = document.getElementById("usernameInput");
    if (uIn) uIn.value = params.get("user") || params.get("league");
    syncUserAccount();
  }
}

let weeklyProjectionLoadVersion = 0;

async function fetchWeeklyProjections() {
  const version = ++weeklyProjectionLoadVersion;
  const seas = state.activeLeague?.season || state.season;
  const week = state.week;
  const leagueKey = getLeagueRecordsKey();
  const isCurrent = () => version === weeklyProjectionLoadVersion && week === state.week &&
    String(seas) === String(state.activeLeague?.season || state.season) && leagueKey === getLeagueRecordsKey();
  setStatus(`Syncing Week ${week} projections...`);
  setLoadProgress(3, `Getting Week ${week} projections...`);
  try {
    const data = await fetchJson(`https://api.sleeper.app/v1/projections/nfl/regular/${seas}/${week}`);
    if (!isCurrent()) return;
    if (!data || typeof data !== "object" || !Object.keys(data).length) throw new Error(`No projection coverage for ${seas} Week ${week}.`);
    const projections = {};
    if (Array.isArray(data)) {
      data.forEach(e => { if (e.player_id) projections[e.player_id] = { ...(e.stats || e), pts_ppr: e.pts_ppr ?? e.stats?.pts_ppr }; });
    } else if (data) {
      for (const [k, e] of Object.entries(data)) projections[k] = { ...(e.stats || e), pts_ppr: e.pts_ppr ?? e.stats?.pts_ppr };
    }
    state.rawProj = projections;
    markDataSource("projections");
  } catch (error) {
    if (!isCurrent()) return;
    state.rawProj = {};
    markDataSource("projections", error);
  }
  recalcAllPlayers();
  recomputeDynamicDvpRanks();
}

async function loadSyncedAccountLeague(leagueKey = "") {
  const index = leagueKey ? state.leagues.findIndex(league => getLeagueRecordsKey(league) === leagueKey) : 0;
  if (index < 0) throw new Error("The saved league is no longer in this account's league list. Sync the account to choose an available league.");
  document.getElementById("leagueSelect").value = String(index);
  await loadLeague(index);
}

async function syncUserAccount({ leagueKey = "", season = state.season } = {}) {
  rememberConnectionFields();
  const provider = document.getElementById("providerSelect")?.value || "";
  if (!provider) { setStatus("Choose a provider first."); return; }
  if (FFOProviders.isPaused(provider)) { setStatus(`${FFOProviders.labels[provider]} leagues are paused. Connect a Sleeper league instead.`); return false; }
  if (provider === "espn") return syncEspnAccount({ leagueKey, season });
  if (provider === "yahoo") { setStatus("Choose a Yahoo roster CSV or JSON file to import. Direct sign-in needs a secure OAuth backend."); return; }
  const u = document.getElementById("usernameInput")?.value.trim();
  if (!u) {
    setStatus("Enter a Sleeper username before syncing.");
    document.getElementById("usernameInput")?.focus();
    return false;
  }
  if (!await requestConnectedBetaAccess(true) || !beginConnectionSync()) return false;
  window.FFOUsage?.track("connect_start", { provider: "sleeper" });
  setStatus("Connecting account...");
  try {
    await ensureFootballData();
    setStatus("Connecting account...");
    setLoadProgress(2, "Finding your leagues...");
    const uObj = await fetchJson(`https://api.sleeper.app/v1/user/${encodeURIComponent(u)}`);
    if (!uObj || !uObj.user_id) { markDataSource("account", new Error("Account not found.")); setStatus("Account not found."); window.FFOUsage?.track("connect_failure", { provider: "sleeper" }); return; }
    const lgs = await fetchJson(`https://api.sleeper.app/v1/user/${uObj.user_id}/leagues/nfl/${season}`);
    if (!Array.isArray(lgs)) throw new Error("The provider returned an invalid league list.");
    state.provider = "sleeper";
    state.userId = uObj.user_id;
    markDataSource("account");
    state.leagues = (lgs || []).map(o => {
      const st = o.settings || {};
      const totTeams = o.total_rosters || 12;
      const pTeams = st.playoff_teams || (totTeams <= 8 ? 4 : 6);
      const pStart = st.playoff_week_start > 0 ? st.playoff_week_start : (pTeams <= 4 ? 16 : 15);
      return {
        provider: "sleeper", name: o.name, leagueId: o.league_id, season: o.season || season,
        totalTeams: totTeams, leagueType: st.type || 0, draftRounds: st.draft_rounds || 4,
        playoffTeams: pTeams, playoffWeekStart: pStart, playoffSeedType: st.playoff_seed_type || 0,
        playoffRoundType: st.playoff_round_type || 0, playoffType: Number.isFinite(st.playoff_type) ? st.playoff_type : null,
        rosterPositions: o.roster_positions || [], scoringSettings: o.scoring_settings || {}, ...sleeperTradeRules(o)
      };
    });
    const sel = document.getElementById("leagueSelect");
    sel.innerHTML = "";
    state.leagues.forEach((l, i) => {
      const opt = document.createElement("option"); opt.value = i; opt.textContent = l.name;
      sel.appendChild(opt);
    });
    if (!state.leagues.length) throw new Error(`No ${season} leagues found for ${u}.`);
    await loadSyncedAccountLeague(leagueKey);
    if (!state.managers.length) throw new Error("The league returned no teams. Your previous workspace has been retained.");
    const isNew = window.FFOGameday?.rememberSource({ type: "sleeper", username: uObj.username || u, userId: String(state.userId) });
    window.FFOUsage?.track("connect_success", { provider: "sleeper" });
    finishConnection(isNew);
    return true;
  } catch (error) { window.FFOUsage?.track("connect_failure", { provider: "sleeper" }); markDataSource("account", error); setStatus(`Could not connect to this provider: ${error.message}`); return false; }
  finally { endConnectionSync(); }
}

function normalizeYahooPosition(position) {
  const value = String(position || "").trim().toUpperCase();
  if (["D/ST", "DST", "DEF", "DEFENSE"].includes(value)) return "DEF";
  return ["QB", "RB", "WR", "TE", "K"].includes(value) ? value : "FLEX";
}

function createYahooPlayer(source, league) {
  const id = `yahoo_${source.playerId || normalizeDraftPlayerName(source.name).replace(/ /g, "_")}`;
  const position = normalizeYahooPosition(source.position);
  const team = normalizeTeamCode(source.nflTeam || source.team || "FA");
  const seasonPpg = Number(source.seasonPpg ?? source.pointsPerGame ?? 0);
  const projection = source.projectedPoints ?? source.projection;
  const projectedPoints = projection === "" || projection == null ? seasonPpg : Number(projection);
  state.players[id] = {
    id, name: source.name || "Unknown player", position, team, status: source.status || "Active",
    injuryStatus: source.injuryStatus || "Healthy", age: Math.max(0, Number(source.age) || 0), exp: Math.max(0, Number(source.experience) || 0),
    isDemo: Boolean(league.isDemo), isCurrentNfl: team !== "FA", byeWeek: league.isDemo ? 0 : CURRENT_BYE_WEEKS[team] || 0, searchRank: Number(source.playerRank) || 99999,
    importedPlanningBye: parseNflWeek(source.planningByeWeek),
    importedLeagueKey: getNewsletterLeagueKey(league),
    projectedPoints, seasonPpg, baseValue: 200, vorpScore: Math.max(0.5, seasonPpg - replacementPpg(position) + 4),
    posRank: 999, ovrRank: 999, yahooId: String(source.playerId || "")
  };
  state.rawProj[id] = { pts_ppr: projectedPoints };
  state.rawStats[id] = { gp: 1, pts_ppr: seasonPpg };
  const actualPoints = source.actualPoints ?? source.currentWeekPoints ?? source.weekPoints;
  if (actualPoints !== undefined && actualPoints !== null && String(actualPoints).trim() !== "" && Number.isFinite(Number(actualPoints))) state.livePlayerPoints[id] = Number(actualPoints);
  return { id, starter: source.starter === true || source.starter === "true" || source.starter === "1" || source.starter === "yes" };
}

async function importYahooRosterFile(file, { demo = false } = {}) {
  if (!file) return;
  if (!demo && !await requestConnectedBetaAccess(true)) return false;
  if (!beginConnectionSync()) return false;
  window.FFOUsage?.track(demo ? "demo_start" : "connect_start", { provider: demo ? "demo" : "yahoo" });
  try {
    const text = await file.text();
    let payload;
    if (file.name.toLowerCase().endsWith(".json")) payload = JSON.parse(text);
    else {
      const rows = text.split(/\r?\n/).filter(line => line.trim()).map(parseDraftCsvRow);
      if (rows.length < 2) throw new Error("The CSV needs a header and at least one player.");
      const headers = rows[0].map(header => header.toLowerCase().replace(/[^a-z0-9]/g, ""));
      const index = names => headers.findIndex(header => names.includes(header));
      const teamIndex = index(["fantasyteam", "manager", "teamname"]);
      const nameIndex = index(["player", "playername", "name"]);
      const positionIndex = index(["position", "pos"]);
      const nflTeamIndex = index(["nflteam", "nflteamabbr", "proteam"]);
      if ([teamIndex, nameIndex, positionIndex].some(value => value < 0)) throw new Error("CSV headers must include Manager (or Fantasy Team), Player, and Position.");
      const get = (row, names) => { const column = index(names); return column < 0 ? "" : row[column] || ""; };
      const teams = new Map();
      rows.slice(1).forEach((row, rowIndex) => {
        const teamName = row[teamIndex]?.trim();
        const name = row[nameIndex]?.trim();
        if (!teamName || !name) throw new Error(`CSV row ${rowIndex + 2} needs both a manager/team and player name.`);
        if (!teams.has(teamName)) teams.set(teamName, {
          teamName, manager: get(row, ["manager", "owner"]), wins: Number(get(row, ["wins"])) || 0,
          losses: Number(get(row, ["losses"])) || 0, pointsFor: Number(get(row, ["pointsfor", "pf"])) || 0,
          pointsAgainst: Number(get(row, ["pointsagainst", "pa"])) || 0,
          waiverPriority: Number(get(row, ["waiverpriority", "waiverposition"])) || 0, players: []
        });
        teams.get(teamName).players.push({
          playerId: get(row, ["playerid", "yahooid"]), name, position: row[positionIndex],
          nflTeam: nflTeamIndex < 0 ? "FA" : row[nflTeamIndex], starter: get(row, ["starter", "isstarter"]).toLowerCase(),
          projectedPoints: get(row, ["projectedpoints", "projection"]), seasonPpg: get(row, ["seasonppg", "pointspergame"]),
          actualPoints: get(row, ["actualpoints", "currentweekpoints", "weekpoints"]),
          injuryStatus: get(row, ["injurystatus", "injury"]), age: get(row, ["age"]), experience: get(row, ["experience", "yearsexp"]),
          planningByeWeek: get(row, ["planningbyeweek"]) || undefined
        });
      });
      payload = { leagueName: get(rows[1], ["leaguename"]) || file.name.replace(/\.csv$/i, ""), season: get(rows[1], ["season", "year"]) || state.season, teams: [...teams.values()] };
    }
    if (!Array.isArray(payload.teams) || !payload.teams.length) throw new Error("No teams found. JSON imports need a teams array; CSV imports need team and player rows.");
    for (const player of [...payload.teams.flatMap(team => team.players || []), ...(payload.freeAgents || [])]) {
      for (const field of ["projectedPoints", "projection", "seasonPpg", "pointsPerGame", "actualPoints"]) {
        if (player[field] !== undefined && player[field] !== null && player[field] !== "" && !Number.isFinite(Number(player[field]))) {
          throw new Error(`${player.name || "A player"} has an invalid ${field}; use a number or leave it blank.`);
        }
      }
      if (player.planningByeWeek !== undefined && parseNflWeek(player.planningByeWeek) === null) {
        throw new Error("planningByeWeek must be an integer from 1 through 18 when supplied.");
      }
    }
    const completedMatchups = FFORecords.validateGames(payload.completedMatchups || []);
    const leagueName = payload.leagueName || payload.name || "Yahoo roster import";
    const leagueSeason = String(payload.season || state.season);
    const league = {
      provider: "yahoo", isDemo: demo, leagueId: `import-${normalizeDraftPlayerName(leagueName).replace(/ /g, "-")}-${leagueSeason}`, name: leagueName,
      season: leagueSeason, totalTeams: payload.teams.length,
      leagueType: payload.leagueType === "dynasty" ? 2 : (payload.leagueType === "keeper" ? 1 : 0),
      draftRounds: Number(payload.draftRounds) || 15, playoffTeams: Number(payload.playoffTeams) || 6,
      playoffWeekStart: Number(payload.playoffWeekStart) || 15, playoffSeedType: 0, playoffRoundType: 0,
      rosterPositions: Array.isArray(payload.rosterPositions) ? payload.rosterPositions : ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "K", "DEF"],
      scoringSettings: payload.scoringSettings || { rec: 1 }
    };
    const importedTeamIds = new Set(payload.teams.map((team, index) => String(index + 1)));
    if (completedMatchups.some(game => !importedTeamIds.has(game.homeId) || !importedTeamIds.has(game.awayId))) {
      throw new Error("Completed matchup team IDs must match the imported teams' 1-based array positions.");
    }
    leaveWorkspaceSnapshot();
    state.provider = "yahoo";
    state.userId = "";
    state.livePlayerPoints = {};
    if (payload.currentWeek && Number.isFinite(Number(payload.currentWeek))) {
      state.week = Number(payload.currentWeek);
      state.weekSelectionExplicit = true;
      document.getElementById("weekSelect").value = String(state.week);
    }
    state.activeLeague = league;
    leagueRecordsCache.set(getLeagueRecordsKey(league), { games: completedMatchups, source: demo ? "Fictional demo results" : "User-imported completed results", coverage: "Only explicitly supplied completedMatchups; completeness is not verified.", errors: [] });
    portfolioState.rostersByLeague.delete(`${league.provider}:${league.leagueId}`);
    document.getElementById("providerSelect").value = "yahoo";
    updateProviderControls();
    if (demo) document.getElementById("providerHelp").textContent = "DEMO: fictional teams and players, illustrative projections. Real NFL schedule data does not apply to sample players. Connect a provider to leave the demo.";
    state.leagues = [league];
    setCurrentMatchupScores(Array.isArray(payload.matchups) ? payload.matchups : []);
    state.managers = payload.teams.map((team, index) => {
      const playerEntries = (team.players || []).map(player => createYahooPlayer(player, league));
      const ids = playerEntries.map(player => player.id);
      const starters = playerEntries.filter(player => player.starter).map(player => player.id);
      return {
        rosterId: index + 1, ownerId: String(team.manager || team.owner || ""),
        teamName: team.teamName || team.name || `Team ${index + 1}`,
        waiverPriority: Number(team.waiverPriority ?? team.waiverPosition) || null,
        wins: Number(team.wins) || 0, losses: Number(team.losses) || 0,
        pf: Number(team.pointsFor) || 0, pa: Number(team.pointsAgainst) || 0, maxPf: Number(team.pointsFor) || 0,
        eff: 0, rosPpg: 112, starters: starters.length ? starters : ids, reserve: [], taxi: [],
        players: ids, ownedPicks: [], allPlayW: 0, allPlayL: 0, luck: 0, power: 0,
        week1Rank: index + 1, currentRank: index + 1, history: [], projW: Number(team.wins) || 0,
        projL: Number(team.losses) || 0, playoffPct: 50
      };
    });
    (payload.freeAgents || []).forEach(player => createYahooPlayer(player, league));
    const selectorIds = ["teamSelect", "tradeTeamA", "tradeTeamB", "simTeamA", "simTeamB"];
    selectorIds.forEach(id => {
      const select = document.getElementById(id);
      if (!select) return;
      select.innerHTML = "";
      state.managers.forEach((manager, index) => {
        const option = document.createElement("option"); option.value = String(index); option.textContent = manager.teamName; select.appendChild(option);
      });
    });
    ["teamSelect", "tradeTeamA", "simTeamA"].forEach(id => { const select = document.getElementById(id); if (select) select.value = "0"; });
    ["tradeTeamB", "simTeamB"].forEach(id => { const select = document.getElementById(id); if (select) select.value = state.managers.length > 1 ? "1" : "0"; });
    const leagueSelect = document.getElementById("leagueSelect");
    leagueSelect.innerHTML = `<option value="0">${draftEscapeHtml(league.name)}</option>`;
    refreshSeasonDerivedState(league.season);
    recalcAllPlayers();
    state.managers.forEach(manager => {
      manager.rosPpg = manager.starters.reduce((sum, playerId) => sum + (state.players[playerId]?.projectedPoints || 0), 0);
    });
    recomputeDynamicDvpRanks();
    if (demo) {
      state.gameDayByTeam = {};
      state.gameDayScheduleAvailable = false;
    }
    renderAllViews(0);
    await buildTradeDatabase();
    scanPlayerAlertChanges();
    markDataSource("account");
    populateHistorySeasonOptions();
    await loadHistoricalSeason();
    await reloadWorkspaceWrite;
    const isNew = !demo && window.FFOGameday?.rememberSource({ type: "yahoo", leagueId: league.leagueId, name: league.name, season: league.season, payload });
    setStatus(demo ? "Demo league loaded. All sample players and results are fictional." : `Imported ${league.name} from Yahoo file • ${state.managers.length} teams`);
    if (demo) {
      connectionTransaction.committed = true;
      activateTab("tab-opt", { navigate: true });
    }
    else {
      window.FFOUsage?.track("connect_success", { provider: "yahoo" });
      finishConnection(isNew);
    }
  } catch (error) {
    if (!demo) window.FFOUsage?.track("connect_failure", { provider: "yahoo" });
    markDataSource("account", error);
    setStatus(error.message || "Could not import the Yahoo roster file.");
  } finally { endConnectionSync(); }
}

function updateProviderControls() {
  renderConnectionLayout();
  const field = document.querySelector(".provider-field");
  if (field) field.hidden = FFOProviders.enabled.length < 2;
  document.querySelectorAll("#providerSelect option").forEach(option => { option.disabled = FFOProviders.isPaused(option.value); });
  const provider = document.getElementById("providerSelect")?.value || "";
  const espn = provider === "espn";
  const sleeper = provider === "sleeper";
  const yahoo = provider === "yahoo";
  const label = document.getElementById("providerInputLabel");
  const input = document.getElementById("usernameInput");
  const button = document.getElementById("syncBtn");
  const yahooImportLabel = document.getElementById("yahooImportLabel");
  const help = document.getElementById("providerHelp");
  if (label) label.textContent = espn ? "LEAGUE ID(S)" : (sleeper ? "Sleeper username" : (yahoo ? "YAHOO" : "ACCOUNT / LEAGUE"));
  if (input) { input.placeholder = espn ? "ESPN league ID(s), comma-separated" : (sleeper ? "Your Sleeper username" : (yahoo ? "Use roster import" : "Choose a provider first")); input.hidden = yahoo; }
  if (yahooImportLabel) yahooImportLabel.hidden = !yahoo;
  if (button) { button.textContent = espn ? "Import League(s)" : (sleeper ? "Sync Account" : "Connect"); button.disabled = !provider || yahoo; button.hidden = yahoo; }
  if (help) {
    help.hidden = !provider;
    if (espn) {
      help.innerHTML = `<details class="espn-guide"><summary>How to connect an ESPN league</summary><ol>
        <li><b>Find your league ID.</b> Open your league on espn.com/fantasy — the number after <code>leagueId=</code> in the address bar is the ID. Paste several separated by commas.</li>
        <li><b>Public leagues</b> load straight away.</li>
        <li><b>Private league?</b> Ask your league manager to open <i>LM Tools → League Settings → Basic Settings</i> and set <i>Make League Viewable to Public</i> to <b>Yes</b>. Only the read-only league page becomes viewable; nobody can change your team.</li>
        <li>If you are the league manager, you can flip that setting yourself, then press <i>Import League(s)</i> again.</li>
      </ol><p>Never paste your ESPN password or cookies (espn_s2 / SWID) into this or any site.</p></details>`;
    } else {
      help.innerHTML = sleeper ? "Your username, not your email. Loads all your leagues." : (yahoo ? 'Manual snapshot, not Yahoo sign-in or live sync. <a href="/downloads/yahoo-roster-template.csv" download>Download CSV template</a> · <a href="/downloads/yahoo-roster-example.json" download>JSON example with scoring</a>. Replace the example rows with your roster. Required CSV columns: manager, player, position. Use nfl_team, starter, projected_points, season_ppg and actual_points when available. Imported point totals must already use your league scoring. Re-import to update; scores, injuries and FAAB are not automatically refreshed.' : "");
    }
  }
  window.FFOUsage?.mountConnectionChoices();
}

function normalizeEspnRosterPositions(slotCounts = {}) {
  const positionBySlot = { 0:"QB", 2:"RB", 3:"WR/RB", 4:"WR", 5:"WR/TE", 6:"TE", 7:"SUPER_FLEX", 16:"DEF", 17:"K", 20:"BN", 21:"IR", 23:"FLEX" };
  return Object.entries(slotCounts).flatMap(([slot, count]) => Array.from({ length: Math.max(0, Number(count) || 0) }, () => positionBySlot[slot] || "BN"));
}

function normalizeEspnScoring(scoringSettings = {}) {
  return FFOScoring.normalizeEspnScoring(scoringSettings);
}

function getEspnMatchupWeeks(league, game) {
  const periods = league.espnData?.settings?.scheduleSettings?.matchupPeriods;
  const weeks = periods?.[game.matchupPeriodId];
  if (!Array.isArray(weeks) || !weeks.length || !weeks.every(week => Number.isInteger(week) && week >= 1 && week <= 18)) {
    throw new Error("ESPN matchup scoring-week mapping is unavailable or invalid. Reload the page.");
  }
  return weeks;
}

async function fetchEspnLeague(leagueId, season, views = ["mSettings", "mTeam", "mRoster", "mScoreboard", "mTransactions2", "mDraftDetail"]) {
  const endpoint = new URL(`https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${encodeURIComponent(season)}/segments/0/leagues/${encodeURIComponent(leagueId)}`);
  views.forEach(view => endpoint.searchParams.append("view", view));
  try {
    const data = await fetchJson(endpoint, { credentials: "include" });
    if (!data || (views.includes("mTeam") && !Array.isArray(data.teams)) || (views.includes("mSettings") && !data.settings)) throw new Error("ESPN returned no usable data for the requested league views.");
    return data;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`ESPN league ${leagueId} could not be loaded. Check the league ID and season ${season}. If the league is private, the league manager can set LM Tools → League Settings → Basic Settings → "Make League Viewable to Public" to Yes, then try again. ${message}`);
  }
}

async function syncEspnAccount({ leagueKey = "", season = state.season } = {}) {
  const input = document.getElementById("usernameInput");
  const leagueIds = (input?.value || "").split(/[\s,;]+/).map(value => value.trim()).filter(Boolean);
  if (!leagueIds.length) { setStatus("Enter one or more ESPN league IDs."); return; }
  if (leagueIds.length > 20) { setStatus("Import up to 20 leagues at a time."); return; }
  if (!await requestConnectedBetaAccess(true) || !beginConnectionSync()) return false;
  window.FFOUsage?.track("connect_start", { provider: "espn" });
  setStatus(`Connecting to ${leagueIds.length} ESPN league${leagueIds.length === 1 ? "" : "s"}...`);
  try {
    await ensureFootballData();
    setLoadProgress(2, "Getting your ESPN league...");
    const leagues = await Promise.all(leagueIds.map(async leagueId => {
      const data = await fetchEspnLeague(leagueId, season);
      const settings = data.settings || {};
      const teams = data.teams || [];
      const teamCount = teams.length || settings.size || 12;
      const keeper = Boolean(settings.isKeeper);
      return {
        provider: "espn", leagueId: String(leagueId), season: String(data.seasonId || season),
        name: settings.name || `ESPN League ${leagueId}`, totalTeams: teamCount,
        leagueType: settings.isDynasty ? 2 : (keeper ? 1 : 0),
        draftRounds: settings.draftSettings?.numRounds || 15,
        playoffTeams: settings.scheduleSettings?.playoffTeamCount || 6,
        playoffWeekStart: settings.scheduleSettings?.playoffMatchupPeriodLength ? 15 : 15,
        playoffSeedType: 0, playoffRoundType: 0, tradeDeadlineAt: Number(settings.tradeSettings?.deadlineDate) || 0,
        rosterPositions: normalizeEspnRosterPositions(settings.rosterSettings?.lineupSlotCounts),
        scoringSettings: normalizeEspnScoring(settings.scoringSettings), espnData: data
      };
    }));
    state.provider = "espn";
    state.leagues = leagues;
    state.userId = "";
    const select = document.getElementById("leagueSelect");
    select.innerHTML = "";
    leagues.forEach((league, index) => {
      const option = document.createElement("option");
      option.value = index; option.textContent = `${league.name} (${league.totalTeams} teams)`;
      select.appendChild(option);
    });
    markDataSource("account");
    await loadSyncedAccountLeague(leagueKey);
    if (!state.managers.length) throw new Error("The league returned no teams. Your previous workspace has been retained.");
    const isNew = leagues.map(league => window.FFOGameday?.rememberSource({ type: "espn", leagueId: league.leagueId, season: league.season, name: league.name })).some(Boolean);
    window.FFOUsage?.track("connect_success", { provider: "espn" });
    finishConnection(isNew);
    return true;
  } catch (error) {
    window.FFOUsage?.track("connect_failure", { provider: "espn" });
    markDataSource("account", error);
    setStatus(error.message || "Could not connect to ESPN Fantasy.");
    return false;
  } finally { endConnectionSync(); }
}

function getInternalPlayerIdFromEspn(playerData) {
  const espnId = String(playerData.id);
  let internalId = ESPN_PLAYER_TO_INTERNAL_ID.get(espnId);
  if (internalId && state.players[internalId]) {
    updateEspnPlayerStatus(state.players[internalId], playerData);
    return internalId;
  }
  internalId = `espn_${espnId}`;
  const position = ESPN_POSITION_CODES[playerData.defaultPositionId] || playerData.position || "FLEX";
  const team = ESPN_TEAM_CODES[playerData.proTeamId] || "FA";
  if (!state.players[internalId]) {
    state.players[internalId] = {
      id: internalId, espnId, name: playerData.fullName || playerData.name || `Player ${espnId}`,
      position, team, status: playerData.injured ? "Injured" : "Active",
      injuryStatus: playerData.injured ? "Questionable" : "Healthy", age: Number(playerData.age) || 0,
      exp: 0, isCurrentNfl: team !== "FA", byeWeek: CURRENT_BYE_WEEKS[team] || 0,
      searchRank: 99999, projectedPoints: 0, seasonPpg: 0, baseValue: 200,
      vorpScore: 1, posRank: 999, ovrRank: 999
    };
    if (team !== "FA") {
      const teamPlayers = PLAYER_INDEX_BY_TEAM.get(team) || [];
      teamPlayers.push(state.players[internalId]);
      PLAYER_INDEX_BY_TEAM.set(team, teamPlayers);
    }
  }
  ESPN_PLAYER_TO_INTERNAL_ID.set(espnId, internalId);
  updateEspnPlayerStatus(state.players[internalId], playerData);
  return internalId;
}

function updateEspnPlayerStatus(player, data) {
  const statuses = { ACTIVE: "Healthy", NORMAL: "Healthy", QUESTIONABLE: "Questionable", DOUBTFUL: "Doubtful", OUT: "Out", INJURY_RESERVE: "IR", IR: "IR", SUSPENSION: "Suspended", PUP: "PUP" };
  const next = statuses[data.injuryStatus] || (typeof data.injured === "boolean" ? data.injured ? "Questionable" : "Healthy" : null);
  if (!next) return;
  const previous = player.injuryStatus;
  player.injuryStatus = next;
  player.statusCheckedAt = Date.now();
  player.statusSource = "ESPN roster";
  if (["Out", "IR", "PUP", "Suspended"].includes(next)) player.projectedPoints = 0;
  else if (previous !== next) player.projectedPoints = computeLeagueProj(player, state.rawProj[player.id], state.activeLeague?.scoringSettings || {});
}

function buildEspnManagerTendencies(data) {
  const profiles = new Map();
  const getProfile = rosterId => {
    if (!profiles.has(String(rosterId))) profiles.set(String(rosterId), { rosterId: String(rosterId), acquisitions: 0, trades: 0, positions: {}, draftPicks: 0, draftPositions: {} });
    return profiles.get(String(rosterId));
  };
  (data.transactions || []).forEach(transaction => {
    const recipients = new Set();
    (transaction.items || []).forEach(item => {
      if (!["ADD", "TRADE_RECEIVED", "WAIVER", "FREEAGENT"].includes(String(item.type || "").toUpperCase())) return;
      const rosterId = item.toTeamId ?? transaction.teamId;
      const playerId = ESPN_PLAYER_TO_INTERNAL_ID.get(String(item.playerId));
      const player = state.players[playerId];
      if (!player || rosterId === undefined) return;
      const profile = getProfile(rosterId);
      profile.acquisitions++;
      profile.positions[player.position] = (profile.positions[player.position] || 0) + 1;
      if (String(transaction.type || "").toUpperCase().includes("TRADE")) recipients.add(String(rosterId));
    });
    recipients.forEach(rosterId => { getProfile(rosterId).trades++; });
  });
  const picks = data.draftDetail?.picks || data.draftDetail?.draftPicks || [];
  picks.forEach(pick => {
    const rosterId = pick.teamId ?? pick.rosterId;
    const playerId = ESPN_PLAYER_TO_INTERNAL_ID.get(String(pick.playerId));
    const position = state.players[playerId]?.position;
    if (rosterId === undefined || !position) return;
    const profile = getProfile(rosterId);
    profile.draftPicks++;
    profile.draftPositions[position] = (profile.draftPositions[position] || 0) + 1;
  });
  return [...profiles.values()];
}

function extractEspnCurrentPoints(data, week) {
  const scores = {};
  (data.teams || []).forEach(team => (team.roster?.entries || []).forEach(entry => {
    const player = entry.playerPoolEntry?.player || entry.player || {};
    if (player.id === undefined) return;
    const playerId = getInternalPlayerIdFromEspn(player);
    const weeklyStats = Array.isArray(player.stats) ? player.stats.find(stat => Number(stat.scoringPeriodId) === Number(week) && Number(stat.statSourceId) === 0 && Number(stat.statSplitTypeId ?? 1) === 1) : null;
    const points = entry.playerPoolEntry?.appliedStatTotal ?? entry.appliedStatTotal ?? weeklyStats?.appliedTotal;
    if (points !== undefined && Number.isFinite(Number(points))) scores[playerId] = Number(points);
  }));
  return scores;
}

async function loadEspnLeague(idx) {
  const league = state.leagues[idx];
  if (!league?.espnData) return;
  state.activeLeague = league;
  refreshSeasonDerivedState(league.season);
  updateDynamicSeasonLabels();
  document.getElementById("tradeFormatBadge").textContent = league.leagueType === 2 ? "DYNASTY MODE" : (league.leagueType === 1 ? "KEEPER MODE" : "REDRAFT MODE");
  await fetchWeeklyProjections();

  const data = league.espnData;
  (data.teams || []).forEach(team => (team.roster?.entries || []).forEach(entry => {
    const player = entry.playerPoolEntry?.player || entry.player || {};
    if (player.id === undefined) return;
    const id = getInternalPlayerIdFromEspn(player);
    for (const key of ["ffoEspnStats", "ffoAppliedTotal", "ffoAppliedAverage", "ffoContext"]) {
      if (state.rawProj[id]) delete state.rawProj[id][key];
      if (state.rawStats[id]) delete state.rawStats[id][key];
    }
    const projected = (player.stats || []).find(row => Number(row.scoringPeriodId) === Number(state.week) &&
      Number(row.statSourceId) === 1 && Number(row.statSplitTypeId ?? 1) === 1);
    if (projected?.stats) state.rawProj[id] = { ...state.rawProj[id], ffoEspnStats: projected.stats, ffoContext: `${getLeagueRecordsKey()}:${state.week}` };
    if (projected?.appliedTotal !== null && projected?.appliedTotal !== undefined && Number.isFinite(Number(projected.appliedTotal))) {
      state.rawProj[id] = { ...state.rawProj[id], ffoAppliedTotal: Number(projected.appliedTotal), ffoContext: `${getLeagueRecordsKey()}:${state.week}` };
    }
    const season = (player.stats || []).find(row => Number(row.scoringPeriodId) === 0 && Number(row.statSourceId) === 0);
    if (season?.stats) {
      state.rawStats[id] = { ...state.rawStats[id], ffoEspnStats: season.stats, ffoContext: `${getLeagueRecordsKey()}:${state.week}` };
      if (season.appliedTotal !== null && season.appliedTotal !== undefined && Number.isFinite(Number(season.appliedTotal))) {
        Object.assign(state.rawStats[id], { ffoAppliedTotal: Number(season.appliedTotal), ffoContext: `${getLeagueRecordsKey()}:${state.week}` });
      }
      if (season.appliedAverage !== null && season.appliedAverage !== undefined && Number.isFinite(Number(season.appliedAverage))) {
        state.rawStats[id].ffoAppliedAverage = Number(season.appliedAverage);
      }
    }
  }));
  recalcAllPlayers();
  state.currentNflWeek = Number(data.status?.currentScoringPeriod) || state.currentNflWeek;
  document.getElementById("weekSelect").value = String(state.week);
  state.livePlayerPoints = extractEspnCurrentPoints(data, state.week);
  setCurrentMatchupScores((data.schedule || []).filter(matchup => getEspnMatchupWeeks(league, matchup).includes(Number(state.week))), getCurrentMatchupScoreKey(league));
  const members = Object.fromEntries((data.members || []).map(member => [String(member.id), member.displayName || member.firstName || "Manager"]));
  state.managers = (data.teams || []).map(team => {
    const entries = team.roster?.entries || [];
    const mapped = entries.map(entry => {
      const player = entry.playerPoolEntry?.player || entry.player || {};
      return { id: getInternalPlayerIdFromEspn(player), slot: Number(entry.lineupSlotId) };
    });
    const owners = team.owners || [];
    const record = team.record?.overall || {};
    const wins = Number(record.wins) || 0, losses = Number(record.losses) || 0;
    const pf = Number(record.pointsFor ?? team.points) || 0;
    const pa = Number(record.pointsAgainst ?? team.pointsAgainst) || 0;
    const players = mapped.map(item => item.id);
    const starterEntries = mapped.filter(item => ![20, 21, 22].includes(item.slot));
    const usedEntries = new Set();
    const starters = (league.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot)).map(slot => {
      const entry = starterEntries.find(item => !usedEntries.has(item) && normalizeEspnRosterPositions({ [item.slot]: 1 })[0] === slot);
      if (entry) usedEntries.add(entry);
      return entry?.id || "0";
    });
    const rosPpg = starters.reduce((sum, id) => sum + (state.players[id]?.projectedPoints || state.players[id]?.seasonPpg || 0), 0) || 112;
    return {
      rosterId: team.id, ownerId: String(owners[0] || ""),
      teamName: team.name || `${team.location || ""} ${team.nickname || ""}`.trim() || `Team ${team.id}`,
      wins, losses, pf, pa, maxPf: 0, eff: 0, rosPpg, starters, reserve: mapped.filter(item => [21, 22].includes(item.slot)).map(item => item.id), taxi: [], players,
      ownedPicks: [], allPlayW: 0, allPlayL: 0, luck: 0, power: 0, week1Rank: 1, currentRank: 1, history: []
    };
  });
  const totalTeams = Math.max(1, state.managers.length);
  const maxPF = Math.max(1, ...state.managers.map(manager => manager.pf));
  state.managers.forEach(manager => { manager.maxPf = maxPF; manager.eff = maxPF > 0 ? (manager.pf / maxPF) * 100 : 0; });
  [...state.managers].sort((a, b) => b.rosPpg - a.rosPpg).forEach((manager, index) => { manager.week1Rank = index + 1; });
  state.managers.forEach(manager => {
    manager.allPlayW = state.managers.filter(other => other !== manager && manager.pf > other.pf).length;
    manager.allPlayL = Math.max(0, totalTeams - 1 - manager.allPlayW);
    const totalGames = manager.wins + manager.losses;
    const expectedWinRate = totalTeams > 1 ? manager.allPlayW / (totalTeams - 1) : 0;
    manager.luck = ((totalGames ? manager.wins / totalGames : 0) - expectedWinRate) * 100;
    manager.power = (manager.pf / maxPF) * 60 + expectedWinRate * 40;
    manager.projW = manager.wins + Math.round(Math.max(0, 13 - totalGames) * Math.min(0.88, Math.max(0.15, 0.25 + expectedWinRate * 0.55 + (manager.rosPpg - 105) / 100)));
    manager.projL = Math.max(0, 13 - manager.projW);
  });
  state.managers.sort((a, b) => b.power - a.power);
  state.managerTendencies = buildEspnManagerTendencies(data);
  const weekCount = Math.max(2, state.week);
  state.managers.forEach((manager, index) => {
    manager.currentRank = index + 1;
    manager.history = Array.from({ length: weekCount }, (_, week) => Math.round(manager.week1Rank + (manager.currentRank - manager.week1Rank) * (week / (weekCount - 1))));
    manager.playoffPct = Math.min(99, Math.max(4, ((totalTeams - index) / totalTeams) * 68 + (manager.projW / 13) * 25 + (league.playoffTeams / totalTeams) * 22 - 8));
  });

  const selectors = ["teamSelect", "tradeTeamA", "tradeTeamB", "simTeamA", "simTeamB"];
  selectors.forEach(id => {
    const select = document.getElementById(id);
    if (!select) return;
    select.innerHTML = "";
    state.managers.forEach((manager, index) => {
      const option = document.createElement("option");
      option.value = index; option.textContent = manager.teamName;
      select.appendChild(option);
    });
  });
  const partnerIndex = state.managers.length > 1 ? 1 : 0;
  document.getElementById("teamSelect").value = "0";
  document.getElementById("tradeTeamA").value = "0";
  document.getElementById("tradeTeamB").value = String(partnerIndex);
  document.getElementById("simTeamA").value = "0";
  document.getElementById("simTeamB").value = String(partnerIndex);
  restoreSimSelection(0);
  setLoadProgress(5, "Working out lineups, waivers and trades...");
  await paintProgress();
  renderSuperlatives([]);
  renderAllViews(0);
  await buildTradeDatabase();
  scanPlayerAlertChanges();
  await reloadWorkspaceWrite;
  markDataSource("league");
  setStatus(`Imported ${league.name} from ESPN • ${state.managers.length} teams • Week ${state.week}`);
}

// Sleeper's network can hand out rosters up to ten minutes old, so ask with a changing address to see a move you just made.
const currentRosterUrl = leagueId => `https://api.sleeper.app/v1/league/${leagueId}/rosters?t=${Date.now()}`;
const ROSTER_CHECK_MS = 60000, ROSTER_REOPEN_MS = 10000;
const ROSTER_TOOLS = new Set(["tab-roster", "tab-opt", "tab-waiver", "tab-inbox", "tab-cards"]);
const rosterCheck = { at: 0, running: false };

// Picks up roster moves made in Sleeper while a roster tool is open, and redraws only when something changed.
async function checkRosterChanges(wait = ROSTER_CHECK_MS) {
  const league = state.activeLeague, key = getLeagueRecordsKey();
  if (document.hidden || rosterCheck.running || connectionSyncBusy || league?.provider !== "sleeper" || league.isDemo || state.workspaceSnapshot || !state.managers.length) return;
  if (!ROSTER_TOOLS.has(document.querySelector(".tab-page.active")?.id) || Date.now() - Math.max(rosterCheck.at, state.dataFreshness.league || 0) < wait || !window.FFOUsage?.isAllowed()) return;
  rosterCheck.running = true;
  rosterCheck.at = Date.now();
  try {
    const rosters = await fetchJson(currentRosterUrl(league.leagueId));
    if (!Array.isArray(rosters) || state.activeLeague !== league || getLeagueRecordsKey() !== key || connectionSyncBusy) return;
    let changed = false;
    rosters.forEach(row => {
      const manager = state.managers.find(item => String(item.rosterId) === String(row.roster_id));
      if (!manager) return;
      ["players", "starters", "reserve", "taxi"].forEach(field => {
        const next = row[field] || [];
        // Sleeper does not keep a fixed order for players, only for starters.
        const list = ids => (field === "starters" ? ids : [...ids].sort()).join();
        if (list(next) !== list(manager[field] || [])) { manager[field] = next; changed = true; }
      });
    });
    markDataSource("league");
    if (!changed) return;
    renderAllViews(Number(document.getElementById("teamSelect")?.value || 0));
    if (document.getElementById("tab-inbox")?.classList.contains("active")) renderGMInbox();
    window.FFOGameday?.refresh();
  } catch (error) {
    console.error("Roster check failed:", error);
  } finally {
    rosterCheck.running = false;
  }
}

async function loadLeague(idx) {
  if (state.leagues[idx] && !state.leagues[idx].isDemo && !await requestConnectedBetaAccess()) return false;
  state.activeLeague = state.leagues[idx];
  renderInboxScoreboard();
  if (!state.activeLeague) return;
  if (state.activeLeague.provider === "yahoo") {
    renderAllViews(parseInt(document.getElementById("teamSelect")?.value || "0", 10));
    setStatus(state.activeLeague.isDemo ? "Demo projections are a fixed Week 6 snapshot, not week-specific forecasts." : "Imported projections are a fixed snapshot. Re-import to update player data.");
    return;
  }
  leaveWorkspaceSnapshot();
  if (state.activeLeague.provider === "espn") return loadEspnLeague(idx);
  state.livePlayerPoints = {};
  refreshSeasonDerivedState(state.activeLeague.season || state.season);
  state.bracketOverrides = {};
  updateDynamicSeasonLabels();
  if (document.getElementById("bracketTeamsOverride")) document.getElementById("bracketTeamsOverride").value = "AUTO";
  if (document.getElementById("bracketReseedMode")) document.getElementById("bracketReseedMode").value = "AUTO";
  document.getElementById("tradeFormatBadge").textContent = state.activeLeague.leagueType === 2 ? "DYNASTY MODE" : (state.activeLeague.leagueType === 1 ? "KEEPER MODE" : "REDRAFT MODE");

  const scoreLeague = state.activeLeague;
  const lid = scoreLeague.leagueId;
  delete state.activeLeague.waiverBudget;
  try {
    const lgMeta = await fetchJson(`https://api.sleeper.app/v1/league/${lid}`);
    if (lgMeta && lgMeta.settings) {
      const st = lgMeta.settings;
      if (typeof st.waiver_budget === "number" && Number.isFinite(st.waiver_budget) && st.waiver_budget >= 0) state.activeLeague.waiverBudget = st.waiver_budget;
      const totTeams = lgMeta.total_rosters || state.activeLeague.totalTeams || 12;
      state.activeLeague.totalTeams = totTeams;
      state.activeLeague.draftRounds = st.draft_rounds || 4;
      state.activeLeague.playoffTeams = st.playoff_teams || (totTeams <= 8 ? 4 : 6);
      state.activeLeague.playoffWeekStart = st.playoff_week_start > 0 ? st.playoff_week_start : (state.activeLeague.playoffTeams <= 4 ? 16 : 15);
      state.activeLeague.playoffSeedType = st.playoff_seed_type || 0;
      state.activeLeague.playoffRoundType = st.playoff_round_type || 0;
      Object.assign(state.activeLeague, sleeperTradeRules(lgMeta));
      markDataSource("leagueSettings");
    }
  } catch (error) {
    markDataSource("leagueSettings", error);
  }

  await fetchWeeklyProjections();
  setStatus("Loading rosters and matchups...");
  setLoadProgress(4, "Getting rosters and matchups...");
  const matchupWeek = state.week;
  const matchupKey = getCurrentMatchupScoreKey(scoreLeague, matchupWeek);
  const [users, rosters, matchups, tradedPicks] = await Promise.all([
    fetchJson(`https://api.sleeper.app/v1/league/${lid}/users`),
    fetchJson(currentRosterUrl(lid)),
    fetchJson(`https://api.sleeper.app/v1/league/${lid}/matchups/${matchupWeek}`),
    fetchJson(`https://api.sleeper.app/v1/league/${lid}/traded_picks`).catch(() => [])
  ]);
  setCurrentMatchupScores(matchups || [], matchupKey);

  const uMap = {}, avatarMap = {};
  (users || []).forEach(u => {
    uMap[u.user_id] = u.metadata?.team_name ? `${u.metadata.team_name} (${u.display_name})` : u.display_name;
    if (/^[\w-]+$/.test(String(u.avatar || ""))) avatarMap[u.user_id] = `https://sleepercdn.com/avatars/thumbs/${u.avatar}`;
  });

  let maxPF = 1;
  state.managers = (rosters || []).map(r => {
    const st = r.settings || {};
    const pf = (st.fpts || 0) + ((st.fpts_decimal || 0) / 100);
    const pa = (st.fpts_against || 0) + ((st.fpts_against_decimal || 0) / 100);
    const mpf = (st.ppts || 0) + ((st.ppts_decimal || 0) / 100);
    if (pf > maxPF) maxPF = pf;
    const starters = (r.starters || []).filter(id => id && id !== "0");
    const rosPpg = starters.reduce((s, id) => s + (state.players[id]?.projectedPoints || state.players[id]?.seasonPpg || 0), 0) || 112;
    return {
      rosterId: r.roster_id, ownerId: r.owner_id, ownerAvatar: avatarMap[r.owner_id] || "",
      waiverBudgetUsed: typeof st.waiver_budget_used === "number" ? st.waiver_budget_used : null,
      waiverBudgetCheckedAt: Date.now(),
      teamName: uMap[r.owner_id] || `Team #${r.roster_id}`,
      wins: st.wins || 0, losses: st.losses || 0,
      pf, pa, maxPf: mpf, eff: mpf > 0.1 ? (pf / mpf) * 100 : 0,
      rosPpg, starters: r.starters || [], reserve: r.reserve || [], taxi: r.taxi || [],
      players: r.players || [], ownedPicks: [],
      allPlayW: 0, allPlayL: 0, luck: 0, power: 0, week1Rank: 1, currentRank: 1, history: []
    };
  });

  const tot = Math.max(1, state.managers.length);
  const regSeasonWks = Math.max(13, (state.activeLeague.playoffWeekStart || 15) - 1);
  [...state.managers].sort((a, b) => b.rosPpg - a.rosPpg).forEach((m, i) => m.week1Rank = i + 1);

  state.managers.forEach((m, i) => {
    let ew = 0, el = 0;
    state.managers.forEach((o, j) => { if (i !== j) { if (m.pf > o.pf) ew++; else el++; } });
    m.allPlayW = ew; m.allPlayL = el;
    const tg = m.wins + m.losses;
    const actP = tg > 0 ? m.wins / tg : 0;
    const expP = tot > 1 ? ew / (tot - 1) : 0;
    m.luck = (actP - expP) * 100;
    m.power = ((m.pf / maxPF) * 60) + (expP * 40);
    const rem = Math.max(0, regSeasonWks - tg);
    const wr = Math.min(0.88, Math.max(0.15, 0.25 + expP * 0.55 + (m.rosPpg - 105) / 100));
    m.projW = m.wins + Math.round(rem * wr);
    m.projL = Math.max(0, regSeasonWks - m.projW);
  });

  state.managers.sort((a, b) => b.power - a.power);
  const nw = Math.max(2, state.week);
  const pSpots = state.activeLeague.playoffTeams || 6;
  const rSlot = {}, rName = {};
  state.managers.forEach((m, i) => {
    m.currentRank = i + 1;
    rSlot[m.rosterId] = Math.min(tot, Math.max(1, tot - i));
    rName[m.rosterId] = m.teamName.split(" (")[0];
    m.history = [];
    for (let w = 1; w <= nw; w++) {
      const t = (w - 1) / (nw - 1);
      m.history.push(Math.min(tot, Math.max(1, Math.round(m.week1Rank * (1 - t) + m.currentRank * t))));
    }
    const rf = (tot - m.currentRank + 1) / tot;
    const spotBoost = (pSpots / tot) * 22;
    m.playoffPct = Math.min(99, Math.max(4, rf * 68 + (m.projW / regSeasonWks) * 25 + spotBoost - 8));
  });

  if (isPickTradingAllowedInLeague()) {
    const nextYr = (parseInt(state.activeLeague.season, 10) || parseInt(state.season, 10)) + 1;
    const maxR = Math.min(4, Math.max(3, state.activeLeague.draftRounds || 4));
    const pickOwnerMap = {};
    for (let yr = nextYr; yr <= nextYr + 1; yr++) {
      for (let rd = 1; rd <= maxR; rd++) {
        state.managers.forEach(m => { pickOwnerMap[`${yr}_${rd}_${m.rosterId}`] = m.rosterId; });
      }
    }
    (tradedPicks || []).forEach(tp => {
      const k = `${parseInt(tp.season, 10)}_${tp.round}_${tp.roster_id}`;
      if (pickOwnerMap[k] !== undefined) pickOwnerMap[k] = tp.owner_id;
    });

    state.managers.forEach(mgr => {
      mgr.ownedPicks = [];
      for (let yr = nextYr; yr <= nextYr + 1; yr++) {
        for (let rd = 1; rd <= maxR; rd++) {
          state.managers.forEach(origMgr => {
            const k = `${yr}_${rd}_${origMgr.rosterId}`;
            if (pickOwnerMap[k] === mgr.rosterId) {
              const slot = rSlot[origMgr.rosterId] || Math.ceil(tot / 2);
              const tier = slot <= Math.ceil(tot / 3) ? "Early" : (slot > Math.floor((tot * 2) / 3) ? "Late" : "Mid");
              const val = calcDraftPickValue(yr, rd, slot, tot, state.activeLeague);
              const pickId = `PICK_${k}`;
              const slotStr = `${rd}.${String(slot).padStart(2, "0")}`;
              const origName = rName[origMgr.rosterId] || `Team ${origMgr.rosterId}`;
              const pkObj = {
                id: pickId, isPick: true, name: `${yr} Round ${rd} (${tier} ${slotStr})`,
                position: "PICK", team: `via ${origName}`, season: yr, round: rd,
                projectedSlot: slot, originalOwnerName: origName, baseValue: val,
                seasonPpg: 0, projectedPoints: 0, posRank: rd, ovrRank: slot
              };
              state.players[pickId] = pkObj;
              mgr.ownedPicks.push(pkObj);
            }
          });
        }
      }
      mgr.ownedPicks.sort((a, b) => b.baseValue - a.baseValue);
    });
  }

  const selectors = ["teamSelect", "tradeTeamA", "tradeTeamB", "simTeamA", "simTeamB"];
  selectors.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = "";
  });
  let myIdx = 0;
  state.managers.forEach((m, i) => {
    if (m.ownerId === state.userId) myIdx = i;
    selectors.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        const opt = document.createElement("option"); opt.value = i; opt.textContent = m.teamName;
        el.appendChild(opt);
      }
    });
  });

  const partnerIdx = (myIdx + 1) % state.managers.length;
  document.getElementById("teamSelect").value = myIdx;
  document.getElementById("tradeTeamA").value = myIdx;
  document.getElementById("tradeTeamB").value = partnerIdx;
  document.getElementById("simTeamA").value = myIdx;
  document.getElementById("simTeamB").value = partnerIdx;
  restoreSimSelection(myIdx);

  setLoadProgress(5, "Working out lineups, waivers and trades...");
  await paintProgress();
  renderSuperlatives(matchups || []);
  renderAllViews(myIdx);
  await buildTradeDatabase();
  scanPlayerAlertChanges();
  await reloadWorkspaceWrite;
  markDataSource("league");
  setStatus(`Synced ${state.activeLeague.name} (${state.activeLeague.playoffTeams}-Team Playoff) • Week ${state.week}`);
}

// 6. Tab 1 & Tab 2: Roster Overview & Power Rankings
function renderSuperlatives(matchups) {
  let hiScore = -1, hiId = -1, maxBench = -1, benchId = -1, minMargin = 9999, winId = -1, loseId = -1;
  const games = {};
  matchups.forEach(m => {
    (games[m.matchup_id] = games[m.matchup_id] || []).push(m);
    const pts = m.points || 0;
    if (pts > hiScore) { hiScore = pts; hiId = m.roster_id; }
    const totPts = Object.values(m.players_points || {}).reduce((a, b) => a + b, 0);
    const bPts = Math.max(0, totPts - pts);
    if (bPts > maxBench) { maxBench = bPts; benchId = m.roster_id; }
  });
  Object.values(games).forEach(g => {
    if (g.length === 2) {
      const p0 = g[0].points || 0, p1 = g[1].points || 0;
      if (p0 <= 0.01 && p1 <= 0.01) return;
      const d = Math.abs(p0 - p1);
      if (d < minMargin) {
        minMargin = d;
        const g0W = p0 >= p1;
        winId = g[g0W ? 0 : 1].roster_id; loseId = g[g0W ? 1 : 0].roster_id;
      }
    }
  });
  const tName = rid => draftEscapeHtml(splitTeamLabel(state.managers.find(m => m.rosterId === rid) || { rosterId: rid })[0]);
  const items = [];
  if (hiScore > 0) items.push(`<span>Top score <strong>${tName(hiId)}</strong> ${hiScore.toFixed(1)}</span>`);
  if (maxBench > 0) items.push(`<span>Most left on the bench <strong>${tName(benchId)}</strong> ${maxBench.toFixed(1)}</span>`);
  if (minMargin < 999 && winId !== -1) items.push(`<span>Closest game <strong>${tName(winId)}</strong> over <strong>${tName(loseId)}</strong> by ${minMargin.toFixed(2)}</span>`);
  const host = document.getElementById("rosterHighlights");
  host.innerHTML = items.join("");
  host.hidden = !items.length;
}

const ROSTER_SLOT_LABELS = { FLEX: "FLX", WRRB_FLEX: "FLX", "W/R/T": "FLX", "WR/RB": "FLX", "W/R": "FLX", REC_FLEX: "FLX", "W/T": "FLX", "WR/TE": "FLX", SUPER_FLEX: "SF", SUPERFLEX: "SF", "Q/W/R/T": "SF", IDP_FLEX: "IDP" };

function getRosterGame(player) {
  if (player.byeWeek > 0 && player.byeWeek === state.week) return { bye: true };
  const game = state.gameDayScheduleAvailable && !player.isDemo ? state.gameDayByTeam[normalizeTeamCode(player.team)] : null;
  if (!game?.opponent) return null;
  const when = game.status === "final" ? "Final" : game.status === "live" ? "Live" : game.status === "locked" ? "Started"
    : game.kickoff ? new Date(game.kickoff).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }).replace(":00", "") : "";
  return { opponent: `${game.isHome ? "vs" : "@"} ${normalizeTeamCode(game.opponent)}`, when };
}

function renderRosterRow({ id, slot }, showBye, mark = "") {
  const label = ROSTER_SLOT_LABELS[slot];
  if (!id) return `<tr class="roster-empty"><td><span class="pos-pill">${draftEscapeHtml(label || slot || "--")}</span></td><td colspan="${showBye ? 6 : 5}">Empty spot</td></tr>`;
  const m = state.players[id] || { id, name: `Player #${id}`, position: "FLEX", team: "FA", injuryStatus: "Healthy", byeWeek: 0, seasonPpg: 0, projectedPoints: 0, age: 0, exp: 0, posRank: 99, ovrRank: 999 };
  const status = m.injuryStatus && m.injuryStatus !== "Healthy" ? m.injuryStatus : "";
  const severe = !["Questionable", "Doubtful"].includes(status);
  const ranked = m.ovrRank < 1000; // Injured players fall to placeholder ranks in the thousands.
  const live = getLiveProjection(m);
  const range = state.players[id] ? window.FFOLineupCalls.rangeFor(m) : null;
  const game = getRosterGame(m);
  const matchup = game?.bye ? '<b class="roster-bye">Bye</b>' : game ? `<b>${draftEscapeHtml(game.opponent)}</b> <span>${draftEscapeHtml(game.when)}</span>` : "";
  const logo = teamLogoUrl(m.team);
  return `<tr>
    <td><span class="pos-pill" style="${posBadgeStyle(m.position)}">${draftEscapeHtml(label && isPosEligible(m.position, slot) ? label : m.position)}</span></td>
    <td class="roster-who"><div>${renderComparisonPortrait(m)}<div class="roster-name">
      <strong><span title="${draftEscapeHtml(m.name)}">${draftEscapeHtml(m.name)}</span>${logo ? `<img src="${draftEscapeHtml(logo)}" alt="${draftEscapeHtml(m.team)}" title="${draftEscapeHtml(m.team)}" onerror="this.replaceWith(this.alt)" />` : ` <small>${draftEscapeHtml(m.team || "FA")}</small>`}${status ? `<em class="${severe ? "is-out" : ""}" title="${draftEscapeHtml(status)}">${draftEscapeHtml(status[0])}<span>${draftEscapeHtml(status.slice(1))}</span></em>` : ""}${mark ? `<b class="roster-mark is-${mark.toLowerCase()}">${mark}</b>` : ""}</strong>
      <small>${draftEscapeHtml(m.position)}${ranked ? ` #${m.posRank}<span class="roster-overall"> · #${m.ovrRank} overall</span>` : ""}${matchup ? `<span class="roster-inline-game"> · ${matchup}</span>` : ""}</small>
    </div></div></td>
    <td class="roster-game">${matchup || "--"}</td>
    ${showBye ? `<td class="roster-extra">${m.byeWeek > 0 ? `Wk ${m.byeWeek}` : "--"}</td>` : ""}
    <td class="roster-extra" title="${m.exp ? `${m.exp} NFL season${m.exp === 1 ? "" : "s"} before this one` : ""}">${m.age || "--"}</td>
    <td class="roster-num">${m.seasonPpg.toFixed(1)}</td>
    <td class="roster-num roster-proj">${live.total.toFixed(1)}${live.started ? `<small>${live.final ? "final" : `${live.scored.toFixed(1)} now`}</small>` : range ? `<small title="Usual floor and ceiling"><span class="sr-only">floor and ceiling </span>${range.floor.toFixed(0)}–${range.ceiling.toFixed(0)}</small>` : ""}</td>
  </tr>`;
}

function renderRosterPanel({ title, entries }, showBye, marks) {
  return `<section class="roster-panel"><table>
    <caption>${title} <span>${entries.filter(entry => entry.id).length}</span></caption>
    <thead><tr><th scope="col"><span class="sr-only">Position</span></th><th scope="col">Player</th><th scope="col" class="roster-game">Game</th>${showBye ? '<th scope="col" class="roster-extra">Bye</th>' : ""}<th scope="col" class="roster-extra">Age</th><th scope="col" title="Season points per game">Avg</th><th scope="col" title="Projected points, week ${state.week}, with the usual floor and ceiling below">Proj<small>range</small></th></tr></thead>
    <tbody>${entries.map(entry => renderRosterRow(entry, showBye, marks.get(entry.id))).join("")}</tbody></table></section>`;
}

// Where this team's players at each position rank in the league, by total player value.
function getPositionStandings(manager) {
  const value = (team, position) => team.players.reduce((sum, id) => {
    const player = state.players[id];
    return player && !player.isPick && player.position === position ? sum + (player.baseValue || 0) : sum;
  }, 0);
  return ["QB", "RB", "WR", "TE"].map(position => {
    const mine = value(manager, position);
    return { position, rank: 1 + state.managers.filter(team => value(team, position) > mine).length };
  });
}

function renderRosterSummary(tm) {
  const [name, owner] = splitTeamLabel(tm);
  const allPlay = getWeeklyLuckByRoster()?.get(String(tm.rosterId));
  const teams = state.managers.length;
  const liveFor = team => (team?.starters || []).map(id => getLiveProjection(state.players[id]));
  const projectedFor = team => liveFor(team).reduce((sum, item) => sum + item.total, 0);
  const scoredFor = team => liveFor(team).reduce((sum, item) => sum + item.scored, 0);
  const projected = projectedFor(tm), opponent = state.managers[getScheduledOpponentIndex(tm)];
  const started = [tm, opponent].some(team => liveFor(team).some(item => item.started));
  const stat = (label, value, detail = "") => `<div class="roster-stat"><dt>${label}</dt><dd>${value}${detail ? ` <small>${detail}</small>` : ""}</dd></div>`;
  document.getElementById("rosterSummary").innerHTML = `
    <div class="roster-team">${renderTeamAvatarHTML(tm)}<div><strong>${draftEscapeHtml(name)}</strong><small>${owner ? `${draftEscapeHtml(owner)} · ` : ""}${tm.wins}-${tm.losses}${tm.ties ? `-${tm.ties}` : ""}</small></div></div>
    <dl class="roster-stats">
      ${stat(`Week ${state.week} projection`, projected.toFixed(1), started ? `${scoredFor(tm).toFixed(1)} scored so far` : "")}
      ${opponent && projectedFor(opponent) > 0 ? stat(`vs ${draftEscapeHtml(splitTeamLabel(opponent)[0])}`, projectedFor(opponent).toFixed(1), `${started ? `${scoredFor(opponent).toFixed(1)} so far · ` : ""}${projected >= projectedFor(opponent) ? `you lead by ${(projected - projectedFor(opponent)).toFixed(1)}` : `you trail by ${(projectedFor(opponent) - projected).toFixed(1)}`}`) : ""}
      ${stat("Power rank", `#${tm.currentRank}`, `of ${teams}`)}
      ${allPlay ? stat("All-play", `${allPlay.allPlayWins}-${allPlay.allPlayLosses}`) : stat("Scoring rank", `#${tm.allPlayL + 1}`, `of ${teams}`)}
      ${stat("Points for", tm.pf.toFixed(1), tm.maxPf > 0 ? `${tm.eff.toFixed(0)}% of best` : "")}
      ${stat("Against", tm.pa.toFixed(1))}
    </dl>
    <ul class="roster-strength" aria-label="Position strength in this league">${getPositionStandings(tm).map(({ position, rank }) =>
      `<li><span>${position}</span><strong>${ordinalSuffix(rank)}</strong><i aria-hidden="true"><b style="width:${Math.round((teams - rank + 1) / teams * 100)}%"></b></i></li>`).join("")}</ul>`;
}

function renderRosterTab(idx) {
  const tm = state.managers[idx];
  if (!tm) return;
  renderRosterSummary(tm);
  const slots = (state.activeLeague?.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot));
  const starters = tm.starters.map((id, index) => ({ id: id && id !== "0" ? id : "", slot: slots[index] }));
  const starterIds = starters.map(entry => entry.id), reserve = tm.reserve || [], taxi = tm.taxi || [];
  const points = id => state.players[id]?.projectedPoints || 0;
  const byProjection = ids => [...ids].sort((a, b) => points(b) - points(a)).map(id => ({ id }));
  const bench = tm.players.filter(id => !starterIds.includes(id) && !reserve.includes(id) && !taxi.includes(id));
  const columns = [[{ title: "Starters", entries: starters }], [{ title: "Bench", entries: byProjection(bench) }]];
  // Smaller groups go under whichever column is shorter, so the page stays as short as it can.
  const height = column => column.reduce((sum, panel) => sum + panel.entries.length + 2, 0);
  [{ title: "Injured reserve", entries: byProjection(reserve) }, { title: "Taxi squad", entries: byProjection(taxi) }]
    .filter(panel => panel.entries.length).sort((a, b) => b.entries.length - a.entries.length)
    .forEach(panel => columns[height(columns[0]) <= height(columns[1]) ? 0 : 1].push(panel));
  const marks = window.FFOLineupCalls.marks(renderRosterLineup(tm));
  const showBye = tm.players.some(id => state.players[id]?.byeWeek >= state.week);
  document.getElementById("rosterBoard").innerHTML = columns.map(column =>
    `<div class="roster-column">${column.map(panel => renderRosterPanel(panel, showBye, marks)).join("")}</div>`).join("");
  renderRosterWaivers();
}

// Start or sit calls for your own team, above the roster. Returns them so the roster can mark the same players.
function renderRosterLineup(manager = state.managers[Number(document.getElementById("teamSelect")?.value || 0)]) {
  const host = document.getElementById("rosterLineup");
  const own = manager && !(state.userId && manager.ownerId && String(manager.ownerId) !== String(state.userId));
  const calls = own ? window.FFOLineupCalls.forTeam(manager) : null;
  host.hidden = !calls;
  host.innerHTML = calls ? window.FFOLineupCalls.html(calls, { open: Boolean(host.querySelector(".lc-close")?.open) }) : "";
  return calls;
}

// Start or sit and My Roster use the same week-by-week scores and betting lines, loaded only while one of them is open.
const isStartSitOpen = () => ["tab-compare", "tab-roster"].includes(document.querySelector(".tab-page.active")?.id);
function renderStartSitViews() {
  renderStartSitAdvice();
  if (document.getElementById("tab-roster")?.classList.contains("active")) renderRosterLineup();
}
document.getElementById("rosterLineup")?.addEventListener("click", event => {
  const compare = event.target.closest("[data-lineup-compare]"), open = event.target.closest("[data-lineup-open]");
  if (compare) openPlayerComparison(...compare.dataset.lineupCompare.split(","));
  if (open) activateTab(open.dataset.lineupOpen, { navigate: true, focus: true });
});

// Waiver Planner's moves for your own team, under the roster.
function renderRosterWaivers() {
  const host = document.getElementById("rosterWaivers");
  if (!host || !document.getElementById("tab-roster")?.classList.contains("active")) return;
  const league = state.activeLeague, manager = state.managers[Number(document.getElementById("teamSelect")?.value || 0)];
  host.hidden = !manager || !league || league.isDemo || Boolean(state.workspaceSnapshot) || !["sleeper", "espn"].includes(league.provider) ||
    (Boolean(state.userId) && Boolean(manager.ownerId) && String(manager.ownerId) !== String(state.userId));
  if (host.hidden) return;
  const { entry, plan, note } = getCardPickupPlan(manager, Number(state.week));
  host.innerHTML = plan && !plan.issue ? window.FFOPickups.rosterMovesHtml(entry, plan)
    : `<div class="rw-head"><h3>Waiver suggestions</h3></div><p class="rw-note" role="status">${draftEscapeHtml(note)}</p>`;
}
document.addEventListener("ffo:gameday-data", () => {
  if (activeTabId() === "tab-roster") renderRosterTab(Number(document.getElementById("teamSelect")?.value || 0));
  if (activeTabId() === "tab-matchup") renderMatchupSim();
  if (activeTabId() === "tab-bracket") renderPlayoffBracketTab();
  if (activeTabId() === "tab-planner") redrawLeagueSchedule();
});

function refreshRosterGames() {
  return refreshGameDaySchedule().then(() => {
    if (document.getElementById("tab-roster")?.classList.contains("active")) renderRosterTab(parseInt(document.getElementById("teamSelect")?.value || "0", 10));
  });
}

// Columns: [label, firstClickDirection, extra th style]. "asc" suits rank-style columns where lower is better.
const tableSortState = {};

function renderSortableHeader(tableId, columns) {
  return `<thead><tr>${columns.map(([label, dir, style = ""], col) =>
    `<th scope="col" data-sort-col="${col}" data-sort-first="${dir}"${style ? ` style="${style}"` : ""}><button type="button" class="th-sort" data-sort-table="${tableId}" data-sort-col="${col}">${label}<span class="th-sort-icon" aria-hidden="true"></span></button></th>`).join("")}</tr></thead>`;
}

function applyTableSort(table) {
  const sort = tableSortState[table?.id];
  if (!table) return;
  table.querySelectorAll("thead th[data-sort-col]").forEach(th => {
    const active = sort && Number(th.dataset.sortCol) === sort.col;
    if (active) th.setAttribute("aria-sort", sort.dir === "asc" ? "ascending" : "descending");
    else th.removeAttribute("aria-sort");
  });
  if (!sort) return;
  const tbody = table.querySelector("tbody");
  const value = row => {
    const raw = row.children[sort.col]?.dataset.sortValue ?? row.children[sort.col]?.textContent.trim() ?? "";
    const num = Number(raw);
    return raw !== "" && Number.isFinite(num) ? num : raw.toLowerCase();
  };
  const rows = [...tbody.rows].map((row, index) => ({ row, index, v: value(row) }));
  rows.sort((a, b) => {
    const cmp = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v));
    return (sort.dir === "asc" ? cmp : -cmp) || a.index - b.index;
  });
  rows.forEach(({ row }) => tbody.appendChild(row));
}

function handleTableSortClick(button) {
  const table = document.getElementById(button.dataset.sortTable);
  if (!table) return;
  const col = Number(button.dataset.sortCol);
  const prev = tableSortState[table.id];
  const first = button.closest("th")?.dataset.sortFirst === "asc" ? "asc" : "desc";
  tableSortState[table.id] = { col, dir: prev?.col === col ? (prev.dir === "asc" ? "desc" : "asc") : first };
  applyTableSort(table);
}

// Weekly all-play: each week a team "plays" every other team's score; expected wins are the average share it beats.
function getWeeklyLuckByRoster() {
  const record = leagueRecordsCache.get(getLeagueRecordsKey());
  if (!record?.games?.length) return null;
  let insights;
  try { insights = FFORecords.scoringInsights(record.games); } catch { return null; }
  const byId = new Map(insights.teams.map(team => [team.id, team]));
  const result = new Map();
  state.managers.forEach(manager => {
    const team = byId.get(String(manager.rosterId));
    const games = (manager.wins || 0) + (manager.losses || 0) + (manager.ties || 0);
    if (team && team.weeks === games) result.set(String(manager.rosterId), team);
  });
  return result.size === state.managers.length ? result : null;
}

function ensurePowerLuckData() {
  const league = state.activeLeague;
  const key = getLeagueRecordsKey();
  if (!league || state.workspaceSnapshot || !["sleeper", "espn"].includes(league.provider) ||
      leagueRecordsCache.has(key) || leagueRecordsLoads.has(key)) return;
  loadLeagueRecords().then(() => {
    if (getLeagueRecordsKey() === key && document.getElementById("tab-power")?.classList.contains("active")) renderPowerTab();
  });
}

function renderPowerTab() {
  const tbl = document.getElementById("powerTbl");
  if (!tbl) return;
  if (document.getElementById("tab-power")?.classList.contains("active")) ensurePowerLuckData();
  const weekly = getWeeklyLuckByRoster();
  const luckLoading = !weekly && leagueRecordsLoads.has(getLeagueRecordsKey());
  tbl.innerHTML = `${renderSortableHeader("powerTbl", [["Rank", "asc"], ["Team / Manager", "asc", "text-align:left;"], ["Record", "desc"], [window.FFOPlayoffResults?.seasonOver() ? "Playoffs" : "Playoff %", "desc"], ["Points For", "desc"], ["Max PF", "desc"], ["Efficiency", "desc"], ["Points Against", "desc"], ["All-Play", "desc"], ["Luck Index", "desc"], ["Power Score", "desc"]])}<tbody></tbody>`;
  const tbody = tbl.querySelector("tbody");
  state.managers.forEach(m => {
    const games = (m.wins || 0) + (m.losses || 0) + (m.ties || 0);
    const wk = weekly?.get(String(m.rosterId));
    const allPlayGames = wk ? wk.allPlayWins + wk.allPlayLosses + wk.allPlayTies : 0;
    const allPlayText = wk ? `${wk.allPlayWins} - ${wk.allPlayLosses}${wk.allPlayTies ? ` - ${wk.allPlayTies}` : ""}` : (luckLoading ? "…" : "--");
    const luckText = wk ? `${wk.luck >= 0 ? "+" : ""}${wk.luck.toFixed(1)} W` : (luckLoading ? "…" : "--");
    const luckTitle = wk ? `${m.wins}${m.ties ? `-${m.ties}` : ""} actual wins vs ${wk.expectedWins.toFixed(2)} expected from weekly all-play` : "Needs completed weekly scores";
    const playoff = playoffStanding(m);
    const poCol = playoff.over ? "var(--text-main)" : m.playoffPct >= 65 ? "var(--good)" : (m.playoffPct <= 30 ? "var(--bad)" : "var(--warn)");
    const efCol = m.eff >= 90 ? "var(--good)" : (m.eff <= 80 ? "var(--bad)" : "var(--warn)");
    const lkCol = !wk ? "var(--text-muted)" : wk.luck >= 0.75 ? "var(--good)" : (wk.luck <= -0.75 ? "var(--bad)" : "var(--text-muted)");
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="font-weight:700;" data-sort-value="${m.currentRank}">#${m.currentRank}</td>
      <td style="text-align:left;font-weight:700;">${m.teamName}</td>
      <td data-sort-value="${games ? (((m.wins || 0) + 0.5 * (m.ties || 0)) / games).toFixed(4) : 0}">${m.wins} - ${m.losses}</td>
      <td style="color:${poCol};font-weight:700;" data-sort-value="${playoff.sort}">${draftEscapeHtml(playoff.text)}</td>
      <td data-sort-value="${m.pf}">${m.pf.toFixed(2)}</td><td data-sort-value="${m.maxPf}">${m.maxPf.toFixed(2)}</td>
      <td style="color:${efCol};font-weight:700;" data-sort-value="${m.eff}">${m.eff.toFixed(1)}%</td>
      <td data-sort-value="${m.pa}">${m.pa.toFixed(2)}</td><td data-sort-value="${allPlayGames ? ((wk.allPlayWins + wk.allPlayTies / 2) / allPlayGames).toFixed(4) : -1}">${allPlayText}</td>
      <td style="color:${lkCol};font-weight:700;" data-sort-value="${wk ? wk.luck : -99}" title="${luckTitle}">${luckText}</td>
      <td style="font-weight:800;color:var(--accent);" data-sort-value="${m.power}">${m.power.toFixed(1)}</td>`;
    tbody.appendChild(tr);
  });
  applyTableSort(tbl);
  drawPowerChart();
}

const powerTrajectoryForecasts = new Map();
const powerTrajectoryLoads = new Set();

function getPowerTrajectoryKey() {
  return `${getLeagueRecordsKey()}:${state.currentNflSelection?.week || state.currentNflWeek}:${state.workspaceSnapshot || "live"}`;
}

async function ensurePowerTrajectory() {
  const key = getPowerTrajectoryKey();
  const league = state.activeLeague;
  if (powerTrajectoryForecasts.has(key) || powerTrajectoryLoads.has(key)) { renderPowerTrajectory(); return; }
  powerTrajectoryLoads.add(key);
  renderPowerTrajectory();
  try {
    if (!league || league.provider !== "sleeper" || league.isDemo || state.workspaceSnapshot) {
      throw new Error("Connect a live current-season Sleeper league for schedule-based trajectories. Imported snapshots, ESPN and demo forecasts are not supported.");
    }
    const input = await FFOPlayoffs.loadSleeper({ ...league }, fetchJson, { allowFinished: true });
    // A finished regular season has nothing left to forecast, so one pass just replays the real results.
    const report = input.final ? { ...FFOPlayoffs.simulate(input, 1), final: true } : FFOPlayoffs.simulate(input);
    powerTrajectoryForecasts.set(key, { report });
  } catch (error) {
    powerTrajectoryForecasts.set(key, { error: `Trajectory unavailable: ${error.message}` });
  } finally {
    powerTrajectoryLoads.delete(key);
    if (getPowerTrajectoryKey() === key) renderPowerTrajectory();
  }
}

function renderFinalTrajectoryTable(report) {
  return `<div class="table-wrap"><table class="comparison-table" id="powerTrajectoryTbl"><caption>How each team's regular season went, week by week</caption>${renderSortableHeader("powerTrajectoryTbl", [["Team", "asc"], ["Final rank", "asc"], ["Final wins", "desc"], ["Best rank", "asc"], ["Lowest rank", "asc"]])}<tbody>${[...report.teams].sort((a, b) => a.trajectory.at(-1).rank - b.trajectory.at(-1).rank).map(team => {
    const final = team.trajectory.at(-1), ranks = team.trajectory.map(point => point.rank);
    const best = Math.min(...ranks), lowest = Math.max(...ranks);
    return `<tr><th scope="row">${draftEscapeHtml(team.name)}</th><td data-sort-value="${final.rank}">#${final.rank}</td><td data-sort-value="${final.wins}">${final.wins}</td><td data-sort-value="${best}">#${best}</td><td data-sort-value="${lowest}">#${lowest}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}

function renderPowerTrajectory() {
  const status = document.getElementById("powerTrajectoryStatus");
  const results = document.getElementById("powerTrajectoryResults");
  if (!status || !results) return;
  const key = getPowerTrajectoryKey();
  const entry = powerTrajectoryForecasts.get(key);
  status.textContent = powerTrajectoryLoads.has(key) ? "Verifying remaining opponents and completed scores…" : entry?.error ||
    (entry?.report?.final ? `Final regular season · Weeks 1–${entry.report.regularWeeks} · Ranked by record, then points for` :
      entry?.report ? `Actual through Week ${entry.report.completedWeeks} · Forecast through Week ${entry.report.regularWeeks} · Solid = completed, dashed = forecast · ${entry.report.iterations.toLocaleString()} trials` : "Open this view to load a schedule-verified trajectory.");
  results.innerHTML = entry?.report?.final ? renderFinalTrajectoryTable(entry.report) : entry?.report ? `<div class="table-wrap"><table class="comparison-table" id="powerTrajectoryTbl"><caption>All teams · remaining-season forecasts, not official standings</caption>${renderSortableHeader("powerTrajectoryTbl", [["Team", "asc"], ["Current standing", "asc"], ["Expected final standing rank", "asc"], ["Current win equivalents", "desc"], ["Expected final wins", "desc"]])}<tbody>${[...entry.report.teams].sort((a, b) => a.trajectory.at(-1).rank - b.trajectory.at(-1).rank).map(team => {
    const actual = team.trajectory[entry.report.completedWeeks - 1], final = team.trajectory.at(-1);
    return `<tr><th scope="row">${draftEscapeHtml(team.name)}</th><td data-sort-value="${actual.rank}">#${actual.rank}</td><td data-sort-value="${final.rank}">${final.rank.toFixed(1)}</td><td data-sort-value="${actual.wins}">${actual.wins.toFixed(1)}</td><td data-sort-value="${final.wins}">${final.wins.toFixed(1)}</td></tr>`;
  }).join("")}</tbody></table></div>` : "";
  applyTableSort(document.getElementById("powerTrajectoryTbl"));
  drawPowerChart();
}

function drawPowerChart() {
  const canvas = document.getElementById("powerCanvas");
  if (!canvas) return;
  const mode = parseInt(document.getElementById("powerChartMode")?.value || "0", 10);
  // With no trajectory the status line above says why; an empty box would add nothing.
  canvas.style.display = mode !== 2 && powerTrajectoryForecasts.get(getPowerTrajectoryKey())?.error ? "none" : "";
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth || 860, H = canvas.clientHeight || 300;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  if (!state.managers.length) return;

  if (mode === 0 || mode === 1) {
    const report = powerTrajectoryForecasts.get(getPowerTrajectoryKey())?.report;
    ctx.fillStyle = "#F2F4F8"; ctx.font = "700 12px -apple-system, sans-serif";
    ctx.fillText(mode === 0 ? "STANDING RANK · SEASON TRAJECTORY" : "WIN EQUIVALENTS · SEASON TRAJECTORY", 16, 24);
    if (!report) { ctx.font = "12px -apple-system, sans-serif"; ctx.fillText("Loading completed scores…", 16, 52); return; }
    const narrow = W < 600;
    // Final ranks are unique, so every team fits with its name where its line ends.
    const labelEnds = Boolean(report.final) && mode === 0;
    const plot = labelEnds ? { l: 38, t: 48, w: W - (narrow ? 156 : 260), h: H - 86 }
      : { l: 38, t: narrow ? 105 : 44, w: W - (narrow ? 60 : 230), h: H - (narrow ? 139 : 82) };
    const colors = ["#30D158", "#0A84FF", "#64D2FF", "#FFD60A", "#FF9F0A", "#FF453A"];
    const selectedId = String(state.managers[Number(document.getElementById("teamSelect")?.value || 0)]?.rosterId);
    const teams = [...report.teams].sort((a, b) => a.trajectory.at(-1).rank - b.trajectory.at(-1).rank);
    const shown = labelEnds ? [...teams] : teams.slice(0, 6);
    const selected = teams.find(team => team.id === selectedId);
    if (labelEnds && selected) shown.push(...shown.splice(shown.indexOf(selected), 1)); // drawn last, on top
    if (selected && !shown.includes(selected)) shown[shown.length - 1] = selected;
    const x = week => plot.l + (week - 1) / (report.regularWeeks - 1) * plot.w;
    const y = value => mode === 0 ? plot.t + (value - 1) / (teams.length - 1) * plot.h : plot.t + (1 - value / report.regularWeeks) * plot.h;
    ctx.font = "10px -apple-system, sans-serif"; ctx.fillStyle = "#B5C0BA";
    for (let week = 1; week <= report.regularWeeks; week++) {
      if (!narrow || week === 1 || week === report.regularWeeks || week === report.completedWeeks) ctx.fillText(`W${week}`, x(week) - 8, plot.t + plot.h + 20);
    }
    for (const value of mode === 0 ? [1, teams.length] : [0, report.regularWeeks]) ctx.fillText(`${mode === 0 ? "#" : ""}${value}`, 8, y(value) + 4);
    if (!report.final) { ctx.strokeStyle = "#B5C0BA"; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(x(report.completedWeeks), plot.t); ctx.lineTo(x(report.completedWeeks), plot.t + plot.h); ctx.stroke(); }
    shown.forEach((team, index) => {
      const color = !labelEnds ? colors[index] : team.id === selectedId ? "#30D158" : "#7C8A83";
      for (const projected of report.final ? [false] : [false, true]) {
        const points = team.trajectory.filter(point => projected ? point.week >= report.completedWeeks : !point.projected);
        ctx.strokeStyle = color; ctx.lineWidth = team.id === selectedId ? 3 : 2; ctx.setLineDash(projected ? [5, 4] : []);
        ctx.beginPath(); points.forEach((point, index) => { const px = x(point.week), py = y(mode === 0 ? point.rank : point.wins); if (index) ctx.lineTo(px, py); else ctx.moveTo(px, py); }); ctx.stroke();
      }
      ctx.setLineDash([]); ctx.fillStyle = color; ctx.font = "700 10px -apple-system, sans-serif";
      if (labelEnds) {
        if (team.id !== selectedId) ctx.fillStyle = "#B5C0BA";
        const rank = team.trajectory.at(-1).rank;
        const limit = narrow ? 14 : 28;
        ctx.fillText(`#${rank} ${team.name.length > limit ? `${team.name.slice(0, limit - 1).trimEnd()}…` : team.name}`, plot.l + plot.w + 10, y(rank) + 4);
      } else ctx.fillText(team.name.slice(0, narrow ? 19 : 24), narrow ? 16 + index % 2 * W / 2 : plot.l + plot.w + 12, narrow ? 44 + Math.floor(index / 2) * 18 : plot.t + index * 28);
    });
    ctx.setLineDash([]);
  } else {
    ctx.fillStyle = "#F2F4F8"; ctx.font = "700 12px -apple-system, sans-serif";
    ctx.fillText("SKILL VS. LUCK MATRIX — LINEUP EFFICIENCY (%) VS. POINTS AGAINST", 20, 24);
    const plot = { l: 92, t: 38, w: W - 125, h: H - 96 };

    const effs = state.managers.map(m => m.eff), pas = state.managers.map(m => m.pa);
    let minE = Math.min(...effs) - 2, maxE = Math.max(...effs) + 2;
    let minP = Math.min(...pas) - 15, maxP = Math.max(...pas) + 15;
    if (maxE - minE < 2) { minE -= 2; maxE += 2; }
    if (maxP - minP < 10) { minP -= 10; maxP += 10; }
    const avgE = effs.reduce((a, b) => a + b, 0) / effs.length;
    const avgP = pas.reduce((a, b) => a + b, 0) / pas.length;

    ctx.strokeStyle = "#222836"; ctx.lineWidth = 1;
    ctx.fillStyle = "#8E96AA"; ctx.font = "600 10px -apple-system, sans-serif";
    for (let i = 0; i <= 4; i++) {
      const r = i / 4;
      const gx = plot.l + r * plot.w, gy = plot.t + (1 - r) * plot.h;
      ctx.beginPath();
      ctx.moveTo(gx, plot.t); ctx.lineTo(gx, plot.t + plot.h);
      ctx.moveTo(plot.l, gy); ctx.lineTo(plot.l + plot.w, gy);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillText((minE + r * (maxE - minE)).toFixed(1) + "%", gx, plot.t + plot.h + 18);
      ctx.textAlign = "right";
      ctx.fillText((minP + r * (maxP - minP)).toFixed(0), plot.l - 10, gy + 4);
    }

    ctx.strokeStyle = "#4A5568"; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plot.l, plot.t); ctx.lineTo(plot.l, plot.t + plot.h); ctx.lineTo(plot.l + plot.w, plot.t + plot.h);
    ctx.stroke();

    ctx.fillStyle = "#64D2FF"; ctx.font = "700 11px -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("LINEUP EFFICIENCY (% OF MAX PF)", plot.l + plot.w / 2, plot.t + plot.h + 44);
    ctx.save();
    ctx.translate(24, plot.t + plot.h / 2); ctx.rotate(-Math.PI / 2);
    ctx.fillText("POINTS AGAINST (PA)", 0, 0);
    ctx.restore();

    const xAvg = plot.l + ((avgE - minE) / (maxE - minE)) * plot.w;
    const yAvg = plot.t + plot.h - ((avgP - minP) / (maxP - minP)) * plot.h;
    ctx.strokeStyle = "#3B4254"; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(xAvg, plot.t); ctx.lineTo(xAvg, plot.t + plot.h);
    ctx.moveTo(plot.l, yAvg); ctx.lineTo(plot.l + plot.w, yAvg); ctx.stroke(); ctx.setLineDash([]);

    state.managers.forEach(m => {
      const x = plot.l + ((m.eff - minE) / (maxE - minE)) * plot.w;
      const y = plot.t + plot.h - ((m.pa - minP) / (maxP - minP)) * plot.h;
      ctx.fillStyle = (m.eff >= avgE && m.pa >= avgP) ? "#FFD60A" : (m.eff >= avgE ? "#30D158" : (m.pa >= avgP ? "#FF453A" : "#FF9F0A"));
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#090A0F"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = "#F2F4F8"; ctx.font = "700 10px -apple-system, sans-serif";
      const label = m.teamName.split(" (")[0].slice(0, 12);
      const lw = ctx.measureText(label).width;
      if (x + 12 + lw > W - 12) { ctx.textAlign = "right"; ctx.fillText(label, x - 10, y + 4); }
      else { ctx.textAlign = "left"; ctx.fillText(label, x + 10, y + 4); }
    });
    ctx.textAlign = "left";
  }
}

// 7. Tab 3: Trade Center (Builder, Database & Finder)
function renderTradeBuilderSide(isSideA) {
  const selIdx = parseInt(document.getElementById(isSideA ? "tradeTeamA" : "tradeTeamB")?.value || "0", 10);
  const tm = state.managers[selIdx];
  const container = document.getElementById(isSideA ? "tradeListA" : "tradeListB");
  const picksWrap = document.getElementById(isSideA ? "picksWrapA" : "picksWrapB");
  const picksContainer = document.getElementById(isSideA ? "tradePicksA" : "tradePicksB");
  if (!container) return;
  container.innerHTML = "";
  if (picksContainer) picksContainer.innerHTML = "";
  const activeArr = isSideA ? state.tradeSideA : state.tradeSideB;

  const allowPicks = isPickTradingAllowedInLeague();
  if (!allowPicks) {
    for (let i = activeArr.length - 1; i >= 0; i--) {
      if (String(activeArr[i]).startsWith("PICK_")) activeArr.splice(i, 1);
    }
  }
  if (picksWrap) picksWrap.style.display = allowPicks ? "flex" : "none";
  container.style.maxHeight = allowPicks ? "300px" : "430px";

  const pickModeWrap = document.getElementById("finderPickModeWrap");
  if (pickModeWrap) pickModeWrap.style.display = allowPicks ? "flex" : "none";

  const rosterSet = new Set(tm ? tm.players : []);
  activeArr.filter(id => !String(id).startsWith("PICK_")).forEach(id => rosterSet.add(id));
  const sorted = Array.from(rosterSet).map(id => state.players[id]).filter(m => m && !m.isPick).sort((a, b) => b.baseValue - a.baseValue);

  sorted.forEach(p => {
    const isExt = tm && !tm.players.includes(p.id);
    const po = getPlayerPlayoffSosProfile(p);
    const div = document.createElement("div");
    div.className = "p-card" + (activeArr.includes(p.id) ? " selected" : "");
    div.innerHTML = `
      <img class="avatar" src="${avatarUrl(p)}" onerror="this.style.display='none'" />
      <div style="flex:1;"><div style="font-weight:700;font-size:13px;color:#F2F4F8;"><img class="team-logo-sm" src="${teamLogoUrl(p.team)}" onerror="this.style.display='none'"/>${p.name}${isExt ? ' <span class="badge badge-yellow" style="font-size:9px;padding:2px 6px;">NO LONGER OWNED</span>' : ''}</div><div style="font-size:11px;color:#8E96AA;">${p.position} #${p.posRank} - ${p.team} • ${Number.isFinite(p.seasonPpg) ? p.seasonPpg.toFixed(1) : "Unavailable"} PPG • <span class="sos-mini-pill ${po.pillCls}">Playoff SOS: ${po.letter}</span></div></div>
      <div style="text-align:right;"><span class="badge badge-green">Model value ${p.baseValue}</span></div>`;
    div.onclick = () => {
      const idx = activeArr.indexOf(p.id);
      if (idx >= 0) activeArr.splice(idx, 1); else activeArr.push(p.id);
      renderTradeBuilderSide(isSideA);
      updateTradeEvaluation();
    };
    container.appendChild(div);
  });

  if (allowPicks && picksContainer && tm && tm.ownedPicks) {
    tm.ownedPicks.forEach(pk => {
      const pDiv = document.createElement("div");
      pDiv.className = "p-card" + (activeArr.includes(pk.id) ? " selected" : "");
      pDiv.style.padding = "6px 10px";
      pDiv.innerHTML = `
        <span class="pos-pill" style="background:rgba(10,132,255,0.18);color:#64D2FF;">PICK</span>
        <div style="flex:1;"><div style="font-weight:700;font-size:12px;color:#F2F4F8;">${pk.name}</div><div style="font-size:10px;color:#8E96AA;">Original Owner: ${pk.originalOwnerName}</div></div>
        <span class="badge badge-blue">Model value ${pk.baseValue}</span>`;
      pDiv.onclick = () => {
        const idx = activeArr.indexOf(pk.id);
        if (idx >= 0) activeArr.splice(idx, 1); else activeArr.push(pk.id);
        renderTradeBuilderSide(isSideA);
        updateTradeEvaluation();
      };
      picksContainer.appendChild(pDiv);
    });
  }
}

function buildTradeLineupImpact(teamA, teamB, sideA, sideB) {
  const review = getTradeRosterReview(teamA, teamB, sideA, sideB, false);
  if (review.reason) return review;
  const scoringIssue = getScoringDecisionIssue([...(teamA.players || []), ...(teamB.players || [])]);
  if (scoringIssue) return { reason: scoringIssue };
  const all = [...sideA, ...sideB];
  const playersA = sideA.filter(id => !state.players[id].isPick);
  const playersB = sideB.filter(id => !state.players[id].isPick);
  const beforeA = getPlannerRosterIds(teamA), beforeB = getPlannerRosterIds(teamB);
  const afterA = [...new Set(beforeA.filter(id => !playersA.includes(id)).concat(playersB.filter(id => beforeB.includes(id))))];
  const afterB = [...new Set(beforeB.filter(id => !playersB.includes(id)).concat(playersA.filter(id => beforeA.includes(id))))];
  if ([...new Set([...beforeA, ...beforeB, ...afterA, ...afterB])].some(id => !Number.isFinite(state.players[id]?.projectedPoints) || !Number.isFinite(state.players[id]?.seasonPpg))) return { reason: "A player projection or season PPG is missing or invalid. Refresh before modeling impact." };
  // A locked player can still be traded; the deal just takes effect next week, so only this-week impact is skipped.
  if (all.some(id => !state.players[id].isPick && getPlayerGameDayStatus(state.players[id]).locked)) return { currentWeekLocked: true, beforeA, beforeB, afterA, afterB };
  const impact = (team, before, after) => {
    const constraints = getLineupLockConstraints(team);
    const beforeTotal = calcOptimalLineup(before, false, constraints).total;
    const afterTotal = calcOptimalLineup(after, false, constraints).total;
    return { before: beforeTotal, after: afterTotal, delta: afterTotal - beforeTotal };
  };
  return { teamA: impact(teamA, beforeA, afterA), teamB: impact(teamB, beforeB, afterB), beforeA, beforeB, afterA, afterB };
}

function updateTradeEvaluation() {
  const tmA = state.managers[document.getElementById("tradeTeamA")?.value];
  const tmB = state.managers[document.getElementById("tradeTeamB")?.value];
  const nameA = tmA ? tmA.teamName.split(" (")[0] : "Side 1";
  const nameB = tmB ? tmB.teamName.split(" (")[0] : "Side 2";

  const { giveValue: adjA, getValue: adjB } = getTradePackageValues(state.tradeSideA, state.tradeSideB);

  document.getElementById("sideATitle").textContent = `${nameA} sends · Model trade value ${adjA}`;
  document.getElementById("sideBTitle").textContent = `${nameB} sends · Model trade value ${adjB}`;

  const renderPkg = (elId, arr, isSideA) => {
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML = "";
    if (!arr.length) {
      el.innerHTML = `<div style="color:var(--text-muted);font-size:12px;padding:6px;">Click players on the ${isSideA ? 'left' : 'right'} or load a trade from the Database/Finder...</div>`;
      return;
    }
    arr.forEach(id => {
      const p = state.players[id];
      if (!p) return;
      const chip = document.createElement("div");
      chip.className = "pkg-chip"; chip.style.cursor = "pointer";
      chip.innerHTML = p.isPick
        ? `<div style="display:flex;align-items:center;gap:8px;"><span class="pos-pill" style="background:rgba(10,132,255,0.18);color:#64D2FF;width:38px;height:20px;line-height:20px;">PICK</span><b style="font-size:12px;">${p.name}</b><span style="font-size:11px;color:var(--text-muted);">(${p.team})</span></div><span class="badge badge-blue" style="font-size:10px;">Model value ${p.baseValue} ✕</span>`
        : `<div style="display:flex;align-items:center;gap:8px;"><img class="avatar" style="width:28px;height:28px;" src="${avatarUrl(p)}" onerror="this.style.display='none'" /><span class="pos-pill" style="${posBadgeStyle(p.position)}width:38px;height:20px;line-height:20px;">${p.position}</span><b style="font-size:12px;">${p.name}</b><span style="font-size:11px;color:var(--text-muted);">(${p.team})</span></div><span class="badge badge-blue" style="font-size:10px;">Model value ${p.baseValue} ✕</span>`;
      chip.onclick = () => {
        const idx = arr.indexOf(id);
        if (idx >= 0) arr.splice(idx, 1);
        renderTradeBuilderSide(isSideA);
        updateTradeEvaluation();
      };
      el.appendChild(chip);
    });
  };
  renderPkg("pkgListA", state.tradeSideA, true);
  renderPkg("pkgListB", state.tradeSideB, false);

  const fairEl = document.getElementById("tradeFairness");
  const consoleEl = document.getElementById("tradeConsole");
  const review = getTradeRosterReview(tmA, tmB, state.tradeSideA, state.tradeSideB);
  if (review.reason) {
    fairEl.textContent = review.reason;
    fairEl.style.color = "var(--text-muted)";
    consoleEl.textContent = "No valid current-week trade impact to show.";
    return;
  }
  const diff = Math.abs(adjA - adjB), maxV = Math.max(adjA, adjB);
  const ratio = maxV > 0 ? (1 - diff / maxV) * 100 : 0;

  if (ratio >= 90) { fairEl.textContent = `Similar model values (${ratio.toFixed(1)}% match; not acceptance odds)`; fairEl.style.color = "var(--good)"; }
  else if (adjA > adjB) { fairEl.textContent = `Favors ${nameB} (+${diff} net value)`; fairEl.style.color = "var(--bad)"; }
  else { fairEl.textContent = `Favors ${nameA} (+${diff} net value)`; fairEl.style.color = "var(--warn)"; }

  const impact = buildTradeLineupImpact(tmA, tmB, state.tradeSideA, state.tradeSideB);
  const warningsHtml = renderTradeRosterWarnings(review);
  if (impact.reason) {
    consoleEl.innerHTML = `<p class="comparison-note">${draftEscapeHtml(impact.reason)} Model values remain available; no verified lineup impact.</p>${warningsHtml}`;
    return;
  }
  const beforeA = calcOptimalLineup(impact.beforeA, true).total;
  const beforeB = calcOptimalLineup(impact.beforeB, true).total;
  const afterAIds = impact.afterA;
  const afterBIds = impact.afterB;
  const dA = calcOptimalLineup(afterAIds, true).total - beforeA;
  const dB = calcOptimalLineup(afterBIds, true).total - beforeB;
  const poDeltaA = calcPlayoffWindowAvgLineupPpg(afterAIds) - calcPlayoffWindowAvgLineupPpg(impact.beforeA);
  const poDeltaB = calcPlayoffWindowAvgLineupPpg(afterBIds) - calcPlayoffWindowAvgLineupPpg(impact.beforeB);

  const signed = value => `${value >= 0 ? "+" : ""}${value.toFixed(1)}`;
  if (impact.currentWeekLocked) {
    consoleEl.innerHTML = `<div class="trade-impact-grid">${[[nameA, dA, poDeltaA], [nameB, dB, poDeltaB]].map(([name, ros, po]) => `<div><strong>${draftEscapeHtml(name)}</strong><span>Playoffs ${signed(po)} pts/game</span><b style="color:var(--${ros >= 0 ? "good" : "bad"})">${signed(ros)} pts/game rest of season</b></div>`).join("")}</div>
    <p class="comparison-note">A selected player has already kicked off this week; selected-week impact is withheld. Showing rest-of-season and playoff estimates, not a guaranteed processing date. Model asset value: ${adjA} vs ${adjB} (${ratio.toFixed(1)}% match), not acceptance odds. Verify trade deadlines, reserve eligibility and processing time.</p>${warningsHtml}`;
    return;
  }

  consoleEl.innerHTML = `<div class="trade-impact-grid">${[[nameA, impact.teamA], [nameB, impact.teamB]].map(([name, result]) => `<div><strong>${draftEscapeHtml(name)}</strong><span>${result.before.toFixed(1)} → ${result.after.toFixed(1)} projected starter points</span><b style="color:var(--${result.delta >= 0 ? "good" : "bad"})">${result.delta >= 0 ? "+" : ""}${result.delta.toFixed(1)} this week</b></div>`).join("")}</div>
    <p class="comparison-note">${draftEscapeHtml(getProjectionWarning())} ${state.gameDayScheduleAvailable ? "Known kickoff locks respected." : "Kickoff locks unverified."} Assumes immediate availability; verify trade deadlines, reserve eligibility and processing time.</p>${warningsHtml}
    <details><summary>Asset values &amp; longer-term estimates</summary>
    <p>Model asset value: ${adjA} vs ${adjB} (${ratio.toFixed(1)}% match). Not a probability of acceptance.</p>
    <p>ROS starter estimate: ${draftEscapeHtml(nameA)} ${dA >= 0 ? "+" : ""}${dA.toFixed(1)} · ${draftEscapeHtml(nameB)} ${dB >= 0 ? "+" : ""}${dB.toFixed(1)} points/game.</p>
    <p>Playoff starter estimate: ${draftEscapeHtml(nameA)} ${poDeltaA >= 0 ? "+" : ""}${poDeltaA.toFixed(1)} · ${draftEscapeHtml(nameB)} ${poDeltaB >= 0 ? "+" : ""}${poDeltaB.toFixed(1)} points/game. Model/schedule estimates, not future performance guarantees.</p></details>`;
}

function computeLeaguePositionalGrades(myIdx) {
  const gridEl = document.getElementById("posGradesGrid");
  const summaryEl = document.getElementById("rosterNeedsSummary");
  if (!state.managers.length || myIdx < 0 || myIdx >= state.managers.length) {
    if (gridEl) gridEl.innerHTML = "";
    return { weakestPos: "RB", surplusPos: "WR" };
  }

  const totalTeams = state.managers.length;
  const slots = state.activeLeague?.rosterPositions || [];
  const slotCounts = slots.length ? Object.fromEntries(["QB", "RB", "WR", "TE"].map(pos =>
    [pos, slots.filter(slot => slot === pos).length])) : { QB: 1, RB: 2, WR: 2, TE: 1 };
  if (slots.some(s => ["SUPER_FLEX","Q/W/R/T"].includes(s))) slotCounts.QB += slots.filter(s => ["SUPER_FLEX","Q/W/R/T"].includes(s)).length;

  const corePositions = ["QB", "RB", "WR", "TE"].filter(pos => !slots.length || slots.some(slot => isPosEligible(pos, slot)));
  if (!corePositions.length) {
    gridEl?.replaceChildren();
    if (summaryEl) summaryEl.textContent = "This league has no QB/RB/WR/TE starter slots. Use target comparisons for other positions.";
    return { weakestPos: "ALL", surplusPos: "ALL" };
  }
  const unitKeys = [...corePositions, "DEPTH"];
  const scoresByUnit = { QB: [], RB: [], WR: [], TE: [], DEPTH: [] };

  state.managers.forEach((mgr, mIdx) => {
    const byPos = { QB: [], RB: [], WR: [], TE: [] };
    getPlannerRosterIds(mgr).forEach(pid => {
      const p = state.players[pid];
      if (p && !p.isPick && byPos[p.position]) byPos[p.position].push(p);
    });
    Object.keys(byPos).forEach(k => byPos[k].sort((a, b) => (b.baseValue + b.seasonPpg * 140) - (a.baseValue + a.seasonPpg * 140)));

    corePositions.forEach(pos => {
      const req = slotCounts[pos];
      const starters = byPos[pos].slice(0, req);
      const backups = byPos[pos].slice(req, req + 2);
      const stScore = starters.reduce((s, p) => s + p.baseValue + p.seasonPpg * 180, 0);
      const bkScore = backups.reduce((s, p) => s + p.baseValue * 0.35 + p.seasonPpg * 55, 0);
      scoresByUnit[pos].push({ mIdx, score: stScore + bkScore, topPlayers: byPos[pos].slice(0, 3) });
    });

    const flexPool = [...byPos.RB.slice(slotCounts.RB), ...byPos.WR.slice(slotCounts.WR), ...byPos.TE.slice(slotCounts.TE)]
      .sort((a, b) => b.baseValue - a.baseValue).slice(0, 4);
    const depthScore = flexPool.reduce((s, p) => s + p.baseValue + p.seasonPpg * 120, 0);
    scoresByUnit.DEPTH.push({ mIdx, score: depthScore, topPlayers: flexPool.slice(0, 3) });
  });

  const myGrades = {};
  unitKeys.forEach(u => {
    const sorted = [...scoresByUnit[u]].sort((a, b) => b.score - a.score);
    const mine = sorted.find(x => x.mIdx === myIdx);
    const rk = sorted.filter(x => x.score > mine.score).length + 1;
    const pct = totalTeams > 1 ? (totalTeams - rk) / (totalTeams - 1) : 0.5;
    let letter = "B", badgeCls = "badge-blue";
    if (pct >= 0.84) { letter = "A+"; badgeCls = "badge-green"; }
    else if (pct >= 0.68) { letter = "A"; badgeCls = "badge-green"; }
    else if (pct >= 0.52) { letter = "B+"; badgeCls = "badge-blue"; }
    else if (pct >= 0.38) { letter = "B"; badgeCls = "badge-blue"; }
    else if (pct >= 0.24) { letter = "C"; badgeCls = "badge-yellow"; }
    else if (pct >= 0.10) { letter = "D"; badgeCls = "badge-red"; }
    else { letter = "F"; badgeCls = "badge-red"; }
    myGrades[u] = { unit: u, rank: rk, totalTeams, letter, badgeCls, topPlayers: mine.topPlayers };
  });

  const coreUnits = corePositions.map(k => myGrades[k]).sort((a, b) => b.rank - a.rank);
  const weakest = coreUnits[0], secondWeakest = coreUnits[1] || weakest;
  const strongest = [...coreUnits].sort((a, b) => a.rank - b.rank)[0];
  state.weakestPosByTeam[myIdx] = weakest.unit;

  const targetFilterVal = document.getElementById("finderPos")?.value || "AUTO";
  const activeTarget = targetFilterVal === "AUTO" ? weakest.unit : targetFilterVal;

  if (gridEl) {
    gridEl.innerHTML = "";
    unitKeys.forEach(u => {
      const g = myGrades[u];
      const isWeakest = u === weakest.unit;
      const isSurplus = u === strongest.unit && g.rank <= Math.ceil(totalTeams * 0.35);
      const card = document.createElement("div");
      card.className = "grade-card" + (isWeakest ? " priority-need" : (isSurplus ? " surplus-unit" : ""));
      const roleTag = isWeakest
        ? `<span style="color:var(--bad);font-size:10px;font-weight:800;">#1 PRIORITY NEED</span>`
        : (isSurplus ? `<span style="color:var(--good);font-size:10px;font-weight:800;">SURPLUS CHIP</span>` : `<span style="color:var(--text-muted);font-size:10px;font-weight:700;">${activeTarget === u ? 'TARGETING' : 'CLICK TO TARGET'}</span>`);
      const namesStr = g.topPlayers.length ? g.topPlayers.map(p => playerSurname(p.name)).join(", ") : "Empty";
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:11px;font-weight:800;">${u === "DEPTH" ? "BENCH / FLEX" : u + " UNIT"}</span>
          <span class="grade-pill ${g.badgeCls}">${g.letter}</span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:2px;">
          <span style="font-size:12px;font-weight:800;">Rank #${g.rank} <span style="color:var(--text-muted);font-weight:600;">of ${totalTeams}</span></span>
          ${roleTag}
        </div>
        <div style="font-size:11px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">
          Core: <b style="color:var(--text-main);">${namesStr}</b>
        </div>`;
      if (u !== "DEPTH") {
        card.onclick = () => { document.getElementById("finderPos").value = u; renderTradeFinder(); };
      }
      gridEl.appendChild(card);
    });
  }

  const myTeamName = state.managers[myIdx].teamName.split(" (")[0];
  const surplusNames = strongest.topPlayers.map(p => p.name).join(", ");
  const weakNames = weakest.topPlayers.length ? weakest.topPlayers.map(p => p.name).join(", ") : "replacement-level starters";

  if (summaryEl) {
    summaryEl.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between;">
        <div style="flex:1;min-width:280px;">
          <b style="color:var(--bad);">Relative Upgrade Priority — ${weakest.unit} (Grade ${weakest.letter}, Rank #${weakest.rank}/${totalTeams}):</b>
          ${myTeamName}'s ${weakest.unit} group (${weakNames}) is a starting point for comparisons${secondWeakest !== weakest ? `, followed by ${secondWeakest.unit} (Rank #${secondWeakest.rank}/${totalTeams})` : ""}. A relative grade does not prove a starter gap or an available upgrade.<br>
          <b style="color:var(--good);">Potential Trade Leverage — ${strongest.unit} (Grade ${strongest.letter}, Rank #${strongest.rank}/${totalTeams}):</b>
          Compare offers involving ${strongest.unit} assets (${surplusNames || "no active players"}). Protect starter coverage and review both teams' gains; stronger unit rank does not mean every player is expendable.
        </div>
        <button id="autoTargetNeedBtn" class="btn-builder-action" style="padding:8px 14px;">Target ${weakest.unit} Upgrades (${weakest.letter})</button>
      </div>`;
    const btn = document.getElementById("autoTargetNeedBtn");
    if (btn) btn.onclick = () => { document.getElementById("finderPos").value = weakest.unit; renderTradeFinder(); };
  }
  return { weakestPos: weakest.unit, secondWeakestPos: secondWeakest.unit, surplusPos: strongest.unit, myGrades };
}

function classifyManagerArchetype(mgr) {
  if (!mgr || !state.managers.length) {
    return { code: "BUBBLE", label: "PLAYOFF BUBBLE", roleTag: "WIN-NOW SWAPS", badgeCls: "badge-yellow" };
  }
  const pSpots = getResolvedPlayoffTeamCount();
  const topContenderCut = Math.max(2, Math.ceil(pSpots * 0.67));

  if (mgr.currentRank <= topContenderCut || mgr.playoffPct >= 68) {
    return { code: "CONTENDER", label: "TITLE CONTENDER", roleTag: "BUYING VETERANS", badgeCls: "badge-green" };
  }
  if (mgr.currentRank > pSpots + 1 || mgr.playoffPct <= 38) {
    return { code: "REBUILDER", label: isPickTradingAllowedInLeague() ? "REBUILDER • SELLER" : "OUTSIDE PLAYOFF PICTURE", roleTag: isPickTradingAllowedInLeague() ? "PICKS / YOUTH MAY FIT" : "DEPTH MAY FIT", badgeCls: "badge-red" };
  }
  return { code: "BUBBLE", label: "PLAYOFF BUBBLE", roleTag: "URGENT WIN-NOW", badgeCls: "badge-yellow" };
}

// Modeling trades for every roster can take many seconds, so it only runs while that view is open.
function isTradeDatabaseOpen() {
  return Boolean(document.getElementById("tab-trade")?.classList.contains("active")) && document.getElementById("tmode-1")?.style.display !== "none";
}

function isTradeFinderOpen() {
  return Boolean(document.getElementById("tab-trade")?.classList.contains("active")) && document.getElementById("tmode-2")?.style.display !== "none";
}

// The finder models hundreds of packages. Keep it out of league loads and draw a waiting message first.
let tradeFinderRenderRequest = 0;
function scheduleTradeFinderRender() {
  const request = ++tradeFinderRenderRequest;
  if (!isTradeFinderOpen()) return;
  const table = document.getElementById("finderTable");
  table.setAttribute("aria-busy", "true");
  table.innerHTML = '<tbody><tr><td class="draft-empty"><span class="load-spinner is-small" aria-hidden="true"></span> Looking for trades that help both teams...</td></tr></tbody>';
  document.getElementById("finderCountLbl").textContent = "Searching...";
  paintProgress().then(() => {
    if (request !== tradeFinderRenderRequest) return;
    try {
      renderTradeFinder();
    } catch (error) {
      console.error("Trade Finder failed:", error);
      document.getElementById("finderCountLbl").textContent = "0 proposals";
      table.innerHTML = `<tbody><tr><td class="draft-empty">Could not work out trades: ${draftEscapeHtml(error.message)}. Reopen this view to retry.</td></tr></tbody>`;
    } finally { table.setAttribute("aria-busy", "false"); }
  });
}

async function buildTradeDatabase() {
  const request = ++tradeHistoryRequest;
  const league = state.activeLeague;
  const key = `${league?.provider}:${league?.leagueId}:${state.week}`;
  state.dbTrades = [];
  tradeHistoryStatus = { key, loading: league?.provider === "sleeper", errors: [],
    coverage: league?.provider === "sleeper" ? `Two-team completed player exchanges from the last 8 weeks through Week ${state.week}. Picks and multi-team trades are excluded; player legs of mixed trades are labeled.`
      : "Completed trade history is not available from this provider/import. Generated roster ideas are still available." };
  if (isTradeDatabaseOpen()) scheduleTradeDatabaseRender();
  if (state.activeLeague?.provider !== "espn") state.managerTendencies = [];
  const fmtTag = state.activeLeague
    ? `${state.activeLeague.leagueType === 2 ? "Dynasty" : (state.activeLeague.leagueType === 1 ? "Keeper" : "Redraft")} • ${state.activeLeague.totalTeams}T`
    : "12-Team PPR";

  if (state.activeLeague?.leagueId && state.activeLeague.provider === "sleeper") {
    try {
      const lastWeek = Math.min(state.week, 18);
      const firstWeek = Math.max(1, lastWeek - 7);
      const reqs = [];
      for (let w = firstWeek; w <= lastWeek; w++) {
        reqs.push(fetchJson(`https://api.sleeper.app/v1/league/${league.leagueId}/transactions/${w}`));
      }
      const responses = await Promise.allSettled(reqs);
      if (request !== tradeHistoryRequest || state.activeLeague !== league) return;
      const weeklyTx = responses.map((response, index) => {
        if (response.status === "fulfilled" && Array.isArray(response.value)) return response.value;
        const message = response.status === "rejected" ? response.reason.message : "Invalid transaction response.";
        tradeHistoryStatus.errors.push(`Week ${firstWeek + index}: ${message}`);
        console.warn("Trade history unavailable:", message);
        return [];
      });
      const tendencies = new Map();
      const getTendency = rosterId => {
        if (!tendencies.has(rosterId)) tendencies.set(rosterId, { rosterId, acquisitions: 0, trades: 0, positions: {}, draftPicks: 0, draftPositions: {} });
        return tendencies.get(rosterId);
      };
      weeklyTx.forEach((txArr, wIdx) => {
        (txArr || []).forEach(tx => {
          if (tx.status !== "complete") return;
          const tradeRecipients = new Set();
          Object.entries(tx.adds || {}).forEach(([playerId, rosterId]) => {
            const player = state.players[playerId];
            if (!player) return;
            const profile = getTendency(rosterId);
            profile.acquisitions++;
            profile.positions[player.position] = (profile.positions[player.position] || 0) + 1;
            if (tx.type === "trade") tradeRecipients.add(rosterId);
          });
          tradeRecipients.forEach(rosterId => { getTendency(rosterId).trades++; });
          if (tx.type !== "trade" || !tx.roster_ids || tx.roster_ids.length !== 2) return;
          const rA = tx.roster_ids[0], rB = tx.roster_ids[1];
          const aIds = [], bIds = [];
          for (const [pid, destRoster] of Object.entries(tx.adds || {})) {
            if (!state.players[pid]) continue;
            if (String(destRoster) === String(rB)) aIds.push(pid);
            else if (String(destRoster) === String(rA)) bIds.push(pid);
          }
          if (aIds.length && bIds.length) {
            const { giveValue: aVal, getValue: bVal } = getTradePackageValues(aIds, bIds);
            state.dbTrades.push({ aIds, bIds, aVal, bVal, rosterA: rA, rosterB: rB, src: "LEAGUE", label: `Week ${firstWeek + wIdx} Completed Trade`, format: `${fmtTag}${tx.draft_picks?.length ? " • Player legs only; picks omitted" : ""}` });
          }
        });
      });
      try {
        const drafts = await fetchJson(`https://api.sleeper.app/v1/league/${league.leagueId}/drafts`);
        if (request !== tradeHistoryRequest || state.activeLeague !== league) return;
        const selectedDraft = (drafts || []).find(draft => String(draft.season) === String(state.activeLeague.season)) || drafts?.[0];
        if (selectedDraft?.draft_id) {
          const picks = await fetchJson(`https://api.sleeper.app/v1/draft/${selectedDraft.draft_id}/picks`);
          if (request !== tradeHistoryRequest || state.activeLeague !== league) return;
          (picks || []).forEach(pick => {
            const player = state.players[pick.player_id];
            if (!player) return;
            const profile = getTendency(pick.roster_id);
            profile.draftPicks++;
            profile.draftPositions[player.position] = (profile.draftPositions[player.position] || 0) + 1;
          });
        }
      } catch (error) {
        if (request !== tradeHistoryRequest || state.activeLeague !== league) return;
        console.warn("Manager draft tendencies unavailable:", error);
      }
      state.managerTendencies = [...tendencies.values()];
    } catch (error) {
      if (request !== tradeHistoryRequest || state.activeLeague !== league) return;
      tradeHistoryStatus.errors.push(`Could not read completed trades: ${error.message}`);
      console.warn("Trade history unavailable:", error);
    }
  }
  if (request !== tradeHistoryRequest || state.activeLeague !== league) return;
  tradeHistoryStatus.loading = false;
  if (isTradeDatabaseOpen()) scheduleTradeDatabaseRender();
  scheduleTradeFinderRender();
}

function getGeneratedTradeIdeas(myIndex, goal) {
  const steps = generateTradeIdeas(myIndex, goal);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

// Pauses before each target player so the page can stay responsive while ideas are modeled.
function* generateTradeIdeas(myIndex, goal) {
  const key = JSON.stringify([myIndex, goal, state.week, state.activeLeague, state.managers.map(manager =>
    [manager.rosterId, manager.players, manager.reserve, manager.taxi]), state.managers.flatMap(manager =>
    (manager.players || []).map(id => [id, state.players[id]?.baseValue, state.players[id]?.seasonPpg,
      state.players[id]?.projectedPoints, state.players[id]?.projectionScoringIssue])), state.gameDayByTeam]);
  if (tradeIdeasCache.key === key) return tradeIdeasCache.offers;
  const offers = [];
  const seen = new Set();
  const targets = state.managers.flatMap((partner, partnerIndex) => partnerIndex === myIndex ? [] :
    (partner.players || []).map(targetId => ({ partner, partnerIndex, targetId })));
  for (const [index, { partner, partnerIndex, targetId }] of targets.entries()) {
      yield { partner, done: index, total: targets.length };
      const result = buildTargetTradeOffers(myIndex, targetId, "all", goal, true);
      (result.offers || []).forEach(offer => {
        const identity = `${partnerIndex}:${offer.giveIds.slice().sort().join(",")}|${offer.getIds.slice().sort().join(",")}`;
        if (seen.has(identity)) return;
        seen.add(identity);
        offers.push({ ...offer, aIds: offer.giveIds, bIds: offer.getIds, aVal: offer.value, bVal: offer.getValue,
          src: "MARKET", label: `Idea with ${partner.teamName}`, format: "Generated model comparison", involvesMyRoster: true });
      });
  }
  offers.sort((a, b) => b.rankScore - a.rankScore);
  tradeIdeasCache = { key, offers };
  return offers;
}

function scheduleTradeDatabaseRender() {
  const request = ++tradeDatabaseRenderRequest;
  const table = document.getElementById("dbTable");
  table.setAttribute("aria-busy", "true");
  document.getElementById("dbStatus").textContent = "Generating roster ideas and reviewing both teams' lineup tradeoffs...";
  setTimeout(async () => {
    if (request !== tradeDatabaseRenderRequest) return;
    try {
      const myIndex = parseInt(document.getElementById("tradeTeamA")?.value || "0", 10);
      if (state.managers[myIndex] && document.getElementById("dbSrcFilter").value !== "LEAGUE") {
        const steps = generateTradeIdeas(myIndex, document.getElementById("dbGoal").value);
        let pausedAt = performance.now();
        for (let step = steps.next(); !step.done; step = steps.next()) {
          if (performance.now() - pausedAt < 40) continue;
          const { partner, done, total } = step.value;
          document.getElementById("dbStatus").textContent = `Checking trades with ${partner.teamName}... ${Math.round(done / total * 100)}% done`;
          await new Promise(resolve => setTimeout(resolve, 0));
          if (request !== tradeDatabaseRenderRequest || !isTradeDatabaseOpen()) return;
          pausedAt = performance.now();
        }
      }
      renderTradeDatabase();
    } catch (error) {
      console.error("Trade Database generation failed:", error);
      document.getElementById("dbStatus").textContent = `Could not generate trade ideas: ${error.message}. Retry Refresh or refresh league data.`;
      table.replaceChildren();
    } finally {
      if (request === tradeDatabaseRenderRequest) table.setAttribute("aria-busy", "false");
    }
  }, 0);
}

function renderTradeDatabase() {
  ensureDynamicTradeControls();
  syncTradeRosterControls();
  const q = (document.getElementById("dbSearch")?.value || "").trim().toLowerCase();
  const pos = document.getElementById("dbPosFilter")?.value || "ALL";
  const src = document.getElementById("dbSrcFilter")?.value || "MARKET";
  const rosterScope = document.getElementById("dbRosterScope")?.value || "MY_ROSTER";

  const selTeamIdx = parseInt(document.getElementById("tradeTeamA")?.value || "0", 10);
  const myMgr = state.managers[selTeamIdx];
  const myRosterSet = new Set(myMgr ? myMgr.players : []);
  const myTeamShort = myMgr ? myMgr.teamName.split(" (")[0] : "Selected Roster";
  const history = src === "LEAGUE";
  document.getElementById("dbGoal").disabled = history;
  document.getElementById("dbRosterScope").disabled = !history;
  const historyKey = `${state.activeLeague?.provider}:${state.activeLeague?.leagueId}:${state.week}`;
  const status = tradeHistoryStatus.key === historyKey ? tradeHistoryStatus : { loading: false, errors: [],
    coverage: state.activeLeague?.provider === "sleeper" ? "History has not been loaded. Use Refresh ideas & history."
      : "Completed trade history is unavailable for this provider/import." };
  document.getElementById("dbStatus").textContent = !myMgr ? "Connect a league to generate roster-based trade ideas."
    : history ? `${status.loading ? "Loading completed trades… " : ""}${status.coverage} ${status.errors.join(" ")}`
    : `Ideas for ${myMgr.teamName}. Ranked by ${document.getElementById("dbGoal").value === "mine" ? "your estimated lineup gain (partner losses are disclosed)" : "both teams' estimated lineup gains and value balance (neither lineup meaningfully loses)"}. Missing scoring produces value-only comparisons. Not completed trades or acceptance predictions.`;

  const arrow = k => (dbSortKey === k ? (dbSortDir === -1 ? " ▼" : " ▲") : "");
  const tbl = document.getElementById("dbTable");
  if (!tbl) return;
  tbl.innerHTML = `
    <thead>
      <tr>
        <th style="width:165px;cursor:pointer;" data-dbsort="src">Source / Partner${arrow("src")}</th>
        <th style="text-align:left;cursor:pointer;color:var(--accent);" data-dbsort="aVal">${!history || rosterScope === "MY_ROSTER" ? `${draftEscapeHtml(myTeamShort)} sends` : "Team A sent"} (Model value)${arrow("aVal")}</th>
        <th style="width:145px;cursor:pointer;color:var(--good);" data-dbsort="matchPct">Value Balance${arrow("matchPct")}</th>
        <th style="text-align:left;cursor:pointer;color:var(--warn);" data-dbsort="bVal">${history ? "Other team sent" : "You receive"} (Model value)${arrow("bVal")}</th>
        <th style="width:135px;">Modify Trade</th>
      </tr>
    </thead>
    <tbody></tbody>`;

  tbl.querySelectorAll("th[data-dbsort]").forEach(th => {
    th.onclick = () => {
      const k = th.dataset.dbsort;
      if (dbSortKey === k) dbSortDir *= -1;
      else { dbSortKey = k; dbSortDir = -1; }
      renderTradeDatabase();
    };
  });

  const tbody = tbl.querySelector("tbody");
  const filtered = [];

  const trades = history ? (tradeHistoryStatus.key === historyKey ? state.dbTrades : [])
    : myMgr ? getGeneratedTradeIdeas(selTeamIdx, document.getElementById("dbGoal").value) : [];
  trades.forEach(t => {
    if (src !== "ALL" && t.src !== src) return;
    let aIds = [...t.aIds], bIds = [...t.bIds], aVal = t.aVal, bVal = t.bVal;

    const aHasMine = t.rosterA != null ? String(t.rosterA) === String(myMgr?.rosterId) : aIds.some(id => myRosterSet.has(id));
    const bHasMine = t.rosterB != null ? String(t.rosterB) === String(myMgr?.rosterId) : bIds.some(id => myRosterSet.has(id));
    const involvesMine = aHasMine || bHasMine;

    if (rosterScope === "MY_ROSTER" && myRosterSet.size > 0 && !involvesMine) return;

    if (bHasMine && !aHasMine) {
      const tmpIds = aIds; aIds = bIds; bIds = tmpIds;
      const tmpVal = aVal; aVal = bVal; bVal = tmpVal;
    }

    const pA = aIds.map(id => state.players[id]).filter(Boolean);
    const pB = bIds.map(id => state.players[id]).filter(Boolean);
    const all = [...pA, ...pB];
    if (!all.length) return;
    const managers = state.managers.filter(manager => [t.rosterA, t.rosterB].some(id => id != null && String(id) === String(manager.rosterId))).map(manager => manager.teamName).join(" / ");
    if (q && !all.some(p => p.name.toLowerCase().includes(q) || p.team.toLowerCase().includes(q)) &&
      !`${t.label} ${managers}`.toLowerCase().includes(q)) return;
    if (pos !== "ALL" && !all.some(p => p.position === pos)) return;

    const diff = Math.abs(aVal - bVal);
    const matchPct = Math.max(aVal, bVal) > 0 ? (1 - diff / Math.max(aVal, bVal)) * 100 : 100;
    filtered.push({ ...t, aIds, bIds, aVal, bVal, matchPct, involvesMine, managerLabel: managers });
  });

  filtered.sort((a, b) => {
    const dir = dbSortDir === 1 ? -1 : 1;
    if (dbSortKey === "aVal") return (b.aVal - a.aVal) * dir;
    if (dbSortKey === "bVal") return (b.bVal - a.bVal) * dir;
    if (dbSortKey === "src") return a.src.localeCompare(b.src) * dir;
    if (dbSortKey === "rankScore") return (b.rankScore - a.rankScore) * dir;
    return (b.matchPct - a.matchPct) * dir;
  });

  const shownList = filtered.slice(0, 35);
  shownList.forEach(t => {
    const srcBadge = t.src === "LEAGUE"
      ? `<span class="badge badge-green">LEAGUE TRADE</span>`
      : `<span class="badge badge-blue">GENERATED IDEA</span>`;

    const tr = document.createElement("tr");
    tr.className = "table-row-hover";
    tr.innerHTML = `
      <td><div style="display:flex;flex-direction:column;gap:5px;align-items:center;">${srcBadge}<div style="font-size:11px;font-weight:700;">${draftEscapeHtml(t.label)}</div>${history ? `<div style="font-size:11px;">${draftEscapeHtml(t.managerLabel)}</div>` : ""}<div style="font-size:10px;color:var(--text-muted);">${draftEscapeHtml(t.format)}</div></div></td>
      <td>${renderTradeAssetStackHTML(t.aIds)}</td>
      <td><div style="display:flex;flex-direction:column;gap:5px;align-items:center;"><span class="badge ${t.matchPct >= 92 ? 'badge-green' : 'badge-yellow'}">${t.matchPct.toFixed(0)}% Model-value match</span><div style="font-size:11px;font-weight:700;color:var(--text-muted);">${t.aVal} vs ${t.bVal}</div></div>${history ? '<p class="comparison-note">Values are today’s estimates, not values when traded.</p>' : renderTradeOfferImpact(t)}</td>
      <td>${renderTradeAssetStackHTML(t.bIds)}</td>
      <td>${history ? '<span class="comparison-note">Completed trade · history only</span>' : '<button class="btn-builder-action">Review in Builder</button>'}</td>`;
    if (!history) tr.querySelector("button").onclick = () => {
      if (!isTradeOfferOwned(t) || getTradePackageValues(t.aIds, t.bIds).match < 85 ||
        Number(document.getElementById("tradeTeamA").value) !== t.myIndex) {
        document.getElementById("dbStatus").textContent = "Rosters changed. Refresh ideas before reviewing."; return;
      }
      openTradeInBuilder(t.aIds, t.bIds, t.myIndex, t.partnerIndex);
    };
    tbody.appendChild(tr);
  });

  if (!shownList.length) {
    const message = !myMgr ? "Connect a league to see trade ideas." : q || pos !== "ALL"
      ? "No results match these filters. Clear the search or choose All Positions."
      : history ? status.loading ? "Loading completed trades…" : status.errors.length ? "History is incomplete or unavailable. See the error above and retry Refresh."
        : "No completed player trades reported for this view. Try All league teams or switch to Generated Trade Ideas."
      : "No packages meet this goal and the 85% model-value match. Try Improve my lineup, another team, or a target comparison in Trade Finder. We do not invent an upgrade when the model finds none.";
    tbody.innerHTML = `<tr><td colspan="5" class="draft-empty">${draftEscapeHtml(message)}</td></tr>`;
  }
  const cntEl = document.getElementById("dbCountLbl");
  if (cntEl) cntEl.textContent = `${shownList.length} of ${filtered.length} ${history ? "completed trades" : "ideas"}`;
}

function renderTradeFinder() {
  ensureDynamicTradeControls();
  renderTradeTargets({ preserveResults: true });
  const myIdx = parseInt(document.getElementById("tradeTeamA")?.value || "0", 10) || 0;
  const myTm = state.managers[myIdx];
  const arrow = k => (finderSortKey === k ? (finderSortDir === -1 ? " ▼" : " ▲") : "");
  const tbl = document.getElementById("finderTable");
  if (!tbl) return;
  tbl.innerHTML = `<thead><tr><th style="text-align:left;width:245px;cursor:pointer;" data-fsort="partnerRank">Trade Partner & Archetype Fit${arrow("partnerRank")}</th><th style="text-align:left;cursor:pointer;color:var(--bad);" data-fsort="giveVal">You Send (Val)${arrow("giveVal")}</th><th style="text-align:left;cursor:pointer;color:var(--good);" data-fsort="getVal">You Receive (Val)${arrow("getVal")}</th><th style="width:140px;cursor:pointer;" data-fsort="match">Package Match${arrow("match")}</th><th style="width:190px;cursor:pointer;color:var(--accent);" data-fsort="dMy">ROS & Playoff PPG Impact${arrow("dMy")}</th><th style="width:135px;">Modify Trade</th></tr></thead><tbody></tbody>`;

  tbl.querySelectorAll("th[data-fsort]").forEach(th => {
    th.onclick = () => {
      const k = th.dataset.fsort;
      if (finderSortKey === k) finderSortDir *= -1;
      else { finderSortKey = k; finderSortDir = -1; }
      renderTradeFinder();
    };
  });

  const tbody = tbl.querySelector("tbody");
  const activePlayers = state.managers.flatMap(getPlannerRosterIds);
  const scoringIssue = getScoringDecisionIssue() || (activePlayers.some(id =>
    !Number.isFinite(state.players[id]?.projectedPoints) || !Number.isFinite(state.players[id]?.seasonPpg))
    ? "Player projections or season PPG are missing or invalid. Needs-based upgrades are paused; target and Database value comparisons remain available." : "");
  if (scoringIssue) {
    document.getElementById("finderCountLbl").textContent = "0 proposals";
    document.getElementById("posGradesGrid").replaceChildren();
    document.getElementById("myArchetypeBadge").textContent = "ANALYSIS PAUSED";
    document.getElementById("myArchetypeBadge").className = "badge badge-yellow";
    document.getElementById("rosterNeedsSummary").textContent = scoringIssue;
    tbody.innerHTML = `<tr><td colspan="6" class="draft-empty">${draftEscapeHtml(scoringIssue)}</td></tr>`;
    return;
  }
  if (!myTm || state.managers.length < 2) {
    if (document.getElementById("posGradesGrid")) document.getElementById("posGradesGrid").innerHTML = "";
    document.getElementById("myArchetypeBadge").textContent = "CONNECT A LEAGUE";
    document.getElementById("rosterNeedsSummary").textContent = "Connect a league with at least two teams to analyze roster needs.";
    tbody.innerHTML = `<tr><td colspan="6" style="padding:24px;color:var(--text-muted);">Connect a league above to analyze positional grades, Contender vs. Rebuilder tags, and archetype-matched trades.</td></tr>`;
    document.getElementById("finderCountLbl").textContent = "0 proposals";
    return;
  }

  const diag = computeLeaguePositionalGrades(myIdx);
  // The grades stay useful after the deadline. The ideas do not, and they are the slow part.
  const tradesClosed = getTradeWindow().closed;
  const myArch = classifyManagerArchetype(myTm);
  const myArchBadgeEl = document.getElementById("myArchetypeBadge");
  if (myArchBadgeEl) {
    myArchBadgeEl.textContent = `${myArch.label} (${[`RANK #${myTm.currentRank}`, playoffSummary(myTm).toUpperCase()].filter(Boolean).join(" • ")})`;
    myArchBadgeEl.className = `badge ${myArch.badgeCls}`;
  }

  if (tradesClosed) { tbody.replaceChildren(); document.getElementById("finderCountLbl").textContent = "0 proposals"; return; }

  const rawPosSel = document.getElementById("finderPos")?.value || "AUTO";
  const targetPos = rawPosSel === "AUTO" ? diag.weakestPos : rawPosSel;
  const partnerTypeFilter = document.getElementById("finderPartnerType")?.value || "ALL";
  const pkgTypeFilter = document.getElementById("finderPkgType")?.value || "ALL";
  const pickMode = document.getElementById("finderPickMode")?.value || "AUTO";
  const sosBoostMode = document.getElementById("finderSosBoost")?.value || "BOOST";
  const strat = parseInt(document.getElementById("finderStrat")?.value || "0", 10);

  const leagueSupportsPicks = isPickTradingAllowedInLeague();
  const allowPicks = leagueSupportsPicks && (pickMode !== "OFF");

  const myActive = getPlannerRosterIds(myTm);
  const myBase = calcOptimalLineup(myActive, true).total;
  const myPlayoffBase = calcPlayoffWindowAvgLineupPpg(myActive);
  const myPl = myTm.players.map(id => state.players[id])
    .filter(p => p && !p.isPick && p.isCurrentNfl && ["QB","RB","WR","TE"].includes(p.position) && p.baseValue >= 900)
    .sort((a, b) => b.baseValue - a.baseValue);
  const myPicks = allowPicks ? (myTm.ownedPicks || []).slice().sort((a, b) => b.baseValue - a.baseValue) : [];

  const props = [];
  const seenKeys = new Set();

  function findBestBalancingPick(picksPool, neededValue) {
    if (!picksPool || !picksPool.length || neededValue < 250) return null;
    let bestPick = null, minDiff = Infinity;
    for (const pk of picksPool) {
      const diff = Math.abs(pk.baseValue - neededValue);
      if (diff < minDiff) { minDiff = diff; bestPick = pk; }
    }
    return bestPick;
  }

  function evaluateAndPushCandidate(part, tIdx, partArch, partBase, giveIds, getIds, dealType, badgeCls, customNote) {
    if (partnerTypeFilter !== "ALL" && partArch.code !== partnerTypeFilter) return;
    const hasPickInDeal = giveIds.some(id => String(id).startsWith("PICK_")) || getIds.some(id => String(id).startsWith("PICK_"));
    if (!allowPicks && hasPickInDeal) return;
    if (pkgTypeFilter === "PICK_PKG" && !hasPickInDeal) return;

    const key = [...giveIds].sort().join(",") + "|" + [...getIds].sort().join(",");
    if (seenKeys.has(key)) return;

    const getObjs = getIds.map(id => state.players[id]).filter(Boolean);
    const giveObjs = giveIds.map(id => state.players[id]).filter(Boolean);
    const getPlayersOnly = getObjs.filter(p => !p.isPick);
    const givePlayersOnly = giveObjs.filter(p => !p.isPick);
    if (!getPlayersOnly.length || !givePlayersOnly.length) return;

    if (targetPos !== "ALL") {
      const bestInAtTarget = Math.max(0, ...getPlayersOnly.filter(p => p.position === targetPos).map(p => p.baseValue));
      const bestOutAtTarget = Math.max(0, ...givePlayersOnly.filter(p => p.position === targetPos).map(p => p.baseValue));
      if (bestInAtTarget <= bestOutAtTarget) return;
    }

    const inSosList = getPlayersOnly.map(getPlayerPlayoffSosProfile);
    const outSosList = givePlayersOnly.map(getPlayerPlayoffSosProfile);
    const hasElitePlayoffTarget = inSosList.some(s => s.isElite);
    const avgInDvP = inSosList.reduce((s, x) => s + x.avgRank, 0) / Math.max(1, inSosList.length);
    const avgOutDvP = outSosList.reduce((s, x) => s + x.avgRank, 0) / Math.max(1, outSosList.length);
    const netDvPGain = avgInDvP - avgOutDvP;

    if (sosBoostMode === "STRICT" && !hasElitePlayoffTarget) return;

    const { giveValue: adjGive, getValue: adjGet, match } = getTradePackageValues(giveIds, getIds);
    if (match < 85) return;
    if (strat === 2 && match < 92) return;
    if (getTradeRosterReview(myTm, part, giveIds, getIds, false).reason) return;

    const givePlayerIds = giveIds.filter(id => !String(id).startsWith("PICK_"));
    const getPlayerIds = getIds.filter(id => !String(id).startsWith("PICK_"));
    const partnerActive = getPlannerRosterIds(part);
    const myAfter = myActive.filter(id => !givePlayerIds.includes(id)).concat(getPlayerIds.filter(id => partnerActive.includes(id)));
    const ptAfter = partnerActive.filter(id => !getPlayerIds.includes(id)).concat(givePlayerIds.filter(id => myActive.includes(id)));
    const dMy = calcOptimalLineup(myAfter, true).total - myBase;
    const dPt = calcOptimalLineup(ptAfter, true).total - partBase;
    const dPlayoffMy = calcPlayoffWindowAvgLineupPpg(myAfter) - myPlayoffBase;

    const partnerGetsPick = giveIds.some(id => String(id).startsWith("PICK_"));
    const weGetPick = getIds.some(id => String(id).startsWith("PICK_"));
    const partnerGetsYoungAsset = givePlayersOnly.some(p => p.age > 0 && p.age <= 25);
    const weGetVeteranStarter = getPlayersOnly.some(p => p.seasonPpg >= 11.2 || p.age >= 26);
    const partnerGetsVeteranStarter = givePlayersOnly.some(p => p.seasonPpg >= 11.2 || p.age >= 26);

    let archetypeFitBonus = 0;
    let archetypeReason = "";

    if (partArch.code === "REBUILDER" && leagueSupportsPicks) {
      if (partnerGetsPick && weGetVeteranStarter) { archetypeFitBonus += 1.85; archetypeReason = "Rebuilder receives future pick for starting vet"; }
      else if (partnerGetsYoungAsset && weGetVeteranStarter) { archetypeFitBonus += 1.25; archetypeReason = "Rebuilder gets younger asset (≤25yo) for vet starter"; }
      else if (givePlayersOnly.length > getPlayersOnly.length) { archetypeFitBonus += 0.90; archetypeReason = "Rebuilder acquires multiple roster assets for stud"; }
      if (weGetPick && !partnerGetsPick) archetypeFitBonus -= 1.50;
    } else if (partArch.code === "CONTENDER") {
      if (dPt >= 0.25 && partnerGetsVeteranStarter) { archetypeFitBonus += 1.65; archetypeReason = `Contender gains +${dPt.toFixed(1)} starting PPG for title push`; }
      else if (weGetPick && partnerGetsVeteranStarter) { archetypeFitBonus += 1.45; archetypeReason = "Contender trades future pick for win-now starter"; }
    } else {
      if (dPt >= 0.15 && dMy >= 0.15) { archetypeFitBonus += 1.15; archetypeReason = "Win-now starter swap for Playoff Bubble team"; }
    }

    const effectiveMyGain = sosBoostMode !== "OFF" ? Math.max(dMy, dPlayoffMy) : dMy;
    let minPartnerDelta = -0.25;
    if (leagueSupportsPicks && partArch.code === "REBUILDER" && (partnerGetsPick || partnerGetsYoungAsset || givePlayersOnly.length > getPlayersOnly.length)) minPartnerDelta = -3.50;
    else if (partnerGetsPick) minPartnerDelta = -1.50;

    if (strat === 0 && (effectiveMyGain < 0.05 || dPt < minPartnerDelta)) return;
    if (strat === 1 && effectiveMyGain < 0.25) return;
    if (strat === 2 && (dMy < -0.05 || dPt < -0.05 || Math.max(dMy, dPt) <= 0.05)) return;

    let sosRankBonus = 0;
    if (sosBoostMode !== "OFF") {
      if (hasElitePlayoffTarget) sosRankBonus += 1.35;
      sosRankBonus += (netDvPGain / 10) * 0.75;
      sosRankBonus += (dPlayoffMy - dMy) * 0.85;
    }
    if (hasPickInDeal && allowPicks) sosRankBonus += 0.45;

    const compositeScore = dMy * 1.35 + Math.max(-0.5, dPt * 0.65) + sosRankBonus + archetypeFitBonus;
    seenKeys.add(key);
    props.push({
      part, partnerIdx: tIdx, partnerRank: part.currentRank, partArch,
      giveIds, getIds, giveVal: adjGive, getVal: adjGet,
      match, dMy, dPt, dPlayoffMy, compositeScore,
      hasElitePlayoffTarget, hasPickInDeal, sosRankBonus, archetypeFitBonus,
      archetypeReason: archetypeReason || customNote, dealType, badgeCls, note: customNote
    });
  }

  state.managers.forEach((part, tIdx) => {
    if (tIdx === myIdx) return;
    const partArch = classifyManagerArchetype(part);
    if (partnerTypeFilter !== "ALL" && partArch.code !== partnerTypeFilter) return;

    const partBase = calcOptimalLineup(getPlannerRosterIds(part), true).total;
    const thPl = part.players.map(id => state.players[id])
      .filter(p => p && !p.isPick && p.isCurrentNfl && ["QB","RB","WR","TE"].includes(p.position) && p.baseValue >= 900)
      .sort((a, b) => b.baseValue - a.baseValue);
    const thPicks = allowPicks ? (part.ownedPicks || []).slice().sort((a, b) => b.baseValue - a.baseValue) : [];

    if (pkgTypeFilter === "ALL" || pkgTypeFilter === "MULTI" || pkgTypeFilter === "2FOR1" || pkgTypeFilter === "PICK_PKG") {
      thPl.slice(0, 7).forEach(stud => {
        if (targetPos !== "ALL" && stud.position !== targetPos) return;
        if (stud.baseValue < 2400) return;
        for (let m1 = 0; m1 < Math.min(10, myPl.length); m1++) {
          if (myPl[m1].baseValue >= stud.baseValue * 0.92) continue;
          for (let m2 = m1 + 1; m2 < Math.min(11, myPl.length); m2++) {
            const pairVal = Math.round((myPl[m1].baseValue + myPl[m2].baseValue) * 0.94);
            if (pkgTypeFilter !== "PICK_PKG") evaluateAndPushCandidate(part, tIdx, partArch, partBase, [myPl[m1].id, myPl[m2].id], [stud.id], "2-FOR-1 CONSOLIDATION", "badge-purple", `Package ${myPl[m1].position}+${myPl[m2].position} depth for elite ${stud.position}1`);
            if (allowPicks) {
              const gap = stud.baseValue - pairVal;
              if (gap > 300 && gap < 3600) {
                const balPick = findBestBalancingPick(myPicks, gap);
                if (balPick) evaluateAndPushCandidate(part, tIdx, partArch, partBase, [myPl[m1].id, myPl[m2].id, balPick.id], [stud.id], "2-FOR-1 + PICK", "badge-purple", `Offer ${balPick.season} Rd ${balPick.round} + depth to ${partArch.code === 'REBUILDER' ? 'Rebuilder' : 'partner'} for ${playerSurname(stud.name)}`);
              } else if (gap < -350 && gap > -3200 && partArch.code !== "REBUILDER") {
                const retPick = findBestBalancingPick(thPicks, Math.abs(gap));
                if (retPick) evaluateAndPushCandidate(part, tIdx, partArch, partBase, [myPl[m1].id, myPl[m2].id], [stud.id, retPick.id], "2-FOR-1 + PICK RETURN", "badge-purple", `Consolidate for ${playerSurname(stud.name)} + ${retPick.season} Rd ${retPick.round} pick back`);
              }
            }
          }
        }
      });
    }

    if (pkgTypeFilter === "ALL" || pkgTypeFilter === "1FOR1" || pkgTypeFilter === "PICK_PKG") {
      myPl.slice(0, 11).forEach(gP => {
        thPl.slice(0, 11).forEach(rP => {
          if (pkgTypeFilter !== "PICK_PKG" && gP.position !== rP.position) {
            if (targetPos === "ALL" || rP.position === targetPos) {
              const swapNote = partArch.code === "REBUILDER" && gP.age <= 25 && rP.age >= 26 ? `Send young ${gP.age}yo ${gP.position} to Rebuilder for veteran ${rP.position} starter` : `Direct ${gP.position} surplus for ${rP.position} starter swap`;
              evaluateAndPushCandidate(part, tIdx, partArch, partBase, [gP.id], [rP.id], "1-FOR-1 SWAP", "badge-blue", swapNote);
            }
          }
          if (allowPicks && gP.id !== rP.id) {
            if (targetPos !== "ALL" && rP.position !== targetPos) return;
            const rawDiff = rP.baseValue - gP.baseValue;
            if (rawDiff >= 350 && rawDiff <= 4500) {
              const myBalPick = findBestBalancingPick(myPicks, Math.round(rawDiff * 1.06));
              if (myBalPick) {
                const dealLbl = partArch.code === "REBUILDER" ? "BUY VET FROM REBUILDER" : "PLAYER + PICK → STUD";
                evaluateAndPushCandidate(part, tIdx, partArch, partBase, [gP.id, myBalPick.id], [rP.id], dealLbl, "badge-green", `Send ${myBalPick.season} Rd ${myBalPick.round} + ${playerSurname(gP.name)} to ${partArch.label.split(" ")[0]} for ${playerSurname(rP.name)}`);
              }
            } else if (rawDiff <= -350 && rawDiff >= -4200 && gP.position !== rP.position && partArch.code !== "REBUILDER") {
              const thBalPick = findBestBalancingPick(thPicks, Math.round(Math.abs(rawDiff) * 1.06));
              if (thBalPick) {
                const dealLbl = partArch.code === "CONTENDER" ? "SELL VET TO CONTENDER" : "1-FOR-1 + PICK GAIN";
                evaluateAndPushCandidate(part, tIdx, partArch, partBase, [gP.id], [rP.id, thBalPick.id], dealLbl, "badge-blue", `Sell ${playerSurname(gP.name)} to ${partArch.label.split(" ")[0]} for ${playerSurname(rP.name)} + ${thBalPick.season} Rd ${thBalPick.round}`);
              }
            }
          }
        });
      });
    }

    if (pkgTypeFilter === "ALL" || pkgTypeFilter === "MULTI" || pkgTypeFilter === "2FOR2") {
      thPl.slice(0, 7).forEach(t1 => {
        if (targetPos !== "ALL" && t1.position !== targetPos) return;
        for (let m1 = 0; m1 < Math.min(8, myPl.length); m1++) {
          const g1 = myPl[m1];
          if (g1.baseValue >= t1.baseValue * 0.92 || g1.baseValue < t1.baseValue * 0.45) continue;
          for (let m2 = 0; m2 < Math.min(9, myPl.length); m2++) {
            if (m2 === m1) continue;
            const g2 = myPl[m2];
            for (let ti2 = 1; ti2 < Math.min(10, thPl.length); ti2++) {
              const t2 = thPl[ti2];
              if (t2.id === t1.id || g2.baseValue <= t2.baseValue) continue;
              evaluateAndPushCandidate(part, tIdx, partArch, partBase, [g1.id, g2.id], [t1.id, t2.id], "2-FOR-2 PACKAGE", "badge-green", `Upgrade to ${playerSurname(t1.name)} (${t1.position}) while balancing ${g2.position}/${t2.position}`);
            }
          }
        }
      });
    }

    if (pkgTypeFilter === "ALL" || pkgTypeFilter === "MULTI") {
      myPl.slice(0, 4).forEach(myStud => {
        if (myStud.baseValue < 3200 || (targetPos !== "ALL" && myStud.position === targetPos)) return;
        for (let t1 = 0; t1 < Math.min(8, thPl.length); t1++) {
          if (thPl[t1].baseValue >= myStud.baseValue * 0.90) continue;
          for (let t2 = t1 + 1; t2 < Math.min(10, thPl.length); t2++) {
            evaluateAndPushCandidate(part, tIdx, partArch, partBase, [myStud.id], [thPl[t1].id, thPl[t2].id], "1-FOR-2 DEPTH", "badge-yellow", `Sell ${myStud.position} stud to ${partArch.label.split(" ")[0]} for 2 startable upgrades`);
          }
        }
      });
    }
  });

  const dir = finderSortDir === 1 ? -1 : 1;
  props.sort((a, b) => {
    if (finderSortKey === "giveVal") return (b.giveVal - a.giveVal) * dir;
    if (finderSortKey === "getVal") return (b.getVal - a.getVal) * dir;
    if (finderSortKey === "match") return (b.match - a.match) * dir;
    if (finderSortKey === "partnerRank") return (a.partnerRank - b.partnerRank) * dir;
    if (finderSortKey === "dMy") return (b.dMy - a.dMy) * dir;
    if (strat === 1) return ((b.dMy + b.sosRankBonus + b.archetypeFitBonus * 0.5) - (a.dMy + a.sosRankBonus + a.archetypeFitBonus * 0.5)) * dir;
    if (strat === 2) return ((b.match + b.sosRankBonus * 2.5) - (a.match + a.sosRankBonus * 2.5)) * dir;
    return (b.compositeScore - a.compositeScore) * dir;
  });

  const topProps = props.slice(0, 16);
  document.getElementById("finderCountLbl").textContent = `${topProps.length} proposals`;

  if (!topProps.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="padding:24px;color:var(--warn);">No strict matches for this filter combination. Try switching Partner Status to "All Partners" or Package Size to "All Packages".</td></tr>`;
    return;
  }

  topProps.forEach(pr => {
    const tr = document.createElement("tr");
    tr.className = "table-row-hover";
    const sosCalloutBadge = pr.hasElitePlayoffTarget ? `<span class="badge badge-green" style="margin-left:4px;">PLAYOFF SOS (A/A+)</span>` : "";
    const pickCalloutBadge = pr.hasPickInDeal ? `<span class="badge badge-blue" style="margin-left:4px;">PICK BALANCED</span>` : "";

    tr.innerHTML = `
      <td style="text-align:left;">
        <div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin-bottom:5px;">
          <span class="badge ${pr.partArch.badgeCls}">${pr.partArch.label}</span>
          <span class="badge ${pr.badgeCls}">${pr.dealType}</span>${pickCalloutBadge}${sosCalloutBadge}
        </div>
        <div style="font-weight:800;font-size:13px;">${pr.part.teamName.split(" (")[0]}</div>
        <div style="font-size:11px;color:var(--accent);font-weight:700;margin-top:2px;">Rank #${pr.part.currentRank} (${[`${pr.part.wins}-${pr.part.losses}`, playoffSummary(pr.part)].filter(Boolean).join(" • ")})</div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:3px;">${pr.archetypeReason}</div>
      </td>
      <td>${renderTradeAssetStackHTML(pr.giveIds)}</td>
      <td>${renderTradeAssetStackHTML(pr.getIds)}</td>
      <td>
        <div style="display:flex;flex-direction:column;gap:5px;align-items:center;">
          <span class="badge ${pr.match >= 92 ? 'badge-green' : 'badge-blue'}">${pr.match.toFixed(0)}% Value Match</span>
          <div style="font-size:11px;color:var(--text-muted);font-weight:700;">${pr.giveVal} vs ${pr.getVal}</div>
        </div>
      </td>
      <td>
        <div style="display:flex;flex-direction:column;gap:5px;align-items:center;">
          <span class="badge ${pr.dMy >= 0 ? 'badge-green' : 'badge-yellow'}">ROS: ${pr.dMy >= 0 ? '+' : ''}${pr.dMy.toFixed(2)} PPG</span>
          <span class="badge ${pr.dPlayoffMy >= pr.dMy && pr.dPlayoffMy > 0 ? 'badge-green' : 'badge-purple'}">Playoffs: ${pr.dPlayoffMy >= 0 ? '+' : ''}${pr.dPlayoffMy.toFixed(2)} PPG</span>
          <span style="font-size:10px;color:var(--text-muted);font-weight:700;">Partner: ${pr.dPt >= 0 ? '+' : ''}${pr.dPt.toFixed(2)} PPG</span>
        </div>
        <p class="comparison-note">${pr.dPt < -0.05 ? "Partner loses starter points; inferred asset fit is not evidence they will accept." : pr.dMy <= 0.05 ? "ROS lineup does not improve; this idea relies on playoff or asset-value tradeoffs." : "Estimated lineup upgrade; partner preferences are inferred, not verified."}</p>
        ${renderTradeRosterWarnings(getTradeRosterReview(myTm, pr.part, pr.giveIds, pr.getIds))}
      </td>
      <td><button class="btn-builder-action">Open in Builder →</button></td>`;
    tr.querySelector("button").onclick = () => {
      const review = getTradeRosterReview(state.managers[myIdx], state.managers[pr.partnerIdx], pr.giveIds, pr.getIds);
      if (review.reason || Number(document.getElementById("tradeTeamA").value) !== myIdx) {
        document.getElementById("finderCountLbl").textContent = review.reason || "Selected team changed. Refresh these ideas.";
        return;
      }
      openTradeInBuilder(pr.giveIds, pr.getIds, myIdx, pr.partnerIdx);
    };
    tbody.appendChild(tr);
  });
}

// 8. Tab 4, Tab 5 & Tab 6: Lineup Optimizer, Waivers & Player Analytics
function getOptimizerActualPoints() {
  const scores = new Map(Object.entries(state.livePlayerPoints || {}).filter(([, points]) => points !== null && points !== undefined && String(points).trim() !== "" && Number.isFinite(Number(points))).map(([id, points]) => [String(id), Number(points)]));
  (state.currentMatchups || []).forEach(matchup => {
    const playerPoints = matchup.players_points || matchup.playersPoints || matchup.playerPoints || {};
    Object.entries(playerPoints).forEach(([playerId, points]) => {
      if (points !== null && points !== undefined && String(points).trim() !== "" && Number.isFinite(Number(points))) scores.set(String(playerId), Number(points));
    });
  });
  return scores;
}

function getOptimizerPlayerActual(player, scores, scorePhase) {
  scorePhase = getOptimizerPlayerPhase(player, scorePhase);
  if (scorePhase === "UPCOMING") return undefined;
  const game = getPlayerGameDayStatus(player);
  if (scorePhase === "THIS WEEK" && !game.locked && game.status !== "unknown") return undefined;
  return scores.get(String(player.id));
}

function getOptimizerPlayerPhase(player, scorePhase) {
  return scorePhase === "THIS WEEK" && getPlayerGameDayStatus(player).status === "final" ? "FINAL" : scorePhase;
}

function getSleeperBaselineProjection(stats, rules) {
  const rec = rules?.rec ?? 1;
  const [key, basis] = rec === 0 ? ["pts_std", "STD"] : rec === 0.5 ? ["pts_half_ppr", "½ PPR"] : ["pts_ppr", "PPR"];
  const points = stats?.[key];
  return Number.isFinite(points) ? { points, label: `${basis} est`, basis, baseline: true } : null;
}

function getOptimizerProjection(player) {
  if (!player.projectionScoringIssue) return { points: Number.isFinite(player.projectedPoints) ? player.projectedPoints : null, label: "Proj", basis: "proj", baseline: false };
  if (state.activeLeague?.provider === "sleeper") {
    const baseline = getSleeperBaselineProjection(state.rawProj[player.id], state.activeLeague.scoringSettings);
    if (baseline) return baseline;
  }
  return { points: null, label: "Proj", basis: "proj", baseline: false };
}

function renderOptimizerDifference(actual, projected, live = false, basis = "proj") {
  if (!Number.isFinite(actual) || !Number.isFinite(projected)) return '<span class="opt-difference unavailable">Diff --</span>';
  const difference = actual - projected;
  return `<span class="opt-difference ${difference >= 0 ? "is-up" : "is-down"}">${difference > 0 ? "+" : ""}${difference.toFixed(1)} vs ${draftEscapeHtml(basis)}${live ? " · so far" : ""}</span>`;
}

function renderOptimizerTotal(players, scores, scorePhase) {
  const projections = players.map(getOptimizerProjection);
  const projected = projections.some(projection => projection.points === null) ? null : projections.reduce((sum, projection) => sum + projection.points, 0);
  const baseline = projections.some(projection => projection.baseline);
  const final = scorePhase === "FINAL" || (scorePhase === "THIS WEEK" && players.length > 0 && players.every(player => getOptimizerPlayerPhase(player, scorePhase) === "FINAL"));
  const live = scorePhase === "THIS WEEK" && !final;
  const observed = players.map(player => getOptimizerPlayerActual(player, scores, scorePhase)).filter(Number.isFinite);
  const actual = observed.reduce((sum, points) => sum + points, 0);
  const complete = players.length > 0 && observed.length === players.length;
  if (live && !observed.length) return `<b>${projected === null ? "--" : projected.toFixed(1)}</b><span>${baseline ? "Projection estimate · includes provider baselines" : "Projected"}</span><span>No scores yet</span>`;
  return `<b>${projected === null ? "--" : projected.toFixed(1)}</b><span>${baseline ? "Projection estimate · includes provider baselines" : "Projected"}</span><strong class="opt-total-actual">Actual ${observed.length ? actual.toFixed(1) : "--"}${live ? " · so far" : final && complete ? " · final" : ""}</strong>${renderOptimizerDifference(complete ? actual : undefined, projected, live, baseline ? "est" : "proj")}${!complete ? `<span>${scorePhase === "UPCOMING" ? "Not started" : `${observed.length}/${players.length} player scores available; difference pending`}</span>` : ""}`;
}

function renderOptimizerPlayerCard(player, side, scores, scorePhase, unchanged = false) {
  scorePhase = getOptimizerPlayerPhase(player, scorePhase);
  const projection = getOptimizerProjection(player);
  const actualPoints = getOptimizerPlayerActual(player, scores, scorePhase);
  const kickoff = getPlayerGameDayStatus(player);
  const kickoffLabel = !kickoff.locked && kickoff.kickoff
    ? new Date(kickoff.kickoff).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" })
    : kickoff.label;
  const actual = scorePhase === "UPCOMING"
    ? `<span class="opt-actual-score unavailable">Actual -- <small>UPCOMING</small></span>`
    : actualPoints === undefined
      ? `<span class="opt-actual-score unavailable">Actual -- <small>No score data</small></span>`
    : `<span class="opt-actual-score">Actual ${actualPoints.toFixed(1)} <small>${scorePhase === "THIS WEEK" ? "SO FAR" : "FINAL"}</small></span>`;
  return `<div class="opt-player-card ${side}"><img class="avatar" src="${avatarUrl(player)}" alt="" onerror="this.style.display='none'" /><div class="opt-player-details"><b><img class="team-logo-sm" src="${teamLogoUrl(player.team)}" alt="" onerror="this.style.display='none'"/>${draftEscapeHtml(player.name)}</b><span>${unchanged ? "Starting" : side === "current" ? "Current" : "Suggested"} / ${draftEscapeHtml(player.position)} / ${draftEscapeHtml(player.team)}</span><small class="optimizer-kickoff-status ${kickoff.locked ? "locked" : kickoff.status}">${draftEscapeHtml(kickoffLabel)}</small></div><div class="opt-score-stack"><strong>${draftEscapeHtml(projection.label)} ${projection.points === null ? "--" : projection.points.toFixed(1)}</strong>${actual}${renderOptimizerDifference(actualPoints, projection.points, scorePhase === "THIS WEEK", projection.basis)}</div></div>`;
}

function renderOptimizerLineupRow(slot, player, scores, scorePhase) {
  scorePhase = getOptimizerPlayerPhase(player, scorePhase);
  const actualPoints = getOptimizerPlayerActual(player, scores, scorePhase);
  const kickoff = getPlayerGameDayStatus(player);
  const status = !kickoff.locked && kickoff.kickoff
    ? new Date(kickoff.kickoff).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })
    : kickoff.label;
  const projection = getOptimizerProjection(player);
  const projected = projection.points;
  const notStarted = scorePhase === "UPCOMING" || actualPoints === undefined || (scorePhase === "THIS WEEK" && !kickoff.locked && kickoff.status !== "unknown");
  const actual = notStarted ? "--" : actualPoints.toFixed(1);
  const beat = actual !== "--" && projected !== null && scorePhase === "FINAL" ? (actualPoints >= projected ? "is-up" : "is-down") : "";
  return `<div class="opt-sheet-row">
    <span class="opt-sheet-slot" style="${posBadgeStyle(slot === "FLEX" || slot === "SUPER_FLEX" ? "" : player.position)}">${draftEscapeHtml(slot === "SUPER_FLEX" ? "SF" : slot)}</span>
    <span class="opt-sheet-photo"><img src="${draftEscapeHtml(avatarUrl(player))}" alt="" loading="lazy" onerror="this.remove()" /></span>
    <span class="opt-sheet-name"><strong>${draftEscapeHtml(player.name)}</strong><small><img class="team-logo-sm" src="${teamLogoUrl(player.team)}" alt="" onerror="this.remove()" />${draftEscapeHtml(player.position)} · ${draftEscapeHtml(player.team || "FA")}${kickoff.status === "unknown" ? "" : `<span class="optimizer-kickoff-status ${kickoff.status}">${draftEscapeHtml(status)}</span>`}</small></span>
    <span class="opt-sheet-num"${projection.baseline ? ' title="Provider baseline estimate, not verified custom-league scoring"' : ""}><b>${projected === null ? "--" : projected.toFixed(1)}</b><small>${draftEscapeHtml(projection.label)}</small></span>
    <span class="opt-sheet-num ${beat}"><b>${actual}</b><small>${scorePhase === "THIS WEEK" ? "So far" : scorePhase === "FINAL" ? "Final" : "Actual"}</small></span>
    <span class="opt-sheet-difference">${notStarted && scorePhase !== "FINAL" ? "" : renderOptimizerDifference(actualPoints, projected, scorePhase === "THIS WEEK", projection.basis)}</span>
  </div>`;
}

function renderOptimizerTab(idx) {
  renderGameDayChecklist(state.managers[idx]);
  const tm = state.managers[idx];
  if (!tm) return;
  document.getElementById("optimizerLockStatus").textContent = state.activeLeague?.isDemo ? "Fictional demo; live kickoff locks do not apply." : getGameDaySummary();
  if (state.activeLeague?.provider === "yahoo") document.getElementById("optLiveStatus").textContent = state.activeLeague.isDemo ? "Fictional projections, not live player advice." : "Imported snapshot; re-import to update actual points.";
  const opt = calcOptimalLineup(tm.players, false, getDecisionLineupConstraints(tm));
  const rowsEl = document.getElementById("optRows");
  if (!rowsEl) return;
  rowsEl.innerHTML = "";
  document.getElementById("optBestTot").hidden = false;
  document.querySelector(".optimizer-totals").classList.remove("is-review-only");
  document.getElementById("optHeader").textContent = "Current vs. optimal lineup";
  const scoringIssue = getScoringDecisionIssue(tm.players);
  if (scoringIssue) {
    const scores = getOptimizerActualPoints();
    const phase = state.week < state.currentNflWeek ? "FINAL" : state.week === state.currentNflWeek ? "THIS WEEK" : "UPCOMING";
    const starters = (tm.starters || []).map(id => state.players[id]).filter(Boolean);
    const baselines = starters.some(player => getOptimizerProjection(player).baseline);
    rowsEl.innerHTML = `<p class="comparison-note optimizer-scoring-note">${baselines ? "Provider baseline estimates are shown where custom-scoring inputs are missing; they may differ from your league. Differences compare actual league points with the labeled estimate." : "Some league-scored projections are unavailable. Available projections and actual scores are shown below."} Optimized lineup advice is paused; see Scoring coverage above.</p><div class="optimizer-unchanged-list">${(tm.starters || []).map((id, index) => {
      const player = state.players[id];
      return player ? renderOptimizerLineupRow((state.activeLeague.rosterPositions || [])[index] || player.position, player, scores, phase) : "";
    }).join("")}</div>`;
    document.getElementById("optCurTot").innerHTML = `<small>Your lineup</small>${renderOptimizerTotal(starters, scores, phase)}`;
    document.getElementById("optBestTot").textContent = "Projected best unavailable";
    document.getElementById("optBestTot").hidden = true;
    document.querySelector(".optimizer-totals").classList.add("is-review-only");
    document.getElementById("optHeader").textContent = "Your current lineup";
    document.getElementById("optSubAlert").textContent = "Custom-scoring inputs incomplete";
    return;
  }
  const emptyPlayer = (name, position) => ({ id: "0", name, position, team: "FA", projectedPoints: 0 });
  const currentPlayers = [...new Set((tm.starters || []).filter(id => id && id !== "0").map(String))].map(id => state.players[id]).filter(Boolean);
  const currentIds = new Set(currentPlayers.map(player => String(player.id)));
  const optimalIds = new Set(opt.filled.filter(Boolean).map(player => String(player.id)));
  const optimalSlots = new Map(opt.filled.flatMap((player, index) => player ? [[String(player.id), index]] : []));
  const usedCurrent = new Set();
  const replacementCandidates = currentPlayers.filter(player => !optimalIds.has(String(player.id)));
  const scores = getOptimizerActualPoints();
  const unchangedRows = document.createElement("div");
  unchangedRows.className = "optimizer-unchanged-list";
  const scorePhase = state.week < state.currentNflWeek ? "FINAL" : (state.week === state.currentNflWeek ? "THIS WEEK" : "UPCOMING");
  let subCnt = 0, flipCount = 0, openSlotCount = 0;

  opt.slots.forEach((slot, index) => {
    const oPl = opt.filled[index] || emptyPlayer("No Eligible Player", slot);
    let cPl = null;
    if (currentIds.has(String(oPl.id)) && !usedCurrent.has(String(oPl.id))) cPl = oPl;
    if (!cPl) {
      const outgoing = getOutgoingLineupPlayer(tm, optimalSlots, index);
      const candidates = replacementCandidates.filter(player => !usedCurrent.has(String(player.id)));
      candidates.sort((a, b) => Number(a.projectedPoints || 0) - Number(b.projectedPoints || 0));
      cPl = outgoing && !usedCurrent.has(String(outgoing.id)) ? outgoing : candidates[0] || null;
    }
    if (cPl) usedCurrent.add(String(cPl.id));
    cPl ||= emptyPlayer("Empty Slot", slot);
    const lost = Number(oPl.projectedPoints || 0) - Number(cPl.projectedPoints || 0);
    const isSub = oPl.id !== cPl.id && lost > 0.04;
    const isSev = isSub && (lost >= 3.0 || cPl.projectedPoints <= 0.1);
    // Same rule as My Roster: a gap this small is no reason to change anything.
    const isFlip = isSub && cPl.id !== "0" && cPl.projectedPoints > 0.1 && !["Out", "IR", "PUP", "Suspended"].includes(cPl.injuryStatus) && !FFOLineupCalls.worthSwitching(lost, oPl.injuryStatus, cPl.injuryStatus);
    if (isFlip) flipCount++;
    else if (isSub) subCnt++;
    if (oPl.id === "0") openSlotCount++;

    const row = document.createElement("div");
    const unchanged = oPl.id !== "0" && oPl.id === cPl.id;
    if (unchanged) {
      row.innerHTML = renderOptimizerLineupRow(slot, oPl, scores, scorePhase);
      unchangedRows.appendChild(row.firstElementChild);
      return;
    }
    row.className = "opt-row" + (isSev ? " sev" : (isSub ? " warn" : ""));
    const slotMessage = oPl.id === "0" ? `Open ${draftEscapeHtml(slot)}` : (isSub ? `${draftEscapeHtml(slot)}<br>+${lost.toFixed(1)} projected${isFlip ? "<br>Coin flip" : ""}` : `✓ ${draftEscapeHtml(slot)}`);
    row.innerHTML = `${renderOptimizerPlayerCard(cPl, "current", scores, scorePhase)}<div class="opt-slot-result ${oPl.id === "0" ? "suboptimal" : isSev ? "severe" : isSub ? "suboptimal" : "optimal"}">${slotMessage}</div>${renderOptimizerPlayerCard(oPl, "optimal", scores, scorePhase)}`;
    rowsEl.appendChild(row);
  });
  const allSet = !rowsEl.children.length;
  if (unchangedRows.children.length) {
    const details = document.createElement("details");
    details.className = "tool-disclosure optimizer-unchanged";
    details.open = allSet;
    const summary = document.createElement("summary");
    summary.innerHTML = allSet
      ? `<span class="opt-sheet-check" aria-hidden="true">✓</span> Lineup is set <small>${unchangedRows.children.length} starters · no projected upgrades</small>`
      : `Keeping ${unchangedRows.children.length} starter${unchangedRows.children.length === 1 ? "" : "s"} <small>no change needed</small>`;
    details.append(summary, unchangedRows);
    rowsEl.appendChild(details);
  } else if (allSet) {
    const message = document.createElement("p");
    message.className = "comparison-note";
    message.textContent = "No projected upgrades. Your starters are already selected.";
    rowsEl.appendChild(message);
  }
  const lineupCalls = FFOLineupCalls.forTeam(tm);
  [...(lineupCalls?.risks || []).map(FFOLineupCalls.riskText).map(text => ({ ...text, title: `Risk: ${text.title}` })), ...(lineupCalls?.shared || []).map(FFOLineupCalls.sharedBacksText)].forEach(text => {
    const note = document.createElement("p");
    note.className = "comparison-note";
    note.textContent = `${text.title}. ${text.detail}`;
    rowsEl.appendChild(note);
  });

  const currentProjected = currentPlayers.reduce((sum, player) => sum + Number(player.projectedPoints || 0), 0);
  const optimalProjected = opt.filled.reduce((sum, player) => sum + Number(player?.projectedPoints || 0), 0);
  const projectedGain = Math.max(0, optimalProjected - currentProjected);
  document.getElementById("optCurTot").innerHTML = `<small>Your lineup</small>${renderOptimizerTotal(currentPlayers, scores, scorePhase)}`;
  document.getElementById("optBestTot").innerHTML = `<small>Projected best${projectedGain >= 0.05 ? ` <em>+${projectedGain.toFixed(1)}</em>` : ""}</small>${renderOptimizerTotal(opt.filled.filter(Boolean), scores, scorePhase)}`;
  document.getElementById("optSubAlert").textContent = [
    subCnt ? `${subCnt} projected upgrade${subCnt === 1 ? "" : "s"}` : flipCount ? "No change needed" : "Lineup optimized",
    flipCount ? `${flipCount} coin flip${flipCount === 1 ? "" : "s"}` : "",
    openSlotCount ? `${openSlotCount} open slot${openSlotCount === 1 ? "" : "s"}` : ""
  ].filter(Boolean).join(" · ");
}

function getFaabStorageKeyForLeague(league = state.activeLeague) {
  return `fantasy-faab-v1:${league?.provider || state.provider}:${league?.season || state.season || DEFAULT_SEASON}:${league?.leagueId || "custom"}`;
}

function getFaabStorageKey() {
  return getFaabStorageKeyForLeague();
}

function loadFaabState() {
  const key = getFaabStorageKey();
  if (faabState.loadedKey === key) return;
  faabState.loadedKey = key;
  Object.assign(faabState, { budget: 100, weeksRemaining: 12, strategy: "balanced", claims: [] });
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved !== null && (typeof saved !== "object" || !Number.isFinite(Number(saved.budget)) || Number(saved.budget) < 0 ||
      !Array.isArray(saved.claims) || saved.claims.some(claim => !claim || typeof claim.playerId !== "string" ||
        !Number.isFinite(Number(claim.bid)) || Number(claim.bid) < 0))) throw new Error("Saved waiver budget or claims are invalid.");
    if (saved && typeof saved === "object") {
      faabState.budget = Number.isFinite(Number(saved.budget)) ? Math.max(0, Number(saved.budget)) : 100;
      faabState.weeksRemaining = Math.min(18, Math.max(1, Number(saved.weeksRemaining) || 12));
      faabState.strategy = ["conservative", "balanced", "aggressive"].includes(saved.strategy) ? saved.strategy : "balanced";
      faabState.claims = Array.isArray(saved.claims) ? saved.claims : [];
    }
  } catch (error) {
    setStatus(`Saved waiver plan could not be loaded: ${error.message}`);
  }
}

function saveFaabState() {
  try {
    localStorage.setItem(getFaabStorageKey(), JSON.stringify({
      budget: faabState.budget, weeksRemaining: faabState.weeksRemaining,
      strategy: faabState.strategy, claims: faabState.claims
    }));
  } catch (error) {
    setStatus(`Waiver changes are not saved: ${error.message}`);
  }
}

function getQueuedFaabTotal() {
  return faabState.claims.filter(claim => claim.status !== "acquired").reduce((sum, claim) => sum + Math.max(0, Number(claim.bid) || 0), 0);
}

function getProviderFaabBalance(manager) {
  const total = state.activeLeague?.waiverBudget, used = manager?.waiverBudgetUsed;
  if (state.workspaceSnapshot || state.activeLeague?.isDemo || state.activeLeague?.provider !== "sleeper" ||
      typeof total !== "number" || !Number.isFinite(total) || typeof used !== "number" || !Number.isFinite(used) ||
      total < 0 || used < 0 || used > total || !manager.waiverBudgetCheckedAt) return null;
  return { remaining: total - used, checkedAt: manager.waiverBudgetCheckedAt };
}

function getFaabPlanWarnings(manager) {
  const claims = faabState.claims.filter(claim => claim.status !== "acquired");
  const warnings = [];
  if (getQueuedFaabTotal() > faabState.budget) warnings.push("Queued bids exceed your manually entered remaining budget.");
  const drops = claims.map(claim => claim.dropPlayerId).filter(Boolean);
  if (new Set(drops).size !== drops.length) warnings.push("Claims sharing a drop are alternatives: once one succeeds, later claims using that drop may fail. Check provider fallback rules.");
  const owned = new Set(state.managers.flatMap(team => team.players || []));
  if (claims.some(claim => owned.has(claim.playerId))) warnings.push("A queued target is already rostered; refresh and revise the plan.");
  if (claims.some(claim => claim.dropPlayerId && !(manager?.players || []).includes(claim.dropPlayerId))) warnings.push("A planned drop is no longer on this roster.");
  if (claims.some(claim => claim.dropPlayerId && getPlayerGameDayStatus(state.players[claim.dropPlayerId]).locked)) warnings.push("A planned drop is kickoff-locked; verify provider rules.");
  return warnings;
}

function moveFaabClaim(index, direction) {
  const next = index + direction;
  if (!Number.isInteger(index) || ![-1, 1].includes(direction) || next < 0 || next >= faabState.claims.length) return false;
  [faabState.claims[index], faabState.claims[next]] = [faabState.claims[next], faabState.claims[index]];
  saveFaabState();
  return true;
}

function estimateFaabBid(player, budget, queuedTotal, strategy, weeksRemaining) {
  const availableBudget = Math.max(0, budget - queuedTotal);
  if (!availableBudget) return 0;
  const styleMultiplier = { conservative: 0.72, balanced: 1, aggressive: 1.32 }[strategy] || 1;
  const timingMultiplier = weeksRemaining <= 3 ? 1.3 : (weeksRemaining <= 6 ? 1.12 : 1);
  const scarcityMultiplier = ["RB", "WR"].includes(player.position) && player.posRank <= 12 ? 1.1 : 1;
  const share = Math.min(0.4, Math.max(0.02, (player.vorpScore / 26) * styleMultiplier * timingMultiplier * scarcityMultiplier));
  return Math.min(availableBudget, Math.max(1, Math.round(availableBudget * share)));
}

function getSuggestedFaabBid(player) {
  return estimateFaabBid(player, faabState.budget, getQueuedFaabTotal(), faabState.strategy, faabState.weeksRemaining);
}

// Who may be suggested as a drop: never a player on bye, or one worth more than the player coming in. Kickers and defenses
// are replaceable. In a redraft league's last week only this week's points matter.
function canSuggestDrop(player, add, league = state.activeLeague) {
  if (isKickerOrDefense(player)) return true;
  if (player.byeWeek > 0 && player.byeWeek === state.week) return false;
  if (!league?.leagueType && !league?.isDemo && !getWeeksLeftAfterThis()) return Number(player.projectedPoints || 0) < Number(add.projectedPoints || 0);
  return Number(player.baseValue || 0) <= Number(add.baseValue || 0);
}

function getFaabDropCandidates(manager, addPlayer) {
  if (!manager || !addPlayer) return [];
  const starters = new Set((manager.starters || []).filter(Boolean).map(String));
  return (manager.players || []).map(id => state.players[id]).filter(player => {
    if (!player || player.isPick || player.id === addPlayer.id || starters.has(String(player.id))) return false;
    return !getPlayerGameDayStatus(player).locked;
  }).sort((a, b) => {
    const aSamePos = a.position === addPlayer.position ? 1 : 0;
    const bSamePos = b.position === addPlayer.position ? 1 : 0;
    return bSamePos - aSamePos || Number(a.projectedPoints || 0) - Number(b.projectedPoints || 0) || Number(a.baseValue || 0) - Number(b.baseValue || 0);
  });
}

function renderFaabPlanner() {
  loadFaabState();
  const budgetInput = document.getElementById("faabBudget");
  const weeksInput = document.getElementById("faabWeeks");
  const strategyInput = document.getElementById("faabStrategy");
  if (budgetInput && document.activeElement !== budgetInput) budgetInput.value = String(faabState.budget);
  if (weeksInput && document.activeElement !== weeksInput) weeksInput.value = String(faabState.weeksRemaining);
  if (strategyInput) strategyInput.value = faabState.strategy;
  const totalQueued = getQueuedFaabTotal();
  const summary = document.getElementById("faabBudgetSummary");
  if (summary) summary.textContent = totalQueued > faabState.budget ? `$${totalQueued - faabState.budget} over budget · $${totalQueued} queued` : `$${faabState.budget - totalQueued} available · $${totalQueued} queued`;
  const claimCount = document.getElementById("faabClaimCount");
  if (claimCount) claimCount.textContent = `${faabState.claims.length} claim${faabState.claims.length === 1 ? "" : "s"}`;
  const foldCount = document.getElementById("faabFoldCount");
  if (foldCount) foldCount.textContent = faabState.claims.length ? `${faabState.claims.length} queued` : "";
  const list = document.getElementById("faabClaims");
  if (list) list.innerHTML = faabState.claims.length ? faabState.claims.map((claim, index) => {
    const player = state.players[claim.playerId];
    const manager = state.managers[parseInt(document.getElementById("teamSelect")?.value || "0", 10)];
    const dropCandidates = getFaabDropCandidates(manager, player);
    const suggestedDrop = !claim.dropChoiceSet && !claim.dropPlayerId && dropCandidates.find(candidate => canSuggestDrop(candidate, player));
    if (suggestedDrop) {
      claim.dropPlayerId = suggestedDrop.id;
      claim.dropPlayerName = suggestedDrop.name;
      claim.dropProjection = Number(suggestedDrop.projectedPoints) || 0;
      claim.dropChoiceSet = true;
    }
    const invalidDrop = claim.dropPlayerId && !dropCandidates.some(candidate => candidate.id === claim.dropPlayerId);
    const dropOptions = `${invalidDrop ? `<option value="${draftEscapeHtml(claim.dropPlayerId)}" selected>${draftEscapeHtml(claim.dropPlayerName || "Saved drop")} · unavailable / verify</option>` : ""}` + dropCandidates.map(candidate => `<option value="${draftEscapeHtml(candidate.id)}" ${String(candidate.id) === String(claim.dropPlayerId) ? "selected" : ""}>${draftEscapeHtml(candidate.name)} · ${Number(candidate.projectedPoints || 0).toFixed(1)} proj</option>`).join("");
    const outcome = claim.outcome
      ? claim.outcome.comparisonType === "none"
        ? `W${claim.outcome.week}: ${Number(claim.outcome.addedPoints).toFixed(1)} actual · no drop baseline`
        : `W${claim.outcome.week}: ${Number(claim.outcome.addedPoints).toFixed(1)} vs ${Number(claim.outcome.comparisonPoints).toFixed(1)} ${claim.outcome.comparisonType === "actual" ? "actual alt" : "baseline proj"} (${claim.outcome.edge > 0 ? "+" : ""}${Number(claim.outcome.edge).toFixed(1)} pts)`
      : claim.status === "acquired" ? `Acquired W${claim.claimedWeek} · outcome pending final scores` : "Plan only · not submitted to provider";
    return `<div class="faab-claim-row"><div>${player ? renderPlayerProfile(player, `${index + 1}. Claim priority · ${Number(player.projectedPoints || 0).toFixed(1)} projected`) : `<strong>${index + 1}. ${draftEscapeHtml(claim.playerName || "Unknown player")}</strong>`}<small class="faab-claim-outcome">${draftEscapeHtml(outcome)}</small></div><label>Drop alternative<select data-faab-drop="${index}"><option value="">No bench drop</option>${dropOptions}</select></label><label>Bid $<input type="number" min="0" max="${faabState.budget}" value="${Math.max(0, Number(claim.bid) || 0)}" data-faab-bid="${index}" /></label><div class="faab-claim-actions"><button type="button" class="btn-builder-action" data-faab-move="${index}" data-faab-direction="-1" aria-label="Move claim up" ${index === 0 ? "disabled" : ""}>Up</button><button type="button" class="btn-builder-action" data-faab-move="${index}" data-faab-direction="1" aria-label="Move claim down" ${index === faabState.claims.length - 1 ? "disabled" : ""}>Down</button><button type="button" class="btn-builder-action" data-faab-acquired="${index}">${claim.status === "acquired" ? "Undo acquired" : "Mark acquired locally"}</button><button type="button" class="btn-builder-action" data-remove-faab="${index}" aria-label="Remove claim for ${draftEscapeHtml(player?.name || claim.playerName || "player")}">Remove</button></div></div>`;
  }).join("") : `<div class="draft-empty">Queue a free agent below to plan bids.</div>`;
  const planStatus = document.getElementById("faabPlanStatus");
  if (planStatus) {
    const manager = state.managers[Number(document.getElementById("teamSelect")?.value || "0")];
    const warnings = getFaabPlanWarnings(manager);
    const balance = getProviderFaabBalance(manager);
    planStatus.textContent = `${warnings.join(" ")}${warnings.length ? " " : ""}${balance ? `Sleeper reports $${balance.remaining} remaining (checked ${new Date(balance.checkedAt).toLocaleString()}). Planning budget $${faabState.budget}${faabState.budget !== balance.remaining ? " differs; update it before planning" : " matches"}. Waiver deadline is not verified.` : "Manual remaining budget; provider balance and waiver deadline are not verified."} Top-to-bottom priority is a local plan, not submitted claims.`;
    planStatus.classList.toggle("has-errors", warnings.length > 0);
  }
  void reconcileWaiverClaimOutcomes();
}

function updateFaabSettings() {
  faabState.budget = Math.min(1000, Math.max(0, Number(document.getElementById("faabBudget")?.value) || 0));
  faabState.weeksRemaining = Math.min(18, Math.max(1, Number(document.getElementById("faabWeeks")?.value) || 1));
  faabState.strategy = document.getElementById("faabStrategy")?.value || "balanced";
  saveFaabState();
  renderWaiversTab();
}

function toggleFaabClaim(playerId, bidOverride = null) {
  const player = state.players[playerId];
  if (!player) return;
  const existingIndex = faabState.claims.findIndex(claim => claim.playerId === playerId);
  if (existingIndex >= 0) faabState.claims.splice(existingIndex, 1);
  else {
    const manager = state.managers[parseInt(document.getElementById("teamSelect")?.value || "0", 10)];
    const drop = getFaabDropCandidates(manager, player).find(candidate => canSuggestDrop(candidate, player)) || null;
    faabState.claims.push({
      playerId, playerName: player.name, position: player.position, bid: bidOverride ?? getSuggestedFaabBid(player),
      dropPlayerId: drop?.id || "", dropPlayerName: drop?.name || "", dropProjection: drop ? Number(drop.projectedPoints) || 0 : null,
      dropChoiceSet: true, status: "queued", queuedWeek: state.week
    });
  }
  saveFaabState();
  renderWaiversTab();
}

function getWaiverRosterNeeds(manager) {
  if (!manager) return { needs: [], fitByPosition: {} };
  const positions = ["QB", "RB", "WR", "TE", "K", "DEF"];
  const required = Object.fromEntries(positions.map(position => [position, 0]));
  let flexSlots = 0, superFlexSlots = 0;
  const slots = (state.activeLeague?.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot));
  const lineupSlots = slots.length ? slots : ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "K", "DEF"];
  lineupSlots.forEach(slot => {
    if (positions.includes(slot)) required[slot]++;
    else if (["SUPER_FLEX", "Q/W/R/T"].includes(slot)) superFlexSlots++;
    else if (["FLEX", "WR/RB", "REC_FLEX", "W/R/T", "WRRB_FLEX", "IDP_FLEX"].includes(slot)) flexSlots++;
  });

  const rostered = manager.players.map(id => state.players[id]).filter(player => player && !player.isPick);
  const rosteredCounts = Object.fromEntries(positions.map(position => [position, rostered.filter(player => player.position === position).length]));
  const healthyCounts = Object.fromEntries(positions.map(position => [position, rostered.filter(player => player.position === position && !["Out", "IR", "PUP", "Suspended"].includes(player.injuryStatus) && player.byeWeek !== state.week).length]));
  const needs = [];

  positions.forEach(position => {
    const starterRequirement = required[position] + (position === "QB" ? superFlexSlots : 0);
    const flexShare = position === "RB" || position === "WR" ? flexSlots * 0.4 : (position === "TE" ? flexSlots * 0.2 : 0);
    const totalRequirement = starterRequirement + flexShare;
    if (totalRequirement <= 0 && rosteredCounts[position] === 0) return;
    const unavailable = rostered.filter(player => player.position === position && (["Out", "IR", "PUP", "Suspended"].includes(player.injuryStatus) || player.byeWeek === state.week));
    const doubtful = rostered.filter(player => player.position === position && ["Questionable", "Doubtful"].includes(player.injuryStatus));
    const depthBuffer = ["RB", "WR"].includes(position) ? 0.75 : (position === "TE" ? 0.35 : (position === "QB" && superFlexSlots ? 0.75 : 0));
    const depthTarget = totalRequirement + depthBuffer;
    const starterGap = Math.max(0, starterRequirement - healthyCounts[position]);
    const depthGap = Math.max(0, depthTarget - healthyCounts[position] - starterGap);
    const uncoveredRisk = unavailable.length && healthyCounts[position] < depthTarget;
    const questionableRisk = doubtful.length && healthyCounts[position] < depthTarget;
    const score = starterGap * 100 + (uncoveredRisk ? unavailable.length * 34 : 0) + (questionableRisk ? doubtful.length * 20 : 0) + depthGap * 24;
    if (score <= 0) return;
    const causes = [];
    if (starterGap >= 1) causes.push(`${Math.ceil(starterGap)} starting slot${starterGap >= 1.5 ? "s" : ""} uncovered`);
    else if (starterGap > 0) causes.push("starting coverage at risk");
    const byes = unavailable.filter(player => player.byeWeek === state.week).length;
    const out = unavailable.length - byes;
    if (out) causes.push(`${out} injured/out`);
    if (byes) causes.push(`${byes} on bye`);
    if (doubtful.length) causes.push(`${doubtful.length} questionable`);
    if (depthGap > 0) causes.push("thin depth");
    needs.push({ position, score, starterGap, urgent: starterGap >= 1 || Boolean(uncoveredRisk), causes, rostered: rosteredCounts[position], healthy: healthyCounts[position] });
  });

  if (flexSlots > 0) {
    const skillPlayers = rostered.filter(player => ["RB", "WR", "TE"].includes(player.position));
    const healthySkill = skillPlayers.filter(player => !["Out", "IR", "PUP", "Suspended"].includes(player.injuryStatus) && player.byeWeek !== state.week).length;
    const flexibleGap = Math.max(0, flexSlots - Math.max(0, healthySkill - required.RB - required.WR - required.TE));
    if (flexibleGap > 0) needs.push({ position: "FLEX", score: flexibleGap * 55, starterGap: flexibleGap, urgent: flexibleGap >= 1, causes: [`${Math.ceil(flexibleGap)} flex slot${flexibleGap >= 1.5 ? "s" : ""} at risk`], rostered: skillPlayers.length, healthy: healthySkill });
  }

  const fitByPosition = Object.fromEntries(needs.map(need => [need.position, need.score]));
  return { needs: needs.sort((a, b) => b.score - a.score), fitByPosition };
}

function renderWaiverNeeds(manager, needs) {
  const panel = document.getElementById("waiverNeedList");
  const targetsPanel = document.getElementById("waiverNeedTargets");
  const teamName = document.getElementById("waiverNeedsTeam");
  const meta = document.getElementById("waiverNeedsMeta");
  if (teamName) teamName.textContent = manager?.teamName?.split(" (")[0] || "No roster selected";
  if (!manager) {
    if (meta) meta.textContent = "Sync a league and select a roster to calculate positional weakness and lineup availability.";
    if (panel) panel.innerHTML = `<div class="draft-empty">No roster selected.</div>`;
    if (targetsPanel) targetsPanel.innerHTML = "";
    return;
  }
  const starterSlots = (state.activeLeague?.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot)).length || 9;
  if (meta) meta.textContent = `Week ${state.week} roster health · ${starterSlots} starting slots · calculated from roster, injuries, and byes`;
  if (panel) panel.innerHTML = needs.length ? needs.slice(0, 5).map(need => {
    const urgent = need.urgent;
    return `<div class="waiver-need-item ${urgent ? "urgent" : ""}"><div><strong>${draftEscapeHtml(need.position)}${urgent ? " · Priority" : " · Depth"}</strong><span>${draftEscapeHtml(need.causes.join(" · "))}</span></div><b>${need.rostered} rostered</b></div>`;
  }).join("") : `<div class="waiver-needs-clear"><strong>No urgent positional gaps</strong><span>Your selected roster has healthy coverage for the current week. Use VORP and projections below to find depth or upside.</span></div>`;

  if (!targetsPanel) return;
  const targets = [];
  const seen = new Set();
  const playable = player => Number.isFinite(player.projectedPoints) && player.projectedPoints > 0 &&
    !["Out", "IR", "PUP", "Suspended", "Doubtful"].includes(player.injuryStatus) && player.byeWeek !== state.week;
  needs.slice(0, 4).forEach(need => {
    const candidates = state.waiverTargets.filter(player => {
      const eligible = need.position === "FLEX" ? ["RB", "WR", "TE"].includes(player.position) : player.position === need.position;
      return eligible && playable(player) && !seen.has(player.id);
    }).sort((a, b) => ((b.vorpScore || 0) - (a.vorpScore || 0)) || ((b.projectedPoints || 0) - (a.projectedPoints || 0))).slice(0, 2);
    candidates.forEach(player => { seen.add(player.id); targets.push({ player, need }); });
  });
  if (!targets.length) {
    const depth = [...state.waiverTargets].sort((a, b) => Number(playable(b)) - Number(playable(a)));
    depth.slice(0, 3).forEach(player => targets.push({ player, need: null }));
  }
  targetsPanel.innerHTML = targets.length ? targets.map(({ player, need }) => {
    const fit = !playable(player) ? "Future depth · unavailable this week" : need?.urgent ? "Priority fit" : "Depth fit";
    const queued = faabState.claims.find(claim => claim.playerId === player.id);
    return `<div class="waiver-fit-item"><div><span class="waiver-fit-label">${draftEscapeHtml(fit)}${need ? ` · ${draftEscapeHtml(need.position)} need` : " · Available option"}</span>${renderPlayerProfile(player, `${Number(player.projectedPoints || 0).toFixed(1)} projected · ${Number(player.vorpScore || 0).toFixed(1)} VORP`)}</div><div class="faab-inline-queue">${renderFaabBidInput(player, queued ? queued.bid : getSuggestedFaabBid(player), Boolean(queued))}${renderFaabQueueButton(player, Boolean(queued))}</div></div>`;
  }).join("") : `<div class="draft-empty">No matching available players found for these needs.</div>`;
}

let waiverReviewPlayerId = "";

function getWaiverRankMetric(player, mode, pf = "ALL") {
  const stats = state.rawStats[player.id];
  const games = Number(stats?.gp || stats?.gms_active || 0);
  if (mode === 1) {
    if (games <= 0) return null;
    if (player.position === "QB") return pf === "QB" ? player.rushAttPerGame + player.passYdsPerGame / 25 : null;
    return ["RB", "WR", "TE"].includes(player.position) ? player.touchesPerGame + player.targetsPerGame : null;
  }
  if (mode === 2) return games > 0 && player.projectedPoints > 0 ? player.projectedPoints - player.seasonPpg : null;
  return null;
}

const SIDELINED = new Set(["Out", "IR", "PUP", "Suspended", "Sus", "Doubtful", "NA", "COV", "DNR"]);
const isSidelined = player => SIDELINED.has(player?.injuryStatus);
const isKickerOrDefense = player => ["K", "DEF"].includes(player?.position);
const getWeeksLeftAfterThis = () => Math.max(0, Math.max(...getPlayoffWeeksForActiveLeague()) - Number(state.week));

// Players worth a pickup this week come first. Injured ones are listed apart by getWaiverStashes.
function getWaiverCandidates(manager, pf = "ALL", reviewPlayerId = "", mode = 0) {
  if (getScoringDecisionIssue(manager?.players || [])) return [];
  // In the last week, someone who has already played or is off has nothing left to give, unless the league keeps players.
  const lastWeek = !state.activeLeague?.isDemo && !getWeeksLeftAfterThis();
  const lastChance = player => lastWeek && (!state.activeLeague?.leagueType || isKickerOrDefense(player));
  const pool = getWaiverPool(pf).filter(player => String(player.id) === reviewPlayerId || (!isSidelined(player) &&
    !(isKickerOrDefense(player) && player.byeWeek === state.week) && !(lastChance(player) && (getPlayerGameDayStatus(player).locked || player.byeWeek === state.week))));
  return rankWaiverPool(pool, manager, pf, reviewPlayerId, mode);
}

const STASH_LIMIT = 3, STASH_WEEKS = 2;
// An injured player is a stash only when they are worth more than the healthy players you could add at their position,
// and only when they can still pay off: in leagues that keep players, or with at least two more weeks to play.
function getWaiverStashes(manager, pf = "ALL") {
  if (getScoringDecisionIssue(manager?.players || [])) return [];
  if (!state.activeLeague?.leagueType && getWeeksLeftAfterThis() < STASH_WEEKS) return [];
  const pool = getWaiverPool(pf).filter(player => !isKickerOrDefense(player));
  const best = {};
  pool.filter(player => !isSidelined(player)).forEach(player => { best[player.position] = Math.max(best[player.position] || 0, player.baseValue || 0); });
  return pool.filter(player => isSidelined(player) && player.baseValue > (best[player.position] || 0))
    .sort((a, b) => b.baseValue - a.baseValue).slice(0, STASH_LIMIT);
}

function getWaiverPool(pf) {
  const rostered = new Set(state.managers.flatMap(roster => roster.players || []).map(String));
  return Object.values(state.players).filter(p => {
    if (Boolean(p.isDemo) !== Boolean(state.activeLeague?.isDemo)) return false;
    if (p.importedLeagueKey && p.importedLeagueKey !== getNewsletterLeagueKey()) return false;
    if (p.isPick || p.projectionScoringIssue || rostered.has(String(p.id))) return false;
    if (p.position !== "DEF" && !p.isCurrentNfl) return false;
    if (pf === "ALL" && !["QB","RB","WR","TE","DEF","K"].includes(p.position)) return false;
    if (pf === "FLEX" && !["RB","WR","TE"].includes(p.position)) return false;
    if (pf !== "ALL" && pf !== "FLEX" && p.position !== pf) return false;
    return p.projectedPoints > 1 || p.seasonPpg > 2;
  });
}

function rankWaiverPool(players, manager, pf, reviewPlayerId, mode) {
  const rosterNeeds = getWaiverRosterNeeds(manager);
  const pool = players.map(player => ({ ...player, waiverFitScore: rosterNeeds.fitByPosition[player.position] || (pf === "FLEX" ? rosterNeeds.fitByPosition.FLEX || 0 : 0), waiverRankMetric: getWaiverRankMetric(player, mode, pf) }));
  const pinned = (a, b) => Number(String(b.id) === reviewPlayerId) - Number(String(a.id) === reviewPlayerId);
  if (mode === 1 || mode === 2) {
    return pool.filter(player => player.waiverRankMetric !== null || String(player.id) === reviewPlayerId)
      .sort((a, b) => pinned(a, b) || ((b.waiverRankMetric ?? -Infinity) - (a.waiverRankMetric ?? -Infinity)) || (b.projectedPoints - a.projectedPoints)).slice(0, 15);
  }
  return pool.sort((a, b) => pinned(a, b) ||
      (b.waiverFitScore - a.waiverFitScore) || (pf === "ALL" ? (b.vorpScore - a.vorpScore) : (b.projectedPoints - a.projectedPoints))).slice(0, 15);
}

// Sections marked data-phone-fold are always open on computers and start closed on phones, where the person's choice is remembered.
const PHONE_FOLDS_KEY = "fantasy-front-office:phone-folds:v1";
const phoneLayout = typeof matchMedia === "function" ? matchMedia("(max-width:620px)") : { matches: false };
const openPhoneFolds = new Set((() => {
  try { const saved = JSON.parse(localStorage.getItem(PHONE_FOLDS_KEY) || "[]"); return Array.isArray(saved) ? saved : []; } catch { return []; }
})());
function phoneFoldOpen(key) { return !phoneLayout.matches || openPhoneFolds.has(key); }
function syncPhoneFolds() {
  document.querySelectorAll("details[data-phone-fold]").forEach(fold => { fold.open = phoneFoldOpen(fold.dataset.phoneFold); });
}
function setupPhoneFolds() {
  syncPhoneFolds();
  phoneLayout.addEventListener?.("change", syncPhoneFolds);
  // Only a tap changes the saved choice. Closing everything for a phone also fires "toggle".
  document.addEventListener("click", event => {
    const fold = event.target.closest?.("summary")?.parentElement;
    if (!fold?.dataset.phoneFold || !phoneLayout.matches) return;
    if (fold.open) openPhoneFolds.delete(fold.dataset.phoneFold); else openPhoneFolds.add(fold.dataset.phoneFold);
    try { localStorage.setItem(PHONE_FOLDS_KEY, JSON.stringify([...openPhoneFolds])); } catch {}
  });
}

const PHONE_WAIVER_ROWS = 5;
function updateWaiverShowAll(showAll) {
  const button = document.getElementById("waiverShowAll"), table = document.getElementById("waiverTbl");
  if (!button || !table) return;
  if (showAll !== undefined) table.classList.toggle("show-all", showAll);
  const open = table.classList.contains("show-all"), count = state.waiverRankedTargets?.length || 0;
  button.hidden = count <= PHONE_WAIVER_ROWS;
  button.setAttribute("aria-expanded", String(open));
  button.textContent = open ? `Show top ${PHONE_WAIVER_ROWS}` : `Show all ${count}`;
}

function renderWaiversTab() {
  loadFaabState();
  const selectedTeamIndex = parseInt(document.getElementById("teamSelect")?.value || "0", 10);
  const selectedManager = state.managers[selectedTeamIndex];
  const rosterNeeds = getWaiverRosterNeeds(selectedManager);
  const pf = document.getElementById("waiverPos")?.value || "ALL";
  const mode = parseInt(document.getElementById("waiverChartMode")?.value || "0", 10);
  state.waiverTargets = getWaiverCandidates(selectedManager, pf, waiverReviewPlayerId);
  state.waiverRankedTargets = mode ? getWaiverCandidates(selectedManager, pf, waiverReviewPlayerId, mode) : state.waiverTargets;
  renderWaiverNeeds(selectedManager, rosterNeeds.needs);
  window.FFOPickups?.render();
  window.FFOWaiverDay?.render();

  const tbl = document.getElementById("waiverTbl");
  if (!tbl) return;
  const rankNote = document.getElementById("waiverRankNote");
  if (rankNote) rankNote.textContent = ["Roster fit first, then value over replacement.",
    "Touches + targets per game for RB/WR/TE (QB filter: rushes + pass yards/25). Players with games played only.",
    "This week's projection minus season average. Positive = trending up this week. Players with games played only."][mode] || "";
  const metricHeader = mode === 1 ? "Usage / game" : mode === 2 ? "Wk vs season" : "VORP";
  const formatMetric = fa => mode === 1 ? `${fa.waiverRankMetric.toFixed(1)}` : mode === 2 ? `${fa.waiverRankMetric >= 0 ? "+" : ""}${fa.waiverRankMetric.toFixed(1)}` : `+${fa.vorpScore.toFixed(1)}`;
  tbl.innerHTML = `<thead><tr><th>Pos</th><th style="text-align:left;">Player</th><th>NFL Team</th><th>Health Status</th><th>${state.season} Bye</th><th>Season PPG</th><th>Week ${state.week} Proj</th><th class="waiver-rank-col">${metricHeader}</th><th>Roster fit</th><th>Bid</th><th></th></tr></thead><tbody></tbody>`;
  const tbody = tbl.querySelector("tbody");
  if (!state.waiverRankedTargets.length) tbody.innerHTML = `<tr><td colspan="11" class="draft-empty">${draftEscapeHtml(getScoringDecisionIssue(selectedManager?.players || []) || (mode ? "No available players with complete scoring and games played match this view." : "No available players with complete projection scoring match this filter."))}</td></tr>`;

  state.waiverRankedTargets.forEach(fa => {
    const queuedIndex = faabState.claims.findIndex(claim => claim.playerId === fa.id);
    const bid = queuedIndex >= 0 ? faabState.claims[queuedIndex].bid : getSuggestedFaabBid(fa);
    const hCol = ["Questionable","Doubtful"].includes(fa.injuryStatus) ? "var(--warn)" : (["Out","IR","PUP","Suspended"].includes(fa.injuryStatus) ? "var(--bad)" : "var(--good)");
    const isBye = fa.byeWeek > 0 && fa.byeWeek === state.week;
    const tr = document.createElement("tr");
    tr.dataset.waiverPlayer = fa.id;
    tr.classList.toggle("is-reviewed-pickup", String(fa.id) === waiverReviewPlayerId);
    tr.tabIndex = -1;
    tr.innerHTML = `
      <td><span class="pos-pill" style="${posBadgeStyle(fa.position)}">${fa.position}</span></td>
      <td>${renderPlayerProfile(fa, `${fa.position} #${fa.posRank} · Snap: ${Number.isFinite(fa.snapSharePct) ? `${fa.snapSharePct.toFixed(0)}%` : "not provided"}`)}</td>
      <td style="font-weight:700;">${fa.team}</td>
      <td style="font-weight:700;color:${hCol};">${fa.injuryStatus}</td>
      <td style="color:${isBye ? 'var(--bad)' : 'var(--text-muted)'};font-weight:${isBye ? '700' : '400'};">${fa.byeWeek > 0 ? (isBye ? `Wk ${fa.byeWeek} (BYE)` : `Wk ${fa.byeWeek}`) : "--"}</td>
      <td>${fa.seasonPpg.toFixed(2)} pts</td>
      <td style="color:var(--good);font-weight:700;">${fa.projectedPoints.toFixed(2)} pts</td>
      <td class="waiver-rank-col" data-label="${metricHeader}" style="color:var(--accent);font-weight:700;">${formatMetric(fa)}</td>
      <td class="waiver-fit-cell">${fa.waiverFitScore >= 80 ? "Priority" : (fa.waiverFitScore > 0 ? "Depth" : "General")}</td>
      <td>${renderFaabBidInput(fa, bid, queuedIndex >= 0)}</td>
      <td>${renderFaabQueueButton(fa, queuedIndex >= 0)}</td>`;
    tbody.appendChild(tr);
  });
  tbl.dataset.mode = String(mode);
  updateWaiverShowAll();
  renderWaiverStashes(selectedManager, pf);
  renderFaabPlanner();
  void renderPortfolioClaimPlan();
  drawWaiverChart();
}

function renderWaiverStashes(manager, pf) {
  const section = document.getElementById("waiverStashes");
  const stashes = manager ? getWaiverStashes(manager, pf) : [];
  section.hidden = !stashes.length;
  section.innerHTML = stashes.length ? `<h3>Injured, but worth stashing</h3><p class="comparison-note">They will not help you in Week ${state.week}. Each has more ${state.activeLeague.leagueType ? "long-term" : "rest-of-season"} value than any healthy free agent at the position, so add one only if you have a spot to spare.</p>${stashes.map(player => {
    const queued = faabState.claims.find(claim => claim.playerId === player.id);
    return `<div class="waiver-fit-item"><div>${renderPlayerProfile(player, `${player.injuryStatus} · ${player.seasonPpg.toFixed(1)} points per game · ${player.baseValue.toLocaleString()} trade value`)}</div><div class="faab-inline-queue">${renderFaabBidInput(player, queued ? queued.bid : getSuggestedFaabBid(player), Boolean(queued))}${renderFaabQueueButton(player, Boolean(queued))}</div></div>`;
  }).join("")}` : "";
}

function drawWaiverChart() {
  const canvas = document.getElementById("waiverCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth || 860, H = canvas.clientHeight || 280;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  const list = (state.waiverRankedTargets || state.waiverTargets).slice(0, 8);
  if (!list.length) return;
  const mode = parseInt(document.getElementById("waiverChartMode")?.value || "0", 10);
  const pf = document.getElementById("waiverPos")?.value || "ALL";
  ctx.fillStyle = "#F2F4F8"; ctx.font = "700 12px -apple-system, sans-serif";
  ctx.fillText(mode === 0 ? `TOP AVAILABLE ${pf} TARGETS — VORP PICKUP SCORE (WEEK ${state.week})` : (mode === 1 ? "USAGE LEADERS — TOUCHES + TARGETS PER GAME" : `TRENDING UP — WEEK ${state.week} PROJ MINUS SEASON AVG`), 20, 26);

  const plot = { l: 215, t: 44, w: W - 375, h: H - 54 };
  const rowH = plot.h / list.length;
  const metric = p => mode === 0 ? (pf === "ALL" ? p.vorpScore : p.projectedPoints) : Math.max(0, p.waiverRankMetric ?? 0);
  const maxV = Math.max(mode === 2 ? 3 : 10, ...list.map(metric)) * 1.15;

  list.forEach((p, i) => {
    const y = plot.t + i * rowH;
    ctx.fillStyle = "#F2F4F8"; ctx.font = "700 11px -apple-system, sans-serif";
    ctx.fillText(`#${i+1}  ${p.name.slice(0, 16)} (${p.position} - ${p.team})`, 18, y + rowH * 0.65);
    const w = Math.max(0.04, metric(p) / maxV) * plot.w;
    ctx.fillStyle = mode === 1 ? "#64D2FF" : mode === 2 ? ((p.waiverRankMetric ?? 0) > 0 ? "#30D158" : "#FF9F0A") : (p.vorpScore >= 6 ? "#30D158" : "#0A84FF");
    ctx.fillRect(plot.l, y + rowH * 0.22, w, rowH * 0.56);
    ctx.fillStyle = "#F2F4F8"; ctx.font = "700 10px -apple-system, sans-serif";
    const label = mode === 0 ? `+${p.vorpScore.toFixed(1)} VORP (${p.projectedPoints.toFixed(1)} Proj)`
      : mode === 1 ? `${(p.waiverRankMetric ?? 0).toFixed(1)} / game · ${p.snapSharePct.toFixed(0)}% snaps`
      : `${(p.waiverRankMetric ?? 0) >= 0 ? "+" : ""}${(p.waiverRankMetric ?? 0).toFixed(1)} (${p.projectedPoints.toFixed(1)} proj vs ${p.seasonPpg.toFixed(1)} PPG)`;
    ctx.fillText(label, plot.l + w + 10, y + rowH * 0.65);
  });
}

function renderFaabBidInput(player, bid, queued) {
  const id = draftEscapeHtml(player.id);
  return `<label class="faab-inline-bid"><span>$</span><input type="number" inputmode="numeric" min="0" max="${faabState.budget}" step="1" value="${Math.max(0, Number(bid) || 0)}" data-faab-draft-bid="${id}" aria-label="${queued ? "Queued" : "Bid"} amount for ${draftEscapeHtml(player.name)}" title="${queued ? "Edit queued bid" : `Suggested $${getSuggestedFaabBid(player)} · change before queuing`}" /></label>`;
}

function renderFaabQueueButton(player, queued) {
  return `<button class="btn-builder-action faab-queue-btn${queued ? " is-queued" : ""}" type="button" data-faab-player="${draftEscapeHtml(player.id)}" aria-label="${queued ? "Remove queued claim for" : "Queue bid for"} ${draftEscapeHtml(player.name)}">${queued ? "Queued ✓ · Remove" : "Queue"}</button>`;
}

function readFaabDraftBid(container, playerId) {
  const input = [...container.querySelectorAll("[data-faab-draft-bid]")].find(item => item.dataset.faabDraftBid === String(playerId));
  if (!input || input.value.trim() === "") return null;
  const value = Math.round(Number(input.value));
  return Number.isFinite(value) ? Math.min(faabState.budget, Math.max(0, value)) : null;
}

function updateQueuedFaabBidFromDraft(input) {
  const claim = faabState.claims.find(item => String(item.playerId) === input.dataset.faabDraftBid);
  if (!claim) return;
  const value = Math.round(Number(input.value));
  if (input.value.trim() === "" || !Number.isFinite(value)) { input.value = claim.bid; return; }
  claim.bid = Math.min(faabState.budget, Math.max(0, value));
  saveFaabState();
  renderWaiversTab();
}

function renderAnalyticsReadout(pool, config, activeCount) {
  const { metricValue, median, formatMetric } = window.FFOAnalyticsChart;
  const summary = document.getElementById("analyticsValueSummary");
  const insight = document.getElementById("analyticsInsight");
  const poolSummary = document.getElementById("analyticsPoolSummary");
  if (!pool.length) {
    if (summary) summary.innerHTML = "";
    if (insight) insight.textContent = "No active players match this position.";
    if (poolSummary) poolSummary.textContent = "No active players";
    return;
  }
  const leader = (key, unit = "") => {
    const top = pool.filter(player => metricValue(player, key) !== null).sort((a, b) => b[key] - a[key])[0];
    return top ? `${top.name} · ${formatMetric(top[key], key)}${unit}` : "Not available";
  };
  if (summary) summary.innerHTML = [
    ["Players analyzed", pool.length],
    ["Top weekly projection", leader("projectedPoints", " pts")],
    ["Highest model value", leader("baseValue")],
    ["Best VORP", leader("vorpScore")]
  ].map(([label, value]) => `<div class="analytics-summary-item"><span>${draftEscapeHtml(label)}</span><strong>${draftEscapeHtml(value)}</strong></div>`).join("");
  if (poolSummary) poolSummary.textContent = `Showing ${pool.length} of ${activeCount} active ${pool[0].position}s`;
  if (!insight) return;

  const plan = window.FFOAnalyticsChart.choosePlot(pool, config);
  if (plan.mode === "empty") { insight.textContent = "There are no numbers for this view yet."; return; }
  if (plan.mode === "ranked") {
    insight.textContent = `There are no numbers for ${plan.missingLabel.toLowerCase()} right now, so there is nothing to compare ${plan.label.toLowerCase()} against. ${plan.rows[0].player.name} leads on ${plan.label.toLowerCase()}.`;
    return;
  }
  const medianX = median(plan.rows.map(row => row.xValue)), medianY = median(plan.rows.map(row => row.yValue));
  const aboveBoth = plan.rows.filter(row => row.xValue >= medianX && row.yValue >= medianY).length;
  if (config.yKey === "baseValue") {
    const undervalued = plan.rows.filter(row => row.xValue >= medianX && row.yValue < medianY).sort((a, b) => b.xValue - a.xValue).slice(0, 3);
    insight.textContent = `${aboveBoth} players are above the positional median for both projection and model value. Projection leaders below median model value: ${undervalued.length ? undervalued.map(row => row.player.name).join(", ") : "none in this group"}. Model value is a relative estimate, not a market quote.`;
  } else {
    insight.textContent = `${aboveBoth} of ${plan.rows.length} players are above the positional median on both ${config.xLbl.toLowerCase()} and ${config.yLbl.toLowerCase()}. Dashed guides mark the median; compare players within this position.`;
  }
}

const analyticsPortraits = new Map();
function getAnalyticsImage(player) {
  if (player.position === "DEF") return getTeamLogoImage(player.team);
  const src = avatarUrl(player);
  if (!src) return null;
  if (!analyticsPortraits.has(src)) {
    const img = new Image();
    img.onload = scheduleLogoRedraw;
    img.src = src;
    analyticsPortraits.set(src, img);
  }
  return analyticsPortraits.get(src);
}

let analyticsMarkers = [];
function showAnalyticsTip(event) {
  const tip = document.getElementById("analyticsTip"), canvas = document.getElementById("analyticsCanvasSingle");
  if (!tip || !canvas) return;
  const bounds = canvas.getBoundingClientRect();
  const marker = event && window.FFOAnalyticsChart.markerAt(analyticsMarkers, event.clientX - bounds.left, event.clientY - bounds.top);
  tip.hidden = !marker;
  canvas.style.cursor = marker ? "pointer" : "";
  if (!marker) return;
  const { metricValue, formatMetric } = window.FFOAnalyticsChart;
  const { player } = marker;
  const line = (label, key) => `<span>${draftEscapeHtml(label)} <b>${metricValue(player, key) === null ? "not available" : formatMetric(player[key], key)}</b></span>`;
  tip.innerHTML = `<strong>${draftEscapeHtml(player.name)}</strong><small>${draftEscapeHtml(`${player.team} · ${player.position} #${player.posRank}`)}</small>${line(marker.config.xLbl, marker.config.xKey)}${line(marker.config.yLbl, marker.config.yKey)}`;
  tip.style.left = `${Math.min(Math.max(marker.markerX, tip.offsetWidth / 2), bounds.width - tip.offsetWidth / 2)}px`;
  const above = marker.markerY - marker.radius - 8 - tip.offsetHeight;
  tip.style.top = `${above >= 0 ? above : marker.markerY + marker.radius + 20}px`;
}

function drawSingleAnalyticsChart() {
  const pos = document.getElementById("analyticsPos")?.value || "QB";
  const viewMode = parseInt(document.getElementById("analyticsGraphSelect")?.value || "0", 10);
  const rawSortKey = document.getElementById("analyticsSortKey")?.value || "seasonPpg";
  const cfgs = ANALYTICS_CONFIGS[pos] || ANALYTICS_CONFIGS.QB;
  const cfg = cfgs[viewMode] || cfgs[0];
  const resolvedSortProp = rawSortKey === "xKey" ? cfg.xKey : (rawSortKey === "yKey" ? cfg.yKey : rawSortKey);

  const activePlayers = window.FFOAnalyticsChart.withoutInactive(Object.values(state.players)
    .filter(p => !p.isPick && p.position === pos && p.isCurrentNfl));
  const pool = [...activePlayers]
    .sort((a, b) => (b.seasonPpg * 160 + b.baseValue) - (a.seasonPpg * 160 + a.baseValue))
    .slice(0, 32)
    .sort((a, b) => ((Number(b[resolvedSortProp] || 0) - Number(a[resolvedSortProp] || 0)) * (analyticsSortDir === 1 ? -1 : 1)));

  renderAnalyticsReadout(pool, cfg, activePlayers.length);

  const titleEl = document.getElementById("singleGraphTitle");
  if (titleEl) titleEl.textContent = cfg.title;

  const tbl = document.getElementById("analyticsTable");
  if (tbl) {
    const arrow = k => (resolvedSortProp === k ? (analyticsSortDir === -1 ? " ▼" : " ▲") : "");
    tbl.innerHTML = `<thead><tr>
      <th>Rank</th><th>Pos</th><th style="text-align:left;">Player / Unit</th><th>NFL Team</th>
      <th style="cursor:pointer;color:var(--accent);" data-skey="xKey">${cfg.xLbl}${arrow(cfg.xKey)}</th>
      <th style="cursor:pointer;color:var(--good);" data-skey="yKey">${cfg.yLbl}${arrow(cfg.yKey)}</th>
      <th style="cursor:pointer;" data-skey="seasonPpg">Season PPG${arrow("seasonPpg")}</th>
      <th style="cursor:pointer;" data-skey="projectedPoints">Wk ${state.week} Proj${arrow("projectedPoints")}</th>
      <th style="cursor:pointer;" data-skey="baseValue">Trade Value${arrow("baseValue")}</th>
    </tr></thead><tbody></tbody>`;

    tbl.querySelectorAll("th[data-skey]").forEach(th => {
      th.onclick = () => {
        const sel = document.getElementById("analyticsSortKey");
        if (sel) {
          if (sel.value === th.dataset.skey) analyticsSortDir *= -1;
          else { sel.value = th.dataset.skey; analyticsSortDir = -1; }
        }
        drawSingleAnalyticsChart();
      };
    });

    const tbody = tbl.querySelector("tbody");
    pool.forEach((p, idx) => {
      const tr = document.createElement("tr");
      const subMeta = p.position === "DEF" ? `NFL Defense • Bye Wk ${p.byeWeek || '--'}` : `${p.position} #${p.posRank} • Age ${p.age}`;
      tr.innerHTML = `
        <td style="font-weight:700;color:var(--text-muted);">#${idx + 1}</td>
        <td><span class="pos-pill" style="${posBadgeStyle(p.position)}">${p.position}</span></td>
        <td><div class="player-cell"><img class="avatar" src="${avatarUrl(p)}" onerror="this.style.display='none'" /><div><div style="font-weight:700;color:var(--text-main);"><img class="team-logo-sm" src="${teamLogoUrl(p.team)}" onerror="this.style.display='none'"/>${p.name}</div><div style="font-size:11px;color:var(--text-muted);">${subMeta}</div></div></div></td>
        <td style="font-weight:700;">${p.team}</td>
        <td style="font-weight:700;color:var(--text-main);">${Number(p[cfg.xKey] || 0).toFixed(2)}</td>
        <td style="color:var(--good);font-weight:700;">${Number(p[cfg.yKey] || 0).toFixed(2)}</td>
        <td style="font-weight:700;">${p.seasonPpg.toFixed(2)} pts</td>
        <td style="color:var(--good);font-weight:700;">${p.projectedPoints.toFixed(2)} pts</td>
        <td style="color:var(--accent);font-weight:700;">Model value ${p.baseValue}</td>`;
      tbody.appendChild(tr);
    });
  }

  const canvas = document.getElementById("analyticsCanvasSingle");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 860, height = canvas.clientHeight || 540;
  canvas.width = width * dpr; canvas.height = height * dpr;
  ctx.scale(dpr, dpr);
  const result = window.FFOAnalyticsChart.draw(ctx, { width, height, pool, config: cfg, imageFor: getAnalyticsImage,
    nameFor: p => p.position === "DEF" ? p.team : playerSurname(p.name) });
  analyticsMarkers = result.markers.map(marker => ({ ...marker, config: cfg }));
  showAnalyticsTip(null);
  const help = document.getElementById("analyticsChartHelp");
  if (help) help.textContent = window.FFOAnalyticsChart.describe(result, pos);
}

// 9. Tab 7, Tab 8 & Tab 9: SOS Heat-Map, Playoff Bracket & Matchup Simulator
const sosProjectionLoads = new Set();
const sosProjectionFailures = new Map();

// Returns { byWeek: Map(week -> projections), loading } using the shared weekly projection cache.
function getSosWeekProjections(weeks) {
  const season = String(state.activeLeague?.season || state.season || "");
  const byWeek = new Map();
  let loading = false;
  if (!/^\d{4}$/.test(season) || state.workspaceSnapshot || state.activeLeague?.provider === "yahoo") return { byWeek, loading };
  weeks.forEach(week => {
    const key = `${season}:${week}`;
    const cached = scheduleProjectionCache.get(key);
    if (cached) byWeek.set(week, cached.values);
    if (cached && Date.now() - cached.checkedAt <= 10 * 60000) return;
    if (!cached && Date.now() - (sosProjectionFailures.get(key) || 0) <= 60000) return;
    if (!cached) loading = true;
    if (sosProjectionLoads.has(key)) return;
    sosProjectionLoads.add(key);
    fetchSleeperWeekProjections(season, week)
      .catch(() => { sosProjectionFailures.set(key, Date.now()); })
      .finally(() => {
        sosProjectionLoads.delete(key);
        if (document.getElementById("tab-sos")?.classList.contains("active")) renderSosTab();
      });
  });
  return { byWeek, loading };
}

function getSosPlayerWeekProjection(player, week, projectionInfo) {
  if (!player) return null;
  const values = projectionInfo.byWeek.get(week);
  if (!values) return projectionInfo.loading ? undefined : null;
  const row = values[player.id];
  if (!row) return 0;
  return scoreLeagueProjectionStats(row.stats || row);
}

function renderSosCellHTML(teamAbbr, weekNum, pos, showDomeBadge = false, projection = false) {
  let normTeam = (teamAbbr || "").toUpperCase().trim();
  if (normTeam === "JAC") normTeam = "JAX"; if (normTeam === "LA") normTeam = "LAR";

  const projectionHTML = projection === false ? "" : `<div class="sos-proj">${projection === undefined ? "Proj …" : projection === null ? "Proj --" : `<strong>${projection.toFixed(1)}</strong> proj pts`}</div>`;
  if (CURRENT_BYE_WEEKS[normTeam] === weekNum) {
    return `<div class="sos-cell sos-bye"><div style="font-weight:800;font-size:12px;">BYE WEEK</div><div style="font-size:10px;">Week ${weekNum} Off</div></div>`;
  }
  const m = CURRENT_NFL_SCHEDULE[normTeam]?.[weekNum];
  if (!m) return `<div class="sos-cell sos-mid"><div style="font-weight:700;font-size:12px;">TBD</div></div>`;

  const opp = m.opp;
  const dvpRank = CURRENT_DVP_RANKS[pos]?.[opp] || 16;
  let cls = "sos-mid", tierTxt = "Neutral";
  if (dvpRank >= 25) { cls = "sos-smash"; tierTxt = "Smash"; }
  else if (dvpRank >= 18) { cls = "sos-good"; tierTxt = "Favorable"; }
  else if (dvpRank <= 5) { cls = "sos-avoid"; tierTxt = "Shutdown"; }
  else if (dvpRank <= 11) { cls = "sos-tough"; tierTxt = "Tough"; }

  const prefix = m.isHome ? "vs" : "@";
  const venueTeam = m.isHome ? normTeam : opp;
  const envBadge = (showDomeBadge && DOME_TEAMS.has(venueTeam)) ? `<span class="dome-tag">DOME</span>` : "";

  return `
    <div class="sos-cell ${cls}">
      <div style="display:flex;align-items:center;gap:4px;font-weight:800;font-size:12px;">
        <img class="team-logo-sm" style="margin-right:2px;" src="${teamLogoUrl(opp)}" onerror="this.style.display='none'"/>
        <span>${prefix} ${opp}</span>${envBadge}
      </div>
      <div style="font-size:10px;font-weight:700;opacity:0.92;">DvP #${dvpRank} • ${tierTxt}</div>${projectionHTML}
    </div>`;
}

function renderSosTab() {
  const pos = document.getElementById("sosPos")?.value || "QB";
  const scope = document.getElementById("sosScope")?.value || "ALL";
  const sortOrder = document.getElementById("sosSort")?.value || "EASIEST";
  const winMode = state.sosWindowMode || "NEXT4";

  let weeks = [], windowLabel = "";
  const isPlayoffs = (winMode === "PLAYOFFS" || winMode === "PUSH");

  if (winMode === "PLAYOFFS") {
    weeks = getPlayoffWeeksForActiveLeague();
    windowLabel = `FANTASY PLAYOFFS (WEEKS ${weeks[0]}–${weeks[weeks.length - 1]})`;
    document.getElementById("sosWindowBadge").textContent = `FANTASY PLAYOFF SLATE (WKS ${weeks[0]}–${weeks[weeks.length - 1]})`;
    document.getElementById("sosWindowBadge").className = "badge badge-green";
  } else if (winMode === "PUSH") {
    const poWks = getPlayoffWeeksForActiveLeague();
    weeks = [Math.max(1, poWks[0] - 1), ...poWks];
    windowLabel = `PLAYOFF PUSH + PLAYOFFS (WEEKS ${weeks[0]}–${weeks[weeks.length - 1]})`;
    document.getElementById("sosWindowBadge").textContent = `PLAYOFF PUSH + PLAYOFFS (WKS ${weeks[0]}–${weeks[weeks.length - 1]})`;
    document.getElementById("sosWindowBadge").className = "badge badge-purple";
  } else {
    const startWk = Math.min(15, Math.max(1, state.week));
    weeks = [startWk, startWk + 1, startWk + 2, startWk + 3];
    windowLabel = `UPCOMING 4-WEEK SLATE (WEEKS ${weeks[0]}–${weeks[3]})`;
    document.getElementById("sosWindowBadge").textContent = `UPCOMING 4 WEEKS (WKS ${weeks[0]}–${weeks[3]})`;
    document.getElementById("sosWindowBadge").className = "badge badge-blue";
  }

  document.getElementById("sosTitleHdr").textContent = `POSITIONAL STRENGTH OF SCHEDULE (${pos} • ${windowLabel})`;
  const weekHeadersHTML = weeks.map(w => `<th>Week ${w}</th>`).join("");
  const tbl = document.getElementById("sosTable");
  if (!tbl) return;
  const subjectHeader = scope === "ALL" ? "NFL Team" : "Player / Unit";
  const showActionCol = scope !== "ALL" && !getTradeWindow().closed;
  tbl.innerHTML = `<thead><tr><th style="width:55px;">Rank</th><th style="text-align:left;min-width:230px;">${subjectHeader}</th>${weekHeadersHTML}<th style="width:155px;">Window Avg DvP</th><th style="width:165px;">Schedule Grade</th>${showActionCol ? '<th style="width:135px;">Trade Action</th>' : ''}</tr></thead><tbody></tbody>`;
  const tbody = tbl.querySelector("tbody");

  let rows = [];
  if (scope === "ALL") {
    rows = Object.keys(NFL_TEAM_NAMES).map(team => ({ isTeamRow: true, team, name: NFL_TEAM_NAMES[team], sos: computeSosWindowMetrics(team, weeks, pos) }));
  } else if (scope === "TOP_PLAYERS") {
    rows = Object.values(state.players).filter(p => !p.isPick && p.position === pos && p.isCurrentNfl)
      .sort((a, b) => (b.baseValue - a.baseValue) || (b.seasonPpg - a.seasonPpg)).slice(0, 36)
      .map(p => ({ isTeamRow: false, player: p, team: p.team, sos: computeSosWindowMetrics(p.team, weeks, pos) }));
  } else if (scope === "ROSTER") {
    const selTeamIdx = parseInt(document.getElementById("teamSelect")?.value || "0", 10);
    const mgr = state.managers[selTeamIdx];
    rows = (mgr ? mgr.players : []).map(id => state.players[id])
      .filter(p => p && !p.isPick && p.position === pos)
      .map(p => ({ isTeamRow: false, player: p, team: p.team, sos: computeSosWindowMetrics(p.team, weeks, pos) }));
  } else {
    const rostered = new Set();
    state.managers.forEach(m => m.players.forEach(pid => rostered.add(pid)));
    rows = Object.values(state.players).filter(p => !p.isPick && p.position === pos && p.isCurrentNfl && !rostered.has(p.id))
      .sort((a, b) => (b.vorpScore - a.vorpScore) || (b.projectedPoints - a.projectedPoints)).slice(0, 24)
      .map(p => ({ isTeamRow: false, player: p, team: p.team, sos: computeSosWindowMetrics(p.team, weeks, pos) }));
  }

  rows.sort((a, b) => sortOrder === "EASIEST" ? (b.sos.avgRank - a.sos.avgRank) : (a.sos.avgRank - b.sos.avgRank));
  const projectionInfo = scope === "ALL" ? null : getSosWeekProjections(weeks);

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="${weeks.length + (showActionCol ? 5 : 4)}" style="padding:24px;color:var(--text-muted);">Connect a league or switch Scope to "All 32 NFL Teams" or "Top 36 Positional Players" to view schedules.</td></tr>`;
    return;
  }

  rows.forEach((r, idx) => {
    const tr = document.createElement("tr");
    tr.className = "table-row-hover";
    const envMeta = isPlayoffs ? `${r.sos.domeCount} Dome Game(s) • ${r.sos.smashCount} Smash Matchup(s)` : `${state.season} Bye: Week ${CURRENT_BYE_WEEKS[r.team] || '--'} • ${r.sos.smashCount} Smash Matchup(s)`;
    const subjectHTML = r.isTeamRow
      ? `<div class="player-cell"><img class="avatar" src="${teamLogoUrl(r.team)}" onerror="this.style.display='none'" /><div><div style="font-weight:800;font-size:14px;">${r.name} (${r.team})</div><div style="font-size:11px;color:var(--text-muted);">${envMeta}</div></div></div>`
      : `<div class="player-cell"><img class="avatar" src="${avatarUrl(r.player)}" onerror="this.style.display='none'" /><div><div style="font-weight:700;font-size:14px;"><img class="team-logo-sm" src="${teamLogoUrl(r.team)}" onerror="this.style.display='none'"/>${r.player.name}</div><div style="font-size:11px;color:var(--text-muted);">${r.player.position} #${r.player.posRank} (${r.team}) • ${r.player.seasonPpg.toFixed(1)} PPG • Model value ${r.player.baseValue}</div></div></div>`;

    const weekProjections = projectionInfo ? weeks.map(w => CURRENT_BYE_WEEKS[r.team] === w ? 0 : getSosPlayerWeekProjection(r.player, w, projectionInfo)) : [];
    const cellsHTML = weeks.map((w, index) => `<td>${renderSosCellHTML(r.team, w, pos, isPlayoffs, projectionInfo ? weekProjections[index] : false)}</td>`).join("");
    const projectionTotal = weekProjections.length && weekProjections.every(value => typeof value === "number") ? weekProjections.reduce((sum, value) => sum + value, 0) : null;
    const totalHTML = projectionTotal !== null ? `<div class="sos-proj-total">${projectionTotal.toFixed(1)} proj pts</div>` : "";
    tr.innerHTML = `
      <td style="font-weight:800;color:var(--text-muted);">#${idx + 1}</td>
      <td>${subjectHTML}</td>${cellsHTML}
      <td><div style="font-weight:800;font-size:13px;">DvP #${r.sos.avgRank.toFixed(1)}</div>${totalHTML}<div style="font-size:11px;color:var(--text-muted);">${r.sos.activeGames} Games${r.sos.hasBye ? ' (1 Bye)' : ''}${isPlayoffs ? ` • ${r.sos.domeCount} Dome` : ''}</div></td>
      <td><span class="badge ${r.sos.badgeCls}">${r.sos.grade}</span></td>
      ${showActionCol ? '<td><button class="btn-builder-action">Trade Target →</button></td>' : ''}`;
    if (showActionCol && r.player) tr.querySelector("button").onclick = () => targetPlayerFromSos(r.player.id, pos);
    tbody.appendChild(tr);
  });
}

function erf(x) {
  const s = x >= 0 ? 1 : -1; x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}

function computeHeadToHeadWinProb(scoreA, scoreB, numWeeks = 1) {
  const margin = (scoreA || 0) - (scoreB || 0);
  const sigma = 21.5 * Math.sqrt(numWeeks > 0 ? numWeeks : 1); // Below 1 is the share of a week still to play.
  const z = margin / sigma;
  if (isNaN(z) || Math.abs(margin) < 0.01) return 50.0;
  return Math.min(98.5, Math.max(1.5, 0.5 * (1 + erf(z / Math.sqrt(2))) * 100));
}

async function getPortfolioLeagueRosters(league) {
  const cacheKey = `${league.provider}:${league.leagueId}`;
  if (portfolioState.rostersByLeague.has(cacheKey)) return portfolioState.rostersByLeague.get(cacheKey);
  let rosters = [];
  if (league.provider === "espn") {
    rosters = (league.espnData?.teams || []).map(team => {
      const entries = team.roster?.entries || [];
      const mapped = entries.map(entry => ({
        playerId: getInternalPlayerIdFromEspn(entry.playerPoolEntry?.player || entry.player || {}),
        slot: Number(entry.lineupSlotId)
      })).filter(entry => entry.playerId);
      return {
        teamId: String(team.id), ownerId: String(team.owners?.[0] || ""),
        name: team.name || `${team.location || ""} ${team.nickname || ""}`.trim() || `Team ${team.id}`,
        rosterPositions: league.rosterPositions || [], scoringSettings: league.scoringSettings || {},
        waiverPriority: Number(team.waiverRank ?? team.waiverPriority) || null,
        players: mapped.map(entry => entry.playerId), starters: mapped.filter(entry => ![20, 21, 22].includes(entry.slot)).map(entry => entry.playerId)
      };
    });
  } else if (league.provider === "yahoo") {
      rosters = state.managers.map(manager => ({ teamId: String(manager.rosterId), ownerId: String(manager.ownerId || ""), name: manager.teamName, rosterPositions: league.rosterPositions || [], scoringSettings: league.scoringSettings || {}, waiverPriority: Number(manager.waiverPriority) || null, players: manager.players || [], starters: manager.starters || [] }));
  } else {
    const [rosterResponse, userResponse] = await Promise.all([
      fetchJson(`https://api.sleeper.app/v1/league/${league.leagueId}/rosters`),
      fetchJson(`https://api.sleeper.app/v1/league/${league.leagueId}/users`)
    ]);
    const userNames = Object.fromEntries((userResponse || []).map(user => [user.user_id, user.metadata?.team_name || user.display_name || "Team"]));
    rosters = (rosterResponse || []).map(roster => ({
      teamId: String(roster.roster_id), ownerId: String(roster.owner_id || ""),
      name: userNames[roster.owner_id] || `Team ${roster.roster_id}`,
      rosterPositions: league.rosterPositions || [], scoringSettings: league.scoringSettings || {},
      waiverPriority: Number(roster.settings?.waiver_position) || null,
      players: roster.players || [], starters: roster.starters || []
    }));
  }
  portfolioState.rostersByLeague.set(cacheKey, rosters);
  return rosters;
}

function readFaabStateForLeague(league) {
  const defaults = { budget: 100, weeksRemaining: 12, strategy: "balanced", claims: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(getFaabStorageKeyForLeague(league)) || "null");
    if (!saved || typeof saved !== "object") return defaults;
    return {
      budget: Number.isFinite(Number(saved.budget)) ? Math.max(0, Number(saved.budget)) : 100,
      weeksRemaining: Math.min(18, Math.max(1, Number(saved.weeksRemaining) || 12)),
      strategy: ["conservative", "balanced", "aggressive"].includes(saved.strategy) ? saved.strategy : "balanced",
      claims: Array.isArray(saved.claims) ? saved.claims : []
    };
  } catch { return defaults; }
}

function getPortfolioClaimDrop(roster, addPlayer, league = state.activeLeague) {
  const starters = new Set((roster.starters || []).map(String));
  const inactive = new Set([...(roster.reserve || []), ...(roster.taxi || [])].map(String));
  return (roster.players || []).map(id => state.players[id]).filter(player => {
    return player && !player.isPick && String(player.id) !== String(addPlayer.id) && !starters.has(String(player.id)) && !inactive.has(String(player.id)) && !getPlayerGameDayStatus(player).locked;
  }).flatMap(player => {
    const points = league?.isDemo || (league === state.activeLeague && !player.projectionScoringIssue) ? player.projectedPoints :
      scoreConfiguredStats(state.rawProj[player.id], league?.scoringSettings || {}, player.position, league?.provider).points;
    return points === null ? [] : [{ ...player, projectedPoints: points }];
  }).filter(player => canSuggestDrop(player, addPlayer, league)).sort((a, b) => a.projectedPoints - b.projectedPoints || Number(a.baseValue || 0) - Number(b.baseValue || 0))[0] || null;
}

function buildPortfolioClaimSuggestions(entries) {
  const playerPool = Object.values(state.players).filter(player => player && !player.isPick && player.isCurrentNfl && ["QB", "RB", "WR", "TE", "K", "DEF"].includes(player.position));
  const suggestions = [];
  entries.forEach(({ league, roster, rosters }) => {
    if (!league.isDemo && league === state.activeLeague && getScoringDecisionIssue(roster.players)) return;
    const saved = readFaabStateForLeague(league);
    const queued = saved.claims.reduce((sum, claim) => sum + Math.max(0, Number(claim.bid) || 0), 0);
    const requirements = getBasePositionSlotCounts(roster.rosterPositions || league.rosterPositions || []);
    const counts = { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DEF: 0 };
    const healthyCounts = { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DEF: 0 };
    (roster.players || []).forEach(id => {
      const player = state.players[id];
      const position = player?.position;
      if (Object.hasOwn(counts, position)) {
        counts[position]++;
        if (!["Out", "IR", "PUP", "Suspended", "Doubtful"].includes(player.injuryStatus) && player.byeWeek !== state.week) healthyCounts[position]++;
      }
    });
    const flexSlots = (roster.rosterPositions || league.rosterPositions || []).filter(slot => ["FLEX", "WR/RB", "W/R", "W/T", "REC_FLEX", "WR/TE", "W/R/T", "WRRB_FLEX"].includes(slot)).length;
    const healthySkillCount = (roster.players || []).map(id => state.players[id]).filter(player => player && ["RB", "WR", "TE"].includes(player.position) && !["Out", "IR", "PUP", "Suspended"].includes(player.injuryStatus) && player.byeWeek !== state.week).length;
    const baseSkillSlots = requirements.RB + requirements.WR + requirements.TE;
    const flexGap = flexSlots ? Math.max(0, baseSkillSlots + flexSlots - healthySkillCount) : 0;
    const owned = new Set(rosters.flatMap(item => item.players || []));
    const needs = ["QB", "RB", "WR", "TE", "K", "DEF"].flatMap(position => {
      const required = requirements[position] || 0;
      const gap = Math.max(0, required - healthyCounts[position]);
      return gap ? [{ position, score: 100 + gap * 20, gap, label: `${position} starter coverage short by ${gap}` }] : [];
    });
    if (flexGap) needs.push({ position: "FLEX", score: 65 + flexGap * 10, gap: flexGap, label: `Flexible starter coverage short by ${flexGap}` });
    if (!needs.length) {
      ["RB", "WR", "TE"].forEach(position => {
        if (counts[position] < (requirements[position] || 0) + 1) needs.push({ position, score: 25, gap: 0, label: `${position} depth` });
      });
    }
    const available = playerPool.filter(player => !owned.has(player.id) && Boolean(player.isDemo) === Boolean(league.isDemo) &&
      !isSidelined(player) && player.byeWeek !== state.week && !getPlayerGameDayStatus(player).locked &&
      (!player.importedLeagueKey || player.importedLeagueKey === getNewsletterLeagueKey(league))).flatMap(player => {
      const points = league.isDemo || (league === state.activeLeague && !player.projectionScoringIssue) ? player.projectedPoints :
        scoreConfiguredStats(state.rawProj[player.id], league.scoringSettings || {}, player.position, league.provider).points;
      return points === null ? [] : [{ ...player, projectedPoints: points,
        vorpScore: league.isDemo || league === state.activeLeague ? player.vorpScore : points - replacementPpg(player.position) }];
    });
    needs.forEach(need => {
      const candidates = available.filter(player => need.position === "FLEX" ? ["RB", "WR", "TE"].includes(player.position) : player.position === need.position)
        .sort((a, b) => Number(b.vorpScore || 0) - Number(a.vorpScore || 0) || Number(b.projectedPoints || 0) - Number(a.projectedPoints || 0));
      const player = candidates.find(candidate => !saved.claims.some(claim => String(claim.playerId) === String(candidate.id)));
      if (!player) return;
      const drop = getPortfolioClaimDrop(roster, player, league);
      if (!drop && !need.gap) return; // Depth is not worth a player you would rather keep.
      const waiverRank = Number(roster.waiverPriority) || 0;
      const waiverRankBonus = waiverRank > 0 && waiverRank <= rosters.length ? (rosters.length - waiverRank + 1) * 2 : 0;
      suggestions.push({
        league, roster, player, drop, need, priority: need.score + Number(player.vorpScore || 0) + waiverRankBonus,
        waiverPriority: waiverRank || null,
        bid: estimateFaabBid(player, saved.budget, queued, saved.strategy, saved.weeksRemaining),
        leagueIndex: state.leagues.indexOf(league)
      });
    });
  });
  return suggestions.sort((a, b) => b.priority - a.priority).slice(0, 12);
}

async function renderPortfolioClaimPlan(forceRefresh = false) {
  const container = document.getElementById("portfolioClaimPlan");
  const meta = document.getElementById("portfolioClaimMeta");
  if (!container) return;
  if (!state.leagues.length) {
    container.innerHTML = `<div class="draft-empty">Connect leagues to compare waiver needs and budgets.</div>`;
    if (meta) meta.textContent = "No connected leagues.";
    return;
  }
  if (forceRefresh) portfolioState.rostersByLeague.clear();
  const results = await Promise.all(state.leagues.map(async league => {
    try { return { league, rosters: await getPortfolioLeagueRosters(league) }; }
    catch { return { league, rosters: [] }; }
  }));
  const entries = results.flatMap(({ league, rosters }) => {
    const cacheKey = `${league.provider}:${league.leagueId}`;
    const preferred = (league.provider === "sleeper" && rosters.find(roster => roster.ownerId === String(state.userId))) || rosters[0];
    const selectedId = state.portfolioRosterSelections[cacheKey] || preferred?.teamId;
    const roster = rosters.find(item => item.teamId === selectedId);
    return roster ? [{ league, roster, rosters }] : [];
  });
  const suggestions = buildPortfolioClaimSuggestions(entries);
  if (meta) meta.textContent = `${entries.length} tracked rosters · ${suggestions.length} locally queued opportunities · player availability checked per league`;
  container.innerHTML = suggestions.length ? suggestions.map(item => {
    const queued = readFaabStateForLeague(item.league).claims.some(claim => String(claim.playerId) === String(item.player.id));
    const faabRemaining = Math.max(0, readFaabStateForLeague(item.league).budget - readFaabStateForLeague(item.league).claims.reduce((sum, claim) => sum + Math.max(0, Number(claim.bid) || 0), 0));
    const waiverLabel = item.waiverPriority ? `Waiver #${item.waiverPriority}` : "Waiver priority unavailable";
    return `<article class="portfolio-claim-group"><div class="portfolio-claim-group-heading"><strong>${draftEscapeHtml(item.league.name)} · ${draftEscapeHtml(item.roster.name)}</strong><span>${draftEscapeHtml(waiverLabel)} · $${faabRemaining} FAAB · ${draftEscapeHtml(item.need.label)}</span></div><div class="portfolio-claim-row">${renderPlayerProfile(item.player, `${Number(item.player.projectedPoints || 0).toFixed(1)} projected · +${Number(item.player.vorpScore || 0).toFixed(1)} VORP`)}<span class="portfolio-claim-drop">${item.drop ? `Drop candidate: ${draftEscapeHtml(item.drop.name)} (${Number(item.drop.projectedPoints || 0).toFixed(1)} projected)` : "Nobody on your bench is worth dropping for them"}</span><button type="button" class="btn-builder-action" data-portfolio-claim="${draftEscapeHtml(item.player.id)}" data-portfolio-league="${item.leagueIndex}" data-portfolio-drop="${draftEscapeHtml(item.drop?.id || "")}" data-portfolio-bid="${item.bid}" ${queued ? "disabled" : ""}>${queued ? "Already queued" : `Queue $${item.bid}`}</button></div></article>`;
  }).join("") : `<div class="draft-empty">No verified claim suggestions match your tracked rosters. Missing scoring inputs can exclude candidates; review scoring coverage before assuming there are no useful pickups.</div>`;
}

function queuePortfolioFaabClaim(button) {
  const league = state.leagues[parseInt(button.dataset.portfolioLeague, 10)];
  const player = state.players[button.dataset.portfolioClaim];
  if (!league || !player) return;
  const key = getFaabStorageKeyForLeague(league);
  const saved = readFaabStateForLeague(league);
  if (saved.claims.some(claim => String(claim.playerId) === String(player.id))) return;
  saved.claims.push({
    playerId: player.id, playerName: player.name, position: player.position,
    bid: Math.min(Math.max(0, Number(button.dataset.portfolioBid) || 0), Math.max(0, saved.budget - saved.claims.reduce((sum, claim) => sum + Math.max(0, Number(claim.bid) || 0), 0))),
    dropPlayerId: button.dataset.portfolioDrop || "", dropPlayerName: state.players[button.dataset.portfolioDrop]?.name || "",
    dropProjection: Number(state.players[button.dataset.portfolioDrop]?.projectedPoints) || 0,
    dropChoiceSet: true, status: "queued", queuedWeek: state.week
  });
  try { localStorage.setItem(key, JSON.stringify(saved)); } catch {}
  if (getFaabStorageKeyForLeague() === key) {
    faabState.loadedKey = "";
    loadFaabState();
    renderFaabPlanner();
  }
  void renderPortfolioClaimPlan();
}

function populateHistorySeasonOptions() {
  const select = document.getElementById("historySeason");
  if (!select) return;
  const current = Number(state.activeLeague?.season || state.season || new Date().getFullYear());
  const selected = select.value || String(current - 1);
  const firstYear = Math.max(2017, current - 8);
  const seasons = state.activeLeague?.provider === "yahoo"
    ? [current]
    : Array.from({ length: current - firstYear + 1 }, (_, index) => current - index);
  select.innerHTML = seasons
    .map(year => `<option value="${year}">${year}</option>`).join("");
  if (seasons.some(year => String(year) === selected)) select.value = selected;
  else select.value = String(seasons[0]);
}

function renderHistoricalRows(rows) {
  state.historicalRows = rows;
  const table = document.getElementById("historyTable");
  if (!table) return;
  table.innerHTML = `<thead><tr><th>Season</th><th style="text-align:left;">League</th><th style="text-align:left;">Manager</th><th>Record</th><th>Points For</th><th>Points Against</th></tr></thead><tbody></tbody>`;
  const body = table.querySelector("tbody");
  body.innerHTML = rows.length ? rows.sort((a, b) => (b.wins - a.wins) || (b.pointsFor - a.pointsFor)).map(row =>
    `<tr><td>${draftEscapeHtml(row.season)}</td><td>${draftEscapeHtml(row.leagueName)}</td><td>${draftEscapeHtml(row.manager)}</td><td>${row.wins}-${row.losses}${row.ties ? `-${row.ties}` : ""}</td><td>${Number(row.pointsFor || 0).toFixed(1)}</td><td>${Number(row.pointsAgainst || 0).toFixed(1)}</td></tr>`
  ).join("") : `<tr><td colspan="6" class="draft-empty">No standings found for this season.</td></tr>`;
}

async function loadHistoricalSeason() {
  const year = String(document.getElementById("historySeason")?.value || "");
  const meta = document.getElementById("historyMeta");
  if (!year || !state.leagues.length) { if (meta) meta.textContent = "Connect an account before browsing historical seasons."; return; }
  if (meta) meta.textContent = `Loading ${year} standings...`;
  try {
    const rows = [];
    if (state.provider === "sleeper" && state.userId) {
      const leagues = await fetchJson(`https://api.sleeper.app/v1/user/${state.userId}/leagues/nfl/${year}`);
      const histories = await Promise.all((leagues || []).map(async league => {
        const [rosters, users] = await Promise.all([
          fetchJson(`https://api.sleeper.app/v1/league/${league.league_id}/rosters`),
          fetchJson(`https://api.sleeper.app/v1/league/${league.league_id}/users`)
        ]);
        const names = Object.fromEntries((users || []).map(user => [user.user_id, user.metadata?.team_name || user.display_name || "Manager"]));
        return (rosters || []).map(roster => {
          const settings = roster.settings || {};
          return {
            season: year, leagueName: league.name || `League ${league.league_id}`,
            manager: names[roster.owner_id] || `Team ${roster.roster_id}`,
            wins: Number(settings.wins) || 0, losses: Number(settings.losses) || 0, ties: Number(settings.ties) || 0,
            pointsFor: Number(settings.fpts || 0) + Number(settings.fpts_decimal || 0) / 100,
            pointsAgainst: Number(settings.fpts_against || 0) + Number(settings.fpts_against_decimal || 0) / 100
          };
        });
      }));
      histories.forEach(items => rows.push(...items));
    } else if (state.provider === "espn") {
      const histories = await Promise.all(state.leagues.map(async league => {
        try {
          const data = await fetchEspnLeague(league.leagueId, year);
          const memberNames = Object.fromEntries((data.members || []).map(member => [String(member.id), member.displayName || member.firstName || "Manager"]));
          return (data.teams || []).map(team => {
            const record = team.record?.overall || {};
            return {
              season: year, leagueName: data.settings?.name || league.name,
              manager: (team.owners || []).map(owner => memberNames[String(owner)] || "Manager").join(", "),
              wins: Number(record.wins) || 0, losses: Number(record.losses) || 0, ties: Number(record.ties) || 0,
              pointsFor: Number(record.pointsFor ?? team.points) || 0, pointsAgainst: Number(record.pointsAgainst ?? team.pointsAgainst) || 0
            };
          });
        } catch { return []; }
      }));
      histories.forEach(items => rows.push(...items));
    } else if (state.provider === "yahoo" && year === String(state.activeLeague?.season)) {
      rows.push(...state.managers.map(manager => ({
        season: year, leagueName: state.activeLeague.name, manager: manager.teamName,
        wins: manager.wins, losses: manager.losses, ties: manager.ties || 0, pointsFor: manager.pf, pointsAgainst: manager.pa
      })));
    }
    renderHistoricalRows(rows);
    if (meta) meta.textContent = `${rows.length} manager season record${rows.length === 1 ? "" : "s"} · ${year}`;
  } catch (error) {
    if (meta) meta.textContent = `Could not load ${year} history: ${error.message}`;
    renderHistoricalRows([]);
  }
}

function getNormalizedCurrentMatchups() {
  if (!state.activeLeague) return [];
  if (state.activeLeague.provider === "espn") {
    return (state.currentMatchups || []).map((matchup, index) => {
      const home = matchup.home || {}, away = matchup.away || {};
      const homeId = String(home.teamId ?? home.id ?? ""), awayId = String(away.teamId ?? away.id ?? "");
      const homeManager = state.managers.find(manager => String(manager.rosterId) === homeId);
      const awayManager = state.managers.find(manager => String(manager.rosterId) === awayId);
      return {
        id: String(matchup.id || matchup.matchupPeriodId || index), homeId, awayId,
        homeName: homeManager?.teamName || `Team ${homeId}`, awayName: awayManager?.teamName || `Team ${awayId}`,
        homeScore: Number(home.totalPoints ?? home.points) || 0, awayScore: Number(away.totalPoints ?? away.points) || 0
      };
    }).filter(matchup => matchup.homeId && matchup.awayId);
  }
  if (state.activeLeague.provider === "yahoo") {
    return (state.currentMatchups || []).map((matchup, index) => ({
      id: String(matchup.id || index), homeId: String(matchup.homeId || matchup.home?.teamId || ""),
      awayId: String(matchup.awayId || matchup.away?.teamId || ""),
      homeName: matchup.homeName || matchup.home?.name || "Home team", awayName: matchup.awayName || matchup.away?.name || "Away team",
      homeScore: Number(matchup.homeScore ?? matchup.home?.points) || 0, awayScore: Number(matchup.awayScore ?? matchup.away?.points) || 0
    })).filter(matchup => matchup.homeId && matchup.awayId);
  }
  const groups = new Map();
  (state.currentMatchups || []).forEach(matchup => {
    if (matchup.matchup_id === undefined || matchup.matchup_id === null) return;
    if (!groups.has(String(matchup.matchup_id))) groups.set(String(matchup.matchup_id), []);
    groups.get(String(matchup.matchup_id)).push(matchup);
  });
  return [...groups.entries()].filter(([, teams]) => teams.length >= 2).map(([id, teams]) => {
    const home = teams[0], away = teams[1];
    const managerFor = rosterId => state.managers.find(manager => String(manager.rosterId) === String(rosterId));
    return {
      id, homeId: String(home.roster_id), awayId: String(away.roster_id),
      homeName: managerFor(home.roster_id)?.teamName || `Team ${home.roster_id}`,
      awayName: managerFor(away.roster_id)?.teamName || `Team ${away.roster_id}`,
      homeScore: Number(home.points) || 0, awayScore: Number(away.points) || 0
    };
  });
}

function renderWeeklyLeagueReport() {
  const content = document.getElementById("weeklyReportContent");
  const meta = document.getElementById("weeklyReportMeta");
  if (!state.activeLeague || !state.managers.length) {
    if (content) content.innerHTML = `<p>Connect a league to generate this week's report.</p>`;
    return null;
  }
  const games = getNormalizedCurrentMatchups();
  const leader = [...state.managers].sort((a, b) => (b.wins - a.wins) || (b.pf - a.pf))[0];
  const scores = games.flatMap(game => [{ name: game.homeName, score: game.homeScore }, { name: game.awayName, score: game.awayScore }]);
  const topScore = scores.filter(item => item.score > 0).sort((a, b) => b.score - a.score)[0];
  const closest = [...games].filter(game => game.homeScore > 0 || game.awayScore > 0).sort((a, b) => Math.abs(a.homeScore - a.awayScore) - Math.abs(b.homeScore - b.awayScore))[0];
  const actions = buildWeeklyRecommendations().length;
  const lines = [
    `${state.activeLeague.name} · Week ${state.week} Report`,
    `${state.activeLeague.season} season · ${state.managers.length} managers`,
    leader ? `Standings leader: ${leader.teamName} (${leader.wins}-${leader.losses}, ${leader.pf.toFixed(1)} points for).` : "Standings are not available.",
    topScore ? `Top score so far: ${topScore.name} with ${topScore.score.toFixed(1)} points.` : "Matchup scores are not available yet.",
    closest ? `Closest matchup so far: ${closest.homeName} ${closest.homeScore.toFixed(1)} – ${closest.awayScore.toFixed(1)} ${closest.awayName}.` : "No scored matchups are available yet.",
    `${actions} roster actions are available for the selected team.`
  ];
  const report = { title: `${state.activeLeague.name} Week ${state.week}`, lines, managers: [...state.managers].sort((a, b) => (b.wins - a.wins) || (b.pf - a.pf)).slice(0, 12), games };
  state.weeklyReportText = lines.join("\n");
  if (content) content.innerHTML = `<h4>${draftEscapeHtml(report.title)}</h4><ul>${lines.slice(2).map(line => `<li>${draftEscapeHtml(line)}</li>`).join("")}</ul>`;
  if (meta) meta.textContent = `Generated ${new Date().toLocaleString()} · scores reflect the last provider sync`;
  return report;
}

async function copyWeeklyLeagueReport() {
  const report = renderWeeklyLeagueReport();
  if (!report) return;
  try {
    await navigator.clipboard.writeText(state.weeklyReportText);
    setStatus("Weekly recap copied.");
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = state.weeklyReportText; document.body.appendChild(textarea); textarea.select();
    try { document.execCommand("copy"); } catch {}
    textarea.remove(); setStatus("Weekly recap ready to paste.");
  }
}

function downloadLeagueHome() {
  const report = renderWeeklyLeagueReport();
  if (!report) return;
  const standings = report.managers.map(manager => `<tr><td>${draftEscapeHtml(manager.teamName)}</td><td>${manager.wins}-${manager.losses}</td><td>${Number(manager.pf || 0).toFixed(1)}</td><td>${Number(manager.pa || 0).toFixed(1)}</td></tr>`).join("");
  const games = report.games.map(game => `<li>${draftEscapeHtml(game.homeName)} ${game.homeScore.toFixed(1)} – ${game.awayScore.toFixed(1)} ${draftEscapeHtml(game.awayName)}</li>`).join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${draftEscapeHtml(report.title)}</title><style>body{font:16px system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 20px;color:#17211c}h1{font-size:30px}p,li{line-height:1.6;color:#53615a}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{text-align:left;padding:10px;border-bottom:1px solid #d8e0dc}th{background:#eff4f1}</style></head><body><h1>${draftEscapeHtml(report.title)}</h1><ul>${report.lines.slice(2).map(line => `<li>${draftEscapeHtml(line)}</li>`).join("")}</ul><h2>Current matchups</h2><ul>${games || "<li>No scores available</li>"}</ul><h2>Standings</h2><table><thead><tr><th>Manager</th><th>Record</th><th>PF</th><th>PA</th></tr></thead><tbody>${standings}</tbody></table><p>Generated by Fantasy Front Office.</p></body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const link = document.createElement("a");
  link.href = url; link.download = `${state.activeLeague.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-week-${state.week}-home.html`;
  link.click(); URL.revokeObjectURL(url);
}

function getNewsletterLeagueKey(league = state.activeLeague) {
  if (!league) return "";
  return `${league.provider}:${league.leagueId}:${league.season}`;
}

function getNewsletterArchive() {
  try {
    const archive = JSON.parse(localStorage.getItem("fantasy-front-office:newsletter:v1") || "{}");
    return archive && typeof archive === "object" ? archive : {};
  } catch { return {}; }
}

function getNewsletterStandingsMovement(league, standings) {
  const archive = getNewsletterArchive()[getNewsletterLeagueKey(league)] || {};
  const previous = Object.values(archive).filter(issue => String(issue.season) === String(league.season) && Number(issue.week) < Number(state.week))
    .sort((a, b) => Number(b.week) - Number(a.week))[0];
  if (!previous?.standings?.length) return { previousWeek: null, movers: [], text: "Standings movement starts after a prior weekly issue is saved." };
  const previousRanks = new Map(previous.standings.map((team, index) => [team.teamName, index + 1]));
  const movers = standings.map((team, index) => ({ teamName: team.teamName, movement: (previousRanks.get(team.teamName) || index + 1) - (index + 1) }))
    .filter(team => team.movement !== 0).sort((a, b) => b.movement - a.movement).slice(0, 3);
  return {
    previousWeek: Number(previous.week), movers,
    text: movers.length ? movers.map(team => `${team.teamName} ${team.movement > 0 ? `up ${team.movement}` : `down ${Math.abs(team.movement)}`} spot${Math.abs(team.movement) === 1 ? "" : "s"}`).join(" · ") : `No rank changes since Week ${previous.week}.`
  };
}

function buildNewsletterNextWeekWatch(manager) {
  const nextWeek = Number(state.week) + 1;
  if (!manager || nextWeek > 18) return ["No regular-season week remains to preview."];
  const roster = (manager.players || []).map(id => state.players[id]).filter(Boolean);
  const watch = [];
  roster.forEach(player => {
    if (player.byeWeek === nextWeek) watch.push({ priority: 100, text: `${player.name} is on bye in Week ${nextWeek}.` });
    else if (["Out", "IR", "PUP", "Suspended", "Doubtful", "Questionable"].includes(player.injuryStatus)) watch.push({ priority: 90, text: `${player.name} is ${player.injuryStatus}; recheck before Week ${nextWeek}.` });
  });
  const schedules = roster.map(player => {
    const team = normalizeTeamCode(player.team);
    const game = CURRENT_NFL_SCHEDULE[team]?.[nextWeek];
    if (!game) return null;
    const position = ["QB", "RB", "WR", "TE", "DEF"].includes(player.position) ? player.position : "WR";
    const rank = CURRENT_DVP_RANKS[position]?.[game.opp];
    return { player, opponent: game.opp, rank: Number(rank) || 0 };
  }).filter(Boolean).sort((a, b) => b.rank - a.rank).slice(0, 2);
  schedules.forEach(({ player, opponent, rank }) => watch.push({ priority: 35 + rank, text: `${player.name} faces ${opponent} in Week ${nextWeek}${rank ? ` · matchup rank ${rank}` : ""}.` }));
  return watch.sort((a, b) => b.priority - a.priority).slice(0, 4).map(item => item.text).length
    ? watch.sort((a, b) => b.priority - a.priority).slice(0, 4).map(item => item.text)
    : [`Check ${manager.teamName}'s Week ${nextWeek} byes and injury status before setting the lineup.`];
}

const leaguePlayoffGames = new Map();
function getRecapGames(league = state.activeLeague) {
  const key = getLeagueRecordsKey(league);
  return [...(leagueRecordsCache.get(key)?.games || []), ...(leaguePlayoffGames.get(key) || [])];
}
let recapWeek = { league: "", week: null };
function getRecapWeek(league, games) {
  return recapWeek.league === getLeagueRecordsKey(league) && games.some(game => game.week === recapWeek.week) ? recapWeek.week : null;
}

// The story for the open league: the week picked in the recap, or the latest completed one.
function getRecapStory() {
  const league = state.activeLeague;
  const games = league ? getRecapGames(league) : [];
  if (!games.length) return null;
  const managers = new Map(state.managers.map(manager => [String(manager.rosterId), splitTeamLabel(manager)[0]]));
  const latest = Math.max(...games.map(game => game.week));
  const week = getRecapWeek(league, games) ?? latest;
  const showNext = week === latest && Number(state.week) === week + 1 && state.currentMatchupsKey === getCurrentMatchupScoreKey();
  const selected = state.managers[Number(document.getElementById("teamSelect")?.value || "0")];
  return window.FFORecap.build({
    games, week, teamId: selected?.rosterId ?? null, name: id => managers.get(String(id)) || `Team ${id}`,
    next: showNext ? getNormalizedCurrentMatchups().filter(game => managers.has(String(game.homeId)) && managers.has(String(game.awayId))) : []
  });
}

function renderRecapStory(story) {
  if (!story) return "";
  const esc = draftEscapeHtml;
  return `<section class="recap-story"><h4>${esc(story.headline)}</h4><p>${esc(story.lead)}</p>
    ${story.yours ? `<p class="recap-yours"><b>Your week.</b> ${esc(story.yours)}</p>` : ""}
    <h5>Scores</h5><ul>${story.games.map(game => `<li>${esc(game.text)}</li>`).join("")}</ul>
    ${story.stories.length ? `<h5>Storylines</h5>${story.stories.map(item => `<p><b>${esc(item.title)}.</b> ${esc(item.text)}</p>`).join("")}` : ""}
    ${story.upNext.length ? `<h5>Next up</h5><ul>${story.upNext.map(item => `<li>${esc(item.text)}</li>`).join("")}</ul>` : ""}
    <div class="recap-share"><button type="button" class="connect-button" data-recap-share-text>Share story</button><button type="button" class="btn-builder-action" data-share-card="recap">Share as image</button></div>
    <p class="comparison-note" role="status" data-recap-share-status></p></section>`;
}

document.addEventListener("click", async event => {
  if (!event.target.closest("[data-recap-share-text]")) return;
  const story = getRecapStory();
  if (!story) return;
  const text = window.FFORecap.toText(story, state.activeLeague.name);
  const status = document.querySelector("[data-recap-share-status]");
  try {
    if (navigator.share) { await navigator.share({ text }); status.textContent = "Shared."; }
    else { await navigator.clipboard.writeText(text); status.textContent = "Copied. Paste it in your group chat."; }
  } catch (error) {
    if (error?.name !== "AbortError") status.textContent = "Sharing was blocked by the browser. Try Share as image.";
  }
});

function buildLeagueNewsletterIssue() {
  const league = state.activeLeague;
  if (!league || !state.managers.length) return null;
  const record = leagueRecordsCache.get(getLeagueRecordsKey(league));
  const completed = getRecapGames(league);
  const latestWeek = completed.length ? getRecapWeek(league, completed) ?? Math.max(...completed.map(game => game.week)) : null;
  const recent = completed.filter(game => game.week === latestWeek);
  const name = id => state.managers.find(manager => String(manager.rosterId) === String(id))?.teamName || `Team ${id}`;
  const games = recent.map(game => ({ ...game, homeName: name(game.homeId), awayName: name(game.awayId) }));
  const report = FFORecords.summarize(recent);
  const standings = [...state.managers].sort((a, b) => (b.wins - a.wins) || (b.pf - a.pf)).slice(0, 12).map(manager => ({
    teamName: manager.teamName, record: `${manager.wins}-${manager.losses}${manager.ties ? `-${manager.ties}` : ""}`,
    pointsFor: Number(manager.pf) || 0, pointsAgainst: Number(manager.pa) || 0
  }));
  const standingsMovement = getNewsletterStandingsMovement(league, standings);
  const summary = [];
  if (report.highest) summary.push(`Week ${latestWeek} top score: ${name(report.highest.teamId)} · ${report.highest.points.toFixed(1)} pts.`);
  if (report.closest) {
    const game = report.closest.game;
    summary.push(`Narrowest decided game: ${name(game.homeId)} ${game.homeScore.toFixed(1)} vs ${name(game.awayId)} ${game.awayScore.toFixed(1)} · ${report.closest.margin.toFixed(1)}-pt margin.`);
  } else if (report.ties) summary.push(`${report.ties} tied matchup${report.ties === 1 ? "" : "s"} in Week ${latestWeek}.`);
  const selectedManager = state.managers[Number(document.getElementById("teamSelect")?.value || "0")];
  const scores = recent.flatMap(game => [{ id: String(game.homeId), points: game.homeScore }, { id: String(game.awayId), points: game.awayScore }]);
  const selectedScore = scores.find(score => score.id === String(selectedManager?.rosterId));
  if (selectedScore && scores.length > 1) {
    const others = scores.filter(score => score.id !== selectedScore.id);
    summary.push(`Your Week ${latestWeek}: ${selectedScore.points.toFixed(1)} pts · outscored ${others.filter(score => score.points < selectedScore.points).length} of ${others.length} other scored teams${others.some(score => score.points === selectedScore.points) ? ` · tied ${others.filter(score => score.points === selectedScore.points).length}` : ""}.`);
  }
  if (!summary.length) summary.push("No completed results loaded yet. Live scores and projections are not treated as final results.");
  const source = `${state.workspaceSnapshot ? "Saved snapshot · " : ""}${league.isDemo ? "Fictional demo · " : ""}${record ? `${record.source} · ${record.coverage}${record.errors.length ? ` Incomplete: ${record.errors.join(" | ")}` : ""}` : "Completed results unavailable."}`;
  return {
    id: `${league.season}-week-${state.week}`, leagueKey: getNewsletterLeagueKey(league),
    leagueName: league.name, season: String(league.season), week: state.week,
    title: `${league.name} · Week ${state.week}`, generatedAt: new Date().toISOString(),
    summary: summary.slice(0, 3), games, standings, actions: [], nextWeekWatch: [], source, recapVersion: 2,
    coverageLabel: `${league.isDemo ? "Fictional demo · " : ""}${state.workspaceSnapshot ? "Saved snapshot · " : ""}${record?.errors.length ? "Partial results · " : ""}${latestWeek === null ? "No completed scores" : `Week ${latestWeek} · ${games.length} loaded final${games.length === 1 ? "" : "s"}`}`,
    standingsMovement: { previousWeek: standingsMovement.previousWeek, movers: standingsMovement.movers }
  };
}

function newsletterIssueText(issue) {
  return [
    issue.title, `${issue.season} season · Generated ${new Date(issue.generatedAt).toLocaleString()}`,
    "", "LEAGUE RECAP", ...issue.summary.slice(0, 3),
    "", issue.source || "Archived legacy issue; results may have been in progress.",
    "", "Fantasy Front Office"
  ].join("\n");
}

function renderNewsletterIssue(issue, isSaved = false) {
  const content = document.getElementById("leagueNewsletterContent");
  const status = document.getElementById("newsletterStatus");
  if (!content || !issue) return;
  const games = issue.games.length ? issue.games.map(game => {
    return `<li><div><strong>${draftEscapeHtml(game.homeName)}</strong><span>${game.homeScore.toFixed(1)}</span></div><div><strong>${draftEscapeHtml(game.awayName)}</strong><span>${game.awayScore.toFixed(1)}</span></div><small>${issue.recapVersion === 2 ? `Week ${game.week} · Final` : "Archived score; final status unverified"}</small></li>`;
  }).join("") : `<li class="newsletter-empty">Matchups are not available for this week.</li>`;
  const standings = issue.standings.map((team, index) => `<tr><td>${index + 1}</td><td>${draftEscapeHtml(team.teamName)}</td><td>${draftEscapeHtml(team.record)}</td><td>${team.pointsFor.toFixed(1)}</td><td>${team.pointsAgainst.toFixed(1)}</td></tr>`).join("");
  content.innerHTML = `<p class="comparison-note">${draftEscapeHtml(issue.coverageLabel || "Legacy archive · final status unverified")}${isSaved ? " · archived" : ""}</p>${isSaved ? "" : renderRecapStory(getRecapStory())}<section class="newsletter-brief"${!isSaved && getRecapStory() ? " hidden" : ""}><ul>${issue.summary.slice(0, 3).map(line => `<li>${draftEscapeHtml(line)}</li>`).join("")}</ul></section><details class="gm-secondary"><summary>Scores, standings &amp; source</summary><p class="comparison-note">${draftEscapeHtml(issue.source || "Archived legacy issue; final scores were not verified.")}</p><ol class="newsletter-games">${games}</ol><p class="comparison-note">Loaded standings, ordered by wins then points for; provider tiebreakers may differ.</p><div class="table-wrap"><table class="newsletter-standings"><thead><tr><th>#</th><th>Team</th><th>Record</th><th>PF</th><th>PA</th></tr></thead><tbody>${standings}</tbody></table></div></details>`;
  if (status) status.textContent = isSaved ? `Viewing archived Week ${issue.week} · ${issue.season}.` : "Current recap. Save to keep a copy; update after syncing your league.";
}

function renderLeagueNewsletter() {
  const leagueSelect = document.getElementById("newsletterLeagueSelect");
  const archiveSelect = document.getElementById("newsletterArchiveSelect");
  const badge = document.getElementById("newsletterLeagueBadge");
  if (!leagueSelect || !archiveSelect) return;
  const previousLeague = leagueSelect.value;
  leagueSelect.innerHTML = state.leagues.map((league, index) => `<option value="${index}">${draftEscapeHtml(league.name)} · ${draftEscapeHtml(league.season)}</option>`).join("");
  if (!state.activeLeague || !state.leagues.length) {
    leagueSelect.innerHTML = `<option value="">Connect a league first</option>`;
    archiveSelect.innerHTML = `<option value="">No saved issues</option>`;
    if (badge) badge.textContent = "No league selected";
    document.getElementById("leagueNewsletterContent").innerHTML = `<p>Connect a league to generate its weekly edition.</p>`;
    document.getElementById("newsletterStatus").textContent = "Connect a league to generate its weekly edition.";
    return;
  }
  const activeIndex = state.leagues.indexOf(state.activeLeague);
  leagueSelect.value = previousLeague === String(activeIndex) ? previousLeague : String(activeIndex);
  if (badge) badge.textContent = state.activeLeague.name;
  const weekSelect = document.getElementById("recapWeekSelect");
  const recapGames = getRecapGames();
  const recapWeeks = window.FFORecap.weeks(recapGames);
  document.getElementById("recapWeekLabel").hidden = recapWeeks.length < 2;
  weekSelect.innerHTML = recapWeeks.map(week => `<option value="${week}">Week ${week}</option>`).join("");
  if (recapWeeks.length) weekSelect.value = String(getRecapWeek(state.activeLeague, recapGames) ?? recapWeeks[0]);
  const archive = getNewsletterArchive();
  const leagueKey = getNewsletterLeagueKey();
  const savedIssues = Object.values(archive[leagueKey] || {}).sort((a, b) => (Number(b.week) - Number(a.week)) || String(b.generatedAt).localeCompare(String(a.generatedAt)));
  const previousIssue = archiveSelect.value;
  archiveSelect.innerHTML = `<option value="current">Current week · ${state.week}</option>${savedIssues.map(issue => `<option value="${draftEscapeHtml(issue.id)}">Saved · ${draftEscapeHtml(issue.season)} W${draftEscapeHtml(issue.week)}</option>`).join("")}`;
  const selectedIssue = savedIssues.find(issue => issue.id === previousIssue);
  archiveSelect.value = selectedIssue ? previousIssue : "current";
  if (archiveSelect.value === "current") renderNewsletterIssue(buildLeagueNewsletterIssue());
  else renderNewsletterIssue(selectedIssue, true);
  const meta = document.getElementById("newsletterArchiveMeta");
  if (meta) meta.textContent = `${savedIssues.length} saved issue${savedIssues.length === 1 ? "" : "s"} for ${state.activeLeague.name}.`;
}

function getSelectedNewsletterIssue() {
  const select = document.getElementById("newsletterArchiveSelect");
  if (!state.activeLeague || !select || select.value === "current") return buildLeagueNewsletterIssue();
  const archive = getNewsletterArchive();
  return archive[getNewsletterLeagueKey()]?.[select.value] || buildLeagueNewsletterIssue();
}

function saveNewsletterIssue() {
  const issue = buildLeagueNewsletterIssue();
  if (!issue) return;
  const archive = getNewsletterArchive();
  if (!archive[issue.leagueKey]) archive[issue.leagueKey] = {};
  archive[issue.leagueKey][issue.id] = issue;
  try { localStorage.setItem("fantasy-front-office:newsletter:v1", JSON.stringify(archive)); }
  catch (error) {
    document.getElementById("newsletterStatus").textContent = `Recap could not be saved: ${error.message}`;
    return;
  }
  renderLeagueNewsletter();
  const select = document.getElementById("newsletterArchiveSelect");
  if (select) select.value = issue.id;
  renderNewsletterIssue(issue, true);
  document.getElementById("newsletterStatus").textContent = `Week ${issue.week} saved to ${issue.leagueName}'s newsletter archive.`;
}

async function copyNewsletterIssue() {
  const issue = getSelectedNewsletterIssue();
  if (!issue) return;
  const text = newsletterIssueText(issue);
  try { await navigator.clipboard.writeText(text); }
  catch {
    const textarea = document.createElement("textarea");
    textarea.value = text; document.body.appendChild(textarea); textarea.select();
    try {
      if (!document.execCommand("copy")) throw new Error("Clipboard access was denied.");
    } catch (error) {
      document.getElementById("newsletterStatus").textContent = `Recap could not be copied: ${error.message}`;
      return;
    } finally { textarea.remove(); }
  }
  document.getElementById("newsletterStatus").textContent = "Recap copied as text.";
}

function downloadNewsletterIssue() {
  const issue = getSelectedNewsletterIssue();
  if (!issue) return;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${draftEscapeHtml(issue.title)}</title><style>body{font:16px system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 20px;line-height:1.6}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}</style></head><body><pre>${draftEscapeHtml(newsletterIssueText(issue))}</pre></body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const link = document.createElement("a");
  link.href = url; link.download = `${issue.leagueName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-week-${issue.week}-newsletter.html`;
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  document.getElementById("newsletterStatus").textContent = "Recap HTML downloaded.";
}

function getPickemStorageKey() {
  return `fantasy-pickem-v1:${state.activeLeague?.provider || state.provider}:${state.activeLeague?.leagueId || "none"}:${state.activeLeague?.season || state.season}:${state.week}`;
}

function renderPickemChallenge() {
  const matchupSelect = document.getElementById("pickemMatchup"), winnerSelect = document.getElementById("pickemWinner");
  const status = document.getElementById("pickemStatus"), historyEl = document.getElementById("pickemHistory");
  if (!matchupSelect || !winnerSelect || !status || !historyEl) return;
  const games = getNormalizedCurrentMatchups();
  const key = getPickemStorageKey(), historyKey = `${key.split(":").slice(0, 3).join(":")}:history`;
  let saved = null, history = [];
  try { saved = JSON.parse(localStorage.getItem(key) || "null"); history = JSON.parse(localStorage.getItem(historyKey) || "[]"); } catch {}
  const priorMatchup = matchupSelect.value || saved?.matchupId || "";
  matchupSelect.innerHTML = games.length ? games.map(game => `<option value="${draftEscapeHtml(game.id)}">${draftEscapeHtml(game.homeName)} vs ${draftEscapeHtml(game.awayName)}</option>`).join("") : `<option value="">No matchup data loaded</option>`;
  if (games.some(game => game.id === priorMatchup)) matchupSelect.value = priorMatchup;
  const selectedGame = games.find(game => game.id === matchupSelect.value);
  if (selectedGame) {
    const priorWinner = winnerSelect.value || (saved?.matchupId === selectedGame.id ? saved.winnerId : "");
    winnerSelect.innerHTML = `<option value="${draftEscapeHtml(selectedGame.homeId)}">${draftEscapeHtml(selectedGame.homeName)}</option><option value="${draftEscapeHtml(selectedGame.awayId)}">${draftEscapeHtml(selectedGame.awayName)}</option>`;
    winnerSelect.value = [selectedGame.homeId, selectedGame.awayId].includes(String(priorWinner)) ? String(priorWinner) : selectedGame.homeId;
  } else winnerSelect.innerHTML = `<option value="">No teams</option>`;
  const currentPick = saved && selectedGame?.id === saved.matchupId;
  status.textContent = currentPick ? `Saved pick: ${saved.winnerName} · current score ${selectedGame.homeScore.toFixed(1)}–${selectedGame.awayScore.toFixed(1)} (refresh after scoring updates)` : (games.length ? `Week ${state.week} · ${games.length} matchups loaded` : "No matchup data available for this week.");
  historyEl.innerHTML = history.slice(-8).reverse().map(pick => `<span class="pickem-result">W${pick.week}: ${draftEscapeHtml(pick.winnerName)} · ${draftEscapeHtml(pick.leagueName)}</span>`).join("");
}

function savePickemPrediction() {
  const game = getNormalizedCurrentMatchups().find(item => item.id === document.getElementById("pickemMatchup")?.value);
  const winnerId = document.getElementById("pickemWinner")?.value;
  if (!game || !winnerId) { const status = document.getElementById("pickemStatus"); if (status) status.textContent = "No matchup is available for a pick."; return; }
  const winnerName = String(winnerId) === game.homeId ? game.homeName : game.awayName;
  const key = getPickemStorageKey(), historyKey = `${key.split(":").slice(0, 3).join(":")}:history`;
  const pick = { week: state.week, matchupId: game.id, winnerId: String(winnerId), winnerName, leagueName: state.activeLeague?.name || "League", savedAt: Date.now() };
  try {
    localStorage.setItem(key, JSON.stringify(pick));
    const history = JSON.parse(localStorage.getItem(historyKey) || "[]").filter(item => !(item.week === state.week && item.matchupId === game.id));
    history.push(pick); localStorage.setItem(historyKey, JSON.stringify(history.slice(-50)));
  } catch {}
  renderPickemChallenge();
}

function getNormalizedCurrentMatchups(strictScores = false) {
  if (!state.activeLeague) return [];
  if (state.activeLeague.provider === "espn") {
    return (state.currentMatchups || []).map((matchup, index) => {
      const home = matchup.home || {};
      const away = matchup.away || {};
      const homeId = String(home.teamId ?? home.id ?? "");
      const awayId = String(away.teamId ?? away.id ?? "");
      const homeManager = state.managers.find(manager => String(manager.rosterId) === homeId);
      const awayManager = state.managers.find(manager => String(manager.rosterId) === awayId);
      return {
        id: String(matchup.id || matchup.matchupPeriodId || index),
        homeId, awayId, homeName: homeManager?.teamName || `Team ${homeId}`,
        awayName: awayManager?.teamName || `Team ${awayId}`,
        homeScore: strictScores ? readInboxMatchupScore(home.totalPoints ?? home.points) : Number(home.totalPoints ?? home.points) || 0,
        awayScore: strictScores ? readInboxMatchupScore(away.totalPoints ?? away.points) : Number(away.totalPoints ?? away.points) || 0
      };
    }).filter(matchup => matchup.homeId && matchup.awayId);
  }

  if (state.activeLeague.provider === "yahoo") {
    return (state.currentMatchups || []).map((matchup, index) => ({
      id: String(matchup.id || index), homeId: String(matchup.homeId || matchup.home?.teamId || ""),
      awayId: String(matchup.awayId || matchup.away?.teamId || ""),
      homeName: matchup.homeName || matchup.home?.name || "Home team", awayName: matchup.awayName || matchup.away?.name || "Away team",
      homeScore: strictScores ? readInboxMatchupScore(matchup.homeScore ?? matchup.home?.points) : Number(matchup.homeScore ?? matchup.home?.points) || 0,
      awayScore: strictScores ? readInboxMatchupScore(matchup.awayScore ?? matchup.away?.points) : Number(matchup.awayScore ?? matchup.away?.points) || 0
    })).filter(matchup => matchup.homeId && matchup.awayId);
  }

  const groups = new Map();
  (state.currentMatchups || []).forEach(matchup => {
    if (matchup.matchup_id === undefined || matchup.matchup_id === null) return;
    if (!groups.has(String(matchup.matchup_id))) groups.set(String(matchup.matchup_id), []);
    groups.get(String(matchup.matchup_id)).push(matchup);
  });
  return [...groups.entries()].filter(([, teams]) => strictScores ? teams.length === 2 : teams.length >= 2).map(([id, teams]) => {
    const home = teams[0], away = teams[1];
    const managerFor = rosterId => state.managers.find(manager => String(manager.rosterId) === String(rosterId));
    return {
      id, homeId: String(home.roster_id), awayId: String(away.roster_id),
      homeName: managerFor(home.roster_id)?.teamName || `Team ${home.roster_id}`,
      awayName: managerFor(away.roster_id)?.teamName || `Team ${away.roster_id}`,
      homeScore: strictScores ? readInboxMatchupScore(home.custom_points ?? home.points) : Number(home.points) || 0,
      awayScore: strictScores ? readInboxMatchupScore(away.custom_points ?? away.points) : Number(away.points) || 0
    };
  });
}

function updateHistorySeasonOptions() {
  const select = document.getElementById("historySeason");
  if (!select) return;
  const current = Number(state.activeLeague?.season || state.season || new Date().getFullYear());
  const selected = select.value || String(current - 1);
  select.innerHTML = Array.from({ length: Math.min(10, Math.max(1, current - 2016)) }, (_, index) => current - index - 1)
    .map(year => `<option value="${year}">${year}</option>`).join("");
  select.value = [...select.options].some(option => option.value === selected) ? selected : select.options[0]?.value;
}

function renderHistoricalRows(rows) {
  state.historicalRows = rows;
  const table = document.getElementById("historyTable");
  if (!table) return;
  table.innerHTML = `<thead><tr><th>Season</th><th style="text-align:left;">League</th><th style="text-align:left;">Manager</th><th>Record</th><th>Points For</th><th>Points Against</th></tr></thead><tbody></tbody>`;
  const body = table.querySelector("tbody");
  body.innerHTML = rows.length ? rows.sort((a, b) => (b.wins - a.wins) || (b.pointsFor - a.pointsFor)).map(row =>
    `<tr><td>${draftEscapeHtml(row.season)}</td><td>${draftEscapeHtml(row.leagueName)}</td><td>${draftEscapeHtml(row.manager)}</td><td>${row.wins}-${row.losses}${row.ties ? `-${row.ties}` : ""}</td><td>${Number(row.pointsFor || 0).toFixed(1)}</td><td>${Number(row.pointsAgainst || 0).toFixed(1)}</td></tr>`
  ).join("") : `<tr><td colspan="6" class="draft-empty">No standings found for this season.</td></tr>`;
}

async function loadHistoricalSeason() {
  const year = String(document.getElementById("historySeason")?.value || "");
  const meta = document.getElementById("historyMeta");
  if (!year || !state.leagues.length) { if (meta) meta.textContent = "Connect an account before browsing historical seasons."; return; }
  if (meta) meta.textContent = `Loading ${year} standings...`;
  try {
    const rows = [];
    if (state.provider === "sleeper" && state.userId) {
      const leagues = await fetchJson(`https://api.sleeper.app/v1/user/${state.userId}/leagues/nfl/${year}`);
      const histories = await Promise.all((leagues || []).map(async league => {
        const [rosters, users] = await Promise.all([
          fetchJson(`https://api.sleeper.app/v1/league/${league.league_id}/rosters`),
          fetchJson(`https://api.sleeper.app/v1/league/${league.league_id}/users`)
        ]);
        const names = Object.fromEntries((users || []).map(user => [user.user_id, user.metadata?.team_name || user.display_name || "Manager"]));
        return (rosters || []).map(roster => {
          const settings = roster.settings || {};
          return {
            season: year, leagueName: league.name || `League ${league.league_id}`,
            manager: names[roster.owner_id] || `Team ${roster.roster_id}`,
            wins: Number(settings.wins) || 0, losses: Number(settings.losses) || 0, ties: Number(settings.ties) || 0,
            pointsFor: Number(settings.fpts || 0) + Number(settings.fpts_decimal || 0) / 100,
            pointsAgainst: Number(settings.fpts_against || 0) + Number(settings.fpts_against_decimal || 0) / 100
          };
        });
      }));
      histories.forEach(items => rows.push(...items));
    } else if (state.provider === "espn") {
      const histories = await Promise.all(state.leagues.map(async league => {
        try {
          const data = await fetchEspnLeague(league.leagueId, year);
          const memberNames = Object.fromEntries((data.members || []).map(member => [String(member.id), member.displayName || member.firstName || "Manager"]));
          return (data.teams || []).map(team => {
            const record = team.record?.overall || {};
            return {
              season: year, leagueName: data.settings?.name || league.name,
              manager: (team.owners || []).map(owner => memberNames[String(owner)] || "Manager").join(", "),
              wins: Number(record.wins) || 0, losses: Number(record.losses) || 0, ties: Number(record.ties) || 0,
              pointsFor: Number(record.pointsFor ?? team.points) || 0, pointsAgainst: Number(record.pointsAgainst ?? team.pointsAgainst) || 0
            };
          });
        } catch { return []; }
      }));
      histories.forEach(items => rows.push(...items));
    } else if (state.provider === "yahoo" && year === String(state.activeLeague?.season)) {
      rows.push(...state.managers.map(manager => ({
        season: year, leagueName: state.activeLeague.name, manager: manager.teamName,
        wins: manager.wins, losses: manager.losses, ties: manager.ties || 0, pointsFor: manager.pf, pointsAgainst: manager.pa
      })));
    }
    renderHistoricalRows(rows);
    if (meta) meta.textContent = `${rows.length} manager season record${rows.length === 1 ? "" : "s"} · ${year}`;
  } catch (error) {
    if (meta) meta.textContent = `Could not load ${year} history: ${error.message}`;
    renderHistoricalRows([]);
  }
}

function getPickemStorageKey() {
  return `fantasy-pickem-v1:${state.activeLeague?.provider || state.provider}:${state.activeLeague?.leagueId || "none"}:${state.activeLeague?.season || state.season}:${state.week}`;
}

function renderPickemChallenge() {
  const matchupSelect = document.getElementById("pickemMatchup");
  const winnerSelect = document.getElementById("pickemWinner");
  const status = document.getElementById("pickemStatus");
  const historyEl = document.getElementById("pickemHistory");
  if (!matchupSelect || !winnerSelect || !status || !historyEl) return;
  const games = getNormalizedCurrentMatchups();
  const savedKey = getPickemStorageKey();
  let saved = null;
  let allPicks = [];
  try {
    saved = JSON.parse(localStorage.getItem(savedKey) || "null");
    allPicks = JSON.parse(localStorage.getItem(`${savedKey.split(":").slice(0, 3).join(":")}:history`) || "[]");
  } catch {}
  const previousMatchup = matchupSelect.value || saved?.matchupId || "";
  matchupSelect.innerHTML = games.length
    ? games.map(game => `<option value="${draftEscapeHtml(game.id)}">${draftEscapeHtml(game.homeName)} vs ${draftEscapeHtml(game.awayName)}</option>`).join("")
    : `<option value="">No matchup data loaded</option>`;
  if (games.some(game => game.id === previousMatchup)) matchupSelect.value = previousMatchup;
  const selectedGame = games.find(game => game.id === matchupSelect.value);
  if (selectedGame) {
    const previousWinner = winnerSelect.value || (saved?.matchupId === selectedGame.id ? saved.winnerId : "");
    winnerSelect.innerHTML = `<option value="${draftEscapeHtml(selectedGame.homeId)}">${draftEscapeHtml(selectedGame.homeName)}</option><option value="${draftEscapeHtml(selectedGame.awayId)}">${draftEscapeHtml(selectedGame.awayName)}</option>`;
    if ([selectedGame.homeId, selectedGame.awayId].includes(String(previousWinner))) winnerSelect.value = previousWinner;
    else winnerSelect.value = selectedGame.homeId;
  } else winnerSelect.innerHTML = `<option value="">No teams</option>`;

  const currentSaved = saved && games.find(game => game.id === saved.matchupId);
  status.textContent = currentSaved
    ? `Saved pick: ${currentSaved.winnerId === currentSaved.homeId ? currentSaved.homeName : currentSaved.awayName} · current score ${currentSaved.homeScore.toFixed(1)}–${currentSaved.awayScore.toFixed(1)} (refresh as scores update)`
    : (games.length ? `Week ${state.week} · ${games.length} matchups loaded` : "No matchup data available for this provider/week.");
  historyEl.innerHTML = allPicks.slice(-8).reverse().map(pick => `<span class="pickem-result">W${pick.week}: ${draftEscapeHtml(pick.winnerName)} · ${draftEscapeHtml(pick.leagueName)}</span>`).join("");
}

function savePickemPrediction() {
  const game = getNormalizedCurrentMatchups().find(item => item.id === document.getElementById("pickemMatchup")?.value);
  const winnerId = document.getElementById("pickemWinner")?.value;
  if (!game || !winnerId) { const status = document.getElementById("pickemStatus"); if (status) status.textContent = "No matchup is available for a pick."; return; }
  const winnerName = String(winnerId) === game.homeId ? game.homeName : game.awayName;
  const key = getPickemStorageKey();
  const historyKey = `${key.split(":").slice(0, 3).join(":")}:history`;
  const pick = { week: state.week, matchupId: game.id, winnerId: String(winnerId), winnerName, leagueName: state.activeLeague?.name || "League", savedAt: Date.now() };
  try {
    localStorage.setItem(key, JSON.stringify(pick));
    const history = JSON.parse(localStorage.getItem(historyKey) || "[]");
    const filtered = history.filter(item => !(item.week === state.week && item.matchupId === game.id));
    filtered.push(pick);
    localStorage.setItem(historyKey, JSON.stringify(filtered.slice(-50)));
  } catch {}
  renderPickemChallenge();
}

function generateWeeklyLeagueReport() {
  if (!state.activeLeague || !state.managers.length) return null;
  const games = getNormalizedCurrentMatchups();
  const leader = [...state.managers].sort((a, b) => (b.wins - a.wins) || (b.pf - a.pf))[0];
  const topScore = games.length ? Math.max(...games.flatMap(game => [game.homeScore, game.awayScore])) : 0;
  const closest = [...games].filter(game => game.homeScore > 0 || game.awayScore > 0).sort((a, b) => Math.abs(a.homeScore - a.awayScore) - Math.abs(b.homeScore - b.awayScore))[0];
  const actionCount = buildWeeklyRecommendations().length;
  const lines = [
    `${state.activeLeague.name} · Week ${state.week} Report`,
    `${state.activeLeague.season} season · ${state.activeLeague.totalTeams || state.managers.length} teams`,
    leader ? `Standings leader: ${leader.teamName} (${leader.wins}-${leader.losses}, ${leader.pf.toFixed(1)} points for).` : "Standings are not available.",
    topScore > 0 ? `Top matchup score so far: ${topScore.toFixed(1)} points.` : "Matchup scores are not available yet.",
    closest ? `Closest matchup so far: ${closest.homeName} ${closest.homeScore.toFixed(1)} – ${closest.awayScore.toFixed(1)} ${closest.awayName}.` : "No completed matchup scores are available yet.",
    `${actionCount} roster recommendations are available for the selected team.`
  ];
  const report = { title: `${state.activeLeague.name} Week ${state.week}`, lines, games, managers: [...state.managers].sort((a, b) => (b.wins - a.wins) || (b.pf - a.pf)).slice(0, 12) };
  state.weeklyReportText = lines.join("\n");
  const content = document.getElementById("weeklyReportContent");
  if (content) content.innerHTML = `<h4>${draftEscapeHtml(report.title)}</h4><ul>${lines.slice(2).map(line => `<li>${draftEscapeHtml(line)}</li>`).join("")}</ul>`;
  const meta = document.getElementById("weeklyReportMeta");
  if (meta) meta.textContent = `Generated ${new Date().toLocaleString()} · share or download this snapshot`;
  return report;
}

async function copyWeeklyReport() {
  const report = generateWeeklyLeagueReport();
  if (!report) return;
  try {
    await navigator.clipboard.writeText(state.weeklyReportText);
    setStatus("Weekly recap copied.");
  } catch {
    const helper = document.createElement("textarea");
    helper.value = state.weeklyReportText;
    document.body.appendChild(helper); helper.select();
    try { document.execCommand("copy"); } catch {}
    helper.remove();
    setStatus("Weekly recap ready to paste.");
  }
}

function downloadLeagueHome() {
  const report = generateWeeklyLeagueReport();
  if (!report) return;
  const rows = report.managers.map(manager => `<tr><td>${draftEscapeHtml(manager.teamName)}</td><td>${manager.wins}-${manager.losses}</td><td>${manager.pf.toFixed(1)}</td><td>${manager.pa.toFixed(1)}</td></tr>`).join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${draftEscapeHtml(report.title)}</title><style>body{font:16px system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 20px;color:#17211c}h1{font-size:30px}p,li{line-height:1.6;color:#53615a}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{text-align:left;padding:10px;border-bottom:1px solid #d8e0dc}th{background:#eff4f1}</style></head><body><h1>${draftEscapeHtml(report.title)}</h1><ul>${report.lines.slice(2).map(line => `<li>${draftEscapeHtml(line)}</li>`).join("")}</ul><h2>Standings</h2><table><thead><tr><th>Manager</th><th>Record</th><th>Points for</th><th>Points against</th></tr></thead><tbody>${rows}</tbody></table><p>Generated by Fantasy Front Office.</p></body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const link = document.createElement("a");
  link.href = url; link.download = `${state.activeLeague.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-week-${state.week}-report.html`;
  link.click(); URL.revokeObjectURL(url);
}

function getBasePositionSlotCounts(rosterPositions = []) {
  const positions = ["QB", "RB", "WR", "TE"];
  const counts = Object.fromEntries(positions.map(position => [position, 0]));
  rosterPositions.filter(slot => positions.includes(slot)).forEach(position => counts[position]++);
  return positions.some(position => counts[position]) ? counts : { QB: 1, RB: 2, WR: 2, TE: 1 };
}

function getManagerPositionCounts(manager) {
  const counts = { QB: 0, RB: 0, WR: 0, TE: 0 };
  (manager?.players || []).forEach(playerId => {
    const position = state.players[playerId]?.position;
    if (Object.hasOwn(counts, position)) counts[position]++;
  });
  return counts;
}

function buildOpponentAwareRecommendations(manager) {
  if (!manager || !state.activeLeague || state.managers.length < 2 || getTradeWindow().closed) return [];
  const requirements = getBasePositionSlotCounts(state.activeLeague.rosterPositions || []);
  const ownedCounts = getManagerPositionCounts(manager);
  const starters = new Set((manager.starters || []).map(String));
  const surplusPlayers = (manager.players || []).map(id => state.players[id]).filter(player => player && !player.isPick && !starters.has(String(player.id)) && ownedCounts[player.position] > requirements[player.position]);
  const profiles = new Map((state.managerTendencies || []).map(profile => [String(profile.rosterId), profile]));
  const results = [];
  state.managers.filter(opponent => String(opponent.rosterId) !== String(manager.rosterId)).forEach(opponent => {
    const counts = getManagerPositionCounts(opponent);
    const needs = Object.keys(requirements).map(position => ({ position, gap: requirements[position] - counts[position] })).filter(item => item.gap > 0).sort((a, b) => b.gap - a.gap);
    const need = needs.find(item => surplusPlayers.some(player => player.position === item.position));
    if (!need) return;
    const player = surplusPlayers.filter(item => item.position === need.position).sort((a, b) => (b.baseValue || 0) - (a.baseValue || 0))[0];
    if (!player) return;
    const profile = profiles.get(String(opponent.rosterId));
    const acquisitionMix = Object.entries(profile?.positions || {}).sort((a, b) => b[1] - a[1]);
    const positionAdds = Number(profile?.positions?.[need.position]) || 0;
    const acquisitionCount = Number(profile?.acquisitions) || 0;
    const behaviorFit = acquisitionCount ? positionAdds / acquisitionCount : 0;
    const behaviorBonus = Math.round(behaviorFit * 12) + Math.min(4, Number(profile?.trades) || 0);
    const recentLean = positionAdds
      ? ` Added ${positionAdds} ${need.position} player${positionAdds === 1 ? "" : "s"} in recent transactions.`
      : acquisitionMix[0] ? ` Recent acquisitions lean ${acquisitionMix[0][0]}.` : " Recent transaction history is unavailable.";
    results.push({
      priority: 46 + need.gap * 3 + behaviorBonus, level: "normal", type: "Trade fit", playerId: player.id,
      title: `Explore ${player.name} with ${opponent.teamName}`,
      detail: `${opponent.teamName} is short at ${need.position}; your roster has bench depth there.${recentLean}`,
      value: "Potential fit · verify return value", confidence: profile?.acquisitions >= 3 && behaviorFit >= 0.25 ? "Medium" : "Low",
      actionKind: "trade", opponentRosterId: String(opponent.rosterId)
    });
  });
  return results.sort((a, b) => b.priority - a.priority).slice(0, 3);
}

function buildWeeklyRecommendations(waiverCandidates) {
  const managerIndex = parseInt(document.getElementById("teamSelect")?.value || "0", 10);
  const manager = state.managers[managerIndex];
  if (!manager) return [];
  if (getScoringDecisionIssue(manager.players)) return [];
  const recommendations = [];
  const optimal = calcOptimalLineup(manager.players, false, getDecisionLineupConstraints(manager));
  const currentStarters = new Set((manager.starters || []).map(String));
  const optimalSlots = new Map(optimal.filled.flatMap((player, index) => player ? [[String(player.id), index]] : []));
  optimal.slots.forEach((slot, index) => {
    const best = optimal.filled[index];
    if (!best || currentStarters.has(String(best.id)) || !Number.isFinite(best.projectedPoints) || best.projectedPoints <= 0) return;
    const current = getOutgoingLineupPlayer(manager, optimalSlots, index);
    if (!current) {
      recommendations.push({
        priority: 100, level: "urgent", confidence: "Medium", actionKind: "lineup",
        type: "Open slot", playerId: best.id, title: `Start ${best.name} in open ${slot}`,
        detail: `${slot} slot is empty. ${Number(best.projectedPoints || 0).toFixed(1)} projected pts; verify eligibility in your league.`,
        value: "Fill empty slot"
      });
      return;
    }
    const gain = (best.projectedPoints || 0) - (current.projectedPoints || 0);
    if (!Number.isFinite(gain) || gain < 0.5) return;
    const unavailable = ["Out", "IR", "PUP", "Suspended"].includes(current.injuryStatus) || current.byeWeek === state.week;
    if (!unavailable && !FFOLineupCalls.worthSwitching(gain, best.injuryStatus, current.injuryStatus)) return;
    recommendations.push({
      priority: unavailable || gain >= 5 ? 100 + gain : 65 + gain, level: unavailable || gain >= 5 ? "urgent" : "high", confidence: gain >= 5 ? "Medium" : "Low", actionKind: "lineup",
      type: "Start / sit", playerId: best.id, title: `Start ${best.name} over ${current.name}`,
      comparisonPlayerId: current.id, projectedGain: gain, recommendedProjection: best.projectedPoints || 0,
      comparisonProjection: current.projectedPoints || 0, lineupSlot: slot,
      detail: `${slot} slot${unavailable ? ` · ${current.byeWeek === state.week ? "Current starter on bye" : `Current starter ${current.injuryStatus}`}` : ""} · ${Number(current.projectedPoints || 0).toFixed(1)} projected now → ${Number(best.projectedPoints || 0).toFixed(1)} with this move`,
      value: `+${gain.toFixed(1)} pts`
    });
  });

  manager.players.forEach(playerId => {
    const player = state.players[playerId];
    if (!player || player.isPick || !currentStarters.has(String(playerId)) || getPlayerGameDayStatus(player).locked) return;
    if (recommendations.some(item => item.type === "Start / sit" && String(item.comparisonPlayerId) === String(playerId))) return;
    if (["Out", "IR", "PUP", "Suspended"].includes(player.injuryStatus)) {
      recommendations.push({ priority: 94, level: "urgent", type: "Roster risk", playerId, title: `${player.name} is ${player.injuryStatus}`, detail: `${player.position} · ${player.team}`, value: "Review lineup", confidence: "High", actionKind: "lineup" });
    }
    else if (player.byeWeek === state.week) {
      recommendations.push({ priority: 78, level: "high", type: "Bye week", playerId, title: `${player.name} is on bye`, detail: `${player.position} · Week ${state.week}`, value: "Find coverage", confidence: "High", actionKind: "lineup" });
    }
  });

  const owned = new Set(state.managers.flatMap(roster => roster.players || []).map(String));
  (waiverCandidates || getWaiverCandidates(manager)).filter(player => !owned.has(String(player.id)) &&
    !getPlayerGameDayStatus(player).locked && !["Out", "IR", "PUP", "Suspended"].includes(player.injuryStatus) &&
    player.byeWeek !== state.week && Number.isFinite(player.projectedPoints) && player.projectedPoints > 0).forEach(player => {
    const drop = getPortfolioClaimDrop(manager, player);
    const proposedIds = manager.players.filter(id => id !== drop?.id).concat(player.id);
    const proposed = calcOptimalLineup(proposedIds, false, getDecisionLineupConstraints(manager, proposedIds));
    const gain = Math.max(0, proposed.total - optimal.total);
    if (!Number.isFinite(gain) || gain < 0.5) return;
    const bid = getSuggestedFaabBid(player);
    recommendations.push({
      priority: 55 + Math.min(20, gain), level: gain >= 5 ? "high" : "normal",
      type: "Waiver", playerId: player.id, projectedGain: gain, title: `Evaluate ${player.name}`,
      comparisonPlayerId: drop?.id,
      detail: `${player.position} · optimized lineup ${optimal.total.toFixed(1)} → ${proposed.total.toFixed(1)} projected pts. ${drop ? `Drop candidate: ${drop.name}.` : "Nobody on your bench is worth dropping for them; check roster space."} Suggested $${bid}; verify remaining FAAB before submitting.`,
      value: gain > 0 ? `+${gain.toFixed(1)} lineup pts` : "Depth option",
      confidence: "Low", actionKind: "waivers"
    });
  });

  const waiverAdvice = recommendations.filter(item => item.type === "Waiver")
    .sort((a, b) => b.projectedGain - a.projectedGain).slice(0, 5);
  return [...recommendations.filter(item => item.type !== "Waiver"), ...waiverAdvice, ...buildOpponentAwareRecommendations(manager)]
    .sort((a, b) => b.priority - a.priority).slice(0, 18);
}

function getGmRecommendationCategory(item) {
  if (["Start / sit", "Open slot", "Roster risk", "Bye week"].includes(item.type)) return "lineup";
  if (["Waiver", "Portfolio roster gap"].includes(item.type)) return "waivers";
  if (["Trade fit", "Trade history"].includes(item.type)) return "trade";
  if (item.type.startsWith("Portfolio")) return "portfolio";
  return "lineup";
}

function filterGmRecommendations(items, filter) {
  return filter === "all" ? items : items.filter(item => getGmRecommendationCategory(item) === filter);
}

function renderWeeklyRecommendations() {
  loadPlayerAlertState();
  const table = document.getElementById("recommendationTable");
  if (!table) return;
  const recommendations = buildWeeklyRecommendations();
  const meta = document.getElementById("recommendationMeta");
  if (meta) meta.textContent = `${recommendations.length} suggested action${recommendations.length === 1 ? "" : "s"} for the selected roster · Week ${state.week}`;
  table.innerHTML = recommendations.length ? recommendations.map(item => {
    const player = item.playerId ? state.players[item.playerId] : null;
    return `<article class="rec-item is-${draftEscapeHtml(item.level || "normal")}">
      ${player ? renderComparisonPortrait(player) : `<span class="rec-icon" aria-hidden="true">${item.level === "urgent" ? "!" : "•"}</span>`}
      <div class="recommendation-action"><span class="recommendation-priority ${item.level}">${draftEscapeHtml(item.type)}</span><strong>${draftEscapeHtml(item.title)}</strong><span>${draftEscapeHtml(item.detail)}</span></div>
      <div class="rec-side"><b>${draftEscapeHtml(item.value)}</b>${item.playerId ? `<button class="btn-builder-action" type="button" data-watch-player="${draftEscapeHtml(item.playerId)}">${playerAlertState.watchlist.includes(item.playerId) ? "Watching" : "Watch"}</button>` : ""}</div>
    </article>`;
  }).join("") : `<div class="draft-empty">Connect a roster to build your weekly action queue.</div>`;
}

function getTrackedPortfolioEntries() {
  return state.leagues.flatMap(league => {
    const cacheKey = `${league.provider}:${league.leagueId}`;
    const rosters = portfolioState.rostersByLeague.get(cacheKey) || [];
    const rosterId = state.portfolioRosterSelections[cacheKey];
    const roster = rosters.find(item => item.teamId === rosterId) || rosters[0];
    return roster ? [{ league, roster }] : [];
  });
}

function buildPortfolioPressureRecommendations() {
  const tracked = getTrackedPortfolioEntries();
  const exposures = new Map();
  tracked.forEach(({ league, roster }) => [...new Set(roster.players || [])].forEach(playerId => {
    const player = state.players[playerId];
    if (!player || player.isPick) return;
    if (!exposures.has(playerId)) exposures.set(playerId, { player, leagues: [] });
    exposures.get(playerId).leagues.push(league.name);
  }));
  const recommendations = [];
  exposures.forEach(({ player, leagues }) => {
    if (leagues.length < 2) return;
    const urgent = ["Out", "IR", "PUP", "Suspended"].includes(player.injuryStatus);
    const onBye = player.byeWeek === state.week;
    if (!urgent && !onBye && leagues.length / Math.max(1, tracked.length) < 0.6) return;
    recommendations.push({
      priority: urgent ? 106 : onBye ? 90 : 66 + leagues.length,
      level: urgent ? "urgent" : "high", type: "Portfolio exposure", playerId: player.id,
      title: urgent ? `${player.name} risk is concentrated` : (onBye ? `${player.name} is on bye across leagues` : `${player.name} is a shared portfolio anchor`),
      shortTitle: `${player.name}${urgent ? ` · ${player.injuryStatus}` : onBye ? " · Bye" : " exposure"}`,
      shortValue: `${leagues.length} of ${tracked.length} rosters`,
      detail: `${leagues.length}/${tracked.length} tracked rosters · ${leagues.join(", ")}${urgent ? ` · ${player.injuryStatus}` : ""}`,
      value: urgent ? "Review every lineup" : (onBye ? "Check replacement coverage" : "Monitor shared exposure"),
      confidence: urgent || onBye ? "High" : "Medium", actionKind: "watch"
    });
  });

  tracked.forEach(({ league, roster }) => {
    const required = getBasePositionSlotCounts(roster.rosterPositions || league.rosterPositions || []);
    const counts = { QB: 0, RB: 0, WR: 0, TE: 0 };
    (roster.players || []).forEach(playerId => {
      const position = state.players[playerId]?.position;
      if (Object.hasOwn(counts, position)) counts[position]++;
    });
    Object.keys(required).forEach(position => {
      const gap = required[position] - counts[position];
      if (gap <= 0) return;
      recommendations.push({
        priority: 72 + gap * 4, level: gap > 1 ? "urgent" : "high", type: "Portfolio roster gap",
        title: `${league.name} needs ${position} depth`,
        detail: `${roster.name} has ${counts[position]} ${position} player${counts[position] === 1 ? "" : "s"} for ${required[position]} base starter slots.`,
        value: `Short ${gap}`, confidence: "Medium", actionKind: "waivers"
      });
    });
  });
  return recommendations.sort((a, b) => b.priority - a.priority).slice(0, 8);
}

function readGmFeedback() {
  try {
    const records = JSON.parse(localStorage.getItem("fantasy-front-office:gm-feedback:v1") || "{}");
    return records && typeof records === "object" ? records : {};
  } catch { return {}; }
}

function readGmAdviceSnapshots() {
  try {
    const snapshots = JSON.parse(localStorage.getItem("fantasy-front-office:gm-advice-snapshots:v1") || "{}");
    return snapshots && typeof snapshots === "object" ? snapshots : {};
  } catch { return {}; }
}

function saveGmAdviceSnapshots(snapshots) {
  const entries = Object.entries(snapshots).sort((a, b) => Number(b[1].createdAt) - Number(a[1].createdAt)).slice(0, 500);
  try { localStorage.setItem("fantasy-front-office:gm-advice-snapshots:v1", JSON.stringify(Object.fromEntries(entries))); } catch {}
}

async function fetchSleeperNflState(forceRefresh = false) {
  if (!forceRefresh && sleeperNflStateCache.data && Date.now() - sleeperNflStateCache.checkedAt < 60000) return sleeperNflStateCache.data;
  const data = await fetchJson("https://api.sleeper.app/v1/state/nfl");
  sleeperNflStateCache = { data, checkedAt: Date.now() };
  return data;
}

function captureStartSitSnapshots(recommendations, nflState) {
  const league = state.activeLeague;
  if (!league || league.provider !== "sleeper" || !nflState || String(league.season) !== String(nflState.season) || Number(state.week) !== Number(nflState.week)) return;
  const snapshots = readGmAdviceSnapshots();
  const manager = state.managers[parseInt(document.getElementById("teamSelect")?.value || "0", 10)];
  let changed = false;
  recommendations.filter(item => item.type === "Start / sit" && item.playerId && item.comparisonPlayerId).forEach(item => {
    const key = getGmRecommendationKey(item);
    if (snapshots[key]) return;
    snapshots[key] = {
      key, leagueKey: getNewsletterLeagueKey(league), provider: league.provider,
      leagueId: league.leagueId, leagueName: league.name, season: String(league.season), week: Number(state.week),
      rosterId: String(manager?.rosterId || ""), managerName: manager?.teamName || "Roster",
      title: item.title, slot: item.lineupSlot || "Lineup", playerId: String(item.playerId),
      comparisonPlayerId: String(item.comparisonPlayerId), projectedGain: Number(item.projectedGain) || 0,
      recommendedProjection: Number(item.recommendedProjection) || 0, comparisonProjection: Number(item.comparisonProjection) || 0,
      createdAt: Date.now()
    };
    changed = true;
  });
  if (changed) saveGmAdviceSnapshots(snapshots);
}

async function fetchSleeperActualPoints(league, week, forceRefresh = false) {
  const cacheKey = `${league.provider}:${league.leagueId}:${league.season}:${week}`;
  if (!forceRefresh && gmOutcomeCache.has(cacheKey)) return gmOutcomeCache.get(cacheKey);
  const rows = await fetchJson(`https://api.sleeper.app/v1/league/${league.leagueId}/matchups/${week}`);
  const points = new Map();
  (rows || []).forEach(row => {
    (row.players || []).forEach(playerId => points.set(String(playerId), Number(row.players_points?.[playerId]) || 0));
    Object.entries(row.players_points || {}).forEach(([playerId, score]) => {
      if (Number.isFinite(Number(score))) points.set(String(playerId), Number(score));
    });
  });
  gmOutcomeCache.set(cacheKey, points);
  return points;
}

function buildWaiverOutcomeRecord(claim, points, week) {
  if (!points?.has(String(claim.playerId))) return null;
  const hasActualAlternative = Boolean(claim.dropPlayerId && points.has(String(claim.dropPlayerId)));
  const hasProjectionAlternative = Boolean(claim.dropPlayerId && claim.dropProjection !== undefined && claim.dropProjection !== null && String(claim.dropProjection).trim() !== "" && Number.isFinite(Number(claim.dropProjection)));
  const comparisonType = hasActualAlternative ? "actual" : hasProjectionAlternative ? "projection" : "none";
  const comparisonPoints = hasActualAlternative ? points.get(String(claim.dropPlayerId)) : hasProjectionAlternative ? Number(claim.dropProjection) : null;
  const addedPoints = points.get(String(claim.playerId));
  return {
    week, addedPoints, comparisonPoints, comparisonType,
    edge: comparisonPoints === null ? null : addedPoints - comparisonPoints, evaluatedAt: Date.now()
  };
}

async function reconcileWaiverClaimOutcomes() {
  if (state.workspaceSnapshot) return;
  const league = state.activeLeague;
  if (!league || league.provider !== "sleeper" || faabState.loadedKey !== getFaabStorageKey()) return;
  const pending = faabState.claims.filter(claim => claim.status === "acquired" && !claim.outcome && Number.isFinite(Number(claim.claimedWeek)));
  if (!pending.length) return;
  let nflState;
  try { nflState = await fetchSleeperNflState(); } catch { return; }
  state.currentNflWeek = Number(nflState.week || nflState.display_week || state.currentNflWeek);
  let changed = false;
  for (const claim of pending) {
    const claimWeek = Number(claim.claimedWeek);
    if (claimWeek >= state.currentNflWeek) continue;
    try {
      const points = await fetchSleeperActualPoints(league, claimWeek);
      const outcome = buildWaiverOutcomeRecord(claim, points, claimWeek);
      if (!outcome) continue;
      claim.outcome = outcome;
      changed = true;
    } catch {}
  }
  if (changed) {
    saveFaabState();
    renderFaabPlanner();
  }
}

async function reconcileGmAdviceOutcomes(nflState, forceRefresh = false) {
  const snapshots = readGmAdviceSnapshots();
  if (!nflState) return snapshots;
  if (forceRefresh) gmOutcomeCache.clear();
  const pending = Object.values(snapshots).filter(snapshot => snapshot.provider === "sleeper" && !snapshot.evaluatedAt && (
    Number(snapshot.season) < Number(nflState.season) || (String(snapshot.season) === String(nflState.season) && Number(snapshot.week) < Number(nflState.week))
  ));
  const groups = new Map();
  pending.forEach(snapshot => {
    const league = state.leagues.find(item => item.provider === snapshot.provider && String(item.leagueId) === String(snapshot.leagueId) && String(item.season) === String(snapshot.season))
      || { provider: snapshot.provider, leagueId: snapshot.leagueId, season: snapshot.season };
    const key = `${league.provider}:${league.leagueId}:${league.season}:${snapshot.week}`;
    if (!groups.has(key)) groups.set(key, { league, week: snapshot.week, snapshots: [] });
    groups.get(key).snapshots.push(snapshot);
  });
  let changed = false;
  for (const { league, week, snapshots: weekSnapshots } of groups.values()) {
    try {
      const points = await fetchSleeperActualPoints(league, week, forceRefresh);
      weekSnapshots.forEach(snapshot => {
        if (!points.has(snapshot.playerId) || !points.has(snapshot.comparisonPlayerId)) return;
        snapshot.actualRecommended = points.get(snapshot.playerId);
        snapshot.actualComparison = points.get(snapshot.comparisonPlayerId);
        snapshot.actualGain = snapshot.actualRecommended - snapshot.actualComparison;
        snapshot.evaluatedAt = Date.now();
        changed = true;
      });
    } catch {}
  }
  if (changed) saveGmAdviceSnapshots(snapshots);
  return snapshots;
}

function renderGmOutcomeScorecard(snapshots, feedback, leagueKey) {
  const summary = document.getElementById("gmOutcomeSummary");
  const table = document.getElementById("gmOutcomeTable");
  const meta = document.getElementById("gmOutcomeMeta");
  if (!summary || !table) return;
  const records = Object.values(snapshots).filter(snapshot => snapshot.leagueKey === leagueKey).sort((a, b) => Number(b.week) - Number(a.week));
  const evaluated = records.filter(snapshot => snapshot.evaluatedAt);
  const accepted = evaluated.filter(snapshot => feedback[snapshot.key]?.status === "done");
  const avg = items => items.length ? items.reduce((sum, item) => sum + item.actualGain, 0) / items.length : null;
  const positiveRate = evaluated.length ? `${Math.round(evaluated.filter(item => item.actualGain > 0).length / evaluated.length * 100)}% positive` : "--";
  summary.innerHTML = [
    ["Evaluated", evaluated.length], ["Completed advice", accepted.length],
    ["Avg. actual edge", avg(accepted) === null ? "--" : `${avg(accepted) > 0 ? "+" : ""}${avg(accepted).toFixed(1)} pts`],
    ["Recommended move won", positiveRate]
  ].map(([label, value]) => `<div><span>${draftEscapeHtml(label)}</span><strong>${draftEscapeHtml(value)}</strong></div>`).join("");
  const pending = records.filter(snapshot => !snapshot.evaluatedAt).length;
  if (meta) meta.textContent = state.activeLeague?.provider === "sleeper"
    ? `${evaluated.length} completed-week result${evaluated.length === 1 ? "" : "s"} · ${pending} pending · actual scores use Sleeper league scoring`
    : "Actual player-score reconciliation is currently available for Sleeper leagues; other providers remain pending.";
  table.className = "gm-outcome-table";
  table.innerHTML = `<thead><tr><th>Week</th><th style="text-align:left;">Recommendation</th><th>Projected edge</th><th>Actual points</th><th>Actual edge</th><th>Status</th></tr></thead><tbody></tbody>`;
  const rows = records.slice(0, 12);
  table.querySelector("tbody").innerHTML = rows.length ? rows.map(snapshot => {
    const status = feedback[snapshot.key]?.status === "done" ? "Done" : feedback[snapshot.key]?.status === "dismissed" ? "Dismissed" : "Not completed";
    return `<tr><td>W${snapshot.week}</td><td class="gm-outcome-advice">${draftEscapeHtml(snapshot.title)}<small>${draftEscapeHtml(snapshot.managerName)} · ${draftEscapeHtml(snapshot.slot)}</small></td><td>+${Number(snapshot.projectedGain).toFixed(1)}</td><td>${snapshot.evaluatedAt ? `${Number(snapshot.actualRecommended).toFixed(1)} / ${Number(snapshot.actualComparison).toFixed(1)}` : "Pending"}</td><td>${snapshot.evaluatedAt ? `${snapshot.actualGain > 0 ? "+" : ""}${Number(snapshot.actualGain).toFixed(1)} pts` : "Pending"}</td><td>${snapshot.evaluatedAt ? `${status} · scored` : `${status} · awaiting final week`}</td></tr>`;
  }).join("") : `<tr><td colspan="6" class="draft-empty">Start/sit advice will be snapshotted while the Sleeper week is live, then scored after it closes.</td></tr>`;
}

function getGmRecommendationKey(item) {
  const manager = state.managers[parseInt(document.getElementById("teamSelect")?.value || "0", 10)];
  return [state.activeLeague?.provider, state.activeLeague?.leagueId, state.activeLeague?.season, state.week, manager?.rosterId, item.type, item.playerId, item.title].map(value => encodeURIComponent(String(value || ""))).join("|");
}

function getConfidenceLabel(item, feedback, leagueKey, snapshots) {
  if (item.type === "Start / sit") {
    const outcomes = Object.values(snapshots).filter(snapshot => snapshot.leagueKey === leagueKey && snapshot.evaluatedAt);
    if (outcomes.length >= 5) {
      const rate = outcomes.filter(snapshot => snapshot.actualGain > 0).length / outcomes.length;
      return `${Math.round(rate * 100)}% of ${outcomes.length} scored recommendations beat the alternative; not a calibrated probability`;
    }
    if (outcomes.length) return `${outcomes.length} actual result${outcomes.length === 1 ? "" : "s"}`;
  }
  const rated = Object.values(feedback).filter(record => record.leagueKey === leagueKey && record.type === item.type && typeof record.helpful === "boolean");
  if (rated.length >= 5) {
    const rate = rated.filter(record => record.helpful).length / rated.length;
    return `${Math.round(rate * 100)}% helpful across ${rated.length} user ratings; not a calibrated probability`;
  }
  return `${item.confidence || "Low"} signal`;
}

let gmInboxExpanded = false;
let gmInboxRenderVersion = 0;
let gmInboxContext = "";

function selectGmInboxActions(items, filter, expanded) {
  const availability = item => ["Open slot", "Roster risk", "Bye week"].includes(item.type) ||
    (item.type === "Start / sit" && /Current starter (?:on bye|Out|IR|PUP|Suspended)/.test(item.detail || ""));
  const matching = filterGmRecommendations(items, filter).slice().sort((a, b) =>
    Number(availability(b)) - Number(availability(a)) || (b.priority || 0) - (a.priority || 0));
  return { matching, visible: expanded ? matching : matching.slice(0, 3) };
}

function isGmRecommendationClosed(record, now = Date.now()) {
  return ["done", "dismissed"].includes(record?.status) || (record?.status === "snoozed" && record.snoozedUntil > now);
}

function renderInboxSchedule(manager) {
  const container = document.getElementById("gmSchedule");
  if (!container) return;
  container.hidden = !manager;
  if (!manager) return;
  const report = buildRosterPlan(manager);
  if (report.reason) {
    container.innerHTML = `<p class="comparison-note">${draftEscapeHtml(report.reason)}</p>`;
    return;
  }
  const cards = report.rows.map(({ week, baseline }) => {
    const unknown = baseline.filled - baseline.known;
    const byes = report.ids.map(id => state.players[id]).filter(player => getPlannerAvailability(player, week, true).kind === "bye");
    const label = baseline.gaps.length ? `Need ${baseline.gaps.join(", ")}` : unknown ? "Verify schedule" : "Slots covered";
    return `<article class="schedule-week${baseline.gaps.length ? " has-gap" : ""}"><span>Week ${week}</span><strong>${draftEscapeHtml(label)}</strong><small>${byes.length ? `${byes.length} on bye` : "No known byes"}${unknown ? ` · ${unknown} unverified slot${unknown === 1 ? "" : "s"}` : ""}</small></article>`;
  }).join("");
  const byeDetails = report.rows.map(({ week }) => {
    const names = report.ids.map(id => state.players[id]).filter(player => getPlannerAvailability(player, week, true).kind === "bye").map(player => player.name);
    return names.length ? `<li><strong>Week ${week}</strong><span>${draftEscapeHtml(names.join(", "))}</span></li>` : "";
  }).join("");
  container.innerHTML = `<div class="draft-panel-heading"><h3>Upcoming weeks</h3><button type="button" class="btn-builder-action" data-gm-open="planner">View schedule</button></div><div class="schedule-weeks">${cards}</div><details class="gm-action-details"><summary>Byes &amp; coverage details</summary>${byeDetails ? `<ul class="decision-checklist">${byeDetails}</ul>` : ""}<p>Slot coverage, not projected points. Current injuries are held out; unknown schedules are unverified. Check provider eligibility before making a move.</p></details>`;
}

function getCurrentMatchupScoreKey(league = state.activeLeague, week = state.week) {
  return `${getLeagueRecordsKey(league)}:${week}`;
}

function setCurrentMatchupScores(rows, key = getCurrentMatchupScoreKey()) {
  if (key !== getCurrentMatchupScoreKey()) return;
  state.currentMatchups = rows;
  state.currentMatchupsKey = key;
  state.currentMatchupsCheckedAt = Date.now();
  markDataSource("matchups");
}

function readInboxMatchupScore(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function getInboxScoreboardGames() {
  if (!state.activeLeague || state.currentMatchupsKey !== getCurrentMatchupScoreKey()) return [];
  const games = getNormalizedCurrentMatchups(true);
  const counts = new Map();
  games.forEach(game => [game.homeId, game.awayId].forEach(id => counts.set(id, (counts.get(id) || 0) + 1)));
  return games.filter(game => game.homeId !== game.awayId && counts.get(game.homeId) === 1 && counts.get(game.awayId) === 1 &&
    [game.homeId, game.awayId].every(id => state.managers.some(manager => String(manager.rosterId) === id)));
}

function renderInboxScoreboard() {
  const container = document.getElementById("gmScoreboard");
  if (!container) return;
  const manager = state.managers[Number(document.getElementById("teamSelect")?.value || 0)];
  container.hidden = !state.activeLeague || !manager;
  if (container.hidden) { container.replaceChildren(); return; }
  const games = getInboxScoreboardGames();
  const mine = games.find(game => [game.homeId, game.awayId].includes(String(manager.rosterId)));
  const otherGames = games.filter(game => game !== mine);
  const score = value => value === null ? "—" : value.toFixed(1);
  const teamName = (id, fallback) => state.managers.find(team => String(team.rosterId) === id)?.teamName || fallback;
  const row = (game, featured = false) => {
    const swap = featured && game.awayId === String(manager.rosterId);
    const a = swap ? "away" : "home", b = swap ? "home" : "away";
    const aScore = game[`${a}Score`], bScore = game[`${b}Score`];
    const scored = aScore !== null && bScore !== null;
    return `<div class="gm-score-game${featured ? " is-featured" : ""}" data-score-home="${draftEscapeHtml(game.homeId)}" data-score-away="${draftEscapeHtml(game.awayId)}">
      <div class="gm-score-team"><span>${featured ? "Your team" : ""}</span><strong>${draftEscapeHtml(teamName(game[`${a}Id`], game[`${a}Name`]))}</strong><b class="${scored && aScore > bScore ? "is-leading" : ""}">${score(aScore)}</b></div>
      <span class="gm-score-versus">vs</span>
      <div class="gm-score-team"><span>${featured ? "Opponent" : ""}</span><strong>${draftEscapeHtml(teamName(game[`${b}Id`], game[`${b}Name`]))}</strong><b class="${scored && bScore > aScore ? "is-leading" : ""}">${score(bScore)}</b></div>
    </div>`;
  };
  const snapshot = state.activeLeague.isDemo ? "Demo scores" : state.workspaceSnapshot || state.activeLeague.provider === "yahoo" ? "Saved/imported scores" : "Provider scores";
  const checked = state.currentMatchupsCheckedAt ? ` · Loaded ${new Date(state.currentMatchupsCheckedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "";
  const stale = state.currentMatchupsKey !== getCurrentMatchupScoreKey();
  const unavailable = stale ? "Scores for this week have not loaded." : "No verified head-to-head pairing is available for your team.";
  const warning = state.dataErrors.matchups ? ` Score update failed: ${state.dataErrors.matchups}` : "";
  const espnPeriods = state.activeLeague.espnData?.settings?.scheduleSettings?.matchupPeriods;
  const espnMappings = state.activeLeague.provider === "espn" ? (state.currentMatchups || []).map(game => espnPeriods?.[game.matchupPeriodId]) : [];
  const espnUnverified = espnMappings.some(weeks => !Array.isArray(weeks) || !weeks.length || !weeks.every(week => Number.isInteger(week) && week >= 1 && week <= 18));
  const espnWeeks = espnMappings.some(weeks => Array.isArray(weeks) && weeks.length > 1);
  container.innerHTML = `<div class="draft-panel-heading"><h3>Week ${state.week} matchup</h3>${mine ? `<button type="button" class="btn-builder-action" data-score-review="${draftEscapeHtml(mine.homeId)}" data-score-opponent="${draftEscapeHtml(mine.awayId)}">Compare lineups</button>` : ""}</div>
    ${mine ? row(mine, true) : `<p class="draft-empty">${unavailable}</p>`}
    <p class="gm-score-note">${snapshot}${stale ? "" : checked} · ${espnUnverified ? "Matchup-period totals; week mapping unverified" : espnWeeks ? "Matchup-period totals (multiweek)" : "Points scored, not projections"}. ${draftEscapeHtml(warning)}${mine && (mine.homeScore === null || mine.awayScore === null) ? " Missing scores shown as —." : ""}</p>
    ${otherGames.length ? `<details class="gm-league-scores"><summary>League scoreboard <span>${otherGames.length} other matchup${otherGames.length === 1 ? "" : "s"}</span></summary>${otherGames.map(game => row(game)).join("")}</details>` : ""}`;
}

async function renderGMInbox(forceRefresh = false) {
  renderContextBar();
  renderInboxAllLeagues();
  renderInboxScoreboard();
  renderDecisionDataStatus();
  const version = ++gmInboxRenderVersion;
  const summary = document.getElementById("gmInboxSummary");
  const list = document.getElementById("gmInboxList");
  const completedList = document.getElementById("gmInboxCompleted");
  const pressureList = document.getElementById("portfolioPressureList");
  const meta = document.getElementById("gmInboxMeta");
  const briefing = document.getElementById("gmBriefing");
  const moreButton = document.getElementById("gmShowMoreBtn");
  const inbox = document.getElementById("tab-inbox");
  if (!summary || !list || !pressureList) return;
  if (!state.activeLeague || !state.managers.length) {
    inbox?.classList.add("is-empty");
    if (briefing) {
      briefing.hidden = false;
      briefing.classList.add("is-empty");
      renderOnboardingCard(briefing);
    }
    document.getElementById("gmInboxContext").textContent = "";
    summary.hidden = true;
    list.innerHTML = "";
    renderInboxSchedule(null);
    renderGameDayChecklist(null);
    if (completedList) completedList.innerHTML = "";
    pressureList.innerHTML = `<p class="draft-empty">Connect or import leagues to compare portfolio pressure.</p>`;
    document.getElementById("gmOutcomeSummary").innerHTML = "";
    document.getElementById("gmOutcomeTable").innerHTML = `<tbody><tr><td class="draft-empty">Connect a league to track recommendation outcomes.</td></tr></tbody>`;
    document.getElementById("gmOutcomeMeta").textContent = "Actual player points are reconciled after the NFL week closes.";
    document.getElementById("gmClosedCount").textContent = "";
    document.getElementById("gmPortfolioCount").textContent = "";
    if (meta) meta.textContent = "Connect a league to get started.";
    if (moreButton) moreButton.hidden = true;
    return;
  }
  const context = `${getNewsletterLeagueKey()}:${state.week}:${document.getElementById("teamSelect")?.value}`;
  inbox?.classList.remove("is-empty");
  if (briefing) { briefing.hidden = true; briefing.replaceChildren(); }
  briefing?.classList.remove("is-empty");
  if (gmInboxContext !== context) { gmInboxExpanded = false; gmInboxContext = context; }
  if (forceRefresh && !state.workspaceSnapshot) {
    portfolioState.rostersByLeague.clear();
    gmOutcomeCache.clear();
    sleeperNflStateCache = { data: null, checkedAt: 0 };
  }
  await Promise.all(state.leagues.map(league => getPortfolioLeagueRosters(league).catch(() => [])));
  if (version !== gmInboxRenderVersion) return;
  await refreshGameDaySchedule();
  if (version !== gmInboxRenderVersion) return;
  const pressure = buildPortfolioPressureRecommendations();
  const weeklyRecommendations = buildWeeklyRecommendations();
  let nflState = null;
  if (state.activeLeague.provider === "sleeper" && !state.workspaceSnapshot) {
    try { nflState = await fetchSleeperNflState(forceRefresh); } catch {}
  }
  captureStartSitSnapshots(weeklyRecommendations, nflState);
  await reconcileGmAdviceOutcomes(nflState, forceRefresh);
  if (version !== gmInboxRenderVersion) return;
  const adviceSnapshots = readGmAdviceSnapshots();
  // Lineup and pickup advice comes from the planned list when it is showing, so the two never disagree.
  const planned = renderInboxNextMoves();
  document.querySelector(".gm-queue h3").textContent = planned ? "Other moves" : "Recommended moves";
  const allRecommendations = planned ? weeklyRecommendations.filter(item => !PLANNED_MOVE_TYPES.has(item.type)) : weeklyRecommendations;
  const feedback = readGmFeedback();
  const leagueKey = getNewsletterLeagueKey();
  const isClosed = item => {
    const record = feedback[getGmRecommendationKey(item)];
    return isGmRecommendationClosed(record);
  };
  const activeRecommendations = allRecommendations.filter(item => !isClosed(item));
  document.querySelector(".gm-queue").hidden = planned && !activeRecommendations.length;
  const closedRecommendations = allRecommendations.filter(isClosed);
  const inboxFilter = document.getElementById("gmInboxFilter")?.value || "all";
  const { matching, visible: visibleRecommendations } = selectGmInboxActions(activeRecommendations, inboxFilter, gmInboxExpanded);
  const urgentCount = activeRecommendations.filter(item => item.level === "urgent").length;
  const selectedManager = state.managers[parseInt(document.getElementById("teamSelect")?.value || "0", 10)];
  summary.hidden = true;
  renderInboxSchedule(selectedManager);
  renderGameDayChecklist(selectedManager);
  if (document.getElementById("inboxRecap")?.open) renderLeagueNewsletter();
  if (getInboxScope() !== "all") document.getElementById("gmInboxContext").textContent = `Week ${state.week}${state.activeLeague.isDemo ? " · Demo" : ""} · ${selectedManager?.teamName || "Your roster"}${urgentCount ? ` · ${urgentCount} urgent decision${urgentCount === 1 ? "" : "s"}` : ""}`;
  const leagueRecords = Object.values(feedback).filter(record => record.leagueKey === leagueKey);
  const rated = leagueRecords.filter(record => typeof record.helpful === "boolean");
  const helpfulRate = rated.length ? `${Math.round(rated.filter(record => record.helpful).length / rated.length * 100)}% helpful · ${rated.length} ratings` : "No ratings yet";
  summary.innerHTML = [
    ["Active league", state.activeLeague.name], ["Selected roster", selectedManager?.teamName || "Roster"],
    ["Open actions", activeRecommendations.length], ["Urgent", urgentCount]
  ].map(([label, value]) => `<div><span>${draftEscapeHtml(label)}</span><strong>${draftEscapeHtml(value)}</strong></div>`).join("");
  if (meta) meta.textContent = `${matching.length} ${inboxFilter === "all" ? "open" : "matching"} action${matching.length === 1 ? "" : "s"}${matching.length > visibleRecommendations.length ? ` · showing top ${visibleRecommendations.length}` : ""}`;
  if (moreButton) {
    moreButton.hidden = matching.length <= 3;
    moreButton.textContent = gmInboxExpanded ? "Show fewer actions" : `Show all ${matching.length} actions`;
    moreButton.setAttribute("aria-expanded", String(gmInboxExpanded));
  }
  document.getElementById("gmClosedCount").textContent = `(${closedRecommendations.length})`;
  document.getElementById("gmPortfolioCount").textContent = pressure.length ? `(${pressure.length} signals)` : "(no flags)";
  document.getElementById("gmOutcomeMeta").textContent = `Actual player points are reconciled after the NFL week closes. ${helpfulRate}. Confidence adapts after 5 ratings per category.`;
  renderGmOutcomeScorecard(adviceSnapshots, feedback, leagueKey);
  if (pressure.length) {
    const injuryCount = pressure.filter(item => item.title.includes("risk is concentrated")).length;
    const byeCount = pressure.filter(item => item.title.includes("on bye across leagues")).length;
    const gapCount = pressure.filter(item => item.type === "Portfolio roster gap").length;
    const counts = [`${injuryCount} concentrated injury risk${injuryCount === 1 ? "" : "s"}`, `${byeCount} shared bye conflict${byeCount === 1 ? "" : "s"}`, `${gapCount} roster depth gap${gapCount === 1 ? "" : "s"}`].filter((label, index) => [injuryCount, byeCount, gapCount][index] > 0);
    pressureList.innerHTML = `<div class="portfolio-pressure-summary"><strong>${pressure.length} portfolio signal${pressure.length === 1 ? "" : "s"}</strong><span>${draftEscapeHtml(counts.join(" · "))}</span><small>${draftEscapeHtml(pressure.slice(0, 3).map(item => item.title).join(" · "))}</small></div><button type="button" class="btn-builder-action" data-gm-open="portfolio">Review leagues</button>`;
  } else pressureList.innerHTML = `<p class="draft-empty">No cross-league concentration or base-position gaps detected in the tracked rosters.</p>`;
  list.innerHTML = visibleRecommendations.length
    ? visibleRecommendations.map(item => renderGmInboxAction(item, false, feedback, leagueKey, adviceSnapshots)).join("")
    : `<p class="draft-empty">${activeRecommendations.length ? "No open actions match this filter." : "You're caught up on detected actions for this roster. Check data freshness and confirm your lineup in your provider."}</p>`;
  if (completedList) completedList.innerHTML = closedRecommendations.length ? closedRecommendations.map(item => renderGmInboxAction(item, true, feedback, leagueKey, adviceSnapshots)).join("") : `<p class="draft-empty">No completed or dismissed actions this week.</p>`;
}

function renderGmInboxAction(item, isClosed, feedback, leagueKey, adviceSnapshots) {
  const key = getGmRecommendationKey(item);
  const record = feedback[key] || {};
  const action = item.actionKind || (item.type === "Waiver" ? "waivers" : item.type.toLowerCase().includes("trade") ? "trade" : "lineup");
  const confidence = getConfidenceLabel(item, feedback, leagueKey, adviceSnapshots);
  const controls = record.status === "done"
    ? `<span class="gm-action-state">Done</span><button type="button" class="btn-builder-action" data-gm-feedback="true" data-gm-type="${draftEscapeHtml(item.type)}" data-gm-value="1" data-gm-id="${draftEscapeHtml(key)}">Helpful</button><button type="button" class="btn-builder-action" data-gm-feedback="true" data-gm-type="${draftEscapeHtml(item.type)}" data-gm-value="0" data-gm-id="${draftEscapeHtml(key)}">Missed</button>`
    : record.status === "dismissed" || (record.status === "snoozed" && record.snoozedUntil > Date.now())
      ? `<span class="gm-action-state">${record.status === "snoozed" ? "Snoozed for up to 1 hour" : "Dismissed"}</span><button type="button" class="btn-builder-action" data-gm-state="open" data-gm-id="${draftEscapeHtml(key)}">Reopen</button>`
      : `<button type="button" class="btn-builder-action" data-gm-state="done" data-gm-type="${draftEscapeHtml(item.type)}" data-gm-id="${draftEscapeHtml(key)}">Mark done</button><button type="button" class="btn-builder-action" data-gm-state="snoozed" data-gm-type="${draftEscapeHtml(item.type)}" data-gm-id="${draftEscapeHtml(key)}">Snooze 1 hour</button><button type="button" class="btn-builder-action" data-gm-state="dismissed" data-gm-type="${draftEscapeHtml(item.type)}" data-gm-id="${draftEscapeHtml(key)}">Dismiss</button>`;
  const tradeData = action === "trade" ? `data-gm-opponent="${draftEscapeHtml(item.opponentRosterId || "")}"` : "";
  const compare = item.comparisonPlayerId && item.playerId ? `<button type="button" class="btn-builder-action" data-compare-a="${draftEscapeHtml(item.comparisonPlayerId)}" data-compare-b="${draftEscapeHtml(item.playerId)}">Compare players</button>` : "";
  const review = `<button type="button" class="gm-review-button" data-gm-open="${draftEscapeHtml(action)}" data-gm-player="${draftEscapeHtml(item.playerId || "")}" ${tradeData}>${action === "trade" ? "Build trade" : action === "waivers" ? "Review pickup" : action === "watch" ? "Watch player" : action === "portfolio" ? "Review portfolio" : "Review lineup"}</button>`;
  const player = state.players[item.playerId];
  const photo = player ? `<span class="gm-move-photo" aria-hidden="true">${draftEscapeHtml(player.name.charAt(0))}<img src="${draftEscapeHtml(avatarUrl(player))}" alt="" loading="lazy" onerror="this.hidden=true"></span>` : "";
  return `<article class="gm-action-card ${item.level || "normal"}"><div class="gm-move-main">${photo}<div class="gm-move-copy"><small>${draftEscapeHtml(state.activeLeague?.name || "Selected league")} · Week ${state.week}</small><span class="recommendation-priority ${item.level || "normal"}">${item.level === "urgent" ? '<span class="gm-urgency">Urgent</span>' : ""}<span class="gm-move-type">${draftEscapeHtml(item.type)}</span></span><h3>${draftEscapeHtml(item.shortTitle || item.title)}</h3><span class="gm-action-value">${draftEscapeHtml(item.shortValue || item.value || "Review")}${item.type === "Start / sit" ? " projected gain" : ""}</span></div></div>${isClosed ? "" : review}<p class="gm-action-reason">${draftEscapeHtml(item.detail)}</p><div class="gm-action-controls">${controls}</div><details class="gm-action-details"><summary>Evidence &amp; comparison</summary><span class="gm-confidence">${draftEscapeHtml(confidence)}</span>${compare}</details></article>`;
}

function handleGMInboxClick(event) {
  const feedbackButton = event.target.closest("[data-gm-feedback]");
  const stateButton = event.target.closest("[data-gm-state]");
  const actionButton = event.target.closest("[data-gm-open]");
  if (feedbackButton || stateButton) {
    const key = (feedbackButton || stateButton).dataset.gmId;
    const records = readGmFeedback();
    const existing = records[key] || {};
    if (feedbackButton) records[key] = { ...existing, type: feedbackButton.dataset.gmType || existing.type, helpful: feedbackButton.dataset.gmValue === "1", ratedAt: Date.now() };
    else records[key] = { ...existing, status: stateButton.dataset.gmState, snoozedUntil: stateButton.dataset.gmState === "snoozed" ? Date.now() + 3600000 : 0, leagueKey: getNewsletterLeagueKey(), type: stateButton.dataset.gmType || existing.type || "Other", week: state.week, updatedAt: Date.now() };
    try { localStorage.setItem("fantasy-front-office:gm-feedback:v1", JSON.stringify(records)); }
    catch (error) { setStatus(`Inbox action could not be saved: ${error.message}`); return; }
    renderGMInbox();
    return;
  }
  if (!actionButton) return;
  window.FFOUsage?.track("recommendation_review", { provider: state.activeLeague?.isDemo ? "demo" : state.provider || "none", tool: document.querySelector(".tab-page.active")?.id || "none" });
  const action = actionButton.dataset.gmOpen;
  const playerId = actionButton.dataset.gmPlayer;
  if (action === "watch" && playerId) { togglePlayerWatch(playerId); renderGMInbox(); return; }
  if (action === "waivers" && playerId) {
    const player = state.players[playerId];
    if (!player || state.managers.some(manager => manager.players.some(id => String(id) === String(playerId))) ||
      getPlayerGameDayStatus(player).locked || ["Out", "IR", "PUP", "Suspended"].includes(player.injuryStatus) || player.byeWeek === state.week) {
      setStatus("This pickup is no longer available for a current-week move. Reload to update recommendations.");
      return;
    }
    document.getElementById("waiverPos").value = player.position;
    waiverReviewPlayerId = String(playerId);
    document.querySelector('.nav-btn[data-tab="tab-waiver"]')?.click();
    renderWaiversTab();
    const row = [...document.querySelectorAll("#waiverTbl tbody tr")].find(row => row.dataset.waiverPlayer === waiverReviewPlayerId);
    if (row) { row.focus({ preventScroll: true }); row.scrollIntoView({ block: "nearest", inline: "nearest" }); }
    else setStatus("This pickup is no longer available in the selected league. Reload to update recommendations.");
    return;
  }
  if (action === "trade") {
    const ownIndex = state.managers.findIndex(manager => String(manager.rosterId) === String(state.managers[parseInt(document.getElementById("teamSelect")?.value || "0", 10)]?.rosterId));
    const opponentIndex = state.managers.findIndex(manager => String(manager.rosterId) === actionButton.dataset.gmOpponent);
    if (ownIndex < 0 || opponentIndex < 0 || ownIndex === opponentIndex ||
      !state.managers[ownIndex].players.some(id => String(id) === String(playerId))) {
      setStatus("This trade suggestion no longer matches the selected roster or partner. Reload to update recommendations.");
      return;
    }
    if (ownIndex >= 0) document.getElementById("tradeTeamA").value = String(ownIndex);
    if (opponentIndex >= 0) document.getElementById("tradeTeamB").value = String(opponentIndex);
    state.tradeSideA = playerId ? [playerId] : [];
    state.tradeSideB = [];
    renderTradeBuilderSide(true); renderTradeBuilderSide(false); updateTradeEvaluation();
    document.querySelector('.nav-btn[data-tab="tab-trade"]')?.click();
    return;
  }
  const targetTab = action === "planner" ? "tab-planner" : action === "waivers" ? "tab-waiver" : action === "portfolio" ? "tab-intel" : "tab-opt";
  document.querySelector(`.nav-btn[data-tab="${targetTab}"]`)?.click();
}

function getPortfolioPlayerPoints(player, league) {
  const stats = state.rawStats[player.id];
  if (league.isDemo) return player.seasonPpg || player.projectedPoints;
  if (league.provider === "yahoo") return league === state.activeLeague ? player.seasonPpg : null;
  const games = Math.max(1, Number(stats?.gp || stats?.gms_active || 1));
  if (league.provider === "espn") {
    const entries = (league.espnData?.teams || []).flatMap(team => team.roster?.entries || []);
    const source = entries.find(entry => ESPN_PLAYER_TO_INTERNAL_ID.get(String((entry.playerPoolEntry?.player || entry.player || {}).id)) === player.id);
    const season = (source?.playerPoolEntry?.player?.stats || source?.player?.stats || []).find(row => Number(row.scoringPeriodId) === 0 && Number(row.statSourceId) === 0);
    return season?.appliedAverage !== null && season?.appliedAverage !== undefined && Number.isFinite(Number(season.appliedAverage)) ? Number(season.appliedAverage) : null;
  }
  const scored = scoreConfiguredStats(stats, league.scoringSettings || {}, player.position, league.provider).points;
  return scored === null ? null : scored / games;
}

function getPortfolioStarterSlots(roster, position) {
  const positions = roster.rosterPositions || [];
  const slots = positions.length ? positions.filter(slot => !["BN", "IR", "TAXI"].includes(slot)) : ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "K", "DEF"];
  return slots.filter(slot => isPosEligible(position, slot)).length;
}

function renderPortfolioMoveComparison() {
  const select = document.getElementById("portfolioMovePlayer");
  const table = document.getElementById("portfolioMoveTable");
  if (!select || !table) return;
  const candidates = Object.values(state.players)
    .filter(player => !player.isPick && player.isCurrentNfl && ["QB", "RB", "WR", "TE", "K", "DEF"].includes(player.position))
    .sort((a, b) => ((b.vorpScore || 0) - (a.vorpScore || 0)) || ((b.projectedPoints || 0) - (a.projectedPoints || 0)))
    .slice(0, 300);
  const selectedId = select.value;
  select.innerHTML = `<option value="">Choose a player</option>${candidates.map(player => `<option value="${draftEscapeHtml(player.id)}">${draftEscapeHtml(player.name)} · ${draftEscapeHtml(player.position)} · ${draftEscapeHtml(player.team || "FA")}</option>`).join("")}`;
  if (candidates.some(player => player.id === selectedId)) select.value = selectedId;
  const player = state.players[select.value];
  if (!player) { table.innerHTML = `<div class="draft-empty">Select a player to compare the move across your leagues.</div>`; return; }

  const results = state.leagues.map(league => {
    const cacheKey = `${league.provider}:${league.leagueId}`;
    const rosters = portfolioState.rostersByLeague.get(cacheKey) || [];
    const rosterId = state.portfolioRosterSelections[cacheKey];
    const roster = rosters.find(item => item.teamId === rosterId) || rosters[0];
    if (!roster) return { league, roster: null, status: "Roster unavailable" };
    const owner = rosters.find(item => item.players.includes(player.id));
    if (owner) return { league, roster, status: owner.teamId === roster.teamId ? "Already on your roster" : `Rostered by ${owner.name}`, outlook: "Unavailable", points: getPortfolioPlayerPoints(player, league) };
    const ownedAtPosition = roster.players.map(id => state.players[id]).filter(item => item && !item.isPick && item.position === player.position);
    const starterSlots = getPortfolioStarterSlots(roster, player.position);
    const need = Math.max(0, starterSlots - ownedAtPosition.length);
    const replacements = ownedAtPosition.map(item => getPortfolioPlayerPoints(item, league));
    const points = getPortfolioPlayerPoints(player, league);
    if (points === null || replacements.some(value => value === null)) return { league, roster, status: "Available; scoring inputs incomplete", outlook: "Scoring estimate unavailable", points: null };
    const replacement = replacements.sort((a, b) => a - b)[Math.max(0, ownedAtPosition.length - starterSlots)] || 0;
    const impact = Math.max(0, points - replacement);
    return { league, roster, status: "Available", need: need ? `Starter need (${need})` : "Depth", points, impact, outlook: need ? "Priority add" : impact >= 8 ? "Useful depth" : "Low priority" };
  });
  const tone = result => !result.roster ? "muted" : result.status === "Available" ? (result.outlook === "Priority add" ? "good" : result.outlook === "Useful depth" ? "accent" : "muted") : result.status === "Already on your roster" ? "accent" : "muted";
  table.innerHTML = `<div class="pf-move-player">${renderPlayerProfile(player)}</div><div class="pf-move-grid">${results.map(result => result.roster
    ? `<article class="pf-move-card is-${tone(result)}"><header><strong>${draftEscapeHtml(result.league.name)}</strong><small>${draftEscapeHtml(result.roster.name)}</small></header>
        <div class="pf-move-ppg"><b>${result.points == null ? "--" : result.points.toFixed(1)}</b><small>est. PPG</small></div>
        <span class="pf-move-outlook">${draftEscapeHtml(result.outlook || "--")}${result.impact ? ` · +${result.impact.toFixed(1)}` : ""}</span>
        <small class="pf-move-status">${draftEscapeHtml(result.status)}${result.need ? ` · ${draftEscapeHtml(result.need)}` : ""}</small></article>`
    : `<article class="pf-move-card is-muted"><header><strong>${draftEscapeHtml(result.league.name)}</strong></header><small class="pf-move-status">${draftEscapeHtml(result.status)}</small></article>`
  ).join("")}</div>`;
}

function loadPlayerAlertState() {
  if (playerAlertState.loaded) return;
  playerAlertState.loaded = true;
  try {
    const saved = JSON.parse(localStorage.getItem("fantasy-front-office:player-alerts") || "null");
    if (saved && typeof saved === "object") {
      playerAlertState.watchlist = Array.isArray(saved.watchlist) ? saved.watchlist : [];
      playerAlertState.events = Array.isArray(saved.events) ? saved.events : [];
      playerAlertState.snapshots = saved.snapshots && typeof saved.snapshots === "object" ? saved.snapshots : {};
    }
  } catch (error) {
    setStatus(`Saved player updates could not be loaded: ${error.message}`);
  }
}

function savePlayerAlertState() {
  try {
    localStorage.setItem("fantasy-front-office:player-alerts", JSON.stringify({
      watchlist: playerAlertState.watchlist, events: playerAlertState.events, snapshots: playerAlertState.snapshots
    }));
  } catch (error) {
    setStatus(`Player update preferences are not saved: ${error.message}`);
  }
}

function getWatchedPlayerKey(playerId) {
  return `${state.activeLeague?.provider || state.provider}:${state.activeLeague?.leagueId || "none"}:${playerId}`;
}

function scanPlayerAlertChanges() {
  loadPlayerAlertState();
  if (!state.activeLeague || state.workspaceSnapshot || state.activeLeague.isDemo || state.activeLeague.provider === "yahoo") { renderPlayerAlerts(); return; }
  const severity = { Healthy: 0, Questionable: 1, Doubtful: 2, Out: 3, IR: 3, PUP: 3, Suspended: 3 };
  const rosteredIds = new Set(state.managers.flatMap(manager => manager.players));
  playerAlertState.watchlist.forEach(playerId => {
    const player = state.players[playerId];
    if (!player) return;
    const key = getWatchedPlayerKey(playerId);
    const next = { injuryStatus: player.injuryStatus || "Unknown", rostered: rosteredIds.has(playerId), checkedAt: Date.now() };
    const previous = playerAlertState.snapshots[key];
    if (previous && next.injuryStatus !== previous.injuryStatus) {
      const event = { id: `${key}:injury:${next.injuryStatus}:${Date.now()}`, playerId, leagueKey: getNewsletterLeagueKey(), title: `${player.name}: ${next.injuryStatus}`, detail: `Observed status changed from ${previous.injuryStatus} · ${state.activeLeague.name} · ${getPlayerStatusUpdate(player).label}`, level: (severity[next.injuryStatus] || 0) > (severity[previous.injuryStatus] || 0) ? next.injuryStatus === "Questionable" ? "high" : "urgent" : "normal", createdAt: Date.now() };
      playerAlertState.events.unshift(event);
      if (window.Notification?.permission === "granted") new Notification("Fantasy Front Office alert", { body: event.title });
    }
    if (previous?.rostered && !next.rostered) {
      const event = { id: `${key}:available:${Date.now()}`, playerId, leagueKey: getNewsletterLeagueKey(), title: `${player.name} became available`, detail: `No longer on a roster in ${state.activeLeague.name}; verify provider availability`, level: "normal", createdAt: Date.now() };
      playerAlertState.events.unshift(event);
      if (window.Notification?.permission === "granted") new Notification("Fantasy Front Office alert", { body: event.title });
    }
    playerAlertState.snapshots[key] = next;
  });
  playerAlertState.events = playerAlertState.events.slice(0, 30);
  savePlayerAlertState();
  renderPlayerAlerts();
}

function togglePlayerWatch(playerId) {
  loadPlayerAlertState();
  const index = playerAlertState.watchlist.indexOf(playerId);
  if (index >= 0) playerAlertState.watchlist.splice(index, 1);
  else {
    const player = state.players[playerId];
    if (!player) return;
    playerAlertState.watchlist.push(playerId);
    if (state.activeLeague) playerAlertState.snapshots[getWatchedPlayerKey(playerId)] = {
      injuryStatus: player.injuryStatus || "Healthy",
      rostered: state.managers.some(manager => manager.players.includes(playerId)),
      checkedAt: Date.now()
    };
  }
  savePlayerAlertState();
  renderPlayerAlerts();
  renderWeeklyRecommendations();
}

function renderPlayerAlerts() {
  const selector = document.getElementById("alertPlayerSelect");
  const feed = document.getElementById("playerAlertFeed");
  const watchlist = document.getElementById("playerWatchlist");
  const permissionStatus = document.getElementById("alertPermissionStatus");
  if (!selector || !feed || !watchlist) return;
  loadPlayerAlertState();
  const watched = new Set(playerAlertState.watchlist);
  const candidates = Object.values(state.players).filter(player => !player.isPick && player.isCurrentNfl && !watched.has(player.id)).sort((a, b) => (b.baseValue || 0) - (a.baseValue || 0)).slice(0, 300);
  const selected = selector.value;
  selector.innerHTML = `<option value="">Choose a player to watch</option>${candidates.map(player => `<option value="${draftEscapeHtml(player.id)}">${draftEscapeHtml(player.name)} · ${draftEscapeHtml(player.position)} · ${draftEscapeHtml(player.team || "FA")}</option>`).join("")}`;
  if (candidates.some(player => player.id === selected)) selector.value = selected;
  feed.innerHTML = playerAlertState.events.length ? playerAlertState.events.slice(0, 12).map(event =>
    `<div class="player-alert-item ${event.level}"><div><strong>${draftEscapeHtml(event.title)}</strong><span>${draftEscapeHtml(event.detail)} · ${new Date(event.createdAt).toLocaleString()}</span></div><button class="player-alert-remove" data-dismiss-alert="${draftEscapeHtml(event.id)}" type="button">Dismiss</button></div>`
  ).join("") : `<div class="draft-empty">No new watchlist alerts.</div>`;
  watchlist.innerHTML = playerAlertState.watchlist.length ? playerAlertState.watchlist.map(playerId => {
    const player = state.players[playerId];
    const snapshot = playerAlertState.snapshots[getWatchedPlayerKey(playerId)];
    const update = player ? getPlayerStatusUpdate(player) : null;
    return `<div class="player-watch-item"><div><strong>${draftEscapeHtml(player?.name || playerId)}</strong><span>${draftEscapeHtml(player?.position || "")} · ${draftEscapeHtml(player?.injuryStatus || "Unknown status")}${snapshot ? snapshot.rostered ? " · Last observed rostered" : " · Last observed available" : " · Availability unchecked"}</span>${update ? `<span>${draftEscapeHtml(update.label)}${update.url ? ` · <a href="${update.url}" target="_blank" rel="noopener">Player source</a>` : ""}</span>` : ""}</div><button class="player-alert-remove" data-remove-watch="${draftEscapeHtml(playerId)}" type="button">Unwatch</button></div>`;
  }).join("") : `<div class="draft-empty">No players watched yet.</div>`;
  if (permissionStatus) permissionStatus.textContent = window.Notification
    ? `Observed changes on sync · Browser notifications ${Notification.permission === "granted" ? "enabled while this page is open" : "optional; page must stay open"} · Not a live news feed`
    : "Observed changes on sync; not a live news feed. Browser notifications unavailable.";
}

async function enablePlayerBrowserAlerts() {
  const status = document.getElementById("alertPermissionStatus");
  if (!window.Notification) { if (status) status.textContent = "Browser notifications are unavailable in this browser."; return; }
  const permission = await Notification.requestPermission();
  if (status) status.textContent = permission === "granted" ? "Notifications enabled while this page is open; changes are checked on sync, not in the background." : "Browser notifications not enabled; changes remain visible on sync.";
}

function renderPortfolioPlayerTile(player, extraHTML = "", className = "") {
  return `<div class="pf-player ${className}">${renderComparisonPortrait(player)}<div class="pf-player-body"><strong>${draftEscapeHtml(player.name)}</strong><small><span class="pos-pill" style="${posBadgeStyle(player.position)}">${draftEscapeHtml(player.position)}</span>${draftEscapeHtml(player.team || "FA")}</small>${extraHTML ? `<div class="pf-player-meta">${extraHTML}</div>` : ""}</div></div>`;
}

function renderExposureDots(count, total) {
  const dots = total <= 8 ? Array.from({ length: total }, (_, index) => `<i class="${index < count ? "on" : ""}"></i>`).join("") : "";
  return `<span class="pf-dots" title="${count} of ${total} leagues">${dots}<b>${count}/${total}</b></span>`;
}

function renderLeagueTags(names) {
  return `<span class="pf-league-tags">${names.map(name => `<span class="pf-league-tag" title="${draftEscapeHtml(name)}">${draftEscapeHtml(name)}</span>`).join("")}</span>`;
}

function buildByeWeekSummary(trackedRosters) {
  const weeks = new Map();
  trackedRosters.forEach(({ league, roster }) => {
    const starters = new Set(roster.starters || []);
    [...new Set(roster.players || [])].forEach(id => {
      const player = state.players[id];
      const week = Number(player?.byeWeek);
      if (!player || player.isPick || !week) return;
      if (!weeks.has(week)) weeks.set(week, new Map());
      const byPlayer = weeks.get(week);
      if (!byPlayer.has(id)) byPlayer.set(id, { player, leagues: [], starterIn: [] });
      byPlayer.get(id).leagues.push(league.name);
      if (starters.has(id)) byPlayer.get(id).starterIn.push(league.name);
    });
  });
  return [...weeks.entries()].sort((a, b) => a[0] - b[0]).map(([week, byPlayer]) => {
    const entries = [...byPlayer.values()].sort((a, b) => (b.starterIn.length - a.starterIn.length) || (b.leagues.length - a.leagues.length) || ((b.player.baseValue || 0) - (a.player.baseValue || 0)));
    const perLeague = trackedRosters.map(({ league }) => ({
      name: league.name,
      starters: entries.filter(entry => entry.starterIn.includes(league.name)).length,
      total: entries.filter(entry => entry.leagues.includes(league.name)).length
    })).filter(item => item.total);
    const peak = Math.max(0, ...perLeague.map(item => item.starters));
    return { week, entries, perLeague, peak, level: peak >= 3 ? "heavy" : peak >= 2 ? "watch" : "light",
      starters: entries.reduce((sum, entry) => sum + entry.starterIn.length, 0) };
  });
}

function renderByeBoard(container, trackedRosters) {
  const summary = buildByeWeekSummary(trackedRosters);
  if (!summary.length) { container.innerHTML = `<div class="draft-empty">No bye-week data for these rosters.</div>`; return; }
  const current = Number(state.currentNflWeek) || Number(state.week) || 1;
  const multi = trackedRosters.length > 1;
  const byWeek = new Map(summary.map(item => [item.week, item]));
  const first = summary[0].week, last = summary[summary.length - 1].week;
  const maxPlayers = Math.max(...summary.map(item => item.entries.length));
  const levelLabel = { heavy: "Rough week", watch: "Plan ahead", light: "Light" };
  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const cells = [];
  for (let week = first; week <= last; week++) {
    const item = byWeek.get(week);
    const count = item?.entries.length || 0;
    cells.push(`<button type="button" class="bye-cell ${item ? `is-${item.level}` : "is-empty"} ${week < current ? "is-past" : ""} ${week === current ? "is-now" : ""}" ${item ? `data-bye-jump="${week}"` : "disabled"} title="Week ${week}: ${item ? `${plural(count, "player")}, ${plural(item.starters, "starter")}` : "no byes"}">
      <span class="bye-cell-bar"><i style="height:${count ? Math.max(12, Math.round(count / maxPlayers * 100)) : 0}%"></i></span><b>${count || ""}</b><small>W${week}</small></button>`);
  }
  const card = item => {
    const diff = item.week - current;
    const when = diff < 0 ? "Done" : diff === 0 ? "This week" : diff === 1 ? "Next week" : `In ${diff} weeks`;
    return `<article class="bye-card is-${item.level}" data-bye-week="${item.week}">
      <header>
        <div class="bye-card-week"><small>Week</small><strong>${item.week}</strong></div>
        <div class="bye-card-title"><b>${plural(item.entries.length, "player")} out · ${item.starters ? plural(item.starters, "starter") : "none in your lineup"}</b><span>${when}</span></div>
        <span class="bye-sev">${levelLabel[item.level]}</span>
      </header>
      ${multi ? `<div class="bye-league-row">${item.perLeague.map(league => `<span class="bye-league ${league.starters >= 3 ? "is-heavy" : league.starters >= 2 ? "is-watch" : ""}"><b>${draftEscapeHtml(league.name)}</b>${plural(league.starters, "starter")}${league.total > league.starters ? ` · ${league.total - league.starters} bench` : ""}</span>`).join("")}</div>` : ""}
      <div class="pf-player-grid">${item.entries.map(entry => renderPortfolioPlayerTile(entry.player,
        `${entry.starterIn.length ? `<span class="bye-tag is-starter">Starter${multi && entry.leagues.length > 1 ? ` in ${entry.starterIn.length}` : ""}</span>` : `<span class="bye-tag">Bench</span>`}${multi ? renderLeagueTags(entry.leagues) : ""}`,
        entry.starterIn.length ? "is-starter" : "")).join("")}</div>
    </article>`;
  };
  const upcoming = summary.filter(item => item.week >= current);
  const past = summary.filter(item => item.week < current);
  container.innerHTML = `<div class="bye-strip" role="group" aria-label="Players on bye by week">${cells.join("")}</div>
    <div class="bye-legend"><span class="is-heavy">3+ starters out in a league</span><span class="is-watch">2 starters</span><span class="is-light">0–1 starters</span></div>
    ${upcoming.length ? upcoming.map(card).join("") : `<div class="draft-empty">No bye weeks left for these rosters.</div>`}
    ${past.length ? `<details class="gm-secondary bye-past"><summary>Earlier byes (${plural(past.length, "week")})</summary>${past.map(card).join("")}</details>` : ""}`;
  container.onclick = event => {
    const button = event.target.closest("[data-bye-jump]");
    if (!button) return;
    const target = container.querySelector(`[data-bye-week="${button.dataset.byeJump}"]`);
    if (!target) return;
    target.closest("details")?.setAttribute("open", "");
    target.scrollIntoView({ behavior: "smooth", block: "nearest" });
    target.classList.remove("is-flash");
    void target.offsetWidth;
    target.classList.add("is-flash");
  };
}

async function renderLeagueIntelTab(forceRefresh = false) {
  populateHistorySeasonOptions();
  const selectors = document.getElementById("portfolioRosterSelectors");
  const exposureTable = document.getElementById("portfolioExposureTable");
  const byeTable = document.getElementById("portfolioByeTable");
  const tendencyTable = document.getElementById("managerTendencyTable");
  if (!selectors || !exposureTable || !byeTable || !tendencyTable) return;
  if (!Object.keys(state.portfolioRosterSelections).length) {
    try { state.portfolioRosterSelections = JSON.parse(localStorage.getItem("fantasy-front-office:portfolio-rosters") || "{}"); } catch {}
  }
  if (forceRefresh) portfolioState.rostersByLeague.clear();
  if (!state.leagues.length) {
    selectors.innerHTML = `<div class="draft-empty">Connect an account or import a league to compare rosters.</div>`;
    exposureTable.innerHTML = `<div class="draft-empty">No league data loaded.</div>`;
    byeTable.innerHTML = `<div class="draft-empty">No league data loaded.</div>`;
    tendencyTable.innerHTML = `<div class="draft-empty">No active league selected.</div>`;
    renderWeeklyRecommendations();
    renderPortfolioMoveComparison();
    renderPlayerAlerts();
    renderHistoricalRows([]);
    renderWeeklyLeagueReport();
    renderPickemChallenge();
    return;
  }

  const meta = document.getElementById("portfolioMeta");
  if (meta) meta.textContent = "Loading rosters across connected leagues...";
  const results = await Promise.all(state.leagues.map(async league => {
    try { return { league, rosters: await getPortfolioLeagueRosters(league) }; }
    catch (error) { return { league, rosters: [], error }; }
  }));
  const available = results.filter(result => result.rosters.length);
  if (meta) meta.textContent = `${available.length} of ${state.leagues.length} connected leagues have roster data. Select your roster in each league.`;

  selectors.innerHTML = available.map(({ league, rosters }) => {
    const key = `${league.provider}:${league.leagueId}`;
    const preferred = rosters.find(roster => league.provider === "sleeper" && roster.ownerId === String(state.userId)) || rosters[0];
    const selected = state.portfolioRosterSelections[key] || preferred.teamId;
    state.portfolioRosterSelections[key] = selected;
    return `<label>${draftEscapeHtml(league.name)}<select data-portfolio-league="${draftEscapeHtml(key)}">${rosters.map(roster => `<option value="${draftEscapeHtml(roster.teamId)}" ${roster.teamId === selected ? "selected" : ""}>${draftEscapeHtml(roster.name)}</option>`).join("")}</select></label>`;
  }).join("");

  const exposure = new Map();
  const trackedRosters = [];
  available.forEach(({ league, rosters }) => {
    const key = `${league.provider}:${league.leagueId}`;
    const roster = rosters.find(item => item.teamId === state.portfolioRosterSelections[key]);
    if (!roster) return;
    trackedRosters.push({ league, roster });
    [...new Set(roster.players)].forEach(playerId => {
      const player = state.players[playerId];
      if (!player || player.isPick) return;
      if (!exposure.has(playerId)) exposure.set(playerId, { player, leagues: [] });
      exposure.get(playerId).leagues.push(league.name);
    });
  });
  const exposureRows = [...exposure.values()].sort((a, b) => (b.leagues.length - a.leagues.length) || ((b.player.baseValue || 0) - (a.player.baseValue || 0)));
  const summary = document.getElementById("portfolioSummary");
  if (summary) summary.innerHTML = [
    ["Tracked leagues", trackedRosters.length],
    ["Unique players", exposure.size],
    ["Highest exposure", exposureRows[0] ? `${exposureRows[0].player.name} · ${exposureRows[0].leagues.length}/${trackedRosters.length}` : "--"]
  ].map(([label, value]) => `<div><span>${label}</span><strong>${draftEscapeHtml(value)}</strong></div>`).join("");

  exposureTable.innerHTML = exposureRows.length
    ? exposureRows.slice(0, 60).map(({ player, leagues }) => renderPortfolioPlayerTile(player, `${renderExposureDots(leagues.length, trackedRosters.length)}${trackedRosters.length > 1 ? renderLeagueTags(leagues) : ""}`)).join("")
    : `<div class="draft-empty">Choose a roster with player data to see exposure.</div>`;

  renderByeBoard(byeTable, trackedRosters);

  const tendencies = state.managerTendencies || [];
  const tendencyMeta = document.getElementById("tendencyMeta");
  if (tendencyMeta) tendencyMeta.textContent = state.activeLeague?.provider === "espn"
    ? "Transaction and draft tendencies use history included by ESPN for the connected league."
    : "Recent completed acquisitions, trades, and draft picks in the active league.";
  const tendencyRows = tendencies.map(profile => {
    const manager = state.managers.find(item => String(item.rosterId) === String(profile.rosterId));
    return { profile, manager, name: manager?.teamName || `Team ${profile.rosterId}`,
      positions: Object.entries(profile.positions || {}).sort((a, b) => b[1] - a[1]),
      draftPositions: Object.entries(profile.draftPositions || {}).sort((a, b) => b[1] - a[1]) };
  }).sort((a, b) => (b.profile.acquisitions - a.profile.acquisitions));
  const mixBar = (entries, label) => {
    const total = entries.reduce((sum, [, count]) => sum + count, 0);
    if (!total) return "";
    return `<div class="tendency-mix"><small>${label}</small><div class="tendency-bar">${entries.map(([position, count]) =>
      `<span style="flex:${count};${posBadgeStyle(position)}" title="${draftEscapeHtml(`${position} ${count}`)}">${count / total >= 0.18 ? `${draftEscapeHtml(position)} ${count}` : ""}</span>`).join("")}</div></div>`;
  };
  tendencyTable.innerHTML = tendencyRows.length ? tendencyRows.map(({ profile, manager, name, positions, draftPositions }) => {
    const [teamName, managerName] = splitTeamLabel({ teamName: name, rosterId: profile.rosterId });
    return `<article class="tendency-card">
      <header>${manager ? renderTeamAvatarHTML(manager) : ""}<div><strong>${draftEscapeHtml(teamName)}</strong>${managerName ? `<small>${draftEscapeHtml(managerName)}</small>` : ""}</div>${positions[0] ? `<span class="pos-pill" style="${posBadgeStyle(positions[0][0])}" title="Most acquired">${draftEscapeHtml(positions[0][0])}</span>` : ""}</header>
      <div class="tendency-stats"><div><b>${profile.acquisitions}</b><small>Adds</small></div><div><b>${profile.trades}</b><small>Trades</small></div><div><b>${profile.draftPicks || 0}</b><small>Draft picks</small></div></div>
      ${mixBar(positions, "Adds by position")}${mixBar(draftPositions, "Draft by position")}
    </article>`;
  }).join("") : `<div class="draft-empty">No transaction or draft history available for the active league yet.</div>`;
  renderWeeklyRecommendations();
  renderPortfolioMoveComparison();
  renderPlayerAlerts();
  renderWeeklyLeagueReport();
  renderPickemChallenge();
}

const playoffForecasts = new Map();
const playoffForecastLoads = new Set();

function renderPlayoffForecast() {
  const key = getLeagueRecordsKey();
  const status = document.getElementById("playoffForecastStatus");
  const results = document.getElementById("playoffForecastResults");
  const button = document.getElementById("runPlayoffForecast");
  if (!status || !results || !button) return;
  if (window.FFOPlayoffResults?.seasonOver()) {
    button.hidden = true;
    status.textContent = "The regular season is over, so there are no odds left to simulate. Choose Playoff bracket to see who is still playing.";
    results.replaceChildren();
    return;
  }
  button.disabled = playoffForecastLoads.has(key);
  const entry = playoffForecasts.get(key);
  button.hidden = !entry && !button.disabled;
  button.textContent = button.disabled ? "Running 5,000 trials…" : "Refresh scenarios";
  status.textContent = button.disabled ? "Running 5,000 trials with your league settings…" :
    entry?.error || (entry ? `${entry.report.iterations.toLocaleString()} trials · through Week ${entry.report.completedWeeks} · ${entry.report.playoffTeams} playoff teams${entry.updatedAt ? ` · updated ${new Date(entry.updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}` :
      state.activeLeague ? "Loading playoff scenarios…" : "Connect a league to see playoff scenarios.");
  results.replaceChildren();
  setPageNote("playoffNotes", "");
  if (!entry?.report || entry.error) return;
  const { report } = entry;
  setPageNote("playoffNotes", `<p class="comparison-note">Each trial plays out the rest of your league schedule using every team's scoring average and variance so far, then runs your league's playoff format. Ties break on record, then points for. Injuries, byes and lineup changes are not modeled. Seed ${report.seed}.</p>`);
  const percent = count => `${(count / report.iterations * 100).toFixed(1)}%`;
  const names = new Map(report.teams.map(team => [team.id, team.name]));
  const escape = draftEscapeHtml;
  results.innerHTML = `<div class="table-wrap" role="region" aria-label="Schedule simulation estimates" tabindex="0"><table class="comparison-table"><caption>Regular-season qualification and full playoff path estimates</caption><thead><tr><th scope="col">Team</th><th scope="col">Score mean ± SD</th><th scope="col">Final win equivalents</th><th scope="col">Qualify</th><th scope="col">First-round bye</th><th scope="col">Reach final</th><th scope="col">Champion</th><th scope="col">Qualify given next win</th></tr></thead><tbody>${report.teams.map(team => {
      const opponent = team.nextOpponentId;
      return `<tr><th scope="row">${escape(team.name)}</th><td>${team.mean.toFixed(1)} ± ${team.deviation.toFixed(1)}</td><td>${team.expectedWinEquivalents.toFixed(2)}</td><td>${percent(team.qualified)}</td><td>${percent(team.bye)}</td><td>${percent(team.finalists)}</td><td>${percent(team.champion)}</td><td>${team.winNext ? `${(team.qualifyWithWin / team.winNext * 100).toFixed(1)}%` : "No sampled wins"}<br><small>vs ${escape(names.get(opponent))}; ${team.winNext} sampled wins</small></td></tr>`;
    }).join("")}</tbody></table></div>
    <p class="comparison-note">“Given next win” filters the same trials to those in which that team wins its next scheduled game; it is not a clinching guarantee or a causal estimate.</p>
    <details class="rivalry-details"><summary>Final seed distributions</summary><div class="table-wrap" role="region" aria-label="Final seed distributions" tabindex="0"><table class="comparison-table"><caption>Every team's simulated finish, including teams outside the playoff field</caption><thead><tr><th scope="col">Team</th>${report.teams.map((_, index) => `<th scope="col">#${index + 1}</th>`).join("")}</tr></thead><tbody>${report.teams.map(team => `<tr><th scope="row">${escape(team.name)}</th>${team.seeds.map(count => `<td>${percent(count)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
}

async function runPlayoffForecast({ fresh = false } = {}) {
  const league = state.activeLeague;
  const key = getLeagueRecordsKey();
  if (playoffForecastLoads.has(key)) return;
  playoffForecastLoads.add(key);
  renderPlayoffForecast();
  try {
    if (!league || league.provider !== "sleeper" || league.isDemo || state.workspaceSnapshot) {
      throw new Error("Playoff scenarios need a live Sleeper league.");
    }
    const input = await FFOPlayoffs.loadSleeper({ ...league }, fetchJson);
    const seed = fresh ? 1 + Math.floor(Math.random() * 0xfffffffe) : undefined;
    playoffForecasts.set(key, { report: FFOPlayoffs.simulate(input, 5000, seed), updatedAt: Date.now() });
  } catch (error) {
    playoffForecasts.set(key, { error: `Scenarios unavailable for this league: ${error.message}` });
  } finally {
    playoffForecastLoads.delete(key);
    if (getLeagueRecordsKey() === key) { renderPlayoffBracketTab(); renderStandingsTab(); }
  }
}

function ensurePlayoffForecast() {
  const key = getLeagueRecordsKey();
  if (window.FFOPlayoffResults?.seasonOver()) { FFOPlayoffResults.ensure(); return; }
  if (!key || playoffForecastLoads.has(key)) return;
  const entry = playoffForecasts.get(key);
  const live = state.activeLeague?.provider === "sleeper" && !state.activeLeague.isDemo && !state.workspaceSnapshot;
  // A snapshot shown before the live league loads caches an error; retry once the league is live.
  if (entry && !(entry.error && live)) return;
  runPlayoffForecast();
}

function getPlayoffForecastReport() {
  const entry = playoffForecasts.get(getLeagueRecordsKey());
  return entry && !entry.error ? entry.report : null;
}

// Playoff column text. Once the regular season ends there are results, not odds.
function playoffStanding(manager, simulatedPct) {
  const results = window.FFOPlayoffResults;
  if (results?.seasonOver()) {
    const status = results.status(manager.rosterId);
    return { over: true, pct: null, text: status?.label || "--", state: status?.state || "", sort: status ? 100 - status.sort : -1 };
  }
  const pct = Number.isFinite(simulatedPct) ? simulatedPct : Number.isFinite(manager.playoffPct) ? manager.playoffPct : null;
  return { over: false, pct, text: pct === null ? "--" : `${pct.toFixed(0)}%`, state: "", sort: pct ?? -1 };
}

function playoffSummary(manager) {
  const { over, text } = playoffStanding(manager);
  return over ? (text === "--" ? "" : text) : `${text} playoff odds`;
}

function rankManagersByCurrentStanding(managers) {
  const pct = m => { const games = (m.wins || 0) + (m.losses || 0) + (m.ties || 0); return games ? ((m.wins || 0) + (m.ties || 0) / 2) / games : 0; };
  return [...managers].sort((a, b) => (pct(b) - pct(a)) || ((b.pf || 0) - (a.pf || 0)) || ((a.pa || 0) - (b.pa || 0)));
}

function getPlayoffStandings() {
  const report = getPlayoffForecastReport();
  const simById = new Map((report?.teams || []).map(team => [String(team.id), team]));
  const current = rankManagersByCurrentStanding(state.managers);
  const currentSeed = new Map(current.map((m, index) => [m.rosterId, index + 1]));
  const avgSeed = m => {
    const team = simById.get(String(m.rosterId));
    return team ? team.seeds.reduce((sum, count, index) => sum + count * (index + 1), 0) / report.iterations : null;
  };
  const useSim = report && state.managers.every(m => simById.has(String(m.rosterId)));
  const projected = [...state.managers].sort(useSim
    ? (a, b) => (avgSeed(a) - avgSeed(b)) || (currentSeed.get(a.rosterId) - currentSeed.get(b.rosterId))
    : (a, b) => ((b.projW || 0) - (a.projW || 0)) || (currentSeed.get(a.rosterId) - currentSeed.get(b.rosterId)));
  const projectedSeed = new Map(projected.map((m, index) => [m.rosterId, index + 1]));
  const info = new Map(state.managers.map(m => {
    const team = useSim ? simById.get(String(m.rosterId)) : null;
    return [m.rosterId, {
      currentSeed: currentSeed.get(m.rosterId),
      projectedSeed: projectedSeed.get(m.rosterId),
      avgSeed: team ? avgSeed(m) : null,
      projWins: team ? team.expectedWinEquivalents : (Number.isFinite(m.projW) ? m.projW : null),
      playoffPct: team ? team.qualified / report.iterations * 100 : null,
      titlePct: team ? team.champion / report.iterations * 100 : null
    }];
  }));
  return { current, projected, info, fromSimulation: Boolean(useSim) };
}

function splitTeamLabel(manager) {
  const match = String(manager.teamName || "").match(/^(.*) \(([^)]+)\)$/);
  return match ? [match[1], match[2]] : [manager.teamName || `Team ${manager.rosterId}`, ""];
}

function renderTeamAvatarHTML(manager) {
  const [teamName] = splitTeamLabel(manager);
  const initials = draftEscapeHtml(teamName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase());
  const avatar = manager.ownerAvatar ? `<img src="${draftEscapeHtml(manager.ownerAvatar)}" alt="" onerror="this.remove()">` : "";
  return `<span class="team-initials" aria-hidden="true">${avatar || initials}</span>`;
}

function renderPlayoffBracketTab() {
  const view = ["odds", "push"].includes(state.playoffView) ? state.playoffView : "bracket";
  const viewSelect = document.getElementById("playoffView");
  if (viewSelect) viewSelect.value = view;
  document.querySelectorAll("[data-playoff-view]").forEach(section => { section.hidden = section.dataset.playoffView !== view; });
  if (view === "push") window.FFOPlayoffPush?.render();
  renderPlayoffForecast();
  const grid = document.getElementById("bracketGridContainer");
  const standingsTable = document.getElementById("playoffStandingsTable");
  if (!grid || !standingsTable) return;
  const escape = draftEscapeHtml;
  const seedMode = state.bracketSeedMode === "PROJ" ? "PROJ" : "CURRENT";
  document.querySelectorAll(".bracket-seed-btn").forEach(button => {
    const active = button.dataset.bracketSeed === seedMode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const resetButton = document.getElementById("resetBracketBtn");
  if (resetButton) resetButton.hidden = !Object.keys(state.bracketOverrides || {}).length;

  const pTeams = getResolvedPlayoffTeamCount();
  const reseedMode = getResolvedBracketReseedMode();
  const roundWeeks = getPlayoffRoundWeeksStructure();
  const allPoWeeks = getPlayoffWeeksForActiveLeague();
  const isFourTeam = pTeams === 4;
  const startWk = allPoWeeks[0], endWk = allPoWeeks[allPoWeeks.length - 1];
  const badge = document.getElementById("bracketFormatBadge");

  if (!state.managers || state.managers.length < 4) {
    if (badge) badge.textContent = "";
    grid.className = "bracket-grid";
    grid.innerHTML = `<div class="card-banner bracket-empty">Connect a league to see its playoff bracket.</div>`;
    standingsTable.innerHTML = "";
    const consolationSection = document.getElementById("consolationSection");
    if (consolationSection) consolationSection.hidden = true;
    return;
  }

  const standings = getPlayoffStandings();
  if (badge) badge.textContent = `${pTeams} teams · Weeks ${startWk}–${endWk}${reseedMode === "RESEED" ? " · Re-seeded" : ""} · Seeded by ${seedMode === "PROJ" ? (standings.fromSimulation ? "projected finish" : "projected record") : "current standings"}`;
  const seasonOver = Boolean(window.FFOPlayoffResults?.seasonOver());
  const real = Boolean(window.FFOPlayoffResults?.applies());
  const ranked = seedMode === "PROJ" && !seasonOver ? standings.projected : standings.current;
  const myRosterId = state.managers.find(m => state.userId && m.ownerId === state.userId)?.rosterId;
  const seedControls = document.querySelector("#tab-bracket .playoff-picture-controls");
  if (seedControls) seedControls.hidden = real;
  const hint = document.querySelector("#tab-bracket .bracket-hint");
  if (hint) hint.textContent = real ? "Numbers beside each team are regular-season standings. Projections and win chances are estimates."
    : `${seasonOver ? "This is a projection, not your league's real results. " : ""}Matchup scores use each lineup's playoff-week projections. Tap a team to advance it.`;
  if (real) {
    FFOPlayoffResults.render(grid, { seeds: new Map(standings.current.map((m, index) => [String(m.rosterId), index + 1])), myRosterId });
    renderPlayoffStandingsTable({ table: standingsTable, ranked, standings, pTeams, myRosterId });
    return;
  }
  const withRoundScores = (mgr, seed) => {
    const roundScores = roundWeeks.map(wks => wks.reduce((sum, week) => sum + calcPlayoffWeekProjection(mgr.players, week).total, 0));
    const coreNames = calcPlayoffWeekProjection(mgr.players, startWk).topNames.join(", ");
    return { ...mgr, seed, roundScores, coreNames };
  };
  const seeded = ranked.slice(0, Math.min(ranked.length, pTeams)).map((mgr, idx) => withRoundScores(mgr, idx + 1));
  function resolveSeries(matchKey, teamA, teamB, roundIdx) {
    const wks = roundWeeks[roundIdx] || [15];
    const scoreA = teamA.roundScores[roundIdx] || 0;
    const scoreB = teamB.roundScores[roundIdx] || 0;
    const probA = computeHeadToHeadWinProb(scoreA, scoreB, wks.length);
    const defWinner = scoreA >= scoreB ? teamA : teamB;
    const ovr = state.bracketOverrides[matchKey];
    const winner = ovr === teamA.rosterId ? teamA : (ovr === teamB.rosterId ? teamB : defWinner);
    const loser = winner.rosterId === teamA.rosterId ? teamB : teamA;
    return { matchKey, roundIdx, wks, teamA, teamB, scoreA, scoreB, probA, winner, loser };
  }

  const teamSubline = team => {
    const meta = standings.info.get(team.rosterId);
    const record = `${team.wins || 0}-${team.losses || 0}${team.ties ? `-${team.ties}` : ""}`;
    if (seedMode === "PROJ" && Number.isFinite(meta?.projWins)) return `${record} now · ${meta.projWins.toFixed(1)} proj W`;
    return `${record} · ${(team.pf || 0).toFixed(1)} PF`;
  };

  const renderSlotHTML = (series, team, prob, won) => `
    <button type="button" class="bracket-slot ${won ? "winner" : ""} ${team.rosterId === myRosterId ? "mine" : ""}" data-mkey="${series.matchKey}" data-rid="${team.rosterId}" aria-pressed="${won}">
      <span class="seed-pill ${team.seed <= 2 ? "top-seed" : ""}">${team.seed}</span>
      ${renderTeamAvatarHTML(team)}
      <span class="bracket-team"><strong>${escape(splitTeamLabel(team)[0])}</strong><small>${escape(teamSubline(team))}</small></span>
      <span class="bracket-score"><strong>${(team === series.teamA ? series.scoreA : series.scoreB).toFixed(1)}</strong><small class="${prob >= 50 ? "good" : ""}">${prob.toFixed(0)}%</small></span>
    </button>`;

  function renderMatchupCardHTML(title, series, extraClass = "") {
    const { teamA, teamB, probA, winner } = series;
    return `
      <div class="bracket-match-card${extraClass ? ` ${extraClass}` : ""}">
        <div class="bracket-match-hdr"><span>${escape(title)}</span><button type="button" class="bracket-h2h" onclick="openMatchupInSimulator(${teamA.rosterId}, ${teamB.rosterId})">Head-to-head</button></div>
        ${renderSlotHTML(series, teamA, probA, winner.rosterId === teamA.rosterId)}
        ${renderSlotHTML(series, teamB, 100 - probA, winner.rosterId === teamB.rosterId)}
      </div>`;
  }

  const fmtWeeks = wks => wks.length > 1 ? `Weeks ${wks[0]}–${wks[wks.length - 1]}` : `Week ${wks[0]}`;
  const columnHeader = (title, wks) => `<div class="bracket-col-hdr"><strong>${title}</strong><span>${fmtWeeks(wks)}</span></div>`;
  const placementRowHTML = (title, cardHTML) => `<div class="bracket-placement"><div class="bracket-placement-hdr"><strong>${escape(title)}</strong></div>${cardHTML}</div>`;
  const championHTML = (champ, roundIdx) => `<div class="champ-callout">${renderTeamAvatarHTML(champ.winner)}<div><small>Projected champion</small><strong>${escape(splitTeamLabel(champ.winner)[0])}</strong><span>#${champ.winner.seed} seed · ${(champ.winner.roundScores[roundIdx] || 0).toFixed(1)} pts in the final${champ.winner.coreNames ? ` · ${escape(champ.winner.coreNames)}` : ""}</span></div></div>`;
  let sf1, sf2, champ, third;

  if (isFourTeam) {
    grid.className = "bracket-grid two-col";
    sf1 = resolveSeries("sf1", seeded[0], seeded[3], 0);
    sf2 = resolveSeries("sf2", seeded[1], seeded[2], 0);
    champ = resolveSeries("champ", sf1.winner, sf2.winner, 1);
    third = resolveSeries("third", sf1.loser, sf2.loser, 1);
    grid.innerHTML = `
      <div class="bracket-col">${columnHeader("Semifinals", roundWeeks[0])}
        ${renderMatchupCardHTML("#1 vs #4", sf1)}
        ${renderMatchupCardHTML("#2 vs #3", sf2)}
      </div>
      <div class="bracket-col">${columnHeader("Championship", roundWeeks[1])}
        ${renderMatchupCardHTML(`Final · #${sf1.winner.seed} vs #${sf2.winner.seed}`, champ)}
        ${championHTML(champ, 1)}
      </div>
      ${placementRowHTML("3rd place game", renderMatchupCardHTML(`#${sf1.loser.seed} vs #${sf2.loser.seed} · ${fmtWeeks(roundWeeks[1])}`, third, "is-placement"))}`;
  } else {
    grid.className = "bracket-grid";
    const byeTeams = [], qfSeriesList = [];
    const qf = (key, a, b) => ({ label: `#${a.seed} vs #${b.seed}`, series: resolveSeries(key, a, b, 0) });
    if (pTeams === 6) {
      byeTeams.push(seeded[0], seeded[1]);
      qfSeriesList.push(qf("qf1", seeded[3], seeded[4]), qf("qf2", seeded[2], seeded[5]));
    } else if (pTeams === 7) {
      byeTeams.push(seeded[0]);
      qfSeriesList.push(qf("qf1", seeded[3], seeded[4]), qf("qf2", seeded[2], seeded[5]), qf("qf3", seeded[1], seeded[6]));
    } else {
      qfSeriesList.push(qf("qf1", seeded[0], seeded[7]), qf("qf2", seeded[3], seeded[4]), qf("qf3", seeded[2], seeded[5]), qf("qf4", seeded[1], seeded[6]));
    }
    const qfWinners = qfSeriesList.map(q => q.series.winner);
    let sf1Pair, sf2Pair;
    if (reseedMode === "RESEED") {
      const sp = [...byeTeams, ...qfWinners].sort((a, b) => a.seed - b.seed);
      sf1Pair = [sp[0], sp[3]]; sf2Pair = [sp[1], sp[2]];
    } else if (pTeams === 6) { sf1Pair = [seeded[0], qfWinners[0]]; sf2Pair = [seeded[1], qfWinners[1]]; }
    else if (pTeams === 7) { sf1Pair = [seeded[0], qfWinners[0]]; sf2Pair = [qfWinners[2], qfWinners[1]]; }
    else { sf1Pair = [qfWinners[0], qfWinners[1]]; sf2Pair = [qfWinners[3], qfWinners[2]]; }
    sf1 = resolveSeries("sf1", sf1Pair[0], sf1Pair[1], 1);
    sf2 = resolveSeries("sf2", sf2Pair[0], sf2Pair[1], 1);
    champ = resolveSeries("champ", sf1.winner, sf2.winner, 2);
    third = resolveSeries("third", sf1.loser, sf2.loser, 2);
    const byeCardHTML = byeTeams.length ? `
      <div class="bracket-match-card">
        <div class="bracket-match-hdr"><span>First-round bye${byeTeams.length > 1 ? "s" : ""}</span></div>
        ${byeTeams.map(team => `<div class="bracket-slot bye-slot ${team.rosterId === myRosterId ? "mine" : ""}"><span class="seed-pill top-seed">${team.seed}</span>${renderTeamAvatarHTML(team)}<span class="bracket-team"><strong>${escape(splitTeamLabel(team)[0])}</strong><small>${escape(teamSubline(team))}</small></span><span class="bracket-bye-tag">Bye</span></div>`).join("")}
      </div>` : "";
    grid.innerHTML = `
      <div class="bracket-col">${columnHeader("Quarterfinals", roundWeeks[0])}
        ${byeCardHTML}
        ${qfSeriesList.map(q => renderMatchupCardHTML(q.label, q.series)).join("")}
      </div>
      <div class="bracket-col">${columnHeader("Semifinals", roundWeeks[1])}
        ${renderMatchupCardHTML(`#${sf1.teamA.seed} vs #${sf1.teamB.seed}`, sf1)}
        ${renderMatchupCardHTML(`#${sf2.teamA.seed} vs #${sf2.teamB.seed}`, sf2)}
      </div>
      <div class="bracket-col">${columnHeader("Championship", roundWeeks[2])}
        ${renderMatchupCardHTML(`Final · #${sf1.winner.seed} vs #${sf2.winner.seed}`, champ)}
        ${championHTML(champ, 2)}
      </div>
      ${placementRowHTML("3rd place game", renderMatchupCardHTML(`#${sf1.loser.seed} vs #${sf2.loser.seed} · ${fmtWeeks(roundWeeks[2])}`, third, "is-placement"))}`;
  }

  renderConsolationBracket({ ranked, pTeams, roundWeeks, withRoundScores, resolveSeries, renderMatchupCardHTML, renderSlotHTML, columnHeader, placementRowHTML, fmtWeeks, myRosterId, teamSubline });

  document.querySelectorAll("#bracketGridContainer button.bracket-slot[data-mkey], #consolationGrid button.bracket-slot[data-mkey]").forEach(slotEl => {
    slotEl.onclick = () => {
      const mkey = slotEl.dataset.mkey;
      state.bracketOverrides[mkey] = parseInt(slotEl.dataset.rid, 10);
      if (mkey.startsWith("qf")) { delete state.bracketOverrides.sf1; delete state.bracketOverrides.sf2; delete state.bracketOverrides.champ; delete state.bracketOverrides.third; }
      else if (mkey.startsWith("sf")) { delete state.bracketOverrides.champ; delete state.bracketOverrides.third; }
      else if (/^cb\d/.test(mkey)) {
        const round = parseInt(mkey.slice(2), 10);
        Object.keys(state.bracketOverrides).forEach(key => {
          if (key === "cb_place" || (/^cb\d/.test(key) && parseInt(key.slice(2), 10) > round)) delete state.bracketOverrides[key];
        });
      }
      renderPlayoffBracketTab();
    };
  });

  renderPlayoffStandingsTable({ table: standingsTable, ranked, standings, pTeams, myRosterId });
}

function renderPlayoffStandingsTable({ table, ranked, standings, pTeams, myRosterId }) {
  const escape = draftEscapeHtml;
  const over = Boolean(window.FFOPlayoffResults?.seasonOver());
  const pct = value => Number.isFinite(value) ? `${value < 0.05 && value > 0 ? "<0.1" : value.toFixed(value >= 99.95 || value === 0 ? 0 : 1)}%` : "--";
  const pctBar = value => Number.isFinite(value) ? `<span class="odds-cell"><span class="odds-bar"><span style="width:${Math.min(100, value).toFixed(1)}%"></span></span>${pct(value)}</span>` : "--";
  table.classList.toggle("is-results", over);
  table.innerHTML = `<thead><tr><th scope="col">Team</th><th scope="col">Record</th><th scope="col" class="col-pf">PF</th>${over ? '<th scope="col">Standing</th><th scope="col">Playoffs</th>' : '<th scope="col">Current</th><th scope="col">Projected</th><th scope="col">Proj. wins</th><th scope="col">Playoffs</th><th scope="col">Title</th>'}</tr></thead><tbody>${ranked.map((manager, index) => {
    const meta = standings.info.get(manager.rosterId);
    const move = meta.currentSeed - meta.projectedSeed;
    const moveHTML = move > 0 ? `<span class="seed-move up" title="Projected to climb ${move}">▲${move}</span>` : move < 0 ? `<span class="seed-move down" title="Projected to drop ${-move}">▼${-move}</span>` : "";
    const [teamName, managerName] = splitTeamLabel(manager);
    const cut = index === pTeams - 1 && index < ranked.length - 1 ? " playoff-cut" : "";
    return `<tr class="${index < pTeams ? "in-field" : "out-field"}${cut}${manager.rosterId === myRosterId ? " mine" : ""}">
      <th scope="row"><span class="standings-team">${renderTeamAvatarHTML(manager)}<span><strong>${escape(teamName)}</strong>${managerName ? `<small>${escape(managerName)}</small>` : ""}</span></span></th>
      <td>${manager.wins || 0}-${manager.losses || 0}${manager.ties ? `-${manager.ties}` : ""}</td>
      <td class="col-pf">${(manager.pf || 0).toFixed(1)}</td>
      <td><span class="seed-pill ${meta.currentSeed <= pTeams ? "in" : ""}">${meta.currentSeed}</span></td>
      ${over ? `<td>${escape(playoffStanding(manager).text)}</td>` : `<td><span class="seed-pill ${meta.projectedSeed <= pTeams ? "in" : ""}"${meta.avgSeed ? ` title="Average simulated finish ${meta.avgSeed.toFixed(1)}"` : ""}>${meta.projectedSeed}</span>${moveHTML}</td>
      <td>${Number.isFinite(meta.projWins) ? meta.projWins.toFixed(1) : "--"}</td>
      <td>${pctBar(meta.playoffPct)}</td>
      <td>${pct(meta.titlePct)}</td>`}
    </tr>`;
  }).join("")}</tbody>`;
}

// Sleeper playoff_type: 0 = toilet bowl (losers advance), 1 = consolation (winners advance); verified against completed losers_bracket results.
function getConsolationMode(league = state.activeLeague) {
  if (!league) return null;
  if (league.provider === "sleeper" && league.playoffType === 0) return "toilet";
  if (league.provider === "sleeper" && Number.isFinite(league.playoffType) && league.playoffType > 1) return null;
  return "consolation";
}

function bracketSeedOrder(size) {
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2;
    order = order.flatMap(seed => [seed, next + 1 - seed]);
  }
  return order;
}

function ordinalSuffix(n) {
  const v = n % 100;
  const suffixes = ["th", "st", "nd", "rd"];
  return `${n}${suffixes[(v - 20) % 10] || suffixes[v] || suffixes[0]}`;
}

function renderConsolationBracket(ctx) {
  const section = document.getElementById("consolationSection");
  const grid = document.getElementById("consolationGrid");
  if (!section || !grid) return;
  const mode = getConsolationMode();
  const outTeams = ctx.ranked.slice(ctx.pTeams);
  const field = outTeams.slice(-Math.min(8, outTeams.length));
  if (!mode || field.length < 2) { section.hidden = true; grid.innerHTML = ""; return; }
  section.hidden = false;
  const toilet = mode === "toilet";
  const escape = draftEscapeHtml;
  const total = ctx.ranked.length;
  const firstPlace = total - field.length + 1;
  const teams = field.map(mgr => ctx.withRoundScores(mgr, ctx.ranked.indexOf(mgr) + 1));
  const size = 2 ** Math.ceil(Math.log2(teams.length));
  const roundCount = Math.log2(size);
  const roundIdxFor = round => Math.min(round, ctx.roundWeeks.length - 1);
  const resolveConsolation = (key, a, b, round) => {
    const series = { ...ctx.resolveSeries(`__${key}`, a, b, roundIdxFor(round)), matchKey: key };
    const defaultAdvance = toilet ? series.loser : series.winner;
    const override = state.bracketOverrides[key];
    const advance = override === a.rosterId ? a : override === b.rosterId ? b : defaultAdvance;
    return { ...series, winner: advance, loser: advance.rosterId === a.rosterId ? b : a };
  };
  let entrants = bracketSeedOrder(size).map(seed => teams[seed - 1] || null);
  const rounds = [];
  let semifinalOut = [];
  for (let round = 0; round < roundCount; round++) {
    const games = [], byes = [], next = [];
    for (let i = 0; i < entrants.length; i += 2) {
      const a = entrants[i], b = entrants[i + 1];
      if (!a || !b) { if (a || b) byes.push(a || b); next.push(a || b); continue; }
      const series = resolveConsolation(`cb${round}_${i / 2}`, a, b, round);
      games.push(series);
      next.push(series.winner);
    }
    if (round === roundCount - 2) semifinalOut = games.length === 2 ? games.map(game => game.loser) : [];
    rounds.push({ games, byes, weeks: ctx.roundWeeks[roundIdxFor(round)] || [15] });
    entrants = next;
  }
  const finalGame = rounds[roundCount - 1].games[0];
  const roundName = round => {
    const fromEnd = roundCount - 1 - round;
    return fromEnd === 0 ? (toilet ? "Toilet Bowl final" : "Consolation final") : fromEnd === 1 ? "Semifinals" : "Round 1";
  };
  const cardClass = toilet ? "is-toilet" : "";
  const byeCard = byes => byes.length ? `
    <div class="bracket-match-card ${cardClass}">
      <div class="bracket-match-hdr"><span>First-round bye${byes.length > 1 ? "s" : ""}</span></div>
      ${byes.map(team => `<div class="bracket-slot bye-slot ${team.rosterId === ctx.myRosterId ? "mine" : ""}"><span class="seed-pill">${team.seed}</span>${renderTeamAvatarHTML(team)}<span class="bracket-team"><strong>${escape(splitTeamLabel(team)[0])}</strong><small>${escape(ctx.teamSubline(team))}</small></span><span class="bracket-bye-tag">Bye</span></div>`).join("")}
    </div>` : "";
  const outcome = finalGame ? (toilet
    ? `<div class="champ-callout is-toilet">${renderTeamAvatarHTML(finalGame.winner)}<div><small>Projected last place</small><strong>${escape(splitTeamLabel(finalGame.winner)[0])}</strong><span>${ordinalSuffix(total)} of ${total} · ${escape(splitTeamLabel(finalGame.loser)[0])} escapes to ${ordinalSuffix(total - 1)}</span></div></div>`
    : `<div class="champ-callout is-consolation">${renderTeamAvatarHTML(finalGame.winner)}<div><small>Consolation winner</small><strong>${escape(splitTeamLabel(finalGame.winner)[0])}</strong><span>Finishes ${ordinalSuffix(firstPlace)} of ${total}</span></div></div>`) : "";
  let placementHTML = "";
  if (semifinalOut.length === 2) {
    const place = toilet ? total - 3 : firstPlace + 2;
    const placeSeries = ctx.resolveSeries("cb_place", semifinalOut[0], semifinalOut[1], roundIdxFor(roundCount - 1));
    placementHTML = ctx.placementRowHTML(`${ordinalSuffix(place)} place game`, ctx.renderMatchupCardHTML(`#${placeSeries.teamA.seed} vs #${placeSeries.teamB.seed} · ${ctx.fmtWeeks(rounds[roundCount - 1].weeks)}`, placeSeries, "is-placement"));
  }
  grid.className = `bracket-grid cols-${Math.min(3, roundCount)}`;
  grid.innerHTML = rounds.map((round, index) => `
    <div class="bracket-col">${ctx.columnHeader(roundName(index), round.weeks)}
      ${byeCard(round.byes)}
      ${round.games.map(series => ctx.renderMatchupCardHTML(`#${series.teamA.seed} vs #${series.teamB.seed}${toilet ? " · loser advances" : ""}`, series, cardClass)).join("")}
      ${index === roundCount - 1 ? outcome : ""}
    </div>`).join("") + placementHTML;
  const title = document.getElementById("consolationTitle");
  const badge = document.getElementById("consolationBadge");
  if (title) title.textContent = toilet ? "Toilet Bowl" : "Consolation bracket";
  const startWeeks = rounds[0].weeks, endWeeks = rounds[roundCount - 1].weeks;
  if (badge) badge.textContent = `${teams.length} teams · Weeks ${startWeeks[0]}–${endWeeks[endWeeks.length - 1]} · ${toilet ? "Losers advance" : "Winners advance"}`;
}

function getStandingsForm() {
  const games = leagueRecordsCache.get(getLeagueRecordsKey())?.games;
  if (!games?.length) return null;
  const results = new Map();
  [...games].sort((a, b) => a.week - b.week).forEach(game => {
    [[game.homeId, game.homeScore, game.awayScore], [game.awayId, game.awayScore, game.homeScore]].forEach(([id, mine, theirs]) => {
      const list = results.get(String(id)) || [];
      list.push(mine > theirs ? "W" : mine < theirs ? "L" : "T");
      results.set(String(id), list);
    });
  });
  const form = new Map();
  results.forEach((list, id) => {
    const last = list[list.length - 1];
    let length = 0;
    for (let i = list.length - 1; i >= 0 && list[i] === last; i--) length++;
    form.set(id, { streak: last ? `${last}${length}` : "", streakValue: last === "W" ? length : last === "L" ? -length : 0, last5: list.slice(-5) });
  });
  return form;
}

function ensureStandingsForm() {
  const league = state.activeLeague;
  const key = getLeagueRecordsKey();
  if (!league || state.workspaceSnapshot || !["sleeper", "espn"].includes(league.provider) ||
      leagueRecordsCache.has(key) || leagueRecordsLoads.has(key)) return;
  loadLeagueRecords().then(() => {
    if (getLeagueRecordsKey() === key && document.getElementById("tab-standings")?.classList.contains("active")) renderStandingsTab();
  });
}

function renderMyLeaguesStandings() {
  const section = document.getElementById("myLeaguesStandings");
  const list = document.getElementById("myLeaguesList");
  const api = window.FFOGameday;
  if (!section || !list || !api) return;
  if (api.activeSources().length === 0) { section.hidden = true; return; }
  const data = api.data;
  if (!data) {
    api.ensureData();
    section.hidden = false;
    const failed = api.freshness.error;
    if (failed || !list.children.length) list.innerHTML = `<p class="comparison-note">${failed ? `${draftEscapeHtml(failed)} Open Gameday to retry.` : "Loading your leagues…"}</p>`;
    return;
  }
  const leagues = data.leagues.filter(league => !league.hidden && league.standing);
  if (leagues.length < 2) { section.hidden = true; return; }
  section.hidden = false;
  const escape = draftEscapeHtml;
  const active = state.activeLeague;
  list.innerHTML = leagues.map(league => {
    const s = league.standing;
    const isActive = active && active.provider === league.provider && String(active.leagueId) === String(league.leagueId);
    const inField = s.rank <= s.playoffTeams;
    const record = `${s.wins}-${s.losses}${s.ties ? `-${s.ties}` : ""}`;
    const clickable = ["sleeper", "espn"].includes(league.provider) && typeof window.openTrackedLeague === "function";
    const tag = clickable ? "button" : "div";
    const attrs = clickable ? ` type="button" data-gameday-manage="${escape(league.key)}" data-gameday-tab="tab-standings"${isActive ? ' aria-current="true"' : ""}` : "";
    const providerLabel = { sleeper: "Sleeper", espn: "ESPN", yahoo: "Yahoo" }[league.provider] || league.provider;
    return `<${tag} class="my-league${isActive ? " is-active" : ""}${inField ? " is-in" : " is-out"}"${attrs}>
      <span class="my-league-rank"><b>${ordinalSuffix(s.rank)}</b><small>of ${s.teams}</small></span>
      <span class="my-league-body"><span class="my-league-name"><span class="gd-provider is-${escape(league.provider)}">${escape(providerLabel)}</span><strong title="${escape(league.name)}">${escape(league.name)}</strong></span>
        <small>${record} · PF ${ordinalSuffix(s.pfRank)}${Number.isFinite(league.winPct) ? ` · ${Math.round(league.winPct)}% to win Wk ${data.week}` : ""}</small>
        <small class="my-league-gap">${escape(api.standingGapLabel(s))}</small></span>
    </${tag}>`;
  }).join("");
}

document.addEventListener("ffo:gameday-data", () => {
  if (document.getElementById("tab-standings")?.classList.contains("active")) renderMyLeaguesStandings();
});

function renderStandingsTab() {
  const table = document.getElementById("standingsTbl");
  const meta = document.getElementById("standingsMeta");
  if (!table) return;
  renderMyLeaguesStandings();
  if (!state.managers?.length || !state.activeLeague) {
    table.innerHTML = "";
    if (meta) meta.textContent = "Connect a league to see its standings.";
    return;
  }
  if (document.getElementById("tab-standings")?.classList.contains("active")) { ensureStandingsForm(); ensurePlayoffForecast(); }
  const escape = draftEscapeHtml;
  const standings = getPlayoffStandings();
  const pTeams = getResolvedPlayoffTeamCount();
  const ranked = standings.current;
  const leader = ranked[0];
  const form = getStandingsForm();
  const myRosterId = state.managers.find(m => state.userId && m.ownerId === state.userId)?.rosterId;
  if (meta) meta.textContent = `${state.activeLeague.name} · Top ${pTeams} make the playoffs`;
  const gamesBack = m => (((leader.wins || 0) - (m.wins || 0)) + ((m.losses || 0) - (leader.losses || 0))) / 2;
  const fmtGb = value => value <= 0 ? "—" : (Number.isInteger(value) ? String(value) : value.toFixed(1));
  const seasonOver = Boolean(window.FFOPlayoffResults?.seasonOver());
  table.innerHTML = renderSortableHeader("standingsTbl", [["Rank", "asc"], ["Team", "asc", "text-align:left;"], ["Record", "desc"], ["GB", "asc"], ["PF", "desc"], ["PA", "desc"], ["Diff", "desc"], ["Streak", "desc"], ["Last 5", "desc"], ...(seasonOver ? [["Playoffs", "desc"]] : [["Proj. finish", "asc"], ["Playoff %", "desc"]])]) + `<tbody>${ranked.map((manager, index) => {
    const info = standings.info.get(manager.rosterId) || {};
    const games = (manager.wins || 0) + (manager.losses || 0) + (manager.ties || 0);
    const winPct = games ? ((manager.wins || 0) + (manager.ties || 0) / 2) / games : 0;
    const diff = (manager.pf || 0) - (manager.pa || 0);
    const teamForm = form?.get(String(manager.rosterId));
    const last5 = teamForm?.last5 || [];
    const playoff = playoffStanding(manager, info.playoffPct);
    const playoffPct = playoff.pct;
    const [teamName, managerName] = splitTeamLabel(manager);
    const cut = index === pTeams - 1 && index < ranked.length - 1 ? " playoff-cut" : "";
    return `<tr class="${index < pTeams ? "in-field" : "out-field"}${cut}${manager.rosterId === myRosterId ? " mine" : ""}">
      <td data-sort-value="${index + 1}"><span class="seed-pill ${index < pTeams ? "in" : ""}">${index + 1}</span></td>
      <th scope="row" data-sort-value="${escape(teamName.toLowerCase())}"><span class="standings-team">${renderTeamAvatarHTML(manager)}<span><strong>${escape(teamName)}</strong>${managerName ? `<small>${escape(managerName)}</small>` : ""}</span></span></th>
      <td data-sort-value="${winPct.toFixed(4)}">${manager.wins || 0}-${manager.losses || 0}${manager.ties ? `-${manager.ties}` : ""}</td>
      <td data-sort-value="${gamesBack(manager)}">${fmtGb(gamesBack(manager))}</td>
      <td data-sort-value="${(manager.pf || 0).toFixed(2)}">${(manager.pf || 0).toFixed(1)}</td>
      <td data-sort-value="${(manager.pa || 0).toFixed(2)}" class="col-pa">${(manager.pa || 0).toFixed(1)}</td>
      <td data-sort-value="${diff.toFixed(2)}" class="col-diff ${diff >= 0 ? "pos" : "neg"}">${diff >= 0 ? "+" : ""}${diff.toFixed(1)}</td>
      <td data-sort-value="${teamForm ? teamForm.streakValue : 0}" class="streak ${teamForm?.streak?.[0] === "W" ? "pos" : teamForm?.streak?.[0] === "L" ? "neg" : ""}">${teamForm?.streak || "--"}</td>
      <td data-sort-value="${last5.filter(r => r === "W").length + last5.filter(r => r === "T").length / 2}" class="col-form">${last5.length ? `<span class="form-dots">${last5.map(r => `<span class="form-dot is-${r.toLowerCase()}" title="${r === "W" ? "Win" : r === "L" ? "Loss" : "Tie"}">${r}</span>`).join("")}</span>` : "--"}</td>
      ${seasonOver ? `<td data-sort-value="${playoff.sort}"><span class="playoff-result is-${playoff.state || "unknown"}">${escape(playoff.text)}</span></td>` : `<td data-sort-value="${info.projectedSeed || 99}"><span class="seed-pill ${info.projectedSeed <= pTeams ? "in" : ""}">${info.projectedSeed || "--"}</span></td>
      <td data-sort-value="${playoffPct ?? -1}">${playoffPct === null ? "--" : `<span class="odds-cell"><span class="odds-bar"><span style="width:${Math.min(100, playoffPct).toFixed(1)}%"></span></span>${playoffPct.toFixed(0)}%</span>`}</td>`}
    </tr>`;
  }).join("")}</tbody>`;
  applyTableSort(table);
}

// Switch the app to a tracked league (from Gameday or the standings summary) without leaving the page.
window.openTrackedLeague = async function openTrackedLeague({ provider, leagueId, season = state.season, username = "", teamId = "", tab = "tab-opt" } = {}) {
  if (!await requestConnectedBetaAccess()) return false;
  if (FFOProviders.isPaused(provider)) return false;
  const matches = league => league.provider === provider && String(league.leagueId) === String(leagueId);
  let index = state.leagues.findIndex(matches);
  if (index < 0) {
    const providerSelect = document.getElementById("providerSelect");
    const input = document.getElementById("usernameInput");
    if (!providerSelect || !input || (provider === "sleeper" && !username)) return false;
    providerSelect.value = provider;
    updateProviderControls();
    input.value = provider === "espn" ? String(leagueId) : username;
    setStatus("Opening league...");
    const ok = await syncUserAccount({ leagueKey: JSON.stringify([provider, String(leagueId), String(season)]), season: String(season) });
    index = state.leagues.findIndex(matches);
    if (!ok || index < 0) return false;
  } else if (state.activeLeague !== state.leagues[index]) {
    document.getElementById("leagueSelect").value = String(index);
    await withLoadStrip(`Loading ${state.leagues[index].name}...`, () => loadLeague(index));
  }
  if (teamId) {
    const teamSelect = document.getElementById("teamSelect");
    const managerIndex = state.managers.findIndex(manager => String(manager.rosterId) === String(teamId));
    if (teamSelect && managerIndex >= 0 && teamSelect.value !== String(managerIndex)) {
      teamSelect.value = String(managerIndex);
      teamSelect.dispatchEvent(new Event("change"));
    }
  }
  document.querySelector(`.sidebar .nav-btn[data-tab="${tab}"]`)?.click();
  return true;
};

function draftEscapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[character]);
}

function updateDraftSlotOptions() {
  const teamsInput = document.getElementById("draftTeams");
  const slotSelect = document.getElementById("draftSlot");
  if (!teamsInput || !slotSelect) return;
  const teams = Math.min(32, Math.max(4, parseInt(teamsInput.value, 10) || draftState.settings.teams));
  const selectedSlot = parseInt(slotSelect.value, 10) || draftState.settings.slot;
  slotSelect.innerHTML = Array.from({ length: teams }, (_, index) => {
    const slot = index + 1;
    return `<option value="${slot}">Pick ${slot}</option>`;
  }).join("");
  slotSelect.value = String(Math.min(teams, Math.max(1, selectedSlot)));
}

function updateDraftTypeSettings() {
  const type = document.getElementById("draftType")?.value || "redraft";
  const keeperPanel = document.getElementById("draftKeeperPanel");
  const dynastySettings = document.getElementById("draftDynastySettings");
  const keeperSettings = document.getElementById("draftKeeperSettings");
  const keeperYearsSettings = document.getElementById("draftKeeperYearsSettings");
  if (dynastySettings) dynastySettings.hidden = type !== "dynasty";
  if (keeperSettings) keeperSettings.hidden = type !== "keeper";
  if (keeperYearsSettings) keeperYearsSettings.hidden = type !== "keeper";
  if (keeperPanel) keeperPanel.hidden = type !== "keeper";
}

function getActiveDraftSettings() {
  return draftCompanion.mode === "sleeper" && draftCompanion.liveSettings ? draftCompanion.liveSettings : draftState.settings;
}

function validateDraftCompanion(companion) {
  if (!companion || !["practice", "manual", "sleeper"].includes(companion.mode) ||
      !Array.isArray(companion.manualPicks) || !Array.isArray(companion.livePicks) ||
      typeof companion.draftId !== "string" || typeof companion.status !== "string" || !Number.isFinite(companion.checkedAt)) {
    throw new Error("Invalid saved draft companion.");
  }
  for (const picks of [companion.manualPicks, companion.livePicks]) {
    const ids = new Set(), gapsAllowed = picks === companion.livePicks;
    if (picks.length > 1920) throw new Error("Draft exceeds the supported pick limit.");
    picks.forEach((pick, index) => {
      if ((gapsAllowed ? !Number.isInteger(pick.overallPick) || pick.overallPick <= (picks[index - 1]?.overallPick || 0) : pick.overallPick !== index + 1) || typeof pick.playerId !== "string" || !pick.playerId ||
          !Number.isInteger(pick.teamSlot) || pick.teamSlot < 1 || pick.teamSlot > 32 || ids.has(pick.playerId)) {
        throw new Error("Saved draft picks are missing, duplicated or invalid.");
      }
      ids.add(pick.playerId);
    });
  }
  const settings = companion.liveSettings;
  if (settings && (!Number.isInteger(settings.teams) || settings.teams < 4 || settings.teams > 32 ||
      !Number.isInteger(settings.rounds) || settings.rounds < 1 || settings.rounds > 60 ||
      !Number.isInteger(settings.slot) || settings.slot < 1 || settings.slot > settings.teams ||
      !["standard", "half", "ppr"].includes(settings.scoring) || settings.rosterFormat !== "league" ||
      !Array.isArray(settings.starterSlots) || !settings.starterSlots.length ||
      (settings.pickOwners && typeof settings.pickOwners !== "object") ||
      settings.starterSlots.some(slot => !["QB", "RB", "WR", "TE", "K", "DEF"].some(pos => isPosEligible(pos, slot))))) {
    throw new Error("Unsupported saved Sleeper draft settings.");
  }
}

function buildCompanionBoard(settings = getActiveDraftSettings()) {
  const records = draftCompanion.mode === "manual" ? draftCompanion.manualPicks : draftCompanion.livePicks;
  const picks = records.map(record => {
    // A saved league reopens with only its own players loaded, and Sleeper can add someone mid-draft.
    // Use the name kept on the pick; a missing name must never stop the page from opening.
    const player = state.players[record.playerId] || { id: record.playerId, name: record.name || "Drafted player", position: record.position || "", team: record.team || "FA" };
    return { player, overallPick: record.overallPick, teamSlot: record.teamSlot,
      round: Math.floor((record.overallPick - 1) / settings.teams) + 1, isUserPick: record.teamSlot === settings.slot };
  });
  // Keepers can sit on later picks before the draft reaches them, so the next pick is the first empty one.
  const takenPicks = new Set(records.map(pick => pick.overallPick));
  let nextPick = 1;
  while (takenPicks.has(nextPick)) nextPick++;
  return { picks, draftedIds: new Set(records.map(pick => pick.playerId)), nextPick, takenPicks,
    complete: records.length >= settings.teams * settings.rounds };
}

function recordCompanionPick(playerId) {
  const notice = document.getElementById("draftNotice");
  if (draftCompanion.mode !== "manual") { notice.textContent = "Sleeper picks are read-only. Switch to manual tracking to record picks."; return; }
  const settings = getActiveDraftSettings(), board = buildCompanionBoard(settings);
  const player = getDraftPlayerPool(settings).find(entry => entry.player.id === playerId)?.player;
  if (!player || board.complete || board.draftedIds.has(playerId)) { notice.textContent = "This pick is no longer available. Check the current board."; return; }
  draftCompanion.manualPicks.push({ playerId, overallPick: board.nextPick, teamSlot: getDraftTeamAtPick(board.nextPick, settings.teams) });
  saveDraftSession();
  renderDraftRoom();
}

function pauseLiveDraft() {
  clearInterval(draftLivePolling);
  draftLivePolling = null;
  draftLiveFollowing = false;
  draftLiveBusy = false;
  draftLiveLoadVersion++;
}

const isLiveDraftLeague = league => league?.provider === "sleeper" && !league.isDemo && !state.workspaceSnapshot;

// Sleeper hands out copies of a draft that can be half a minute old; a new address each time gets the current picks.
function fetchLiveDraft(path) {
  return fetchJson(`https://api.sleeper.app/v1/${path}?t=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
}

async function findSleeperDrafts() {
  const league = state.activeLeague;
  const status = document.getElementById("draftTrackingStatus");
  if (!isLiveDraftLeague(league)) { status.textContent = "Connect a real Sleeper league first, or use manual tracking."; return []; }
  try {
    const drafts = await fetchLiveDraft(`league/${encodeURIComponent(league.leagueId)}/drafts`);
    if (state.activeLeague !== league) return [];
    const rank = { drafting: 0, paused: 1, pre_draft: 2, complete: 3 };
    const eligible = (Array.isArray(drafts) ? drafts : []).filter(draft => draft.league_id === league.leagueId && String(draft.season) === String(league.season) && draft.sport === "nfl")
      .sort((a, b) => (rank[a.status] ?? 4) - (rank[b.status] ?? 4) || (b.start_time || 0) - (a.start_time || 0));
    if (!eligible.length) throw new Error("This league has no draft for this season yet.");
    const select = document.getElementById("draftLiveSelect");
    const words = { drafting: "live now", paused: "paused", pre_draft: "not started", complete: "finished" };
    select.innerHTML = eligible.map(draft => `<option value="${draftEscapeHtml(draft.draft_id)}">${draftEscapeHtml(`${draft.metadata?.name || league.name || "Draft"} · ${draft.settings?.rounds || "?"} rounds · ${words[draft.status] || draft.status}`)}</option>`).join("");
    if (eligible.some(draft => draft.draft_id === draftCompanion.draftId)) select.value = draftCompanion.draftId;
    return eligible;
  } catch (error) { status.textContent = `Could not look up this league's drafts: ${error.message}`; return []; }
}

// Opening Draft Room during a draft is enough to start following it.
async function openLiveDraft({ force = false } = {}) {
  ensureDraftSeasonRows();
  if (!draftMissedGames) {
    draftMissedGames = { seasons: [], players: {} };
    fetchJson("data/missed-games.json").then(data => { if (data?.players && Array.isArray(data.seasons)) { draftMissedGames = data; renderDraftRoom(); } })
      .catch(error => { draftMissedGames = null; console.warn(`Injury history unavailable: ${error.message}`); });
  }
  const league = state.activeLeague, key = getDraftSessionKey();
  if (!isLiveDraftLeague(league)) return;
  restoreDraftSession();
  if (draftLiveFollowing && !force) { syncSleeperDraft(); return; }
  if (!force && draftAutoChecked === key) return;
  draftAutoChecked = key;
  if (!force && draftCompanion.mode === "sleeper" && draftCompanion.draftId) { syncSleeperDraft(true); return; }
  const drafts = await findSleeperDrafts();
  if (key !== getDraftSessionKey() || !drafts.length) return;
  if (!force && !["drafting", "paused"].includes(drafts[0].status)) return;
  draftCompanion.mode = "sleeper";
  document.getElementById("draftLiveSelect").value = drafts[0].draft_id;
  syncSleeperDraft(true);
}

// An error the next check cannot fix.
function unsupportedDraft(message) { return Object.assign(new Error(message), { unsupported: true }); }

function normalizeSleeperDraft(draft, records, tradedPicks, manager, league) {
  const teams = draft.settings?.teams, rounds = draft.settings?.rounds;
  const ownLeague = draft.league_id === league.leagueId;
  if (draft.sport !== "nfl" || (ownLeague && String(draft.season) !== String(league.season)) || !["snake", "linear"].includes(draft.type) ||
      !["pre_draft", "drafting", "paused", "complete"].includes(draft.status) ||
      !Number.isInteger(teams) || teams < 4 || teams > 32 || !Number.isInteger(rounds) || rounds < 1 || rounds > 60) {
    throw unsupportedDraft("Only NFL snake and straight-order Sleeper drafts can be followed, not auctions.");
  }
  const slotOfRoster = Number(Object.entries(draft.slot_to_roster_id || {}).find(([, roster]) => ownLeague && Number(roster) === Number(manager?.rosterId))?.[0]);
  const slot = draft.draft_order?.[manager?.ownerId] ?? slotOfRoster;
  if (!Number.isInteger(slot) || slot < 1 || slot > teams) {
    throw new Error(draft.draft_order ? "Your team has no seat in this draft yet." : "The draft order is not set yet.");
  }
  const kind = String(draft.metadata?.scoring_type || "");
  const receptions = ownLeague ? Number(league.scoringSettings?.rec) : NaN;
  const scoring = Number.isFinite(receptions) ? (receptions >= 0.75 ? "ppr" : receptions >= 0.25 ? "half" : "standard") : /half/.test(kind) ? "half" : /std|standard/.test(kind) ? "standard" : "ppr";
  const slots = (ownLeague && league.rosterPositions?.length ? league.rosterPositions.filter(position => !["BN", "IR", "TAXI"].includes(position)) : FFOLiveDraft.slotsFromDraft(draft.settings))
    .filter(position => ["QB", "RB", "WR", "TE", "K", "DEF"].some(pos => isPosEligible(pos, position)));
  if (!slots.length) throw unsupportedDraft("This draft has no quarterback, back, receiver, tight end, kicker or defense spots.");
  const type = ownLeague ? (league.leagueType === 2 ? "dynasty" : league.leagueType === 1 ? "keeper" : "redraft") : /dynasty/.test(kind) ? "dynasty" : "redraft";
  const shape = { teams, rounds, order: draft.type, reversalRound: Number(draft.settings.reversal_round) || 0 };
  shape.pickOwners = FFOLiveDraft.pickOwners(Array.isArray(tradedPicks) ? tradedPicks : [], draft, shape);
  if (!Array.isArray(records) || records.length > teams * rounds) throw new Error("Invalid draft pick feed.");
  const slotByRoster = new Map(Object.entries(draft.slot_to_roster_id || {}).map(([seat, roster]) => [Number(roster), Number(seat)]));
  const ids = new Set();
  let expected = 1;
  const picks = [...records].sort((a, b) => a.pick_no - b.pick_no).map(record => {
    const playerId = String(record.player_id || ""), number = record.pick_no;
    const gap = number !== expected;
    expected = number + 1;
    if (record.draft_id !== draft.draft_id || !Number.isInteger(number) || number < 1 || number > teams * rounds || (gap && !record.is_keeper) ||
        record.draft_slot !== FFOLiveDraft.slotAt(number, shape) || !playerId || ids.has(playerId) ||
        (!state.players[playerId] && !record.metadata?.last_name) || Boolean(state.players[playerId]?.isDemo) !== Boolean(league.isDemo)) {
      throw new Error("Sleeper sent missing or repeated picks.");
    }
    ids.add(playerId);
    const pick = { playerId, overallPick: number, teamSlot: slotByRoster.get(Number(record.roster_id)) || FFOLiveDraft.ownerAt(number, shape) };
    if (record.metadata?.last_name) Object.assign(pick, { name: `${record.metadata.first_name || ""} ${record.metadata.last_name}`.trim(), position: record.metadata.position || "", team: record.metadata.team || "FA" });
    return pick;
  });
  return { picks, settings: { ...draftState.settings, type, ...shape, slot, scoring, rosterFormat: "league", starterSlots: slots,
    ownLeague, playerType: Number(draft.settings.player_type) || 0 } };
}

const LIVE_DRAFT_SECONDS = { drafting: 3.5, paused: 10, pre_draft: 10 };

function scheduleLiveDraft(seconds) {
  clearTimeout(draftLivePolling);
  draftLivePolling = setTimeout(() => {
    // Nothing is fetched while another tab is open; coming back checks right away.
    if (!isDraftRoomOpen()) scheduleLiveDraft(seconds); else syncSleeperDraft();
  }, seconds * 1000);
}
function isDraftRoomOpen() {
  return draftCompanion.mode === "sleeper" && !document.hidden && Boolean(document.getElementById("tab-draft")?.classList.contains("active"));
}

async function syncSleeperDraft(follow = false) {
  const league = state.activeLeague;
  const manager = state.managers[Number(document.getElementById("teamSelect").value)];
  const draftId = document.getElementById("draftLiveSelect").value || draftCompanion.draftId;
  if (draftLiveBusy) return;
  if (!isLiveDraftLeague(league) || !draftId || draftCompanion.mode !== "sleeper") {
    document.getElementById("draftTrackingStatus").textContent = "Connect your Sleeper league first, then open Draft Room again.";
    return;
  }
  if (follow) { draftLiveFollowing = true; draftLiveFailures = 0; }
  const version = ++draftLiveLoadVersion, key = getDraftSessionKey();
  draftLiveBusy = true;
  let wait = LIVE_DRAFT_SECONDS.drafting;
  try {
    const path = `draft/${encodeURIComponent(draftId)}`;
    const tradesDue = draftLiveTrades.draftId !== draftId || Date.now() - draftLiveTrades.at > 20000;
    const [draft, records, trades] = await Promise.all([fetchLiveDraft(path), fetchLiveDraft(`${path}/picks`), tradesDue ? fetchLiveDraft(`${path}/traded_picks`) : draftLiveTrades.rows]);
    if (version !== draftLiveLoadVersion || key !== getDraftSessionKey() || state.activeLeague !== league ||
        state.managers[Number(document.getElementById("teamSelect").value)]?.rosterId !== manager?.rosterId) return;
    if (!draft || typeof draft !== "object") throw unsupportedDraft("Sleeper has no draft at that link.");
    if (tradesDue) draftLiveTrades = { draftId, at: Date.now(), rows: trades || [] };
    const result = normalizeSleeperDraft(draft, records, trades || [], manager, league);
    const before = JSON.stringify([draftCompanion.draftId, draftCompanion.livePicks, draftCompanion.liveSettings, draftCompanion.live?.status]);
    draftCompanion.livePicks = result.picks;
    draftCompanion.liveSettings = result.settings;
    draftCompanion.draftId = draftId;
    draftCompanion.checkedAt = Date.now();
    draftCompanion.live = { status: draft.status, timer: Number(draft.settings.pick_timer) || 0, startTime: Number(draft.start_time) || 0,
      since: Number(result.picks.length ? draft.last_picked : draft.start_time) || 0 };
    draftCompanion.status = `${result.picks.length} of ${result.settings.teams * result.settings.rounds} picks made.`;
    const recovered = draftLiveFailures > 0;
    draftLiveFailures = 0;
    wait = LIVE_DRAFT_SECONDS[draft.status];
    if (draft.status === "complete") pauseLiveDraft();
    if (recovered || follow || before !== JSON.stringify([draftId, result.picks, result.settings, draft.status])) {
      saveDraftSession();
      renderDraftRoom();
    } else tickLiveDraft();
  } catch (error) {
    if (version !== draftLiveLoadVersion) return;
    draftLiveFailures++;
    if (error.unsupported) pauseLiveDraft();
    // A dropped connection must not end the following: keep the last board, say how old it is and try again.
    wait = Math.min(15, 3 * draftLiveFailures);
    draftCompanion.status = `${error.message}${error.unsupported ? "" : " Trying again."}`;
    renderDraftTrackingControls();
    tickLiveDraft();
  } finally {
    if (version === draftLiveLoadVersion) {
      draftLiveBusy = false;
      if (draftLiveFollowing) scheduleLiveDraft(wait);
    }
  }
}

function getLiveDraftView() {
  if (draftCompanion.mode !== "sleeper" || !draftCompanion.live) return null;
  return { ...draftCompanion.live, checkedAt: draftCompanion.checkedAt, following: draftLiveFollowing, error: draftLiveFailures > 0 };
}

// Once a second: the pick clock and how fresh the picks are, without redrawing anything else.
function tickLiveDraft() {
  const clock = document.getElementById("draftLiveClock"), sync = document.getElementById("draftLiveSync"), live = getLiveDraftView();
  if (!clock || !sync || !live) return;
  const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  put(clock, FFOLiveDraft.clockText(live));
  put(sync, FFOLiveDraft.syncText(live));
  sync.classList.toggle("is-late", live.error);
}

// Who to take, for every mode: practice, manual and live all use the same advice.
function buildDraftAdvice(settings, board) {
  const rows = draftSeasonRows.get(getDraftSeason())?.rows;
  if (!rows || state.activeLeague?.isDemo) return null;
  const live = draftCompanion.mode === "sleeper", dynasty = settings.type === "dynasty";
  const slots = (settings.rosterFormat === "league" && settings.starterSlots?.length ? settings.starterSlots
    : [...Object.entries(getDraftStarterTargets(settings)).flatMap(([slot, count]) => slot === "QB" ? ["QB"] : Array(count).fill(slot)), "FLEX", ...(settings.rosterFormat === "superflex" ? ["SUPER_FLEX"] : [])]);
  const manager = state.managers[Number(document.getElementById("teamSelect").value || 0)];
  // In dynasty and keeper leagues, players already on a roster cannot be drafted.
  const rostered = new Set(live && settings.ownLeague && settings.type !== "redraft" ? state.managers.flatMap(team => team.players || []) : []);
  getDraftKeptPlayers(settings).forEach(player => rostered.add(player.id));
  const format = settings.scoring === "standard" ? "pts_std" : settings.scoring === "half" ? "pts_half_ppr" : "pts_ppr";
  const rules = live && settings.ownLeague ? state.activeLeague?.scoringSettings : null;
  let everyone = getDraftPlayerRows().filter(player => !rostered.has(player.id) || board.draftedIds.has(player.id))
    .filter(player => live && settings.playerType === 1 ? player.exp === 0 : live && settings.playerType === 2 ? player.exp > 0 : true)
    .map(player => {
      const row = rows[player.id];
      const scored = rules && row && !["K", "DEF"].includes(player.position) ? scoreConfiguredStats(row, rules, player.position).points : null;
      const missed = draftMissedGames?.players[player.id], played = (missed || []).filter(games => games !== null);
      return { id: player.id, player, position: player.position, points: scored ?? (Number(row?.[format]) || 0), adp: getDraftAdp(player).rank,
        past: played.length ? played.reduce((sum, games) => sum + games, 0) / played.length : null, history: FFOLiveDraft.injuryNote(missed, draftMissedGames?.seasons) };
    }).filter(row => row.adp !== null || row.points > 40);
  // A short dynasty draft picks from leftovers and rookies, so rank inside that group instead of using startup draft positions.
  const classRank = dynasty && settings.rounds <= 10;
  if (classRank) everyone = everyone.filter(row => row.adp !== null).sort((a, b) => a.adp - b.adp).map((row, index) => ({ ...row, adp: index + 1 }));
  const mine = [...(live && settings.ownLeague && settings.type !== "redraft" ? (manager?.players || []).map(id => state.players[id]).filter(Boolean) : []),
    ...getDraftKeptPlayers(settings, true), ...board.picks.filter(pick => pick.isUserPick).map(pick => pick.player)];
  if (!dynasty) everyone = FFOLiveDraft.blendPoints(everyone);
  const openSlots = Object.entries(getDraftSlotNeeds({ ...settings, rosterFormat: "league", starterSlots: slots }, mine)).flatMap(([slot, count]) => Array(count).fill(slot));
  const upcoming = FFOLiveDraft.picksFor(settings.slot, settings, board.nextPick).filter(pick => !board.takenPicks?.has(pick));
  const ranked = upcoming.length ? FFOLiveDraft.rank({ players: everyone.filter(row => !board.draftedIds.has(row.id)), everyone, mine, slots, teams: settings.teams, rounds: settings.rounds,
    currentPick: upcoming[0], nextPick: upcoming[1], picksLeft: upcoming.length, openSlots, eligible: isPosEligible, dynasty }) : [];
  return { ranked, mine, openSlots, classRank };
}

function getDraftPlayerRows() {
  return Object.values(state.players).filter(player => !player.isPick && !player.isDemo && ["QB", "RB", "WR", "TE", "K", "DEF"].includes(player.position) && !["Retired", "Inactive"].includes(player.status) &&
    (player.isCurrentNfl || getActiveDraftSettings().type === "dynasty"));
}

function renderLiveDraftPanel(settings, simulation, advice) {
  const host = document.getElementById("draftNow");
  const live = getLiveDraftView(), page = document.getElementById("tab-draft");
  page.classList.toggle("is-live", Boolean(live));
  document.getElementById("draftPlan").closest("details").hidden = Boolean(advice);
  if (!advice) {
    host.hidden = !live;
    if (live) host.innerHTML = `<p class="draft-empty">${draftSeasonRows.get(getDraftSeason())?.promise ? "Loading draft rankings…" : "Draft rankings are not available right now. Picks still come off the board below."}</p>`;
    return;
  }
  host.hidden = false;
  const taken = simulation.takenPicks || new Set(simulation.picks.map(pick => pick.overallPick));
  const picksBefore = pick => { let count = 0; for (let number = simulation.nextPick; number < pick; number++) if (!taken.has(number)) count++; return count; };
  host.innerHTML = FFOLiveDraft.panelHtml({ ...advice, settings, live, practice: draftCompanion.mode === "practice", canPick: draftCompanion.mode === "practice" && !simulation.complete, board: { ...simulation, picksBefore } });
}

function renderDraftTrackingControls() {
  document.getElementById("draftMode").value = draftCompanion.mode;
  document.getElementById("draftLiveControls").hidden = draftCompanion.mode !== "sleeper";
  const status = document.getElementById("draftTrackingStatus");
  status.textContent = draftCompanion.mode === "practice" ? "Practice: opponent picks are simulated." :
    draftCompanion.mode === "manual" ? "Manual snake companion: record every team's pick in order. No simulated opponents. Undo removes the last pick; reset clears only this manual board. Confirm settings first. No traded picks or keeper costs." :
    `${draftCompanion.status || "Looking for your league's draft."} ${draftLiveFollowing ? "Following it by itself while this page is open." : "Not following."}`;
  const select = document.getElementById("draftLiveSelect");
  if (draftCompanion.draftId && ![...select.options].some(option => option.value === draftCompanion.draftId)) {
    select.add(new Option("Draft you are following", draftCompanion.draftId));
    select.value = draftCompanion.draftId;
  }
  document.getElementById("draftStartBtn").disabled = draftCompanion.mode === "sleeper";
}

function getDraftScheduleRating(player, weeks, settings) {
  if (state.workspaceSnapshot || state.activeLeague?.isDemo || state.activeLeague?.provider === "yahoo" || player.isDemo) return { reason: "Snapshot/demo" };
  if (!["QB", "RB", "WR", "TE"].includes(player.position) || !["standard", "half", "ppr"].includes(settings.scoring)) return { reason: "Position/scoring unsupported" };
  const season = String(state.activeLeague?.season || state.season);
  const schedule = plannerScheduleSources.get(season)?.schedule?.[normalizeTeamCode(player.team)];
  const dataset = weeklyMatchupData.get(getWeeklyMatchupKey());
  if (!schedule || state.dataErrors.schedule || !state.dataFreshness.schedule) return { reason: "Schedule unverified" };
  if (!dataset || dataset.loading || !dataset.weeks.length) return { reason: "Matchup evidence unavailable" };
  const receptionPoints = settings.scoring === "standard" ? 0 : settings.scoring === "half" ? 0.5 : 1;
  const key = `${player.position}:${receptionPoints}`;
  if (!dataset.models.has(key)) {
    try { dataset.models.set(key, FFOWeeklyMatchups.aggregate(dataset.rows, { season, weeks: dataset.weeks, position: player.position, receptionPoints, teams: Object.keys(NFL_TEAM_NAMES) })); }
    catch (error) { dataset.models.set(key, { error: error.message }); }
  }
  const model = dataset.models.get(key);
  if (model.error) return { reason: `Invalid evidence: ${model.error}` };
  const ratings = [];
  for (const week of weeks) {
    const game = schedule[week];
    if (!game) {
      if (CURRENT_BYE_WEEKS[normalizeTeamCode(player.team)] === week) continue;
      return { reason: `Week ${week} opponent unverified` };
    }
    const rating = model.ratings[normalizeTeamCode(game.opp)]?.rating;
    if (!Number.isFinite(rating)) return { reason: "Insufficient opponent coverage" };
    ratings.push(rating);
  }
  return ratings.length ? { rating: Math.round(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length), games: ratings.length,
    partial: dataset.errors.length > 0 } : { reason: "No rated games" };
}

function renderDraftScheduleRating(player, settings) {
  const playoffs = state.activeLeague ? getPlayoffWeeksForActiveLeague() : [15, 16, 17];
  const regularSeason = Array.from({ length: Math.min(...playoffs) - 1 }, (_, index) => index + 1);
  return [[regularSeason, "Season"], [playoffs, "Playoffs"]]
    .map(([weeks, label]) => {
      const result = getDraftScheduleRating(player, weeks, settings);
      return `<span class="draft-schedule-rating" title="${draftEscapeHtml(result.reason || `${result.games} games; higher is easier; historical evidence${result.partial ? "; partial sample" : ""}`)}">${label}: ${result.rating === undefined ? "Unavailable" : `${result.rating}/100${result.partial ? "*" : ""}`}</span>`;
    }).join("");
}

function getDraftSessionKey() {
  const season = state.activeLeague?.season || state.season || DEFAULT_SEASON;
  const leagueId = state.activeLeague?.leagueId || "custom";
  return `fantasy-draft-v1:${state.activeLeague?.provider || state.provider}:${season}:${leagueId}`;
}

function saveDraftSession() {
  const key = getDraftSessionKey();
  try {
    localStorage.setItem(key, JSON.stringify({
      settings: draftState.settings,
      userPicks: draftState.userPicks,
      adpByName: draftState.adpByName,
      keepers: draftState.keepers,
      companion: draftCompanion,
      savedAt: Date.now()
    }));
    draftState.loadedSessionKey = key;
    const notice = document.getElementById("draftNotice");
    if (notice) notice.textContent = "Draft saved on this device.";
  } catch {
    const notice = document.getElementById("draftNotice");
    if (notice) notice.textContent = "Draft could not be saved in this browser.";
  }
}

function restoreDraftSession() {
  const key = getDraftSessionKey();
  if (draftState.loadedSessionKey === key) return;
  draftState.loadedSessionKey = key;
  Object.assign(draftState, { settings: { ...DEFAULT_DRAFT_SETTINGS }, userPicks: [], adpByName: {}, keepers: [] });
  pauseLiveDraft();
  // The draft list belongs to the league that was open before; keeping it would follow the wrong draft.
  document.getElementById("draftLiveSelect").innerHTML = `<option value="">Your league's drafts</option>`;
  draftCompanion = { mode: "practice", manualPicks: [], livePicks: [], liveSettings: null, draftId: "", status: "", checkedAt: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) throw new Error("Saved draft is invalid.");
    draftState.settings = { ...draftState.settings, ...(saved.settings || {}) };
    draftState.userPicks = Array.isArray(saved.userPicks) ? saved.userPicks : [];
    draftState.adpByName = saved.adpByName && typeof saved.adpByName === "object" ? saved.adpByName : {};
    draftState.keepers = Array.isArray(saved.keepers) ? saved.keepers : [];
    if (saved.companion) {
      validateDraftCompanion(saved.companion);
      draftCompanion = saved.companion;
      if (draftCompanion.mode === "sleeper") draftCompanion.status = "Picks from your last visit.";
    }
    document.getElementById("draftMode").value = draftCompanion.mode;
    const controls = {
      draftType: draftState.settings.type, draftTeams: draftState.settings.teams,
      draftSlot: draftState.settings.slot, draftRounds: draftState.settings.rounds,
      draftScoring: draftState.settings.scoring, draftRosterFormat: draftState.settings.rosterFormat,
      draftOpponentStrategy: draftState.settings.opponentStrategy || "adp",
      draftDynastyYears: draftState.settings.dynastyYears, draftKeeperSlots: draftState.settings.keeperSlots,
      draftKeeperYears: draftState.settings.keeperYears
    };
    Object.entries(controls).forEach(([id, value]) => {
      const control = document.getElementById(id);
      if (control && value !== undefined) control.value = String(value);
    });
    const notice = document.getElementById("draftNotice");
    if (notice) notice.textContent = draftState.userPicks.length
      ? `Resumed ${draftState.userPicks.length} pick${draftState.userPicks.length === 1 ? "" : "s"}. Opponents are simulated.`
      : "Settings restored. Opponents are simulated.";
  } catch (error) {
    const notice = document.getElementById("draftNotice");
    if (notice) notice.textContent = `Saved draft could not be loaded: ${error.message}`;
  }
}

function normalizeDraftPlayerName(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
}

function isDraftSuperflex(settings) {
  return settings.rosterFormat === "superflex" || (settings.rosterFormat === "league" &&
    ((settings.starterSlots || []).filter(slot => slot === "QB").length >= 2 || (settings.starterSlots || []).some(slot => ["SUPER_FLEX", "Q/W/R/T"].includes(slot))));
}

function getDraftSeason() { return String(state.activeLeague?.season || state.season || DEFAULT_SEASON); }

// Loads once per season. Until it arrives Draft Room shows no draft positions instead of a wrong number.
function ensureDraftSeasonRows() {
  const season = getDraftSeason(), known = draftSeasonRows.get(season);
  if (known && (known.promise || known.rows || Date.now() - known.failedAt < 30000)) return known.promise || Promise.resolve();
  const entry = {};
  entry.promise = fetchJson(`https://api.sleeper.app/v1/projections/nfl/regular/${encodeURIComponent(season)}`).then(rows => {
    if (!rows || typeof rows !== "object" || !Object.keys(rows).length) throw new Error("No season projections yet.");
    entry.rows = rows;
  }).catch(error => { entry.failedAt = Date.now(); console.warn(`Draft rankings unavailable: ${error.message}`); })
    .finally(() => { entry.promise = null; if (document.getElementById("tab-draft")?.classList.contains("active")) renderDraftRoom(); });
  draftSeasonRows.set(season, entry);
  return entry.promise;
}

function getDraftAdp(player) {
  const imported = Number(draftState.adpByName[normalizeDraftPlayerName(player.name)]);
  if (Number.isFinite(imported) && imported > 0 && imported < 500) return { rank: imported, source: "CSV" };
  const settings = getActiveDraftSettings();
  const row = player.isDemo ? null : draftSeasonRows.get(getDraftSeason())?.rows?.[player.id];
  const sleeperAdp = row ? FFOLiveDraft.readAdp(row, { type: settings.type, scoring: settings.scoring, superflex: isDraftSuperflex(settings) }) : null;
  if (sleeperAdp !== null) return { rank: sleeperAdp, source: "Sleeper" };
  return { rank: null, source: "" };
}

function parseDraftCsvRow(line) {
  const cells = [];
  let cell = "", quoted = false;
  for (let index = 0; index < line.length; index++) {
    const character = line[index];
    if (character === '"' && line[index + 1] === '"' && quoted) { cell += '"'; index++; }
    else if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) { cells.push(cell.trim()); cell = ""; }
    else cell += character;
  }
  cells.push(cell.trim());
  return cells;
}

async function importDraftAdpFile(file) {
  if (!file) return;
  try {
    const rows = (await file.text()).split(/\r?\n/).filter(line => line.trim()).map(parseDraftCsvRow);
    if (rows.length < 2) throw new Error("The CSV needs a header and at least one player row.");
    const headers = rows[0].map(header => header.toLowerCase().replace(/[^a-z0-9]/g, ""));
    const nameIndex = headers.findIndex(header => ["player", "playername", "name"].includes(header));
    const adpIndex = headers.findIndex(header => ["adp", "overalladp", "averagedraftposition", "rank"].includes(header));
    if (nameIndex < 0 || adpIndex < 0) throw new Error("CSV headers must include Player (or Name) and ADP.");

    const imported = {};
    rows.slice(1).forEach(row => {
      const name = normalizeDraftPlayerName(row[nameIndex]);
      const rank = Number(String(row[adpIndex] || "").replace(/[^0-9.]/g, ""));
      if (name && Number.isFinite(rank) && rank > 0 && rank < 500) imported[name] = rank;
    });
    if (!Object.keys(imported).length) throw new Error("No valid ADP values were found in that CSV.");
    draftState.adpByName = imported;
    saveDraftSession();
    const notice = document.getElementById("draftNotice");
    if (notice) notice.textContent = `Imported ADP for ${Object.keys(imported).length.toLocaleString()} players from CSV.`;
    renderDraftRoom();
  } catch (error) {
    const notice = document.getElementById("draftNotice");
    if (notice) notice.textContent = error.message || "Could not read the ADP CSV.";
  }
}

function getNextUserDraftPick(settings, picksMade = draftState.userPicks.length) {
  let userPickCount = 0;
  for (let overallPick = 1; overallPick <= settings.teams * settings.rounds; overallPick++) {
    if (FFOLiveDraft.ownerAt(overallPick, settings) !== settings.slot) continue;
    if (userPickCount === picksMade) return overallPick;
    userPickCount++;
  }
  return settings.teams * settings.rounds + 1;
}

function getDraftStarterTargets(settings) {
  if (settings.rosterFormat === "league" && settings.starterSlots?.length) {
    return settings.starterSlots.reduce((counts, slot) => { counts[slot] = (counts[slot] || 0) + 1; return counts; }, {});
  }
  return settings.rosterFormat === "superflex"
    ? { QB: 2, RB: 2, WR: 3, TE: 1, K: 1, DEF: 1 }
    : { QB: 1, RB: 2, WR: 2, TE: 1, K: 1, DEF: 1 };
}

function getDraftKeptPlayers(settings = draftState.settings, mineOnly = false) {
  if (draftCompanion.mode !== "practice") return [];
  if (settings.type !== "keeper") return [];
  const manager = state.managers[Number(document.getElementById("teamSelect").value || 0)];
  return draftState.keepers.filter(keeper => (!mineOnly || String(keeper.managerId) === String(manager?.rosterId)) &&
    state.managers.some(team => String(team.rosterId) === String(keeper.managerId) && team.players?.includes(keeper.playerId)))
    .map(keeper => state.players[keeper.playerId]).filter(player => player && !player.isPick &&
      Boolean(player.isDemo) === Boolean(state.activeLeague?.isDemo));
}

function getDraftRosterCounts(settings = draftState.settings) {
  const ids = draftCompanion.mode === "practice" ? draftState.userPicks :
    (draftCompanion.mode === "manual" ? draftCompanion.manualPicks : draftCompanion.livePicks).filter(pick => pick.teamSlot === settings.slot).map(pick => pick.playerId);
  const players = [...getDraftKeptPlayers(settings, true), ...ids.map(id => state.players[id]).filter(Boolean)];
  return [...new Map(players.map(player => [player.id, player])).values()].reduce((counts, player) => {
    counts[player.position] = (counts[player.position] || 0) + 1;
    return counts;
  }, {});
}

function getDraftSlotNeeds(settings, players) {
  const slots = settings.rosterFormat === "league" && settings.starterSlots?.length ? settings.starterSlots :
    Object.entries(getDraftStarterTargets(settings)).flatMap(([slot, count]) => Array(count).fill(slot));
  const candidates = [...new Map(players.map(player => [player.id, player])).values()].map(m => ({ m, score: 1 }));
  const assigned = assignLineupPlayersToSlots(slots, candidates);
  return slots.filter((_, index) => !assigned[index]).reduce((needs, slot) => { needs[slot] = (needs[slot] || 0) + 1; return needs; }, {});
}

function scoreDraftPlayer(player, settings, rosterCounts, currentPick) {
  const position = player.position;
  const scoringPoints = Number(player.seasonPpg || player.projectedPoints || 0);
  const receptions = Number(player.receptionsPerGame || 0);
  const activeReceptionPoints = Number(state.activeLeague?.scoringSettings?.rec ?? 1);
  const targetReceptionPoints = settings.scoring === "standard" ? 0 : (settings.scoring === "half" ? 0.5 : 1);
  let points = scoringPoints + (targetReceptionPoints - activeReceptionPoints) * receptions;
  if (settings.scoring === "tep" && position === "TE") points += receptions * 0.5;

  const superflex = isDraftSuperflex(settings);
  const replacement = {
    QB: superflex ? 16 : 13.5,
    RB: 8, WR: 8.2, TE: 5.3, K: 6.3, DEF: 6
  }[position] || 0;
  let score = (points - replacement) * 100;
  const searchRank = Number(player.searchRank || 99999);
  score += Math.max(0, 2500 - searchRank) * 0.03;

  const starterCounts = getDraftStarterTargets(settings);
  if (settings.rosterFormat === "league") {
    const roster = Object.entries(rosterCounts).flatMap(([pos, count]) => Array.from({ length: count }, (_, index) => ({ id: `${pos}:${index}`, position: pos })));
    const open = getDraftSlotNeeds(settings, roster);
    if (Object.keys(open).some(slot => isPosEligible(position, slot))) score += 150;
  } else if ((rosterCounts[position] || 0) < starterCounts[position]) score += 150;
  const skillCount = (rosterCounts.RB || 0) + (rosterCounts.WR || 0) + (rosterCounts.TE || 0);
  const flexTarget = settings.rosterFormat === "league" ? (settings.starterSlots || []).filter(slot => ["RB", "WR", "TE"].some(pos => isPosEligible(pos, slot))).length : settings.rosterFormat === "superflex" ? 8 : 6;
  if (["RB", "WR", "TE"].includes(position) && skillCount < flexTarget) score += 45;

  if (player.age > 0 && ["QB", "RB", "WR", "TE"].includes(position)) {
    const ageSlope = { QB: 16, RB: 40, WR: 30, TE: 22 }[position];
    const agePivot = { QB: 30, RB: 25, WR: 27, TE: 27 }[position];
    const ageBonus = Math.max(-240, Math.min(180, (agePivot - player.age) * ageSlope));
    if (settings.type === "dynasty") score += ageBonus * (settings.dynastyYears / 3);
    if (settings.type === "keeper" && settings.keeperSlots > 0) {
      score += ageBonus * (settings.keeperYears / 3) * Math.min(1, settings.keeperSlots / 2);
    }
  } else if (settings.type === "dynasty" && player.exp <= 1) {
    score += 90 * (settings.dynastyYears / 3);
  }

  const adp = getDraftAdp(player).rank;
  if (adp !== null) score += Math.max(-160, Math.min(160, (currentPick - adp) * 0.6));

  return score;
}

function getDraftPlayerPool(settings, rosterCounts = {}, currentPick = getNextUserDraftPick(settings)) {
  const eligiblePositions = new Set(["QB", "RB", "WR", "TE", "K", "DEF"]);
  const kept = new Set(getDraftKeptPlayers(settings).map(player => player.id));
  return Object.values(state.players)
    .filter(player => {
      if (player.isPick || kept.has(player.id) || !eligiblePositions.has(player.position)) return false;
      if (Boolean(player.isDemo) !== Boolean(state.activeLeague?.isDemo)) return false;
      if (["Retired", "Inactive"].includes(player.status)) return false;
      if (player.isCurrentNfl) return true;
      return settings.type === "dynasty" && player.team === "FA" && player.exp <= 1 && player.searchRank < 3000;
    })
    .map(player => ({ player, score: scoreDraftPlayer(player, settings, rosterCounts, currentPick) }))
    .sort((a, b) => (b.score - a.score) || (a.player.searchRank - b.player.searchRank));
}

function getDraftTeamAtPick(overallPick, teams) {
  const round = Math.floor((overallPick - 1) / teams) + 1;
  const positionInRound = ((overallPick - 1) % teams) + 1;
  return round % 2 === 1 ? positionInRound : teams - positionInRound + 1;
}

function getDraftPickNumberForSlot(round, teamSlot, teams, settings = null) {
  if (settings?.order || settings?.reversalRound) {
    return Array.from({ length: teams }, (_, index) => (round - 1) * teams + index + 1).find(pick => FFOLiveDraft.slotAt(pick, settings) === teamSlot);
  }
  const positionInRound = round % 2 === 1 ? teamSlot : teams - teamSlot + 1;
  return (round - 1) * teams + positionInRound;
}

function renderDraftBoard(simulation) {
  const grid = document.getElementById("draftBoardGrid");
  const wrap = document.getElementById("draftHistoryWrap");
  if (!grid || !wrap) return;
  if (!wrap.dataset.scrollBound) {
    wrap.dataset.scrollBound = "true";
    wrap.addEventListener("wheel", () => { wrap.dataset.userScrolled = "true"; }, { passive: true });
    wrap.addEventListener("touchstart", () => { wrap.dataset.userScrolled = "true"; }, { passive: true });
  }
  const boardSettings = getActiveDraftSettings(), { teams, rounds, slot } = boardSettings;
  const picksByOverall = new Map(simulation.picks.map(pick => [pick.overallPick, pick]));
  grid.style.gridTemplateColumns = `58px repeat(${teams}, minmax(138px, 1fr))`;
  grid.innerHTML = `<div class="draft-grid-cell draft-grid-header draft-grid-round">Round</div>${Array.from({ length: teams }, (_, index) => {
    const teamSlot = index + 1;
    return `<div class="draft-grid-cell draft-grid-header">${teamSlot === slot ? `You · ${teamSlot}` : `Team ${teamSlot}`}</div>`;
  }).join("")}`;

  for (let round = 1; round <= rounds; round++) {
    grid.insertAdjacentHTML("beforeend", `<div class="draft-grid-cell draft-grid-round">R${round}</div>`);
    for (let teamSlot = 1; teamSlot <= teams; teamSlot++) {
      const overallPick = getDraftPickNumberForSlot(round, teamSlot, teams, boardSettings);
      const pick = picksByOverall.get(overallPick);
      const isCurrentPick = !simulation.complete && overallPick === simulation.nextPick;
      const cellClasses = ["draft-grid-cell", "draft-grid-pick"];
      if (pick?.isUserPick) cellClasses.push("is-user");
      else if (pick) cellClasses.push("is-taken");
      if (isCurrentPick) cellClasses.push("is-current");

      let contents = `<span class="draft-grid-open">Awaiting</span>`;
      if (pick) {
        const adp = getDraftAdp(pick.player).rank;
        contents = `<span class="draft-grid-player"><img src="${draftEscapeHtml(avatarUrl(pick.player))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'" /><strong>${draftEscapeHtml(pick.player.name)}</strong></span><span class="draft-grid-meta">${draftEscapeHtml(pick.player.position)} · ${draftEscapeHtml(pick.player.team || "FA")}${adp === null ? "" : ` · ADP ${adp.toFixed(1)}`}</span>`;
      } else if (isCurrentPick) contents = `<strong class="draft-grid-open">On the clock</strong>`;

      grid.insertAdjacentHTML("beforeend", `<div class="${cellClasses.join(" ")}" data-overall-pick="${overallPick}">${contents}</div>`);
    }
  }

  const currentCell = grid.querySelector(".is-current");
  if (currentCell && !wrap.dataset.userScrolled) {
    requestAnimationFrame(() => {
      wrap.scrollLeft = Math.max(0, currentCell.offsetLeft - wrap.clientWidth / 2 + currentCell.clientWidth / 2);
      wrap.scrollTop = Math.max(0, currentCell.offsetTop - 80);
    });
  }
}

function chooseSimulatedOpponentPick(rankedPlayers, draftedIds, settings, currentPick) {
  const available = rankedPlayers.filter(entry => !draftedIds.has(entry.player.id));
  if (!available.length || settings.opponentStrategy === "value") return available[0] || null;
  const adpAvailable = available.map(entry => ({ ...entry, adp: getDraftAdp(entry.player).rank })).filter(entry => entry.adp !== null);
  if (!adpAvailable.length) return available[0];

  const adpWindow = currentPick + Math.max(3, Math.ceil(settings.teams * 0.5));
  const likelyAvailable = adpAvailable.filter(entry => entry.adp <= adpWindow);
  const candidates = likelyAvailable.length ? likelyAvailable : adpAvailable;
  if (settings.opponentStrategy === "adp") {
    return candidates.sort((a, b) => (a.adp - b.adp) || (b.score - a.score))[0];
  }

  const adpShortlist = [...candidates].sort((a, b) => a.adp - b.adp).slice(0, 4);
  return adpShortlist.sort((a, b) => {
    const scoreA = a.score - Math.max(0, a.adp - currentPick) * 24;
    const scoreB = b.score - Math.max(0, b.adp - currentPick) * 24;
    return scoreB - scoreA;
  })[0];
}

function simulateDraft(rankedPlayers) {
  const settings = draftState.settings;
  const maxPicks = settings.teams * settings.rounds;
  const playerById = new Map(rankedPlayers.map(entry => [entry.player.id, entry]));
  const draftedIds = new Set(getDraftKeptPlayers(settings).map(player => player.id));
  const picks = [];
  let manualPickIndex = 0;
  let overallPick = 1;

  while (overallPick <= maxPicks) {
    const round = Math.floor((overallPick - 1) / settings.teams) + 1;
    const teamSlot = getDraftTeamAtPick(overallPick, settings.teams);
    const isUserPick = teamSlot === settings.slot;
    let entry;

    if (isUserPick) {
      if (manualPickIndex >= draftState.userPicks.length) break;
      entry = playerById.get(draftState.userPicks[manualPickIndex++]);
      if (!entry || draftedIds.has(entry.player.id)) { overallPick++; continue; }
    } else {
      entry = chooseSimulatedOpponentPick(rankedPlayers, draftedIds, settings, overallPick);
      if (!entry) break;
    }

    draftedIds.add(entry.player.id);
    picks.push({ player: entry.player, score: entry.score, overallPick, round, teamSlot, isUserPick });
    overallPick++;
  }

  return { picks, draftedIds, nextPick: overallPick, complete: overallPick > maxPicks };
}

function applyDraftSettings() {
  restoreDraftSession();
  if (draftCompanion.mode === "sleeper") {
    document.getElementById("draftNotice").textContent = "Sleeper settings come from the selected draft. Switch to manual or practice to reset a local board.";
    return;
  }
  updateDraftSlotOptions();
  const settings = {
    type: document.getElementById("draftType")?.value || "redraft",
    teams: Math.min(32, Math.max(4, parseInt(document.getElementById("draftTeams")?.value, 10) || 12)),
    slot: Math.min(32, Math.max(1, parseInt(document.getElementById("draftSlot")?.value, 10) || 1)),
    rounds: Math.min(30, Math.max(1, parseInt(document.getElementById("draftRounds")?.value, 10) || 15)),
    scoring: document.getElementById("draftScoring")?.value || "ppr",
    rosterFormat: document.getElementById("draftRosterFormat")?.value || "standard",
    opponentStrategy: document.getElementById("draftOpponentStrategy")?.value || "adp",
    dynastyYears: parseInt(document.getElementById("draftDynastyYears")?.value, 10) || 3,
    keeperSlots: parseInt(document.getElementById("draftKeeperSlots")?.value, 10) || 0,
    keeperYears: parseInt(document.getElementById("draftKeeperYears")?.value, 10) || 2
  };
  settings.slot = Math.min(settings.teams, settings.slot);
  if (settings.rosterFormat === "league") {
    const slots = (state.activeLeague?.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot));
    if (!slots.length || slots.some(slot => !["QB", "RB", "WR", "TE", "K", "DEF"].some(pos => isPosEligible(pos, slot)))) {
      document.getElementById("draftNotice").textContent = "Exact slots require a connected league with supported offensive/K/DEF starter slots. IDP/custom unknown slots are not supported.";
      return;
    }
    settings.starterSlots = [...slots];
  }
  draftState.settings = settings;
  if (draftCompanion.mode === "manual") draftCompanion.manualPicks = [];
  else draftState.userPicks = [];
  saveDraftSession();
  renderDraftRoom();
}

function importDraftLeagueSettings() {
  const league = state.activeLeague;
  if (!league) {
    const notice = document.getElementById("draftNotice");
    if (notice) notice.textContent = "Sync an account and select a league to import its settings.";
    return;
  }

  document.getElementById("draftType").value = league.leagueType === 2 ? "dynasty" : (league.leagueType === 1 ? "keeper" : "redraft");
  document.getElementById("draftTeams").value = league.totalTeams || 12;
  document.getElementById("draftRounds").value = league.draftRounds || 15;
  const scoring = league.scoringSettings || {};
  const receptionPoints = Number(scoring.rec ?? 1);
  document.getElementById("draftScoring").value = Number(scoring.bonus_rec_te || 0) >= 0.5 || receptionPoints > 1.25
    ? "tep"
    : (receptionPoints >= 0.9 ? "ppr" : (receptionPoints >= 0.4 ? "half" : "standard"));
  const rosterPositions = league.rosterPositions || [];
  const slots = rosterPositions.filter(slot => !["BN", "IR", "TAXI"].includes(slot));
  document.getElementById("draftRosterFormat").value = slots.length && slots.every(slot => ["QB", "RB", "WR", "TE", "K", "DEF"].some(pos => isPosEligible(pos, slot))) ? "league" : "standard";
  updateDraftSlotOptions();
  updateDraftTypeSettings();
  const notice = document.getElementById("draftNotice");
  if (notice) notice.textContent = `Loaded settings from ${league.name}. Confirm your slot, then Start / Reset Draft to apply. Supported starter slots import exactly; scoring remains a reception-based preset, not full custom bonuses. Keeper costs do not consume draft rounds; live picks are not imported.`;
}

function renderDraftKeeperLedger() {
  const select = document.getElementById("draftKeeperPlayer");
  const list = document.getElementById("draftKeeperLedger");
  const managerIndex = parseInt(document.getElementById("teamSelect")?.value || "0", 10);
  const manager = state.managers[managerIndex];
  if (select) {
    const selectedId = select.value;
    const rosterPlayers = (manager?.players || []).map(id => state.players[id]).filter(player => player && !player.isPick);
    select.innerHTML = rosterPlayers.length
      ? `<option value="">Select roster player</option>${rosterPlayers.map(player => `<option value="${draftEscapeHtml(player.id)}">${draftEscapeHtml(player.name)} · ${draftEscapeHtml(player.position)}</option>`).join("")}`
      : `<option value="">Sync a league to select a roster player</option>`;
    if (rosterPlayers.some(player => player.id === selectedId)) select.value = selectedId;
  }
  if (!list) return;
  list.innerHTML = draftState.keepers.length ? draftState.keepers.map((keeper, index) => {
    const player = state.players[keeper.playerId];
    const name = player?.name || keeper.playerName || "Unknown player";
    const owner = state.managers.find(item => item.rosterId === keeper.managerId)?.teamName?.split(" (")[0] || "Roster";
    const validOwner = state.managers.some(team => String(team.rosterId) === String(keeper.managerId) && team.players?.includes(keeper.playerId));
    const cost = keeper.costType === "salary" ? `$${keeper.cost}` : `Round ${keeper.cost}`;
    return `<div class="draft-picked-player"><span class="draft-picked-round">${draftEscapeHtml(owner)} · ${draftEscapeHtml(cost)} · ${keeper.years} yr${keeper.years === 1 ? "" : "s"}${validOwner ? "" : " · Ownership changed/unverified; not applied"}</span><strong>${draftEscapeHtml(name)}</strong><button class="draft-remove-keeper" type="button" data-remove-keeper="${index}" aria-label="Remove ${draftEscapeHtml(name)}">Remove</button></div>`;
  }).join("") : `<div class="draft-empty">No keeper commitments saved.</div>`;
}

function addDraftKeeper() {
  const manager = state.managers[parseInt(document.getElementById("teamSelect")?.value || "0", 10)];
  const playerId = document.getElementById("draftKeeperPlayer")?.value;
  const player = state.players[playerId];
  const costType = document.getElementById("draftKeeperCostType")?.value || "round";
  const cost = Number(document.getElementById("draftKeeperCost")?.value);
  const years = Math.min(5, Math.max(1, Number(document.getElementById("draftKeeperContractYears")?.value) || 1));
  const notice = document.getElementById("draftNotice");
  if (!manager || !player) { if (notice) notice.textContent = "Select a player from the chosen roster."; return; }
  if (draftState.userPicks.length) { if (notice) notice.textContent = "Reset or undo the mock picks before changing keepers, so recorded picks stay consistent."; return; }
  if (!Number.isFinite(cost) || cost < 0) { if (notice) notice.textContent = "Enter a valid keeper cost."; return; }
  if (draftState.keepers.some(keeper => keeper.playerId === playerId)) {
    if (notice) notice.textContent = `${player.name} is already in this keeper ledger.`;
    return;
  }
  const teamKeepers = draftState.keepers.filter(keeper => keeper.managerId === manager.rosterId);
  if (draftState.settings.type === "keeper" && teamKeepers.length >= draftState.settings.keeperSlots) {
    if (notice) notice.textContent = `This keeper format allows ${draftState.settings.keeperSlots} keeper${draftState.settings.keeperSlots === 1 ? "" : "s"} for this roster.`;
    return;
  }
  draftState.keepers.push({ playerId, playerName: player.name, managerId: manager.rosterId, costType, cost, years });
  saveDraftSession();
  renderDraftRoom();
}

function draftPlayer(playerId) {
  restoreDraftSession();
  if (draftCompanion.mode !== "practice") { recordCompanionPick(playerId); return; }
  const ranking = getDraftPlayerPool(draftState.settings, getDraftRosterCounts());
  const simulation = simulateDraft(ranking);
  if (simulation.complete || simulation.draftedIds.has(playerId)) return;
  if (!ranking.some(entry => entry.player.id === playerId)) return;
  draftState.userPicks.push(playerId);
  saveDraftSession();
  renderDraftRoom();
}

function buildPersonalizedDraftPlan(settings, simulation, availablePlayers) {
  const userPlayers = [...getDraftKeptPlayers(settings, true), ...simulation.picks.filter(pick => pick.isUserPick).map(pick => pick.player)];
  const counts = userPlayers.reduce((result, player) => {
    result[player.position] = (result[player.position] || 0) + 1;
    return result;
  }, {});
  const targets = getDraftStarterTargets(settings);
  const needs = settings.rosterFormat === "league" ? Object.entries(getDraftSlotNeeds(settings, userPlayers)).map(([slot, count]) => `${slot}: ${count} more`) :
    Object.entries(targets).filter(([position, count]) => (counts[position] || 0) < count).map(([position, count]) => `${position}: ${count - (counts[position] || 0)} more`);
  const upcoming = [];
  for (let pick = simulation.nextPick; pick <= settings.teams * settings.rounds && upcoming.length < 3; pick++) {
    if (FFOLiveDraft.ownerAt(pick, settings) === settings.slot) upcoming.push(pick);
  }
  const currentPick = upcoming[0];
  const candidates = currentPick ? availablePlayers.filter(({ player }) => !simulation.draftedIds.has(player.id))
    .map(({ player }) => ({ player, score: scoreDraftPlayer(player, settings, counts, currentPick) }))
    .filter(entry => Number.isFinite(entry.score)).sort((a, b) => b.score - a.score).slice(0, 3).map(({ player }) => {
      const adp = getDraftAdp(player);
      const need = settings.rosterFormat === "league" ? Object.keys(getDraftSlotNeeds(settings, userPlayers)).some(slot => isPosEligible(player.position, slot)) : (counts[player.position] || 0) < (targets[player.position] || 0);
      return { player, reason: `${need ? "Addresses an open eligible starter target" : "Depth / model-value option"}; ${adp.rank === null ? "ADP unavailable" : `${adp.source} ADP ${adp.rank.toFixed(1)} vs your pick #${currentPick}`}.` };
    }) : [];
  return { needs, upcoming, candidates, counts };
}

function renderPersonalizedDraftPlan(settings, simulation, availablePlayers) {
  const container = document.getElementById("draftPlan");
  if (!container) return;
  const { needs, upcoming, candidates } = buildPersonalizedDraftPlan(settings, simulation, availablePlayers);
  const escape = draftEscapeHtml;
  const formatPick = pick => `R${Math.floor((pick - 1) / settings.teams) + 1} · #${pick}`;
  container.innerHTML = `<div class="draft-eyebrow">PERSONALIZED DRAFT PLAN${state.activeLeague?.isDemo ? " · FICTIONAL DEMO" : ""}</div><h3>${simulation.complete ? "Review your completed draft" : "Plan your next turn"}</h3>
    <p>${upcoming.length ? `Your next snake picks: ${upcoming.map(formatPick).join(" / ")}` : "No remaining picks in this configured draft."}</p>
    <p>Unfilled model roster targets: ${escape(needs.length ? needs.join(" · ") : "All base targets met; review flexible depth.")}</p>
    ${settings.type === "dynasty" ? "<p>Dynasty model applies age adjustments; balance immediate production against your selected value horizon.</p>" : settings.rosterFormat === "superflex" ? "<p>Superflex model targets two quarterbacks; compare QB availability before filling bench depth.</p>" : "<p>Balance starter coverage with model value. Do not treat a positional target as a requirement to reach for a player.</p>"}
    <ul class="team-grade-priorities">${candidates.length ? candidates.map(({ player, reason }) => `<li><strong>${escape(player.name)}</strong> (${escape(player.position)}) — ${escape(reason)}</li>`).join("") : "<li>No next-pick candidates available. Review your roster and the configured draft size.</li>"}</ul>
    <details class="gm-action-details"><summary>Draft assumptions</summary><p class="comparison-note">${draftCompanion.mode === "practice" ? "Based on recorded mock picks and simulated opponent selections, not a connected live draft." : "Based only on recorded draft-day picks. Future opponents are not simulated; recommendations can change before your turn. Only standard snake drafts without traded picks/reversal rounds are supported."} ${settings.rosterFormat === "league" ? `Exact saved starter slots: ${escape((settings.starterSlots || []).join(", "))}.` : "Targets follow the standard/superflex model."} ${escape(settings.scoring)} reception preset and ${escape(settings.type)} values apply; custom scoring bonuses are not modeled. In practice keeper mode, saved keepers are removed from the pool and your keepers count toward roster needs. Keeper costs are a ledger only: no rounds or auction budget are consumed. Verify team ownership and your selected roster before drafting. No picks are submitted to a provider.</p></details>`;
}

function getDraftAdpGrade(roundValue) {
  if (!Number.isFinite(roundValue)) return "Unrated";
  return roundValue >= 1 ? "A" : roundValue >= 0.5 ? "B" : roundValue >= -0.5 ? "C" : roundValue >= -1 ? "D" : "F";
}

function buildDraftGradeReport(settings, simulation, rankedPlayers) {
  const taken = new Set(getDraftKeptPlayers(settings).map(player => player.id));
  const rosterPlayers = [...getDraftKeptPlayers(settings, true)];
  const counts = getDraftKeptPlayers(settings, true).reduce((result, player) => { result[player.position] = (result[player.position] || 0) + 1; return result; }, {});
  const rows = [];
  for (const pick of simulation.picks) {
    if (pick.isUserPick) {
      const adp = getDraftAdp(pick.player);
      const roundValue = adp.rank === null ? null : (pick.overallPick - adp.rank) / settings.teams;
      const candidates = rankedPlayers.filter(({ player }) => !taken.has(player.id))
        .map(({ player }) => ({ player, score: scoreDraftPlayer(player, settings, counts, pick.overallPick) }))
        .filter(entry => Number.isFinite(entry.score)).sort((a, b) => b.score - a.score);
      const best = candidates[0];
      const selectedScore = scoreDraftPlayer(pick.player, settings, counts, pick.overallPick);
      const target = getDraftStarterTargets(settings)[pick.player.position] || 0;
      const fillsTarget = settings.rosterFormat === "league" ? Object.keys(getDraftSlotNeeds(settings, rosterPlayers)).some(slot => isPosEligible(pick.player.position, slot)) : (counts[pick.player.position] || 0) < target;
      rows.push({
        player: pick.player, overallPick: pick.overallPick, round: pick.round,
        adp, roundValue, letter: roundValue === null ? "Unrated" : getDraftAdpGrade(roundValue),
        fit: fillsTarget ? "Filled a model starter target" : "Depth / surplus position",
        alternative: best && Number.isFinite(selectedScore) && best.score > selectedScore + 0.01 ? best.player : null
      });
      counts[pick.player.position] = (counts[pick.player.position] || 0) + 1;
      rosterPlayers.push(pick.player);
    }
    taken.add(pick.player.id);
  }
  const graded = rows.filter(row => row.roundValue !== null);
  const mean = graded.length ? graded.reduce((sum, row) => sum + row.roundValue, 0) / graded.length : null;
  return { rows, gradedCount: graded.length, mean, letter: mean === null ? "Unrated" : getDraftAdpGrade(mean) };
}

function renderDraftGrades(settings, simulation, rankedPlayers) {
  const container = document.getElementById("draftGrades");
  if (!container) return;
  const report = buildDraftGradeReport(settings, simulation, rankedPlayers);
  const escape = draftEscapeHtml;
  const title = report.gradedCount === report.rows.length ? "ADP value grade" : "Partial ADP value grade";
  const rows = report.rows.map(row => `<tr><th scope="row">R${row.round} · #${row.overallPick}</th><td>${escape(row.player.name)}<br><small>${escape(row.fit)}</small></td><td>${row.adp.rank === null ? "Unavailable" : `${row.adp.rank.toFixed(1)} (${escape(row.adp.source)})`}</td><td>${row.roundValue === null ? "Unrated" : `${row.roundValue > 0 ? "+" : ""}${row.roundValue.toFixed(2)}`}</td><td>${row.letter}</td><td>${row.alternative ? escape(row.alternative.name) : "No higher-scoring available model alternative"}</td></tr>`).join("");
  container.innerHTML = `<h3>${draftCompanion.mode === "practice" ? "Mock Draft" : "Draft-day"} Grades</h3>${report.rows.length ? `<p class="comparison-note">${title}: <strong>${report.letter}</strong> · ${report.gradedCount} of ${report.rows.length} recorded picks have ADP.${report.mean === null ? "" : ` Mean round value: ${report.mean > 0 ? "+" : ""}${report.mean.toFixed(2)}.`} ${simulation.complete ? "Configured draft complete." : "Draft in progress; this is not a final draft assessment."}</p>
    <div class="table-wrap"><table class="comparison-table"><caption>Recorded user picks only; ${draftCompanion.mode === "practice" ? "opponent picks are simulated" : "opponent picks are recorded, not simulated"}</caption><thead><tr><th scope="col">Pick</th><th scope="col">Player / roster fit</th><th scope="col">Current ADP</th><th scope="col">Round value</th><th scope="col">ADP grade</th><th scope="col">Higher model alternative at this pick</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="draft-empty">Make a pick to see its grade and roster-fit explanation. Import ADP CSV if your player pool has no ADP.</p>`}
    <p class="comparison-note">Round value = (overall pick − current ADP) ÷ number of teams; positive means selecting later than ADP. A: at least +1 round; B: +0.5 to under +1; C: −0.5 to under +0.5; D: −1 to under −0.5; F: below −1. Overall grade uses the unrounded mean of rated picks only; missing ADP is Unrated, never zero. ADP grades measure price versus consensus, not player quality or future performance.</p>
    <p class="comparison-note">Model alternatives are recalculated using earlier picks and your roster needs at that turn, excluding players already taken on this board. They are separate from ADP grades. Reviews use currently loaded player data and ADP, not draft-time snapshots, so they can change after updates. ADP source dates and scoring/format compatibility are not verified; confirm your CSV matches this draft. Keeper costs and custom scoring bonuses are not modeled.</p>`;
}

function renderDraftRoom() {
  restoreDraftSession();
  // Another league or team was chosen while Draft Room was open.
  if (document.getElementById("tab-draft")?.classList.contains("active") && !draftLiveFollowing && draftAutoChecked !== getDraftSessionKey() && isLiveDraftLeague(state.activeLeague) && state.managers.length) openLiveDraft();
  updateCompanionProviderControls();
  const settings = getActiveDraftSettings();
  renderDraftTrackingControls();
  document.getElementById("draftSetupSummary").textContent = `${settings.teams} teams / Pick ${settings.slot} / ${settings.scoring.toUpperCase()}`;
  updateDraftSlotOptions();
  updateDraftTypeSettings();
  document.getElementById("draftOpponentStrategy").closest("label").hidden = draftCompanion.mode !== "practice";
  if (draftCompanion.mode !== "practice") document.getElementById("draftKeeperPanel").hidden = true;
  const seasonBadge = document.getElementById("draftSeasonBadge");
  if (seasonBadge) seasonBadge.textContent = `${state.activeLeague?.season || state.season} Season`;

  const rosterCounts = getDraftRosterCounts(settings);
  const recordedUserPicks = draftCompanion.mode === "practice" ? draftState.userPicks.length : Object.values(rosterCounts).reduce((sum, count) => sum + count, 0);
  const rankedPlayers = getDraftPlayerPool(settings, rosterCounts, getNextUserDraftPick(settings, recordedUserPicks));
  const simulation = draftCompanion.mode === "practice" ? simulateDraft(rankedPlayers) : buildCompanionBoard(settings);
  const availablePlayers = rankedPlayers.filter(entry => !simulation.draftedIds.has(entry.player.id));
  const advice = buildDraftAdvice(settings, simulation);
  renderLiveDraftPanel(settings, simulation, advice);
  if (advice) {
    // The table follows the same order as the advice above it; players it would not take yet keep their old order below.
    const place = new Map(advice.ranked.map((row, index) => [row.id, index]));
    availablePlayers.sort((a, b) => (place.get(a.player.id) ?? Infinity) - (place.get(b.player.id) ?? Infinity) || b.score - a.score);
  } else renderPersonalizedDraftPlan(settings, simulation, availablePlayers);
  renderDraftGrades(settings, simulation, rankedPlayers);
  const maxPicks = settings.teams * settings.rounds;
  const pickNumber = simulation.nextPick;
  const roundNumber = Math.floor((pickNumber - 1) / settings.teams) + 1;
  const slotPosition = FFOLiveDraft.ownerAt(pickNumber, settings);

  const clock = document.getElementById("draftClock");
  if (clock) clock.textContent = simulation.complete ? "Draft complete" : `Round ${roundNumber} • Overall ${pickNumber}`;
  const slotSummary = document.getElementById("draftSlotSummary");
  if (slotSummary) slotSummary.textContent = `${settings.slot} of ${settings.teams}`;
  const pickCount = document.getElementById("draftPickCount");
  if (pickCount) pickCount.textContent = String(simulation.picks.filter(pick => pick.isUserPick).length);
  const availableCount = document.getElementById("draftAvailableCount");
  if (availableCount) availableCount.textContent = String(availablePlayers.length);

  const positionFilter = document.getElementById("draftPosition")?.value || "ALL";
  const sortMode = document.getElementById("draftSort")?.value || "recommendation";
  const query = (document.getElementById("draftSearch")?.value || "").trim().toLowerCase();
  const filteredPlayers = availablePlayers.filter(({ player }) => {
    if (positionFilter !== "ALL" && player.position !== positionFilter) return false;
    return !query || player.name.toLowerCase().includes(query) || String(player.team || "").toLowerCase().includes(query);
  });
  const displayPlayers = [...filteredPlayers];
  if (sortMode === "adp") displayPlayers.sort((a, b) => (getDraftAdp(a.player).rank ?? Infinity) - (getDraftAdp(b.player).rank ?? Infinity) || b.score - a.score);
  else if (sortMode === "projected") displayPlayers.sort((a, b) => (Number(b.player.projectedPoints || b.player.seasonPpg || 0) - Number(a.player.projectedPoints || a.player.seasonPpg || 0)) || b.score - a.score);
  else if (sortMode === "value") displayPlayers.sort((a, b) => b.score - a.score);
  else if (sortMode === "name") displayPlayers.sort((a, b) => a.player.name.localeCompare(b.player.name));
  const boardMeta = document.getElementById("draftBoardMeta");
  const hasAdp = rankedPlayers.some(entry => getDraftAdp(entry.player).rank !== null);
  if (boardMeta) boardMeta.textContent = `${filteredPlayers.length.toLocaleString()} available • ${hasAdp ? "ADP-informed" : "ADP unavailable"} • ${settings.type}`;

  const table = document.getElementById("draftBoardTable");
  if (table) {
    const entries = displayPlayers.slice(0, 80);
    table.innerHTML = `<thead><tr><th>Rank</th><th style="text-align:left;">Player</th><th>Pos</th><th>Team</th><th>ADP</th><th>Age</th><th>PPG</th><th>Schedule · season / playoffs</th><th></th></tr></thead><tbody></tbody>`;
    const body = table.querySelector("tbody");
    if (!entries.length) {
      body.innerHTML = `<tr><td colspan="9" class="draft-empty">${Object.keys(state.players).length ? "No players match these filters." : "Player database is loading."}</td></tr>`;
    } else {
      entries.forEach(({ player, score }, index) => {
        const row = document.createElement("tr");
        const adp = getDraftAdp(player);
        row.innerHTML = `<td class="draft-rank">${index + 1}</td><td class="draft-name"><span class="draft-player-cell"><img src="${draftEscapeHtml(avatarUrl(player))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'" /><span>${draftEscapeHtml(player.name)}<small class="draft-mobile-meta">${draftEscapeHtml(player.position)} / ${draftEscapeHtml(player.team || "FA")} / Age ${player.age || "--"}</small></span></span></td><td><span class="pos-pill">${draftEscapeHtml(player.position)}</span></td><td>${draftEscapeHtml(player.team || "FA")}</td><td>${adp.rank === null ? "--" : `${adp.rank.toFixed(1)} <span class="draft-adp-source">${adp.source}</span>`}</td><td>${player.age || "--"}</td><td>${Number(player.seasonPpg || player.projectedPoints || 0).toFixed(1)}</td><td><button class="draft-pick-btn" type="button" data-draft-pick="${draftEscapeHtml(player.id)}" title="Draft ${draftEscapeHtml(player.name)}">Draft</button></td>`;
        const actionCell = row.lastElementChild;
        actionCell.insertAdjacentHTML("beforebegin", `<td>${renderDraftScheduleRating(player, settings)}</td>`);
        const pickButton = row.querySelector("button");
        pickButton.textContent = draftCompanion.mode === "practice" ? "Draft" : `Record #${simulation.nextPick}`;
        pickButton.disabled = simulation.complete || draftCompanion.mode === "sleeper";
        pickButton.hidden = draftCompanion.mode === "sleeper";
        row.dataset.draftScore = String(Math.round(score));
        body.appendChild(row);
      });
    }
  }

  const countsEl = document.getElementById("draftRosterCounts");
  if (countsEl) {
    countsEl.innerHTML = ["QB", "RB", "WR", "TE", "K", "DEF"].map(position =>
      `<div><span>${position}</span><strong>${rosterCounts[position] || 0}</strong></div>`
    ).join("");
  }

  const userPicksEl = document.getElementById("draftUserPicks");
  if (userPicksEl) {
    const picks = simulation.picks.filter(pick => pick.isUserPick);
    const keepers = getDraftKeptPlayers(settings, true);
    userPicksEl.innerHTML = keepers.map(player => `<div class="draft-picked-player"><span class="draft-picked-round">Keeper · cost tracked separately</span><strong>${draftEscapeHtml(player.name)}</strong></div>`).join("") + (picks.length ? picks.map(pick =>
      `<div class="draft-picked-player"><span class="draft-picked-round">R${pick.round} · #${pick.overallPick}</span><span class="draft-player-cell"><img src="${draftEscapeHtml(avatarUrl(pick.player))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'" /><strong>${draftEscapeHtml(pick.player.name)}</strong></span><span>${draftEscapeHtml(pick.player.position)} · ${draftEscapeHtml(pick.player.team || "FA")}</span></div>`
    ).join("") : keepers.length ? "" : `<div class="draft-empty">No players drafted yet.</div>`);
  }

  const takenCount = document.getElementById("draftTakenCount");
  if (takenCount) {
    const simulatedCount = simulation.picks.filter(pick => !pick.isUserPick).length;
    const savedUserPickCount = simulation.picks.filter(pick => pick.isUserPick).length;
    takenCount.textContent = draftCompanion.mode !== "practice" ? `${simulation.picks.length} actual picks recorded · ${simulation.complete ? "Draft complete" : `Team ${slotPosition} on the clock at #${simulation.nextPick}`}` : simulation.complete
      ? `Draft complete · ${savedUserPickCount} of your picks recorded`
      : `${simulatedCount} opponent picks simulated · ${savedUserPickCount} of your picks saved · Your turn at #${simulation.nextPick}`;
  }
  renderDraftBoard(simulation);

  const undoButton = document.getElementById("draftUndoBtn");
  if (undoButton) {
    undoButton.disabled = draftCompanion.mode === "sleeper" || (draftCompanion.mode === "manual" ? !draftCompanion.manualPicks.length : !draftState.userPicks.length);
    undoButton.title = draftCompanion.mode === "manual" ? "Undo the last recorded pick (any team)" : "Undo your last mock pick";
  }
  renderDraftKeeperLedger();
}

async function refreshLiveMatchups() {
  const statuses = [document.getElementById("matchupLiveStatus"), document.getElementById("optLiveStatus")].filter(Boolean);
  const updateStatus = message => statuses.forEach(element => { element.textContent = message; });
  const league = state.activeLeague;
  if (!league) { updateStatus("Connect a league before refreshing scores."); return; }
  if (league.provider === "yahoo") { updateStatus("Yahoo import is a snapshot. Re-import an updated roster/matchup file to refresh."); return; }
  const week = state.week;
  const matchupKey = getCurrentMatchupScoreKey(league, week);
  updateStatus("Refreshing matchup scores...");
  try {
    if (league.provider === "sleeper") {
      const scores = await fetchJson(`https://api.sleeper.app/v1/league/${league.leagueId}/matchups/${week}`);
      if (matchupKey !== getCurrentMatchupScoreKey()) return;
      setCurrentMatchupScores(scores, matchupKey);
      renderSuperlatives(state.currentMatchups || []);
    } else if (league.provider === "espn") {
      const data = await fetchEspnLeague(league.leagueId, league.season);
      if (matchupKey !== getCurrentMatchupScoreKey()) return;
      league.espnData = data;
      state.livePlayerPoints = extractEspnCurrentPoints(data, state.week);
      state.currentNflWeek = Number(data.status?.currentScoringPeriod) || state.currentNflWeek;
      setCurrentMatchupScores((data.schedule || []).filter(matchup => getEspnMatchupWeeks(league, matchup).includes(Number(week))), matchupKey);
    }
    await refreshGameDaySchedule(true);
    if (matchupKey !== getCurrentMatchupScoreKey()) return;
    markDataSource("matchups");
    renderInboxScoreboard();
    renderMatchupSim();
    renderOptimizerTab(parseInt(document.getElementById("teamSelect")?.value || "0", 10));
    renderWeeklyLeagueReport();
    renderPickemChallenge();
    if (document.getElementById("tab-intel")?.classList.contains("active")) renderLeagueIntelTab();
    updateStatus(`Scores refreshed at ${new Date().toLocaleTimeString()}.`);
  } catch (error) {
    if (matchupKey !== getCurrentMatchupScoreKey()) return;
    markDataSource("matchups", error);
    renderInboxScoreboard();
    updateStatus(`Could not refresh live scores: ${error.message}`);
  }
}

let simLineupMode = "set";
let simTeamASelection = null;

function rememberSimTeamA() {
  const manager = state.managers[Number(document.getElementById("simTeamA")?.value)];
  simTeamASelection = manager ? { leagueKey: getLeagueRecordsKey(), rosterId: String(manager.rosterId) } : null;
}

// League reloads (e.g. week changes) rebuild the selects; keep the chosen Team A and face its scheduled opponent.
function restoreSimSelection(defaultIndex) {
  const selectA = document.getElementById("simTeamA");
  if (!selectA) return;
  const saved = simTeamASelection?.leagueKey === getLeagueRecordsKey()
    ? state.managers.findIndex(manager => String(manager.rosterId) === simTeamASelection.rosterId) : -1;
  selectA.value = String(saved >= 0 ? saved : defaultIndex);
  pairSimWithScheduledOpponent();
}

function getScheduledOpponentIndex(manager) {
  if (!manager) return -1;
  const game = getNormalizedCurrentMatchups().find(item => [item.homeId, item.awayId].includes(String(manager.rosterId)));
  if (!game) return -1;
  const opponentId = game.homeId === String(manager.rosterId) ? game.awayId : game.homeId;
  return state.managers.findIndex(item => String(item.rosterId) === opponentId);
}

function pairSimWithScheduledOpponent() {
  const selectA = document.getElementById("simTeamA"), selectB = document.getElementById("simTeamB");
  const opponent = getScheduledOpponentIndex(state.managers[Number(selectA?.value)]);
  if (selectB && opponent >= 0) selectB.value = String(opponent);
}

function syncSimWeekSelect() {
  const sim = document.getElementById("simWeek"), main = document.getElementById("weekSelect");
  if (!sim || !main) return;
  if (sim.options.length !== main.options.length || [...main.options].some((option, index) => sim.options[index]?.textContent !== option.textContent)) {
    sim.innerHTML = [...main.options].map(option => `<option value="${option.value}">${draftEscapeHtml(option.textContent)}</option>`).join("");
  }
  sim.value = String(state.week);
}

function getSimLineup(manager, slots) {
  const setIds = new Set((manager.starters || []).map(String));
  if (simLineupMode === "set") {
    // Gameday may already know about a lineup change made since the league loaded.
    const live = getGamedayEntry()?.sides?.find(side => side.teamId === String(manager.rosterId))?.players;
    return slots.map((_, index) => ({ player: state.players[live ? live[index]?.id : manager.starters?.[index]] || null, benched: false }));
  }
  const rosterIds = getPlannerRosterIds(manager);
  const unavailable = rosterIds.filter(id => ["Out", "IR", "PUP", "Suspended", "Doubtful"].includes(state.players[id]?.injuryStatus));
  // Coin flips stay as they are and started games stay locked, the same as My Roster.
  const locks = getLineupLockConstraints(manager);
  const best = window.FFOLineupCalls.settledLineup(manager, rosterIds, { ...locks, excludedPlayerIds: [...new Set([...locks.excludedPlayerIds, ...unavailable])] });
  return slots.map((_, index) => {
    const player = best.filled[index] || null;
    return { player, benched: Boolean(player && !setIds.has(String(player.id))) };
  });
}

function renderSimTeamHead(manager) {
  const [teamName, managerName] = (() => {
    const match = String(manager.teamName || "").match(/^(.*) \(([^)]+)\)$/);
    return match ? [match[1], match[2]] : [manager.teamName || `Team ${manager.rosterId}`, ""];
  })();
  const record = `${manager.wins || 0}-${manager.losses || 0}${manager.ties ? `-${manager.ties}` : ""}`;
  const initials = draftEscapeHtml(teamName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase());
  const avatar = manager.ownerAvatar ? `<img src="${draftEscapeHtml(manager.ownerAvatar)}" alt="" onerror="this.remove()">` : "";
  return `<span class="team-initials" aria-hidden="true">${avatar || initials}</span><div><strong title="${draftEscapeHtml(teamName)}">${draftEscapeHtml(teamName)}</strong><small>${managerName ? `${draftEscapeHtml(managerName)} · ` : ""}${record}</small></div>`;
}

function renderMatchupSim() {
  syncSimWeekSelect();
  const selA = document.getElementById("simTeamA")?.value;
  const selB = document.getElementById("simTeamB")?.value;
  if (selA === undefined || selB === undefined || selA === "" || selB === "") return;
  const tmA = state.managers[parseInt(selA, 10)];
  const tmB = state.managers[parseInt(selB, 10)];
  if (!tmA || !tmB) return;

  let slots = (state.activeLeague?.rosterPositions || []).filter(s => !["BN","IR","TAXI"].includes(s));
  if (!slots.length) slots = ["QB","RB","RB","WR","WR","TE","FLEX","K","DEF"];

  const lineupA = getSimLineup(tmA, slots), lineupB = getSimLineup(tmB, slots);
  const setTotal = manager => slots.reduce((sum, _, index) => sum + getLiveProjection(state.players[manager.starters?.[index]]).total, 0);
  let totA = 0, totB = 0;
  const rowsEl = document.getElementById("simRows");
  rowsEl.innerHTML = "";
  const simCard = (entry, wins, side, sl) => {
    const p = entry.player || { name: "Empty Slot", position: sl, team: "FA", projectedPoints: 0 };
    const opp = p.team && p.team !== "FA" ? CURRENT_NFL_SCHEDULE[p.team]?.[state.week] : null;
    const gameText = CURRENT_BYE_WEEKS[p.team] === state.week ? "Bye" : opp ? `${opp.isHome ? "vs" : "@"} ${opp.opp}` : "";
    const injury = p.injuryStatus && p.injuryStatus !== "Healthy" ? ` · ${draftEscapeHtml(p.injuryStatus)}` : "";
    return `<div class="sim-card${wins ? " is-winner" : ""}${side === "B" ? " is-b" : ""}"><img class="avatar" src="${avatarUrl(p)}" alt="" onerror="this.style.display='none'" /><div class="sim-card-info"><span class="sim-card-name" title="${draftEscapeHtml(p.name)}"><img class="team-logo-sm" src="${teamLogoUrl(p.team)}" alt="" onerror="this.style.display='none'"/>${draftEscapeHtml(p.name)}</span><div class="sim-card-meta">${draftEscapeHtml(p.position)} - ${draftEscapeHtml(p.team)}${gameText ? ` · ${gameText}` : ""}${injury}${entry.benched ? '<span class="sim-tag" title="Not in the current set lineup">Start</span>' : ""}</div></div><span class="sim-card-pts">${getLiveProjection(p).total.toFixed(2)} pts</span></div>`;
  };
  slots.forEach((sl, i) => {
    const ptsA = getLiveProjection(lineupA[i].player).total, ptsB = getLiveProjection(lineupB[i].player).total;
    totA += ptsA; totB += ptsB;
    const row = document.createElement("div");
    row.className = "sim-row";
    row.innerHTML = `${simCard(lineupA[i], ptsA > ptsB, "A", sl)}<div class="sim-slot">${draftEscapeHtml(sl)}<span>+${Math.abs(ptsA - ptsB).toFixed(1)}</span></div>${simCard(lineupB[i], ptsB > ptsA, "B", sl)}`;
    rowsEl.appendChild(row);
  });

  // Set lineups show the same win chance as every other page. Best lineups are a what-if with their own.
  const odds = simLineupMode === "set" ? getMatchupOdds(tmA.rosterId, tmB.rosterId) : null;
  if (Number.isFinite(odds?.pct)) { totA = odds.a.projected; totB = odds.b.projected; }
  const margin = totA - totB;
  const winA = odds?.pct ?? getLiveWinProb(lineupA.map(entry => entry.player), lineupB.map(entry => entry.player));
  const winB = 100 - winA, shownA = Math.round(winA);
  // A starter without a projection would count as zero, so no page gives a number for that matchup.
  const missing = Boolean(odds) && odds.pct === null;
  const winLabel = simLineupMode === "set" ? "Win Prob" : "Win Prob with best lineups";
  const gainText = (manager, total) => {
    if (simLineupMode !== "optimal") return "";
    const gain = total - setTotal(manager);
    return gain > 0.05 ? ` · +${gain.toFixed(1)} vs set lineup` : " · set lineup is best";
  };

  document.getElementById("simTeamHeadA").innerHTML = renderSimTeamHead(tmA);
  document.getElementById("simTeamHeadB").innerHTML = renderSimTeamHead(tmB);
  document.getElementById("simBannerA").textContent = missing ? "No win chance: a starter has no projection" : `${winLabel}: ${shownA}%`;
  document.getElementById("simBannerA").style.color = winA >= winB ? "var(--good)" : "var(--bad)";
  document.getElementById("simScoreA").textContent = `Proj ${totA.toFixed(2)} pts (${margin >= 0 ? "+" : ""}${margin.toFixed(2)})${gainText(tmA, totA)}`;

  document.getElementById("simBannerB").textContent = missing ? "No win chance yet" : `${winLabel}: ${100 - shownA}%`;
  document.getElementById("simBannerB").style.color = winB > winA ? "var(--good)" : "var(--bad)";
  document.getElementById("simScoreB").textContent = `Proj ${totB.toFixed(2)} pts${gainText(tmB, totB)}`;
}

function getLeagueRecordsKey(league = state.activeLeague) {
  return league ? JSON.stringify([league.provider, league.leagueId, league.season]) : "";
}

const leagueRecordsLoads = new Map();
const careerHistoryCache = new Map();
const careerHistoryLoads = new Map();
// Sleeper usernames and pictures by account, including managers who have left.
const managerProfiles = new Map();

function renderCareerHistory() {
  const status = document.getElementById("careerHistoryStatus");
  const container = document.getElementById("careerHistoryResults");
  const answer = document.getElementById("careerHistoryAnswer");
  const key = getLeagueRecordsKey();
  const entry = careerHistoryCache.get(key);
  const loading = careerHistoryLoads.has(key);
  container.setAttribute("aria-busy", String(loading));
  if (!entry) {
    status.textContent = loading ? "Loading linked seasons and completed regular-season games..." :
      !state.activeLeague ? "Connect a league first." :
      state.activeLeague.provider !== "sleeper" ? "Automatic career history currently requires a Sleeper league. ESPN and imported league identity mapping are not yet supported." :
      state.workspaceSnapshot ? "No linked history in this snapshot. Reconnect to load history." : "Open this panel to load linked Sleeper seasons.";
    container.innerHTML = "";
    answer.textContent = "No historical results loaded.";
    return;
  }
  const report = FFORecords.summarizeHistory(entry.seasons);
  const escape = draftEscapeHtml;
  const name = id => report.careers.find(manager => manager.id === id)?.name || "Unknown manager";
  status.textContent = `${loading ? "Loading linked history... " : ""}${entry.snapshot ? "Saved snapshot. " : ""}${report.seasons.length} loaded season(s): ${report.seasons.join(", ") || "none"}. ${report.gamesCount} identity-matched games; ${report.excludedGames} games excluded for ambiguous/missing owners. ${entry.coverage} ${[...entry.errors, ...report.notices].join(" | ")}`;
  if (!report.gamesCount) {
    container.innerHTML = '<p class="draft-empty">No identity-matched completed games. Career totals cannot be established.</p>';
    answer.textContent = "No historical results loaded; see coverage above.";
    return;
  }
  const facts = {
    wins: (() => {
      const max = report.careers[0].wins;
      return `${report.careers.filter(manager => manager.wins === max).map(manager => name(manager.id)).join(", ")}: ${max} wins in loaded regular-season results.`;
    })(),
    highest: `${name(report.highest.managerId)}: ${report.highest.points.toFixed(2)} points in ${report.highest.season}, Week ${report.highest.game.week}.`,
    closest: report.closest ? `${name(report.closest.homeId)} vs ${name(report.closest.awayId)}: ${report.closest.margin.toFixed(2)} point margin in ${report.closest.season}, Week ${report.closest.game.week}.` : "No decided historical games; all loaded games were ties.",
    meetings: (() => {
      const max = report.pairs[0].games;
      return report.pairs.filter(pair => pair.games === max).map(pair => `${name(pair.a)} vs ${name(pair.b)}: ${pair.games} meetings (${pair.winsA}-${pair.winsB}-${pair.ties}, A-B-T)`).join("; ");
    })()
  };
  answer.textContent = `${facts[document.getElementById("careerHistoryQuestion").value]} Source: ${entry.source || "linked Sleeper matchup results"} for ${report.seasons.join(", ")} only. ${entry.errors.length || report.notices.length || !entry.complete ? "Partial coverage; not a complete all-time claim." : "All traversed seasons loaded; provider corrections remain possible."}`;
  const matrix = FFORecords.buildRivalryMatrix(report.pairs, report.careers.map(manager => manager.id));
  const heat = matrix.map(row => `<tr><th scope="row">${escape(name(row.teamId))}</th>${row.cells.map(cell =>
    cell.kind === "self" ? '<td class="rivalry-self" aria-label="Same manager">-</td>' :
    cell.kind === "unplayed" ? '<td class="rivalry-unplayed">No games</td>' :
    `<td class="rivalry-${cell.kind}" aria-label="${escape(`${name(row.teamId)} vs ${name(cell.opponentId)}: ${cell.wins} wins, ${cell.losses} losses, ${cell.ties} ties`)}"><strong>${cell.wins}-${cell.losses}-${cell.ties}</strong><small>${cell.games} games</small></td>`
  ).join("")}</tr>`).join("");
  container.innerHTML = `<div class="table-wrap" role="region" aria-label="Career regular-season records" tabindex="0"><table class="comparison-table"><caption>Career records within loaded games only; ordered by wins, then points for</caption><thead><tr><th scope="col">Manager (latest team name)</th><th scope="col">Seasons</th><th scope="col">W-L-T</th><th scope="col">Games</th><th scope="col">Win equivalent</th><th scope="col">Points for</th><th scope="col">Points against</th></tr></thead><tbody>${report.careers.map(manager =>
    `<tr><th scope="row">${escape(manager.name)}</th><td>${escape(manager.seasons.join(", "))}</td><td>${manager.wins}-${manager.losses}-${manager.ties}</td><td>${manager.games}</td><td>${manager.games ? ((manager.wins + manager.ties * 0.5) / manager.games * 100).toFixed(1) + "%" : "Unrated"}</td><td>${manager.pointsFor.toFixed(2)}</td><td>${manager.pointsAgainst.toFixed(2)}</td></tr>`
  ).join("")}</tbody></table></div>
    <h3>Cross-season rivalry heat map</h3><p class="comparison-note">Row manager's W-L-T against the column manager. The season heat-map legend applies. Missing owners and duplicate primary owners are excluded, not guessed. Roster ownership is a season-end/current snapshot: midseason ownership changes and co-owner contributions are not reconstructed.</p>
    <div class="rivalry-scroll" role="region" aria-label="Cross-season head-to-head heat map" tabindex="0"><table class="rivalry-heatmap"><caption>Loaded regular-season manager rivalries; not playoff results</caption><thead><tr><th scope="col">Manager / Opponent</th>${matrix.map(row => `<th scope="col">${escape(name(row.teamId))}</th>`).join("")}</tr></thead><tbody>${heat}</tbody></table></div>
    <details class="rivalry-details"><summary>Season sources and coverage</summary><ul class="team-grade-priorities">${entry.seasons.map(season => `<li>${escape(season.season)} / League ${escape(season.leagueId)}: ${escape(season.coverage)} ${escape(season.errors.join(" | "))}</li>`).join("")}</ul></details>`;
}

function loadCareerHistory() {
  const league = state.activeLeague;
  const key = getLeagueRecordsKey();
  if (league?.isDemo && !state.workspaceSnapshot) {
    careerHistoryCache.set(key, FFODemo.createDemoHistory());
    renderCareerHistory();
    saveReloadWorkspace();
    return Promise.resolve();
  }
  if (!league || league.provider !== "sleeper" || state.workspaceSnapshot) {
    renderCareerHistory();
    return Promise.resolve();
  }
  if (careerHistoryLoads.has(key)) return careerHistoryLoads.get(key);
  const pending = fetchCareerHistory({ ...league }).finally(() => {
    careerHistoryLoads.delete(key);
    if (getLeagueRecordsKey() === key) {
      renderCareerHistory();
      saveReloadWorkspace();
    }
  });
  careerHistoryLoads.set(key, pending);
  renderCareerHistory();
  return pending;
}

async function fetchCareerHistory(activeLeague) {
  const key = getLeagueRecordsKey(activeLeague);
  const seasons = [], errors = [], seenIds = new Set(), seenYears = new Set();
  let nextId = String(activeLeague.leagueId), previousYear = Infinity, complete = false;
  for (let index = 0; index < 10 && nextId; index++) {
    try {
      if (seenIds.has(nextId)) throw new Error("Linked-league cycle detected; traversal stopped.");
      seenIds.add(nextId);
      const metadata = await fetchJson(`https://api.sleeper.app/v1/league/${encodeURIComponent(nextId)}`);
      if (String(metadata?.league_id) !== nextId || !/^\d{4}$/.test(String(metadata.season)) ||
          Number(metadata.season) >= previousYear || seenYears.has(String(metadata.season)) ||
          (index === 0 && String(metadata.season) !== String(activeLeague.season))) {
        throw new Error("Linked league identity/season is inconsistent; traversal stopped.");
      }
      const year = String(metadata.season);
      previousYear = Number(year);
      seenYears.add(year);
      const [rosters, users] = await Promise.all([
        fetchJson(`https://api.sleeper.app/v1/league/${encodeURIComponent(nextId)}/rosters`),
        fetchJson(`https://api.sleeper.app/v1/league/${encodeURIComponent(nextId)}/users`)
      ]);
      if (!Array.isArray(rosters) || !rosters.length || !Array.isArray(users) ||
          (Number.isInteger(metadata.total_rosters) && rosters.length !== metadata.total_rosters) ||
          rosters.some(roster => !Number.isInteger(roster.roster_id)) ||
          new Set(rosters.map(roster => roster.roster_id)).size !== rosters.length) throw new Error("Historical roster coverage is invalid.");
      users.forEach(user => {
        if (user.display_name && !managerProfiles.has(String(user.user_id))) managerProfiles.set(String(user.user_id), {
          name: String(user.display_name), avatar: /^[\w-]+$/.test(String(user.avatar || "")) ? `https://sleepercdn.com/avatars/thumbs/${user.avatar}` : ""
        });
      });
      const names = new Map(users.map(user => [String(user.user_id), user.metadata?.team_name || user.display_name]));
      const teams = rosters.map(roster => ({
        rosterId: String(roster.roster_id),
        ownerId: typeof roster.owner_id === "string" && roster.owner_id.trim() ? roster.owner_id : null,
        name: String(names.get(String(roster.owner_id)) || `Team ${roster.roster_id}`)
      }));
      const linkedLeague = { provider: "sleeper", leagueId: nextId, season: year,
        playoffWeekStart: metadata.settings?.playoff_week_start };
      if (!Number.isInteger(linkedLeague.playoffWeekStart) || linkedLeague.playoffWeekStart < 1 || linkedLeague.playoffWeekStart > 19) {
        throw new Error("Historical playoff boundary is missing or unsupported; regular-season games cannot be verified.");
      }
      if (nextId === String(activeLeague.leagueId)) {
        const currentLoad = leagueRecordsLoads.get(getLeagueRecordsKey(linkedLeague));
        if (currentLoad) await currentLoad;
        else await fetchLeagueRecords(linkedLeague, new Set(teams.map(team => team.rosterId)));
      } else {
        await fetchLeagueRecords(linkedLeague, new Set(teams.map(team => team.rosterId)));
      }
      const record = leagueRecordsCache.get(getLeagueRecordsKey(linkedLeague));
      if (!record) throw new Error("Historical completed results are unavailable.");
      seasons.push({ season: year, leagueId: nextId, teams, games: record.games, coverage: record.coverage, errors: record.errors });
      if (record.errors.length) errors.push(`${year}: incomplete completed-result coverage.`);
      nextId = metadata.previous_league_id ? String(metadata.previous_league_id) : "";
      if (nextId === "0") nextId = "";
      if (!nextId) complete = true;
    } catch (error) {
      errors.push(`History load stopped: ${error.message}`);
      break;
    }
  }
  if (nextId && seasons.length === 10) errors.push("10-season safety limit reached; older linked seasons were not loaded.");
  const prior = careerHistoryCache.get(key);
  if (!seasons.length && prior) {
    careerHistoryCache.set(key, { ...prior, complete: false, errors: [...prior.errors, ...errors, "Previously loaded history retained."] });
  } else {
    careerHistoryCache.set(key, { seasons, errors, complete,
      coverage: complete ? "Reached the end of the provider's linked-league chain; disconnected seasons may exist." : "Linked history is incomplete." });
  }
}

function loadLeagueRecords() {
  const league = state.activeLeague;
  if (!league || state.workspaceSnapshot || !["sleeper", "espn"].includes(league.provider)) {
    renderLeagueRecords();
    return Promise.resolve();
  }
  const key = getLeagueRecordsKey(league);
  if (leagueRecordsLoads.has(key)) return leagueRecordsLoads.get(key);
  const teamIds = new Set(state.managers.map(manager => String(manager.rosterId)));
  const pending = fetchLeagueRecords(league, teamIds, { playoffs: true }).finally(() => {
    leagueRecordsLoads.delete(key);
    if (getLeagueRecordsKey() === key) renderLeagueRecords();
  });
  leagueRecordsLoads.set(key, pending);
  renderLeagueRecords();
  return pending;
}

async function fetchLeagueRecords(league, teamIds, { playoffs: includePlayoffs = false } = {}) {
  const key = getLeagueRecordsKey(league);
  try {
    if (league.provider === "espn") {
      const data = await fetchEspnLeague(league.leagueId, league.season, ["mSettings", "mTeam", "mMatchup"]);
      if (String(data.seasonId) !== String(league.season) || String(data.id) !== String(league.leagueId)) throw new Error("ESPN returned a different league or season.");
      const normalized = FFORecords.normalizeEspnSchedule(data);
      if (normalized.games.some(game => !teamIds.has(game.homeId) || !teamIds.has(game.awayId))) throw new Error("ESPN returned an unrecognized roster ID.");
      leagueRecordsCache.set(key, {
        games: normalized.games, source: "ESPN completed regular-season matchup scores",
        coverage: `${normalized.games.length} verified weekly games from ${normalized.supplied} supplied schedule entries; ${normalized.excluded} current/future/playoff/bye entries excluded. Schedule completeness is not independently verified; provider score corrections may change records.`,
        errors: normalized.errors
      });
      return;
    }
    const nfl = await fetchJson("https://api.sleeper.app/v1/state/nfl");
    const year = Number(league.season), currentYear = Number(nfl.season);
    if (!/^\d{4}$/.test(String(league.season)) || !/^\d{4}$/.test(String(nfl.season))) throw new Error("NFL season status is unavailable; completed weeks cannot be verified.");
    let completedWeek = 0;
    if (year < currentYear) completedWeek = 18;
    else if (year === currentYear && nfl.season_type === "regular" && Number.isInteger(nfl.week) && nfl.week >= 1 && nfl.week <= 18) completedWeek = nfl.week - 1;
    else if (year === currentYear && nfl.season_type === "post") completedWeek = 18;
    else if (year === currentYear && nfl.season_type !== "pre") throw new Error("NFL week status is unavailable; completed weeks cannot be verified.");
    const regularEnd = Math.min(18, Math.max(0, (Number(league.playoffWeekStart) || 15) - 1));
    const end = Math.min(completedWeek, regularEnd);
    const games = [], errors = [], loadedWeeks = [], lineups = [];
    for (let start = 1; start <= end; start += 6) {
      await Promise.all(Array.from({ length: Math.min(6, end - start + 1) }, async (_, index) => {
        const week = start + index;
        try {
          const rows = await fetchJson(`https://api.sleeper.app/v1/league/${league.leagueId}/matchups/${week}`);
          if (!Array.isArray(rows) || rows.length !== teamIds.size || new Set(rows.map(row => String(row.roster_id))).size !== teamIds.size ||
              rows.some(row => !teamIds.has(String(row.roster_id)))) throw new Error(`Week ${week}: incomplete or unrecognized roster coverage.`);
          const normalized = FFORecords.normalizeSleeperWeek(rows, week);
          if (normalized.some(game => !teamIds.has(game.homeId) || !teamIds.has(game.awayId))) throw new Error(`Week ${week}: unknown roster ID.`);
          games.push(...normalized);
          loadedWeeks.push(week);
          lineups.push({ week, rows });
        } catch (error) {
          errors.push(`Week ${week}: ${error.message}`);
        }
      }));
    }
    // Records stay regular season only. The weekly recap also covers completed playoff weeks.
    const playoffs = [];
    await Promise.all(Array.from({ length: includePlayoffs ? Math.max(0, completedWeek - regularEnd) : 0 }, async (_, index) => {
      const week = regularEnd + 1 + index;
      try {
        const rows = await fetchJson(`https://api.sleeper.app/v1/league/${league.leagueId}/matchups/${week}`);
        playoffs.push(...FFORecords.normalizeSleeperWeek(rows, week).filter(game => teamIds.has(game.homeId) && teamIds.has(game.awayId) && game.homeScore + game.awayScore > 0));
      } catch { /* The recap keeps the weeks that did load. */ }
    }));
    if (includePlayoffs) leaguePlayoffGames.set(key, playoffs);
    sleeperWeekRows.set(key, lineups.sort((a, b) => a.week - b.week));
    leagueRecordsCache.set(key, {
      games: FFORecords.validateGames(games), source: "Sleeper completed regular-season matchup scores",
      coverage: `${loadedWeeks.length} of ${end} eligible weeks loaded${loadedWeeks.length ? ` (weeks ${loadedWeeks.sort((a, b) => a - b).join(", ")})` : ""}. Current/future weeks and fantasy playoffs excluded. Provider score corrections may change records.`, errors
    });
  } catch (error) {
    const prior = leagueRecordsCache.get(key);
    leagueRecordsCache.set(key, { games: prior?.games || [], source: prior?.source || (league.provider === "espn" ? "ESPN" : "Sleeper"),
      coverage: prior ? `Previously loaded results retained. ${prior.coverage}` : "No results loaded.",
      errors: [`Refresh failed: ${error.message}`] });
  }
}

function renderLeagueRecords() {
  renderCareerHistory();
  const container = document.getElementById("leagueRecordsResults");
  const status = document.getElementById("recordsStatus");
  const answer = document.getElementById("recordsAnswer");
  if (!container || !status || !answer) return;
  const league = state.activeLeague;
  const key = getLeagueRecordsKey();
  const record = leagueRecordsCache.get(key);
  const loading = leagueRecordsLoads.has(key);
  container.setAttribute("aria-busy", String(loading));
  const loadingNote = loading ? "Loading current completed regular-season results... " : "";
  if (!league || !record) {
    status.textContent = loadingNote || (!league ? "Connect a league to view records."
      : state.workspaceSnapshot ? "No completed results in this saved snapshot. Reconnect to load current records."
      : ["sleeper", "espn"].includes(league.provider) ? `Completed results load automatically when this section opens.${league.provider === "espn" ? " ESPN access requires a permitted league session; multiweek matchups and tiebreaker overrides are not supported." : ""}`
      : "Yahoo JSON imports can supply completedMatchups; season standings alone cannot establish head-to-head records.");
    container.innerHTML = "";
    answer.textContent = "No completed results loaded. No record can be established.";
    return;
  }
  const report = FFORecords.summarize(record.games);
  const escape = draftEscapeHtml;
  const name = id => state.managers.find(manager => String(manager.rosterId) === id)?.teamName || `Team ${id}`;
  const gameLabel = game => `Week ${game.week}: ${name(game.homeId)} ${game.homeScore.toFixed(2)} - ${name(game.awayId)} ${game.awayScore.toFixed(2)}`;
  status.textContent = `${loadingNote}${state.workspaceSnapshot ? "Saved snapshot; reconnect for current records. " : ""}${league.name} · ${league.season} · ${record.source}. ${report.games.length} games. ${record.coverage}${record.errors.length ? ` INCOMPLETE / UNVERIFIED REFRESH: ${record.errors.join(" | ")} Refresh the page to retry, or reopen this section.` : ""}`;
  if (!report.games.length) {
    container.innerHTML = `<p class="draft-empty">No completed head-to-head results available. Projections and standings are not substituted for game scores.</p>`;
    answer.textContent = "No completed results loaded. No record can be established.";
    return;
  }
  const high = report.highest;
  const insights = FFORecords.scoringInsights(record.games);
  const facts = {
    highest: `${name(high.teamId)} scored ${high.points.toFixed(2)}. ${gameLabel(high.game)}`,
    closest: report.closest ? `${report.closest.margin.toFixed(2)} point margin. ${gameLabel(report.closest.game)}` : "No decided games; all loaded matchups were ties.",
    blowout: `${report.blowout.margin.toFixed(2)} point margin. ${gameLabel(report.blowout.game)}`,
    luck: (() => {
      const sorted = [...insights.teams].sort((a, b) => b.luck - a.luck);
      const max = sorted[0].luck;
      return `${sorted.filter(team => Math.abs(team.luck - max) < 0.000001).map(team => name(team.id)).join(", ")}: ${max >= 0 ? "+" : ""}${max.toFixed(2)} win equivalents versus schedule-neutral expected wins. Loaded games only; not a skill rating.`;
    })(),
    meetings: (() => {
      const max = report.pairs[0].games;
      const tied = report.pairs.filter(pair => pair.games === max);
      return `${max} meetings each: ${tied.map(pair => `${name(pair.a)} vs ${name(pair.b)}`).join("; ")}.`;
    })()
  };
  const cards = [["Highest team score", facts.highest], ["Closest decided game", facts.closest], ["Largest margin", facts.blowout]]
    .map(([label, fact]) => `<article class="comparison-card"><h3>${label}</h3><p class="comparison-note">${escape(fact)}</p></article>`).join("");
  const matrix = FFORecords.buildRivalryMatrix(report.pairs, state.managers.map(manager => String(manager.rosterId)));
  const heatRows = matrix.map(row => `<tr><th scope="row">${escape(name(row.teamId))}</th>${row.cells.map(cell => {
    if (cell.kind === "self") return `<td class="rivalry-self" aria-label="Same team"><span aria-hidden="true">—</span></td>`;
    if (cell.kind === "unplayed") return `<td class="rivalry-unplayed"><span>No games</span></td>`;
    const recordText = `${cell.wins}-${cell.losses}-${cell.ties}`;
    const description = `${name(row.teamId)} vs ${name(cell.opponentId)}: ${cell.wins} wins, ${cell.losses} losses, ${cell.ties} ties in ${cell.games} games. ${(cell.rate * 100).toFixed(0)}% win equivalent; ties count as half a win.`;
    return `<td class="rivalry-${cell.kind}" title="${escape(description)}" aria-label="${escape(description)}"><strong>${recordText}</strong><small>${(cell.rate * 100).toFixed(0)}% · ${cell.games} game${cell.games === 1 ? "" : "s"}</small></td>`;
  }).join("")}</tr>`).join("");
  container.innerHTML = `<div class="comparison-cards">${cards}</div>
    <details class="gm-secondary rivalry-panel"><summary>Head-to-head records</summary>
      <p id="rivalryHeatmapHelp" class="comparison-note">Read across your team's row: wins-losses-ties against each opponent. Past results, not predictions. Scroll for more teams.</p>
      <div class="rivalry-legend" aria-label="Heat map color legend"><span class="rivalry-strong-loss">0–25% · Trailing</span><span class="rivalry-loss">&gt;25–&lt;50%</span><span class="rivalry-even">50% · Even</span><span class="rivalry-win">&gt;50–&lt;75%</span><span class="rivalry-strong-win">75–100% · Leading</span></div>
      <div class="rivalry-scroll" role="region" aria-label="Scrollable head-to-head heat map" aria-describedby="rivalryHeatmapHelp" tabindex="0">
        <table class="rivalry-heatmap"><caption>Season head-to-head matrix · row team's perspective · W-L-T</caption><thead><tr><th scope="col">Your team ↓ / Opponent →</th>${matrix.map(row => `<th scope="col">${escape(name(row.teamId))}</th>`).join("")}</tr></thead><tbody>${heatRows}</tbody></table>
      </div>
    </details>
    <details class="rivalry-details"><summary>Verified scoring, expected wins &amp; weekly awards</summary>
    <p class="comparison-note">Uses loaded completed scores, not season PF or projections. Each week's expected win equivalent = (opponents outscored + half of tied opponents) / other scored teams in that week. Actual win equivalent = wins + half of ties. Luck = actual minus expected. Byes/unloaded teams are excluded; partial weeks make these partial-sample estimates. This table does not replace provider standings or account for median-game formats.</p>
    <div class="table-wrap" role="region" aria-label="Score-based expected wins" tabindex="0"><table class="comparison-table"><caption>Loaded-game scoring insights, ordered by expected wins</caption><thead><tr><th scope="col">Team</th><th scope="col">Weeks</th><th scope="col">W-L-T</th><th scope="col">All-play W-L-T</th><th scope="col">Expected wins</th><th scope="col">Schedule luck</th><th scope="col">Points for</th></tr></thead><tbody>${insights.teams.map(team =>
      `<tr><th scope="row">${escape(name(team.id))}</th><td>${team.weeks}</td><td>${team.wins}-${team.losses}-${team.ties}</td><td>${team.allPlayWins}-${team.allPlayLosses}-${team.allPlayTies}</td><td>${team.expectedWins.toFixed(2)}</td><td>${team.luck >= 0 ? "+" : ""}${team.luck.toFixed(2)}</td><td>${team.pointsFor.toFixed(2)}</td></tr>`
    ).join("")}</tbody></table></div>
    <ul class="team-grade-priorities">${insights.awards.map(award => `<li>Week ${award.week}: top score ${escape(award.highest.map(name).join(", "))} (${award.high.toFixed(2)}); scoring median ${award.median.toFixed(2)} across ${award.teams} scored teams.${award.highScoringLosses.length ? ` Highest-scoring loss: ${escape(award.highScoringLosses.map(score => name(score.id)).join(", "))} (${award.highScoringLosses[0].points.toFixed(2)}).` : ""}${award.lowScoringWins.length ? ` Lowest-scoring win: ${escape(award.lowScoringWins.map(score => name(score.id)).join(", "))} (${award.lowScoringWins[0].points.toFixed(2)}).` : ""}</li>`).join("")}</ul></details>
    <details class="rivalry-details"><summary>Detailed rivalry scores &amp; point margins</summary><p class="comparison-note">A-B-T = Team A wins, Team B wins, ties. Positive average margins favor Team A.</p>
    <div class="table-wrap"><table class="comparison-table"><caption>Season head-to-head rivalry details</caption><thead><tr><th scope="col">Team A</th><th scope="col">Team B</th><th scope="col">Meetings</th><th scope="col">A-B-T</th><th scope="col">A total pts</th><th scope="col">B total pts</th><th scope="col">Avg margin (A-B)</th></tr></thead><tbody>${report.pairs.map(pair => `<tr><th scope="row">${escape(name(pair.a))}</th><td>${escape(name(pair.b))}</td><td>${pair.games}</td><td>${pair.winsA}-${pair.winsB}-${pair.ties}</td><td>${pair.pointsA.toFixed(2)}</td><td>${pair.pointsB.toFixed(2)}</td><td>${((pair.pointsA - pair.pointsB) / pair.games).toFixed(2)}</td></tr>`).join("")}</tbody></table></div></details>`;
  answer.textContent = `${facts[document.getElementById("recordsQuestion").value] || facts.highest} Source: ${record.source}; ${league.season}, loaded results only.${record.errors.length ? " Coverage is incomplete; see load errors above." : ""}`;
}

function getRelativeTeamGrade(points, leagueAverage) {
  if (!Number.isFinite(points) || !Number.isFinite(leagueAverage) || leagueAverage <= 0) return { letter: "Unrated", index: null };
  const index = points / leagueAverage * 100;
  return { letter: index >= 110 ? "A" : index >= 100 ? "B" : index >= 90 ? "C" : index >= 80 ? "D" : "F", index };
}

let rosterPlannerContext = "";

function getPlannerPlayerIdentity(player) {
  return `${normalizeDraftPlayerName(player.name)}:${player.position}`;
}

function getPlannerRosterIds(manager) {
  const inactive = new Set([...(manager.reserve || []), ...(manager.taxi || [])].map(String));
  const seen = new Set();
  return [...new Set((manager.players || []).map(String))].filter(id => {
    const player = state.players[id];
    if (inactive.has(id) || player?.isPick) return false;
    if (!player) return true;
    const identity = getPlannerPlayerIdentity(player);
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

function getPlannerAvailablePlayers() {
  const owned = state.managers.flatMap(team => (team.players || []).map(String));
  const ownedIds = new Set(owned);
  const ownedNames = new Set(owned.map(id => state.players[id]).filter(Boolean).map(getPlannerPlayerIdentity));
  const seen = new Set();
  return Object.values(state.players).filter(player => {
    const identity = getPlannerPlayerIdentity(player);
    if (player.isPick || !player.isCurrentNfl || Boolean(player.isDemo) !== Boolean(state.activeLeague?.isDemo) ||
        (player.importedLeagueKey && player.importedLeagueKey !== getNewsletterLeagueKey()) ||
        ownedIds.has(String(player.id)) || ownedNames.has(identity) || seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

function getPlannerAvailability(player, week, holdInjuries) {
  const heldOut = holdInjuries && (["IR", "PUP", "Suspended"].includes(player.injuryStatus) ||
    (Number(week) === Number(state.week) && ["Out", "Doubtful"].includes(player.injuryStatus)));
  let label = "Schedule unknown";
  let kind = "unknown";
  const source = plannerScheduleSources.get(String(state.activeLeague?.season));
  if (player.importedPlanningBye !== null && player.importedPlanningBye !== undefined) {
    kind = player.importedPlanningBye === week ? "bye" : "game";
    label = kind === "bye" ? "Bye (snapshot)" : "Not on snapshot bye";
  } else if (!player.isDemo && source && Date.now() - source.timestamp < 43200000) {
    const team = normalizeTeamCode(player.team);
    const schedule = source.schedule[team] || {};
    const game = schedule[week];
    if (game && NFL_TEAM_NAMES[game.opp] && source.schedule[game.opp]?.[week]?.opp === team) {
      kind = "game";
      label = `${game.isHome ? "vs" : "at"} ${game.opp}`;
    } else {
      const weeks = Array.from({ length: 18 }, (_, i) => i + 1);
      const missing = weeks.filter(w => !schedule[w]);
      const reciprocal = weeks.filter(w => schedule[w]).every(w =>
        NFL_TEAM_NAMES[schedule[w].opp] && source.schedule[schedule[w].opp]?.[w]?.opp === team);
      if (missing.length === 1 && reciprocal) {
        kind = "bye";
        label = "Bye (season schedule)";
      }
    }
  }
  return { kind, heldOut, label: `${label}${heldOut ? " / assumed out" : ""}` };
}

function buildRosterPlan(manager, { weeks = 4, addId = "", dropId = "", holdInjuries = true } = {}) {
  const league = state.activeLeague;
  if (!league || !manager) return { reason: "Connect a league and select a roster." };
  const slots = (league.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot));
  if (!slots.length) return { reason: "Starter-slot settings are missing. Import league settings before planning." };
  if (!parseNflWeek(state.week) || ![2, 4, 6].includes(weeks)) return { reason: "Choose a valid header week and a 2, 4, or 6 week window." };
  const ids = getPlannerRosterIds(manager);
  const inPool = player => player && !player.isPick && Boolean(player.isDemo) === Boolean(league.isDemo);
  if (ids.some(id => !inPool(state.players[id]))) return { reason: "The active roster contains missing players or players from a different data pool. Refresh or re-import." };
  if (dropId && !ids.includes(dropId)) return { reason: "The drop must be a player on the selected active roster." };
  if (dropId && !addId) return { reason: "Choose an addition before selecting a one-for-one drop." };
  if (addId && !getPlannerAvailablePlayers().some(player => String(player.id) === addId)) {
    return { reason: "The addition must be an unowned, active NFL player from this league's data pool; duplicate name/position aliases are excluded conservatively." };
  }
  const proposedIds = ids.filter(id => id !== dropId).concat(addId ? [addId] : []);
  const window = Array.from({ length: Math.min(weeks, 19 - Number(state.week)) }, (_, i) => Number(state.week) + i);
  const coverage = (rosterIds, week) => {
    const candidates = rosterIds.map(id => ({ m: state.players[id], score: 1 }))
      .filter(({ m }) => {
        const status = getPlannerAvailability(m, week, holdInjuries);
        return status.kind !== "bye" && !status.heldOut;
      });
    const assign = pool => assignLineupPlayersToSlots(slots, pool).map(item => item?.m || null);
    const possible = assign(candidates);
    const confirmed = assign(candidates.filter(({ m }) => getPlannerAvailability(m, week, holdInjuries).kind === "game"));
    return { possible, confirmed, filled: possible.filter(Boolean).length, known: confirmed.filter(Boolean).length,
      gaps: slots.filter((slot, index) => !possible[index]) };
  };
  return { manager, slots, ids, proposedIds, window, addId, dropId, holdInjuries,
    rows: window.map(week => ({ week, baseline: coverage(ids, week), proposed: coverage(proposedIds, week) })) };
}

function renderRosterPlanner(refreshChoices = true) {
  if (document.getElementById("tab-planner")?.classList.contains("active")) loadLeagueSchedule();
  const container = document.getElementById("plannerResults");
  if (!container) return;
  const manager = state.managers[parseInt(document.getElementById("teamSelect")?.value || "0", 10)];
  const context = JSON.stringify([state.activeLeague?.provider, state.activeLeague?.leagueId, state.activeLeague?.season, manager?.rosterId]);
  const add = document.getElementById("plannerAdd");
  const drop = document.getElementById("plannerDrop");
  const search = document.getElementById("plannerSearch");
  if (context !== rosterPlannerContext) {
    add.value = ""; drop.value = ""; search.value = "";
    rosterPlannerContext = context;
    refreshChoices = true;
  }
  const escape = draftEscapeHtml;
  if (refreshChoices) {
    const selectedAdd = add.value;
    const selectedDrop = drop.value;
    const query = search.value.trim().toLowerCase();
    const pool = getPlannerAvailablePlayers();
    const matching = pool.filter(player => `${player.name} ${player.position}`.toLowerCase().includes(query))
      .sort((a, b) => a.name.localeCompare(b.name)).slice(0, 100);
    const pinned = pool.find(player => String(player.id) === selectedAdd);
    if (pinned && !matching.includes(pinned)) matching.unshift(pinned);
    const option = player => `<option value="${escape(String(player.id))}">${escape(player.name)} (${escape(player.position)})</option>`;
    add.innerHTML = `<option value="">No addition (first 100 matches; search to narrow)</option>${matching.map(option).join("")}`;
    const ids = manager ? getPlannerRosterIds(manager) : [];
    drop.innerHTML = `<option value="">No drop (requires a free roster spot)</option>${ids.map(id => state.players[id]).filter(Boolean).map(option).join("")}`;
    if (matching.some(player => String(player.id) === selectedAdd)) add.value = selectedAdd;
    if (ids.includes(selectedDrop)) drop.value = selectedDrop;
  }
  const report = buildRosterPlan(manager, { weeks: Number(document.getElementById("plannerWeeks").value),
    addId: add.value, dropId: drop.value, holdInjuries: true });
  if (report.reason) {
    container.innerHTML = `<p class="draft-empty">${escape(report.reason)}</p>`;
    return;
  }
  const { rows, slots, proposedIds, window: weeks } = report;
  const formatCoverage = result => `${result.known === result.filled ? result.filled : `${result.known}-${result.filled}`} / ${slots.length}`;
  const totalGaps = rows.reduce((sum, row) => sum + slots.length - row.proposed.filled, 0);
  const provisional = rows.some(row => row.proposed.known !== row.proposed.filled);
  const summary = rows.map(row => `<article class="coverage-week-card${row.proposed.gaps.length ? " has-gaps" : ""}"><h3>Week ${row.week}</h3><strong>${formatCoverage(row.proposed)} starter slots covered</strong>${report.addId ? `<p>Current ${formatCoverage(row.baseline)} · scenario ${formatCoverage(row.proposed)}</p>` : ""}<p>${escape(row.proposed.gaps.length ? `Needs ${row.proposed.gaps.join(", ")}` : "All starter slots covered")}</p>${row.proposed.known !== row.proposed.filled ? "<small>Some schedules need verification</small>" : ""}</article>`).join("");
  const matrix = proposedIds.map(id => {
    const player = state.players[id];
    return `<tr><th scope="row"><div class="schedule-team">${renderComparisonPortrait(player)}<span>${escape(player.name)}${id === report.addId ? " (added)" : ""}<small>${escape(player.position)} / ${escape(player.injuryStatus || "Health unknown")}</small></span></div></th>${weeks.map(week => {
      const status = getPlannerAvailability(player, week, report.holdInjuries);
      return `<td class="planner-${status.heldOut ? "out" : status.kind}">${escape(status.label)}</td>`;
    }).join("")}</tr>`;
  }).join("");
  const priorities = rows.filter(row => row.proposed.gaps.length).map(row =>
    `Week ${row.week}: cover ${row.proposed.gaps.join(", ")} before kickoff.`);
  if (provisional) priorities.push("Some slots depend on players with unknown schedules. Verify their game/bye before relying on that coverage.");
  if (!priorities.length) priorities.push("The roster can structurally fill every starter slot under these assumptions. Recheck injuries and provider eligibility before acting.");
  container.innerHTML = `<section class="gm-briefing"><div class="draft-eyebrow">${escape(manager.teamName)} / WEEKS ${weeks[0]}-${weeks.at(-1)}${state.activeLeague.isDemo ? " / FICTIONAL DEMO" : ""}</div><h3>${totalGaps} uncovered starter-slot weeks</h3><p>${provisional ? "Provisional coverage: unknown schedules can change these results." : "Bye-aware starter coverage."} ${report.addId ? `Scenario: add ${escape(state.players[report.addId].name)}${report.dropId ? `, drop ${escape(state.players[report.dropId].name)}` : " using a free roster spot"}.` : "Current roster; choose an addition to compare a move."}</p></section>
    <div class="coverage-week-cards" aria-label="Weekly coverage comparison">${summary}</div>
    <section class="comparison-card"><h3>Plan of action</h3><ul class="team-grade-priorities">${priorities.map(text => `<li>${escape(text)}</li>`).join("")}</ul></section>
    <details class="gm-secondary"><summary>Player-by-player availability</summary><div class="table-wrap" role="region" aria-label="Roster availability by week" tabindex="0"><table class="comparison-table planner-matrix"><caption>Current injury labels are not recovery forecasts</caption><thead><tr><th scope="col">Player / current status</th>${weeks.map(week => `<th scope="col">Week ${week}</th>`).join("")}</tr></thead><tbody>${matrix}</tbody></table></div></details>`;
  setPageNote("plannerNotes", `<p class="comparison-note"><strong>Bye-week coverage.</strong> Each player can fill only one eligible starter slot per week, including FLEX and superflex. IR, taxi, and picks are excluded. Assignments maximize slot coverage, not player quality or points; equivalent assignments can name different gaps. Known coverage uses scheduled games or explicit imported bye snapshots. Possible coverage also allows unknown schedules. A missing game alone is never called a bye: schedule-derived byes require 17 reciprocal games across Weeks 1-18 and a successful schedule source. A partial/failed source remains unknown. Imported planningByeWeek values are user-supplied, not independently verified.</p><p class="comparison-note">IR, PUP and Suspended players remain excluded without a verified return date. Out and Doubtful apply only to the currently selected week, not automatically to every future week. Questionable players remain eligible with their status shown. No return dates, future points, kickoff locks, roster limits, waiver eligibility, FAAB cost, or transactions are modeled. This is hypothetical planning, not a legal lineup recommendation. Scenarios are not saved and reset when switching rosters/leagues. The window ends at Week 18. ${state.activeLeague.isDemo ? "Demo byes and players are fictional." : escape(state.dataErrors.schedule || "Schedule freshness is shown in the header; provider schedules can change.")}</p>`);
}

const teamGradeSeasonCache = new Map();
const teamGradeSeasonLoads = new Map();
const TEAM_GRADE_WEIGHTS = { ros: 0.6, season: 0.4, sosSwing: 0.08 };

function getTeamGradeSeasonWindow() {
  const league = state.activeLeague;
  if (!league || league.isDemo || state.workspaceSnapshot || league.provider === "yahoo") return { reason: "Season view needs a live league connection; grades use this week's projection." };
  const current = state.currentNflSelection;
  if (!current || String(current.season) !== String(league.season)) return { reason: "Season view is available for the current NFL season only; grades use this week's projection." };
  const end = Math.min(18, Math.max(...getPlayoffWeeksForActiveLeague()));
  const start = Number(current.week);
  if (!Number.isFinite(start) || start > end) return { reason: "No fantasy weeks remain; grades use this week's projection." };
  return { season: String(league.season), weeks: Array.from({ length: end - start + 1 }, (_, index) => start + index) };
}

async function fetchSleeperWeekProjections(season, week) {
  const key = `${season}:${week}`;
  const cached = scheduleProjectionCache.get(key);
  if (cached && Date.now() - cached.checkedAt <= 10 * 60000) return cached.values;
  const data = await fetchJson(`https://api.sleeper.app/v1/projections/nfl/regular/${encodeURIComponent(season)}/${week}`);
  if (!data || typeof data !== "object" || !Object.keys(data).length) throw new Error(`No projection coverage for Week ${week}.`);
  const values = Array.isArray(data) ? Object.fromEntries(data.filter(row => row.player_id).map(row => [row.player_id, row.stats || row])) : data;
  scheduleProjectionCache.set(key, { values, checkedAt: Date.now() });
  return values;
}

function ensureTeamGradeSeasonData(seasonWindow) {
  const key = `${seasonWindow.season}:${seasonWindow.weeks.join(",")}`;
  if (teamGradeSeasonCache.has(key)) return teamGradeSeasonCache.get(key);
  if (!teamGradeSeasonLoads.has(key)) {
    teamGradeSeasonLoads.set(key, Promise.all(seasonWindow.weeks.map(week => fetchSleeperWeekProjections(seasonWindow.season, week)))
      .then(values => { teamGradeSeasonCache.set(key, { weeks: seasonWindow.weeks, projections: values, checkedAt: Date.now() }); })
      .catch(error => { teamGradeSeasonCache.set(key, { error: error.message }); })
      .finally(() => {
        teamGradeSeasonLoads.delete(key);
        if (document.getElementById("tab-grades")?.classList.contains("active")) renderTeamGrades();
        renderPlayerCards();
      }));
  }
  return null;
}

function getPositionStarterDemand(position) {
  const slots = (state.activeLeague?.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot));
  const positions = ["QB", "RB", "WR", "TE", "K", "DEF"];
  return slots.reduce((sum, slot) => {
    if (!isPosEligible(position, slot)) return sum;
    const eligible = positions.filter(pos => isPosEligible(pos, slot));
    if (eligible.length === 1) return sum + 1;
    if (eligible.includes("QB")) return sum + (position === "QB" ? 0.75 : 0.25 / (eligible.length - 1));
    return sum + 1 / eligible.length;
  }, 0);
}

function getSeasonGradeLetter(rank, demandLine) {
  const line = Math.max(1, demandLine);
  if (!Number.isFinite(rank)) return "F";
  if (rank <= Math.ceil(line * 0.25)) return "A";
  if (rank <= Math.ceil(line * 0.6)) return "B";
  if (rank <= Math.ceil(line)) return "C";
  if (rank <= Math.ceil(line * 1.5)) return "D";
  return "F";
}

function buildSeasonPlayerGrades(seasonData) {
  const rules = state.activeLeague?.scoringSettings || {};
  const teamCount = Math.max(2, state.managers.length);
  const statsMatchSeason = String(state.season) === String(state.activeLeague?.season);
  const profiles = {};
  Object.values(state.players).forEach(player => {
    if (!player || player.isPick || player.isDemo || !["QB", "RB", "WR", "TE", "K", "DEF"].includes(player.position)) return;
    let team = String(player.team || "").toUpperCase();
    if (team === "JAC") team = "JAX"; if (team === "LA") team = "LAR";
    const gameWeeks = seasonData.weeks.filter(week => team && team !== "FA" && CURRENT_BYE_WEEKS[team] !== week);
    const weeklyScores = gameWeeks.map(week => scoreLeagueStatLine(seasonData.projections[seasonData.weeks.indexOf(week)][player.id], rules, player.position));
    if (weeklyScores.some(points => points === null)) return;
    const rosTotal = weeklyScores.reduce((sum, points) => sum + points, 0);
    const rosPpg = gameWeeks.length ? rosTotal / gameWeeks.length : 0;
    const stats = statsMatchSeason ? state.rawStats[player.id] : null;
    const games = Number(stats?.gp || stats?.gms_active || 0);
    const seasonPoints = games > 0 ? scoreLeagueStatLine(stats, rules, player.position) : null;
    const seasonPpg = seasonPoints !== null ? seasonPoints / games : null;
    const sos = ["QB", "RB", "WR", "TE", "DEF"].includes(player.position) && gameWeeks.length
      ? computeSosWindowMetrics(team, gameWeeks, player.position) : null;
    const sosFactor = sos ? 1 + Math.max(-1, Math.min(1, (sos.avgRank - 16.5) / 15.5)) * TEAM_GRADE_WEIGHTS.sosSwing : 1;
    const base = rosTotal <= 0 ? 0 : seasonPpg === null ? rosPpg : rosPpg * TEAM_GRADE_WEIGHTS.ros + seasonPpg * TEAM_GRADE_WEIGHTS.season;
    profiles[player.id] = { player, rosTotal, rosPpg, rosGames: gameWeeks.length, seasonPoints, seasonPpg, games, sos, sosFactor, score: base * sosFactor };
  });
  const byPosition = {};
  Object.values(profiles).forEach(profile => (byPosition[profile.player.position] ||= []).push(profile));
  Object.entries(byPosition).forEach(([position, list]) => {
    list.sort((a, b) => b.score - a.score);
    const demandLine = getPositionStarterDemand(position) * teamCount || teamCount;
    list.forEach((profile, index) => {
      profile.rank = profile.score > 0 ? index + 1 : null;
      profile.demandLine = demandLine;
      profile.letter = profile.score > 0 ? getSeasonGradeLetter(profile.rank, demandLine) : "F";
    });
  });
  return profiles;
}

function getSeasonSosLetter(avgRank) {
  return avgRank >= 24.5 ? "A+" : avgRank >= 20.5 ? "A" : avgRank >= 16.5 ? "B+" : avgRank >= 13 ? "C" : avgRank >= 9.5 ? "D" : "F";
}

function buildTeamGradeReport(managerIndex) {
  if (!state.activeLeague || state.managers.length < 2) return { reason: "Connect or import a league with at least two rosters." };
  const scoringIssue = getScoringDecisionIssue();
  if (scoringIssue) return { reason: scoringIssue };
  const manager = state.managers[managerIndex];
  if (!manager) return { reason: "Select a roster in the header to view its grade." };
  const slots = (state.activeLeague.rosterPositions || []).filter(slot => !["BN", "IR", "TAXI"].includes(slot));
  if (!slots.length) return { reason: "Starter-slot settings are missing. Import league settings before grading." };
  const rosters = state.managers.map(roster => {
    const inactive = new Set([...(roster.reserve || []), ...(roster.taxi || [])].map(String));
    const ids = [...new Set((roster.players || []).map(String))].filter(id => !inactive.has(id) && !state.players[id]?.isPick);
    return { roster, ids };
  });
  const missing = rosters.reduce((count, { ids }) => count + ids.filter(id => {
    const player = state.players[id];
    return !player || Boolean(player.isDemo) !== Boolean(state.activeLeague.isDemo) ||
      typeof player.projectedPoints !== "number" || !Number.isFinite(player.projectedPoints);
  }).length, 0);
  if (missing) return { reason: `${missing} roster player projection${missing === 1 ? " is" : "s are"} missing, invalid, or from a different data pool. Refresh or re-import before grading the league.` };
  const lineups = rosters.map(({ ids }) => calcOptimalLineup(ids, false));
  const average = lineups.reduce((sum, lineup) => sum + lineup.total, 0) / lineups.length;
  if (average <= 0) return { reason: "League projections total zero. No meaningful relative grade can be calculated; refresh or re-import projections." };
  const lineup = lineups[managerIndex];
  const grade = getRelativeTeamGrade(lineup.total, average);
  const breakdown = [...new Set(slots)].map(slot => {
    const slotIndices = slots.flatMap((item, index) => item === slot ? [index] : []);
    const sumSlots = item => slotIndices.reduce((sum, index) => sum + (item.filled[index]?.projectedPoints || 0), 0);
    const points = sumSlots(lineup);
    const mean = lineups.reduce((sum, item) => sum + sumSlots(item), 0) / lineups.length;
    return { slot, count: slotIndices.length, points, average: mean, gap: points - mean,
      players: slotIndices.map(index => lineup.filled[index] || null), ...getRelativeTeamGrade(points, mean) };
  });
  const selectedIds = rosters[managerIndex].ids;
  const riskPlayers = selectedIds.map(id => state.players[id]).filter(player =>
    ["Out", "IR", "PUP", "Suspended", "Doubtful", "Questionable"].includes(player.injuryStatus) || player.byeWeek === state.week);
  const priorities = [];
  const unfilled = lineup.filled.filter(player => !player).length;
  if (unfilled) priorities.push(`${unfilled} starter slot${unfilled === 1 ? "" : "s"} cannot be filled from the active roster. Review positional eligibility and available players.`);
  breakdown.filter(item => item.gap < -0.05).sort((a, b) => a.gap - b.gap).slice(0, 3).forEach(item => {
    priorities.push(`${item.slot}: ${Math.abs(item.gap).toFixed(1)} projected points below the league's average contribution for this starter group. Compare eligible upgrades in Player Compare or Waiver Wire.`);
  });
  if (riskPlayers.length) priorities.push(`${riskPlayers.length} active-roster player${riskPlayers.length === 1 ? "" : "s"} flagged for injury status or this week's bye. Check availability before setting a lineup.`);
  if (!priorities.length) priorities.push("No below-average starter groups or availability flags detected. Review bench coverage and provider updates before kickoff.");
  return { manager, lineup, average, grade, breakdown, priorities, riskPlayers,
    rank: 1 + lineups.filter(item => item.total > lineup.total + 0.000001).length,
    teamCount: rosters.length, unfilled };
}

function renderTeamGrades() {
  const container = document.getElementById("teamGradeResults");
  if (!container) return;
  const report = buildTeamGradeReport(parseInt(document.getElementById("teamSelect")?.value || "0", 10));
  const escape = draftEscapeHtml;
  if (report.reason) {
    container.innerHTML = `<p class="draft-empty">${escape(report.reason)}</p>`;
    return;
  }
  const { manager, grade, lineup, average, breakdown, priorities } = report;
  const rows = breakdown.map(item => `<tr><th scope="row">${escape(item.slot)} × ${item.count}</th><td>${escape(item.players.map(player => player?.name || "Open slot").join(", "))}</td><td>${item.points.toFixed(1)}</td><td>${item.average.toFixed(1)}</td><td>${item.gap > 0 ? "+" : ""}${item.gap.toFixed(1)}</td><td>${item.letter}</td></tr>`).join("");
  const activePlayers = roster => getPlannerRosterIds(roster).map(id => state.players[id]).filter(player => player && !player.isPick);
  const roster = activePlayers(manager);
  const leaguePlayers = state.managers.flatMap(activePlayers);
  const positions = [...new Set(roster.map(player => player.position))];
  const seasonWindow = getTeamGradeSeasonWindow();
  const seasonData = seasonWindow.reason ? null : ensureTeamGradeSeasonData(seasonWindow);
  const seasonLoading = !seasonWindow.reason && !seasonData;
  const profileKey = `${getLeagueRecordsKey()}:${JSON.stringify(state.activeLeague.scoringSettings || {})}:${state.managers.length}`;
  if (seasonData && !seasonData.error && seasonData.profileKey !== profileKey) {
    seasonData.profiles = buildSeasonPlayerGrades(seasonData);
    seasonData.profileKey = profileKey;
  }
  const profiles = seasonData && !seasonData.error ? seasonData.profiles : null;
  const basis = profiles
    ? `Player grades: Weeks ${seasonData.weeks[0]}–${seasonData.weeks.at(-1)} projections (60%), this season's scoring (40%) and remaining schedule. Byes don't count against players.`
    : seasonLoading ? "Loading rest-of-season projections… player grades will appear shortly."
    : seasonData?.error ? `Season view unavailable: ${seasonData.error} Player grades use this week's projection.`
    : seasonWindow.reason;
  const sosClass = letter => letter.startsWith("A") ? "sos-mini-elite" : ["D", "F"].includes(letter) ? "sos-mini-tough" : "sos-mini-avg";
  const groups = positions.map(position => {
    if (profiles) {
      const players = roster.slice().sort((a, b) => (profiles[b.id]?.score || 0) - (profiles[a.id]?.score || 0)).filter(player => player.position === position);
      const depth = Math.max(1, Math.ceil(getPositionStarterDemand(position)));
      const unitScore = list => list.filter(player => player.position === position).map(player => profiles[player.id]?.score || 0).sort((a, b) => b - a).slice(0, depth).reduce((sum, value) => sum + value, 0);
      const points = unitScore(roster);
      const unitAverage = state.managers.reduce((sum, team) => sum + unitScore(activePlayers(team)), 0) / state.managers.length;
      const unitGrade = getRelativeTeamGrade(points, unitAverage);
      return `<section class="team-grade-unit"><div class="draft-panel-heading"><h3>${escape(position)} unit</h3><span class="badge badge-blue">${escape(unitGrade.letter)}</span></div><p class="comparison-note">Top ${depth}: ${points.toFixed(1)} weighted pts/game · league ${unitAverage.toFixed(1)}</p><div class="team-grade-players">${players.map(player => {
        const profile = profiles[player.id];
        if (!profile) return `<article class="team-grade-player">${renderPlayerProfile(player, "Rest-of-season scoring inputs incomplete")}<span class="grade-pill">—</span></article>`;
        const seasonText = profile.seasonPpg === null ? "No games yet" : `${profile.seasonPpg.toFixed(1)} season (${profile.games} gp)`;
        const sosLetter = profile.sos ? getSeasonSosLetter(profile.sos.avgRank) : "";
        const rankText = profile.rank ? `${position}${profile.rank}` : "Unranked";
        return `<article class="team-grade-player">${renderPlayerProfile(player, `${rankText} · ${profile.rosPpg.toFixed(1)} ROS proj · ${seasonText}`)}<span class="team-grade-tags">${sosLetter ? `<span class="sos-mini-pill ${sosClass(sosLetter)}" title="Remaining schedule vs ${escape(position)}">SOS ${escape(sosLetter)}</span>` : ""}<span class="grade-pill" title="${escape(`${rankText} by weighted value; about ${Math.round(profile.demandLine)} ${position}s start in this league`)}">${escape(profile.letter)}</span></span></article>`;
      }).join("")}</div></section>`;
    }
    const players = roster.filter(player => player.position === position).sort((a, b) => b.projectedPoints - a.projectedPoints);
    const peers = leaguePlayers.filter(player => player.position === position);
    const playerAverage = peers.reduce((sum, player) => sum + player.projectedPoints, 0) / peers.length;
    const positionAverage = peers.reduce((sum, player) => sum + player.projectedPoints, 0) / state.managers.length;
    const points = players.reduce((sum, player) => sum + player.projectedPoints, 0);
    const positionGrade = getRelativeTeamGrade(points, positionAverage);
    return `<section class="team-grade-unit"><div class="draft-panel-heading"><h3>${escape(position)} unit</h3><span class="badge badge-blue">${escape(seasonLoading ? "…" : positionGrade.letter)}</span></div><p class="comparison-note">${points.toFixed(1)} roster pts · ${positionAverage.toFixed(1)} league unit average</p><div class="team-grade-players">${players.map(player => {
      const individual = getRelativeTeamGrade(player.projectedPoints, playerAverage);
      const assigned = lineup.filled.some(starter => starter?.id === player.id);
      return `<article class="team-grade-player">${renderPlayerProfile(player, `${player.projectedPoints.toFixed(1)} projected · ${assigned ? "Optimized starter" : "Depth"}`)}<span class="grade-pill" title="Relative to league-rostered players at this position">${escape(seasonLoading ? "…" : individual.letter)}</span></article>`;
    }).join("")}</div></section>`;
  }).join("");
  container.innerHTML = `<section class="gm-briefing"><div class="draft-eyebrow">WEEK ${state.week} LINEUP${state.activeLeague.isDemo ? " · FICTIONAL DEMO" : ""}</div><h3>${escape(manager.teamName)}</h3><div class="team-grade-letter">Grade ${grade.letter}</div><p>Strength index: <strong>${grade.index.toFixed(1)}</strong> (league average = 100) · Projected rank: #${report.rank} of ${report.teamCount} (ties share a rank)</p><p>Optimized lineup: <strong>${lineup.total.toFixed(1)} pts</strong> · League average: ${average.toFixed(1)} pts</p>${getProjectionWarning() ? `<p class="comparison-note">${escape(getProjectionWarning())}</p>` : ""}</section>
    <p class="comparison-note team-grade-basis">${escape(basis)}</p>
    <div class="team-grade-units">${groups}</div>
    <details class="tool-disclosure"><summary>Why this grade?</summary><p class="comparison-note">Index = optimized weekly points ÷ league average × 100. A: 110 or higher; B: 100–under 110; C: 90–under 100; D: 80–under 90; F: under 80. Grades use unrounded values. The headline grade is this week's lineup strength, not a season result, dynasty valuation, championship probability, or draft grade.</p><p class="comparison-note">Season player grades: weighted pts/game = 60% rest-of-season projected points per scheduled game (league scoring, byes excluded) + 40% this season's points per game played, then adjusted up to ±8% for remaining schedule (positional defense ranks). Players are ranked against every NFL player at their position. The letter compares that rank to how many of that position start across this league (QB in superflex counts most): A top quarter, B top 60%, C startable, D just below, F deeper or no projected games. Unit grades compare your top starters' weighted value with the league average. Without live current-season data, player grades fall back to this week's projection vs league-rostered peers.</p><p class="comparison-note">Uses active rosters and configured starter slots. IR and taxi players are excluded. Kickoff locks are intentionally ignored to compare roster strength, not recommend legal lineup changes. Zero projections remain zero; they can mean missing provider coverage. FLEX contributions depend on optimizer allocation.</p>
    <div class="table-wrap"><table class="comparison-table"><caption>Optimized starter-group contributions</caption><thead><tr><th scope="col">Starter group</th><th scope="col">Assigned players</th><th scope="col">Your pts</th><th scope="col">League avg</th><th scope="col">Gap</th><th scope="col">Grade</th></tr></thead><tbody>${rows}</tbody></table></div></details>
    <section class="comparison-card"><h3>Improvement priorities</h3><ul class="team-grade-priorities">${priorities.map(item => `<li>${escape(item)}</li>`).join("")}</ul><p class="comparison-note">A low grade does not imply a trade is necessary. Validate projections and availability first; use Player Compare for roster-specific scenarios.</p></section>`;
}

// Tools show the source note only when the projections are not live or not verified.
function getProjectionWarning() {
  const live = !state.workspaceSnapshot && !state.activeLeague?.isDemo && state.activeLeague?.provider !== "yahoo" &&
    !state.dataErrors.projections && state.dataFreshness.projections;
  return live ? "" : getProjectionSourceNote();
}

function getProjectionSourceNote() {
  if (state.workspaceSnapshot) return `Saved workspace snapshot from ${new Date(state.workspaceSnapshot).toLocaleString()}; projections and availability are not live. Reconnect or re-import to update.`;
  if (state.activeLeague?.isDemo) return "Fictional demo projections, fixed Week 6 snapshot; not actionable player advice.";
  if (state.activeLeague?.provider === "yahoo") return "Imported snapshot; re-import to update projections.";
  if (state.activeLeague?.provider === "espn") return "ESPN league-scored projections are used when provided for the selected week. Other projections are recomputed from available stat counters; missing custom inputs withhold recommendations.";
  if (state.dataErrors.projections || !state.dataFreshness.projections) return "Projection feed unavailable or not verified; point estimates may use model fallbacks.";
  return `${state.activeLeague?.season || state.season} Week ${state.week} projections checked ${new Date(state.dataFreshness.projections).toLocaleString()}. Estimates are not guarantees.`;
}

function getWeeklyMatchupKey() {
  return `${state.activeLeague?.season || state.season}:${state.week}`;
}

async function ensureWeeklyMatchups() {
  const key = getWeeklyMatchupKey();
  if (state.workspaceSnapshot || state.activeLeague?.isDemo || state.activeLeague?.provider === "yahoo") {
    renderWeeklyMatchups();
    renderStartSitAdvice();
    return;
  }
  if (weeklyMatchupLoads.has(key)) return weeklyMatchupLoads.get(key);
  if (weeklyMatchupData.has(key)) { renderWeeklyMatchups(); renderStartSitAdvice(); return; }
  const [season, weekText] = key.split(":");
  const selectedWeek = Number(weekText);
  const result = { rows: [], weeks: [], errors: [], checkedAt: 0, models: new Map(), loading: true };
  weeklyMatchupData.set(key, result);
  const load = (async () => {
    try {
      const nfl = await fetchSleeperNflState();
      const nflSeason = Number(nfl.season), nflWeek = Number(nfl.week);
      if (!Number.isInteger(nflSeason) || !Number.isInteger(nflWeek) || nflWeek < 1 || nflWeek > 18 || !["regular", "post", "off"].includes(nfl.season_type)) throw new Error("Current NFL season/week could not be verified.");
      const lastCompleted = Number(season) < nflSeason ? 18 : Number(season) === nflSeason ? nfl.season_type === "regular" ? nflWeek - 1 : nfl.season_type === "post" ? 18 : 0 : 0;
      const last = Math.min(selectedWeek - 1, lastCompleted, 18);
      const weeks = Array.from({ length: Math.min(6, Math.max(0, last)) }, (_, index) => last - index).reverse();
      if (!weeks.length) throw new Error("No prior completed NFL weeks are available for this selection.");
      for (let offset = 0; offset < weeks.length; offset += 3) {
        await Promise.all(weeks.slice(offset, offset + 3).map(async week => {
          try {
            const url = new URL(`https://api.sleeper.com/stats/nfl/${season}/${week}`);
            url.searchParams.set("season_type", "regular");
            ["QB", "RB", "WR", "TE"].forEach(position => url.searchParams.append("position[]", position));
            const rows = await fetchJson(url);
            if (!Array.isArray(rows) || !rows.length) throw new Error("No usable weekly player stats returned.");
            result.rows.push(...rows);
            result.weeks.push(week);
          } catch (error) { result.errors.push(`Week ${week}: ${error.message}`); }
        }));
      }
      result.weeks.sort((a, b) => a - b);
      result.checkedAt = Date.now();
    } catch (error) { result.errors.push(error.message); }
    finally {
      result.loading = false;
      weeklyMatchupLoads.delete(key);
      if (key === getWeeklyMatchupKey()) { renderWeeklyMatchups(); renderStartSitAdvice(); }
    }
  })();
  weeklyMatchupLoads.set(key, load);
  renderWeeklyMatchups();
  renderStartSitAdvice();
  return load;
}

function getWeeklyPlayerMatchup(player) {
  if (state.workspaceSnapshot || state.activeLeague?.isDemo || player?.isDemo || state.activeLeague?.provider === "yahoo") return { reason: "Snapshot/demo: live matchup rating unavailable." };
  const season = String(state.activeLeague?.season || state.season);
  const schedule = plannerScheduleSources.get(season)?.schedule;
  const game = schedule?.[normalizeTeamCode(player?.team)]?.[state.week];
  if (!game) return { reason: "Verified opponent unavailable / possible bye." };
  const dataset = weeklyMatchupData.get(getWeeklyMatchupKey());
  if (!dataset || dataset.loading) return { reason: dataset?.loading ? "Loading matchup evidence…" : "Matchup evidence not loaded.", opponent: game.opp };
  const position = player.position, receptionPoints = Number(state.activeLeague?.scoringSettings?.rec ?? 1);
  if (!["QB", "RB", "WR", "TE"].includes(position) || ![0, 0.5, 1].includes(receptionPoints)) return { reason: "Matchup rating unavailable for this position/scoring.", opponent: game.opp };
  const modelKey = `${position}:${receptionPoints}`;
  if (!dataset.models.has(modelKey)) {
    try { dataset.models.set(modelKey, FFOWeeklyMatchups.aggregate(dataset.rows, { season, weeks: dataset.weeks, position, receptionPoints, teams: Object.keys(NFL_TEAM_NAMES) })); }
    catch (error) { dataset.models.set(modelKey, { error: error.message }); }
  }
  const model = dataset.models.get(modelKey);
  if (model.error) return { reason: `Invalid matchup evidence: ${model.error}`, opponent: game.opp };
  const rating = model.ratings[normalizeTeamCode(game.opp)];
  if (!rating || rating.rating === null) return { reason: `Insufficient coverage: ${model.qualifiedTeams}/32 defenses qualify (24 required); three games per defense required.`, opponent: game.opp };
  return { ...rating, opponent: game.opp, isHome: game.isHome, partial: dataset.errors.length > 0, weeks: dataset.weeks, excluded: model.excluded };
}

function renderWeeklyMatchups() {
  const target = document.getElementById("weeklyMatchupResults");
  const status = document.getElementById("weeklyMatchupStatus");
  if (!target || !status) return;
  document.getElementById("weeklyMatchupWeek").textContent = `Week ${state.week}`;
  const position = document.getElementById("weeklyMatchupPosition").value;
  const scope = document.getElementById("weeklyMatchupScope").value;
  const showAll = document.getElementById("weeklyMatchupProjection").value === "ALL";
  const minimum = FFOWeeklyMatchups.projectionMinimums[position];
  const manager = state.managers[Number(document.getElementById("teamSelect").value || 0)];
  const owned = new Set(state.managers.flatMap(roster => roster.players || []));
  const data = weeklyMatchupData.get(getWeeklyMatchupKey());
  const snapshot = state.workspaceSnapshot || state.activeLeague?.isDemo || state.activeLeague?.provider === "yahoo";
  status.textContent = snapshot ? "Snapshot/demo data: weekly matchup evidence is unavailable. Connect a live league to use this tool." : data?.loading ? "Loading prior completed-week stats from Sleeper…" :
    data ? `Sleeper · ${state.activeLeague?.season || state.season} · loaded weeks ${data.weeks.join(", ") || "none"} · ${data.checkedAt ? `checked ${new Date(data.checkedAt).toLocaleString()}` : "not verified"}. ${data.errors.length ? `Partial/unavailable: ${data.errors.length} source issue${data.errors.length === 1 ? "" : "s"}; see data coverage.` : ""}` : "Open Weekly Matchups or Compare Players to load matchup evidence.";
  document.getElementById("weeklyMatchupErrors").hidden = Boolean(snapshot) || !data?.errors.length;
  document.getElementById("weeklyMatchupErrorDetails").textContent = data?.errors.join(" ") || "";
  let unrated = 0, unavailableReason = "";
  const rated = Object.values(state.players).filter(player => !player.isPick && !player.isDemo && player.isCurrentNfl && player.position === position &&
    !["Out", "IR", "PUP", "Suspended"].includes(player.injuryStatus) && Number.isFinite(player.projectedPoints) && player.projectedPoints > 0 &&
    (scope !== "ROSTER" || getPlannerRosterIds(manager || {}).includes(player.id)) && (scope !== "AVAILABLE" || !owned.has(player.id)))
    .map(player => ({ player, matchup: getWeeklyPlayerMatchup(player) })).filter(entry => { if (entry.matchup.reason) { unrated++; unavailableReason ||= entry.matchup.reason; return false; } return true; });
  const lowCount = rated.filter(({ player }) => player.projectedPoints < minimum).length;
  const players = FFOWeeklyMatchups.shortlist(rated, position, showAll).slice(0, 12);
  document.getElementById("weeklyMatchupFilterNote").textContent = `${showAll ? `All positive projections; under ${minimum} pts marked low output and ranked last.` : `${minimum}+ projected pts; ${lowCount} lower-output player${lowCount === 1 ? "" : "s"} hidden.`} ${state.dataErrors.projections || !state.dataFreshness.projections ? "Projections unverified; rankings provisional." : "Point estimates are not guarantees."}`;
  target.innerHTML = players.length ? `<div class="table-wrap"><table class="comparison-table"><caption>${draftEscapeHtml(position)} scoring shortlist · projection-led order with capped matchup sensitivity</caption><thead><tr><th>Player</th><th>Opponent</th><th>Matchup / 100</th><th>Allowed / game</th><th>Sample</th><th>Projected</th><th>Review</th></tr></thead><tbody>${players.map(({ player, matchup, lowOutput }) => {
    const tier = lowOutput ? "low" : matchup.rating >= 67 ? "favorable" : matchup.rating >= 34 ? "neutral" : "tough";
    const label = lowOutput ? "Low output" : matchup.rating >= 67 ? "Favorable" : matchup.rating >= 34 ? "Neutral" : "Tough";
    return `<tr class="${lowOutput ? "matchup-low-output" : ""}" data-matchup-player="${draftEscapeHtml(player.id)}"><th scope="row"><div class="matchup-player"><span class="matchup-photo" aria-hidden="true">${draftEscapeHtml(player.name.charAt(0))}<img src="${draftEscapeHtml(avatarUrl(player))}" alt="" loading="lazy" onerror="this.hidden=true"></span><span>${draftEscapeHtml(player.name)}${player.injuryStatus === "Questionable" ? " · Q" : ""}<small>${draftEscapeHtml(player.team)} · ${draftEscapeHtml(player.position)}</small></span></div></th><td><span class="matchup-opponent"><img src="${draftEscapeHtml(teamLogoUrl(matchup.opponent))}" alt="" loading="lazy" onerror="this.hidden=true">${matchup.isHome ? "vs" : "@"} ${draftEscapeHtml(matchup.opponent)}</span></td><td><span class="matchup-rating matchup-${tier}">${matchup.rating} · ${label}</span></td><td>${matchup.average.toFixed(1)}</td><td>${matchup.games} games · ${matchup.confidence}</td><td><strong>${player.projectedPoints.toFixed(1)}</strong>${lowOutput ? '<small class="matchup-output-note">Below scoring minimum</small>' : ""}</td><td><button class="btn-builder-action" type="button" data-matchup-compare="${draftEscapeHtml(player.id)}">Compare start</button></td></tr>`;
  }).join("")}</tbody></table></div>` :
    `<p class="comparison-note">${data?.loading ? "Checking matchup coverage…" : rated.length && !showAll ? `No rated players meet the ${minimum}-point minimum. Choose Show all projections to review lower-output options.` : `No rated players available for this position/filter. ${draftEscapeHtml(unavailableReason || "Ratings are withheld when opponent, scoring or completed-game coverage cannot be verified.")}`}</p>`;
  if (unrated && !snapshot && !data?.loading) target.innerHTML += `<p class="comparison-note">${unrated} player${unrated === 1 ? "" : "s"} lack a verified rating and are not ranked.</p>`;
}

// Player Cards: RB, WR and TE tabs that rank players, and a Teams tab with each game's backfield and downfield cards.
const cardFiles = {
  backfields: { file: "data/backfields.json", cards: () => FFOBackfields },
  downfield: { file: "data/downfield.json", cards: () => FFODownfield }
};
Object.values(cardFiles).forEach(source => Object.assign(source, { data: null, load: null, error: "", loadedAt: 0 }));
const playerCards = { view: "RB", layout: "CARDS", limit: 24, lookup: () => null, hasLeague: false };
const cardViewFiles = view => view === "RB" ? ["backfields"] : view === "TEAM" ? ["backfields", "downfield"] : ["downfield"];
let cardLeaguesRequestedAt = 0;
let rosterMismatchAt = 0, rosterMismatch = null;

function loadCardFile(key, onDone) {
  const source = cardFiles[key];
  if (!source.load && !(source.data && Date.now() - source.loadedAt < 30 * 60000)) {
    source.load = fetchJson(new URL(source.file, document.baseURI)).then(data => {
      source.data = source.cards().validate(data);
      source.loadedAt = Date.now();
      source.error = "";
    }).catch(error => {
      source.error = error.message;
      source.failedAt = Date.now();
    }).finally(() => { source.load = null; });
  }
  return source.load?.then(onDone);
}

async function ensurePlayerCards(view = playerCards.view) {
  if (view !== playerCards.view) Object.assign(playerCards, { view, limit: 24 });
  const loads = cardViewFiles(view).map(key => loadCardFile(key, renderPlayerCards));
  renderPlayerCards();
  return Promise.all(loads);
}

// The Waiver Planner's plan for the selected league, or the reason there is none.
function getCardPickupPlan(manager, week) {
  const league = state.activeLeague, gameday = window.FFOGameday;
  if (league.provider !== "sleeper") return { note: "Add and drop advice covers Sleeper leagues for now. The ranking still uses your league's projections." };
  if (!gameday?.readStore().sources.some(source => source.type === "sleeper")) return { note: "Reconnect your Sleeper account to see add and drop advice." };
  if (!gameday.data?.projections) {
    if (Date.now() - cardLeaguesRequestedAt <= 30000) return { note: gameday.data ? "Checking which moves help your lineup…" : "Add and drop advice is not ready yet. Reopen this tool to try again." };
    cardLeaguesRequestedAt = Date.now();
    gameday.refresh().catch(() => {});
    return { note: "Checking which moves help your lineup…" };
  }
  const entry = gameday.data.leagues.find(item => item.key === `sleeper:${league.leagueId}`);
  if (!entry?.pickup) return { note: entry?.error || "Add and drop advice is not available for this league." };
  if (Number(gameday.data.week) !== week) return { note: "Add and drop advice covers the current NFL week only." };
  if (String(entry.pickup.me.rosterId) !== String(manager?.rosterId)) return { note: "Add and drop advice is for your own team. Select it above." };
  const own = new Set(entry.pickup.me.players), players = manager?.players || [];
  if (players.length !== own.size || players.some(id => !own.has(String(id)))) {
    // One of the two copies is older than your last move, so check both again. If they still differ, plan from the newest one.
    const stale = Date.now() - rosterMismatchAt > ROSTER_CHECK_MS;
    if (stale) {
      rosterMismatchAt = Date.now();
      rosterMismatch = Promise.all([checkRosterChanges(0), gameday.refresh({ force: true })]).catch(() => {}).finally(() => { rosterMismatch = null; document.dispatchEvent(new CustomEvent("ffo:gameday-data")); });
    }
    if (rosterMismatch) return { note: "Your roster just changed. Updating suggestions…" };
  }
  const plan = window.FFOPickups.planLeague(entry, gameday.data);
  return { entry, plan, note: plan.issue };
}

// Projected points left in this league's season, bye weeks counting as zero.
function getCardRestOfSeason() {
  const season = getTeamGradeSeasonWindow();
  if (season.reason) return { note: season.reason.replace(/[;,] grades use this week's projection\./, ".") };
  if (season.weeks.length < 2) return { note: `Week ${season.weeks[0]} is the last week of your league's season, so "rest of season" is this week only. The role labels still show who has lasting work.` };
  const data = ensureTeamGradeSeasonData(season);
  if (!data) return { loading: true };
  if (data.error) return { note: `Rest-of-season projections could not be loaded. ${data.error}` };
  const rules = state.activeLeague.scoringSettings || {};
  return { weeks: season.weeks, points: player => data.projections.reduce((sum, week) => {
    const stats = week[player.id];
    const points = stats ? scoreLeagueStatLine(stats, rules, player.position) ?? getSleeperBaselineProjection(stats, rules)?.points ?? 0 : 0;
    return sum + points;
  }, 0) };
}

// The league's players at a position, scored with its rules.
function getCardPlayers(position, owned, rest, manager) {
  const opponent = state.managers[getScheduledOpponentIndex(manager)], against = new Set((opponent?.players || []).map(String));
  const taken = new Set(state.managers.flatMap(team => [...(team.players || []), ...(team.reserve || []), ...(team.taxi || [])].map(String)));
  return Object.values(state.players).filter(player => player.position === position && !player.isDemo && !player.isPick &&
    (owned.has(String(player.id)) || (player.isCurrentNfl && state.rawProj[player.id]))).map(player => {
    const id = String(player.id), stats = state.rawProj[id], projection = stats ? getOptimizerProjection(player) : null;
    const targets = Number(stats?.rec_tgt) || (Number(stats?.rec) || 0) * 1.3;
    return { id, name: player.name, position, team: normalizeTeamCode(player.team || "") || "FA", mine: owned.has(id), opponent: against.has(id), taken: !owned.has(id) && taken.has(id), owned: taken.has(id), injury: player.injuryStatus,
      points: projection?.points ?? null, estimated: Boolean(projection?.baseline), label: projection?.label, rest: rest ? rest(player) : null,
      work: stats ? targets + (position === "RB" ? Number(stats.rush_att) || 0 : 0) : null, locked: getPlayerGameDayStatus(player).locked, photo: avatarUrl(player) };
  });
}

function renderCardList(view, data, manager, owned) {
  const show = document.getElementById("cardsShow").value, sortBy = document.getElementById("cardsSort").value, { lookup, hasLeague } = playerCards;
  const index = FFOPlayerRanks.indexPlayers(data, cardFiles[cardViewFiles(view)[0]].cards().summarize, lookup);
  const scope = hasLeague && ["MINE", "FREE"].includes(show) ? "mine" : "all";
  const inTeam = player => ["MINE", "FREE", "ALL"].includes(show) || player.team === show;
  const asCards = playerCards.layout === "CARDS", cardOptions = { position: view, cards: cardFiles[cardViewFiles(view)[0]].cards(), lookup, hasLeague, limit: playerCards.limit / 4 };
  if (!hasLeague && asCards) return FFOPlayerRanks.renderCards(data, { ...cardOptions, team: show === "ALL" ? "" : show });
  if (!hasLeague) {
    const players = [...index.entries()].filter(([, item]) => (item.player.position || "RB") === view)
      .map(([id, { player, code }]) => ({ id, name: player.name, position: view, team: code, points: null, photo: player.live?.photo, injury: player.live?.injuryStatus, mine: owned.has(id) })).filter(inTeam);
    return FFOPlayerRanks.render(data, players, { position: view, sort: "work", scope: "all", index, limit: playerCards.limit });
  }
  if (asCards) {
    const players = getCardPlayers(view, owned, null, manager), includeAvailable = show === "FREE", { plan, note } = includeAvailable ? getCardPickupPlan(manager, data.week) : {};
    const rows = scope === "mine" ? FFOPlayerRanks.rank(players, { position: view, scope, includeAvailable, plan, roles: data.roles }) : null;
    return FFOPlayerRanks.renderCards(data, { ...cardOptions, rows, players, note, team: rows || show === "ALL" ? "" : show });
  }
  const rest = sortBy === "rest" ? getCardRestOfSeason() : {};
  if (rest.loading) return '<p class="comparison-note"><span class="load-spinner is-small" aria-hidden="true"></span> Loading projections for the rest of your season…</p>';
  const useRest = Boolean(rest.points), includeAvailable = show !== "MINE";
  const { plan, note } = includeAvailable && sortBy !== "work" ? getCardPickupPlan(manager, data.week) : {};
  return FFOPlayerRanks.render(data, getCardPlayers(view, owned, rest.points, manager).filter(inTeam), { position: view, sort: sortBy === "work" ? "work" : useRest ? "rest" : "week", scope, includeAvailable, plan, index, limit: playerCards.limit,
    note: sortBy === "rest" && rest.note ? rest.note : sortBy === "week" && show === "FREE" && note || "", restLabel: useRest ? `pts, wks ${rest.weeks[0]}–${rest.weeks.at(-1)}` : "" });
}

function fillCardGame(details) {
  const body = details.querySelector("[data-game-body]"), game = cardFiles.backfields.data.games.find(item => item.id === details.dataset.game);
  if (!body || body.childElementCount || !game) return;
  body.innerHTML = [game.away, game.home].map(code => `<div class="cards-team"><h3>${draftEscapeHtml(NFL_TEAM_NAMES[code] || code)}</h3>${["backfields", "downfield"].map(key => {
    const { data, cards } = cardFiles[key];
    return data.teams[code] ? cards().cardHtml(data, cards().summarize(data, code, playerCards.lookup), playerCards.hasLeague) : "";
  }).join("")}</div>`).join("");
}

function renderCardTeams(owned) {
  const { backfields, downfield } = cardFiles, filter = document.getElementById("cardsTeam").value;
  const mine = code => [backfields, downfield].some(({ data }) => data.teams[code]?.players.some(player => {
    const live = owned.has(String(player.sleeperId)) && playerCards.lookup(player.sleeperId);
    return live && (!live.team || live.team === code);
  }));
  const games = backfields.data.games.filter(game => filter === "ALL" || (filter === "ROSTER" ? mine(game.away) || mine(game.home) : [game.away, game.home].includes(filter)));
  return games.map(game => `<details class="cards-game" data-game="${draftEscapeHtml(game.id)}" data-keep="${draftEscapeHtml(game.id)}"${games.length === 1 ? " open" : ""}><summary>${FFOBackfields.helpers.gameHeading(game)}</summary><div class="cards-game-body" data-game-body></div></details>`).join("")
    || '<p class="comparison-note">No game this week has one of your running backs, receivers or tight ends.</p>';
}

function renderPlayerCards() {
  const target = document.getElementById("cardsResults"), { view } = playerCards;
  if (!target || !document.getElementById("tab-cards").classList.contains("active")) return;
  document.querySelectorAll("[data-cards-view]").forEach(tab => {
    const selected = tab.dataset.cardsView === view;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected) target.setAttribute("aria-labelledby", tab.id);
  });
  document.querySelectorAll("[data-cards-for]").forEach(element => { element.hidden = !element.dataset.cardsFor.split(" ").includes(view); });
  document.querySelectorAll("[data-cards-layout]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.cardsLayout === playerCards.layout)));
  document.getElementById("cardsSort").parentElement.hidden = playerCards.layout === "CARDS";
  const sources = cardViewFiles(view).map(key => cardFiles[key]), status = document.getElementById("cardsStatus");
  const league = state.activeLeague, error = sources.map(source => source.error).find(Boolean);
  document.getElementById("cardsConnect").hidden = Boolean(league);
  if (sources.some(source => !source.data)) {
    status.textContent = sources.some(source => source.load) ? "Loading player cards…" : error ? `Player cards could not be loaded. ${error} Reopen this tool to retry.` : "Player cards load when you open this tool.";
    target.replaceChildren();
    return;
  }
  const data = sources[0].data, show = document.getElementById("cardsShow"), team = document.getElementById("cardsTeam");
  if (team.options.length === 2) Object.keys(data.teams).sort().forEach(code => [show, team].forEach(select => select.add(new Option(NFL_TEAM_NAMES[code] || code, code))));
  document.getElementById("cardsWeek").textContent = `Week ${data.week}`;
  sources.forEach(source => {
    const name = source === cardFiles.backfields ? "backfield" : "downfield";
    document.getElementById(`${name}Backtest`).textContent = source.cards().describeBacktest(source.data.backtest);
    document.getElementById(`${name}RoleCheck`).textContent = FFOPlayerRanks.describeRoles(source.data);
  });
  const live = Boolean(league && !league.isDemo && !state.workspaceSnapshot && league.provider !== "yahoo" && Number(league.season) === data.season);
  const sameWeek = live && Number(state.week) === data.week && !state.dataErrors.projections;
  const manager = state.managers[Number(document.getElementById("teamSelect").value || 0)], owned = new Set((manager?.players || []).map(String));
  const projectionNote = sameWeek ? "" : live ? ` Select week ${data.week} to see projected points and pickups.` : league ? " Connect a live league to see projected points in your scoring and rank your players against available ones." : " Injury updates appear once you connect a league, so check the latest news before you use these.";
  status.textContent = `${projectionNote}${error ? ` Refresh failed: ${error}` : ""}`.trim();
  document.getElementById("cardsSource").textContent = FFOBackfields.describeSource(data);
  // Start with the person's own players once a league is there, unless they picked something else.
  if (sameWeek && manager && !playerCards.hasLeague) { show.value = "FREE"; document.getElementById("cardsSort").value = "week"; team.value = "ROSTER"; }
  show.querySelectorAll('option[value="FREE"], option[value="MINE"]').forEach(option => { option.disabled = !sameWeek || !manager; });
  team.querySelector('option[value="ROSTER"]').disabled = !state.managers.length;
  document.getElementById("cardsSort").disabled = !sameWeek;
  if (!sameWeek && ["FREE", "MINE"].includes(show.value)) show.value = "ALL";
  if (!sameWeek) document.getElementById("cardsSort").value = "work";
  if (!state.managers.length && team.value === "ROSTER") team.value = "ALL";
  playerCards.hasLeague = Boolean(sameWeek && manager);
  playerCards.lookup = id => {
    if (!league) return { photo: `https://sleepercdn.com/content/nfl/players/thumb/${encodeURIComponent(id)}.jpg` };
    const player = live ? state.players[id] : null;
    const projection = sameWeek && player && state.rawProj[id] ? getOptimizerProjection(player) : null;
    return player ? { team: player.team ? normalizeTeamCode(player.team) : "", injuryStatus: player.injuryStatus, photo: avatarUrl(player), onRoster: owned.has(String(id)),
      projection: projection?.points ?? null, projectionLabel: projection?.baseline ? projection.label : "proj pts" } : null;
  };
  const open = new Set([...target.querySelectorAll("details[open][data-keep]")].map(details => details.dataset.keep));
  target.innerHTML = view === "TEAM" ? renderCardTeams(owned) : renderCardList(view, data, manager, owned);
  target.querySelectorAll("details[data-keep]").forEach(details => {
    if (open.has(details.dataset.keep)) details.open = true;
    if (details.open && details.dataset.game) fillCardGame(details);
  });
}

// Week-by-week scores and projections for one player, for the start/sit comparison.
const playerSeasonLogs = new Map();
const PLAYER_LOG_RETRY_MS = 60000;
function getPlayerSeasonLog(player) {
  if (state.workspaceSnapshot || state.activeLeague?.isDemo || player.isDemo || state.activeLeague?.provider === "yahoo") return { reason: "Week-by-week scores need a live league." };
  const season = String(state.activeLeague?.season || state.season), key = `${season}:${player.id}`;
  const saved = playerSeasonLogs.get(key);
  if (!saved || (saved.error && Date.now() - saved.at > PLAYER_LOG_RETRY_MS)) {
    if (!isStartSitOpen()) return { reason: "" };
    const entry = { at: Date.now() };
    playerSeasonLogs.set(key, entry);
    const feed = kind => fetchJson(`https://api.sleeper.app/${kind}/nfl/player/${encodeURIComponent(player.id)}?season_type=regular&season=${encodeURIComponent(season)}&grouping=week`);
    // Scores are still worth showing when only the old projections fail to load.
    Promise.all([feed("stats"), feed("projections").catch(() => null)])
      .then(([stats, projections]) => { Object.assign(entry, { stats: stats || {}, projections }); })
      .catch(error => { Object.assign(entry, { error: error.message, at: Date.now() }); })
      .finally(renderStartSitViews);
    return { reason: "Loading week-by-week scores…" };
  }
  if (saved.error) return { reason: "Week-by-week scores could not be loaded. Pick the player again in a minute to retry." };
  if (!saved.stats) return { reason: "Loading week-by-week scores…" };
  const rules = state.activeLeague?.scoringSettings || { rec: 1 };
  const summary = FFOWeeklyMatchups.playerLog({ stats: saved.stats, projections: saved.projections, position: player.position, beforeWeek: state.week,
    receptionPoints: Number(rules.rec ?? (state.activeLeague ? 0 : 1)), score: stats => scoreConfiguredStats(stats, rules, player.position).points });
  return summary.log.length ? summary : { reason: "No games played yet this season." };
}

// Snap counts for every running back over the last six weeks, oldest first, for the workload warnings. Null until all have
// loaded: with a week missing, a back who played could look like one who was out.
const backWeekLoads = new Map();
function getRecentBackWeeks(player) {
  if (state.workspaceSnapshot || state.activeLeague?.isDemo || player.isDemo || state.activeLeague?.provider === "yahoo") return null;
  const season = String(state.activeLeague?.season || state.season), key = `${season}:${state.week}`;
  const weeks = Array.from({ length: Math.min(6, state.week - 1) }, (_, index) => state.week - 1 - index).reverse();
  const saved = backWeekLoads.get(key);
  if (!weeks.length) return null;
  if (!saved || (saved.failedAt && Date.now() - saved.failedAt > PLAYER_LOG_RETRY_MS)) {
    const isOptimizerOpen = () => document.getElementById("tab-opt")?.classList.contains("active");
    if (!isStartSitOpen() && !isOptimizerOpen()) return null;
    const entry = {};
    backWeekLoads.set(key, entry);
    Promise.all(weeks.map(async week => {
      const rows = await fetchJson(`https://api.sleeper.app/stats/nfl/${encodeURIComponent(season)}/${week}?season_type=regular&position[]=RB`);
      if (!Array.isArray(rows) || !rows.length) throw new Error(`No running back stats for Week ${week}.`);
      return { week, rows };
    })).then(data => {
      entry.weeks = data;
      renderStartSitViews();
      if (isOptimizerOpen()) renderOptimizerTab(Number(document.getElementById("teamSelect")?.value || 0));
    }).catch(() => { entry.failedAt = Date.now(); });
    return null;
  }
  if (!saved.weeks) return null;
  // If the schedule says this team played last week but its snaps are not in yet, there is nothing to judge.
  const team = normalizeTeamCode(player.team), last = saved.weeks.at(-1);
  const played = plannerScheduleSources.get(season)?.schedule?.[team]?.[last.week];
  return played && !last.rows.some(row => normalizeTeamCode(row.team) === team && row.stats?.off_snp > 0) ? null : saved.weeks;
}

function ordinal(value) {
  const tens = value % 100;
  return `${value}${tens > 10 && tens < 14 ? "th" : ["th", "st", "nd", "rd"][value % 10] || "th"}`;
}

function getSeasonMatchupRank(player) {
  const season = String(state.activeLeague?.season || state.season);
  if (state.workspaceSnapshot || state.activeLeague?.isDemo || player.isDemo || season !== String(state.season)) return null;
  const game = plannerScheduleSources.get(season)?.schedule?.[normalizeTeamCode(player.team)]?.[state.week];
  if (!game) return null;
  const rank = FFOWeeklyMatchups.seasonRank(state.rawStats, Object.keys(NFL_TEAM_NAMES), normalizeTeamCode(game.opp), player.position);
  return rank && { ...rank, opponent: game.opp, isHome: game.isHome };
}

// Points the betting line expects a player's team to score this week, from the Player Cards data.
function getTeamExpectedPoints(player) {
  if (state.workspaceSnapshot || state.activeLeague?.isDemo || player.isDemo || state.activeLeague?.provider === "yahoo") return null;
  const source = cardFiles.backfields;
  if (!source.data) {
    if (!source.load && !(Date.now() - source.failedAt < PLAYER_LOG_RETRY_MS) && isStartSitOpen()) loadCardFile("backfields", renderStartSitViews);
    return null;
  }
  const { season, week, teams } = source.data;
  if (String(season) !== String(state.activeLeague?.season || state.season) || Number(week) !== Number(state.week)) return null;
  const value = teams[normalizeTeamCode(player.team)]?.implied;
  return Number.isFinite(value) ? value : null;
}

function renderStartSitMatchup(player, rank, recent, teamPoints) {
  const opponent = rank?.opponent || recent.opponent;
  if (!opponent) return `<p class="comparison-note">${draftEscapeHtml(recent.reason || "Opponent unavailable.")}</p>`;
  const isHome = rank ? rank.isHome : recent.isHome;
  const tier = !rank ? "neutral" : rank.rank <= 10 ? "favorable" : rank.rank > rank.of - 10 ? "tough" : "neutral";
  const label = { favorable: "Easy", neutral: "Average", tough: "Tough" }[tier];
  const group = player.position === "DEF" ? "defenses" : `${player.position}s`;
  return `<div class="startsit-matchup"><img src="${draftEscapeHtml(teamLogoUrl(opponent))}" alt="" loading="lazy" onerror="this.hidden=true"><div><span>${isHome === undefined ? "Opponent" : isHome ? "vs" : "@"} ${draftEscapeHtml(opponent)}${rank ? ` <b class="matchup-rating matchup-${tier}">${label}</b>` : ""}</span>
    ${rank ? `<strong>${rank.rank === 1 ? "Most" : `${ordinal(rank.rank)} most`} points allowed to ${group}</strong>` : `<small>Season rank unavailable</small>`}
    ${recent.rank ? `<small>Last ${recent.weeks.length} weeks: ${ordinal(recent.rank)}</small>` : ""}</div>${teamPoints === null ? "" : `<b class="startsit-team-points">${teamPoints.toFixed(1)}<small>${draftEscapeHtml(player.team)} expected points</small></b>`}</div>`;
}

function renderStartSitLog(player, summary, scaleMax) {
  if (!summary.log) return summary.reason ? `<p class="comparison-note">${draftEscapeHtml(summary.reason)}</p>` : "";
  const height = value => `${Math.max(2, Math.min(100, value / scaleMax * 100)).toFixed(1)}%`;
  const words = { good: "good week", ok: "average week", bad: "bad week" };
  const bars = summary.log.map(game => {
    const text = `Week ${game.week} ${game.isAway ? "@" : "vs"} ${game.opponent}: ${game.points.toFixed(1)} points${Number.isFinite(game.projected) ? `, ${game.projected.toFixed(1)} projected` : ""}${game.finish ? `, ${player.position}${game.finish}` : ""}, ${game.partial ? "played under half the snaps, not counted" : words[game.grade]}`;
    return `<li class="startsit-week ${game.partial ? "partial" : game.grade}" title="${draftEscapeHtml(text)}"><span class="sr-only">${draftEscapeHtml(text)}</span><span class="startsit-bar" aria-hidden="true"><i style="height:${height(game.points)}"></i>${game.projected > 0 ? `<em style="bottom:${height(game.projected)}"></em>` : ""}</span><small aria-hidden="true">${game.week}</small></li>`;
  }).join("");
  const counts = summary.games ? `<p class="startsit-counts"><b class="good">${summary.good} good</b><b class="bad">${summary.bad} bad</b><span>of ${summary.games} game${summary.games === 1 ? "" : "s"}</span></p>
    <p class="startsit-range">${summary.average.toFixed(1)} average · low ${summary.low.toFixed(1)} · high ${summary.high.toFixed(1)}</p>` : `<p class="comparison-note">No full games yet this season.</p>`;
  const versus = summary.compared ? `<p class="startsit-range">Beat the projection ${summary.beat} of ${summary.compared} times (${summary.versusProjection >= 0 ? "+" : "−"}${Math.abs(summary.versusProjection).toFixed(1)} a game)</p>` : "";
  return `${counts}<ol class="startsit-weeks" aria-label="${draftEscapeHtml(player.name)} points by week">${bars}</ol>${versus}${summary.usesLeagueScoring ? "" : `<p class="comparison-note">Standard ${({ ppr: "PPR", half_ppr: "half PPR", std: "non-PPR" })[summary.preset]} points; your league's rules could not be applied.</p>`}`;
}

function renderStartSitEdges(players, edges) {
  const cell = (label, edge) => {
    const winner = edge === "a" ? players[0] : edge === "b" ? players[1] : null;
    return `<div><small>${label}</small>${winner ? `<img src="${draftEscapeHtml(avatarUrl(winner))}" alt="" onerror="this.remove()"><strong>${draftEscapeHtml(winner.name)}</strong>` : `<strong class="even">${edge === "even" ? "About even" : edge === "unreliable" ? "Only useful for QBs and RBs" : "Not enough data"}</strong>`}</div>`;
  };
  return `<div class="startsit-edges" role="group" aria-label="Who each number favors">${cell("Projection", edges.projection)}${cell("Team expected to score more", edges.teamPoints)}${cell("Easier matchup", edges.matchup)}${cell("Fewer bad weeks", edges.steadier)}</div>`;
}

function renderStartSitAdvice() {
  const target = document.getElementById("startSitAdvice");
  if (!target) return;
  const a = state.players[document.getElementById("comparePlayerA")?.value];
  const b = state.players[document.getElementById("comparePlayerB")?.value];
  const escape = draftEscapeHtml;
  target.hidden = !a || !b || a.id === b.id;
  if (target.hidden) { target.replaceChildren(); setPageNote("compareNotes", ""); return; }
  // Opening a comparison from a link or the inbox skips the menu click that normally loads recent matchups.
  if (document.getElementById("tab-compare").classList.contains("active") && !weeklyMatchupData.has(getWeeklyMatchupKey()) && !weeklyMatchupLoads.has(getWeeklyMatchupKey()) &&
      state.activeLeague && !state.workspaceSnapshot && !state.activeLeague.isDemo && state.activeLeague.provider !== "yahoo") ensureWeeklyMatchups();
  const manager = state.managers[Number(document.getElementById("teamSelect").value || 0)];
  const scenario = getComparisonRosterScenario(a, b, manager);
  const active = getPlannerRosterIds(manager || {});
  const actionable = active.includes(a.id) && active.includes(b.id) && !scenario.reason;
  const matchups = [a, b].map(getWeeklyPlayerMatchup);
  const unavailable = player => ["Out", "IR", "PUP", "Suspended"].includes(player.injuryStatus) ||
    (player.byeWeek > 0 && player.byeWeek === state.week) || (manager?.players?.includes(player.id) && !active.includes(player.id));
  const evidence = [a, b].map((player, index) => ({ projection: player.projectedPoints, unavailable: unavailable(player), adjustment: matchups[index].adjustment ?? null }));
  const sharedPosition = a.position === b.position || (state.activeLeague?.rosterPositions || []).some(slot => !["BN", "IR", "TAXI"].includes(slot) && isPosEligible(a.position, slot) && isPosEligible(b.position, slot));
  const scoringIssue = getScoringDecisionIssue([a.id, b.id]);
  const advice = scoringIssue ? { reason: scoringIssue } : !sharedPosition ? { reason: "These players do not share an eligible starter slot." } :
    getPlayerGameDayStatus(a).locked || getPlayerGameDayStatus(b).locked ? { reason: "A player is kickoff-locked; no current-week start recommendation." } :
    FFOWeeklyMatchups.compare(...evidence);
  const winner = advice.preferred === "a" ? a : advice.preferred === "b" ? b : null;
  const heading = advice.reason ? "No start recommendation" : winner ? `${advice.close ? "Close call — lean" : "Lean"} ${winner.name}` : "Too close to separate";
  const kickoffVerified = [a, b].every(player => getPlayerGameDayStatus(player).status !== "unknown");
  const projectionWarning = !state.dataFreshness.projections || state.dataErrors.projections ? " Projection data is unverified; treat this as provisional." : "";
  const workload = player => {
    const stats = state.rawStats[player.id], games = Number(stats?.gp || stats?.gms_active);
    if (!(games > 0)) return "Verified season workload unavailable.";
    const values = [["rec_tgt", "targets"], ["rush_att", "carries"], ["pass_att", "pass attempts"]].filter(([key]) => Number.isFinite(stats[key]))
      .map(([key, label]) => `${(stats[key] / games).toFixed(1)} ${label}/game`);
    return values.length ? `Season workload: ${values.join(" · ")} (${games} games).` : "Verified season workload unavailable.";
  };
  const ranks = [a, b].map(getSeasonMatchupRank), logs = [a, b].map(getPlayerSeasonLog), teamPoints = [a, b].map(getTeamExpectedPoints);
  const scaleMax = Math.max(10, ...logs.flatMap(summary => summary.log || []).flatMap(game => [game.points, game.projected || 0]));
  const edges = FFOWeeklyMatchups.edges(...[a, b].map((player, index) => ({ position: player.position, teamPoints: teamPoints[index] ?? NaN, projection: player.projectionScoringIssue ? NaN : player.projectedPoints, rank: ranks[index], log: logs[index].log && logs[index] })));
  const hasBars = logs.some(summary => summary.log);
  target.innerHTML = `<h3>${escape(heading)}</h3>${renderStartSitEdges([a, b], edges)}<p class="comparison-note">${escape(advice.reason || advice.basis)}. ${actionable ? kickoffVerified ? "Both players are on your active roster; eligible slots and known kickoff locks checked." : "Provisional roster comparison: kickoff eligibility is unverified." : `Informational only: ${escape(scenario.reason || "Both players must be on your active roster to act on this start/sit comparison.")}`}${projectionWarning}</p>
    <div class="comparison-cards">${[a, b].map((player, index) => {
      const matchup = matchups[index], update = getPlayerStatusUpdate(player), range = FFOLineupCalls.rangeFor(player), risk = getPlayerGameDayStatus(player).locked || unavailable(player) ? null : FFOLineupCalls.riskFor(player), warning = risk && FFOLineupCalls.riskText({ player, risk });
      return `<div class="startsit-player"><div class="startsit-name">${renderComparisonPortrait(player)}<div><strong>${escape(player.name)}</strong><small>${escape(`${player.position} · ${player.team}`)}</small></div><b>${Number.isFinite(player.projectedPoints) ? player.projectedPoints.toFixed(1) : "—"}<small>projected</small></b></div>${renderStartSitMatchup(player, ranks[index], matchup, teamPoints[index])}${range ? `<p class="startsit-range">Usual floor <b>${range.floor.toFixed(0)}</b> · ceiling <b>${range.ceiling.toFixed(0)}</b></p>` : ""}${warning ? `<p class="startsit-risk"><b>Risk: ${escape(warning.title)}.</b> ${escape(warning.detail)}</p>` : ""}${renderStartSitLog(player, logs[index], scaleMax)}<p class="comparison-note">${escape(workload(player))}</p><details class="gm-action-details"><summary>Status source</summary><p class="comparison-note">${escape(update.label)}</p></details></div>`;
    }).join("")}</div>
    ${hasBars ? `<p class="startsit-legend"><span class="good">Good week</span><span class="ok">Average</span><span class="bad">Bad week</span><span class="line">Projection</span>${logs.some(summary => summary.log?.some(game => game.partial)) ? '<span class="partial">Under half the snaps, not counted</span>' : ""}</p>` : ""}`;
  setPageNote("compareNotes", `<p class="comparison-note"><strong>Matchup rank</strong> orders all 32 defenses by fantasy points allowed per game to the position this season, using Sleeper's standard totals. 1st allows the most. <strong>Good weeks</strong> are top-12 finishes for quarterbacks and tight ends and top-24 for running backs and wide receivers. <strong>Bad weeks</strong> are finishes outside the top 24 and top 48. Kickers and defenses use 10 or more points and under 5. A quarterback's games with under half the snaps are shown but not counted.</p><p class="comparison-note"><strong>Usual floor and ceiling</strong> are where about 6 weeks in 10 land for a player at that position with that projection, from games since 2021 in half PPR.</p><p class="comparison-note"><strong>Expected points</strong> are what the betting spread and total imply for the player's team.</p><p class="comparison-note"><strong>How much to trust them:</strong> in close calls since 2021, a team expected to score at least 5 more points had the better quarterback 63% of the time and the better running back 54%. It did not help with receivers. The easier matchup and fewer bad weeks picked the higher scorer only about half the time, so treat them as background.</p>${advice.adjusted ? `<p class="comparison-note">Matchup sensitivity: ${escape(a.name)} ${advice.adjusted.a.toFixed(1)} vs ${escape(b.name)} ${advice.adjusted.b.toFixed(1)}. Illustrative, not a new projection.</p>` : ""}<p class="comparison-note">${escape(getProjectionSourceNote())} Sensitivity applies 25% of defense-vs-position deviation from the sampled mean, capped at ±10%; projections may already include matchup. Workload is context, not an extra bonus on top of projections. Injury flags require official active-list confirmation. Matchups are positional totals, not individual CB coverage; weather and role news are not included. ${advice.close ? "Treat this close call as uncertain, not a decisive edge. " : ""}Unknown kickoffs do not confirm a player is unlocked. The Lineup Optimizer remains projection-based and unchanged by this sensitivity model.</p>`);
}

function getComparisonRosterScenario(playerA, playerB, manager) {
  const scoringIssue = getScoringDecisionIssue([...(manager?.players || []), playerA.id, playerB.id]);
  if (scoringIssue) return { reason: scoringIssue };
  if (!state.activeLeague || !manager) return { reason: "Connect a league and select a roster to compare lineup impact." };
  if (playerA.id === playerB.id) return { reason: "Choose two different players to compare." };
  const rosterIds = manager.players || [];
  if ([...new Set([...rosterIds, playerA.id, playerB.id])].some(id => {
    const player = state.players[id];
    return !player || typeof player.projectedPoints !== "number" || !Number.isFinite(player.projectedPoints);
  })) return { reason: "A player projection is missing or invalid. Refresh or re-import player data before modeling lineup impact." };
  const hasA = rosterIds.includes(playerA.id), hasB = rosterIds.includes(playerB.id);
  if (!hasA && !hasB) return { reason: "Neither player is on the selected roster. Select a rostered player to model a move." };
  if (getPlayerGameDayStatus(playerA).locked || getPlayerGameDayStatus(playerB).locked) {
    return { reason: "A selected player is kickoff-locked. No actionable lineup or add/drop scenario is modeled." };
  }
  const constraints = getLineupLockConstraints(manager);
  if (hasA && hasB) {
    const sharedSlot = (state.activeLeague.rosterPositions || []).some(slot =>
      !["BN", "IR", "TAXI"].includes(slot) && isPosEligible(playerA.position, slot) && isPosEligible(playerB.position, slot));
    if (!sharedSlot) return { reason: "Both players need a shared eligible unlocked starter slot for a direct start/sit comparison." };
    const withPlayer = (player, other) => calcOptimalLineup(rosterIds, false, {
      ...constraints,
      requiredPlayerIds: [...constraints.requiredPlayerIds, player.id],
      excludedPlayerIds: [...constraints.excludedPlayerIds, other.id]
    });
    const a = withPlayer(playerA, playerB), b = withPlayer(playerB, playerA);
    if (!a.filled.some(player => player?.id === playerA.id) || !b.filled.some(player => player?.id === playerB.id)) {
      return { reason: "Both players need an eligible unlocked starter slot to model these lineup alternatives." };
    }
    return { label: "Start/sit alternatives", aLabel: `Start ${playerA.name}, sit ${playerB.name}`, bLabel: `Start ${playerB.name}, sit ${playerA.name}`, a: a.total, b: b.total, delta: b.total - a.total };
  }
  const outgoing = hasA ? playerA : playerB;
  const incoming = hasA ? playerB : playerA;
  if (state.managers.some(roster => roster.players?.includes(incoming.id))) {
    return { reason: `${incoming.name} belongs to another roster. This is not a waiver option; use Trade Center to evaluate a negotiated deal.` };
  }
  const before = calcOptimalLineup(rosterIds, false, constraints);
  const after = calcOptimalLineup(rosterIds.filter(id => id !== outgoing.id).concat(incoming.id), false, constraints);
  return { label: `Hypothetical add/drop: ${manager.teamName}`, aLabel: "Current optimized roster", bLabel: `Drop ${outgoing.name}; add ${incoming.name}`, a: before.total, b: after.total, delta: after.total - before.total };
}

function openPlayerComparison(playerAId, playerBId) {
  document.getElementById("compareSearch").value = "";
  document.getElementById("compareSearchB").value = "";
  document.getElementById("comparePosition").value = "ALL";
  renderPlayerComparison();
  [playerAId, playerBId].forEach((id, index) => {
    const player = state.players[id];
    const select = document.getElementById(index ? "comparePlayerB" : "comparePlayerA");
    if (player && Boolean(player.isDemo) === Boolean(state.activeLeague?.isDemo) && !player.isPick && player.isCurrentNfl) {
      if (![...select.options].some(option => option.value === id)) {
        select.add(new Option(`${player.name} · ${player.position} · ${player.team}`, id));
      }
      select.value = id;
    } else select.value = "";
  });
  activateTab("tab-compare", { navigate: true, focus: true });
  renderPlayerComparison(false);
}

function renderComparisonPortrait(player) {
  if (!player) return `<span class="compare-portrait-placeholder" aria-hidden="true">?</span>`;
  const initials = player.name.split(/\s+/).slice(0, 2).map(part => part[0]).join("");
  return `<span class="compare-portrait"><span aria-hidden="true">${draftEscapeHtml(initials)}</span>${player.isDemo ? "" : `<img src="${draftEscapeHtml(avatarUrl(player))}" alt="${draftEscapeHtml(player.name)}" loading="lazy" onerror="this.remove()" />`}</span>`;
}

function renderComparisonPicker(side, pool, refreshChoices) {
  const select = document.getElementById(`comparePlayer${side}`);
  const search = document.getElementById(side === "A" ? "compareSearch" : "compareSearchB");
  const query = normalizeDraftPlayerName(search.value);
  const position = document.getElementById("comparePosition").value;
  const matches = pool.filter(player => (position === "ALL" || player.position === position) &&
    normalizeDraftPlayerName(`${player.name} ${player.team}`).includes(query))
    .sort((a, b) => Number(b.baseValue || 0) - Number(a.baseValue || 0) || a.name.localeCompare(b.name));
  const selected = pool.find(player => player.id === select.value);
  if (refreshChoices) {
    const choices = matches.slice(0, 100);
    const options = selected && !choices.some(player => player.id === selected.id) ? [selected, ...choices] : choices;
    select.innerHTML = `<option value="">Choose a player</option>` + options.map(player =>
      `<option value="${draftEscapeHtml(player.id)}">${draftEscapeHtml(`${player.name} · ${player.position} · ${player.team}`)}</option>`).join("");
    select.value = selected?.id || "";
  }
  const ownership = selected ? state.managers.filter(roster => roster.players?.includes(selected.id)).map(roster => roster.teamName).join(", ") || (state.activeLeague ? "Unrostered in loaded league" : "Ownership unavailable") : "";
  const bye = selected?.byeWeek ? `Bye: Week ${selected.byeWeek}${selected.byeWeek === state.week ? " (this week)" : ""}` : "Bye: unavailable / not applicable";
  document.getElementById(`comparePreview${side}`).innerHTML = `${renderComparisonPortrait(selected)}<div><span>Player ${side}</span><strong>${draftEscapeHtml(selected?.name || "Choose a player")}</strong><small>${selected ? draftEscapeHtml(`${selected.position} · ${selected.team} · ${selected.injuryStatus || "Health unknown"}`) : "Search below or browse the list"}</small>${selected ? `<small>${draftEscapeHtml(ownership)}</small><small>${draftEscapeHtml(`${bye} · ${getPlayerGameDayStatus(selected).label}`)}</small>` : ""}</div>`;
  const results = document.getElementById(`compareMatches${side}`);
  results.innerHTML = query ? matches.slice(0, 6).map(player => `<button type="button" class="compare-search-option" data-compare-side="${side}" data-compare-player="${draftEscapeHtml(player.id)}">${renderComparisonPortrait(player)}<span><strong>${draftEscapeHtml(player.name)}</strong><small>${draftEscapeHtml(`${player.position} · ${player.team}`)}</small></span></button>`).join("") : "";
  document.getElementById(`compareSearchMeta${side}`).textContent = query ? matches.length ? `${matches.length} matches · ${Math.min(matches.length, 6)} quick picks; more in the list.` : "No matching players. Try another name or position." : "";
}

function renderPlayerComparison(refreshChoices = true) {
  renderStartSitAdvice();
  const selectA = document.getElementById("comparePlayerA");
  const selectB = document.getElementById("comparePlayerB");
  const results = document.getElementById("compareResults");
  if (!selectA || !selectB || !results) return;
  const pool = Object.values(state.players).filter(player => !player.isPick &&
    (!player.importedLeagueKey || player.importedLeagueKey === getNewsletterLeagueKey()) &&
    ["QB", "RB", "WR", "TE", "K", "DEF"].includes(player.position) &&
    Boolean(player.isDemo) === Boolean(state.activeLeague?.isDemo) && player.isCurrentNfl);
  if (refreshChoices) {
    document.getElementById("comparePoolMeta").textContent = state.activeLeague?.isDemo ? "Fictional demo players only." : "";
  }
  ["A", "B"].forEach(side => renderComparisonPicker(side, pool, refreshChoices));
  const playerA = pool.find(player => player.id === selectA.value);
  const playerB = pool.find(player => player.id === selectB.value);
  renderStartSitAdvice();
  if (!playerA || !playerB || playerA.id === playerB.id) {
    results.innerHTML = `<p class="draft-empty">${playerA && playerB ? "Choose two different players to compare." : "Choose a player on each side to compare."}</p>`;
    return;
  }
  const manager = state.managers[parseInt(document.getElementById("teamSelect")?.value || "0", 10)];
  const escape = draftEscapeHtml;
  const numeric = value => typeof value === "number" && Number.isFinite(value) ? value : null;
  const format = value => numeric(value) === null ? "Unavailable" : value.toFixed(1);
  const rows = [
    [`Week ${state.week} projected points`, playerA.projectionScoringIssue ? null : playerA.projectedPoints, playerB.projectionScoringIssue ? null : playerB.projectedPoints],
    ["Season PPG (may be estimated)", playerA.seasonScoringIssue ? null : playerA.seasonPpg, playerB.seasonScoringIssue ? null : playerB.seasonPpg],
    ["Model trade value (not market price)", playerA.baseValue, playerB.baseValue]
  ].map(([label, a, b]) => {
    const delta = numeric(a) !== null && numeric(b) !== null ? b - a : null;
    return `<tr><th scope="row">${escape(label)}</th><td>${format(a)}</td><td>${format(b)}</td><td class="comparison-edge">${delta === null ? "Unavailable" : `${delta > 0 ? "+" : ""}${format(delta)}`}</td></tr>`;
  }).join("");
  const scenario = getComparisonRosterScenario(playerA, playerB, manager);
  const scenarioHtml = scenario.reason ? `<p>${escape(scenario.reason)}</p>` :
    `<h3>${escape(scenario.label)}</h3><p>${escape(scenario.aLabel)}: <strong>${format(scenario.a)} pts</strong></p><p>${escape(scenario.bLabel)}: <strong>${format(scenario.b)} pts</strong></p><p class="comparison-edge">Change: ${scenario.delta > 0 ? "+" : ""}${format(scenario.delta)} projected lineup pts</p>`;
  results.innerHTML = `<section class="gm-briefing"><h3>Scoring context</h3><p>${escape(state.activeLeague?.name || "No league connected")} · Week ${state.week} · Reception scoring: ${escape(String(state.activeLeague?.scoringSettings?.rec ?? 1))} pts/rec</p><p class="comparison-note">${escape(getProjectionWarning())} Season PPG and trade values can be model-derived, not verified historical results.</p>${playerA.position !== playerB.position ? "<p>Different positions: raw points are not a like-for-like replacement or a trade fairness verdict.</p>" : ""}</section>
    <div class="table-wrap"><table class="comparison-table"><caption>Player metrics; positive B − A favors Player B on that metric only</caption><thead><tr><th scope="col">Metric</th><th scope="col">Player A</th><th scope="col">Player B</th><th scope="col">B − A</th></tr></thead><tbody>${rows}</tbody></table></div>
    <section class="gm-briefing comparison-scenario">${scenarioHtml}<p class="comparison-note">Selected roster: ${escape(manager?.teamName || "none")}. Uses optimized lineups, eligible slots, and known kickoff locks. Positive point changes are estimates, not guaranteed gains. Missing schedule data means locks cannot be verified. Check provider rules, roster limits, and waivers before acting.</p></section>`;
}

function renderAllViews(teamIdx) {
  renderCurrentWeekLabel();
  updateCompanionProviderControls();
  if (document.getElementById("tab-power")?.classList.contains("active")) ensurePowerTrajectory();
  if (document.getElementById("tab-bracket")?.classList.contains("active")) ensurePlayoffForecast();
  renderDecisionDataStatus();
  renderRosterTab(teamIdx); renderPowerTab();
  if (document.getElementById("tab-roster")?.classList.contains("active")) refreshRosterGames();
  renderTradeWindow();
  renderTradeBuilderSide(true); renderTradeBuilderSide(false);
  updateTradeEvaluation(); renderTradeTargets(); scheduleTradeFinderRender();
  if (isTradeDatabaseOpen()) scheduleTradeDatabaseRender();
  renderOptimizerTab(teamIdx); renderWaiversTab();
  renderMatchupSim(); drawSingleAnalyticsChart();
  renderPlayerComparison();
  renderPlayerCards();
  renderWeeklyMatchups();
  if (["tab-weekly-matchups", "tab-compare"].includes(document.querySelector(".tab-page.active")?.id)) ensureWeeklyMatchups();
  renderTeamGrades();
  renderRosterPlanner();
  renderLeagueRecords();
  if (document.getElementById("tab-records")?.classList.contains("active")) { loadLeagueRecords(); window.FFOHistory?.load(); }
  if (document.getElementById("tab-wrapped")?.classList.contains("active")) FFOWrapped.load();
  if (document.getElementById("tab-report")?.classList.contains("active")) FFODraftReport.load();
  if (document.getElementById("careerHistoryPanel")?.open) loadCareerHistory();
  saveReloadWorkspace();
  renderSosTab(); renderPlayoffBracketTab(); renderStandingsTab(); renderDraftRoom();
  if (document.getElementById("tab-inbox")?.classList.contains("active")) renderGMInbox();
  if (document.getElementById("inboxRecap")?.open) renderLeagueNewsletter();
}

// 10. Form Control Bindings & Boot
function bindControlEvents() {
  document.querySelectorAll(".table-wrap").forEach(wrapper => {
    wrapper.tabIndex = 0;
    wrapper.setAttribute("role", "region");
    wrapper.setAttribute("aria-label", "Scrollable data table");
  });
  ensureDynamicTradeControls();
  const weekSelect = document.getElementById("weekSelect");
  document.getElementById("recordsQuestion")?.addEventListener("change", renderLeagueRecords);
  document.getElementById("careerHistoryQuestion")?.addEventListener("change", renderCareerHistory);
  document.getElementById("careerHistoryPanel")?.addEventListener("toggle", event => {
    if (event.currentTarget.open) loadCareerHistory();
  });
  ["compareSearch", "compareSearchB", "comparePosition"].forEach(id => document.getElementById(id)?.addEventListener(id === "comparePosition" ? "change" : "input", () => renderPlayerComparison()));
  document.querySelector("#tab-compare .comparison-controls")?.addEventListener("click", event => {
    const button = event.target.closest("[data-compare-player]");
    if (!button) return;
    const select = document.getElementById(`comparePlayer${button.dataset.compareSide}`);
    if (!select || ![...select.options].some(option => option.value === button.dataset.comparePlayer)) { setStatus("This player is no longer available. Search again."); return; }
    select.value = button.dataset.comparePlayer;
    document.getElementById(button.dataset.compareSide === "A" ? "compareSearch" : "compareSearchB").value = "";
    renderPlayerComparison();
    select.focus();
  });
  ["comparePlayerA", "comparePlayerB"].forEach(id => document.getElementById(id)?.addEventListener("change", () => renderPlayerComparison(false)));
  ["plannerWeeks", "plannerHoldInjuries", "plannerAdd", "plannerDrop"].forEach(id =>
    document.getElementById(id)?.addEventListener("change", () => renderRosterPlanner(false)));
  document.getElementById("plannerSearch")?.addEventListener("input", () => renderRosterPlanner());
  document.getElementById("plannerReset")?.addEventListener("click", () => {
    document.getElementById("plannerAdd").value = "";
    document.getElementById("plannerDrop").value = "";
    document.getElementById("plannerSearch").value = "";
    document.getElementById("plannerWeeks").value = "4";
    document.getElementById("plannerHoldInjuries").checked = true;
    renderRosterPlanner();
  });

  updateProviderControls();
  renderPlayerComparison();
  document.getElementById("providerSelect")?.addEventListener("change", () => {
    restoreConnectionInput();
    rememberConnectionFields();
    updateProviderControls();
    setStatus(state.activeLeague ? "Choose another connection. Your current league stays loaded until the new connection succeeds." : "Choose a provider and connect a league to get started.");
  });
  document.getElementById("yahooImportFile")?.addEventListener("change", event => {
    if (!event.target.files?.[0]) return;
    importYahooRosterFile(event.target.files[0]);
  });
  updateDraftSlotOptions();
  updateDraftTypeSettings();
  document.getElementById("draftType")?.addEventListener("change", updateDraftTypeSettings);
  document.getElementById("draftMode")?.addEventListener("change", event => {
    pauseLiveDraft();
    draftCompanion.mode = event.target.value;
    saveDraftSession();
    renderDraftRoom();
    if (draftCompanion.mode === "sleeper") openLiveDraft({ force: true });
  });
  document.getElementById("draftNow")?.addEventListener("click", event => {
    const button = event.target.closest("[data-draft-pick]");
    if (button) draftPlayer(button.dataset.draftPick);
  });
  document.getElementById("draftSyncLiveBtn")?.addEventListener("click", () => {
    const pasted = document.getElementById("draftLiveLink"), id = pasted.value.match(/\d{15,20}/)?.[0];
    if (pasted.value.trim() && !id) { document.getElementById("draftTrackingStatus").textContent = "That does not look like a Sleeper draft link."; return; }
    pauseLiveDraft();
    if (id) {
      const select = document.getElementById("draftLiveSelect");
      if (![...select.options].some(option => option.value === id)) select.add(new Option("Draft from your link", id));
      select.value = id;
      pasted.value = "";
    }
    syncSleeperDraft(true);
  });
  document.getElementById("draftLiveSelect")?.addEventListener("change", () => { pauseLiveDraft(); syncSleeperDraft(true); });
  document.getElementById("draftPauseLiveBtn")?.addEventListener("click", () => {
    pauseLiveDraft();
    draftCompanion.status = "Stopped.";
    renderDraftTrackingControls();
    tickLiveDraft();
  });
  // Phones switch between the Sleeper app and this page, so catch up the moment it is visible again.
  document.addEventListener("visibilitychange", () => { if (draftLiveFollowing && isDraftRoomOpen()) syncSleeperDraft(); });
  setInterval(() => { if (isDraftRoomOpen()) tickLiveDraft(); }, 1000);
  document.getElementById("draftTeams")?.addEventListener("change", updateDraftSlotOptions);
  document.getElementById("draftStartBtn")?.addEventListener("click", applyDraftSettings);
  document.getElementById("draftImportLeagueBtn")?.addEventListener("click", importDraftLeagueSettings);
  document.getElementById("draftPosition")?.addEventListener("change", renderDraftRoom);
  document.getElementById("draftSort")?.addEventListener("change", renderDraftRoom);
  document.getElementById("draftSearch")?.addEventListener("input", renderDraftRoom);
  document.getElementById("draftBoardTable")?.addEventListener("click", e => {
    const button = e.target.closest("[data-draft-pick]");
    if (button) draftPlayer(button.dataset.draftPick);
  });
  document.getElementById("draftUndoBtn")?.addEventListener("click", () => {
    if (draftCompanion.mode === "sleeper") return;
    if (draftCompanion.mode === "manual") draftCompanion.manualPicks.pop();
    else draftState.userPicks.pop();
    saveDraftSession();
    renderDraftRoom();
  });
  document.getElementById("draftBoardExpandBtn")?.addEventListener("click", e => {
    const wrap = document.getElementById("draftHistoryWrap");
    if (!wrap) return;
    const expanded = wrap.classList.toggle("is-expanded");
    e.currentTarget.textContent = expanded ? "Compact board" : "Expand board";
    e.currentTarget.setAttribute("aria-expanded", String(expanded));
  });
  document.getElementById("draftSaveBtn")?.addEventListener("click", saveDraftSession);
  document.getElementById("draftAdpCsv")?.addEventListener("change", e => importDraftAdpFile(e.target.files?.[0]));
  document.getElementById("draftAddKeeperBtn")?.addEventListener("click", addDraftKeeper);
  document.getElementById("draftKeeperLedger")?.addEventListener("click", e => {
    const button = e.target.closest("[data-remove-keeper]");
    if (!button) return;
    if (draftState.userPicks.length) {
      document.getElementById("draftNotice").textContent = "Reset or undo the mock picks before changing keepers, so recorded picks stay consistent.";
      return;
    }
    draftState.keepers.splice(parseInt(button.dataset.removeKeeper, 10), 1);
    saveDraftSession();
    renderDraftRoom();
  });
  document.getElementById("faabBudget")?.addEventListener("change", updateFaabSettings);
  document.getElementById("faabWeeks")?.addEventListener("change", updateFaabSettings);
  document.getElementById("faabStrategy")?.addEventListener("change", updateFaabSettings);
  setupPhoneFolds();
  document.getElementById("waiverShowAll")?.addEventListener("click", () => updateWaiverShowAll(!document.getElementById("waiverTbl").classList.contains("show-all")));
  ["waiverTbl", "waiverNeedTargets"].forEach(containerId => {
    const container = document.getElementById(containerId);
    container?.addEventListener("click", e => {
      const button = e.target.closest("[data-faab-player]");
      if (button) toggleFaabClaim(button.dataset.faabPlayer, readFaabDraftBid(container, button.dataset.faabPlayer));
    });
    container?.addEventListener("change", e => {
      const input = e.target.closest("[data-faab-draft-bid]");
      if (input) updateQueuedFaabBidFromDraft(input);
    });
    container?.addEventListener("keydown", e => {
      const input = e.target.closest("[data-faab-draft-bid]");
      if (!input || e.key !== "Enter") return;
      e.preventDefault();
      if (faabState.claims.some(claim => String(claim.playerId) === input.dataset.faabDraftBid)) updateQueuedFaabBidFromDraft(input);
      else toggleFaabClaim(input.dataset.faabDraftBid, readFaabDraftBid(container, input.dataset.faabDraftBid));
    });
  });
  document.getElementById("faabClaims")?.addEventListener("change", e => {
    const input = e.target.closest("[data-faab-bid]");
    const drop = e.target.closest("[data-faab-drop]");
    if (!input && !drop) return;
    const index = parseInt((input || drop).dataset.faabBid ?? (input || drop).dataset.faabDrop, 10);
    const claim = faabState.claims[index];
    if (!claim) return;
    if (input) claim.bid = Math.min(faabState.budget, Math.max(0, Number(input.value) || 0));
    if (drop) {
      claim.dropPlayerId = drop.value;
      const dropPlayer = state.players[drop.value];
      claim.dropPlayerName = dropPlayer?.name || "";
      claim.dropProjection = Number(dropPlayer?.projectedPoints) || 0;
      claim.dropChoiceSet = true;
    }
    saveFaabState();
    renderWaiversTab();
  });
  document.getElementById("faabClaims")?.addEventListener("click", e => {
    const moveButton = e.target.closest("[data-faab-move]");
    if (moveButton) {
      if (moveFaabClaim(Number(moveButton.dataset.faabMove), Number(moveButton.dataset.faabDirection))) renderFaabPlanner();
      return;
    }
    const acquiredButton = e.target.closest("[data-faab-acquired]");
    if (acquiredButton) {
      const claim = faabState.claims[parseInt(acquiredButton.dataset.faabAcquired, 10)];
      if (!claim) return;
      if (claim.status === "acquired") {
        claim.status = "queued";
        delete claim.claimedWeek;
        delete claim.outcome;
      } else {
        claim.status = "acquired";
        claim.claimedWeek = state.week;
        claim.claimedAt = Date.now();
      }
      saveFaabState();
      renderWaiversTab();
      return;
    }
    const button = e.target.closest("[data-remove-faab]");
    if (!button) return;
    faabState.claims.splice(parseInt(button.dataset.removeFaab, 10), 1);
    saveFaabState();
    renderWaiversTab();
  });
  document.getElementById("portfolioClaimPlan")?.addEventListener("click", event => {
    const button = event.target.closest("[data-portfolio-claim]");
    if (button) queuePortfolioFaabClaim(button);
  });

  document.getElementById("connectionForm")?.addEventListener("submit", event => {
    event.preventDefault();
    syncUserAccount();
  });
  document.getElementById("mobileTabSelect")?.addEventListener("change", e => {
    rememberNavChoice(e.target.value);
    document.querySelector(`.nav-btn[data-tab="${e.target.value}"]`)?.click();
  });
  document.getElementById("gmInboxFilter")?.addEventListener("change", () => { gmInboxExpanded = false; renderGMInbox(); });
  document.getElementById("gmShowMoreBtn")?.addEventListener("click", () => { gmInboxExpanded = !gmInboxExpanded; renderGMInbox(); });
  document.getElementById("gmInboxList")?.addEventListener("click", handleGMInboxClick);
  document.getElementById("gmScoreboard")?.addEventListener("click", event => {
    const button = event.target.closest("[data-score-review]");
    if (!button) return;
    const game = getInboxScoreboardGames().find(item => item.homeId === button.dataset.scoreReview && item.awayId === button.dataset.scoreOpponent);
    if (!game) { setStatus("This matchup is no longer available. Reload to check current scores."); return; }
    openMatchupInSimulator(game.homeId, game.awayId);
  });
  document.getElementById("gmSchedule")?.addEventListener("click", handleGMInboxClick);
  document.getElementById("gmChecklist")?.addEventListener("click", handleGMInboxClick);
  document.getElementById("leagueScheduleWeek")?.addEventListener("change", () => loadLeagueSchedule());
  ["pointerover", "focusin", "touchstart"].forEach(type => document.getElementById("leagueScheduleWeeks")?.addEventListener(type, event => {
    const button = event.target.closest?.("[data-sched-week]");
    if (button && !button.disabled) prefetchScheduleWeek(Number(button.dataset.schedWeek));
  }, { passive: true }));
  document.getElementById("leagueScheduleWeeks")?.addEventListener("click", event => {
    const button = event.target.closest("[data-sched-week]");
    const select = document.getElementById("leagueScheduleWeek");
    if (!button || button.disabled || !select) return;
    select.value = button.dataset.schedWeek;
    loadLeagueSchedule();
  });
  document.getElementById("leagueScheduleScope")?.addEventListener("change", () => loadLeagueSchedule());
  document.getElementById("gmInboxCompleted")?.addEventListener("click", handleGMInboxClick);
  document.getElementById("portfolioPressureList")?.addEventListener("click", handleGMInboxClick);
  document.getElementById("newsletterLeagueSelect")?.addEventListener("change", event => {
    const leagueSelect = document.getElementById("leagueSelect");
    if (!leagueSelect || !event.target.value) return;
    leagueSelect.value = event.target.value;
    leagueSelect.dispatchEvent(new Event("change", { bubbles: true }));
  });
  document.getElementById("newsletterArchiveSelect")?.addEventListener("change", renderLeagueNewsletter);
  document.getElementById("recapWeekSelect")?.addEventListener("change", event => {
    recapWeek = { league: getLeagueRecordsKey(), week: Number(event.target.value) };
    document.getElementById("newsletterArchiveSelect").value = "current";
    renderLeagueNewsletter();
  });
  document.getElementById("inboxRecap")?.addEventListener("toggle", async event => {
    if (!event.currentTarget.open) return;
    renderLeagueNewsletter();
    await loadLeagueRecords();
    if (document.getElementById("inboxRecap").open) renderLeagueNewsletter();
  });
  document.getElementById("generateNewsletterBtn")?.addEventListener("click", async () => {
    const archiveSelect = document.getElementById("newsletterArchiveSelect");
    if (archiveSelect) archiveSelect.value = "current";
    await loadLeagueRecords();
    renderLeagueNewsletter();
  });
  document.getElementById("saveNewsletterBtn")?.addEventListener("click", saveNewsletterIssue);
  document.getElementById("copyNewsletterBtn")?.addEventListener("click", copyNewsletterIssue);
  document.getElementById("downloadNewsletterBtn")?.addEventListener("click", downloadNewsletterIssue);
  document.getElementById("loadHistoryBtn")?.addEventListener("click", loadHistoricalSeason);
  document.getElementById("generateWeeklyReportBtn")?.addEventListener("click", renderWeeklyLeagueReport);
  document.getElementById("copyWeeklyReportBtn")?.addEventListener("click", copyWeeklyLeagueReport);
  document.getElementById("downloadLeagueHomeBtn")?.addEventListener("click", downloadLeagueHome);
  document.getElementById("pickemMatchup")?.addEventListener("change", renderPickemChallenge);
  document.getElementById("savePickemBtn")?.addEventListener("click", savePickemPrediction);
  document.getElementById("portfolioRosterSelectors")?.addEventListener("change", e => {
    const select = e.target.closest("[data-portfolio-league]");
    if (!select) return;
    state.portfolioRosterSelections[select.dataset.portfolioLeague] = select.value;
    try { localStorage.setItem("fantasy-front-office:portfolio-rosters", JSON.stringify(state.portfolioRosterSelections)); } catch {}
    renderLeagueIntelTab();
  });
  document.getElementById("portfolioMovePlayer")?.addEventListener("change", renderPortfolioMoveComparison);
  document.getElementById("recommendationTable")?.addEventListener("click", e => {
    const button = e.target.closest("[data-watch-player]");
    if (button) togglePlayerWatch(button.dataset.watchPlayer);
  });
  document.getElementById("addAlertPlayerBtn")?.addEventListener("click", () => {
    const playerId = document.getElementById("alertPlayerSelect")?.value;
    if (playerId) togglePlayerWatch(playerId);
  });
  document.getElementById("enableBrowserAlertsBtn")?.addEventListener("click", enablePlayerBrowserAlerts);
  document.getElementById("playerWatchlist")?.addEventListener("click", e => {
    const button = e.target.closest("[data-remove-watch]");
    if (button) togglePlayerWatch(button.dataset.removeWatch);
  });
  document.getElementById("playerAlertFeed")?.addEventListener("click", e => {
    const button = e.target.closest("[data-dismiss-alert]");
    if (!button) return;
    loadPlayerAlertState();
    playerAlertState.events = playerAlertState.events.filter(event => event.id !== button.dataset.dismissAlert);
    savePlayerAlertState();
    renderPlayerAlerts();
  });
  document.getElementById("usernameInput")?.addEventListener("input", rememberConnectionFields);
  document.getElementById("leagueSelect")?.addEventListener("change", async e => {
    const league = state.leagues[parseInt(e.target.value, 10)];
    await withLoadStrip(`Loading ${league?.name || "your league"}...`, () => loadLeague(parseInt(e.target.value, 10)));
    if (document.getElementById("tab-inbox")?.classList.contains("active")) await renderGMInbox();
    if (document.getElementById("inboxRecap")?.open) renderLeagueNewsletter();
  });
  document.getElementById("teamSelect")?.addEventListener("change", e => {
    if (!resumingReloadWorkspace && draftCompanion.mode === "sleeper") {
      pauseLiveDraft();
      draftCompanion.livePicks = [];
      draftCompanion.liveSettings = null;
      draftCompanion.checkedAt = 0;
      draftCompanion.status = "Looking up the draft again for this team.";
      draftAutoChecked = ""; // drawing Draft Room again picks the draft back up
      saveDraftSession();
    }
    rememberWorkspaceSelection();
    const idx = parseInt(e.target.value, 10);
    const tradeTeam = document.getElementById("tradeTeamA");
    if (tradeTeam.value !== String(idx)) state.tradeSideA = [];
    tradeTeam.value = String(idx);
    renderTradeBuilderSide(true);
    updateTradeEvaluation();
    renderTradeTargets();
    renderRosterTab(idx); renderOptimizerTab(idx); renderWaiversTab(); renderSosTab(); scheduleTradeFinderRender(); renderDraftRoom(); renderPlayerCards(); buildTradeDatabase();
    if (document.getElementById("inboxRecap")?.open) renderLeagueNewsletter();
    if (document.getElementById("tab-intel")?.classList.contains("active")) renderLeagueIntelTab();
    if (document.getElementById("tab-inbox")?.classList.contains("active")) renderGMInbox();
    if (document.getElementById("tab-compare")?.classList.contains("active")) renderPlayerComparison();
    if (document.getElementById("tab-grades")?.classList.contains("active")) renderTeamGrades();
    if (document.getElementById("tab-power")?.classList.contains("active")) drawPowerChart();
    if (document.getElementById("tab-wrapped")?.classList.contains("active")) FFOWrapped.render();
    if (document.getElementById("tab-report")?.classList.contains("active")) FFODraftReport.render();
    if (document.getElementById("tab-planner")?.classList.contains("active")) renderRosterPlanner();
  });
  weekSelect?.addEventListener("change", async e => {
    state.week = parseInt(e.target.value, 10);
    state.weekSelectionExplicit = state.week !== getLiveNflWeek();
    rememberChosenWeek(state.weekSelectionExplicit ? state.week : null);
    renderInboxScoreboard();
    syncLiveEspnSchedule();
    renderSosTab();
    if (state.activeLeague) await withLoadStrip(`Loading Week ${state.week}...`, () => loadLeague(document.getElementById("leagueSelect").value));
    if (document.getElementById("tab-opt")?.classList.contains("active")) {
      await refreshGameDaySchedule(true);
      renderOptimizerTab(parseInt(document.getElementById("teamSelect")?.value || "0", 10));
    }
    if (document.getElementById("tab-inbox")?.classList.contains("active")) await renderGMInbox();
    if (document.getElementById("inboxRecap")?.open) renderLeagueNewsletter();
  });
  document.getElementById("powerChartMode")?.addEventListener("change", drawPowerChart);
  document.getElementById("tradeTeamA")?.addEventListener("change", e => {
    state.tradeSideA = [];
    const teamSelect = document.getElementById("teamSelect");
    teamSelect.value = e.target.value;
    teamSelect.dispatchEvent(new Event("change"));
  });
  document.querySelectorAll("[data-trade-roster]").forEach(select => select.addEventListener("change", event => {
    document.getElementById("tradeTeamA").value = event.target.value;
    document.getElementById("tradeTeamA").dispatchEvent(new Event("change"));
  }));
  document.getElementById("tradeTeamB")?.addEventListener("change", () => { state.tradeSideB = []; renderTradeBuilderSide(false); updateTradeEvaluation(); });
  document.getElementById("clearTradeBtn")?.addEventListener("click", () => { state.tradeSideA = []; state.tradeSideB = []; renderTradeBuilderSide(true); renderTradeBuilderSide(false); updateTradeEvaluation(); });
  document.getElementById("dbSearch")?.addEventListener("input", renderTradeDatabase);
  document.getElementById("dbRosterScope")?.addEventListener("change", renderTradeDatabase);
  document.getElementById("dbPosFilter")?.addEventListener("change", renderTradeDatabase);
  document.getElementById("dbSrcFilter")?.addEventListener("change", () => {
    dbSortKey = document.getElementById("dbSrcFilter").value === "LEAGUE" ? "matchPct" : "rankScore";
    dbSortDir = -1;
    renderTradeDatabase();
  });
  document.getElementById("dbGoal")?.addEventListener("change", () => {
    dbSortKey = "rankScore"; dbSortDir = -1; renderTradeDatabase();
  });
  document.getElementById("dbRefresh")?.addEventListener("click", () => {
    tradeIdeasCache.key = "";
    buildTradeDatabase();
  });
  document.getElementById("finderPos")?.addEventListener("change", renderTradeFinder);
  document.getElementById("finderPartnerType")?.addEventListener("change", renderTradeFinder);
  document.getElementById("finderPkgType")?.addEventListener("change", renderTradeFinder);
  document.getElementById("finderPickMode")?.addEventListener("change", renderTradeFinder);
  document.getElementById("finderSosBoost")?.addEventListener("change", renderTradeFinder);
  document.getElementById("finderStrat")?.addEventListener("change", renderTradeFinder);
  document.getElementById("tradeTargetSearch")?.addEventListener("input", renderTradeTargets);
  document.getElementById("tradeTargetPlayer")?.addEventListener("change", () => document.getElementById("tradeTargetResults").replaceChildren());
  document.getElementById("tradeTargetPackage")?.addEventListener("change", () => document.getElementById("tradeTargetResults").replaceChildren());
  document.getElementById("tradeTargetGoal")?.addEventListener("change", () => document.getElementById("tradeTargetResults").replaceChildren());
  document.getElementById("tradeTargetGenerate")?.addEventListener("click", generateTargetTradeOffers);
  document.getElementById("companionOpenLeague")?.addEventListener("click", openProviderInCurrentTab);
  initExtensionPanel();
  updateCompanionProviderControls();
  document.getElementById("waiverPos")?.addEventListener("change", renderWaiversTab);
  document.getElementById("waiverChartMode")?.addEventListener("change", renderWaiversTab);
  document.getElementById("analyticsPos")?.addEventListener("change", () => { updateAnalyticsDropdownOptions(); drawSingleAnalyticsChart(); });
  ["cardsShow", "cardsSort", "cardsTeam"].forEach(id => document.getElementById(id)?.addEventListener("change", () => { playerCards.limit = 24; renderPlayerCards(); }));
  document.getElementById("cardsTabs")?.addEventListener("click", event => { const tab = event.target.closest("[data-cards-view]"); if (tab) ensurePlayerCards(tab.dataset.cardsView); });
  document.getElementById("cardsTabs")?.addEventListener("keydown", event => {
    const tabs = [...event.currentTarget.querySelectorAll("[data-cards-view]")], at = tabs.indexOf(event.target);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (at < 0 || next === undefined) return;
    event.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    ensurePlayerCards(tab.dataset.cardsView);
    tab.focus();
  });
  document.getElementById("cardsLayout")?.addEventListener("click", event => { const button = event.target.closest("[data-cards-layout]"); if (button) { Object.assign(playerCards, { layout: button.dataset.cardsLayout, limit: 24 }); renderPlayerCards(); } });
  document.getElementById("cardsResults")?.addEventListener("click", event => { if (event.target.closest("[data-cards-more]")) { playerCards.limit += 24; renderPlayerCards(); } });
  // A game's cards are drawn when it is opened, so the Teams tab stays light on phones.
  document.getElementById("cardsResults")?.addEventListener("toggle", event => { if (event.target.open && event.target.dataset.game) fillCardGame(event.target); }, true);
  document.addEventListener("ffo:gameday-data", renderPlayerCards);
  document.getElementById("weeklyMatchupPosition")?.addEventListener("change", renderWeeklyMatchups);
  document.getElementById("weeklyMatchupScope")?.addEventListener("change", renderWeeklyMatchups);
  document.getElementById("weeklyMatchupProjection")?.addEventListener("change", renderWeeklyMatchups);
  document.getElementById("weeklyMatchupResults")?.addEventListener("click", event => {
    const button = event.target.closest("[data-matchup-compare]");
    if (!button) return;
    const player = state.players[button.dataset.matchupCompare];
    const manager = state.managers[Number(document.getElementById("teamSelect").value || 0)];
    const alternative = getPlannerRosterIds(manager || {}).map(id => state.players[id]).filter(other => other && other.id !== player.id &&
      other.position === player.position).sort((a, b) => b.projectedPoints - a.projectedPoints)[0];
    openPlayerComparison(player.id, alternative?.id || "");
    ensureWeeklyMatchups();
  });
  document.getElementById("analyticsGraphSelect")?.addEventListener("change", drawSingleAnalyticsChart);
  const analyticsCanvas = document.getElementById("analyticsCanvasSingle");
  ["pointermove", "pointerdown"].forEach(type => analyticsCanvas?.addEventListener(type, showAnalyticsTip));
  analyticsCanvas?.addEventListener("pointerleave", event => { if (event.pointerType === "mouse") showAnalyticsTip(null); });
  document.getElementById("analyticsSortKey")?.addEventListener("change", () => { analyticsSortDir = -1; drawSingleAnalyticsChart(); });
  document.getElementById("toggleAnalyticsFormulaBtn")?.addEventListener("click", () => {
    const el = document.getElementById("analyticsFormulaCard");
    if (el) el.style.display = el.style.display === "none" ? "flex" : "none";
  });
  document.getElementById("toggleTradeFormulaBtn")?.addEventListener("click", () => {
    const el = document.getElementById("tradeFormulaBox");
    if (el) el.style.display = el.style.display === "none" ? "block" : "none";
  });
  document.getElementById("sosPos")?.addEventListener("change", renderSosTab);
  document.getElementById("sosScope")?.addEventListener("change", renderSosTab);
  document.getElementById("sosSort")?.addEventListener("change", renderSosTab);
  document.getElementById("playoffView")?.addEventListener("change", event => {
    state.playoffView = event.target.value;
    renderPlayoffBracketTab();
  });
  document.querySelectorAll(".bracket-seed-btn").forEach(button => button.addEventListener("click", () => {
    state.bracketSeedMode = button.dataset.bracketSeed;
    state.bracketOverrides = {};
    renderPlayoffBracketTab();
  }));
  document.getElementById("resetBracketBtn")?.addEventListener("click", () => { state.bracketOverrides = {}; renderPlayoffBracketTab(); });
  document.getElementById("runPlayoffForecast")?.addEventListener("click", () => runPlayoffForecast({ fresh: true }));
  document.getElementById("simTeamA")?.addEventListener("change", () => { rememberSimTeamA(); pairSimWithScheduledOpponent(); renderMatchupSim(); });
  document.getElementById("simWeek")?.addEventListener("change", event => {
    const main = document.getElementById("weekSelect");
    if (!main || main.value === event.target.value) return;
    main.value = event.target.value;
    main.dispatchEvent(new Event("change"));
  });
  document.querySelectorAll(".sim-lineup-btn").forEach(button => button.addEventListener("click", () => {
    simLineupMode = button.dataset.simLineup;
    document.querySelectorAll(".sim-lineup-btn").forEach(item => {
      item.classList.toggle("active", item === button);
      item.setAttribute("aria-pressed", String(item === button));
    });
    renderMatchupSim();
  }));
  document.getElementById("simTeamB")?.addEventListener("change", renderMatchupSim);
  document.getElementById("shareBtn")?.addEventListener("click", async () => {
    const u = document.getElementById("usernameInput")?.value.trim() || "";
    const provider = document.getElementById("providerSelect")?.value || "";
    const base = (location.origin && location.origin !== "null")
      ? `${location.origin}${location.pathname}`
      : location.href.split("?")[0].replace(/\/$/, "");
    const identifier = provider === "espn" ? "league" : "user";
    const sourceQuery = provider ? `provider=${provider}&${u ? `${identifier}=${encodeURIComponent(u)}&` : ""}` : "";
    // A link pins a week only when it is not the current one, so it still opens on the right week later.
    const url = `${base}?${sourceQuery}${state.week === getLiveNflWeek() ? "" : `week=${state.week}`}`.replace(/[?&]$/, "");

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const helper = document.createElement("textarea");
        helper.value = url;
        helper.setAttribute("readonly", "");
        helper.style.position = "fixed";
        helper.style.top = "-9999px";
        document.body.appendChild(helper);
        helper.select();
        try { document.execCommand("copy"); } catch {}
        helper.remove();
      }
      setStatus("Shareable link copied to clipboard!");
    } catch {
      const src = window.open("", "_blank", "noopener,noreferrer");
      if (src) {
        src.document.write(`<pre>${url}</pre>`);
        src.document.close();
      }
      setStatus("Share link ready — copy it from the popup window.");
    }
  });
  window.addEventListener("resize", () => { drawPowerChart(); drawWaiverChart(); drawSingleAnalyticsChart(); });
}

const WORKSPACE_SNAPSHOT_KEY = "resume";

function workspaceDatabase(action, value, key = WORKSPACE_SNAPSHOT_KEY) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("FantasyFrontOfficeWorkspaceV1", 1);
    let unavailable = false;
    request.onupgradeneeded = () => request.result.createObjectStore("snapshots");
    request.onerror = () => reject(new Error(`Workspace storage could not open: ${request.error?.message || "browser storage unavailable"}`));
    request.onblocked = () => {
      unavailable = true;
      reject(new Error("Workspace storage is blocked by another tab. Close other app tabs and retry."));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (unavailable) { db.close(); return; }
      const transaction = db.transaction("snapshots", action === "read" ? "readonly" : "readwrite");
      const store = transaction.objectStore("snapshots");
      const operation = action === "read" ? store.get(key) :
        action === "remove" ? store.delete(key) : store.put(value, key);
      if (action === "restore") store.delete(RELOAD_WORKSPACE_KEY);
      transaction.oncomplete = () => { db.close(); resolve(operation.result); };
      transaction.onabort = () => { db.close(); reject(new Error(`Workspace storage did not commit: ${transaction.error?.message || "transaction aborted"}`)); };
    };
  });
}

const RELOAD_WORKSPACE_KEY = "last-session";
const WORKSPACE_SELECTION_KEY = "fantasy-front-office:reload-selection:v1";
const CONNECTION_FIELDS_KEY = "fantasy-front-office:connection-fields:v1";
let resumingReloadWorkspace = false;
let reloadWorkspaceWrite = Promise.resolve();

function readConnectionFields() {
  const raw = localStorage.getItem(CONNECTION_FIELDS_KEY);
  if (!raw) return { provider: "", accounts: {} };
  const saved = JSON.parse(raw);
  if (!saved || !["", "sleeper", "espn", "yahoo"].includes(saved.provider) ||
      !saved.accounts || typeof saved.accounts !== "object" || Array.isArray(saved.accounts) ||
      Object.entries(saved.accounts).some(([provider, value]) => !["sleeper", "espn"].includes(provider) ||
        typeof value !== "string" || value.length > 2000)) {
    throw new Error("Saved connection fields have an invalid format.");
  }
  return saved;
}

function renderOnboardingCard(container) {
  if (container.querySelector("[data-open-connections]")) return;
  container.innerHTML = `<div class="onboard">
    <h3>Every league you play in, one front office.</h3>
    <p>Enter your Sleeper username for lineups, waivers, trades and Gameday in one place. Free, no sign-up.</p>
    <p class="onboard-trust">Read-only. No password. We cannot change your lineup or submit claims.</p>
    <button type="button" class="btn-builder-action" data-open-connections>Connect leagues</button>
    <p class="comparison-note">Connect your league to use lineup, waiver and trade tools, live multi-league scores and playoff simulations.</p>
  </div>`;
}

function rememberConnectionFields() {
  if (new URLSearchParams(location.search).get("resume") === "0") return;
  try {
    const saved = readConnectionFields();
    const provider = document.getElementById("providerSelect").value;
    if (provider === "sleeper" || provider === "espn") saved.accounts[provider] = document.getElementById("usernameInput").value;
    if (Object.values(saved.accounts).some(value => value.length > 2000)) throw new Error("Account field exceeds the 2,000-character storage limit.");
    saved.provider = provider;
    localStorage.setItem(CONNECTION_FIELDS_KEY, JSON.stringify(saved));
  } catch (error) {
    reportReloadWorkspaceError(`Account fields could not be saved on this browser: ${error.message}`);
  }
}

function restoreConnectionInput(restoreProvider = false) {
  if (new URLSearchParams(location.search).get("resume") === "0") return;
  try {
    const saved = readConnectionFields();
    const provider = document.getElementById("providerSelect");
    if (restoreProvider) provider.value = FFOProviders.pick(saved.provider);
    document.getElementById("usernameInput").value = saved.accounts[provider.value] ??
      (provider.value === "espn" && state.activeLeague?.provider === "espn" ? state.activeLeague.leagueId : "");
    updateProviderControls();
  } catch (error) {
    reportReloadWorkspaceError(`Account fields could not be restored on this browser: ${error.message}`);
  }
}

function reportReloadWorkspaceError(message) {
  const banner = document.getElementById("workspaceSnapshotBanner");
  banner.textContent = message;
  banner.hidden = false;
}

// A picked week survives a reload, but not closing the site or coming back the next day.
const CHOSEN_WEEK_KEY = "fantasy-front-office:chosen-week:v1";

function rememberChosenWeek(week) {
  try {
    if (week === null) sessionStorage.removeItem(CHOSEN_WEEK_KEY);
    else sessionStorage.setItem(CHOSEN_WEEK_KEY, JSON.stringify({ week, at: Date.now() }));
  } catch { /* the week just will not survive a reload */ }
}

function readChosenWeek() {
  try {
    const chosen = JSON.parse(sessionStorage.getItem(CHOSEN_WEEK_KEY));
    return chosen && Date.now() - chosen.at < 12 * 3600000 ? parseNflWeek(chosen.week) : null;
  } catch { return null; }
}

function rememberWorkspaceSelection() {
  if (connectionSyncBusy || resumingReloadWorkspace || new URLSearchParams(location.search).get("resume") === "0" || !state.activeLeague || state.activeLeague.isDemo) return;
  const manager = state.managers[Number(document.getElementById("teamSelect").value)];
  if (!manager) return;
  try {
    localStorage.setItem(WORKSPACE_SELECTION_KEY, JSON.stringify({
      leagueKey: getLeagueRecordsKey(), rosterId: String(manager.rosterId),
      tab: document.querySelector(".tab-page.active")?.id || "tab-inbox", week: state.week
    }));
  } catch (error) {
    reportReloadWorkspaceError(`Reload selection could not be saved: ${error.message}`);
  }
}

function saveReloadWorkspace() {
  if (connectionSyncBusy || resumingReloadWorkspace || new URLSearchParams(location.search).get("resume") === "0" || !state.activeLeague || state.activeLeague.isDemo || !state.managers.length) return;
  rememberWorkspaceSelection();
  let backup;
  try { backup = buildWorkspaceBackup({ activePlayersOnly: true }); } catch (error) {
    reportReloadWorkspaceError(`Automatic reload snapshot could not be saved: ${error.message}`);
    return Promise.resolve(false);
  }
  reloadWorkspaceWrite = reloadWorkspaceWrite.then(async () => {
    await workspaceDatabase("write", backup, RELOAD_WORKSPACE_KEY);
    return true;
  }).catch(error => {
    reportReloadWorkspaceError(`Automatic reload snapshot could not be saved: ${error.message}`);
    return false;
  });
  return reloadWorkspaceWrite;
}

function forgetReloadWorkspace() {
  try { localStorage.removeItem(WORKSPACE_SELECTION_KEY); } catch (error) {
    reportReloadWorkspaceError(`Reload selection could not be cleared: ${error.message}`);
  }
  reloadWorkspaceWrite = reloadWorkspaceWrite.then(() => workspaceDatabase("remove", undefined, RELOAD_WORKSPACE_KEY)).catch(error => {
    reportReloadWorkspaceError(`Automatic reload snapshot could not be cleared: ${error.message}`);
  });
}

async function resumeReloadWorkspace(backup) {
  resumingReloadWorkspace = true;
  try {
    let selection;
    const text = localStorage.getItem(WORKSPACE_SELECTION_KEY);
    if (text) {
      selection = JSON.parse(text);
      if (selection.leagueKey !== getLeagueRecordsKey(backup.snapshot.activeLeague)) selection = null;
    }
    const linkedWeek = parseNflWeek(new URLSearchParams(location.search).get("week"));
    if (linkedWeek !== null) backup.snapshot.week = linkedWeek;
    else if (readChosenWeek() !== null) backup.snapshot.week = readChosenWeek();
    else if (selection && parseNflWeek(selection.week)) backup.snapshot.week = selection.week;
    const index = selection ? backup.snapshot.managers.findIndex(manager => String(manager.rosterId) === selection.rosterId) : -1;
    if (index >= 0) backup.ui.teamIndex = index;
    if (selection && /^tab-[a-z-]+$/.test(selection.tab) && document.getElementById(selection.tab)?.classList.contains("tab-page")) backup.ui.tab = selection.tab;
    applyWorkspaceSnapshot(structuredClone(backup));
    document.documentElement.classList.remove("league-booting");
    if (backup.snapshot.provider !== "yahoo" && !backup.snapshot.activeLeague.isDemo) await withLoadStrip("Showing your saved league. Updating it now...", async () => {
      try {
        // A saved week is only where the last visit ended, so move on to the current NFL week.
        // Keep it for a linked week, or one picked since this tab opened.
        state.weekSelectionExplicit = linkedWeek !== null || readChosenWeek() !== null;
        await initApp(true, false, true);
        const account = document.getElementById("usernameInput").value.trim();
        if (account) {
          const synced = await syncUserAccount({
            leagueKey: getLeagueRecordsKey(backup.snapshot.activeLeague),
            season: backup.snapshot.activeLeague.season
          });
          if (!synced) throw new Error(state.dataErrors.account || "The saved account could not be synced.");
        } else {
          if (state.activeLeague.provider === "espn") {
            state.activeLeague.espnData = await fetchEspnLeague(state.activeLeague.leagueId, state.activeLeague.season);
          }
          await loadLeague(0);
        }
        const selectedRoster = String(backup.snapshot.managers[backup.ui.teamIndex].rosterId);
        const teamIndex = state.managers.findIndex(manager => String(manager.rosterId) === selectedRoster);
        document.getElementById("teamSelect").value = String(teamIndex >= 0 ? teamIndex : 0);
        document.getElementById("teamSelect").dispatchEvent(new Event("change"));
        activateTab(navChoice || backup.ui.tab);
      } catch (error) {
        applyWorkspaceSnapshot(structuredClone(backup));
        state.weekSelectionExplicit = linkedWeek !== null || readChosenWeek() !== null;
        const banner = document.getElementById("workspaceSnapshotBanner");
        banner.textContent += ` Current provider refresh failed: ${error.message}`;
      }
    });
  } finally { resumingReloadWorkspace = false; }
}

function leaveWorkspaceSnapshot() {
  if (state.workspaceSnapshot) leagueRecordsCache.clear();
  state.workspaceSnapshot = "";
  const banner = document.getElementById("workspaceSnapshotBanner");
  if (banner) banner.hidden = true;
}

// The reload snapshot is written on every team, week and league change, so it leaves out the thousands of
// retired and unsigned players that the next sync loads again. Backup files keep everyone.
function keepActivePlayers(snapshot) {
  const kept = new Set(snapshot.managers.flatMap(manager => [...(manager.players || []), ...(manager.starters || []), ...(manager.reserve || []), ...(manager.taxi || [])]).map(String));
  for (const [id, player] of Object.entries(snapshot.players)) if (player.isCurrentNfl || player.isPick || player.yahooId) kept.add(id);
  const pick = source => Object.fromEntries(Object.entries(source).filter(([id]) => kept.has(id)));
  return { ...snapshot, players: pick(snapshot.players), rawProj: pick(snapshot.rawProj), rawStats: pick(snapshot.rawStats) };
}

function buildWorkspaceBackup({ activePlayersOnly = false } = {}) {
  if (!state.activeLeague || !state.managers.length) throw new Error("Connect a league before saving a workspace.");
  const snapshot = Object.fromEntries([
    "season", "week", "provider", "managers", "players", "rawProj", "rawStats",
    "currentMatchups", "currentMatchupsKey", "currentMatchupsCheckedAt", "livePlayerPoints", "portfolioRosterSelections", "dataFreshness", "dataErrors"
  ].map(key => [key, state[key]]));
  snapshot.activeLeague = Object.fromEntries([
    "provider", "isDemo", "leagueId", "name", "season", "totalTeams", "leagueType", "draftRounds",
    "playoffTeams", "playoffWeekStart", "playoffSeedType", "playoffRoundType", "rosterPositions", "scoringSettings",
    "tradeDeadlineWeek", "tradeDeadlineAt", "tradesOff", "seasonDone"
  ].filter(key => state.activeLeague[key] !== undefined).map(key => [key, state.activeLeague[key]]));
  const backup = {
    format: "fantasy-front-office-workspace", version: 1, savedAt: new Date().toISOString(),
    snapshot: activePlayersOnly ? keepActivePlayers(snapshot) : snapshot,
    ui: {
      teamIndex: Number(document.getElementById("teamSelect").value),
      tab: document.querySelector(".tab-page.active")?.id || "tab-inbox",
      planner: {
        weeks: Number(document.getElementById("plannerWeeks").value),
        holdInjuries: true,
        search: document.getElementById("plannerSearch").value,
        addId: document.getElementById("plannerAdd").value, dropId: document.getElementById("plannerDrop").value
      }
    },
    storage: FFOWorkspace.captureStorage(localStorage),
    careerHistory: careerHistoryCache.get(getLeagueRecordsKey()) || null,
    records: leagueRecordsCache.get(getLeagueRecordsKey()) || { games: [], source: "No completed results saved", coverage: "No completed results saved.", errors: [] }
  };
  return FFOWorkspace.parseBackup(JSON.stringify(backup));
}

function applyWorkspaceSnapshot(backup) {
  FFOWorkspace.validateBackup(backup);
  if (!backup.snapshot.activeLeague.isDemo && !window.FFOUsage?.isAllowed()) throw new Error("Usage agreement and US eligibility are required to reopen a saved league. Local plans have not been deleted.");
  Object.assign(state, backup.snapshot);
  state.currentMatchupsKey = backup.snapshot.currentMatchupsKey || "";
  state.currentMatchupsCheckedAt = backup.snapshot.currentMatchupsCheckedAt || 0;
  state.leagues = [state.activeLeague];
  state.userId = "";
  state.workspaceSnapshot = backup.savedAt;
  state.weekSelectionExplicit = true;
  state.gameDayByTeam = {};
  state.gameDayScheduleAvailable = false;
  state.gameDayScheduleKey = "";
  state.dataFreshness.schedule = 0;
  state.dataErrors.schedule = "Saved workspace: reconnect to verify the current NFL schedule.";
  plannerScheduleSources.clear();
  portfolioState.rostersByLeague.clear();
  portfolioState.rostersByLeague.set(`${state.activeLeague.provider}:${state.activeLeague.leagueId}`, state.managers.map(manager => ({
    teamId: String(manager.rosterId), ownerId: String(manager.ownerId || ""), name: manager.teamName,
    players: manager.players, starters: manager.starters, rosterPositions: state.activeLeague.rosterPositions,
    scoringSettings: state.activeLeague.scoringSettings, waiverPriority: manager.waiverPriority || null
  })));
  leagueRecordsCache.clear();
  leagueRecordsCache.set(getLeagueRecordsKey(), backup.records);
  careerHistoryCache.clear();
  if (backup.careerHistory) careerHistoryCache.set(getLeagueRecordsKey(), { ...backup.careerHistory, snapshot: true });
  ESPN_PLAYER_TO_INTERNAL_ID.clear();
  Object.values(state.players).forEach(player => { if (player.espnId) ESPN_PLAYER_TO_INTERNAL_ID.set(String(player.espnId), player.id); });
  rebuildPlayerTeamIndex();
  refreshSeasonDerivedState(state.activeLeague.season);
  recomputeDynamicDvpRanks();
  document.getElementById("providerSelect").value = state.provider;
  updateProviderControls();
  restoreConnectionInput();
  document.getElementById("leagueSelect").innerHTML = `<option value="0">${draftEscapeHtml(state.activeLeague.name)}</option>`;
  ["teamSelect", "tradeTeamA", "tradeTeamB", "simTeamA", "simTeamB"].forEach(id => {
    const select = document.getElementById(id);
    select.innerHTML = state.managers.map((manager, index) => `<option value="${index}">${draftEscapeHtml(manager.teamName)}</option>`).join("");
    select.value = String(backup.ui.teamIndex);
  });
  const weekSelect = document.getElementById("weekSelect");
  weekSelect.innerHTML = Array.from({ length: 18 }, (_, index) => `<option value="${index + 1}">Week ${index + 1}</option>`).join("");
  weekSelect.value = String(state.week);
  faabState.loadedKey = "";
  draftState.loadedSessionKey = "";
  playerAlertState.loaded = false;
  rosterPlannerContext = "";
  gmInboxContext = "";
  recalcAllPlayers();
  renderAllViews(backup.ui.teamIndex);
  const planner = backup.ui.planner;
  document.getElementById("plannerWeeks").value = String(planner.weeks);
  document.getElementById("plannerHoldInjuries").checked = true;
  document.getElementById("plannerSearch").value = planner.search;
  renderRosterPlanner();
  const add = document.getElementById("plannerAdd");
  if (planner.addId && ![...add.options].some(option => option.value === planner.addId) && state.players[planner.addId]) {
    const option = document.createElement("option");
    option.value = planner.addId; option.textContent = state.players[planner.addId].name;
    add.appendChild(option);
  }
  add.value = planner.addId;
  document.getElementById("plannerDrop").value = planner.dropId;
  renderRosterPlanner(false);
  activateTab(document.querySelector(`.nav-btn[data-tab="${backup.ui.tab}"]`) ? backup.ui.tab : "tab-roster");
  const banner = document.getElementById("workspaceSnapshotBanner");
  banner.textContent = `Saved league / ${new Date(backup.savedAt).toLocaleString()}. This is a snapshot, not live data. Reconnect or re-import to update.`;
  banner.hidden = false;
  updateDynamicSeasonLabels();
  renderDataFreshness();
  setStatus(`Ready | Saved workspace / ${state.activeLeague.name} / Week ${state.week}`);
}

let connectedBetaPaused = false;
function updateConnectedBetaGate() {
  const connecting = document.getElementById("tab-connect")?.classList.contains("active");
  const paused = connectedBetaPaused || (!connecting && Boolean(state.activeLeague && !state.activeLeague.isDemo && !window.FFOUsage?.isAllowed()));
  document.documentElement.classList.toggle("usage-beta-paused", paused);
  const gate = document.getElementById("usageAccessGate");
  if (gate) gate.hidden = !paused;
}

function showConnectedBetaGate() {
  connectedBetaPaused = true;
  let gate = document.getElementById("usageAccessGate");
  if (!gate) {
    gate = document.createElement("section");
    gate.id = "usageAccessGate";
    gate.className = "usage-access-gate";
    gate.setAttribute("aria-label", "Usage agreement required");
    gate.innerHTML = '<h2>Accept the usage agreement to sync</h2><p>Real league syncing and connected tools require limited usage measurement for this US-only beta, ages 18+. Your saved leagues and plans remain on this device.</p><div class="usage-connect" data-usage-connect></div><button type="button" class="btn-builder-action" data-usage-continue disabled>Continue to league</button><button type="button" class="btn-builder-action" data-open-connections>Open connection setup</button><a href="/tools">Explore the public tool guides</a>';
    gate.querySelector("[data-usage-continue]").addEventListener("click", async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        if (!await window.FFOUsage.requireConnectionAccess({ refresh: true })) return;
        connectedBetaPaused = false;
        updateConnectedBetaGate();
        await reloadWorkspaceWrite;
        await finishBootWorkspace();
        if (!state.activeLeague) {
          const provider = document.getElementById("providerSelect").value;
          const file = document.getElementById("yahooImportFile").files?.[0];
          if (provider === "yahoo" && file) await importYahooRosterFile(file);
          else if (["sleeper", "espn"].includes(provider) && document.getElementById("usernameInput").value.trim()) await syncUserAccount();
        }
      } finally { button.disabled = !window.FFOUsage.isAllowed(); }
    });
    document.getElementById("mainContent").prepend(gate);
  }
  window.FFOUsage?.mountConnectionChoices();
  updateConnectedBetaGate();
  setStatus(window.FFOUsage?.accessMessage() || "Connected access is unavailable. Try reloading; local plans remain saved.");
}

async function requestConnectedBetaAccess(allowAgreement = false) {
  const allowed = await (allowAgreement ? window.FFOUsage?.requireConnectionAccess() : window.FFOUsage?.checkAccess());
  if (!allowed) showConnectedBetaGate();
  else {
    connectedBetaPaused = false;
    updateConnectedBetaGate();
  }
  return Boolean(allowed);
}

document.addEventListener("ffo:usage-access", event => {
  if (event.detail.allowed) {
    if (state.activeLeague) connectedBetaPaused = false;
    updateConnectedBetaGate();
  } else if (!state.activeLeague?.isDemo && (state.activeLeague || window.FFOGameday?.data)) {
    if (!connectedBetaPaused) saveReloadWorkspace();
    if (!document.getElementById("tab-connect").classList.contains("active")) showConnectedBetaGate();
  } else if (event.detail.requested) showConnectedBetaGate();
});

async function bootWorkspace() {
  let params = new URLSearchParams(location.search);
  if (FFOProviders.isPaused(params.get("provider"))) {
    // An old link to a paused provider: say so, then open the site as if the link had not named a league.
    pausedProvider = params.get("provider");
    const url = new URL(location.href);
    ["provider", "league", "user"].forEach(key => url.searchParams.delete(key));
    history.replaceState(null, "", url);
    params = url.searchParams;
  }
  if (["sleeper", "espn", "yahoo"].includes(params.get("provider"))) {
    document.getElementById("providerSelect").value = params.get("provider");
    restoreConnectionInput();
  } else if (!params.has("user") && !params.has("league")) restoreConnectionInput(true);
  prepareWelcomeShell();
  if (params.has("user") || params.has("league")) {
    if (!await requestConnectedBetaAccess()) return;
    await initApp(false, false, true);
    return;
  }
  if (params.get("resume") === "0") return;
  let backup;
  let reloadBackup;
  try {
    reloadBackup = await workspaceDatabase("read", undefined, RELOAD_WORKSPACE_KEY);
    backup = reloadBackup || await workspaceDatabase("read");
    if (backup) FFOWorkspace.validateBackup(backup);
  } catch (error) {
    const message = `Saved league could not resume: ${error.message} The saved copy has not been deleted. Reconnect your provider to load your league.`;
    const banner = document.getElementById("workspaceSnapshotBanner");
    banner.textContent = message; banner.hidden = false;
    prepareWelcomeShell();
    banner.textContent = message; banner.hidden = false;
    return;
  }
  if (backup && !backup.snapshot.activeLeague.isDemo && FFOProviders.isPaused(backup.snapshot.provider)) {
    // The saved copy stays in storage, so it opens again if this provider returns.
    pausedProvider = backup.snapshot.provider;
    prepareWelcomeShell();
    return;
  }
  if (backup && params.has("provider") && params.get("provider") !== backup.snapshot.provider) {
    prepareWelcomeShell();
    return;
  }
  if (backup) {
    if (!backup.snapshot.activeLeague.isDemo && !await requestConnectedBetaAccess()) return;
    const linkedWeek = parseNflWeek(params.get("week"));
    if (linkedWeek !== null) backup.snapshot.week = linkedWeek;
    try {
      if (reloadBackup) await resumeReloadWorkspace(backup);
      else applyWorkspaceSnapshot(backup);
    } catch (error) {
      const message = `Saved league could not render: ${error.message}. Your saved copy and plans were retained. Reconnect your provider to recover.`;
      const banner = document.getElementById("workspaceSnapshotBanner");
      banner.textContent = message; banner.hidden = false;
      activateTab("tab-inbox");
      setStatus("Saved workspace needs attention.");
    }
    return;
  }
  prepareWelcomeShell();
}

const TOOL_DEEP_LINKS = Object.freeze({
  inbox: "tab-inbox", gameday: "tab-intel", connect: "tab-connect", roster: "tab-roster", lineup: "tab-opt", schedule: "tab-planner",
  waivers: "tab-waiver", trade: "tab-trade", standings: "tab-standings", matchup: "tab-matchup", playoffs: "tab-bracket",
  players: "tab-analytics", compare: "tab-compare", cards: "tab-cards", backfields: "tab-cards", downfield: "tab-cards", sos: "tab-sos", draft: "tab-draft", grades: "tab-grades",
  power: "tab-power", records: "tab-records", history: "tab-records", wrapped: "tab-wrapped", draftreport: "tab-report"
});

function applyToolDeepLink() {
  if (new URLSearchParams(location.search).get("tool") === "recap" && state.activeLeague) {
    if (activateTab("tab-newsletter")) {
      renderGMInbox();
      Promise.all([loadLeagueRecords(), window.FFOGameday?.ensureData()]).then(() => setTimeout(() => {
        if (document.getElementById("tab-inbox").classList.contains("active")) document.getElementById("inboxRecap").scrollIntoView();
      }, 300));
    }
    return;
  }
  const tool = new URLSearchParams(location.search).get("tool"), tabId = TOOL_DEEP_LINKS[tool];
  if (!tabId || !document.querySelector(`.nav-btn[data-tab="${tabId}"]`)) return;
  if (!state.activeLeague && tabId !== "tab-connect" && !PUBLIC_TOOLS.has(tabId)) {
    activateTab("tab-connect");
    const name = getToolName(tabId);
    setStatus(`Connect a league to open ${name}. We will take you there after syncing.`);
    return;
  }
  activateTab(tabId);
  if (tabId === "tab-cards") ensurePlayerCards({ backfields: "RB", downfield: "WR" }[tool]);
}

function finishBootWorkspace() {
  bootingWorkspace = true;
  return bootWorkspace().finally(() => {
    bootingWorkspace = false;
    document.documentElement.classList.remove("league-booting");
    if (navChoice && !connectionSyncBusy) openNavChoice();
    else if (!navChoice) applyToolDeepLink();
    renderConnectionLayout();
  });
}

let lastInboxSweep = Date.now();
function refreshVisibleFreshness() {
  if (document.hidden) return;
  checkRosterChanges(ROSTER_REOPEN_MS);
  refreshLiveScores();
  renderDecisionDataStatus();
  const now = Date.now();
  const expired = Object.values(readGmFeedback()).some(record => record.status === "snoozed" && record.snoozedUntil > lastInboxSweep && record.snoozedUntil <= now);
  lastInboxSweep = now;
  if (expired && document.getElementById("tab-inbox")?.classList.contains("active")) renderGMInbox();
}
document.addEventListener("visibilitychange", refreshVisibleFreshness);
setInterval(refreshVisibleFreshness, 60000);
// Runs apart from the check above because alerts also need it while the page is hidden.
document.addEventListener("visibilitychange", refreshLiveInputs);
setInterval(refreshLiveInputs, 60000);

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => { initMonetization(); bindControlEvents(); finishBootWorkspace(); });
} else {
  initMonetization();
  bindControlEvents();
  finishBootWorkspace();
}