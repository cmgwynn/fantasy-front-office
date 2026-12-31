const test = require("node:test");
const assert = require("node:assert/strict");
const { choosePlot, layoutMarkers, metricValue, withoutInactive, niceScale, markerAt, describe } = require("../analytics-chart.js");

const config = { xKey: "projectedPoints", yKey: "baseValue", xLbl: "Weekly projected points", yLbl: "Model player value" };
const player = (index, overrides = {}) => ({ id: String(index), name: `Player ${index}`, position: "QB", team: "BUF", injuryStatus: "Healthy",
  hasSeasonStats: true, projectionSource: "stat projection", projectedPoints: 10 + index, seasonPpg: 12 + index, passYdsPerGame: 200 + index, baseValue: 1000 + index * 100, vorpScore: 3, ...overrides });
const pool = overrides => Array.from({ length: 10 }, (_, index) => player(index, overrides));

test("missing projections turn the scatter into a ranking instead of a stack at zero", () => {
  const plan = choosePlot(pool({ projectedPoints: 0 }), config);
  assert.equal(plan.mode, "ranked");
  assert.equal(plan.key, "baseValue");
  assert.equal(plan.rows[0].value, 1900);
  assert.match(describe({ ...plan, shown: 10, markers: [] }, "QB"), /no numbers for weekly projected points/);
});

test("players without a projection are left off the scatter and counted", () => {
  const plan = choosePlot([...pool(), player(20, { projectedPoints: 0 }), player(21, { projectionSource: "model fallback" })], config);
  assert.equal(plan.mode, "scatter");
  assert.equal(plan.rows.length, 10);
  assert.equal(plan.missing, 2);
});

test("estimated season numbers are never plotted as stats", () => {
  assert.equal(metricValue(player(1, { hasSeasonStats: false }), "passYdsPerGame"), null);
  assert.equal(metricValue(player(1, { seasonScoringIssue: "incomplete" }), "seasonPpg"), null);
  assert.equal(metricValue(player(1), "passYdsPerGame"), 201);
  assert.equal(choosePlot(pool({ hasSeasonStats: false }), { xKey: "passYdsPerGame", yKey: "seasonPpg", xLbl: "a", yLbl: "b" }).mode, "empty");
});

test("listed-active players with no games and no projection are dropped unless they are hurt", () => {
  const retired = player(30, { name: "Retired", hasSeasonStats: false, projectedPoints: 0 });
  const injured = player(31, { name: "Hurt", hasSeasonStats: false, projectedPoints: 0, injuryStatus: "IR" });
  assert.deepEqual(withoutInactive([player(1), retired, injured]).map(item => item.name), ["Player 1", "Hurt"]);
  assert.equal(withoutInactive([retired]).length, 1, "With no data at all, keep the list rather than empty it.");
});

test("faces and names never overlap, stay in the plot and stay near their values", () => {
  for (const [plot, options] of [[{ l: 54, t: 34, w: 900, h: 470 }, { radius: 17, maxShift: 64 }], [{ l: 42, t: 34, w: 290, h: 390 }, { radius: 14, maxShift: 36, limit: 14 }]]) {
    const points = Array.from({ length: 32 }, (_, rank) => ({ rank, x: plot.l + plot.w / 2 + rank % 4, y: 200, labelWidth: 60 }));
    const markers = layoutMarkers(points, plot, options), faces = markers.filter(marker => !marker.dot);
    assert.equal(markers.length, 32);
    assert.ok(faces.length >= 1 && faces.length <= (options.limit || 32));
    faces.forEach((marker, index) => {
      assert.ok(Math.hypot(marker.markerX - marker.x, marker.markerY - marker.y) <= options.maxShift + 1e-9);
      assert.ok(marker.markerX - 32 >= plot.l && marker.markerX + 32 <= plot.l + plot.w && marker.markerY + options.radius + 15 <= plot.t + plot.h);
      faces.slice(index + 1).forEach(other => assert.ok(Math.abs(marker.markerX - other.markerX) >= 60 || Math.abs(marker.markerY - other.markerY) >= options.radius * 2 + 15));
    });
    markers.filter(marker => marker.dot).forEach(marker => assert.deepEqual([marker.markerX, marker.markerY], [marker.x, marker.y]));
  }
});

test("axes fit small ranges with round ticks and do not go below zero needlessly", () => {
  const small = niceScale([-0.1, 0.18]);
  assert.ok(small.max - small.min < 0.4);
  assert.equal(new Set(small.ticks.map(tick => tick.toFixed(small.decimals))).size, small.ticks.length);
  assert.ok(niceScale([0.2, 30]).min >= 0);
});

test("hover finds the nearest face or its exact spot", () => {
  const markers = [{ x: 100, y: 100, markerX: 130, markerY: 100, radius: 17 }, { x: 300, y: 300, markerX: 300, markerY: 300, radius: 4.5 }];
  assert.equal(markerAt(markers, 100, 104), markers[0]);
  assert.equal(markerAt(markers, 306, 300), markers[1]);
  assert.equal(markerAt(markers, 220, 200), null);
});
