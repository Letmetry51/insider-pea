/* Euro Signal — interface : classement tendance + comptes : tuiles, sélection, 🎯, 💎, analyse.
   Scripts classiques chargés dans l'ordre par euro-signal.html (fonctions partagées entre fichiers) ; dépend de ES (euro_signal/core.js). */
'use strict';
/* ----- Classement tendance + comptes (barème 3.0) ----- */
var RV = {
  top: ['🟢', 'En tête', 'good'],
  good: ['🟡', 'Solide', 'warn'],
  mid: ['⚪', 'Sans plus', 'neutral'],
  out: ['⛔', 'Écartée', 'bad'],
};
function rankData() {
  return S.snapshot && S.snapshot.rank && Array.isArray(S.snapshot.rank.rows) ? S.snapshot.rank : null;
}
function rankOf(isin, sym) {
  var R = rankData();
  if (!R) return null;
  if (!S.rankBy) {
    S.rankBy = {};
    R.rows.forEach(function (r) {
      if (r.isin) S.rankBy[r.isin] = r;
      if (r.sym) S.rankBy['@' + r.sym] = r;
    });
  }
  return (isin && S.rankBy[isin]) || (sym && S.rankBy['@' + sym]) || null;
}
function rankW() {
  return (S.cfg.rank && S.cfg.rank.w) || ES.DEFAULT_CONFIG.rank.w;
}
/** Les 4 familles de la note, lisibles telles quelles : tendance, comptes, calme du cours, dirigeants. */
function rankFam(r) {
  var w = rankW(),
    p = r.parts || {};
  return [
    {
      k: 'tr',
      icon: '📈',
      label: 'Tendance',
      v: (p.mom || 0) + (p.high || 0) + (p.trend || 0),
      max: w.mom + w.high + w.trend,
      tip:
        'force sur 12 mois ' +
        (p.mom || 0) +
        '/' +
        w.mom +
        ', proximité du plus haut ' +
        (p.high || 0) +
        '/' +
        w.high +
        ', moyennes 50/200 séances ' +
        (p.trend || 0) +
        '/' +
        w.trend,
    },
    {
      k: 'acc',
      icon: '📊',
      label: 'Comptes',
      v: p.accounts || 0,
      max: w.accounts,
      tip:
        r.acc === 'good'
          ? 'comptes solides'
          : r.acc === 'mixed'
            ? 'comptes mitigés'
            : r.acc === 'fin'
              ? 'banque ou assurance'
              : 'comptes pas encore lus',
    },
    {
      k: 'calm',
      icon: '🌊',
      label: 'Calme',
      v: p.calm || 0,
      max: w.calm,
      tip: 'calme du cours (volatilité sur 6 mois)',
    },
    {
      k: 'ins',
      icon: '👔',
      label: 'Dirigeants',
      v: p.insiders || 0,
      max: w.insiders,
      tip: p.insiders > 0 ? 'achats de dirigeants' : p.insiders < 0 ? 'les dirigeants vendent' : 'aucun achat récent',
      signed: true,
    },
  ].filter(function (f) {
    return f.max > 0;
  });
}
function famTone(f) {
  return f.signed
    ? f.v > 0
      ? 'good'
      : f.v < 0
        ? 'bad'
        : 'na'
    : f.v >= 0.75 * f.max
      ? 'good'
      : f.v >= 0.4 * f.max
        ? 'mid'
        : 'bad';
}
/** Jauges nommées (fiche et guide) : une barre par famille, avec son score. */
function rankGauges(r) {
  return (
    '<div class="rgauges">' +
    rankFam(r)
      .map(function (f) {
        var pctW = f.signed
          ? Math.min(100, (Math.abs(f.v) / Math.max(1, f.signed && f.v < 0 ? 15 : f.max)) * 100)
          : (Math.max(0, f.v) / f.max) * 100;
        return (
          '<div class="rg t-' +
          famTone(f) +
          '" title="' +
          esc(f.tip) +
          '"><span class="rg-l">' +
          f.icon +
          ' ' +
          f.label +
          '</span><span class="rg-t"><i style="width:' +
          pctW.toFixed(0) +
          '%"></i></span><b class="rg-v">' +
          (f.signed ? (f.v > 0 ? '+' : '') + f.v : f.v) +
          '<small>/' +
          (f.signed ? (f.v < 0 ? '−15' : f.max) : f.max) +
          '</small></b></div>'
        );
      })
      .join('') +
    '</div>'
  );
}
function rankChip(r) {
  var v = RV[r.v] || RV.mid;
  return '<span class="chip ' + v[2] + '">' + v[0] + ' ' + v[1] + '</span>';
}
function rankOpenAttr(r) {
  return r.isin && S.inst[r.isin]
    ? 'data-a="open" data-i="' + esc(r.isin) + '"'
    : r.sym
      ? 'data-a="secCo" data-v="' + esc(r.sym) + '"'
      : '';
}
function cap1r(t) {
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}
/** Carte de la note sur une fiche (Euro Signal ou catalogue). */
/* 🔬 Analyse express : synthèse automatique d'une société, sur le modèle d'une note d'analyste réduite à l'essentiel
   (3 points, régime, chiffres clés, technique, consensus, scénarios, score de conviction, incertitude, avis). Calculée à
   l'ouverture avec les données du soir : rien d'inventé, chaque ligne vient d'un chiffre affiché ailleurs dans l'outil. */
function anRsi(c, n) {
  if (c.length < n + 1) return null;
  var g = 0,
    l = 0;
  for (var k = c.length - n; k < c.length; k++) {
    var d = c[k] - c[k - 1];
    if (d > 0) g += d;
    else l -= d;
  }
  return l === 0 ? 100 : Math.round(100 - 100 / (1 + g / l));
}
function anEma(c, n) {
  var k = 2 / (n + 1),
    e = c[0],
    out = [e];
  for (var j = 1; j < c.length; j++) {
    e = c[j] * k + e * (1 - k);
    out.push(e);
  }
  return out;
}
function anMacd(c) {
  if (c.length < 60) return null;
  var a = anEma(c, 12),
    b = anEma(c, 26),
    m = a.map(function (v, j) {
      return v - b[j];
    }),
    s = anEma(m, 9);
  return { up: m[m.length - 1] > s[s.length - 1], pos: m[m.length - 1] > 0 };
}
/** Comptes annuels du catalogue (4 exercices) au format des fiches Euro Signal. Ligne : [clôture, CA, résultat
 *  d'exploitation, résultat net, EBITDA, trésorerie, dette, actions, fonds propres, marge brute, investissements, flux
 *  d'exploitation]. */
function coYears(co) {
  var fy = co && co.fin && Array.isArray(co.fin.y) ? co.fin.y : null;
  if (!fy || !fy.length) return null;
  return fy.map(function (y) {
    var nd = y[5] != null && y[6] != null ? y[6] - y[5] : null;
    return {
      year: String(y[0]).slice(0, 4),
      date: y[0],
      revenue: y[1],
      opMargin: y[1] > 0 && y[2] != null ? (y[2] / y[1]) * 100 : null,
      netIncome: y[3],
      fcf: y[11] != null && y[10] != null ? y[11] + y[10] : null, // flux d'exploitation + investissements (négatifs)
      netDebtEbitda: y[4] > 0 && nd != null ? nd / y[4] : null,
      netCash: nd != null && nd < 0,
      roe: y[3] != null && y[8] > 0 ? (y[3] / y[8]) * 100 : null,
    };
  });
}
function anCtx(isin, sym) {
  var r = rankOf(isin, sym),
    x = isin ? S.inst[isin] : null,
    co = sym && S.secCo && S.secCo.items ? S.secCo.items[sym] : null;
  var o = {
    r: r || {},
    isin: isin || null,
    sym: sym || null,
    name: (x && x.name) || (co && co.name) || (r && r.name) || isin || sym,
    closes: [],
  };
  if (x) {
    var p = S.prices[isin];
    // cours ajustés des regroupements et divisions d'actions, comme le graphique de la fiche (sinon MACD, volatilité et plus bas
    // faux après une opération : Worldline regroupé par 40 le 15/06/2026)
    if (p && p.rows)
      o.closes = ES.adjustedSeries(ES.normalizeSeries(p.rows), (S.ev[isin] && S.ev[isin].splits) || [])
        .map(function (q) {
          return q[4];
        })
        .filter(function (v) {
          return v > 0;
        })
        .slice(-260);
    // cours détaillés pas encore chargés (fiche du catalogue) : clôtures du catalogue, pour des indicateurs identiques
    // d'une fiche à l'autre (MACD, moyennes)
    if (!o.closes.length && co && co.d)
      o.closes = co.d
        .filter(function (v) {
          return v > 0;
        })
        .slice(-260);
    var st = x.stats || {},
      f = x.fund || {},
      fc = x.forecast || {},
      ac = x.accounts || {};
    o.cur = st.currency || x.currency;
    o.last = st.lastClose;
    o.vol = st.volAnnPct;
    o.rsi = st.rsi14;
    o.hi = st.ex52 && st.ex52.high;
    o.lo = st.ex52 && st.ex52.low;
    o.cap = f.marketCap;
    o.capCur = f.currency;
    o.cashNet = f.totalCash != null && f.totalDebt != null ? f.totalCash - f.totalDebt : null;
    o.margin = f.profitMargins;
    o.roe = f.returnOnEquity;
    o.pe = f.forwardPE > 0 ? f.forwardPE : f.trailingPE > 0 ? f.trailingPE : null;
    o.marginLbl = 'Marge nette';
    o.roeLbl = 'Rentabilité (ROE)';
    o.insider = f.insidersPct != null ? f.insidersPct : null;
    o.evE = f.evToEbitda > 0 ? f.evToEbitda : null;
    o.pb = f.priceToBook;
    if (fc.target && fc.target.mean > 0) o.tgt = fc.target;
    var tr = fc.trend && fc.trend['+1y'];
    if (tr && tr.cur != null && tr.d30 != null && tr.d30 !== 0) {
      var rv30 = (tr.cur / tr.d30 - 1) * 100 * (tr.d30 < 0 ? -1 : 1);
      o.rev = Math.abs(rv30) < 1 ? 0 : rv30; // moins de 1 % : bruit, prévisions stables (même seuil que les prévisionnels)
      o.revTxt = pct(rv30) + ' sur 30 jours';
    }
    if (x.value && !x.value.na && x.value.mid > 0) o.val = x.value;
    if (x.peer && x.peer.discountPct != null) o.peer = x.peer;
    o.acc = ac.plain || (ac.verdict ? { tone: ac.verdict.key, label: ac.verdict.text } : null);
    o.f9 = ac.fscore && !ac.fscore.na ? ac.fscore.f9 : null;
    o.nextE = x.nextEarnings;
    o.plan = x.plan;
    o.years = ac.years && ac.years.length ? ac.years.slice(-4) : null;
    o.accCur = ac.currency;
    if (!o.years && co && coYears(co)) {
      // comptes détaillés pas encore chargés (ou absents) : comptes annuels du catalogue, même source Yahoo
      o.years = coYears(co);
      o.accCur = co.fin.c || null;
    }
    o.ev = S.ev[isin] || null;
    o.shares = x.sharesChange && !x.sharesChange.corporate ? x.sharesChange : null;
    o.pea =
      x.peaStatus === 'non_eligible'
        ? false
        : x.peaStatus === 'eligible' || x.peaStatus === 'probable'
          ? true
          : r && r.pea != null
            ? r.pea
            : null;
  } else if (co) {
    o.closes = (co.d || [])
      .filter(function (v) {
        return v > 0;
      })
      .slice(-260);
    o.cur = co.currency;
    o.last = o.closes.length ? o.closes[o.closes.length - 1] : null;
    o.pea = co.pea != null ? co.pea : null;
    o.cap = co.capEur;
    o.capCur = 'EUR';
    o.margin = co.opMargin;
    o.roe = co.roe;
    o.pe = co.fwdPE > 0 ? co.fwdPE : null;
    o.pb = co.pb;
    o.growth = co.revGrowth != null ? co.revGrowth * 100 : null;
    if (co.upside != null && o.last) o.tgt = { mean: o.last * (1 + co.upside), n: co.analysts || null };
    if (co.revUp30 != null && co.revDown30 != null && co.revUp30 + co.revDown30 > 0) {
      o.rev = co.revUp30 > co.revDown30 ? 1 : co.revUp30 < co.revDown30 ? -1 : 0;
      o.revTxt =
        co.revUp30 +
        ' hausse' +
        (co.revUp30 > 1 ? 's' : '') +
        ' et ' +
        co.revDown30 +
        ' baisse' +
        (co.revDown30 > 1 ? 's' : '') +
        ' sur 30 jours';
    }
    o.surprise = co.lastSurprise ? co.lastSurprise[1] : null;
    o.surpriseDate = co.lastSurprise ? co.lastSurprise[0] : null;
    o.reco = co.reco;
    o.marginLbl = 'Marge opé.';
    o.growthLbl = 'Croissance récente du CA';
    o.roeLbl = 'ROE (12 mois)';
    o.nextE = co.nextEarnings || null;
    o.inst = co.instPct != null ? co.instPct : null;
    o.insider = co.insiderPct != null ? co.insiderPct : null;
    // comptes annuels (4 exercices) : [clôture, CA, résultat d'exploitation, résultat net, EBITDA, trésorerie, dette, actions, fonds propres]
    var fy = co.fin && Array.isArray(co.fin.y) ? co.fin.y : null;
    if (fy && fy.length) {
      o.years = coYears(co);
      o.accCur = co.fin.c || null;
      var L = fy[fy.length - 1],
        Lp = fy.length >= 2 ? fy[fy.length - 2] : null;
      if (L[5] != null && L[6] != null) o.cashNet = L[5] - L[6];
      if (L[3] != null && L[8] > 0) {
        o.roe = L[3] / L[8]; // dernier exercice publié (le chiffre glissant de Yahoo varie beaucoup)
        o.roeYear = String(L[0]).slice(0, 4);
        o.roeLbl = 'ROE ' + o.roeYear;
      }
      if (L[1] > 0 && L[3] != null) {
        o.margin = L[3] / L[1];
        o.marginLbl = 'Marge nette';
      }
      if (Lp && Lp[1] > 0 && L[1] > 0) {
        o.growth = (L[1] / Lp[1] - 1) * 100;
        o.growthLbl = 'Croissance du CA ' + String(L[0]).slice(0, 4);
      }
      // nombre d'actions sur le dernier exercice, comme les fiches Euro Signal (sur un an) ; regroupement ou division écartés
      if (Lp && Lp[7] > 0 && L[7] > 0 && L[7] / Lp[7] > 0.5 && L[7] / Lp[7] < 2)
        o.shares = { pct: (L[7] / Lp[7] - 1) * 100, from: Lp[0] };
    }
    var pw = r && r.pw;
    if (pw && pw.p)
      o.plan = {
        primary: {
          level: pw.p.level,
          zoneLo: pw.p.zoneLo,
          zoneHi: pw.p.zoneHi,
          stop: pw.p.stop,
          trigger: pw.p.trigger,
        },
        label: pw.label,
      };
  }
  var c = o.closes;
  if (c.length >= 60) {
    if (o.rsi == null) o.rsi = anRsi(c, 14);
    o.macd = anMacd(c);
    if (!o.hi) {
      o.hi = Math.max.apply(null, c.slice(-252));
      o.lo = Math.min.apply(null, c.slice(-252));
    }
    if (o.vol == null) {
      var rr = [];
      for (var k = Math.max(1, c.length - 250); k < c.length; k++) rr.push(Math.log(c[k] / c[k - 1]));
      var m =
        rr.reduce(function (a, b) {
          return a + b;
        }, 0) / rr.length;
      o.vol =
        Math.sqrt(
          (rr.reduce(function (a, b) {
            return a + (b - m) * (b - m);
          }, 0) /
            rr.length) *
            252
        ) * 100;
    }
  }
  if (r && r.m10 == null && c.length >= 50) {
    var s50 =
      c.slice(-50).reduce(function (a, b) {
        return a + b;
      }, 0) / 50;
    o.m10 = Math.round((c[c.length - 1] / s50 - 1) * 1000) / 10;
  } else o.m10 = r ? r.m10 : null;
  if (o.acc == null && r && r.acc)
    o.acc = {
      tone: r.acc === 'good' ? 'good' : r.acc === 'bad' ? 'bad' : 'mixed',
      label: r.acc === 'good' ? 'comptes solides' : r.acc === 'bad' ? 'comptes en dégradation' : 'comptes mitigés',
    };
  if (o.f9 == null && r && r.f9 != null) o.f9 = r.f9;
  var pk = pickSet();
  o.inPick = !!(r && pk[r.key]);
  var R = rankData();
  o.inVal = !!(
    R &&
    r &&
    ES.pickValue(R.rows || [], { n: 10, peaOnly: peaLists() }).picks.some(function (v) {
      return v.key === r.key;
    })
  );
  var N = R && R.breadth && R.breadth.now;
  o.crash = R && R.crashOn != null ? !!R.crashOn : !!(N && N.m52 != null && N.m52 <= ES.MOM_CRASH_M52);
  return o;
}
function loadNews() {
  S.newsLoaded = true;
  getData('data/news.json')
    .then(function (r) {
      return r.ok ? r.json() : null;
    })
    .catch(function () {
      return null;
    })
    .then(function (j) {
      S.news = j || { items: {} };
      if (S.view === 'fiche' || S.view === 'secco') render();
    });
}
function loadComptes() {
  S.cptLoaded = true;
  getData('data/comptes_ia.json')
    .then(function (r) {
      return r.ok ? r.json() : null;
    })
    .catch(function () {
      return null;
    })
    .then(function (j) {
      S.cpt = j && j.items && typeof j.items === 'object' ? j : { items: {} };
      if (S.view === 'fiche' || S.view === 'secco') render();
    });
}
/** 📑 Lecture des comptes : dernière période publiée (exercice, trimestre ou semestre) lue par une IA (scrapers/comptes_ia.py,
 *  Claude Haiku) : résumé, points forts et faibles, effet possible sur le cours, avis, point d'alerte, et le conseil qui en découle
 *  sans IA (ES.comptesConseil). Affichage seulement : n'entre dans aucune règle (demande de François du 25/11/2026). */
function comptesOf(o) {
  if (!S.cptLoaded) loadComptes();
  return ES.comptesOf((S.cpt && S.cpt.items) || {}, {
    key: o.r && o.r.key,
    isin: o.isin || (o.r && o.r.isin),
    sym: o.r && o.r.sym,
  });
}
/** 🧪 Ligne de la mesure en direct des lectures de l'IA (scrapers/suivi_ia.py, rank.aiTrack) : écart moyen avec la moyenne des
 *  sociétés à 3 et 6 mois après la lecture, par avis (comptes) ou par effet (titres) ; « trop peu de cas » sous minN. */
function aiTrackLine(kind) {
  var R = rankData(),
    A = R && R.aiTrack,
    G = A && A[kind];
  if (!G) return '';
  var m = A.minN || 20,
    since = shortDate(A.since),
    cell = function (g, h) {
      var n = g ? g['n' + h] || 0 : 0;
      return n >= m && g['m' + h] != null
        ? (g['m' + h] >= 0 ? '+' : '−') + fmtN(Math.abs(g['m' + h]), 1) + ' pt (' + n + ')'
        : 'trop peu de cas (' + n + ')';
    },
    parts =
      kind === 'c'
        ? [
            ['avis favorable', G['avis:fav']],
            ['défavorable', G['avis:def']],
            ["« point d'alerte »", G['conseil:1']],
          ]
        : [
            ['titres ↑', G['effet:1']],
            ['↓', G['effet:-1']],
            ['→', G['effet:0']],
          ],
    any13 = parts.some(function (p) {
      return p[1] && p[1].n13 >= m;
    }),
    any26 = parts.some(function (p) {
      return p[1] && p[1].n26 >= m;
    });
  if (!any13)
    return (
      '<p class="small muted">🧪 Mesuré en direct depuis le ' +
      since +
      ' (écart avec la moyenne des sociétés après la lecture) : premiers chiffres à 3 mois vers le ' +
      shortDate(ES.addDays(A.since, 91)) +
      '.</p>'
    );
  var line = function (h, lbl) {
    return (
      lbl +
      ' : ' +
      parts
        .map(function (p) {
          return p[0] + ' ' + cell(p[1], h);
        })
        .join(', ')
    );
  };
  return (
    '<p class="small muted">🧪 Mesuré en direct depuis le ' +
    since +
    ', écart avec la moyenne des sociétés : ' +
    line('13', 'à 3 mois') +
    (any26 ? ' ; ' + line('26', 'à 6 mois') : '') +
    '.</p>'
  );
}
function comptesBlock(o, c) {
  if (!c) return ''; // pas de lecture (ou fichier pas encore chargé) : rien, le bloc apparaît au chargement
  var I = c.i === 'up' ? ['up', '↑'] : c.i === 'down' ? ['down', '↓'] : ['flat', '→'],
    A = c.a === 'fav' ? 'cptfav' : c.a === 'def' ? 'cptdef' : 'cptmit',
    warn = c.a === 'def' || !!c.al,
    li = function (cls, sign) {
      return function (t) {
        return '<li class="' + cls + '"><span>' + sign + '</span><div>' + esc(t) + '</div></li>';
      };
    };
  return (
    '<h4>📑 Lecture des comptes <span class="muted small">· ' +
    esc(ES.comptesPeriode(c)) +
    '</span></h4><div class="ancpt"><p><b class="' +
    I[0] +
    '">' +
    I[1] +
    ' ' +
    esc(cap1(ES.COMPTES_IMPACT[c.i] || ES.COMPTES_IMPACT.flat)) +
    '</b> · avis sur les comptes : <b class="' +
    A +
    '">' +
    esc(ES.COMPTES_AVIS[c.a]) +
    '</b></p><p>' +
    esc(c.res) +
    '</p>' +
    ((c.f && c.f.length) || (c.w && c.w.length)
      ? '<ul class="ancptl">' +
        (c.f || []).map(li('up', '+')).join('') +
        (c.w || []).map(li('down', '−')).join('') +
        '</ul>'
      : '') +
    (c.al ? '<p class="ancptal">⚠️ ' + esc(c.al) + '</p>' : '') +
    '<p class="ancptc' +
    (warn ? ' warn' : '') +
    '"><b>Conseil :</b> ' +
    esc(ES.comptesConseil(c)) +
    '</p><p class="small muted">Lu le ' +
    esc(shortDate(c.at)) +
    ' · ' +
    esc(ES.COMPTES_NOTE) +
    '</p>' +
    aiTrackLine('c') +
    '</div>'
  );
}
/** Bloc 📰 Qualitatif : titres des 30 derniers jours citant la société ; chaque titre lu par une IA (scrapers/news_ia.py) : effet
 *  possible sur le cours (↑ / ↓ / →) ou sans rapport (homonyme), à défaut classé ⚠️ / ✅ par mots-clés ; lien vers toute l'actualité. */
function newsOf(o) {
  if (!S.newsLoaded) loadNews();
  var it = (S.news && S.news.items) || {},
    k = o.r && o.r.key;
  return (k && it[k]) || (o.r && o.r.sym && it[o.r.sym]) || [];
}
function newsBlock(o, list) {
  var q = encodeURIComponent(
    '"' +
      String(o.name)
        .replace(/\b(S\.?A\.?|SE|AG|ASA|N\.?V\.?|plc|S\.p\.A\.|AB|\(publ\)|Oyj)\b\.?/gi, '')
        .replace(/[,]/g, '')
        .trim() +
      '"'
  );
  var link =
    '<a href="https://news.google.com/search?q=' +
    q +
    '&hl=fr&gl=FR&ceid=FR:fr" target="_blank" rel="noopener">🔎 Toute l\'actualité</a>';
  if (!S.news) return '<h4>📰 Qualitatif</h4><p class="small muted">Chargement… · ' + link + '</p>';
  if (!list.length) return '<p class="small muted">📰 Pas d\'article relevé · ' + link + '</p>';
  var shown = list.slice(0, 5),
    read = shown.some(function (n) {
      return n.v != null;
    });
  return (
    '<h4>📰 Qualitatif <span class="muted small">· 30 jours</span></h4><ul class="annews">' +
    shown
      .map(function (n) {
        var r = newsRead(n);
        return (
          '<li class="' +
          r.cls +
          '"><span class="' +
          r.cls +
          '" title="' +
          esc(r.lab) +
          '">' +
          r.ico +
          '</span><div><a href="' +
          esc(ES.safeUrl ? ES.safeUrl(n.u) || '#' : n.u) +
          '" target="_blank" rel="noopener">' +
          esc(n.t) +
          '</a><small>' +
          (n.v != null
            ? '<b class="' + r.cls + '">' + esc(r.lab) + '</b>' + (n.r ? ' : ' + esc(n.r) : '') + ' · '
            : '') +
          esc([shortDate(n.d), n.s].filter(Boolean).join(' · ')) +
          '</small></div></li>'
        );
      })
      .join('') +
    '</ul><p class="small">' +
    link +
    ' <span class="muted">· ' +
    (read
      ? "↑ hausse possible, ↓ baisse possible, → neutre, · sans rapport avec la société : lecture du titre par une IA (Claude), pas de l'article ; à vérifier avant de décider."
      : '⚠️ / ✅ : repérés par mots-clés dans le titre, à lire avant de décider.') +
    '</span></p>' +
    (read ? aiTrackLine('t') : '')
  );
}
/** Lecture d'un titre : effet possible sur le cours lu par l'IA (n.v : version de la lecture ; n.p : 0 si sans rapport ; n.i : up /
 *  down / flat), sinon classement par mots-clés (n.k). → { cls, ico, lab } */
