const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const app = read("app.js");
const html = read("index.html");
const start = app.indexOf("const PHONE_FOLDS_KEY");
const source = app.slice(start, app.indexOf("const PHONE_WAIVER_ROWS"));

function load(phone, saved = null) {
  const store = new Map(saved === null ? [] : [["fantasy-front-office:phone-folds:v1", saved]]);
  const listeners = {};
  const fold = { open: true, dataset: { phoneFold: "rooting" } };
  const layout = { matches: phone, addEventListener: (_, run) => { listeners.change = run; } };
  const context = vm.createContext({
    matchMedia: () => layout, localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
    document: { querySelectorAll: () => [fold], addEventListener: (type, run) => { listeners[type] = run; } }
  });
  vm.runInContext(source, context);
  context.setupPhoneFolds();
  return { context, fold, layout, listeners, store };
}
const tap = ({ listeners, fold }) => listeners.click({ target: { closest: () => ({ parentElement: fold }) } });

test("folded sections are open on computers and closed on phones", () => {
  assert.equal(load(false).fold.open, true);
  assert.equal(load(true).fold.open, false);
  assert.equal(load(true, "not json").fold.open, false);
});

test("a section opened on a phone stays open next time, and widening the window opens everything", () => {
  const page = load(true);
  tap(page);
  const saved = page.store.get("fantasy-front-office:phone-folds:v1");
  assert.equal(saved, '["rooting"]');
  assert.equal(load(true, saved).fold.open, true);
  const narrow = load(true);
  narrow.layout.matches = false;
  narrow.listeners.change();
  assert.equal(narrow.fold.open, true);
});

test("folds in the page start open, so nothing is hidden if the script fails", () => {
  const folds = html.match(/<details class="phone-fold"[^>]*>/g);
  assert.equal(folds.length, 6);
  folds.forEach(tag => assert.match(tag, / open>/));
});
