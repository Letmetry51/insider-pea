/* Tests du moteur Euro Signal — exécuter avec : node tests.js */
'use strict';
const ES = require('./core.js');
let pass = 0,
  fail = 0;
const results = [];
function t(name, fn) {
  try {
    fn();
    pass++;
    results.push('OK   ' + name);
  } catch (e) {
    fail++;
    results.push('ÉCHEC ' + name + ' → ' + e.message);
  }
}
function eq(a, b, m) {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error((m || '') + ' attendu ' + JSON.stringify(b) + ', obtenu ' + JSON.stringify(a));
}
function ok(v, m) {
  if (!v) throw new Error(m || 'condition fausse');
}
function near(a, b, eps, m) {
  if (Math.abs(a - b) > (eps || 1e-6)) throw new Error((m || '') + ' attendu ≈' + b + ', obtenu ' + a);
}

const TODAY = '2026-10-07';
const cfg = ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { minBuyerEur: 0 } });

/* ---------- Indice du suivi réel ---------- */
t('indice du suivi réel : STOXX 600 seulement, jamais un repli CAC 40 ni une valeur aberrante (08/11/2026)', () => {
  const rows = (vals, d0) =>
    vals.map((v, i) => {
      const d = ES.addDays(d0 || '2026-11-02', i);
      return [d, v, v, v, v, null];
    });
  const good = ES.trackIndex({ ticker: '^STOXX', rows: rows([640, 641, 643, 645]) });
  eq(good.last, 645);
  eq(good.at('2026-11-03'), 641, 'clôture du jour');
  eq(good.at('2026-11-08'), 645, 'week-end : dernière séance avant');
  eq(good.at('2026-11-20'), null, 'plus de 5 jours après la dernière séance');
  eq(good.at('2026-10-01'), null, 'avant la série');
  const cac = ES.trackIndex({ ticker: '^FCHI', rows: rows([7900, 8000, 8050]) });
  ok(cac.last === null && cac.at('2026-11-03') === null, 'repli CAC 40 : ignoré');
  const jump = ES.trackIndex({ ticker: '^STOXX', rows: rows([640, 645, 139]) });
  ok(jump.last === null && jump.at('2026-11-02') === null, 'saut de −78 % en une séance : série ignorée ce soir');
  eq(ES.trackIndex({ ticker: '^STOXX', rows: rows([600, 560]) }).last, 560, 'baisse de 7 % : réelle, gardée');
  ok(ES.trackIndex(null).last === null && ES.trackIndex({ ticker: '^STOXX' }).last === null, 'indice absent');
});

/* ---------- Dates ---------- */
t('fenêtre de 3 mois calendaires (pas 90 jours)', () => {
  eq(ES.addMonths('2026-10-07', -3), '2026-07-07');
  eq(ES.addMonths('2026-05-31', -3), '2026-02-28');
  eq(ES.addMonths('2028-05-31', -3), '2028-02-29', 'année bissextile');
  eq(ES.addMonths('2026-01-15', -3), '2025-10-15', "changement d'année");
  ok(ES.daysBetween(ES.addMonths('2026-05-31', -3), '2026-05-31') !== 90, '≠ 90 jours');
});
t('formats de dates européens et rejets', () => {
  eq(ES.parseDate('07/10/2026'), '2026-10-07');
  eq(ES.parseDate('07.10.2026'), '2026-10-07');
  eq(ES.parseDate('2026-10-07T18:01:00Z'), '2026-10-07');
  eq(ES.parseDate('20261007'), '2026-10-07');
  eq(ES.parseDate('31/02/2026'), null, '31 février');
  eq(ES.parseDate('demain'), null);
  eq(ES.parseDateTime('07/10/2026 18:05'), { date: '2026-10-07', time: '18:05', precision: 'minute' });
  eq(ES.parseDateTime('2026-10-07').precision, 'jour');
});
t('jours ouvrés', () => {
  eq(ES.businessDaysBetween('2026-10-02', '2026-10-07'), 3); // ven → mer : lun, mar, mer
  eq(ES.businessDaysBetween('2026-10-07', '2026-10-07'), 0);
});

/* ---------- Nombres ---------- */
t('nombres français, allemands, anglais et invalides', () => {
  eq(ES.parseNumber('1 234,56'), 1234.56);
  eq(ES.parseNumber('1.234,56'), 1234.56);
  eq(ES.parseNumber('1,234.56'), 1234.56);
  eq(ES.parseNumber('12,5'), 12.5);
  eq(ES.parseNumber('1.234.567'), 1234567);
  eq(ES.parseNumber('25,30 EUR'), 25.3);
  eq(ES.parseNumber('1.234', 'eu'), 1234, 'format allemand forcé');
  eq(ES.parseNumber('(12,5)'), -12.5);
  eq(ES.parseNumber('abc'), null);
  eq(ES.parseNumber('12abc'), null);
  eq(ES.parseNumber(''), null);
  eq(ES.parseNumber('n/a'), null);
  eq(ES.parseNumber(Infinity), null);
});

/* ---------- ISIN ---------- */
t('contrôle ISIN avec clé', () => {
  ok(ES.isValidIsin('FR0000120271'), 'TotalEnergies');
  ok(ES.isValidIsin('DE0007164600'), 'SAP');
  ok(ES.isValidIsin('NL0000235190'), 'Airbus');
  ok(!ES.isValidIsin('FR0000120272'), 'mauvaise clé');
  ok(!ES.isValidIsin('FR000012027'), 'trop court');
});

/* ---------- CSV / JSON ---------- */
t('CSV point-virgule, guillemets, BOM, ligne tronquée', () => {
  const r = ES.parseCSV('﻿ISIN;Déclarant;Prix\r\n"FR0000120271";"Dupont; Jean";"25,3"\r\nFR0000120271;X');
  eq(r.delimiter, ';');
  eq(r.rows.length, 1);
  eq(r.rows[0]['Déclarant'], 'Dupont; Jean');
  ok(r.truncated, 'ligne tronquée détectée');
});
t('JSON imbriqué aplati', () => {
  const r = ES.parseTable('{"data":[{"isin":"FR0000120271","insider":{"name":"A B"},"price":10}]}');
  eq(r.rows[0]['insider.name'], 'A B');
});
t('correspondance automatique des colonnes (FR et DE) et colonne ambiguë', () => {
  const fr = ES.autoMap('tx', [
    'ISIN',
    'Nom du déclarant',
    'Fonction',
    "Nature de l'opération",
    "Date de l'opération",
    'Date de publication',
    'Prix unitaire',
    'Volume',
  ]).map;
  eq(fr.person, 'Nom du déclarant');
  eq(fr.txDate, "Date de l'opération");
  eq(fr.pubDate, 'Date de publication');
  eq(fr.price, 'Prix unitaire');
  const am = ES.autoMap('tx', ['ISIN', 'Volume']);
  ok(!am.map.qty && !am.map.amount, '« Volume » jamais mappé automatiquement');
  ok(am.warnings.length === 1);
  const de = ES.autoMap('tx', [
    'Emittent',
    'ISIN',
    'Meldepflichtiger',
    'Position / Status',
    'Art des Geschäfts',
    'Durchschnittspreis',
    'Aggregiertes Volumen',
    'Datum des Geschäfts',
    'Mitteilungsdatum',
  ]).map;
  eq(de.issuer, 'Emittent');
  eq(de.person, 'Meldepflichtiger');
  eq(de.price, 'Durchschnittspreis');
  eq(de.amount, 'Aggregiertes Volumen');
  eq(de.txDate, 'Datum des Geschäfts');
  eq(de.pubDate, 'Mitteilungsdatum');
  ok(!de.qty, 'pas de quantité inventée pour BaFin');
});

/* ---------- Classification ---------- */
t('nature des opérations', () => {
  eq(ES.classifyType('Acquisition'), 'achat');
  eq(ES.classifyType('Kauf'), 'achat');
  eq(ES.classifyType('Verkauf'), 'vente');
  eq(ES.classifyType('Cession'), 'vente');
  eq(ES.classifyType('Exercice de stock-options'), 'option');
  eq(ES.classifyType("Attribution gratuite d'actions de performance"), 'attribution');
  eq(ES.classifyType("Acquisition définitive d'actions gratuites"), 'attribution');
  eq(ES.classifyType('Souscription à une augmentation de capital'), 'souscription');
  eq(ES.classifyType('Donation'), 'don');
  eq(ES.classifyType('Nantissement'), 'nantissement');
  eq(ES.classifyType(''), 'inconnu');
  eq(ES.classifyType('Autre type'), 'autre');
});
t('fonctions et personnes liées', () => {
  ok(ES.classifyRole('Président-Directeur Général').ceo);
  ok(ES.classifyRole('Directeur financier').cfo);
  ok(ES.classifyRole('Finanzvorstand').cfo);
  ok(ES.classifyRole('Personne étroitement liée à M. Martin').associated);
  ok(!ES.classifyRole('Administrateur').ceo);
});

/* ---------- Normalisation ---------- */
const MAP = {
  isin: 'isin',
  person: 'p',
  role: 'r',
  nature: 'n',
  txDate: 'd',
  pubDate: 'pd',
  qty: 'q',
  price: 'px',
  amount: 'm',
  currency: 'c',
  registryId: 'id',
  version: 'v',
  status: 's',
  sourceUrl: 'u',
  linkedTo: 'lt',
};
function row(o) {
  return Object.assign(
    {
      isin: 'FR0000120271',
      p: 'Jean Dupont',
      r: 'Directeur général',
      n: 'Acquisition',
      d: '2026-09-20',
      pd: '2026-09-22 17:45',
      q: '1000',
      px: '50',
      m: '',
      c: 'EUR',
      id: 'A1',
      v: '1',
      s: '',
      u: 'https://example.org/a1',
      lt: '',
    },
    o
  );
}
const opts = { map: MAP, registry: 'AMF', country: 'FR', today: TODAY, locale: 'auto' };
t('déclaration valide normalisée', () => {
  const r = ES.normalizeTx(row({}), opts);
  ok(r.ok, r.errors.join());
  eq(r.rec.amount, 50000);
  ok(r.rec.amountComputed);
  eq(r.rec.pubTime, '17:45');
  ok(r.rec.ceo);
  eq(r.rec.id, 'AMF:A1');
});
t('rejets : date future, nombres invalides, ISIN, publication avant transaction', () => {
  ok(!ES.normalizeTx(row({ d: '2026-12-01' }), opts).ok, 'date future');
  ok(!ES.normalizeTx(row({ pd: '2027-01-01' }), opts).ok, 'publication future');
  ok(!ES.normalizeTx(row({ px: 'douze' }), opts).ok, 'prix invalide');
  ok(!ES.normalizeTx(row({ q: '-5' }), opts).ok, 'quantité négative');
  ok(!ES.normalizeTx(row({ isin: 'FR0000120272' }), opts).ok, 'ISIN invalide');
  ok(!ES.normalizeTx(row({ pd: '2026-09-10' }), opts).ok, 'publication avant transaction');
});
t('aucune quantité inventée à partir du montant', () => {
  const r = ES.normalizeTx(row({ q: '', m: '50000' }), opts);
  ok(r.ok);
  eq(r.rec.qty, null);
  eq(r.rec.amount, 50000);
  ok(!r.rec.amountComputed);
  ok(r.warnings.some((w) => /non déduite/.test(w)));
});
t('devise absente non supposée EUR', () => {
  const r = ES.normalizeTx(row({ c: '' }), opts);
  eq(r.rec.currency, null);
  eq(ES.toEur(r.rec.amount, r.rec.currency), null);
});

/* ---------- Fusion, corrections, doublons ---------- */
t('doublons, corrections, annulations et doublons inter-fournisseurs', () => {
  const a = ES.normalizeTx(row({}), opts).rec;
  let m = ES.mergeTransactions([], [a], TODAY);
  eq(m.stats.added, 1);
  m = ES.mergeTransactions(m.list, [a], TODAY);
  eq(m.stats.duplicates, 1, 'pagination répétée');
  const corr = ES.normalizeTx(row({ v: '2', px: '51', s: 'Rectificatif' }), opts).rec;
  m = ES.mergeTransactions(m.list, [corr], TODAY);
  eq(m.stats.corrected, 1);
  eq(m.list.length, 1);
  eq(m.list[0].price, 51);
  eq(m.list[0].history.length, 1);
  eq(m.list[0].history[0].snapshot.price, 50);
  const canc = ES.normalizeTx(row({ v: '3', px: '51', s: 'Annulation' }), opts).rec;
  m = ES.mergeTransactions(m.list, [canc], TODAY);
  eq(m.stats.cancelled, 1);
  eq(m.list[0].status, 'annulee');
  eq(ES.activeTx(m.list).length, 0, 'annulée exclue');
  // même opération vue par un agrégateur puis par le registre officiel
  const agg = ES.normalizeTx(row({ id: 'IS-9', px: '50' }), Object.assign({}, opts, { registry: 'Agrégateur' })).rec;
  const off = ES.normalizeTx(row({ id: 'B7', px: '50' }), Object.assign({}, opts, { registry: 'AMF' })).rec;
  let m2 = ES.mergeTransactions([], [agg], TODAY);
  m2 = ES.mergeTransactions(m2.list, [off], TODAY);
  eq(m2.list.length, 1);
  eq(m2.list[0].registry, 'AMF');
  eq(m2.list[0].alsoSeenIn[0].registry, 'Agrégateur');
  eq(m2.stats.crossSource, 1);
});

/* ---------- Séries, splits, extrêmes ---------- */
function makeSeries(n, startPrice, opts2) {
  opts2 = opts2 || {};
  const rows = [];
  let d = opts2.start || '2025-06-02',
    p = startPrice;
  if (opts2.end) {
    let k = 0;
    d = opts2.end;
    while (k < n - 1) {
      d = ES.addDays(d, -1);
      const w = new Date(d + 'T00:00:00Z').getUTCDay();
      if (w !== 0 && w !== 6) k++;
    }
  }
  for (let i = 0; i < n; i++) {
    const w = new Date(d + 'T00:00:00Z').getUTCDay();
    if (w === 0 || w === 6) {
      d = ES.addDays(d, 1);
      i--;
      continue;
    }
    if (opts2.splitOn && d === opts2.splitOn) p = p / 2;
    p = p * (1 + (opts2.drift || 0));
    rows.push([d, p, p * 1.01, p * 0.99, p, opts2.vol != null ? opts2.vol : 100000]);
    d = ES.addDays(d, 1);
  }
  return rows;
}
t("split : prix d'initié ajusté et pas de fausse anomalie après déclaration du split", () => {
  const rows = makeSeries(300, 100, { splitOn: '2026-03-02' });
  const splits = [{ date: '2026-03-02', ratio: 2 }];
  const s = ES.computeStats(rows, splits, rows[rows.length - 1][0], cfg, 'EUR');
  eq(s.anomalies.length, 0, 'split déclaré');
  const s2 = ES.computeStats(rows, [], rows[rows.length - 1][0], cfg, 'EUR');
  ok(s2.anomalies.length === 1 && s2.anomalies[0].possibleSplit, 'split non déclaré détecté');
  const r = ES.priceRefs({ txDate: '2026-01-15', price: 100 }, rows, splits, rows[rows.length - 1][0]);
  near(r.paidAdj, 50, 1e-9, 'prix ajusté');
  near(r.currentVsPaidPct, 0, 1e-9, 'cours plat après split');
});
t('extrêmes : base intrajournalière vs clôtures et historique incomplet signalé', () => {
  const rows = makeSeries(120, 10);
  const r = ES.priceRefs({ txDate: rows[100][0], price: 10 }, rows, [], rows[119][0]);
  eq(r.atPurchase.ex52.basis, 'intrajournalier');
  ok(!r.atPurchase.full52, '52 semaines incomplètes');
  ok(r.notes.some((n) => /incomplète/.test(n)));
  const closesOnly = rows.map((x) => [x[0], null, null, null, x[4], x[5]]);
  eq(ES.priceRefs({ txDate: rows[100][0], price: 10 }, closesOnly, [], rows[119][0]).atPurchase.ex52.basis, 'clôtures');
  const before = ES.priceRefs({ txDate: '2025-01-01', price: 10 }, rows, [], rows[119][0]);
  eq(before.atPurchase, null, "achat antérieur à l'historique");
});
t("références à la date d'achat sans données postérieures", () => {
  const rows = makeSeries(300, 100, { drift: 0.002 });
  const tx = rows[150][0];
  const r = ES.priceRefs({ txDate: tx, price: rows[150][4] }, rows, [], rows[299][0]);
  ok(r.atPurchase.ex52.to === tx, "aucune donnée postérieure à l'achat");
  near(
    r.atPurchase.paidVsHigh52Pct,
    (rows[150][4] / rows[150][2] - 1) * 100,
    1e-9,
    'plus haut 52 sem. = plus haut intrajournalier du jour'
  );
  ok(r.today.currentPos52 > 90, "tendance haussière : cours en haut d'intervalle");
});

/* ---------- Univers ---------- */
t('univers : retenu, rejeté (liquidité), à examiner (historique, périmé, devise)', () => {
  const rows = makeSeries(260, 50, { vol: 50000 }); // 2,5 M€/jour
  const last = rows[rows.length - 1][0];
  const inst = { isin: 'FR0000120271', shareType: 'ordinaire', stats: ES.computeStats(rows, [], last, cfg, 'EUR') };
  eq(ES.universeStatus(inst, cfg).status, 'retenu');
  const illiquid = {
    shareType: 'ordinaire',
    stats: ES.computeStats(makeSeries(260, 5, { vol: 1000 }), [], last, cfg, 'EUR'),
  };
  eq(ES.universeStatus(illiquid, cfg).status, 'rejete');
  const short = {
    shareType: 'ordinaire',
    stats: ES.computeStats(makeSeries(80, 50), [], ES.addDays('2025-06-02', 115), cfg, 'EUR'),
  };
  eq(ES.universeStatus(short, cfg).status, 'a_examiner');
  const stale = { shareType: 'ordinaire', stats: ES.computeStats(rows, [], ES.addDays(last, 14), cfg, 'EUR') };
  ok(ES.universeStatus(stale, cfg).reasons.some((r) => /périmé/.test(r)));
  const gbp = { shareType: 'ordinaire', stats: ES.computeStats(rows, [], last, cfg, 'GBP') };
  eq(ES.universeStatus(gbp, cfg).status, 'a_examiner');
  eq(ES.universeStatus({ shareType: 'préférentielle', stats: inst.stats }, cfg).status, 'rejete');
  eq(
    ES.universeStatus({ shareType: 'ordinaire', isReference: false, stats: inst.stats }, cfg).status,
    'rejete',
    'double cotation'
  );
  const susp = {
    shareType: 'ordinaire',
    stats: ES.computeStats(
      rows.map((r, i) => (i > 252 ? [r[0], r[1], r[2], r[3], r[4], 0] : r)),
      [],
      last,
      cfg,
      'EUR'
    ),
  };
  ok(ES.universeStatus(susp, cfg).reasons.some((r) => /suspension/.test(r)));
});

/* ---------- Clusters et score ---------- */
function tx(o) {
  return Object.assign(
    {
      id: 'x' + Math.random(),
      isin: 'FR0000120271',
      type: 'achat',
      status: 'active',
      txDate: '2026-09-20',
      pubDate: '2026-09-22',
      price: 50,
      qty: 1000,
      amount: 50000,
      currency: 'EUR',
      person: 'A',
      personKey: 'a',
      sourceUrl: 'u',
      registry: 'AMF',
    },
    o
  );
}
t('cluster : 3 dirigeants distincts sur 14 jours ; personnes liées non comptées en double', () => {
  const buys = [
    tx({ personKey: 'a', txDate: '2026-09-01' }),
    tx({ personKey: 'b', txDate: '2026-09-05' }),
    tx({ personKey: 'c', txDate: '2026-09-14' }),
  ];
  eq(ES.clusterInfo(buys, 14).count, 3);
  eq(
    ES.clusterInfo([buys[0], buys[1], tx({ personKey: 'c', txDate: '2026-09-15' })], 14).count,
    2,
    '15e jour hors fenêtre'
  );
  const linked = [
    tx({ personKey: 'a' }),
    tx({ personKey: 'epouse a', associated: true, linkedTo: 'A' }),
    tx({ personKey: 'b' }),
  ];
  eq(ES.clusterInfo(linked, 14).count, 2, 'personne liée rattachée au même dirigeant');
  const orphan = [
    tx({ personKey: 'a' }),
    tx({ personKey: 'holding x', associated: true, linkedTo: null }),
    tx({ personKey: 'b' }),
  ];
  eq(ES.clusterInfo(orphan, 14).count, 2, 'personne liée sans rattachement non comptée');
});
const baseInst = () => {
  const rows = makeSeries(300, 40, { drift: 0.001, vol: 200000, end: TODAY });
  return {
    isin: 'FR0000120271',
    name: 'Test',
    country: 'FR',
    shareType: 'ordinaire',
    peaStatus: 'eligible',
    peaSource: 'Euronext',
    peaDate: '2026-09-01',
    stats: ES.computeStats(rows, [], TODAY, cfg, 'EUR'),
    rows,
  };
};
t('score : familles plafonnées, pas de double comptage, achats hors fenêtre ignorés', () => {
  const inst = baseInst();
  const many = [];
  for (let i = 0; i < 6; i++)
    many.push(tx({ personKey: 'p' + i, txDate: '2026-09-1' + i, pubDate: '2026-09-2' + i, amount: 2e6, ceo: i === 0 }));
  many.push(tx({ personKey: 'p0', txDate: '2026-09-25', pubDate: '2026-09-26' }));
  many.push(tx({ personKey: 'old', txDate: '2026-06-01', pubDate: '2026-06-03' }));
  const s = ES.score({ inst, tx: many, events: {}, refs: {}, cfg, today: TODAY });
  eq(s.families.insiders.points, 40, 'plafond de famille');
  ok(s.families.insiders.capped);
  eq(s.buys.length, 7, 'achat du 3 juin hors fenêtre de 3 mois (depuis le 7 juillet)');
  ok(s.total <= 100);
});
t('score : attribution et option ignorées ; ventes pénalisantes ; annulée exclue', () => {
  const inst = baseInst();
  const s = ES.score({
    inst,
    tx: [tx({ type: 'attribution' }), tx({ type: 'option' }), tx({ status: 'annulee' })],
    events: {},
    refs: {},
    cfg,
    today: TODAY,
  });
  eq(s.families.insiders.points, 0);
  const s2 = ES.score({
    inst,
    tx: [tx({ amount: 10000 }), tx({ type: 'vente', amount: 900000, cfo: true, personKey: 'z' })],
    events: {},
    refs: {},
    cfg,
    today: TODAY,
  });
  eq(s2.families.insiders.raw, 10 - 10 - 5);
  eq(s2.families.insiders.points, -5, 'plancher -10, valeur -5');
});
t('score : consensus postérieur à la publication refusé', () => {
  const inst = baseInst();
  const bad = {
    id: 'r1',
    pubDate: '2026-09-30',
    consensusDate: '2026-10-01',
    comparable: true,
    epsActual: 2,
    epsConsensus: 1,
  };
  eq(ES.score({ inst, tx: [], events: { results: [bad] }, refs: {}, cfg, today: TODAY }).families.results.points, 0);
  const good = Object.assign({}, bad, { consensusDate: '2026-09-20', guidance: 'relevee' });
  eq(ES.score({ inst, tx: [], events: { results: [good] }, refs: {}, cfg, today: TODAY }).families.results.points, 18);
  const notComp = Object.assign({}, good, { comparable: false, guidance: null });
  eq(
    ES.score({ inst, tx: [], events: { results: [notComp] }, refs: {}, cfg, today: TODAY }).families.results.points,
    0,
    'périodes non comparables'
  );
});
t('rachats : candidat non confirmé = 0 ; autorisation seule = 0 ; annonce confirmée comptée', () => {
  const inst = baseInst();
  const ev = (b) =>
    ES.score({ inst, tx: [], events: { buybacks: b }, refs: {}, cfg, today: TODAY }).families.buyback.points;
  eq(ev([{ id: 'b1', stage: 'annonce', date: '2026-09-15', confirmed: false }]), 0);
  eq(ev([{ id: 'b1', stage: 'autorisation_ag', date: '2026-09-15', confirmed: true }]), 0);
  eq(ev([{ id: 'b1', stage: 'annonce', date: '2026-09-15', confirmed: true, pctCapital: 3 }]), 11);
});

/* ---------- Qualité, couverture, alertes ---------- */
const sources = { AMF: { status: 'ok', lastSuccess: '2026-10-06', countries: ['FR'] } };
function decide(inst, txs, ev, sent, srcs, cfg2) {
  cfg2 = cfg2 || cfg;
  const score = ES.score({ inst, tx: txs, events: ev || {}, refs: {}, cfg: cfg2, today: TODAY });
  const quality = ES.quality({ inst, score, sources: srcs || sources, events: ev || {}, cfg: cfg2, today: TODAY });
  return ES.alertDecision({
    inst,
    score,
    quality,
    overheat: ES.overheat(inst, cfg2),
    universe: ES.universeStatus(inst, cfg2),
    cfg: cfg2,
    today: TODAY,
    sentEventIds: sent || {},
  });
}
const strongCase = () => {
  const inst = baseInst();
  const txs = [
    tx({ id: 't1', personKey: 'a', txDate: '2026-09-28', pubDate: '2026-09-30', ceo: true, amount: 600000 }),
    tx({ id: 't2', personKey: 'b', txDate: '2026-09-29', pubDate: '2026-10-01' }),
    tx({ id: 't3', personKey: 'c', txDate: '2026-10-01', pubDate: '2026-10-02' }),
  ];
  const ev = {
    results: [
      {
        id: 'r1',
        pubDate: '2026-09-25',
        consensusDate: '2026-09-10',
        comparable: true,
        epsActual: 1.2,
        epsConsensus: 1,
        revActual: 105,
        revConsensus: 100,
        guidance: 'relevee',
      },
    ],
  };
  return { inst, txs, ev };
};
t('alerte envoyée quand toutes les conditions sont remplies', () => {
  const { inst, txs, ev } = strongCase();
  const d = decide(inst, txs, ev);
  ok(d.send, d.blocking.join(' | '));
});
t("pas d'email : doublon (événements déjà signalés)", () => {
  const { inst, txs, ev } = strongCase();
  const d = decide(inst, txs, ev);
  const sent = {};
  d.eventIds.forEach((id) => (sent[id] = 1));
  ok(!decide(inst, txs, ev, sent).send);
});
t("pas d'email : PEA inconnu en mode strict", () => {
  const { inst, txs, ev } = strongCase();
  inst.peaStatus = 'a_verifier';
  ok(!decide(inst, txs, ev).send);
});
t("pas d'email : source en panne ≠ absence de transaction", () => {
  const { inst, txs, ev } = strongCase();
  const d = decide(inst, txs, ev, {}, { AMF: { status: 'echec', lastSuccess: '2026-10-06', countries: ['FR'] } });
  ok(!d.send && d.blocking.some((b) => /Couverture/.test(b)));
  const old = decide(inst, txs, ev, {}, { AMF: { status: 'ok', lastSuccess: '2026-09-01', countries: ['FR'] } });
  ok(!old.send, 'collecte trop ancienne');
});
t("pas d'email : prix périmé, déclaration ambiguë, aucun événement récent", () => {
  const { inst, txs, ev } = strongCase();
  const stale = Object.assign({}, inst, { stats: ES.computeStats(inst.rows.slice(0, 280), [], TODAY, cfg, 'EUR') });
  ok(!decide(stale, txs, ev).send, 'prix périmé');
  ok(!decide(inst, txs.concat([tx({ type: 'inconnu', personKey: 'q' })]), ev).send, 'ambiguë');
  const oldTx = txs.map((x) => Object.assign({}, x, { txDate: '2026-08-01', pubDate: '2026-08-03' }));
  ok(!decide(inst, oldTx, { results: [] }).send, 'événement ancien');
});
t('configuration : validation et somme des plafonds', () => {
  eq(ES.validateConfig(cfg), []);
  const bad = ES.mergeConfig(cfg, { alerts: { mode: 'auto', recipient: 'x' }, weights: { market: { cap: 30 } } });
  eq(ES.validateConfig(bad).length, 3);
});

/* ---------- Étude d'événements ---------- */
t("étude d'événements : entrée après publication, coûts déduits, hors échantillon séparé", () => {
  const rows = makeSeries(200, 100, { drift: 0.001 });
  const evs = [
    { isin: 'X', date: rows[10][0], group: 'achat' },
    { isin: 'X', date: rows[150][0], group: 'achat' },
  ];
  const r = ES.eventStudy(
    evs,
    { X: { rows, splits: [] } },
    { rows, splits: [] },
    { costRoundTripPct: 0.5, horizons: [20], oosStart: rows[100][0] }
  );
  eq(r.length, 2);
  const ins = r.find((x) => x.sample === 'échantillon');
  const exp = (rows[31][4] / rows[11][1] - 1) * 100 - 0.5;
  near(ins.mean, exp, 1e-9, "entrée à l'ouverture de la séance suivante");
  near(ins.meanExcess, -0.5, 1e-9, 'excès vs indice = coûts');
});

t("étude d'événements : second indice (STOXX 600) et écart au secteur", () => {
  const rows = makeSeries(200, 100, { drift: 0.001 });
  const evs = [{ isin: 'X', date: rows[10][0], group: 'achat' }];
  const r = ES.eventStudy(
    evs,
    { X: { rows, splits: [] } },
    { rows, splits: [] },
    { costRoundTripPct: 0.5, horizons: [20, 120], bench2: { rows, splits: [] }, sectorRet: () => 0.02 }
  );
  const a = r.find((x) => x.horizon === 20),
    b = r.find((x) => x.horizon === 120);
  near(a.meanEx2, -0.5, 1e-9, "même série que l'action : écart = coûts");
  eq(a.nSec, 1);
  near(a.meanSec, a.mean - 2, 1e-9, 'secteur à +2 % retranché');
  ok(b && b.n === 1, 'horizon 6 mois calculé');
  const o = ES.groupOutcome(r, 'achat', 20);
  near(o.meanEx2, -0.5, 1e-9);
  eq(o.nSec, 1);
});

