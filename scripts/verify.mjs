// Verifies one built output directory against the seven gate rows.
// Usage: node scripts/verify.mjs <outDir> [snapshot.json]
// Exits 0 when every gate passes, 1 otherwise, printing one line per gate.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from '../vendor/makefun-board.ts';

const outDir = process.argv[2] ?? '/tmp/out-final';
const snapshotPath = process.argv[3] ?? '/home/hatch/workspace/makefun-kit/token-radar-01-kit/input/snapshot.json';
const results = [];
function gate(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);
}

function pngSize(buf) {
  if (buf.length < 24 || buf[0] !== 0x89) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
function jpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
const watchlist = new Set(snapshot.watchlist);

// 1. dashboard_files
let dashOk = true;
let dashDetail = '';
try {
  const names = readdirSync(join(outDir, 'dashboard'));
  const files = names.filter((n) => statSync(join(outDir, 'dashboard', n)).isFile());
  const total = files.reduce((s, n) => s + statSync(join(outDir, 'dashboard', n)).size, 0);
  const hasHtml = files.includes('index.html');
  const hasCss = files.some((n) => n.endsWith('.css'));
  const hasJs = files.some((n) => n.endsWith('.js'));
  const badNet = files.find((n) => {
    const text = readFileSync(join(outDir, 'dashboard', n), 'utf8');
    return text.includes('http://') || text.includes('https://');
  });
  dashOk = hasHtml && hasCss && hasJs && files.length <= 400 && total <= 4 * 1024 * 1024 && !badNet;
  dashDetail = `${files.length} files, ${total} bytes, html=${hasHtml} css=${hasCss} js=${hasJs} network_ref=${badNet ?? 'none'}`;
} catch (err) {
  dashOk = false;
  dashDetail = String(err.message);
}
gate('dashboard_files', dashOk, dashDetail);

// 2 + 3 + 4 + 5. board.json
const boardRaw = readFileSync(join(outDir, 'board.json'));
const board = JSON.parse(boardRaw.toString('utf8')).rows;
let boardOk = true;
const boardProblems = [];
if (board.length < 100 || board.length > 4000) boardProblems.push(`rows=${board.length}`);
if (boardRaw.length > 8 * 1024 * 1024) boardProblems.push(`bytes=${boardRaw.length}`);
const seen = new Set();
for (const row of board) {
  if (typeof row.slug !== 'string' || !/^\S{1,128}$/.test(row.slug)) boardProblems.push(`bad slug ${row.slug}`);
  if (seen.has(row.slug)) boardProblems.push(`duplicate ${row.slug}`);
  seen.add(row.slug);
  if (!row.name || !String(row.name).trim()) boardProblems.push(`empty name ${row.slug}`);
  if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd < 1 || row.implied_value_usd > 1e14) {
    boardProblems.push(`bad implied ${row.slug}`);
  }
  if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) {
    boardProblems.push(`farm count ${row.slug}`);
  } else {
    for (const s of row.farm_steps) {
      const len = String(s).trim().length;
      if (len < 20 || len > 600) boardProblems.push(`farm length ${len} ${row.slug}`);
    }
  }
  if (row.token_status !== 'pre-token') boardProblems.push(`not pre-token ${row.slug}`);
}
boardOk = boardProblems.length === 0;
gate('board_file', boardOk, `${board.length} rows, ${boardRaw.length} bytes` + (boardProblems.length ? ` — ${boardProblems.slice(0, 3).join('; ')}` : ''));

let sortedOk = true;
const sortedProblems = [];
for (let i = 0; i < board.length; i++) {
  if (board[i].rank !== i + 1) sortedProblems.push(`rank ${board[i].rank} at ${i + 1}`);
  if (i > 0 && board[i].implied_value_usd > board[i - 1].implied_value_usd) sortedProblems.push(`rises at rank ${i + 1}`);
}
if (board.length > 1 && board.every((r) => r.implied_value_usd === board[0].implied_value_usd)) {
  sortedProblems.push('all implied values equal');
}
sortedOk = sortedProblems.length === 0;
gate('sorted_by_value', sortedOk, `ranks 1..${board.length}, implied ${board[0].implied_value_usd} → ${board[board.length - 1].implied_value_usd}` + (sortedProblems.length ? ` — ${sortedProblems.slice(0, 3).join('; ')}` : ''));

const covered = snapshot.watchlist.filter((s) => seen.has(s)).length;
gate('coverage', covered === snapshot.watchlist.length, `${covered}/${snapshot.watchlist.length} watchlist slugs on the board`);

const farmBad = board.filter((r) => !Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12 ||
  r.farm_steps.some((s) => String(s).trim().length < 20 || String(s).trim().length > 600)).length;
gate('farm_steps', farmBad === 0, `${board.length - farmBad}/${board.length} rows with valid 6-step plans`);

// 6. screenshots
let shotsOk = true;
let shotsDetail = '';
try {
  const names = readdirSync(join(outDir, 'screenshots')).filter((n) => !n.startsWith('.')).sort();
  const parts = [];
  if (names.length < 3 || names.length > 4) { shotsOk = false; parts.push(`count=${names.length}`); }
  for (const n of names) {
    const buf = readFileSync(join(outDir, 'screenshots', n));
    const size = pngSize(buf) ?? jpegSize(buf);
    const long = size ? Math.max(size.w, size.h) : 0;
    const short = size ? Math.min(size.w, size.h) : 0;
    const ok = buf.length <= 524288 && size !== null && long <= 1440 && short >= 800;
    if (!ok) shotsOk = false;
    parts.push(`${n} ${buf.length}B ${size ? `${size.w}x${size.h}` : 'unreadable'}`);
  }
  shotsDetail = parts.join(' | ');
} catch (err) {
  shotsOk = false;
  shotsDetail = String(err.message);
}
gate('screenshots', shotsOk, shotsDetail);

// 7. dossier_matches
let dossierOk = true;
let dossierDetail = '';
try {
  const stored = readFileSync(join(outDir, 'dossier.json'));
  const rebuilt = buildDossier(outDir, {
    text_max_bytes: 65536,
    screenshots: { max: 4, max_bytes: 524288 },
    dashboard: { max_files: 400, max_bytes: 4194304 },
  });
  const identical = stored.equals(Buffer.from(rebuilt));
  dossierOk = identical && stored.length <= 1572864;
  dossierDetail = `dossier ${stored.length} bytes, byte-identical to rebuild: ${identical}`;
} catch (err) {
  dossierOk = false;
  dossierDetail = String(err.message);
}
gate('dossier_matches', dossierOk, dossierDetail);

const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? `ALL ${results.length} GATES PASS` : `${failed} GATE(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
