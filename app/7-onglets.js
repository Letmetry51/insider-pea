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
function logicCard() {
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
    '<details class="fsscale more" data-k="lg-lim"><summary>⚖️ Fiabilité et plan figé</summary>' +
    '<p class="small">À retenir : <b>environ +4 à +5 points tous les 6 mois</b> face à la société moyenne (≈ +8 à +10 par an) : ' +
    '+5,1 mesurés avec les sociétés disparues, +3,8 avec une hypothèse sévère de faillites ; très inégal selon la période ' +
    '(+10, +2 et +6 avant frais sur 2001-2008, 2009-2017 et 2018-2026), avec des années nulles ou en perte.</p>' +
    '<ul class="plain small nomax">' +
    '<li>🧾 <b>Face à un fonds indiciel</b>, mêmes années, sociétés disparues comprises : iShares STOXX Europe 600 +7,0 %/an depuis 2005 contre +17,3 % pour la méthode ; Amundi MSCI World éligible au PEA +12,9 % depuis 2009 contre +18,2 % ; Amundi PEA MSCI Europe +9,7 % depuis 2019 contre +16,5 % (frais de 0,3 % par achat ou vente déduits, pas vos frais réels).</li>' +
    "<li>🌍 <b>Pas une loi générale</b> : mesurée sans biais du survivant, l'avance est nette en Europe (+10 points par an), faible à Londres (+3) et absente aux États-Unis : d'où le suivi réel.</li>" +
    "<li>🔬 <b>Trop d'essais ?</b> Sur 432 réglages recréés avec les cours gratuits, tous battent la société moyenne (test d'Aronson, 14/12/2026) : l'avance de la tendance ne vient pas de la recherche elle-même. Les réglages fins de la méthode, eux, ne sont pas prouvés : ils ne changent plus (plan figé ci-dessous).</li>" +
    "<li>💶 <b>Frais, impôts, dividendes</b> : dividendes inclus (cours ajustés) ; frais de 0,5 à 2 % par achat-vente selon le courtier (plus 0,4 % de taxe à l'achat des sociétés françaises de plus d'1 Md€) ; chaque ligne fait environ 2 achats-ventes par an : à 1 % l'aller-retour, 2 % par an partent en frais, à 0,2 % seulement 0,4 % ; le choix du courtier pèse donc autant qu'une règle ; dans un PEA, aucun impôt tant que l'argent y reste, puis 18,6 % des gains en prélèvements sociaux après 5 ans (taux 2026), comme pour un fonds indiciel dans le même PEA.</li>" +
    "<li>🎲 <b>Ce qu'on peut attendre</b> (portefeuille simulé 1998-2026, chiffres prudents : +8 points par an face à la société moyenne, au lieu de +20 simulés ; +10,6 mesurés avec les sociétés disparues, 2001-2026) : battre la société moyenne 7 fois sur 10 sur 1 an, 8 fois sur 10 sur 3 ou 5 ans ; perdre de l'argent sur 1 an 1 fois sur 5, autant que la société moyenne. Une année sur trois fait donc moins bien qu'elle même si l'avantage est réel. Mesuré sans biais du survivant avec un vrai portefeuille de 15 lignes (2001-2026, départs de 4 en 4 semaines) : sur 5 ans, la société moyenne battue dans 96 % des départs (10 lignes : 86 %), le fonds iShares STOXX Europe 600 dans 94 % ; rendement médian +19 %/an, mais +2,6 %/an ou moins pour 1 départ sur 20 ; sur 10 ans, les deux battus à chaque départ (de +11,7 à +24,1 %/an). Pour le prouver en réel (t ≥ 2), il faudrait environ 24 ans de suivi avec l'avantage prudent (4 ans avec l'avantage simulé) : le 📒 suivi réel ne tranchera pas vite. Il sert à repérer une méthode devenue nettement perdante (−8 points tous les 6 mois : 4 à 8 fois sur 10 en 3 ans), avec 0 à 8 % de fausses alertes en 3 ans (revérifié sans biais du survivant : écarts types un peu plus faibles que ceux en service, la fourchette reste prudente ; avantage mesuré +6,2 / +3,3 / +4,2 points à 6 mois selon la période, autour des +4 retenus) ; la règle d'avant (moyenne sous l'indice, une règle de sens contraire sur 30 lignes) aurait alerté presque à coup sûr dès la première année. Sa fourchette attendue (95 fois sur 100 si la méthode marche) est montrée dans l'onglet Alertes (📬 Que sont devenues les sélections ?). Chances propres à chaque société (volatilité, hausse, 🔊) : pas mieux que ces chiffres d'ensemble pour la hausse et les chutes, rien d'affiché.</li>" +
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
    " ; email de revue seulement si le réel sort nettement de la fourchette d'une méthode qui marche (voir 🎲 ci-dessus). " +
    'Chaque semaine, les 5 choix, les 10 🎯 suivis et les 💎 sont recopiés une seule fois dans le <a href="' +
    esc(repoUrl()) +
    '/blob/registre/selections.csv" target="_blank" rel="noopener">registre daté</a> (depuis le 13/12/2026), qui ne se réécrit jamais : ' +
    'les semaines passées ne peuvent pas être retouchées après coup. ' +
    "<b>Règles figées jusqu'au 31/12/2028</b> (décidé le 14/12/2026, après le test d'Aronson 🔬) : les revues contrôlent le suivi réel " +
    "et les erreurs, sans changer de règle. Si l'email de revue part et que le contrôle suivant le confirme, retour soit au cœur publié " +
    '(les 5 plus fortes hausses sur 12 mois, gardées 26 semaines), soit au fonds indiciel ; bilan le 31/12/2028 face à la société ' +
    "moyenne et à l'indice, calculé par un programme écrit dès le 14/12/2026 sur les rendements notés chaque semaine dans le " +
    'registre, pour que les sociétés rachetées ou retirées de la cote comptent aussi (détails : dossier de recherche, « Plan figé »).</li>' +
    '<li>🧾 <b>Tous les tests</b> (méthode, idées testées et rejetées, chiffres détaillés) : <a href="' +
    esc(repoUrl()) +
    '/blob/main/research/README.md" target="_blank" rel="noopener">dossier de recherche</a>, avec les scripts pour refaire chaque calcul.</li>' +
    '<li>Une position sur deux seulement bat la société moyenne (53 %) : la méthode gagne surtout par ses fortes hausses.</li></ul></details>';
  return h + '<p class="foot">Aide à la décision, pas un conseil en investissement.</p></section>';
}
function vAide() {
  var h = '<h2 class="vt">Aide</h2>' + logicCard();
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