/* ---------- Email ---------- */
t('email : contenu obligatoire et mention non probabiliste', () => {
  const { inst, txs, ev } = strongCase();
  const score = ES.score({ inst, tx: txs, events: ev, refs: {}, cfg, today: TODAY });
  const quality = ES.quality({ inst, score, sources, events: ev, cfg, today: TODAY });
  const overheat = ES.overheat(inst, cfg);
  const decision = ES.alertDecision({
    inst,
    score,
    quality,
    overheat,
    universe: ES.universeStatus(inst, cfg),
    cfg,
    today: TODAY,
    sentEventIds: {},
  });
  const m = ES.buildEmail({ inst, score, quality, overheat, decision, refs: {}, events: ev, today: TODAY });
  ok(/note \d+\/100/.test(m.subject) && m.text.indexOf(score.total + ' points') > -1, m.subject);
  ok(/pas une probabilité/.test(m.html));
  ok(/Opérations d'initiés/.test(m.html));
  ok(/Risques/.test(m.html));
  ok(/https?:|u/.test(m.html));
  ok(m.text.indexOf('<') === -1, 'version texte sans HTML');
});

/* ---------- Collecteur AMF (format réel insider-pea) ---------- */
t('collecteur AMF : natures tronquées, FCPE, montant 0, personnes liées, ISIN mal formé', () => {
  const base = {
    source: 'AMF/swaoo',
    declaration_number: '2026DD1141455',
    isin: 'FR0013230612',
    date: '2026-09-30',
    date_published: '2026-10-01',
    company_name: 'TIKEHAU CAPITAL',
    insider: 'Antoine  FLAMARION',
    role: 'Président de AF&CoManagement',
    nature: 'Acquisition',
    instrument: 'Action',
    price: 16.44,
    quantity: 2740,
    amount: 45045.6,
    currency: 'EUR',
    reference_url: 'https://bdif.amf-france.org/x.pdf',
  };
  const o = { today: TODAY };
  const a = ES.fromAmfCollector(base, o);
  ok(a.ok);
  eq(a.rec.type, 'achat');
  eq(a.rec.id, 'AMF:2026DD1141455');
  eq(a.rec.person, 'Antoine FLAMARION');
  eq(ES.fromAmfCollector(Object.assign({}, base, { nature: 'ATTRIBUTION GRA...' }), o).rec.type, 'attribution');
  eq(ES.fromAmfCollector(Object.assign({}, base, { nature: "Livraison d'act..." }), o).rec.type, 'attribution');
  eq(
    ES.fromAmfCollector(Object.assign({}, base, { nature: "Acquisition d'a..." }), o).rec.type,
    'autre',
    'tronqué = ambigu'
  );
  eq(
    ES.fromAmfCollector(
      Object.assign({}, base, { nature: 'Souscription', instrument: 'FIE - TOTALENER...', isin: 'QS0009061084' }),
      o
    ).rec.type,
    'instrument'
  );
  const z = ES.fromAmfCollector(Object.assign({}, base, { amount: 0, price: 0 }), o);
  eq(z.rec.amount, null);
  eq(z.rec.price, null, '0 = inconnu');
  const l = ES.fromAmfCollector(
    Object.assign({}, base, { insider: 'JEAN FOLTZER personne liée à Christian Mary', role: 'PDG' }),
    o
  ).rec;
  ok(l.associated);
  eq(l.linkedTo, 'Christian Mary');
  ok(!l.ceo, 'proche du PDG ≠ PDG');
  eq(ES.buyerKey(l), ES.personKey('Christian Mary'));
  const pm = ES.fromAmfCollector(
    Object.assign({}, base, {
      insider: 'DFR INVESTMENT SARL',
      role: "PERSONNE MORALE LIEE A MR ROMOLO BARDIN ET MRGIOVANNI GIALLOMBARDO  MEMBRES DU CONSEIL D'ADMINISTRATION",
    }),
    o
  ).rec;
  const pm2 = ES.fromAmfCollector(
    Object.assign({}, base, {
      insider: 'ATERNO SARL',
      role: 'PERSONNE MORALE LIEE A M. ROMOLO BARDIN ET M.GIOVANNI GIALLOMBARDO, MEMBRES DU CONSEIL',
    }),
    o
  ).rec;
  eq(ES.buyerKey(pm), ES.buyerKey(pm2), 'deux holdings des mêmes dirigeants = un seul acheteur');
  ok(!ES.fromAmfCollector(Object.assign({}, base, { isin: 'FR0014OOU4P9' }), o).ok, 'ISIN mal formé dans la source');
  ok(!ES.classifyRole("Directeur général d'une filiale").ceo);
  ok(!ES.classifyRole('DIRECTEUR GENERAL ADJOINT DIVISION CONSTRUCTION').ceo);
  ok(ES.classifyRole('Président Directeur Général').ceo);
});

t('prix payé hors fourchette du jour signalé', () => {
  const rows = makeSeries(300, 100);
  const d = rows[200][0];
  ok(ES.priceRefs({ txDate: d, price: rows[200][4] }, rows, [], rows[299][0]).outOfRange !== true);
  ok(
    ES.priceRefs({ txDate: d, price: rows[200][4] * 2 }, rows, [], rows[299][0]).outOfRange === true,
    'split manquant ou erreur'
  );
});

t('communiqués : rachats et perspectives détectés dans 6 langues', () => {
  const C = (s) => JSON.stringify(ES.classifyPressTitle(s));
  eq(
    C('Vusion: Launch of a share buyback program of up to 10% of share capital'),
    '{"kind":"buyback","value":"annonce"}'
  );
  eq(ES.pctFromTitle('Launch of a share buyback program of up to 10% of share capital'), 10);
  eq(
    C('TotalEnergies : Déclaration des transactions sur actions propres réalisées du 29 septembre au 3 octobre'),
    '{"kind":"buyback","value":"execution"}'
  );
  eq(C('SAP SE: Zwischenmeldung Aktienrückkauf – 3. Woche'), '{"kind":"buyback","value":"execution"}');
  eq(C('ASML reports transactions under its current share buyback program'), '{"kind":"buyback","value":"execution"}');
  eq(C('Enel: avvio del programma di acquisto di azioni proprie'), '{"kind":"buyback","value":"annonce"}');
  eq(C('Iberdrola lanza un programa de recompra de acciones'), '{"kind":"buyback","value":"annonce"}');
  eq(C('Prosus: inkoop eigen aandelen'), '{"kind":"buyback","value":"execution"}');
  eq(C('Kering abaisse ses perspectives annuelles'), '{"kind":"guidance","value":"abaissee"}');
  eq(C('Siemens hebt Prognose für Geschäftsjahr an'), '{"kind":"guidance","value":"relevee"}');
  eq(C('Company X raises full-year guidance after strong Q3'), '{"kind":"guidance","value":"relevee"}');
  eq(C('Air Liquide confirme ses objectifs 2026'), '{"kind":"guidance","value":"maintenue"}');
  eq(ES.classifyPressTitle('Recticel announces half-year results'), null, 'pas de conclusion sans motif clair');
});
t('événements Yahoo : surprise BPA, perspectives rattachées, consensus antérieur', () => {
  const raw = {
    ticker: 'X.PA',
    earnings: [
      { date: '2026-09-25', epsEstimate: 1.0, epsActual: 1.2 },
      { date: '2026-11-20', epsEstimate: 1.1, epsActual: null },
    ],
    press: [
      { title: 'X relève ses objectifs annuels', date: '2026-09-25', provider: 'GlobeNewswire', url: 'https://ex/1' },
      {
        title: "X : lancement d'un programme de rachat d'actions",
        date: '2026-09-30',
        provider: 'Business Wire',
        url: 'https://ex/2',
      },
      { title: 'Rumeur', date: '2026-12-01' },
    ],
    epsTrend: { current: 4.2, d30: 4.0 },
  };
  const ev = ES.eventsFromYahoo(raw, TODAY);
  eq(ev.results.length, 1, 'trimestre non publié ignoré');
  eq(ev.results[0].guidance, 'relevee');
  ok(ev.results[0].consensusDate < ev.results[0].pubDate);
  eq(ev.buybacks.length, 1);
  eq(ev.buybacks[0].stage, 'annonce');
  ok(ev.buybacks[0].confirmed);
  near(ev.revision30d, 5, 1e-9);
  const inst = baseInst();
  const s = ES.score({ inst, tx: [], events: ev, refs: {}, cfg, today: TODAY });
  eq(s.families.results.points, 18, 'BPA +20 % (8) + perspectives relevées (10)');
  eq(s.families.buyback.points, 8);
});
t('registre FSMA : nombres au format belge, personne liée', () => {
  const r = ES.fromCollectorRecord(
    {
      registry: 'FSMA',
      country: 'BE',
      id: '76',
      url: 'https://www.fsma.be/en/manager-transaction/recticel-76',
      published: '06/10/2026',
      issuer: 'RECTICEL',
      isin: 'BE0003656676',
      person: 'CORAL & WALLACE',
      role: 'Senior executive',
      nature: 'Purchase / Acquisition',
      instrument: 'Share',
      txDate: '05/10/2026',
      currency: 'EUR',
      quantity: '13.430',
      price: '12,73',
      amount: '170.981,36',
      place: 'Euronext Brussels',
      numberLocale: 'eu',
    },
    { today: TODAY }
  );
  ok(r.ok, r.errors.join());
  eq(r.rec.type, 'achat');
  eq(r.rec.qty, 13430);
  eq(r.rec.price, 12.73);
  eq(r.rec.amount, 170981.36);
  eq(r.rec.id, 'FSMA:76');
  eq(r.rec.pubDate, '2026-10-06');
  eq(
    ES.fromCollectorRecord(
      {
        registry: 'FSMA',
        isin: 'BE0003656676',
        nature: 'Sale / Disposal',
        instrument: 'Share',
        txDate: '05/10/2026',
        numberLocale: 'eu',
      },
      { today: TODAY }
    ).rec.type,
    'vente'
  );
  eq(
    ES.fromCollectorRecord(
      { registry: 'AFM', isin: 'NL0010273215', nature: 'Aankoop', instrument: 'Aandelen', txDate: '2026-10-01' },
      { today: TODAY }
    ).rec.type,
    'achat'
  );
  eq(
    ES.fromCollectorRecord(
      {
        registry: 'FSMA',
        isin: 'BE0003656676',
        nature: 'Exercise of options',
        instrument: 'Option',
        txDate: '05/10/2026',
      },
      { today: TODAY }
    ).rec.type,
    'instrument'
  );
  const l = ES.fromCollectorRecord(
    {
      registry: 'FSMA',
      isin: 'BE0003656676',
      person: 'Holding SA',
      role: 'Person closely associated',
      linkedTo: 'Jan Peeters',
      nature: 'Purchase',
      instrument: 'Share',
      txDate: '05/10/2026',
    },
    { today: TODAY }
  ).rec;
  ok(l.associated);
  eq(ES.buyerKey(l), ES.personKey('Jan Peeters'));
});

t("Registre normalisé : codes BUY/SELL/OO, libellé d'origine prioritaire, source non configurée", () => {
  const base = {
    registry: 'BaFin',
    country: 'DE',
    id: 'tx_1',
    isin: 'DE0007164600',
    issuer: 'SAP SE',
    person: 'Christian Klein',
    role: 'CEO',
    instrument: 'Share',
    txDate: '2026-10-01',
    published: '2026-10-02',
    price: '210.5',
    quantity: '1000',
    currency: 'EUR',
    numberLocale: 'en',
  };
  const b = ES.fromCollectorRecord(Object.assign({}, base, { nature: 'BUY', natureCode: 'BUY' }), { today: TODAY }).rec;
  eq(b.type, 'achat');
  ok(b.ceo);
  eq(b.amount, 210500);
  eq(b.id, 'BaFin:tx_1');
  eq(
    ES.fromCollectorRecord(Object.assign({}, base, { nature: 'SELL', natureCode: 'SELL' }), { today: TODAY }).rec.type,
    'vente'
  );
  eq(
    ES.fromCollectorRecord(Object.assign({}, base, { nature: 'OO', natureCode: 'OO' }), { today: TODAY }).rec.type,
    'autre_nv',
    'autre opération : ni comptée ni ambiguë'
  );
  eq(
    ES.fromCollectorRecord(Object.assign({}, base, { nature: 'Ausübung von Optionen', natureCode: 'BUY' }), {
      today: TODAY,
    }).rec.type,
    'option',
    "le libellé d'origine prime"
  );
  const inst = { isin: 'DE0007164600', country: 'DE', registry: 'BaFin', stats: {} };
  ok(!ES.coverage(inst, { BaFin: { status: 'absent', note: 'clé absente' } }, cfg, TODAY).ok);
  ok(ES.coverage(inst, { BaFin: { status: 'ok', lastSuccess: '2026-10-06' } }, cfg, TODAY).ok);
});

t('Opérations non volontaires : attribution gratuite, sell-to-cover, prix nul (FSMA, Consob)', () => {
  const base = {
    registry: 'FSMA',
    country: 'BE',
    id: 'x-0',
    isin: 'BE0003839561',
    issuer: 'VAN DE VELDE',
    person: 'VALSEBA',
    role: 'Member of administrative management or supervisory body',
    instrument: 'Share',
    txDate: '2026-10-01',
    published: '2026-10-02',
    currency: 'EUR',
    numberLocale: 'eu',
  };
  eq(
    ES.fromCollectorRecord(
      Object.assign({}, base, { nature: 'Purchase / Acquisition — Free allocation', price: '0,00', quantity: '230' }),
      { today: TODAY }
    ).rec.type,
    'autre_nv'
  );
  eq(
    ES.fromCollectorRecord(
      Object.assign({}, base, { nature: 'Purchase / Acquisition', price: '0,00', quantity: '230' }),
      { today: TODAY }
    ).rec.type,
    'autre_nv',
    'prix nul'
  );
  eq(
    ES.fromCollectorRecord(
      Object.assign({}, base, {
        nature: 'Altro / Other - VENDITA ... A COPERTURA DEGLI ONERI FISCALI ("SELL-TO-COVER")',
        natureCode: 'SELL',
        price: '68.91',
        numberLocale: 'en',
      }),
      { today: TODAY }
    ).rec.type,
    'autre_nv'
  );
  eq(
    ES.fromCollectorRecord(
      Object.assign({}, base, { nature: 'Purchase / Acquisition', price: '12,73', quantity: '13.430' }),
      { today: TODAY }
    ).rec.type,
    'achat',
    'achat ordinaire inchangé'
  );
});

t('Achats par une société (holding, SRL, GmbH, fondation…) exclus si excludeLegalEntities', () => {
  [
    'MBB Capital Management GmbH',
    'HACIA S.A.',
    'Giacomelli Holding SRL',
    'Inversiones Río Arnoia, S.L.',
    'KPS Stiftung',
    'VALSEBA',
    'Icecat International B.V.',
    'Aktieselskabet af 1.2.2017',
  ].forEach((n) => ok(ES.isLegalEntity(n), n));
  [
    'Abend, Robert',
    'JEAN PIERRE SBRAIRE',
    'Sole S.',
    'Marc de Garidel',
    'FRANCISCO LUCIANO GONZALEZ ANTUÑA',
    'Sterley, Dr. Nadine',
    'Anne-Sophie Le Lay',
  ].forEach((n) => ok(!ES.isLegalEntity(n), n));
  ok(ES.isLegalEntity('Interparfums', 'INTERPARFUMS'), 'émetteur déclarant');
  const c2 = ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { excludeLegalEntities: true } });
  ok(!ES.isVoluntaryBuy({ type: 'achat', person: 'DM Holding S.r.l.' }, c2));
  ok(ES.isVoluntaryBuy({ type: 'achat', person: 'Alberto Donati' }, c2));
  ok(
    ES.isVoluntaryBuy(
      { type: 'achat', person: 'DM Holding S.r.l.' },
      ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { excludeLegalEntities: false } })
    ),
    'désactivable'
  );
});

t("Holding personnelle d'un dirigeant comptée (cas Rheinmetall), mode strict, décote vs plus haut 52 semaines", () => {
  const c2 = ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { minBuyerEur: 0 } });
  const atp = { type: 'achat', person: 'ATP Holding GmbH', associated: true, issuer: 'Rheinmetall AG' };
  ok(ES.isVoluntaryBuy(atp, c2), 'holding du DG comptée');
  ok(
    !ES.isVoluntaryBuy(atp, ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { excludeLegalEntities: 'strict' } })),
    'strict : exclue'
  );
  ok(
    !ES.isVoluntaryBuy({ type: 'achat', person: 'BPIFRANCE INVESTISSEMENT', associated: false }, c2),
    'investisseur exclu'
  );
  const tx = [
    Object.assign(
      {
        id: 'BaFin:1',
        isin: 'DE0007030009',
        txDate: '2026-09-29',
        pubDate: '2026-09-29',
        status: 'active',
        price: 950,
        qty: 525,
        amount: 498750,
        currency: 'EUR',
        ceo: false,
        board: true,
        personKey: 'atp',
      },
      atp
    ),
  ];
  const refs = {
    'BaFin:1': {
      available: true,
      paidAdj: 950,
      atPurchase: { paidVsHigh52Pct: -52, paidPos52: 1, ex52: { high: 1972, highDate: '2025-10-06' }, full52: true },
    },
  };
  const sc = ES.score({
    inst: { isin: 'DE0007030009', stats: { sessions: 300, sma50: 1080, sma200: 1336, lastCloseAdj: 953 } },
    tx,
    events: {},
    refs,
    cfg: c2,
    today: '2026-10-07',
  });
  eq(Math.round(sc.discount.pct), 52);
  ok(
    sc.families.insiders.items.some(
      (x) => /52\s%\ssous le plus haut/.test(x.label) && x.points === c2.weights.insiders.discountBig
    )
  );
  ok(sc.fallingKnife && sc.families.market.items.some((x) => /cours en repli/.test(x.label)));
});

t('Croisement MM50 / MM200 après un achat de dirigeant', () => {
  const c2 = ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { minBuyerEur: 0 } });
  const rows = [];
  let p = 100;
  for (let i = 0; i < 320; i++) {
    const d = ES.addDays('2025-01-01', i);
    p = i < 200 ? p * 0.998 : p * 1.01;
    rows.push([d, p, p, p, p, 1e5]);
  }
  const st = ES.computeStats(rows, [], rows[rows.length - 1][0], c2, 'EUR');
  ok(st.sma50 > st.sma200 && st.goldenCrossDate, 'croisement détecté');
  const tx = [
    {
      id: 'x',
      isin: 'FR0000120271',
      type: 'achat',
      txDate: '2025-08-20',
      pubDate: '2025-08-21',
      status: 'active',
      person: 'Jean Martin',
      personKey: 'jm',
      price: 80,
      qty: 250,
      amount: 20000,
      currency: 'EUR',
    },
  ];
  const sc = ES.score({
    inst: { isin: 'FR0000120271', stats: st },
    tx,
    events: {},
    refs: {},
    cfg: c2,
    today: rows[rows.length - 1][0],
  });
  ok(
    sc.goldenCrossAfterBuy &&
      sc.families.market.items.some(
        (x) => /après l'achat d'un dirigeant/.test(x.label) && x.points === c2.weights.market.goldenCrossAfterBuy
      )
  );
  const sc2 = ES.score({
    inst: { isin: 'FR0000120271', stats: st },
    tx: [Object.assign({}, tx[0], { txDate: '2025-10-01', pubDate: '2025-10-02' })],
    events: {},
    refs: {},
    cfg: c2,
    today: rows[rows.length - 1][0],
  });
  ok(!sc2.goldenCrossAfterBuy && sc2.trendUp, "croisement antérieur à l'achat : tendance seulement");
});

t(
  "La page : coque HTML, moteur et scripts de l'interface présents, sans erreur de syntaxe ni fonction déclarée deux fois",
  () => {
    const fs = require('fs'),
      path = require('path'),
      root = path.join(__dirname, '..');
    const html = fs.readFileSync(path.join(root, 'euro-signal.html'), 'utf8');
    const srcs = (html.match(/<script src="([^"?]+)/g) || []).map((m) => m.slice(13)),
      css = (html.match(/<link rel="stylesheet" href="(app\/[^"?]+)/) || [])[1];
    ok(
      srcs[0] === 'euro_signal/core.js' && srcs.length >= 2,
      'le moteur testé est chargé en premier, tel quel (' + srcs.join(', ') + ')'
    );
    ok(css && fs.existsSync(path.join(root, css)), 'feuille de style : ' + css);
    const missing = srcs.filter((f) => !fs.existsSync(path.join(root, f)));
    ok(!missing.length, 'fichiers manquants : ' + missing.join(', '));
    // les scripts de l'interface partagent leurs fonctions : on les compile ensemble, dans l'ordre de la page
    const app = srcs
      .slice(1)
      .map((f) => fs.readFileSync(path.join(root, f), 'utf8'))
      .join('\n');
    let err = null;
    try {
      new Function(app);
    } catch (x) {
      err = x.message;
    }
    ok(!err, 'syntaxe : ' + err);
    // une fonction déclarée deux fois remplace silencieusement la première (« nullnull… » dans l'identité du titre)
    const names = {},
      dup = [];
    (app.match(/^function (\w+)\(/gm) || []).forEach((m) => {
      const n = m.slice(9, -1);
      if (names[n]) dup.push(n);
      names[n] = 1;
    });
    ok(!dup.length, 'fonctions déclarées deux fois : ' + dup.join(', '));
  }
);

t('Stress test : devise, prix incohérents, liens, corrections, doublons entre registres', () => {
  const c2 = ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { minBuyerEur: 0 } });
  const rows = [];
  for (let i = 0; i < 30; i++) rows.push([ES.addDays('2026-09-01', i), 250, 260, 240, 250, 1e5]);
  eq(
    ES.priceRefs({ txDate: '2026-09-10', price: 2.5, currency: 'GBP' }, rows, [], '2026-10-01', 'GBp').paidAdj,
    250,
    'GBP payé vs GBp coté'
  );
  ok(
    !ES.priceRefs({ txDate: '2026-09-10', price: 2.5, currency: 'EUR' }, rows, [], '2026-10-01', 'GBp').available,
    'EUR vs GBp : comparaison refusée'
  );
  ok(
    ES.priceRefs({ txDate: '2026-09-10', price: 20, currency: 'EUR' }, rows, [], '2026-10-01', 'EUR').belowMarket,
    'prix très sous le marché'
  );
  eq(ES.safeUrl('javascript:alert(1)'), '');
  eq(ES.safeUrl('https://bdif.amf-france.org/x.pdf'), 'https://bdif.amf-france.org/x.pdf');
  eq(ES.cleanCurrency('<img src=x>'), null);
  eq(ES.cleanCurrency('eur'), 'EUR');
  eq(
    ES.normalizeSeries([
      ['2026-01-01', 1, 1, 1, Infinity, 1],
      ['2026-01-02', 1, 1, 1, '5', 1],
      ['2026-01-03', 1, 1, 1, 5, 1],
    ]).length,
    1
  );
  const amf = ES.fromAmfCollector(
    {
      isin: 'FR0000120271',
      date: '2026-09-01',
      date_published: '2026-09-02',
      company_name: 'X',
      insider: 'Jean Martin',
      role: 'Directeur général',
      nature: 'Acquisition',
      instrument: 'Action',
      price: 0,
      quantity: 1000,
      amount: 0,
      currency: 'EUR',
      declaration_number: '2026DD1',
      reference_url: 'https://bdif.amf-france.org/a.pdf',
    },
    { today: '2026-10-01' }
  );
  eq(amf.rec.type, 'autre_nv', 'AMF prix nul');
  const base = {
    isin: 'IT0001234567',
    txDate: '2026-09-01',
    pubDate: '2026-09-02',
    type: 'achat',
    price: 10,
    qty: 100,
    amount: 1000,
    currency: 'EUR',
    status: 'active',
    version: 1,
  };
  const a1 = Object.assign({}, base, { id: 'AMF:1', registry: 'AMF', person: 'Mario Rossi', personKey: 'mr' });
  a1.dedupKey = ES.dedupKey(a1);
  const b1 = Object.assign({}, base, { id: 'CONSOB:1', registry: 'CONSOB', person: 'L6A4 SRL', personKey: 'l6' });
  b1.dedupKey = ES.dedupKey(b1);
  const m = ES.mergeTransactions([a1], [b1], '2026-10-01');
  eq(m.list.length, 1, 'même opération dans deux registres');
  eq(m.stats.crossSource, 1);
  const c1 = Object.assign({}, base, {
    id: 'CNMV:1',
    registry: 'CNMV',
    person: 'Ana Ruiz',
    personKey: 'ar',
    price: 19.05,
  });
  c1.dedupKey = ES.dedupKey(c1);
  const c2r = Object.assign({}, c1, { id: 'CNMV:2', price: 18.05, status: 'corrigee' });
  c2r.dedupKey = ES.dedupKey(c2r);
  const m2 = ES.mergeTransactions([c1], [c2r], '2026-10-01');
  eq(
    m2.list.filter((x) => x.status === 'active').length,
    1,
    "correction sous un nouvel identifiant remplace l'originale"
  );
  eq(m2.list[0].price, 18.05);
  const m3 = ES.mergeTransactions(m2.list, [c2r], '2026-10-02');
  eq(m3.stats.corrected, 0, 'idempotent');
  eq(m3.list.length, 1);
  const inst = { isin: 'BE0003470755', country: 'BE', registry: 'AMF' };
  ok(
    !ES.coverage(
      inst,
      { AMF: { status: 'ok', lastSuccess: '2026-10-01' }, FSMA: { status: 'echec' } },
      c2,
      '2026-10-01'
    ).ok,
    'registre du pays de domiciliation aussi exigé'
  );
  // pays sans source gratuite (Allemagne depuis l'arrêt d'Insider Screener) : société non bloquée par un registre absent, mais signalée
  ok(
    ES.coverage(
      { isin: 'DE0007030009', country: 'DE', registry: 'AMF' },
      { AMF: { status: 'ok', lastSuccess: '2026-10-01' } },
      c2,
      '2026-10-01'
    ).ok,
    "déclaration AMF d'une société allemande"
  );
  const un = ES.coverage(
    { isin: 'DE0007030009', country: 'DE' },
    { AMF: { status: 'ok', lastSuccess: '2026-10-01' } },
    c2,
    '2026-10-01'
  );
  ok(!un.ok && un.untracked, 'Allemagne : déclarations non suivies');
  ok(
    ES.coverage(
      inst,
      {
        AMF: { status: 'ok', lastSuccess: '2026-10-01' },
        FSMA: { status: 'ok', lastSuccess: '2026-10-01', countries: ['BE'] },
      },
      c2,
      '2026-10-01'
    ).ok,
    'registre du pays à jour'
  );
});

t('Force relative 6 mois et tendance du marché européen', () => {
  const c2 = ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { minBuyerEur: 0 } });
  const tx = [
    {
      id: 'x',
      isin: 'FR0000120271',
      type: 'achat',
      txDate: '2026-09-20',
      pubDate: '2026-09-21',
      status: 'active',
      person: 'Jean Martin',
      personKey: 'jm',
      price: 80,
      qty: 250,
      amount: 20000,
      currency: 'EUR',
    },
  ];
  const st = { sessions: 300, sma50: 90, sma200: 85, lastCloseAdj: 95, rel6m: 14, marketAbove200: false };
  const sc = ES.score({
    inst: { isin: 'FR0000120271', stats: st },
    tx,
    events: {},
    refs: {},
    cfg: c2,
    today: '2026-10-07',
  });
  ok(
    sc.families.market.items.some(
      (x) => /plus fort que le marché/.test(x.label) && x.points === c2.weights.market.relStrength
    )
  );
  ok(
    sc.marketDown &&
      sc.families.market.items.some((x) => /marché européen sous sa moyenne/.test(x.label) && x.points === 0)
  );
  const rows = [];
  let p = 100;
  for (let i = 0; i < 200; i++) {
    p *= 1.002;
    rows.push([ES.addDays('2026-01-01', i), p, p, p, p, 1e5]);
  }
  const s2 = ES.computeStats(rows, [], rows[199][0], c2, 'EUR');
  ok(Math.abs(s2.ret6m1 - (Math.pow(1.002, 105) - 1) * 100) < 1e-6, 'momentum 6 mois hors dernier mois');
});

t('Psychologie : achat pendant une vente panique ; argumentaire chiffré des emails', () => {
  const c2 = ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { minBuyerEur: 0 } });
  const rows = [];
  let p = 100;
  for (let i = 0; i < 60; i++) {
    p = i < 45 ? p * 1.001 : p * 0.975;
    rows.push([ES.addDays('2026-07-01', i), p, p, p, p, 1e5]);
  }
  const r = ES.priceRefs({ txDate: rows[59][0], price: rows[59][4], currency: 'EUR' }, rows, [], rows[59][0], 'EUR');
  ok(r.atPurchase.drop10 <= -15 && r.atPurchase.rsi14 < 30, "chute et survente mesurées à la date d'achat");
  const tx = [
    {
      id: 'x',
      isin: 'FR0000120271',
      type: 'achat',
      txDate: rows[59][0],
      pubDate: rows[59][0],
      status: 'active',
      person: 'Jean Martin',
      personKey: 'jm',
      price: rows[59][4],
      qty: 100,
      amount: 20000,
      currency: 'EUR',
    },
  ];
  const sc = ES.score({
    inst: { isin: 'FR0000120271', stats: {} },
    tx,
    events: {},
    refs: { x: r },
    cfg: c2,
    today: rows[59][0],
  });
  ok(sc.panicBuy && sc.families.insiders.items.some((x) => /vente panique/.test(x.label) && x.points === 2));
  const res = [
    { group: 'Achat volontaire', horizon: 60, nExcess: 40, hitExcess: 55, meanExcess: 1.5 },
    { group: 'Achat volontaire', horizon: 60, nExcess: 60, hitExcess: 45, meanExcess: -1 },
  ];
  const ra = ES.emailRationale(res, 'Achat volontaire', 60);
  ok(/100 cas/.test(ra.text) && /49 %/.test(ra.text) && /\+0,0|0,0/.test(ra.text), ra.text);
  ok(
    /trop petit/.test(
      ES.emailRationale([{ group: 'G', horizon: 60, nExcess: 5, hitExcess: 60, meanExcess: 3 }], 'G', 60).text
    )
  );
  ok(ra.html.indexOf('<script') < 0);
});

