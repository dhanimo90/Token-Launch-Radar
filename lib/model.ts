// Token launch radar — value model.
//
// Everything here is derived from the sealed snapshot's own numbers. No
// protocol name is ever special-cased: the same arithmetic scores every row,
// so a protocol the snapshot has never named before is scored the same way
// the moment it appears in a future snapshot.
//
//   pre-token   mcap_usd, gecko_id and symbol are all null.
//   rankable    pre-token, and it passes the snapshot's own watchlist
//               exclusion rule (see exclusionReason): the rule that keeps
//               a wrapped, staked or bridged product of a token that
//               already trades off the watchlist. A pre-token protocol
//               that fails the rule is not ranked; it is shown apart in
//               the dashboard's Live tab, with its reason, so no data is
//               lost — only the ranking is kept to pure pre-token names.
//   comps       per category, the median mcap/tvl of live-token protocols
//               (mcap present, tvl > 0, not CEX). Fewer than 3 comps in a
//               category falls back to the median of its peer group — a
//               fixed set of economically similar categories (same kind of
//               business, same way a token would be valued) — and only a
//               category with no peer group at all falls back to the
//               global median over all live protocols. Every multiple is
//               clamped to [0.05, 3]. Groups are defined by category
//               similarity only, never by protocol name.
//   base        tvl_usd x multiple of the protocol's category.
//   growth      change_7d clamped to [-60, 120]; growth multiplier is
//               1 + growth/100 x 0.5.
//   maturity    age in days from listed_at to as_of (unknown age counts
//               as 365 days); multiplier is 0.6 + min(age, 1095)/1095 x 0.4.
//   implied     max(1, round(base x growth multiplier x maturity
//               multiplier)), never above 1e14.
//
// The board is every rankable pre-token protocol in the snapshot: the
// whole watchlist plus every other rankable protocol, above the floor
// or below it. Live-token protocols never enter the board; the dashboard
// shows the largest 24 of them apart, at their market cap, labelled as
// traded. Pre-token protocols that fail the watchlist exclusion rule are
// likewise kept off the board and shown apart in the Live tab, with the
// rule that excluded them — a bridge or a wrapped/staked product is a
// claim about a token that already trades, not a new launch to rank.

export interface ExcludedRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  reason: string;
}

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface CategoryMultiple {
  category: string | null;
  multiple: number;
  comps: number;
  source: 'category' | 'group' | 'global';
  group: string | null;
  /** Live comps in the category itself, however few — the number the
   *  group fallback saw. Shown in the dashboard so a reader can tell
   *  a group median from a category's own thin evidence. */
  own_comps: number;
  /** The category's own median mcap/TVL before any clamp, or null when
   *  it has no live comps at all. Unclamped on purpose: the gap between
   *  this and `multiple` is where the 0.05 floor (or the group fallback)
   *  did the work — e.g. Prediction Market's only live comp sits at
   *  400x, and Risk Curators' only live comp at 2.97x, so neither
   *  category's own median could be used as-is. */
  own_median: number | null;
}

export interface ModelDetail {
  base_multiple: number;
  base_value_usd: number;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  age_days: number | null;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: null;
  listed_at: string | null;
  gecko_id: null;
  symbol: null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: ModelDetail;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number;
  listed_at: string | null;
}

export interface RadarData {
  as_of: string;
  floor_usd: number;
  model_version: string;
  multiples: CategoryMultiple[];
  global_multiple: number;
  categories: string[];
  chains: string[];
  counts: { protocols: number; watchlist: number; board: number; early: number; live: number; excluded: number };
  rows: BoardRow[];
  live: LiveRow[];
  excluded: ExcludedRow[];
}

export const MODEL_VERSION = 'radar-4-watchlist-rule';
export const LIVE_ROWS = 24;
export const MAX_IMPLIED = 100_000_000_000_000;

