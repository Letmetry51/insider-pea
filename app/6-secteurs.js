/* Euro Signal — interface : secteurs, thèmes et fiches des sociétés du catalogue.
   Scripts classiques chargés dans l'ordre par euro-signal.html (fonctions partagées entre fichiers) ; dépend de ES (euro_signal/core.js). */
'use strict';
/* ----- Initiés ----- */
/* ============ Secteurs en tendance, thèmes, leader et challenger (data/sectors.json, calculé chaque soir) ============ */
function loadSectors() {
  if (S.secLoading || S.secLoaded) return;
  S.secLoading = true;
  getData('data/sectors.json')
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (d) {
      if (!d || d.format !== 'euro-signal-sectors') throw new Error('format');
      S.sec = defang(d);
      S.secLoaded = true;
      S.secLoading = false;
      S.gByKey = null;
      try {
        S.cycle = ES.cyclePhase(S.sec.groups);
      } catch (e) {
        S.cycle = null;
      }
      if (['secco', 'classement', 'semaine', 'fiche'].indexOf(S.view) > -1) render();
    })
    .catch(function (e) {
      S.secLoaded = true;
      S.secLoading = false;
      S.secError = (e && e.message) || 'illisible';
      if (S.view === 'secco') render();
    });
}
function secName(k) {
  if (!k) return '—';
  var m = /^Autres : (.+)$/.exec(k);
  return m ? 'Autres : ' + (ES.sectorFr(m[1]) || m[1]) : ES.industryFr(k) || k;
}
function pc100(v) {
  return v == null ? 'n.d.' : pct(v * 100);
}
function capTxt(v) {
  return v == null ? 'n.d.' : v >= 1e9 ? fmtN(v / 1e9, v >= 1e10 ? 0 : 1) + ' Md€' : fmtN(v / 1e6, 0) + ' M€';
}
/* ============ Fiche d'une société des secteurs (data/sectors-companies.json, lue à la demande) ============ */
function coName(x, bold) {
  if (!x || !x.symbol) return '—';
  return (
    '<button class="link coname" data-a="secCo" data-v="' +
    esc(x.symbol) +
    '">' +
    (bold ? '<b>' : '') +
    flag(x.country) +
    esc(x.name || x.symbol) +
    (bold ? '</b>' : '') +
    '</button>'
  );
}
function esIsinOfSym(sym, isin) {
  if (isin && S.inst[isin]) return isin;
  if (!S.tkMap) {
    S.tkMap = {};
    Object.keys(S.inst).forEach(function (i) {
      var t = S.inst[i].ticker;
      if (t && !S.tkMap[t]) S.tkMap[t] = i;
    });
  }
  return S.tkMap[sym] || null;
}
/* Toutes les sociétés cotées : liste de recherche (data/societes-index.json) et fiches réparties en 32 fichiers (data/societes/N.json) */
function coShards() {
  return (S.coIndex && S.coIndex.shards) || 32;
}
function coReady(sym) {
  return !!(S.coShard && S.coShard[ES.shardOf(sym, coShards())] === true);
}
function loadSecCo(sym) {
  var k = ES.shardOf(sym || '', coShards());
  S.coShard = S.coShard || {};
  if (S.coShard[k]) return;
  S.coShard[k] = 'loading';
  var done = function (d) {
    d = defang(d);
    S.secCo = S.secCo || { items: {} };
    Object.assign(S.secCo.items, d.items || {});
    S.secCo.dDates = d.dDates;
    S.secCo.wDates = d.wDates;
    S.secCo.generatedAt = d.generatedAt;
    S.coShard[k] = true;
    if (S.view === 'secco' || S.view === 'fiche') render(); // fiche Euro Signal : pli 🏭 business model
  };
  getData('data/societes/' + k + '.json')
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(done)
    .catch(function () {
      // avant le premier calcul du soir avec le catalogue : ancien fichier unique, s'il existe encore
      getData('data/sectors-companies.json')
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(done)
        .catch(function () {
          S.coShard[k] = true;
          if (S.view === 'secco' || S.view === 'fiche') render(); // fiche Euro Signal : pli 🏭 business model
        });
    });
}
function loadCoIndex() {
  if (S.coIndexLoading || S.coIndex) return;
  S.coIndexLoading = true;
  getData('data/societes-index.json')
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (d) {
      S.coIndex = defang(d);
      S.coIndex.norm = (S.coIndex.rows || []).map(function (r) {
        return ES.norm([r[1], r[0], r[8]].join(' '));
      });
      S.coIndexLoading = false;
      render();
    })
    .catch(function () {
      S.coIndex = { rows: [], norm: [], missing: true };
      S.coIndexLoading = false;
      render();
    });
}
/** Résultats de recherche parmi toutes les sociétés cotées (hors celles déjà affichées dans la liste). */
function coSearch(q, exclude, max) {
  var nq = ES.norm(q || '').trim();
  if (nq.length < 2) return '';
  if (!S.coIndex) {
    loadCoIndex();
    return '<p class="muted small pad">Recherche dans toutes les sociétés cotées…</p>';
  }
  if (S.coIndex.missing)
    return '<p class="muted small pad">La liste de toutes les sociétés cotées sera disponible après le prochain calcul du soir.</p>';
  var R = S.coIndex.rows,
    N = S.coIndex.norm,
    hits = [];
  for (var k = 0; k < R.length && hits.length < 200; k++) if (N[k].indexOf(nq) > -1) hits.push(R[k]);
  var found = hits.length;
  hits = hits.filter(function (r) {
    var es = esIsinOfSym(r[0], r[8]);
    return !(exclude && ((es && exclude[es]) || exclude['@' + r[0]]));
  });
  hits.sort(function (a, b) {
    var sa = ES.norm(a[1] || '').indexOf(nq) === 0 ? 0 : 1,
      sb = ES.norm(b[1] || '').indexOf(nq) === 0 ? 0 : 1;
    return sa - sb || (b[3] || 0) - (a[3] || 0);
  });
  if (!hits.length && found) return ''; // déjà toutes affichées dans la liste au-dessus
  if (!hits.length)
    return (
      '<p class="muted small pad">Aucune autre société cotée ne correspond à « ' +
      esc(q) +
      ' » parmi ' +
      R.length +
      '.</p>'
    );
  return (
    '<section class="card"><h3>🔎 Toutes les sociétés cotées <span class="muted small">· ' +
    hits.length +
    ' sur ' +
    R.length +
    '</span></h3><ul class="evs">' +
    hits
      .slice(0, max || 20)
      .map(function (r) {
        var cap = r[3] == null ? '' : r[3] >= 1000 ? fmtN(r[3] / 1000, r[3] >= 10000 ? 0 : 1) + ' Md€' : r[3] + ' M€';
        var es = esIsinOfSym(r[0], r[8]);
        return (
          '<li><div>' +
          coName({ symbol: r[0], name: r[1], country: r[2] }, true) +
          '<small>' +
          esc([r[0], cap ? 'capitalisation ' + cap : null, ES.sectorFr(r[4])].filter(Boolean).join(' · ')) +
          '</small></div><span>' +
          (r[6] === 't'
            ? '<span class="fig good">🔥 Secteur en tendance</span> '
            : r[6] === 'e'
              ? '<span class="fig good">🌱 Secteur émergent</span> '
              : '') +
          (r[7] ? '<span class="chip good">PEA probable</span>' : '<span class="chip bad">hors PEA</span>') +
          (es ? ' <span class="chip">achats de dirigeants suivis</span>' : '') +
          '</span></li>'
        );
      })
      .join('') +
    '</ul>' +
    (hits.length > (max || 20) ? '<p class="muted small">Affinez la recherche pour voir les autres.</p>' : '') +
    "<p class=\"foot\">Toutes les actions des bourses de l'UE et de l'EEE (Paris, Francfort, Milan, Madrid, Amsterdam, Bruxelles, Lisbonne, Dublin, Vienne, Helsinki, Stockholm, Copenhague, Oslo), plus Londres et Zurich (hors PEA). Touchez une société pour sa fiche : chiffres clés, cours sur 1 an et 5 ans, plan d'entrée.</p></section>"
  );
}
/** 📅 Ligne « résultats » de la page société (ES.earningsInfo) : prochaine publication annoncée ou estimée, dernière publication et
 * réaction du cours. Publication dans les 3 semaines : même mention que l'email de la sélection (test du 18/10/2026 : dans le 🎯,
 * acheter 1 à 2 semaines avant n'a pas été pire, plutôt mieux, +5,1 points à 6 mois contre +3,6, moins de chutes). */