t('Solidité financière : fragile, solide, inconnu ; alerte bloquée si fragile', () => {
  eq(ES.financialHealth(null).status, 'inconnu');
  const fr = ES.financialHealth({
    totalDebt: 900,
    totalCash: 100,
    ebitda: 150,
    profitMargins: 0.02,
    freeCashflow: 10,
    operatingCashflow: 40,
  });
  eq(fr.status, 'fragile');
  ok(/5,3 fois/.test(fr.reasons[0]), fr.reasons[0]);
  eq(
    ES.financialHealth({ totalDebt: 100, totalCash: 300, ebitda: 80, profitMargins: 0.12, freeCashflow: 50 }).status,
    'solide'
  );
  eq(
    ES.financialHealth({
      totalDebt: 1e12,
      totalCash: 1e9,
      ebitda: 1e8,
      profitMargins: 0.2,
      sector: 'Financial Services',
    }).status,
    'solide',
    'banque : dette non comparable'
  );
  eq(ES.financialHealth({ profitMargins: -0.4, freeCashflow: -5, operatingCashflow: -3 }).status, 'fragile');
  eq(
    ES.financialHealth({ totalDebt: 10e9, totalCash: 0.6e9, ebitda: 1e9, profitMargins: 0.5, sector: 'Real Estate' })
      .status,
    'solide',
    'foncière'
  );
  eq(
    ES.financialHealth({
      totalDebt: 72e9,
      totalCash: 21e9,
      ebitda: 6.2e9,
      profitMargins: 0.02,
      sector: 'Consumer Cyclical',
      industry: 'Auto Manufacturers',
    }).status,
    'solide',
    'constructeur auto'
  );
  eq(
    ES.financialHealth({
      totalDebt: 9.3e6,
      totalCash: 21.5e6,
      ebitda: -18.9e6,
      profitMargins: 0,
      freeCashflow: -16.9e6,
    }).status,
    'fragile',
    "trésorerie qui s'épuise (Circus)"
  );
  eq(
    ES.financialHealth({
      totalDebt: 33.8e9,
      totalCash: 9.5e9,
      ebitda: 5.77e9,
      profitMargins: 0.03,
      sector: 'Industrials',
      industry: 'Waste Management',
    }).status,
    'solide',
    'Veolia : 4,2 fois, normal pour le secteur'
  );
  const c2 = ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { minBuyerEur: 0 } });
  const d = ES.alertDecision({
    inst: { isin: 'FR0000120271', fund: { totalDebt: 900, totalCash: 0, ebitda: 100 } },
    score: {
      total: 80,
      independentFamilies: 3,
      eventFamilies: 2,
      contributing: [{ id: 'a', date: '2026-10-06' }],
      lastEventDate: '2026-10-06',
      ambiguousCount: 0,
    },
    quality: { total: 90, coverage: { ok: true } },
    overheat: { total: 0 },
    universe: { status: 'retenu', reasons: [] },
    cfg: c2,
    today: '2026-10-07',
    sentEventIds: {},
  });
  ok(!d.send && d.blocking.some((b) => /Solidité financière/.test(b)));
});

t('Auto-apprentissage : ajustement borné, significatif, une fois par mois', () => {
  const c2 = ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { minBuyerEur: 0 } });
  const samples = [];
  for (let i = 0; i < 200; i++)
    samples.push({ excess: (i % 2 ? 0.08 : 0.06) + (i % 7) * 0.001, f: { panic: true, ceo: i % 3 === 0 } });
  for (let i = 0; i < 200; i++)
    samples.push({ excess: (i % 2 ? -0.01 : 0.01) + (i % 5) * 0.001, f: { panic: false, ceo: i % 3 === 0 } });
  const r = ES.calibrate(samples, c2, null, '2026-11-02');
  eq(r.weights.insiders.panicBuy, c2.weights.insiders.panicBuy + 1, "hausse d'un pas");
  ok(!(r.weights.insiders && r.weights.insiders.ceoCfo != null), 'composante sans effet net : inchangée');
  eq(r.version, 1);
  eq(r.changed.length, 1);
  const again = ES.calibrate(samples, ES.mergeConfig(c2, { weights: r.weights }), r, '2026-11-20');
  eq(again.changed.length, 0, 'pas deux fois dans le mois');
  const same = ES.calibrate(samples, ES.mergeConfig(c2, { weights: r.weights }), r, '2026-12-02');
  eq(same.changed.length, 0, 'jamais deux pas sur la même preuve');
  ok(/nouveaux cas/.test(same.stats.find((x) => x.feature === 'panic').action));
  // chaque mois, de nouveaux cas datés confirment l'écart : un pas par mois, jusqu'au plafond
  let w = r,
    all = samples.slice();
  for (let m = 1; m <= 9; m++) {
    for (let i = 0; i < 30; i++)
      all.push({ date: '2027-0' + m + '-01', excess: i % 2 ? 0.07 : 0.0, f: { panic: i % 2 === 1, ceo: false } });
    w = ES.calibrate(
      all,
      ES.mergeConfig(c2, { weights: w.weights }),
      w,
      '2027-0' + (m + 1 > 9 ? 9 : m) + '-' + (m + 1 > 9 ? '28' : '02')
    );
  }
  eq(w.weights.insiders.panicBuy, 2 * c2.weights.insiders.panicBuy, "plafond : 2 fois le poids d'origine");
  // écart dû à un seul épisode (seconde moitié de la période seulement) : refusé
  const ep = [];
  for (let i = 0; i < 160; i++)
    ep.push({
      date: '2025-' + String(1 + (i % 6)).padStart(2, '0') + '-10',
      excess: i % 4 === 0 ? -0.001 : 0.001,
      f: { panic: i % 2 === 0, ceo: false },
    });
  for (let i = 0; i < 160; i++)
    ep.push({
      date: '2026-' + String(1 + (i % 6)).padStart(2, '0') + '-10',
      excess: i % 2 === 0 ? 0.09 + (i % 5) * 0.001 : -0.01,
      f: { panic: i % 2 === 0, ceo: false },
    });
  const st1 = ES.calibrate(ep, c2, null, '2026-11-02').stats.find((x) => x.feature === 'panic');
  ok(/instable/.test(st1.action), st1.action);
  // contredit par l'historique long : refusé
  const pr = ES.calibrate(
    samples.map((x) => ({ excess: x.excess, f: { ceo: x.f.panic } })),
    c2,
    null,
    '2026-11-02',
    { priors: { ceo: { sign: -1, text: 'test' } } }
  );
  ok(/historique long/.test(pr.stats.find((x) => x.feature === 'ceo').action) && !pr.changed.length);
  eq(ES.DEFAULT_CONFIG.learning.minT, 2.7, 'seuil corrigé pour 7 composantes testées');
  ok(Math.abs(ES.welchT([1, 2, 3, 4], [1, 2, 3, 4])) < 1e-9 && ES.welchT([1], [2, 3]) === null);
  const few = ES.calibrate(samples.slice(0, 50).concat(samples.slice(200, 250)), c2, null, '2026-11-02');
  eq(few.changed.length, 0, 'pas assez de cas');
});

t('Cluster regroupé, programme collectif repéré, seuil de 10 000 € par dirigeant', () => {
  const c2 = ES.mergeConfig(ES.DEFAULT_CONFIG, { insiders: { minBuyerEur: 10000 } });
  const mk = (id, person, d, eur, extra) =>
    Object.assign(
      {
        id,
        isin: 'FR0000133308',
        type: 'achat',
        txDate: d,
        pubDate: d,
        status: 'active',
        person,
        personKey: person.toLowerCase(),
        role: 'Membre du comité exécutif',
        price: 10,
        qty: eur / 10,
        amount: eur,
        currency: 'EUR',
      },
      extra || {}
    );
  const tx = [
    mk('a', 'Anne Durand', '2026-09-29', 20000),
    mk('b', 'Bruno Petit', '2026-09-29', 21000),
    mk('c', 'Carla Roux', '2026-09-30', 20500),
    mk('d', 'Denis Morel', '2026-09-30', 19800),
    mk('e', 'SCI Durand', '2026-09-30', 15000, { associated: true, linkedTo: 'Anne Durand' }),
    mk('f', 'Eric Blanc', '2026-09-30', 2000),
  ];
  const sc = ES.score({
    inst: { isin: 'FR0000133308', stats: {} },
    tx,
    events: {},
    refs: {},
    cfg: c2,
    today: '2026-10-07',
  });
  eq(sc.cluster.count, 4, 'proche rattaché, petit achat ignoré');
  eq(sc.cluster.buyers.length, 4);
  eq(sc.cluster.buyers.find((b) => b.name === 'Anne Durand').eur, 35000, 'achat du proche ajouté à son dirigeant');
  ok(sc.cluster.coordinated, 'même jour, montants proches');
  ok(sc.families.insiders.items.some((x) => /petit\(s\) achat\(s\)/.test(x.label)));
  ok(sc.families.insiders.items.some((x) => /programme collectif/.test(x.label) && x.points < 0));
  const sig = ES.significantBuys(
    [mk('g', 'Gilles Noir', '2026-09-01', 6000), mk('h', 'Gilles Noir', '2026-09-05', 6000)],
    c2
  );
  eq(sig.kept.length, 1, 'cumul sur 14 jours : le 2e achat franchit le seuil');
  eq(sig.small.length, 1);
});

t('Seuil par défaut : 100 000 € investis par le dirigeant', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  eq(c.insiders.minBuyerEur, 100000);
  const mk = (id, eur, d) => ({
    id,
    type: 'achat',
    txDate: d,
    pubDate: d,
    person: 'Jean Martin',
    personKey: 'jm',
    amount: eur,
    currency: 'EUR',
    status: 'active',
  });
  eq(ES.significantBuys([mk('a', 60000, '2026-09-01')], c).kept.length, 0);
  eq(
    ES.significantBuys([mk('a', 60000, '2026-09-01'), mk('b', 50000, '2026-09-08')], c).kept.length,
    1,
    'cumul 110 k€ en 8 jours'
  );
  eq(ES.significantBuys([mk('a', 250000, '2026-09-01')], c).kept.length, 1);
});

t('Sélection de la semaine : filtres durs, tri, 5 au plus, email échappé', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  eq(ES.isoWeek('2026-10-08'), '2026-W41');
  eq(ES.isoWeek('2027-01-01'), '2026-W53');
  eq(ES.isoWeek('2026-01-01'), '2026-W01');
  const q = { total: 90, coverage: { ok: true } };
  const mkc = (k, total, extra) =>
    Object.assign(
      {
        isin: 'FR000000000' + k,
        inst: { name: 'Soc ' + k, country: 'FR', fund: null },
        score: {
          total,
          buys: [{ txDate: '2026-10-01', pubDate: '2026-10-01', person: 'X' }],
          ambiguousCount: 0,
          discount: { pct: 10 + k, person: 'X', date: '2026-10-01' },
          buyEur: 200000,
          cluster: null,
        },
        quality: q,
        universe: { status: 'retenu' },
      },
      extra || {}
    );
  const cands = [
    mkc(1, 50),
    mkc(2, 40),
    mkc(3, 40),
    mkc(4, 35),
    mkc(5, 31),
    mkc(6, 33),
    mkc(7, 20),
    mkc(8, 60, { universe: { status: 'rejete' } }),
    mkc(9, 60, { quality: { total: 40, coverage: { ok: true } } }),
  ];
  cands.push(
    Object.assign(mkc(0, 70), {
      inst: {
        name: 'Fragile',
        fund: {
          totalDebt: 1e10,
          totalCash: 0,
          ebitda: -1e8,
          freeCashflow: -5e8,
          operatingCashflow: -4e8,
          sector: 'Technology',
        },
      },
    })
  );
  const old = mkc(10, 80);
  old.score.buys = [{ txDate: '2026-07-01', pubDate: '2026-07-01' }];
  cands.push(old);
  const sel = ES.weeklySelection(cands, c, '2026-10-08');
  eq(sel.length, 5, '5 au plus');
  eq(sel[0].score, 50);
  eq(sel.map((x) => x.isin.slice(-1)).join(''), '13246', 'score puis décote, sous le score minimum exclu');
  ok(!sel.some((x) => x.name === 'Fragile'), 'société fragile exclue');
  ok(!sel.some((x) => /0$/.test(x.isin) && x.score === 80), 'achat de plus de 30 jours exclu');
  const evil = [Object.assign({}, sel[0], { name: '<img src=x onerror=alert(1)>' })];
  const m = ES.buildSelectionEmail(evil, '2026-W41', c, 'https://ex.org/es.html', '2026-10-08');
  ok(m.html.indexOf('<img') < 0 && m.html.indexOf('&lt;img') > -1, 'nom échappé');
  ok(/Sélection de la semaine \(2026-W41\) : 1 dossier à étudier/.test(m.subject));
  ok(/#FR0000000001/.test(m.text), 'lien direct vers la fiche');
  ok(/Aucune société/.test(ES.buildSelectionEmail([], '2026-W41', c, null, '2026-10-08').text), 'semaine sans dossier');
});

t('Secteur en français et argumentaire de méthode honnête', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  eq(ES.sectorFr('Industrials'), 'Industrie');
  eq(ES.sectorFr('Inconnu'), 'Inconnu');
  eq(ES.sectorFr(null), null);
  const res = [
    {
      group: 'Achat volontaire',
      horizon: 60,
      sample: 'échantillon',
      n: 50,
      mean: 2,
      hit: 50,
      nExcess: 50,
      meanExcess: 1,
      hitExcess: 46,
    },
    {
      group: 'Achat volontaire',
      horizon: 60,
      sample: 'hors échantillon',
      n: 50,
      mean: 0,
      hit: 42,
      nExcess: 50,
      meanExcess: -0.4,
      hitExcess: 46,
    },
  ];
  const o = ES.groupOutcome(res, 'Achat volontaire', 60);
  eq(o.n, 100);
  eq(Math.round(o.up), 46);
  eq(Math.round(o.beat), 46);
  const r = ES.methodRationale(res, c, '01/06/2026');
  ok(/plus haut 60 séances plus tard \(environ 3 mois\) dans 46 % des cas/.test(r.text), 'chiffre mesuré');
  ok(/pas d'avantage net/.test(r.text), "pas d'avantage affiché quand il n'existe pas");
  ok(/100 k€/.test(r.text), 'seuil cité');
  const good = res.map((x) => Object.assign({}, x, { n: 200, nExcess: 200, hitExcess: 62 }));
  ok(/se confirme/.test(ES.methodRationale(good, c, null).text));
  ok(/Pas encore assez de recul/.test(ES.methodRationale([], c, null).text));
  const m = ES.buildSelectionEmail(
    [
      {
        isin: 'DE0006305006',
        name: 'DEUTZ',
        country: 'DE',
        sector: 'Industrie',
        score: 50,
        discountPct: 22,
        ceo: false,
        buyers: 4,
        buyEur: 2e6,
        trendUp: true,
      },
    ],
    '2026-W41',
    c,
    'https://x.org/es.html',
    '2026-10-08',
    r
  );
  ok(/DE · Industrie/.test(m.html) && /DEUTZ \(Industrie\)/.test(m.text) && /Pourquoi cette méthode/.test(m.html));
});

t("Sélection : nouveautés, bilan des sélections passées, alertes d'achat désactivables", () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  eq(c.alerts.buyEmails, true, 'par défaut (compatibilité)');
  const tr = [
    { week: '2026-W41', bench: 2, items: [{ perf: 5 }, { perf: -1 }, { perf: null }] },
    { week: '2026-W42', bench: 0, items: [{ perf: 3 }] },
  ];
  const s = ES.selectionTrackSummary(tr);
  eq(s.n, 3);
  eq(s.weeks, 2);
  eq(Math.round(s.avg * 100) / 100, 2.33);
  eq(Math.round(s.beatPct), 67, '5>2 et 3>0, pas -1');
  eq(ES.selectionTrackSummary([]), null);
  const x = { isin: 'FR0000000001', name: 'Soc', score: 40, discountPct: 30, ceo: true, buyers: 1, isNew: true };
  const m = ES.buildSelectionEmail([x], '2026-W42', c, null, '2026-10-12', null, s);
  ok(/\[NOUVEAU\] Soc/.test(m.text) && />NOUVEAU</.test(m.html), 'nouveauté signalée');
  ok(/Sélections déjà envoyées \(3 dossiers\) : \+2,3 %/.test(m.text), 'bilan en tête');
  ok(/fort/.test(m.text), 'libellé du score');
});

t('Note /100 : points bruts rapportés au maximum réaliste (60), plafonnée', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  eq(ES.note(50, c), 83);
  eq(ES.note(45, c), 75);
  eq(ES.note(30, c), 50);
  eq(ES.note(33, c), 55);
  eq(ES.note(80, c), 100);
  eq(ES.note(-5, c), 0);
  eq(ES.scoreLabel(45, c).hint, 'note 75 et plus');
  eq(ES.note(30, ES.mergeConfig(c, { display: { scoreCeiling: 100 } })), 30, 'réglable');
});

t('Pairs, positions vendeuses, critères en observation, repère historique', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  const mk = (isin, ev, ind, sec) => ({
    isin,
    fund: { evToEbitda: ev, industry: ind || 'Specialty Industrial Machinery', sector: sec || 'Industrials' },
  });
  const inst = {};
  [
    ['FR0000000001', 5],
    ['FR0000000002', 10],
    ['FR0000000003', 11],
    ['FR0000000004', 9],
    ['FR0000000005', 12],
    ['FR0000000006', 10],
  ].forEach((x) => {
    inst[x[0]] = mk(x[0], x[1]);
  });
  inst.FR0000000007 = {
    isin: 'FR0000000007',
    fund: { priceToBook: 0.8, sector: 'Financial Services', industry: 'Banks' },
  };
  const pv = ES.peerValuation(inst);
  eq(pv.FR0000000001.peers, 5);
  eq(pv.FR0000000001.peerMedian, 10);
  eq(pv.FR0000000001.discountPct, 50, '5 contre 10 : 50 % sous les pairs');
  eq(pv.FR0000000001.level, 'industrie');
  ok(!pv.FR0000000007, 'banque sans pairs comparables : rien');
  const sh = ES.shortInfo(
    [
      { holder: 'A', pct: 0.7, from: '2026-09-01', to: null },
      { holder: 'B', pct: 0.6, from: '2026-01-01', to: '2026-05-01' },
      { holder: 'A', pct: 0.6, from: '2026-08-01', to: '2026-09-01' },
    ],
    '2026-10-08'
  );
  eq(sh.holders, 1);
  eq(sh.totalPct, 0.7);
  eq(
    ES.shortInfo([{ holder: 'B', pct: 0.6, from: '2026-01-01', to: '2026-05-01' }], '2026-10-08'),
    null,
    'position close'
  );
  ok(
    ES.shortInfo([{ holder: 'B', pct: 0.6, from: '2026-01-01', to: '2026-05-01' }], '2026-03-01'),
    'en vigueur à la date passée'
  );
  // la dernière déclaration du détenteur décide : position close depuis, ou repassée sous 0,5 % → plus comptée (22/10/2026)
  eq(
    ES.shortInfo(
      [
        { holder: 'A', pct: 2, from: '2026-10-06', to: null },
        { holder: 'A', pct: 2, from: '2026-10-08', to: '2026-10-19' },
      ],
      '2026-10-21'
    ),
    null,
    'ancienne déclaration restée ouverte, la plus récente close : plus de vente à découvert'
  );
  eq(
    ES.shortInfo(
      [
        { holder: 'A', pct: 1.2, from: '2026-09-01', to: null },
        { holder: 'A', pct: 0.45, from: '2026-10-01', to: null },
        { holder: 'C', pct: 0.8, from: '2026-10-02', to: null },
      ],
      '2026-10-21'
    ).totalPct,
    0.8,
    'détenteur repassé sous 0,5 % : seul C compte'
  );
  eq(
    ES.shortInfo(
      [
        { holder: 'A', pct: 1.2, from: '2026-09-01', to: null },
        { holder: 'A', pct: 0.45, from: '2026-11-01', to: null },
      ],
      '2026-10-21'
    ).totalPct,
    1.2,
    'déclaration postérieure à la date ignorée'
  );
  const smp = [];
  for (let k = 0; k < 70; k++) {
    smp.push({ f: { smallMid: true }, excess: 0.05 + (k % 7) * 0.001 });
    smp.push({ f: { smallMid: false }, excess: -0.01 + (k % 5) * 0.001 });
  }
  const ob = ES.observeStats(smp, c);
  const sm = ob.find((o) => o.feature === 'smallMid');
  eq(sm.nWith, 70);
  ok(/candidat/.test(sm.action), sm.action);
  ok(/en observation/.test(ob.find((o) => o.feature === 'shorted').action));
  const hist = [40, 45, 50, 52, 55, 58, 60, 62, 65, 70, 72, 75];
  eq(ES.historicRank(80, hist).key, 'rare');
  eq(ES.historicRank(66, hist).key, 'good');
  eq(ES.historicRank(45, hist).key, 'wait');
  eq(ES.historicRank(80, [1, 2]).key, 'na');
  const items = [{ note: 83, hist: ES.historicRank(83, hist) }];
  eq(ES.weekVerdict(items, [50, 55, 60, 65, 70, 75]).key, 'strong');
  eq(ES.weekVerdict([{ note: 52 }], [50, 55, 60, 65, 70, 75]).key, 'weak');
  eq(ES.weekVerdict([], []).key, 'empty');
  eq(ES.weekVerdict([{ note: 70 }], [60]).key, 'na');
  const x = {
    isin: 'FR0000000001',
    name: 'Soc',
    score: 50,
    discountPct: 30,
    ceo: true,
    buyers: 1,
    hist: ES.historicRank(83, hist),
    peer: pv.FR0000000001,
    shorts: { totalPct: 0.7, holders: 1 },
  };
  const m = ES.buildSelectionEmail(
    [x],
    '2026-W41',
    c,
    null,
    '2026-10-08',
    null,
    null,
    ES.weekVerdict([{ note: 83, hist: x.hist }], [50, 55, 60, 65, 70, 75])
  );
  ok(/Semaine exceptionnelle/.test(m.text) && /Semaine exceptionnelle<\/b>/.test(m.html), 'verdict en tête');
  ok(
    /remarquable/.test(m.text) && /50 % sous ses pairs/.test(m.text) && /1 fonds parie à la baisse/.test(m.text),
    m.text.slice(0, 400)
  );
});

t("Fiabilité mesurée et avis résumé (3 raisons, 2 points d'attention)", () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  const outs = [];
  for (let k = 0; k < 20; k++) outs.push({ ret: (k - 6) / 100, excess: (k - 9) / 100 });
  const st = ES.outcomeStats(outs);
  eq(st.n, 20);
  eq(st.upPct, 65, '13 sur 20 au-dessus de 0');
  eq(Math.round(st.median * 10) / 10, 3.5);
  eq(st.beatPct, 50);
  eq(ES.outcomeStats([]), null);
  const rs = { all: st, top: ES.outcomeStats(outs.slice(0, 5)), strong: st, from: '2024-10-07' };
  const cp = ES.comparables(rs, 80, c);
  eq(cp.scope, 'toutes les sélections', "trop peu de cas très forts : repli sur l'ensemble");
  ok(/trop peu pour conclure \(65 % en hausse à 3 mois, gain médian \+3,5/.test(cp.text), cp.text);
  const big = { all: ES.outcomeStats(outs.concat(outs, outs)) };
  ok(/65 % en hausse 3 mois plus tard/.test(ES.comparables(big, 80, c).text));
  eq(ES.comparables(rs, 40, c), null, 'sous le seuil de sélection : rien');
  eq(ES.comparables(rs, 55, c).scope, 'notes de 50 à 74');
  ok(
    /Fiabilité mesurée : sur 20 dossiers/.test(ES.reliabilityText(rs)) &&
      /Pas encore d'avantage net/.test(ES.reliabilityText(rs))
  );
  eq(ES.reliabilityText(null), null);
  const a = {
    key: 'watch',
    why: [
      'note forte',
      'vigilance : cours encore en repli : entrer en plusieurs fois',
      'vigilance : résultats dans moins de 15 jours',
    ],
    signals: [
      { k: 'trend', icon: '📈', text: 'tendance', tone: 'good' },
      { k: 'ceo', icon: '👔', text: 'le DG achète', tone: 'good' },
      { k: 'cluster', icon: '👥', text: '3 dirigeants', tone: 'good' },
      { k: 'disc', icon: '🏷️', text: 'décote', tone: 'good' },
      { k: 'knife', icon: '🔻', text: 'cours en repli', tone: 'warn' },
      { k: 'short', icon: '⚠️', text: '6 % vendu', tone: 'bad' },
    ],
  };
  const s = ES.adviceSummary(a);
  eq(s.pros.length, 3);
  ok(/^👥/.test(s.pros[0]) && /^👔/.test(s.pros[1]), "cluster et DG d'abord");
  eq(s.cons.length, 2);
  ok(/^⚠️/.test(s.cons[0]) && /^🔻/.test(s.cons[1]), s.cons.join(' | '));
  eq(s.morePros, 1);
  const av = ES.adviceSummary({
    key: 'avoid',
    why: ['solidité financière fragile : la baisse du cours peut être justifiée'],
    signals: [{ k: 'fragile', icon: '🩺', text: 'fragile', tone: 'bad' }],
  });
  eq(av.cons.length, 1, 'pas de doublon raison / symbole');
  ok(/^🔴 Solidité/.test(av.cons[0]));
  const m = ES.buildSelectionEmail(
    [{ isin: 'FR0000000001', name: 'Soc', score: 50, advice: Object.assign({ icon: '🟡', label: 'À surveiller' }, a) }],
    '2026-W41',
    c,
    'https://x.org/es.html',
    '2026-10-08',
    null,
    null,
    null,
    rs
  );
  ok(/Pourquoi : 👥 3 dirigeants/.test(m.text) && /Attention : ⚠️ 6 % vendu/.test(m.text), m.text.slice(0, 300));
  ok(/🎯 Fiabilité mesurée/.test(m.html) && /#aide/.test(m.html));
});

t('DG et DAF reconnus par la liste des dirigeants publiée (déclarations « membre du directoire »)', () => {
  const off = [
    { name: 'Dr. Sebastian C. Schulte', title: 'CEO & Chairman of Management Board' },
    { name: 'Mr. Oliver Neu', title: 'CFO & Member of Management Board' },
    { name: 'Jean Dupont', title: 'Deputy CEO' },
    { name: 'Anne Martin', title: 'Directrice Générale' },
  ];
  eq(ES.officerMatch('Schulte, Dr. Sebastian C.', off), 'ceo');
  eq(ES.officerMatch('Neu, Oliver', off), 'cfo');
  eq(ES.officerMatch('Simone Schulte', off), null, 'même nom de famille, autre personne');
  eq(ES.officerMatch('Jean Dupont', off), null, 'adjoint exclu');
  eq(ES.officerMatch('MARTIN Anne', off), 'ceo');
  eq(ES.officerMatch('Schulte', off), null, 'un seul mot : trop ambigu');
  eq(ES.officerRole('Président du Conseil de Surveillance'), null);
  eq(ES.officerRole('Président-Directeur Général'), 'ceo');
  eq(ES.officerRole('Chief Financial Officer'), 'cfo');
  ok(ES.isEuropeanIsin('NL0000226223') && !ES.isEuropeanIsin('US21037T1097'));
  [
    'Executive VP, CEO of Orange France & Director of Orange Middle East and Africa',
    'Chief Executive Officer of Opaline',
    'Division CEO of Nutrition Plant Engineering & Member of Executive Board',
    'Censor & Special Advisor to the Chairman of the Management Board',
    'Executive Managing Director of  Client',
  ].forEach((x) => eq(ES.officerRole(x), null, x));
  [
    'CEO, President & Chairman of Management Board of Fresenius Management SE',
    'Chairman of the Board of Management & CEO - HORNBACH Management AG',
    'CEO & Chairman of Management Board',
    'MD, CEO & Executive Director',
  ].forEach((x) => eq(ES.officerRole(x), 'ceo', x));
});

t('Sélection : achat du DG ou du DAF exigé (réglage), vendeurs nets et comptes en forte dégradation écartés', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, { selection: { requireCeoCfo: true } });
  const base = {
    inst: { name: 'Soc', fund: null },
    quality: { total: 90, coverage: { ok: true } },
    universe: { status: 'retenu' },
  };
  const mk = (buys, extra) =>
    Object.assign({}, base, {
      score: Object.assign({ total: 40, buys, ambiguousCount: 0, buyEur: 300000, sellEur: 0 }, extra || {}),
    });
  const b = (ceo, d) => ({ txDate: d || '2026-10-01', pubDate: d || '2026-10-01', person: 'X', ceo });
  ok(
    ES.selectionBlockers(mk([b(false)]), c, '2026-10-08').some((x) => /DG ou du DAF/.test(x)),
    'administrateur seul : écarté'
  );
  eq(ES.selectionBlockers(mk([b(true)]), c, '2026-10-08').length, 0, 'DG récent : retenu');
  ok(
    ES.selectionBlockers(mk([b(false), b(true, '2026-08-01')]), c, '2026-10-08').some((x) => /DG ou du DAF/.test(x)),
    'achat du DG trop ancien'
  );
  eq(
    ES.selectionBlockers(mk([b(false)]), ES.mergeConfig(ES.DEFAULT_CONFIG, {}), '2026-10-08').length,
    0,
    'réglage désactivé par défaut'
  );
  ok(
    ES.selectionBlockers(mk([b(true)], { sellEur: 900000 }), c, '2026-10-08').some((x) => /vendent plus/.test(x)),
    'vendeurs nets'
  );
  const f = mk([b(true)]);
  f.inst = { name: 'Soc', fund: null, accounts: { fscore: { f9: 1 } } };
  ok(ES.selectionBlockers(f, c, '2026-10-08').some((x) => /F-score 1/.test(x)));
});