function newsRead(n) {
  if (n.v == null)
    return n.k === 'neg'
      ? { cls: 'neg', ico: '⚠️', lab: 'mot-clé négatif' }
      : n.k === 'pos'
        ? { cls: 'pos', ico: '✅', lab: 'mot-clé positif' }
        : { cls: 'n', ico: '•', lab: '' };
  if (!n.p) return { cls: 'off', ico: '·', lab: 'Sans rapport' };
  return n.i === 'up'
    ? { cls: 'up', ico: '↑', lab: 'Hausse possible' }
    : n.i === 'down'
      ? { cls: 'down', ico: '↓', lab: 'Baisse possible' }
      : { cls: 'flat', ico: '→', lab: 'Neutre' };
}
/** Parties chiffrées de l'analyse : comptes publiés (4 exercices), gestion du capital (dividendes, rachats, nombre
 *  d'actions) et résultats publiés (fiches Euro Signal). */
function anExtraParts(o) {
  var h = '',
    parts = {},
    esI = o.isin && S.inst[o.isin] ? o.isin : null,
    evI = esI ? S.ev[esI] || { buybacks: [], results: [], splits: [] } : null,
    big = function (v) {
      return v == null ? '—' : Math.abs(v) >= 1e9 ? fmtN(v / 1e9, 1) + ' Md' : fmtN(v / 1e6, 0) + ' M';
    };
  // 1. comptes publiés, du plus récent au plus ancien (lisible sur téléphone) ; prévisions : pli 🎯 Analystes
  if (o.years && o.years.length) {
    var Y = o.years,
      R = Y.slice().reverse(),
      p1 = function (x) {
        return x == null || !isFinite(x) ? null : Math.abs(x) > 100 ? 'n.s.' : fmtN(x, 1) + ' %';
      },
      row = function (lbl, f, neg) {
        var cells = R.map(f);
        return cells.some(function (c) {
          return c != null;
        })
          ? '<tr><th>' +
              lbl +
              '</th>' +
              cells
                .map(function (c, k) {
                  return '<td class="' + (neg && neg(R[k]) ? 'neg' : '') + '">' + (c == null ? '—' : c) + '</td>';
                })
                .join('') +
              '</tr>'
          : '';
      };
    h +=
      '<div class="tablewrap"><table class="kv antraj"><tr><th>' +
      esc(o.accCur || '') +
      '</th>' +
      R.map(function (y) {
        return '<th>' + esc(y.year) + '</th>';
      }).join('') +
      '</tr>' +
      row("Chiffre d'affaires", function (y) {
        return y.revenue != null ? big(y.revenue) : null;
      }) +
      row('Marge opé.', function (y) {
        return p1(y.opMargin);
      }) +
      row(
        'Résultat net',
        function (y) {
          return y.netIncome != null ? big(y.netIncome) : null;
        },
        function (y) {
          return y.netIncome < 0;
        }
      ) +
      row(
        'Trésorerie dispo.',
        function (y) {
          return y.fcf != null ? big(y.fcf) : null;
        },
        function (y) {
          return y.fcf < 0;
        }
      ) +
      row('Dette nette / EBITDA', function (y) {
        return y.netDebtEbitda == null || !isFinite(y.netDebtEbitda)
          ? null
          : y.netDebtEbitda < 0 || y.netCash
            ? 'tréso. nette'
            : fmtN(y.netDebtEbitda, 1) + '×';
      }) +
      row('Rentabilité (ROE)', function (y) {
        return p1(y.roe);
      }) +
      '</table></div>';
    var f0 = Y[0],
      f1 = Y[Y.length - 1];
    if (f0.revenue > 0 && f1.revenue > 0 && Y.length >= 3)
      h +=
        '<p class="small muted">' +
        esc(
          "Chiffre d'affaires " +
            pct((Math.pow(f1.revenue / f0.revenue, 1 / (Y.length - 1)) - 1) * 100) +
            ' par an sur ' +
            (Y.length - 1) +
            ' ans' +
            (f0.opMargin != null && f1.opMargin != null
              ? ', marge opérationnelle ' +
                (f1.opMargin >= f0.opMargin ? 'en hausse' : 'en baisse') +
                ' (' +
                fmtN(f0.opMargin, 1) +
                ' → ' +
                fmtN(f1.opMargin, 1) +
                ' %)'
              : '') +
            ". Trésorerie dispo. : flux d'exploitation moins investissements."
        ) +
        '</p>';
  }
  parts.traj = h;
  // 2. gestion du capital : dividendes, rachats, nombre d'actions (la dette est dans « La société en bref »)
  h = '';
  var since = ES.addDays(S.today, -365),
    items = [];
  var divs = ((evI && evI.splits) || []).filter(function (d) {
      return d.dividend && d.amount > 0 && d.date >= since;
    }),
    dsum = divs.reduce(function (a, d) {
      return a + d.amount;
    }, 0),
    dy = dsum && o.last ? (dsum / o.last) * 100 : null;
  var bb = ((evI && evI.buybacks) || []).slice().sort(function (a, b) {
      return a.date < b.date ? 1 : -1;
    })[0],
    bbRecent = bb && bb.date >= since && bb.stage !== 'suspension';
  var nd = o.years && o.years.length ? o.years[o.years.length - 1].netDebtEbitda : null,
    ncash = o.years && o.years.length ? o.years[o.years.length - 1].netCash : null;
  var ld = ((evI && evI.splits) || [])
    .filter(function (d) {
      return d.dividend && d.amount > 0;
    })
    .sort(function (a, b) {
      return a.date < b.date ? 1 : -1;
    })[0];
  if (dy)
    items.push(
      '💶 Dividendes détachés sur 12 mois : ' +
        fmtN(dsum, 2) +
        ' (rendement ' +
        fmtN(dy, 1) +
        ' %), dernier le ' +
        shortDate(ld.date)
    );
  else if (ld) items.push('💶 Aucun dividende détaché depuis le ' + shortDate(ld.date));
  // fiches du catalogue : nombre d'actions d'après les comptes (fiches Euro Signal : détail des rachats ci-dessous)
  if (!esI && o.shares && o.shares.pct != null)
    items.push(
      (o.shares.pct <= -1
        ? "📉 Nombre d'actions en baisse "
        : o.shares.pct >= 2
          ? "📈 Dilution : nombre d'actions en hausse "
          : "➖ Nombre d'actions stable ") +
        '(' +
        pct(o.shares.pct) +
        ' depuis le ' +
        shortDate(o.shares.from) +
        ')'
    );
  var bbH = esI ? buybackBlock(esI, evI, true) : '';
  if (items.length || bbH) {
    var good = (dy >= 2 || bbRecent || (o.shares && o.shares.pct <= -1.5)) && (ncash || (nd != null && nd < 2)),
      bad = (o.shares && o.shares.pct >= 3) || (nd != null && nd > 3.5);
    var lvl = bad ? ['🔴', 'faible'] : good ? ['🟢', 'exemplaire'] : ['🟡', 'standard'];
    parts.capT = lvl[0] + ' ' + lvl[1];
    h +=
      (items.length
        ? '<ul class="plain small anlist">' +
          items
            .map(function (t) {
              return '<li>' + esc(t) + '</li>';
            })
            .join('') +
          '</ul>'
        : '') + bbH;
  }
  parts.cap = h;
  // 3. résultats publiés (fiches Euro Signal) : BPA et chiffre d'affaires face au consensus. Prochains résultats : puce 📅
  // de « En bref » ; bond sur gros volume et surprise des derniers résultats : « Ce qui porte / menace » et le score.
  h = esI && evI.results && evI.results.length ? resultsBlock(esI, evI, 4, true) : '';
  var rS = h
      ? evI.results
          .map(function (r) {
            return ES.surprise(r.epsActual, r.epsConsensus);
          })
          .filter(function (e) {
            return e != null;
          })
      : [],
    rB = rS.filter(function (e) {
      return e > 0;
    }).length;
  parts.agendaT =
    rS.length >= 3
      ? 'BPA au-dessus du consensus ' + rB + ' fois sur ' + rS.length
      : h
        ? evI.results.length + ' publication' + (evI.results.length > 1 ? 's' : '')
        : '';
  parts.agenda = h;
  return parts;
}
function bumpOf(r) {
  var b = r ? (r.bp != null ? r.bp : r.bump) : null;
  return b == null ? null : b;
}
function bumpTxt(b) {
  return b ? 'il y a ' + b + ' sem.' : 'cette semaine';
}
/**
 * 📣 pour l'affichage : bond sur 3 fois le volume (bp, celui qui ordonne le 🎯), sinon bond sur 2 fois le volume qui fait un nouveau
 * plus haut de l'année (bh, affichage seulement). { w : semaines depuis le bond, hi : vrai pour le second }, ou null.
 */
function bondOf(r) {
  var b = bumpOf(r),
    h = r ? (r.bh != null ? r.bh : r.bumpHi) : null;
  if (b != null && (h == null || b <= h)) return { w: b, hi: false };
  return h != null ? { w: h, hi: true } : null;
}
/** 📣 bond du jour (ES.dayBond) : repéré le soir même, email « 📣 Bond du jour » (étude du 04/11/2026). */
var DAYB_TITLE =
  'Séance à +8 % ou plus sur au moins 5 fois le volume moyen des 50 séances précédentes, cours en tendance : +6,6 points à 6 mois face à la moyenne sur 2000-2026, sociétés disparues comprises';
/** distance au plus bas d'un an d'un 📣 bond du jour (r.bjl, %) : plus le cours en est loin, mieux c'est (étude du 05/11/2026,
 *  revérifiée sans biais du survivant le 22/11/2026 : research/survivant_bond.py) */
function daybLo(r) {
  return r.bjl == null
    ? ''
    : 'à +' + r.bjl + " % de son plus bas d'un an (au-delà de +60 % : +5 points à 6 mois ; en dessous : +1)";
}
/** 🚩 drapeau cassé par un 📣 (ES.flagBond, affichage seulement) : la figure classique qui a tenu (étude du 03/11/2026). */
var FLAG_TITLE =
  "Le bond 📣 a cassé un drapeau : hausse d'au moins 30 % en 8 semaines, puis 2 à 6 semaines de repos sans repli de plus de 15 %, et clôture de la semaine du bond au-dessus du haut";
var FLAG_TXT =
  '+18 points à 6 mois face à la société moyenne sur 1997-2026, positif dans chaque période, 3 sur 10 ont gagné 50 % ou plus (même hausse sans le repos : +8,8)';
function bondTitle(o) {
  return o.hi
    ? "Semaine à +8 % ou plus avec 2 fois le volume habituel, nouveau plus haut de l'année"
    : 'Semaine à +8 % ou plus avec 3 fois le volume habituel';
}
/** Supports et résistances de l'analyse : les mêmes que le graphique (calcul du soir, sinon recalculés, toujours complétés). */
function anLevels(o) {
  var x = o.isin && S.inst[o.isin],
    p = o.isin && S.prices[o.isin],
    co = !(p && p.rows && p.rows.length) && o.sym && S.secCo && S.secCo.items ? S.secCo.items[o.sym] : null,
    D = (S.secCo && S.secCo.dDates) || [],
    rows =
      p && p.rows && p.rows.length
        ? ES.adjustedSeries(ES.normalizeSeries(p.rows), (S.ev[o.isin] && S.ev[o.isin].splits) || []).slice(-260)
        : co && co.d
          ? co.d
              .map(function (v, k) {
                return [D[k], null, null, null, v];
              })
              .filter(function (q) {
                return q[0] && q[4] > 0;
              })
              .slice(-260)
          : [];
  if (!rows || rows.length < 10) return null;
  return ES.completeLevels((x && x.levels) || ES.supportResistance(rows), rows);
}
/** 🔬 Analyse d'une société. full : fiche Euro Signal (comptes détaillés, valeur, dirigeants, rachats et résultats dans
 *  les sous-plis) ; sinon fiche du catalogue (lien vers la fiche Euro Signal quand la société y est suivie). */