/**
 * Peer groups for the multiple fallback. Each group gathers categories
 * whose protocols earn money the same way, so a token issued by one of
 * them would be valued against the same kind of business:
 *
 *   Peminjaman      lending and credit: supplying collateral, borrowing,
 *                   and the managers that sit on top of it.
 *   Hasil & farming yield: putting capital to work for a return, alone
 *                   or levered, and the managers that route it.
 *   Staking        locking a chain asset and holding the receipt token.
 *   Jembatan       moving value between chains.
 *   Derivatif      priced exposure without holding the asset: perps,
 *                   basis, rates, and prediction markets.
 *   Stablecoin     stable-value and payment rails.
 *   Aset & modal   real-world and managed capital: tokenised assets,
 *                   funds, curators, indexes, cover, and the rails that
 *                   settle them.
 *
 * A category with at least 3 live comps of its own never uses its group.
 * The group median is the median over every live-token protocol in the
 * whole group, so no single outlier category can set it. Groups are
 * fixed here, in code, and apply to every category the same way.
 */
export const CATEGORY_GROUPS: { group: string; categories: string[] }[] = [
  { group: 'Peminjaman', categories: ['Lending', 'CDP', 'CDP Manager', 'Collateral Markets', 'Uncollateralized Lending'] },
  { group: 'Hasil & farming', categories: ['Yield', 'Yield Aggregator', 'Farm', 'Leveraged Farming', 'Liquidity Manager'] },
  { group: 'Staking', categories: ['Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'Staking Pool', 'Restaking', 'Anchor BTC', 'Decentralized BTC'] },
  { group: 'Jembatan', categories: ['Bridge', 'Canonical Bridge', 'Cross Chain Bridge'] },
  { group: 'Derivatif', categories: ['Derivatives', 'Basis Trading', 'Interest Rate Derivatives', 'Prediction Market'] },
  { group: 'Stablecoin & pembayaran', categories: ['Stablecoin Wrapper', 'Dual-Token Stablecoin', 'Payments'] },
  { group: 'Aset & modal', categories: ['RWA', 'Onchain Capital Allocator', 'CeDeFi', 'Risk Curators', 'Indexes', 'Insurance', 'Governance Incentives', 'OTC Marketplace', 'Crypto Card Issuer', 'Chain'] },
];

/** The peer group a category belongs to, or null when it has none. */
export function groupFor(category: string | null): string | null {
  if (category === null) return null;
  for (const g of CATEGORY_GROUPS) {
    if (g.categories.includes(category)) return g.group;
  }
  return null;
}

const VERSION_MARKER = /\s(V\d+|v\d+|\d+\.\d+)$/;

/**
 * The snapshot's own watchlist exclusion rule (RULES.txt, "The snapshot"):
 * a protocol is kept off the watchlist — and therefore off this board —
 * when it is a wrapped, staked or bridged product of a token that already
 * trades. The rule, applied exactly as the snapshot states it:
 *
 *   - category is Bridge, Canonical Bridge, Liquid Staking, Liquid
 *     Restaking, Restaked BTC or CEX;
 *   - name ends in a version marker (a space followed by V2, v2, 2.0
 *     or the like);
 *   - name carries a whole word wrapped, staked or staking, in any
 *     case ("Restaking" is a different word and does not count);
 *   - name begins with an exchange's name (Binance, Coinbase, Bybit,
 *     Kraken, Bitget, OKX, Bitfinex or Gemini).
 *
 * The snapshot's parentProtocol field is not among its ten fields, so
 * that part of the house rule cannot be checked here and is not claimed.
 * Returns the first rule that excludes the protocol, as an Indonesian
 * reason string for the dashboard, or null when the protocol is rankable.
 */
const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

export function exclusionReason(p: SnapshotProtocol): string | null {
  if (EXCLUDED_CATEGORIES.has(p.category ?? '')) return `Kategori ${p.category}`;
  if (VERSION_MARKER.test(p.name)) return 'Nama berakhiran penanda versi';
  if (WRAPPED_WORD.test(p.name)) return 'Nama mengandung kata wrapped/staked/staking';
  if (EXCHANGE_PREFIX.test(p.name)) return 'Nama diawali nama exchange';
  return null;
}
const DAY_MS = 86_400_000;

function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Whole days from a YYYY-MM-DD date to the snapshot's as_of date. */
function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, Math.floor((end - start) / DAY_MS));
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

export function parseSnapshot(text: string): Snapshot {
  const doc = JSON.parse(text) as Snapshot;
  if (!doc || typeof doc.as_of !== 'string' || !Array.isArray(doc.protocols) || !Array.isArray(doc.watchlist)) {
    throw new Error('snapshot: expected as_of, protocols and watchlist');
  }
  return doc;
}

/**
 * One multiple per category, from the live-token protocols only. A
 * category with at least three live comps uses its own median. Below
 * that it uses its peer group's median (every live-token protocol in
 * the group), and only a category with no peer group — or a group that
 * is itself thinner than three — borrows the global median, so a thin
 * category never inherits one outlier's multiple.
 */
export function categoryMultiples(snapshot: Snapshot): { multiples: CategoryMultiple[]; global: number } {
  const live = snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.mcap_usd !== null && p.tvl_usd > 0 && p.category !== 'CEX',
  );
  const global = clamp(median(live.map((p) => p.mcap_usd! / p.tvl_usd)), 0.05, 3);
  const byCategory = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? '';
    const bucket = byCategory.get(key) ?? [];
    bucket.push(p.mcap_usd! / p.tvl_usd);
    byCategory.set(key, bucket);
  }
  const byGroup = new Map<string, number[]>();
  for (const g of CATEGORY_GROUPS) {
    const values: number[] = [];
    for (const cat of g.categories) values.push(...(byCategory.get(cat) ?? []));
    byGroup.set(g.group, values);
  }
  const wanted = new Set<string>();
  for (const p of snapshot.protocols) {
    if (isRankable(p)) wanted.add(p.category ?? '');
  }
  const multiples: CategoryMultiple[] = [...wanted].sort().map((key) => {
    const category = key === '' ? null : key;
    const comps = byCategory.get(key) ?? [];
    const ownMedian = comps.length === 0 ? null : median(comps);
    if (comps.length >= 3) {
      return { category, multiple: clamp(median(comps), 0.05, 3), comps: comps.length, source: 'category' as const, group: groupFor(category), own_comps: comps.length, own_median: ownMedian };
    }
    const group = groupFor(category);
    const groupComps = group === null ? [] : byGroup.get(group) ?? [];
    if (group !== null && groupComps.length >= 3) {
      return { category, multiple: clamp(median(groupComps), 0.05, 3), comps: groupComps.length, source: 'group' as const, group, own_comps: comps.length, own_median: ownMedian };
    }
    return { category, multiple: global, comps: comps.length, source: 'global' as const, group, own_comps: comps.length, own_median: ownMedian };
  });
  return { multiples, global };
}

