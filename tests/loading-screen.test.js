const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const app = read("app.js"), css = read("styles.css"), html = read("index.html");

test("a menu click during a sync is kept and opened when the sync ends", () => {
  const clicked = [], note = {};
  const document = {
    documentElement: { classList: { toggle() {} } },
    getElementById: id => id === "mainContent" ? {} : null,
    querySelector: selector => selector.includes("data-load-next") ? note : { textContent: "Standings", click: () => clicked.push(selector) },
    querySelectorAll: () => []
  };
  const context = vm.createContext({ document });
  vm.runInContext(app.slice(app.indexOf("const TOOL_FAMILIES"), app.indexOf("\nfunction renderToolFamily(")) +
    app.slice(app.indexOf("const LOAD_STEPS"), app.indexOf("\nfunction setLoadProgress(")) +
    "\nvar connectionSyncBusy = true;", context);
  context.rememberNavChoice("tab-standings");
  assert.match(note.textContent, /Standings opens as soon as/);
  assert.equal(clicked.length, 0);
  context.connectionSyncBusy = false;
  context.openNavChoice();
  assert.equal(clicked.length, 1);
  context.openNavChoice();
  assert.equal(clicked.length, 1, "A kept click opens once.");
  context.rememberNavChoice("tab-opt");
  context.openNavChoice();
  assert.equal(clicked.length, 1, "Clicks outside a sync are not kept.");
});

test("the menu stays clickable while a league syncs", () => {
  assert.doesNotMatch(css, /connection-syncing[^{]*\.sidebar[^{]*\{[^}]*pointer-events:\s*none/);
});

test("the opening screen has a way out if the app never loads", () => {
  assert.match(html, /id="bootStatus"/);
  assert.match(html, /setTimeout\(\(\) => document\.documentElement\.classList\.remove\("league-booting"\)/);
});

test("league loads do not run the trade finder or trade database while they are hidden", () => {
  const views = app.slice(app.indexOf("function renderAllViews("), app.indexOf("\nfunction bindControlEvents("));
  assert.doesNotMatch(views, /\brenderTrade(?:Finder|Database)\(/);
});