function analysisCard(isin, sym, full) {
  var o = anCtx(isin, sym),
    r = o.r,
    cl = function (v) {
      return Math.max(0, Math.min(10, v));
    };
  if (!o.last) return '';
  var up = o.tgt ? (o.tgt.mean / o.last - 1) * 100 : null,
    vm = o.val ? o.val.marginPct : null;
  var pros = [],
    cons = [],
    add = function (L, w, t) {
      L.push([w, t]);
    };
  // 1. score de conviction : cinq critères, pondérés ; chaque point gagné ou perdu garde sa raison (affichée sous la barre)
  var why = { T: [], F: [], K: [], C: [], Rk: [] },
    mv = function (k, v, lbl) {
      if (v) why[k].push([v, lbl]);
      return v || 0;
    };
  var T = 5;
  T += mv(
    'T',
    r.trend === 'up' ? 2 : r.trend === 'down' ? -2 : 0,
    r.trend === 'up' ? 'tendance haussière' : 'tendance baissière'
  );
  T += mv(
    'T',
    r.sc === 'strong' ? 1.5 : r.sc === 'mid' ? 0.75 : 0,
    r.sc === 'strong' ? 'pente forte' : 'pente moyenne'
  );
  if (o.m10 != null)
    T += mv('T', o.m10 >= 0 ? 1 : -1.5, o.m10 >= 0 ? 'au-dessus de la moyenne 10 sem.' : 'sous la moyenne 10 sem.');
  if (o.macd) T += mv('T', o.macd.up ? 0.5 : -0.5, o.macd.up ? 'MACD haussier' : 'MACD baissier');
  var F = 5;
  if (o.acc)
    F += mv(
      'F',
      o.acc.tone === 'good' ? 2.5 : o.acc.tone === 'bad' ? -3 : 0,
      o.acc.tone === 'good' ? 'comptes solides' : 'comptes en dégradation'
    );
  if (o.f9 != null) F += mv('F', o.f9 >= 7 ? 1 : o.f9 <= 3 ? -1.5 : 0, 'F-score ' + o.f9 + '/9');
  if (o.margin != null)
    F += mv(
      'F',
      o.margin > 0.1 ? 1 : o.margin < 0 ? -2 : 0,
      o.margin < 0 ? 'en perte' : (o.marginLbl || 'marge').toLowerCase() + ' > 10 %'
    );
  if (o.cashNet != null) F += mv('F', o.cashNet > 0 ? 0.5 : 0, 'trésorerie nette');
  if (o.roe != null) F += mv('F', o.roe > 0.15 ? 0.5 : o.roe < 0 ? -1 : 0, o.roe < 0 ? 'ROE négatif' : 'ROE > 15 %');
  var NW = newsOf(o),
    nNeg = NW.filter(function (n) {
      return n.k === 'neg';
    }),
    nPos = NW.filter(function (n) {
      return n.k === 'pos';
    });
  var K = 5;
  K += mv('K', nPos.length ? 1 : 0, 'actualité favorable');
  K += mv('K', nNeg.length ? -1.5 : 0, 'actualité défavorable');
  if (r.vx >= 1.5) K += mv('K', 1.5, '🔊 volumes en hausse');
  if (bumpOf(r) != null) K += mv('K', 1, '📣 bond sur gros volume');
  if (o.rev != null)
    K += mv('K', o.rev > 0 ? 1.5 : o.rev < 0 ? -1.5 : 0, o.rev > 0 ? 'prévisions relevées' : 'prévisions abaissées');
  if (o.surprise != null)
    K += mv(
      'K',
      o.surprise >= 0 ? 1 : -1,
      'derniers résultats ' + (o.surprise >= 0 ? 'au-dessus' : 'en dessous') + ' du consensus'
    );
  if (r.brk != null) K += mv('K', 1, 'cassure récente');
  var C = 5;
  if (up != null)
    C += mv(
      'C',
      up > 20 ? 2 : up > 10 ? 1 : up < 0 ? -2 : 0,
      up < 0 ? "cours au-dessus de l'objectif des analystes" : 'objectif des analystes ' + pct(up)
    );
  if (vm != null)
    C += mv('C', vm > 20 ? 1.5 : vm < -30 ? -1.5 : 0, vm > 20 ? 'sous sa valeur estimée' : 'cher face à sa valeur');
  if (o.peer)
    C += mv(
      'C',
      o.peer.discountPct > 20 ? 1 : o.peer.discountPct < -30 ? -1 : 0,
      o.peer.discountPct > 20 ? 'moins chère que ses pairs' : 'plus chère que ses pairs'
    );
  if (o.reco != null)
    C += mv('C', o.reco <= 2 ? 0.5 : o.reco >= 3.5 ? -1 : 0, o.reco <= 2 ? "avis d'achat" : 'avis de vente');
  var Rk = 8;
  if (o.vol != null)
    Rk += mv('Rk', o.vol > 60 ? -2 : o.vol > 40 ? -1 : 0, 'cours agité (' + Math.round(o.vol) + ' %/an)');
  if (r.sh != null)
    Rk += mv(
      'Rk',
      r.sh >= 2 ? -2 : r.sh >= 0.5 ? -1 : 0,
      'vendue à découvert (' + String(r.sh).replace('.', ',') + ' %)'
    );
  if (o.acc && o.acc.tone === 'bad') Rk += mv('Rk', -2, 'comptes en dégradation');
  if (o.crash) Rk += mv('Rk', -2, 'marché en krach');
  if (r.mom != null && r.mom > 200) Rk += mv('Rk', -1, 'déjà +200 % sur un an');
  if (r.ratio != null && r.ratio < 70) Rk += mv('Rk', -1, 'loin de son plus haut');
  var crit = [
    ['📈 Technique', cl(T), 0.25, why.T],
    ['📊 Comptes', cl(F), 0.25, why.F],
    ['⚡ Catalyseurs', cl(K), 0.15, why.K],
    ['🎯 Valorisation', cl(C), 0.15, why.C],
    ['🛡️ Risques faibles', cl(Rk), 0.2, why.Rk],
  ];
  var score = crit.reduce(function (a, k) {
    return a + k[1] * k[2];
  }, 0);
  var V =
    score >= 7
      ? ['🟢', 'Positif', 'good']
      : score >= 5.5
        ? ['🟡', 'Constructif avec réserves', 'warn']
        : score >= 4
          ? ['⚪', 'Neutre', 'neutral']
          : ['🔴', 'Prudence', 'bad'];
  // 2. pour et contre
  if (r.trend === 'up')
    add(
      pros,
      3,
      'tendance de fond haussière' +
        (r.slope6 != null && r.sc
          ? ', pente ' +
            (r.sc === 'strong' ? 'forte' : r.sc === 'mid' ? 'moyenne' : 'légère') +
            ' (' +
            (r.slope6 >= 0 ? '+' : '') +
            r.slope6 +
            ' % en 6 mois)'
          : '')
    );
  if (r.mom != null && r.mom > 0 && r.momPct != null && r.momPct >= 67)
    add(pros, 3, '+' + Math.round(r.mom) + ' % sur 12 mois, mieux que ' + r.momPct + ' % des sociétés');
  if (bumpOf(r) != null)
    add(pros, 2.2, '📣 bond sur gros volume ' + bumpTxt(bumpOf(r)) + " : souvent suivi d'une hausse prolongée");
  if (r.fd != null) add(pros, 2.6, '🚩 le bond ' + bumpTxt(r.fd) + ' a cassé un drapeau : ' + FLAG_TXT);
  if (r.bj != null)
    add(
      pros,
      2.4,
      '📣 bond du jour (' +
        (r.bj ? 'hier' : 'dernière séance') +
        ') : +8 % ou plus sur au moins 5 fois le volume habituel, +6,6 points à 6 mois en moyenne (sociétés disparues comprises)' +
        (r.bjl != null ? ' ; ' + daybLo(r) : '')
    );
  if (r.vx >= 1.5) add(pros, 2, 'volumes en hausse (×' + String(r.vx).replace('.', ',') + ' sur 10 semaines)');
  if (o.acc && o.acc.tone === 'good')
    add(pros, 2.5, o.acc.label.toLowerCase() + (o.f9 != null ? ' (F-score ' + o.f9 + '/9)' : ''));
  if (o.margin != null && o.margin > 0.1)
    add(pros, 1.5, (o.marginLbl || 'marge').toLowerCase() + ' de ' + Math.round(o.margin * 100) + ' %');
  if (o.cashNet != null && o.cashNet > 0) add(pros, 1, 'plus de trésorerie que de dettes');
  if (up != null && up > 10)
    add(pros, 2, 'objectif des analystes ' + pct(up) + (o.tgt.n ? ' (' + o.tgt.n + ' analystes)' : ''));
  if (vm != null && vm > 20) add(pros, 2, 'sous sa valeur estimée (marge de sécurité ' + Math.round(vm) + ' %)');
  if (o.peer && o.peer.discountPct > 20)
    add(pros, 1.5, 'moins chère que ses pairs (' + Math.round(o.peer.discountPct) + ' % de décote)');
  if (o.rev != null && o.rev > 0)
    add(pros, 1.5, 'prévisions des analystes relevées' + (o.revTxt ? ' (' + o.revTxt + ')' : ''));
  var surT =
    o.surprise != null
      ? ' du consensus (' + pct(o.surprise) + (o.surpriseDate ? ', le ' + shortDate(o.surpriseDate) : '') + ')'
      : '';
  if (o.surprise != null && o.surprise > 0) add(pros, 1, 'derniers résultats au-dessus' + surT);
  if (o.m10 != null && o.m10 < 0)
    add(cons, 3, 'sous sa moyenne 10 semaines (' + String(o.m10).replace('.', ',') + ' %) : élan cassé');
  if (up != null && up >= 0 && up < 10) add(cons, 0.5, 'peu de potentiel selon les analystes (' + pct(up) + ')');
  if (o.rsi != null && o.rsi >= 80) add(cons, 0.4, 'RSI ' + o.rsi + ' : très tendu à court terme');
  if (r.trend === 'down') add(cons, 3, 'tendance de fond baissière');
  if (r.sh != null && r.sh >= 0.5) add(cons, 3, String(r.sh).replace('.', ',') + ' % du capital vendu à découvert');
  if (r.vo != null && r.vo >= 60) add(cons, 2, 'cours très agité (' + r.vo + ' % par an)');
  if (o.acc && o.acc.tone === 'bad') add(cons, 3, o.acc.label.toLowerCase());
  if (o.margin != null && o.margin < 0) add(cons, 2.5, 'en perte (marge ' + Math.round(o.margin * 100) + ' %)');
  if (o.cashNet != null && o.cap && o.cashNet < -0.5 * o.cap)
    add(cons, 1.5, 'dette nette élevée (plus de la moitié de la capitalisation)');
  if (up != null && up < 0) add(cons, 2, "cours au-dessus de l'objectif des analystes (" + pct(up) + ')');
  if (vm != null && vm < -30) add(cons, 1.5, 'cher par rapport à sa valeur estimée');
  if (o.rev != null && o.rev < 0)
    add(cons, 1.5, 'prévisions des analystes abaissées' + (o.revTxt ? ' (' + o.revTxt + ')' : ''));
  if (o.surprise != null && o.surprise < 0) add(cons, 1, 'derniers résultats en dessous' + surT);
  if (r.ratio != null && r.ratio < 70) add(cons, 1.5, Math.round(100 - r.ratio) + " % sous son plus haut d'un an");
  if (r.mom != null && r.mom > 200)
    add(cons, 1, 'déjà +' + Math.round(r.mom) + ' % sur un an : chutes plus fréquentes');
  if (o.crash) add(cons, 2, 'marché en baisse de plus de 20 % sur un an (krach du momentum)');
  if (nNeg.length)
    add(
      cons,
      3.5,
      'actualité : « ' +
        nNeg[0].t.slice(0, 90) +
        (nNeg[0].t.length > 90 ? '…' : '') +
        ' » (' +
        shortDate(nNeg[0].d) +
        ')'
    );
  if (nPos.length)
    add(
      pros,
      1.6,
      'actualité : « ' +
        nPos[0].t.slice(0, 90) +
        (nPos[0].t.length > 90 ? '…' : '') +
        ' » (' +
        shortDate(nPos[0].d) +
        ')'
    );
  var top = function (L) {
    return L.sort(function (a, b) {
      return b[0] - a[0];
    })
      .slice(0, 3)
      .map(function (z) {
        return z[1];
      });
  };
  var P3 = top(pros),
    C3 = top(cons);
  var priced = [o.pe ? 'PER ' + fmtN(o.pe, 1) : null, o.evE ? 'VE/EBITDA ' + fmtN(o.evE, 1) : null].filter(Boolean);
  // 3. action selon les règles testées
  var E = o.inPick ? ES.pickEntry(r) : null;
  var act = o.inPick
    ? E && E.k === 'wait'
      ? '🎯 ⏸️ Dans le 🎯, en attente : sous sa moyenne 10 semaines'
      : '🎯 ✅ Dans le 🎯 : conditions des règles testées réunies'
    : o.inVal
      ? '💎 ✅ Dans le 💎 : conditions réunies (complément valeur)'
      : r.out && r.out.length
        ? '⛔ Hors des règles : ' + r.out[0]
        : '👀 Ni dans le 🎯 ni dans le 💎 : hors des sélections de nos règles';
  // 4. régime, technique, scénarios
  var dot = function (k) {
    return k > 0 ? '🟢' : k < 0 ? '🔴' : '🟡';
  };
  var reg = [
    [
      'Court terme',
      o.m10 != null
        ? dot(o.m10 >= 0 ? 1 : -1) +
          ' ' +
          (o.m10 >= 0 ? 'au-dessus de' : 'sous') +
          ' sa moyenne 10 sem. (' +
          (o.m10 >= 0 ? '+' : '') +
          String(o.m10).replace('.', ',') +
          ' %)' +
          (o.rsi != null ? ' · RSI ' + o.rsi : '')
        : '—',
    ],
    [
      'Moyen terme',
      r.trend
        ? dot(r.trend === 'up' ? 1 : r.trend === 'down' ? -1 : 0) +
          ' tendance ' +
          (r.trend === 'up' ? 'haussière' : r.trend === 'down' ? 'baissière' : 'hésitante') +
          (r.slope6 != null ? ' · pente ' + (r.slope6 >= 0 ? '+' : '') + r.slope6 + ' %/6 mois' : '')
        : '—',
    ],
    [
      'Long terme',
      r.momPct != null
        ? dot(r.momPct >= 67 ? 1 : r.momPct < 33 ? -1 : 0) +
          ' 12 mois ' +
          (r.mom >= 0 ? '+' : '') +
          Math.round(r.mom) +
          ' % (' +
          (r.momPct >= 50
            ? 'mieux que ' + r.momPct + ' % des sociétés'
            : 'moins bien que ' + (100 - r.momPct) + ' % des sociétés') +
          ')'
        : '—',
    ],
  ];
  var fibH = '';
  if (o.hi && o.lo && o.hi > o.lo) {
    var rg = o.hi - o.lo,
      retr = ((o.hi - o.last) / rg) * 100;
    fibH =
      'Fibonacci (1 an) : retracement ' +
      fmtN(retr, 0) +
      ' % · ' +
      [23.6, 38.2, 50, 61.8]
        .map(function (k) {
          return String(k).replace('.', ',') + ' % = ' + fmtN(o.hi - (rg * k) / 100, o.hi < 10 ? 2 : 1);
        })
        .join(' · ');
  }
  var pl = o.plan && o.plan.primary,
    lv = [];
  if (pl) {
    if (pl.zoneLo)
      lv.push('support ' + fmtN(pl.zoneLo, pl.zoneLo < 10 ? 2 : 1) + '–' + fmtN(pl.zoneHi, pl.zoneHi < 10 ? 2 : 1));
    if (pl.trigger) lv.push('résistance ' + fmtN(pl.trigger, pl.trigger < 10 ? 2 : 1));
  }
  if (o.plan && o.plan.alt && o.plan.alt.trigger)
    lv.push('résistance ' + fmtN(o.plan.alt.trigger, o.plan.alt.trigger < 10 ? 2 : 1));
  var sc,
    sg6 = o.vol ? (o.vol / 100) * Math.sqrt(0.5) : 0.2;
  if (o.tgt && o.tgt.low > 0 && o.tgt.high > 0 && (o.tgt.n || 0) >= 2)
    sc = [
      o.tgt.low,
      o.tgt.mean,
      o.tgt.high,
      'objectifs de cours de ' + (o.tgt.n ? o.tgt.n + ' analystes' : 'analystes') + ' (bas, moyen, haut)',
    ];
  else if (o.tgt && o.tgt.mean > 0)
    sc = [
      Math.min(o.tgt.mean, o.last) * Math.exp(-sg6),
      o.tgt.mean,
      Math.max(o.tgt.mean, o.last) * Math.exp(sg6 / 2),
      'objectif de cours moyen ' +
        (o.tgt.n ? 'de ' + o.tgt.n + ' analystes' : 'des analystes') +
        ', et amplitude habituelle du cours autour',
    ];
  else if (o.val && o.val.low > 0) sc = [o.val.low, o.val.mid, o.val.high, 'valeur estimée (comptes)'];
  else if (o.vol) {
    var sg = (o.vol / 100) * Math.sqrt(0.5);
    sc = [o.last * Math.exp(-sg), o.last, o.last * Math.exp(sg), 'amplitude habituelle du cours sur 6 mois'];
  }
  var scH = '';
  if (sc) {
    var w = 0.25 * sc[0] + 0.5 * sc[1] + 0.25 * sc[2],
      gp = sc[0] < o.last ? (sc[2] - o.last) / (o.last - sc[0]) : null,
      d = function (v) {
        return pct((v / o.last - 1) * 100);
      };
    scH =
      '<div class="anscen">' +
      [
        ['🐻 Baissier', sc[0], '1 chance sur 4'],
        ['⚖️ Central', sc[1], '1 chance sur 2'],
        ['🚀 Haussier', sc[2], '1 chance sur 4'],
      ]
        .map(function (z) {
          return (
            '<span><small>' +
            z[0] +
            '</small><b>' +
            fmtN(z[1], z[1] < 10 ? 2 : 1) +
            '</b><small>' +
            d(z[1]) +
            ' · ' +
            z[2] +
            '</small></span>'
          );
        })
        .join('') +
      '</div>' +
      '<p class="small muted">Source : ' +
      sc[3] +
      '. Valeur pondérée ' +
      fmtN(w, w < 10 ? 2 : 1) +
      ' (' +
      d(w) +
      ')' +
      (gp != null && gp > 0 ? ' · gain/perte ' + fmtN(gp, 1) : '') +
      '.</p>';
  }
  var unc =
    o.vol == null
      ? null
      : o.vol < 25
        ? 'faible'
        : o.vol < 40
          ? 'moyenne'
          : o.vol < 60
            ? 'élevée'
            : o.vol < 80
              ? 'très élevée'
              : 'extrême';
  var cu = sc ? (sc[1] / o.last - 1) * 100 : null,
    stars = cu == null ? null : cu >= 30 ? 5 : cu >= 15 ? 4 : cu >= 0 ? 3 : cu >= -15 ? 2 : 1;
  var cur = o.cur && o.cur !== 'EUR' ? ' ' + o.cur : ' €',
    f2 = function (v) {
      return fmtN(v, v < 10 ? 2 : 1);
    },
    bigM = function (v) {
      return v == null ? null : Math.abs(v) >= 1e9 ? fmtN(v / 1e9, 1) + ' Md' : fmtN(v / 1e6, 0) + ' M';
    },
    kpiOf = function (L) {
      L = L.filter(function (k) {
        return k[1];
      });
      return L.length
        ? '<div class="ankpi">' +
            L.map(function (k) {
              return '<span><small>' + esc(k[0]) + '</small><b>' + esc(k[1]) + '</b></span>';
            }).join('') +
            '</div>'
        : '';
    };
  var esX = o.isin && S.inst[o.isin] ? S.inst[o.isin] : null,
    coI = sym && S.secCo && S.secCo.items ? S.secCo.items[sym] : null,
    noY = !(o.years && o.years.length),
    accX = full && esX && esX.accounts ? esX.accounts : null;
  // 🏢 la société : taille, bilan, actionnariat. Chiffre d'affaires, marge et rentabilité : dans le tableau des comptes
  // (repris ici seulement sans tableau) ; croissance attendue : dans « Analystes et prévisions » ; F-score : dans
  // « Santé des comptes » quand ce pli existe.
  var coK = [
    [
      'Capitalisation',
      o.cap ? (o.capCur && o.capCur !== 'EUR' ? fmtN(o.cap / 1e9, 1) + ' Md ' + o.capCur : capTxt(o.cap)) : null,
    ],
    [
      o.cashNet != null && o.cashNet < 0 ? 'Dette nette' : 'Trésorerie nette',
      o.cashNet != null ? bigM(Math.abs(o.cashNet)) : null,
    ],
    [o.growthLbl || 'Croissance', noY && !esX && o.growth != null ? pct(o.growth) : null],
    [o.marginLbl || 'Marge', noY && o.margin != null ? fmtN(o.margin * 100, 0) + ' %' : null],
    [o.roeLbl || 'Rentabilité (ROE)', noY && o.roe != null ? fmtN(o.roe * 100, 0) + ' %' : null],
    ['F-score', !accX && o.f9 != null ? o.f9 + '/9' : null],
    ['Dirigeants et proches', o.insider != null ? fmtN(o.insider * 100, 0) + ' % du capital' : null],
    ['Institutionnels', o.inst != null ? fmtN(o.inst * 100, 0) + ' % du capital' : null],
  ];
  // 🧭 le marché : cours, liquidité, ventes à découvert (agitation et prochains résultats : dans « En bref »)
  var mkK = [
    ['Cours', f2(o.last) + cur],
    ['Échanges / jour', r.liq ? (r.liq >= 1e6 ? fmtN(r.liq / 1e6, 1) + ' M€' : fmtN(r.liq / 1e3, 0) + ' k€') : null],
    [
      'Vente à découvert',
      r.sh != null ? String(r.sh).replace('.', ',') + ' %' + (r.shn ? ' · ' + r.shn + ' fonds' : '') : null,
    ],
    [
      'Volumes',
      coI && coI.volume != null
        ? coI.volume > 0.05
          ? 'achats dominants'
          : coI.volume < -0.05
            ? 'ventes dominantes'
            : 'équilibrés'
        : null,
    ],
  ];
  // secteur : rang de son groupe d'industries dans l'onglet Secteurs (calcul du soir, sinon retrouvé ici)
  var stI = esX ? secTrendOf(o.isin) : null,
    gK = stI ? stI.key : coI && coI.group,
    gR = stI ? stI.rank : coI && coI.groupRank,
    gN = stI ? stI.of : ((S.sec && S.sec.groups) || []).length,
    gT = stI ? stI.trending : coI && coI.groupTrending,
    gE = stI ? stI.emerging : coI && coI.groupEmerging;
  if (gK)
    reg.push([
      'Secteur',
      dot(gT ? 1 : gR && gN && gR > (gN * 2) / 3 ? -1 : 0) +
        ' ' +
        secName(gK) +
        (gR && gN ? ' : ' + gR + 'e sur ' + gN + ' groupes' : '') +
        (gT ? ' · en tendance' : '') +
        (gE ? ' · émergent' : ''),
    ]);
  if (coI && coI.rs6 != null && reg[1][1] !== '—')
    reg[1][1] +=
      ' · face au STOXX 600 : ' +
      pc100(coI.rs6) +
      ' sur 6 mois' +
      (coI.rs3 != null ? ', ' + pc100(coI.rs3) + ' sur 3 mois' : '');
  // 🧭 En bref : le verdict, le critère le plus fort et le plus faible, puis les repères à surveiller
  var LVa = anLevels(o),
    srt = crit.slice().sort(function (a, b) {
      return b[1] - a[1];
    }),
    nr = LVa && LVa.resistances && LVa.resistances[0],
    ns = LVa && LVa.supports && LVa.supports[0],
    lvTxt = function (x) {
      return f2(x.price) + (x.distPct != null ? ' (' + pct(x.distPct) + ')' : '');
    },
    starTxt = stars ? '★★★★★'.slice(0, stars) + '☆☆☆☆☆'.slice(0, 5 - stars) : null;
  var chips = [
    nr ? '🔴 résistance ' + lvTxt(nr) : null,
    ns ? '🟢 support ' + lvTxt(ns) : null,
    o.nextE && o.nextE >= S.today ? '📅 résultats le ' + shortDate(o.nextE) : null,
    unc ? '🌫️ incertitude ' + unc + ' (' + Math.round(o.vol) + ' %/an)' : null,
    starTxt ? '💶 prix / valeur ' + starTxt : null,
  ].filter(Boolean);
  var h =
    '<details class="card fold anfold" data-k="analyse"><summary>🔬 Analyse · ' + V[0] + ' ' + V[1] + '</summary>';
  h +=
    '<div class="anbrief ' +
    V[2] +
    '"><p><b>' +
    V[0] +
    ' ' +
    V[1] +
    ' · ' +
    fmtN(score, 1) +
    '/10</b>' +
    (srt[0][1] - srt[srt.length - 1][1] >= 1
      ? ' <span class="muted">· fort : ' +
        srt[0][0] +
        ' ' +
        fmtN(srt[0][1], 1) +
        ' · faible : ' +
        srt[srt.length - 1][0] +
        ' ' +
        fmtN(srt[srt.length - 1][1], 1) +
        '</span>'
      : '') +
    '</p>' +
    (chips.length ? '<p class="small">' + esc(chips.join(' · ')) + '</p>' : '') +
    '</div>';
  h +=
    '<p class="anact ' +
    (o.inPick || o.inVal ? (E && E.k === 'wait' ? 'warn' : 'good') : 'neutral') +
    '">' +
    esc(act) +
    '</p>';
  h +=
    '<div class="an3"><div class="good"><b>✅ Ce qui porte</b>' +
    (P3.length
      ? '<ul>' +
        P3.map(function (t) {
          return '<li>' + esc(cap1(t)) + '</li>';
        }).join('') +
        '</ul>'
      : '<p class="muted small">rien de net</p>') +
    '</div>' +
    '<div class="bad"><b>⚠️ Ce qui menace</b>' +
    (C3.length
      ? '<ul>' +
        C3.map(function (t) {
          return '<li>' + esc(cap1(t)) + '</li>';
        }).join('') +
        '</ul>'
      : '<p class="muted small">rien de net</p>') +
    '</div>' +
    (priced.length
      ? '<div class="neutral"><b>💶 Ce que le cours intègre</b><p class="small">' +
        esc(priced.join(' · ')) +
        '</p></div>'
      : '') +
    '</div>';
  h += comptesBlock(o, comptesOf(o));
  h += newsBlock(o, NW);
  // 📊 Le détail : petits plis, pour ne lire que ce qui intéresse (inspiré d'une analyse complète, en plus court)
  o.news = NW;
  var ex = anExtraParts(o),
    sub = function (title, body, k) {
      // data-k : le pli reste ouvert d'une fiche à l'autre et après chaque mise à jour de l'écran
      return body
        ? '<details class="ansub" data-k="' + k + '"><summary>' + title + '</summary>' + body + '</details>'
        : '';
    };
  var regH =
    '<table class="kv antab">' +
    reg
      .map(function (z) {
        return '<tr><th>' + z[0] + '</th><td>' + esc(z[1]) + '</td></tr>';
      })
      .join('') +
    '</table>';
  // supports et résistances : les mêmes niveaux que sur le graphique, en tableau (du plus haut au plus bas)
  var srH = '';
  if (LVa) {
    var lvRow = function (x, sup) {
      return (
        '<tr class="' +
        (sup ? 'sup' : 'res') +
        '"><th>' +
        (sup ? '🟢 Support' : '🔴 Résistance') +
        '</th><td>' +
        f2(x.price) +
        '</td><td>' +
        (x.distPct != null ? pct(x.distPct) : '') +
        '</td><td class="muted small">' +
        esc(lvTouch(x)) +
        '</td></tr>'
      );
    };
    srH =
      '<table class="kv ansr">' +
      (LVa.resistances || [])
        .slice(0, 2)
        .reverse()
        .map(function (x) {
          return lvRow(x, false);
        })
        .join('') +
      '<tr class="now"><th>▶ Cours</th><td><b>' +
      f2(o.last) +
      '</b></td><td></td><td></td></tr>' +
      (LVa.supports || [])
        .slice(0, 2)
        .map(function (x) {
          return lvRow(x, true);
        })
        .join('') +
      '</table>';
  }
  var wd = o.plan && o.plan.wedge && o.plan.wedge.type && o.plan.wedge.type !== 'none' ? o.plan.wedge : null;
  var techH =
    srH +
    '<p class="small">' +
    esc(
      [
        o.rsi != null ? 'RSI 14 : ' + o.rsi + (o.rsi >= 70 ? ' (tendu)' : o.rsi <= 30 ? ' (survendu)' : '') : null,
        o.macd ? 'MACD ' + (o.macd.up ? 'au-dessus de son signal (haussier)' : 'sous son signal (baissier)') : null,
        wd && wd.label ? 'figure : ' + wd.label : null,
      ]
        .filter(Boolean)
        .join(' · ')
    ) +
    '</p>' +
    (fibH ? '<p class="small muted">' + esc(fibH) + '</p>' : '');
  // analystes et scénarios, avec la place du cours entre le scénario baissier et le haussier
  var RECO = function (v) {
    return v == null
      ? null
      : v <= 1.5
        ? 'achat fort'
        : v <= 2.5
          ? 'achat'
          : v <= 3.5
            ? 'conserver'
            : v <= 4.5
              ? 'vente'
              : 'vente forte';
  };
  // prévisions chiffrées (sociétés suivies par Euro Signal) : croissance attendue, PEG, révisions, dispersion
  var fv = esX ? ES.forecastView(esX.forecast, esX.fund) : null,
    fvH = '',
    anaT = o.reco != null ? 'avis moyen « ' + RECO(o.reco) + ' »' : '';
  if (fv && !fv.na) {
    var two = function (a, b) {
        return [
          a != null ? pct(a) + (fv.fy0 ? ' en ' + fv.fy0 : '') : null,
          b != null ? pct(b) + (fv.fy1 ? ' en ' + fv.fy1 : '') : null,
        ]
          .filter(Boolean)
          .join(' puis ');
      },
      fl = [];
    if (fv.revG0 != null || fv.revG1 != null) fl.push("chiffre d'affaires " + two(fv.revG0, fv.revG1));
    if (fv.epsG0 != null || fv.epsG1 != null) fl.push('bénéfice par action ' + two(fv.epsG0, fv.epsG1));
    else if (fv.turnaround) fl.push('retour aux bénéfices attendu');
    if (fv.lossNext) fl.push('pertes encore attendues' + (fv.fy1 ? ' en ' + fv.fy1 : ''));
    if (fv.peg != null)
      fl.push(
        'PEG ' +
          fmtN(fv.peg, 1) +
          (fv.peg < 1 ? ' (croissance peu payée)' : fv.peg > 2 ? ' (croissance déjà chère)' : '')
      );
    if (fv.rev90 != null) fl.push('bénéfice attendu révisé de ' + pct(fv.rev90) + ' sur 90 jours');
    if (fv.disp1 != null && fv.disp1 >= 50) fl.push('estimations très dispersées (' + Math.round(fv.disp1) + ' %)');
    var FT = {
      good: ['🟢', 'Prévisions favorables'],
      mixed: ['🟡', 'Prévisions sans élan'],
      bad: ['🔴', 'Prévisions défavorables'],
      thin: ['⚪', 'Consensus trop maigre'],
    }[fv.tone] || ['⚪', 'Prévisions'];
    // verdict des prévisions : dans le titre du pli ; ici les chiffres
    if (fl.length) {
      anaT = FT[0] + ' ' + FT[1].toLowerCase();
      fvH =
        '<p class="small">' +
        esc(cap1(fl.join(' · '))) +
        (esX.forecast && esX.forecast.asOf
          ? ' <span class="muted">(consensus du ' + esc(shortDate(esX.forecast.asOf)) + ')</span>'
          : '') +
        '</p>';
    }
  }
  // objectifs des analystes : ce sont les scénarios ci-dessous (bas, moyen, haut), pas répétés en tête ; avis moyen ou
  // verdict des prévisions : dans le titre du pli
  var anaH = (o.tgt ? '' : '<p class="small muted">Pas de consensus d\'analystes publié.</p>') + fvH + scH;
  if (sc && sc[2] > sc[0]) {
    var posP = Math.max(0, Math.min(100, ((o.last - sc[0]) / (sc[2] - sc[0])) * 100));
    anaH +=
      '<div class="anbar" role="img" aria-label="Cours à ' +
      Math.round(posP) +
      ' % entre le scénario baissier et le haussier"><i style="left:' +
      posP.toFixed(0) +
      '%"></i></div><p class="small muted anbarl"><span>🐻 baissier</span><span>▲ cours</span><span>🚀 haussier</span></p>';
  }
  // score de conviction : chaque barre avec ses raisons (le plus important d'abord)
  var convH =
    '<div class="ancrit">' +
    crit
      .map(function (k) {
        var rs = (k[3] || [])
          .slice()
          .sort(function (a, b) {
            return Math.abs(b[0]) - Math.abs(a[0]);
          })
          .slice(0, 3)
          .map(function (z) {
            return (z[0] > 0 ? '＋ ' : '− ') + z[1];
          })
          .join(' · ');
        return (
          '<div><span>' +
          k[0] +
          ' <small class="muted">' +
          Math.round(k[2] * 100) +
          ' %</small></span><i style="width:' +
          k[1] * 10 +
          '%" class="' +
          (k[1] >= 6.5 ? 'g' : k[1] >= 4.5 ? 'w' : 'b') +
          '"></i><b>' +
          fmtN(k[1], 1) +
          '</b>' +
          (rs ? '<small class="anwhy">' + esc(rs) + '</small>' : '') +
          '</div>'
        );
      })
      .join('') +
    '</div>' +
    '<p class="small muted">Chaque note part de 5 (8 pour les risques) et bouge selon les raisons affichées ; la note finale est leur moyenne pondérée.</p>' +
    '<p class="small"><b>Prix / valeur</b> : ' +
    (starTxt || 'n.d.') +
    (cu != null
      ? ' <span class="muted">(scénario central ' +
        pct(cu) +
        ' ; ★★★★★ dès +30 %, ★★★ de 0 à +15 %, ★ sous −15 %)</span>'
      : '') +
    '</p>';
  // comptes détaillés, valeur et dirigeants : autrefois dans « ➕ Plus de détails », désormais ici, chacun une seule fois
  var TI = { good: '🟢', mixed: '🟡', bad: '🔴', na: '⚪' },
    mut = function (t) {
      return t ? ' <span class="muted">· ' + t + '</span>' : '';
    };
  var accB = accX ? accHealth(o.isin) : '',
    accT = '';
  if (accX) {
    var ftr = accX.fscoreTrend ? { up: ' ↗', down: ' ↘', flat: '' }[accX.fscoreTrend.key] || '' : '';
    accT =
      accX.plain && accX.plain.label
        ? (TI[accX.plain.tone] || '⚪') +
          ' ' +
          esc(accX.plain.label) +
          (accX.fscore && !accX.fscore.na ? ', F-score ' + accX.fscore.f9 + '/9' + ftr : '')
        : accX.verdict
          ? (TI[accX.verdict.key] || '⚪') + ' ' + esc(accX.verdict.text)
          : '';
  }
  var valB = '',
    valT = '';
  if (esX && esX.value) {
    var v0 = esX.value,
      vv0 = ES.valueView(v0);
    valB = valueSection(o.isin);
    valT = vv0
      ? (TI[vv0.tone] || '⚪') +
        ' ' +
        esc(
          v0.mid != null
            ? v0.marginPct >= 0
              ? 'marge de sécurité ' + v0.marginPct + ' %'
              : 'cours au-dessus de la valeur estimée'
            : v0.pb != null
              ? 'cours ' + fmtN(v0.pb, 1) + '× la valeur comptable'
              : 'non estimable'
        )
      : '';
  } else if (coI && coI.pb != null) {
    valB = unCard(secValueCard(o.roeYear ? Object.assign({}, coI, { roe: o.roe, roeYear: o.roeYear }) : coI, null));
    valT = 'cours ' + fmtN(coI.pb, 2) + '× la valeur comptable';
  }
  var dirB = '',
    dirT = '';
  if (full && esX) {
    if (!hasDetail(o.isin)) dirB = '<p class="muted small">Chargement des déclarations…</p>';
    else {
      var scE = (S.computed[o.isin] || computeOne(o.isin)).score,
        nTx = (S.tx[o.isin] || []).filter(function (t) {
          return ES.availDate(t) >= scE.windowFrom;
        }).length;
      dirB = unCard(txSection(o.isin, scE));
      dirT = nTx + ' déclaration' + (nTx > 1 ? 's' : '') + ' depuis le ' + shortDate(scE.windowFrom);
    }
  }
  // identité du titre (fiche Euro Signal ; l'en-tête de la fiche du catalogue la donne déjà)
  var regs = {};
  if (full && esX)
    (S.tx[o.isin] || []).forEach(function (t) {
      regs[t.registry] = 1;
    });
  var idL =
    full && esX
      ? [
          'ISIN ' + o.isin,
          esX.ticker ? 'symbole Yahoo ' + esX.ticker : null,
          esX.venue ? 'cotation ' + esX.venue + (esX.isReference === false ? ' (ligne secondaire)' : '') : null,
          esX.currency ? 'devise ' + esX.currency : null,
          Object.keys(regs).length ? 'registres consultés : ' + Object.keys(regs).join(', ') : null,
          esX.priceNote ? 'cours : ' + esX.priceNote : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : '';
  h +=
    '<details class="andet" data-k="an-det"><summary>📊 Le détail <span class="muted">· ' +
    (full && esX
      ? 'comptes, valeur, analystes, marché, résultats, dirigeants'
      : 'société, valeur, analystes, marché, score') +
    '</span></summary>' +
    sub('🏢 La société en bref', kpiOf(coK) + ex.traj, 'an-soc') +
    sub('📊 Santé des comptes' + mut(accT), accB, 'an-acc') +
    sub('💎 Valeur' + mut(valT), valB, 'an-val') +
    sub('🎯 Analystes et prévisions' + mut(esc(anaT)), anaH, 'an-ana') +
    sub('🧭 Régime de marché et secteur', regH + kpiOf(mkK), 'an-reg') +
    sub('📐 Supports, résistances et technique', techH, 'an-sr') +
    sub('🗓️ Résultats publiés' + mut(ex.agendaT), ex.agenda, 'an-agd') +
    sub('🏦 Gestion du capital' + mut(ex.capT), ex.cap, 'an-cap') +
    sub('👔 Dirigeants' + mut(dirT), dirB, 'an-dir') +
    sub('🧮 Score de conviction · ' + fmtN(score, 1) + '/10', convH, 'an-conv') +
    '<p class="small muted ansrc">Sources : Yahoo Finance (cours, comptes, analystes) · registres AMF, FI, FSMA, AFM (dirigeants) · AMF, Consob, CNMV, AFM, FSMA, Bundesanzeiger, FCA (ventes à découvert) · Google News (presse) · communiqués (rachats, résultats : BPA publié face au consensus figé à la publication) · données du ' +
    shortDate(S.today) +
    '.' +
    (idL ? '<br>' + esc(idL) + '.' : '') +
    '</p>';
  h += '</details>';
  return (
    h +
    (!full && esX
      ? '<p class="small">📒 Suivie par Euro Signal : <button class="link" data-a="open" data-i="' +
        esc(o.isin) +
        '" data-from="secco">fiche complète →</button> <span class="muted">(santé des comptes et déclarations des dirigeants)</span></p>'
      : '') +
    '<p class="foot">Automatique, données du soir. Seules les règles 🎯 et 💎 sont testées. Pas un conseil. ' +
    reportBtn(o.name || o.isin || sym, o.isin, sym) +
    '</p></details>'
  );
}
/** 🏭 Business model : ce que fait la société (description Yahoo Finance, en anglais) et son profil économique, calculé en
 *  français sur ses comptes annuels (marge brute, investissements, régularité, trésorerie, effectif). Fiches Euro Signal :
 *  données lues dans le fichier du catalogue, chargé seulement à l'ouverture du pli. */
function bizCard(sym, lazy) {
  if (!sym) return '';
  var ready = !lazy || coReady(sym),
    open = !!(S.openDet && S.openDet['f-biz']);
  if (lazy && !ready && open) loadSecCo(sym);
  var co = ready && S.secCo && S.secCo.items ? S.secCo.items[sym] : null,
    head =
      '<details class="card fold' +
      // « lazy » (redessin à l'ouverture) seulement pli fermé et données absentes : ouvert, le chargement est déjà lancé et
      // son arrivée redessine la page ; sinon chaque redessin rouvrirait le pli et en relancerait un autre, en boucle
      (lazy && !ready && !open ? ' lazy' : '') +
      '" data-k="f-biz"><summary>🏭 Business model <span class="muted small">· ce que fait la société, comment elle gagne de l\'argent</span></summary>';
  if (lazy && !ready) return head + '<p class="muted small">' + (open ? 'Chargement…' : '') + '</p></details>';
  if (!co || (!co.about && !(co.fin && co.fin.y && co.fin.y.length) && co.grossMargin == null)) return '';
  // comptes : [clôture, CA, résultat d'exploitation, résultat net, EBITDA, trésorerie, dette, actions, fonds propres,
  //            marge brute, investissements (négatifs chez Yahoo), flux d'exploitation]
  var Y = (co.fin && co.fin.y) || [],
    L = Y[Y.length - 1] || [],
    fin = /financial|bank|insurance|banque|assurance|capital markets|asset management|credit services/i.test(
      String(co.sector || '') + ' ' + String(co.industry || '')
    ),
    pc = function (v) {
      return fmtN(v, Math.abs(v) < 10 ? 1 : 0) + '\u00a0%';
    },
    mean = function (a) {
      return (
        a.reduce(function (x, y) {
          return x + y;
        }, 0) / a.length
      );
    },
    rows = []; // [libellé, verdict, chiffre, explication]
  if (!fin) {
    var gm = L[9] != null && L[1] > 0 ? (L[9] / L[1]) * 100 : co.grossMargin != null ? co.grossMargin * 100 : null;
    if (gm != null && gm > -50 && gm <= 100)
      rows.push([
        '💰 Pouvoir de prix',
        gm >= 50 ? 'élevé' : gm >= 25 ? 'moyen' : 'faible',
        'marge brute ' + pc(gm),
        gm >= 50
          ? 'marque, technologie ou position forte : ventes bien au-dessus du coût direct'
          : gm >= 25
            ? ''
            : 'métier de volume (distribution, négoce, matières premières, sous-traitance) : la marge se fait sur les quantités',
      ]);
    var om = Y.filter(function (y) {
      return y[1] > 0 && y[2] != null;
    }).map(function (y) {
      return (y[2] / y[1]) * 100;
    });
    if (om.length >= 2) {
      var omLo = Math.min.apply(null, om),
        omHi = Math.max.apply(null, om),
        stable = omHi - omLo < 4;
      // chiffres de chaque année : tableau des comptes du pli 🔬 Analyse (pas répétés ici)
      rows.push([
        "🏭 Marge d'exploitation",
        stable ? 'stable' : 'variable',
        '',
        stable ? 'résultats peu sensibles à la conjoncture' : 'les résultats dépendent de la conjoncture ou des prix',
      ]);
    }
    var cx = Y.filter(function (y) {
      return y[1] > 0 && y[10] != null;
    }).map(function (y) {
      return (Math.abs(y[10]) / y[1]) * 100;
    });
    if (cx.length) {
      var cxA = mean(cx);
      rows.push([
        '🔧 Investissements',
        cxA >= 10 ? 'lourds' : cxA >= 4 ? 'moyens' : 'légers',
        pc(cxA) + " du chiffre d'affaires par an",
        cxA >= 10
          ? 'usines, réseaux, gisements ou flotte à entretenir et renouveler'
          : cxA >= 4
            ? ''
            : "peu d'actifs à entretenir (services, logiciels, marques)",
      ]);
    }
  }
  var ch = [];
  for (var k = 1; k < Y.length; k++)
    if (Y[k - 1][1] > 0 && Y[k][1] > 0) ch.push([String(Y[k][0]).slice(0, 4), Y[k][1] / Y[k - 1][1] - 1]);
  if (ch.length >= 2) {
    var worst = ch.slice().sort(function (a, b) {
      return a[1] - b[1];
    })[0];
    rows.push([
      '🔁 Régularité',
      worst[1] <= -0.1 ? 'cyclique' : worst[1] >= 0 ? 'régulière' : 'assez régulière',
      worst[1] < 0 ? "pire année : chiffre d'affaires −" + fmtN(Math.abs(worst[1]) * 100, 0) + ' % en ' + worst[0] : '',
      worst[1] <= -0.1
        ? 'les ventes suivent le cycle économique ou les prix'
        : worst[1] >= 0
          ? 'en hausse chaque année'
          : '',
    ]);
  }
  if (!fin) {
    var sF = 0,
      sN = 0,
      nY = 0;
    Y.forEach(function (y) {
      if (y[11] != null && y[10] != null && y[3] != null) {
        sF += y[11] + y[10]; // flux d'exploitation + investissements = trésorerie disponible
        sN += y[3];
        nY++;
      }
    });
    if (nY >= 2 && sN > 0) {
      var cv = (sF / sN) * 100;
      rows.push([
        '💶 Trésorerie',
        cv >= 80 ? 'bonne' : cv >= 40 ? 'moyenne' : 'faible',
        'trésorerie disponible égale à ' + pc(cv) + ' du bénéfice net',
        cv >= 80 ? '' : 'une partie part en investissements, stocks ou créances',
      ]);
    }
  }
  if (co.staff) {
    var rev = L[1] > 0 ? L[1] : co.revenue,
      cur = (co.fin && co.fin.c) || (co.currency === 'GBp' || co.currency === 'GBX' ? 'GBP' : co.currency) || 'EUR',
      revE = rev > 0 ? (cur === 'EUR' ? rev : ES.toEur(rev, cur)) : null,
      rps = revE ? revE / co.staff : null;
    rows.push([
      '👥 Effectif',
      fmtInt(co.staff) + ' salariés',
      rps
        ? '≈ ' +
          (rps >= 1e6 ? fmtN(rps / 1e6, 1) + ' M€' : fmtN(rps / 1000, 0) + ' k€') +
          " de chiffre d'affaires par salarié"
        : '',
      '',
    ]);
  }
  var h = head;
  if (co.about) {
    var tr = 'https://translate.google.com/?sl=en&tl=fr&op=translate&text=' + encodeURIComponent(co.about),
      web = co.web && ES.safeUrl ? ES.safeUrl(co.web) : null;
    h +=
      '<p class="small"><b>Activité</b> <span class="muted">· description Yahoo Finance, en anglais</span> · <a href="' +
      esc(tr) +
      '" target="_blank" rel="noopener">🇫🇷 Traduire</a>' +
      (web ? ' · <a href="' + esc(web) + '" target="_blank" rel="noopener">site de la société ↗</a>' : '') +
      '</p><p class="bizabout" lang="en">' +
      esc(co.about) +
      '</p>';
  }
  if (rows.length)
    h +=
      '<p class="small"><b>Profil économique</b> <span class="muted">· calculé sur les comptes annuels' +
      (Y.length ? ' ' + String(Y[0][0]).slice(0, 4) + '-' + String(L[0]).slice(0, 4) : '') +
      '</span></p><ul class="plain small nomax bizp">' +
      rows
        .map(function (z) {
          // libellé : verdict — chiffre ; explication
          return (
            '<li><b>' +
            z[0] +
            ' : ' +
            esc(z[1]) +
            '</b>' +
            (z[2] ? ' — ' + esc(z[2]) : '') +
            (z[3] ? '<span class="muted"> ; ' + esc(z[3]) + '</span>' : '') +
            '</li>'
          );
        })
        .join('') +
      '</ul>';
  else if (fin)
    h += '<p class="small muted">Banque, assurance ou société financière : profil économique non applicable.</p>';
  h +=
    '<p class="small muted">Part de chaque activité dans les ventes et les bénéfices, et ce qui fait varier les marges : rapport annuel de la société (« information sectorielle »).</p>';
  return h + '</details>';
}
/** Contenu d'une carte « <section class="card…"><h3>titre</h3>…</section> », sans cadre ni titre (sous-pli de l'analyse). */
function unCard(html) {
  var m = html && html.match(/^<section class="card[^"]*"><h3>[\s\S]*?<\/h3>/);
  return m && html.slice(-10) === '</section>' ? html.slice(m[0].length, -10) : html || '';
}
/** Une carte « <section><h3>titre</h3>… » devient un pli fermé ; le titre court du pli porte l'essentiel. */
function asFold(html, key, summ) {
  if (!html) return '';
  var m = html.match(/^<section class="card([^"]*)"><h3>([\s\S]*?)<\/h3>/);
  if (!m || html.slice(-10) !== '</section>') return html;
  return (
    '<details class="card fold' +
    m[1] +
    '" data-k="' +
    key +
    '"><summary>' +
    (summ || m[2]) +
    '</summary>' +
    html.slice(m[0].length, -10) +
    '</details>'
  );
}
/** Pli « Classement » d'une fiche : note et verdict dans le titre. */
function rankFold(r) {
  var sm = r
    ? '📈 Classement <span class="muted small">· ' +
      (r.out && r.out.length
        ? '⛔ écartée'
        : r.note + '/100 · ' + ((RV[r.v] || RV.mid)[0] + ' ' + (RV[r.v] || RV.mid)[1])) +
      '</span>'
    : '📈 Classement <span class="muted small">· hors classement</span>';
  return asFold(rankCard(r), 'f-rank', sm);
}
function rankCard(r) {
  var R = rankData();
  if (!r)
    return R
      ? '<section class="card rcard"><h3>📈 Classement tendance + comptes</h3><p class="muted small">Société hors du classement : pas assez liquide ou absente du catalogue des sociétés cotées.</p></section>'
      : '';
  var w = rankW(),
    p = r.parts || {};
  var h = '<section class="card rcard"><h3>📈 Classement tendance + comptes</h3>';
  if (r.out && r.out.length) {
    h +=
      '<p class="rhead"><span class="rnote muted">' +
      r.note +
      '</span><span class="muted">/100</span> ' +
      rankChip(r) +
      '</p><p><b>Écartée du classement :</b></p><ul class="plain rwhy">' +
      r.out
        .map(function (t) {
          return '<li>⛔ ' + esc(cap1r(t)) + '</li>';
        })
        .join('') +
      '</ul>';
  } else {
    h +=
      '<p class="rhead"><span class="rnote">' +
      r.note +
      '</span><span class="muted">/100</span> ' +
      rankChip(r) +
      (r.pos
        ? ' <span class="muted small">' +
          r.pos +
          '<sup>' +
          (r.pos === 1 ? 'er' : 'e') +
          '</sup> sur ' +
          R.counts.ranked +
          '</span>'
        : '') +
      '</p>' +
      rankGauges(r) +
      ((r.warn || []).length
        ? '<ul class="plain rwhy">' +
          r.warn
            .map(function (t) {
              return '<li class="t-warn">⚠ ' + esc(cap1r(t)) + '</li>';
            })
            .join('') +
          '</ul>'
        : '');
  }
  h +=
    '<details class="xpi"><summary>ⓘ Détail des points</summary>' +
    (r.why && r.why.length && !(r.out && r.out.length)
      ? '<ul class="plain small">' +
        r.why
          .map(function (t) {
            return '<li>✓ ' + esc(cap1r(t)) + '</li>';
          })
          .join('') +
        '</ul>'
      : '') +
    '<ul class="plain small">' +
    '<li>📈 Tendance : force sur 12 mois ' +
    (p.mom || 0) +
    '/' +
    w.mom +
    ', proximité du plus haut ' +
    (p.high || 0) +
    '/' +
    w.high +
    ', moyennes 50 et 200 séances ' +
    (p.trend || 0) +
    '/' +
    w.trend +
    '</li>' +
    '<li>📊 Comptes ' +
    (p.accounts || 0) +
    '/' +
    w.accounts +
    (w.calm ? ' · 🌊 Calme du cours ' + (p.calm || 0) + '/' + w.calm : '') +
    ' · 👔 Dirigeants ' +
    ((p.insiders || 0) > 0 ? '+' : '') +
    (p.insiders || 0) +
    ' (de ' +
    ((S.cfg.rank || {}).insFloor || -15) +
    ' à +' +
    w.insiders +
    ')</li></ul>' +
    '<p class="small">Vert : bon score, orange : moyen, rouge : faible. <button class="linkbtn" data-a="rankWhy">Pourquoi cette méthode ?</button></p></details></section>';
  return h;
}
/**
 * 📋 La sélection de la semaine : 5 lignes de l'email du lundi (4 🎯 + 1 📣 démarrage sur bond depuis le 27/10/2026, 5 🎯 s'il n'y a pas
 * de 📣) + 2 💎, soit 70/30, avec l'état de chacune (✅ feu vert, ⏸️ en attente).
 */
