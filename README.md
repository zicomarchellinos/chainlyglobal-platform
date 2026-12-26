# ChainlyGlobal

Marketplace mata uang asing ala Amazon untuk ekosistem Chainly: produk
internasional bermerek **fiktif**, harga dasar USD, dikirim dari US/EU/SG/JP,
checkout dalam mata uang asing pilihan dengan ekuivalen IDR yang persis.
Satu akun ChainlySSO dengan layanan Chainly lain.

**Demo live:** https://zmsg.my.id/chainlyglobal/

> Demo fiktif — bukan toko sungguhan. Kurs adalah tabel fallback demo (bukan
> kurs live), estimasi biaya impor bukan tarif resmi, dan tidak ada pembayaran
> nyata yang diproses.

## Menjalankan

Butuh Node.js >= 22 (memakai `node:http` + `node:sqlite`, nol dependensi).

```bash
npm start          # http://localhost:4186
npm test           # node --test tests/*.test.js
```

Environment: `PORT` (default `4186`), `CHAINLYGLOBAL_DB` (path file SQLite;
default in-memory).

Akun demo (ChainlySSO): `chainly@chainly.id` / `chainly-demo`.

## Aturan uang (persis, tanpa galat float)

- Uang asing dihitung dalam **sen integer**; IDR dalam rupiah integer.
- Kurs tengah fallback (IDR per unit): USD 16.250 · EUR 17.500 · GBP 20.500 ·
  SGD 12.100 · JPY 105 · AUD 10.600.
- Konversi ke IDR memakai **spread 0,5%**: `IDR = round(amount × kursTengah × 1,005)`,
  dihitung integer sebagai `sen × kurs × 1005 / 100000`.
  Contoh: USD 129,99 → Rp2.122.899; USD 100 → Rp1.633.125.
- Total pesanan = subtotal + ongkir + estimasi impor, dihitung dulu dalam sen
  USD lalu tiap komponen dikonversi ke mata uang pilihan (via kurs tengah,
  tanpa spread) agar jumlah komponen persis sama dengan total asing.
  Ekuivalen IDR diambil dari total asing itu dengan spread 0,5%.
- Ongkir (USD): `standard` 12,99 (10–14 hari) · `express` 24,99 (5–7 hari) ·
  `priority` 39,99 (2–4 hari) · `dhl` DHL Express 49,99 (2–4 hari).
- Setiap pesanan dapat shipment dengan nomor resi 10 digit dan progress
  7 tahap: dibuat, dibayar, diproses, dikirim, bea cukai, diantar, terkirim.
  Tracking DHL Express adalah simulasi demo, tidak terhubung ke sistem DHL.
- Cancel order hanya sebelum tahap dikirim, refund sesuai metode bayar.
- Estimasi biaya impor demo: 11% dari subtotal (dibulatkan ke sen terdekat).
- Metode bayar: `card-manual` → status `pending-payment`;
  `paylater` → status `confirmed-paylater`.

Contoh: 2× NordPeak Headphones (USD 129,99) + 1× SakuraLab Serum (USD 49,99),
standard, USD → subtotal 309,97 + ongkir 12,99 + impor 34,10 = **USD 357,06**
= **Rp5.831.236**. Dalam EUR: **EUR 331,55** = **Rp5.831.136**.

## API

Publik:

| Method | Path | Keterangan |
|---|---|---|
| GET | `/api/health` | `{ ok: true, app: "chainlyglobal" }` |
| GET | `/api/catalog` | Produk + kategori + shipsFrom + ongkir; filter `?category=&shipsFrom=&q=` |
| GET | `/api/fx` | Tabel kurs fallback + spread 0,5% + kurs efektif |
| POST | `/api/fx/convert` | `{ amount, from }` → ekuivalen IDR persis |
| POST | `/api/auth/login` | `{ email, password }` → `{ token, user }` |
| POST | `/api/orders/quote` | Pratinjau total tanpa menyimpan pesanan |
| GET | `/api/tracking/:awb` | Tracking pengiriman demo by nomor resi |

Wajib login (`Authorization: Bearer <token>`):

| Method | Path | Keterangan |
|---|---|---|
| GET | `/api/me` | Pengguna saat ini |
| POST | `/api/orders` | Buat pesanan `{ items:[{id,qty}], currency, shippingSpeed, paymentMethod }` |
| GET | `/api/orders` | Daftar pesanan pengguna |
| GET | `/api/orders/:id` | Detail pesanan |
| POST | `/api/orders/:id/cancel` | Batalkan pesanan sebelum dikirim, refund demo |
| POST | `/api/tracking/:awb/advance` | Majukan status tracking (simulasi demo) |
| POST | `/api/watchlist` (alias `/api/watchlist/add`) | `{ productId }` tambah ke watchlist (idempoten) |
| GET | `/api/watchlist` | Daftar watchlist + data produk |
| DELETE | `/api/watchlist/:productId` | Hapus dari watchlist |

## ChainlyPrime

Langganan demo US$10/bulan di demo live: gratis semua ongkir termasuk DHL Express,
voucher gratis US$10 tiap periode, cashback 50% dari harga barang setelah voucher
(maks US$20 per transaksi dan US$100 per bulan, masuk setelah barang terkirim).
Logika murni ada di `PRIME`, `primeCashbackCents`, dan `primeQuote` di `src/global.js`.
Bea impor tetap dibayar anggota.

## Saldo ChainlyGlobal dan voucher

Saldo dolar demo untuk membayar pesanan ChainlyGlobal, penuh atau sebagian
(sisanya kartu). Top up dari produk voucher gift card US$10/25/50/100 dan
nominal custom US$1–500: kode `CGV-XXXX-XXXX-XXXX` muncul langsung di halaman
sukses setelah pembayaran, tersimpan di detail orderan dan halaman Saldo &
Voucher, bisa diredeem sekali tap (sekali pakai, berlaku 12 bulan) atau
dikirim ke email penerima sebagai hadiah dengan jadwal kirim. Pengiriman
email adalah simulasi demo berlabel jelas, tidak ada email asli yang terkirim.
Top up langsung juga bisa dari saldo ChainlyBank (PIN) dan kartu lewat
Chainly Secure. Cancel pesanan mengembalikan saldo yang dipakai; voucher yang
sudah diredeem membuat pesanan tidak bisa dibatalkan. Cashback ChainlyPrime
bisa diarahkan masuk ke saldo ini. Logika murni ada di `WALLET`,
`walletAmountCents`, `issueVoucher`, `redeemVoucher`, dan `walletSplitPay`
di `src/global.js`.

## Struktur

```
server.js          # node:http, tabel rute
src/global.js      # katalog, kurs, konversi, quote pesanan (murni, tanpa I/O)
src/db.js          # SQLite (node:sqlite): users, orders, watchlist + seed demo
public/index.html  # placeholder yang menautkan demo live
tests/             # node:test — konversi persis, total order, auth gate, katalog
```

## Lisensi

MIT — lihat [LICENSE](LICENSE).
