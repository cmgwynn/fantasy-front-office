// Lineup alerts while the site is closed. Stays off until the FFO_PUSH store and PUSH_TOKEN are set in Cloudflare Pages.
// Each saved alert holds the browser's push address and one Sleeper user ID, and expires unless the browser renews it.
const KEEP_SECONDS = 45 * 24 * 60 * 60;
const HOSTS = /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;
const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const digest = async text => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
const subscriptionId = async endpoint => `sub:${encode(await digest(endpoint))}`;

async function isChecker(request, env) {
  const [given, expected] = await Promise.all([digest(request.headers.get("Authorization") || ""), digest(`Bearer ${env.PUSH_TOKEN}`)]);
  return given.reduce((difference, byte, index) => difference | (byte ^ expected[index]), 0) === 0;
}

// Only the checker creates the signing key, so two visitors can never race to make different ones.
async function signingKey(env) {
  const saved = await env.FFO_PUSH.get("vapid", "json");
  if (saved) return saved;
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const key = { publicKey: encode(await crypto.subtle.exportKey("raw", pair.publicKey)), privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey) };
  await env.FFO_PUSH.put("vapid", JSON.stringify(key));
  return key;
}

function readSubscription(body) {
  const { endpoint, keys } = body?.subscription || {};
  if (typeof endpoint !== "string" || endpoint.length > 700) return null;
  let url;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== "https:" || url.port || url.username || !HOSTS.test(url.hostname)) return null;
  if (!/^[\w-]{80,100}$/.test(keys?.p256dh || "") || !/^[\w-]{16,32}$/.test(keys?.auth || "") || !/^\d{1,20}$/.test(body.sleeperUserId || "")) return null;
  return { e: endpoint, p: keys.p256dh, a: keys.auth, u: body.sleeperUserId };
}

export async function onRequest({ request, env }) {
  const respond = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Cache-Control": "no-store", "Content-Type": "application/json" } });
  if (!env.FFO_PUSH || String(env.PUSH_TOKEN || "").length < 24) return respond(503, { error: "Alerts are not set up." });
  const checker = request.headers.has("Authorization");
  if (checker && !await isChecker(request, env)) return respond(403, { error: "Not allowed." });

  if (request.method === "GET" && !checker) {
    const key = await env.FFO_PUSH.get("vapid", "json");
    return key ? respond(200, { publicKey: key.publicKey }) : respond(503, { error: "Alerts are not set up." });
  }
  if (request.method === "GET") {
    const subscriptions = [];
    let cursor;
    do {
      const page = await env.FFO_PUSH.list({ prefix: "sub:", cursor });
      page.keys.forEach(item => { if (item.metadata) subscriptions.push({ id: item.name, ...item.metadata }); });
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    const slots = await env.FFO_PUSH.list({ prefix: "slot:" });
    return respond(200, { key: await signingKey(env), subscriptions, slots: slots.keys.map(item => item.name.slice(5)) });
  }

  if (!["POST", "DELETE"].includes(request.method)) return respond(405, { error: "Not supported." });
  if (!checker && request.headers.get("Origin") !== new URL(request.url).origin) return respond(403, { error: "Same-origin requests only." });
  const text = await request.text();
  if (text.length > 4096) return respond(413, { error: "Too large." });
  let body;
  try { body = JSON.parse(text); } catch { return respond(400, { error: "Invalid JSON." }); }

  if (checker) {
    if (request.method === "POST" && /^[\w:.-]{1,40}$/.test(body?.slot || "")) {
      await env.FFO_PUSH.put(`slot:${body.slot}`, "1", { expirationTtl: 3 * 24 * 60 * 60 });
      return respond(204);
    }
    if (request.method === "DELETE" && /^sub:[\w-]{43}$/.test(body?.id || "")) {
      await env.FFO_PUSH.delete(body.id);
      return respond(204);
    }
    return respond(400, { error: "Invalid request." });
  }
  if (request.method === "DELETE") {
    if (typeof body?.endpoint !== "string") return respond(400, { error: "Invalid request." });
    await env.FFO_PUSH.delete(await subscriptionId(body.endpoint));
    return respond(204);
  }
  if (request.cf?.country !== "US") return respond(403, { error: "Alerts are limited to the US beta." });
  const subscription = readSubscription(body);
  if (!subscription || JSON.stringify(subscription).length > 1000) return respond(400, { error: "Invalid subscription." });
  await env.FFO_PUSH.put(await subscriptionId(subscription.e), "", { metadata: subscription, expirationTtl: KEEP_SECONDS });
  return respond(204);
}
