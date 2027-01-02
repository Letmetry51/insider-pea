/* Euro Signal — interface : achats des dirigeants, alertes, sources, aide, fiche dirigeant.
   Scripts classiques chargés dans l'ordre par euro-signal.html (fonctions partagées entre fichiers) ; dépend de ES (euro_signal/core.js). */
'use strict';
/* ----- Univers ----- */
function vUnivers() {
  var keys = Object.keys(S.inst).filter(function (i) {
      return !S.inst[i].benchmark;
    }),
    groups = { retenu: [], a_examiner: [], rejete: [] };
  keys.forEach(function (i) {
    groups[S.computed[i].uni.status].push(i);
  });
  var u = S.cfg.universe;
  var h =
    '<h2 class="vt">Univers</h2><p class="lead">Seuils de départ (configurables, non validés scientifiquement) : liquidité moyenne ≥ ' +
    ES.fmtEur(u.minAdv20Eur) +
    ' par jour sur 20 séances, au moins ' +
    u.minSessions +
    ' séances, dernier cours de moins de ' +
    u.maxStaleBusinessDays +
    ' jours ouvrés, volatilité annualisée ≤ ' +
    u.maxAnnualVolPct +
    " %, pas de suspension ni de variation anormale. L'univers contient uniquement ce que vous avez importé : ce n'est pas une couverture exhaustive du marché.</p>";
  h +=
    '<div class="segs" role="tablist">' +
    [
      ['retenu', 'Retenus'],
      ['a_examiner', 'À examiner'],
      ['rejete', 'Rejetés'],
    ]
      .map(function (g) {
        return (
          '<button role="tab" class="' +
          (S.uniFilter === g[0] ? 'on' : '') +
          '" data-a="uni" data-v="' +
          g[0] +
          '">' +
          g[1] +
          ' <span class="count">' +
          groups[g[0]].length +
          '</span></button>'
        );
      })
      .join('') +
    '</div>';
  var list = groups[S.uniFilter];
  if (!list.length) return h + '<p class="muted pad">Aucun titre dans cette catégorie.</p>';
  h +=
    '<div class="tablewrap"><table class="grid"><thead><tr><th>Société</th><th class="hide-s">Domicile · place</th><th class="num">Séances</th><th class="num">Liquidité 20 j</th><th class="hide-s">Dernier cours</th><th>Motifs</th></tr></thead><tbody>';
  list
    .sort(function (a, b) {
      return (S.inst[a].name || a).localeCompare(S.inst[b].name || b, 'fr');
    })
    .slice(0, 500)
    .forEach(function (i) {
      var x = S.inst[i],
        s = x.stats || {},
        c = S.computed[i];
      h +=
        '<tr class="rowlink" data-a="open" data-i="' +
        i +
        '" tabindex="0"><td><b>' +
        esc(x.name || i) +
        '</b><small>' +
        esc(i) +
        '</small></td><td class="hide-s">' +
        esc((x.country || '?') + ' · ' + (x.venue || '?')) +
        '</td><td class="num">' +
        (s.sessions || 0) +
        '</td><td class="num">' +
        (s.adv20Eur != null ? ES.fmtEur(s.adv20Eur) : 'n.d.') +
        '</td><td class="hide-s">' +
        (s.lastDate || '—') +
        '</td><td class="reasons">' +
        (c.uni.reasons.length
          ? c.uni.reasons.map(esc).join('<br>')
          : '<span class="muted">Tous les contrôles passés</span>') +
        '</td></tr>';
    });
  return h + '</tbody></table></div>';
}

