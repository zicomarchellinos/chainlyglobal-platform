"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../src/global");

test("catalog: produk internasional, merek fiktif, USD, shipsFrom US/EU/SG/JP", () => {
  assert.ok(G.CATALOG.length >= 12);
  assert.deepEqual([...new Set(G.CATALOG.map((p) => p.shipsFrom))].sort(),
    ["EU", "JP", "SG", "US"]);
  for (const p of G.CATALOG) {
    assert.ok(p.brand && p.category && p.rating > 0 && p.rating <= 5);
    assert.equal(p.priceUsd, p.priceUsdCents / 100);
    assert.equal(p.currency, "USD");
  }
});

test("fx: tabel fallback + spread 0,5%", () => {
  const fx = G.fxTable();
  assert.equal(fx.base, "IDR");
  assert.equal(fx.source, "fallback-demo");
  assert.equal(fx.spread, 0.005);
  assert.equal(fx.rates.USD.mid, 16_250);
  assert.equal(fx.rates.USD.effective, 16_331.25);
  assert.equal(fx.rates.JPY.effective, 105.525);
});

test("convert ke IDR persis (kurs tengah + spread 0,5%, integer rupiah)", () => {
  // 100 * 16250 * 1,005
  assert.equal(G.convertToIdr(100, "USD").idr, 1_633_125);
  // 129,99 * 16250 * 1,005 = 2.122.899,1875 -> 2.122.899
  const c = G.convertToIdr(129.99, "USD");
  assert.equal(c.idr, 2_122_899);
  assert.equal(c.amountIdr, c.idr);
  assert.equal(c.effectiveRate, 16_331.25);
  // 10.000 * 105 * 1,005 ; 50 * 17500 * 1,005
  assert.equal(G.convertToIdr(10_000, "JPY").idr, 1_055_250);
  assert.equal(G.convertToIdr(50, "eur").idr, 879_375);
  assert.throws(() => G.convertToIdr(10, "XXX"), /tidak didukung/);
  assert.throws(() => G.convertToIdr(0, "USD"), /positif/);
  assert.throws(() => G.convertToIdr(-5, "USD"), /positif/);
});

test("quote order USD: subtotal + ongkir + estimasi impor = total asing & IDR persis", () => {
  const q = G.quoteOrder({
    items: [{ id: "nordpeak-headphones", qty: 2 }, { id: "sakuralab-skincare", qty: 1 }],
    currency: "USD", shippingSpeed: "standard", paymentMethod: "card-manual",
  });
  assert.equal(q.subtotalCents, 30_997);          // 2*12999 + 4999
  assert.equal(q.shippingCents, 1_299);           // standard
  assert.equal(q.importFeeCents, 3_410);          // round(30997 * 11%)
  assert.equal(q.totalForeignCents, 35_706);
  assert.equal(q.totalForeign, 357.06);
  assert.equal(q.totalIdr, 5_831_236);            // 357,06 * 16250 * 1,005
  assert.equal(q.totalIdr, G.convertToIdr(q.totalForeign, "USD").idr);
  assert.equal(q.status, "pending-payment");
});

test("quote order EUR: komponen dikonversi, jumlah persis, IDR dari total EUR", () => {
  const q = G.quoteOrder({
    items: [{ id: "nordpeak-headphones", qty: 2 }, { id: "sakuralab-skincare", qty: 1 }],
    currency: "EUR", shippingSpeed: "standard", paymentMethod: "paylater",
  });
  assert.equal(q.subtotalCents, 28_783);
  assert.equal(q.shippingCents, 1_206);
  assert.equal(q.importFeeCents, 3_166);
  assert.equal(q.totalForeignCents,
    q.subtotalCents + q.shippingCents + q.importFeeCents);
  assert.equal(q.totalForeignCents, 33_155);
  assert.equal(q.totalForeign, 331.55);
  assert.equal(q.totalIdr, 5_831_136);            // 331,55 * 17500 * 1,005
  assert.equal(q.status, "confirmed-paylater");
});

test("quote: kecepatan kirim & validasi", () => {
  const one = [{ id: "hanabi-figure", qty: 1 }];
  assert.equal(G.quoteOrder({ items: one, shippingSpeed: "express" }).shippingCents, 2_499);
  assert.equal(G.quoteOrder({ items: one, shippingSpeed: "priority" }).shippingCents, 3_999);
  assert.throws(() => G.quoteOrder({ items: [] }), /items/);
  assert.throws(() => G.quoteOrder({ items: [{ id: "tidak-ada" }] }), /tidak ditemukan/);
  assert.throws(() => G.quoteOrder({ items: one, currency: "XXX" }), /currency/);
  assert.throws(() => G.quoteOrder({ items: one, shippingSpeed: "kilat" }), /shippingSpeed/);
  assert.throws(() => G.quoteOrder({ items: one, paymentMethod: "transfer" }), /paymentMethod/);
});

test("ChainlyPrime: US$10, gratis ongkir, voucher, cashback 50% dengan cap", () => {
  assert.equal(G.PRIME.priceUsdCents, 1000);
  assert.equal(G.primeCashbackCents(1000), 500);        // 50% dari US$10
  assert.equal(G.primeCashbackCents(10000), 2000);     // cap US$20/transaksi
  assert.equal(G.primeCashbackCents(10000, 9500), 500); // sisa cap bulanan
  const q = G.primeQuote({ subtotalUsdCents: 18999, shippingUsdCents: 4999,
    importFeeUsdCents: 1520, voucherUsdCents: 1000 });
  assert.equal(q.shippingUsdCents, 0);
  assert.equal(q.shipSavedUsdCents, 4999);
  assert.equal(q.voucherUsdCents, 1000);
  assert.equal(q.totalUsdCents, 18999 + 1520 - 1000);
  assert.equal(q.cashbackUsdCents, 2000);
});

test("Saldo Global: voucher denominasi/custom, redeem sekali, split pay", () => {
  assert.deepEqual(G.WALLET.denominationsUsdCents, [1000, 2500, 5000, 10000]);
  assert.equal(G.walletAmountCents(37.5), 3750);          // custom
  assert.throws(() => G.walletAmountCents(0.5), /US\$1/);
  assert.throws(() => G.walletAmountCents(501), /US\$500/);
  const w = { balanceUsdCents: 500, vouchers: [], ledger: [] };
  const v = G.issueVoucher(25, { orderId: "CG1",
    gift: { name: "Rani", email: "rani@example.com", schedule: "later" } });
  assert.match(v.code, /^CGV-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(v.gift.emailStatus, "Terjadwal (simulasi demo)");
  w.vouchers.push(v);
  G.redeemVoucher(w, v.code.toLowerCase());
  assert.equal(w.balanceUsdCents, 3000);                  // 5 + 25
  assert.throws(() => G.redeemVoucher(w, v.code), /sudah diredeem/);
  assert.deepEqual(G.walletSplitPay(4599, 3000),
    { appliedUsdCents: 3000, remainingUsdCents: 1599, sufficient: false });
  assert.equal(G.walletSplitPay(4599, 5000).sufficient, true);
});