function rankSelCard() {
  var R = rankData();
  if (!R) return '';
  var sel = R.selection || { items: [], week: '' },
    t = sel.track,
    V = ES.pickValue(R.rows || [], { n: 2, peaOnly: peaLists() }).picks;
  var li = function (r, tag, act, sub) {
    return (
      '<li class="rowlink" ' +
      rankOpenAttr(r) +
      ' data-from="rank" tabindex="0"><span class="seltag">' +
      tag +
      '</span><b>' +
      flag(r.country) +
      esc(r.name) +
      '</b>' +
      (r.isNew ? ' <span class="chip newc">Nouveau</span>' : '') +
      '<span class="selact">' +
      act +
      '</span><small>' +
      esc(sub) +
      '</small></li>'
    );
  };
  var nBd = sel.items.filter(function (r) {
    return r.bd;
  }).length;
  var h =
    '<details class="card fold selc" data-k="buy"><summary>📋 Sélection de la semaine <span class="muted small">· ' +
    (sel.items.length - nBd) +
    ' 🎯 + ' +
    (nBd ? nBd + ' 📣 + ' : '') +
    V.length +
    ' 💎</span></summary><p class="selrule small muted">PEA · lignes égales (≈ 70/30) · envoyée par email le lundi · ' +
    esc(sel.week) +
    '</p>' +
    // sélection de la semaine reportée (clôtures manquantes, comptes illisibles) : pas encore partie, relance au petit matin
    (sel.postponed && !(sel.sent && sel.sent.items && sel.sent.items.length)
      ? '<p class="note warn small">⏳ Sélection de la semaine pas encore envoyée : ' +
        esc(sel.postponed.why) +
        '. Nouvel essai au petit matin (relance automatique), sinon au calcul suivant. La liste ci-dessous est celle du soir.</p>'
      : '');
  var subs = pick3Card(sel.items) + valueCard(V);
  // liste réellement envoyée lundi : la sélection du soir peut changer d'ici vendredi (cours du soir, 2 sociétés par secteur)
  var sent = sel.sent && Array.isArray(sel.sent.items) ? sel.sent.items : null;
  if (sent && sent.length) {
    var now = {},
      was = {};
    sel.items.forEach(function (r) {
      now[r.key] = 1;
    });
    sent.forEach(function (x) {
      was[x.key] = 1;
    });
    var gone = sent.filter(function (x) {
        return !now[x.key];
      }),
      added = sel.items.filter(function (r) {
        return !was[r.key];
      });
    if (gone.length || added.length)
      h +=
        '<p class="note small">📧 Envoyée le ' +
        esc(shortDate(sel.sent.date)) +
        ' : ' +
        esc(
          sent
            .map(function (x) {
              return x.name;
            })
            .join(', ')
        ) +
        '. Ce soir, avec les cours du jour' +
        (added.length
          ? ' : entrée' +
            (added.length > 1 ? 's' : '') +
            ' ' +
            esc(
              added
                .map(function (r) {
                  return r.name;
                })
                .join(', ')
            )
          : '') +
        (gone.length
          ? (added.length ? ', ' : ' : ') +
            'sortie' +
            (gone.length > 1 ? 's' : '') +
            ' ' +
            esc(
              gone
                .map(function (x) {
                  return x.name;
                })
                .join(', ')
            )
          : '') +
        '.</p>';
  }
  if (!sel.items.length && !V.length)
    return (
      h + '<p class="muted">Rien ne passe les règles cette semaine : mieux vaut attendre.</p>' + subs + '</details>'
    );
  h +=
    '<ol class="sel sel2">' +
    sel.items
      .map(function (r) {
        var E = ES.pickEntry(r);
        return li(
          r,
          r.bd ? '📣' : '🎯',
          E ? E.icon + ' ' + (E.k === 'buy' ? 'Feu vert' : 'En attente') : '✅ Feu vert',
          [
            r.bd ? 'démarrage sur bond' : null,
            r.sector,
            'note ' + r.note,
            r.mom != null ? '12 m ' + (r.mom >= 0 ? '+' : '') + Math.round(r.mom) + ' %' : null,
            !r.bd && bumpOf(r) != null ? '📣 bond' : null,
            r.fd != null ? '🚩 drapeau' : null,
            E && E.k === 'wait' ? 'sous sa moyenne 10 sem.' : null,
          ]
            .filter(Boolean)
            .join(' · ')
        );
      })
      .join('') +
    V.map(function (r) {
      return li(
        r,
        '💎',
        '✅ Feu vert',
        [r.sector, 'F-score ' + r.f9 + '/9', 'cours / fonds propres ' + fmtN(r.pb, 2)].filter(Boolean).join(' · ')
      );
    }).join('') +
    '</ol>' +
    '<p class="foot">Puis : garder 6 mois, protection à −30 %. Les emails préviennent du reste.' +
    (t && t.n
      ? ' Sélections précédentes : ' +
        pct(t.avg) +
        ' en moyenne' +
        (t.bench != null ? ' (indice ' + pct(t.bench) + ')' : '') +
        ', détail dans Alertes.'
      : '') +
    '</p>';
  return h + subs + '</details>';
}
/** 📅 Agenda des résultats : publications des 6 prochaines semaines et des 14 derniers jours pour les sociétés qui comptent :
 *  vos suivis sur cet appareil (📌 positions, 🔔 plans surveillés), la sélection de la semaine, puis les 🎯 et 💎 proposés.
 *  Information seulement : aucune règle testée ne demande d'attendre une publication (ES.earningsAgenda). */
function agendaCard() {
  var R = rankData();
  if (!R) return '';
  var rows = R.rows || [],
    byKey = {};
  rows.forEach(function (r) {
    byKey[r.key] = r;
    if (r.sym && !byKey[r.sym]) byKey[r.sym] = r;
    if (r.isin && !byKey[r.isin]) byKey[r.isin] = r;
  });
  var list = [],
    push = function (id, tag) {
      var r = id ? byKey[id] || null : null,
        isin = r ? r.isin : ES.isValidIsin(id) ? id : null,
        x = isin ? S.inst[isin] : null;
      if (!r && !x) return;
      var it = {
        key: r ? r.key : isin,
        name: (x && x.name) || (r && r.name) || id,
        tag: tag,
        ne: (r && r.ne) || (x && x.nextEarnings) || (r && r.nee) || null,
        est: !(r && r.ne) && !(x && x.nextEarnings) && !!(r && r.nee), // date pas encore annoncée, estimée sur l'an dernier
        ls: r && r.ls ? r.ls : null,
        sr: r && r.sr ? r.sr : null,
        go: r ? rankOpenAttr(r) : 'data-a="open" data-i="' + esc(isin) + '"',
      };
      // société hors de la liste publiée : résultats suivis par Euro Signal
      var res = !it.ls && isin && S.ev[isin] ? (S.ev[isin].results || []).slice() : [];
      if (res.length) {
        var L = res
          .map(function (q) {
            return [q.pubDate, ES.surprise(q.epsActual, q.epsConsensus)];
          })
          .filter(function (q) {
            return q[0] && q[1] != null;
          })
          .sort(function (a, b) {
            return a[0] < b[0] ? -1 : 1;
          });
        if (L.length) {
          it.ls = L[L.length - 1];
          if (L.length >= 4)
            it.sr = [
              L.filter(function (q) {
                return q[1] > 0;
              }).length,
              L.length,
            ];
        }
      }
      list.push(it);
    };
  // 1. vos suivis, sur cet appareil : positions d'abord, puis plans surveillés
  ['open', 'watch'].forEach(function (kind) {
    try {
      for (var k = 0; k < window.localStorage.length; k++) {
        var m = /^es\.(open|watch)\.([A-Z0-9][A-Z0-9.&-]{1,24})$/.exec(window.localStorage.key(k) || '');
        if (m && m[1] === kind && window.localStorage.getItem(m[0])) push(m[2], kind === 'open' ? '📌' : '🔔');
      }
    } catch (e) {}
  });
  // 2. la sélection de la semaine, puis les 🎯 et 💎 proposés
  ((R.selection || {}).items || []).forEach(function (r) {
    push(r.key, '🎯');
  });
  ES.pickValue(rows, { n: 2, peaOnly: peaLists() }).picks.forEach(function (r) {
    push(r.key, '💎');
  });
  (R.pick10 || []).forEach(function (k) {
    push(k, '🎯');
  });
  (R.value10 || []).forEach(function (k) {
    push(k, '💎');
  });
  var A = ES.earningsAgenda(list, S.today),
    seen = {},
    nKnown = 0,
    nEst = 0;
  list.forEach(function (x) {
    if (seen[x.key]) return;
    seen[x.key] = 1;
    if (x.ne && !x.est) nKnown++;
    else if (x.ne) nEst++;
  });
  var nAll = Object.keys(seen).length;
  var DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'],
    day = function (d) {
      return DAYS[new Date(d + 'T12:00:00Z').getUTCDay()] + ' ' + d.slice(8, 10) + '/' + d.slice(5, 7);
    },
    line = function (x, when, extra) {
      return (
        '<li class="rowlink" ' +
        x.go +
        ' data-from="rank" tabindex="0"><div><b>' +
        when +
        '</b> · ' +
        x.tag +
        ' ' +
        esc(x.name) +
        (extra ? '<small>' + extra + '</small>' : '') +
        '</div></li>'
      );
    },
    habit = function (x) {
      return x.sr ? 'habitude : au-dessus du consensus ' + x.sr[0] + ' fois sur ' + x.sr[1] : '';
    };
  var h =
    '<details class="card fold agdfold" data-k="agenda"><summary>📅 Agenda des résultats <span class="muted small">· ' +
    (A.thisWeek
      ? A.thisWeek + ' cette semaine'
      : A.n
        ? A.n + " d'ici 6 semaines"
        : A.recent.length
          ? A.recent.length + ' publiés ces 14 jours'
          : "rien d'annoncé") +
    '</span></summary>';
  if (!A.n && !A.recent.length)
    h += '<p class="muted small">Aucune publication annoncée d\'ici 6 semaines pour ces sociétés.</p>';
  A.weeks.forEach(function (w) {
    h +=
      '<p class="agdw">' +
      (w.k === 0 ? 'Cette semaine' : w.k === 1 ? 'Semaine prochaine' : 'Semaine du ' + day(w.from)) +
      '</p><ul class="evs agd">' +
      w.items
        .map(function (x) {
          return line(
            x,
            (x.est ? '≈ ' : '') + day(x.ne),
            esc([x.est ? "date estimée d'après l'an dernier" : '', habit(x)].filter(Boolean).join(' · '))
          );
        })
        .join('') +
      '</ul>';
  });
  if (A.recent.length)
    h +=
      '<p class="agdw">Publiés ces 14 derniers jours</p><ul class="evs agd">' +
      A.recent
        .map(function (x) {
          var v = x.ls[1];
          return line(
            x,
            day(x.ls[0]),
            '<span class="' +
              (v >= 0 ? 'pos' : 'neg') +
              '">Bénéfice ' +
              (Math.abs(v) >= 100
                ? v >= 0
                  ? 'très au-dessus du consensus'
                  : 'très en dessous du consensus'
                : (v >= 0 ? 'au-dessus' : 'en dessous') + ' du consensus (' + pct(v).replace(' %', '\u00a0%') + ')') +
              '</span>'
          );
        })
        .join('') +
      '</ul>';
  h +=
    '<p class="foot">📌 position · 🔔 plan surveillé (sur cet appareil) · 🎯 / 💎 proposées. Date annoncée pour ' +
    nKnown +
    ' sur ' +
    nAll +
    ' (Yahoo Finance, à revérifier la veille)' +
    (nEst ? ', estimée pour ' + nEst + " (≈ : même période de l'an dernier)" : '') +
    ". Rien à changer avant une publication : dans le 🎯, acheter 1 à 2 semaines avant n'a pas été moins bon (2020-2026) ; le cours bouge seulement un peu plus (baisse de 15 % en 4 semaines : 5 % des cas, contre 4 %).</p>";
  return h + '</details>';
}
/** Classe de pente du canal haussier (régression sur 6 mois, rythme annuel), seulement en tendance de fond haussière. */
function rkSc(r) {
  return r.sc !== undefined
    ? r.sc
    : (ES.slopeClass(r.slope6 != null ? Math.pow(1 + r.slope6 / 100, 2) - 1 : null, r.trend) || {}).key || null;
}
/** Sortie de base récente (moins de 4 semaines) sur une société classée ou seulement écartée pour sa baisse sur 12 mois. */
function rkBrk(r) {
  return r.brk != null && (!r.out.length || (r.out.length === 1 && /tiers le plus faible/.test(r.out[0])));
}
/**
 * 📣 Démarrage sur bond : semaine à +8 % ou plus sur 3 fois le volume de l'année, ou sur 2 fois si elle fait un nouveau plus haut
 * de l'année, il y a 3 semaines au plus, cours en tendance de fond, société classée (sans raison d'écarter, donc hors tiers le plus
 * faible sur 12 mois), pas encore parmi les 10 🎯 (p10 : clés des 🎯). Signal précoce, hors note : sur 1997-2026, une entrée par
 * bond, +5,5 points à 6 mois et +11,2 à 12 mois face à la moyenne, positif dans chaque période, encore +4,8 en entrant 3 semaines
 * après ; longue base avant ou non, même résultat ; tiers le plus faible +3,0 seulement (études du 25 et du 27/10/2026,
 * research/backtest/_bond.py et _longue_base*.py).
 */