function multipleFor(multiples: CategoryMultiple[], global: number, category: string | null): number {
  const found = multiples.find((m) => m.category === category);
  return found === undefined ? global : found.multiple;
}

/** The core action a farm plan asks for, chosen by the protocol's category. */
function coreAction(category: string | null): { verb: string; detail: string } {
  switch (category) {
    case 'Lending':
    case 'CDP':
    case 'CDP Manager':
    case 'Collateral Markets':
      return { verb: 'supply', detail: 'supply collateral and borrow a small amount against it' };
    case 'Dexs':
    case 'Yield':
    case 'Yield Aggregator':
    case 'Liquidity Manager':
    case 'Farm':
    case 'Leveraged Farming':
      return { verb: 'add liquidity', detail: 'add liquidity to the busiest pool and keep the LP position open' };
    case 'Bridge':
    case 'Canonical Bridge':
    case 'Cross Chain Bridge':
      return { verb: 'bridge', detail: 'bridge a modest amount between the two chains the protocol serves best' };
    case 'Staking Pool':
    case 'Restaking':
    case 'Liquid Staking':
    case 'Liquid Restaking':
    case 'Restaked BTC':
      return { verb: 'stake', detail: 'stake and hold the receipt token in the same wallet' };
    case 'Perpetual':
    case 'Derivatives':
    case 'Basis Trading':
    case 'Interest Rate Derivatives':
      return { verb: 'open margin', detail: 'open a small margined position and close it after the hold period' };
    case 'Prediction Market':
      return { verb: 'take a position', detail: 'take a small position in an active market and let it settle' };
    case 'Stablecoin Wrapper':
    case 'Dual-Token Stablecoin':
      return { verb: 'mint and deposit', detail: 'mint the stable asset and deposit it in the protocol vault' };
    case 'RWA':
      return { verb: 'mint a yield asset', detail: 'mint the yield-bearing asset and hold it to maturity' };
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
    case 'CeDeFi':
      return { verb: 'deposit into a vault', detail: 'deposit into the protocol vault with the deepest liquidity and hold the vault share token' };
    case 'Indexes':
      return { verb: 'buy the index token', detail: 'buy the index token and hold it in the same wallet' };
    case 'Insurance':
      return { verb: 'buy cover', detail: 'buy cover for a position you already hold elsewhere' };
    default:
      return { verb: 'deposit USDC', detail: 'deposit USDC into the protocol and leave it working' };
  }
}

