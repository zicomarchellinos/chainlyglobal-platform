"use strict";
/** ChainlyGlobal backend — node:http only (no external deps, same pattern as
 *  sibling Chainly repos). Marketplace mata uang asing ala Amazon. Demo/fiktif. */
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const crypto = require("node:crypto");
const { createDb } = require("./src/db");
const G = require("./src/global");

const store = createDb();
const PORT = process.env.PORT || 4186;
const INDEX = path.join(__dirname, "public", "index.html");
const sessions = new Map(); // token -> userId (demo, in-memory)

function json(res, code, obj) {
  res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}
function body(req) {
  return new Promise((r) => { let d = "";
    req.on("data", (c) => { d += c; if (d.length > 1e6) req.destroy(); });
    req.on("end", () => { try { r(JSON.parse(d || "{}")); } catch { r({}); } }); });
}
function auth(req) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const uid = sessions.get(token);
  if (!uid) G.fail("login diperlukan (ChainlySSO demo)", 401);
  return uid;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname, m = req.method;
  try {
    if (p === "/" || p === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(fs.readFileSync(INDEX));
    }
    if (p === "/api/health") return json(res, 200, { ok: true, app: "chainlyglobal" });
    if (p === "/api/catalog" && m === "GET") {
      let products = G.CATALOG;
      const cat = url.searchParams.get("category"), from = url.searchParams.get("shipsFrom"),
            q = (url.searchParams.get("q") || "").toLowerCase();
      if (cat) products = products.filter((x) => x.category === cat);
      if (from) products = products.filter((x) => x.shipsFrom === from.toUpperCase());
      if (q) products = products.filter((x) =>
        (x.name + " " + x.brand + " " + x.category).toLowerCase().includes(q));
      return json(res, 200, { products, catalog: products,
        categories: [...new Set(G.CATALOG.map((x) => x.category))],
        shipsFrom: [...new Set(G.CATALOG.map((x) => x.shipsFrom))],
        shipping: G.SHIPPING, paymentMethods: G.PAYMENT_METHODS,
        importFeeRate: G.IMPORT_FEE_RATE });
    }
    if (p === "/api/fx" && m === "GET") return json(res, 200, G.fxTable());
    if (p === "/api/fx/convert" && m === "POST") {
      const b = await body(req);
      return json(res, 200, G.convertToIdr(b.amount, b.from || b.currency));
    }
    if (p === "/api/auth/login" && m === "POST") {
      const b = await body(req);
      const user = store.login(b.email, b.password);
      const token = crypto.randomBytes(24).toString("hex");
      sessions.set(token, user.id);
      return json(res, 200, { token, user });
    }
    if (p === "/api/orders/quote" && m === "POST")
      return json(res, 200, G.quoteOrder(await body(req)));
    let tm;
    if ((tm = p.match(/^\/api\/tracking\/([^/]+)$/)) && m === "GET") {
      const o = store.findByAwb(tm[1]);
      return json(res, 200, { orderId: o.id, status: o.status,
        shipment: o.shipment, demo: true });
    }

    const uid = auth(req); // everything below needs login
    if (p === "/api/me" && m === "GET")
      return json(res, 200, { user: store.getUser(uid) });
    if (p === "/api/orders" && m === "POST")
      return json(res, 201, { order: store.createOrder(uid, await body(req)) });
    if (p === "/api/orders" && m === "GET")
      return json(res, 200, { orders: store.listOrders(uid) });
    let mm;
    if ((mm = p.match(/^\/api\/orders\/([^/]+)$/)) && m === "GET")
      return json(res, 200, { order: store.getOrder(uid, mm[1]) });
    if ((mm = p.match(/^\/api\/orders\/([^/]+)\/cancel$/)) && m === "POST") {
      const b = await body(req);
      return json(res, 200, { order: store.cancelOrder(uid, mm[1], b.reason) });
    }
    if ((mm = p.match(/^\/api\/tracking\/([^/]+)\/advance$/)) && m === "POST") {
      const b = await body(req);
      const o = store.advanceTracking(mm[1], b.stage);
      return json(res, 200, { orderId: o.id, status: o.status, shipment: o.shipment });
    }
    if ((p === "/api/watchlist" || p === "/api/watchlist/add") && m === "POST") {
      const b = await body(req);
      return json(res, 201, { watchlist: store.addWatchlist(uid, b.productId || b.id) });
    }
    if (p === "/api/watchlist" && m === "GET")
      return json(res, 200, { watchlist: store.listWatchlist(uid) });
    if ((mm = p.match(/^\/api\/watchlist\/([^/]+)$/)) && m === "DELETE")
      return json(res, 200, { watchlist: store.removeWatchlist(uid, mm[1]) });
    return json(res, 404, { error: "not found" });
  } catch (e) { return json(res, e.status || 400, { error: e.message }); }
});

if (require.main === module)
  server.listen(PORT, () => console.log("chainlyglobal on http://localhost:" + PORT));
module.exports = { server, store };
