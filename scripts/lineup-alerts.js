// Run by GitHub Actions on game days. About an hour before each kickoff it checks saved Sleeper lineups
// and sends a push to anyone starting a player who is out, on bye or missing. Logs are public, so they hold counts only.
const crypto = require("node:crypto");

const OUT = new Set(["Out", "Doubtful", "IR", "PUP", "Suspended", "Sus", "NA", "COV", "DNR"]);
const WINDOW = { from: 20 * 60000, to: 85 * 60000 };
const BENCH = new Set(["BN", "IR", "TAXI"]);
const team = code => ({ WSH: "WAS", JAC: "JAX", LA: "LAR" })[code] || code;
const b64 = value => Buffer.from(value).toString("base64url");

// Kickoffs close enough to check now. first marks the week's main Sunday slate, when byes and empty slots are worth raising.
function dueSlots(games, now, done = []) {
  const slots = new Map();
  games.forEach(game => {
    if (!slots.has(game.kickoff)) slots.set(game.kickoff, new Set());
    game.teams.forEach(code => slots.get(game.kickoff).add(code));
  });
  const eastern = time => new Date(time).toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short" });
  const main = [...slots].filter(([time]) => eastern(time) === "Sun").sort((a, b) => b[1].size - a[1].size || a[0] - b[0])[0]?.[0];
  return [...slots].filter(([time]) => time - now >= WINDOW.from && time - now <= WINDOW.to)
    .map(([time, teams]) => ({ id: new Date(time).toISOString(), time, teams, first: time === main }))
    .filter(slot => !done.includes(slot.id));
}

function lineupProblems({ roster, positions, players, playing, slot }) {
  const problems = [];
  positions.filter(position => !BENCH.has(position)).forEach((position, index) => {
    const id = String(roster.starters?.[index] || "0");
    if (id === "0") { if (slot.first) problems.push(`your ${position} slot is empty`); return; }
    const player = players[id];
    const code = team(player?.team || (/^[A-Z]{2,3}$/.test(id) ? id : ""));
    const name = player?.last_name ? `${player.first_name || ""} ${player.last_name}`.trim() : `${id} D/ST`;
    if (slot.teams.has(code) && OUT.has(player?.injury_status)) problems.push(`${name} is ${player.injury_status === "Sus" ? "suspended" : player.injury_status}`);
    else if (slot.first && code && !playing.has(code)) problems.push(`${name} is on bye`);
  });
  return problems;
}

function message(byLeague) {
  const count = byLeague.reduce((sum, item) => sum + item.problems.length, 0);
  const lines = byLeague.map(item => `${item.league}: ${item.problems.slice(0, 3).join(", ")}${item.problems.length > 3 ? `, and ${item.problems.length - 3} more` : ""}`);
  return { title: count === 1 ? "Fix your lineup before kickoff" : `${count} lineup problems before kickoff`, body: lines.slice(0, 4).join("\n").slice(0, 600), url: "/?tool=gameday" };
}

// RFC 8291 message encryption with a single aes128gcm record.
function encrypt(payload, p256dh, auth, { salt = crypto.randomBytes(16), sender = null } = {}) {
  const ecdh = crypto.createECDH("prime256v1");
  if (sender) ecdh.setPrivateKey(sender); else ecdh.generateKeys();
  const own = ecdh.getPublicKey(), theirs = Buffer.from(p256dh, "base64url");
  const derive = (key, saltBytes, info, length) => Buffer.from(crypto.hkdfSync("sha256", key, saltBytes, info, length));
  const ikm = derive(ecdh.computeSecret(theirs), Buffer.from(auth, "base64url"), Buffer.concat([Buffer.from("WebPush: info\0"), theirs, own]), 32);
  const cipher = crypto.createCipheriv("aes-128-gcm", derive(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), derive(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([own.length]), own, body]);
}

