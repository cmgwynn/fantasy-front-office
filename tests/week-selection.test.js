const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));

function harness() {
  const store = new Map();
  const context = vm.createContext({ clock: 0, sessionStorage: {
    getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key)
  } });
  vm.runInContext(`Date.now = () => clock;
    ${slice("function parseNflWeek", "function renderCurrentWeekLabel")}
    ${slice("const CHOSEN_WEEK_KEY", "function rememberWorkspaceSelection")}`, context);
  return { context, run: code => vm.runInContext(code, context) };
}

test("a picked week survives a reload, but not the next day or going back to the current week", () => {
  const { context, run } = harness();
  assert.equal(run("readChosenWeek()"), null);
  run("rememberChosenWeek(9)");
  assert.equal(run("readChosenWeek()"), 9);
  context.clock = 13 * 3600000;
  assert.equal(run("readChosenWeek()"), null);
  run("rememberChosenWeek(9); rememberChosenWeek(null)");
  assert.equal(run("readChosenWeek()"), null);
});

test("resuming a saved league only pins a linked or freshly picked week", () => {
  const resume = slice("async function resumeReloadWorkspace", "function leaveWorkspaceSnapshot");
  const pin = resume.indexOf("state.weekSelectionExplicit = linkedWeek !== null || readChosenWeek() !== null;");
  assert.ok(pin > resume.indexOf("applyWorkspaceSnapshot(") && pin < resume.indexOf("await initApp("),
    "The snapshot marks its week as chosen, so that must be undone before the current week loads");
});
