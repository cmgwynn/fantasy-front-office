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
    activateTab: id => opened.push(id), ensureCardTool: id => loaded.push(id)
  });
  vm.runInContext(`${source("const TOOL_FAMILIES", "];\n")}\n${source("const getViewName", ";\n")}\n${source("function getToolName", "\n}\n")}\n${source("const PUBLIC_TOOLS", ";")}\n${source("const TOOL_DEEP_LINKS", "});")}\n${source("function applyToolDeepLink", "\n}\n")}\napplyToolDeepLink();`, context);
  return { opened, loaded };
}

test("card links open without a league, and tools that need one still ask for it", () => {
  assert.deepEqual(openLink("downfield"), { opened: ["tab-downfield"], loaded: ["tab-downfield"] });
  assert.deepEqual(openLink("backfields"), { opened: ["tab-backfields"], loaded: ["tab-backfields"] });
  assert.deepEqual(openLink("waivers"), { opened: ["tab-connect"], loaded: [] });
  assert.deepEqual(openLink("gameday"), { opened: ["tab-connect"], loaded: [] });
});

test("both cards are offered on the connect page and each points back to itself after connecting", () => {
  for (const [prefix, tab] of [["backfield", "tab-backfields"], ["downfield", "tab-downfield"]]) {
    assert.ok(html.includes(`data-open-tool="${tab}"`));
    assert.match(html, new RegExp(`id="${prefix}Connect"[^>]*hidden>[\\s\\S]*?data-open-connections data-return-tool="${tab}"`));
  }
});
