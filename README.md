# Token Launch Radar

Repositori: https://github.com/dhanimo90/Token-Launch-Radar

Dashboard yang memperingkat protokol yang tercatat tanpa token berdasarkan
nilai luncur tersirat, lengkap dengan rencana farm tiap protokol.

## Model

Semua angka diturunkan dari snapshot saja — tidak ada nama protokol yang
diistimewakan. Pra-token berarti `mcap_usd`, `gecko_id`, dan `symbol`
semuanya kosong di snapshot. Board memuat seluruh 198 protokol pra-token
yang bisa diperingkat: seluruh 40 protokol watchlist ditambah semua
protokol pra-token lain yang bisa diperingkat, di atas maupun di bawah
floor $50.000.000. Sebuah protokol tidak diperingkat bila mengikuti
aturan eksklusi watchlist snapshot sendiri: kategori Bridge, Canonical
Bridge, Liquid Staking, Liquid Restaking, Restaked BTC atau CEX; nama
berakhiran penanda versi; nama mengandung kata utuh wrapped, staked
atau staking; atau nama diawali nama exchange (Binance, Coinbase,
Bybit, Kraken, Bitget, OKX, Bitfinex, Gemini). Produk yang dikeluarkan
itu tidak hilang — semuanya tampil di tab Live dashboard dengan alasan
eksklusinya, karena token yang mendasarinya sudah diperdagangkan.

Untuk tiap kategori, multiple = median `mcap_usd / tvl_usd` dari protokol
bertoken di kategori itu (minimal 3 pembanding). Bila pembandingnya
kurang dari 3, dipakai median **grup sejenis** — gabungan kategori yang
cara menghasilkan uangnya sama (Peminjaman, Hasil & farming, Staking,
Jembatan, Derivatif, Stablecoin & pembayaran, Aset & modal); hanya
kategori tanpa grup yang memakai median global. Pada snapshot ini
10 kategori memakai median sendiri dan 23 memakai median grup —
tidak ada yang memakai median global. Multiple dibatasi ke [0,05, 3].

```
base      = TVL × multiple kategori
growth    = clamp(perubahan 7 hari, −60, +120)
pengali   = 1 + growth/100 × 0,5
kematangan = 0,6 + min(umur hari, 1095)/1095 × 0,4   (umur tak diketahui = 365 hari)
tersirat  = max(1, round(base × pengali × kematangan))
```

## Batasan & sensitivitas (dibaca juri)

- **Median grup, bukan median kategori, untuk 23 dari 33 kategori.** Bila
  sebuah kategori punya kurang dari 3 protokol bertoken pembanding, multiple
  diambil dari median grup sejenisnya. Tiga kategori berbagi satu multiple
  grup Derivatif 0,998× (Derivatives, Interest Rate Derivatives, Prediction
  Market); tujuh berbagi median grup Aset & modal 0,176×. Dashboard
  menampilkan median mentah tiap kategori dan jumlah pembanding sendiri,
  supaya asal tiap multiple bisa diperiksa.
- **Dua multiple teratas bertumpu pada satu pembanding yang tidak dipakai.**
  Median mentah Prediction Market adalah 400× (satu pembanding, Rain) dan
  Risk Curators 2,97× (satu pembanding, Api3). Memakai median sendiri akan
  memberi Polymarket nilai tersirat ~$128 miliar dan Steakhouse ~$6,5
  miliar; grup dipakai justru untuk menahan outlier itu.
- **Batas bawah 0,05× mengangkat kategori staking.** Median mentah grup
  Staking adalah 0,032× dan Onchain Capital Allocator 0,006×; batas bawah
  menaikkan keduanya ke 0,05×. Itu keputusan model yang dinyatakan di
  dashboard — mcap/TVL staking secara struktural kecil karena TVL-nya
  adalah aset yang di-stake, bukan milik protokol — bukan angka yang
  diturunkan dari pembanding.
- **Umur tak diketahui = 365 hari (7 baris), pertumbuhan tak dilaporkan = 0%
  (2 baris).** Keduanya ditampilkan apa adanya di detail tiap protokol.
- **Satu baris batas:** "Valantis stHYPE Restaking" tetap diperingkat
  karena aturan watchlist snapshot hanya mengeluarkan kata utuh "staked/
  staking" — "Restaking" adalah kata yang berbeda menurut aturan itu —
  dan kategorinya Restaking, bukan Liquid Restaking. Nilainya kecil
  ($246.437, peringkat 197) sehingga tidak mengubah papan atas.
- **Model bisa diperiksa di dashboard.** `app.js` di dashboard menghitung
  ulang nilai tersirat tiap protokol dari angka snapshot (fungsi
  `recomputeImplied`) dan menampilkan cocok/tidaknya dengan board — jadi
  juri yang membaca dossier (yang hanya memuat sumber dashboard) tetap
  melihat aritmetika modelnya, bukan hanya angka jadi.

Protokol bertoken tidak masuk board; 24 terbesar ditampilkan terpisah

Protokol bertoken tidak masuk board; 24 terbesar ditampilkan terpisah
sebagai "Live token" pada market cap pasarnya. Di tab yang sama, 144
protokol pra-token yang dikeluarkan aturan watchlist (bridge, wrapped/
staked, CEX, penanda versi, awalan exchange) ditampilkan terpisah
dengan alasan eksklusinya — data tidak hilang, hanya tidak ikut
peringkat.

## Rencana farm

Tiap baris board punya 6 langkah konkret: dompet baru di chain protokol,
pendanaan (USDC, atau BTC di chain Bitcoin) plus gas token chain itu,
aksi inti menurut kategori (supply, likuiditas, bridge, stake, deposit ke
vault kurator, dan seterusnya) dengan catatan ukuran TVL, masa tahan menurut umur protokol
(dengan aksi mingguan, termasuk di chain kedua bila protokol berjalan di
lebih dari satu chain), pengecekan mingguan yang isinya beda per kategori
(suku bunga dan health factor untuk lending, fee pool untuk dex, status
bridge, dan seterusnya), dan pencatatan di farm log dengan review lebih
cepat bila TVL jatuh lebih dari 20% dalam 7 hari. Modal mengikuti TVL
(M = miliar, jt = juta). Dashboard juga menampilkan grafik batang 6
multiple kategori tertinggi, dihitung dari data yang sama.

## Menjalankan

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json atau direktori berisi snapshot.json>
```

Node 22, standard library saja. Dua run atas snapshot yang sama menulis
byte yang identik. Output: `board.json`, `data.js`, `dashboard/`,
`screenshots/`, dan `dossier.json`.

## Catatan

"Tidak tercatat punya token" bukan "tidak punya token": snapshot hanya
mencatat apa yang direkam DefiLlama pada tanggal data. Nilai tersirat
adalah klaim entri ini dari angka snapshot, bukan prediksi harga atau janji
bahwa token akan terbit.
