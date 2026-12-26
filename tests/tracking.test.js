"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../src/global");
const { createDb, DEMO_EMAIL, DEMO_PASSWORD } = require("../src/db");

test("quote DHL Express: ongkir tercepat dan label carrier", () => {
  const q = G.quoteOrder({ items: [{ id: "nordpeak-headphones", qty: 1 }],
    currency: "USD", shippingSpeed: "dhl", paymentMethod: "card-manual" });
  assert.equal(q.shippingCents, 4_999);
  assert.equal(q.shippingEta, "2-4 hari");
});

test("order DHL dapat AWB 10 digit, tracking maju sampai terkirim", () => {
  const store = createDb(":memory:");
  const user = store.login(DEMO_EMAIL, DEMO_PASSWORD);
  const o = store.createOrder(user.id, {
    items: [{ id: "nordpeak-headphones", qty: 1 }],
    currency: "USD", shippingSpeed: "dhl", paymentMethod: "card-manual" });
  assert.equal(o.shipment.carrier, "DHL Express");
  assert.match(o.shipment.awb, /^\d{10}$/);
  assert.equal(o.shipment.stage, 1);
  const found = store.findByAwb(o.shipment.awb);
  assert.equal(found.id, o.id);
  const done = store.advanceTracking(o.shipment.awb, 6);
  assert.equal(done.shipment.stage, 6);
  assert.equal(done.status, "delivered");
  assert.ok(done.shipment.pod);
  assert.equal(done.shipment.events.length, 7);
  assert.throws(() => store.findByAwb("0000000000"), /tidak ditemukan/);
});

test("cancel sebelum dikirim refund, sesudah dikirim ditolak", () => {
  const store = createDb(":memory:");
  const user = store.login(DEMO_EMAIL, DEMO_PASSWORD);
  const a = store.createOrder(user.id, {
    items: [{ id: "sakuralab-skincare", qty: 1 }],
    currency: "USD", shippingSpeed: "dhl", paymentMethod: "paylater" });
  const cancelled = store.cancelOrder(user.id, a.id, "Berubah pikiran");
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.refund.amountIdr, a.totalIdr);
  assert.throws(() => store.cancelOrder(user.id, a.id), /sudah dibatalkan/);

  const b = store.createOrder(user.id, {
    items: [{ id: "sakuralab-skincare", qty: 1 }],
    currency: "USD", shippingSpeed: "dhl", paymentMethod: "card-manual" });
  store.advanceTracking(b.shipment.awb, 3);
  assert.throws(() => store.cancelOrder(user.id, b.id), /sudah dikirim/);
});
