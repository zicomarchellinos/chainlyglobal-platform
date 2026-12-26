"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createDb, DEMO_EMAIL, DEMO_PASSWORD } = require("../src/db");

test("store: demo user seeded, order & watchlist persisten di SQLite file", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "chainlyglobal-")), "db.sqlite");
  let store = createDb(file);
  const user = store.login(DEMO_EMAIL, DEMO_PASSWORD);
  assert.equal(user.email, DEMO_EMAIL);
  assert.throws(() => store.login(DEMO_EMAIL, "salah"), /salah/);
  const order = store.createOrder(user.id, {
    items: [{ id: "merliontech-watch", qty: 1 }],
    currency: "SGD", shippingSpeed: "express", paymentMethod: "paylater",
  });
  assert.equal(order.currency, "SGD");
  assert.equal(order.totalForeignCents,
    order.subtotalCents + order.shippingCents + order.importFeeCents);
  assert.ok(order.totalIdr > 0);
  store.addWatchlist(user.id, "kaiten-knife-set");
  store.db.close();

  store = createDb(file); // reopen: data harus tetap ada, seed tidak dobel
  assert.equal(store.listOrders(user.id).length, 1);
  assert.equal(store.listOrders(user.id)[0].id, order.id);
  assert.equal(store.listWatchlist(user.id).length, 1);
  assert.equal(store.login(DEMO_EMAIL, DEMO_PASSWORD).id, user.id);
  store.db.close();
});