function capitalFor(tvl: number): number {
  // Thresholds in the task's Indonesian shorthand: M = miliar (billion),
  // jt = juta (million). Checked largest first, so every tier is reachable.
  if (tvl >= 5_000_000_000) return 250;
  if (tvl >= 1_000_000_000) return 150;
  if (tvl >= 100_000_000) return 100;
  return 50;
}

/** The gas token a chain charges fees in, by the chain name the snapshot uses. Chains not listed here fall back to a generic phrase. */
const GAS_TOKEN: Record<string, string> = {
  Ethereum: 'ETH', Solana: 'SOL', Base: 'ETH', Binance: 'BNB', Arbitrum: 'ETH', Bitcoin: 'BTC',
  'Hyperliquid L1': 'HYPE', Avalanche: 'AVAX', Plasma: 'XPL', Optimism: 'ETH', Berachain: 'BERA',
  Polygon: 'POL', Unichain: 'ETH', Sonic: 'S', Linea: 'ETH', Sui: 'SUI', 'Plume Mainnet': 'PLUME',
  Mantle: 'MNT', Starknet: 'ETH', Scroll: 'ETH', Celo: 'CELO', 'zkSync Era': 'ETH', Sei: 'SEI',
  Tron: 'TRX', Cardano: 'ADA', Cronos: 'CRO', Near: 'NEAR', Aptos: 'APT', Kava: 'KAVA',
  Moonbeam: 'GLMR', Fraxtal: 'frxETH', 'Polygon zkEVM': 'ETH', Mode: 'ETH', ZetaChain: 'ZETA',
  Ronin: 'RON', Astar: 'ASTR', TON: 'TON', Morph: 'ETH', 'X Layer': 'OKB', Fantom: 'FTM',
  Bittensor: 'TAO', Algorand: 'ALGO', Metis: 'METIS', Soneium: 'ETH', Taiko: 'ETH', Story: 'IP',
  MegaETH: 'ETH', Flare: 'FLR', Katana: 'ETH', Arc: 'USDC', Monad: 'MON', Hemi: 'ETH', Ink: 'ETH',
  Plume: 'PLUME', TAC: 'TON', BOB: 'ETH', 'World Chain': 'ETH', Blast: 'ETH', RSK: 'RBTC',
  CORE: 'CORE', Stellar: 'XLM', Ripple: 'XRP', Doge: 'DOGE', Litecoin: 'LTC', Provenance: 'HASH',
  XION: 'XION', Evmos: 'EVMOS', Klaytn: 'KLAY', Flow: 'FLOW', Peaq: 'PEAQ', Nibiru: 'NIBI',
  Filecoin: 'FIL', ApeChain: 'APE', Moonriver: 'MOVR', OKExChain: 'OKT', 'Op_Bnb': 'BNB',
  Manta: 'MANTA', Lisk: 'LISK', Zircuit: 'ETH', Saga: 'SAGA', Zcash: 'ZEC', Goat: 'BTC',
  Bitlayer: 'BTC', Chiliz: 'CHZ', Aleo: 'ALEO', 'XRPL EVM': 'XRP', Swellchain: 'ETH', Corn: 'BTC',
  Telos: 'TLOS', 'Bifrost Network': 'BNC', 'BSquared': 'BTC', Stacks: 'STX', RISE: 'ETH',
  Noble: 'USDC', Sophon: 'SOPH', XDC: 'XDC', 'Babylon Genesis': 'BABY', 'HashKey Chain': 'HSK',
  Shibarium: 'BONE', Mixin: 'XIN', Hibachi: 'ETH', Proton: 'XPR', Qubic: 'QUBIC', 'Reya Network': 'ETH',
  HeLa: 'HLUSD', ThunderCore: 'TT', Strato: 'STOS', Canton: 'CC',
  Pulse: 'PLS', 'BOT Chain': 'BOT', MetalL2: 'ETH', Wanchain: 'WAN', FunctionX: 'FX', Bitrock: 'BROCK',
  Energi: 'NRG', Odyssey: 'ODY', Songbird: 'SGB', WEMIX: 'WEMIX', '0G': '0G', Endurance: 'ACE',
  Rayls: 'RLS', 'Elysium Kinetiq': 'LAVA',
};

