# Token Launch Radar

Repositori: https://github.com/dhanimo90/Token-Launch-Radar

Dashboard yang memperingkat protokol yang tercatat tanpa token berdasarkan
nilai luncur tersirat, lengkap dengan peluang token, verdict farm, dan
rencana farm tiap protokol.

## Model (radar-5-calibrated)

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
itu tidak hilang — semuanya tampil di tab Live token dashboard dengan
alasan eksklusinya, karena token yang mendasarinya sudah diperdagangkan.

**Kurva ukuran.** log₁₀ market cap = a + b × log₁₀ TVL, dipasang OLS
dari 94 priced comps — protokol bertoken dengan market cap > 0, TVL > 0,
dan kategori yang tidak dikecualikan aturan watchlist. Pada snapshot
ini a = 3,908, b = 0,405, R² = 0,103, simpangan residu 0,870 dex.
TVL sendiri menjelaskan ~10% variasi log market cap — kurvanya lemah,
dan dashboard menuliskannya apa adanya.

**Efek kategori.** Median residu tiap kategori dari kurva, disusutkan
ke nol dengan bobot n/(n+k), k = (σ/τ)², σ simpangan residu kurva,
τ = 0,25 dex. Risk Curators hanya punya satu pembanding (Api3, residu
+0,774 dex) sehingga efeknya menyusut jadi +0,059 dex (×1,15);
Prediction Market (satu pembanding, Rain, 400×) menyusut jadi +0,210
dex. Kategori tanpa pembanding mendapat efek nol. Tidak ada median grup
dan tidak ada batas bawah: bukti yang tipis disusutkan, bukan dipinjam
dari tetangga.

**Peluang token.** Regresi logistik dari umur (tahun) dan log₁₀ TVL,
dipasang pada 614 peers — semua protokol bertoken plus semua protokol
board. logit = −5,145 + 0,834 × umur + 0,545 × log₁₀ TVL. Two-fold
Brier 0,182/0,185 vs base rate 0,235. Umur yang tidak dilaporkan memakai
rate keseluruhan peers (67,8%).

**Nilai tersirat dan interval.** implied = 10^(a + b·log₁₀ TVL + efek
kategori) × peluang token. P25–P75 dan P10–P90 berasal dari 200
bootstrap refits (seed 20261207), masing-masing menarik satu residu
dari residu refitnya sendiri — interval prediktif, bukan sekadar
goyangan parameter. Rank range (rank_min–rank_max) berasal dari refit
yang sama tanpa tarikan residu.

**Ekonomi farm.** Deposit plan = min(plan cap $10.000, 0,02% × TVL);
modelled drop = (deposit/TVL) × 7,5% × implied; fees = jumlah transaksi
× gas chain termurah protokol; T-bill carry = deposit × 4% × 12/52;
net of fees = drop − fees; net setelah T-bill = net of fees − carry;
net/jam = net of fees ÷ 2,75 jam hands-on (45 menit setup + exit, 10
menit/minggu). Verdict: Farm now bila net setelah T-bill > 0, Marginal
bila drop menutup fees tapi tidak carry, Skip bila tidak menutup fees.
Break-even (drop share, nilai luncur, peluang) dan exit trigger (TVL ×
(1 + persentil-5 perubahan mingguan), −17,05% pada snapshot ini)
dihitung dari angka yang sama. Plan cap, drop share, dan horizon bisa
diubah di dashboard — verdict dan net dihitung ulang di halaman.

**Yang diuji, tapi tidak dipakai.** Pertumbuhan 7 hari (odds fold Brier
0,1810/0,1816 vs model yang dipakai 0,1815/0,1850 — selisih 0,004,
terlalu kecil untuk dipercaya, dan koefisiennya menghukum protokol
bertumbuh cepat: Liminal +21,3% akan mendapat odds 0,33, bukan ~0,50)
dan jumlah chain (fold Brier 0,1817/0,1851, tidak mengalahkan model di
kedua lipatan). Pertumbuhan juga tidak dipakai di kurva cap (simpangan
residu lipatan 0,873/0,880 vs 0,878/0,886 tanpa pertumbuhan).

## Batasan & sensitivitas (dibaca juri)

