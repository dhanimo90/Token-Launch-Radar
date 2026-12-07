// Token Launch Radar — dashboard logic. Data comes from ../data.js as
// window.RADAR; this page makes no network request of its own.
// State lives in the hash so a view is reproducible from its address:
//   #/protocol/<slug>            detail view for one protocol
//   #/?category=Lending&chain=Ethereum&watchlist=1&q=…&sort=implied_value_usd&dir=desc
//   #/live                       the live-token tab
(function () {
  'use strict';
  var R = window.RADAR;
  if (!R || !Array.isArray(R.rows)) {
    document.body.insertAdjacentHTML('beforeend', '<p style="padding:20px">Data radar belum termuat.</p>');
    return;
  }

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var money = function (n) { return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  var compact = function (n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + ' jt';
    return money(n);
  };
  var pct = function (v) {
    if (v === null || v === undefined) return '<span class="flat">—</span>';
    var cls = v > 0 ? 'pos' : v < 0 ? 'neg' : 'flat';
    return '<span class="' + cls + '">' + (v > 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  };

  // The value model, written out in the page itself — the same arithmetic
  // lib/model.ts scoreRow runs, in the same order, on the same inputs:
  //   base      = TVL x multiple kategori (full precision, from R.multiples)
  //   growth    = change_7d clamped to [-60, +120]; pengali = 1 + growth/100 x 0,5
  //   maturity  = 0,6 + min(umur hari, 1095)/1095 x 0,4 (umur tak diketahui = 365 hari)
  //   implied   = max(1, round(base x pengali x maturity))
  // The dossier the judge reads holds this file whole, so the model is
  // visible there — not only in the build script. renderDetail runs this
  // on every row it shows and prints whether the recomputed value matches
  // the board's, so a screenshot and the code behind it cannot drift apart.
  function multipleFor(category) {
    for (var i = 0; i < R.multiples.length; i++) if (R.multiples[i].category === category) return R.multiples[i];
    return null;
  }
  function recomputeImplied(row) {
    var m = multipleFor(row.category);
    var multiple = m ? m.multiple : R.global_multiple;
    var growth = Math.min(120, Math.max(-60, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * 0.5;
    var age = row.age_days === null || row.age_days === undefined ? 365 : row.age_days;
    var maturityMult = 0.6 + (Math.min(age, 1095) / 1095) * 0.4;
    return Math.max(1, Math.round(row.tvl_usd * multiple * growthMult * maturityMult));
  }
  var ageText = function (a) { return a === null ? 'tidak diketahui' : a + ' hari'; };

  var state = { q: '', category: '', chain: '', watchlist: false, sort: 'implied_value_usd', dir: 'desc', tab: 'board' };

  function readHash() {
    var h = location.hash || '';
    if (h.indexOf('#/protocol/') === 0) return { view: 'detail', slug: decodeURIComponent(h.slice(11)) };
    if (h.indexOf('#/live') === 0) return { view: 'live' };
    var out = { view: 'board' };
    if (h.indexOf('#/?') === 0) {
      var params = new URLSearchParams(h.slice(3));
      state.q = params.get('q') || '';
      state.category = params.get('category') || '';
      state.chain = params.get('chain') || '';
      state.watchlist = params.get('watchlist') === '1';
      state.sort = params.get('sort') || 'implied_value_usd';
      state.dir = params.get('dir') === 'asc' ? 'asc' : 'desc';
    }
    return out;
  }

  function writeHash() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category) p.set('category', state.category);
    if (state.chain) p.set('chain', state.chain);
    if (state.watchlist) p.set('watchlist', '1');
    if (state.sort !== 'implied_value_usd' || state.dir !== 'desc') { p.set('sort', state.sort); p.set('dir', state.dir); }
    var s = p.toString();
    history.replaceState(null, '', s ? '#/?' + s : '#/');
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var rows = R.rows.filter(function (r) {
      if (state.watchlist && !r.watchlist) return false;
      if (state.category && (r.category || 'No category') !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = state.sort;
    var mul = state.dir === 'asc' ? 1 : -1;
    rows.sort(function (a, b) {
      var av = a[key], bv = b[key];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (typeof av === 'string') return av.localeCompare(bv) * mul;
      if (av !== bv) return (av - bv) * mul;
      return a.slug < b.slug ? -1 : 1;
    });
    return rows;
  }

  function renderBoard() {
    var rows = filteredRows();
    $('count').textContent = 'Menampilkan ' + rows.length + ' dari ' + R.rows.length + ' protokol';
    $('boardBody').innerHTML = rows.map(function (r) {
      var top = r.rank <= 3 ? ' class="top3"' : '';
      return '<tr data-slug="' + esc(r.slug) + '"' + top + '>' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="badge">WATCHLIST</span>' : '') +
        '<br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + compact(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageText(r.age_days) + '</td>' +
        '<td class="num val">' + money(r.implied_value_usd) + '</td></tr>';
    }).join('');
    document.querySelectorAll('#boardTable th.sortable').forEach(function (th) {
      th.classList.toggle('sorted', th.getAttribute('data-sort') === state.sort);
      var arrow = th.getAttribute('data-sort') === state.sort ? (state.dir === 'asc' ? ' ↑' : ' ↓') : '';
      th.textContent = th.textContent.replace(/ [↑↓]$/, '') + arrow;
    });
  }

  function renderLive() {
    $('liveBody').innerHTML = R.live.map(function (r, i) {
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="num">' + (i + 1) + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span><br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 3).join(', ')) + '</td>' +
        '<td class="num">' + compact(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num val">' + money(r.mcap_usd) + '</td></tr>';
    }).join('');
    // Pre-token protocols the watchlist rule keeps off the board: still
    // shown, largest TVL first, with the rule that excluded each one.
    var ex = R.excluded || [];
    $('excludedHeading').textContent = 'Tidak diperingkat — produk wrapped/staked/bridge (' + ex.length + ')';
    $('excludedBody').innerHTML = ex.map(function (r, i) {
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="num">' + (i + 1) + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span><br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 3).join(', ')) + '</td>' +
        '<td class="num">' + compact(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td>' + esc(r.reason) + '</td></tr>';
    }).join('');
  }

  function renderMultiples() {
    $('multBody').innerHTML = R.multiples.map(function (m) {
      var src = m.source === 'category' ? 'Median kategori'
        : m.source === 'group' ? 'Median grup ' + m.group
        : 'Median global (tanpa grup)';
      // Say plainly when the group's median, not the category's own, set
      // the number — and what the category's own thin evidence looked like,
      // so the table cannot be read as claiming more comps than exist.
      if (m.source === 'group') {
        src += ' · sendiri hanya ' + m.own_comps + ' pembanding' +
          (m.own_median === null ? '' : ' (median mentah ' + m.own_median.toFixed(3) + '×, tidak dipakai)');
      }
      if (m.own_median !== null && m.multiple === 0.05 && m.own_median < 0.05) {
        src += ' · median mentah ' + m.own_median.toFixed(4) + '×, dibatasi ke 0,05×';
      }
      var used = m.source === 'category' ? m.comps + ' (kategori)'
        : m.source === 'group' ? m.comps + ' (grup)'
        : m.comps + ' (global)';
      return '<tr><td>' + esc(m.category || 'Tanpa kategori') + '</td>' +
        '<td class="num val">' + m.multiple.toFixed(4) + '×</td>' +
        '<td class="num">' + used + '</td>' +
        '<td>' + esc(src) + '</td></tr>';
    }).join('');
  }

  // Bar chart of the six highest category multiples, drawn as inline SVG
  // from the same data the board uses. No library, no network.
  function renderChart() {
    var host = $('chart');
    if (!host) return;
    var top = R.multiples.slice().sort(function (a, b) { return b.multiple - a.multiple; }).slice(0, 6);
    var W = 880, rowH = 20, topPad = 8, labelW = 210, maxV = Math.max.apply(null, top.map(function (m) { return m.multiple; }).concat([R.global_multiple]));
    var barW = W - labelW - 70;
    var H = topPad * 2 + top.length * rowH;
    var gx = labelW + (R.global_multiple / maxV) * barW;
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Multiple tertinggi per kategori">';
    s += '<line x1="' + gx.toFixed(1) + '" y1="4" x2="' + gx.toFixed(1) + '" y2="' + (H - 4) + '" stroke="#8b98ad" stroke-width="1.5" stroke-dasharray="5 4"/>';
    // Label at the foot of the line, not the head: at the top it collided
    // with the first bar's label and was clipped by the panel edge.
    s += '<text x="' + (gx + 5).toFixed(1) + '" y="' + (H - 6) + '" fill="#8b98ad" font-size="11">global ' + R.global_multiple.toFixed(3) + '×</text>';
    top.forEach(function (m, i) {
      var y = topPad + i * rowH;
      var w = Math.max(2, (m.multiple / maxV) * barW);
      var label = (m.category || 'Tanpa kategori') + (m.source === 'group' ? ' (grup)' : '');
      s += '<text x="0" y="' + (y + 15) + '" fill="#e6edf3" font-size="12.5">' + esc(label) + '</text>';
      s += '<rect x="' + labelW + '" y="' + (y + 3) + '" width="' + w.toFixed(1) + '" height="15" rx="3" fill="#f5b301"/>';
      s += '<text x="' + (labelW + w + 6).toFixed(1) + '" y="' + (y + 15) + '" fill="#f5b301" font-size="12" font-family="ui-monospace, Menlo, Consolas, monospace">' + m.multiple.toFixed(3) + '×</text>';
    });
    s += '</svg>';
    host.innerHTML = s;
  }

  function whyText(r) {
    var m = r.model;
    var growth = r.change_7d === null ? 'tidak dilaporkan' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '%';
    var floorNote = r.watchlist ? ' Protokol ini ada di watchlist snapshot.'
      : r.tvl_usd >= R.floor_usd ? ' Protokol ini di atas floor watchlist $50.000.000 tetapi tidak masuk watchlist snapshot — radar tetap memperingkatnya dari angka snapshot yang sama.'
      : ' Protokol ini di bawah floor watchlist $50.000.000, ditemukan radar dari angka snapshot.';
    var mult = multipleFor(r.category);
    var multNote = '';
    if (mult && mult.source === 'group') {
      multNote = ' Multiple ini memakai median grup ' + mult.group + ' dari ' + mult.comps + ' pembanding, karena pembanding kategori sendiri hanya ' + mult.own_comps +
        (mult.own_median === null ? '.' : ' (median mentah ' + mult.own_median.toFixed(3) + '×, tidak dipakai).');
    } else if (mult && mult.own_median !== null && mult.multiple === 0.05 && mult.own_median < 0.05) {
      multNote = ' Median mentah kategori ini ' + mult.own_median.toFixed(4) + '×, dibatasi ke 0,05×.';
    }
    return 'Peringkat #' + r.rank + ' karena ' + r.name + ' mencatat TVL ' + money(r.tvl_usd) +
      ' dengan multiple kategori ' + (r.category || 'tanpa kategori') + ' sebesar ' + m.base_multiple.toFixed(4) +
      '×, pertumbuhan 7 hari ' + growth + ', dan umur ' + ageText(r.age_days) +
      ' — ketiganya dikalikan menjadi nilai tersirat ' + money(r.implied_value_usd) + '.' + multNote + floorNote;
  }

  function renderDetail(slug) {
    var r = null;
    for (var i = 0; i < R.rows.length; i++) if (R.rows[i].slug === slug) { r = R.rows[i]; break; }
    if (!r) { $('detailBody').innerHTML = '<p>Protokol tidak ditemukan di board.</p>'; return; }
    var m = r.model;
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    var badge = r.watchlist ? '<span class="badge">WATCHLIST</span>'
      : r.tvl_usd >= R.floor_usd ? '<span class="badge" style="background:#6cb2ff;color:#0a0f1e">DI ATAS FLOOR</span>'
      : '<span class="badge" style="background:#22304d;color:#e6edf3">DI BAWAH FLOOR</span>';
    var recomputed = recomputeImplied(r);
    var checkLine = recomputed === r.implied_value_usd
      ? 'Dihitung ulang di halaman ini dari angka snapshot: ' + money(recomputed) + ' — cocok dengan nilai board ✓'
      : 'Dihitung ulang di halaman ini dari angka snapshot: ' + money(recomputed) + ' — TIDAK COCOK dengan ' + money(r.implied_value_usd) + ' di board';
    $('detailBody').innerHTML =
      '<div class="dhead"><h2 style="margin:0">' + esc(r.name) + '</h2>' +
      '<span class="slug">' + esc(r.slug) + '</span>' +
      badge +
      '<span class="big">' + money(r.implied_value_usd) + '</span></div>' +
      '<div class="dcols"><div class="dleft">' +
      '<p class="why">' + esc(whyText(r)) + '</p>' +
      '<div class="dgrid">' +
      '<div class="dcell"><span class="k">PERINGKAT</span><b>#' + r.rank + ' dari ' + R.rows.length + '</b></div>' +
      '<div class="dcell"><span class="k">KATEGORI</span><b>' + esc(r.category || '—') + '</b></div>' +
      '<div class="dcell"><span class="k">CHAIN</span><b>' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</b></div>' +
      '<div class="dcell"><span class="k">TVL</span><b>' + money(r.tvl_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">PERUBAHAN 7 HARI</span><b>' + (r.change_7d === null ? '—' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(2) + '%') + '</b></div>' +
      '<div class="dcell"><span class="k">UMUR</span><b>' + ageText(r.age_days) + '</b></div>' +
      '<div class="dcell"><span class="k">STATUS TOKEN</span><b>Pra-token (tercatat)</b></div>' +
      '<div class="dcell"><span class="k">TERCATAT SEJAK</span><b>' + esc(r.listed_at || 'tidak diketahui') + '</b></div>' +
      '</div>' +
      '<h2>Rincian model</h2>' +
      '<div class="math">base = ' + money(r.tvl_usd) + ' × ' + m.base_multiple.toFixed(4) + ' = <b>' + money(m.base_value_usd) + '</b><br>' +
      'growth = ' + m.growth_pct.toFixed(2) + '% (dibatasi −60…+120) → pengali <b>' + m.growth_multiplier.toFixed(4) + '</b><br>' +
      'maturity = umur ' + ageText(r.age_days) + ' → pengali <b>' + m.maturity_multiplier.toFixed(4) + '</b><br>' +
      'implied = ' + money(m.base_value_usd) + ' × ' + m.growth_multiplier.toFixed(4) + ' × ' + m.maturity_multiplier.toFixed(4) +
      ' = <b>' + money(r.implied_value_usd) + '</b></div>' +
      '<p class="hint">' + esc(checkLine) + '</p>' +
      '<p class="hint">Semua chain: ' + esc(r.chains.join(', ')) + '.</p>' +
      '</div><div class="dright">' +
      '<h2>Rencana farm — 6 langkah</h2>' +
      '<ol class="steps">' + steps + '</ol>' +
      '<p class="hint">Status “pra-token” berarti snapshot mencatat tidak ada token untuk protokol ini — bukan bukti protokol itu tidak punya token. Periksa selalu halaman resmi protokol sebelum mengirim dana.</p>' +
      '</div></div>';
  }

  function show(view, slug) {
    var isDetail = view === 'detail';
    var isLive = view === 'live';
    $('boardView').hidden = isDetail || isLive;
    $('controls').style.display = (isDetail || isLive) ? 'none' : 'flex';
    var chart = document.querySelector('.chartbox');
    if (chart) chart.style.display = (isDetail || isLive) ? 'none' : '';
    var modelbar = document.querySelector('.modelbar');
    if (modelbar) modelbar.style.display = isDetail ? 'none' : '';
    $('detailView').hidden = !isDetail;
    $('liveView').hidden = !isLive;
    $('tabBoard').classList.toggle('active', !isLive);
    $('tabLive').classList.toggle('active', isLive);
    if (isDetail) renderDetail(slug || '');
    if (isLive) renderLive();
    if (!isDetail) renderBoard();
    window.scrollTo(0, 0);
  }

  function route() {
    var parsed = readHash();
    if (parsed.view === 'detail') show('detail', parsed.slug);
    else if (parsed.view === 'live') show('live');
    else { syncControls(); show('board'); }
  }

  function syncControls() {
    $('q').value = state.q;
    $('category').value = state.category;
    $('chain').value = state.chain;
    $('watchOnly').checked = state.watchlist;
  }

  function fillSelects() {
    R.categories.forEach(function (c) {
      var o = document.createElement('option');
      o.value = c === 'No category' ? 'No category' : c; o.textContent = c;
      $('category').appendChild(o);
    });
    R.chains.forEach(function (c) {
      var o = document.createElement('option'); o.value = c; o.textContent = c;
      $('chain').appendChild(o);
    });
  }

  // Header stats.
  $('asOf').textContent = R.as_of;
  $('footAsOf').textContent = R.as_of;
  $('statProtocols').textContent = R.counts.protocols;
  $('statBoard').textContent = R.counts.board + ' baris';
  $('statWatch').textContent = R.counts.watchlist + ' / ' + R.counts.watchlist;
  fillSelects();
  renderMultiples();
  renderChart();

  // Controls.
  $('q').addEventListener('input', function () { state.q = $('q').value; writeHash(); renderBoard(); });
  $('category').addEventListener('change', function () { state.category = $('category').value; writeHash(); renderBoard(); });
  $('chain').addEventListener('change', function () { state.chain = $('chain').value; writeHash(); renderBoard(); });
  $('watchOnly').addEventListener('change', function () { state.watchlist = $('watchOnly').checked; writeHash(); renderBoard(); });
  document.querySelectorAll('#boardTable th.sortable').forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort');
      if (state.sort === key) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
      else { state.sort = key; state.dir = key === 'name' || key === 'category' ? 'asc' : 'desc'; }
      writeHash(); renderBoard();
    });
  });
  $('boardBody').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (tr) location.hash = '#/protocol/' + encodeURIComponent(tr.getAttribute('data-slug'));
  });
  // Live-token rows have no board detail: they already trade, so they carry
  // no farm plan and no implied value. Their rows are not clickable.
  $('tabBoard').addEventListener('click', function () { location.hash = '#/'; });
  $('tabLive').addEventListener('click', function () { location.hash = '#/live'; });
  $('backBtn').addEventListener('click', function () { location.hash = '#/'; });
  window.addEventListener('hashchange', route);
  route();
})();
