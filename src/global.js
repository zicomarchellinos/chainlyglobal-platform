"use strict";
/** Pure logic for ChainlyGlobal (demo): katalog internasional bermerek fiktif,
 *  kurs fallback + spread, ongkir lintas negara, estimasi biaya impor.
 *  Uang asing dihitung dalam sen (integer) agar total persis; IDR integer. */

const SPREAD = 0.005; // 0,5% di atas kurs tengah saat konversi ke IDR
/** Kurs tengah fallback (IDR per 1 unit mata uang asing). Demo — bukan kurs live. */
const FX_RATES = { USD: 16_250, EUR: 17_500, GBP: 20_500, SGD: 12_100, JPY: 105, AUD: 10_600 };
const CURRENCIES = Object.keys(FX_RATES);
const effectiveRate = (mid) => (mid * 1005) / 1000; // kurs tengah + spread, tanpa galat float

const SHIPPING = {
  standard: { feeUsdCents: 1_299, label: "Standard", etaDays: "10-14 hari" },
  express:  { feeUsdCents: 2_499, label: "Express",  etaDays: "5-7 hari" },
  priority: { feeUsdCents: 3_999, label: "Priority", etaDays: "2-4 hari" },
  dhl:      { feeUsdCents: 4_999, label: "DHL Express", etaDays: "2-4 hari" },
};
/** Tahap progress order, sinkron dengan frontend. */
const ORDER_STAGES = ["created", "paid", "processing", "shipped",
                      "customs", "out", "delivered"];
const STAGE_LABELS = { created: "Pesanan dibuat", paid: "Dibayar",
  processing: "Diproses penjual", shipped: "Dikirim DHL",
  customs: "Bea cukai", out: "Diantar", delivered: "Terkirim" };
function makeAwb(seed) {
  let h = 5381; const s = String(seed);
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  let out = "";
  for (let i = 0; i < 10; i++) { h = (h * 1103515245 + 12345) >>> 0; out += String(h % 10); }
  return out;
}
function newShipment(order) {
  const created = new Date(order.createdAt || Date.now()).getTime();
  const carrier = order.shippingSpeed === "dhl" ? "DHL Express" : "Chainly Global Logistics";
  return { carrier, awb: makeAwb(order.id + order.createdAt), stage: 1,
    stageKey: ORDER_STAGES[1], demo: true,
    note: "Tracking simulasi demo, tidak terhubung ke sistem DHL sungguhan.",
    events: [0, 1].map((i) => ({ stage: i, key: ORDER_STAGES[i],
      label: STAGE_LABELS[ORDER_STAGES[i]],
      at: new Date(created + i * 60000).toISOString() })),
    customs: { status: "Menunggu tiba di Indonesia", dutyPaid: true }, pod: null };
}
function advanceShipment(shipment, toStage) {
  if (!shipment) fail("shipment tidak ditemukan", 404);
  const target = Math.min(6, Math.max(shipment.stage, Math.round(Number(toStage))));
  for (let i = shipment.stage + 1; i <= target; i++)
    shipment.events.push({ stage: i, key: ORDER_STAGES[i],
      label: STAGE_LABELS[ORDER_STAGES[i]], at: new Date().toISOString() });
  shipment.stage = target;
  shipment.stageKey = ORDER_STAGES[target];
  if (target >= 4) shipment.customs.status = "Lolos bea cukai, bea sudah dibayar";
  if (target >= 6) shipment.pod = { name: "Penerima", at: new Date().toISOString(),
    signature: "Ditandatangani penerima (demo)" };
  return shipment;
}
const IMPORT_FEE_RATE = 0.11; // estimasi demo: 11% dari subtotal (bukan tarif resmi)
const PAYMENT_METHODS = ["card-manual", "paylater"];