/* ----- Alertes ----- */
/** Positions et plans surveillés depuis ce navigateur (rien n'est publié : la liste vit sur cet appareil). */
function mySuivis() {
  var pos = [],
    wat = [];
  try {
    for (var k = 0; k < window.localStorage.length; k++) {
      var key = window.localStorage.key(k),
        m = /^es\.(open|watch)\.([A-Z0-9][A-Z0-9.&-]{1,24})$/.exec(key || '');
      if (m && window.localStorage.getItem(key))
        (m[1] === 'open' ? pos : wat).push([m[2], window.localStorage.getItem(key)]);
    }
  } catch (e) {}
  var row = function (x, extra) {
    var es = ES.isValidIsin(x[0]),
      rk = es ? null : rankOf(null, x[0]),
      n = (S.inst[x[0]] || rk || {}).name || x[0],
      go = es
        ? 'data-a="open" data-i="' + esc(x[0]) + '"'
        : 'data-a="secCo" data-v="' + esc(x[0]) + '" data-from="rank"';
    return (
      '<li><div><button class="linkbtn suivn" ' +
      go +
      '><b>' +
      esc(n) +
      '</b> ›</button><small>' +
      extra +
      '</small></div>' +
      (x.btn ? '<span class="row-btn">' + x.btn + '</span>' : '') +
      '</li>'
    );
  };
  var h = '<section class="card"><h3>🔔 Mes suivis</h3>';
  h +=
    '<p class="small"><b>Plans d\'entrée surveillés</b></p>' +
    (wat.length
      ? // « Ne plus surveiller » prépare un email vers votre propre boîte : la case d'adresse doit être là (14/12/2026)
        '<div class="watch"><div class="row"><input id="watch-email" type="email" autocomplete="email" value="' +
        esc(S.email || '') +
        '" placeholder="vous@gmail.com" aria-label="Votre adresse Gmail"></div>' +
        '<p class="muted small">Votre adresse Gmail, pour « Ne plus surveiller » : jamais enregistrée, à saisir à chaque visite.</p></div>' +
        '<ul class="evs">' +
        wat
          .map(function (x) {
            x.btn = ' <button class="small" data-a="watchOff" data-i="' + esc(x[0]) + '">Ne plus surveiller</button>';
            return row(
              x,
              'surveillé depuis le ' + shortDate(x[1]) + (manPlan(x[0]) ? ' · ✏️ plan ajusté à la main' : '')
            );
          })
          .join('') +
        '</ul>'
      : '<p class="muted small">Aucun depuis cet appareil.</p>');
  h +=
    '<p class="small"><b>Positions suivies pour la revente</b></p>' +
    (pos.length
      ? '<ul class="evs">' +
        pos
          .map(function (x) {
            return row(x, "bouton « Je l'ai vendu » dans la fiche pour arrêter");
          })
          .join('') +
        '</ul>'
      : '<p class="muted small">Aucune depuis cet appareil.</p>');
  h +=
    '<p class="foot">Vos suivis ne sont jamais publiés : ils partent par email vers votre propre boîte, que le calcul du soir lit. Cette liste ne montre donc que ceux faits depuis ce téléphone ou ce navigateur. Pour arrêter un suivi fait ailleurs : ouvrez la fiche de la société et touchez « Ne plus surveiller » (ou « Je l\'ai vendu »), ou envoyez-vous un email dont l\'objet est <code>[Euro Signal] Ne plus surveiller</code> suivi du code ISIN.</p></section>';
  return h;
}
function vAlertesAuto() {
  var mailReady = S.snapshot && S.snapshot.mail && S.snapshot.mail.ready;
  var det = function (title, body, k) {
    return '<details class="fsscale more" data-k="' + k + '"><summary>' + title + '</summary>' + body + '</details>';
  };
  var h =
    '<h2 class="vt">Alertes</h2>' +
    mySuivis() +
    (function () {
      var t1 = trackBox(),
        t2 = trackBox('value');
      return t1 || t2
        ? '<section class="card"><h3>📬 Que sont devenues les sélections ?</h3>' +
            (t1 ? '<p class="small"><b>🎯 Momentum</b></p>' + t1 : '') +
            (t2 ? '<p class="small"><b>💎 Valeur</b></p>' + t2 : '') +
            sigBox() +
            '<p class="foot">Résultat réel des sociétés proposées chaque semaine, comparé à l\'indice, figé à 3 et 6 mois.</p></section>'
        : '';
    })();
  h +=
    '<section class="card"><h3>📧 Emails automatiques</h3>' +
    (mailReady
      ? ''
      : '<p class="note warn">Gmail n\'est pas configuré : rien ne part, les emails sont seulement simulés.</p>') +
    '<ul class="plain"><li>📋 <b>Lundi</b> : la sélection de la semaine (4 🎯 + 1 📣 démarrage sur bond + 2 💎, ✅ feu vert ou ⏸️ en attente). Si les cours du soir manquent (calcul lancé trop tard par GitHub), elle attend : le calcul est relancé au petit matin et elle part avant l\'ouverture des bourses ; si les données restent incomplètes, elle part le vendredi au plus tard, avec la raison en tête de l\'email.</li>' +
    "<li>🧾 <b>Ordres de la semaine</b> (le même soir, à vous seul, Gmail configuré) : pour chaque ligne à acheter, sa part en % de votre enveloppe de la semaine (70 % pour le 🎯 et le 📣, 30 % pour le 💎, lignes égales), un prix limite au dernier cours + 2 % valable jusqu'au vendredi et le seuil de protection (70 % du prix payé) ; la vente reste à la main quand l'email du seuil arrive, un ordre stop posé chez le courtier ayant coûté 1,1 point par an sur 25 ans (réglage « ordres.stopCourtier » pour le choisir quand même, avec un rappel après chaque dividende : Euronext annule alors les ordres en attente). Les lignes déjà achetées (« Je l'ai acheté ») sont retirées et les ventes dues (6 mois, protection franchie) rappelées. Euro Signal ne passe aucun ordre.</li>" +
    '<li>🎯 <b>Feu vert</b> : une société ⏸️ du 🎯 redevient achetable (un email par société sur 30 jours au plus).</li>' +
    '<li>📣 <b>Démarrage</b> : en cours de semaine, une société remplit toutes les conditions de la place 📣 de la sélection (un email par société sur 30 jours au plus).</li>' +
    "<li>📣 <b>Bond du jour</b> : le soir d'une séance à +8 % ou plus sur au moins 5 fois le volume habituel (4 fois du 14 au 22/11/2026), en tendance, pour une société aux conditions de la place 📣 : l'acheter le lendemain plutôt qu'attendre le lundi suivant (un email par société sur 30 jours, pas pour une société déjà dans la sélection ; 3 au plus par soir, les meilleures notes d'abord ; les autres repassent le lendemain comme bond de la veille, si de meilleures ne les devancent pas). L'email donne la distance au plus bas d'un an, chiffres revérifiés sans biais du survivant le 22/11/2026 (EODHD, sociétés disparues comprises, au moins 3 M€ par jour à la date) : +6,6 points à 6 mois en moyenne ; au-delà de +60 % du plus bas, +5 points, +1 en dessous. Le seuil de 4 fois, retenu le 14/11/2026 sur les seules sociétés encore cotées, ne tenait pas sur ces données (−2 points entre 4 et 5 fois) : revenu à 5 fois le 22/11/2026.</li>" +
    "<li>📉 <b>Après « Je l'ai acheté »</b> : chaque tranche de −10 %, la protection à −30 %, le rappel des 6 mois (garder ou vendre).</li>" +
    "<li>🔔 <b>Après « Surveiller »</b> : le cours entre dans la zone d'achat, casse sa résistance ou passe sous le stop ; avec un plan ✏️ ajusté à la main, vos propres niveaux.</li>" +
    "<li>⚠️ <b>Krach</b> : quand l'alerte s'allume (marché à −20 % sur un an), puis quand elle s'éteint (retour au-dessus de −15 %).</li>" +
    "<li>🔎 <b>Auto-surveillance</b> : si le suivi réel sort nettement de la fourchette d'une méthode qui marche, ou si l'étude du soir faiblit (un email par mois au plus ; l'étude, rejouée sur 1998-2026, aurait alerté 65 % des semaines de 2009-2017, quand la méthode faisait +21 points par an : signal à surveiller, pas une preuve).</li>" +
    '<li>📊 <b>Bilan</b> chaque trimestre · 🧭 <b>point de revue</b> le 31/01/2027 · 💡 <b>piste confirmée</b> (révisions des analystes).</li>' +
    '<li>🛠️ <b>Technique</b> : seulement si un contrôle du soir échoue.</li></ul>' +
    "<p class=\"foot\">Un email refusé par Gmail repart les soirs suivants (3 jours pour un signal, 10 pour un bilan), jamais en double. Plus d'email sur les achats de dirigeants ni de « barème ajusté » : c'est l'ancienne méthode, pas meilleure que le hasard. Les déclarations restent consultables dans l'onglet Achats.</p></section>";
  var log = Object.keys(S.alerts)
    .map(function (k) {
      return S.alerts[k];
    })
    .sort(function (x, y) {
      return (x.createdAt || '') < (y.createdAt || '') ? 1 : -1;
    });
  h +=
    '<section class="card"><h3>Journal des emails <span class="muted">· ' +
    log.length +
    '</span></h3>' +
    det(
      'Voir le journal',
      log.length
        ? '<div class="tablewrap"><table class="grid"><thead><tr><th>Date</th><th class="hide-s">Société</th><th>Objet</th><th>Statut</th></tr></thead><tbody>' +
            log
              .slice(0, 200)
              .map(function (x) {
                var st = ALERT_STATUS[x.status] || [x.status, 'neutral'];
                return (
                  '<tr><td>' +
                  esc(shortDate(String(x.createdAt || '').slice(0, 10))) +
                  '</td><td class="hide-s">' +
                  esc(x.name || x.isin) +
                  '</td><td>' +
                  esc(String(x.subject || '').replace(/^\[Euro Signal\] /, '')) +
                  (x.error ? '<small class="neg">' + esc(x.error) + '</small>' : '') +
                  '</td><td><span class="chip ' +
                  st[1] +
                  '">' +
                  st[0] +
                  '</span></td></tr>'
                );
              })
              .join('') +
            '</tbody></table></div><p class="foot">« Non confirmé » : peut-être parti, jamais renvoyé automatiquement (vérifiez vos Envoyés). « Échec » : rien n\'est parti, nouvel essai au prochain calcul.</p>'
        : '<p class="muted">Aucun email pour l\'instant.</p>',
      'al-log'
    ) +
    '</section>';
  return h;
}
/* ----- Sources ----- */
function srcState(s) {
  if (!s) return { k: 'neutral', t: 'Jamais collectée' };
  if (s.status === 'absent') return { k: 'neutral', t: 'Non configurée' };
  if (s.status === 'echec') return { k: 'bad', t: 'En échec' };
  if (s.status === 'partiel') return { k: 'warn', t: 'Partielle' };
  if (!s.lastSuccess) return { k: 'neutral', t: 'Jamais collectée' };
  var age = ES.daysBetween(s.lastSuccess, S.today);
  return age <= S.cfg.sources.maxRegistryAgeDays
    ? { k: 'good', t: 'À jour (' + age + ' j)' }
    : { k: 'warn', t: 'En retard (' + age + ' j)' };
}
function vSources() {
  var h =
    '<h2 class="vt">Sources de données</h2><p class="lead">État de chaque source. Une source en échec ou en retard bloque les alertes des titres domiciliés dans le pays concerné : l\'absence d\'opération n\'est jamais confondue avec une absence de collecte.</p>';
  h +=
    '<div class="tablewrap"><table class="grid"><thead><tr><th>Source</th><th>État</th><th class="hide-s">Pays couverts</th><th class="hide-s">Dernière collecte réussie</th><th class="hide-s">Dernier import</th></tr></thead><tbody>';
  var srcList = REGISTRIES.filter(function (r) {
    return !S.ro || S.src[r.name];
  }); // en ligne : seulement les sources réellement collectées
  Object.keys(S.src).forEach(function (n) {
    if (
      !srcList.some(function (r) {
        return r.name === n;
      })
    )
      srcList.push({ name: n, label: (S.src[n].kind ? S.src[n].kind + ' · ' : '') + (S.src[n].via || n), url: '' });
  });
  if (S.ro)
    srcList.sort(function (x, y) {
      return (S.src[y.name] ? 1 : 0) - (S.src[x.name] ? 1 : 0);
    });
  srcList.forEach(function (r) {
    var s = S.src[r.name],
      st = srcState(s),
      l = s && s.log && s.log[0];
    h +=
      '<tr><td><b>' +
      esc(r.name) +
      '</b><small>' +
      esc(r.label) +
      '</small>' +
      (s && s.via ? '<small>' + esc(s.via) + '</small>' : '') +
      (ES.safeUrl(r.url)
        ? '<small><a href="' +
          esc(ES.safeUrl(r.url)) +
          '" target="_blank" rel="noopener">' +
          esc(r.url.replace('https://', '')) +
          '</a></small>'
        : '') +
      '</td><td><span class="chip ' +
      st.k +
      '">' +
      st.t +
      '</span>' +
      (s && s.note ? '<small>' + esc(s.note) + '</small>' : '') +
      '</td><td class="hide-s">' +
      esc(s && s.countries && s.countries.length ? s.countries.join(', ') : r.country || '—') +
      '</td><td class="hide-s">' +
      ((s && s.lastSuccess) || '—') +
      (s && s.coveredFrom ? '<small>publications du ' + s.coveredFrom + ' au ' + s.coveredTo + '</small>' : '') +
      '</td><td class="hide-s">' +
      (l
        ? l.accepted +
          ' acceptées · ' +
          (l.rejected || 0) +
          ' refusées' +
          (l.added != null ? ' · ' + l.added + ' nouvelles' : '')
        : '—') +
      '</td></tr>';
  });
  h += '</tbody></table></div>';
  var ss = S.snapshot && S.snapshot.shortsSrc;
  if (ss && Object.keys(ss).length)
    h +=
      '<h3 class="mt">Positions vendeuses des fonds (≥ 0,5 % du capital)</h3><div class="tablewrap"><table class="grid"><thead><tr><th>Pays</th><th class="hide-s">Régulateur</th><th>État</th><th class="num">Positions</th></tr></thead><tbody>' +
      Object.keys(ss)
        .sort()
        .map(function (cc) {
          var x = ss[cc];
          return (
            '<tr><td>' +
            flag(cc) +
            esc(COUNTRIES[cc] || cc) +
            '</td><td class="hide-s">' +
            esc(x.name || '') +
            '</td><td><span class="chip ' +
            (x.status === 'ok' ? 'good' : x.status === 'perime' ? 'warn' : 'bad') +
            '">' +
            (x.status === 'ok' ? 'À jour' : x.status === 'perime' ? 'Non mise à jour' : 'En échec') +
            '</span>' +
            (x.note ? '<small>' + esc(x.note) + '</small>' : '') +
            '</td><td class="num">' +
            (x.open != null ? x.open : 'n.d.') +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table></div><p class="foot">Paris : une société vendue à découvert à 0,5 % du capital ou plus est écartée de la sélection (🐻). Ailleurs, simple information. En cas d\'échec, les positions de la veille sont conservées ; « non mise à jour » : le régulateur ne publie plus de nouvelles positions.</p>';
  return h;
}

/* ----- Validation ----- */
/** Marge d'erreur d'un pourcentage (intervalle de Wilson à 95 %). */
function ci(p, n) {
  var w = ES.wilson(p, n);
  return w
    ? '<small class="ci" title="Marge d\'erreur à 95 % : la vraie valeur se situe très probablement dans cette fourchette">' +
        w[0] +
        '–' +
        w[1] +
        ' %</small>'
    : '';
}
/* ----- Fiche dirigeant : tout l'historique connu d'une personne (fichier lu à la demande) ----- */
function loadInsiders() {
  var f = S.snapshot && S.snapshot.history && S.snapshot.history.insidersFile;
  if (S.ins || S.insLoading || S.insError || !f || !/^data\/[\w.-]+\.json$/.test(f)) {
    if (!f) S.insError = 'fichier absent';
    return;
  } // un échec n'est pas réessayé en boucle
  S.insLoading = true;
  getData(f)
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (d) {
      if (d.format !== 'euro-signal-insiders') throw new Error('format inattendu');
      S.ins = defang(d);
      S.insLoading = false;
      if (S.view === 'dirigeant') render();
    })
    .catch(function (e) {
      S.insLoading = false;
      var m = (e && e.message) || '';
      S.insError = /^HTTP|format/.test(m) ? m : 'fichier illisible, réessayez après la mise à jour du soir';
      if (S.view === 'dirigeant') render();
    });
}
var REG_FR = {
  AMF: 'France (AMF)',
  FI: 'Suède (FI)',
  BaFin: 'Allemagne (BaFin)',
  CNMV: 'Espagne (CNMV)',
  CONSOB: 'Italie (Consob)',
  FSMA: 'Belgique (FSMA)',
  AFM: 'Pays-Bas (AFM)',
};
var COHEN = {
  routinier: [
    '🔁 Routinier',
    'warn',
    'un ordre le même mois calendaire chacune des 3 dernières années : ses opérations suivent surtout un calendrier (rémunération, habitude), elles annoncent peu de choses',
  ],
  opportuniste: [
    '🧭 Opportuniste',
    'good',
    "au moins un ordre chacune des 3 dernières années, jamais au même mois : il choisit ses moments, c'est le profil que la recherche juge informatif",
  ],
  'non classé': [
    'Non classé',
    'neutral',
    "pas d'ordre chacune des 3 dernières années : trop peu d'opérations pour juger son comportement",
  ],
  inconnu: ['Historique trop court', 'neutral', "l'historique de son pays ne couvre pas encore 3 années complètes"],
};
function vDirigeant() {
  var back =
    S.personBack === 'fiche' && S.sel && S.inst[S.sel]
      ? '<button class="link" data-a="open" data-i="' +
        esc(S.sel) +
        '">← ' +
        esc(S.inst[S.sel].name || S.sel) +
        '</button>'
      : '<button class="link" data-a="view" data-v="inities">← Achats des dirigeants</button>';
  var h = '<div class="crumbs">' + back + '</div>';
  if (!S.ins) {
    loadInsiders();
    return (
      h +
      '<p class="muted pad">' +
      (S.insError
        ? 'Historique des dirigeants indisponible (' + esc(S.insError) + ').'
        : "Chargement de l'historique…") +
      '</p>'
    );
  }
  var p = S.ins.persons && S.ins.persons[S.personKey];
  if (p && !Array.isArray(p.rows)) p = null;
  if (!p)
    return (
      h +
      '<section class="card"><p>Pas de fiche pour ce déclarant : seules les personnes qui ont acheté depuis un an en ont une.</p></section>'
    );
  var ix = {};
  (Array.isArray(S.ins.cols) ? S.ins.cols : []).forEach(function (c, n) {
    ix[c] = n;
  });
  var nb = function (v) {
      return typeof v === 'number' && isFinite(v) ? v : null;
    },
    D = /^\d{4}-\d{2}-\d{2}$/;
  // lignes contrôlées une à une : date, type et nombres valides, sinon écartées ou affichées « n.d. »
  var rows = p.rows
    .filter(function (r) {
      return Array.isArray(r) && D.test(r[ix.date]) && (r[ix.type] === 'A' || r[ix.type] === 'V');
    })
    .map(function (r) {
      var o = r.slice();
      ['qty', 'price', 'eur', 'x60', 'x120'].forEach(function (k) {
        if (ix[k] != null) o[ix[k]] = nb(o[ix[k]]);
      });
      if (o[ix.price] != null && o[ix.price] <= 0) o[ix.price] = null;
      return o;
    })
    .reverse();
  var names = S.ins.issuers && typeof S.ins.issuers === 'object' ? S.ins.issuers : {};
  var buys = rows.filter(function (r) {
      return r[ix.type] === 'A' && !r[ix.excluded];
    }),
    sells = rows.filter(function (r) {
      return r[ix.type] === 'V';
    }),
    soc = {};
  rows.forEach(function (r) {
    soc[r[ix.isin]] = 1;
  });
  var judge = function (col) {
    var j = buys.filter(function (r) {
      return r[ix[col]] != null;
    });
    if (!j.length) return null;
    var b = j.filter(function (r) {
        return r[ix[col]] > 0;
      }).length,
      m =
        j.reduce(function (a, r) {
          return a + r[ix[col]];
        }, 0) / j.length;
    return { n: j.length, beat: b, mean: m };
  };
  var j60 = judge('x60'),
    j120 = judge('x120'),
    pf = p.profile && typeof p.profile === 'object' ? p.profile : {},
    co = COHEN[pf.cohen] || null;
  var regs = (Array.isArray(p.reg) ? p.reg : [])
    .map(function (r) {
      return REG_FR[r] || r;
    })
    .join(', ');
  h +=
    '<header class="fhead"><div><h2>' +
    esc(shortName(typeof p.name === 'string' ? p.name : S.personKey)) +
    '</h2><p class="fsub">' +
    esc((typeof p.role === 'string' && frRole(p.role)) || 'fonction non publiée') +
    (regs ? ' · ' + esc(regs) : '') +
    '</p></div><div class="fchips">' +
    (p.dg ? '<span class="chip good">DG ou DAF</span>' : '') +
    (co ? '<span class="chip ' + co[1] + '">' + co[0] + '</span>' : '') +
    '</div></header>';
  var jtxt = function (j) {
      return j ? j.beat + ' sur ' + j.n : 'n.d.';
    },
    jsub = function (j, lbl) {
      return j
        ? 'ont battu le STOXX 600 à ' + lbl + ' · ' + pct(j.mean) + ' en moyenne'
        : 'pas encore de recul suffisant';
    };
  h +=
    '<section class="summary">' +
    '<div class="stat"><span class="lbl">Achats</span><span class="val">' +
    buys.length +
    '</span><span class="sub">' +
    Object.keys(soc).length +
    ' société' +
    (Object.keys(soc).length > 1 ? 's' : '') +
    ' · ' +
    sells.length +
    ' vente' +
    (sells.length > 1 ? 's' : '') +
    '</span></div>' +
    '<div class="stat ' +
    (j60 && j60.n >= 3 ? (j60.beat / j60.n >= 2 / 3 ? 'good' : j60.beat / j60.n < 0.5 ? 'bad' : '') : '') +
    '"><span class="lbl">Achats gagnants à 3 mois</span><span class="val">' +
    jtxt(j60) +
    '</span><span class="sub">' +
    jsub(j60, '3 mois') +
    '</span></div>' +
    '<div class="stat"><span class="lbl">Achats gagnants à 6 mois</span><span class="val">' +
    jtxt(j120) +
    '</span><span class="sub">' +
    jsub(j120, '6 mois') +
    '</span></div>' +
    '<div class="stat"><span class="lbl">Historique connu depuis</span><span class="val">' +
    esc((D.test(p.cov || '') && ES.frDate(p.cov)) || 'n.d.') +
    '</span><span class="sub">date de début du registre de son pays</span></div></section>';
  var notes = [];
  if (co) notes.push('<b>' + co[0] + '</b> (méthode de Harvard, Cohen, Malloy et Pomorski) : ' + esc(co[2]) + '.');
  if (pf.routine === 'habituel')
    notes.push(
      "Règle simplifiée d'Euro Signal : <b>acheteur habituel</b> (achats réguliers ou à la même période), un nouvel achat de sa part compte peu."
    );
  else if (pf.routine === 'inhabituel')
    notes.push("Règle simplifiée d'Euro Signal : un achat de sa part serait <b>inhabituel</b> ce mois-ci.");
  if (j60 && j60.n < 3) notes.push('Moins de 3 achats jugés : le palmarès ne dit encore presque rien.');
  if (notes.length)
    h +=
      '<section class="card"><ul class="plain">' +
      notes
        .map(function (x) {
          return '<li>' + x + '</li>';
        })
        .join('') +
      '</ul></section>';
  var shown = S.personAll ? rows : rows.slice(0, 150),
    cell = function (v) {
      return v == null
        ? '<span class="muted">—</span>'
        : '<span class="' + (v >= 0 ? 'pos' : 'neg') + '">' + pct(v) + '</span>';
    };
  h +=
    '<section class="card"><h3>Toutes ses opérations <span class="muted">· ' +
    rows.length +
    '</span></h3><div class="tablewrap"><table class="grid cards"><thead><tr><th>Publication</th><th>Société</th><th>Opération</th><th class="num">Quantité</th><th class="num">Prix</th><th class="num">Montant</th><th class="num">vs STOXX 600 à 3 mois</th><th class="num">à 6 mois</th></tr></thead><tbody>' +
    shown
      .map(function (r) {
        var isin = String(r[ix.isin] || ''),
          nm = typeof names[isin] === 'string' ? names[isin] : isin || 'n.d.',
          inUni = !!S.inst[isin],
          via = typeof r[ix.via] === 'string' ? r[ix.via] : null;
        return (
          '<tr><td data-l="Publication">' +
          esc(shortDate(r[ix.date])) +
          '</td><td class="c-name" data-l="Société">' +
          (inUni ? '<button class="link" data-a="open" data-i="' + esc(isin) + '">' + esc(nm) + '</button>' : esc(nm)) +
          '</td>' +
          '<td data-l="Opération"><span class="chip ' +
          (r[ix.type] === 'A' ? 'good' : 'bad') +
          '">' +
          (r[ix.type] === 'A' ? 'Achat' : 'Vente') +
          '</span>' +
          (via ? ' <small class="muted">via ' + esc(shortName(via)) + '</small>' : '') +
          (r[ix.excluded] ? ' <small class="muted">(société, non comptée)</small>' : '') +
          '</td>' +
          '<td class="num" data-l="Quantité">' +
          fmtInt(r[ix.qty]) +
          '</td><td class="num" data-l="Prix">' +
          (r[ix.price] != null
            ? fmtN(r[ix.price], r[ix.price] < 1 ? 4 : 2) + ' ' + esc(r[ix.currency] || '')
            : 'n.d.') +
          '</td>' +
          '<td class="num" data-l="Montant">' +
          (r[ix.eur] != null ? (r[ix.eur] >= 1000 ? ES.fmtEur(r[ix.eur]) : fmtInt(r[ix.eur]) + ' €') : 'n.d.') +
          '</td><td class="num" data-l="vs STOXX 3 mois">' +
          (r[ix.type] === 'A' ? cell(r[ix.x60]) : '') +
          '</td><td class="num" data-l="vs STOXX 6 mois">' +
          (r[ix.type] === 'A' ? cell(r[ix.x120]) : '') +
          '</td></tr>'
        );
      })
      .join('') +
    '</tbody></table></div>' +
    (shown.length < rows.length
      ? '<p class="row mt"><button class="ghost" data-a="personAll">Afficher les ' +
        rows.length +
        ' opérations</button></p>'
      : '') +
    '<p class="foot">Résultat d\'un achat : variation du cours en euros entre la première séance qui suit la publication et 60 séances (3 mois) ou 120 séances (6 mois) plus tard, moins la variation du STOXX Europe 600 sur les mêmes dates (dividendes exclus des deux côtés). « — » : pas encore assez de recul, ou cours introuvable (société sortie de la cote). Achats faits par sa holding ou ses proches regroupés sous son nom. Sources : registres officiels (AMF, Finansinspektionen…).</p></section>';
  return h;
}
/* Saisonnalité sur 30 ans d'indices (data/seasonality.json, recalculé chaque mois) */
function loadQuality() {
  S.qualityLoaded = true;
  var get = function (f) {
    return getData('data/diagnostics/' + f)
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .catch(function () {
        return null;
      });
  };
  Promise.all([get('quality.json'), get('ui-check.json'), get('fscore-tv.json')]).then(function (r) {
    S.quality = r[0];
    S.uiCheck = r[1];
    S.fscoreTv = r[2];
    if (S.view === 'aide') render();
  });
}
/** Résultat du contrôle automatique du soir : fichiers, couverture comparée au calcul précédent, affichage sur téléphone. */
function vQuality() {
  var q = S.quality,
    u = S.uiCheck;
  if (!q && !u)
    return (
      '<p class="muted">' +
      (S.qualityLoaded ? "Pas encore de contrôle enregistré : il s'ajoute au calcul du soir." : 'Chargement…') +
      '</p>'
    );
  var h =
    '<p class="small">Chaque soir, après le calcul : contrôle des fichiers, comparaison de chaque rubrique avec le calcul précédent, puis ouverture de toutes les fiches comme sur un téléphone. Un email vous prévient seulement en cas de problème.</p>';
  if (q) {
    h +=
      '<p>' +
      (q.issues && q.issues.length
        ? '<b>⚠️ ' + q.issues.length + ' point(s) dans les fichiers</b>'
        : '✅ Fichiers : aucun problème') +
      ' <span class="muted">· ' +
      esc(shortDate(q.date)) +
      '</span></p>';
    if (q.issues && q.issues.length)
      h +=
        '<ul class="plain small">' +
        q.issues
          .map(function (t) {
            return '<li>' + esc(t) + '</li>';
          })
          .join('') +
        '</ul>';
    var cov = q.cov || {};
    if (Object.keys(cov).length)
      h +=
        '<div class="tablewrap"><table class="grid small"><thead><tr><th>Rubrique</th><th class="num">Ce soir</th><th class="num">Calcul précédent</th></tr></thead><tbody>' +
        Object.keys(cov)
          .map(function (k) {
            var a = cov[k][0],
              b = cov[k][1],
              d = b != null ? a - b : null;
            return (
              '<tr><td>' +
              esc(k) +
              '</td><td class="num">' +
              fmtInt(a) +
              '</td><td class="num ' +
              (d != null && d < 0 ? 'neg' : '') +
              '">' +
              (b == null ? '—' : fmtInt(b) + (d ? ' (' + (d > 0 ? '+' : '') + fmtInt(d) + ')' : '')) +
              '</td></tr>'
            );
          })
          .join('') +
        '</tbody></table></div>';
  }
  if (u) {
    var np = (u.problems || []).length,
      nj = (u.jsErrors || []).length;
    h +=
      '<p>' +
      (np || nj
        ? '<b>⚠️ Affichage : ' + np + ' problème(s), ' + nj + ' erreur(s)</b>'
        : '✅ Affichage : aucun problème') +
      ' <span class="muted">· ' +
      fmtInt(u.fiches || 0) +
      ' fiches et ' +
      (u.catalogue || 0) +
      ' fiches du catalogue ouvertes sur téléphone</span></p>';
    if (np || nj)
      h +=
        '<ul class="plain small">' +
        (u.problems || [])
          .slice(0, 12)
          .map(function (x) {
            return '<li>' + esc(x.kind + ' · ' + x.where + (x.detail ? ' · ' + x.detail : '')) + '</li>';
          })
          .join('') +
        (u.jsErrors || [])
          .slice(0, 5)
          .map(function (x) {
            return '<li>' + esc('erreur · ' + x.where + ' · ' + x.message) + '</li>';
          })
          .join('') +
        '</ul>';
  }
  h += fscoreTvLine(S.fscoreTv);
  return (
    h + '<p class="small">Une erreur vue sur une fiche ? Bouton <b>⚑ Signaler une erreur</b> en bas de la fiche.</p>'
  );
}
/** Contrôle des comptes Yahoo : F-score du classement comparé à celui de TradingView (euro_signal/tv_check.py). */
function fscoreTvLine(t) {
  if (!t) return '';
  if (!t.available || !t.compared)
    return (
      '<p>🔁 Comptes : contrôle par TradingView sauté ce soir (TradingView injoignable) <span class="muted">· ' +
      esc(shortDate(t.date)) +
      '</span></p>'
    );
  var pc = function (n) {
      return Math.round((100 * n) / t.compared) + ' %';
    },
    c = t.check || [];
  return (
    '<p>' +
    (c.length
      ? '<b>⚠️ Comptes : ' + c.length + ' société(s) à vérifier</b>'
      : '✅ Comptes : aucun écart sur les sociétés proposées') +
    ' <span class="muted">· ' +
    esc(shortDate(t.date)) +
    '</span></p>' +
    (c.length
      ? '<ul class="plain small">' +
        c
          .map(function (x) {
            return (
              '<li>' +
              esc(x.name || x.sym) +
              ' (' +
              esc(x.list) +
              ') : F-score ' +
              x.f9 +
              '/9 chez nous, ' +
              x.tv +
              '/9 chez TradingView</li>'
            );
          })
          .join('') +
        '</ul>'
      : '') +
    '<p class="small muted">F-score de Piotroski calculé sur nos comptes (Yahoo) comparé à celui de TradingView sur ses propres comptes : ' +
    fmtInt(t.compared) +
    ' sociétés, ' +
    pc(t.same) +
    ' identiques, ' +
    pc(t.within1) +
    ' à un point près. Un écart de ' +
    t.gap +
    " points ou plus sur une société proposée (sélection, 10 🎯, 10 💎) mérite un coup d'œil aux comptes : erreur de Yahoo, exercice différent ou définition différente. Simple contrôle : le classement n'en tient pas compte.</p>"
  );
}
/** Méthode du classement tendance + comptes et étude de contrôle recalculée chaque soir. */
/** La logique de l'outil en une page : ce qui est utilisé, les chiffres des tests (5, 8 et 29 ans), ce qui a été retiré, les limites. Tests du 17/10/2026. */
/** Dépôt GitHub de cette page (https://<compte>.github.io/<dépôt>/ → https://github.com/<compte>/<dépôt>), pour les copies aussi. */
function repoUrl() {
  var u =
    /^https?:\/\/([^.]+)\.github\.io\/([^/]+)/.exec(location.href) ||
    /^https?:\/\/([^.]+)\.github\.io\/([^/]+)/.exec((S.cfg && S.cfg.dashboardUrl) || '');
  return u ? 'https://github.com/' + u[1] + '/' + u[2] : 'https://github.com/Letmetry51/insider-pea';
}
/** 📚 Sources, études et méthodes : tout ce qui a servi à construire l'outil, avec ce qui en a été retenu. */
function biblioCard() {
  var ln = function (url, txt) {
      return '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + txt + '</a>';
    },
    li = function (t) {
      return '<li>' + t + '</li>';
    },
    ref = function (st, who, title, where, role) {
      // st : ✅ appliquée dans l'outil · 🧪 testée sur nos données, non retenue · 📖 repère
      return li(
        st +
          ' <b>' +
          who +
          '</b>' +
          (title ? ', « ' + title + ' »' : '') +
          (where ? ', <i>' + where + '</i>' : '') +
          ' — ' +
          role
      );
    },
    sub = function (k, title, body) {
      return '<details class="fsscale more" data-k="' + k + '"><summary>' + title + '</summary>' + body + '</details>';
    },
    ul = function (items) {
      return '<ul class="plain small nomax biblio">' + items.join('') + '</ul>';
    };
  var data = ul([
    li(
      '📈 <b>Cours, volumes, comptes, analystes</b> : ' +
        ln('https://finance.yahoo.com', 'Yahoo Finance') +
        ' (bibliothèque ' +
        ln('https://github.com/ranaroussi/yfinance', 'yfinance') +
        ") : cours journaliers (2 ans) et hebdomadaires (5 à 8 ans), dividendes et divisions, comptes annuels (4 exercices), prévisions, avis et révisions des analystes, surprises et dates de résultats, communiqués des sociétés, description d'activité et effectif (pli 🏭 Business model). Pour les études : cours hebdomadaires de 1 067 sociétés européennes, 1985-2026."
    ),
    li(
      '👔 <b>Déclarations des dirigeants</b> (règlement européen MAR, article 19) : ' +
        ln('https://bdif.amf-france.org', 'AMF') +
        ' (France, base BDIF depuis 2021), ' +
        ln('https://marknadssok.fi.se/publiceringsklient', 'Finansinspektionen') +
        ' (Suède, registre Insynshandel depuis 2016), ' +
        ln('https://www.fsma.be', 'FSMA') +
        ' (Belgique), ' +
        ln('https://www.afm.nl/en/sector/registers', 'AFM') +
        ' (Pays-Bas).'
    ),
    li(
      '🐻 <b>Ventes à découvert</b> (règlement européen 236/2012, positions de 0,5 % du capital et plus) : AMF (' +
        ln('https://www.data.gouv.fr', 'data.gouv.fr') +
        '), ' +
        ln('https://www.consob.it', 'Consob') +
        ', ' +
        ln('https://www.cnmv.es', 'CNMV') +
        ', AFM, FSMA, ' +
        ln('https://www.bundesanzeiger.de', 'Bundesanzeiger') +
        ', ' +
        ln('https://www.fca.org.uk', 'FCA') +
        '.'
    ),
    li(
      "🔁 <b>Cours de secours et contrôle des comptes</b> : listes des actions d'" +
        ln('https://live.euronext.com', 'Euronext') +
        ' et de ' +
        ln('https://www.nasdaqomxnordic.com', 'Nasdaq Nordic') +
        " (clôture du soir quand Yahoo ne l'a pas), " +
        ln('https://www.tradingview.com/screener/', 'TradingView') +
        ' (screener public : clôture du soir de toutes les bourses en dernier recours, et F-score de Piotroski comparé chaque soir au nôtre, onglet Aide ; jamais utilisé par le classement).'
    ),
    li(
      '🌍 <b>Indices et devises</b> : STOXX Europe 600 (référence), CAC 40, S&amp;P 500 et paniers américains (baromètres des thèmes, jamais proposés), taux de change (Yahoo Finance).'
    ),
    li(
      '📰 <b>Presse</b> : ' +
        ln('https://news.google.com', 'Google News') +
        ' (flux RSS : titres et liens seulement), titres lus par Claude (Anthropic).'
    ),
    li(
      "📑 <b>Lecture des comptes</b> : chiffres des comptes publiés (Yahoo Finance) lus par Claude Haiku (Anthropic) à chaque nouvelle période : exercice, et trimestre ou semestre quand Yahoo les donne (rarement à Paris, Bruxelles, Amsterdam et Dublin, où le semestre n'a souvent que le bilan)."
    ),
    li(
      '🎓 <b>Contrôle indépendant</b> : ' +
        ln(
          'https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html',
          'Kenneth R. French Data Library'
        ) +
        ' (Dartmouth) : facteurs européens momentum et valeur depuis 1990, calculés avec toutes les sociétés, disparues comprises.'
    ),
    li(
      "🇪🇺 <b>Éligibilité au PEA</b> : siège dans l'Union européenne ou l'EEE (article L221-31 du Code monétaire et financier), foncières cotées exclues ; à confirmer chez votre courtier."
    ),
    li(
      '🔍 <b>Vérifications ponctuelles</b> : ' +
        ln('https://eodhd.com', 'EODHD') +
        " (sociétés retirées de la cote : test sans biais du survivant du 22/11/2026, formule payante d'un mois), Google Trends (essai abandonné : pas mieux que la moyenne)."
    ),
  ]);
  var studies =
    '<p class="small muted">✅ appliquée dans l\'outil · 🧪 testée sur nos données, non retenue · 📖 repère</p>' +
    '<p class="small"><b>🎯 Momentum et tendance</b></p>' +
    ul([
      ref(
        '✅',
        'Jegadeesh et Titman (1993)',
        'Returns to Buying Winners and Selling Losers',
        'Journal of Finance',
        'hausse sur 12 mois sans le dernier mois, cœur du classement.'
      ),
      ref(
        '✅',
        'George et Hwang (2004)',
        'The 52-Week High and Momentum Investing',
        'Journal of Finance',
        'proximité du plus haut sur un an (note et secteurs).'
      ),
      ref(
        '✅',
        'Moskowitz et Grinblatt (1999)',
        'Do Industries Explain Momentum?',
        'Journal of Finance',
        'secteurs en tendance.'
      ),
      ref(
        '✅',
        'Daniel et Moskowitz (2016)',
        'Momentum Crashes',
        'Journal of Financial Economics',
        'alerte krach : marché en baisse de 20 % sur un an ; « panique » (baisse sur 2 ans, forte agitation) : le 🎯 reste devant.'
      ),
      ref(
        '✅',
        'Asness, Moskowitz et Pedersen (2013)',
        'Value and Momentum Everywhere',
        'Journal of Finance',
        'dosage 70 % 🎯 et 30 % 💎.'
      ),
      ref(
        '✅',
        'Fama et French (2012)',
        'Size, Value, and Momentum in International Stock Returns',
        'Journal of Financial Economics',
        'facteurs européens qui servent de contrôle indépendant.'
      ),
      ref(
        '🧪',
        'Barroso et Santa-Clara (2015)',
        'Momentum Has Its Moments',
        'Journal of Financial Economics',
        'volatilité du momentum : rien de plus.'
      ),
      ref(
        '🧪',
        'Da, Gurun et Warachka (2014)',
        'Frog in the Pan',
        'Review of Financial Studies',
        'hausse « en petits pas » : rien de plus.'
      ),
      ref(
        '🧪',
        'Blitz, Huij et Martens (2011)',
        'Residual Momentum',
        'Journal of Empirical Finance',
        'hausse hors effet marché : rien de plus.'
      ),
      ref(
        '🧪',
        'Bali, Cakici et Whitelaw (2011)',
        'Maxing Out: Stocks as Lotteries',
        'Journal of Financial Economics',
        'effet « loterie » : rien de plus.'
      ),
      ref(
        '🧪',
        'Frazzini et Pedersen (2014)',
        'Betting Against Beta',
        'Journal of Financial Economics',
        'bêta faible : gain trop faible dans un portefeuille de 10 lignes.'
      ),
      ref(
        '🧪',
        'Lo et MacKinlay (1988)',
        'Stock Market Prices Do Not Follow Random Walks',
        'Review of Financial Studies',
        'persistance (ratio de variance) : rien de plus.'
      ),
      ref(
        '🧪',
        'Minervini (2013)',
        'Trade Like a Stock Market Wizard',
        '',
        '« Trend Template » : doublon du classement.'
      ),
    ]) +
    '<p class="small"><b>🔄 Cycle économique et état du marché</b></p>' +
    ul([
      ref(
        '🧪',
        'Molchanov et Stangl (2023)',
        'The Myth of Business Cycle Sector Rotation',
        'International Journal of Finance and Economics',
        'rotation sectorielle selon le cycle : rien de plus (carte 🔄).'
      ),
      ref(
        '🧪',
        'Rapach, Strauss et Zhou (2013)',
        'International Stock Return Predictability: What Is the Role of the United States?',
        'Journal of Finance',
        'les États-Unis mènent les autres marchés : réel aussi par secteur, mais rien de plus pour le 🎯 (test du 26/11/2026).'
      ),
      ref(
        '🧪',
        'Kakhbod, Kazempour, Livdan et Schürhoff (2023)',
        'Finfluencers',
        'Swiss Finance Institute Research Paper',
        'les influenceurs financiers les plus suivis sont en moyenne ceux qui font perdre.'
      ),
      ref(
        '📖',
        'Griffin, Ji et Martin (2003)',
        'Momentum Investing and Business Cycle Risk: Evidence from Pole to Pole',
        'Journal of Finance',
        'le momentum paie dans les bonnes et les mauvaises phases : confirmé, le 🎯 bat la moyenne dans chaque phase.'
      ),
      ref(
        '🧪',
        'Cooper, Gutierrez et Hameed (2004)',
        'Market States and Momentum',
        'Journal of Finance',
        'après 3 ans de baisse du marché : le 🎯 reste devant (+11 points à 6 mois).'
      ),
      ref(
        '🧪',
        'Stivers et Sun (2010)',
        'Cross-Sectional Return Dispersion and Time Variation in Value and Momentum Premiums',
        'Journal of Financial and Quantitative Analysis',
        'dispersion des cours : rien.'
      ),
      ref(
        '🧪',
        'Estrella et Mishkin (1998)',
        'Predicting U.S. Recessions: Financial Variables as Leading Indicators',
        'Review of Economics and Statistics',
        "courbe des taux inversée : aucun effet sur le 🎯, en sortir coûte jusqu'à 28 points par an."
      ),
      ref(
        '🧪',
        'Kritzman, Page et Turkington (2012)',
        'Regime Shifts: Implications for Dynamic Strategies',
        'Financial Analysts Journal',
        'modèle de Markov à 2 régimes : pire baisse −38 % au lieu de −52 %, mais 6 à 14 points de moins par an.'
      ),
      ref(
        '🧪',
        'Avramov, Cheng et Hameed (2016)',
        'Time-Varying Liquidity and Momentum Profits',
        'Journal of Financial and Quantitative Analysis',
        'marché peu liquide : rien.'
      ),
      ref(
        '📖',
        'Welch et Goyal (2008)',
        'A Comprehensive Look at the Empirical Performance of Equity Premium Prediction',
        'Review of Financial Studies',
        "les indicateurs économiques n'ont pas prédit la bourse hors échantillon : l'outil ne cherche pas le bon moment du marché."
      ),
    ]) +
    '<p class="small"><b>💎 Valeur et comptes</b></p>' +
    ul([
      ref(
        '✅',
        'Piotroski (2000)',
        'Value Investing: The Use of Historical Financial Statement Information to Separate Winners from Losers',
        'Journal of Accounting Research',
        'F-score des comptes, sélection 💎.'
      ),
      ref(
        '✅',
        "Altman (1968), version Z'' (1995)",
        'Financial Ratios, Discriminant Analysis and the Prediction of Corporate Bankruptcy',
        'Journal of Finance',
        'risque de défaillance.'
      ),
      ref(
        '✅',
        'Beneish (1999)',
        'The Detection of Earnings Manipulation',
        'Financial Analysts Journal',
        'comptes possiblement embellis.'
      ),
      ref(
        '✅',
        'Edwards et Bell (1961) ; Ohlson (1995)',
        'Earnings, Book Values, and Dividends in Equity Valuation',
        'Contemporary Accounting Research',
        'valeur intrinsèque par le revenu résiduel.'
      ),
      ref('📖', 'Graham (1949)', "L'Investisseur intelligent", '', 'marge de sécurité entre le cours et la valeur.'),
    ]) +
    '<p class="small"><b>📊 Résultats, analystes, dirigeants</b></p>' +
    ul([
      ref(
        '✅',
        'Chan, Jegadeesh et Lakonishok (1996)',
        'Momentum Strategies',
        'Journal of Finance',
        'révisions des analystes et surprises de résultats (secteurs, piste en observation).'
      ),
      ref(
        '✅',
        'Cohen et Frazzini (2008)',
        'Economic Links and Predictable Returns',
        'Journal of Finance',
        'clients en avance sur leurs fournisseurs (thèmes).'
      ),
      ref(
        '🧪',
        'Bernard et Thomas (1989)',
        'Post-Earnings-Announcement Drift',
        'Journal of Accounting Research',
        "dérive après les résultats : n'aide pas à choisir dans le 🎯."
      ),
      ref(
        '✅',
        'Cohen, Malloy et Pomorski (2012)',
        'Decoding Inside Information',
        'Journal of Finance',
        'achats de dirigeants « de routine » ou opportunistes.'
      ),
      ref(
        '📖',
        'Jeng, Metrick et Zeckhauser (2003)',
        'Estimating the Returns to Insider Trading',
        'Review of Economics and Statistics',
        "+0,4 % par mois aux États-Unis ; sur 4 000 achats français et suédois : pas mieux que le hasard, d'où l'abandon de cette méthode."
      ),
    ]) +
    '<p class="small"><b>🎲 Fiabilité statistique et analyse technique</b></p>' +
    ul([
      ref(
        '✅',
        'Harvey, Liu et Zhu (2016)',
        '… and the Cross-Section of Expected Returns',
        'Review of Financial Studies',
        'seuil t ≥ 3 quand beaucoup de règles ont été essayées.'
      ),
      ref(
        '✅',
        'Bailey et López de Prado (2014)',
        'The Deflated Sharpe Ratio',
        'Journal of Portfolio Management',
        "ratio de Sharpe corrigé du nombre d'essais : secteurs ; méthode, sociétés disparues comprises : 81 % de chances d'une avance réelle pour 100 essais, 57 % pour 1 000."
      ),
      ref(
        '✅',
        'Wilder (1978)',
        'New Concepts in Technical Trading Systems',
        '',
        'RSI 14 et écart moyen journalier (ATR).'
      ),
      ref(
        '✅',
        'Appel (fin des années 1970)',
        '',
        '',
        'MACD : moyennes exponentielles 12 et 26 jours, signal sur 9 jours.'
      ),
    ]);
  var meth = ul([
    li(
      '💯 <b>Note sur 100</b> : force sur 12 mois (rang parmi toutes les sociétés) 50 points, proximité du plus haut 10, tendance 15, comptes 20, dirigeants en bonus ou malus ; sociétés écartées si peu liquides, en perte ou aux comptes fragiles.'
    ),
    li(
      "🎯 <b>Règles</b> : hausse de +60 à +200 % sur 12 mois ; pente du canal mesurée par régression du cours (en logarithme) sur 26 semaines ; 🔊 volumes de 10 semaines au moins 1,5 fois la moyenne de l'année ; 📣 semaine à +8 % ou plus sur 3 fois le volume habituel ; ⏸️ moyenne mobile 10 semaines ; ⚡ volatilité annuelle de 80 % et plus ; 🐻 ventes à découvert de 0,5 % et plus (Paris) ; 2 sociétés par secteur au plus."
    ),
    li(
      '💎 <b>Valeur</b> : tiers le moins cher en cours / fonds propres, F-score de 7 et plus, sans perte ni chute de plus de 40 % sur un an.'
    ),
    li(
      "🧭 <b>Plan d'entrée</b> : supports et résistances aux plus hauts et plus bas touchés plusieurs fois (tolérance de 1,2 ATR ou 1,5 %), complétés par le plus haut et le plus bas de l'année ; figures (canal, biseau, triangle, élargissement) tracées par les sommets et les creux ; cône de volatilité à 68 % et 90 % (loi log-normale, sans tendance supposée) ; retracements de Fibonacci (23,6 à 61,8 %)."
    ),
    li(
      "📊 <b>Volumes et 📅 résultats (page société)</b> : volumes de chaque séance des 3 derniers mois (barres vertes en hausse, rouges en baisse, plus foncées à 2 fois la moyenne ou plus), les 5 dernières séances face à la moyenne des 50 précédentes ; prochaine publication annoncée par Yahoo, sinon estimée sur la même période de l'an dernier (date passée + 52 semaines), dernière publication et réaction du cours de la veille au lendemain, repères R sur le graphique. Information seulement : sur 5 séances, un volume double de l'habitude, en hausse comme en baisse, a été suivi de +4 points à 6 mois (sociétés en tendance, 1998-2026), l'effet 🔊 / 📣 déjà dans les règles."
    ),
    li(
      "🏦 <b>Valeur intrinsèque</b> : revenu résiduel et trésorerie disponible capitalisée, sans croissance supposée ; rendement exigé de 8,5 à 11 % selon la taille (taux sans risque européen d'environ 3 % plus la prime de risque des actions)."
    ),
    li(
      "🔬 <b>Analyse des fiches</b> : score de conviction (technique 25 %, comptes 25 %, catalyseurs 15 %, valorisation 15 %, risques 20 %), scénarios tirés des objectifs des analystes et de l'amplitude habituelle du cours, incertitude d'après la volatilité."
    ),
    li(
      '💼 <b>Portefeuille</b> : garder 6 mois, protection à −30 %, 2 lignes par secteur, achats par petites touches pendant une alerte krach ; réglages issus de portefeuilles simulés sur 1997-2026 (frais de 0,3 % par achat et par vente).'
    ),
  ]);
  var tests = ul([
    li(
      '📏 <b>Mesure commune</b> : rendement à 6 mois (26 semaines) moins celui de la société moyenne de la même semaine, valeurs extrêmes écrêtées à 2 % et 98 %, part des chutes de 25 % ou plus, résultat par période (1997-2008, 2009-2017, 2018-2026).'
    ),
    li(
      "⏳ <b>Sans regard vers le futur</b> : chaque calcul n'utilise que ce qui était connu à la date (comptes comptés 120 jours après la clôture de l'exercice)."
    ),
    li(
      "🎲 <b>Contre le hasard</b> : réglages choisis sur 1997-2012 puis mesurés sur 2013-2026 ; t corrigé du chevauchement des périodes ; tirages au hasard (placebo) et rééchantillonnage par blocs pour les secteurs ; correction de Bonferroni pour les mois de l'année (seuil |t| ≥ 2,9)."
    ),
    li(
      '📒 <b>Suivi réel</b> : chaque sélection suivie depuis le 18/10/2026 et chaque règle revérifiée chaque soir ; chiffres prudents, frais et biais du survivant : voir « ⚖️ Fiabilité des chiffres ».'
    ),
    li(
      '🧾 <b>Refaire les calculs</b> : scripts publics dans ' +
        ln(repoUrl() + '/tree/main/research', 'research/') +
        ', détail de chaque chiffre dans ' +
        ln(repoUrl() + '/blob/main/research/README.md', 'research/README.md') +
        '.'
    ),
    li(
      "📟 <b>Même sélection dans ProRealTime</b> : screener à coller dans ProScreener (listes d'actions éligibles au PEA, à lancer le week-end), " +
        ln(repoUrl() + '/blob/main/prorealtime/euro-signal-screener.txt', 'prorealtime/euro-signal-screener.txt') +
        ' ; mêmes règles 🎯 et 📣 que la page (vérifié par les tests), sans les comptes, le PEA ni les ventes à découvert : à regarder sur la fiche.'
    ),
  ]);
  return (
    '<details class="card fold" data-k="aide-biblio"><summary>📚 Sources, études et méthodes <span class="muted small">· données, 27 références, calculs et tests</span></summary>' +
    '<p class="small">Tout ce qui a servi à construire Euro Signal, et ce qui en a été retenu.</p>' +
    sub('bib-data', "🗂️ Données : d'où viennent les chiffres", data) +
    sub('bib-acad', '🎓 Études académiques', studies) +
    sub('bib-meth', '📐 Méthodes de calcul', meth) +
    sub('bib-test', '🧪 Comment les règles sont testées', tests) +
    '</details>'
  );
}
/** 🆚 Euro Signal face à Yahoo Finance et aux sites gratuits : ce qu'il fait de plus, ce qu'il fait moins bien, ses limites.
 *  Les chiffres prudents de la méthode sont dans « ⚖️ Fiabilité des chiffres » (logicCard) : pas répétés ici. */
function compareCard() {
  var nb = function (t) {
      return t.replace(/ %/g, '\u00a0%'); // « −30 % » jamais coupé en fin de ligne
    },
    row = function (need, es, other) {
      return '<tr><th>' + need + '</th><td>' + nb(es) + '</td><td>' + nb(other) + '</td></tr>';
    };
  var a = function (u, t) {
    return '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + t + '</a>';
  };
  return (
    '<details class="card fold" data-k="aide-cmp"><summary>🆚 Face à Yahoo Finance et aux sites gratuits <span class="muted small">· ce qu\'il fait de plus, ses limites</span></summary>' +
    '<p class="small">Pas plus complet que Yahoo Finance : l\'outil utilise surtout ses données. Mais il fait ce que ni Yahoo ni les sites gratuits ne font : trier les sociétés européennes avec des règles testées, et dire quoi acheter, quand, et quand vendre.</p>' +
    '<div class="tablewrap"><table class="grid small cmpt"><thead><tr><th>Besoin</th><th>Euro Signal</th><th>Yahoo Finance et autres sites gratuits</th></tr></thead><tbody>' +
    row(
      'Quoi acheter dans un PEA',
      '✅ règles testées, sélection du lundi',
      '❌ (Stockopedia le fait, mais il est payant)'
    ) +
    row('Quand vendre', '✅ emails à −10 %, −30 %, 6 mois, krach', 'alertes de prix simples') +
    row(
      'Dirigeants et ventes à découvert en Europe',
      '✅ registres officiels (AMF, etc.)',
      'Yahoo : surtout pour les sociétés américaines ; base AMF brute ; InsiderScreener payant'
    ) +
    row(
      'Analyse en français',
      '✅ comptes, valeur, scénarios',
      'Yahoo : chiffres bruts, en anglais ; Zonebourse, en partie payant'
    ) +
    row(
      'Cours en séance, graphiques',
      '❌ mise à jour une fois par soir',
      '✅ Yahoo ; TradingView (2 indicateurs par graphique en gratuit)'
    ) +
    row('Actualités', 'titres Google News seulement', '✅ Yahoo, Boursorama, Zonebourse') +
    row('Historique des comptes', '4 ans', 'Yahoo : 5 ans ; Koyfin : 2 ans en gratuit') +
    '</tbody></table></div>' +
    "<p class=\"small\"><b>Fait-il mieux pour gagner de l'argent ?</b> Pas encore prouvé en réel : l'avantage mesuré vient du momentum (acheter ce qui monte déjà), un effet connu ; chiffres prudents et suivi réel dans « ⚖️ Fiabilité des chiffres » (📘 La logique en 1 minute). Hors PEA, un ETF momentum (Amundi MSCI Europe Momentum, 0,23\u00a0% de frais par an) capte cet effet sans effort ; il n'est pas éligible au PEA : dans un PEA, l'outil comble ce manque.</p>" +
    '<p class="small"><b>Limites de l\'outil</b></p><ul class="plain small nomax">' +
    "<li>🔌 Il dépend d'un accès non officiel aux données de Yahoo (cours, comptes, analystes). Quand Yahoo n'a pas la clôture du soir, elle est prise chez Euronext (Paris, Amsterdam, Bruxelles, Milan, Lisbonne, Dublin, Oslo) ou Nasdaq Nordic (Stockholm, Helsinki, Copenhague ; injoignable depuis les machines de GitHub depuis le 17/12/2026), et en dernier recours chez TradingView (toutes les bourses, dont l'Allemagne, l'Espagne, Vienne, Londres et Zurich) ; si Yahoo coupait l'accès, les cours resteraient à jour, pas les comptes ni les analystes. Contrôle des cours Yahoo avec EODHD le 22/11/2026 (2 623 fiches et 659 dossiers d'initiés, même bourse) : 87 % des fiches et 90 % des dossiers sans aucun écart ; l'écart qui compte vient des opérations sur le capital que Yahoo n'ajuste pas (augmentation de capital avec droits, scission, grosse distribution : une douzaine en un an, dont Eramet à −30 % le 16/11/2026, Electrolux, Kongsberg, Worldline) : hausse sur 12 mois sous-estimée et fausse chute le jour du détachement. Les sauts de plus de ×2,5 sont déjà écartés du classement ; l'email d'une position à −20 % ou pire en une séance le signale désormais (« vérifier d'abord une augmentation de capital »).</li>" +
    "<li>🧾 Il reprend les erreurs de Yahoo. Certaines sont corrigées (par exemple, la rentabilité sur 12 mois remplacée par celle du dernier exercice publié), pas toutes : en cas de doute, « ⚑ Signaler une erreur » en bas de l'analyse d'une fiche.</li>" +
    '<li>🌙 Données mises à jour une fois par soir de semaine : pas de cours en séance.</li>' +
    "<li>📰 Actualités : titres seulement ; chaque nouveau titre est lu par une IA (Claude, depuis le 25/11/2026) : effet possible sur le cours (↑ hausse, ↓ baisse, → neutre) avec la raison en quelques mots, ou « sans rapport » (homonyme : club de sport, marque d'une autre société, simple liste de valeurs) ; à défaut, ⚠️ / ✅ par mots-clés. Le titre seul, pas l'article : à lire avant de décider. Mesuré en direct depuis le 26/11/2026 (ligne 🧪 du bloc) : chaque jour de titres ↑, ↓ ou → d'une société est noté, puis comparé 3 et 6 mois plus tard à la moyenne des sociétés.</li>" +
    "<li>📑 Lecture des comptes (depuis le 25/11/2026) : à chaque nouvelle période publiée (exercice, trimestre ou semestre), une IA (Claude Haiku) lit les chiffres et des ratios calculés par l'outil (croissance face à la même période un an plus tôt, marges, dette nette / EBITDA, couverture des intérêts, dilution) : ce qui change, points forts et faibles, effet possible sur le cours (↑ / ↓ / →) et avis sur les comptes (favorable, mitigé, défavorable). Les points d'alerte sont calculés par l'outil, pas par l'IA (dette nette au-delà de 4 fois l'EBITDA, intérêts couverts moins de 2 fois, capitaux propres négatifs, actions +10 % à +80 % en un an, chute du chiffre d'affaires de plus de 20 %, perte plus lourde qu'un an plus tôt, trésorerie qui ne couvre pas un an de flux d'exploitation négatif). Le conseil n'est pas écrit par l'IA non plus : « rien dans ces comptes qui contredise la règle testée », ou « point d'alerte : à vérifier avant d'acheter ou de garder ». Lecture non testée : elle n'entre dans aucune règle du 🎯 ni du 💎. Email quand une société du 🎯, du 💎 ou une de vos positions publie de nouveaux comptes ; ligne 📑 dans l'email de la sélection. Les chiffres sont ceux de Yahoo, avec ses erreurs. Faute d'historique, la lecture est mesurée en direct depuis le 26/11/2026 (ligne 🧪 du bloc) : chaque lecture est notée, puis comparée 3 et 6 mois plus tard à la moyenne des sociétés, par avis et selon le conseil ; premiers chiffres fin février 2027, jugement à l'été 2027.</li>" +
    '<li>👤 Outil personnel et gratuit, sans support ni garantie de service.</li></ul>' +
    '<p class="small"><b>En pratique</b> : Euro Signal pour décider, TradingView gratuit pour le graphique en séance, Boursorama ou Zonebourse pour l\'actualité, et un courtier aux frais bas (voir « ⚖️ Fiabilité des chiffres »).</p>' +
    '<p class="foot">Comparaison du 20/10/2026, les offres gratuites changent : ' +
    a('https://help.yahoo.com/kb/SLN29276.html', 'formules Yahoo Finance') +
    ' · ' +
    a('https://quantroutine.com/tools/tradingview-free-vs-pro/', 'TradingView gratuit') +
    ' · ' +
    a('https://costbench.com/software/financial-data-terminals/koyfin/free-plan/', 'Koyfin gratuit') +
    ' · ' +
    a('https://www.abcbourse.com/cotation/MCEUp', 'ETF Amundi MSCI Europe Momentum (PEA : non)') +
    '.</p></details>'
  );
}
function logicCard() {
  var tr = function (cells, head) {
    return (
      '<tr>' +
      cells
        .map(function (c, k) {
          return (head ? '<th' : '<td') + (k ? ' class="num"' : '') + '>' + c + (head ? '</th>' : '</td>');
        })
        .join('') +
      '</tr>'
    );
  };
  var tbl = function (head, rows) {
    return (
      '<div class="tablewrap"><table class="grid small lgt"><thead>' +
      tr(head, true) +
      '</thead><tbody>' +
      rows
        .map(function (r) {
          return tr(r);
        })
        .join('') +
      '</tbody></table></div>'
    );
  };
  var fl = function (ic, t, sub) {
    return '<li><span class="lgi" aria-hidden="true">' + ic + '</span><b>' + t + '</b><small>' + sub + '</small></li>';
  };
  var kn = function (big, sub) {
    return '<div class="lgk"><b>' + big + '</b><small>' + sub + '</small></div>';
  };
  var h =
    '<section class="card proof" id="logique"><h3>📘 La logique en 1 minute</h3>' +
    '<p class="lgone">Repérer ce qui monte déjà le plus, avec des comptes sains, et le garder 6 mois.</p>' +
    '<ol class="lgflow">' +
    fl(
      '🧹',
      'Écarter',
      'peu liquides, pertes, comptes fragiles, en baisse sur 12 mois ; ⚡ très volatiles et 🐻 vendues à découvert (Paris) hors du 🎯'
    ) +
    fl('💯', 'Noter /100', 'force sur 12 mois 50 · plus haut 10 · tendance 15 · comptes 20 · dirigeants ±') +
    fl('⬆⬆', 'Pente forte', 'canal haussier ≥ +40 % sur 6 mois') +
    fl(
      '🎯',
      'Choisir',
      "+60 à +200 % sur 12 mois · 🔊 volumes puis 📣 bond d'abord · ⏸️ sous la moyenne 10 sem. en dernier · 2 par secteur · 1 place sur 5 pour le meilleur 📣 démarrage sur bond"
    ) +
    fl('⏱️', 'Entrer', 'au-dessus de la moyenne 10 semaines, sans attendre de repli') +
    fl('⏳', 'Garder 6 mois', 'protection à −30 % ; emails à chaque −10 %, à −30 % et à 6 mois') +
    '</ol>' +
    '<p class="small lgw">💎 <b>Complément Valeur</b> : sociétés bon marché aux comptes solides (Piotroski). Sur les facteurs européens de Kenneth French (1990-2026), 70 % momentum + 30 % valeur a ramené la plus grosse perte de −46 % à −30 %. Avec nos propres sélections (2001-2026, sociétés disparues comprises), l\'effet est bien plus faible : −45 % au lieu de −48 %, pour 1,3 point par an de moins, car le 🎯 et le 💎 baissent souvent ensemble.</p>' +
    '<div class="lgkeys">' +
    kn('+7 pts', 'à 6 mois face à la société moyenne, sur des années jamais vues au réglage') +
    kn('+4 pts', 'chiffre prudent : frais et faillites supposées déduits') +
    kn('53 %', "battent la société moyenne (46 % pour l'ensemble)") +
    '</div>' +
    '<p class="small lgw">🎲 <b>6 mois après l\'achat</b> (29 ans, chiffres bruts) : 2 fois sur 3 en hausse · 1 sur 3 à +20 % · 1 sur 8 à +50 % · 1 sur 14 à −25 % ou pire (toutes sociétés : 61 %, 1 sur 4, 1 sur 16, 1 sur 12). Le portefeuille sur 1 an : bat la société moyenne 9 fois sur 10 (7 en chiffres prudents), perd de l\'argent 1 fois sur 14 (1 sur 5).</p>' +
    trackBox() +
    "<p class=\"small lgw\">📧 <b>Automatique</b> : le lundi, la sélection avec ✅ feu vert ou ⏸️ en attente pour chaque société ; dès qu'une société ⏸️ du 🎯 repasse au-dessus de sa moyenne 10 semaines, un email « feu vert » ; dès qu'une société remplit en cours de semaine toutes les conditions de la place 📣 de la sélection, un email « démarrage » ; après « Je l'ai acheté » : un email à chaque palier de −10 %, à la protection de −30 % et au rappel des 6 mois (garder si encore dans le 🎯, sinon vendre) ; un email quand l'alerte krach s'allume ou s'éteint ; 📊 un bilan chaque trimestre (suivi réel, règles en réel, pistes) et le point de revue le 31/01/2027.</p>" +
    (function () {
      var W = (rankData() || {}).watchdog;
      return (
        "<p class=\"small lgw\">🔎 <b>Auto-surveillance</b> : chaque soir, l'outil vérifie que la méthode garde son avantage (suivi réel 📒 et étude du soir) ; il ne change jamais ses règles seul, mais envoie un email de revue si le suivi réel sort nettement de la fourchette d'une méthode qui marche (moins d'une fois sur 1 000 par hasard) ou si l'étude du soir faiblit. Chaque règle (🔊 📣 ⏸️) est aussi suivie sur les vraies sélections, sans alerte : il faudra plusieurs années pour la juger. Les révisions des analystes sont testées seules dès qu'il y a un an d'archive (💡 email si la piste se confirme). Un second programme, écrit à part, refait aussi chaque soir le classement et la sélection des 5 à partir des mêmes cours : le moindre écart avec le calcul principal part dans l'email de contrôle." +
        (W
          ? ' État : ' +
            (W.status === 'ok' ? '✅ avantage intact' : '⚠️ ' + esc(W.reasons.join(' ; '))) +
            ' (' +
            shortDate(W.checked) +
            ').'
          : '') +
        '</p>'
      );
    })() +
    '<p class="small lgw">⚠️ Si le marché perd 20 % en un an, la méthode souffre (−12,5 pts) : une alerte rouge s\'affiche en haut. 😱 Si plus de 20 % des sociétés touchent leur plus bas de l\'année (panique générale, comme le 4 avril 2025 et le 20 mars 2026), la tuile le signale : pas de vente de panique, les positions touchées par une baisse générale étant mieux reparties que celles touchées seules (2000-2026) ; la protection à −30 % reste la seule vente. 🇪🇺 Hors PEA (Suisse, Royaume-Uni, foncières) : compte-titres seulement.</p>';
  h +=
    '<details class="fsscale more" data-k="lg-tests"><summary>📊 Chiffres détaillés des tests</summary><p class="small">Écart de performance à 6 mois avec la société moyenne de la même semaine. Trois échantillons : 5 ans (≈ 760 sociétés liquides, 2021–2026), 8 ans (≈ 900 sociétés de plus de 500 M€, 2018–2026) et tout l\'historique disponible chez Yahoo (1 067 sociétés, 1997–2026, avec la bulle internet et le krach de 2008).</p>' +
    tbl(
      ['Repère', '5 ans', '8 ans', '29 ans'],
      [
        ['Classement (12 mois parmi le tiers le plus fort + tendance)', '+3,6', '+2,4', '+2,5'],
        ['<b>Classement + pente forte</b>', '<b>+5,1</b>', '<b>+4,1</b>', '<b>+5,5</b>'],
        ['Pente légère', '+0,6', '−1,0', '−0,4'],
        ['Déjà +100 à +200 % sur 12 mois', '+8,3', '+5,0', '+7,4'],
        ['Déjà plus de +200 % : part des chutes de 25 % ou plus', '23 %', '16 %', '16 %'],
        ['Filtres du bouton 🎯, sans les comptes (positif dans chaque période)', '—', '—', '+6,7'],
        [
          '<b>… avec 🔊 volumes ≥ ×1,5</b> (positif dans chaque période ; sans hausse de volume : +5,8)',
          '—',
          '—',
          '<b>+10,2</b>',
        ],
        [
          '<b>… 🔊 + 📣 bond sur gros volume</b> (semaine ≥ +8 % à 3× le volume ; 🔊 sans bond : +9,2 ; net depuis 2009, nul avant)',
          '—',
          '—',
          '<b>+13,2</b>',
        ],
        [
          '<b>… pente moyenne ou +30-60 % mais 📣</b> (repêchée ; sans 📣 : +4,7 ; règles strictes sans 📣 : +7,4 ; mieux dans chaque période)',
          '—',
          '—',
          '<b>+10,0</b>',
        ],
        [
          '<b>Classement + 🔊 volumes ×2</b> (positif dans chaque période ; sans volumes en hausse : +2,3)',
          '—',
          '—',
          '<b>+7,7</b>',
        ],
        ['Classement après une baisse du marché de 20 % sur un an (krach du momentum)', '—', '—', '−12,5'],
        ['Filtres 🎯 vendues à découvert, 🐻 ≥ 0,5 % (2013-2026, Paris et Londres ; sans : +8,6)', '—', '—', '−2,1'],
        ['… dont Paris (28 % de chutes ≥ 25 %, négatif dans les deux périodes)', '—', '—', '−11,6'],
        ['… dont Paris, sans biais du survivant (EODHD, 28/11/2026 ; sans position publiée : −0,8)', '—', '—', '−3,2'],
        [
          "… selon les jours pour couvrir, mesure du coût d'emprunt (30/11/2026 : moins de 3,1 jours / 3,1 à 7 / 7 et plus)",
          '—',
          '—',
          '−3,8 / −2,7 / −1,4',
        ],
        [
          'Filtres 🎯 sous leur moyenne 10 semaines (24 % des cas ; repli de plus de 5 % sur le mois : +5,8)',
          '—',
          '—',
          '+4,9',
        ],
        [
          "Filtres 🎯 près du plus haut : 1er nouveau plus haut de l'année / 2e à 4e / 5e ou plus",
          '—',
          '—',
          '+4,9 / +7 / +4,6',
        ],
        [
          'Filtres 🎯 avec un cours ⚡ très volatil (≥ 80 %/an, 3 % des cas ; 17 % de chutes ≥ 25 % au lieu de 7,5 %)',
          '—',
          '—',
          '0,0',
        ],
        ['🚀 + pente forte + marché non euphorique (5 et 8 ans : hausse ≥ 40 % 1 fois sur 4 à 5)', '—', '—', '+8,1'],
        [
          "📣 Démarrage sur bond, hors 🎯 (semaine ≥ +8 % sur 3 fois le volume, ou 2 fois au plus haut de l'année, en tendance, société classée ; une entrée par bond) : la semaine du bond / 3 semaines après (3 fois le volume seul : +6,7 ; tiers le plus faible sur 12 mois : +3,0)",
          '—',
          '—',
          '+5,5 / +4,8',
        ],
        [
          'Le tracé longue base : plus haut de 5 ans vieux de 2 ans ou plus, creux de 35 % ou plus, puis retour près de ce plus haut : tous / par un bond ≥ +10 % / progressif',
          '—',
          '—',
          '+1,5 / +4,0 / +0,5',
        ],
        ['📣 Démarrage sur bond : avec une longue base avant / sans', '—', '—', '+5,1 / +5,2'],
        [
          "📣 Bond du jour (cours journaliers 2000-2026, 1 107 sociétés, achat à l'ouverture du lendemain, une entrée par semestre) : séance à +8 % ou plus sur au moins 5 fois le volume moyen des 50 séances précédentes, en tendance : 2000-2008 / 2009-2017 / 2018-2026 (en tout +9,3, t 5,3 ; au plus haut de l'année +10,9 ; hors tendance +2,8 ; 📣 de la semaine acheté le lundi +7,1 ; mêmes sociétés achetées le lendemain plutôt que le lundi suivant : +1,1 point, t 2,9 ; dans la sélection du lundi : +0,1 point par an, rien)",
          '—',
          '—',
          '+5,6 / +10,9 / +10,8',
        ],
        [
          "📣 Bond du jour à 4 fois le volume (14/11/2026, Corbion : +8,2 % sur 4,4 fois le 27/10, vue seulement par le 📣 de la semaine ; cours journaliers 2000-2026, 1 119 sociétés, même mesure) : alertes ajoutées entre 4 et 5 fois, 2000-2008 / 2009-2017 / 2018-2026 (en tout +6,1, t 3,1, 550 cas ; au plus haut de l'année +7,8, en dessous +5,5), contre +4,6 / +4,7 / +4,2 pour le 🎯 au feu vert : seuil abaissé de 5 à 4 fois (toutes les alertes à 4 fois +8,2, à 5 fois +9,4 ; 1,4 fois plus d'alertes)",
          '—',
          '—',
          '+6,5 / +6,5 / +5,6',
        ],
        [
          "📣 Bond du jour revérifié sans biais du survivant (22/11/2026, cours journaliers EODHD, 2 036 sociétés dont 694 disparues, au moins 3 M€ par jour à la date comme l'email ; même mesure) : 5 fois le volume ou plus (en tout +6,6, t 3,0, 394 cas) ; alertes ajoutées entre 4 et 5 fois (−2,3, 201 cas) ; 🎯 au feu vert (+3,1), 2000-2008 / 2009-2017 / 2018-2026. Sur les seules sociétés cotées et liquides aujourd'hui, mêmes données : +9,1 et +6,9, comme l'étude Yahoo. Les alertes ajoutées font moins bien que le 🎯 au feu vert dans chaque période : la règle du 14/11/2026 ne tient pas, seuil revenu à 5 fois le 22/11/2026",
          '—',
          '—',
          '+2,1 / +7,6 / +8,9 ; −1,6 / −1,5 / −3,1 ; +4,0 / +3,3 / +2,2',
        ],
        [
          "Autres façons d'arriver plus tôt, même mesure : pocket pivot (Kacher et Morales) / gap achetable / 📣 repéré en cours de semaine avec un volume ramené aux séances écoulées (faux départs : +3,0) / séance à +5 % sur 3 fois le volume",
          '—',
          '—',
          '+0,8 / +2,2 / +6,3 / +4,3',
        ],
        [
          "Ne garder que l'alerte du jour ? 📣 de la semaine sans bond du jour la même semaine ou la précédente (82 % des 📣, 84 par an) : 1997-2008 / 2009-2017 / 2018-2026 (en tout +4,8, t 8,3 ; avec un bond du jour +7,6) ; dans la place 📣 de la sélection, le bond du jour seul : −1,3 point par an : les deux sont gardés",
          '—',
          '—',
          '+3,5 / +5,9 / +4,7',
        ],
        [
          "Bond près du point bas (05/11/2026, exemples Qiagen, Husqvarna, Corbion) : bond du jour (+8 % sur 5 fois le volume) hors tendance à moins de 10 / 20 / 30 % du plus bas d'un an (57 cas seulement à moins de 10 %, t 1,4 ; 16 à 18 % de chutes de 25 % ou plus, deux fois plus qu'en tendance) ; chute puis rebond +5 % : −0,3 ; un jour quelconque près du plus bas : −1,6. Dans la règle actuelle, plus le cours est loin de son plus bas, mieux c'est (+5,7 à +20-35 % du plus bas, +11,0 au-delà de +60 %). Modèle prédictif (régression logistique sur 8 325 bonds, réentraîné chaque année) : à peine mieux que le hasard (AUC 0,53), son meilleur cinquième +5,3 contre +10,8 pour la règle sur 2008-2026 : règle inchangée",
          '—',
          '—',
          '+7,0 / +3,7 / +2,3',
        ],
        [
          "Volatilité implicite (livre « Les secrets du trading sur la volatilité », 05/11/2026 ; VIX 1990-2026, VIX 3 mois 2007-2026) : la peur annonce de bons achats (sélection +20 à +33 % à 6 mois quand le VIX dépasse 25, +13 % entre 16 et 20) ; ne pas acheter quand le VIX ≥ 30 / quand la structure par terme s'inverse (VIX 3 mois sous le VIX) / lignes pondérées par l'inverse de leur volatilité : −3,8 / −2,0 / −1,2 point par an. L'inversion réduit la pire baisse (−56 % → −42 %), mais l'alerte krach du momentum en place fait autant pour −0,6 point (−43 %). Trackers VIX et ventes de volatilité : hors PEA (XIV fermé en 2018 après −96 % en un jour) : rien de changé",
          '—',
          '—',
          '−3,8 / −2,0 / −1,2',
        ],
        [
          "Calendrier saisonnier (ancien outil « PEA Dashboard », 05/11/2026) : il ne se vérifie pas (Tech et Industrie font mieux, pas moins bien, dans leurs mois « défavorables » de décembre à février) ; pas d'achat en août-septembre / en septembre-octobre / de mai à octobre (« Sell in May ») : −7,8 / −8,5 / −19,9 points par an ; secteurs écartés dans leurs mois défavorables : −1,0 : rien de changé",
          '—',
          '—',
          '−7,8 / −8,5 / −19,9',
        ],
        [
          'CAPE de Shiller (ancien outil Rotation PEA : « marché cher » au-delà de 30 ; 1998-2023) : la sélection fait +22,8 % à 6 mois quand le CAPE est entre 30 et 35, +11,9 % entre 20 et 25 ; ne pas acheter au-delà de 30 / de 35 : −12,1 / −5,7 points par an : rien de changé',
          '—',
          '—',
          '−12,1 / −5,7',
        ],
        [
          "« FOMO » (ancien Comité IA : se méfier d'une société déjà montée de +30 % en 1 à 3 mois, 55 % des lignes 🎯) : elles font mieux, +14,1 points à 6 mois contre +9,3, sans plus de chutes ; les écarter du 🎯 / du 📣 / partout : −4,9 / −1,5 / −7,7 points par an. C'est le momentum lui-même : rien de changé",
          '—',
          '—',
          '−4,9 / −1,5 / −7,7',
        ],
        [
          "Gestion de ligne du Comité IA (lignes suivies une à une, face à 6 mois avec protection −30 %) : stop remonté au prix d'entrée une fois +10 % atteint / vente d'un tiers à +20 % dans les 3 mois / les deux : −4,0 / −4,6 / −8,0 points par an, pire baisse −38 / −42 / −36 % contre −45 % ; les lignes coupées à l'entrée remontent ensuite de +10,7 % en moyenne. À risque égal (règle actuelle avec un quart du capital en liquidités), les deux : +1,1 point par an, nul depuis 2018 : rien de changé",
          '—',
          '—',
          '−4,0 / −4,6 / −8,0',
        ],
        [
          "Momentum relatif au secteur (Comité IA) : tiers le plus fort face au momentum médian de son secteur +12,9 points à 6 mois, le plus faible +10,1 (écart t 0,5, plus de chutes : 8,2 % contre 5,7 %) ; secteur fort ou faible : pas d'ordre net : rien de changé",
          '—',
          '—',
          '+3,5 (t 0,5)',
        ],
        [
          "Portefeuille « miroir Buffett » (backtest de l'ancien outil Rotation PEA), revérifié sur les cours réels, dividendes compris : corrélations annoncées de 0,52 à 0,82, mesurées de 0,15 à 0,64 ; achats de 2008 (Goldman Sachs, General Electric) : +312 % annoncés en 3 ans, +22 % et −3 % pour les actions ; miroir (BNP Paribas, Siemens) : +185 % annoncés, −36 % et +84 % ; 25 000 € début 2008 : 25 300 € fin 2012 (42 000 € annoncés), 134 500 € aujourd'hui (+9,3 %/an, pire baisse −49 %). Portefeuille figé de 6 grandes sociétés : rien à reprendre",
          '—',
          '—',
          '+9,3 %/an',
        ],
        [
          "Ventes à découvert dans le sens « squeeze » (ancien Squeeze Hunter : une société très vendue qui bondit forcerait les vendeurs à racheter ; positions publiques AMF et FCA, Paris et Londres 2013-2026, 2 665 bonds) : 📣 démarrage sans position publiée / vendu à découvert à 0,5 % ou plus / à 2 % ou plus : +11,3 / +3,3 / −4,4 points à 6 mois ; à Paris, 📣 vendu à 0,5 % ou plus : −2,5 (25 % de chutes de 25 % ou plus). Les vendeurs à découvert ont plutôt raison : l'écart 🐻 est gardé, 📣 compris",
          '—',
          '—',
          '+11,3 / +3,3 / −4,4',
        ],
        [
          "🚩 📣 qui casse un drapeau, hors 🎯 (hausse d'au moins 30 % en 8 semaines, 2 à 6 semaines de repos sans repli de plus de 15 %, bond qui clôture au-dessus ; 118 cas) : 1997-2008 / 2009-2017 / 2018-2026 (en tout +18,0, t 6,3 ; +29,9 à 12 mois ; même hausse avant le bond sans le repos : +8,8 ; drapeau cassé sans gros volume : +1,8) ; priorité dans la place 📣 : +0,5 point par an (t 1,7), pas dans chaque période : affichage seulement",
          '—',
          '—',
          '+19,7 / +14,6 / +19,5',
        ],
        [
          "Sélection limitée aux 🚩 (portefeuille simulé 1998-2026, tranche sans 🚩 en liquidités ; points de rendement par an face à la sélection actuelle : 1998-2008 / 2009-2017 / 2018-2026) : +18,4 %/an contre +40,1 %, chaque 🚩 fait mieux (+14,3 points à 6 mois contre +9,6) mais il y en a 8 par an en moyenne, aucun certaines années : un tiers du capital investi ; 🚩 d'abord puis la sélection actuelle : +0,4 point par an (t 0,8)",
          '—',
          '—',
          '−18,2 / −26,2 / −11,2',
        ],
        [
          "Figures de la bibliothèque ProRealCode (clôtures hebdomadaires 1997-2026 et cours journaliers 2000-2026) : Gartley / vague de Wolfe / nuage d'Ichimoku, toutes sociétés ; three-line strike de la semaine / 3 semaines serrées puis cassure, en tendance hors 🎯 (forte tendance sans figure : +1,5)",
          '—',
          '—',
          '−1,9 / −1,2 / −0,9 / −0,3 / +2,4',
        ],
        [
          'Figures classiques, sociétés européennes (golden cross et death cross, chandeliers japonais journaliers 2000-2026 et de la semaine, double creux, tête-épaules et son inverse, tasse avec anse, triangle ascendant) : golden cross 10/40 semaines / marteau de la semaine / avalement haussier de la semaine / double creux / tasse avec anse',
          '—',
          '—',
          '−0,8 / −2,0 / −1,0 / −1,7 / +1,5',
        ],
        [
          'Sélection 4 🎯 + 1 📣 au lieu de 5 🎯 (portefeuille simulé 1998-2026, 5 lignes chaque semaine gardées 6 mois, points de rendement par an : 1998-2008 / 2009-2017 / 2018-2026 ; en tout +1,3, t 2,3 ; sur 10 lignes, 8 + 2 : +0,9, positif dans chaque période)',
          '—',
          '—',
          '−0,3 / +1,9 / +2,6',
        ],
        [
          'Seuil de hausse sur 12 mois abaissé à +50 / +40 / +30 % au lieu de +60 % (même portefeuille, points par an ; sur 10 lignes : −0,3 / −0,5 / −0,7) : gardé à +60 %',
          '—',
          '—',
          '+0,1 / +0,3 / −0,1',
        ],
        [
          'Anciennes 🎯 écartées par la pente pendant une consolidation, reprises à la sortie de leur base (nouvelle entrée 🎯 : +5,9) ; gardées 6 mois de plus dans le portefeuille simulé : −0,6 à −0,9 point par an, pas retenu',
          '—',
          '—',
          '+6,4 à +6,9',
        ],
        [
          'Sortie de base seule (8 à 13 semaines près des plus hauts, puis plus haut) : 1 sur 6 rejoint le 🎯',
          '—',
          '—',
          '+1 à +2',
        ],
        ['Au creux (12 mois négatif, sous la moyenne 40 semaines) : écartées', '−3,4', '−2,9', '−3,3'],
      ]
    ) +
    '<p class="small"><b>Règle de revente</b> : 5 premières du classement achetées à leur arrivée, part des positions gagnantes.</p>' +
    tbl(
      ['Sortie', '5 ans', '8 ans', '29 ans'],
      [
        ['<b>Garder 6 mois</b>', '<b>65 %</b>', '<b>64 %</b>', '<b>62 %</b>'],
        ['6 mois, protection −30 %', '62 %', '62 %', '62 %'],
        ['6 mois, stop −15 %', '52 %', '51 %', '55 %'],
        ['Stop suiveur −20 %', '49 %', '46 %', '53 %'],
        ['Vendre sous la moyenne 40 semaines (≈ 200 séances)', '48 %', '46 %', '50 %'],
      ]
    ) +
    xpi(
      "Un stop serré limite les pertes (le pire dixième des positions perd environ 20 % au lieu de 25 %) mais coupe trop tôt des sociétés qui repartent : moins de positions gagnantes, pour un rendement annuel voisin. La protection à −30 % ne sert qu'en cas d'accident. Remonter le stop au prix d'entrée après +10 % ou vendre un tiers à un objectif atteint en avance (règles de l'ancien Comité IA, testées le 05/11/2026) coûte 4 à 8 points par an : moins de risque, mais pas plus qu'en gardant un quart du capital en liquidités."
    ) +
    '</details>';
  h +=
    '<details class="fsscale more" data-k="lg-stress"><summary>🧪 Stress test : au plus haut ? portefeuille simulé</summary>' +
    "<p class=\"small\"><b>Au plus haut ?</b> Parmi les sociétés qui passent les filtres 🎯, celles à leur plus haut et celles 2 à 10 % en dessous ont fait aussi bien (+5 à +10 points à 6 mois selon la période) ; celles à plus de 10 % sous leur plus haut ont fait un peu moins bien, avec deux fois plus de chutes de 25 %. Être près du plus haut n'est donc pas un défaut : c'est le signe que la hausse continue. Le plan d'entrée de la fiche sert seulement à ne pas acheter sur un pic d'une journée.</p>" +
    tbl(
      ['Portefeuille simulé (10 sociétés, gardées 6 mois, frais déduits)', '1997–2008', '2009–2017', '2018–2026'],
      [
        ['Règles 🎯 (sans les comptes)', '+31 %/an', '+40 %/an', '+33 %/an'],
        ['10 sociétés au hasard', '+14 %/an', '+19 %/an', '+11 %/an'],
        ['Perte maximale de la stratégie (marché)', '−51 % (−54 %)', '−27 % (−26 %)', '−39 % (−34 %)'],
      ]
    ) +
    "<p class=\"small\">Les deux premières périodes n'ont pas servi à régler les seuils : ce sont de vrais tests. Les rendements de ce tableau sont gonflés : seules les sociétés encore cotées et liquides aujourd'hui sont dans l'historique. Mesuré sans ce biais (EODHD, sociétés disparues comprises, liquidité connue à chaque date, 2001-2026), 10 lignes font +17,8 %/an et 5 lignes avec la protection −30 % +20,6 %/an, contre +10,0 pour la société moyenne : l'écart à retenir est d'environ +8 à +11 points par an, très inégal selon la période (+22, +2 et +8,5 pour 5 lignes). Les seuils changent peu le résultat (de +29 à +31 %/an en faisant varier hausse mini, hausse maxi et pente) : la méthode ne tient pas à un réglage fin. Elle ne protège pas des krachs : les pertes maximales sont celles du marché.</p></details>" +
    '<details class="fsscale more" data-k="lg-out"><summary>🗑️ Testé et retiré</summary><ul class="plain small">' +
    "<li><b>Achats de dirigeants</b> comme critère principal : environ 4 000 achats en France et en Suède n'ont pas fait mieux qu'un titre pris au hasard une fois publiés (+0,3 point, 48 % de gagnants). Gardés en petit bonus, consultables dans l'onglet Achats. Croisés avec le 🎯 au feu vert (France depuis 2021, Suède depuis 2016) : pas d'avantage, +1,5 point à 6 mois avec un achat de dirigeant dans les 3 derniers mois contre +4,6 sans (moins de chutes, mais moins de hausse, sur peu de cas) ; ce petit bonus sera réexaminé à la revue du 31/01/2027. Revérifié le 28/11/2026 sans biais du survivant (cours EODHD, sociétés disparues comprises) : achat publié +0,4 point à 6 mois (895 cas), achat du DG ou du DAF +1,7, achat dans le 🎯 −0,1 : toujours rien ; les ventes, elles, annoncent une moins bonne suite (passage en vendeurs nets −2,9, t −3,1 ; vente du DG ou du DAF −2,9) : le malus est justifié. Avec ces points, la sélection fait +1,8 point par an sur 2021-2026 et −0,5 sur 2016-2020 : gardés.</li>" +
    "<li><b>Signaux de début de hausse</b> : sortie d'une base longue au plus haut de l'année avant le 🎯 (comme Corbion en septembre 2026 ; 1 463 cas sur 2000-2026 : −0,3 point à 6 mois, 13 % seulement font ensuite un 📣), tendance qui vient de tourner, sortie de creux, compression de volatilité, base serrée, accélération sur 3 mois, croisement de moyennes, recherches Google : pas mieux que la moyenne. Indicateurs de retournement de la bibliothèque ProRealCode (1997-2026) : entrée en étape 2 de Weinstein après une baisse, MACD-V qui repasse au-dessus de 0, divergence haussière du RSI, creux de −30 % puis croisement des moyennes : de −1,7 à −3,5 points à 6 mois face à la moyenne, avec 9 à 14 % de chutes ; seuls 8 à 12 % de ces signaux mènent au 🎯 dans les 6 mois. Le « V » des graphiques (creux de −30 %, rebond de +25 %, volumes en hausse) : au mieux +4,9 points (t 1,3) et 11 % de chutes, contre +8,1 et 7 % pour le 🎯. Signaux censés précéder le prix (27/10/2026) : force relative au plus haut avant le cours, meneuses pendant une baisse du marché, volume cumulé (OBV) au plus haut, accumulation (plus de volume les semaines de hausse), contagion entre sociétés d\'un même métier, saison propre à chaque société : de 0 à +1,2 point à 6 mois, rien d\'utilisable pour arriver plus tôt. Le tracé « longue base » (plus haut de 5 ans vieux de 2 ans ou plus, creux de 35 % ou plus, puis retour près de ce plus haut, 1 395 cas) : +1,5 point seulement ; ce qui compte, c'est le bond sur volume qui l'accompagne parfois, avec ou sans longue base. Seule exception mesurée : le 📣 démarrage sur bond, montré à part dans le classement (hors note) ; depuis le 27/10/2026, la meilleure société qui démarre ainsi prend une place sur cinq de la sélection.</li>" +
    "<li><b>Garder une ancienne 🎯 en consolidation</b> (22/11/2026, portefeuille simulé 1998-2026, frais compris) : garder 6 mois de plus une ligne encore forte dont seule la pente est retombée fait moins bien que de la vendre pour la nouvelle sélection : −0,6 à −0,9 point par an sur 5 lignes, −0,2 à +0,6 sur 10 ; garder toute ligne encore forte, jusqu'à −3,2. Moins de frais, mais pas assez pour compenser, même à 1 % l'aller-retour.</li>" +
    '<li><b>Comptes lus plus tôt</b> (22/11/2026, mai 2024 - mai 2026) : 90 ou 60 jours après la clôture au lieu de 120, la sélection ne fait pas mieux (−0,9 et −0,3 point à 6 mois) : 120 jours gardés, plus prudents.</li>' +
    "<li><b>État du marché et cycle, selon la littérature</b> (22/11/2026, 1998-2026) : après 3 ans de baisse du marché (Cooper et al., 2004), en « panique » (Daniel et Moskowitz, 2016), quand les cours divergent (Stivers et Sun, 2010), courbe des taux inversée (Estrella et Mishkin, 1998), régime agité d'un modèle de Markov (Kritzman et al., 2012) ou marché peu liquide (Avramov et al., 2016), le 🎯 reste devant la moyenne (+11 à +14 points à 6 mois, +6 pendant les récessions de la zone euro). Passer à l'indice ou aux liquidités dans ces moments fait perdre dans au moins 2 périodes sur 3, jusqu'à 28 points par an ; seule la pire baisse se réduit parfois (−29 à −41 % au lieu de −52 %). Le 🎯 a battu la moyenne dans chaque phase du cycle (+7 à +16 points à 6 mois).</li>" +
    "<li><b>Cycle économique</b> (22/11/2026, 1998-2026) : les sociétés des secteurs « portés » par la phase du cycle (carte 🔄 de l'onglet Secteurs, refaite chaque semaine avec les cours connus ce jour-là) n'ont pas fait mieux les 6 mois suivants (+0,1 point face à la moyenne ; portés − à contre-cycle : −2,1, +1,9 et +0,1 selon la période). Toutes les façons de les privilégier ont réduit le gain : portés d'abord −1 à −6 points par an selon la période, 🎯 sans les sociétés à contre-cycle jusqu'à −1,7, 🎯 seulement dans les secteurs portés −12,6 sur 1998-2008. La phase se lit sur la force des secteurs déjà observée, que la hausse sur 12 mois du 🎯 contient déjà : repère gardé, feu 🔄 en gris.</li>" +
    "<li><b>Suivre l'argent « averti » américain</b> (26/11/2026, 1999-2026) : les influenceurs financiers les plus suivis sont en moyenne les moins bons (sur StockTwits, 56 % font perdre 2,3 % par mois à qui les suit) ; le fonds qui copie les meilleures idées des hedge funds (déclarations 13F, publiées 45 jours après) a fait +11,3 % par an de 2012 à 2026 contre +14,5 % pour le S&P 500. Les secteurs forts aux États-Unis annoncent bien un peu ceux d'Europe (+1,7 point sur les 13 semaines suivantes, dans chaque période), mais aucune façon de s'en servir ne bat le 🎯 : secteurs forts aux États-Unis d'abord −2,9 et −5,4 points par an sur 2009-2017 et 2018-2026, 🎯 seulement dans ces secteurs −3,5 à −7,1, les 4 mieux notées de ces secteurs +29 % par an contre +40. La hausse sur 12 mois du 🎯 contient déjà le secteur : rien d'ajouté.</li>" +
    '<li><b>Dividendes</b> (26/11/2026, 2001-2026, sociétés disparues comprises) : après une suppression, une baisse, une hausse ou un premier dividende, rien de net dans les 6 mois en Europe (de −1,0 à +2,7 points face à la moyenne des sociétés ; dans la zone du 🎯, de +0,6 à +5,3, sans écart sûr). Écarter du 🎯 les sociétés qui viennent de supprimer ou de baisser leur dividende : +0,3 point par an, trop peu pour une règle ; donner la priorité aux hausses : −3,8 et −2,2 points par an sur 2001-2008 et 2018-2026.</li>' +
    "<li><b>Attention des internautes</b> (19/11/2026 ; consultations des pages Wikipédia de 699 sociétés depuis 2015, forums sans historique) : consultations doublées en une semaine −1,0 point à 6 mois face à la moyenne des sociétés, −3,8 quand le cours baisse la même semaine ; dans la zone du 🎯, +7,3 contre +2,3 sur 168 cas, mais rien de mieux sur 2015-2019 et l'écart fond quand on ajoute des sociétés : pas retenu. Les volumes (🔊, 📣) mesurent déjà l'attention qui se traduit en achats.</li>" +
    "<li><b>Signaux entourés sur Euronext</b> (18/11/2026, screener ProRealTime) : supertrend adaptatif qui passe haussier, OBV au plus haut, RSI qui remonte depuis 40 et force relative au-dessus de 0 dans les 3 dernières semaines : −1,6 point à 6 mois face à la moyenne des sociétés (1 122 sociétés, 2000-2026, moins bien dans chaque période), chaque signal seul de −0,8 à −1,4 ; dans la zone du 🎯, pas de meilleur moment d'entrée (+2,1 contre +2,6 sans eux).</li>" +
    "<li><b>Figures de l'analyse technique</b> (03/11/2026, 1 100 sociétés européennes, cours journaliers et hebdomadaires depuis 1997-2000) : golden cross (moyenne 10 semaines qui passe au-dessus de la 40, soit environ 50 et 200 séances) −0,8 point à 6 mois face à la moyenne, death cross −1,0 (en cours journaliers, moyennes 50 et 200 séances : −0,6 et −1,6) ; chandeliers japonais (marteau, avalement haussier, étoile du matin, ligne pénétrante, harami, libellule, trois soldats blancs, et leurs inverses baissiers) : rien d'utilisable, sur 5 séances comme sur 6 mois, les figures haussières de −2,0 à +0,6 point, les baissières de −0,5 à +3,4 (elles suivent la hausse d'avant, pas la bougie) ; double creux −1,7, tête-épaules et tête-épaules inversée ±0,5, triangle ascendant +0,8, tasse avec anse +1,5 (+3,0 avec du volume). Une seule figure a tenu dans chaque période : le drapeau cassé par un 📣 (🚩, +18 points à 6 mois), affiché sur le classement ; le drapeau sans gros volume ne rapporte rien (+1,8). Les figures de tendance du plan d'entrée (canal, biseau, triangle) ne prévoient rien non plus (relevés de l'outil depuis mai 2025). Bibliothèque ProRealCode (03/11/2026) : figures harmoniques (Gartley −1,9, papillon −5,8, ABCD −0,7, achat dans la zone du point D −0,9), vagues de Wolfe −1,2, cours qui passe au-dessus du nuage d'Ichimoku −0,9 ; three-line strike, trois intérieures et trois extérieures haussières, pince, bébé abandonné, faux décrochage, PopGun, barres intérieures « The Strat », grande barre et gap caché, méthodes ascendante et descendante : rien au-delà de la tendance d'avant ; 3 semaines serrées et base plate d'O'Neil : +1,3 à +2,4 en tendance, autant qu'une forte tendance sans figure (+1,5) ; grande barre sur gros volume : c'est le 📣.</li>" +
    "<li><b>Essoufflement d'une hausse</b> (sociétés 🎯, 1997-2026) : RSI ≥ 80, divergence baissière, MACD-V sous son signal ou au-delà de 150, 9 semaines de hausse d'affilée, pente qui ralentit, volumes en baisse près du plus haut : aucun ne prévoit une moins bonne suite, à 3 comme à 6 mois. Une hausse déjà très forte ne s'essouffle pas plus : à +250 % du plus bas de l'année, encore +10,6 points (avec 11 % de chutes). Pour la force du signal, seul 🔊 compte (+10,2 points contre +5,8 sans hausse de volume, positif dans chaque période, voir les chiffres détaillés des tests) ; additionner d'autres repères (pente, plus haut, force relative) ajoute autant de fortes baisses que de fortes hausses.</li>" +
    '<li><b>Doublons</b> : Trend Template de Minervini, secteur fort, RSI, F-score 8–9, convergence : rien de plus que le classement.</li>' +
    '<li><b>Momentum résiduel</b> (15/11/2026, portefeuille simulé 1998-2026, 1 119 sociétés) : classer les sociétés sur leur hausse ' +
    'propre, une fois retirée la part qui vient du marché (bêta sur 3 ans), au lieu de leur hausse sur 12 mois : +0,4 / −0,5 / −0,0 point ' +
    'par an selon la période (t −0,2), les deux classements se ressemblant beaucoup (rangs corrélés à 0,90) ; pas moins de pertes en ' +
    '2009 ni en 2020. Moyenne des deux : +0,2 point par an, t 0,3, hasard.</li>' +
    '<li><b>Méthode de Peter Tuchman</b> (17/11/2026, courtier du NYSE, portefeuille simulé 1998-2026) : « après trois pertes de suite, ' +
    "on éteint la machine ». Sauter l'achat de la semaine après 3 semaines de baisse du portefeuille (6 % des semaines) coûte de 1,1 à " +
    '2,3 points par an selon la période ; les achats sautés ont tout de même fait +14,9 % en 6 mois. La pire baisse passe de −45 % à ' +
    '−38 %, mais à part investie égale (94 %) la règle actuelle fait le même rendement avec −43 % : un seul krach, trop peu pour une ' +
    "règle. Mieux vaut acheter chaque semaine, même après des pertes. Le montage qu'on lui prête (repli sur les moyennes " +
    "exponentielles 9 et 15 en tendance, RSI entre 50 et 70) ne prévoit rien seul (+0,5 point à 6 mois) et, pour un 🎯, l'attendre " +
    "plutôt qu'acheter le lundi coûte 0,6 point dans chaque période ; les 🎯 sans repli, RSI au-dessus de 70, font le mieux (+5,3 contre " +
    "+4,6). Ses autres principes (prendre ses gains tôt, stop au prix d'entrée, éviter le FOMO) étaient déjà testés : tous moins bons.</li>" +
    "<li><b>Une seule action, objectif +30 %</b> (17/11/2026) : acheter la meilleure action de la semaine et la vendre à +30 % ou sur garde-fous (stop −15 %, 6 mois au plus) aurait fait +19,5 % par an au lieu de +38,6 % sur 1998-2026, avec une pire baisse de −83 % au lieu de −45 %. L'objectif de +30 % coûte à lui seul de 2 à 20 points par an selon la période : les gagnantes continuent de monter. Avec un objectif de +50 %, une pause pendant les krachs ou l'action qui coche le plus de critères, une seule ligne a encore connu des pertes de 60 à 87 %. La diversification (5 lignes par semaine, gardées 6 mois) reste le meilleur garde-fou.</li>" +
    '<li><b>Nouveautés ProRealCode</b> (08/11/2026, 1 100 sociétés, 2000-2026) : momentum pondéré par les volumes (à hausse égale, +0,3 point à 6 mois seulement), régime du marché tendance / transition / agité (le 🎯 fait mieux que la moyenne dans chacun : aucun à éviter), prix moyen pondéré par les volumes depuis un 📣 bond (rien de plus que « bond tenu » au-dessus de sa clôture). La place de marché vend surtout des systèmes en séance sur indices et devises, hors sujet pour un PEA.</li>' +
    '<li><b>Nouveautés ProRealCode</b> (02/01/2027, codes publiés depuis le 08/11/2026) : surtout de la structure de marché et des outils de séance, hors sujet pour des lignes gardées 6 mois. Testés sur 2001-2026 : régularité de la hausse (entropie de permutation, variance ratio de Lo et MacKinlay, hausse par petites touches) : dans la zone du 🎯, le tiers le plus régulier ne fait pas nettement mieux, et le mettre en priorité coûte de 0,2 à 1,1 point par an ; volatilité visée (exposition réduite quand la méthode devient agitée) : pire baisse ramenée de −48 % à −33 % ou −38 %, mais 1,1 à 3,7 points par an de moins. Rien de changé.</li>' +
    "<li><b>Saisonnalité des secteurs</b> : les bons mois de 2018–2021 ne l'étaient plus en 2022–2026 ; acheter les secteurs « saisonniers » n'a rien rapporté.</li>" +
    "<li><b>Peur du marché (VIX, volatilité)</b> : sur 29 ans, l'avantage reste de +4 à +5 points que le marché soit calme ou agité ; seule une baisse de 20 % sur un an est dangereuse (alerte rouge déjà en place).</li>" +
    "<li><b>Plus hauts à répétition</b> : une société qui fait son 2e, 3e ou 4e nouveau plus haut de l'année continue aussi bien (+7 points) ; dès le 5e, un peu moins et plus de chutes (10 % au lieu de 6,5 %), mais trop rare (3 % des cas) pour une règle.</li>" +
    "<li><b>Bêta faible, « loterie », persistance, asymétrie</b> (pistes académiques) : seul le bêta faible fait mieux société par société (+8,8 points contre +6,1, moins de chutes), mais dans un portefeuille de 10 lignes l'écart tombe à +0,6 point par an : pas retenu, pour garder l'outil simple.</li>" +
    '<li><b>Variantes du momentum</b> (hausse hors effet marché, hausse « en petits pas », part des mois en hausse) : rien de mieux que la hausse sur 12 mois. Seul garde-fou retenu : ⚡ cours très volatil.</li>' +
    "<li><b>Moment d'achat</b> : attendre un repli, un RSI plus bas, plusieurs semaines de hausse ou un cours calme n'a pas fait mieux ; un cours très au-dessus de sa moyenne n'est pas un danger (+8 à +10 points). Le mois d'achat change d'une période à l'autre. Seule règle retenue : au-dessus de la moyenne 10 semaines. <b>Quand passer l'ordre</b> : la sélection part le lundi soir, après la clôture ; acheter à l'ouverture du mardi (enchère de 9 h), à cours limité. Mesuré sans biais du survivant (cours journaliers, 2001-2026, 5 937 achats) : achat et vente à l'ouverture du mardi −0,02 point sur 6 mois face à la clôture du vendredi des simulations, du lundi +0,02, plus tard dans la semaine jusqu'à −0,17 (rien de sûr) ; recevoir la sélection le vendredi soir ne ferait gagner que 0,08 point (t 1,0). Revente : à l'ouverture de la séance qui suit les 6 mois ; attendre quelques jours de plus ajoute 0,1 à 0,3 point, surtout par la hausse ordinaire des gagnantes. Le lundi, l'écart entre plus haut et plus bas atteint 2,7 % en médiane : l'ordre à cours limité compte plus que l'heure.</li>" +
    "<li><b>Gestion du portefeuille</b> (simulation 29 ans) : tailles de ligne selon la volatilité (−1,4 point par an, même perte maximale) ; garder à 6 mois celles encore dans le 🎯 (perte maximale −66 % au lieu de −57 %) ; pause des achats pendant l'alerte krach (perte maximale −51 % au lieu de −57 %, mais environ −1 point par an : compromis, l'outil conseille d'acheter par petites touches) ; dosage selon l'agitation de la stratégie elle-même (Barroso et Santa-Clara, 2015), sans emprunt : à part investie égale, même rendement et pire baisse −38 % au lieu de −43 % (2000-2026), gain modeste sur le risque, proposé à la revue du 31/01/2027. Revérifié sans biais du survivant (EODHD, 2001-2026) : 13 ou 52 semaines, protection −20 % ou −40 % : aucune ne bat 26 semaines et −30 % (la −20 % réduit la pire baisse, −41 % au lieu de −47 %, pour le même rendement à 1 M€ par jour, 0,6 point de moins à 3 M€) ; protection suspendue pendant une panique générale : même rendement, pire baisse −53 % : écartée ; pause des achats pendant l'alerte krach et dosage selon l'agitation : environ 2 points de moins par an, pire baisse −33 % et −30 % au lieu de −47 % : choix à faire à la revue du 31/01/2027. Sur 40 ans d'indices (CAC 40, DAX, STOXX 600, Euro STOXX 50, 1987-2026 ; part de marché de la pause seulement), la pause protège dans les longues baisses (1998-2008, avec 2001-2003 et 2008-2009 : +2,6 à +4,8 points par an, pire baisse −39 % au lieu de −60 % pour le STOXX 600) mais coûte dans les krachs vite rattrapés (1987-1988, 1990-1991, 1995, 2011-2012, 2016, 2020, 2022 : −2 points par an sur 2009-2017) ; avant 1998, période jamais utilisée pour régler l'outil, 0 à 1,7 point de moins par an, pire baisse presque inchangée. Vrai portefeuille de 10, 15 ou 20 lignes (chaque semaine, places libérées reprises dans l'ordre de la sélection, à part égale ; sans biais du survivant, 3 M€ par jour, 2001-2026) : +16,9 / +18,6 / +16,5 %/an, pire baisse −49 / −41 / −37 %, contre +18,9 % et −48 % pour la simulation de l'étude (26 tranches de 5 lignes) : de 10 à 20 lignes, même ordre de rendement (écarts dans la marge du hasard), et moins de baisse avec plus de lignes. Piocher au hasard parmi les 10 premières de la semaine donne +15,0 %/an en médiane (100 tirages, de +12,1 à +18,8 pour 10 lignes) : l'avance tient surtout au groupe des 10, l'ordre de l'outil ajoute environ 2 points par an.</li>" +
    "<li><b>Après un 📣 bond</b> : bond récent, petit ou gros, cours revenu sous la clôture du bond ou pas : tous bons (+10 à +14 points), pas de règle de plus. <b>Force du secteur</b>, <b>ampleur du marché</b> (part des sociétés en tendance) et <b>distance au plus haut</b> : pas d'effet stable. <b>Secteur émergent ou en tendance</b>, même avec 🔊 : rien de plus (dans le 🎯 : +6,6 points contre +8,4 ailleurs ; pour anticiper hors 🎯 : +3,7, comme les autres secteurs). Réserver les 5 sociétés de la semaine à ces secteurs fait même moins bien : +8,5 points à 6 mois contre +10,5 sur 2013-2026 (+7,2 contre +11,0 avant), et moins de fortes hausses (15 % contre 19 %) : il écarte plus de la moitié des sociétés retenues, qui font aussi bien. Comme simple départage : aucun effet.</li>" +
    "<li><b>Indicateurs du plan d'entrée</b> (RSI, MACD, canal de 6 mois, support et résistance), croisés avec le 🎯 au feu vert (1997-2026) : aucun n'aide à choisir le moment, de +7,0 à +8,5 points à 6 mois selon le cas contre +8,1 en moyenne. Un RSI « suracheté » (70 à 80) n'est pas un handicap (+7,9, moins de chutes). Les 4 voyants au vert ne font pas mieux (+8,5, sur 5 % des cas seulement, avec plus de chutes) et, hors 🎯, font moins bien que la moyenne (−0,6). Sur les cours journaliers (2025-2026), les verdicts du plan (entrer, attendre un repli, attendre la cassure) ne se distinguent pas non plus. Avec les niveaux exacts de la page (points hauts et bas touchés au moins 2 fois ; cours journaliers 2000-2026, 1 115 sociétés), le 🎯 au feu vert fait +4,5 points à 6 mois : près d'un support +3,8, après un rebond +3,7, juste sous une résistance +4,1. Compter les rebonds sur un même support avec fort volume (1, 2, 3 ou plus) n'annonce pas la hausse non plus : de −0,4 à +0,1 point à 6 mois, et pas plus de nouveaux plus hauts ensuite. Une cassure de résistance sur volume dans le 🎯 fait +7,3, mais une cassure sur volume sans résistance fait déjà +5,7 : c'est le volume qui compte (🔊, 📣, bond du jour), pas la résistance. Le plan d'entrée reste un repère pour placer un ordre, sans poids dans la sélection.</li>" +
    "<li><b>Allers-retours dans une fourchette</b> (13/11/2026, 1 115 sociétés, 2000-2026) : acheter près du bas d'une action qui oscille depuis un an entre un support et une résistance touchés au moins 2 fois, revendre près du haut : +0,2 % par aller-retour frais compris (médiane −7,1 %), 2,5 points de moins que la moyenne des sociétés sur la même durée, dans chaque période. Le support cède 6 fois sur 10 et l'objectif n'est pas atteint plus souvent que si le cours allait au hasard (29 % contre 29 %). Même verdict avec une fourchette de 6 mois, plus large, plus régulière ou sans arrêt, et aucun critère visible à l'achat (contacts, demi-cycles, largeur, allers-retours déjà réussis sur la même action) ne fait de meilleurs candidats. Dans un canal haussier (deux lignes parallèles qui montent), même verdict : −0,3 point ; croisé avec le momentum du 🎯, +0,7 seulement par aller-retour, quand le 🎯 gardé 6 mois fait +3,6 : la revente à la ligne haute et l'arrêt coupent la hausse. Repéré dès sa naissance (deux creux montants, achat sur le second), le canal casse 9 fois sur 10 avant un deuxième aller-retour : écart nul, moins bien que de garder l'action. Acheter la cassure par le haut d'un canal établi ou d'une fourchette plate : +0,7 à +3,1 points à 6 mois, moins que le 🎯 (+4,3), et 2 cassures sur 3 repassent sous la ligne dans le mois. Le canal naissant cassé sur gros volume est très bon par événement (+13 points à 6 mois), mais il ne change rien à la sélection : la place 📣 a déjà un candidat 93 % des semaines ; seul dans cette place, −1,2 point par an.</li>" +
    "<li><b>Tout croiser à la fois</b> : un modèle statistique appris sur 1997-2012 avec 24 éléments de l'outil (hausse, pente, volatilité, volumes, plus hauts, secteur, taille, marché, mois…), jugé sur 2013-2026, années jamais vues. Dans sa version la plus solide (éléments comparés semaine par semaine, objectif : être parmi les 10 % meilleures, réappris chaque année, réglages choisis sur 1997-2012 seulement), son tiers le plus favorable parmi les 🎯 a fait +9 points à 6 mois contre +5, avec 17 % de fortes hausses (+50 % ou plus) contre 6 % et presque autant de chutes (8 % contre 6,5 %), sur 2013-2019 comme sur 2020-2026 (t 2,6 pour un seuil de 3). Mais pour choisir les 5 sociétés de la semaine, il ne fait pas mieux que la priorité actuelle aux volumes en hausse (+9,4 points contre +9,6) : la règle 🔊 capte déjà ce gain. Seul, sans les règles, il double les chutes : ce qui annonce le plus une forte hausse est un cours agité, qui annonce aussi les fortes baisses.</li>" +
    "<li><b>Résultats publiés</b> (2020-2026) : la surprise sur le bénéfice n'aide pas à choisir dans le 🎯 ; acheter 1 à 2 semaines avant la publication n'a pas été pire, plutôt mieux (+5,1 points contre +3,6, moins de chutes) : inutile d'attendre les résultats. Trop peu d'années pour en faire une règle.</li>" +
    '<li><b>Rattrapage</b> : les sociétés en retard dans un secteur qui démarre ne rattrapent pas.</li>' +
    "<li><b>Attendre le bon moment du marché</b> pour entrer : pas de gain mesurable. Un marché pessimiste (peu de sociétés en tendance) a précédé de meilleurs six mois sur 2013-2026, de moins bons sur 2000-2012 ; acheter pendant ou juste après une panique (plus de 20 % des sociétés au plus bas de l'année, comme en avril 2025 et en mars 2026) n'a rien donné de fiable (t ≤ 1,5). Le 🎯 garde son avance dans tous les cas (+6 points, +8 à +11 après une panique).</li>" +
    '<li><b>Stops serrés et sorties sur moyennes mobiles</b> : moins de positions gagnantes (voir le tableau).</li>' +
    '<li><b>Volumes : variantes</b> (4, 10 ou 20 semaines, ×1,5 à ×3, avec ou sans hausse du cours) : toutes positives ; ×2 sur 10 semaines retenu, le plus simple et le plus stable.</li>' +
    "<li><b>Valeur intrinsèque, figures chartistes</b> : non testables sur l'historique (données du jour seulement), retirés des filtres, consultables sur les fiches.</li></ul></details>";
  h +=
    '<details class="fsscale more" data-k="lg-lim"><summary>⚖️ Fiabilité des chiffres : du flatteur au prudent</summary>' +
    '<p class="small">🎯, écart à 6 mois avec la société moyenne de la même semaine, dividendes inclus :</p>' +
    tbl(
      ['Étape', 'Écart'],
      [
        ["Tout l'historique, 1997-2026", '+8,1 pts'],
        ['Années jamais vues au réglage, 2013-2026', '+7,1 pts'],
        ['… moins 1 % de frais par achat-vente', '+6,1 pts'],
        ['… moins 2 % de sélections supposées en faillite (−100 %)', '<b>+3,8 pts</b>'],
        [
          'Mesuré sans biais du survivant : toutes les sociétés, disparues comprises, liquidité connue à la date (EODHD, 2001-2026)',
          '+6,1 pts',
        ],
        ['… moins 1 % de frais par achat-vente', '<b>+5,1 pts</b>'],
      ]
    ) +
    '<p class="small">À retenir : <b>environ +4 à +5 points tous les 6 mois</b> face à la société moyenne (≈ +8 à +10 par an) : +5,1 mesurés avec les sociétés disparues, +3,8 avec une hypothèse sévère de faillites ; très inégal selon la période (+10, +2 et +6 avant frais sur 2001-2008, 2009-2017 et 2018-2026), avec des années nulles ou en perte. Sur les cours gratuits (sociétés disparues absentes, années 2000 mal couvertes), l\'avance n\'est que de +3 à +5 points par an selon le nettoyage des cours (🪞 ci-dessous) : le chiffre réel peut être nettement plus bas.</p><ul class="plain small nomax">' +
    "<li>💧 <b>Taille des sociétés</b> (sans biais du survivant, 2001-2026) : l'avance vient surtout des sociétés moyennes : +20,6 %/an pour celles qui échangent au moins 1 M€ par jour, +18,7 % au seuil de 3 M€ du 🎯, +13,1 % au-dessus de 10 M€, contre +10 % environ pour la société moyenne. Le seuil de 3 M€ est gardé : 1 M€ ne fait pas mieux de façon sûre (t 0,8).</li>" +
    '<li>🧾 <b>Face à un fonds indiciel</b>, mêmes années, sociétés disparues comprises : iShares STOXX Europe 600 +7,0 %/an depuis 2005 contre +17,3 % pour la méthode ; Amundi MSCI World éligible au PEA +12,9 % depuis 2009 contre +18,2 % ; Amundi PEA MSCI Europe +9,7 % depuis 2019 contre +16,5 % (frais de 0,3 % par achat ou vente déduits, pas vos frais réels).</li>' +
    "<li>🪦 <b>Biais du survivant</b> : mesuré le 22/11/2026 avec EODHD (12 bourses de l'étude, Milan absent ; 2 036 sociétés, dont 694 disparues depuis). Avec les sociétés disparues et la liquidité connue à chaque date, la sélection fait +20,6 %/an contre +10,0 pour la société moyenne (2001-2026), au lieu de +40,1 contre +14,0 sur les seules sociétés cotées et liquides aujourd'hui. L'essentiel du biais vient de ce choix des sociétés d'aujourd'hui, qui ont grandi, pas des faillites : 4 % des choix disparaissent dans les 6 mois, en moyenne +2 % (rachats surtout). Chaque règle revérifiée sur ces données : ⚡ aide dans chaque période ; aucune autre ne change le résultat de façon sûre (📣 dans l'ordre et pente du canal un peu moins bons dans chaque période, t inférieur à 2 : à revoir à la revue du 31/01/2027). Alerte « 📣 Bond du jour » : +6,6 points à 6 mois à 5 fois le volume ou plus, −2 entre 4 et 5 fois (+6,9 sur les seules sociétés d'aujourd'hui) : le seuil de 4 fois ne tenait pas, revenu à 5 fois le 22/11/2026. Contrôle indépendant par le facteur momentum européen de Kenneth French, calculé avec les sociétés disparues : +9,7 % par an contre +10,0 % pour nous (1998-2026, corrélation 0,83).</li>" +
    "<li>🎲 <b>Trop d'essais</b> (512 réglages) : chiffre retenu sur les années jamais vues (réglages choisis sur 1997-2012, les nôtres 13<sup>es</sup> sur 512) et seuil exigeant t ≥ 3 au lieu de 2 (Harvey, Liu et Zhu, 2016). Le 🎯 passe (t 3,3) ; 📣 non (rien avant 2013) ; ⏸️ et ⚡ faibles depuis 2013. Ratio de Sharpe « dégonflé » (Bailey et López de Prado, 2014) : sur les sociétés d'aujourd'hui, 99,5 % de chances d'une avance réelle même en comptant 1 000 essais ; corrigé du biais du survivant (EODHD), 81 % pour 100 essais et 57 % pour 1 000 : avance probable, pas prouvée. Contrôle hors échantillon (23/11/2026) : sur 1991-1997, années jamais utilisées pour régler les règles, sociétés disparues comprises et 3 M€ par jour à la date, le 🎯 fait +35,2 %/an contre +20,3 pour la société moyenne (choix à 6 mois +7,9 points, t 3,5 ; chaque année de 1990 à 1998 au-dessus) ; univers mince (76 à 198 sociétés investissables, surtout Paris et Stockholm) et années favorables aux stratégies de tendance en Europe (Rouwenhorst, 1998) : une confirmation, pas une preuve. Réglages revérifiés sans biais du survivant sur 1991-2026 (23/11/2026, 3 M€ par jour, quatre périodes dont 1991-1997) : aucun réglage voisin (3 ou 8 sociétés par semaine, garder 17 ou 39 semaines, protection à −20 % ou −40 % ou aucune, seuils de hausse 15 % plus bas ou plus hauts, hausse mesurée sur 9 ou 15 mois) ni aucune règle enlevée ne fait mieux dans les quatre périodes avec t ≥ 3 : les réglages sont sur un plateau, pas sur un pic. Au plus près, à revoir à la revue du 31/01/2027 : moins de 📣 (sans 📣 dans l'ordre, t 2,2 ; sans la place 📣, t 1,8) et 3 sociétés par semaine au lieu de 5 (t 2,2), mieux dans chaque période sans être tranchés. Le momentum simple fait à peine moins bien (pas significatif) : l'avance vient surtout de la hausse en tendance. Achats de décembre et de janvier : les meilleurs à 6 mois (+11 points face à la société moyenne), pas d'effet janvier à craindre.</li>" +
    "<li>🇺🇸 <b>Contrôle sur les États-Unis</b> (≈ 1 500 sociétés du S&amp;P 1500, mêmes règles, aucun réglage) : +3,6 points à 6 mois sur 1997-2026 (t 2,3), moitié moins qu'en Europe ; sur 2013-2026, +2,5 (t 1,0 : pas significatif), +1,5 après frais, −0,8 avec les faillites supposées. L'avantage n'est donc pas universel : net en Europe, faible aux États-Unis ces dernières années ; d'où le suivi réel. Sans biais du survivant (EODHD, 22/11/2026 : toutes les actions américaines, 3 535 disparues comprises, les 1 500 plus échangées à chaque date, 2001-2026) : +8,3 %/an contre +9,3 pour la société moyenne et +8,6 pour le S&amp;P 500, aucun avantage ; il venait du choix des sociétés d'aujourd'hui (+29,8 %/an sur elles). C'est un avertissement : l'avance européenne (+10 points par an mesurés sans biais) n'est pas une loi générale. Londres, même contrôle (EODHD, 23/11/2026 : 867 sociétés britanniques dont 389 disparues, 3 M€ par jour à la date, 2001-2026) : +11,7 %/an contre +8,5 pour la société moyenne et +3,5 pour le FTSE 100 dividendes compris, soit +3,3 points par an (+0,5 / +3,7 / +4,7 selon la période, t 1,3 : pas significatif) ; +17,5 sur les seules sociétés d'aujourd'hui. L'avance se retrouve en petit à Londres, pas aux États-Unis : elle semble propre aux marchés européens du PEA, d'où l'importance du suivi réel. Suisse : trop peu de sociétés assez échangées (57 en 2010) pour tester. Varsovie, place de l'UE éligible au PEA jamais vue par l'outil (EODHD, 23/11/2026, 104 sociétés liquides dont 15 disparues) : 12 sociétés investissables par semaine à 3 M€ par jour, 24 à 1 M€ : trop peu pour que la méthode ait un sens (5 choix parmi 12) ; à 1 M€, les choix battent la moyenne de ces sociétés de +5 points à 6 mois dans chaque période. Athènes, Prague, Budapest, Bucarest et Zagreb : trop minces.</li>" +
    "<li>💶 <b>Frais, impôts, dividendes</b> : dividendes inclus (cours ajustés) ; frais de 0,5 à 2 % par achat-vente selon le courtier (plus 0,4 % de taxe à l'achat des sociétés françaises de plus d'1 Md€) ; chaque ligne fait environ 2 achats-ventes par an : à 1 % l'aller-retour, 2 % par an partent en frais, à 0,2 % seulement 0,4 % ; le choix du courtier pèse donc autant qu'une règle ; dans un PEA, aucun impôt tant que l'argent y reste, puis 18,6 % des gains en prélèvements sociaux après 5 ans (taux 2026), comme pour un fonds indiciel dans le même PEA.</li>" +
    "<li>💎 <b>Valeur</b> testée d'abord sur 2024-2026 (+5,1 points à 6 mois, t 1,7), puis sur 25 ans avec les comptes historiques d'EODHD (27/11/2026, sociétés disparues comprises) : +2,7 points à 6 mois face à la société moyenne et 6 % de chutes de 25 % contre 10 % ; en portefeuille +13,6 % par an contre +10,0, mais l'avance vient de 2001-2017 (+6,6 et +4,9 points par an), quand la plupart des sociétés disparues manquent dans les comptes d'EODHD ; sur 2018-2026, la période complète, −1,1 point par an. Dosage : 70 % 🎯 + 30 % 💎 +17,9 % par an et pire baisse −45 %, contre +19,2 % et −48 % pour le 🎯 seul. Ni confirmé ni démenti (règle des 3 périodes) : gardé, à revoir à la revue du 31/01/2027.</li>" +
    "<li>📊 <b>Comptes solides</b>, exigés en direct pour le 🎯 : mesurés d'abord sur 2 ans (mai 2024 - mai 2026, rien de prouvé), puis sur 25 ans avec les comptes historiques d'EODHD (27/11/2026, sociétés disparues comprises) : sélection simulée +19,2 % par an avec le filtre, +20,4 sans. Le filtre aide sur 2001-2008 (+3,2 points par an), presque rien sur 2009-2017 (+0,9) et coûte 6,5 points par an sur 2018-2026, la période aux données les plus complètes ; à couverture égale des comptes, il perd dans 2 ou 3 périodes sur 3 (t −0,9 à −1,9). Dans la zone du 🎯, les comptes en dégradation font aussi bien que les solides (+4,3 contre +3,4 points à 6 mois), et les points d'alerte de la lecture des comptes n'y changent rien. Pas assez net pour retirer le filtre (règle des 3 périodes) : gardé, à trancher à la revue du 31/01/2027.</li>" +
    "<li>⚖️ <b>Répartir selon le potentiel</b> (28/11/2026, 25 ans, sociétés disparues comprises, sélections identiques) : donner plus aux plus fortes hausses de la sélection a rapporté +21,9 % par an contre +20,4 avec des lignes égales, mieux dans les 3 périodes mais pas assez net pour changer la règle (t 2,6, seuil 3), avec une pire baisse de −50 % au lieu de −47 % ; selon le rang de la sélection +21,3 % (rien en 2009-2017). Le potentiel des analystes ne se teste pas (Yahoo et EODHD ne donnent que l'objectif du jour) et il est le plus faible pour les plus fortes hausses (objectifs en retard sur le cours) : donner plus aux hausses les plus faibles de la sélection a coûté 2 points par an (t −3,0). Contrôle sur 1991-1997, années jamais utilisées pour régler l'outil (29/11/2026, cours EODHD depuis 1988, sociétés disparues comprises) : donner plus aux plus fortes hausses y fait aussi mieux (+38,2 % par an contre +35,2) ; sur 1991-2026, +24,4 % contre +22,6, mieux en moyenne dans les 4 périodes, mais à égalité sur 2009-2017 et avec des baisses plus profondes (−40 % au lieu de −32 % sur 2009-2017) ; toujours sous le seuil (t 2,5). Lignes égales gardées, répartition selon le momentum à revoir à la revue du 31/01/2027.</li>" +
    "<li>🛑 <b>Protection posée chez le courtier</b> (28/11/2026, 25 ans, cours journaliers EODHD, sociétés disparues comprises) : un ordre stop à −30 % déclenché en séance a rapporté +19,3 % par an, contre +20,4 % pour la règle testée (vendre quand une semaine finit à −30 % ou pire), moins bien dans chacune des 3 périodes (t −2,9) : il vend 1 ligne sur 5 au lieu de 1 sur 7, souvent sur un creux passager. Déconseillé. L'alerte du soir actuelle (clôture du jour, vente le lendemain) fait aussi un peu moins bien : +19,9 % par an (t −2,1). Sans protection : même rendement, mais pire baisse de −56 % au lieu de −47 %.</li>" +
    "<li>🚢 <b>Le cas Frontline : acheter plus tôt ?</b> (28/11/2026, 25 ans, sociétés disparues comprises) : Frontline est entrée dans le 🎯 le 28/11/2025, à 27 % de sa hausse, mais 98e sur 140 candidates pour 4 places, sans aucun 📣 bond ; elle a été choisie le 12/06/2026, à 63 % de sa hausse, une fois ses comptes devenus solides (le 18/09 sans le filtre des comptes). C'est l'habitude du momentum : sur 1 115 grandes hausses (cours doublé en un an), la première sélection arrive à 73-85 % du chemin. Acheter plus tôt, c'est parier sur les entrées dans le 🎯 : environ 1 sur 20 double dans l'année, contre 1 sur 8 parmi les choix de la sélection. Trois façons de prendre les hausses plus tôt, testées : nouvelles venues d'abord −3,1 points par an (t −2,7), hausse sur 3 mois d'abord −0,6, hausse sur 12 mois jusqu'à la dernière semaine −0,5 (moins bien dans les 3 périodes). Ordre gardé.</li>" +
    "<li>🧮 <b>Autres lectures des comptes</b> (28/11/2026, 25 ans, sociétés disparues comprises) : la zone de détresse d'Altman (🧯) et le profil Beneish (🔍) n'annoncent pas une moins bonne suite parmi les sociétés du 🎯 (+4,4 et +3,9 points à 6 mois, contre +3,4 pour toute la zone) ; les écarter de la sélection ne change rien (t 0,8 et 0,1). Rentabilité brute, croissance de l'actif, régularisations : aucun filtre qui fasse mieux dans les 3 périodes. La formule magique de Greenblatt, le nombre de Graham et la valeur rentable de Novy-Marx font moins bien que le 💎 sur chaque période (+8,1 à +11,8 % par an contre +14,0). Un cœur indiciel (70 % dans la société moyenne) coûte 6 points par an sans réduire la pire baisse. 🧯 et 🔍 restent une information sur les comptes. Rien de changé.</li>" +
    "<li>🛠️ <b>Vos screeners ProRealTime</b> (28/11/2026, cours journaliers EODHD 2001-2026, sociétés disparues comprises, une entrée par société et par semestre) : Parrish Minimal v2 +0,8 point à 6 mois face à la société moyenne (t 2,9), Wyckoff phase D +0,6, points et figures (double ou triple sommet cassé) +0,0, triple sommet seul −0,3, contre +1,9 pour la zone du 🎯 mesurée de la même façon. Aucun ne fait mieux que la moyenne dans chaque période avec t ≥ 3. Dans la zone du 🎯, une cassure en points et figures fait +3,3, mieux que la zone seule dans les 3 périodes ; mise en priorité dans la sélection (29/11/2026), elle fait −0,4 point par an : rejetée. Le 29/11/2026, six autres de vos screeners, oubliés par l'inventaire de la veille : Mental Models v3.2 +0,1, Optimal Point d'Achat v3.1 −0,3, pré-short-squeeze v1.0 −0,8, LPS + OBV v5.5 +0,4, points et figures au code exact +0,1, confirmation de tendance des achats de dirigeants +0,2 (Paris et Stockholm depuis 2016) : aucun ne bat la moyenne. Dans la zone du 🎯, le pré-squeeze (+3,5) et les points et figures (+2,9) font mieux que la zone seule dans les 3 périodes ; mis en priorité dans la sélection, ils changent à peine le rendement (+0,1 à +0,3 point par an, pas mieux dans chaque période, t 0,4 à 1,4) : rejetés. Avec une position courte publique de 5 % ou plus (Paris, registre AMF), le pré-squeeze fait +0,5 sur 82 cas seulement : rien de net.</li>" +
    '<li>🐸 <b>Hausse régulière ou par bonds</b> (« grenouille dans la casserole », Da, Gurun et Warachka, 2014 ; 28/11/2026, 25 ans) : dans la zone du 🎯, les hausses faites de petites séances régulières font +2,4 points à 6 mois, celles faites de quelques bonds +1,5, dans chaque période ; écarter les secondes ne change pas la sélection (+20,7 % par an dans les deux cas, t 0,1).</li>' +
    "<li>📦 <b>Moins de lignes, autre repère</b> (28/11/2026, 25 ans) : 3 lignes à la fois (les premières de la sélection dès qu'une place se libère, gardées 6 mois) +12,5 % par an avec une pire baisse de −70 %, 5 lignes +17,5 % (−62 %), contre +20,7 % (−47 %) pour les tranches de la méthode. Le screener « Momentum PEA » d'octobre 2026 (10 plus fortes hausses revues chaque mois) +16,3 % par an : la sélection fait mieux sur 2001-2008 et 2018-2026, moins bien sur 2009-2017.</li>" +
    "<li>🗂️ <b>Inventaire des idées</b> (28/11/2026, complété les 29 et 30/11 et le 13/12/2026, 🎓 ci-dessous) : toutes les idées proposées depuis mai 2026 et celles des anciens outils (Rotation PEA, Comité IA, Squeeze Hunter, Catalyst Hunter, screeners ProRealTime) sont testées, y compris, par des mesures approchées, les quatre dites sans historique (🧪 ci-dessous) ; restent l'objectif de cours des analystes et le coût d'emprunt lui-même (aucun historique), et deux screeners dont le code n'a pas été retrouvé (Inflexion v10, tableau de bord v8 ; leurs éléments sont testés). Les dernières (croissance des bénéfices du CANSLIM d'O'Neil, PEG de Lynch, dérive après résultats sur 25 ans, cassure en points et figures dans la sélection, six screeners oubliés par l'inventaire, répartition selon le momentum sur 1991-1997) ont été testées le 29/11/2026 : rien de changé. Liste complète : research/README.md du dépôt.</li>" +
    "<li>🧪 <b>Idées sans historique</b> (30/11/2026, mesures approchées, sociétés disparues comprises) : <b>révisions des analystes</b> (bénéfices attendus, gardés par EODHD depuis 2018) : dans la zone du 🎯, les sociétés révisées à la baisse font aussi bien que les autres (+4,1 points à 6 mois contre +3,0 pour les hausses), et les écarter n'ajoute que 0,2 à 0,6 point par an (t 1,0). <b>Coût d'emprunt</b>, mesuré par les jours pour couvrir (positions courtes AMF rapportées aux échanges, Paris 2013-2026) : il n'ajoute rien à 🐻, les sociétés vendues à découvert font moins bien quel que soit ce nombre. <b>Comité d'IA</b> de 13 experts rejoué avec Claude Sonnet 4.5, sorti avant la période jugée (octobre 2025 - août 2026, 1 607 avis, 8 $) : ses ACHETER ne font pas mieux que ses ÉVITER (−1,7 et −0,7 point en 13 semaines face à la zone), et ses 5 sociétés préférées +1,5 point contre +4,5 pour la sélection, qu'il juge rarement bonne à acheter. <b>Catalyseurs biotech</b> de Catalyst Hunter (ClinicalTrials.gov, 78 sociétés cotées, 2001-2026) : acheter 13 semaines avant la fin d'un essai de phase 2 ou 3 et vendre 8 semaines après fait −0,2 point face à la société moyenne (t 0,0), même en connaissant la date d'avance. Rien de changé.</li>" +
    "<li>🎓 <b>Pistes d'un professeur de finance</b> spécialiste du momentum (13/12/2026, cours Yahoo des sociétés encore cotées, 1998-2026, puis mesures exactes des trois articles qu'il cite) : <b>se limiter aux grandes sociétés</b> fait moins bien dans chaque période (−15 points par an ici, chiffre gonflé par le biais du survivant ; sans ce biais, le seuil de 10 M€ échangés par jour faisait déjà −2,7 à −6,6 points face aux 3 M€). <b>États du marché</b> (Goulding, Harvey et Mazzoleni : hausse du marché sur 12 mois et sur le dernier mois) : la sélection achetée a gagné en moyenne dans chacun (+12 à +22 % sur 6 mois) ; ne pas acheter quand le marché baisse ou rebondit coûte 2,5 à 3 points par an pour une pire baisse de −37 % au lieu de −45 %, le même compromis que la pause pendant l'alerte krach ; n'acheter que quand il monte coûte 14 points. <b>Convexité</b> du dernier mois (Gulen et Woeppel, cours journaliers) : les actions les plus convexes font un peu moins bien le mois suivant (−0,4 point, moitié de l'effet américain), mais pas dans la zone du 🎯, et les écarter coûte 3,2 points par an. Ni la hausse du dernier mois ni l'évolution de la hausse sur 12 mois d'une action n'améliorent la sélection, et la méthode des états du marché semblables (Zakamulin) ne se déclenche presque jamais sur ces données. <b>Protection à −20 %</b> : déjà testée (même rendement, pire baisse plus faible, pas mieux dans chaque période). Rien de changé.</li>" +
    "<li>🧭 <b>Momentum absolu</b> (G. Antonacci, auteur de « Dual Momentum Investing », 18/12/2026, cours gratuits 2001-2026) : rester investi seulement quand le marché a fait mieux que l'Euribor sur 12 mois, lu chaque fin de mois. Sur la société moyenne, sa règle se vérifie : pire baisse −37 % au lieu de −61 %, Sharpe 0,50 au lieu de 0,45, mais tout le gain vient de 2001-2008 (+14,2 % par an contre +1,8) ; ensuite elle perd (+1,3 % contre +8,2 sur 2018-2026). Appliquée à la méthode : pire baisse −34 % au lieu de −48 %, Sharpe à peu près égal (0,61 à 0,66 contre 0,64), rendement plus faible de 1,5 à 2,8 points par an (4,6 en rachetant par tranches) ; mieux sur 2001-2008, moins bien sur 2009-2017 et 2018-2026 : le marché sort de sa tendance 31 % des semaines, souvent à contretemps (2011, 2016, 2018-2019, 2020, 2022-2023). Moins de baisse contre moins de rendement, pas une avance, comme la pause pendant l'alerte krach : rien de changé.</li>" +
    "<li>📉 <b>Courbe, volatilité et ratio de Sharpe</b> (13/12/2026, cours gratuits de Yahoo, toutes les sociétés du catalogue, liquides ou non aujourd'hui, liquidité connue à la date ; seules les sociétés disparues manquent) : sur 2001-2026, volatilité de 22 % par an et pire baisse de −48 %, comme avec EODHD ; ratio de Sharpe de 0,63 au seuil de 3 M€ et 0,88 à 1 M€, contre 0,45 pour la société moyenne et 0,27 pour l'indice STOXX Europe 600. Le rendement au seuil en direct est incertain : +13,6 % par an avec ces cours, contre +18,7 % avec EODHD. Graphique et détails dans le dossier de recherche ; seuil de liquidité à revoir le 31/01/2027.</li>" +
    "<li>📚 <b>Test d'Aronson</b> contre la fouille de données (14/12/2026, conseillé par un professeur de finance) : sur 432 réglages recréés avec les cours gratuits, tous battent la société moyenne (+6,9 points par an en médiane) et le meilleur reste significatif une fois toute la recherche prise en compte (reality check de White : 0,5 à 1,1 %) : l'avance de la tendance n'est pas un artefact. Les réglages fins de la méthode en direct, eux, ne sont pas prouvés (+4,7 points, quart le plus faible, 7 % de probabilité d'un hasard). Prendre maintenant le meilleur réglage serait refaire de la fouille. Rien de changé.</li>" +
    "<li>🪞 <b>Biais de confirmation</b> (18/12/2026, à la demande de François) : déjà contrôlés, le biais du survivant, les données lues avant d'être connues, la fouille de données, les frais et le moment d'achat ; les échecs restent dans le dossier de recherche (presque toutes les idées rejetées) et le registre daté ne se réécrit pas. Trois biais restent. <b>La preuve n'est exigée que dans un sens</b> : une nouvelle idée doit battre la règle en place dans chaque période avec t ≥ 3, mais aucune règle en place ne passe cette barre (sociétés disparues comprises, 2001-2026) : ⚡ aide dans chaque période (t 1,9), la pente du canal et le 📣 dans l'ordre nuisent un peu dans chaque période, 🔊, ⏸️, plafond par secteur, place 📣, comptes solides et 💎 sont mitigés, et la méthode entière ne se distingue pas du momentum simple (t 0,2). Plusieurs règles sont entrées sur des preuves plus faibles (place 📣 : t 2,3, rien en 1998-2008 ; 💎 : t 1,7 sur 2 ans), puis sont restées faute de preuve contre elles : à égalité, la règle en place gagne. <b>Le bilan du 31/12/2028</b>, rejoué avec son propre programme sur toutes les fenêtres de 2 ans de 2008-2026 (cours gratuits) : « on continue » 71 % du temps pour la méthode telle que simulée, mais aussi 59 % du temps pour une sélection tirée au hasard, surtout par « entre les deux » (derrière la société moyenne à cause des frais, devant le fonds) : ce verdict n'apprend presque rien. Face à la seule société moyenne : 59 % contre 16 %, mais la méthode serait arrêtée plus souvent (41 % des fenêtres au lieu de 29 %). Distinguer une avance du hasard en 2 ans demanderait environ 22 points par an. <b>Cours gratuits</b> : leur nettoyage efface aussi de vrais effondrements ; sans lui, l'avance de la méthode passe de +4,9 à +2,9 points par an (surtout 2001-2008) ; les chiffres d'EODHD n'en dépendent pas. Aucune règle de sélection changée (règles figées). Décidé par François le 18/12/2026, avant tout résultat : le bilan de 2028 compare la méthode à la seule société moyenne (le fonds pour information), et après lui, chaque règle en place devra battre la méthode sans elle dans chaque période avec t ≥ 3 pour rester ; avec les chiffres d'aujourd'hui, aucune ne passe et la méthode reviendrait au momentum simple.</li>" +
    "<li>📈 <b>Bénéfices</b> (29/11/2026, 25 ans, sociétés disparues comprises) : dans la zone du 🎯, une dernière période en hausse de 25 % ou plus sur un an (le C du CANSLIM d'O'Neil) fait +3,7 points à 6 mois contre +1,8 sans, dans chaque période ; mais écarter les sociétés sans croissance des bénéfices coûte 3,1 points par an sur 2001-2008 (t 0,1) : rejeté. Dérive après résultats : écarter les plus mauvaises surprises fait à peine mieux (+0,5 point par an, t 1,2). Le PEG de Lynch (10 lignes) fait +12,1 % par an, mieux que la société moyenne mais moins que le 💎. Rien de changé.</li>" +
    "<li>🧾 <b>Émissions d'actions</b> (27/11/2026, 25 ans, EODHD) : dans la zone du 🎯, les sociétés qui ont augmenté leur nombre d'actions de 10 % ou plus font aussi bien que les autres (+3,1 contre +3,0 points à 6 mois) ; les écarter ne change rien (+19,3 % par an contre +19,2). Rejeté.</li>" +
    "<li>📣 <b>Bond avec ou sans résultats</b> (27/11/2026, dates de publication EODHD) : un bond la semaine des résultats et un bond sans résultats ont la même suite (+3,4 et +3,2 points à 6 mois) ; réserver la place 📣 à l'un ou à l'autre ne gagne rien de net (t 0,6 et 0,9), et les dates manquent avant 2009. Rejeté.</li>" +
    '<li>📒 <b>Suivi réel</b> : automatique depuis le ' +
    (function () {
      var T0 = (rankData() || {}).pickTrack,
        d0 = (T0 && T0.since) || '2026-10-18';
      return (
        shortDate(d0) +
        '\u00a0; premiers résultats à 3 mois le ' +
        shortDate(ES.addDays(d0, 91)) +
        ', à 6 mois le ' +
        shortDate(ES.addDays(d0, 182))
      );
    })() +
    " ; email de revue seulement si le réel sort nettement de la fourchette d'une méthode qui marche (voir 🎲 ci-dessous). " +
    'Chaque semaine, les 5 choix, les 10 🎯 suivis et les 💎 sont recopiés une seule fois dans le <a href="' +
    esc(repoUrl()) +
    '/blob/registre/selections.csv" target="_blank" rel="noopener">registre daté</a> (depuis le 13/12/2026), qui ne se réécrit jamais : ' +
    'les semaines passées ne peuvent pas être retouchées après coup. ' +
    "<b>Règles figées jusqu'au 31/12/2028</b> (décidé le 14/12/2026, après le test d'Aronson 📚) : les revues contrôlent le suivi réel " +
    "et les erreurs, sans changer de règle. Si l'email de revue part et que le contrôle suivant le confirme, retour soit au cœur publié " +
    '(les 5 plus fortes hausses sur 12 mois, gardées 26 semaines), soit au fonds indiciel ; bilan le 31/12/2028 face à la société ' +
    "moyenne (l'indice pour information depuis le 18/12/2026, voir 🪞), calculé par un programme écrit dès le 14/12/2026 sur les " +
    'rendements notés chaque semaine dans le registre, pour que les sociétés rachetées ou retirées de la cote comptent aussi. ' +
    'Après le bilan, chaque règle en place devra passer la même barre que les nouvelles idées pour rester (décidé le 18/12/2026) ; ' +
    'détails : dossier de recherche, « Plan figé ».</li>' +
    "<li>🎲 <b>Ce qu'on peut attendre</b> (portefeuille simulé 1998-2026, chiffres prudents : +8 points par an face à la société moyenne, au lieu de +20 simulés ; +10,6 mesurés avec les sociétés disparues, 2001-2026) : battre la société moyenne 7 fois sur 10 sur 1 an, 8 fois sur 10 sur 3 ou 5 ans ; perdre de l'argent sur 1 an 1 fois sur 5, autant que la société moyenne. Une année sur trois fait donc moins bien qu'elle même si l'avantage est réel. Mesuré sans biais du survivant avec un vrai portefeuille de 15 lignes (2001-2026, départs de 4 en 4 semaines) : sur 5 ans, la société moyenne battue dans 96 % des départs (10 lignes : 86 %), le fonds iShares STOXX Europe 600 dans 94 % ; rendement médian +19 %/an, mais +2,6 %/an ou moins pour 1 départ sur 20 ; sur 10 ans, les deux battus à chaque départ (de +11,7 à +24,1 %/an). Pour le prouver en réel (t ≥ 2), il faudrait environ 24 ans de suivi avec l'avantage prudent (4 ans avec l'avantage simulé) : le 📒 suivi réel ne tranchera pas vite. Il sert à repérer une méthode devenue nettement perdante (−8 points tous les 6 mois : 4 à 8 fois sur 10 en 3 ans), avec 0 à 8 % de fausses alertes en 3 ans (revérifié sans biais du survivant : écarts types un peu plus faibles que ceux en service, la fourchette reste prudente ; avantage mesuré +6,2 / +3,3 / +4,2 points à 6 mois selon la période, autour des +4 retenus) ; la règle d'avant (moyenne sous l'indice, une règle de sens contraire sur 30 lignes) aurait alerté presque à coup sûr dès la première année. Sa fourchette attendue (95 fois sur 100 si la méthode marche) est montrée dans l'onglet Alertes (📬 Que sont devenues les sélections ?). Chances propres à chaque société (volatilité, hausse, 🔊) : pas mieux que ces chiffres d'ensemble pour la hausse et les chutes, rien d'affiché.</li>" +
    '<li>🧾 <b>Refaire les calculs</b> : scripts publics dans <a href="' +
    esc(repoUrl()) +
    '/tree/main/research" target="_blank" rel="noopener">research/</a> ; <code>chiffres_cles.py</code> recalcule ce tableau en une commande.</li>' +
    '<li>Une position sur deux seulement bat la société moyenne (53 %) : la méthode gagne surtout par ses fortes hausses. Pas de données gratuites fiables avant 1997.</li></ul></details>';
  return (
    h + '<p class="foot">Tests du 17 au 19/10/2026. Aide à la décision, pas un conseil en investissement.</p></section>'
  );
}
function methodCard() {
  var R = rankData();
  if (!R) return '';
  var st = R.study,
    H = S.methH || 26;
  var h =
    '<details class="card fold proof" id="methode" data-k="meth"><summary>📏 Contrôle recalculé chaque soir</summary>';
  if (st && st['h' + H]) {
    var g = st['h' + H];
    h +=
      '<p class="small">' +
      fmtInt(st.companies) +
      ' sociétés (' +
      esc(st.source || 'cotées') +
      '), chaque semaine du ' +
      shortDate(st.from) +
      ' au ' +
      shortDate(st.to) +
      ' : résultat ' +
      (H === 13 ? '3' : '6') +
      ' mois plus tard, comparé au titre moyen de la même semaine.</p>' +
      '<div class="segs" role="group" aria-label="Horizon">' +
      [
        [13, 'à 3 mois'],
        [26, 'à 6 mois'],
      ]
        .map(function (x) {
          return (
            '<button class="' +
            (H === x[0] ? 'on' : '') +
            '" data-a="methH" data-v="' +
            x[0] +
            '">' +
            x[1] +
            '</button>'
          );
        })
        .join('') +
      '</div>' +
      '<div class="tablewrap"><table class="grid cards"><thead><tr><th>Groupe</th><th class="num">Écart moyen</th><th class="num">Battent la moyenne</th><th class="num">Fiabilité</th></tr></thead><tbody>' +
      st.groups
        .map(function (gr) {
          var o = g[gr.key];
          if (!o || o.mean == null) return '';
          var t = o.t,
            rel = t == null ? 'n.d.' : Math.abs(t) >= 3 ? 'solide' : Math.abs(t) >= 2 ? 'probable' : 'incertain';
          return (
            '<tr><td class="c-name" data-l="Groupe">' +
            esc(gr.label) +
            '<small>' +
            fmtInt(o.n) +
            ' relevés sur ' +
            o.weeks +
            ' semaines</small></td><td class="num" data-l="Écart"><b class="' +
            (o.mean >= 0 ? 'pos' : 'neg') +
            '">' +
            (o.mean >= 0 ? '+' : '') +
            fmtN(o.mean, 1) +
            ' pts</b></td><td class="num" data-l="Battent">' +
            o.beat +
            ' %</td><td class="num" data-l="Fiabilité">' +
            rel +
            (t != null ? '<small>t ≈ ' + fmtN(t, 1) + '</small>' : '') +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table></div>' +
      xpi(
        "« Fiabilité » : écart moyen rapporté à sa variabilité d'une semaine à l'autre, corrigé du chevauchement des périodes (t). Solide à partir de 3, probable à partir de 2. Les sociétés disparues de la cote ne sont pas dans l'étude : les titres effondrés y paraissent donc un peu meilleurs qu'en réalité. Comptes : connus 120 jours après la clôture de l'exercice."
      );
  }
  return h + '</details>';
}
function vAide() {
  var h = '<h2 class="vt">Comment ça marche</h2>' + logicCard() + compareCard() + biblioCard() + methodCard();
  h +=
    '<p class="foot pad">🌙 Mis à jour chaque soir de semaine · 📧 sélection le lundi · 📱 <button class="link" data-a="installOpen">Installer l\'application</button> sur le téléphone. Aide à la décision, jamais un ordre d\'achat.</p>';
  var nD = 0,
    det = function (title, body) {
      return (
        '<details class="card fold" data-k="aide' + nD++ + '"><summary>' + title + '</summary>' + body + '</details>'
      );
    };
  if (!S.qualityLoaded) loadQuality();
  var qa = S.quality,
    qn = qa
      ? (qa.issues || []).length +
        ((S.uiCheck && S.uiCheck.problems) || []).length +
        ((S.uiCheck && S.uiCheck.jsErrors) || []).length
      : null;
  h += det(
    '🩺 Contrôle du soir' +
      (qa
        ? ' <span class="muted">· ' + (qn ? '⚠️ ' + qn + ' point(s) à vérifier' : '✅ aucun problème') + '</span>'
        : ''),
    '<div data-nocheck>' + vQuality() + '</div>' // le rapport cite les textes fautifs : le contrôle suivant ne doit pas s'y relire
  );
  h += det('État des données', vSources());
  h += det('Titres suivis', vUnivers());
  return h;
}
function step(t, d) {
  return '<li><b>' + t + '</b><p>' + d + '</p></li>';
}