function earnLine(e) {
  if (!e || (!e.next && !e.last)) return '';
  var p = [];
  if (e.next && e.est)
    p.push(
      'prochains résultats pas encore annoncés : vers le <b>' +
        ES.frDate(e.next) +
        "</b> d'après la même période de l'an dernier"
    );
  else if (e.next)
    p.push(
      'prochains résultats le <b>' +
        ES.frDate(e.next) +
        '</b> (' +
        (e.days === 0 ? "aujourd'hui" : e.days === 1 ? 'demain' : 'dans ' + e.days + ' jours') +
        ')'
    );
  else p.push('prochaine date de résultats pas encore connue');
  if (e.last)
    p.push(
      'derniers le ' +
        ES.frDate(e.last) +
        (e.react
          ? ' : cours ' + pct(e.react.pct * 100) + ' du ' + shortDate(e.react.from) + ' au ' + shortDate(e.react.to)
          : '')
    );
  var soon = e.next && !e.est && e.days <= 21;
  return (
    '<p class="small erl">📅 ' +
    cap1(p.join(' · ')) +
    (soon ? ". Inutile d'attendre la publication pour acheter (testé dans le 🎯, 2020-2026)." : '.') +
    '</p>'
  );
}
/** Montant échangé en euros (cotations en pence ou en centimes : divisées par 100). */
function eurOfTrade(amount, cur) {
  var m = { GBp: 'GBP', GBX: 'GBP', ZAc: 'ZAR', ZAC: 'ZAR', ILA: 'ILS' }[cur];
  return m ? ES.toEur(amount / 100, m) : ES.toEur(amount, cur || 'EUR');
}
/** 📊 Volumes des 3 derniers mois (barres vertes les séances en hausse, rouges en baisse, ligne : moyenne des 50 séances qui
 * précèdent les 5 dernières) et détail des 5 dernières séances (ES.volumeBrief). Information seulement. */