t("Lecture des comptes pour l'investisseur : synthèse chiffrée et conseil", () => {
  const y = (d, rev, op, ni, debt, cash, ebitda, fcf, shares) => ({
    date: d,
    revenue: rev * 1e6,
    operatingIncome: op * 1e6,
    netIncome: ni * 1e6,
    totalDebt: debt * 1e6,
    cash: cash * 1e6,
    ebitda: ebitda * 1e6,
    fcf: fcf * 1e6,
    shares,
    totalAssets: 1000e6,
    equity: 400e6,
    cfo: fcf * 1e6,
    currentAssets: 300e6,
    currentLiabilities: 200e6,
    grossProfit: rev * 5e5,
  });
  const good = ES.accountsAnalysis(
    {
      years: [
        y('2022-12-31', 100, 10, 6, 50, 80, 15, 5, 100),
        y('2023-12-31', 110, 12, 8, 50, 90, 17, 6, 100),
        y('2024-12-31', 125, 15, 10, 40, 100, 20, 8, 100),
      ],
    },
    {}
  );
  const p = ES.accountsPlain(good, null, { nextEarnings: '2026-11-05' });
  ok(
    /Chiffre d'affaires de 125 M€ en 2024, en croissance de 11,8 % par an depuis 2022 ; marge opérationnelle de 12,0 % \(\+2,0 pts/.test(
      p.text
    ),
    p.text
  );
  ok(
    /Free cash-flow positif sur les 3 exercices/.test(p.text) &&
      /Trésorerie nette/.test(p.text) &&
      /F-score de Piotroski/.test(p.text),
    p.text
  );
  const loss = ES.accountsPlain(
    ES.accountsAnalysis(
      {
        years: [y('2023-12-31', 100, -5, -6, 300, 10, 20, -5, 100), y('2024-12-31', 90, -9, -10, 320, 10, 20, -8, 130)],
      },
      {}
    )
  );
  ok(
    /marge opérationnelle de −10,0 %/.test(loss.text) &&
      /Nombre d'actions en hausse de 30 %/.test(loss.text) &&
      /Activité déficitaire/.test(loss.advice) &&
      /Dilution significative/.test(loss.advice) &&
      loss.tone === 'bad',
    loss.text + ' ' + loss.advice
  );
  const hold = ES.accountsPlain(
    ES.accountsAnalysis(
      { years: [y('2023-12-31', 100, -5, 20, 10, 500, 5, 1, 100), y('2024-12-31', 100, -5, 20, 10, 500, 5, 1, 100)] },
      {}
    )
  );
  ok(
    /grâce aux participations/.test(hold.text) &&
      /Profil de holding/.test(hold.advice) &&
      !/déficitaire/.test(hold.advice),
    'holding'
  );
  const debt = ES.accountsPlain(good, { totalDebt: 500e6, totalCash: 50e6, ebitda: 100e6 });
  ok(
    /Dette nette \/ EBITDA de 4,5×, dettes locatives incluses : levier élevé/.test(debt.text) &&
      /Levier élevé/.test(debt.advice),
    debt.text
  );
  const bank = ES.accountsPlain(
    ES.accountsAnalysis(
      { years: [y('2023-12-31', 100, 10, 40, 0, 0, 0, 0, 100), y('2024-12-31', 100, 10, 48, 0, 0, 0, 0, 100)] },
      { sector: 'Financial Services', industry: 'Banks - Diversified' }
    )
  );
  ok(
    /Établissement financier : rentabilité des fonds propres \(ROE\) de 12,0 %/.test(bank.text) &&
      /CET1/.test(bank.advice),
    bank.text
  );
  ok(
    /^En clair : l'entreprise vend nettement plus chaque année ; elle gagne davantage sur chaque euro vendu \(12,0 centimes par euro\)/.test(
      p.explain
    ) && /plus de liquidités que de dettes/.test(p.explain),
    p.explain
  );
  ok(
    /perd de l'argent sur son activité/.test(loss.explain) && /émis 30 % d'actions en plus/.test(loss.explain),
    loss.explain
  );
  ok(/grâce aux sociétés qu'elle détient/.test(hold.explain));
  ok(/4,5 ans de résultat pour rembourser sa dette, ce qui est lourd/.test(debt.explain), debt.explain);
  ok(
    /pour 100 € apportés par ses actionnaires, l'établissement a gagné 12,0 €/.test(bank.explain) &&
      /plus que le rendement/.test(bank.explain),
    bank.explain
  );
  eq(ES.accountsPlain(null), null);
  // Société en développement (chiffre d'affaires marginal) et phase d'investissement (trésorerie d'exploitation positive, free cash-flow négatif)
  const bio = ES.accountsPlain(
    ES.accountsAnalysis(
      {
        years: [
          y('2023-12-31', 2, -40, -42, 0, 200, -38, -35, 100),
          y('2024-12-31', 3, -50, -49, 0, 150, -48, -40, 120),
        ],
      },
      {}
    )
  );
  ok(
    /encore marginal, marges non significatives/.test(bio.text) &&
      !/−1/.test(bio.text.split('Free')[1] || '') &&
      /phase de développement/.test(bio.advice) &&
      bio.tone === 'bad',
    bio.text
  );
  const inv = Object.assign({}, y('2024-12-31', 500, 100, 60, 2000, 100, 300, -50, 100));
  inv.cfo = 200e6;
  const util = ES.accountsPlain(
    ES.accountsAnalysis(
      { years: [Object.assign(y('2023-12-31', 480, 95, 55, 1900, 100, 290, -40, 100), { cfo: 190e6 }), inv] },
      {}
    )
  );
  ok(
    /Phase d'investissement/.test(util.advice) &&
      !/Consommation de trésorerie/.test(util.advice) &&
      util.tone !== 'bad',
    util.advice
  );
  // Évolution du F-score : un score par exercice (chacun comparé au précédent)
  const z = (d, ni, cfo, ltd, sh, gp, rev) => ({
    date: d,
    revenue: rev,
    grossProfit: gp,
    operatingIncome: ni,
    netIncome: ni,
    totalAssets: 1000,
    currentAssets: 300,
    currentLiabilities: 200,
    longTermDebt: ltd,
    totalDebt: ltd,
    cash: 50,
    equity: 400,
    shares: sh,
    cfo,
    capex: -10,
    ebitda: ni + 20,
  });
  const ev = ES.accountsAnalysis(
    {
      years: [
        z('2021-12-31', 50, 60, 300, 100, 400, 1000),
        z('2022-12-31', 40, 30, 320, 110, 380, 950),
        z('2023-12-31', 45, 60, 300, 110, 390, 980),
        z('2024-12-31', 70, 90, 250, 110, 420, 1100),
      ],
    },
    {}
  );
  eq(ev.fscoreHistory.map((h) => h.year).join(','), '2022,2023,2024', 'un F-score par exercice comparé au précédent');
  ok(ev.fscoreHistory[0].f9 < ev.fscoreHistory[2].f9, JSON.stringify(ev.fscoreHistory));
  eq(ev.fscoreTrend.key, 'up');
  eq(ev.fscore.f9, ev.fscoreHistory[2].f9, 'dernier F-score = F-score affiché');
  ok(/évolution \d → \d → \d depuis 2022, en amélioration/.test(ES.accountsPlain(ev).text), ES.accountsPlain(ev).text);
});

t('Taille de position : risque de 1 % du capital, seuil adapté à la volatilité, réductions cumulées', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  const sc = { buys: [{}], fallingKnife: true, marketDown: false };
  const p = ES.positionSize({ stats: { volAnnPct: 30 }, fund: {} }, sc, { key: 'priority', signals: [] }, c);
  eq(p.stopPct, 15);
  eq(p.pct, 6.5, '1 % / 15 % ≈ 6,7 % arrondi au demi-point');
  ok(p.staged, 'entrée en plusieurs fois si repli');
  const q = ES.positionSize(
    { stats: { volAnnPct: 60 }, fund: { totalDebt: 500, totalCash: 50, ebitda: 100, marketCap: 3e8 } },
    sc,
    { key: 'watch', signals: [{ k: 'duel' }] },
    c
  );
  eq(q.stopPct, 30);
  ok(q.pct >= 0.5 && q.pct < 1, String(q.pct));
  eq(q.reasons.length, 4);
  eq(ES.positionSize({ stats: {} }, sc, { key: 'avoid', signals: [] }, c).pct, 0);
  eq(ES.positionSize({ stats: { volAnnPct: 8 } }, sc, { key: 'priority', signals: [] }, c).pct, 8, 'plafond');
  const fl = ES.positionSize(
    { stats: { volAnnPct: 22 }, fund: { floatShares: 1e7, sharesOut: 1e8 } },
    sc,
    { key: 'priority', signals: [] },
    c
  );
  eq(fl.pct, 4.5, 'flottant de 10 % : taille divisée par deux (1 % / 11 % × 0,5)');
  ok(/flottant très faible/.test(fl.reasons.join(' ')));
});

t('Actionnariat et révisions des analystes : signaux croisés et critères en observation', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  const o = ES.ownership({ insidersPct: 0.62, floatShares: 3e7, sharesOut: 1e8 });
  eq(Math.round(o.insidersPct), 62);
  eq(Math.round(o.floatPct), 30);
  eq(o.controlled, true);
  eq(o.lowFloat, true);
  eq(ES.ownership({ insidersPct: 'x' }).controlled, undefined, 'donnée invalide ignorée');
  eq(ES.ownership(null).lowFloat, undefined);
  const sc = { buys: [{ ceo: true }], buyEur: 2e5, sellEur: 0, cluster: null };
  const sig = ES.crossSignals({ fund: { insidersPct: 0.62 }, revision30d: 2.4 }, sc, c);
  ok(
    sig.some((g) => g.k === 'control' && g.tone === 'warn'),
    'contrôle majoritaire signalé'
  );
  ok(sig.some((g) => g.k === 'revUp' && /2,4 %/.test(g.text)));
  ok(ES.crossSignals({ revision30d: -3 }, sc, c).some((g) => g.k === 'revDown' && g.tone === 'warn'));
  ok(ES.OBSERVE_FEATURES.some((f) => f[0] === 'revisionUp') && ES.OBSERVE_FEATURES.some((f) => f[0] === 'controlled'));
});

t("Contrôles anti-piège : Altman Z'' et Beneish M", () => {
  const az = ES.altmanZ({
    date: '2025-12-31',
    totalAssets: 1000,
    currentAssets: 400,
    currentLiabilities: 250,
    retainedEarnings: 300,
    ebit: 120,
    equity: 450,
    totalLiabilities: 550,
  });
  eq(az.z, 3.63);
  eq(az.zone, 'safe');
  eq(
    ES.altmanZ({
      date: '2025-12-31',
      totalAssets: 1000,
      currentAssets: 100,
      currentLiabilities: 300,
      retainedEarnings: -400,
      ebit: -50,
      equity: 50,
      totalLiabilities: 950,
    }).zone,
    'distress'
  );
  ok(ES.altmanZ({ date: '2025-12-31', totalAssets: 1000 }).na, 'postes manquants');
  const c = {
    date: '2025-12-31',
    revenue: 1100,
    receivables: 250,
    grossProfit: 400,
    totalAssets: 1200,
    currentAssets: 500,
    ppe: 300,
    depreciation: -50,
    netIncome: 120,
    cfo: 60,
    sga: 200,
    totalLiabilities: 700,
  };
  const p = {
    date: '2024-12-31',
    revenue: 1000,
    receivables: 150,
    grossProfit: 420,
    totalAssets: 1000,
    currentAssets: 450,
    ppe: 300,
    depreciation: -50,
    netIncome: 90,
    cfo: 100,
    sga: 180,
    totalLiabilities: 600,
  };
  const bm = ES.beneishM(c, p);
  eq(bm.m, -1.46);
  eq(bm.flag, true);
  ok(/créances/.test(bm.flags.join()));
  const clean = ES.beneishM(Object.assign({}, c, { receivables: 165, cfo: 150, currentAssets: 600 }), p);
  eq(clean.flag, false, clean.m);
  ok(ES.beneishM({ date: '2025-12-31' }, p).na);
  const y = (d, ex) =>
    Object.assign(
      {
        date: d,
        revenue: 1000e6,
        grossProfit: 400e6,
        operatingIncome: 100e6,
        netIncome: -40e6,
        totalAssets: 2000e6,
        currentAssets: 300e6,
        currentLiabilities: 400e6,
        totalDebt: 900e6,
        longTermDebt: 800e6,
        cash: 50e6,
        equity: 100e6,
        shares: 100,
        cfo: 120e6,
        capex: -60e6,
        ebitda: 200e6,
        ebit: 100e6,
        retainedEarnings: -500e6,
        totalLiabilities: 1900e6,
        receivables: 100e6,
        ppe: 900e6,
        depreciation: 80e6,
        sga: 150e6,
      },
      ex || {}
    );
  const a = ES.accountsAnalysis({ years: [y('2023-12-31'), y('2024-12-31')] }, {});
  eq(a.altman.zone, 'distress');
  ok(/perte/.test(a.altman.confirm.join()), 'détresse confirmée par la perte');
  const pl = ES.accountsPlain(a);
  const g = ES.accountsAnalysis(
    { years: [y('2023-12-31', { netIncome: 60e6 }), y('2024-12-31', { netIncome: 60e6 })] },
    {}
  );
  eq(g.altman.zone, 'grey', 'score faible sans signe concret : zone grise');
  ok(
    ES.accountsAnalysis({ years: [y('2023-12-31'), y('2024-12-31')] }, { sector: 'Real Estate' }).altman.na,
    'foncières exclues'
  );
  ok(
    /zone de détresse/.test(pl.text) && /Risque de défaillance/.test(pl.advice) && pl.tone === 'bad',
    pl.text + ' | ' + pl.advice
  );
  ok(
    ES.crossSignals({ accounts: a }, { buys: [{}], buyEur: 0, sellEur: 0 }, ES.mergeConfig(ES.DEFAULT_CONFIG, {})).some(
      (g) => g.k === 'altman' && g.tone === 'bad'
    )
  );
});

t("Marge d'erreur (Wilson) et gel des règles", () => {
  eq(ES.wilson(56, 43).join('-'), '41-70');
  eq(ES.wilson(50, 10).join('-'), '24-76');
  eq(ES.wilson(0, 5)[0], 0);
  eq(ES.wilson(50, 0), null);
  eq(ES.mergeConfig(ES.DEFAULT_CONFIG, {}).rules.reviewMinCases, 50);
});

t('Portefeuille simulé : entrées le lendemain du lundi, taille par le risque, sorties par les règles', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  const days = [];
  let d = '2025-01-01';
  for (let k = 0; k < 400; k++) {
    d = ES.addDays(d, 1);
    days.push(d);
  }
  const mk = (f) =>
    days.map((x, k) => {
      const v = f(k);
      return [x, v, v, v, v, 1000];
    });
  const bench = mk((k) => 100 + k * 0.01);
  const up = mk((k) => 100 * (1 + 0.002 * Math.max(0, k - 100)) * (1 + 0.01 * Math.sin(k)));
  const down = mk((k) => (k < 100 ? 100 * (1 + 0.01 * Math.sin(k)) : 100 - (k - 100) * 0.5));
  const r = ES.paperPortfolio({
    weeks: [{ date: days[99], picks: ['UP', 'DN'] }],
    series: { UP: up, DN: down },
    bench,
    sells: {},
    cfg: c,
    today: days[399],
  });
  ok(r && r.trades >= 1, JSON.stringify(r && r.list));
  const dn = r.list.find((x) => x.isin === 'DN');
  ok(dn && /seuil de protection/.test(dn.why) && dn.ret < 0, JSON.stringify(dn));
  const u = r.list.find((x) => x.isin === 'UP');
  ok(u && /6 mois/.test(u.why) && u.ret > 0, JSON.stringify(u));
  ok(r.maxDD < 0 && r.maxDD > -5, 'perte limitée à environ 1 % par ligne : ' + r.maxDD);
  ok(r.curve.length > 10 && r.curve[0][2] != null);
  const s = ES.paperPortfolio({
    weeks: [{ date: days[99], picks: ['UP'] }],
    series: { UP: up },
    bench,
    sells: { UP: [days[150]] },
    cfg: c,
    today: days[399],
  });
  ok(/vente du DG/.test(s.list[0].why), 'sortie à la vente du dirigeant');
  eq(ES.paperPortfolio({ weeks: [], series: {}, bench, sells: {}, cfg: c }), null);
  const k = ES.paperPortfolio({
    weeks: [{ date: days[99], picks: [] }],
    series: {},
    bench,
    sells: {},
    cfg: c,
    today: days[399],
    core: true,
    coreFeePct: 0,
  });
  near(k.ret, k.bench, 0.05, "sans signal, le cœur indiciel suit l'indice");
  const k2 = ES.paperPortfolio({
    weeks: [{ date: days[99], picks: ['UP'] }],
    series: { UP: up },
    bench,
    sells: {},
    cfg: c,
    today: days[399],
    core: true,
  });
  ok(
    k2.exposure > 0 && k2.ret > r.ret,
    "liquidités placées dans l'indice : performance supérieure au portefeuille avec liquidités dormantes"
  );
});

t('Entités HTML décodées, DG régional non compté comme DG du groupe', () => {
  eq(ES.unescapeHtml('People, Innovation &amp;amp; Transformation'), 'People, Innovation & Transformation');
  eq(ES.unescapeHtml(null), null);
  eq(ES.classifyRole('Country Manager France & CEO Global Business Activities (GBA)').ceo, false);
  eq(ES.classifyRole('Chief Executive Officer').ceo, true);
});

t("Coût d'attendre le lundi : entrée le lendemain de la publication contre le lendemain du lundi", () => {
  const days = [];
  let d = '2026-01-04';
  for (let k = 0; k < 30; k++) {
    d = ES.addDays(d, 1);
    days.push(d);
  } // du lundi 5 janvier 2026
  const rows = days.map((x, k) => [x, 100 + k, 100 + k, 100 + k, 100 + k, 1]),
    flat = days.map((x) => [x, 100, 100, 100, 100, 1]);
  const w = ES.waitCost(
    [
      { isin: 'A', date: '2026-01-06' },
      { isin: 'A', date: '2026-01-12' },
    ],
    { A: rows },
    flat
  );
  eq(w.n, 2);
  ok(w.mean > 0, 'cours en hausse : attendre a coûté');
  eq(w.median >= 0, true);
  const monday = ES.waitCost([{ isin: 'A', date: '2026-01-12' }], { A: rows }, flat);
  near(monday.mean, 0, 1e-9, 'publié un lundi : même entrée');
  eq(ES.waitCost([], {}, flat), null);
});

t("Revue de la méthode : critères fixés à l'avance, suivi réel du 🎯 et règles en réel", () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, { rules: { review: { date: '2027-01-31', minCases: 50 } } });
  const g = (n, avg, bench) => ({ n, avg, bench, beat: 55, win: 60 });
  const sig = (ok) => [
    { k: 'hot', icon: '🔊', label: 'volumes en hausse', ok: true },
    { k: 'bp', icon: '📣', label: 'bond sur gros volume', ok },
    { k: 'wait', icon: '⏸️', label: 'attente sous la moyenne 10 semaines', ok: null },
  ];
  const good = ES.reviewStatus(
    { rank: { pickTrack: { m3: g(80, 6, 3), m6: g(60, 12, 7) }, signalTrack: sig(true), valueTrack: {} } },
    c
  );
  eq(good.decision.key, 'keep');
  eq(good.items.length, 4);
  ok(good.items[1].now.indexOf('+12 %') === 0 && /à 6 mois, 60 lignes/.test(good.items[1].now), good.items[1].now);
  eq(good.items[3].ok, false, '💎 sans recul : information seulement');
  // signe contraire sur 30 lignes : pas une preuve (une fois sur deux par hasard, research/proba.py), la règle reste
  const coin = ES.reviewStatus({ rank: { pickTrack: { m6: g(60, 12, 7) }, signalTrack: sig(false) } }, c);
  ok(coin.decision.key === 'keep' && !/démentie/.test(coin.decision.text) && coin.items[2].ok, coin.decision.text);
  // nettement démentie (écart sous sa fourchette attendue) : la réexaminer sur les 3 périodes, sans la retirer d'office
  const one = ES.reviewStatus(
    {
      rank: {
        pickTrack: { m6: g(60, 12, 7) },
        signalTrack: sig(false),
        edgeTrack: { signals: [{ k: 'bp', icon: '📣', label: 'bond sur gros volume', alert: true }] },
      },
    },
    c
  );
  ok(
    one.decision.key === 'keep' && /Réexaminer sur les 3 périodes la règle démentie : 📣/.test(one.decision.text),
    one.decision.text
  );
  eq(one.items[2].ok, false);
  // plan figé (14/12/2026) : la revue constate, la règle démentie est notée pour le bilan, aucune règle ne change avant la fin
  const cf = ES.mergeConfig(c, { rules: { frozenUntil: '2028-12-31' } });
  const fk = ES.reviewStatus(
    {
      rank: {
        pickTrack: { m6: g(60, 12, 7) },
        edgeTrack: { signals: [{ k: 'bp', icon: '📣', label: 'bond sur gros volume', alert: true }] },
      },
    },
    cf
  );
  ok(
    fk.decision.key === 'keep' &&
      /^Plan figé jusqu'au 31\/12\/2028 : règles inchangées/.test(fk.decision.text) &&
      /notée pour le bilan sans changement d’ici là : 📣/.test(fk.decision.text) &&
      !/Réexaminer/.test(fk.decision.text),
    fk.decision.text
  );
  const fe = ES.reviewStatus({ rank: { pickTrack: { m6: g(60, 4, 7) } } }, cf);
  ok(
    fe.decision.key === 'extend' && /règles inchangées jusqu'au 31\/12\/2028/.test(fe.decision.text),
    fe.decision.text
  );
  // 🎯 sous l'indice ou trop peu de recul : prolonger, jamais de changement sur le hasard
  eq(ES.reviewStatus({ rank: { pickTrack: { m6: g(60, 4, 7) } } }, c).decision.key, 'extend');
  const early = ES.reviewStatus({ rank: { pickTrack: { open: g(20, -1.5, -1.1), m3: g(25, 2, 1) } } }, c);
  ok(early.decision.key === 'extend' && early.horizon === 'à 3 mois', JSON.stringify(early.decision));
  ok(/0 mesurées \(à 3 mois : 25\)/.test(early.items[0].now), early.items[0].now);
  // instantané vide ou ancien format : pas d'exception
  eq(ES.reviewStatus({}, c).decision.key, 'extend');
  eq(ES.reviewStatus(null, {}).items[1].now, 'pas encore de recul');
});

t(
  '📒 modèle de probabilité : écart type selon les semaines mûres, fourchette, alerte (research/proba.py, 17/11/2026)',
  () => {
    const M = ES.EDGE_MODEL;
    near(ES.sdAt(1, M.W, M.m6.sd), 0.1472, 1e-9, 'premier point');
    near(ES.sdAt(26, M.W, M.m6.sd), 0.0986, 1e-9, 'point mesuré');
    const s5 = ES.sdAt(5, M.W, M.m6.sd);
    ok(s5 < 0.1338 && s5 > 0.1292, 'entre 4 et 6 semaines : ' + s5);
    near(ES.sdAt(416, M.W, M.m6.sd), 0.0457 / 2, 1e-9, 'au-delà : comme 1/√W');
    near(ES.sdAt(1, M.W, M.signals.bd.sd), 0.2183, 1e-9, 'points manquants ignorés');
    eq(ES.sdAt(0, M.W, M.m6.sd), null);
    // 3 semaines mûres (30 lignes) : −10 points à 6 mois, c'est encore du hasard ; l'alerte demande −41 points
    const b = ES.edgeBand(-0.1, 3, M.m6);
    ok(!b.alert && b.lo < -0.22 && b.hi > 0.3 && Math.abs(b.cut + 0.4094) < 1e-3, JSON.stringify(b));
    ok(ES.edgeBand(-0.42, 3, M.m6).alert, 'très loin sous la fourchette');
    // 2 ans de recul : −14 points à 6 mois sort de la fourchette d'une méthode qui marche (attendu +4, écart type 4,6)
    ok(ES.edgeBand(-0.14, 104, M.m6).alert && !ES.edgeBand(-0.1, 104, M.m6).alert, 'seuil à 104 semaines');
    // signal à faire baisser (⏸️) : alerte quand l'écart est trop haut, pas trop bas
    ok(ES.edgeBand(0.5, 104, M.signals.wait, M, -1).alert && !ES.edgeBand(-0.5, 104, M.signals.wait, M, -1).alert);
    const p0 = (x) => ES.edgeBand(x, 104, M.m6).p0;
    ok(p0(0.04) < 50 && p0(0) > 50 && p0(-0.1) > 90, 'probabilité que l’avantage ait disparu');
    eq(ES.edgeBand(NaN, 3, M.m6), null);
  }
);

t('📒 face à la société moyenne : indice équipondéré, semaines mûres, lignes manquantes et signaux', () => {
  eq(
    ES.ewIndex(
      [
        [10, 11, 12],
        [20, 20, 21],
      ],
      1
    ).map((v) => Math.round(v * 1e4) / 1e4),
    [1, 1.05, 1.124]
  );
  eq(ES.ewIndex([[10, 0, 12]], 1), [1, 1, 1], 'cours manquant : semaine à 0 %');
  eq(ES.ewIndex([[10, 100]], 1), [1, 2.5], 'semaine écrêtée à +150 %');
  eq(ES.ewIndex([[10, 11]], 30), [1, 1], 'trop peu de sociétés : 0 %');
  const dates = Array.from({ length: 40 }, (_, k) => ES.addDays('2026-01-02', 7 * k));
  const up = dates.map((_, k) => 100 * Math.pow(1.01, k)),
    flat = dates.map(() => 50);
  const idx = ES.ewIndex(Array(40).fill(flat));
  const log = {};
  for (let k = 0; k < 20; k++)
    log['W' + String(k).padStart(2, '0')] = {
      date: ES.addDays(dates[k], 2),
      p6Done: k < 3 ? '2026-08-01' : undefined,
      items: [{ key: 'A' }, { key: 'B' }, { key: 'X' }],
    };
  const sig = [
    { k: 'hot', icon: '🔊', label: 'volumes', yes: { m6: { n: 30, avg: 10 } }, no: { m6: { n: 40, avg: 2 } } },
    { k: 'bp', icon: '📣', label: 'bond', yes: { m6: { n: 12, avg: 1 } }, no: { m6: { n: 58, avg: 2 } } },
  ];
  const E = ES.edgeTrack(log, { dates, last: 38, idx, series: (k) => (k === 'X' ? null : up) }, sig);
  // relevés des semaines 0 à 19 : à 6 mois, mûres si k + 26 ≤ 38 (13 semaines), à 3 mois toutes (20) ; X sans cours, ignorée
  eq([E.m6.weeks, E.m6.n, E.m3.weeks, E.m3.n], [13, 26, 20, 40]);
  near(E.m6.x, Math.round((Math.pow(1.01, 26) - 1) * 1e4) / 1e4, 1e-9, 'société moyenne plate');
  ok(!E.m6.alert && E.m6.z > 0, 'au-dessus de l’attendu');
  eq(E.signals.length, 1, '📣 : moins de 30 lignes avec, pas de verdict');
  eq([E.signals[0].k, E.signals[0].weeks, E.signals[0].x], ['hot', 3, 0.08]);
  // semaine en cours (dernière semaine incomplète) : jamais comptée
  eq(ES.edgeTrack(log, { dates, last: 25, idx, series: () => up }, []).m6, null);
  eq(ES.edgeTrack(log, null, []), null);
  eq(ES.edgeTrack({}, { dates, last: 38, idx, series: () => up }, []).m6, null);
});

t('📐 indicateurs techniques des filtres : moyennes 50 / 200, croisements, RSI, MACD, Bollinger, 1 et 3 mois', () => {
  eq(ES.techInd([1, 2, 3]), null);
  const up = Array.from({ length: 257 }, (_, k) => 100 * Math.pow(1.002, k));
  const a = ES.techInd(up);
  eq([a.g, a.a2, a.u2, a.rsi, a.mc, a.bb], [1, 1, 1, 100, 'hh', 0]);
  near(a.p1, Math.round((Math.pow(1.002, 21) - 1) * 1000) / 10, 1e-9, 'variation sur 21 séances');
  near(a.p3, Math.round((Math.pow(1.002, 63) - 1) * 1000) / 10, 1e-9, 'variation sur 63 séances');
  ok(a.xg == null && a.xd == null, 'pas de croisement récent');
  const b = ES.techInd(up.slice().reverse());
  eq([b.g, b.a2, b.u2, b.rsi], [0, 0, 0, 0]);
  // baisse puis forte reprise : golden cross dans les 40 dernières séances ; hausse puis rechute : death cross
  const gx = Array.from({ length: 257 }, (_, k) =>
    k < 200 ? 100 * Math.pow(0.998, k) : 100 * Math.pow(0.998, 200) * Math.pow(1.02, k - 200)
  );
  const c = ES.techInd(gx);
  ok(c.g === 1 && c.xg >= 0 && c.xg < 40 && c.xd == null, 'golden cross : ' + JSON.stringify(c));
  const dx = Array.from({ length: 257 }, (_, k) =>
    k < 200 ? 100 * Math.pow(1.002, k) : 100 * Math.pow(1.002, 200) * Math.pow(0.98, k - 200)
  );
  const d = ES.techInd(dx);
  ok(d.g === 0 && d.xd >= 0 && d.xd < 40 && d.xg == null, 'death cross : ' + JSON.stringify(d));
  // aller-retour régulier : RSI autour de 50, moyennes 200 absentes (moins de 200 séances)
  const e = ES.techInd(Array.from({ length: 120 }, (_, k) => 100 + (k % 2 ? 1 : -1)));
  ok(e.rsi >= 45 && e.rsi <= 55 && e.g === undefined && e.a2 === undefined, JSON.stringify(e));
  // dernière séance très au-dessus de la bande haute de Bollinger ; très au-dessous de la basse
  eq(ES.techInd(Array(100).fill(100).concat([130])).bb, 1);
  eq(ES.techInd(Array(100).fill(100).concat([70])).bb, -1);
  // cours manquants (0) ignorés
  eq(ES.techInd(up.map((v, k) => (k % 50 === 7 ? 0 : v))).g, 1);
});

t('Devises : conversion des montants hors zone euro', () => {
  ES.setFx({ SEK: 11, NOK: 'x', DKK: 7.46 });
  near(ES.toEur(1.1e6, 'SEK'), 1e5, 1e-6);
  eq(ES.toEur(100, 'NOK'), null, 'taux invalide ignoré');
  eq(ES.toEur(100, 'EUR'), 100);
  eq(ES.toEur(100, 'JPY'), null);
  ES.setFx({});
  eq(ES.toEur(100, 'SEK'), null, 'sans taux : non converti');
});