function gasToken(chain: string): string {
  return GAS_TOKEN[chain] ?? 'the chain\u2019s gas token';
}

/** The asset a farm position is funded in: BTC on Bitcoin, USDC elsewhere. */
function fundAsset(chain: string): string {
  return chain === 'Bitcoin' ? 'BTC' : 'USDC';
}

/** What the weekly check looks at, by the protocol's category family. */
function checkDetail(category: string | null): string {
  switch (category) {
    case 'Lending':
    case 'CDP':
    case 'CDP Manager':
    case 'Collateral Markets':
    case 'Uncollateralized Lending':
      return 'check the borrow rate and the health factor of your position';
    case 'Dexs':
    case 'Liquidity Manager':
    case 'Farm':
    case 'Leveraged Farming':
      return 'check the fees your pool position has earned';
    case 'Bridge':
    case 'Canonical Bridge':
    case 'Cross Chain Bridge':
      return 'check the bridge\u2019s official status page for delays or paused routes';
    case 'Staking Pool':
    case 'Restaking':
    case 'Liquid Staking':
    case 'Liquid Restaking':
    case 'Restaked BTC':
      return 'check the staking rewards rate and any unlock or unbonding period';
    case 'Perpetual':
    case 'Derivatives':
    case 'Basis Trading':
    case 'Interest Rate Derivatives':
      return 'check the funding rate and your margin level';
    case 'Prediction Market':
      return 'check whether the market you entered has settled';
    case 'RWA':
    case 'Onchain Capital Allocator':
    case 'CeDeFi':
    case 'Risk Curators':
      return 'check the yield accrual and the next payout date';
    case 'Yield':
    case 'Yield Aggregator':
      return 'check the yield rate and whether the vault still compounds';
    case 'Stablecoin Wrapper':
    case 'Dual-Token Stablecoin':
      return 'check the peg and the redemption rate';
    default:
      return 'check the position and any points balance there';
  }
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * Six concrete farm steps for one board row. Every step carries what it
 * costs and how long it takes, and the wording varies with the protocol's
 * category, its main chain (gas token and funding asset), its size (TVL
 * tier), how many chains it runs on, and whether its TVL is falling — so
 * two rows rarely read the same.
 */
export function farmPlan(row: BoardRow): string[] {
  const capital = capitalFor(row.tvl_usd);
  const hold = holdDaysFor(row.age_days);
  const chain = row.chains[0] ?? 'its main chain';
  const action = coreAction(row.category);
  const cat = row.category ?? 'no category listed';
  const asset = fundAsset(chain);
  const gas = gasToken(chain);
  const tierNote =
    // The pool/vault note names where the deepest liquidity sits. It fits
    // supply, liquidity and vault actions, but not buying an index token
    // (no pool) — and the vault action already names the deepest-
    // liquidity vault in its own wording, so repeating it would read
    // "vault ... largest pool or vault ... vault" three times in one step.
    action.verb === 'deposit into a vault' || action.verb === 'buy the index token'
      ? ''
      : row.tvl_usd >= 1_000_000_000
        ? ' in the protocol\u2019s largest pool or vault, where the deepest liquidity sits'
        : row.tvl_usd < 100_000_000
          ? ' in one position — the pools here are thin, so splitting it would cost more in gas than it earns'
          : '';
  const secondChain =
    row.chains.length > 1
      ? `; every second week, do the same small action on ${row.chains[1]} instead, so both chains the protocol runs on show activity`
      : '';
  const falling = row.change_7d !== null && row.change_7d <= -20;
  const reviewDays = falling ? 14 : hold;
  const growthNote = falling
    ? ` — its TVL fell ${Math.abs(row.change_7d!).toFixed(1)}% in the last 7 days, so watch it closely`
    : '';
  return [
    `Create a fresh wallet on ${chain} for ${row.name} only, write its seed phrase on paper and store it offline, never in a screenshot or chat; cost $0, about 10 minutes.`,
    `Fund that wallet with $${capital} in ${asset} on ${chain}, plus about $5 in ${gas} for fees, from an exchange withdrawal or a wallet you already use; cost about $${capital + 5}, about 15 minutes.`,
    `On ${row.name} (${cat}) on ${chain}, ${action.detail} with the full $${capital}${tierNote}: ${action.verb} in one transaction, confirm the position shows in the protocol dashboard, and save the transaction hash; cost about $1-3 in gas, about 20 minutes.`,
    `Keep the position open for ${hold} days and return once a week to repeat the same kind of small action (about $10), so the wallet shows steady use rather than one deposit and nothing after${secondChain}; cost about $10 a week plus gas, ${hold} days in total.`,
    `Once a week, open only the official points or rewards page of ${row.name} and ${checkDetail(row.category)}; never pay anyone to claim points, never connect the wallet to a lookalike site, and never share the seed phrase; cost $0, about 5 minutes a week.`,
    `Write every deposit, date and transaction hash in a farm log for ${row.name} (a note or spreadsheet)${growthNote}, then review the log after ${reviewDays} days and decide whether to keep, add to, or close the position; cost $0, about 10 minutes.`,
  ];
}

export function scoreRow(
  p: SnapshotProtocol,
  multiples: CategoryMultiple[],
  global: number,
  asOf: string,
  watchlist: boolean,
): BoardRow {
  const multiple = multipleFor(multiples, global, p.category);
  const age = ageDays(p.listed_at, asOf);
  const growth = clamp(p.change_7d ?? 0, -60, 120);
  const growthMult = 1 + (growth / 100) * 0.5;
  const maturityMult = 0.6 + (Math.min(age ?? 365, 1095) / 1095) * 0.4;
  const base = p.tvl_usd * multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult));
  const row: BoardRow = {
    rank: 0,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: [...p.chains],
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: null,
    listed_at: p.listed_at,
    gecko_id: null,
    symbol: null,
    token_status: 'pre-token',
    watchlist,
    age_days: age,
    implied_value_usd: implied,
    model: {
      // Full precision on purpose, not rounded: the dashboard recomputes
      // the implied value from these very fields (see app.js
      // recomputeImplied), and rounding here would make its check miss by
      // a few dollars on the largest rows. Display code rounds; the
      // model fields never do.
      base_multiple: multiple,
      base_value_usd: Math.round(base),
      growth_pct: growth,
      growth_multiplier: growthMult,
      maturity_multiplier: maturityMult,
      age_days: age,
    },
    farm_steps: [],
  };
  row.farm_steps = farmPlan(row);
  return row;
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { multiples, global } = categoryMultiples(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  // The board is every rankable pre-token protocol in the snapshot: the
  // whole watchlist plus every other rankable protocol, above the floor
  // or below it. The watchlist is a floor, never a ceiling.
  const board = snapshot.protocols
    .filter((p) => isRankable(p))
    .map((p) => scoreRow(p, multiples, global, snapshot.as_of, watchlist.has(p.slug)))
    .sort((a, b) => (b.implied_value_usd - a.implied_value_usd) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  board.forEach((row, i) => {
    row.rank = i + 1;
  });
  const live = snapshot.protocols
    .filter((p) => !isPreToken(p) && p.mcap_usd !== null)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd!)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: [...p.chains],
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd!,
      listed_at: p.listed_at,
    }));
  // Pre-token protocols the watchlist rule keeps off the board: they are
  // ranked nowhere, but they stay visible in the dashboard's Live tab,
  // with the rule that excluded them, largest TVL first.
  const excluded: ExcludedRow[] = snapshot.protocols
    .filter((p) => isPreToken(p) && !isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: [...p.chains],
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      reason: exclusionReason(p)!,
    }));
  const categories = [...new Set(board.map((r) => r.category ?? 'No category'))].sort();
  const chains = [...new Set(board.flatMap((r) => r.chains))].sort();
  const radar: RadarData = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    multiples,
    global_multiple: Math.round(global * 1_000_000) / 1_000_000,
    categories,
    chains,
    counts: {
      protocols: snapshot.protocols.length,
      watchlist: snapshot.watchlist.length,
      board: board.length,
      early: board.filter((r) => !r.watchlist).length,
      live: live.length,
      excluded: excluded.length,
    },
    rows: board,
    live,
    excluded,
  };
  return { board, radar };
}

