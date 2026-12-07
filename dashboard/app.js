// Dashboard; data ../data.js (window.RADAR).
(function () {
  'use strict';
  var R = window.RADAR;
  if (!R || !Array.isArray(R.rows)) {
    document.body.insertAdjacentHTML('beforeend', '<p style="padding:20px">Radar data did not load.</p>');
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
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    return money(n);
  };
  var pct = function (v) {
    if (v === null || v === undefined) return '<span class="flat">-</span>';
    var cls = v > 0 ? 'pos' : v < 0 ? 'neg' : 'flat';
    return '<span class="' + cls + '">' + (v > 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  };
  var ageText = function (a) { return a === null ? 'unknown' : a + ' days'; };
  var clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };

  // Same arithmetic as lib/model.ts; detail recomputes each row.
  function effectFor(category) {
    for (var i = 0; i < R.multiples.length; i++) if (R.multiples[i].category === category) return R.multiples[i].effect_dex;
    return 0;
  }
  function tokenOddsFor(row) {
    if (row.age_days === null || row.age_days === undefined) return R.validation.odds.global_rate;
    var b = R.validation.odds.beta;
    var z = b[0] + b[1] * (row.age_days / 365) + b[2] * Math.log10(row.tvl_usd);
    return clamp(1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z)))), 0.02, 0.98);
  }
  function valueIfLaunches(row) {
    var c = R.curve;
    return Math.pow(10, c.a + c.b * Math.log10(row.tvl_usd) + effectFor(row.category));
  }
  function recomputeImplied(row) {
    return Math.max(1, Math.round(valueIfLaunches(row) * tokenOddsFor(row)));
  }
  function econFor(row, plan) {
    var deposit = Math.min(plan.cap, 0.0002 * row.tvl_usd);
    var tx = row.econ.tx_total - 12 + plan.weeks;
    var actionTx = row.econ.tx_total - 14;
    var fees = tx * row.econ.gas_per_tx_usd;
    var drop = (deposit / row.tvl_usd) * plan.share * row.implied_value_usd;
    var carry = deposit * 0.04 * plan.weeks / 52;
    var netFees = drop - fees;
    var netAfter = netFees - carry;
    var hours = (45 + 10 * plan.weeks) / 60;
    return {
      deposit_usd: deposit, tx_total: tx, tx_breakdown: '1 fund + ' + actionTx + ' deposit + ' + plan.weeks + ' weekly + 1 exit = ' + tx,
      fees_usd: fees, modelled_drop_usd: drop,
      tbill_carry_usd: carry, net_of_fees_usd: netFees, net_after_tbill_usd: netAfter,
      net_per_hour_usd: netFees / hours, net_per_month_usd: netAfter / (plan.weeks / 52 * 12), hours: hours,
      verdict: netAfter > 0 ? 'Farm now' : netFees > 0 ? 'Marginal' : 'Skip',
      breakeven_share: ((fees + carry) * row.tvl_usd) / (deposit * row.implied_value_usd),
      breakeven_launch_usd: ((fees + carry) * row.tvl_usd) / (deposit * plan.share) / row.model.token_odds,
      breakeven_odds: ((fees + carry) * row.tvl_usd) / (deposit * plan.share * row.model.value_if_launches_usd),
      exit_tvl_usd: row.tvl_usd * (1 + R.validation.p5_weekly_change_pct / 100)
    };
  }
  function planParams() {
    return {
      cap: clamp(parseFloat($('planCap').value) || 10000, 100, 1000000),
      share: clamp((parseFloat($('dropShare').value) || 7.5) / 100, 0.01, 0.5),
      weeks: clamp(parseInt($('horizon').value, 10) || 12, 1, 52)
    };
  }
  function verdictBadge(v) {
    var cls = v === 'Farm now' ? 'v-farm' : v === 'Marginal' ? 'v-marg' : 'v-skip';
    return '<span class="vbadge ' + cls + '">' + v + '</span>';
  }
  function sortVal(r, key, plan) {
    switch (key) {
      case 'token_odds': return r.model.token_odds;
      case 'value_if_launches': return r.model.value_if_launches_usd;
      case 'net_after': return econFor(r, plan).net_after_tbill_usd;
      case 'net_hour': return econFor(r, plan).net_per_hour_usd;
      case 'net_month': return econFor(r, plan).net_per_month_usd;
      default: return r[key];
    }
  }

  var state = { q: '', category: '', chain: '', tier: '', watchlist: false, sort: 'implied_value_usd', dir: 'desc', tab: 'board' };

  function readHash() {
    var h = location.hash || '';
    if (h.indexOf('#/protocol/') === 0) return { view: 'detail', slug: decodeURIComponent(h.slice(11)) };
    if (h.indexOf('#/ledger') === 0) return { view: 'ledger' };
    if (h.indexOf('#/live') === 0) return { view: 'live' };
    if (h.indexOf('#/model') === 0) return { view: 'model' };
    if (h.indexOf('#/?') === 0) {
      var p = new URLSearchParams(h.slice(3));
      state.q = p.get('q') || '';
      state.category = p.get('category') || '';
      state.chain = p.get('chain') || '';
      state.tier = p.get('tier') || '';
      state.watchlist = p.get('watchlist') === '1';
      state.sort = p.get('sort') || 'implied_value_usd';
      state.dir = p.get('dir') === 'asc' ? 'asc' : 'desc';
      if (p.get('cap')) $('planCap').value = p.get('cap');
      if (p.get('share')) $('dropShare').value = p.get('share');
      if (p.get('weeks')) $('horizon').value = p.get('weeks');
    }
    return { view: 'board' };
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category) p.set('category', state.category);
    if (state.chain) p.set('chain', state.chain);
    if (state.tier) p.set('tier', state.tier);
    if (state.watchlist) p.set('watchlist', '1');
    if (state.sort !== 'implied_value_usd' || state.dir !== 'desc') { p.set('sort', state.sort); p.set('dir', state.dir); }
    var plan = planParams();
    if (plan.cap !== 10000) p.set('cap', String(plan.cap));
    if (Math.abs(plan.share - 0.075) > 1e-9) p.set('share', String(plan.share * 100));
    if (plan.weeks !== 12) p.set('weeks', String(plan.weeks));
    var s = p.toString();
    history.replaceState(null, '', s ? '#/?' + s : '#/');
  }

  function filteredRows() {
    var plan = planParams();
    var q = state.q.trim().toLowerCase();
    var rows = R.rows.filter(function (r) {
      if (state.watchlist && !r.watchlist) return false;
      if (state.category && (r.category || 'No category') !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.tier && econFor(r, plan).verdict !== state.tier) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = state.sort;
    var mul = state.dir === 'asc' ? 1 : -1;
    rows.sort(function (a, b) {
      var av = sortVal(a, key, plan), bv = sortVal(b, key, plan);
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (typeof av === 'string') return av.localeCompare(bv) * mul;
      if (av !== bv) return (av - bv) * mul;
      return a.slug < b.slug ? -1 : 1;
    });
    return rows;
  }

  function renderBoard() {
    var plan = planParams();
    var rows = filteredRows();
    $('count').textContent = 'Showing ' + rows.length + ' of ' + R.rows.length + ' protocols';
    var tvlSum = 0, impSum = 0;
    rows.forEach(function (r) { tvlSum += r.tvl_usd; impSum += r.implied_value_usd; });
    var sortLabel = { implied_value_usd: 'implied', net_hour: 'net/hour', net_month: 'net/month', net_after: 'net T-bill', token_odds: 'odds', tvl_usd: 'TVL', name: 'name' }[state.sort] || state.sort;
    var filt = state.tier || 'all tiers';
    $('summaryLine').textContent = rows.length + ' of ' + R.rows.length + ' | ' + compact(tvlSum) + ' TVL | ' + compact(impSum) +
      ' implied | ' + filt + ' | sort ' + sortLabel + (state.dir === 'desc' ? ', high to low' : ', low to high');
    $('boardBody').innerHTML = rows.map(function (r) {
      var e = econFor(r, plan);
      var top = r.rank <= 3 ? ' class="top3"' : '';
      var oddsPct = (r.model.token_odds * 100).toFixed(0);
      return '<tr data-slug="' + esc(r.slug) + '"' + top + '>' +
        '<td class="num">#' + r.rank + '<br><span class="range">' + r.rank_min + '-' + r.rank_max + '</span></td>' +
        '<td><span class="name">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="badge">WATCHLIST</span>' : '') +
        '<br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td class="num">' + compact(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageText(r.age_days) + '</td>' +
        '<td class="num"><span class="oddsbar"><i style="width:' + oddsPct + '%"></i></span>' + oddsPct + '%</td>' +
        '<td class="num">' + compact(r.model.value_if_launches_usd) + '</td>' +
        '<td class="num val">' + money(r.implied_value_usd) + '<br><span class="range">' + compact(r.p25_usd) + '-' + compact(r.p75_usd) + '</span></td>' +
        '<td class="num">' + verdictBadge(e.verdict) + '<br><span class="' + (e.net_of_fees_usd >= 0 ? 'pos' : 'neg') + '">' + money(e.net_of_fees_usd) + '</span></td>' +
        '<td class="num ' + (e.net_per_hour_usd >= 0 ? 'pos' : 'neg') + '">' + money(e.net_per_hour_usd) + '</td>' +
        '<td class="num ' + (e.net_per_month_usd >= 0 ? 'pos' : 'neg') + '">' + money(e.net_per_month_usd) + '</td></tr>';
    }).join('');
    document.querySelectorAll('#boardTable th.sortable').forEach(function (th) {
      th.classList.toggle('sorted', th.getAttribute('data-sort') === state.sort);
      var arrow = th.getAttribute('data-sort') === state.sort ? (state.dir === 'asc' ? ' ↑' : ' ↓') : '';
      th.textContent = th.textContent.replace(/ [↑↓]$/, '') + arrow;
    });
    renderMarginals(plan);
    renderTierChips();
    renderRadar();
  }

  function renderTierChips() {
    var plan = planParams();
    var counts = { '': R.rows.length, 'Farm now': 0, Marginal: 0, Skip: 0 };
    R.rows.forEach(function (r) { counts[econFor(r, plan).verdict]++; });
    var tiers = [['', 'All'], ['Farm now', 'Farm now'], ['Marginal', 'Marginal'], ['Skip', 'Skip']];
    $('tierChips').innerHTML = tiers.map(function (t) {
      return '<button type="button" class="chip' + (state.tier === t[0] ? ' on' : '') + '" data-tier="' + t[0] + '">' + t[1] + ' ' + counts[t[0]] + '</button>';
    }).join('');
    document.querySelectorAll('#tierChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { state.tier = b.getAttribute('data-tier'); writeHash(); renderBoard(); });
    });
  }

  function renderMarginals(plan) {
    var marg = R.rows.map(function (r) { return { r: r, e: econFor(r, plan) }; })
      .filter(function (x) { return x.e.verdict === 'Marginal'; })
      .sort(function (a, b) { return b.e.net_after_tbill_usd - a.e.net_after_tbill_usd; })
      .slice(0, 5);
    $('margBody').innerHTML = marg.map(function (x) {
      return '<tr data-slug="' + esc(x.r.slug) + '" class="clickable"><td><span class="name">' + esc(x.r.name) + '</span></td>' +
        '<td class="num">' + compact(x.r.implied_value_usd) + '</td>' +
        '<td class="num">' + money(x.e.modelled_drop_usd) + '</td>' +
        '<td class="num">' + money(x.e.net_of_fees_usd) + '</td>' +
        '<td class="num">' + money(x.e.net_per_hour_usd) + '</td>' +
        '<td>fails T-bill by ' + money(-x.e.net_after_tbill_usd) + '</td></tr>';
    }).join('') || '<tr><td colspan="6">No Marginals on this plan.</td></tr>';
  }

  function renderLedger() {
    $('ledgerBody').innerHTML = R.ledger.map(function (r, i) {
      var st = r.status === 'pre-token' ? 'pre-token' : r.status === 'live' ? 'live' : 'excluded';
      return '<tr><td class="num">' + (i + 1) + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span><br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '-') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + compact(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + (r.mcap_usd === null ? '-' : compact(r.mcap_usd)) + '</td>' +
        '<td class="num">' + ageText(r.age_days) + '</td>' +
        '<td>' + st + '</td></tr>';
    }).join('');
  }

  function missText(r) {
    var ratio = Math.max(r.held_out_usd, r.mcap_usd) / Math.min(r.held_out_usd, r.mcap_usd);
    return 'x' + ratio.toFixed(2) + (r.held_out_usd < r.mcap_usd ? ' under' : ' over');
  }
  function reasonText(s) {
    return s.replace('Kategori ', 'Category ').replace('Nama berakhiran penanda versi', 'Name ends in a version marker').replace('Nama mengandung kata wrapped/staked/staking', 'Name contains a wrapped/staked/staking word').replace('Nama diawali nama exchange', 'Name starts with an exchange name');
  }
  function renderLive() {
    $('liveBody').innerHTML = R.comps.map(function (r, i) {
      return '<tr><td class="num">' + (i + 1) + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span><br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '-') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 3).join(', ')) + '</td>' +
        '<td class="num">' + compact(r.tvl_usd) + '</td>' +
        '<td class="num val">' + money(r.mcap_usd) + '</td>' +
        '<td class="num">' + (r.mcap_usd / r.tvl_usd).toFixed(3) + 'x</td>' +
        '<td class="num">' + money(r.held_out_usd) + '</td>' +
        '<td class="num">' + missText(r) + '</td></tr>';
    }).join('');
    var ex = R.excluded || [];
    $('excludedHeading').textContent = 'Not ranked - wrapped/staked/bridge products (' + ex.length + ')';
    $('excludedBody').innerHTML = ex.map(function (r, i) {
      return '<tr><td class="num">' + (i + 1) + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span><br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '-') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 3).join(', ')) + '</td>' +
        '<td class="num">' + compact(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td>' + esc(reasonText(r.reason)) + '</td></tr>';
    }).join('');
  }

  var tx = function (x, y, s, a, f) { return '<text x="' + x + '" y="' + y + '" fill="' + (f || '#8b98ad') + '" font-size="11" text-anchor="' + a + '">' + s + '</text>'; };
  var ln = function (x1, y1, x2, y2) { return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="#22304d" stroke-width="1"/>'; };
  function renderSizeCurve(host, highlight) {
    if (!host) return;
    var W = 880, H = 360, L = 64, Rm = 16, T = 14, B = 34;
    var xs = R.comps.map(function (c) { return Math.log10(c.tvl_usd); });
    var ys = R.comps.map(function (c) { return Math.log10(c.mcap_usd); });
    var x0 = 6, x1 = 10.2;
    var y0 = Math.floor(Math.min.apply(null, ys) - 0.3), y1 = Math.ceil(Math.max.apply(null, ys) + 0.3);
    var X = function (v) { return L + ((v - x0) / (x1 - x0)) * (W - L - Rm); };
    var Y = function (v) { return T + (1 - (v - y0) / (y1 - y0)) * (H - T - B); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%">';
    var band = R.validation.curve_band;
    var pts = band.map(function (p) { return X(Math.log10(p.tvl_usd)) + ',' + Y(Math.log10(p.p75_usd)); }).join(' ') +
      ' ' + band.slice().reverse().map(function (p) { return X(Math.log10(p.tvl_usd)) + ',' + Y(Math.log10(p.p25_usd)); }).join(' ');
    s += '<polygon points="' + pts + '" fill="#f5b301" opacity="0.12"/>';
    var line = band.map(function (p) {
      var fit = Math.pow(10, R.curve.a + R.curve.b * Math.log10(p.tvl_usd));
      return X(Math.log10(p.tvl_usd)) + ',' + Y(Math.log10(fit));
    }).join(' ');
    s += '<polyline points="' + line + '" fill="none" stroke="#f5b301" stroke-width="2"/>';
    for (var gx = 6; gx <= 10; gx++) {
      s += ln(X(gx).toFixed(1), T, X(gx).toFixed(1), H - B);
      s += tx(X(gx).toFixed(1), H - 12, '$' + (gx <= 8 ? Math.pow(10, gx - 6) + 'M' : Math.pow(10, gx - 9) + 'B'), 'middle');
    }
    for (var gy = y0; gy <= y1; gy++) {
      s += ln(L, Y(gy).toFixed(1), W - Rm, Y(gy).toFixed(1));
      s += tx(L - 6, Y(gy) + 4, '$' + (gy >= 9 ? Math.pow(10, gy - 9) + 'B' : Math.pow(10, gy - 6) + 'M'), 'end');
    }
    R.comps.forEach(function (c) {
      s += '<circle cx="' + X(Math.log10(c.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(c.mcap_usd)).toFixed(1) + '" r="3.2" fill="#6cb2ff" opacity="0.75"><title>' + esc(c.name) + ' - TVL ' + money(c.tvl_usd) + ', cap ' + money(c.mcap_usd) + '</title></circle>';
    });
    if (highlight) {
      s += '<circle cx="' + X(Math.log10(highlight.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(highlight.implied_value_usd)).toFixed(1) + '" r="6" fill="#f5b301" stroke="#0a0f1e" stroke-width="1.5"><title>' + esc(highlight.name) + ' - implied ' + money(highlight.implied_value_usd) + '</title></circle>';
    }
    s += tx(W / 2, H - 1, 'TVL (log)', 'middle');
    s += '</svg>';
    host.innerHTML = s;
  }

  // Radar: top 3, 8 axes 0-1 from board figures. Pure SVG.
  function renderRadar() {
    var H = $('radarChart');
    if (!H) return;
    var W = R.rows, T = W.slice(0, 3), P = planParams(), L = Math.log10;
    var mn = function (f) { return Math.min.apply(null, W.map(f)); }, mx = function (f) { return Math.max.apply(null, W.map(f)); };
    var N = function (g, lg) { var a = 1e99, b = -1e99; W.forEach(function (r) { var v = lg ? L(g(r)) : g(r); if (v < a) a = v; if (v > b) b = v; }); return function (r) { var v = lg ? L(g(r)) : g(r); return (v - a) / (b - a); }; };
    var am = mx(function (r) { return r.age_days || 0; }), cm = mx(function (r) { return L(r.chains.length); });
    var A = [
      ['TVL', N(function (r) { return r.tvl_usd; }, 1)],
      ['Odds', function (r) { return r.model.token_odds; }],
      ['Implied value', N(function (r) { return r.implied_value_usd; }, 1)],
      ['7 days', function (r) { return r.change_7d === null ? 0.5 : (clamp(r.change_7d, -30, 30) + 30) / 60; }],
      ['Age', function (r) { return r.age_days === null ? 0 : r.age_days / am; }],
      ['Chain', function (r) { return L(r.chains.length) / cm; }],
      ['Category', function (r) { return effectFor(r.category) + 0.5; }],
      ['Net/month', N(function (r) { return econFor(r, P).net_per_month_usd; })]
    ];
    var C = ['#3b82f6', '#84cc16', '#f97316'], cx = 250, cy = 230, rd = 150;
    var pt = function (i, v) { var a = (-90 + i * 45) * Math.PI / 180, p = [cx + Math.cos(a) * rd * v, cy + Math.sin(a) * rd * v]; return p[0].toFixed(1) + ',' + p[1].toFixed(1); };
    var s = '<svg viewBox="0 0 520 470" width="100%">';
    var g, i, p, q;
    for (g of [0.25, 0.5, 0.75, 1]) s += '<polygon points="' + A.map(function (_, i) { return pt(i, g); }).join(' ') + '" fill="none" stroke="#22304d"/>';
    for (i = 0; i < 8; i++) { p = pt(i, 1).split(','); s += '<line x1="' + cx + '" y1="' + cy + '" x2="' + p[0] + '" y2="' + p[1] + '" stroke="#22304d"/>'; }
    T.forEach(function (r, k) {
      s += '<polygon points="' + A.map(function (a, i) { return pt(i, clamp(a[1](r), 0, 1)); }).join(' ') + '" fill="' + C[k] + '" fill-opacity=".28" stroke="' + C[k] + '" stroke-width="2"/>';
    });
    for (i = 0; i < 8; i++) {
      q = pt(i, 1.3).split(',');
      s += tx(q[0], +q[1] + 4, '0' + (i + 1) + ' ' + esc(A[i][0]), 'middle');
    }
    H.innerHTML = s + '</svg>';
    $('radarLegend').innerHTML = '<h3>Top three</h3>' + T.map(function (r, k) {
      return '<p class="rl"><i style="background:' + C[k] + '"></i><b>' + esc(r.name) + '</b> - ' + money(r.implied_value_usd) + '</p>';
    }).join('');
  }

  function renderModel() {
    var v = R.validation;
    var c = v.curve;
    $('modelCurve').innerHTML = '<div class="kv">log10(market cap) = <b>' + c.a.toFixed(3) + '</b> + <b>' + c.b.toFixed(3) + '</b> x log10(TVL)<br>' +
      'R2 = <b>' + c.r2.toFixed(3) + '</b> | residual SD = <b>' + c.resid_sd.toFixed(3) + '</b> dex | n = <b>' + c.n + '</b> priced comps<br>' +
      'LOO median miss = <b>x' + v.loo_median_miss.toFixed(2) + '</b> (leave-one-out vs actual cap)<br>' +
      'Bootstrap coverage = <b>' + (v.bootstrap_coverage * 100).toFixed(0) + '%</b> caps in their predictive P25-P75<br>' +
      'implied = 10^(a + b|log10 TVL + category effect) x token odds | 200 bootstrap refits, seed 20261207</div>';
    renderSizeCurve($('curveChart'), null);
    var o = v.odds;
    $('modelOdds').innerHTML = '<div class="kv">logit(odds) = <b>' + o.beta[0].toFixed(3) + '</b> + <b>' + o.beta[1].toFixed(3) + '</b> x age (years) + <b>' + o.beta[2].toFixed(3) + '</b> x log10(TVL)<br>' +
      'Two-fold Brier = <b>' + o.fold_brier[0].toFixed(4) + ' / ' + o.fold_brier[1].toFixed(4) + '</b> | base rate = <b>' + o.base_fold_brier[0].toFixed(4) + ' / ' + o.base_fold_brier[1].toFixed(4) + '</b><br>' +
      'Peers = <b>' + o.peers + '</b> (tokened + board) | overall rate = <b>' + (o.global_rate * 100).toFixed(1) + '%</b></div>';
    $('oddsBody').innerHTML = o.bands.map(function (b) {
      var hi = b.hi >= 1e9 ? '1096+' : String(b.hi);
      return '<tr><td>' + b.lo + '-' + hi + ' days</td><td class="num">' + b.n + '</td><td class="num">' + b.with_token + '</td><td class="num">' + (b.rate * 100).toFixed(1) + '%</td></tr>';
    }).join('');
    var eff = R.multiples.slice().sort(function (a, b) { return b.factor - a.factor; });
    $('modelEffects').innerHTML = '<p class="hint">Effect = shrunk category median residual, n/(n+k), tau = 0.25 dex.</p>';
    $('effectBody').innerHTML = eff.map(function (m) {
      return '<tr><td>' + esc(m.category || 'No category') + '</td>' +
        '<td class="num">' + (m.effect_dex >= 0 ? '+' : '') + m.effect_dex.toFixed(3) + '</td>' +
        '<td class="num">x' + m.factor.toFixed(3) + '</td>' +
        '<td class="num">' + m.comps + '</td>' +
        '<td class="num">' + (m.comps === 0 ? '-' : (m.med_resid >= 0 ? '+' : '') + m.med_resid.toFixed(3)) + '</td>' +
        '<td class="num">' + m.weight.toFixed(3) + '</td></tr>';
    }).join('');
    $('modelTested').innerHTML = '<div class="kv">7 days (odds): Brier <b>' + o.growth_fold_brier[0].toFixed(4) + ' / ' + o.growth_fold_brier[1].toFixed(4) + '</b> vs used <b>' + o.fold_brier[0].toFixed(4) + ' / ' + o.fold_brier[1].toFixed(4) + '</b> - gap 0.004, coefficient penalises fast growers. Not used.<br>' +
      'Chains (odds): Brier <b>' + o.chains_fold_brier[0].toFixed(4) + ' / ' + o.chains_fold_brier[1].toFixed(4) + '</b> - does not beat the used model, coefficient ~0.000. Not used.<br>' +
      '7 days (size curve): residual <b>' + v.cap_growth_fold.with[0].toFixed(3) + ' / ' + v.cap_growth_fold.with[1].toFixed(3) + '</b> vs without growth <b>' + v.cap_growth_fold.without[0].toFixed(3) + ' / ' + v.cap_growth_fold.without[1].toFixed(3) + '</b> - within noise. Not used.</div>';
    var gasRows = v.gas.filter(function (g) { return ['Monad', 'Solana', 'Base', 'Arbitrum', 'Optimism', 'Ethereum', 'Bitcoin', 'Binance', 'Polygon', 'Avalanche'].indexOf(g.chain) >= 0; });
    $('modelGas').innerHTML = '<p class="hint">Gas/chain constants; cheapest chain used.</p>';
    $('gasBody').innerHTML = gasRows.map(function (g) {
      return '<tr><td>' + esc(g.chain) + '</td><td class="num">$' + g.usd_per_tx.toFixed(2) + '</td></tr>';
    }).join('');
    $('modelGaps').innerHTML = '<ul class="gaplist">' +
      '<li><b>Weak curve (R2 ' + c.r2.toFixed(3) + ').</b> TVL explains ~10% of log market cap variation; intervals are wide because it is.</li>' +
      '<li><b>Farm now 77/102/19 vs reference 15 Farm now.</b> Tested 2026-12-07: net after T-bill falls smoothly ($40 to $29 at ranks 10-20), no natural break - the &gt; $0 threshold stands, no forced rule.</li>' +
      '<li><b>Wider top-end intervals.</b> P75 Steakhouse ' + compact(R.rows[0].p75_usd) + ' vs reference $167.3M; rank 1-' + R.rows[0].rank_max + ' vs 1-1. The top two are nearly tied. Dropping 5 outlier comps only improves LOO miss x3.61 to x3.28 - not used.</li>' +
      '<li><b>Farm transaction count.</b> Charged = the farm plan table TX column total (' + R.rows[0].econ.tx_total + ' for Steakhouse: ' + esc(R.rows[0].econ.tx_breakdown) + '); the reference charges 15 but its table totals 17.</li>' +
      '<li><b>Odds ignore category.</b> Odds from age and size; category enters via launch value. Tested: mixing in category rates (25% weight) worsens Brier (0.1833/0.1856 vs 0.1815/0.1850) - not used.</li>' +
      '</ul>';
  }

  function nearestPeers(row) {
    var scored = R.comps.map(function (c) {
      return { c: c, same: (c.category || '') === (row.category || ''), d: Math.abs(Math.log10(c.tvl_usd) - Math.log10(row.tvl_usd)) };
    });
    scored.sort(function (a, b) { return (b.same - a.same) || (a.d - b.d); });
    return scored.slice(0, 6).map(function (x) { return x.c; });
  }

  function renderDetail(slug) {
    var r = null;
    for (var i = 0; i < R.rows.length; i++) if (R.rows[i].slug === slug) { r = R.rows[i]; break; }
    if (!r) { $('detailBody').innerHTML = '<p>Protocol not found on the board.</p>'; return; }
    var m = r.model;
    var plan = planParams();
    var e = econFor(r, plan);
    var badge = r.watchlist ? '<span class="badge">WATCHLIST</span>'
      : r.tvl_usd >= R.floor_usd ? '<span class="badge" style="background:#6cb2ff;color:#0a0f1e">ABOVE FLOOR</span>'
      : '<span class="badge" style="background:#22304d;color:#e6edf3">BELOW FLOOR</span>';
    var recomputed = recomputeImplied(r);
    var checkLine = recomputed === r.implied_value_usd
      ? 'Recomputed on this page: ' + money(recomputed) + ' - matches board ✓'
      : 'Recomputed on this page: ' + money(recomputed) + ' - DOES NOT MATCH ' + money(r.implied_value_usd) + ' on the board';
    var band = null;
    for (var bi = 0; bi < R.validation.odds.bands.length; bi++) {
      var bnd = R.validation.odds.bands[bi];
      if (r.age_days !== null && r.age_days >= bnd.lo && r.age_days <= bnd.hi) band = bnd;
    }
    var sizeOnly = Math.pow(10, R.curve.a + R.curve.b * Math.log10(r.tvl_usd));
    var eff = effectFor(r.category);
    var peers = nearestPeers(r);
    var peerRows = peers.map(function (c) {
      return '<tr><td><span class="name">' + esc(c.name) + '</span><br><span class="slug">' + esc(c.category || '-') + '</span></td>' +
        '<td class="num">' + compact(c.tvl_usd) + '</td>' +
        '<td class="num">' + money(c.mcap_usd) + '</td>' +
        '<td class="num">' + (c.mcap_usd / c.tvl_usd).toFixed(2) + 'x</td>' +
        '<td class="num">' + money(c.held_out_usd) + '</td>' +
        '<td class="num">' + missText(c) + '</td></tr>';
    }).join('');
    var shares = [0.03, 0.05, 0.075, 0.10, 0.15];
    var deps = [1000, 3000, 10000, 30000];
    var sensHead = '<tr><th>Deposit</th>' + shares.map(function (s) { return '<th class="num">' + (s * 100).toFixed(1) + '%</th>'; }).join('') + '</tr>';
    var sensRows = deps.map(function (dep) {
      return '<tr><td>' + money(dep) + '</td>' + shares.map(function (s) {
        var drop = (dep / r.tvl_usd) * s * r.implied_value_usd;
        var net = drop - e.fees_usd - dep * 0.04 * plan.weeks / 52;
        return '<td class="' + (net >= 0 ? 'pos' : 'neg') + '">' + money(net) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    var planRows = r.farm_plan.map(function (s, i) {
      var when = s.when, what = s.what, tx = s.tx;
      if (plan.weeks !== 12) {
        if (i === 4) { when = 'Weekly x' + plan.weeks; what = what.replace('12 weeks', plan.weeks + ' weeks'); tx = plan.weeks; }
        if (i === 7) when = 'Week ' + plan.weeks;
      }
      return '<tr><td class="num">' + (i + 1) + '</td><td class="stepwhen">' + esc(when) + '</td><td>' + esc(what) + '</td><td class="num">' + esc(s.cost) + '</td><td class="num">' + esc(s.hands) + '</td><td class="num">' + tx + '</td></tr>';
    }).join('');
    var beOdds = e.breakeven_odds > 1
      ? 'odds >100% (+' + Math.round((e.breakeven_odds - 1) * 100) + ' - cannot break even at this size)'
      : 'odds ' + (e.breakeven_odds * 100).toFixed(0) + '%';
    $('detailBody').innerHTML =
      '<div class="dhead"><h2 style="margin:0">' + esc(r.name) + '</h2>' +
      '<span class="slug">' + esc(r.slug) + '</span>' + badge +
      '<span class="big">' + money(r.implied_value_usd) + '</span></div>' +
      '<p class="hint">#' + r.rank + ' of ' + R.rows.length + ' | rank ' + r.rank_min + '-' + r.rank_max + ' (200 refits) | ' + esc(r.category || 'no category') + ' | ' + esc(r.chains.join(', ')) + ' | tokenless | age ' + ageText(r.age_days) + '</p>' +
      '<div class="dgrid">' +
      '<div class="dcell"><span class="k">IMPLIED VALUE</span><b>' + money(r.implied_value_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">IF IT LAUNCHES</span><b>' + money(m.value_if_launches_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">TOKEN ODDS</span><b>' + (m.token_odds * 100).toFixed(0) + '%</b></div>' +
      '<div class="dcell"><span class="k">P25-P75</span><b>' + compact(r.p25_usd) + '-' + compact(r.p75_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">P10-P90</span><b>' + compact(r.p10_usd) + '-' + compact(r.p90_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">VERDICT</span><b>' + e.verdict + '</b></div>' +
      '</div>' +
      '<p class="why">Launch ' + money(m.value_if_launches_usd) + ' x odds ' + (m.token_odds * 100).toFixed(0) + '%; P25-P75 ' + money(r.p25_usd) + '-' + money(r.p75_usd) + ' | P10-P90 ' + money(r.p10_usd) + '-' + money(r.p90_usd) + ' | recomputed on this page.</p>' +
      '<div class="dcols"><div class="dleft">' +
      '<h2>How the figure is made</h2>' +
      '<div class="tablewrap"><table class="peers howtable"><thead><tr><th>Step</th><th class="num">Value</th><th class="num">Running</th><th>Evidence</th></tr></thead><tbody>' +
      '<tr><td>TVL</td><td class="num">' + money(r.tvl_usd) + '</td><td class="num">-</td><td>Snapshot</td></tr>' +
      '<tr><td>Size curve</td><td class="num">' + money(Math.round(sizeOnly)) + '</td><td class="num">' + money(Math.round(sizeOnly)) + '</td><td>log10 cap = ' + R.curve.a.toFixed(3) + ' + ' + R.curve.b.toFixed(3) + '*log10 TVL, R2 ' + R.validation.curve.r2.toFixed(3) + '</td></tr>' +
      '<tr><td>Category ' + esc(r.category || '-') + '</td><td class="num">' + (eff >= 0 ? '+' : '') + eff.toFixed(2) + ' dex</td><td class="num">' + money(m.value_if_launches_usd) + '</td><td>Shrunk median residual, LOO miss x' + R.validation.loo_median_miss.toFixed(2) + '</td></tr>' +
      '<tr><td>Token odds</td><td class="num">' + (m.token_odds * 100).toFixed(0) + '%</td><td class="num">' + money(r.implied_value_usd) + '</td><td>' + (band ? Math.round(band.rate * 100) + '% peers ' + band.lo + '-' + (band.hi >= 1e9 ? '1096+' : band.hi) + ' days | n=' + band.n + ' | Brier ' + R.validation.odds.fold_brier[0].toFixed(3) + '/' + R.validation.odds.fold_brier[1].toFixed(3) : 'age unreported - overall peer rate') + '</td></tr>' +
      '<tr><td><b>Implied value</b></td><td class="num"><b>' + money(r.implied_value_usd) + '</b></td><td class="num">-</td><td>Rank ' + r.rank_min + '-' + r.rank_max + ' | 200 refits | ' + Math.round(R.validation.bootstrap_coverage * 100) + '% held-out in P25-P75</td></tr>' +
      '</tbody></table></div>' +
      '<p class="hint">' + esc(checkLine) + '</p>' +
      '<p class="hint">Tested, not used: 7-day growth, chain count. Rank range is wide when top values are close.</p>' +
      '<h2>On the size curve</h2>' +
      '<div class="chartbox"><div id="detailChart"></div>' +
      '<p class="hint">Multiple vs 94 comps. Amber dot = ' + esc(r.name) + ' (implied). Band = P25-P75.</p></div>' +
      '<h2>Nearest priced peers</h2>' +
      '<p class="hint">Same category first, then closest TVL.</p>' +
      '<div class="tablewrap"><table class="peers"><thead><tr><th>Protocol</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Multiple</th><th class="num">Held-out model</th><th class="num">Miss</th></tr></thead><tbody>' + peerRows + '</tbody></table></div>' +
      '</div><div class="dright">' +
      '<h2>Farm verdict: ' + e.verdict + '</h2>' +
      '<p class="hint">Modelled drop ' + money(e.modelled_drop_usd) + ' ' + (e.net_of_fees_usd >= 0 ? 'covers fees (' + money(e.fees_usd) + ')' : 'does not cover fees (' + money(e.fees_usd) + ')') + (e.net_after_tbill_usd >= 0 ? ' and T-bill carry (' + money(e.tbill_carry_usd) + ')' : ' but not T-bill carry (' + money(e.tbill_carry_usd) + ')') + ' on a deposit of ' + money(e.deposit_usd) + '.</p>' +
      '<div class="verdictbox">' +
      '<div class="dcell"><span class="k">AT RISK</span><b>' + money(e.deposit_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">FEES</span><b>' + money(e.fees_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">MODELLED DROP</span><b>' + money(e.modelled_drop_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">NET OF FEES</span><b class="' + (e.net_of_fees_usd >= 0 ? 'pos' : 'neg') + '">' + money(e.net_of_fees_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">NET AFTER T-BILL</span><b class="' + (e.net_after_tbill_usd >= 0 ? 'pos' : 'neg') + '">' + money(e.net_after_tbill_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">HANDS-ON</span><b>' + e.hours.toFixed(2) + 'h</b></div>' +
      '<div class="dcell"><span class="k">NET / HOUR</span><b class="' + (e.net_per_hour_usd >= 0 ? 'pos' : 'neg') + '">' + money(e.net_per_hour_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">NET / MONTH</span><b class="' + (e.net_per_month_usd >= 0 ? 'pos' : 'neg') + '">' + money(e.net_per_month_usd) + '</b></div>' +
      '<div class="dcell"><span class="k">GAS CHAIN</span><b>' + esc(e.gas_chain || r.econ.gas_chain) + ' $' + r.econ.gas_per_tx_usd.toFixed(2) + '/tx</b></div>' +
      '</div>' +
      '<p class="hint">Fees: ' + e.tx_total + ' transactions x $' + r.econ.gas_per_tx_usd.toFixed(2) + ' = ' + money(e.fees_usd) + ' (' + e.tx_breakdown + ') | Hands-on: 45 min setup + exit, then 10 min/week.</p>' +
      '<h2>Sensitivity - net after T-bill</h2>' +
      '<p class="hint">Plan cap $' + plan.cap.toLocaleString('en-US') + ', ' + plan.weeks + ' weeks; deposits are scenarios.</p>' +
      '<div class="tablewrap"><table class="sens"><thead>' + sensHead + '</thead><tbody>' + sensRows + '</tbody></table></div>' +
      '<p class="hint">Break-even: drop share ' + (e.breakeven_share * 100).toFixed(1) + '% | ' + beOdds + ' | launch ' + money(e.breakeven_launch_usd) + '. Exit trigger: stop adding if TVL falls below ' + money(e.exit_tvl_usd) + ' (5th-percentile weekly drop, ' + R.validation.p5_weekly_change_pct.toFixed(2) + '%).</p>' +
      '<h2>Farm plan - 8 steps</h2>' +
      '<p class="hint">Costs on ' + esc(r.econ.gas_chain) + ', cheapest chain ($' + r.econ.gas_per_tx_usd.toFixed(2) + '/tx). Plan ' + money(plan.cap) + ' | ' + (plan.share * 100).toFixed(1) + '% | ' + plan.weeks + ' weeks.</p>' +
      '<div class="tablewrap"><table class="plan"><thead><tr><th class="num">Step</th><th>When</th><th>What to do</th><th class="num">Cost</th><th class="num">Hands-on</th><th class="num">Tx</th></tr></thead><tbody>' + planRows + '</tbody></table></div>' +
      '<p class="hint">"Pre-token" = the snapshot records no token - not proof there is none. Check the official page.</p>' +
      '</div></div>';
    renderSizeCurve($('detailChart'), r);
  }

  function show(view, slug) {
    var isDetail = view === 'detail';
    var isLedger = view === 'ledger';
    var isLive = view === 'live';
    var isModel = view === 'model';
    $('boardView').hidden = isDetail || isLedger || isLive || isModel;
    $('controls').style.display = (isDetail || isLedger || isLive || isModel) ? 'none' : 'flex';
    $('summaryLine').style.display = (isDetail || isLedger || isLive || isModel) ? 'none' : '';
    $('gasNote').style.display = (isDetail || isLedger || isLive || isModel) ? 'none' : '';
    var mb = document.querySelector('.modelbar');
    if (mb) mb.style.display = isDetail ? 'none' : '';
    $('detailView').hidden = !isDetail;
    $('ledgerView').hidden = !isLedger;
    $('liveView').hidden = !isLive;
    $('modelView').hidden = !isModel;
    $('tabBoard').classList.toggle('active', !isLedger && !isLive && !isModel);
    $('tabLedger').classList.toggle('active', isLedger);
    $('tabLive').classList.toggle('active', isLive);
    $('tabModel').classList.toggle('active', isModel);
    if (isDetail) renderDetail(slug || '');
    if (isLedger) renderLedger();
    if (isLive) renderLive();
    if (isModel) renderModel();
    if (!isDetail) renderBoard();
    window.scrollTo(0, 0);
  }

  function route() {
    var parsed = readHash();
    if (parsed.view === 'detail') show('detail', parsed.slug);
    else if (parsed.view === 'ledger') show('ledger');
    else if (parsed.view === 'live') show('live');
    else if (parsed.view === 'model') show('model');
    else { syncControls(); show('board'); }
  }
  function syncControls() {
    $('q').value = state.q;
    $('category').value = state.category;
    $('chain').value = state.chain;
    $('watchOnly').checked = state.watchlist;
    $('sortSel').value = state.sort;
  }
  function fillSelects() {
    R.categories.forEach(function (c) {
      var o = document.createElement('option');
      o.value = c; o.textContent = c;
      $('category').appendChild(o);
    });
    R.chains.forEach(function (c) {
      var o = document.createElement('option'); o.value = c; o.textContent = c;
      $('chain').appendChild(o);
    });
  }
  function gasNoteText() {
    var g = {};
    R.validation.gas.forEach(function (x) { g[x.chain] = x.usd_per_tx; });
    var parts = [];
    ['Monad', 'Solana', 'Base', 'Arbitrum', 'Optimism', 'Ethereum'].forEach(function (c) {
      if (g[c] !== undefined) parts.push(c + ' $' + g[c].toFixed(2));
    });
    return 'Cheapest-chain gas/tx per protocol (' + parts.join(', ') + '); hands-on 45 min + 10 min/week.';
  }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function exportCsv() {
    var plan = planParams();
    var rows = filteredRows();
    var head = 'rank,slug,name,category,chains,tvl_usd,change_7d,age_days,token_odds,value_if_launches_usd,implied_value_usd,p25_usd,p75_usd,verdict,deposit_usd,fees_usd,modelled_drop_usd,net_of_fees_usd,net_after_tbill_usd,net_per_hour_usd,net_per_month_usd';
    var q = function (v) { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"'; };
    var lines = rows.map(function (r) {
      var e = econFor(r, plan);
      return [r.rank, q(r.slug), q(r.name), q(r.category || ''), q(r.chains.join(';')), r.tvl_usd, r.change_7d, r.age_days,
        r.model.token_odds.toFixed(4), r.model.value_if_launches_usd, r.implied_value_usd, r.p25_usd, r.p75_usd,
        e.verdict, Math.round(e.deposit_usd), e.fees_usd.toFixed(2), e.modelled_drop_usd.toFixed(2),
        e.net_of_fees_usd.toFixed(2), e.net_after_tbill_usd.toFixed(2), e.net_per_hour_usd.toFixed(2), e.net_per_month_usd.toFixed(2)].join(',');
    });
    download('token-radar-board.csv', head + '\n' + lines.join('\n') + '\n', 'text/csv');
  }
  function exportJson() {
    var plan = planParams();
    var rows = filteredRows().map(function (r) {
      var e = econFor(r, plan);
      return { rank: r.rank, slug: r.slug, name: r.name, category: r.category, chains: r.chains, tvl_usd: r.tvl_usd,
        change_7d: r.change_7d, age_days: r.age_days, token_odds: r.model.token_odds,
        value_if_launches_usd: r.model.value_if_launches_usd, implied_value_usd: r.implied_value_usd,
        p25_usd: r.p25_usd, p75_usd: r.p75_usd, verdict: e.verdict, econ: e, farm_plan: r.farm_plan };
    });
    download('token-radar-board.json', JSON.stringify({ as_of: R.as_of, plan: plan, rows: rows }, null, 2), 'application/json');
  }

  $('asOf').textContent = R.as_of;
  $('footAsOf').textContent = R.as_of;
  $('statProtocols').textContent = R.counts.protocols;
  $('statBoard').textContent = R.counts.board + ' rows';
  $('statWatch').textContent = R.counts.watchlist + ' / ' + R.counts.watchlist;
  $('statFarmNow').textContent = R.verdicts.farm_now;
  $('gasNote').textContent = gasNoteText();
  fillSelects();

  $('q').addEventListener('input', function () { state.q = $('q').value; writeHash(); renderBoard(); });
  $('category').addEventListener('change', function () { state.category = $('category').value; writeHash(); renderBoard(); });
  $('chain').addEventListener('change', function () { state.chain = $('chain').value; writeHash(); renderBoard(); });
  $('watchOnly').addEventListener('change', function () { state.watchlist = $('watchOnly').checked; writeHash(); renderBoard(); });
  $('planCap').addEventListener('change', function () { writeHash(); renderBoard(); });
  $('dropShare').addEventListener('change', function () { writeHash(); renderBoard(); });
  $('horizon').addEventListener('change', function () { writeHash(); renderBoard(); });
  $('sortSel').addEventListener('change', function () {
    state.sort = $('sortSel').value;
    state.dir = (state.sort === 'name') ? 'asc' : 'desc';
    writeHash(); renderBoard();
  });
  document.querySelectorAll('#boardTable th.sortable').forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort');
      if (state.sort === key) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
      else { state.sort = key; state.dir = key === 'name' ? 'asc' : 'desc'; }
      $('sortSel').value = state.sort;
      writeHash(); renderBoard();
    });
  });
  $('csvBtn').addEventListener('click', exportCsv);
  $('jsonBtn').addEventListener('click', exportJson);
  $('resetBtn').addEventListener('click', function () {
    state.q = ''; state.category = ''; state.chain = ''; state.tier = ''; state.watchlist = false;
    state.sort = 'implied_value_usd'; state.dir = 'desc';
    $('planCap').value = '10000'; $('dropShare').value = '7.5'; $('horizon').value = '12';
    syncControls(); writeHash(); renderBoard();
  });
  $('boardBody').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (tr) location.hash = '#/protocol/' + encodeURIComponent(tr.getAttribute('data-slug'));
  });
  $('margBody').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (tr) location.hash = '#/protocol/' + encodeURIComponent(tr.getAttribute('data-slug'));
  });
  $('tabBoard').addEventListener('click', function () { location.hash = '#/'; });
  $('tabLedger').addEventListener('click', function () { location.hash = '#/ledger'; });
  $('tabLive').addEventListener('click', function () { location.hash = '#/live'; });
  $('tabModel').addEventListener('click', function () { location.hash = '#/model'; });
  $('backBtn').addEventListener('click', function () { location.hash = '#/'; });
  window.addEventListener('hashchange', route);
  route();
})();

