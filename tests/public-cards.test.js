const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const app = read("app.js"), html = read("index.html");
const source = (start, end) => app.slice(app.indexOf(start), app.indexOf(end, app.indexOf(start)) + end.length);

function openLink(tool, activeLeague = null) {
  const opened = [], loaded = [];
  const context = vm.createContext({
    URLSearchParams, location: { search: `?tool=${tool}` }, state: { activeLeague }, setStatus() {},
    document: { querySelector: () => ({ textContent: "Tool" }) },
    activateTab: id => opened.push(id), ensurePlayerCards: view => loaded.push(view)
  });
  vm.runInContext(`${source("const TOOL_FAMILIES", "];\n")}\n${source("const getViewName", ";\n")}\n${source("function getToolName", "\n}\n")}\n${source("const PUBLIC_TOOLS", ";")}\n${source("const TOOL_DEEP_LINKS", "});")}\n${source("function applyToolDeepLink", "\n}\n")}\napplyToolDeepLink();`, context);
  return { opened, loaded };
}

test("card links open without a league, and tools that need one still ask for it", () => {
  assert.deepEqual(openLink("downfield"), { opened: ["tab-cards"], loaded: ["WR"] });
  assert.deepEqual(openLink("backfields"), { opened: ["tab-cards"], loaded: ["RB"] });
  assert.deepEqual(openLink("waivers"), { opened: ["tab-connect"], loaded: [] });
  assert.deepEqual(openLink("gameday"), { opened: ["tab-connect"], loaded: [] });
});

test("the cards are offered on the connect page and point back to themselves after connecting", () => {
  assert.ok(html.includes('data-open-tool="tab-cards"'));
  assert.match(html, /id="cardsConnect"[^>]*hidden>[\s\S]*?data-open-connections data-return-tool="tab-cards"/);
  assert.doesNotMatch(html + app, /tab-backfields|tab-downfield/, "The two older pages are gone; their links open the new one.");
});
