const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const source = name => {
  const start = app.search(new RegExp(`(async )?function ${name}\\(`));
  return app.slice(start, app.indexOf("\n}\n", start) + 2);
};

test("reload snapshots keep rostered, active and pick assets and leave the live data alone", () => {
  const context = vm.createContext({});
  vm.runInContext(source("keepActivePlayers"), context);
  const players = {
    1: { isCurrentNfl: true }, 2: { isCurrentNfl: false }, 3: { isCurrentNfl: false }, 4: { isCurrentNfl: false },
    PICK_1: { isPick: true }, y1: { yahooId: "1" }
  };
  const snapshot = { players, rawProj: { 1: {}, 2: {}, 3: {} }, rawStats: { 2: {} }, managers: [{ players: ["3"], starters: ["3", "0"], taxi: ["4"] }] };
  const kept = context.keepActivePlayers(snapshot);
  assert.deepEqual(Object.keys(kept.players).sort(), ["1", "3", "4", "PICK_1", "y1"]);
  assert.deepEqual(Object.keys(kept.rawProj), ["1", "3"]);
  assert.deepEqual(Object.keys(kept.rawStats), []);
  assert.equal(Object.keys(snapshot.players).length, 6);
});

test("a cached player list is reused only while it is younger than the age asked for", async () => {
  const ts = Date.now() - 300000;
  const db = { transaction: () => ({ objectStore: () => ({ get: () => {
    const request = { result: { ts, payload: { a: 1 } } };
    queueMicrotask(() => request.onsuccess());
    return request;
  } }) }) };
  const context = vm.createContext({ Date, openPlayerCacheDB: async () => db, markDataSource() {} });
  vm.runInContext(source("getCachedPlayers"), context);
  assert.ok(await context.getCachedPlayers(600000));
  assert.ok(await context.getCachedPlayers());
  assert.equal(await context.getCachedPlayers(60000), null);
  assert.equal(await context.getCachedPlayers(0), null, "A forced refresh must always download again.");
});