t('Leader / challenger, étoiles, données mal formées tolérées', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  const mk = (rev, cur, ind) => ({ fund: { revenue: rev, currency: cur, industry: ind || 'Auto Parts' } });
  const inst = {
    A: mk(9e9, 'EUR'),
    B: mk(5e9, 'EUR'),
    B2: mk(5e9, 'EUR'),
    C: mk(3e9, 'GBP'),
    D: mk(1e9, 'EUR'),
    E: mk(2e7, 'EUR'),
    F: mk(4e9, null),
    G: mk('x', 'EUR'),
  };
  const mp = ES.marketPosition(inst);
  eq(mp.A.key, 'leader');
  eq(mp.A.of, 5, "classe d'actions en double, devise inconnue et valeur invalide écartées");
  eq(mp.B.key, 'challenger');
  ok(!mp.B2 && !mp.F && !mp.G);
  eq(mp.E.key, 'niche');
  eq(
    Object.keys(ES.marketPosition({ A: mk(1, 'EUR'), B: mk(2, 'EUR') })).length,
    0,
    'moins de 5 sociétés : pas de classement'
  );
  eq(ES.stars(50, c, 'rare').n, 5);
  eq(ES.stars(50, c, 'good').n, 4);
  eq(ES.stars(30, c).n, 3);
  eq(ES.stars(15, c).n, 2);
  eq(ES.stars(2, c).n, 1);
  eq(ES.shortInfo({ holder: 'x', pct: 1 }, '2026-10-08'), null, 'liste attendue');
  eq(
    ES.shortInfo([{ holder: 'x', pct: '1.5', from: '2026-01-01' }], '2026-10-08').totalPct,
    1.5,
    'pourcentage en texte converti'
  );
  eq(ES.shortInfo([{ holder: 'x', pct: 40, from: '2026-01-01' }], '2026-10-08'), null, 'valeur aberrante ignorée');
  const pv = ES.peerValuation({ A: { fund: { evToEbitda: '12', industry: 'X', sector: 'Y' } } });
  eq(Object.keys(pv).length, 0);
});

t('Avis croisé : éviter, priorité, duel avec les vendeurs à découvert, raisons hors sélection', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  const buy = { txDate: '2026-10-01', pubDate: '2026-10-01', ceo: true, person: 'X' };
  const sc = (total, extra) =>
    Object.assign(
      {
        total,
        buys: [buy],
        buyEur: 4.9e6,
        sellEur: 0,
        discount: { pct: 54 },
        cluster: null,
        trendUp: false,
        fallingKnife: false,
      },
      extra || {}
    );
  const fragile = {
    fund: {
      totalDebt: 5e9,
      totalCash: 1e8,
      ebitda: -2e8,
      freeCashflow: -6e8,
      operatingCashflow: -3e8,
      profitMargins: -0.3,
      sector: 'Communication Services',
    },
    shorts: { totalPct: 11.59, holders: 11 },
  };
  const a = ES.advice(fragile, sc(47), c, { today: '2026-10-08' });
  eq(a.key, 'avoid');
  ok(/fragile/.test(a.why.join(' ')));
  ok(
    a.signals.some((g) => g.k === 'duel') && a.signals.some((g) => g.k === 'short' && g.tone === 'bad'),
    'VAD rouge et duel'
  );
  const solid = { fund: { totalDebt: 1e8, totalCash: 5e8, ebitda: 3e8, freeCashflow: 1e8, sector: 'Industrials' } };
  eq(ES.advice(solid, sc(50), c, { histKey: 'rare', today: '2026-10-08' }).key, 'priority');
  eq(
    ES.advice(solid, sc(50, { fallingKnife: true, marketDown: true }), c, { histKey: 'good', today: '2026-10-08' }).key,
    'watch',
    'deux motifs de prudence'
  );
  eq(ES.advice(solid, sc(35), c, { today: '2026-10-08' }).key, 'watch');
  eq(ES.advice(solid, sc(15), c, { today: '2026-10-08' }).key, 'wait');
  eq(
    ES.advice({ fund: solid.fund, peaStatus: 'non_eligible' }, sc(50), c, { today: '2026-10-08' }).key,
    'avoid',
    'hors PEA'
  );
  const bl = ES.selectionBlockers(
    { inst: fragile, score: sc(47), quality: { total: 90, coverage: { ok: true } }, universe: { status: 'retenu' } },
    c,
    '2026-10-08'
  );
  eq(bl.length, 1);
  ok(/fragile/.test(bl[0]));
  eq(
    ES.selectionBlockers(
      { inst: solid, score: sc(47), quality: { total: 90, coverage: { ok: true } }, universe: { status: 'retenu' } },
      c,
      '2026-10-08'
    ).length,
    0
  );
});

t('Analyse des comptes : F-score de Piotroski, comptes publiés à la date, cas non applicables', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  const y = (d, k) => ({
    date: d,
    revenue: 80 * k,
    grossProfit: 30 * k * k,
    operatingIncome: 6 * k * k,
    netIncome: 4 * k * k,
    ebitda: 11 * k,
    totalAssets: 190,
    currentAssets: 70 * k,
    currentLiabilities: 50,
    totalDebt: 70 / k,
    longTermDebt: 50 / k,
    cash: 15,
    equity: 80,
    shares: 10,
    cfo: 9 * k * k,
    capex: -4,
  });
  const good = { currency: 'EUR', years: [y('2023-12-31', 1), y('2024-12-31', 1.1), y('2025-12-31', 1.2)] };
  const a = ES.accountsAnalysis(good, { asOf: '2026-10-08', sector: 'Industrials' });
  eq(a.n, 3);
  eq(a.fscore.f9, 9, "tout s'améliore");
  eq(a.verdict.key, 'good');
  ok(/F-score 9\/9/.test(a.verdict.text));
  eq(ES.accountsAnalysis(good, { asOf: '2025-03-01' }).n, 1, 'comptes 2024 pas encore publiés au 01/03/2025');
  const bad = {
    years: [y('2024-12-31', 1.2), y('2025-12-31', 0.8)].map((x, k) =>
      k ? Object.assign(x, { netIncome: -5, cfo: -2, shares: 13 }) : x
    ),
  };
  const b = ES.accountsAnalysis(bad, { asOf: '2026-10-08', sector: 'Technology' });
  ok(b.fscore.f9 <= 3, 'dégradation : ' + b.fscore.f9);
  eq(b.verdict.key, 'bad');
  ok(b.verdict.bad.some((t) => /dilution/.test(t)));
  ok(
    ES.accountsAnalysis(good, { sector: 'Financial Services', industry: 'Banks - Regional' }).fscore.na,
    'banque : non applicable'
  );
  ok(
    ES.accountsAnalysis(
      {
        years: [
          { date: '2025-12-31', revenue: 1 },
          { date: '2024-12-31', revenue: 1 },
        ],
      },
      {}
    ).fscore.na,
    'trop incomplet'
  );
  eq(ES.accountsAnalysis({ years: 'x' }, {}), null);
  eq(ES.accountsAnalysis(null, {}), null);
  const sc = {
    total: 50,
    buys: [{ txDate: '2026-10-01', pubDate: '2026-10-01', ceo: true }],
    buyEur: 3e6,
    sellEur: 0,
    discount: { pct: 30 },
    cluster: null,
  };
  const solid = { totalDebt: 1e8, totalCash: 5e8, ebitda: 3e8, freeCashflow: 1e8, sector: 'Industrials' };
  const adv = ES.advice({ fund: solid, accounts: b }, sc, c, { histKey: 'rare', today: '2026-10-08' });
  ok(
    adv.signals.some((g) => g.k === 'fscore' && g.tone === 'bad'),
    'symbole 📊 rouge'
  );
  ok(/comptes en dégradation/.test(adv.why.join(' ')) || adv.key === 'avoid', adv.key + ' ' + adv.why.join(' ; '));
  ok(
    ES.advice({ fund: solid, accounts: a }, sc, c, { histKey: 'rare', today: '2026-10-08' }).why.some((w) =>
      /comptes solides/.test(w)
    )
  );
});

t('Psychologie : achat habituel ou inhabituel, palmarès, achat record, humeur du marché', () => {
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  const h = [
    { date: '2025-03-10', eur: 2e5, ret: 0.1, excess: 0.05 },
    { date: '2025-06-01', eur: 1e5, ret: -0.05, excess: -0.02 },
    { date: '2025-10-02', eur: 1.5e5, ret: 0.2, excess: 0.12 },
  ];
  const p1 = ES.buyerProfile(h, { date: '2026-10-05', eur: 9e5 }, '2025-01-17');
  eq(p1.routine, 'habituel', 'déjà en octobre 2025');
  eq(p1.track.n, 3);
  eq(p1.track.beat, 2);
  ok(p1.record, '9e5 ≥ 2 × 2e5');
  eq(ES.buyerProfile(h, { date: '2026-08-05', eur: 1e5 }, '2025-01-17').routine, 'inhabituel');
  eq(ES.buyerProfile([], { date: '2025-06-05', eur: 1e5 }, '2025-01-17').routine, 'inconnu', 'archive trop courte');
  const serial = [];
  for (let k = 1; k <= 8; k++) serial.push({ date: ES.addDays('2026-09-30', -35 * k), eur: 1e5, ret: 0, excess: 0 });
  eq(ES.buyerProfile(serial, { date: '2026-10-05', eur: 1e5 }, '2025-01-17').routine, 'habituel', 'acheteur en série');
  eq(
    ES.buyerProfile(h, { date: '2025-05-20', eur: 1e5 }, '2025-01-17').track,
    null,
    'achats passés pas encore jugeables (moins de 90 jours)'
  );
  const rows = [];
  let px = 100;
  for (let k = 0; k < 400; k++) {
    px *= k > 380 ? 0.985 : 1 + (k % 2 ? 0.002 : -0.0015);
    rows.push([ES.addDays('2025-01-01', k), px, px, px, px, 1]);
  }
  const m = ES.marketMood(rows, rows[rows.length - 1][0]);
  ok(m && m.key === 'fear', 'chute récente : peur (' + (m && m.key) + ')');
  eq(ES.marketMood(rows.slice(0, 100), '2025-04-01'), null, 'historique trop court');
  const sc = {
    total: 50,
    buys: [{ txDate: '2026-10-01', pubDate: '2026-10-01', ceo: true }],
    buyEur: 3e6,
    sellEur: 0,
    discount: { pct: 30 },
    cluster: null,
  };
  const solid = { totalDebt: 1e8, totalCash: 5e8, ebitda: 3e8, freeCashflow: 1e8, sector: 'Industrials' };
  const a = ES.advice({ fund: solid, buyerProfiles: { x: Object.assign({ name: 'X' }, p1) } }, sc, c, {
    histKey: 'rare',
    today: '2026-10-08',
    mood: m,
  });
  ok(
    a.signals.some((g) => g.k === 'routine') &&
      a.signals.some((g) => g.k === 'record') &&
      a.signals.some((g) => g.k === 'track'),
    'symboles 🔁 💪 🏅'
  );
  ok(/peur du marché/.test(a.why.join(' ')) || a.key !== 'priority', a.why.join(' ; '));
});

t("Historique long : classement de Cohen, Malloy et Pomorski à la date de l'achat, étude par profil", () => {
  const tr = [{ date: '2023-03-14' }, { date: '2024-03-02' }, { date: '2025-03-20' }, { date: '2025-09-01' }];
  eq(ES.cohenClass(tr, '2026-03-10', '2021-02-11'), 'routinier', 'mars 2023, 2024 et 2025');
  eq(
    ES.cohenClass([{ date: '2023-03-14' }, { date: '2024-06-02' }, { date: '2025-11-20' }], '2026-03-10', '2021-02-11'),
    'opportuniste',
    'un ordre chaque année, jamais le même mois'
  );
  eq(
    ES.cohenClass([{ date: '2023-03-14' }, { date: '2025-11-20' }], '2026-03-10', '2021-02-11'),
    'non classé',
    'aucun ordre en 2024'
  );
  eq(ES.cohenClass(tr, '2026-03-10', '2024-03-16'), 'inconnu', 'historique trop court pour 2023');
  eq(
    ES.cohenClass(
      [{ date: '2026-04-01' }, { date: '2023-03-14' }, { date: '2024-03-02' }, { date: '2025-03-20' }],
      '2026-03-10',
      '2021-02-11'
    ),
    'routinier',
    'un ordre postérieur ne compte pas'
  );
  // couverture par registre : un dirigeant allemand (archive depuis 2026) n'est jamais « inhabituel » faute d'historique
  eq(ES.buyerProfile([], { date: '2026-09-05', eur: 1e5 }, '2026-04-28').routine, 'inconnu');
  eq(ES.buyerProfile([], { date: '2026-09-05', eur: 1e5 }, '2016-07-01', []).cohen, 'non classé');
  const ev = [];
  for (let k = 0; k < 30; k++)
    ev.push({
      x60: 0.03,
      x120: 0.05,
      l120: k < 15 ? 0.04 : -0.02,
      f: { dg: true, cohen: 'opportuniste', routine: 'inhabituel', trackGood: true, country: 'FR' },
    });
  for (let k = 0; k < 30; k++)
    ev.push({
      x60: -0.02,
      x120: k < 10 ? 0.01 : -0.04,
      f: { dg: false, cohen: 'routinier', routine: 'habituel', trackPoor: true, country: 'SE' },
    });
  ev.push({ x60: null, x120: null, f: { dg: true } });
  const st = ES.historyStudy(ev, { costRoundTripPct: 1, horizons: [60, 120] }),
    g = (k) => st.find((r) => r.key === k);
  eq(g('all').h60.n, 60, 'résultat inconnu écarté');
  eq(g('dg').h60.n, 30);
  eq(g('dg').h60.mean, 2, 'frais de 1 % déduits');
  eq(g('cohenRoutine').h120.beatPct, 0, "après frais, +1 % ne bat plus l'indice");
  eq(g('dgOpp').h120.n, 30);
  eq(g('se').h60.n, 30);
  ok(g('dg').h60.ci[0] > 80 && g('cohenOpp').h60.beatPct === 100);
  eq(g('trackPoor').h60.mean, -3);
  eq(g('dg').h120.local.n, 30, 'indice national');
  eq(g('dg').h120.local.beatPct, 50);
  eq(g('dg').h120.local.mean, 0, '(+4 − 2) / 2 − 1 % de frais');
  eq(g('se').h120.local, undefined);
});

t('Prévisionnels des analystes : croissance attendue, révisions, objectif de cours, consensus trop maigre', () => {
  const fc = {
    eps: { '0y': { avg: 2.2, low: 2, high: 2.4, n: 8, yearAgo: 2 }, '+1y': { avg: 2.64, low: 2.3, high: 2.9, n: 7 } },
    rev: { '0y': { avg: 1100, n: 8, yearAgo: 1000 }, '+1y': { avg: 1210, n: 7 } },
    trend: { '+1y': { cur: 2.64, d30: 2.6, d90: 2.5 } },
    target: { mean: 30, current: 24, n: 6, currency: 'EUR' },
    fyEnd: '2026-12-31',
  };
  const v = ES.forecastView(fc, { forwardPE: 12 });
  eq(v.tone, 'good');
  eq(Math.round(v.epsG0), 10);
  eq(Math.round(v.epsG1), 20);
  eq(Math.round(v.revG1), 10);
  eq(Math.round(v.upside), 25);
  eq(v.fy1, 2027);
  ok(v.peg > 0.5 && v.peg < 0.7, 'PEG 12 / 20');
  ok(/8 analystes/.test(v.text) && /relevées/.test(v.text), v.text);
  ok(/trop optimistes/.test(v.explain));
  const cut = JSON.parse(JSON.stringify(fc));
  cut.trend['+1y'].d90 = 3.2;
  eq(ES.forecastView(cut, {}).tone, 'bad', 'estimations abaissées de 17 % en 90 jours');
  const loss = { eps: { '0y': { avg: -0.4, n: 5, yearAgo: -0.9 }, '+1y': { avg: -0.1, n: 5 } } };
  const lv = ES.forecastView(loss, {});
  eq(lv.tone, 'bad');
  ok(lv.lossNext && lv.epsG1 == null, 'pas de croissance calculée sur une base négative');
  eq(ES.forecastView({ eps: { '0y': { avg: 1, n: 1, yearAgo: 0.5 } } }, {}).tone, 'thin');
  ok(ES.forecastView(null).na);
  ok(ES.forecastView({ asOf: '2026-10-12' }).na);
  // données aberrantes : jamais de « Infinity », d'objectif négatif ou de nombre d'analystes négatif dans le texte
  const junk = [
    { eps: { '0y': { avg: 1e308, n: 3, yearAgo: 1e-308 } }, target: { mean: 5, current: 0 } },
    { target: { mean: -3, current: 2, n: -1 } },
    {
      eps: { '0y': { avg: 2, n: 4, yearAgo: 1 }, '+1y': { avg: 2.5, n: 4, low: 5, high: 1 } },
      target: { mean: 1e9, current: 1 },
    },
    { fyEnd: 'abcd', eps: { '0y': { avg: 2, n: 9, yearAgo: 1 } } },
  ];
  junk.forEach((j) => {
    const v = ES.forecastView(j, { forwardPE: 'x' });
    ok(!/Infinity|NaN|undefined|-\d+ analystes|^-/.test(v.text || '') && !/abcd/.test(v.text || ''), v.text);
    ok(v.disp1 == null && (v.upside == null || v.upside < 500));
  });
  const turn = ES.forecastView({ eps: { '0y': { avg: 0.3, n: 4, yearAgo: -0.2 }, '+1y': { avg: 0.5, n: 4 } } }, {});
  eq(turn.tone, 'good');
  ok(turn.turnaround);
  const c = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  const sig = ES.crossSignals({ forecast: fc, fund: {} }, { buys: [{}], buyEur: 0, sellEur: 0 }, c);
  ok(
    sig.some((g) => g.k === 'forecast' && g.tone === 'good'),
    'symbole 🔮'
  );
  ok(
    ES.OBSERVE_FEATURES.some((f) => f[0] === 'fcGrowth') && ES.OBSERVE_FEATURES.some((f) => f[0] === 'fcBad'),
    'mesurés en observation, hors note'
  );
});

t("Contrôles anti-piège : évolution d'Altman et de Beneish sur les exercices disponibles", () => {
  const mk = (y, k) => ({
    date: y + '-12-31',
    revenue: 1000 * k,
    grossProfit: 400 * k,
    operatingIncome: 100 * k,
    ebit: 100 * k,
    netIncome: 60 * k,
    cfo: 90 * k,
    totalAssets: 2000,
    currentAssets: 900,
    currentLiabilities: 500,
    retainedEarnings: 300 * k,
    equity: 900,
    totalLiabilities: 1100,
    receivables: 200 * k,
    ppe: 700,
    depreciation: 50,
    sga: 150 * k,
    longTermDebt: 400,
    sharesOut: 100,
    fcf: 40,
  });
  const a = ES.accountsAnalysis({ years: [mk(2022, 1), mk(2023, 1.05), mk(2024, 1.1)] }, {});
  eq(a.altmanHistory.length, 3);
  eq(a.altmanHistory[2].year, '2024');
  ok(a.altmanHistory[2].z > a.altmanHistory[0].z, 'réserves en hausse');
  eq(a.beneishHistory.length, 2);
  ok(a.beneishHistory.every((b) => typeof b.m === 'number'));
});

t("Supports et résistances : creux et sommets répétés, plus haut et plus bas d'un an en complément", () => {
  const rows = [];
  let d = '2025-10-01';
  for (let k = 0; k < 240; k++) {
    const c = 100 + 10 * Math.sin(k / 8);
    rows.push([d, c, c + 0.8, c - 0.8, c, 1]);
    d = ES.addDays(d, 1);
  }
  for (let k = 0; k < 12; k++) {
    const c = 101 + k * 0.1;
    rows.push([d, c, c + 0.5, c - 0.5, c, 1]);
    d = ES.addDays(d, 1);
  }
  const sr = ES.supportResistance(rows);
  ok(sr && sr.supports.length && sr.resistances.length, 'des deux côtés');
  ok(
    Math.abs(sr.supports[0].price - 89.2) < 1.5 && sr.supports[0].touches >= 3,
    'support vers 89 : ' + JSON.stringify(sr.supports[0])
  );
  ok(
    Math.abs(sr.resistances[0].price - 110.8) < 1.5 && sr.resistances[0].distPct > 5,
    'résistance vers 111 : ' + JSON.stringify(sr.resistances[0])
  );
  ok(sr.supports.every((x) => x.price < sr.last) && sr.resistances.every((x) => x.price > sr.last));
  eq(ES.supportResistance(rows.slice(0, 30)), null, 'historique trop court');
  const up = [];
  d = '2025-10-01';
  for (let k = 0; k < 200; k++) {
    const c = 50 + k * 0.3;
    up.push([d, c, c + 0.2, c - 0.2, c, 1]);
    d = ES.addDays(d, 1);
  }
  const su = ES.supportResistance(up);
  ok(su && su.resistances.length === 0 && su.supports.length >= 1, 'au plus haut : aucune résistance au-dessus');
  ok(ES.supportResistance([[null], null, 5].concat(rows)) !== null, 'lignes illisibles ignorées');
});

t(
  "Plan d'entrée : rebond sur support, cassure de résistance, chute sans support, plus haut, cône sans direction",
  () => {
    const mkRows = (f, n, start) => {
      const out = [];
      let d = start || '2025-01-01';
      for (let k = 0; k < n; k++) {
        const c = f(k);
        out.push([d, c, c * 1.006, c * 0.994, c, 1]);
        d = ES.addDays(d, 1);
      }
      return out;
    };
    // fourchette 90-110, fin au contact du support puis léger rebond
    const range = mkRows((k) => 100 + 10 * Math.sin(k / 8), 245).concat(
      mkRows((k) => 90.2 + k * 0.45, 5, '2025-09-03')
    );
    const p = ES.entryPlan(range);
    ok(p && p.position === 'support', 'près du support : ' + (p && p.position));
    const s = p.primary.key === 'support' ? p.primary : p.alt;
    ok(
      s && s.stop < s.level && s.level <= s.entry && s.entry < s.target,
      'stop < support ≤ entrée < objectif : ' + JSON.stringify(s)
    );
    ok(s.rr > 1 && s.sizePct > 0 && s.sizePct <= 25, 'gain/risque et taille : ' + JSON.stringify(s));
    ok(
      [p.primary, p.alt].every((x) => !x || x.prob == null || (x.prob >= 0 && x.prob <= 100)),
      'probabilités en %'
    );
    ok(['buyNow', 'waitSupport', 'waitBreakout'].indexOf(p.verdict) > -1 && p.label && p.why.length, 'verdict lisible');
    ok(
      p.verdict !== 'buyNow' || p.primary.rr >= 1.5,
      'jamais « achat possible » avec un gain / risque inférieur à 1,5'
    );
    ok(!/\d\.\d/.test(p.why.join(' ')), 'nombres à la française dans les explications');
    // cône : centré sur le dernier cours (aucune direction prévue), s'élargit avec le temps, 90 % plus large que 68 %
    ok(
      p.cone[0][1] === p.cone[0][4] &&
        p.cone.every((c, k) => !k || (c[1] < p.cone[k - 1][1] && c[4] > p.cone[k - 1][4])),
      "cône qui s'élargit"
    );
    ok(
      p.cone.every(
        (c) => c[1] <= c[2] && c[3] <= c[4] && Math.abs(Math.log(c[3] / p.last) + Math.log(c[2] / p.last)) < 1e-3
      ),
      'cône symétrique en rendement'
    );
    ok(
      Math.abs(ES.normCdf(0) - 0.5) < 1e-7 &&
        Math.abs(ES.normCdf(1.96) - 0.975) < 1e-4 &&
        Math.abs(ES.normCdf(-1.96) - 0.025) < 1e-4,
      'loi normale'
    );
    // chute continue : aucun support sous le cours → ne pas acheter, attendre la cassure
    const fall = ES.entryPlan(mkRows((k) => 200 * Math.exp(-k / 150) * (1 + 0.03 * Math.sin(k / 6)), 260));
    ok(
      fall && fall.position === 'falling' && fall.verdict === 'avoid' && fall.trend === 'down',
      'couteau qui tombe : ' + JSON.stringify(fall && [fall.position, fall.verdict, fall.trend])
    );
    // hausse régulière : au plus haut, objectif = 2 fois le risque
    const up = ES.entryPlan(
      mkRows((k) => 50 + k * 0.3 + 1.5 * Math.sin(k / 5), 250).concat(mkRows((k) => 127 + k * 0.8, 10, '2025-09-08'))
    );
    ok(
      up && up.position === 'highs' && up.verdict === 'buyNow' && up.trend === 'up',
      'au plus haut en tendance haussière : ' + JSON.stringify(up && [up.position, up.verdict])
    );
    ok(
      Math.abs(up.primary.target - up.primary.entry - 2 * (up.primary.entry - up.primary.stop)) <
        up.primary.entry * 1e-3,
      'objectif 2R'
    );
    // cassure : fourchette puis sortie franche par le haut il y a quelques séances → retour sur la résistance cassée
    const bo = mkRows((k) => 100 + 6 * Math.sin(k / 7), 240).concat(mkRows((k) => 107 + k * 0.25, 12, '2025-08-29'));
    const rb = ES.recentBreakout(bo, 20),
      pb = ES.entryPlan(bo);
    ok(rb && rb.level > 104 && rb.level < 108 && rb.sessions < 20, 'cassure détectée : ' + JSON.stringify(rb));
    ok(
      pb.position === 'retest' && pb.primary.key === 'retest' && pb.primary.stop < rb.level,
      'retour sur la résistance cassée : ' + JSON.stringify(pb.primary)
    );
    // tendance baissière près d'un support : la cassure est privilégiée, le rebond reste l'alternative
    const dn = mkRows((k) => 150 - k * 0.2 + 5 * Math.sin(k / 6), 255).concat(
      mkRows((k) => 96 + k * 0.3, 5, '2025-09-13')
    );
    const pd = ES.entryPlan(dn);
    ok(
      pd.trend === 'down' && (pd.position === 'falling' || pd.primary.key === 'breakout'),
      'tendance baissière : ' + JSON.stringify([pd.trend, pd.position, pd.primary && pd.primary.key])
    );
    eq(ES.entryPlan(range.slice(0, 50)), null, 'historique trop court');
    // saut de cours non ajusté (÷2,6 en une séance, cas Volati) : aucun niveau ni objectif tiré d'avant le saut
    const gap = mkRows((k) => 100 + 10 * Math.sin(k / 8), 140).concat(
      mkRows((k) => 35 + 3 * Math.sin(k / 7), 120, '2025-05-21')
    );
    const pg = ES.entryPlan(gap);
    ok(
      pg && [pg.primary, pg.alt].every((x) => !x || x.target == null || x.target < 50),
      "objectifs dans la plage d'après le saut : " +
        JSON.stringify(pg && [pg.primary, pg.alt].map((x) => x && x.target))
    );
    ok(pg.sd < 0.05 && /Saut de cours/.test(pg.why.join(' ')), 'volatilité sans le saut et explication');
    // critères en observation : aucune donnée postérieure à la date de l'achat
    const d = range[200][0];
    eq(
      JSON.stringify(ES.setupAt(range, d)),
      JSON.stringify(ES.setupAt(range.slice(0, 201), d)),
      'setupAt sans regard vers le futur'
    );
    ok(
      ES.OBSERVE_FEATURES.some((f) => f[0] === 'nearSupport') && ES.OBSERVE_FEATURES.some((f) => f[0] === 'breakout'),
      'mesurés en observation'
    );
  }
);