function rkBp(r, p10) {
  var o = bondOf(r);
  return o != null && o.w <= 3 && r.trend === 'up' && !(p10 && p10[r.key]) && !r.out.length;
}
/** Clés des 10 🎯 du soir (mêmes règles que la sélection affichée). */
function pickKeys(rows) {
  var k = {};
  ES.pickN(rows || [], { n: 10, peaOnly: peaLists() }).picks.forEach(function (r) {
    k[r.key] = 1;
  });
  return k;
}
/** Explication du démarrage sur bond, avec ses chiffres testés. */
function bpNote() {
  return "<p class=\"small brkx\">📣 Démarrage : semaine à +8 % ou plus sur 3 fois le volume habituel, ou sur 2 fois si elle fait un nouveau plus haut de l'année (souvent des résultats), cours en tendance, société classée, pas encore dans le 🎯. Sur 1997-2026 : +5,5 points à 6 mois et +11,2 à 12 mois face à la société moyenne, positif dans chaque période ; 1 sur 4 a gagné 50 % ou plus en un an, 1 sur 15 a chuté de 25 % ou plus en 6 mois ; 4 sur 10 ont rejoint le 🎯 dans les 6 mois. Pas d'urgence : 3 semaines après le bond, encore +4,8. Une longue base avant n'ajoute rien ; sans tendance, le même bond n'a rien rapporté. Signal précoce, hors note ; depuis le 27/10/2026, le meilleur prend une place sur cinq de la sélection du lundi (portefeuille simulé 1998-2026 : +1,3 point par an sur les sociétés encore cotées, rien une fois les sociétés disparues comptées, 2001-2026 : à confirmer par le suivi réel). 🚩 Quand le bond casse un drapeau (hausse d'au moins 30 % en 8 semaines, puis 2 à 6 semaines de repos sans repli de plus de 15 %) : +18 points à 6 mois et +30 à 12 mois, 3 sur 10 ont gagné 50 % ou plus ; encore +15 en entrant 4 semaines après. 📣 du jour : une seule séance à +8 % ou plus sur au moins 5 fois le volume habituel, en tendance, est repérée le soir même (email « 📣 Bond du jour ») : +9 points à 6 mois sur 2000-2026 ; l'acheter le lendemain plutôt que le lundi suivant rapporte 1 point de plus.</p>";
}
/** Explication du signal précoce, avec la combinaison qui a le mieux marché et l'état actuel du marché. */
function brkNote() {
  var R = rankData(),
    rg = R && R.breadth && R.breadth.now ? R.breadth.now.regime : null;
  var mk =
    rg === 'high'
      ? '<b class="brk-bad">😃 euphorique, défavorable</b>'
      : rg === 'low'
        ? '<b class="brk-good">😟 pessimiste, très favorable</b>'
        : rg === 'mid'
          ? '<b class="brk-good">😐 neutre, favorable</b>'
          : 'inconnu';
  return (
    '<p class="small brkx">🚀 seul apporte peu (1 sur 9 font +40 % en 6 mois, contre 1 sur 10). Avec ⬆⬆ et un marché non euphorique : 1 sur 4 à 5. Marché actuel : ' +
    mk +
    '.</p>'
  );
}
var SLOPE_TXT = { strong: ['⬆⬆', 'forte', 'good'], mid: ['⬆', 'moyenne', 'warn'], light: ['↗', 'légère', 'neutral'] };
/** Panique générale (ES.panicState) selon le même état que les emails (calcul du soir, avec hystérésis), sinon recalculée ici. */
function panicOf(R) {
  var P = ES.panicState(R && R.breadth, R && R.panicOn);
  if (R && R.panicOn != null) P.on = !!R.panicOn && P.lo != null;
  return P;
}
/** Psychologie du marché : part des sociétés en tendance haussière (ampleur), plus hauts et plus bas de l'année, volatilité, et ce qui a suivi dans le passé. */
function psyCard() {
  var R = rankData(),
    b = R && R.breadth;
  if (!b || !b.now) return '';
  var N = b.now,
    G = b.regimes || {},
    mood = S.snapshot && S.snapshot.market && S.snapshot.market.mood,
    PS = panicOf(R);
  var L = {
    low: ['😟', 'Marché pessimiste', 'peu de sociétés en tendance haussière'],
    mid: ['😐', 'Marché neutre', 'ni peur ni euphorie'],
    high: ['😃', 'Marché euphorique', 'beaucoup de sociétés en tendance haussière'],
  }[N.regime];
  var g6 = function (k) {
    var o = G[k] && G[k].h26;
    return o ? (o.mean >= 0 ? '+' : '') + fmtN(o.mean, 1) + ' %' : 'n.d.';
  };
  // petite courbe de l'ampleur avec les deux seuils
  var H = b.hist || [],
    svg = '';
  if (H.length > 10) {
    var vals = H.map(function (r) {
        return r[1];
      }).concat(b.cuts),
      y0 = Math.max(0, Math.min.apply(null, vals) - 3),
      y1 = Math.min(100, Math.max.apply(null, vals) + 3);
    var w = 320,
      hgt = 56,
      x = function (k) {
        return ((k / (H.length - 1)) * w).toFixed(1);
      },
      y = function (v) {
        return (hgt - ((v - y0) / (y1 - y0)) * hgt).toFixed(1);
      };
    svg =
      '<svg class="psyline" viewBox="0 0 ' +
      w +
      ' ' +
      hgt +
      '" preserveAspectRatio="none" role="img" aria-label="Part des sociétés en tendance haussière depuis ' +
      esc(shortDate(b.from)) +
      '">' +
      '<rect x="0" y="' +
      y(b.cuts[0]) +
      '" width="' +
      w +
      '" height="' +
      (hgt - y(b.cuts[0])).toFixed(1) +
      '" class="psy-low"/><rect x="0" y="0" width="' +
      w +
      '" height="' +
      y(b.cuts[1]) +
      '" class="psy-high"/>' +
      '<polyline fill="none" class="psy-l" points="' +
      H.map(function (r, k) {
        return x(k) + ',' + y(r[1]);
      }).join(' ') +
      '"/><circle cx="' +
      x(H.length - 1) +
      '" cy="' +
      y(H[H.length - 1][1]) +
      '" r="3.5" class="psy-dot"/></svg>' +
      '<p class="small muted psyax"><span>' +
      esc(shortDate(b.from)) +
      '</span><span>vert : peur · rouge : euphorie</span><span>' +
      esc(shortDate(b.to)) +
      '</span></p>';
  }
  return (
    '<section class="card psy psy-' +
    N.regime +
    '"><h3>🧠 Psychologie du marché</h3>' +
    '<p class="psyh"><span class="psyi" aria-hidden="true">' +
    L[0] +
    '</span><b>' +
    L[1] +
    '</b> : ' +
    fmtN(N.up, 0) +
    ' % des sociétés en tendance haussière (' +
    L[2] +
    ' ; ' +
    (N.pct <= 50 ? 'plus bas que ' + (100 - N.pct) : 'plus haut que ' + N.pct) +
    ' % des semaines depuis ' +
    esc(String(b.from).slice(0, 4)) +
    ').</p>' +
    '<p class="small">Plus hauts de l\'année : <b>' +
    fmtN(N.hi, 0) +
    " %</b> des sociétés · plus bas de l'année : <b>" +
    fmtN(N.lo, 0) +
    ' %</b>' +
    (PS.usual != null
      ? ' (d’habitude ' + fmtN(PS.usual, 0) + ' % ; panique générale au-delà de ' + fmtN(PS.cut, 0) + ' %)'
      : '') +
    (mood && mood.label ? ' · volatilité : ' + esc(mood.icon || '') + ' ' + esc(mood.label) : '') +
    '.</p>' +
    (PS.on && !(R.crashOn != null ? R.crashOn : N.m52 != null && N.m52 <= ES.MOM_CRASH_M52)
      ? '<p class="note warn small">😱 <b>Panique générale</b> : la baisse touche tout le marché. Pas de vente de panique : sur 2000-2026, les positions touchées par une panique générale sont mieux reparties que celles touchées seules ; la protection à −30 % reste la seule vente. Acheter à ce moment n’a pas fait mieux que d’habitude : suivre les règles.</p>'
      : '') +
    svg +
    '<p class="small"><b>Six mois plus tard</b>, une société moyenne a fait (' +
    esc(b.source || 'sociétés cotées') +
    ') :</p><p class="psyg">' +
    [
      ['low', '😟 pessimiste'],
      ['mid', '😐 neutre'],
      ['high', '😃 euphorique'],
    ]
      .map(function (o) {
        return '<span class="psyc' + (o[0] === N.regime ? ' on' : '') + '">' + o[1] + ' <b>' + g6(o[0]) + '</b></span>';
      })
      .join('') +
    '</p>' +
    '<p class="small muted">Sur 26 ans (2000-2026, ≈\u00a01\u00a0000 sociétés) : 😟 +6,3\u00a0% · 😐 +6,9\u00a0% · 😃 +8,1\u00a0%.</p>' +
    xpi(
      "Humeur (part des sociétés en hausse) : sur 2013-2026, la peur a précédé de meilleurs six mois (+10,4\u00a0% contre +7,7\u00a0% après l'euphorie) ; sur 2000-2012, l'inverse (+2,2\u00a0% contre +8,6\u00a0%), car les baisses de 2001-2003, 2008 et 2011 ont duré. Elle ne dit donc pas quand entrer : le 🎯 a gardé la même avance dans les trois cas (+6 points à 6 mois). Plus bas de l'année, le thermomètre de panique : au-delà de 20\u00a0% des sociétés (4 avril 2025, 20 mars 2026), la baisse est générale. Acheter à ce moment n'a pas fait mieux (+7,7\u00a0% en 6 mois, comme d'habitude) et la baisse a souvent continué (−8\u00a0% de plus en médiane, −30\u00a0% une fois sur 10). Vendre n'a pas aidé non plus : les positions touchées par une panique générale sont mieux reparties que celles touchées seules (+4 à +11 points à 6 mois face au marché selon la période, contre −5 à +3). À l'inverse, une société seule à son plus bas, marché calme, a fait −3,3 points à 6 mois : là, c'est un vrai signal d'alerte. Seule règle de marché retenue : l'alerte krach (marché −20\u00a0% sur un an). Les recherches Google ne sont pas utilisées : Google bloque leur lecture automatique et, dans les études, elles annoncent surtout des emballements de courte durée suivis d'un retour en arrière."
    ) +
    '</section>'
  );
}
/** Autres filtres gardés (version allégée) : comptes solides et repli, les seuls utiles une fois la note et la pente appliquées. */
/** Tableau de bord : marché, règles 🎯, règle de revente ; une ligne de chiffres en dessous. */
function dashTiles(R, rows) {
  var N = R.breadth && R.breadth.now,
    rg = N ? N.regime : null,
    C = R.counts || {};
  var crash = !!(N && N.m52 != null) && (R.crashOn != null ? !!R.crashOn : N.m52 <= ES.MOM_CRASH_M52);
  // humeur du marché : une information, pas un conseil d'entrée (sur 2000-2026, ni la peur ni l'euphorie n'ont dit quand acheter) ;
  // panique générale : positions touchées mieux reparties que celles touchées seules, d'où « pas de vente de panique » ; seule
  // l'alerte krach change la façon d'acheter (études du 23/10/2026)
  var panic = !crash && panicOf(R).on;
  var upTxt = (N ? fmtN(N.up, 0) + ' % des sociétés en hausse : ' : '') + 'rien à changer';
  var mk = crash
    ? [
        '⚠️',
        'Marché en chute',
        fmtN(N.m52, 0) + ' % en un an : historiquement, mieux valait entrer par petites touches',
        'bad',
      ]
    : panic
      ? ['😱', 'Panique générale', fmtN(N.lo, 0) + ' % des sociétés au plus bas : pas de vente de panique', 'warn']
      : rg === 'high'
        ? ['😃', 'Marché euphorique', upTxt, 'good']
        : rg === 'low'
          ? ['😟', 'Marché pessimiste', upTxt, 'good']
          : ['😐', 'Marché neutre', upTxt, 'good'];
  var brkS = rows.filter(function (r) {
    return rkBrk(r) && rkSc(r) === 'strong';
  }).length;
  var p10 = pickKeys(rows),
    bpS = rows.filter(function (r) {
      return rkBp(r, p10);
    }).length;
  var VV = ES.pickValue(rows, { n: 10, peaOnly: peaLists() });
  var P = ES.pickN(rows, { n: 10, peaOnly: peaLists() }),
    nHot = P.picks.filter(function (r) {
      return r.pickHot;
    }).length;
  var tile = function (cls, ic, t, sub, act) {
    return (
      '<button class="dtile ' +
      cls +
      '"' +
      (act ? ' data-a="' + act + '"' : ' disabled') +
      '><span class="dti" aria-hidden="true">' +
      ic +
      '</span><b>' +
      t +
      '</b><small>' +
      sub +
      '</small></button>'
    );
  };
  return (
    '<div class="dash">' +
    tile('t-' + mk[3], mk[0], mk[1], esc(mk[2]), 'psyOpen') +
    tile(
      't-good',
      '🎯',
      P.pool + ' société' + (P.pool > 1 ? 's' : '') + '',
      'toutes les règles réunies' + (nHot ? ' · 🔊 ' + nHot : ''),
      'pick3'
    ) +
    tile('t-val', '💎', VV.pool + ' valeur' + (VV.pool > 1 ? 's' : ''), 'bon marché, comptes solides', 'valueOpen') +
    '</div>' +
    (crash
      ? '<p class="note warn small">⚠️ Après une telle chute (2001-2003, 2009, 2022), les plus fortes hausses passées ont fait 12,5 points de moins que la moyenne à 6 mois : mieux valait entrer par petites touches.</p>'
      : '') +
    '<p class="dashl small muted">' +
    fmtInt(C.ranked || 0) +
    ' sociétés classées sur ' +
    fmtInt(C.catalogue || 0) +
    (brkS
      ? ' · <button type="button" class="linkbtn" data-a="weekBrk">🚀 ' +
        brkS +
        ' sortie' +
        (brkS > 1 ? 's' : '') +
        ' de base en ⬆⬆</button>'
      : '') +
    (bpS
      ? ' · <button type="button" class="linkbtn" data-a="weekBp">📣 ' +
        bpS +
        ' démarrage' +
        (bpS > 1 ? 's' : '') +
        ' sur bond</button>'
      : '') +
    ' · <button type="button" class="linkbtn" data-a="rankWhy">la méthode →</button></p>'
  );
}
/** Bouton « Choisir 3 sociétés » : les règles testées appliquées au classement du soir (ES.pickThree). */
/** Pli intérieur de la sélection : les 🎯 suivants (remplaçants), règles et probabilités. */
function pick3Card(inSel) {
  var R = rankData();
  if (!R) return '';
  var taken = {};
  (inSel || []).forEach(function (r) {
    taken[r.key] = 1;
  });
  var P = ES.pickN(R.rows || [], { n: 10, peaOnly: peaLists() });
  var plan = function (r) {
    var o =
      r.plan &&
      PLANS.filter(function (x) {
        return x[0] === r.plan.v;
      })[0];
    return o ? o[1] : null;
  };
  var rest = P.picks.filter(function (r) {
    return !taken[r.key];
  });
  var h =
    '<details class="subf pick3" data-k="pick3"><summary>🎯 Remplaçants et règles <span class="muted small">· ' +
    rest.length +
    '</span></summary>';
  if (!rest.length) h += '<p class="muted small">Pas d\'autre société 🎯 ce soir.</p>';
  else
    h +=
      '<p class="small muted">Si une société de la liste ne vous convient pas, prendre la suivante :</p><ol class="pick3l">' +
      rest
        .map(function (r, k) {
          var pl = plan(r),
            grp = function (x) {
              return x.pickBond ? 'b' : x.pickTier;
            },
            sep =
              (r.pickBond || r.pickTier > 0) && (k === 0 || grp(rest[k - 1]) !== grp(r))
                ? '<li class="pick3sep">' +
                  (r.pickBond
                    ? '📣 Place réservée : démarrage sur bond'
                    : r.pickTier === 1
                      ? 'Règles assouplies : pente moyenne ou +30 à +60 % sur 12 mois'
                      : 'Règles assouplies : comptes mitigés ou pas lus') +
                  '</li>'
                : '';
          return (
            sep +
            '<li value="' +
            (k + 1) +
            '" class="rowlink' +
            (r.pickTier ? ' pick3x' : '') +
            '" ' +
            rankOpenAttr(r) +
            ' data-from="rank" tabindex="0"><b>' +
            flag(r.country) +
            esc(r.name) +
            '</b> <span class="muted">· ' +
            r.note +
            '/100</span>' +
            (r.vx >= 1.5 ? ' <span class="chip good">🔊 volumes ×' + String(r.vx).replace('.', ',') + '</span>' : '') +
            (bondOf(r)
              ? ' <span class="chip good" title="' +
                bondTitle(bondOf(r)) +
                '">📣 bond ' +
                (bondOf(r).hi ? 'au plus haut ' : '') +
                bumpTxt(bondOf(r).w) +
                '</span>'
              : '') +
            (r.fd != null ? ' <span class="chip good" title="' + FLAG_TITLE + '">🚩 drapeau</span>' : '') +
            (r.bj != null
              ? ' <span class="chip good" title="' +
                DAYB_TITLE +
                (r.bjl != null ? '. ' + daybLo(r).replace(/^à/, 'À') : '') +
                '">📣 bond du jour' +
                (r.bj ? ' (hier)' : '') +
                '</span>'
              : '') +
            '<small>' +
            esc(
              [
                r.sector,
                '12\u00a0m ' + (r.mom >= 0 ? '+' : '') + Math.round(r.mom) + '\u00a0%',
                r.ratio != null
                  ? r.ratio >= 99.5
                    ? 'au plus haut'
                    : 'haut ' + Math.round(r.ratio - 100) + '\u00a0%'
                  : null,
                (function () {
                  var E = ES.pickEntry(r);
                  return E
                    ? E.icon + ' ' + E.short
                    : pl
                      ? pl.split(' : ')[0].replace(/Attendre une? /, 'attendre ')
                      : null;
                })(),
                (r.liq || 0) < 5e6 ? '💧 ordres limités' : null,
                r.pickNotPea ? 'hors PEA' : null,
              ]
                .filter(Boolean)
                .join(' · ')
            ) +
            '</small></li>'
          );
        })
        .join('') +
      '</ol>';
  h +=
    '<p class="p3rules">⬆⬆ pente forte · +60 à +200 % sur 12 mois · 📊 comptes solides · 🔊 volumes puis 📣 bond d\'abord (📣 repêche pente moyenne ou +30 %) · 2 par secteur · sans ⚡ ni 🐻 · 1 place sur 5 pour un 📣 démarrage sur bond</p>' +
    xpi(
      P.pool +
        ' société' +
        (P.pool > 1 ? 's passent' : ' passe') +
        " toutes les règles ce soir (au moins 3 M€ échangés par jour, PEA seulement). Au-delà, règles assouplies par paliers, signalés en orange. Volumes : 10 semaines au moins 1,5 fois la moyenne de l'année. Sur 1997-2026 : +6,7 points à 6 mois, +10,2 avec des volumes en hausse. Chiffre prudent (années jamais vues au réglage, frais et faillites supposées déduits) : environ +4, voir Aide."
    );
  h +=
    '<div class="probs"><small>Sur 29 ans, 6 mois après l\'achat (sociétés 🎯 au-dessus de leur moyenne 10 semaines) :</small><div class="pbs">' +
    [
      ['2 sur 3', 'en hausse', '65 %'],
      ['1 sur 3', 'à +20 % ou plus', '36 %'],
      ['1 sur 8', 'à +50 % ou plus', '12 %'],
      ['1 sur 14', 'à −25 % ou pire', '7 %'],
    ]
      .map(function (x, k) {
        return '<span class="pb' + (k === 3 ? ' neg' : '') + '"><b>' + x[0] + '</b><small>' + x[1] + '</small></span>';
      })
      .join('') +
    '</div><small class="muted">Toutes sociétés : 61 % en hausse, 1 sur 4 à +20 %, 1 sur 16 à +50 %, 1 sur 12 à −25 %. Médiane +10 % contre +6 %.</small></div>';
  if (P.rejected.length)
    h +=
      '<details class="xpi"><summary>Pourquoi pas les autres ?</summary><ul class="plain small">' +
      P.rejected
        .slice(0, 10)
        .map(function (x) {
          return '<li><b>' + esc(x.r.name) + '</b> (' + x.r.note + ') : ' + esc(x.why) + '</li>';
        })
        .join('') +
      '</ul></details>';
  return h + '</details>';
}
/** Suivi réel du 🎯 : les 10 sociétés proposées chaque semaine, résultat à 3 et 6 mois comparé à l'indice (pas un test sur le passé). */
/** 💎 Valeur : complément du 🎯 (sens inverse du momentum), règles de Piotroski appliquées aux lignes publiées (ES.pickValue). */
/** Pli intérieur de la sélection : les 💎 suivants, règles et dosage. */
function valueCard(inSel) {
  var R = rankData();
  if (!R) return '';
  var taken = {};
  (inSel || []).forEach(function (r) {
    taken[r.key] = 1;
  });
  var peaOnly = peaLists(),
    V = ES.pickValue(R.rows || [], { peaOnly: peaOnly }),
    rest = V.picks.filter(function (r) {
      return !taken[r.key];
    }),
    inTen = {};
  V.picks.forEach(function (r) {
    inTen[r.key] = 1;
  });
  var sub = function (r) {
    return esc(
      [
        r.sector,
        'cours / fonds propres ' + fmtN(r.pb, 2),
        '12\u00a0m ' + (r.mom >= 0 ? '+' : '') + Math.round(r.mom) + '\u00a0%',
        (r.liq || 0) < 5e6 ? '💧 ordres limités' : null,
        r.pea === false ? 'hors PEA' : null,
        r.sh ? '🐻 ' + String(r.sh).replace('.', ',') + ' %' : null,
      ]
        .filter(Boolean)
        .join(' · ')
    );
  };
  var h =
    '<details class="subf vcard" data-k="value"><summary>💎 Remplaçants et règles <span class="muted small">· ' +
    rest.length +
    '</span></summary>';
  if (!rest.length) h += '<p class="muted small">Pas d\'autre société 💎 ce soir.</p>';
  else
    h +=
      '<ol class="pick3l">' +
      rest
        .map(function (r, k) {
          return (
            '<li value="' +
            (k + 1) +
            '" class="rowlink" ' +
            rankOpenAttr(r) +
            ' data-from="rank" tabindex="0"><b>' +
            flag(r.country) +
            esc(r.name) +
            '</b> <span class="muted">· F-score ' +
            r.f9 +
            '/9</span>' +
            '<small>' +
            sub(r) +
            '</small></li>'
          );
        })
        .join('') +
      '</ol>';
  // 📜 toutes les sociétés qui passent les règles ce soir (la tuile « N valeurs » ouvre ce pli), dans l'ordre du tri
  if (V.all && V.all.length)
    h +=
      '<details class="subf vall" data-k="valall"><summary>📜 Les ' +
      V.all.length +
      ' valeurs du soir <span class="muted small">· toutes celles qui passent les règles</span></summary>' +
      '<p class="small muted">Classées par comptes les plus solides (F-score), puis prix le plus bas. 📋 : dans la sélection ; 💎 : parmi les ' +
      V.picks.length +
      " de la liste (2 par secteur au plus) ; les autres attendent qu'une place se libère dans leur secteur ou plus haut dans le tri.</p>" +
      '<ol class="pick3l">' +
      V.all
        .map(function (r, k) {
          var tag = taken[r.key] ? '📋 ' : inTen[r.key] ? '💎 ' : '';
          return (
            '<li value="' +
            (k + 1) +
            '" class="rowlink" ' +
            rankOpenAttr(r) +
            ' data-from="rank" tabindex="0">' +
            (tag ? '<span aria-hidden="true">' + tag + '</span>' : '') +
            '<b>' +
            flag(r.country) +
            esc(r.name) +
            '</b> <span class="muted">· F-score ' +
            r.f9 +
            '/9</span><small>' +
            sub(r) +
            '</small></li>'
          );
        })
        .join('') +
      '</ol></details>';
  h +=
    '<p class="p3rules">💰 tiers le moins cher (cours / fonds propres' +
    (V.cut ? ' < ' + fmtN(V.cut, 2) : '') +
    ') · 📊 F-score ≥ 7 · sans perte ni chute de plus de 40 % · 2 par secteur · sans ⚡ ni 🐻</p>' +
    '<div class="probs"><small>Dosage conseillé du PEA, testé sur nos sélections (2001-2026, sociétés disparues comprises ; facteurs européens de Kenneth French : −30 % au lieu de −46 %) :</small><div class="pbs pbs3">' +
    [
      ['70 % 🎯 + 30 % 💎', 'plus grosse perte −45 % au lieu de −48 %'],
      ['+17,9 %/an', 'au lieu de +19,2 pour le 🎯 seul'],
      ['+0,57', 'corrélation : ils baissent souvent ensemble'],
    ]
      .map(function (x) {
        return '<span class="pb"><b>' + x[0] + '</b><small>' + x[1] + '</small></span>';
      })
      .join('') +
    '</div></div>' +
    xpi(
      V.pool +
        ' société' +
        (V.pool > 1 ? 's passent' : ' passe') +
        ' les règles ce soir' +
        (peaOnly ? ' (PEA seulement)' : ' (hors PEA compris)') +
        ". Méthode de Piotroski (2000) : parmi les sociétés bon marché, celles aux comptes les plus solides font nettement mieux que les autres. Tri : meilleur F-score, puis prix le plus bas. Testée sur nos données de 2024 à 2026 (seuls comptes disponibles) : les 10 premières ont fait +5,1 points à 6 mois face à la société moyenne (+4,1 après frais), avec 2 fois moins de chutes ; 2 ans, c'est trop court pour une preuve, qui vient des études publiées et du facteur valeur européen de Kenneth French. Pas de règle de moyenne 10 semaines ici : la valeur s'achète justement quand le cours a déçu."
    );
  return h + '</details>';
}
/** Auto-contrôle : chaque règle du 🎯 vérifiée sur les vraies sélections, et les pistes testées seules (révisions d'analystes). */
function sigBox() {
  var R = rankData();
  if (!R || !R.signalTrack) return '';
  var sg = function (v) {
    return v == null ? 'n.d.' : (v >= 0 ? '+' : '−') + fmtN(Math.abs(v), 1) + ' %';
  };
  var li = R.signalTrack
    .map(function (x) {
      var y = x.yes && (x.yes.m6 || x.yes.m3),
        n = x.no && (x.no.m6 || x.no.m3),
        six = x.yes && x.yes.m6 && x.no && x.no.m6;
      return (
        '<li>' +
        x.icon +
        ' <b>' +
        esc(x.label) +
        '</b> : ' +
        (y && n
          ? sg(y.avg) +
            ' avec, ' +
            sg(n.avg) +
            ' sans (' +
            y.n +
            ' / ' +
            n.n +
            ' lignes, ' +
            (six ? '6' : '3') +
            ' mois)' +
            (function () {
              var b = ((R.edgeTrack && R.edgeTrack.signals) || []).filter(function (s) {
                return s.k === x.k;
              })[0];
              return b ? (b.alert ? ' ✗ nettement démentie' : ' · dans la fourchette attendue') : '';
            })()
          : '<span class="muted">pas encore de recul</span>') +
        '</li>'
      );
    })
    .join('');
  var T = R.revTest,
    rv = T
      ? T.ready
        ? T.verdict === 'confirmee'
          ? '✅ confirmées (' + sg(T.gap) + ' à 3 mois)'
          : "pas d'effet net, piste écartée"
        : T.weeks + ' semaine' + (T.weeks > 1 ? 's' : '') + ' mesurée' + (T.weeks > 1 ? 's' : '') + ' sur ' + T.need
      : 'archive en cours';
  return (
    '<p class="small"><b>🧪 Les règles en réel</b> <span class="muted">· jugées par leur fourchette attendue dès 30 lignes de chaque côté à 6 mois ; un écart de sens contraire sur quelques mois ne prouve rien</span></p><ul class="plain small">' +
    li +
    '<li>💡 <b>Révisions des analystes</b> (test automatique) : ' +
    rv +
    '</li></ul>'
  );
}
function trackBox(which) {
  var R = rankData(),
    T = R && (which === 'value' ? R.valueTrack : R.pickTrack);
  if (!T) return '';
  var sg = function (v) {
    return v == null ? 'n.d.' : (v >= 0 ? '+' : '−') + fmtN(Math.abs(v), 1) + ' %';
  };
  var tile = function (lbl, g, wait) {
    return (
      '<div class="tk"><small>' +
      lbl +
      '</small>' +
      (g
        ? '<b class="' +
          (g.bench != null && g.avg >= g.bench ? 'pos' : g.avg >= 0 ? '' : 'neg') +
          '">' +
          sg(g.avg) +
          '</b><small>indice ' +
          sg(g.bench) +
          (g.beat != null ? ' · ' + g.beat + ' % le battent' : '') +
          ' · ' +
          g.n +
          ' lignes</small>'
        : '<b class="muted">—</b><small>' + wait + '</small>') +
      '</div>'
    );
  };
  var d3 = ES.addDays(T.since, 91),
    d6 = ES.addDays(T.since, 182);
  return (
    '<div class="trackb"><p class="small"><b>📒 Suivi réel</b> <span class="muted">· depuis le ' +
    shortDate(T.since) +
    ', ' +
    T.weeks +
    ' semaine' +
    (T.weeks > 1 ? 's' : '') +
    ' notée' +
    (T.weeks > 1 ? 's' : '') +
    '</span></p><div class="tks">' +
    tile('En cours', T.open, '') +
    tile('À 3 mois', T.m3, 'dès le ' + shortDate(d3)) +
    tile('À 6 mois', T.m6, 'dès le ' + shortDate(d6)) +
    '</div>' +
    (which === 'value' ? '' : edgeLine(R.edgeTrack, d3)) +
    '</div>'
  );
}
/**
 * 📒 face à la société moyenne et sa fourchette attendue (ES.EDGE_MODEL, research/proba.py) : une méthode qui marche y reste 95
 * fois sur 100 ; l'email de revue ne part que sous le seuil d'alerte (3,29 écarts types sous l'attendu).
 */
