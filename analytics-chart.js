// Player Analytics chart: faces (or team logos for defenses) with names, placed at their real values.
(() => {
  // Bright enough to read as a ring on the dark chart, so some teams use their second color.
  const TEAM_COLORS = {
    ARI: "#D0405F", ATL: "#E03A4E", BAL: "#8B78D9", BUF: "#4C8DF0", CAR: "#1FA5E8", CHI: "#E8622C", CIN: "#FB6A2C", CLE: "#F0591F",
    DAL: "#8FA9C9", DEN: "#FB6A2C", DET: "#3FA3E0", GB: "#FFB612", HOU: "#E0384F", IND: "#5B93E0", JAX: "#1AA5B5", KC: "#F0384F",
    LAC: "#35A9F0", LAR: "#FFD100", LV: "#C4CBD0", MIA: "#18B5BD", MIN: "#A87BE0", NE: "#E0405A", NO: "#D9C28F", NYG: "#5C86E8",
    NYJ: "#35A97C", PHI: "#36A5A0", PIT: "#FFB612", SEA: "#7CD02F", SF: "#E0564B", TB: "#F0483F", TEN: "#6CB0F0", WAS: "#FFB612"
  };
  const ALIASES = { JAC: "JAX", LA: "LAR", WSH: "WAS" };
  const INK = "#F1F4F2", MUTED = "#B0BDB6", GRID = "rgba(176,189,182,0.13)", SURFACE = "#24312C", GUIDE = "#E9B95F";
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const NOT_PLAYING = 1; // a projection under one point means the player is not expected to play
  const LABEL_HEIGHT = 15, MIN_PLOTTED = 5;

  const teamColor = team => TEAM_COLORS[ALIASES[team] || team] || MUTED;

  function median(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  const hasProjection = player => !["model fallback", "unavailable", "not projected"].includes(player.projectionSource)
    && (player.projectedPoints >= NOT_PLAYING || (player.position === "DEF" && player.projectedPoints !== 0));

  // A real observed value, or null. App defaults and projection-derived estimates are not data.
  function metricValue(player, key) {
    const value = Number(player[key]);
    if (player[key] === null || player[key] === undefined || !Number.isFinite(value)) return null;
    if (key === "baseValue") return value;
    const projected = hasProjection(player);
    if (key === "projectedPoints") return projected ? value : null;
    if (key === "vorpScore") return projected || player.hasSeasonStats ? value : null;
    if (!player.hasSeasonStats || (key === "seasonPpg" && player.seasonScoringIssue)) return null;
    return value;
  }

  // Drops people who have neither played nor been projected, unless an injury explains it (Sleeper still lists some retired players as active).
  function withoutInactive(players) {
    const known = players.filter(player => player.hasSeasonStats || hasProjection(player));
    if (!known.length) return players;
    return players.filter(player => player.position === "DEF" || known.includes(player) || !["", "Healthy", undefined, null].includes(player.injuryStatus));
  }

  function choosePlot(pool, config) {
    const rows = pool.map((player, rank) => ({ player, rank, xValue: metricValue(player, config.xKey), yValue: metricValue(player, config.yKey) }));
    const varied = values => new Set(values).size > 1;
    const both = rows.filter(row => row.xValue !== null && row.yValue !== null);
    if (both.length >= Math.min(MIN_PLOTTED, pool.length) && varied(both.map(row => row.xValue)) && varied(both.map(row => row.yValue))) {
      return { mode: "scatter", rows: both, missing: rows.length - both.length };
    }
    const axis = ["y", "x"].map(name => ({ name, rows: rows.filter(row => row[`${name}Value`] !== null) }))
      .filter(option => varied(option.rows.map(row => row[`${option.name}Value`])))
      .sort((a, b) => b.rows.length - a.rows.length)[0];
    if (!axis) return { mode: "empty", rows: [], missing: rows.length };
    const other = axis.name === "y" ? "x" : "y";
    return { mode: "ranked", key: config[`${axis.name}Key`], label: config[`${axis.name}Lbl`], missingLabel: config[`${other}Lbl`], missing: rows.length - axis.rows.length,
      rows: axis.rows.map(row => ({ ...row, value: row[`${axis.name}Value`] })).sort((a, b) => b.value - a.value) };
  }

  // Round tick values covering the data, without going below zero for data that never does.
  function niceScale(values, target = 5) {
    const low = Math.min(...values), high = Math.max(...values);
    const pad = (high - low || Math.abs(high) || 1) * 0.07;
    const min = low >= 0 ? Math.max(0, low - pad) : low - pad, max = high + pad;
    const rough = (max - min) / target, power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].find(multiple => multiple * power >= rough * 0.999) * power;
    const ticks = [];
    for (let index = Math.ceil(min / step - 1e-9); index * step <= max + step * 1e-9; index++) ticks.push(Number((index * step).toFixed(10)));
    let decimals = 0;
    while (decimals < 4 && Math.abs(step * 10 ** decimals - Math.round(step * 10 ** decimals)) > 1e-6) decimals++;
    return { min, max, ticks, decimals };
  }
  const format = (value, decimals) => value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const formatMetric = (value, key) => key === "baseValue" ? format(value, 0) : key === "epaPerPlay" || key === "yprrVal" ? format(value, 2) : format(value, 1);

  // Each face and its name move together. A player with no free spot near the true value becomes a dot there instead.
  function layoutMarkers(points, plot, { radius = 17, maxShift = 60, limit = Infinity, blocked = [] } = {}) {
    const boxes = [...blocked];
    let faces = 0;
    return points.map(point => {
      const half = Math.max(radius + 1, (point.labelWidth || 0) / 2 + 2);
      const boxAt = (x, y) => ({ left: x - half, right: x + half, top: y - radius - 2, bottom: y + radius + (point.labelWidth ? LABEL_HEIGHT + 2 : 2) });
      const fits = box => box.left >= plot.l && box.right <= plot.l + plot.w && box.top >= plot.t && box.bottom <= plot.t + plot.h
        && boxes.every(other => box.right <= other.left || box.left >= other.right || box.bottom <= other.top || box.top >= other.bottom);
      const dot = { ...point, markerX: point.x, markerY: point.y, radius: 4.5, dot: true };
      if (faces >= limit) return dot;
      for (let distance = 0; distance <= maxShift; distance += 4) {
        const steps = distance ? 24 : 1;
        for (let step = 0; step < steps; step++) {
          const angle = step * Math.PI / 12;
          const markerX = point.x + Math.cos(angle) * distance, markerY = point.y + Math.sin(angle) * distance;
          const box = boxAt(markerX, markerY);
          if (!fits(box)) continue;
          boxes.push(box); faces++;
          return { ...point, markerX, markerY, radius, dot: false };
        }
      }
      return dot;
    });
  }

  function drawFace(ctx, { player, x, y, radius, image, initials }) {
    const loaded = image?.complete && image.naturalWidth > 0;
    if (player.position === "DEF") {
      if (loaded) {
        const scale = radius * 2 / Math.max(image.naturalWidth, image.naturalHeight);
        ctx.drawImage(image, x - image.naturalWidth * scale / 2, y - image.naturalHeight * scale / 2, image.naturalWidth * scale, image.naturalHeight * scale);
        return;
      }
      initials = player.team;
    }
    const color = teamColor(player.team);
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "#3A4A43"; ctx.fill();
    if (loaded) {
      ctx.clip();
      const { naturalWidth: width, naturalHeight: height } = image;
      const side = Math.min(width, height) * (width > height ? 0.84 : 1); // wide headshots leave room around the face
      ctx.drawImage(image, (width - side) / 2, 0, side, side, x - radius, y - radius, radius * 2, radius * 2);
    } else {
      ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.font = `700 ${Math.round(radius * 0.7)}px ${FONT}`;
      ctx.fillText(initials, x, y + radius * 0.26);
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.stroke();
  }

  const initialsOf = name => String(name || "").split(/\s+/).map(part => part[0] || "").slice(0, 2).join("");

  // Draws the chart and returns what was drawn, so the page can describe it and answer hover and taps.
  function draw(ctx, { width, height, pool, config, imageFor, nameFor }) {
    const compact = width < 560;
    const plan = choosePlot(pool, config);
    ctx.clearRect(0, 0, width, height);
    ctx.textBaseline = "alphabetic";
    if (plan.mode === "empty") {
      ctx.fillStyle = MUTED; ctx.font = `500 14px ${FONT}`; ctx.textAlign = "center";
      ctx.fillText("No data for this view yet.", width / 2, height / 2);
      return { ...plan, markers: [] };
    }
    return plan.mode === "ranked" ? drawRanked(ctx, { width, height, plan, imageFor, nameFor, compact })
      : drawScatter(ctx, { width, height, plan, config, imageFor, nameFor, compact });
  }

  function drawRanked(ctx, { width, height, plan, imageFor, nameFor, compact }) {
    const rows = plan.rows.slice(0, Math.max(1, Math.min(compact ? 10 : 12, Math.floor(height / 36))));
    const rowHeight = height / rows.length, radius = Math.min(16, rowHeight / 2 - 3);
    const nameWidth = compact ? 96 : 150, left = 12 + radius * 2 + nameWidth, right = 62;
    const max = Math.max(...rows.map(row => Math.abs(row.value)), 1e-9);
    const markers = rows.map((row, index) => {
      const y = rowHeight * (index + 0.5), x = radius + 4;
      const length = Math.max(3, Math.max(0, row.value) / max * (width - left - right));
      drawFace(ctx, { player: row.player, x, y, radius, image: imageFor(row.player), initials: initialsOf(row.player.name) });
      ctx.textAlign = "left"; ctx.fillStyle = INK; ctx.font = `600 13px ${FONT}`;
      ctx.fillText(nameFor(row.player), x + radius + 10, y + 5, nameWidth - 12);
      ctx.fillStyle = "#2FA98B"; ctx.beginPath(); ctx.roundRect(left, y - 8, length, 16, [0, 4, 4, 0]); ctx.fill();
      ctx.fillStyle = INK; ctx.fillText(formatMetric(row.value, plan.key), left + length + 8, y + 5);
      return { ...row, x: left + length / 2, y, markerX: left + length / 2, markerY: y, radius, row: { top: y - rowHeight / 2, bottom: y + rowHeight / 2 } };
    });
    return { ...plan, markers, shown: rows.length };
  }

  function drawScatter(ctx, { width, height, plan, config, imageFor, nameFor, compact }) {
    const plot = { l: compact ? 42 : 54, t: 34, w: width - (compact ? 50 : 70), h: height - 84 };
    const scaleX = niceScale(plan.rows.map(row => row.xValue), compact ? 4 : 7), scaleY = niceScale(plan.rows.map(row => row.yValue), 5);
    const toX = value => plot.l + (value - scaleX.min) / (scaleX.max - scaleX.min) * plot.w;
    const toY = value => plot.t + plot.h - (value - scaleY.min) / (scaleY.max - scaleY.min) * plot.h;

    ctx.strokeStyle = GRID; ctx.lineWidth = 1; ctx.fillStyle = MUTED; ctx.font = `500 12px ${FONT}`;
    ctx.beginPath();
    scaleX.ticks.forEach(tick => { ctx.moveTo(toX(tick), plot.t); ctx.lineTo(toX(tick), plot.t + plot.h); });
    scaleY.ticks.forEach(tick => { ctx.moveTo(plot.l, toY(tick)); ctx.lineTo(plot.l + plot.w, toY(tick)); });
    ctx.stroke();
    ctx.textAlign = "center";
    scaleX.ticks.forEach(tick => ctx.fillText(format(tick, scaleX.decimals), toX(tick), plot.t + plot.h + 19));
    ctx.textAlign = "right";
    scaleY.ticks.forEach(tick => ctx.fillText(format(tick, scaleY.decimals), plot.l - 8, toY(tick) + 4));
    ctx.fillStyle = INK; ctx.font = `600 13px ${FONT}`;
    ctx.textAlign = "left"; ctx.fillText(`↑ ${config.yLbl}`, 4, 16);
    ctx.textAlign = "right"; ctx.fillText(`${config.xLbl} →`, plot.l + plot.w, height - 8);

    const middleX = toX(median(plan.rows.map(row => row.xValue))), middleY = toY(median(plan.rows.map(row => row.yValue)));
    ctx.strokeStyle = "rgba(233,185,95,0.6)"; ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(middleX, plot.t); ctx.lineTo(middleX, plot.t + plot.h);
    ctx.moveTo(plot.l, middleY); ctx.lineTo(plot.l + plot.w, middleY);
    ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = GUIDE; ctx.font = `600 11px ${FONT}`; ctx.textAlign = "center";
    ctx.fillText("median", middleX, plot.t - 5);

    const labelFont = `600 ${compact ? 11 : 12}px ${FONT}`;
    ctx.font = labelFont;
    const markers = layoutMarkers(plan.rows.map(row => ({ ...row, x: toX(row.xValue), y: toY(row.yValue), label: nameFor(row.player), labelWidth: ctx.measureText(nameFor(row.player)).width })),
      plot, { radius: compact ? 15 : 20, maxShift: compact ? 36 : 64, limit: compact ? 14 : Infinity });

    const displaced = markers.filter(marker => Math.hypot(marker.markerX - marker.x, marker.markerY - marker.y) >= 1);
    displaced.forEach(marker => {
      ctx.strokeStyle = teamColor(marker.player.team); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(marker.x, marker.y); ctx.lineTo(marker.markerX, marker.markerY); ctx.stroke();
    });
    [...displaced, ...markers.filter(marker => marker.dot)].forEach(marker => {
      ctx.fillStyle = teamColor(marker.player.team); ctx.strokeStyle = SURFACE; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(marker.x, marker.y, marker.dot ? 4.5 : 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });
    markers.filter(marker => !marker.dot).forEach(marker => {
      drawFace(ctx, { player: marker.player, x: marker.markerX, y: marker.markerY, radius: marker.radius, image: imageFor(marker.player), initials: initialsOf(marker.player.name) });
      ctx.font = labelFont; ctx.textAlign = "center"; ctx.lineJoin = "round";
      ctx.strokeStyle = SURFACE; ctx.lineWidth = 4;
      ctx.strokeText(marker.label, marker.markerX, marker.markerY + marker.radius + 13);
      ctx.fillStyle = INK; ctx.fillText(marker.label, marker.markerX, marker.markerY + marker.radius + 13);
    });
    return { ...plan, markers, shown: markers.filter(marker => !marker.dot).length };
  }

  function markerAt(markers, x, y) {
    const row = markers.find(marker => marker.row && y >= marker.row.top && y < marker.row.bottom);
    if (row) return row;
    return markers.map(marker => ({ marker, distance: Math.min(Math.hypot(marker.markerX - x, marker.markerY - y) - marker.radius, Math.hypot(marker.x - x, marker.y - y)) }))
      .filter(hit => hit.distance <= 10).sort((a, b) => a.distance - b.distance)[0]?.marker || null;
  }

  function describe(result, position) {
    const subject = position === "DEF" ? "defenses" : "players";
    if (result.mode === "empty") return "There are no numbers for this view yet. Connect a league, or try another view.";
    if (result.mode === "ranked") return `There are no numbers for ${result.missingLabel.toLowerCase()} right now, so this ranks the top ${result.shown} by ${result.label.toLowerCase()} instead.`;
    const dots = result.markers.length - result.shown;
    return `${position === "DEF" ? "Each logo" : "Each face"} sits at that ${position === "DEF" ? "team" : "player"}'s numbers; a short line points to the exact spot when it had to move.`
      + (dots ? ` ${dots} more ${dots === 1 ? "is shown as a dot" : "are shown as dots"} where names would overlap.` : "")
      + " Tap or hover for details."
      + (result.missing ? ` ${result.missing} ${result.missing === 1 ? subject.slice(0, -1) : subject} without these numbers ${result.missing === 1 ? "is" : "are"} only in the table.` : "");
  }

  const api = Object.freeze({ draw, choosePlot, layoutMarkers, markerAt, metricValue, withoutInactive, niceScale, median, describe, formatMetric, teamColor });
  if (typeof window !== "undefined") window.FFOAnalyticsChart = api;
  if (typeof module !== "undefined") module.exports = api;
})();