/** The gate's shape, checked before anything is written. Returns the first problem, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100-4000`;
  const slugs = new Set<string>();
  for (const row of board) {
    if (slugs.has(row.slug)) return `duplicate slug ${row.slug}`;
    slugs.add(row.slug);
    if (!row.name || row.name.trim() === '') return `row ${row.slug} has an empty name`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd < 1 || row.implied_value_usd > MAX_IMPLIED) {
      return `row ${row.slug} has implied value ${row.implied_value_usd}`;
    }
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `row ${row.slug} has ${row.farm_steps?.length ?? 0} farm steps`;
    }
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${row.slug} has a farm step of ${len} characters`;
    }
    if (row.token_status !== 'pre-token') return `row ${row.slug} is not pre-token`;
  }
  for (let i = 0; i < board.length; i++) {
    if (board[i]!.rank !== i + 1) return `row ${board[i]!.slug} has rank ${board[i]!.rank}, expected ${i + 1}`;
    if (i > 0 && board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `implied value rises at rank ${i + 1}`;
    }
  }
  const missing = snapshot.watchlist.filter((slug) => !slugs.has(slug));
  if (missing.length > 0) return `watchlist slugs missing from the board: ${missing.slice(0, 5).join(', ')}`;
  return null;
}

/** The dashboard's data file: one global, written beside the page. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