function edgeLine(E, d3) {
  var pt = function (v) {
    return (v >= 0 ? '+' : '−') + fmtN(Math.abs(v) * 100, 1) + ' pts';
  };
  var b = E && (E.m6 || E.m3),
    hz = E && E.m6 ? 'à 6 mois' : 'à 3 mois';
  if (!b)
    return (
      '<p class="small muted">🎲 Fourchette attendue face à la société moyenne dès le ' +
      shortDate(d3) +
      " (premiers résultats à 3 mois). Même si la méthode marche, une année sur trois fait moins bien que la société moyenne : le suivi réel ne pourra trancher qu'avec des années de recul ; il sert à repérer une méthode devenue nettement perdante.</p>"
    );
  return (
    '<p class="small' +
    (b.alert ? '' : ' muted') +
    '">' +
    (b.alert ? '⚠️ ' : '🎲 ') +
    'Face à la société moyenne (dividendes compris) : <b>' +
    pt(b.x) +
    '</b> ' +
    hz +
    ' (' +
    b.n +
    ' lignes, ' +
    b.weeks +
    ' semaine' +
    (b.weeks > 1 ? 's' : '') +
    ') ; si la méthode marche, entre ' +
    pt(b.lo) +
    ' et ' +
    pt(b.hi) +
    ' 95 fois sur 100 (attendu ' +
    pt(b.mu) +
    ')' +
    (b.alert
      ? ' : <b>hors de la fourchette</b>, revue de la méthode conseillée.'
      : b.x >= b.lo
        ? ' : rien d’anormal. Alerte seulement sous ' + pt(b.cut) + '.'
        : ' : bas, mais pas encore anormal (alerte sous ' + pt(b.cut) + ').') +
    '</p>'
  );
}
/** Listes proposées (🎯, 💎) : PEA seulement, comme la sélection du lundi (réglage selection.peaOnly). */
function peaLists() {
  return !(S.cfg && S.cfg.selection && S.cfg.selection.peaOnly === false);
}
/** Sociétés proposées ce soir par le 🎯 (10, règles par défaut), par clé ; calculé une fois par jeu de données. */
function pickSet() {
  var R = rankData();
  if (!R) return {};
  if (S._pkFor !== R) {
    S._pk = {};
    ES.pickN(R.rows || [], { n: 10, peaOnly: peaLists() }).picks.forEach(function (p) {
      S._pk[p.key] = p;
    });
    S._pkFor = R;
  }
  return S._pk;
}
/**
 * 🔎 Filtres croisés (17/11/2026, demande de François : « pouvoir avoir tous les types de filtre et pouvoir les croiser »).
 * Chaque critère publié sur les lignes du classement est un filtre. Dans un groupe de tranches (pente, hausse sur 12 mois, pays…),
 * les cases cochées s'additionnent (OU) ; d'un groupe à l'autre, et d'un signal coché à l'autre, elles se croisent (ET). Chaque
 * case montre le nombre de sociétés qu'on obtiendrait en la cochant en plus des autres filtres (sa tranche remplaçant celles déjà
 * cochées dans le même groupe). État : S.rf.sel = { groupe: [cases] } ; un signal coché vaut ['on'].
 * ctx : { tgt, val, sel (clés 🎯, 💎, 📋), p10 (clés des 10 🎯, pour 📣), today }.
 */
function rankFacets(rows, ctx) {
  var rng = function (k, a, b) {
    return function (r) {
      return r[k] != null && r[k] >= a && r[k] < b;
    };
  };
  var dd = function (d) {
    return typeof d === 'string' && ctx.today ? ES.daysBetween(ctx.today, d) : null;
  };
  // indicateurs techniques publiés (ES.techInd) : r.ti absent faute d'un an de cours journaliers → la case ne retient pas la société
  var tiRng = function (k, a, b) {
    return function (r) {
      var v = (r.ti || {})[k];
      return v != null && v >= a && v < b;
    };
  };
  var tiIs = function (k, x) {
    return function (r) {
      return (r.ti || {})[k] === x;
    };
  };
  var flagF = function (k, l, test, d) {
    return { k: k, s: 'sig', flag: true, t: l, opts: [{ v: 'on', l: l, d: d, test: test }] };
  };
  var cnt = {},
    sec = {};
  rows.forEach(function (r) {
    if (r.country) cnt[r.country] = (cnt[r.country] || 0) + 1;
    if (r.sector) sec[r.sector] = (sec[r.sector] || 0) + 1;
  });
  return [
    flagF(
      'tgt',
      '🎯 Toutes les règles réunies',
      function (r) {
        return !!ctx.tgt[r.key];
      },
      'canal haussier fort, +60 à +200 % sur 12 mois, comptes solides, 3 M€ par jour, PEA'
    ),
    flagF(
      'val',
      '💎 Valeur',
      function (r) {
        return !!ctx.val[r.key];
      },
      'bon marché (tiers le moins cher en cours / fonds propres), comptes solides (F-score 7 ou plus)'
    ),
    flagF('sel', '📋 Sélection de la semaine', function (r) {
      return !!ctx.sel[r.key];
    }),
    flagF(
      'vol',
      '🔊 Volumes ×2',
      function (r) {
        return r.vx >= ES.VOL_SURGE;
      },
      "volumes des 10 dernières semaines au moins deux fois la moyenne de l'année"
    ),
    flagF(
      'brk',
      '🚀 Nouveau plus haut après une base',
      function (r) {
        return rkBrk(r);
      },
      'nouveau plus haut sur un an dans les 4 dernières semaines, après 6 mois à plus de 25 % sous le plus haut'
    ),
    flagF(
      'bp',
      '📣 Démarrage sur bond',
      function (r) {
        return rkBp(r, ctx.p10);
      },
      'semaine à +8 % ou plus sur 3 fois le volume habituel, il y a 3 semaines au plus, en tendance, pas encore dans le 🎯'
    ),
    flagF(
      'bj',
      '📣 Bond du jour',
      function (r) {
        return r.bj != null;
      },
      'séance à +8 % ou plus sur au moins 5 fois le volume habituel, en tendance'
    ),
    flagF(
      'fd',
      '🚩 Drapeau cassé',
      function (r) {
        return r.fd != null;
      },
      'hausse de 30 % en 8 semaines, repos de 2 à 6 semaines, puis bond 📣 au-dessus'
    ),
    flagF(
      'ins',
      '👔 Achats de dirigeants',
      function (r) {
        return ((r.parts || {}).insiders || 0) > 0;
      },
      'achats de dirigeants publiés ces 3 derniers mois (bonus de la note)'
    ),
    {
      k: 'slope',
      s: 'trend',
      t: 'Pente du canal (6 mois)',
      opts: [
        ['strong', '⬆⬆ Forte', '≥ +40 %'],
        ['mid', '⬆ Moyenne', '+15 à +40 %'],
        ['light', '↗ Légère', 'moins de +15 %'],
        ['none', 'Sans canal haussier', 'tendance de fond pas haussière'],
      ].map(function (o) {
        return {
          v: o[0],
          l: o[1],
          d: o[2],
          test: function (r) {
            return (rkSc(r) || 'none') === o[0];
          },
        };
      }),
    },
    {
      k: 'mom',
      s: 'trend',
      t: 'Hausse sur 12 mois',
      opts: [
        { v: 'neg', l: 'En baisse', test: rng('mom', -Infinity, 0) },
        { v: '0-30', l: '0 à +30 %', test: rng('mom', 0, 30) },
        { v: '30-60', l: '+30 à +60 %', test: rng('mom', 30, 60) },
        { v: '60-200', l: '+60 à +200 %', d: 'zone du 🎯', test: rng('mom', 60, 200.0001) },
        { v: '200+', l: 'Plus de +200 %', test: rng('mom', 200.0001, Infinity) },
      ],
    },
    {
      k: 'high',
      s: 'trend',
      t: "Écart au plus haut d'un an",
      opts: [
        { v: 'top', l: 'Au plus haut', d: 'moins de 2 % dessous', test: rng('ratio', 98, Infinity) },
        { v: 'near', l: '2 à 10 % dessous', d: "aussi bon qu'au plus haut sur 29 ans", test: rng('ratio', 90, 98) },
        { v: 'mid', l: '10 à 25 % dessous', test: rng('ratio', 75, 90) },
        { v: 'far', l: 'Plus de 25 % dessous', test: rng('ratio', -Infinity, 75) },
      ],
    },
    {
      k: 'p1',
      s: 'trend',
      t: 'Variation sur 1 mois',
      opts: [
        { v: 'lt-10', l: 'Moins de −10 %', test: tiRng('p1', -Infinity, -10) },
        { v: '-10-0', l: '−10 à 0 %', test: tiRng('p1', -10, 0) },
        { v: '0-10', l: '0 à +10 %', test: tiRng('p1', 0, 10) },
        { v: '10+', l: 'Plus de +10 %', test: tiRng('p1', 10, Infinity) },
      ],
    },
    {
      k: 'p3',
      s: 'trend',
      t: 'Variation sur 3 mois',
      opts: [
        { v: 'lt-10', l: 'Moins de −10 %', test: tiRng('p3', -Infinity, -10) },
        { v: '-10-10', l: '−10 à +10 %', test: tiRng('p3', -10, 10) },
        { v: '10-30', l: '+10 à +30 %', test: tiRng('p3', 10, 30) },
        { v: '30+', l: 'Plus de +30 %', test: tiRng('p3', 30, Infinity) },
      ],
    },
    {
      k: 'm10',
      s: 'tech',
      t: 'Cours / MM50 (≈ 10 semaines)',
      opts: [
        {
          v: 'up',
          l: '✅ Au-dessus',
          d: 'feu vert du 🎯, la seule règle de ce type retenue par les tests',
          test: rng('m10', 0, Infinity),
        },
        { v: 'down', l: '⏸️ En dessous', d: 'en attente', test: rng('m10', -Infinity, 0) },
      ],
    },
    {
      k: 'g',
      s: 'tech',
      t: 'MM50 / MM200',
      opts: [
        {
          v: 'up',
          l: 'MM50 au-dessus de MM200',
          d: 'croisé avec « Au-dessus de MM200 » : la tendance exigée par le 🎯',
          test: tiIs('g', 1),
        },
        { v: 'down', l: 'MM50 sous MM200', test: tiIs('g', 0) },
      ],
    },
    {
      k: 'a2',
      s: 'tech',
      t: 'Cours / MM200',
      opts: [
        { v: 'up', l: 'Au-dessus de MM200', test: tiIs('a2', 1) },
        { v: 'down', l: 'Sous MM200', test: tiIs('a2', 0) },
      ],
    },
    {
      k: 'e2',
      s: 'tech',
      t: 'Écart au-dessus de la MM200',
      opts: [
        { v: '0-20', l: '0 à +20 %', test: tiRng('e2', 0, 20) },
        { v: '20-50', l: '+20 à +50 %', test: tiRng('e2', 20, 50) },
        { v: '50+', l: 'Plus de +50 %', d: 'très étirée', test: tiRng('e2', 50, Infinity) },
      ],
    },
    {
      k: 'u2',
      s: 'tech',
      t: 'MM200 sur un mois',
      opts: [
        { v: 'up', l: '↗ En hausse', test: tiIs('u2', 1) },
        { v: 'down', l: '↘ En baisse', test: tiIs('u2', 0) },
      ],
    },
    {
      k: 'xc',
      s: 'tech',
      t: 'Croisement MM50 / MM200 (40 dernières séances)',
      opts: [
        {
          v: 'gold',
          l: 'Golden cross',
          d: 'MM50 passée au-dessus de MM200 · testé : −0,6 point à 6 mois face à la moyenne',
          test: function (r) {
            return (r.ti || {}).xg != null;
          },
        },
        {
          v: 'death',
          l: 'Death cross',
          d: 'MM50 passée sous MM200 · testé : −1,6 point ; pas un signal de vente pour une ligne 🎯',
          test: function (r) {
            return (r.ti || {}).xd != null;
          },
        },
      ],
    },
    {
      k: 'tmpl',
      s: 'tech',
      t: 'Trend Template de Minervini',
      opts: [
        { v: 'yes', l: 'Rempli (7 règles)', d: 'testé : doublon du classement, rien de plus', test: rng('tmpl', 1, 2) },
        { v: 'no', l: 'Pas rempli', test: rng('tmpl', 0, 1) },
      ],
    },
    {
      k: 'rsi',
      s: 'tech',
      t: 'RSI 14 jours',
      opts: [
        { v: 'lt30', l: 'Survendu (moins de 30)', test: tiRng('rsi', -Infinity, 30) },
        { v: '30-50', l: '30 à 50', test: tiRng('rsi', 30, 50) },
        { v: '50-70', l: '50 à 70', test: tiRng('rsi', 50, 70) },
        {
          v: '70+',
          l: 'Suracheté (70 ou plus)',
          d: 'parmi les 🎯, RSI ≥ 80 sans effet à 3 et 6 mois',
          test: tiRng('rsi', 70, Infinity),
        },
      ],
    },
    {
      k: 'macd',
      s: 'tech',
      t: 'MACD (12, 26, 9)',
      opts: [
        { v: 'hh', l: 'Au-dessus du signal et de 0', test: tiIs('mc', 'hh') },
        { v: 'hl', l: 'Au-dessus du signal, sous 0', d: 'reprise', test: tiIs('mc', 'hl') },
        { v: 'lh', l: 'Sous le signal, au-dessus de 0', d: 'essoufflement', test: tiIs('mc', 'lh') },
        { v: 'll', l: 'Sous le signal et sous 0', test: tiIs('mc', 'll') },
      ],
    },
    {
      k: 'bb',
      s: 'tech',
      t: 'Bandes de Bollinger (20 séances, 2 écarts types)',
      opts: [
        { v: 'up', l: 'Au-dessus de la bande haute', test: tiIs('bb', 1) },
        { v: 'in', l: 'Dans les bandes', test: tiIs('bb', 0) },
        { v: 'dn', l: 'Sous la bande basse', test: tiIs('bb', -1) },
      ],
    },
    {
      k: 'acc',
      s: 'acc',
      t: 'Comptes',
      opts: [
        ['good', '📊 Solides'],
        ['mixed', 'Mitigés'],
        ['bad', 'Fragiles'],
        ['fin', 'Banque ou assurance'],
        ['na', 'Pas encore lus'],
      ].map(function (o) {
        return {
          v: o[0],
          l: o[1],
          test: function (r) {
            return (r.acc || 'na') === o[0];
          },
        };
      }),
    },
    {
      k: 'f9',
      s: 'acc',
      t: 'F-score (solidité des comptes, sur 9)',
      opts: [
        { v: '8-9', l: '8 ou 9', test: rng('f9', 8, 10) },
        { v: '7', l: '7', test: rng('f9', 7, 8) },
        { v: '5-6', l: '5 ou 6', test: rng('f9', 5, 7) },
        { v: '0-4', l: '4 ou moins', test: rng('f9', 0, 5) },
      ],
    },
    {
      k: 'pb',
      s: 'acc',
      t: 'Cours / fonds propres',
      opts: [
        { v: 'lt1', l: 'Moins de 1', test: rng('pb', 0, 1) },
        { v: '1-2', l: '1 à 2', test: rng('pb', 1, 2) },
        { v: '2-4', l: '2 à 4', test: rng('pb', 2, 4) },
        { v: 'gt4', l: 'Plus de 4', test: rng('pb', 4, Infinity) },
      ],
    },
    {
      k: 'res',
      s: 'acc',
      t: 'Résultats',
      opts: [
        {
          v: 'soon',
          l: 'Dans les 15 jours',
          test: function (r) {
            var n = dd(r.ne);
            return n != null && n >= 0 && n <= 15;
          },
        },
        {
          v: 'month',
          l: 'Dans le mois',
          test: function (r) {
            var n = dd(r.ne);
            return n != null && n >= 0 && n <= 31;
          },
        },
        {
          v: 'recent',
          l: 'Publiés il y a moins de 15 jours',
          test: function (r) {
            var n = r.ls && dd(r.ls[0]);
            return n != null && n <= 0 && n >= -15;
          },
        },
      ],
    },
    {
      k: 'vo',
      s: 'risk',
      t: 'Volatilité (par an)',
      opts: [
        { v: 'calm', l: 'Calme', d: 'moins de 25 %', test: rng('vo', -Infinity, 25) },
        { v: 'mid', l: '25 à 40 %', test: rng('vo', 25, 40) },
        { v: 'high', l: '40 à 80 %', test: rng('vo', 40, ES.VOL_WILD * 100) },
        {
          v: 'wild',
          l: '⚡ 80 % ou plus',
          d: 'deux fois plus de chutes',
          test: rng('vo', ES.VOL_WILD * 100, Infinity),
        },
      ],
    },
    {
      k: 'sh',
      s: 'risk',
      t: 'Vente à découvert',
      opts: [
        {
          v: 'no',
          l: 'Aucune déclarée',
          test: function (r) {
            return !(r.sh >= ES.SHORT_MIN);
          },
        },
        { v: 'yes', l: '🐻 0,5 % du capital ou plus', test: rng('sh', ES.SHORT_MIN, Infinity) },
      ],
    },
    {
      k: 'liq',
      s: 'risk',
      t: 'Échanges par jour',
      opts: [
        { v: 'lt1', l: 'Moins de 1 M€', test: rng('liq', -Infinity, 1e6) },
        { v: '1-3', l: '1 à 3 M€', test: rng('liq', 1e6, 3e6) },
        { v: '3-10', l: '3 à 10 M€', test: rng('liq', 3e6, 1e7) },
        { v: '10+', l: '10 M€ ou plus', test: rng('liq', 1e7, Infinity) },
      ],
    },
    {
      k: 'pea',
      s: 'risk',
      t: 'PEA',
      opts: [
        {
          v: 'yes',
          l: '🇪🇺 Éligible',
          test: function (r) {
            return r.pea !== false;
          },
        },
        {
          v: 'no',
          l: 'Hors PEA',
          test: function (r) {
            return r.pea === false;
          },
        },
      ],
    },
    {
      k: 'country',
      s: 'where',
      t: 'Pays',
      opts: Object.keys(cnt)
        .sort(function (a, b) {
          return cnt[b] - cnt[a] || a.localeCompare(b);
        })
        .map(function (c) {
          return {
            v: c,
            l: flagTxt(c) + (COUNTRIES[c] || c),
            test: function (r) {
              return r.country === c;
            },
          };
        }),
    },
    {
      k: 'sector',
      s: 'where',
      t: 'Secteur',
      opts: Object.keys(sec)
        .sort(function (a, b) {
          return a.localeCompare(b, 'fr');
        })
        .map(function (c) {
          return {
            v: c,
            l: c,
            test: function (r) {
              return r.sector === c;
            },
          };
        }),
    },
    {
      k: 'v',
      s: 'where',
      t: 'Avis',
      opts: ['top', 'good', 'mid', 'out'].map(function (k) {
        return {
          v: k,
          l: RV[k][0] + ' ' + RV[k][1],
          test: function (r) {
            return r.v === k;
          },
        };
      }),
    },
    {
      k: 'plan',
      s: 'where',
      t: "Plan d'entrée",
      opts: PLANS.map(function (o) {
        return {
          v: o[0],
          l: o[1],
          test: function (r) {
            return (r.plan || {}).v === o[0];
          },
        };
      }),
    },
  ];
}
var RF_SECTIONS = [
  ['sig', '🎯 Sélections et signaux', 'chaque case cochée se croise avec les autres'],
  ['trend', '📈 Tendance', ''],
  ['tech', '📐 Indicateurs techniques', 'clôtures journalières d’un an'],
  ['acc', '📊 Comptes et prix', ''],
  ['risk', '⚖️ Risque et liquidité', ''],
  ['where', "🌍 Pays, secteur, avis, plan d'entrée", ''],
];
/** Une ligne passe-t-elle les filtres sel ? q : texte cherché (normalisé). Écartées cachées sauf avis choisi, texte, 🚀 ou 📣. */
function rfPass(r, FS, sel, q, p10) {
  if (q && ES.norm([r.name, r.sym, r.isin].join(' ')).indexOf(q) < 0) return false;
  for (var j = 0; j < FS.length; j++) if (!rfFacetOk(FS[j], r, sel)) return false;
  return rfOutOk(r, sel, q, p10);
}
function rfFacetOk(F, r, sel) {
  var a = sel[F.k];
  if (!a || !a.length) return true;
  for (var i = 0; i < F.opts.length; i++) if (a.indexOf(F.opts[i].v) > -1 && F.opts[i].test(r)) return true;
  return false;
}
/** Sociétés écartées (⛔) : montrées seulement si l'avis est choisi, si l'on cherche un nom, ou par 🚀 / 📣 (souvent encore dans
 *  le tiers faible sur 12 mois au moment du signal). */