/** Produk internasional, merek fiktif, harga dasar USD (sen). shipsFrom: US/EU/SG/JP. */
const CATALOG = [
  { id: "nordpeak-headphones", name: "NordPeak Aurora Headphones ANC", brand: "NordPeak",
    category: "electronics", priceUsdCents: 12_999, shipsFrom: "US", rating: 4.8, reviews: 2314, stock: 140 },
  { id: "sakuralab-skincare", name: "SakuraLab Brightening Serum 30ml", brand: "SakuraLab",
    category: "beauty", priceUsdCents: 4_999, shipsFrom: "JP", rating: 4.9, reviews: 1876, stock: 320 },
  { id: "alpenwerk-backpack", name: "AlpenWerk Trail Backpack 25L", brand: "AlpenWerk",
    category: "fashion", priceUsdCents: 8_950, shipsFrom: "EU", rating: 4.7, reviews: 964, stock: 85 },
  { id: "merliontech-watch", name: "MerlionTech Pulse Smartwatch S2", brand: "MerlionTech",
    category: "electronics", priceUsdCents: 19_900, shipsFrom: "SG", rating: 4.6, reviews: 1204, stock: 210 },
  { id: "kaiten-knife-set", name: "Kaiten Damascus Knife Set 3 pcs", brand: "Kaiten",
    category: "home", priceUsdCents: 14_750, shipsFrom: "JP", rating: 4.9, reviews: 743, stock: 60 },
  { id: "libertybell-sneakers", name: "LibertyBell Runner Sneakers", brand: "LibertyBell",
    category: "fashion", priceUsdCents: 11_999, shipsFrom: "US", rating: 4.5, reviews: 3411, stock: 430 },
  { id: "fjordhome-lamp", name: "FjordHome Aurora Desk Lamp", brand: "FjordHome",
    category: "home", priceUsdCents: 6_499, shipsFrom: "EU", rating: 4.7, reviews: 512, stock: 175 },
  { id: "orchidbay-perfume", name: "OrchidBay Eau de Parfum 50ml", brand: "OrchidBay",
    category: "beauty", priceUsdCents: 7_899, shipsFrom: "SG", rating: 4.8, reviews: 689, stock: 260 },
  { id: "summitpro-jacket", name: "SummitPro Insulated Jacket", brand: "SummitPro",
    category: "sports", priceUsdCents: 16_500, shipsFrom: "US", rating: 4.6, reviews: 428, stock: 95 },
  { id: "hanabi-figure", name: "Hanabi Collectible Figure 1/7", brand: "Hanabi",
    category: "toys", priceUsdCents: 9_999, shipsFrom: "JP", rating: 5.0, reviews: 1567, stock: 45 },
  { id: "rheinbooks-atlas", name: "RheinBooks World Atlas Deluxe", brand: "RheinBooks",
    category: "books", priceUsdCents: 5_495, shipsFrom: "EU", rating: 4.8, reviews: 301, stock: 130 },
  { id: "straitsgadget-keyboard", name: "StraitsGadget Mech Keyboard 75%", brand: "StraitsGadget",
    category: "electronics", priceUsdCents: 10_499, shipsFrom: "SG", rating: 4.7, reviews: 2098, stock: 380 },
].map((p) => ({ ...p, priceUsd: p.priceUsdCents / 100, currency: "USD" }));

function fail(msg, code = 400) { const e = new Error(msg); e.status = code; throw e; }
const productById = (id) => CATALOG.find((p) => p.id === id) || null;

function fxTable() {
  const rates = {};
  for (const [cur, mid] of Object.entries(FX_RATES))
    rates[cur] = { mid, spread: SPREAD, effective: effectiveRate(mid) };
  return { base: "IDR", source: "fallback-demo", spread: SPREAD, rates,
           note: "Kurs fallback demo, bukan kurs live. Konversi ke IDR memakai kurs tengah + spread 0,5%." };
}

/** Konversi persis ke IDR: round(amount * kursTengah * 1,005) ke rupiah terdekat.
 *  Dihitung integer: sen * kurs * 1005 / 100000, jadi tidak ada galat float. */
function convertToIdr(amount, from) {
  const cur = String(from || "").toUpperCase();
  if (!(cur in FX_RATES)) fail(`mata uang tidak didukung: ${from || "(kosong)"} — pilihan: ${CURRENCIES.join(", ")}`);
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) fail("amount harus angka positif");
  const amountCents = Math.round(n * 100);
  const midRate = FX_RATES[cur];
  const idr = Math.round((amountCents * midRate * 1005) / 100_000);
  return { amount: amountCents / 100, from: cur, to: "IDR", midRate, spread: SPREAD,
           effectiveRate: effectiveRate(midRate), idr, amountIdr: idr };
}

/** Sen USD -> sen mata uang lain via kurs tengah (tanpa spread; spread hanya di IDR). */
function usdCentsTo(centsUsd, currency) {
  if (currency === "USD") return centsUsd;
  return Math.round((centsUsd * FX_RATES.USD) / FX_RATES[currency]);
}

/** Quote pesanan: subtotal + ongkir + estimasi impor, dalam mata uang pilihan
 *  (komponen dikonversi satu-satu agar jumlahnya persis) + ekuivalen IDR. */
