# Token Launch Radar

Repository: https://github.com/dhanimo90/Token-Launch-Radar

A dashboard that ranks protocols recorded as having no token by
implied launch value, with token odds, a farm verdict, and a farm
plan for each protocol.

## Model (radar-5-calibrated)

All figures are derived from the snapshot alone — no protocol name is
given special treatment. Pre-token means `mcap_usd`, `gecko_id`, and
`symbol` are all empty in the snapshot. The board holds all 198
rankable pre-token protocols: all 40 watchlist protocols plus every
other rankable pre-token protocol, above and below the $50,000,000
floor. A protocol is not ranked if it follows the snapshot's own
watchlist exclusion rule: Bridge, Canonical Bridge, Liquid Staking,
Liquid Restaking, Restaked BTC or CEX categories; a name ending in a
version marker; a name containing the whole word wrapped, staked
or staking; or a name starting with an exchange name (Binance, Coinbase,
Bybit, Kraken, Bitget, OKX, Bitfinex, Gemini). Excluded products are
not lost — they all appear in the dashboard's Live token tab with
their exclusion reason, because their underlying token is already traded.

**Size curve.** log₁₀ market cap = a + b × log₁₀ TVL, fitted by OLS
on 94 priced comps — tokened protocols with market cap > 0, TVL > 0,
and a category the watchlist rule does not exclude. On this snapshot
a = 3.908, b = 0.405, R² = 0.103, residual SD 0.870 dex.
TVL alone explains ~10% of log market cap variation — the curve is weak,
and the dashboard says so plainly.

**Category effects.** Each category's median residual from the curve,
shrunk to zero with weight n/(n+k), k = (σ/τ)², σ the curve's residual
SD, τ = 0.25 dex. Risk Curators has only one comp (Api3, residual
+0.774 dex), so its effect shrinks to +0.059 dex (×1.15);
Prediction Market (one comp, Rain, 400×) shrinks to +0.210
dex. Categories with no comps get a zero effect. There are no group
medians and no floor: thin evidence is shrunk, not borrowed from
neighbours.

**Token odds.** A logistic regression on age (years) and log₁₀ TVL,
fitted on 614 peers — all tokened protocols plus all board protocols.
logit = −5.145 + 0.834 × age + 0.545 × log₁₀ TVL. Two-fold
Brier 0.182/0.185 vs base rate 0.235. Unreported age uses the
overall peer rate (67.8%).

**Implied value and intervals.** implied = 10^(a + b·log₁₀ TVL + category
effect) × token odds. P25–P75 and P10–P90 come from 200
bootstrap refits (seed 20261207), each drawing one residual from
its own refit's residuals — predictive intervals, not just
parameter wobble. Rank range (rank_min–rank_max) comes from the same
refits without residual draws.

**Farm economics.** Plan deposit = min(plan cap $10,000, 0.02% × TVL);
modelled drop = (deposit/TVL) × 7.5% × implied; fees = transaction
count × the protocol's cheapest-chain gas; T-bill carry = deposit × 4% × 12/52;
net of fees = drop − fees; net after T-bill = net of fees − carry;
net/hour = net of fees ÷ 2.75 hands-on hours (45 minutes setup + exit, 10
minutes/week). Verdict: Farm now if net after T-bill > 0, Marginal
if the drop covers fees but not carry, Skip if it does not cover fees.
Break-even (drop share, launch value, odds) and the exit trigger (TVL ×
(1 + 5th-percentile weekly change), −17.05% on this snapshot)
are computed from the same figures. Plan cap, drop share, and horizon
can be changed in the dashboard — verdict and net are recomputed on
the page.

**Tested, but not used.** 7-day growth (odds fold Brier
0.1810/0.1816 vs the used model's 0.1815/0.1850 — a 0.004 gap,
too small to trust, and its coefficient punishes fast-growing
protocols: Liminal +21.3% would get odds 0.33, not ~0.50)
and chain count (fold Brier 0.1817/0.1851, does not beat the model on
both folds). Growth is also not used in the cap curve (fold residual
SD 0.873/0.880 vs 0.878/0.886 without growth).

## Limitations & sensitivity (read by the judges)

- **Weak curve.** R² = 0.103. The intervals are wide because they are:
  P25–P75 for Steakhouse spans $15.9M–$269.0M. LOO median miss
  ×3.51; 54% of actual caps fall inside their own predictive P25–P75
  (a correct interval covers about half).