function rfOutOk(r, sel, q, p10) {
  if (!r.out.length || q || (sel.v && sel.v.length)) return true;
  if (sel.brk && sel.brk.length && rkBrk(r)) return true;
  if (sel.bp && sel.bp.length && rkBp(r, p10)) return true;
  return false;
}
/**
 * 🔎 Recherches toutes prêtes (16/11/2026, demande de François : « un mode recherche avec les critères déterminants ») : seulement
 * des critères que les tests ont validés, chacun avec son résultat mesuré. Le support dessiné, les rebonds et les indicateurs
 * classiques (RSI…) ont été testés et n'ajoutent rien : « Ton idée » le montre (research/README.md, études du 12 au 14/11/2026).
 * Depuis le 17/11/2026, elles se croisent entre elles et avec les autres filtres (ET). [libellé, filtres, résultat mesuré]
 */
var RPRESETS = {
  method: [
    '🎯 Canal haussier fort, 12 mois +60 à +200 %, feu vert',
    { slope: ['strong'], pea: ['yes'], acc: ['good'], liq: ['3-10', '10+'], mom: ['60-200'], m10: ['up'] },
    'ce que la méthode achète (comptes solides, PEA, 3 M€ par jour) : 🎯 au feu vert +4,5 points à 6 mois face à la moyenne des sociétés sur 2000-2026, pente forte +4 points',
  ],
  dip: [
    '↘️ Même chose, sur un repli de 2 à 10 %',
    { slope: ['strong', 'mid'], pea: ['yes'], acc: ['good'], liq: ['3-10', '10+'], mom: ['60-200'], high: ['near'] },
    "acheter sur un petit repli : aussi bon qu'au plus haut sur 29 ans ; au-delà de 10 % sous le plus haut, deux fois plus de chutes",
  ],
  bp: [
    '📣 Démarrage sur bond (semaine)',
    { bp: ['on'] },
    'semaine à +8 % sur 3 fois le volume, en tendance, pas encore dans le 🎯 : +5,5 points à 6 mois et +11,2 à 12 mois sur 1997-2026',
  ],
  bj: [
    '📣 Bond du jour',
    { bj: ['on'] },
    'séance à +8 % sur au moins 5 fois le volume, en tendance : +6,6 points à 6 mois sur 2000-2026, sociétés disparues comprises',
  ],
  fd: [
    '🚩 Drapeau cassé',
    { fd: ['on'] },
    'hausse de 30 % en 8 semaines, repos de 2 à 6 semaines, puis bond 📣 au-dessus : +18 points à 6 mois sur 1997-2026',
  ],
  idea: [
    'Ton idée : support + canal haussier + volumes',
    { slope: ['strong', 'mid'], plan: ['buyNow'], vol: ['on'] },
    'testée du 12 au 14/11/2026 : acheter sur un support, un rebond ou dans un canal ne fait pas mieux que la moyenne une fois le momentum pris en compte ; la pente du canal et les gros volumes comptent déjà dans les recherches ci-dessus',
  ],
};
/** La recherche k est-elle comprise dans les filtres (chacun de ses groupes coché, et seulement avec ses cases) ? */
function rfPresetIn(sel, k) {
  var st = RPRESETS[k] && RPRESETS[k][1];
  if (!st) return false;
  return Object.keys(st).every(function (g) {
    var a = sel[g] || [];
    return (
      a.length > 0 &&
      a.every(function (v) {
        return st[g].indexOf(v) > -1;
      })
    );
  });
}
/**
 * Croise la recherche k avec les filtres sel (copie renvoyée) : dans chaque groupe déjà coché, on garde les cases communes ;
 * sans case commune, celles de la recherche remplacent (le croisement serait vide). Si la recherche est déjà comprise, la retire.
 */