function quoteOrder({ items, currency = "USD", shippingSpeed = "standard",
                      paymentMethod = "card-manual" } = {}) {
  const cur = String(currency || "USD").toUpperCase();
  if (!(cur in FX_RATES)) fail(`currency tidak didukung: ${currency} — pilihan: ${CURRENCIES.join(", ")}`);
  if (!(shippingSpeed in SHIPPING))
    fail(`shippingSpeed harus salah satu: ${Object.keys(SHIPPING).join(", ")}`);
  if (!PAYMENT_METHODS.includes(paymentMethod))
    fail(`paymentMethod harus salah satu: ${PAYMENT_METHODS.join(", ")}`);
  if (!Array.isArray(items) || !items.length) fail("items wajib diisi");

  const lines = items.map((it) => {
    const p = productById(it && (it.id || it.productId));
    if (!p) fail(`produk tidak ditemukan: ${(it && (it.id || it.productId)) || "(kosong)"}`, 404);
    const qty = Math.round(Number(it.qty) || 1);
    if (qty < 1 || qty > 99) fail("qty harus 1-99");
    return { id: p.id, name: p.name, brand: p.brand, shipsFrom: p.shipsFrom, qty,
             unitPriceUsdCents: p.priceUsdCents, lineTotalUsdCents: p.priceUsdCents * qty };
  });

  const subtotalUsdCents = lines.reduce((s, l) => s + l.lineTotalUsdCents, 0);
  const shippingUsdCents = SHIPPING[shippingSpeed].feeUsdCents;
  const importFeeUsdCents = Math.round(subtotalUsdCents * IMPORT_FEE_RATE);
  const totalUsdCents = subtotalUsdCents + shippingUsdCents + importFeeUsdCents;

  const subtotalCents = usdCentsTo(subtotalUsdCents, cur);
  const shippingCents = usdCentsTo(shippingUsdCents, cur);
  const importFeeCents = usdCentsTo(importFeeUsdCents, cur);
  const totalForeignCents = subtotalCents + shippingCents + importFeeCents;
  const fx = convertToIdr(totalForeignCents / 100, cur);

  return {
    items: lines, currency: cur, shippingSpeed,
    shippingEta: SHIPPING[shippingSpeed].etaDays, paymentMethod,
    subtotalUsdCents, shippingUsdCents, importFeeUsdCents, totalUsdCents,
    subtotalCents, shippingCents, importFeeCents, totalForeignCents,
    totalForeign: totalForeignCents / 100,
    fxRate: fx.midRate, fxSpread: SPREAD, fxEffectiveRate: fx.effectiveRate,
    totalIdr: fx.idr,
    status: paymentMethod === "paylater" ? "confirmed-paylater" : "pending-payment",
  };
}

/** ChainlyPrime: US$10/bulan, gratis ongkir, voucher US$10, cashback 50%
 *  maks US$20/transaksi dan US$100/bulan. Semua sen USD integer. */
const PRIME = { priceUsdCents: 1000, voucherUsdCents: 1000, cashbackRate: 0.5,
  cashbackCapTxCents: 2000, cashbackCapMonthCents: 10000, periodDays: 30 };
function primeCashbackCents(baseUsdCents, monthUsedCents = 0) {
  const base = Math.max(0, Math.round(Number(baseUsdCents) || 0));
  const room = Math.max(0, PRIME.cashbackCapMonthCents - Math.max(0, monthUsedCents));
  return Math.min(Math.round(base * PRIME.cashbackRate),
                  PRIME.cashbackCapTxCents, room);
}
function primeQuote({ subtotalUsdCents, shippingUsdCents, importFeeUsdCents,
                      voucherUsdCents = 0, monthCashbackUsedCents = 0 } = {}) {
  const sub = Math.max(0, Math.round(subtotalUsdCents || 0));
  const duty = Math.max(0, Math.round(importFeeUsdCents || 0));
  const voucher = Math.min(Math.max(0, Math.round(voucherUsdCents || 0)), sub + duty);
  const totalUsdCents = Math.max(0, sub + duty - voucher); // ongkir gratis
  return { shippingUsdCents: 0, shipSavedUsdCents: Math.max(0, shippingUsdCents || 0),
    voucherUsdCents: voucher, totalUsdCents,
    cashbackUsdCents: primeCashbackCents(sub - voucher, monthCashbackUsedCents) };
}

module.exports = { SPREAD, FX_RATES, CURRENCIES, SHIPPING, IMPORT_FEE_RATE,
                   PRIME, primeCashbackCents, primeQuote,
                   PAYMENT_METHODS, CATALOG, productById, fxTable,
                   convertToIdr, usdCentsTo, quoteOrder, fail,
                   ORDER_STAGES, STAGE_LABELS, makeAwb, newShipment, advanceShipment };
