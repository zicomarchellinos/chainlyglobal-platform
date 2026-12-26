"use strict";
/** SQLite persistence (node:sqlite, built into Node >=22). Demo data only. */
const { DatabaseSync } = require("node:sqlite");
const crypto = require("node:crypto");
const G = require("./global");

const DEMO_EMAIL = "chainly@chainly.id";
const DEMO_PASSWORD = "chainly-demo";
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
const now = () => new Date().toISOString();
const id = (p) => p + crypto.randomBytes(5).toString("hex").toUpperCase();

function createDb(path = process.env.CHAINLYGLOBAL_DB || ":memory:") {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users(
      id TEXT PRIMARY KEY, email TEXT UNIQUE, password_hash TEXT, name TEXT);
    CREATE TABLE IF NOT EXISTS orders(
      id TEXT PRIMARY KEY, user_id TEXT, items TEXT, currency TEXT,
      shipping_speed TEXT, payment_method TEXT, status TEXT,
      subtotal_cents INTEGER, shipping_cents INTEGER, import_fee_cents INTEGER,
      total_foreign_cents INTEGER, total_usd_cents INTEGER,
      fx_rate REAL, fx_spread REAL, total_idr INTEGER, created_at TEXT,
      shipment TEXT, cancel_reason TEXT);
    CREATE TABLE IF NOT EXISTS watchlist(
      user_id TEXT, product_id TEXT, created_at TEXT,
      PRIMARY KEY(user_id, product_id));
  `);

  function seed() {
    if (db.prepare("SELECT id FROM users WHERE email=?").get(DEMO_EMAIL)) return;
    db.prepare("INSERT INTO users VALUES(?,?,?,?)").run(
      "USR-DEMO", DEMO_EMAIL, hash(DEMO_PASSWORD), "Pengguna Demo Chainly");
  }

  const getUser = (uid) => db.prepare(
    "SELECT id,email,name FROM users WHERE id=?").get(uid);
  const login = (email, password) => {
    const u = db.prepare("SELECT * FROM users WHERE email=?").get(String(email || "").toLowerCase());
    if (!u || u.password_hash !== hash(String(password || ""))) G.fail("email atau kata sandi salah", 401);
    return getUser(u.id);
  };

  const orderRow = (r) => r && ({
    id: r.id, items: JSON.parse(r.items), currency: r.currency,
    shippingSpeed: r.shipping_speed, paymentMethod: r.payment_method, status: r.status,
    subtotalCents: r.subtotal_cents, shippingCents: r.shipping_cents,
    importFeeCents: r.import_fee_cents, totalForeignCents: r.total_foreign_cents,
    totalForeign: r.total_foreign_cents / 100, totalUsdCents: r.total_usd_cents,
    fxRate: r.fx_rate, fxSpread: r.fx_spread, totalIdr: r.total_idr,
    createdAt: r.created_at,
    shipment: r.shipment ? JSON.parse(r.shipment) : null,
    cancelReason: r.cancel_reason || null,
  });

  function createOrder(uid, input) {
    const q = G.quoteOrder(input);
    const oid = id("CG-");
    const createdAt = now();
    const shipment = G.newShipment({ id: oid, shippingSpeed: q.shippingSpeed, createdAt });
    db.prepare(`INSERT INTO orders(id,user_id,items,currency,shipping_speed,
      payment_method,status,subtotal_cents,shipping_cents,import_fee_cents,
      total_foreign_cents,total_usd_cents,fx_rate,fx_spread,total_idr,
      created_at,shipment) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      oid, uid, JSON.stringify(q.items), q.currency, q.shippingSpeed,
      q.paymentMethod, q.status, q.subtotalCents, q.shippingCents,
      q.importFeeCents, q.totalForeignCents, q.totalUsdCents,
      q.fxRate, q.fxSpread, q.totalIdr, createdAt, JSON.stringify(shipment));
    return { ...orderRow(db.prepare("SELECT * FROM orders WHERE id=?").get(oid)),
             shippingEta: q.shippingEta, fxEffectiveRate: q.fxEffectiveRate };
  }
  const listOrders = (uid) => db.prepare(
    "SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC, rowid DESC").all(uid).map(orderRow);
  function getOrder(uid, oid) {
    const r = db.prepare("SELECT * FROM orders WHERE id=? AND user_id=?").get(oid, uid);
    if (!r) G.fail("pesanan tidak ditemukan", 404);
    return orderRow(r);
  }

  function findByAwb(awb) {
    const d = String(awb || "").replace(/\D/g, "");
    const rows = db.prepare("SELECT * FROM orders WHERE shipment IS NOT NULL").all();
    const r = rows.find((x) => {
      try { return JSON.parse(x.shipment).awb === d; } catch (e) { return false; }
    });
    if (!r) G.fail("nomor resi tidak ditemukan", 404);
    return orderRow(r);
  }
  function advanceTracking(awb, toStage) {
    const o = findByAwb(awb);
    if (o.status === "cancelled") G.fail("pesanan sudah dibatalkan", 409);
    const sh = G.advanceShipment(o.shipment,
      toStage == null ? o.shipment.stage + 1 : toStage);
    const status = ["processing", "processing", "processing", "shipped",
                    "customs", "out-for-delivery", "delivered"][sh.stage];
    db.prepare("UPDATE orders SET shipment=?, status=? WHERE id=?")
      .run(JSON.stringify(sh), status, o.id);
    return { ...o, shipment: sh, status };
  }
  function cancelOrder(uid, oid, reason) {
    const o = getOrder(uid, oid);
    if (o.status === "cancelled") G.fail("pesanan sudah dibatalkan", 409);
    if (o.shipment && o.shipment.stage >= 3)
      G.fail("pesanan sudah dikirim, tidak bisa dibatalkan, ajukan retur setelah tiba", 409);
    db.prepare("UPDATE orders SET status='cancelled', cancel_reason=? WHERE id=?")
      .run(String(reason || "Berubah pikiran"), oid);
    return { ...getOrder(uid, oid),
      refund: { amountIdr: o.totalIdr, method: o.paymentMethod,
        note: o.paymentMethod === "paylater"
          ? "Tagihan PayLater dibatalkan (demo)"
          : "Refund ke kartu asal disimulasikan (demo)" } };
  }

  function addWatchlist(uid, productId) {
    const p = G.productById(productId);
    if (!p) G.fail(`produk tidak ditemukan: ${productId || "(kosong)"}`, 404);
    db.prepare("INSERT OR IGNORE INTO watchlist VALUES(?,?,?)").run(uid, p.id, now());
    return listWatchlist(uid);
  }
  function removeWatchlist(uid, productId) {
    db.prepare("DELETE FROM watchlist WHERE user_id=? AND product_id=?").run(uid, productId);
    return listWatchlist(uid);
  }
  const listWatchlist = (uid) => db.prepare(
    "SELECT product_id AS productId, created_at AS addedAt FROM watchlist WHERE user_id=? ORDER BY created_at, rowid")
    .all(uid).map((r) => ({ ...r, product: G.productById(r.productId) }));

  for (const col of ["shipment TEXT", "cancel_reason TEXT"]) {
    try { db.exec("ALTER TABLE orders ADD COLUMN " + col); } catch (e) { /* sudah ada */ }
  }

  seed();
  return { db, login, getUser, createOrder, listOrders, getOrder,
           findByAwb, advanceTracking, cancelOrder,
           addWatchlist, removeWatchlist, listWatchlist };
}

module.exports = { createDb, DEMO_EMAIL, DEMO_PASSWORD };