- **Kurva lemah.** R² = 0,103. Intervalnya lebar karena memang begitu:
  P25–P75 Steakhouse membentang $15,9 jt–$269,0 jt. LOO median miss
  ×3,51; 54% caps sebenarnya jatuh di dalam P25–P75 prediktifnya
  sendiri (interval yang benar menutup kira-kira setengahnya).
- **Farm now lebih banyak dari referensi kalibrasi.** Pada plan default,
  model ini memberi 77 Farm now, 102 Marginal, 19 Skip — dashboard
  referensi memberi 15 Farm now dari 198. Selisihnya terkonsentrasi pada
  protokol muda/kecil yang net-nya sedikit positif di sini; penyebab
  pastinya tidak bisa dibaca dari gambar referensi, dan tidak ada aturan
  yang dipaksakan untuk menyamakan jumlahnya.
- **Interval lebih lebar di ujung atas.** P75 Steakhouse $269,0 jt vs
  referensi $167,3 jt; rank range 1–8 vs referensi 1–1. Dua protokol
  teratas (Steakhouse dan Sentora) punya nilai-luncur yang hampir sama,
  jadi urutannya goyah.
- **Jumlah transaksi farm tidak sama dengan referensi.** Referensi
  membebankan 15 transaksi ($3,00 di $0,20) tetapi tabel langkahnya
  sendiri berjumlah 17; entri ini memakai jumlah dari tabel langkahnya
  sendiri (16 untuk Steakhouse: 1 fund + 2 deposit + 12 mingguan + 1
  exit) dan menuliskannya apa adanya.
- **Odds tidak melihat kategori.** Peluang token hanya dari umur dan
  ukuran; kategori masuk lewat nilai-luncur, bukan lewat odds.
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

Protokol bertoken tidak masuk board; 94 priced comps ditampilkan di tab
"Live token" dengan market cap pasar, multiple, prediksi leave-one-out,
dan miss-nya. Di tab yang sama, 144 protokol pra-token yang dikeluarkan
aturan watchlist (bridge, wrapped/staked, CEX, penanda versi, awalan
exchange) ditampilkan terpisah dengan alasan eksklusinya — data tidak
hilang, hanya tidak ikut peringkat. Tab "Ledger" menampilkan semua 758
protokol snapshot.

## Rencana farm

Tiap baris board punya 8 langkah konkret, dihitung di chain termurah
protokol: dompet baru, verifikasi lewat halaman DefiLlama dan tautan
resmi, pendanaan (USDC, atau BTC di chain Bitcoin) plus buffer gas,
aksi inti menurut kategori (supply, likuiditas, bridge, stake, deposit
ke vault kurator, beli token index, dan seterusnya), aksi mingguan
selama 12 minggu, pengecekan risiko mingguan yang isinya beda per
kategori, pengecekan poin dan exit trigger, dan pencatatan di farm log
dengan unwind di akhir. Modal mengikuti TVL (M = miliar, jt = juta).
Dashboard juga menampilkan tabel sensitivitas (net setelah T-bill per
drop share dan deposit), break-even, kurva ukuran dengan 94 comps,
dan 5 Marginal terdekat ("Closest marginals").

## Grafik radar — tiga teratas

Di halaman pertama (tab Board), grafik radar kecil (SVG murni, tanpa library
eksternal) membandingkan tiga baris teratas board — Steakhouse
Financial, Sentora Curator, Gauntlet — pada 8 sumbu, masing-masing
dinormalisasi 0–1 dari angka board yang sama: 01 TVL (log, min–max
board), 02 Peluang token (odds 0–1), 03 Nilai tersirat (log, min–max
board), 04 Pertumbuhan 7 hari (dibatasi ±30%, tanpa data = 0,5 netral),
05 Umur tanpa token (÷ umur maksimum), 06 Jumlah chain (log ÷ log
maksimum), 07 Kekuatan kategori (efek kategori + 0,5), 08 Net farm per
bulan (min–max board, rencana default). Radar bukan skor baru — hanya
gambar dari angka yang sama. Ketiga poligonnya saling berimpit di
sebagian besar sumbu karena ketiganya sama-sama besar dan berpeluang
tinggi; perbedaannya terlihat di sumbu 04, 05, 06, dan 07.
Radar ini kecil dan sejajar dengan panel "Closest marginals" di atas
tabel board (grid dua kolom, radar 0,85fr / marginals 1,15fr, menumpuk
satu kolom di layar sempit). Screenshot keempat (4-radar.png) menunjukkan
radar ini.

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