function rfPresetToggle(sel, k) {
  var st = RPRESETS[k] && RPRESETS[k][1],
    out = {};
  Object.keys(sel || {}).forEach(function (g) {
    out[g] = (sel[g] || []).slice();
  });
  if (!st) return out;
  if (rfPresetIn(out, k)) {
    Object.keys(st).forEach(function (g) {
      delete out[g];
    });
    return out;
  }
  Object.keys(st).forEach(function (g) {
    var cur = out[g] || [],
      both = cur.filter(function (v) {
        return st[g].indexOf(v) > -1;
      });
    out[g] = cur.length && both.length ? both : st[g].slice();
  });
  return out;
}
/** Anciens filtres (slope, quick, vol, brk, bp, plans, country, sector, v) repris dans S.rf.sel. */
function rfMigrate(f) {
  if (f.sel) return;
  var s = {};
  if (Array.isArray(f.slope) && f.slope.length) s.slope = f.slope.slice();
  ['vol', 'brk', 'bp'].forEach(function (k) {
    if (f[k]) s[k] = ['on'];
  });
  ['country', 'sector', 'v'].forEach(function (k) {
    if (f[k]) s[k] = [f[k]];
  });
  if (Array.isArray(f.plans) && f.plans.length) s.plan = f.plans.slice();
  var Q = {
    pea: ['pea', 'yes'],
    acc: ['acc', 'good'],
    liq: ['liq', '3-10', '10+'],
    mom: ['mom', '60-200'],
    m10: ['m10', 'up'],
    near: ['high', 'near'],
    bj: ['bj', 'on'],
    fd: ['fd', 'on'],
  };
  (f.quick || []).forEach(function (k) {
    if (Q[k]) s[Q[k][0]] = Q[k].slice(1);
  });
  f.sel = s;
  ['slope', 'quick', 'vol', 'brk', 'bp', 'country', 'sector', 'v', 'plans', 'figures', 'timing', 'preset'].forEach(
    function (k) {
      delete f[k];
    }
  );
}
/** Critères de tri du classement : [libellé, valeur] (valeur absente = en fin de liste). */
var RSORT = {
  note: [
    'Note',
    function (r) {
      return r.note;
    },
  ],
  trend: [
    '📈 Points de tendance',
    function (r) {
      var p = r.parts || {};
      return (p.mom || 0) + (p.high || 0) + (p.trend || 0);
    },
  ],
  acc: [
    '📊 Points de comptes',
    function (r) {
      return (r.parts || {}).accounts;
    },
  ],
  mom: [
    'Hausse sur 12 mois',
    function (r) {
      return r.mom;
    },
  ],
  high: [
    'Écart au plus haut',
    function (r) {
      return r.ratio == null ? null : r.ratio - 100;
    },
  ],
  slope: [
    'Pente du canal (6 mois)',
    function (r) {
      return r.slope6;
    },
  ],
  liq: [
    'Liquidité (échanges par jour)',
    function (r) {
      return r.liq;
    },
  ],
  name: [
    'Nom',
    function (r) {
      return r.name || '';
    },
  ],
};
function vClassement() {
  if (!rankData()) return vInsRank();
  if (!S.cycle && !S.secLoaded) loadSectors();
  var R = rankData(),
    f = (S.rf = S.rf || {});
  rfMigrate(f);
  var q = ES.norm(f.q || ''),
    rows = R.rows,
    p10 = pickKeys(rows);
  var keysOf = function (list) {
    var o = {};
    (list || []).forEach(function (r) {
      if (r && r.key) o[r.key] = 1;
    });
    return o;
  };
  var FS = rankFacets(rows, {
    tgt: keysOf(ES.pickN(rows, { n: 10, peaOnly: peaLists() }).all),
    val: keysOf(ES.pickValue(rows, { peaOnly: peaLists() }).all),
    sel: keysOf((R.selection || {}).items),
    p10: p10,
    today: S.today || R.today,
  });
  // cases qui n'existent plus ce soir (pays sans société, ancienne tranche) : retirées
  var sel = {};
  FS.forEach(function (F) {
    var a = (f.sel[F.k] || []).filter(function (v) {
      return F.opts.some(function (o) {
        return o.v === v;
      });
    });
    if (a.length) sel[F.k] = a;
  });
  f.sel = sel;
  // pour chaque ligne : texte cherché trouvé ou non, nombre de groupes ratés et lequel (s'il n'y en a qu'un) ; sert à la liste et
  // aux nombres affichés sur chaque case
  var pf = rows.map(function (r) {
    var n = 0,
      miss = -1;
    for (var j = 0; j < FS.length; j++)
      if (!rfFacetOk(FS[j], r, sel)) {
        n++;
        miss = j;
      }
    return { n: n, miss: miss, qok: !q || ES.norm([r.name, r.sym, r.isin].join(' ')).indexOf(q) > -1 };
  });
  var list = rows.filter(function (r, i) {
    return pf[i].qok && pf[i].n === 0 && rfOutOk(r, sel, q, p10);
  });
  var countOf = function (j, o) {
    var F = FS[j],
      s2 = sel;
    if (F.k === 'v' || F.k === 'brk' || F.k === 'bp') {
      s2 = Object.assign({}, sel);
      s2[F.k] = [o.v];
    }
    var c = 0;
    rows.forEach(function (r, i) {
      var P = pf[i];
      if (P.qok && (P.n === 0 || (P.n === 1 && P.miss === j)) && o.test(r) && rfOutOk(r, s2, q, p10)) c++;
    });
    return c;
  };
  // Tri sur chaque critère affiché, croissant ou décroissant (les sociétés sans valeur et les écartées restent en fin de liste)
  var sk = RSORT[f.sort] ? f.sort : 'note',
    dir = f.dir === 'asc' ? 1 : f.dir === 'desc' ? -1 : sk === 'name' ? 1 : -1,
    get = RSORT[sk][1];
  list.sort(function (a, b) {
    var o = (a.out.length ? 1 : 0) - (b.out.length ? 1 : 0);
    if (o) return o;
    var va = get(a),
      vb = get(b);
    if (va == null || vb == null) return va == null && vb == null ? b.note - a.note : va == null ? 1 : -1;
    var c = typeof va === 'string' ? va.localeCompare(vb, 'fr') : va - vb;
    return c * dir || b.note - a.note;
  });
  var h = dashTiles(R, rows);
  h += rankSelCard() + agendaCard();
  var psy = psyCard();
  if (psy)
    h +=
      '<details class="card fold psyfold" data-k="psy"><summary>🧠 Marché <span class="muted small">· historique</span></summary>' +
      psy +
      '</details>';
  // « Toutes les sociétés » : un seul pli ; ouvert d'office si une recherche ou un filtre est actif
  var nF = Object.keys(sel).reduce(function (a, g) {
    return a + sel[g].length;
  }, 0);
  h +=
    '<details class="card fold allfold" data-k="all"' +
    (q || nF ? ' open' : '') +
    '><summary>🔎 Recherche <span class="muted small">· ' +
    fmtInt((R.counts || {}).ranked || 0) +
    ' sociétés, filtres croisés</span></summary>';
  // recherches toutes prêtes : critères validés par les tests ; elles se croisent entre elles et avec les filtres
  var pIn = Object.keys(RPRESETS).filter(function (k) {
    return rfPresetIn(sel, k);
  });
  h +=
    '<div class="presets" role="group" aria-label="Recherches toutes prêtes"><span class="slt">Recherches toutes prêtes <span class="muted">· critères testés, à croiser</span></span><div class="fchips">' +
    Object.keys(RPRESETS)
      .map(function (k) {
        var on = pIn.indexOf(k) > -1,
          s2 = on ? sel : rfPresetToggle(sel, k),
          n = on
            ? list.length
            : rows.filter(function (r) {
                return rfPass(r, FS, s2, q, p10);
              }).length;
        return (
          '<button class="fchip' +
          (k === 'idea' ? ' idea' : '') +
          (on ? ' on' : '') +
          '" aria-pressed="' +
          on +
          '" data-a="rfPreset" data-v="' +
          k +
          '"' +
          (on ? ' title="Retirer cette recherche"' : nF ? ' title="Croiser avec les filtres actuels"' : '') +
          '>' +
          RPRESETS[k][0] +
          ' <span class="count">' +
          n +
          '</span></button>'
        );
      })
      .join('') +
    '</div>' +
    pIn
      .map(function (k) {
        return (
          '<p class="small ' +
          (k === 'idea' ? 'warnc' : 'muted') +
          '">' +
          (k === 'idea' ? '⚠️ ' : '🧪 ') +
          esc(RPRESETS[k][2]) +
          '.</p>'
        );
      })
      .join('') +
    '</div>';
  h +=
    '<div class="toolbar"><input id="r-q" type="search" placeholder="Rechercher une société" value="' +
    esc(f.q || '') +
    '" data-rf="q" aria-label="Rechercher"></div>';
  // filtres actifs : le croisement en clair, chaque filtre retirable, et le nombre de sociétés qui restent
  var act = [];
  FS.forEach(function (F) {
    (sel[F.k] || []).forEach(function (v) {
      var o = F.opts.filter(function (x) {
        return x.v === v;
      })[0];
      if (o)
        act.push(
          '<button class="fchip on rmf" data-a="rfF" data-g="' +
            F.k +
            '" data-v="' +
            esc(v) +
            '" aria-label="Retirer le filtre ' +
            esc((F.flag ? '' : F.t + ' : ') + o.l) +
            '">' +
            (F.flag ? '' : '<small>' + esc(F.t) + ' :</small> ') +
            esc(o.l) +
            ' <span aria-hidden="true">✕</span></button>'
        );
    });
  });
  if (act.length || q)
    h +=
      '<div class="rfact" role="group" aria-label="Filtres actifs"><b>' +
      fmtInt(list.length) +
      ' société' +
      (list.length > 1 ? 's' : '') +
      '</b>' +
      (act.length > 1 ? ' <span class="muted small">· filtres croisés</span>' : '') +
      '<div class="fchips">' +
      act.join('') +
      (act.length ? '<button class="link" data-a="rfPreset" data-v="none">Tout effacer</button>' : '') +
      '</div></div>';
  // tous les filtres, par thème ; chaque case donne le nombre de sociétés si on la coche en plus
  var chip = function (F, o, j) {
    var on = (sel[F.k] || []).indexOf(o.v) > -1,
      n = countOf(j, o);
    // pays sans société avec les autres filtres : caché (longue liste) ; ailleurs, case à 0 grisée
    if (!n && !on && F.k === 'country') return '';
    return (
      '<button class="fchip' +
      (F.k === 'slope' ? ' sl-' + o.v : '') +
      (on ? ' on' : '') +
      (n ? '' : ' zero') +
      '" aria-pressed="' +
      on +
      '" data-a="rfF" data-g="' +
      F.k +
      '" data-v="' +
      esc(o.v) +
      '"' +
      (o.d ? ' title="' + esc(o.d) + '"' : '') +
      '><span aria-hidden="true">' +
      (on ? '☑' : '☐') +
      '</span> ' +
      esc(o.l) +
      (o.d && !F.flag ? ' <small>' + esc(o.d) + '</small>' : '') +
      ' <span class="count">' +
      n +
      '</span></button>'
    );
  };
  h +=
    '<details class="card fold ffold" data-k="rfilt"' +
    (nF ? ' open' : '') +
    '><summary>⚙️ Tous les filtres' +
    (nF
      ? ' <span class="chip good">' + nF + '</span>'
      : ' <span class="muted small">· signaux, tendance, comptes, risque, pays, secteur…</span>') +
    "</summary><p class=\"small muted\">Dans un même groupe, les cases cochées s'additionnent ; d'un groupe à l'autre, et entre signaux, elles se croisent. Le nombre de chaque case : les sociétés qu'elle retient, compte tenu des autres filtres.</p>";
  RF_SECTIONS.forEach(function (sec) {
    var idx = [];
    FS.forEach(function (F, j) {
      if (F.s === sec[0]) idx.push(j);
    });
    if (!idx.length) return;
    h +=
      '<div class="rfsec"><span class="slt">' +
      sec[1] +
      (sec[2] ? ' <span class="muted">· ' + sec[2] + '</span>' : '') +
      '</span>';
    if (sec[0] === 'sig')
      h +=
        '<div class="fchips">' +
        idx
          .map(function (j) {
            return chip(FS[j], FS[j].opts[0], j);
          })
          .join('') +
        '</div>';
    else
      idx.forEach(function (j) {
        var F = FS[j];
        h +=
          '<div class="rfrow"><span class="rft">' +
          esc(F.t) +
          '</span><div class="fchips">' +
          F.opts
            .map(function (o) {
              return chip(F, o, j);
            })
            .join('') +
          '</div></div>';
      });
    if (sec[0] === 'tech')
      h +=
        '<p class="small muted">🧪 Testés à 6 mois face à la moyenne des sociétés : golden cross 50/200 −0,6 point, death cross −1,6 (cours journaliers 2000-2026 ; pour une ligne 🎯, pas un signal de vente) ; RSI, MACD et Trend Template de Minervini : rien de plus que le classement une fois la hausse passée prise en compte (1997-2026). Seule la position au-dessus de la MM50 a été retenue (feu vert du 🎯). Bandes de Bollinger : pas testées. Ces filtres servent à regarder, pas à prévoir.</p>';
    h += '</div>';
  });
  h +=
    (sel.brk ? brkNote() : '') +
    (sel.bp ? bpNote() : '') +
    xpi(
      "Écart au plus haut : 2 à 10 % dessous, aussi bon qu'au plus haut sur 29 ans ; au-delà de 10 %, deux fois plus de chutes. Les sociétés ⛔ écartées n'apparaissent que si l'avis « Écartée » est coché, si l'on cherche un nom, ou par 🚀 et 📣."
    ) +
    '</details>';
  h +=
    '<details class="help"><summary>Légende</summary><ul class="plain small legend">' +
    '<li><b class="big">78</b> note /100 : 🟢 en tête, 🟡 solide, ⚪ moyenne, ⛔ écartée</li>' +
    '<li><span class="rb sl-strong">⬆⬆ +45 %</span> pente du canal sur 6 mois : ⬆⬆ forte (≥ +40 %), ⬆ moyenne, ↗ légère</li>' +
    '<li><span class="rb t-good">🔊 ×2,1</span> volumes des 10 dernières semaines / moyenne de l\'année</li>' +
    '<li><span class="rb t-good">📣 bond</span> semaine à +8 % ou plus avec 3 fois le volume habituel, ou 2 fois si elle fait un nouveau plus haut de l\'année (8 dernières semaines)</li>' +
    '<li><span class="rb t-good">🚩 drapeau</span> le bond 📣 a cassé un drapeau : hausse d\'au moins 30 % en 8 semaines, 2 à 6 semaines de repos, puis clôture au-dessus (+18 points à 6 mois sur 1997-2026, affichage seulement)</li>' +
    '<li><span class="rb t-good">📣 du jour</span> séance à +8 % ou plus sur au moins 5 fois le volume habituel, en tendance : repérée le soir même, email « 📣 Bond du jour » (+6,6 points à 6 mois sur 2000-2026, sociétés disparues comprises)</li>' +
    '<li><span class="rb t-good">🚀</span> nouveau plus haut après 6 mois de base (signal, hors note)</li>' +
    '<li><span class="rb t-bad">🐻 1,4 %</span> capital vendu à découvert par des fonds : à Paris, écartée du 🎯 (−11,6 pts à 6 mois sur 2013-2026) ; ailleurs signalée</li>' +
    '<li><span class="rb t-warn">⚡ 85 %/an</span> cours très volatil (≥ 80 % par an) : deux fois plus de chutes, écarté du 🎯</li>' +
    "<li><b>12 mois</b> hausse sur un an · <b>Plus haut</b> écart avec le plus haut d'un an</li>" +
    '<li>🎯 ✅ / ⏸ pour les sociétés du 🎯 : feu vert au-dessus de la moyenne 10 semaines, sinon en attente (règle testée) ; ailleurs ✅ ⏳ ⛔ : analyse technique classique</li></ul></details>';
  // barre de tri visible : critère + sens ; en-têtes du tableau cliquables sur grand écran
  h +=
    '<div class="rsort" role="group" aria-label="Trier"><label for="r-sort">Trier par</label><select id="r-sort" data-rf="sort">' +
    Object.keys(RSORT)
      .map(function (k) {
        return '<option value="' + k + '"' + (k === sk ? ' selected' : '') + '>' + RSORT[k][0] + '</option>';
      })
      .join('') +
    '</select>' +
    '<button class="ghost" data-a="rfDir" aria-label="Inverser l\'ordre" title="Inverser l\'ordre">' +
    (dir < 0 ? '↓ décroissant' : '↑ croissant') +
    '</button></div>';
  var th = function (k, label, cls) {
    var on = sk === k;
    return (
      '<th' +
      (cls ? ' class="' + cls + '"' : '') +
      '><button class="thsort' +
      (on ? ' on' : '') +
      '" data-a="rfSort" data-v="' +
      k +
      '">' +
      label +
      (on ? (dir < 0 ? ' ↓' : ' ↑') : '') +
      '</button></th>'
    );
  };
  h +=
    '<div class="tablewrap"><table class="grid cards rtab"><thead><tr>' +
    th('name', 'Société') +
    th('note', 'Note', 'num') +
    th('mom', '12 mois', 'num') +
    th('high', 'Plus haut', 'num') +
    '<th>Entrée</th></tr></thead><tbody>';
  var PK = pickSet();
  list.slice(0, S.limit).forEach(function (r) {
    var pl = r.plan,
      P = pl
        ? PLANS.filter(function (o) {
            return o[0] === pl.v;
          })[0]
        : null,
      F = pl && pl.f && ES.FIGURES[pl.f];
    var sc = rkSc(r),
      bd = [];
    if (r.out.length) bd.push('<span class="rb t-bad">⛔ ' + esc(cap1r(r.out[0]).split(' (')[0]) + '</span>');
    else {
      if (sc && r.slope6 != null)
        bd.push(
          '<span class="rb sl-' +
            sc +
            '" title="Pente du canal haussier sur 6 mois">' +
            SLOPE_TXT[sc][0] +
            ' ' +
            (r.slope6 >= 0 ? '+' : '') +
            r.slope6 +
            ' %</span>'
        );
      if (r.acc === 'good') bd.push('<span class="rb t-good" title="Comptes solides">📊</span>');
    }
    if (bondOf(r))
      bd.push(
        '<span class="rb t-good" title="' + bondTitle(bondOf(r)) + ', ' + bumpTxt(bondOf(r).w) + '">📣 bond</span>'
      );
    if (r.fd != null)
      bd.push('<span class="rb t-good" title="' + FLAG_TITLE + ', ' + bumpTxt(r.fd) + '">🚩 drapeau</span>');
    if (r.bj != null) bd.push('<span class="rb t-good" title="' + DAYB_TITLE + '">📣 du jour</span>');
    if (r.vx >= ES.VOL_SURGE)
      bd.push(
        '<span class="rb t-good" title="Volumes des 10 dernières semaines / moyenne de l\'année">🔊 ×' +
          String(r.vx).replace('.', ',') +
          '</span>'
      );
    if (rkBrk(r))
      bd.push(
        '<span class="rb t-good" title="Nouveau plus haut sur un an après 6 mois de base">🚀' +
          (r.brk ? ' ' + r.brk + ' sem.' : '') +
          '</span>'
      );
    if (r.vo != null && r.vo >= ES.VOL_WILD * 100)
      bd.push(
        '<span class="rb t-warn" title="Cours très volatil : deux fois plus de chutes, écarté du bouton 🎯">⚡ ' +
          r.vo +
          ' %/an</span>'
      );
    if (r.sh != null && r.sh >= ES.SHORT_MIN)
      bd.push(
        '<span class="rb ' +
          (ES.shortBlocks(r) ? 't-bad' : 't-warn') +
          '" title="Part du capital vendue à découvert par des fonds (positions publiées)">🐻 ' +
          String(r.sh).replace('.', ',') +
          ' %</span>'
      );
    if (r.pea === false) bd.push('<span class="rb t-warn">hors PEA</span>');
    if (r.dj != null)
      bd.push(
        '<span class="rb t-warn" title="Plus de 40 % sur la dernière séance : à vérifier">⚠️ ' +
          (r.dj > 0 ? '+' : '') +
          r.dj +
          ' % hier</span>'
      );
    var V = RV[r.v] || RV.mid;
    h +=
      '<tr class="rowlink" ' +
      rankOpenAttr(r) +
      ' data-from="rank" tabindex="0"><td class="c-name"><b>' +
      flag(r.country) +
      esc(r.name) +
      '</b><small>' +
      esc(r.sector || r.sym || '') +
      '</small>' +
      (bd.length ? '<span class="rbs">' + bd.join('') + '</span>' : '') +
      '</td>' +
      '<td class="num scorecell" data-l="Note"><span class="big nb-' +
      V[2] +
      '" title="' +
      esc(V[1]) +
      '">' +
      r.note +
      '</span></td>' +
      '<td class="num" data-l="12 mois">' +
      (r.mom != null
        ? '<span class="' +
          (r.mom >= 0 ? 'pos' : 'neg') +
          '">' +
          (r.mom >= 0 ? '+' : '−') +
          fmtInt(Math.abs(Math.round(r.mom))) +
          '\u00a0%</span>'
        : '<span class="muted">n.d.</span>') +
      '</td>' +
      '<td class="num" data-l="Plus haut">' +
      (r.ratio != null
        ? r.ratio >= 99.5
          ? '<span class="pos">au top</span>'
          : '<span>−' + Math.round(100 - r.ratio) + '\u00a0%</span>'
        : '<span class="muted">n.d.</span>') +
      '</td>' +
      '<td data-l="Entrée">' +
      (PK[r.key] && ES.pickEntry(r)
        ? '<span class="rplan" title="' +
          esc(ES.pickEntry(r).label) +
          '">🎯 ' +
          ES.pickEntry(r).icon +
          ' ' +
          esc(cap1r(ES.pickEntry(r).short)) +
          '</span>'
        : P
          ? '<span class="rplan" title="' + esc(P[1] + (F ? ' · ' + F[1] : '')) + '">' + esc(P[1]) + '</span>'
          : '') +
      '</td></tr>';
  });
  h += '</tbody></table></div>';
  if (!list.length)
    h += '<p class="muted pad">Aucune société ne correspond.' + (q ? '' : ' Retirez un filtre.') + '</p>';
  if (list.length > S.limit)
    h +=
      '<p class="pad"><button class="ghost" data-a="more">Afficher ' +
      Math.min(100, list.length - S.limit) +
      ' de plus (' +
      list.length +
      ' au total)</button></p>';
  if (q && q.trim().length >= 2) {
    var shown = {};
    list.forEach(function (r) {
      if (r.isin) shown[r.isin] = 1;
      if (r.sym) shown['@' + r.sym] = 1;
    });
    h += coSearch(f.q, shown, 20);
  }
  h +=
    '<p class="small muted pad">Barème ' +
    esc(R.version) +
    ' depuis le ' +
    shortDate(R.since) +
    ' · cours du catalogue du ' +
    shortDate(R.coDate || R.today) +
    ". À étudier, pas un ordre d'achat.</p></details>";
  h +=
    '<p class="foot pad">Résultats automatiques de règles statistiques appliquées à des données publiques : ni conseil en ' +
    'investissement, ni recommandation personnalisée. Les performances passées ne préjugent pas des performances futures ; ' +
    "l'auteur peut détenir des titres cités.</p>";
  return h;
}
function vInsRank() {
  var f = S.filters,
    keys = Object.keys(S.inst).filter(function (i) {
      return !S.inst[i].benchmark;
    });
  if (!keys.length) return emptyState();
  var from7 = ES.addDays(S.today, -7),
    ready = 0,
    recent = 0,
    withBuys = 0,
    topN = 0;
  keys.forEach(function (i) {
    var c = S.computed[i];
    if (c.dec.send) ready++;
    if (c.score.buys.length) withBuys++;
    if (c.score.buys.length && c.score.total >= S.cfg.alerts.minScore && c.uni.status === 'retenu') topN++;
    if (
      c.score.buys.some(function (t) {
        return ES.availDate(t) >= from7;
      })
    )
      recent++;
  });
  var srcs = Object.keys(S.src).map(function (n) {
    return srcState(S.src[n]);
  });
  var srcBad = srcs.filter(function (s) {
    return s.k === 'bad';
  }).length;
  var q = ES.norm(f.q),
    W = S.cfg.weights.insiders;
  var QUICK = {
    buys: [
      'Avec achats de dirigeants',
      function (c) {
        return c.score.buys.length > 0;
      },
    ],
    deep: [
      'Décote ≥ ' + W.discountBigPct + ' %',
      function (c) {
        return c.score.discount && c.score.discount.pct >= W.discountBigPct;
      },
    ],
    dg30: [
      'DG/DAF < ' + ((S.cfg.selection || {}).recentDays || 30) + ' jours',
      function (c, i) {
        var g = dgInfo(i);
        return !!(g && g.recent);
      },
    ],
    conv3: [
      'Convergence ≥ 3 sur 5',
      function (c, i) {
        var v = convOf(i);
        return !!(v && v.n >= 3);
      },
    ],
    secTrend: [
      '🔥 Secteur en tendance',
      function (c, i) {
        var t = secTrendOf(i);
        return !!(t && (t.trending || t.emerging));
      },
    ],
    cycUp: [
      '🔄 Porté par le cycle',
      function (c, i) {
        var f = cycOf(i);
        return !!(f && f.fit === 'up');
      },
    ],
    liq: [
      '💧 Liquide (≥ 1 M€/jour)',
      function (c, i) {
        var q = liqOf(i);
        return !!(q && q.tone === 'good');
      },
    ],
    fs8: [
      'F-score 8 ou 9',
      function (c, i) {
        var a = S.inst[i] && S.inst[i].accounts;
        return !!(a && a.fscore && !a.fscore.na && a.fscore.f9 >= 8);
      },
    ],
    ivCheap: [
      '💎 Sous sa valeur intrinsèque',
      function (c, i) {
        return ES.valueCheap(S.inst[i] && S.inst[i].value);
      },
    ],
    belowBook: [
      '📘 Sous sa valeur comptable',
      function (c, i) {
        var v = S.inst[i] && S.inst[i].value;
        return !!(v && !v.na && !v.negEquity && v.pb != null && v.pb < 1);
      },
    ],
    all: [
      'Tous les titres',
      function () {
        return true;
      },
    ],
  };
  var qsel = (Array.isArray(f.quick) ? f.quick : [f.quick || 'buys']).filter(function (k) {
    return QUICK[k] && k !== 'all';
  });
  var qf = function (c, i) {
    return qsel.every(function (k) {
      return QUICK[k][1](c, i);
    });
  };
  var list = keys.filter(function (i) {
    var x = S.inst[i],
      c = S.computed[i];
    if (q && ES.norm([x.name, x.isin, x.ticker].join(' ')).indexOf(q) < 0) return false;
    if (x.secondary && !q) return false; // ligne secondaire sans cours : seulement par la recherche
    if (f.country && x.country !== f.country) return false;
    if (f.sector && secOf(x) !== f.sector) return false;
    if (f.advice && (!c.score.buys.length || adviceOf(i).key !== f.advice)) return false;
    if (f.figures && f.figures.length && f.figures.indexOf(figOf(i)) < 0) return false;
    if (f.plans && f.plans.length && f.plans.indexOf(planVerdict(i)) < 0) return false;
    if (f.timing && f.timing.length && !timingOk(i, f.timing)) return false;
    return qf(c, i);
  });
  var dv = function (i) {
    var d = S.computed[i].score.discount;
    return d ? d.pct : -999;
  };
  var mv = function (i) {
    var v = S.inst[i] && S.inst[i].value;
    return v && v.marginPct != null ? v.marginPct : -9999;
  };
  var AVR = { priority: 0, watch: 1, wait: 2, avoid: 3 },
    av = function (i) {
      var a = adviceOf(i);
      return a && AVR[a.key] != null ? AVR[a.key] : 4;
    };
  var sorters = {
    advice: function (a, b) {
      return av(a) - av(b) || S.computed[b].score.total - S.computed[a].score.total;
    },
    discount: function (a, b) {
      return dv(b) - dv(a) || S.computed[b].score.total - S.computed[a].score.total;
    },
    value: function (a, b) {
      return mv(b) - mv(a) || S.computed[b].score.total - S.computed[a].score.total;
    },
    score: function (a, b) {
      return S.computed[b].score.total - S.computed[a].score.total;
    },
    event: function (a, b) {
      return (S.computed[b].score.lastEventDate || '') < (S.computed[a].score.lastEventDate || '') ? -1 : 1;
    },
    name: function (a, b) {
      return (S.inst[a].name || a).localeCompare(S.inst[b].name || b, 'fr');
    },
  };
  list.sort(sorters[f.sort] || sorters.advice);
  var ctry = {},
    secs = {};
  keys.forEach(function (i) {
    if (S.inst[i].country) ctry[S.inst[i].country] = 1;
    var sc = secOf(S.inst[i]);
    if (sc && qf(S.computed[i], i)) secs[sc] = (secs[sc] || 0) + 1;
  });
  var h =
    '<section class="hero"><h2>Où les dirigeants achètent-ils ?</h2>' +
    (rankData()
      ? '<p class="small">Ancien classement, fondé sur les achats de dirigeants : conservé pour comparaison jusqu\'à la revue du 31/01/2027. La sélection du lundi vient du classement tendance + comptes.</p>'
      : '') +
    '<p><button type="button" class="linkbtn" data-a="guide">📖 Lire une fiche en 30 s</button> · <button type="button" class="linkbtn" data-a="proof">Méthode et résultats →</button></p></section>';
  h +=
    '<section class="summary">' +
    (S.cfg.alerts.buyEmails === false
      ? stat(
          'Très forts ★★★★',
          String(topN),
          topN ? 'note ≥ ' + ES.note(S.cfg.alerts.minScore, S.cfg) : "aucun aujourd'hui",
          'classement',
          topN ? 'good' : ''
        )
      : stat(
          'Alertes prêtes',
          String(ready),
          ready ? 'à regarder en priorité' : "aucune aujourd'hui",
          'alertes',
          ready ? 'good' : ''
        )) +
    stat(
      'Achats cette semaine',
      String(recent),
      withBuys + ' sur ' + S.cfg.insiders.windowMonths + ' mois',
      'inities'
    ) +
    '</section>' +
    (srcBad
      ? '<p class="mood mood-fear"><b>⚠️ ' +
        srcBad +
        ' source(s) de données en échec</b> — détail dans Aide → État des données.</p>'
      : '');
  var mood = S.snapshot && S.snapshot.market && S.snapshot.market.mood;
  if (mood && (mood.key === 'fear' || mood.key === 'greed'))
    h +=
      '<p class="mood mood-' +
      esc(mood.key) +
      '"><b>' +
      mood.icon +
      ' Humeur du marché : ' +
      esc(mood.label) +
      '</b> — ' +
      esc(mood.text) +
      '</p>';
  if (!S.cycle && !S.secLoaded) loadSectors();
  h += cycleCard(true);
  h += selectionCard();
  h +=
    '<div class="segs" role="group" aria-label="Filtres rapides">' +
    Object.keys(QUICK)
      .map(function (k) {
        // nombre de résultats si l'on coche ce filtre, en plus de ceux déjà cochés (jamais « 15 » puis une liste vide)
        var others = qsel.filter(function (o) {
          return o !== k;
        });
        var n =
          k === 'all'
            ? keys.length
            : keys.filter(function (i) {
                var c = S.computed[i];
                return (
                  QUICK[k][1](c, i) &&
                  others.every(function (o) {
                    return QUICK[o][1](c, i);
                  })
                );
              }).length;
        var on = k === 'all' ? !qsel.length : qsel.indexOf(k) > -1;
        return (
          '<button class="' +
          (on ? 'on' : '') +
          '" aria-pressed="' +
          on +
          '" data-a="quick" data-v="' +
          k +
          '">' +
          (k === 'all' ? '' : '<span class="box" aria-hidden="true">' + (on ? '☑' : '☐') + '</span> ') +
          QUICK[k][0] +
          ' <span class="count">' +
          n +
          '</span></button>'
        );
      })
      .join('') +
    '</div>';
  var nSel = (f.country ? 1 : 0) + (f.sector ? 1 : 0) + (f.advice ? 1 : 0) + (f.sort && f.sort !== 'advice' ? 1 : 0);
  h +=
    '<div class="toolbar"><input id="f-q" type="search" placeholder="Rechercher une société" value="' +
    esc(f.q) +
    '" data-f="q" aria-label="Rechercher"></div>' +
    '<details class="card fold ffold" data-k="fsel"' +
    (nSel ? ' open' : '') +
    '><summary>Pays, secteur, avis, tri' +
    (nSel ? ' <span class="chip good">' + nSel + '</span>' : '') +
    '</summary><div class="toolbar">' +
    '<select id="f-country" data-f="country" aria-label="Pays"><option value="">Tous les pays</option>' +
    Object.keys(ctry)
      .sort()
      .map(function (c) {
        return (
          '<option value="' +
          c +
          '"' +
          (f.country === c ? ' selected' : '') +
          '>' +
          flagTxt(c) +
          (COUNTRIES[c] || c) +
          '</option>'
        );
      })
      .join('') +
    '</select>' +
    '<select id="f-sector" data-f="sector" aria-label="Secteur"><option value="">Tous les secteurs</option>' +
    Object.keys(secs)
      .sort(function (a, b) {
        return a.localeCompare(b, 'fr');
      })
      .map(function (c) {
        return (
          '<option value="' +
          esc(c) +
          '"' +
          (f.sector === c ? ' selected' : '') +
          '>' +
          esc(c) +
          ' (' +
          secs[c] +
          ')</option>'
        );
      })
      .join('') +
    '</select>' +
    (function () {
      var AV = [
          ['priority', '🟢 À étudier en priorité'],
          ['watch', '🟡 À surveiller'],
          ['avoid', "🔴 Éviter pour l'instant"],
          ['wait', '⚪ Attendre'],
        ],
        cnt = {};
      keys.forEach(function (i) {
        var c = S.computed[i];
        if (c.score.buys.length && qf(c, i)) {
          var k = adviceOf(i).key;
          cnt[k] = (cnt[k] || 0) + 1;
        }
      });
      return (
        '<select id="f-advice" data-f="advice" aria-label="Avis"><option value="">Tous les avis</option>' +
        AV.map(function (o) {
          return (
            '<option value="' +
            o[0] +
            '"' +
            (f.advice === o[0] ? ' selected' : '') +
            '>' +
            o[1] +
            ' (' +
            (cnt[o[0]] || 0) +
            ')</option>'
          );
        }).join('') +
        '</select>'
      );
    })() +
    '<select id="f-sort" data-f="sort" aria-label="Tri">' +
    [
      ['advice', "Trier par avis (🟢 d'abord)"],
      ['discount', 'Trier par décote'],
      ['value', 'Trier par marge de sécurité'],
      ['score', 'Trier par note'],
      ['event', 'Trier par date'],
      ['name', 'Trier par nom'],
    ]
      .map(function (o) {
        return (
          '<option value="' + o[0] + '"' + ((f.sort || 'advice') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'
        );
      })
      .join('') +
    '</select></div></details>';
  h += (function () {
    var cf = {},
      cp = {},
      ct = {},
      any = false,
      seen = 0;
    keys.forEach(function (i) {
      if (!qf(S.computed[i], i)) return;
      seen++;
      var k = figOf(i),
        v = planVerdict(i);
      if (k) {
        cf[k] = (cf[k] || 0) + 1;
        any = true;
      }
      if (v) cp[v] = (cp[v] || 0) + 1;
      var pl = planFor(i);
      if (pl)
        TIMING.forEach(function (t) {
          if (t[2](pl)) ct[t[0]] = (ct[t[0]] || 0) + 1;
        });
    });
    if (!any) {
      if (!seen) return ''; // aucune société avec ces filtres : rien à annoncer
      if (S.mode === 'remote' && !S.detailLoaded)
        return (
          '<details class="card fold ffold" data-k="ffilters" open><summary>Tendance et plan d\'entrée</summary><p class="small">' +
          (S.detailLoading
            ? 'Calcul des tendances à partir des cours… (quelques secondes)'
            : "Les tendances (canal haussier, canal baissier, biseau…) et les plans d'entrée seront calculés automatiquement dès ce soir. Pour les obtenir tout de suite, je les calcule à partir des cours :") +
          '</p>' +
          (S.detailLoading
            ? ''
            : '<button class="primary" data-a="figLoad">Calculer les tendances maintenant</button>') +
          '</details>'
        );
      return '<p class="muted small">Tendances indisponibles : cours non chargés pour ces sociétés.</p>';
    }
    var chip = function (act, k, txt, n, on, tone) {
      return (
        '<button class="fchip ' +
        (tone || '') +
        (on ? ' on' : '') +
        '" aria-pressed="' +
        on +
        '" data-a="' +
        act +
        '" data-v="' +
        k +
        '"><span aria-hidden="true">' +
        (on ? '☑' : '☐') +
        '</span> ' +
        txt +
        ' <span class="count">' +
        (n || 0) +
        '</span></button>'
      );
    };
    var nf = (f.figures || []).length + (f.plans || []).length + (f.timing || []).length;
    return (
      '<details class="card fold ffold" data-k="ffilters"' +
      (nf ? ' open' : '') +
      "><summary>Tendance et plan d'entrée" +
      (nf ? ' <span class="chip good">' + nf + ' filtre' + (nf > 1 ? 's' : '') + '</span>' : '') +
      '</summary>' +
      '<div class="fchips">' +
      Object.keys(ES.FIGURES)
        .map(function (k) {
          var F = ES.FIGURES[k];
          return chip('figT', k, F[0] + ' ' + F[1], cf[k], (f.figures || []).indexOf(k) > -1, F[2]);
        })
        .join('') +
      '</div>' +
      '<div class="fchips">' +
      PLANS.map(function (o) {
        return chip('planT', o[0], o[1], cp[o[0]], (f.plans || []).indexOf(o[0]) > -1);
      }).join('') +
      '</div>' +
      '<p class="small fgrp">⏱️ Repères de timing <span class="muted">(cumulables : tous doivent être vrais)</span></p><div class="fchips">' +
      TIMING.map(function (t) {
        return chip('timT', t[0], t[1], ct[t[0]], (f.timing || []).indexOf(t[0]) > -1, 'good').replace(
          '<button ',
          '<button title="' + esc(t[3]) + '" '
        );
      }).join('') +
      '</div>' +
      xpi(
        "Une société est gardée si elle correspond à l'une des tendances cochées <b>et</b> à l'un des plans cochés <b>et</b> à tous les repères de timing cochés. Les repères de timing servent à choisir le moment d'entrée sur un dossier déjà bon, pas à choisir la société ; leur effet est mesuré dans le journal de bord."
      ) +
      (nf ? '<button class="link" data-a="fClear">Tout décocher</button>' : '') +
      '</details>'
    );
  })();
  h +=
    '<details class="help"><summary>Comment lire ce tableau ?</summary><ul class="plain">' +
    '<li><b>Feux</b> : 👔 dirigeants · 💎 valeur · 📊 comptes · 📈 tendance · 🔥 secteur · 🔄 cycle · 💧 liquidité · 🧭 moment d\'achat. <span class="t-good">●</span> favorable, <span class="t-mid">●</span> à surveiller, <span class="t-bad">●</span> défavorable, gris : inconnu ou simple repère (🔄 cycle : sans effet mesuré).</li>' +
    '<li><b>Décote</b> : de combien le prix payé par le dirigeant était sous le plus haut des 52 semaines. <span class="disc deep">−40 % et plus</span> <span class="disc mid">−25 à −40 %</span> <span class="disc low">moins de −25 %</span></li>' +
    "<li><b>Prix payé / cours</b> : sur la barre des 52 dernières semaines (plus bas à gauche, plus haut à droite), ○ = prix payé par le dirigeant, ■ = cours actuel. Carré à droite du rond : le cours a monté depuis l'achat.</li>" +
    "<li><b>Depuis l'achat</b> : évolution du cours depuis le prix payé.</li>" +
    '<li><b>Note /100</b> : force du signal (initiés, rachats, résultats, tendance). Très fort à partir de ' +
    ES.note(S.cfg.alerts.minScore, S.cfg) +
    ". L'avis, lui, tient compte des risques.</li>" +
    '<li><b>Attention</b> : une forte décote ne garantit pas le point bas. En 2026, le DG de Rheinmetall a acheté à −21 %, −37 % et −42 % avant de nouvelles baisses ; seul son achat à −52 %, au plus bas, a rapporté rapidement.</li></ul></details>';
  h +=
    '<div class="tablewrap"><table class="grid cards"><thead><tr><th>Société</th><th>Décote</th><th>Prix payé <span class="lg-dot">○</span> / cours <span class="lg-sq">■</span></th><th class="num">Depuis l\'achat</th><th class="num">Note</th><th>Avis</th></tr></thead><tbody>';
  list.slice(0, S.limit).forEach(function (i) {
    var x = S.inst[i],
      c = S.computed[i],
      d = c.score.discount,
      r = d && (S.refs[i] || {})[d.id];
    var who = d
      ? 'payé ' +
        fmtN(d.paid) +
        ' le ' +
        shortDate(d.date) +
        ' · ' +
        esc(shortName(d.person)) +
        (d.ceo ? ' (DG/DAF)' : '')
      : c.score.buys.length
        ? c.score.buys.length + ' achat(s), cours indisponibles'
        : 'aucun achat récent';
    h +=
      '<tr class="rowlink" data-a="open" data-i="' +
      i +
      '" tabindex="0"><td class="c-name"><b>' +
      flag(x.country) +
      esc(x.name || i) +
      '</b><small>' +
      esc([x.ticker, secOf(x)].filter(Boolean).join(' · ') || i) +
      '</small>' +
      feuxHtml(i) +
      '</td>' +
      '<td data-l="Décote">' +
      discPill(d) +
      '<small>' +
      who +
      '</small></td>' +
      '<td data-l="Payé ○ / cours ■">' +
      rangeBar(
        r && r.today && r.today.paidPos52 != null ? r.today.paidPos52 : d && d.pos52,
        r && r.today ? r.today.currentPos52 : null
      ) +
      '</td>' +
      '<td class="num" data-l="Depuis l\'achat">' +
      (r && r.available && !r.outOfRange
        ? '<span class="' + (r.currentVsPaidPct >= 0 ? 'pos' : 'neg') + '">' + pct(r.currentVsPaidPct) + '</span>'
        : '<span class="muted">n.d.</span>') +
      '</td>' +
      '<td class="num scorecell" data-l="Note">' +
      (c.score.buys.length ? starsHtml(c.score.total) : '') +
      '<span class="big">' +
      ES.note(c.score.total, S.cfg) +
      '</span></td>' +
      '<td data-l="Avis">' +
      (c.score.buys.length ? advBadge(adviceOf(i)) + dgChip(i) : statusChip(i)) +
      '</td></tr>';
  });
  h += '</tbody></table></div>';
  if (!list.length) h += '<p class="muted pad">Aucune société ne correspond. Essayez « Tous les titres ».</p>';
  if (list.length > S.limit)
    h +=
      '<p class="pad"><button class="ghost" data-a="more">Afficher ' +
      Math.min(100, list.length - S.limit) +
      ' de plus (' +
      list.length +
      ' au total)</button></p>';
  // une recherche porte aussi sur toutes les sociétés cotées, même sans achat de dirigeant (TotalEnergies, Vusion…)
  if (f.q && f.q.trim().length >= 2) {
    var shown = {};
    list.forEach(function (i) {
      shown[i] = 1;
    });
    h += coSearch(f.q, shown, 20);
  }
  return h;
}
function stat(label, big, small, view, kind) {
  return (
    '<button class="stat ' +
    (kind || '') +
    '" data-a="view" data-v="' +
    view +
    '"><span class="lbl">' +
    label +
    '</span><span class="val">' +
    big +
    '</span><span class="sub">' +
    small +
    '</span></button>'
  );
}
function emptyState() {
  return '<div class="empty"><h2>Aucun titre pour l\'instant</h2><p>Les données du jour ne contiennent encore aucune déclaration. Revenez après le passage du soir.</p></div>';
}