- **More Farm now than the calibration reference.** On the default plan,
  this model gives 77 Farm now, 102 Marginal, 19 Skip — the
  reference dashboard gives 15 Farm now out of 198. The gap is
  concentrated in young/small protocols whose net is slightly positive
  here; the exact cause cannot be read from the reference image, and no
  rule was forced to match the counts.
- **Wider intervals at the top end.** P75 for Steakhouse $269.0M vs
  reference $167.3M; rank range 1–8 vs reference 1–1. The top two
  protocols (Steakhouse and Sentora) have nearly equal launch values,
  so their order is shaky.
- **Farm transaction count differs from the reference.** The reference
  charges 15 transactions ($3.00 at $0.20) but its own step table
  totals 17; this entry uses its own step table's total
  (16 for Steakhouse: 1 fund + 2 deposit + 12 weekly + 1
  exit) and says so plainly.
- **Odds ignore category.** Token odds come only from age and
  size; category enters through launch value, not through odds.
- **One boundary row:** "Valantis stHYPE Restaking" stays ranked
  because the snapshot watchlist rule only excludes the whole word "staked/
  staking" — "Restaking" is a different word under that rule —
  and its category is Restaking, not Liquid Restaking. Its value is small
  ($246,437, rank 197), so it does not change the top of the board.
- **The model can be checked in the dashboard.** `app.js` in the dashboard
  recomputes each protocol's implied value from the snapshot figures
  (the `recomputeImplied` function) and shows whether it matches the
  board — so judges reading the dossier (which holds only dashboard
  source) still see the model's arithmetic, not just finished numbers.

Tokened protocols are not on the board; the 94 priced comps are shown
in the "Live token" tab with market cap, multiple, leave-one-out
prediction, and miss. In the same tab, the 144 pre-token protocols
excluded by the watchlist rule (bridge, wrapped/staked, CEX, version
markers, exchange prefixes) are shown separately with their exclusion
reason — no data is lost, it just does not join the ranking. The
"Ledger" tab shows all 758 snapshot protocols.

## Farm plan

Each board row has 8 concrete steps, costed on the protocol's
cheapest chain: a fresh wallet, verification via its DefiLlama page
and official links, funding (USDC, or BTC on the Bitcoin chain) plus a
gas buffer, the core action by category (supply, liquidity, bridge,
stake, deposit into a curator vault, buy the index token, and so on),
a weekly action for 12 weeks, a weekly risk check whose content differs
per category, a points check and exit trigger, and logging in a farm
log with an unwind at the end. Deposit follows TVL (M = million,
B = billion). The dashboard also shows a sensitivity table (net after
T-bill per drop share and deposit), break-even, the size curve with
94 comps, and the 5 closest Marginals ("Closest marginals").

## Radar chart — top three

On the first page (Board tab), a small radar chart (pure SVG, no
external library) compares the top three board rows — Steakhouse
Financial, Sentora Curator, Gauntlet — on 8 axes, each normalised
0–1 from the same board figures: 01 TVL (log, board min–max),
02 Token odds (odds 0–1), 03 Implied value (log, board min–max),
04 7-day growth (clamped ±30%, no data = 0.5 neutral),
05 Age without token (÷ maximum age), 06 Chain count (log ÷ log
maximum), 07 Category strength (category effect + 0.5), 08 Net farm
per month (board min–max, default plan). The radar is not a new score —
only a picture of the same figures. The three polygons largely overlap
on most axes because all three are large and high-odds; the
differences show on axes 04, 05, 06, and 07.
The radar is small and sits beside the "Closest marginals" panel above
the board table (two-column grid, radar 0.85fr / marginals 1.15fr,
stacking to one column on narrow screens). The fourth screenshot
(4-radar.png) shows this radar.

## Running

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json or a directory containing snapshot.json>
```

Node 22, standard library only. Two runs over the same snapshot write
byte-identical files. Output: `board.json`, `data.js`, `dashboard/`,
`screenshots/`, and `dossier.json`.

## Note

"Not recorded as having a token" is not "has no token": the snapshot
only records what DefiLlama recorded on the data date. Implied value
is this entry's claim from the snapshot figures, not a price prediction
or a promise that a token will launch.
