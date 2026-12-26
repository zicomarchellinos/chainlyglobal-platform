"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { server } = require("../server");

let base, token;
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

async function call(method, path, body, auth = true) {
  const res = await fetch(base + path, { method,
    headers: { "content-type": "application/json",
      ...(auth && token ? { authorization: "Bearer " + token } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json() };
}

test("health + catalog + fx publik", async () => {
  const h = await call("GET", "/api/health", null, false);
  assert.deepEqual(h.data, { ok: true, app: "chainlyglobal" });
  const cat = await call("GET", "/api/catalog", null, false);
  assert.ok(cat.data.products.length >= 12);
  assert.deepEqual([...cat.data.shipsFrom].sort(), ["EU", "JP", "SG", "US"]);
  assert.ok(cat.data.categories.includes("electronics"));
  const jp = await call("GET", "/api/catalog?shipsFrom=JP", null, false);
  assert.ok(jp.data.products.length >= 1);
  assert.ok(jp.data.products.every((p) => p.shipsFrom === "JP"));
  const fx = await call("GET", "/api/fx", null, false);
  assert.equal(fx.data.spread, 0.005);
  assert.equal(fx.data.rates.USD.effective, 16_331.25);
});

test("convert endpoint persis", async () => {
  const c = await call("POST", "/api/fx/convert", { amount: 129.99, from: "USD" }, false);
  assert.equal(c.status, 200);
  assert.equal(c.data.idr, 2_122_899);
  assert.equal(c.data.to, "IDR");
  const bad = await call("POST", "/api/fx/convert", { amount: 10, from: "XXX" }, false);
  assert.equal(bad.status, 400);
});

test("auth gate: orders & watchlist wajib login; login demo ChainlySSO", async () => {
  assert.equal((await call("GET", "/api/orders", null, false)).status, 401);
  assert.equal((await call("POST", "/api/orders",
    { items: [{ id: "hanabi-figure" }] }, false)).status, 401);
  assert.equal((await call("GET", "/api/watchlist", null, false)).status, 401);
  assert.equal((await call("POST", "/api/watchlist",
    { productId: "hanabi-figure" }, false)).status, 401);
  const bad = await call("POST", "/api/auth/login",
    { email: "chainly@chainly.id", password: "salah" }, false);
  assert.equal(bad.status, 401);
  const ok = await call("POST", "/api/auth/login",
    { email: "chainly@chainly.id", password: "chainly-demo" }, false);
  assert.equal(ok.status, 200);
  token = ok.data.token; assert.ok(token);
  assert.equal(ok.data.user.email, "chainly@chainly.id");
});

test("order USD card-manual: total asing + IDR persis, tersimpan & terdaftar", async () => {
  const created = await call("POST", "/api/orders", {
    items: [{ id: "nordpeak-headphones", qty: 2 }, { id: "sakuralab-skincare", qty: 1 }],
    currency: "USD", shippingSpeed: "standard", paymentMethod: "card-manual",
  });
  assert.equal(created.status, 201);
  const o = created.data.order;
  assert.match(o.id, /^CG-/);
  assert.equal(o.subtotalCents, 30_997);
  assert.equal(o.shippingCents, 1_299);
  assert.equal(o.importFeeCents, 3_410);
  assert.equal(o.totalForeignCents, 35_706);
  assert.equal(o.totalForeign, 357.06);
  assert.equal(o.totalIdr, 5_831_236);
  assert.equal(o.status, "pending-payment");
  const list = await call("GET", "/api/orders");
  assert.equal(list.data.orders.length, 1);
  assert.equal(list.data.orders[0].id, o.id);
  const detail = await call("GET", "/api/orders/" + o.id);
  assert.equal(detail.data.order.totalIdr, 5_831_236);
});

test("order EUR paylater: status confirmed-paylater, total EUR + IDR persis", async () => {
  const created = await call("POST", "/api/orders", {
    items: [{ id: "nordpeak-headphones", qty: 2 }, { id: "sakuralab-skincare", qty: 1 }],
    currency: "EUR", shippingSpeed: "standard", paymentMethod: "paylater",
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.order.totalForeign, 331.55);
  assert.equal(created.data.order.totalIdr, 5_831_136);
  assert.equal(created.data.order.status, "confirmed-paylater");
  assert.equal((await call("GET", "/api/orders")).data.orders.length, 2);
  const bad = await call("POST", "/api/orders",
    { items: [{ id: "tidak-ada" }], currency: "USD" });
  assert.equal(bad.status, 404);
});

test("watchlist: tambah idempoten, list berisi produk, hapus", async () => {
  const add = await call("POST", "/api/watchlist", { productId: "hanabi-figure" });
  assert.equal(add.status, 201);
  assert.equal(add.data.watchlist.length, 1);
  assert.equal(add.data.watchlist[0].product.name, "Hanabi Collectible Figure 1/7");
  const again = await call("POST", "/api/watchlist/add", { productId: "hanabi-figure" });
  assert.equal(again.data.watchlist.length, 1);
  await call("POST", "/api/watchlist", { productId: "nordpeak-headphones" });
  assert.equal((await call("GET", "/api/watchlist")).data.watchlist.length, 2);
  const removed = await call("DELETE", "/api/watchlist/hanabi-figure");
  assert.equal(removed.data.watchlist.length, 1);
  const bad = await call("POST", "/api/watchlist", { productId: "tidak-ada" });
  assert.equal(bad.status, 404);
});
