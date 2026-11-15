const {pickupDemand} = require("./food-demand");
const {onRequest} = require("firebase-functions/v2/https");

const origin = "https://riderapi-u65lcqarqa-tl.a.run.app";
const serviceAccount = "chaski-food-client@chaski-rider.iam.gserviceaccount.com";
const tokenUrl = new URL("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity");
tokenUrl.searchParams.set("audience", origin);

function allowed(method, path) {
  if (method === "GET") return path === "/integration/v1/_probe_" || path === "/integration/v1/orders" || /^\/integration\/v1\/orders\/[a-f0-9]{64}$/.test(path);
  if (method === "POST") return path === "/integration/v1/rider-events";
  return method === "PUT" && /^\/integration\/v1\/orders\/[a-f0-9]{64}\/tracking$/.test(path);
}

// IAM restricts callers to trusted services of Rider. Runtime identity authenticates to Food.
exports.foodBridge = onRequest({region: "us-central1", serviceAccount, invoker: "private", maxInstances: 2}, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const demand = req.method === "GET" && req.path === "/rider/v1/pickup-demand";
  const path = demand ? "/integration/v1/orders" : req.path;
  if (!allowed(req.method, path)) return res.sendStatus(404);
  const url = new URL(path, origin);
  if (path === "/integration/v1/orders") {
    const limit = String(req.query.limit ?? (demand ? "50" : "20"));
    if (!/^([1-9]|[1-4][0-9]|50)$/.test(limit)) return res.sendStatus(400);
    url.searchParams.set("limit", limit);
  }
  try {
    const identity = await fetch(tokenUrl, {headers: {"Metadata-Flavor": "Google"}, signal: AbortSignal.timeout(5000)});
    if (!identity.ok) return res.sendStatus(503);
    const upstream = await fetch(url, {
      method: req.method, redirect: "error", signal: AbortSignal.timeout(15000),
      headers: {Authorization: "Bearer " + await identity.text(), "Content-Type": "application/json"},
      body: req.method === "GET" ? undefined : JSON.stringify(req.body)
    });
    if (!upstream.headers.get("content-type")?.includes("application/json")) return res.sendStatus(upstream.ok ? 502 : upstream.status);
    if (demand) {
      if (!upstream.ok) return res.sendStatus(upstream.status);
      try {
        return res.json(pickupDemand(await upstream.json()));
      } catch {
        return res.sendStatus(502);
      }
    }
    return res.status(upstream.status).json(await upstream.json());
  } catch {
    return res.sendStatus(503);
  }
});