t('Valeur comptable et valeur intrinsèque : calculs, devises, divisions, garde-fous', () => {
  ES.setFx({ SEK: 11, USD: 1.1 });
  const yr = (y, eq, ni, fcf, sh) => ({
    date: y + '-12-31',
    equity: eq,
    netIncome: ni,
    fcf,
    shares: sh || 100,
    totalDebt: 300,
    cash: 100,
  });
  const fin = {
    currency: 'EUR',
    years: [yr(2022, 1000, 150, 120), yr(2023, 1100, 160, 130), yr(2024, 1200, 180, 140), yr(2025, 1300, 200, 150)],
  };
  const v = ES.intrinsicValue(fin, { asOf: '2026-10-15', price: 20, currency: 'EUR', capEur: 2e9 });
  eq(v.bvps, 13, 'valeur comptable par action = 1 300 / 100');
  ok(v.tbvps == null && v.intangPct == null, 'incorporels inconnus : pas de valeur tangible inventée');
  eq(
    ES.intrinsicValue(
      { currency: 'EUR', years: fin.years.map((y) => Object.assign({}, y, { intangibles: 400 })) },
      { asOf: '2026-10-15', price: 20, currency: 'EUR' }
    ).tbvps,
    9,
    'valeur tangible = (1 300 − 400) / 100'
  );
  ok(Math.abs(v.pb - 20 / 13) < 0.01 && v.r === 0.095, "cours / actif net et rendement exigé d'une valeur moyenne");
  ok(v.roe > 15 && v.roe < 16, 'rentabilité moyenne sur fonds propres moyens : ' + v.roe);
  ok(
    v.methods.length === 3 && v.low < v.mid && v.mid < v.high && v.methods.find((m) => m.k === 'riFade').v > v.bvps,
    'trois méthodes ; revenu résiduel au-dessus de la valeur comptable (rentabilité > rendement exigé) : ' +
      JSON.stringify(v.methods)
  );
  // trésorerie disponible : 135 (moyenne des 4 exercices, plus basse que celle des 2 derniers) ÷ 9,5 % = 1 474, moins 200 d'endettement net, ÷ 100 actions
  ok(
    Math.abs(v.methods.find((m) => m.k === 'fcf').v - (135 / 0.095 - 200) / 100) < 0.01 && v.netDebtPs === 2,
    "trésorerie disponible capitalisée moins l'endettement net : " + JSON.stringify(v.methods)
  );
  const lev = ES.intrinsicValue(
    { currency: 'EUR', years: fin.years.map((y) => Object.assign({}, y, { totalDebt: 2000, cash: 0 })) },
    { asOf: '2026-10-15', price: 20, currency: 'EUR', capEur: 2e9 }
  );
  ok(
    lev.methods.find((m) => m.k === 'fcf').v === 0 &&
      lev.low === 0 &&
      lev.mid <= v.mid &&
      lev.notes.some((t) => /endettement net dépasse/.test(t)),
    'dettes supérieures à la trésorerie capitalisée : 0 retenu, bas de fourchette à 0'
  );
  ok(!/Infinity|NaN/.test(JSON.stringify(ES.valueView(lev))), 'lecture sans division par zéro');
  ok(
    !ES.intrinsicValue(
      { currency: 'EUR', years: fin.years.map((y) => Object.assign({}, y, { totalDebt: null })) },
      { asOf: '2026-10-15', price: 20, currency: 'EUR' }
    ).methods.some((m) => m.k === 'fcf'),
    'endettement inconnu : méthode écartée'
  );
  const ri = v.methods.find((m) => m.k === 'riLast').v;
  ok(Math.abs(ri - (13 * (v.roe / 100)) / 0.095) < 0.2, 'revenu résiduel durable = B × ROE / r');
  ok(v.zone === 'inside' || v.zone === 'below' || v.zone === 'above', 'zone');
  // comptes de 2025 pas encore publiés au 15/03/2026 (moins de 4 mois) : exercice 2024 retenu
  eq(
    ES.intrinsicValue(fin, { asOf: '2026-03-15', price: 20, currency: 'EUR' }).year,
    '2024',
    'sans regard vers le futur'
  );
  // division par 2 après la clôture : deux fois plus d'actions, valeur par action divisée par 2
  eq(ES.intrinsicValue(fin, { asOf: '2026-10-15', price: 10, currency: 'EUR', splitFactor: 2 }).bvps, 6.5, 'division');
  // comptes en euros, cotation en couronnes : conversion au taux du jour
  eq(ES.intrinsicValue(fin, { asOf: '2026-10-15', price: 200, currency: 'SEK' }).bvps, 143, 'conversion EUR → SEK');
  ok(
    ES.intrinsicValue(Object.assign({}, fin, { currency: 'NOK' }), { asOf: '2026-10-15', price: 200, currency: 'SEK' })
      .na,
    'taux inconnu : non calculé'
  );
  // incohérence avec Yahoo (devise ou nombre d'actions faux) : non affiché
  ok(ES.intrinsicValue(fin, { asOf: '2026-10-15', price: 20, currency: 'EUR', pbYahoo: 6 }).suspect, 'garde-fou Yahoo');
  // pertes, fonds propres négatifs, banque (pas de trésorerie disponible)
  const loss = ES.intrinsicValue(
    { currency: 'EUR', years: [yr(2024, 500, -80, -50), yr(2025, 420, -60, -40)] },
    { asOf: '2026-10-15', price: 3, currency: 'EUR' }
  );
  ok(loss.lossMaking && loss.mid == null && loss.pb < 1, 'société en pertes : valeur comptable seule');
  ok(
    ES.intrinsicValue(
      { currency: 'EUR', years: [yr(2025, -50, -10, -5)] },
      { asOf: '2026-10-15', price: 3, currency: 'EUR' }
    ).negEquity,
    'fonds propres négatifs'
  );
  const bank = ES.intrinsicValue(fin, {
    asOf: '2026-10-15',
    price: 10,
    currency: 'EUR',
    sector: 'Financial Services',
    industry: 'Banks - Regional',
  });
  ok(bank.kind === 'fin' && !bank.methods.some((m) => m.k === 'fcf'), 'banque : revenu résiduel seulement');
  // foncière : actif net réévalué (capitaux propres IFRS), ni revenu résiduel ni trésorerie disponible
  const reit = ES.intrinsicValue(fin, {
    asOf: '2026-10-15',
    price: 9.1,
    currency: 'EUR',
    sector: 'Real Estate',
    industry: 'REIT - Retail',
  });
  ok(
    reit.kind === 'property' &&
      reit.methods.length === 1 &&
      reit.methods[0].k === 'nav' &&
      reit.mid === 13 &&
      reit.marginPct === 30 &&
      reit.zone === 'below',
    'foncière : ANR : ' + JSON.stringify(reit.methods)
  );
  ok(
    /actif net réévalué/.test(ES.valueView(reit).text) && /sous sa valeur d'actif net/.test(ES.valueView(reit).chip),
    'foncière : lecture ANR : ' + JSON.stringify(ES.valueView(reit))
  );
  // rentabilité sous le rendement exigé, cours au-dessus de la valeur comptable : pas de « croissance implicite » absurde
  const low = ES.intrinsicValue(
    { currency: 'EUR', years: fin.years.map((y) => Object.assign({}, y, { netIncome: y.equity * 0.05 })) },
    { asOf: '2026-10-15', price: 20, currency: 'EUR', capEur: 2e9 }
  );
  const lv2 = ES.valueView(low);
  ok(
    lv2.chip === 'rentabilité sous le rendement exigé' && /parie sur une rentabilité future/.test(lv2.text),
    'rentabilité faible : ' + JSON.stringify(lv2)
  );
  // croissance implicite : le cours ne se justifie qu'avec une croissance perpétuelle
  const rich = ES.intrinsicValue(fin, { asOf: '2026-10-15', price: 60, currency: 'EUR', capEur: 2e9 });
  ok(rich.zone === 'above' && rich.impliedG > 5 && rich.impliedG < 9.5, 'croissance implicite : ' + rich.impliedG);
  const vv = ES.valueView(rich);
  ok(
    vv.tone === 'bad' && /croissance/.test(vv.chip) && /par an, indéfiniment/.test(vv.text),
    'lecture : ' + JSON.stringify(vv)
  );
  const cheap = ES.valueView(ES.intrinsicValue(fin, { asOf: '2026-10-15', price: 9, currency: 'EUR', capEur: 2e9 }));
  ok(
    cheap.tone === 'good' && /sous sa valeur intrinsèque/.test(cheap.chip) && !/\d\.\d/.test(cheap.text),
    'décote et nombres à la française : ' + JSON.stringify(cheap)
  );
  // garde-fous : capitalisation (action de préférence), résultat exceptionnel, comptes anciens
  ok(
    ES.intrinsicValue(fin, { asOf: '2026-10-15', price: 3, currency: 'EUR', marketCap: 2000 }).suspect,
    'cours × actions sans rapport avec la capitalisation'
  );
  const spike = ES.intrinsicValue(
    {
      currency: 'EUR',
      years: [yr(2022, 1000, 80, 60), yr(2023, 1000, 80, 60), yr(2024, 3000, 2080, 60), yr(2025, 2000, 60, 60)],
    },
    { asOf: '2026-10-15', price: 15, currency: 'EUR' }
  );
  ok(
    spike.irregular && spike.roe < 9 && !ES.valueCheap(spike),
    'plus-value exceptionnelle : médiane, estimation fragile : ' + spike.roe
  );
  const old = ES.intrinsicValue(fin, { asOf: '2027-09-01', price: 9, currency: 'EUR', capEur: 2e9 });
  ok(old.stale && !ES.valueCheap(old) && ES.valueView(old).tone !== 'good', 'comptes de plus de 18 mois');
  ok(
    ES.valueCheap(ES.intrinsicValue(fin, { asOf: '2026-10-15', price: 9, currency: 'EUR', capEur: 2e9 })),
    'décote saine reconnue'
  );
  ES.setFx({});
});

t('Phase du cycle : rotation des secteurs, phase nette ou incertaine, secteurs portés', () => {
  const ALL = [
    'Financial Services',
    'Consumer Cyclical',
    'Real Estate',
    'Industrials',
    'Technology',
    'Basic Materials',
    'Utilities',
    'Healthcare',
    'Consumer Defensive',
    'Energy',
    'Communication Services',
  ];
  const mk = (strong, weak) =>
    ALL.map((s) => ({
      sector: s,
      n: 10,
      rs3: strong.includes(s) ? 0.12 : weak.includes(s) ? -0.12 : 0,
      rs6: strong.includes(s) ? 0.1 : weak.includes(s) ? -0.1 : 0,
    }));
  for (const ph of ES.CYCLE) {
    const c = ES.cyclePhase(mk(ph.lead, ph.lag));
    ok(
      c && c.key === ph.key && c.conf === 'nette',
      ph.label + ' reconnue : ' + JSON.stringify(c && [c.key, c.conf, c.scores])
    );
    ok(
      ES.cycleFit(c, ph.lead[0]).fit === 'up' && ES.cycleFit(c, ph.lag[0]).fit === 'down',
      'secteurs portés et à contre-cycle'
    );
  }
  const flat = ES.cyclePhase(ALL.map((s) => ({ sector: s, n: 5, rs3: 0.01, rs6: 0.01 })));
  ok(flat && flat.conf === 'incertaine' && flat.second, 'marché sans rotation : phase incertaine, deux candidates');
  eq(ES.cyclePhase(mk(['Energy'], []).slice(0, 5)), null, 'trop peu de secteurs');
  eq(ES.cyclePhase(null), null, 'sans données');
  ok(ES.cycleFit(flat, 'Inconnu') === null && ES.cycleFit(null, 'Energy') === null, 'secteur inconnu');
  // pondération : un groupe d'une seule société ne fait pas basculer un secteur de 30 sociétés
  const g = mk(ES.CYCLE[1].lead, ES.CYCLE[1].lag).concat([{ sector: 'Technology', n: 1, rs3: -0.9, rs6: -0.9 }]);
  ok(ES.cyclePhase(g).key === 'mid', 'pondération par le nombre de sociétés');
  // rotation en cours : 6 mois disent fin de cycle, 3 mois disent ralentissement
  const L = ES.CYCLE[2],
    R = ES.CYCLE[3];
  const sh = ALL.map((s) => ({
    sector: s,
    n: 10,
    rs6: L.lead.includes(s) ? 0.1 : L.lag.includes(s) ? -0.1 : 0,
    rs3: R.lead.includes(s) ? 0.1 : R.lag.includes(s) ? -0.1 : 0,
  }));
  const c2 = ES.cyclePhase(sh);
  ok(
    c2.shift && c2.shift.from === 'Fin de cycle' && c2.shift.to === 'Ralentissement',
    'rotation détectée : ' + JSON.stringify(c2.shift)
  );
});

t('Liens vers les déclarations : Suède ciblée sur la déclaration, autres registres inchangés', () => {
  const fi = ES.sourceLink({
    registry: 'FI',
    sourceUrl: 'https://marknadssok.fi.se/publiceringsklient/en-GB/Search/Search?SearchFunctionType=Insyn',
    issuer: 'Nordea Bank Abp',
    person: 'Anna Ek',
    txDate: '2026-10-01',
  });
  ok(
    /Utgivare=Nordea%20Bank%20Abp/.test(fi) &&
      /Anna%20Ek/.test(fi) &&
      /Transaktionsdatum.From=2026-10-01&Transaktionsdatum.To=2026-10-01$/.test(fi),
    fi
  );
  ok(
    /Anna%20Ek/.test(
      ES.sourceLink({ registry: 'FI', issuer: 'X AB', person: 'Holding AB', linkedTo: 'Anna Ek', txDate: '2026-10-01' })
    ),
    'personne liée : nom du dirigeant'
  );
  eq(
    ES.sourceLink({ registry: 'AMF', sourceUrl: 'https://bdif.amf-france.org/x.pdf' }),
    'https://bdif.amf-france.org/x.pdf'
  );
  eq(ES.sourceLink(null), null);
  ok(ES.safeUrl(fi) === fi, 'lien accepté par le filtre de sécurité');
});

t('Figures : classement des deux droites (cas réels et types limites)', () => {
  const S = (ua, ub, la, lb, n, last) =>
    ES.wedgeShape({ a: ua, b: ub, touches: 2 }, { a: la, b: lb, touches: 2 }, n || 63, last || 1000, '2026-07-20');
  // Compagnie de l'Odet le 16/10/2026 : haute qui baisse, basse qui monte, largeur 172 → 129 : triangle, pas un canal baissier
  const wk = ES.wedgeShape({ a: 1100, b: -1, touches: 1 }, { a: 950, b: -1, touches: 3 }, 63, 1000);
  ok(
    wk.label === 'Canal baissier' && wk.weak === true,
    "une droite qui ne touche qu'une fois : figure peu marquée (signalée, nom inchangé)"
  );
  const odet = S(1047.2, -0.2033, 874.86, 0.489);
  eq(odet.label, 'Triangle symétrique', 'cas Odet');
  eq(S(1100, -1, 950, -1).label, 'Canal baissier', 'droites parallèles qui baissent');
  eq(S(1000, 1, 900, 1).label, 'Canal haussier', 'droites parallèles qui montent');
  eq(S(1000, 0, 900, 0.05).label, 'Canal horizontal', 'droites plates');
  eq(S(1100, -3, 900, -1).label, 'Biseau descendant', 'deux droites qui baissent et se rapprochent');
  eq(S(1100, 3, 900, 5).label, 'Biseau ascendant', 'deux droites qui montent et se rapprochent');
  eq(S(1100, 0, 900, 1.5).label, 'Triangle ascendant', 'sommets au même niveau, creux qui montent');
  eq(S(1100, -1.5, 900, 0).label, 'Triangle descendant', 'creux au même niveau, sommets qui baissent');
  eq(
    S(190, -0.08, 150, 0.5, 63, 190).label,
    'Triangle ascendant',
    'sommets presque plats face à des creux qui montent vite'
  );
  eq(S(1000, 1, 950, -1).label, 'Élargissement', "droites qui s'écartent : élargissement");
  eq(
    S(1000, 0.15, 900, -0.05).label,
    'Droites de tendance',
    'ni parallèles, ni convergentes, ni franchement divergentes'
  );
  eq(
    S(990, -0.56, 945, -0.82, 63, 945).label,
    'Canal baissier',
    "SEGRO : canal baissier qui s'évase, pas un élargissement"
  );
  eq(S(1000, 0.35, 950, -1.1).label, 'Élargissement', 'sommets qui montent, creux qui baissent');
  const r = ES.reclassWedge(
    {
      upper: { a: 1047.2, b: -0.2033, touches: 2 },
      lower: { a: 874.86, b: 0.489, touches: 3 },
      n: 63,
      from: '2026-07-20',
      label: 'Canal baissier',
      type: 'channel',
    },
    1000
  );
  ok(r.label === 'Triangle symétrique' && r.key === 'triangle', 'fichier de la veille reclassé');
  eq(ES.reclassWedge(null, 10), null, 'sans figure');
});

t('Biseau : droites des sommets et des creux, biseau descendant ou ascendant, canal', () => {
  const mk = (f, n) => {
    const o = [];
    let d = '2025-01-01';
    for (let k = 0; k < n; k++) {
      const c = f(k);
      o.push([d, c, c * 1.004, c * 0.996, c, 1]);
      d = ES.addDays(d, 1);
    }
    return o;
  };
  const fall = ES.wedge(mk((k) => 100 - 0.25 * k + (6 - 0.08 * k) * Math.sin(k / 3), 63));
  ok(
    fall && fall.type === 'falling' && fall.upperNow > fall.lowerNow && fall.apexIn > 0,
    'biseau descendant : ' + JSON.stringify(fall && [fall.type, fall.upperNow, fall.lowerNow, fall.apexIn])
  );
  const rise = ES.wedge(mk((k) => 100 + 0.25 * k + (6 - 0.08 * k) * Math.sin(k / 3), 63));
  ok(rise && rise.type === 'rising', 'biseau ascendant : ' + (rise && rise.type));
  const ch = ES.wedge(mk((k) => 100 + 0.2 * k + 5 * Math.sin(k / 3), 63));
  ok(ch && ch.type === 'channel' && ch.apexIn === null, 'canal : ' + (ch && ch.type));
  // aucune clôture ne traverse les droites (droites appuyées sur les extrêmes), sauf une sortie toute récente
  const rows = mk((k) => 100 - 0.25 * k + (6 - 0.08 * k) * Math.sin(k / 3), 63);
  ok(
    rows.every(
      (r, k) =>
        k >= 60 || (r[4] <= fall.upper.a + fall.upper.b * k + 1e-6 && r[4] >= fall.lower.a + fall.lower.b * k - 1e-6)
    ),
    'cours entre les deux droites'
  );
  eq(ES.wedge(rows.slice(0, 10)), null, 'historique trop court');
  const p = ES.entryPlan(mk((k) => 100 + 10 * Math.sin(k / 8), 250));
  ok(p && 'wedge' in p, "le plan d'entrée porte le biseau");
  eq(fall.key, 'falling');
  eq(ch.key, 'channel-up');
  eq(ES.figureKey(ch), 'channel-up');
  eq(ES.figureKey({ type: 'channel', slopeUpPct: -0.1 }), 'channel-down', 'ancien format sans clé');
  ok(Object.keys(ES.FIGURES).indexOf(rise.key) > -1 && ES.FIGURES[rise.key][2] === 'bad', 'figure baissière');
});

t('RSI (Wilder) et MACD : survente, surachat, croisement, sans regard vers le futur', () => {
  const mk = (f, n) => {
    const o = [];
    let d = '2025-01-01';
    for (let k = 0; k < n; k++) {
      const c = f(k);
      o.push([d, c, c, c, c, 1]);
      d = ES.addDays(d, 1);
    }
    return o;
  };
  const down = ES.oscillators(mk((k) => 100 - 0.01 * k * k, 80)),
    up = ES.oscillators(mk((k) => 100 + 0.01 * k * k, 80));
  ok(down.rsi < 30 && down.zone === 'survente' && !down.above, 'baisse continue : ' + JSON.stringify(down));
  ok(up.rsi > 70 && up.zone === 'surachat' && up.above, 'hausse continue : ' + JSON.stringify(up));
  const v = ES.oscillators(mk((k) => (k < 70 ? 100 - 0.01 * k * k : 51 * Math.pow(1.04, k - 70)), 76));
  ok(
    v.cross === 'up' && v.crossAgo != null && v.crossAgo <= 5,
    'retournement : croisement haussier récent ' + JSON.stringify(v)
  );
  const rows = mk((k) => 100 + 10 * Math.sin(k / 9), 200);
  eq(
    JSON.stringify(ES.oscillatorsAt(rows, rows[150][0])),
    JSON.stringify(ES.oscillatorsAt(rows.slice(0, 151), rows[150][0])),
    'à une date : sans données futures'
  );
  eq(ES.oscillators(rows.slice(0, 20)), null, 'historique trop court');
  ok(
    ES.OBSERVE_FEATURES.some((f) => f[0] === 'rsiLow') && ES.OBSERVE_FEATURES.some((f) => f[0] === 'macdBull'),
    'mesurés en observation'
  );
});

t("Convergence et étude historique du plan d'entrée", () => {
  const c = ES.convergence({
    dgRecent: true,
    sectorTrend: { trending: false, emerging: true, rank: 12, of: 90 },
    revision30d: 0.4,
    plan: { verdict: 'buyNow', label: 'Achat possible', wedge: { type: 'falling', key: 'falling' } },
  });
  eq(c.n, 4, 'DG, secteur émergent, plan, biseau descendant');
  eq(c.of, 5);
  eq(c.items.find((x) => x.key === 'revisions').ok, false);
  const u = ES.convergence({});
  ok(u.n === 0 && u.known === 0 && u.items.every((x) => x.ok === null), 'tout inconnu : rien de compté');
  const mk = (f, n) => {
    const o = [];
    let d = '2024-01-01';
    for (let k = 0; k < n; k++) {
      const v = f(k);
      o.push([d, v, v * 1.004, v * 0.996, v, 1]);
      d = ES.addDays(d, 1);
    }
    return o;
  };
  const bench = mk(() => 100, 420),
    series = {
      A: mk((k) => 100 + 10 * Math.sin(k / 9) + k * 0.05, 420),
      B: mk((k) => 100 * Math.exp(-k / 300), 420),
      C: mk((k) => 50 + k * 0.1, 420),
    };
  const st = ES.planStudy(series, bench, { step: 10, horizons: [20, 60] });
  ok(st.obs > 50 && st.from && st.to > st.from, 'relevés : ' + st.obs);
  const all = Object.values(st.byVerdict).reduce((s, g) => s + (g.h20 ? g.h20.n : 0), 0);
  ok(all > 0 && Object.keys(st.byFigure).length > 0, 'groupes par verdict et par figure');
  // aucune donnée postérieure : couper les séries après une date ne change pas les relevés antérieurs
  const cut = {};
  Object.keys(series).forEach((k) => {
    cut[k] = series[k].slice(0, 300);
  });
  const st2 = ES.planStudy(cut, bench.slice(0, 300), { step: 10, horizons: [20] });
  ok(st2.obs <= st.obs, 'série coupée : moins de relevés');
  ok(
    Object.values(st.byVerdict).every((g) => !g.h60 || (g.h60.beatPct >= 0 && g.h60.beatPct <= 100)),
    'pourcentages valides'
  );
  // repères de timing : règles et mesure (une observation peut compter dans plusieurs repères)
  eq(
    ES.timingKeys({
      primary: { rr: 2.4 },
      osc: { rsi: 25 },
      position: 'retest',
      last: 10,
      wedge: { type: 'none' },
    }).join(','),
    'rr2,rsiLow,breakout,nearSup',
    'tous les repères'
  );
  eq(
    ES.timingKeys({
      primary: { rr: 1.2 },
      osc: { rsi: 55 },
      position: 'middle',
      last: 10,
      wedge: { type: 'falling', upperNow: 9.5 },
    }).join(','),
    'breakout',
    'cassure de la droite haute'
  );
  eq(ES.timingKeys(null).length, 0);
  eq(
    ES.timingKeys({ primary: { rr: 39, prob: 0 }, position: 'middle', last: 10 }).indexOf('rr2'),
    -1,
    'gain/risque théorique (niveau improbable) : pas compté'
  );
  // titre peu échangé : cours figé la plupart des jours, stop jamais collé au cours d'achat
  const thin = mk((k) => (k % 7 === 0 ? 20 + (k % 3) * 0.3 : 20 + Math.floor(k / 50) * 0.1), 300).map((r) => [
    r[0],
    r[4],
    r[4],
    r[4],
    r[4],
    1,
  ]);
  const pt = ES.entryPlan(thin);
  ok(
    !pt || !pt.primary || (pt.primary.stopPct <= -0.5 && pt.primary.rr < 20),
    'stop réaliste pour un titre peu échangé : ' +
      (pt && pt.primary ? pt.primary.stopPct + ' %, gain/risque ' + pt.primary.rr : 'pas de plan')
  );
  ok(
    st.byTiming && Object.keys(st.byTiming).every((k) => ['rr2', 'rsiLow', 'breakout', 'nearSup'].indexOf(k) > -1),
    'groupes de timing : ' + Object.keys(st.byTiming || {}).join(', ')
  );
});

