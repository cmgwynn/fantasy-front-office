const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { dueSlots, lineupProblems, message, encrypt, authorization, run } = require("../scripts/lineup-alerts.js");

const TOKEN = "a-long-enough-test-token-123456";
const endpointModule = () => import(`data:text/javascript;base64,${fs.readFileSync(path.join(__dirname, "../functions/api/push.js")).toString("base64")}`);
function store() {
  const data = new Map();
  return { data, get: async (key, type) => data.has(key) ? (type === "json" ? JSON.parse(data.get(key).value) : data.get(key).value) : null,
    put: async (key, value, options = {}) => { data.set(key, { value, ...options }); }, delete: async key => { data.delete(key); },
    list: async ({ prefix }) => ({ list_complete: true, keys: [...data].filter(([key]) => key.startsWith(prefix)).map(([name, item]) => ({ name, metadata: item.metadata })) }) };
}
const browser = () => {
  const ecdh = crypto.createECDH("prime256v1"), auth = crypto.randomBytes(16);
  ecdh.generateKeys();
  return { ecdh, auth, subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: ecdh.getPublicKey("base64url"), auth: auth.toString("base64url") } } };
};
const call = (onRequest, env, method, { body, token, origin = "https://fantasyfo.com", country = "US" } = {}) => {
  const request = new Request("https://fantasyfo.com/api/push", { method, headers: { ...(origin ? { Origin: origin } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  Object.defineProperty(request, "cf", { value: { country } });
  return onRequest({ request, env });
};
function decrypt(record, { ecdh, auth }) {
  const salt = record.subarray(0, 16), length = record[20], sender = record.subarray(21, 21 + length), body = record.subarray(21 + length);
  const derive = (key, saltBytes, info, size) => Buffer.from(crypto.hkdfSync("sha256", key, saltBytes, info, size));
  const ikm = derive(ecdh.computeSecret(sender), auth, Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), sender]), 32);
  const decipher = crypto.createDecipheriv("aes-128-gcm", derive(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), derive(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  decipher.setAuthTag(body.subarray(-16));
  return Buffer.concat([decipher.update(body.subarray(0, -16)), decipher.final()]).subarray(0, -1).toString();
}

test("message encryption matches the published RFC 8291 example", () => {
  const body = encrypt("When I grow up, I want to be a watermelon", "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg", {
    salt: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"), sender: Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url") });
  assert.equal(body.toString("base64url"), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

test("the endpoint stays off until set up, and only the checker can read saved alerts", async () => {
  const { onRequest } = await endpointModule();
  assert.equal((await call(onRequest, {}, "GET")).status, 503);
  const env = { FFO_PUSH: store(), PUSH_TOKEN: TOKEN };
  assert.equal((await call(onRequest, env, "GET")).status, 503, "No key exists before the checker's first run.");
  assert.equal((await call(onRequest, env, "GET", { token: "wrong" })).status, 403);
  const { subscription } = browser();
  const body = { subscription, sleeperUserId: "123" };
  assert.equal((await call(onRequest, env, "POST", { body, origin: "https://other.test" })).status, 403);
  assert.equal((await call(onRequest, env, "POST", { body, country: "GB" })).status, 403);
  for (const bad of [{ ...body, sleeperUserId: "../x" }, { subscription: { ...subscription, endpoint: "https://evil.test/x" }, sleeperUserId: "1" }, { subscription: { ...subscription, endpoint: "http://fcm.googleapis.com/x" }, sleeperUserId: "1" }, null]) {
    assert.equal((await call(onRequest, env, "POST", { body: bad })).status, 400);
  }
  assert.equal((await call(onRequest, env, "POST", { body })).status, 204);
  const listed = await (await call(onRequest, env, "GET", { token: TOKEN })).json();
  assert.deepEqual(listed.subscriptions.map(item => [item.e, item.u]), [[subscription.endpoint, "123"]]);
  const open = await (await call(onRequest, env, "GET")).json();
  assert.deepEqual(Object.keys(open), ["publicKey"], "Visitors never see the signing key or other people's alerts.");
  assert.equal((await call(onRequest, env, "DELETE", { body: { endpoint: subscription.endpoint } })).status, 204);
  assert.equal([...env.FFO_PUSH.data.keys()].some(key => key.startsWith("sub:")), false);
});

test("each kickoff is checked once, about an hour ahead, and byes only before the main Sunday games", () => {
  const sunday = Date.parse("2026-12-13T18:00:00Z"), late = Date.parse("2026-12-13T21:25:00Z"), thursday = Date.parse("2026-12-11T01:15:00Z");
  const games = [{ kickoff: thursday, teams: ["DAL", "NYG"] }, { kickoff: sunday, teams: ["KC", "BUF"] }, { kickoff: sunday, teams: ["MIA", "NE"] }, { kickoff: late, teams: ["SF", "SEA"] }];
  assert.deepEqual(dueSlots(games, sunday - 3 * 3600000), []);
  const [slot] = dueSlots(games, sunday - 3600000);
  assert.equal(slot.first, true);
  assert.deepEqual([...slot.teams], ["KC", "BUF", "MIA", "NE"]);
  assert.deepEqual(dueSlots(games, sunday - 3600000, [slot.id]), []);
  assert.equal(dueSlots(games, thursday - 3600000)[0].first, false);
  const players = { 1: { first_name: "Al", last_name: "Out", team: "KC", injury_status: "Out" }, 2: { first_name: "Bo", last_name: "Later", team: "SF", injury_status: "Out" }, 3: { first_name: "Cy", last_name: "Bye", team: "LAC" }, 4: { first_name: "Di", last_name: "Bench", team: "KC", injury_status: "Out" } };
  const check = current => lineupProblems({ roster: { starters: ["1", "2", "3", "0"] }, positions: ["QB", "RB", "WR", "FLEX", "BN"], players, playing: new Set(["KC", "BUF", "SF", "SEA"]), slot: current });
  assert.deepEqual(check(slot), ["Al Out is Out", "Cy Bye is on bye", "your FLEX slot is empty"]);
  assert.deepEqual(check(dueSlots(games, late - 3600000)[0]), ["Bo Later is Out"]);
  assert.match(message([{ league: "Home", problems: ["Al Out is Out"] }]).body, /^Home: Al Out is Out$/);
});

test("a full run sends one readable, signed alert, forgets dead addresses and does not repeat the kickoff", async () => {
  const { onRequest } = await endpointModule();
  const env = { FFO_PUSH: store(), PUSH_TOKEN: TOKEN };
  const phone = browser();
  await call(onRequest, env, "POST", { body: { subscription: phone.subscription, sleeperUserId: "9" } });
  const now = Date.parse("2026-12-13T17:00:00Z");
  const feeds = {
    "/state/nfl": { season: "2026", season_type: "regular", week: 14 }, "/players/nfl": { 1: { first_name: "Al", last_name: "Out", team: "WAS", injury_status: "Out" } },
    "/user/9/leagues/nfl/2026": [{ league_id: "L", name: "Home", status: "in_season", roster_positions: ["QB", "BN"], settings: {} }],
    "/league/L/rosters": [{ roster_id: 2, owner_id: "9" }], "/league/L/matchups/14": [{ roster_id: 2, matchup_id: 1, starters: ["1"] }]
  };
  const get = async (url, options = {}) => {
    if (url.includes("espn")) return { events: [{ date: "2026-12-13T18:00Z", status: { type: { state: "pre" } }, competitions: [{ competitors: [{ team: { abbreviation: "WSH" } }, { team: { abbreviation: "KC" } }] }] }] };
    if (url.includes("sleeper")) return feeds[url.split("/v1")[1]];
    const response = await call(onRequest, env, options.method || "GET", { token: options.headers.Authorization.slice(7), body: options.body && JSON.parse(options.body) });
    assert.ok(response.ok);
    return response.status === 204 ? null : response.json();
  };
  const sent = [], logs = [];
  let status = 201;
  const attempt = () => run({ site: "https://fantasyfo.com", token: TOKEN, now, get, log: line => logs.push(line), post: async (url, options) => { sent.push(options); return { ok: status < 300, status }; } });
  await attempt();
  await attempt();
  assert.equal(sent.length, 1);
  assert.equal(JSON.parse(decrypt(sent[0].body, phone)).body, "Home: Al Out is Out");
  const [, token, publicKey] = sent[0].headers.Authorization.match(/^vapid t=(.+), k=(.+)$/);
  const [head, claims, signature] = token.split(".");
  const raw = Buffer.from(publicKey, "base64url");
  const key = crypto.createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url") } });
  assert.ok(crypto.verify("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")));
  assert.equal(JSON.parse(Buffer.from(claims, "base64url")).aud, "https://fcm.googleapis.com");
  assert.ok(logs.every(line => !/Home|Al Out|\b9\b/.test(line)), "Public logs must not name people or leagues.");
  [...env.FFO_PUSH.data.keys()].filter(name => name.startsWith("slot:")).forEach(name => env.FFO_PUSH.data.delete(name));
  status = 410;
  await attempt();
  assert.equal([...env.FFO_PUSH.data.keys()].some(name => name.startsWith("sub:")), false);
});