function volBlock(x, cur, dates) {
  var v = ES.volumeBrief(x.d || [], x.dv || [], dates);
  if (!v) return '';
  var narrow = typeof window !== 'undefined' && window.innerWidth < 560;
  var W = narrow ? 380 : 640,
    H = 84,
    L = 6,
    R = 8,
    T = 8,
    B = 18,
    n = v.bars.length,
    mx = 0;
  v.bars.forEach(function (b) {
    if (b.vol != null) mx = Math.max(mx, b.vol);
  });
  mx = Math.max(mx, v.avg * 1.2);
  var bw = (W - L - R) / n,
    ys = function (q) {
      return T + (H - T - B) * (1 - q / mx);
    };
  var bars = v.bars
    .map(function (b, k) {
      if (b.vol == null) return '';
      var y = ys(b.vol),
        xr = v.avg > 0 ? b.vol / v.avg : null;
      return (
        '<rect x="' +
        (L + k * bw + 0.5).toFixed(1) +
        '" width="' +
        Math.max(1, bw - 1.2).toFixed(1) +
        '" y="' +
        y.toFixed(1) +
        '" height="' +
        Math.max(1, H - B - y).toFixed(1) +
        '" class="' +
        (b.chg == null ? 'vb-na' : b.chg >= 0 ? 'sp-up' : 'sp-dn') +
        (xr != null && xr >= 2 ? ' vb-hot' : ' vb-n') +
        '"><title>' +
        shortDate(b.date) +
        ' : ' +
        fmtInt(b.vol) +
        ' titres' +
        (xr != null ? ', ×' + fmtN(xr, 1) + ' la moyenne' : '') +
        (b.chg != null ? ', cours ' + pct(b.chg * 100) : '') +
        '</title></rect>'
      );
    })
    .join('');
  var ya = ys(v.avg).toFixed(1);
  var svg =
    '<svg viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" class="chart vbars" role="img" aria-label="Volumes échangés chaque séance sur 3 mois et moyenne des 50 séances">' +
    bars +
    '<line x1="' +
    L +
    '" x2="' +
    (W - R) +
    '" y1="' +
    ya +
    '" y2="' +
    ya +
    '" class="vb-avg"/><text x="' +
    (L + 2) +
    '" y="' +
    (+ya - 3) +
    '" class="ax vb-t">moyenne</text><text x="' +
    L +
    '" y="' +
    (H - 4) +
    '" class="ax">' +
    shortDate(v.bars[0].date) +
    '</text><text x="' +
    (W - R) +
    '" y="' +
    (H - 4) +
    '" text-anchor="end" class="ax">' +
    shortDate(v.bars[n - 1].date) +
    '</text></svg>';
  var xTxt = function (q) {
    return q == null ? 'n.d.' : '×' + fmtN(q, 1);
  };
  var rows = v.last
    .slice()
    .reverse()
    .map(function (b) {
      var eur = b.vol != null && b.close != null ? eurOfTrade(b.vol * b.close, cur) : null;
      return (
        '<tr><td>' +
        shortDate(b.date) +
        '</td><td class="num hide-s">' +
        (b.close != null ? fmtN(b.close, b.close < 10 ? 2 : 1) : 'n.d.') +
        '</td><td class="num ' +
        (b.chg == null ? '' : b.chg >= 0 ? 'pos' : 'neg') +
        '">' +
        (b.chg != null ? pct(b.chg * 100) : 'n.d.') +
        '</td><td class="num">' +
        (b.vol != null ? fmtInt(b.vol) : 'n.d.') +
        '</td><td class="num hide-s">' +
        (eur != null ? ES.fmtEur(eur) : 'n.d.') +
        '</td><td class="num">' +
        (b.x != null && b.x >= 2 ? '<b>' + xTxt(b.x) + '</b>' : xTxt(b.x)) +
        '</td></tr>'
      );
    })
    .join('');
  return (
    '<h4 class="vbh">📊 Volumes des 3 derniers mois</h4><div class="chartwrap">' +
    svg +
    '</div><p class="small">5 dernières séances : volumes <b>' +
    xTxt(v.r5) +
    '</b> la moyenne des 50 séances précédentes (' +
    v.level +
    ')' +
    (v.trend != null ? ', ' + xTxt(v.trend) + " face aux 5 séances d'avant" : '') +
    (v.top
      ? ' · séance la plus forte des 3 mois : ' +
        shortDate(v.top.date) +
        ' (' +
        xTxt(v.top.x) +
        (v.top.chg != null ? ', cours ' + pct(v.top.chg * 100) : '') +
        ')'
      : '') +
    '.</p><div class="tablewrap"><table class="grid small vtab"><thead><tr><th>Séance</th><th class="num hide-s">Clôture</th><th class="num">Variation</th><th class="num">Volume</th><th class="num hide-s">Montant</th><th class="num">× moyenne</th></tr></thead><tbody>' +
    rows +
    "</tbody></table></div><p class=\"small muted\">Barres vertes : séances en hausse, rouges : en baisse ; plus foncées à 2 fois la moyenne ou plus. Repère des tests (1998-2026, sociétés en tendance) : 5 séances à 2 fois le volume habituel ou plus, en hausse comme en baisse, ont été suivies de +4 points à 6 mois face au marché en moyenne (+1 d'habitude). C'est l'effet 🔊 / 📣 déjà dans les règles ; le sens des séances et la tendance des volumes n'y ajoutent rien de sûr.</p>"
  );
}
function lineChart(ser, five, lv, marks) {
  var narrow = typeof window !== 'undefined' && window.innerWidth < 560;
  var W = narrow ? 380 : 640,
    H = 220,
    L = narrow ? 48 : 62,
    R = 8,
    T = 12,
    B = 26,
    n = ser.length,
    lo = Infinity,
    hi = -Infinity;
  ser.forEach(function (r) {
    lo = Math.min(lo, r[1]);
    hi = Math.max(hi, r[1]);
  });
  if (!(hi > lo)) {
    hi = lo * 1.01 + 0.01;
  }
  // supports (vert) et résistances (rouge) de l'année de cours, comme sur les fiches Euro Signal
  var lvl = lv
    ? (lv.supports || [])
        .map(function (x) {
          return { p: x.price, s: true, x: x };
        })
        .concat(
          (lv.resistances || []).map(function (x) {
            return { p: x.price, s: false, x: x };
          })
        )
        .filter(function (v) {
          return v.p > 0 && isFinite(v.p) && v.p >= lo * 0.75 && v.p <= hi * 1.35;
        })
    : [];
  lvl.forEach(function (v) {
    lo = Math.min(lo, v.p);
    hi = Math.max(hi, v.p);
  });
  var pad = (hi - lo) * 0.06;
  lo -= pad;
  hi += pad;
  var xs = function (k) {
      return L + ((W - L - R) * k) / Math.max(1, n - 1);
    },
    ys = function (v) {
      return T + ((H - T - B) * (hi - v)) / (hi - lo);
    };
  var path = ser
    .map(function (r, k) {
      return (k ? 'L' : 'M') + xs(k).toFixed(1) + ' ' + ys(r[1]).toFixed(1);
    })
    .join('');
  var f = function (v) {
      return fmtN(v, v < 10 ? 2 : v < 1000 ? 1 : 0);
    },
    last = ser[n - 1][1],
    first = ser[0][1];
  var lab = lvl
    .map(function (v) {
      return { v: v, y: ys(v.p) };
    })
    .sort(function (a, b) {
      return a.y - b.y;
    });
  // étiquettes : résistances à droite, supports à gauche (deux fois moins serrées), écartées d'une ligne si besoin
  [true, false].forEach(function (sup) {
    var prev = null;
    lab.forEach(function (o) {
      if (!!o.v.s !== sup) return;
      o.ty = Math.max(T + 9, o.y - 3);
      if (prev && o.ty - prev.ty < 11) o.ty = prev.ty + 11;
      prev = o;
    });
  });
  var lvSvg = lab
    .map(function (o) {
      var v = o.v,
        y = o.y.toFixed(1);
      return (
        '<line x1="' +
        L +
        '" x2="' +
        (W - R) +
        '" y1="' +
        y +
        '" y2="' +
        y +
        '" class="' +
        (v.s ? 'lv-sup' : 'lv-res') +
        '"><title>' +
        (v.s ? 'Support ' : 'Résistance ') +
        f(v.p) +
        '</title></line><text x="' +
        (v.s ? L + 4 : W - R - 4) +
        '" y="' +
        o.ty.toFixed(1) +
        '"' +
        (v.s ? '' : ' text-anchor="end"') +
        ' class="ax lv-t ' +
        (v.s ? 'lv-ts' : 'lv-tr') +
        '">' +
        (v.s ? 'Support ' : 'Résistance ') +
        f(v.p) +
        (v.x && v.x.distPct != null ? ' (' + pct(v.x.distPct) + ')' : '') +
        '</text>'
      );
    })
    .join('');
  // R : publications de résultats passées dans la période du graphique (première clôture à la date ou après)
  var mk = (marks || [])
    .map(function (d) {
      if (!(d >= ser[0][0]) || d > ser[n - 1][0]) return null;
      for (var k = 0; k < n; k++) if (ser[k][0] >= d) return { k: k, d: d };
      return null;
    })
    .filter(Boolean);
  var mkSvg = mk
    .map(function (m) {
      var xm = xs(m.k).toFixed(1);
      return (
        '<line x1="' +
        xm +
        '" x2="' +
        xm +
        '" y1="' +
        T +
        '" y2="' +
        (H - B) +
        '" class="er-mk"><title>Résultats publiés le ' +
        ES.frDate(m.d) +
        '</title></line><text x="' +
        xm +
        '" y="' +
        (H - B - 3) +
        '" text-anchor="middle" class="ax er-t">R</text>'
      );
    })
    .join('');
  var svg =
    '<svg viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" class="chart" role="img" aria-label="Cours de clôture ' +
    (five ? 'sur 5 ans (une clôture par semaine)' : 'sur un an') +
    ', supports et résistances">' +
    [hi - pad, (hi + lo) / 2, lo + pad]
      .map(function (v) {
        var y = ys(v).toFixed(1);
        return (
          '<line x1="' +
          L +
          '" x2="' +
          (W - R) +
          '" y1="' +
          y +
          '" y2="' +
          y +
          '" class="grid"/><text x="' +
          (L - 6) +
          '" y="' +
          (+y + 4) +
          '" text-anchor="end" class="ax">' +
          f(v) +
          '</text>'
        );
      })
      .join('') +
    '<path d="' +
    path +
    'L' +
    xs(n - 1).toFixed(1) +
    ' ' +
    (H - B) +
    'L' +
    L +
    ' ' +
    (H - B) +
    'Z" class="area"/>' +
    mkSvg +
    lvSvg +
    '<path d="' +
    path +
    '" class="line"/>' +
    '<circle cx="' +
    xs(n - 1).toFixed(1) +
    '" cy="' +
    ys(last).toFixed(1) +
    '" r="3.5" class="last"/>' +
    '<text x="' +
    L +
    '" y="' +
    (H - 6) +
    '" class="ax">' +
    shortDate(ser[0][0]) +
    '</text><text x="' +
    (W - R) +
    '" y="' +
    (H - 6) +
    '" text-anchor="end" class="ax">' +
    shortDate(ser[n - 1][0]) +
    '</text></svg>';
  return {
    svg: svg,
    perf: first > 0 ? (last / first - 1) * 100 : null,
    last: last,
    levels: lab.length,
    marks: mk.length,
  };
}
/** Valeur d'une société du catalogue (fiche Yahoo) : cours / valeur comptable, rentabilité, croissance que suppose le cours. */
function secValueCard(x, es) {
  if (x.pb == null) return '';
  var r = ES.costOfEquity(x.capEur),
    roe = x.roe,
    out = [];
  out.push(
    critBox(
      '📘',
      'Cours / valeur comptable',
      fmtN(x.pb, 2) + '×',
      x.pb < 1 ? (roe != null && roe >= r ? 'good' : 'mid') : x.pb <= 3 ? 'neu' : 'mid',
      x.pb < 1
        ? roe != null && roe >= r
          ? "Sous l'actif net et rentable : rare"
          : "Sous l'actif net, mais rentabilité faible"
        : x.pb <= 3
          ? 'Dans la norme'
          : 'Cher par rapport aux fonds propres',
      scaleLine(
        Math.min(x.pb, 5),
        0,
        5,
        [
          [0, 1, 'good'],
          [1, 3, 'neu'],
          [3, 5, 'mid'],
        ],
        [
          [0, '0'],
          [1, '1'],
          [3, '3'],
          [5, '5+'],
        ],
        'Cours sur valeur comptable ' + fmtN(x.pb, 2)
      ),
      "Combien le marché paie chaque euro de fonds propres. Sous 1, l'entreprise vaut moins en Bourse que son bilan."
    )
  );
  if (roe != null) {
    var rp = r * 100;
    out.push(
      critBox(
        '🧮',
        'Rentabilité des fonds propres',
        fmtN(roe * 100, 1) + ' %',
        roe * 100 >= rp + 5 ? 'good' : roe >= r ? 'neu' : roe > 0 ? 'mid' : 'bad',
        (roe >= r ? 'Au-dessus' : 'En dessous') + ' du rendement exigé (' + fmtN(rp, 1) + ' %)',
        scaleLine(
          Math.max(-10, Math.min(roe * 100, 40)),
          -10,
          40,
          [
            [-10, 0, 'bad'],
            [0, rp, 'mid'],
            [rp, 40, 'good'],
          ],
          [
            [0, '0'],
            [rp, fmtN(rp, 1)],
            [40, '40+'],
          ],
          'Rentabilité ' + fmtN(roe * 100, 1) + ' %'
        ),
        (x.roeYear ? "Résultat net de l'exercice " + x.roeYear : 'Résultat net des 12 derniers mois') +
          " ÷ fonds propres. Au-dessus du rendement exigé, l'entreprise vaut plus que ses fonds propres."
      )
    );
    if (roe > 0 && Math.abs(x.pb - 1) >= 0.05) {
      var g = ((x.pb * r - roe) / (x.pb - 1)) * 100;
      if (isFinite(g) && x.pb > 1)
        out.push(
          critBox(
            '🔭',
            'Croissance que suppose le cours',
            (g > 0 ? '+' : '') + fmtN(g, 1) + ' %/an',
            g <= 2.5 ? 'good' : g < 6 ? 'mid' : 'bad',
            g >= rp - 0.5
              ? 'Aucun calcul fondé sur les comptes ne le justifie'
              : g <= 0
                ? 'Le marché anticipe un recul'
                : g <= 2.5
                  ? 'Hypothèse modeste'
                  : g < 6
                    ? 'Hypothèse soutenue'
                    : 'Hypothèse exigeante',
            scaleLine(
              Math.max(-4, Math.min(g, 10)),
              -4,
              10,
              [
                [-4, 2.5, 'good'],
                [2.5, 6, 'mid'],
                [6, 10, 'bad'],
              ],
              [
                [0, '0'],
                [2.5, '2,5'],
                [6, '6'],
                [10, '10+'],
              ],
              'Croissance implicite ' + fmtN(g, 1) + ' % par an'
            ),
            'Croissance annuelle des résultats, pour toujours, qui justifierait le cours (modèle du revenu résiduel, rendement exigé ' +
              fmtN(rp, 1) +
              ' %).'
          )
        );
    }
  }
  var isin = es && S.inst[es] && S.inst[es].value ? es : null;
  return (
    '<section class="card"><h3>💎 Valeur</h3><div class="crits">' +
    out.join('') +
    '</div>' +
    (isin
      ? '<p class="small"><button class="link" data-a="open" data-i="' +
        esc(isin) +
        '" data-from="secco">Valeur intrinsèque détaillée (comptes sur 4 ans) →</button></p>'
      : '') +
    '<p class="foot">Source : fiche Yahoo Finance (derniers comptes publiés).</p></section>'
  );
}
function vSecCo() {
  var back =
    '<div class="crumbs"><button class="link" data-a="secBack">← ' +
    (S.secFrom === 'semaine' ? 'Cette semaine' : 'Classement') +
    '</button></div>';
  if (!S.secLoaded) {
    loadSectors();
    return back + '<p class="muted pad">Chargement…</p>';
  }
  if (!coReady(S.secSym)) {
    loadSecCo(S.secSym);
    return back + '<p class="muted pad">Chargement de la fiche…</p>';
  }
  var sym = S.secSym,
    x = S.secCo && S.secCo.items && S.secCo.items[sym],
    partial = false;
  if (!x) {
    // fiches complètes pas encore calculées : on montre ce que le classement des secteurs connaît déjà
    ((S.sec && S.sec.groups) || []).concat((S.sec && S.sec.themes) || []).forEach(function (g) {
      [g.leader, g.challenger].concat(g.top || [], g.members || []).forEach(function (o) {
        if (!x && o && o.symbol === sym) x = Object.assign({}, o);
      });
    });
    if (x) {
      partial = true;
      var gr = ((S.sec && S.sec.groups) || []).filter(function (g) {
        return [g.leader, g.challenger].concat(g.top || []).some(function (o) {
          return o && o.symbol === sym;
        });
      })[0];
      if (gr) {
        x.group = gr.key;
        x.groupRank = gr.rank;
        x.groupTrending = gr.trending;
        x.groupEmerging = gr.emerging;
      }
    }
  }
  if (!x)
    return (
      back +
      '<div class="card"><p>Fiche indisponible pour ' +
      esc(sym || '?') +
      ' : elle apparaîtra après le prochain calcul du soir.</p></div>'
    );
  var es = esIsinOfSym(sym, x.isin),
    cur = x.currency || '';
  var partH = partial
    ? '<p class="note">ℹ️ Fiche abrégée : la fiche complète (tous les chiffres clés, cours sur 1 an et 5 ans, plan d\'entrée) sera calculée lors du calcul de ce soir.</p>'
    : '';
  var sub = [
    sym,
    x.exchange,
    x.country ? COUNTRIES[x.country] || x.country : null,
    [ES.sectorFr(x.sector), ES.industryFr(x.industry)].filter(Boolean).join(' — '),
  ]
    .filter(Boolean)
    .join(' · ');
  var RL = { leader: '🏆 Leader', challenger: '🚀 Challenger', member: 'Membre' },
    TH = {};
  ((S.sec && S.sec.themes) || []).forEach(function (t) {
    TH[t.key] = t.name;
  });
  var roles = (x.roles || [])
    .map(function (r) {
      return (
        '<span class="chip ' +
        (r[0] === 'leader' ? 'pos-leader' : r[0] === 'challenger' ? 'pos-challenger' : '') +
        '">' +
        RL[r[0]] +
        ' · ' +
        esc(r[1] === 't' ? 'thème ' + (TH[r[2]] || r[2]) : secName(r[2])) +
        '</span>'
      );
    })
    .join(' ');
  var nG = ((S.sec && S.sec.groups) || []).length;
  // 📅 résultats : prochaine publication (annoncée, sinon estimée sur l'an dernier), dernière publication et réaction du cours
  var D0 = (S.secCo && S.secCo.dDates) || [],
    ER = ES.earningsInfo(x.nextEarnings, x.earnPast, S.today, x.d || [], D0);
  var h =
    back +
    '<header class="fhead"><div><h2>' +
    flag(x.country) +
    esc(x.name || sym) +
    '</h2><p class="fsub">' +
    esc(sub) +
    '</p><p>' +
    (/^REIT\b/i.test(String(x.industry || ''))
      ? '<span class="chip bad">hors PEA (foncière cotée)</span> '
      : x.pea === false
        ? '<span class="chip bad">hors PEA</span> '
        : x.pea
          ? '<span class="chip good">' +
            (x.basic ? "PEA probable (cotée dans l'UE ou l'EEE)" : "PEA (siège dans l'UE ou l'EEE)") +
            '</span> '
          : '') +
    roles +
    '</p>' +
    earnLine(ER) +
    '</div></header>' +
    partH +
    (x.basic
      ? '<p class="note">ℹ️ Société hors du classement des secteurs (moins de 500 M€ de capitalisation ou fiche Yahoo incomplète) : cours, plan d\'entrée et chiffres de base. Vérifiez l\'éligibilité au PEA chez votre courtier.</p>'
      : '');
  var anH = analysisCard(es && S.inst[es] ? es : null, sym);
  h += rankFold(rankOf(es, sym)) + anH + bizCard(sym);
  var more = '';
  if (es)
    more +=
      '<section class="card"><p>📒 Cette société est aussi suivie par Euro Signal : achats des dirigeants, comptes sur 4 ans, résultats, rachats d\'actions, plan d\'entrée et note.</p><button data-a="open" data-i="' +
      esc(es) +
      '" data-from="secco">Ouvrir la fiche Euro Signal complète →</button></section>';
  if (x.group)
    more += asFold(
      '<section class="card"><h3>Secteur</h3><p><b>' +
        esc(secName(x.group)) +
        '</b>' +
        (x.groupRank ? ' : ' + x.groupRank + 'e sur ' + nG + ' groupes' : '') +
        (x.groupTrending ? ' <span class="chip good">En tendance</span>' : '') +
        (x.groupEmerging ? ' <span class="chip warn">Émergent</span>' : '') +
        '</p>' +
        '<p class="small">Force sur 6 mois ' +
        pc100(x.rs6) +
        ' et sur 3 mois ' +
        pc100(x.rs3) +
        ' par rapport au STOXX 600' +
        (x.volume != null
          ? ' · volumes : ' +
            (x.volume > 0.05 ? 'achats dominants' : x.volume < -0.05 ? 'ventes dominantes' : 'équilibrés')
          : '') +
        '.</p></section>',
      'co-sec',
      '🧭 Secteur <span class="muted">· ' +
        esc(secName(x.group)) +
        (x.groupRank ? ', ' + x.groupRank + 'e sur ' + nG : '') +
        '</span>'
    );
  // chiffres clés
  var big = function (v) {
    return v == null
      ? null
      : Math.abs(v) >= 1e9
        ? fmtN(v / 1e9, Math.abs(v) >= 1e10 ? 0 : 1) + ' Md'
        : fmtN(v / 1e6, 0) + ' M';
  };
  var lqc = liqLevel(x.turnoverEur);
  if (lqc && lqc.tone !== 'good')
    h +=
      '<p class="liqw">💧 <b>' +
      cap1(lqc.label) +
      '</b> : ' +
      ES.fmtEur(x.turnoverEur) +
      ' échangés par jour en moyenne. Ordres à cours limité, ' +
      ES.fmtEur(x.turnoverEur * 0.05) +
      ' par jour au plus.</p>';
  var rows = [
    ['Capitalisation', capTxt(x.capEur)],
    ['Échanges quotidiens moyens', x.turnoverEur != null ? ES.fmtEur(x.turnoverEur) : null],
    [
      "Chiffre d'affaires (12 mois)",
      x.revenue != null
        ? (function () {
            var fc = cur === 'GBp' || cur === 'GBX' ? 'GBP' : cur;
            /* comptes en livres, cours en pence */ return (
              big(x.revenue) +
              ' ' +
              esc(fc) +
              (fc && fc !== 'EUR' && ES.toEur(x.revenue, fc) != null
                ? ' (≈ ' + big(ES.toEur(x.revenue, fc)) + ' €)'
                : '')
            );
          })()
        : null,
    ],
    ["Croissance du chiffre d'affaires", x.revGrowth != null ? pc100(x.revGrowth) + ' sur un an' : null],
    ['Marge brute', x.grossMargin ? fmtN(x.grossMargin * 100, 0) + ' %' : null],
    ['Marge opérationnelle', x.opMargin != null ? fmtN(x.opMargin * 100, 0) + ' %' : null],
    ['PER attendu (12 mois)', x.fwdPE != null && x.fwdPE > 0 ? fmtN(x.fwdPE, 1) : null],
    // analystes, résultats et actionnariat : dans le pli 🔬 Analyse (pas de doublon)
    ['Cours / valeur comptable', x.pb != null ? fmtN(x.pb, 2) + '×' + (x.pb < 1 ? " (sous l'actif net)" : '') : null],
    ['Rentabilité des fonds propres', x.roe != null ? fmtN(x.roe * 100, 1) + ' % sur 12 mois' : null],
  ].filter(function (r) {
    return r[1];
  });
  more += asFold(
    secValueCard(x, es),
    'co-val',
    '💎 Valeur <span class="muted">· cours / valeur comptable ' +
      (x.pb != null ? fmtN(x.pb, 2) + '×' : 'n.d.') +
      '</span>'
  );
  more += asFold(
    '<section class="card"><h3>Chiffres clés</h3><table class="kv">' +
      rows
        .map(function (r) {
          return '<tr><th>' + r[0] + '</th><td>' + r[1] + '</td></tr>';
        })
        .join('') +
      '</table><p class="small muted">Source Yahoo Finance, relevé du ' +
      shortDate(String((S.secCo || S.sec || {}).generatedAt || '').slice(0, 10)) +
      '.</p>' +
      '<p class="rep">' +
      reportBtn(x.name || sym, x.isin || null, sym) +
      '</p></section>',
    'co-kpi',
    '🧾 Chiffres clés <span class="muted">· Yahoo, 12 derniers mois</span>'
  );
  // secteur, valeur, chiffres clés et lien vers la fiche Euro Signal : dans le pli 🔬 Analyse, sans doublon.
  // « ➕ Plus de détails » ne sert plus que de secours, quand l'analyse manque (aucun cours).
  if (anH) more = '';
  // cours
  var D = (S.secCo && S.secCo.dDates) || [],
    Wd = (S.secCo && S.secCo.wDates) || [];
  var dser = (x.d || [])
    .map(function (v, k) {
      return [D[k], v];
    })
    .filter(function (r) {
      return r[0] && r[1] > 0;
    });
  if (!dser.length && S.sec && S.sec.daily && S.sec.daily[sym])
    dser = S.sec.daily[sym]
      .map(function (r) {
        return [r[0], r[4]];
      })
      .filter(function (r) {
        return r[0] && r[1] > 0;
      });
  var wser = (x.w || [])
    .map(function (v, k) {
      return [Wd[k], v];
    })
    .filter(function (r) {
      return r[0] && r[1] > 0;
    });
  if (dser.length && wser.length && wser[wser.length - 1][0] > dser[dser.length - 1][0])
    wser[wser.length - 1][0] = dser[dser.length - 1][0];
  var five = S.range === '5y' && wser.length >= 20,
    note = '';
  if (S.range === '5y' && !five) note = "⚠️ Pas d'historique sur 5 ans pour ce titre : vue 1 an.";
  if (!five && dser.length < 20 && wser.length >= 20) {
    five = true;
    note = '⚠️ Cours journaliers indisponibles : vue 5 ans (une clôture par semaine).';
  }
  var ser = five ? wser : dser;
  h +=
    '<details class="card fold" data-k="f-cours"><summary>📉 Cours, supports et résistances <span class="muted small">· volumes · plan d\'entrée</span></summary><div class="seg" role="group" aria-label="Période du graphique"><button data-a="range" data-v="1y" class="' +
    (five ? '' : 'on') +
    '" aria-pressed="' +
    !five +
    '">1 an</button><button data-a="range" data-v="5y" class="' +
    (five ? 'on' : '') +
    '" aria-pressed="' +
    five +
    '">5 ans</button></div>' +
    (note ? '<p class="small"><b>' + note + '</b></p>' : '');
  if (ser.length >= 20) {
    for (var j = 1; j < ser.length; j++) {
      var ra = ser[j][1] / ser[j - 1][1];
      if (ra > 3 || ra < 1 / 3) {
        h +=
          '<p class="small"><b>⚠️ Saut de cours ' +
          (ra > 1 ? '×' + fmtN(ra, 1) : '÷' + fmtN(1 / ra, 1)) +
          ' le ' +
          shortDate(ser[j][0]) +
          ' : vraie chute ou envolée, ou bien opération sur le capital non ajustée. À vérifier.</b></p>';
        break;
      }
    }
    if (five && ES.daysBetween(ser[0][0], ser[ser.length - 1][0]) < 1600)
      h += '<p class="small"><b>ℹ️ Cours disponibles depuis le ' + shortDate(ser[0][0]) + ' seulement.</b></p>';
    var lvRows = (dser.length ? dser : wser).map(function (r) {
        return [r[0], null, null, null, r[1]];
      }),
      lvC = ES.completeLevels(dser.length >= 60 ? ES.supportResistance(lvRows) : null, lvRows),
      lc = lineChart(ser, five, lvC, ER.past);
    h +=
      '<div class="chartwrap">' +
      lc.svg +
      '</div><p class="legend2">' +
      (lc.levels ? '<span><i class="lg-sup"></i>support</span><span><i class="lg-res"></i>résistance</span>' : '') +
      (lc.marks ? '<span><i class="lg-er"></i>R : publication de résultats</span>' : '') +
      '<span class="muted">' +
      (five ? 'Une clôture par semaine' : 'Clôtures journalières') +
      ', ajustées des dividendes et splits, en ' +
      esc(cur || 'devise locale') +
      ' · dernier cours ' +
      fmtN(lc.last, lc.last < 10 ? 2 : 1) +
      ' · ' +
      (lc.perf != null ? pct(lc.perf) + ' sur la période' : '') +
      ' · graphique depuis le ' +
      shortDate(ser[0][0]) +
      ' · source Yahoo Finance</span></p>';
  } else h += '<p class="muted">Aucun cours disponible pour ce titre.</p>';
  h += volBlock(x, cur, D0);
  // plan d'entrée sur les cours journaliers (dans le même pli que le graphique, comme sur les fiches Euro Signal)
  if (dser.length >= 120) {
    try {
      var adj = ES.normalizeSeries(
          dser.map(function (r) {
            return [r[0], null, null, null, r[1], null];
          })
        ),
        esJ = esIsinOfSym(sym, x.isin),
        pl = (esJ && planFor(esJ)) || ES.entryPlan(adj);
      h += pl ? planCard(esJ || sym, pl, adj) : '';
    } catch (e) {
      h += '<p class="muted small">Plan d\'entrée non calculable.</p>';
    }
  } else h += '<p class="muted small">Plan d\'entrée : pas assez de cours journaliers (6 mois au moins).</p>';
  h += '</details>';
  if (!es && dser.length) h += catBuyBox(sym, dser[dser.length - 1][1]);
  if (more)
    h +=
      '<details class="card fold comore" data-k="comore"><summary>➕ Plus de détails <span class="muted">· ' +
      (es ? 'dossier Euro Signal, ' : '') +
      'secteur, valeur, chiffres clés</span></summary>' +
      more +
      '</details>';
  var yurl = ES.safeUrl('https://finance.yahoo.com/quote/' + encodeURIComponent(sym));
  if (yurl)
    h += '<p class="small"><a href="' + esc(yurl) + '" target="_blank" rel="noopener">Voir sur Yahoo Finance ↗</a></p>';
  return h;
}
/** « Je l'ai acheté » pour une société du catalogue (sans ISIN) : même email que les fiches Euro Signal, identifiée par son symbole Yahoo. */
function catBuyBox(sym, last) {
  var email = S.email || '', // adresse jamais gardée sur l'appareil : champ vide à chaque visite
    tgt = lsGet('target', '50'),
    stp = lsGet('stop', '30');
  return (
    '<section class="card buybox"><details' +
    (lsGet('open.' + sym, '') ? ' open' : '') +
    '><summary><span class="bb-ic" aria-hidden="true">🔔</span><span><b>Je l\'ai acheté : me prévenir pour revendre</b><small>Rappel à 6 mois, seuil de protection : un email.</small></span></summary>' +
    xpi(
      "Vos achats ne sont jamais publiés : le bouton prépare un email à vous-même, qu'Euro Signal lit chaque soir. Renvoyez-en un pour changer l'objectif."
    ) +
    '<div class="fgrid">' +
    fld(
      'Votre adresse Gmail (jamais enregistrée, à saisir à chaque visite)',
      '<input id="pos-email" type="email" autocomplete="email" value="' + esc(email) + '" placeholder="vous@gmail.com">'
    ) +
    fld(
      "Prix d'achat",
      '<input id="pos-price" inputmode="decimal" value="' +
        (last ? String(+(+last).toFixed(4)).replace('.', ',') : '') +
        '">'
    ) +
    fld("Date d'achat", '<input id="pos-date" type="date" value="' + esc(S.today) + '" max="' + esc(S.today) + '">') +
    fld('Objectif de hausse (%)', '<input id="pos-target" inputmode="decimal" value="' + esc(tgt) + '">') +
    fld('Seuil de protection (%)', '<input id="pos-stop" inputmode="decimal" value="' + esc(stp) + '">') +
    '</div>' +
    '<div class="row mt"><button data-a="posBuy" data-i="' +
    esc(sym) +
    '">Préparer l\'email « Je l\'ai acheté »</button><button class="ghost" data-a="posSell" data-i="' +
    esc(sym) +
    '">Je l\'ai vendu : arrêter le suivi</button></div></details></section>'
  );
}