/* ---------- Classement tendance + comptes (barème 3.0) ---------- */
t('Classement : repères de tendance (force relative 12-1, plus haut, MM50/MM200, calme)', () => {
  const up = Array.from({ length: 260 }, (_, k) => 100 * Math.exp(k * 0.004)),
    wUp = Array.from({ length: 262 }, (_, k) => 50 * Math.exp(k * 0.01));
  const f = ES.rankFeatures(up, wUp);
  ok(f.mom > 0.4 && f.trend === 'up' && f.ratio > 0.99 && f.vol != null, JSON.stringify(f));
  const down = up.slice().reverse(),
    wDown = wUp.slice().reverse();
  const g = ES.rankFeatures(down, wDown);
  ok(g.mom < 0 && g.trend === 'down' && g.ratio < 0.4, 'baisse : ' + JSON.stringify(g));
  const h = ES.rankFeatures([null, null].concat(up.slice(0, 100)), wUp.slice(0, 40));
  ok(h.mom == null && h.days === 100, 'historique court : force relative incalculable');
  eq(ES.rankFeatures([], []), null);
  // cours journaliers absents : repères tirés des cours hebdomadaires
  const w = ES.rankFeatures([], wUp);
  ok(w.weeklyOnly && w.trend === 'up' && w.mom > 0);
  // semaines sans cours : dernière clôture reprise, la force relative couvre toujours 52 semaines (et non 53 ou plus)
  const holes = wUp.slice();
  holes[200] = null;
  holes[230] = null;
  const fh = ES.rankFeatures([], holes),
    filled = holes.slice();
  filled[200] = filled[199];
  filled[230] = filled[229];
  ok(Math.abs(fh.mom - (filled[filled.length - 5] / filled[filled.length - 53] - 1)) < 1e-12, 'trou : ' + fh.mom);
  eq(fh.weeks, holes.length);
  const lead = [null, null, null].concat(wUp.slice(3));
  eq(ES.rankFeatures([], lead).weeks, wUp.length - 3, 'semaines avant la cotation : ignorées');
});
t('Classement : exclusions, points, bonus et malus des dirigeants, ordre, sélection', () => {
  const c3 = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  eq(ES.validateConfig(c3), []);
  ok(
    ES.validateConfig(ES.mergeConfig(c3, { rank: { w: { mom: 40 } } })).some((e) => /tendance \+ comptes/.test(e)),
    'somme des poids contrôlée'
  );
  const mk = (key, mom, extra) =>
    Object.assign(
      {
        key,
        sym: key,
        name: key,
        turnoverEur: 5e6,
        pea: true,
        f: { mom, ratio: 0.95, trend: 'up', vol: 0.2 + mom / 10, slope: 1.2 },
        acc: { key: 'good', f9: 8 },
      },
      extra || {}
    );
  const items = [
    mk('A', 0.9),
    mk('B', 0.6),
    mk('C', 0.5, { acc: { key: 'good', f9: 7, loss: true } }),
    mk('D', 0.4, { turnoverEur: 2e5 }),
    mk('E', 0.35, { acc: { key: 'bad', f9: 2 } }),
    mk('F', 0.3, { acc: { key: 'mixed', f9: 5, alt: 'distress' } }),
    mk('G', 0.2, { pea: false }),
    mk('H', 0.1, { ins: { buys: 2, ceo: true, multi: 2 } }),
    mk('I', 0.0, { acc: null }),
    mk('J', -0.3),
    mk('K', -0.5),
    mk('L', -0.6, { f: { mom: null } }),
  ];
  const rows = ES.rankUniverse(items, c3),
    by = {};
  rows.forEach((r) => {
    by[r.key] = r;
  });
  ok(
    !by.A.out.length &&
      by.A.pos <= 2 &&
      by.A.note >= c3.rank.good &&
      by.A.verdict.key === (by.A.note >= c3.rank.top ? 'top' : 'good'),
    'A en tête : ' + by.A.note
  );
  eq(by.A.parts.calm, 0, 'cours le plus agité : 0 point de calme');
  ok(/perte/.test(by.C.out.join()), 'perte');
  ok(/peu liquide/.test(by.D.out.join()), 'liquidité');
  ok(/dégradation/.test(by.E.out.join()), 'F-score ≤ 3');
  ok(/détresse/.test(by.F.out.join()), 'Altman');
  ok(
    !by.G.out.length && by.G.warn.some((w) => /hors PEA/.test(w)) && by.G.pea === false,
    'hors PEA : classée, signalée'
  );
  ok(/tiers le plus faible/.test(by.K.out.join()), 'tiers faible');
  ok(/moins d'un an/.test(by.L.out.join()), 'historique court');
  eq(by.H.parts.insiders, 5, 'bonus plafonné à 5');
  ok(by.H.why.some((w) => /DG ou le DAF/.test(w)));
  eq(by.I.parts.accounts, 8, 'comptes pas encore lus : 8 points');
  ok(by.I.warn.indexOf('comptes pas encore lus') > -1);
  const sumOk = rows.every(
    (r) =>
      r.note ===
      Math.max(
        0,
        Math.min(
          100,
          Object.values(r.parts).reduce((a, b) => a + b, 0)
        )
      )
  );
  ok(sumOk, 'note = somme des points');
  ok(rows.findIndex((r) => r.out.length) > rows.filter((r) => !r.out.length).length - 1, 'écartées en fin de liste');
  // vendeurs : malus, plancher à −15
  const s2 = ES.rankUniverse(
    [mk('S', 0.9, { ins: { netSeller: true, ceoSale: true } }), mk('T', 0.5), mk('U', 0.1)],
    c3
  );
  eq(s2.find((r) => r.key === 'S').parts.insiders, -15);
  ok(s2.find((r) => r.key === 'S').warn.some((w) => /vendent/.test(w)));
  // sélection : seuil et taille
  const sel = ES.rankSelection(rows, c3);
  ok(
    sel.every((r) => !r.out.length && r.note >= c3.rank.selMin) && sel.length <= c3.rank.selSize,
    'sélection ' + sel.map((r) => r.key + ':' + r.note)
  );
  ok(!ES.rankSelection([Object.assign({}, by.A, { acc: null })], c3).length, 'comptes non lus : pas dans la sélection');
  ok(!ES.rankSelection([Object.assign({}, by.A, { pea: false })], c3).length, "hors PEA : pas dans l'email du lundi");
  const mail = ES.buildRankEmail(
    sel.map((r) => Object.assign({}, r, { link: 'https://x/#co=' + r.sym, isNew: true })),
    '2026-W43',
    c3,
    'https://x/',
    '2026-10-19',
    { n: 4, avg: 2.5, bench: 1 }
  );
  ok(
    /Sélection de la semaine/.test(mail.subject) &&
      /#co=A/.test(mail.text) &&
      !/undefined|null|NaN/.test(mail.text + mail.html),
    'email lisible'
  );
  ok(
    mail.html.indexOf('href="https://x/?installer=1"') > 0 &&
      /Installer l'application sur le téléphone/.test(mail.html) &&
      mail.html.indexOf('installer=1') < mail.html.indexOf('NOUVEAU') &&
      /Installer l'application sur le téléphone : https:\/\/x\/\?installer=1/.test(mail.text),
    "📲 bouton d'installation en tête de l'email (et dans la version texte)"
  );
  ok(
    mail.text.indexOf(ES.WHEN_TO_TRADE) > 0 && mail.html.indexOf('enchère de 9 h') > 0,
    "quand passer l'ordre : à l'ouverture de la séance suivante, dans le texte et le HTML"
  );
  const none = ES.buildRankEmail([], '2026-W43', c3, null, '2026-10-19', null);
  ok(/aucune société/.test(none.subject));
  ok(none.text.indexOf('Quand passer') < 0, "sans société à acheter, pas de conseil d'heure");
  ok(!/installer=1/.test(none.html + none.text), "sans adresse du tableau de bord, pas de bouton d'installation");
  eq(
    (ES.buildRankEmail([], 'W', c3, 'https://x/p.html?a=1#aide', 'd', null).text.match(/Installer[^\n]*/) || [''])[0],
    "Installer l'application sur le téléphone : https://x/p.html?a=1&installer=1"
  );
});
t(
  "📑 Lecture des comptes par l'IA : recherche par clé, conseil sans IA, ligne de la sélection, email des nouveaux comptes",
  () => {
    const c = {
      per: '2026-09-30',
      nat: 'trimestre',
      at: '2026-11-25',
      pub: '2026-11-24',
      res: 'CA en recul de 11 %, perte au trimestre.',
      f: ['trésorerie nette'],
      w: ['CA −11 %'],
      i: 'down',
      a: 'mit',
      al: "Dette nette à 4,5 fois l'EBITDA.",
    };
    const items = {
      FR0000000001: c,
      'B.ST': Object.assign({}, c, { al: undefined, a: 'fav', i: 'up' }),
      BAD: { res: 'x', per: 'y', a: '?' },
    };
    eq(ES.comptesOf(items, { key: 'X', isin: 'FR0000000001' }), c, 'ISIN quand la clé du classement ne correspond pas');
    eq(ES.comptesOf(items, 'B.ST').a, 'fav', 'clé seule');
    eq(ES.comptesOf(items, 'BAD'), null, 'lecture sans avis reconnu : ignorée');
    eq(ES.comptesOf(items, 'toString'), null, 'pas de propriété héritée');
    eq(ES.comptesOf(null, 'B.ST'), null);
    eq(
      ES.comptesConseil(c),
      "Point d'alerte : à vérifier avant d'acheter ou de garder (la règle testée reste la référence)."
    );
    eq(ES.comptesConseil({ a: 'def' }), ES.comptesConseil(c), "avis défavorable : point d'alerte");
    eq(ES.comptesConseil(items['B.ST']), 'Rien dans ces comptes qui contredise la règle testée.');
    eq(ES.comptesPeriode(c), 'trimestre clos le 30/09/2026');
    eq(ES.comptesPeriode({ per: '2026-06-30', nat: '?' }), 'période close le 30/06/2026');
    const line = ES.comptesLine(c);
    ok(
      /^📑 Comptes du trimestre clos le 30\/09\/2026 lus par l'IA : avis mitigé, baisse possible · ⚠️ Dette nette à 4,5 fois l'EBITDA\. Point d'alerte/.test(
        line
      ),
      line
    );
    const m = ES.buildComptesEmail(c, {
      name: 'Arcadis',
      sector: 'Industrie',
      tag: '🎯 sélection',
      link: 'https://x/#FR0000000001',
    });
    eq(m.subject, "[Euro Signal] 📑 Nouveaux comptes d'Arcadis (🎯) : avis mitigé, point à vérifier");
    ok(
      m.text.indexOf('Conseil : Point d') > 0 &&
        m.text.indexOf(ES.COMPTES_NOTE) > 0 &&
        /Fiche : https:\/\/x\/#FR0000000001$/.test(m.text) &&
        !/undefined|null|NaN/.test(m.text + m.html),
      'email lisible'
    );
    eq(
      ES.buildComptesEmail(items['B.ST'], { name: 'Husqvarna' }).subject,
      '[Euro Signal] 📑 Nouveaux comptes de Husqvarna : avis favorable'
    );
    ok(
      ES.buildComptesEmail(Object.assign({}, c, { res: '<img src=x onerror=1>' }), { name: '<b>' }).html.indexOf(
        '<img'
      ) < 0,
      'textes échappés'
    );
    // ligne 📑 dans l'email de la sélection (texte et HTML), seulement pour une société lue
    const c3 = JSON.parse(JSON.stringify(require('./config.json')));
    const row = {
      key: 'A',
      sym: 'A.PA',
      name: 'Alpha',
      sector: 'Industrie',
      note: 90,
      why: ['tendance'],
      warn: [],
      m10: 5,
    };
    const sel = ES.buildRankEmail(
      [Object.assign({}, row, { cpt: c }), Object.assign({}, row, { key: 'B', name: 'Bêta' })],
      '2026-W48',
      c3,
      null,
      '2026-11-25',
      null
    );
    ok(sel.text.indexOf(ES.comptesLine(c)) > 0 && sel.html.indexOf('📑 Comptes du trimestre') > 0, 'ligne 📑');
    eq((sel.text.match(/📑/g) || []).length, 1, 'une seule société lue, une seule ligne');
  }
);
t('Classement : pente du canal (classes forte, moyenne, légère) et saut de cours anormal', () => {
  const wk = (g) => Array.from({ length: 120 }, (_, k) => 10 * Math.pow(1 + g, k / 52));
  const fs = ES.rankFeatures([], wk(1.5)),
    fm = ES.rankFeatures([], wk(0.5)),
    fl = ES.rankFeatures([], wk(0.1));
  ok(Math.abs(fs.slope - 1.5) < 0.01 && fs.r2 > 0.99, 'pente annuelle retrouvée : ' + fs.slope);
  eq(ES.slopeClass(fs.slope, 'up').key, 'strong');
  eq(ES.slopeClass(fm.slope, 'up').key, 'mid');
  eq(ES.slopeClass(fl.slope, 'up').key, 'light');
  eq(ES.slopeClass(fs.slope, 'part'), null, 'pas de classe hors tendance de fond');
  ok(!fs.jump, 'pas de saut sur une hausse régulière');
  const j = wk(0.2);
  for (let k = 100; k < 120; k++) j[k] *= 10; // regroupement d'actions non ajusté
  const fj = ES.rankFeatures([], j);
  ok(fj.jump && fj.jump.x > 9 && fj.jump.ago === 19, JSON.stringify(fj.jump));
  const old = wk(0.2);
  for (let k = 30; k < 120; k++) old[k] *= 10;
  ok(!ES.rankFeatures([], old).jump, "saut de plus d'un an : ignoré");
  const spike = wk(0.2);
  spike[110] *= 8;
  ok(!ES.rankFeatures([], spike).jump, 'semaine aberrante isolée réparée');
  const lastBad = wk(0.2);
  const dly = Array.from({ length: 250 }, () => lastBad[118]);
  lastBad[119] *= 8;
  ok(!ES.rankFeatures(dly, lastBad).jump, 'dernière semaine alignée sur le cours journalier');
  // sortie de base : 60 semaines de baisse, 26 semaines à plat, puis nouveau plus haut sur un an
  const base = [];
  for (let k = 0; k < 60; k++) base.push(20 * Math.pow(0.99, k));
  for (let k = 0; k < 26; k++) base.push(base[59] * (1 + 0.01 * Math.sin(k)));
  for (let k = 0; k < 10; k++) base.push(base[base.length - 1] * 1.06);
  const fb = ES.rankFeatures([], base);
  ok(fb.brk != null && fb.brk <= 3, 'nouveau plus haut après une base : ' + fb.brk);
  ok(ES.rankFeatures([], wk(1.5)).brk == null, 'hausse continue : pas de sortie de base');
  ok(ES.rankFeatures([], base.slice(0, 80)).brk == null, 'pendant la base : pas de signal');
  const vol = Array.from({ length: 62 }, (_, k) => (k >= 52 ? 300 : 100));
  const fv = ES.rankFeatures([], wk(1.5), vol);
  ok(fv.volx >= 2.1 && fv.volx <= 2.3, 'volumes ×3 sur 10 sem. → ×2,2 contre la moyenne annuelle : ' + fv.volx);
  ok(ES.rankFeatures([], wk(1.5), vol.slice(0, 40)).volx == null, "moins d'un an de volumes : pas de repère");
  ok(ES.rankFeatures([], wk(1.5)).volx == null, 'sans volumes');
  const c3 = ES.mergeConfig(ES.DEFAULT_CONFIG, {});
  const mk = (key, f) => ({ key, sym: key, name: key, turnoverEur: 5e6, pea: true, f, acc: { key: 'good', f9: 8 } });
  const rows = ES.rankUniverse(
      [mk('S', fs), mk('M', fm), mk('J', fj), mk('X', Object.assign({}, fm, { mom: -0.5 }))],
      c3
    ),
    by = {};
  rows.forEach((r) => {
    by[r.key] = r;
  });
  eq(by.S.slopeCls, 'strong');
  ok(
    by.S.why.some((w) => /pente forte/.test(w)),
    by.S.why.join(' | ')
  );
  ok(/saut de cours anormal/.test(by.J.out.join()) && /×10/.test(by.J.out.join()), by.J.out.join());
  const dj = Array.from({ length: 250 }, (_, k) => 10 + k * 0.01);
  dj[249] = dj[248] * 1.6;
  eq(ES.rankFeatures(dj, wk(0.5)).dayJump, 60, "variation d'un jour repérée");
  const st = ES.rankUniverse([Object.assign(mk('Z', fm), { lastDay: '2026-09-01' }), mk('Y', fm)], c3, {
    today: '2026-10-18',
  });
  ok(
    /cours figé/.test(st.find((r) => r.key === 'Z').out.join()) && !st.find((r) => r.key === 'Y').out.length,
    'cours figé depuis plus de 7 jours : écarté'
  );
});
t('Les 3 des règles testées : filtres, une par secteur, raisons des écartées', () => {
  const r = (name, note, o) =>
    Object.assign(
      { key: name, name, note, out: [], acc: 'good', sc: 'strong', mom: 100, liq: 1e7, secEn: 'Energy' },
      o
    );
  const rows = [
    r('A', 95),
    r('B', 94),
    r('C', 93, { secEn: 'Industrials' }),
    r('D', 92, { sc: 'mid', secEn: 'Tech' }),
    r('E', 91, { mom: 900, secEn: 'Tech' }),
    r('F', 90, { secEn: 'Media' }),
    r('G', 89, { acc: null, secEn: 'Health' }),
    r('H', 88, { liq: 1e6, secEn: 'Health' }),
    r('I', 99, { out: ['x'] }),
    r('J', 80, { secEn: 'Utilities' }),
  ];
  const p = ES.pickThree(rows, { perSec: 1 });
  eq(p.picks.map((x) => x.key).join(), 'A,C,F', 'une par secteur, par note');
  // filtre 🎯 de la recherche : toutes celles qui réunissent toutes les règles, même au-delà de 2 par secteur
  ok(
    p.all.length === p.pool && p.all.length >= p.picks.length,
    'liste complète du 🎯 : ' + p.all.length + ' / ' + p.pool
  );
  eq(ES.pickThree([]).all, []);
  eq(
    ES.pickThree(rows)
      .picks.map((x) => x.key)
      .join(),
    'A,B,C',
    'par défaut : 2 sociétés par secteur au plus'
  );
  const w = {};
  p.rejected.forEach((x) => {
    w[x.r.key] = x.why;
  });
  ok(
    /même secteur/.test(w.B) &&
      /moyenne/.test(w.D) &&
      /200/.test(w.E) &&
      /comptes/.test(w.G) &&
      /M€/.test(w.H) &&
      /premières/.test(w.J) &&
      !w.I,
    JSON.stringify(w)
  );
  eq(ES.pickThree([]).picks.length, 0);
  const pn = ES.pickN(
    rows.map((x) => Object.assign({}, x, { ratio: x.key === 'C' ? 95 : 100 })),
    { near: true, n: 5 }
  );
  ok(pn.picks.length === 1 && pn.picks[0].key === 'C', '2 à 10 % sous le plus haut : ' + pn.picks.map((x) => x.key));
  ok(
    !ES.pickN(rows.map((x) => (x.key === 'A' ? Object.assign({}, x, { dj: 55 }) : x))).picks.some((x) => x.key === 'A'),
    "saut d'un jour : jamais proposé"
  );
  {
    const log = {
      '2026-W30': {
        date: '2026-07-20',
        b0: 100,
        b3: 105,
        b6: 110,
        items: [
          { key: 'A', p0: 10, p3: 12, p6: 13 },
          { key: 'B', p0: 20, p3: 18, p6: 22 },
        ],
      },
      '2026-W42': { date: '2026-10-12', b0: 110, items: [{ key: 'A', p0: 13 }] },
    };
    const tr = ES.pickTrack(log, { A: 14.3, B: 22 }, 121);
    ok(
      tr.m6.n === 2 &&
        tr.m6.avg === 20 &&
        tr.m6.bench === 10 &&
        tr.m6.beat === 50 &&
        tr.m3.avg === 5 &&
        tr.open.n === 1 &&
        tr.open.avg === 10 &&
        tr.open.bench === 10 &&
        tr.since === '2026-07-20',
      'suivi réel du 🎯 : moyennes à 3 et 6 mois, indice, part gagnante'
    );
  }
  {
    const rr = rows.map((x) =>
      x.key === 'A' ? Object.assign({}, x, { m10: -3.2 }) : Object.assign({}, x, { m10: 4 })
    );
    const pw = ES.pickN(rr, { n: 10 });
    const ia = pw.picks.findIndex((x) => x.key === 'A');
    ok(
      ia > -1 &&
        pw.picks[ia].pickWait &&
        pw.picks.slice(ia + 1).every((x) => x.pickTier > pw.picks[ia].pickTier || x.pickWait || x.pickHot) &&
        ES.pickEntry({ m10: -3.2 }).k === 'wait' &&
        ES.pickEntry({ m10: 4 }).k === 'buy',
      '⏸ sous la moyenne 10 semaines : placée après les autres du même palier, conseil « attendre »'
    );
  }
  {
    const mk = (k, pb, f9, extra) =>
      Object.assign({ key: k, name: k, liq: 2e6, pb, f9, out: [], mom: 5, sector: 'S' + k }, extra || {});
    const rr = [];
    for (let k = 0; k < 40; k++) rr.push(mk('X' + k, 3 + k / 10, 5));
    rr.push(
      mk('V1', 0.6, 8),
      mk('V2', 0.9, 9),
      mk('V3', 0.7, 6),
      mk('V4', 0.5, 8, { out: ['dernier exercice en perte'] }),
      mk('V5', 0.8, 8, { mom: -55 }),
      mk('V6', 0.8, 8, { out: ['cours parmi le tiers le plus faible du marché sur 12 mois'] })
    );
    const PV = ES.pickValue(rr),
      pv = PV.picks.map((x) => x.key);
    // liste complète (tuile « N valeurs ») : toutes celles qui passent, dans l'ordre du tri, sélection comprise
    ok(
      PV.all.length === PV.pool && PV.all.map((x) => x.key).join() === 'V2,V1,V6',
      '💎 liste complète : ' + PV.all.map((x) => x.key).join()
    );
    eq(ES.pickValue([]).all, []);
    ok(
      pv.join() === 'V2,V1,V6',
      "💎 valeur : prix bas, F-score ≥ 7 (le meilleur d'abord), sans perte ni chute de plus de 40 %, momentum faible accepté (" +
        pv.join() +
        ')'
    );
  }
  {
    const rr = [r('A', 95), r('B', 94), r('C', 93, { secEn: 'Industrials' }), r('F', 90, { secEn: 'Media' })];
    const ks = (q) =>
      ES.pickN(q, { n: 10 })
        .picks.map((x) => x.key)
        .join();
    const b = ks(
      rr.map((x) =>
        x.key === 'F' ? Object.assign({}, x, { bp: 2 }) : x.key === 'B' ? Object.assign({}, x, { vx: 1.8 }) : x
      )
    );
    const h = ks(
      rr.map((x) =>
        x.key === 'F' ? Object.assign({}, x, { bp: 2, vx: 1.8 }) : x.key === 'A' ? Object.assign({}, x, { vx: 1.8 }) : x
      )
    );
    ok(
      b === 'B,F,A,C' && h === 'F,A,B,C',
      '📣 bond sur gros volume : après 🔊, avant les autres ; 🔊 + 📣 en tête (' + b + ' / ' + h + ')'
    );
  }
  {
    const rr = [
      r('A', 95),
      r('B', 94, { secEn: 'Industrials' }),
      r('M', 70, { sc: 'mid', secEn: 'Media', bp: 1 }),
      r('L', 60, { mom: 40, secEn: 'Tech', bp: 3, m10: -2 }),
    ];
    const pk = ES.pickN(rr, { n: 10 }).picks,
      m = pk.find((x) => x.key === 'M'),
      l = pk.find((x) => x.key === 'L');
    ok(
      pk[0].key === 'M' &&
        m.pickTier === 0 &&
        m.pickPromo &&
        /repêchée/.test(m.pickWhy) &&
        l.pickTier === 1 &&
        !l.pickPromo,
      '📣 repêche la règle assouplie, sauf sous la moyenne 10 semaines (' +
        pk.map((x) => x.key + x.pickTier).join() +
        ')'
    );
  }
  {
    // 📣 place réservée (27/10/2026) : 1 sur 5, 2 sur 10, aucune sur 3 ; le 🎯 suivant si le 📣 manque ou a une note trop basse
    const S = [
      'Energy',
      'Tech',
      'Media',
      'Health',
      'Utilities',
      'Industrials',
      'Materials',
      'Finance',
      'Retail',
      'Telecom',
    ];
    const base = S.map((sec, k) => r('T' + k, 95 - k, { secEn: sec, trend: 'up' }));
    const bd = r('BD', 75, { secEn: 'Leisure', trend: 'up', sc: 'mid', mom: 20, bh: 1 }),
      bl = r('BL', 60, { secEn: 'Travel', trend: 'up', sc: 'mid', mom: 20, bp: 2 }),
      down = r('DN', 99, { secEn: 'Food', trend: 'down', sc: 'mid', mom: 20, bh: 0 }),
      old = r('OL', 98, { secEn: 'Auto', trend: 'up', bh: 5, sc: 'mid', mom: 20 });
    const keys = (p) =>
      p.picks
        .map(function (x) {
          return x.key;
        })
        .join();
    const all = base.concat([bd, bl, down, old]);
    const p5 = ES.pickN(all, { n: 5 }),
      p5n = ES.pickN(all, { n: 5, bondNoteMin: 70 }),
      p5x = ES.pickN(base.concat([bl]), { n: 5, bondNoteMin: 70 }),
      p10 = ES.pickN(all, { n: 10 }),
      p3 = ES.pickN(all, { n: 3 });
    ok(
      keys(p5) === 'T0,T1,T2,T3,BL' &&
        p5.picks[4].pickBond &&
        /place réservée/.test(p5.picks[4].pickWhy) &&
        keys(p5n) === 'T0,T1,T2,T3,BD' &&
        keys(p5x) === 'T0,T1,T2,T3,T4' &&
        keys(p10) === 'T0,T1,T2,T3,T4,T5,T6,T7,BL,BD' &&
        keys(p3) === 'T0,T1,T2',
      '📣 place réservée : 4 🎯 + 1 📣, 8 + 2 sur 10, rien sur 3, pas de bond ancien ni sans tendance, le 🎯 suivant à défaut (' +
        keys(p5) +
        ' / ' +
        keys(p5n) +
        ' / ' +
        keys(p10) +
        ')'
    );
  }
  {
    const log = {
      w1: {
        date: '2026-01-05',
        b0: 100,
        b6: 110,
        items: [
          { key: 'A', p0: 10, p6: 15, hot: 1, bp: 1, wait: 0 },
          { key: 'B', p0: 10, p6: 9, hot: 0, bp: 0, wait: 1 },
          { key: 'C', p0: 10, p6: 12 },
        ],
      },
    };
    const sg = ES.signalTrack(log, {}, null, 1),
      by = {};
    sg.forEach((x) => {
      by[x.k] = x;
    });
    ok(
      by.hot.gap === 60 &&
        by.hot.ok === true &&
        by.wait.ok === true &&
        by.bp.yes.m6.n === 1 &&
        ES.signalTrack(log, {}, null, 30)[0].ok === null,
      'auto-contrôle des règles en réel : avec / sans, verdict seulement avec assez de lignes'
    );
    // place 📣 réservée (bd, notée depuis le 27/10/2026) : contrôlée comme les autres règles, verdict à 30 lignes
    log.w1.items[0].bd = 0; // noté 0 ou 1 depuis le 27/10/2026 ; les lignes d'avant (sans la marque) ne comptent d'aucun côté
    log.w1.items[1].bd = 0;
    log.w1.items[2].bd = 1;
    const bd = ES.signalTrack(log, {}, null, 1).find((x) => x.k === 'bd');
    ok(bd && bd.yes.m6.n === 1 && bd.no.m6.n === 2 && bd.yes.m6.avg === 20, 'place 📣 : lignes avec et sans');
    ok(
      ES.signalTrack(log, {}, null, 30).find((x) => x.k === 'bd').ok === null,
      'place 📣 : pas de verdict avant 30 lignes'
    );
    const snaps = [];
    for (let w = 0; w < 45; w++) {
      const it = {};
      for (let k = 0; k < 12; k++) {
        it['U' + k] = [0, 0, 3, 0];
        it['D' + k] = [0, 0, 0, 3];
      }
      snaps.push({ date: '2026-w' + w, items: it });
    }
    let sd = 7;
    const rnd = () => {
      sd = (sd * 16807) % 2147483647;
      return sd / 2147483647;
    };
    const rt = ES.revisionTest(snaps, (sym) => (sym[0] === 'U' ? 0.03 : -0.01) + (rnd() - 0.5) * 0.2),
      rt0 = ES.revisionTest(snaps.slice(0, 20), () => 0.01);
    ok(
      rt.ready && rt.verdict === 'confirmee' && rt.gap > 2 && rt0.verdict === 'attente' && rt0.weeks === 20,
      "révisions d'analystes : test automatique, verdict après 39 semaines (" + rt.gap + ', t ' + rt.t + ')'
    );
  }
  {
    const W = [];
    for (let k = 0; k < 70; k++) W.push(100 + k * 0.3);
    W[66] = W[65] * 1.12;
    for (let k = 67; k < 70; k++) W[k] = W[66] * (1 + (k - 66) * 0.002);
    const V = [];
    for (let k = 0; k < 62; k++) V.push(1000);
    V[62 - 1 - 3] = 4000;
    const fb = ES.rankFeatures(null, W, V);
    ok(fb.bump === 3, 'bond sur gros volume repéré il y a 3 semaines (' + fb.bump + ')');
    // 📣 au plus haut de l'année (affichage) : même bond sur 2,5 fois le volume ; rien sous un ancien plus haut ni sur 1,5 fois
    const V25 = V.slice(),
      V15 = V.slice(),
      Wlow = W.slice();
    V25[62 - 1 - 3] = 2500;
    V15[62 - 1 - 3] = 1500;
    Wlow[30] = 150;
    const a = ES.rankFeatures(null, W, V25),
      b = ES.rankFeatures(null, Wlow, V25),
      c = ES.rankFeatures(null, W, V15);
    ok(
      a.bumpHi === 3 && a.bump == null && fb.bumpHi === 3 && b.bumpHi == null && c.bumpHi == null,
      "📣 bond au plus haut de l'année sur 2,5 fois le volume repéré (" +
        a.bumpHi +
        '), pas sous un ancien plus haut ni sur 1,5 fois'
    );
  }
  {
    // 🚩 drapeau cassé par un 📣 : mât de +40 % en 8 semaines, 3 semaines de repos (repli de 8 % au plus), bond il y a 1 semaine
    const mk = (o) => {
      const W = [];
      for (let k = 0; k < 70; k++) W.push(100 * Math.pow(1.002, k));
      const base = W[56],
        top = base * 1.4;
      for (let j = 0; j < 8; j++) W[57 + j] = base * (1 + (0.4 * (j + 1)) / 8);
      W[65] = top * 0.95;
      W[66] = top * (o.deep ? 0.75 : 0.92);
      W[67] = top * 0.96;
      W[68] = top * 1.1;
      W[69] = top * 1.12;
      if (o.down) for (let k = 20; k < 57; k++) W[k] = 400 - k * 4; // longue baisse avant : pas en tendance la semaine du bond
      const V = [];
      for (let k = 0; k < 62; k++) V.push(1000);
      V[60] = o.vol || 3500;
      return [W, V];
    };
    const [W, V] = mk({}),
      f1 = ES.rankFeatures(null, W, V);
    ok(
      f1.flagB === 1 && ES.flagBond(W, V) === 1,
      '🚩 drapeau cassé par un bond sur 3,5 fois le volume : repéré il y a 1 semaine'
    );
    ok(
      ES.flagBond.apply(null, mk({ vol: 1200 })) == null &&
        ES.flagBond.apply(null, mk({ deep: true })) == null &&
        ES.flagBond.apply(null, mk({ down: true })) == null &&
        ES.flagBond(W.slice(0, 60), V.slice(0, 52)) == null &&
        ES.flagBond(
          W.concat([W[69], W[69], W[69], W[69], W[69], W[69], W[69], W[69]]),
          V.concat([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000])
        ) == null,
      '🚩 pas de drapeau : bond sur 1,2 fois le volume, repli de 25 %, pas en tendance, historique court, bond de plus de 8 semaines'
    );
  }
  {
    // 📣 bond du jour : +9 % sur 6 fois le volume des 50 séances précédentes, en tendance
    const D = [];
    for (let k = 0; k < 257; k++) D.push(100 * Math.pow(1.0015, k));
    const V = [];
    for (let k = 0; k < 60; k++) V.push(1000 + (k % 7) * 10);
    const mk = (o) => {
      const d = D.slice(),
        v = V.slice(),
        i = o.yday ? 2 : 1;
      d[257 - i] = d[257 - i - 1] * (o.pct || 1.09);
      if (o.yday) d[256] = d[255] * 1.002;
      v[60 - i] = (o.vx || 6) * 1030;
      if (o.down) for (let k = 0; k < 250; k++) d[k] = 400 - k;
      return [d, v];
    };
    const [d0, v0] = mk({}),
      inf = ES.dayBondInfo(d0, v0);
    ok(
      ES.dayBond(d0, v0) === 0 &&
        inf.pct === 9 &&
        inf.vx >= 5.9 &&
        inf.vx <= 6.1 &&
        ES.rankFeatures(d0, null, null, v0).dayBond === 0,
      '📣 bond du jour : +9 % sur 6 fois le volume repéré le soir même (' + JSON.stringify(inf) + ')'
    );
    // distance au plus bas d'un an : clôture du bond sur la plus basse des 252 dernières clôtures (information de l'email, 05/11/2026)
    const lo252 = Math.min.apply(null, d0.slice(257 - 252));
    ok(
      inf.lo === Math.round((d0[256] / lo252 - 1) * 100) &&
        inf.lo === 59 &&
        ES.rankFeatures(d0, null, null, v0).dayBondLo === 59 &&
        ES.dayBondInfo.apply(null, mk({ yday: true })).lo ===
          Math.round(
            (mk({ yday: true })[0][255] / Math.min.apply(null, mk({ yday: true })[0].slice(4, 256)) - 1) * 100
          ),
      "📣 bond du jour : distance au plus bas d'un an (+" + inf.lo + ' %), la veille comprise'
    );
    ok(
      ES.dayBond.apply(null, mk({ yday: true })) === 1 &&
        ES.dayBond.apply(null, mk({ vx: 4.5 })) == null &&
        ES.dayBond.apply(null, mk({ vx: 5.2 })) === 0 &&
        ES.dayBond.apply(null, mk({ vx: 3.5 })) == null &&
        ES.dayBond.apply(null, mk({ pct: 1.07 })) == null &&
        ES.dayBond.apply(null, mk({ down: true })) == null &&
        ES.dayBond(d0, v0.slice(0, 30)) == null &&
        ES.dayBond(d0, null) == null &&
        ES.dayBond(d0.slice(-150), v0) == null,
      '📣 bond du jour : la veille repérée ; sur 5,2 fois le volume aussi, pas sur 4,5 fois (seuil revenu à 5 fois le 22/11/2026) ni 3,5 fois, à +7 %, ' +
        'hors tendance, sans 40 volumes ni 200 cours'
    );
    const cfg = { rank: { selMin: 70 } },
      base = {
        key: 'A',
        dayBond: 0,
        trend: 'up',
        acc: 'good',
        out: [],
        pea: true,
        mom: 0.8,
        turnoverEur: 5e6,
        note: 80,
      };
    const al = ES.dayBondAlerts(
      [
        base,
        Object.assign({}, base, { key: 'B', note: 90 }),
        Object.assign({}, base, { key: 'C', pea: false }),
        Object.assign({}, base, { key: 'D', acc: 'mixed' }),
        Object.assign({}, base, { key: 'E', turnoverEur: 2e6 }),
        Object.assign({}, base, { key: 'F', note: 60 }),
        Object.assign({}, base, { key: 'G', vola: 85 }),
        Object.assign({}, base, { key: 'H', mom: 2.5 }),
        Object.assign({}, base, { key: 'I', dayBond: null }),
        Object.assign({}, base, { key: 'J', short: { pct: 1.2, cc: 'FR' } }),
        Object.assign({}, base, { key: 'K', out: ['écartée : comptes'] }),
      ],
      cfg
    );
    ok(
      al.map((x) => x.key).join(',') === 'B,A',
      "📣 bond du jour : alerte aux conditions de la place 📣 seulement, meilleure note d'abord (" +
        al.map((x) => x.key).join(',') +
        ')'
    );
  }
  const pvw = ES.pickN(rows.map((x) => (x.key === 'A' ? Object.assign({}, x, { vo: 85 }) : x)));
  ok(
    !pvw.picks.some((x) => x.key === 'A') && pvw.rejected.some((x) => x.r.key === 'A' && /très volatil/.test(x.why)),
    '⚡ cours très volatil (≥ 80 %/an) : jamais proposé, raison donnée'
  );
  ok(
    ES.pickN(rows.map((x) => (x.key === 'A' ? Object.assign({}, x, { vo: 60 }) : x))).picks.some((x) => x.key === 'A'),
    'volatilité de 60 %/an : acceptée'
  );
  const psh = ES.pickN(rows.map((x) => (x.key === 'A' ? Object.assign({}, x, { sh: 1.4, shn: 2, shc: 'FR' }) : x)));
  ok(
    !psh.picks.some((x) => x.key === 'A') &&
      psh.rejected.some((x) => x.r.key === 'A' && /vendu à découvert/.test(x.why)),
    '🐻 vendue à découvert (AMF) : jamais proposée, raison donnée'
  );
  ok(
    ES.pickN(rows.map((x) => (x.key === 'A' ? Object.assign({}, x, { sh: 1.4, shn: 2, shc: 'GB' }) : x))).picks.some(
      (x) => x.key === 'A'
    ),
    '🐻 vendue à découvert à Londres : seulement signalée'
  );
  ok(
    ES.pickN(rows.map((x) => (x.key === 'A' ? Object.assign({}, x, { sh: 0.3, shc: 'FR' }) : x))).picks.some(
      (x) => x.key === 'A'
    ),
    'position sous 0,5 % : ignorée'
  );
  {
    const calm = [];
    for (let k = 0; k < 60; k++) calm.push(100 * Math.pow(1.01, k));
    const wild = calm.map((v, k) => v * (k % 2 ? 1.25 : 0.8));
    const fc = ES.rankFeatures(null, calm),
      fw = ES.rankFeatures(null, wild);
    ok(
      fc.vol52 != null && fc.vol52 < 0.05 && fw.vol52 > ES.VOL_WILD,
      'volatilité sur 52 semaines calculée (calme ' +
        (fc.vol52 * 100).toFixed(1) +
        ' %, agitée ' +
        Math.round(fw.vol52 * 100) +
        ' %)'
    );
  }
  const pv = ES.pickThree(
    rows.map((x) => (x.key === 'J' ? Object.assign({}, x, { vx: 1.8 }) : x)),
    { perSec: 1 }
  );
  eq(pv.picks.map((x) => x.key).join(), 'J,A,C', "volumes en hausse d'abord, puis la note");
  const p10 = ES.pickN(rows, { n: 10 });
  ok(
    p10.picks.length >= 6 &&
      p10.picks[0].pickTier === 0 &&
      p10.picks.some((x) => x.key === 'D' && x.pickTier === 1) &&
      p10.picks.some((x) => x.key === 'G' && x.pickTier === 2),
    p10.picks.map((x) => x.key + x.pickTier).join()
  );
  ok(
    p10.picks.some((x) => /2e société/.test(x.pickWhy)) && !p10.picks.some((x) => x.key === 'E' || x.key === 'I'),
    'paliers et 2e du secteur, jamais les exclues'
  );
});
t('Graphiques : toujours un support et une résistance', () => {
  const up = Array.from({ length: 80 }, (_, k) => [
    '2026-01-' + String(k).padStart(3, '0'),
    null,
    null,
    null,
    10 + k * 0.1,
  ]);
  const c1 = ES.completeLevels(null, up),
    c2 = ES.completeLevels({ supports: [{ price: 12, kind: 'pivot' }], resistances: [] }, up);
  ok(
    c1.supports[0].price === 10 &&
      c1.supports[0].kind === 'low52' &&
      Math.abs(c1.resistances[0].price - 17.9) < 1e-9 &&
      c1.resistances[0].kind === 'high52' &&
      c2.supports[0].price === 12 &&
      c2.resistances.length === 1 &&
      ES.completeLevels(null, up.slice(0, 5)) === null,
    "plus bas / plus haut de l'année à défaut de niveau marqué"
  );
});
t('Classement : étude de contrôle (groupes, horizons, pas de regard vers le futur)', () => {
  const nW = 160,
    dates = Array.from({ length: nW }, (_, k) => ES.addDays('2023-01-06', 7 * k)),
    series = {};
  // 150 sociétés : la moitié avec une tendance persistante, l'autre avec une baisse ; bruit identique
  for (let s = 0; s < 150; s++) {
    const drift = s % 2 ? 0.006 : -0.004;
    series['S' + s] = dates.map((_, k) => 20 * Math.exp(drift * k + 0.03 * Math.sin(k * 0.7 + s)));
  }
  const st = ES.factorStudy(dates, series, {
    insiders: { S1: [dates[70], dates[120]] },
    accounts: { S2: [{ from: dates[60], key: 'bad' }] },
  });
  ok(st.weeks > 50 && st.h13 && st.h26, 'semaines : ' + st.weeks);
  ok(st.h26.momTop.mean > 0 && st.h26.momLow.mean < 0 && st.h26.rankTop.mean > 0, 'tendance persistante détectée');
  ok(st.h13.ins.n > 0 && st.h13.accBad.n > 0, 'achats et comptes datés pris en compte');
  ok(st.groups.length === ES.FACTOR_GROUPS.length);
  // les séries coupées donnent les mêmes relevés sur la partie commune (aucune donnée future dans les repères)
  const cut = {};
  Object.keys(series).forEach((k) => {
    cut[k] = series[k].slice(0, 120);
  });
  const st2 = ES.factorStudy(dates.slice(0, 120), cut, {});
  ok(st2.weeks < st.weeks && st2.h13.momTop.n > 0);
});