function authorization(endpoint, key, now = Date.now()) {
  const claims = `${b64(JSON.stringify({ typ: "JWT", alg: "ES256" }))}.${b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: "https://fantasyfo.com/contact" }))}`;
  const signature = crypto.sign("sha256", Buffer.from(claims), { key: crypto.createPrivateKey({ key: key.privateJwk, format: "jwk" }), dsaEncoding: "ieee-p1363" });
  return `vapid t=${claims}.${b64(signature)}, k=${key.publicKey}`;
}

async function getJson(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} returned ${response.status}`);
  return response.status === 204 ? null : response.json();
}

async function run({ site, token, now = Date.now(), get = getJson, post = fetch, log = console.log }) {
  const sleeper = path => get(`https://api.sleeper.app/v1${path}`);
  const nfl = await sleeper("/state/nfl");
  if (nfl.season_type !== "regular") return log("Not the regular season.");
  const board = await get(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=${nfl.season}&seasontype=2&week=${nfl.week}`);
  const games = (board.events || []).filter(event => event.status?.type?.state === "pre").map(event => ({
    kickoff: Date.parse(event.date), teams: event.competitions[0].competitors.map(side => team(side.team.abbreviation)) }));
  const playing = new Set((board.events || []).flatMap(event => event.competitions[0].competitors.map(side => team(side.team.abbreviation))));
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const saved = await get(`${site}/api/push`, { headers });
  const slots = dueSlots(games, now, saved.slots);
  if (!slots.length) return log("No kickoff to check right now.");
  const players = saved.subscriptions.length ? await sleeper("/players/nfl") : {};
  const cache = new Map();
  const once = path => { if (!cache.has(path)) cache.set(path, sleeper(path)); return cache.get(path); };
  let sent = 0, failed = 0;
  for (const slot of slots) {
    for (const subscription of saved.subscriptions) {
      try {
        const leagues = (await once(`/user/${subscription.u}/leagues/nfl/${nfl.season}`) || []).filter(league => ["in_season", "post_season"].includes(league.status));
        const byLeague = [];
        for (const league of leagues) {
          const [rosters, matchups] = await Promise.all([once(`/league/${league.league_id}/rosters`), once(`/league/${league.league_id}/matchups/${nfl.week}`)]);
          const mine = (rosters || []).find(roster => String(roster.owner_id) === subscription.u || (roster.co_owners || []).map(String).includes(subscription.u));
          const row = (matchups || []).find(item => item.roster_id === mine?.roster_id);
          // No matchup means the season is over for this team.
          if (!row || row.matchup_id == null || league.settings?.best_ball) continue;
          const problems = lineupProblems({ roster: { starters: row.starters }, positions: league.roster_positions || [], players, playing, slot });
          if (problems.length) byLeague.push({ league: league.name, problems });
        }
        if (!byLeague.length) continue;
        const response = await post(subscription.e, { method: "POST", signal: AbortSignal.timeout(20000), body: encrypt(JSON.stringify(message(byLeague)), subscription.p, subscription.a),
          headers: { Authorization: authorization(subscription.e, saved.key, now), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "3600", Urgency: "high" } });
        if ([404, 410].includes(response.status)) await get(`${site}/api/push`, { method: "DELETE", headers, body: JSON.stringify({ id: subscription.id }) });
        if (response.ok) sent++; else failed++;
      } catch { failed++; }
    }
    // Marked after sending, so a run that crashes is retried by the next one.
    await get(`${site}/api/push`, { method: "POST", headers, body: JSON.stringify({ slot: slot.id }) });
  }
  log(`Checked ${saved.subscriptions.length} saved alert${saved.subscriptions.length === 1 ? "" : "s"}: ${sent} sent, ${failed} failed.`);
}

module.exports = { dueSlots, lineupProblems, message, encrypt, authorization, run };
if (require.main === module) {
  if (!process.env.PUSH_TOKEN) console.log("Alerts are not set up: the PUSH_TOKEN secret is missing.");
  else run({ site: "https://fantasyfo.com", token: process.env.PUSH_TOKEN }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