t('Trend Template de Minervini et psychologie du marché (ampleur, régimes)', () => {
  const up = Array.from({ length: 260 }, (_, k) => 100 * Math.exp(k * 0.003));
  eq(ES.trendTemplate(up).ok, true);
  eq(ES.trendTemplate(up.slice().reverse()).n, 0);
  eq(ES.trendTemplate(up.slice(0, 100)), null, 'moins de 222 séances');
  const nW = 160,
    dates = Array.from({ length: nW }, (_, k) => ES.addDays('2023-01-06', 7 * k)),
    series = {};
  // marché qui alterne : la moitié des semaines en baisse générale puis rebond
  for (let s = 0; s < 150; s++)
    series['S' + s] = dates.map((_, k) => 20 * Math.exp(0.3 * Math.sin(k / 12) + 0.02 * Math.sin(k + s)));
  const b = ES.marketBreadth(dates, series);
  ok(
    b && b.now && b.now.up >= 0 && b.now.up <= 100 && ['low', 'mid', 'high'].indexOf(b.now.regime) > -1,
    JSON.stringify(b && b.now)
  );
  ok(b.cuts[0] <= b.cuts[1] && b.hist.length > 10 && b.regimes.low && b.regimes.high);
  eq(ES.marketBreadth(dates.slice(0, 40), series), null, 'historique trop court');
  ok(typeof b.now.m52 === 'number', 'variation du marché sur un an : ' + b.now.m52);
  const crash = {};
  for (let s = 0; s < 150; s++) crash['S' + s] = dates.map((_, k) => 20 * Math.pow(0.993, k));
  ok(ES.marketBreadth(dates, crash).now.m52 < ES.MOM_CRASH_M52, 'baisse continue : alerte krach du momentum');
  // lundi soir (28/12/2026) : semaine en cours connue pour quelques titres seulement, aux cours figés (« au plus bas ») : écartée
  const mon = {},
    dm = dates.concat([ES.addDays(dates[nW - 1], 3)]);
  for (let s = 0; s < 150; s++) mon['S' + s] = series['S' + s].concat([s < 120 ? null : series['S' + s][nW - 1]]);
  for (let s = 0; s < 30; s++) mon['F' + s] = dm.map(() => 5); // 30 titres aux cours figés, présents la semaine en cours
  const bm = ES.marketBreadth(dm, mon, { minCross: 25 }),
    b0 = ES.marketBreadth(dates, Object.assign({}, series, mon));
  eq(bm.now.date, dates[nW - 1], 'semaine en cours à peine couverte : dernière semaine complète gardée');
  eq(bm.now.n, 180);
  ok(bm.now.lo < 25 && bm.to === dates[nW - 1], 'pas de fausse panique : ' + bm.now.lo + ' %');
  ok(b0 && b0.now.date === dates[nW - 1], 'semaines toutes couvertes : rien d’écarté');
  eq(
    ES.marketBreadth(dates, crash).now.m52,
    ES.marketBreadth(
      dates.concat(['2026-12-28']),
      (() => {
        const c = {};
        Object.keys(crash).forEach((k, i) => (c[k] = crash[k].concat([i < 5 ? 20 : null])));
        return c;
      })(),
      { minCross: 5 }
    ).now.m52,
    'variation sur un an à la date de la dernière semaine gardée'
  );
});

t('Agenda des résultats : semaines du lundi au dimanche, publications récentes, une ligne par société', () => {
  // mardi 20 octobre 2026 : la semaine en cours va du lundi 19 au dimanche 25
  const A = ES.earningsAgenda(
    [
      { key: 'A', name: 'A', tag: '📌', ne: '2026-10-22', ls: ['2026-07-20', 3] },
      { key: 'B', name: 'B', tag: '🎯', ne: '2026-10-28', ls: ['2026-10-15', -4.2], sr: [3, 8] },
      { key: 'A', name: 'A bis', tag: '🎯', ne: '2026-10-21' }, // doublon : la première étiquette compte
      { key: 'C', name: 'C', tag: '💎', ne: '2026-12-31' }, // au-delà de 6 semaines
      { key: 'D', name: 'D', tag: '💎', ne: '2026-10-19' }, // déjà passée
      { key: 'E', name: 'E', tag: '🎯', ne: '2026-10-20', ls: ['2026-10-01', null] },
      { key: 'F', name: 'F', tag: '💎', ne: 'bientôt' }, // date illisible
    ],
    '2026-10-20'
  );
  const w0 = A.weeks[0] || { items: [] };
  ok(
    A.weeks.length === 2 &&
      w0.k === 0 &&
      w0.from === '2026-10-19' &&
      w0.to === '2026-10-25' &&
      w0.items.map((x) => x.key).join() === 'E,A' &&
      w0.items[1].tag === '📌' &&
      A.weeks[1].k === 1 &&
      A.weeks[1].items[0].key === 'B' &&
      A.thisWeek === 2 &&
      A.n === 3,
    JSON.stringify(A.weeks)
  );
  ok(A.recent.length === 1 && A.recent[0].key === 'B', 'publiées depuis 14 jours, surprise connue');
  ok(ES.earningsAgenda([], null).n === 0 && ES.earningsAgenda(null, '2026-10-20').weeks.length === 0, 'sans données');
  // dimanche : la semaine en cours est celle qui s'achève, lundi suivant = semaine prochaine
  const S0 = ES.earningsAgenda([{ key: 'X', ne: '2026-10-26' }], '2026-10-25');
  ok(S0.weeks[0].k === 1 && S0.thisWeek === 0, JSON.stringify(S0));
});

t('Deuxième passe du stress test (23/10/2026) : date du calcul après minuit, entrées nulles', () => {
  // départ retardé par GitHub : un calcul fini après minuit reste daté de la séance de la veille (jusqu'à 6 h, heure de Paris)
  eq(ES.parisDay(new Date('2026-10-23T21:59:00Z')), '2026-10-23', 'vendredi 23 h 59 (heure d’été)');
  eq(ES.parisDay(new Date('2026-10-23T22:30:00Z')), '2026-10-23', 'samedi 0 h 30 : séance du vendredi');
  eq(ES.parisDay(new Date('2026-10-24T04:00:00Z')), '2026-10-24', 'samedi 6 h');
  eq(ES.parisDay(new Date('2026-10-27T04:59:00Z')), '2026-10-26', 'heure d’hiver : 5 h 59');
  eq(ES.parisDay(new Date('2027-01-01T03:00:00Z')), '2026-12-31', 'nouvel an');
  // listes avec des trous : jamais d'exception (les appelants filtrent déjà, défense en profondeur)
  eq(ES.normalizeSeries(null).length, 0);
  eq(ES.adjustedSeries(null, null).length, 0);
  ok(ES.pickN([null], { n: 10 }).picks.length === 0 && ES.pickValue([null], { n: 2 }).picks.length === 0);
  eq(ES.activeTx([null, { status: 'annulee' }, { status: 'ok' }]).length, 1);
});
t("Plan d'entrée et niveaux : cas limites trouvés par le stress test du 22/10/2026", () => {
  const days = (n) => {
    const o = [];
    let d = '2025-08-01';
    while (o.length < n) {
      const w = new Date(d + 'T12:00:00Z').getUTCDay();
      if (w && w < 6) o.push(d);
      d = ES.addDays(d, 1);
    }
    return o;
  };
  const d = days(260);
  // chute ÷10 il y a 30 séances, puis légère reprise : jamais « au plus haut de l'année », plan suspendu
  const c = d.map((x, i) =>
    i < 230 ? 10 + (i % 5) * 0.1 : i <= 240 ? 1.0 - (i - 230) * 0.01 : 0.9 + (i - 240) * 0.0075
  );
  const p1 = ES.entryPlan(d.map((x, i) => [x, null, null, null, +c[i].toFixed(4), null]));
  eq(p1.verdict, 'avoid', 'saut de cours récent : plan suspendu');
  ok(/plan suspendu/.test(p1.label), p1.label);
  // plus bas du jour aberrant (0,001) : pas de support absurde, stop positif, objectif au-dessus de l'entrée
  const rows = d.map((x, i) => {
    const cl = +(20 + 3 * Math.sin(i / 9) + i * 0.01).toFixed(3);
    return [x, cl, +(cl * 1.01).toFixed(3), +(cl * 0.99).toFixed(3), cl, 1000];
  });
  rows[255] = [rows[255][0], rows[255][1], rows[255][2], 0.001, rows[255][4], 1000];
  const lv = ES.supportResistance(rows);
  ok(lv.supports.length && lv.supports.every((x) => x.price > 10), JSON.stringify(lv.supports));
  const p2 = ES.entryPlan(rows, { levels: lv });
  ok(
    [p2.primary, p2.alt].filter(Boolean).every((x) => x.stop > 0 && x.target > x.entry),
    JSON.stringify([p2.primary, p2.alt])
  );
  // cours figé : RSI neutre (50), pas « surachat »
  const o = ES.oscillators(d.map((x) => [x, null, null, null, 10, null]));
  ok(o.rsi === 50 && o.zone === 'neutre', JSON.stringify({ rsi: o.rsi, zone: o.zone }));
  // surprise du bénéfice : consensus quasi nul → rien ; bornée à ±500 %
  eq(ES.surprise(0.02, 0.0001), null, 'consensus quasi nul');
  eq(ES.surprise(3, 1), 200);
  eq(ES.surprise(100, 1), 500, 'bornée');
  // convergence : figure inconnue → inconnu, pas d'exception
  const cv = ES.convergence({ plan: { verdict: 'waitSupport', wedge: { type: 'inconnu', key: 'inconnu' } } });
  eq(cv.items[4].ok, null, 'figure inconnue');
  // comptes : champ à null = absent, pas zéro
  const y = (dt, x) =>
    Object.assign(
      {
        date: dt,
        revenue: 100,
        netIncome: 10,
        totalAssets: 200,
        currentAssets: 80,
        currentLiabilities: 40,
        equity: 100,
      },
      x
    );
  const a1 = ES.accountsAnalysis({ years: [y('2024-12-31', { shares: 10 }), y('2025-12-31', { shares: null })] });
  const a2 = ES.accountsAnalysis({ years: [y('2024-12-31', { shares: 10 }), y('2025-12-31', {})] });
  eq(JSON.stringify(a1.fscore), JSON.stringify(a2.fscore), 'null comme absent');
});

t('Thermomètre de panique : seuil selon la part habituelle, hystérésis, données manquantes', () => {
  const hist = (vals) => vals.map((v, k) => ['2026-01-' + String(k + 1).padStart(2, '0'), 50, 20, v]);
  // grandes sociétés : d'habitude 5 % → seuil 20 % (plancher), fin sous 10 %
  const big = hist([3, 4, 5, 5, 6, 7, 26.7]);
  eq(ES.panicState({ now: { lo: 26.7 }, hist: big }).on, true, '4/4/2025');
  eq(ES.panicState({ now: { lo: 20.5 }, hist: big }).cut, 20, 'plancher de 20 %');
  eq(ES.panicState({ now: { lo: 15 }, hist: big }).on, false, 'agité, pas une panique');
  eq(ES.panicState({ now: { lo: 15 }, hist: big }, true).on, true, 'reste allumée au-dessus de 10 %');
  eq(ES.panicState({ now: { lo: 9 }, hist: big }, true).on, false, "s'éteint sous 10 %");
  // toutes les sociétés cotées : d'habitude 12 % → seuil 27 % (les petites touchent plus souvent leur plus bas)
  const all = hist([10, 11, 12, 12, 13, 19.5, 31]);
  const pa = ES.panicState({ now: { lo: 19.5 }, hist: all });
  ok(pa.cut === 27 && pa.on === false, JSON.stringify(pa));
  // données absentes ou invalides : jamais allumée, jamais d'exception
  eq(ES.panicState(null).on, false);
  eq(ES.panicState({ now: { lo: null }, hist: big }).on, false);
  eq(ES.panicState({ now: { lo: 30 }, hist: [null, ['x', 1, 2, 'n.d.']] }).cut, 20, 'historique invalide : plancher');
});

t("Suivi réel : division ou regroupement d'actions depuis l'entrée, cours d'entrée corrigé", () => {
  eq(ES.splitBase(100, 50.5), 50.5, 'division par 2');
  eq(ES.splitBase(2, 20.4), 20.4, 'regroupement par 10');
  eq(ES.splitBase(100, 97), 100, 'dividende : cours noté gardé');
  eq(ES.splitBase(100, null), 100);
  eq(ES.splitBase(null, 50), null);
  // une ligne divisée par 2 (q = 50) et une ligne normale : la moyenne n'est plus faussée de −50 %
  const log = {
    '2026-W30': {
      date: '2026-07-20',
      b0: 100,
      b3: 103,
      items: [
        { key: 'A', p0: 100, p3: 52, q3: 50, hot: 1 },
        { key: 'B', p0: 10, p3: 11, hot: 0 },
      ],
    },
    '2026-W40': { date: '2026-10-01', b0: 100, items: [{ key: 'C', p0: 40, q: 20 }] },
  };
  const T = ES.pickTrack(log, { C: 21 }, 101);
  eq(T.m3.avg, 7, '(+4 % + 10 %) / 2');
  eq(T.open.avg, 5, 'en cours : 21 / 20');
  const S = ES.signalTrack(log, { C: 21 }, 101, 1);
  eq(S[0].yes.m3.avg, 4, '🔊 : la ligne divisée compte +4 %, pas −48 %');
});

t('Page société : volumes des 5 dernières séances face aux 50 précédentes, séance la plus forte', () => {
  const dates = [],
    d = [],
    dv = [];
  for (let k = 0; k < 80; k++) {
    dates.push(ES.addDays('2026-07-01', k));
    d.push(100 + (k % 2));
  }
  for (let k = 0; k < 60; k++) dv.push(k === 30 ? 5000 : 1000);
  dv[59] = 3000; // dernière séance : 3 fois l'habitude
  dv[57] = null; // trou gardé
  const v = ES.volumeBrief(d, dv, dates);
  ok(v && v.bars.length === 60 && v.bars[59].date === dates[79], 'alignées par la fin sur les dates');
  // base : séances 5 à 54 des volumes (50 séances avant les 5 dernières), dont la séance à 5 000
  near(v.avg, (49 * 1000 + 5000) / 50, 1e-9, 'moyenne des 50 séances précédentes');
  eq(v.last.length, 5);
  eq(v.last[4].x, Math.round((3000 / v.avg) * 10) / 10, 'dernière séance face à la moyenne');
  eq(v.last[2].vol, null, 'trou');
  eq(v.r5, Math.round(((1000 * 3 + 3000) / 4 / v.avg) * 10) / 10, 'moyenne des 4 séances connues');
  eq(v.top.date, dates[50], 'séance la plus forte : la séance à 5 fois le volume');
  ok(v.top.x >= 4.9, 'face aux séances précédentes');
  near(v.last[4].chg, 101 / 100 - 1, 1e-9, 'variation du jour');
  eq(ES.volumeBrief(d, dv.slice(0, 8), dates), null, 'trop peu de séances');
  eq(ES.volumeBrief(d, null, dates), null);
  const dvx = dv.slice();
  dvx[58] = 1e300; // volume aberrant : écarté comme un trou
  eq(ES.volumeBrief(d, dvx, dates).last[3].vol, null, 'volume aberrant');
  eq(ES.volumeBrief(d, 'pas une liste', dates), null);
});

t(
  'Page société : prochains résultats annoncés, sinon estimés sur l’an dernier ; dernière publication et réaction du cours',
  () => {
    const dates = ['2026-10-29', '2026-10-30', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'],
      d = [100, 101, 102, 110, 111, 112];
    // date annoncée à venir
    let e = ES.earningsInfo('2027-02-12', ['2026-07-24', '2026-11-03'], '2026-11-05', d, dates);
    ok(e.next === '2027-02-12' && !e.est && e.days === 99 && e.last === '2026-11-03', JSON.stringify(e));
    near(e.react.pct, 111 / 102 - 1, 1e-9, 'veille (02/11) → lendemain (04/11)');
    ok(e.react.from === '2026-11-02' && e.react.to === '2026-11-04');
    // date annoncée hier : c'est la dernière publication ; la prochaine est estimée (février de l'an dernier + 52 semaines)
    e = ES.earningsInfo('2026-11-04', ['2025-11-05', '2026-02-19', '2026-07-24'], '2026-11-05', d, dates);
    ok(e.last === '2026-11-04' && e.est && e.next === ES.addDays('2026-02-19', 364), JSON.stringify(e));
    ok(e.react.from === '2026-11-03' && e.react.to === '2026-11-05', 'lendemain pas encore connu : dernière clôture');
    // la période de novembre est déjà publiée cette année : pas d'estimation au 04/11/2026
    ok(e.next !== ES.addDays('2025-11-05', 364));
    // aucune date
    e = ES.earningsInfo(null, [], '2026-11-05', d, dates);
    ok(e.next === null && e.last === null && !e.react);
    // publication ancienne mais de moins de 400 jours, hors des cours affichés : pas de réaction, estimation déjà passée
    e = ES.earningsInfo(null, ['2025-10-30'], '2026-11-05', d, dates);
    ok(e.last === '2025-10-30' && !e.react && e.next === null, JSON.stringify(e));
    // plus de 400 jours (Yahoo garde parfois des dates de 2013) : écartée, rien d'affiché
    e = ES.earningsInfo(null, ['2013-11-13', '2025-01-10'], '2026-11-05', d, dates);
    ok(e.last === null && e.next === null && e.past.length === 0, JSON.stringify(e));
    // données abîmées : dates impossibles, pas une liste, prochaine date illisible
    e = ES.earningsInfo('2026-02-30', ['2026-13-45', 5, null, '2026-07-24'], '2026-11-05', d, dates);
    ok(e.last === '2026-07-24' && e.past.length === 1 && e.next === null, JSON.stringify(e));
    ok(
      ES.earningsInfo('bientôt', 'texte', '2026-11-05').last === null &&
        ES.earningsInfo(null, { a: 1 }, '2026-11-05').next === null
    );
  }
);

/* ---------- 📟 Screener ProRealTime : mêmes décisions que le moteur ---------- */
t(
  '📟 screener ProRealTime (prorealtime/euro-signal-screener.txt) : mêmes 🎯, 📣 et règle assouplie que le moteur sur 1 200 tracés hebdomadaires',
  () => {
    const fs = require('fs');
    const path = require('path');
    const PB = require('./probuilder.js');
    const C = PB.compile(
      fs.readFileSync(path.join(__dirname, '..', 'prorealtime', 'euro-signal-screener.txt'), 'utf8')
    );
    eq(
      C.screener.cols.map((c) => c.name),
      ['Ordre', 'Type', '12 mois %'],
      'colonnes (3 critères : le maximum de toutes les versions de ProRealTime)'
    );
    // tracés reproductibles : tendance de −40 % à +250 % par an partie d'une semaine au hasard, volatilité de 10 à 110 %/an,
    // volumes de toutes tailles, parfois en hausse sur 10 semaines, bond éventuel (+5 à +20 % sur 1,5 à 5 fois le volume),
    // saut anormal de temps en temps (regroupement non ajusté) ; puis 400 tracés calmes avec un bond récent, pour le repêchage par
    // le 📣 : 200 de pente moyenne (+15 à +60 % par an), 200 qui ralentissent sur les 6 derniers mois (+30 à +100 % puis 0 à +50 %)
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const N = 90,
      sma = (a, n) => a.slice(-n).reduce((x, y) => x + y, 0) / n;
    let nT = 0,
      nC = 0,
      nB = 0,
      nP = 0,
      nA = 0;
    const bad = [];
    for (let k = 0; k < 1200; k++) {
      const fam = k < 800 ? 0 : k < 1000 ? 1 : 2,
        A = fam === 0 ? -0.4 + 2.9 * rnd() : fam === 1 ? 0.15 + 0.45 * rnd() : 0.3 + 0.7 * rnd(),
        A2 = fam === 2 ? 0.5 * rnd() : A,
        sw = (fam ? 0.1 + 0.15 * rnd() : 0.1 + 1.0 * rnd()) / Math.sqrt(52),
        s0 = Math.floor(60 * rnd());
      const g1 = Math.log(1 + A) / 52,
        g2 = Math.log(1 + A2) / 52,
        g0 = (rnd() - 0.5) * 0.01,
        P0 = 5 + 95 * rnd(),
        Vb = Math.exp(Math.log(2e5) + rnd() * Math.log(15));
      const bw = fam || rnd() < 0.6 ? N - 1 - Math.floor(10 * rnd()) : -1,
        jw = rnd() < 0.03 ? N - 1 - Math.floor(50 * rnd()) : -1,
        hot = rnd() < 0.4 ? 1.2 + 1.3 * rnd() : 1;
      const W = [P0],
        V = [Vb];
      for (let i = 1; i < N; i++) {
        const g = i < s0 ? g0 : i >= N - 26 ? g2 : g1;
        let r = Math.min(Math.max(Math.exp(g + sw * gauss()) - 1, -0.4), 0.6);
        let v = Vb * Math.exp(0.3 * gauss()) * (i >= N - 10 ? hot : 1);
        if (i === bw) {
          r = 0.05 + 0.15 * rnd();
          v *= [1.5, 2.2, 3.5, 5][Math.floor(4 * rnd())];
        }
        if (i === jw) r = -0.7;
        W.push(W[i - 1] * (1 + r));
        V.push(v);
      }
      const o = PB.run(C, { close: W, volume: V }),
        v = o.vars;
      // à quelques millièmes d'un seuil, les arrondis de la page (12 mois et volatilité en %, volumes au dixième) peuvent trancher
      // autrement : tracé écarté
      if (
        [
          [v.MOM12, 0.6, 0.001],
          [v.MOM12, 0.3, 0.001],
          [v.MOM12, 2, 0.001],
          [v.VOL52, 0.8, 0.006],
          [v.VX, 1.45, 0.002],
          [W[N - 1] / v.MM10, 1, 0.0006],
        ].some((e) => Math.abs(e[0] - e[1]) < e[2])
      )
        continue;
      // la même société vue par le moteur (cours hebdomadaires seuls, comptes solides ; liquidité calculée comme le screener)
      const f = ES.rankFeatures([], W, V),
        out = [];
      if (f.jump) out.push('saut de cours anormal');
      if (v.RANG12 < 0.3333) out.push('cours parmi le tiers le plus faible du marché sur 12 mois');
      const row = {
        key: 'S' + k,
        sym: 'S' + k,
        sector: 'X',
        acc: 'good',
        note: 70,
        out,
        liq: (W[N - 1] * sma(V, 13)) / 5,
        trend: f.trend,
        mom: f.mom != null ? +(f.mom * 100).toFixed(1) : null,
        sc: (ES.slopeClass(f.slope, f.trend) || {}).key || null,
        vx: f.volx,
        vo: f.vol52 != null ? Math.round(f.vol52 * 100) : undefined,
        m10: f.sma50 > 0 ? Math.round((f.last / f.sma50 - 1) * 1000) / 10 : undefined,
        bp: f.bump != null ? f.bump : undefined,
        bh: f.bumpHi != null ? f.bumpHi : undefined,
      };
      const pk = ES.pickThree([row], { n: 1, bond: 1 });
      const esC = pk.all.length === 1,
        esB = pk.picks.some((p) => p.pickBond),
        esA = pk.pools[1] === 1, // palier 1 non repêché : règle assouplie
        prC = !!o.ok && (o.Type === 1 || o.Type === 3),
        prB = !!o.ok && (o.Type === 2 || o.Type === 3),
        prA = !!o.ok && (o.Type === 4 || (o.Type === 2 && !!v.ASSOUPLI));
      nT++;
      nC += esC;
      nB += esB;
      nA += esA;
      nP += esC && (row.sc === 'mid' || row.mom < 60);
      if (esC !== prC || esB !== prB || esA !== prA)
        bad.push(`tracé ${k} : 🎯 ${esC}/${prC}, 📣 ${esB}/${prB}, assouplie ${esA}/${prA}`);
      // ordre : dizaines de milliers = 2 cible, 1 bond seul, 0 règle assouplie ; milliers = 2 × 🔊 + 📣 (priorité de la page), centaines = au-dessus de la
      // moyenne 10 semaines
      if (o.ok) {
        const pri = 2 * (row.vx >= 1.5 ? 1 : 0) + (row.bp != null ? 1 : 0);
        if (
          Math.floor(o.Ordre / 10000) !== (prC ? 2 : prB ? 1 : 0) ||
          Math.floor((o.Ordre % 10000) / 1000) !== pri ||
          Math.floor((o.Ordre % 1000) / 100) !== (row.m10 >= 0 ? 1 : 0)
        )
          bad.push(`tracé ${k} : ordre ${o.Ordre}, priorité ${pri}`);
      }
    }
    ok(
      nT >= 1160 && nC >= 100 && nB >= 30 && nP >= 20 && nA >= 30,
      `échantillon trop pauvre : ${nT} tracés, ${nC} 🎯 dont ${nP} repêchées, ${nB} 📣, ${nA} assouplies`
    );
    ok(!bad.length, bad.slice(0, 3).join(' ; '));
  }
);

t(
  '📟 diagnostic ProRealTime (prorealtime/euro-signal-diagnostic.txt) : points de chaque règle, 12 mois et pente 6 mois de la page',
  () => {
    const fs = require('fs');
    const path = require('path');
    const PB = require('./probuilder.js');
    const D = PB.compile(
      fs.readFileSync(path.join(__dirname, '..', 'prorealtime', 'euro-signal-diagnostic.txt'), 'utf8')
    );
    const S = PB.compile(
      fs.readFileSync(path.join(__dirname, '..', 'prorealtime', 'euro-signal-screener.txt'), 'utf8')
    );
    // tracé de cible : +1,7 % par semaine (pente forte, +100 % environ sur 12 mois), calme, 1 M de titres par semaine à 20 € et plus
    const W = [],
      V = [];
    for (let i = 0; i < 70; i++) {
      W.push(20 * Math.pow(1.017, i) * (1 + 0.01 * Math.sin(i / 3)));
      V.push(1e6 * (1 + 0.2 * Math.cos(i)));
    }
    const o = PB.run(D, { close: W, volume: V }),
      f = ES.rankFeatures([], W, V);
    ok(o.ok, 'toutes les sociétés de la liste sont affichées');
    eq(o['Contrôle'], 511, 'toutes les règles');
    ok(PB.run(S, { close: W, volume: V }).ok, 'le screener la retient aussi');
    eq(o['12 mois %'], Math.round(f.mom * 100), '12 mois');
    eq(o['Pente 6 mois %'], Math.round((Math.sqrt(1 + f.slope) - 1) * 100), 'pente 6 mois (slope6 de la page)');
    // même tracé, 100 fois moins échangé : seuls les 128 points de la liquidité manquent ; très agité : les 32 de la volatilité ;
    // trop court : les 256 de l'historique, toujours affiché
    eq(PB.run(D, { close: W, volume: V.map((v) => v / 100) })['Contrôle'], 383, 'liquidité');
    const wild = W.map((c, i) => c * (i % 2 ? 1.25 : 0.8));
    eq(Math.floor(PB.run(D, { close: wild, volume: V })['Contrôle'] / 32) % 2, 0, 'volatilité');
    const short = PB.run(D, { close: W.slice(-40), volume: V.slice(-40) });
    ok(short.ok && short['Contrôle'] < 256, 'historique court');
  }
);

console.log(results.join('\n'));
console.log('\n' + pass + ' réussis, ' + fail + ' échoués');
process.exit(fail ? 1 : 0);
