/* Euro Signal — moteur de calcul (fonctions pures, sans accès réseau ni DOM).
 * Testé avec Node (tests.js) puis intégré tel quel dans la page HTML.
 * Conventions :
 *  - dates ISO "AAAA-MM-JJ" (UTC, sans fuseau) ; heures "HH:MM" séparées.
 *  - pourcentages exprimés en points (12.5 = 12,5 %).
 *  - une valeur inconnue vaut null : jamais 0, jamais "vrai" par défaut.
 */
(function (root) {
  'use strict';
  var ES = {};
  ES.ENGINE_VERSION = '1.0.0';

  /* ============================== Dates ============================== */
  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }
  function toDate(iso) {
    var p = iso.split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }
  ES.isoDate = function (d) {
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  };
  function mk(y, mo, d) {
    if (!(y > 1900 && y < 2200) || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCMonth() !== mo - 1) return null; // 31 février, etc.
    return ES.isoDate(dt);
  }
  /** Interprète AAAA-MM-JJ, JJ/MM/AAAA, JJ.MM.AAAA, AAAAMMJJ. Les formats ambigus M/J/A ne sont pas acceptés. */
  ES.parseDate = function (v) {
    if (v == null) return null;
    var s = String(v).trim(),
      m;
    if (!s) return null;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return mk(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/))) return mk(+m[3], +m[2], +m[1]);
    if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return mk(+m[1], +m[2], +m[3]);
    return null;
  };
  /** Date + heure éventuelle, avec la précision réellement connue. */
  ES.parseDateTime = function (v) {
    var d = ES.parseDate(v);
    if (!d) return null;
    var m = String(v).match(/[ T](\d{1,2}):(\d{2})/);
    if (m && +m[1] < 24 && +m[2] < 60) return { date: d, time: pad(+m[1]) + ':' + m[2], precision: 'minute' };
    return { date: d, time: null, precision: 'jour' };
  };
  ES.addDays = function (iso, n) {
    var d = toDate(iso);
    d.setUTCDate(d.getUTCDate() + n);
    return ES.isoDate(d);
  };
  /** Mois calendaires : 31 mai - 3 mois = 28/29 février (jour borné à la fin du mois). */
  ES.addMonths = function (iso, n) {
    var p = iso.split('-'),
      y = +p[0],
      m = +p[1] - 1 + n,
      d = +p[2];
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return ES.isoDate(new Date(Date.UTC(y, m, Math.min(d, last))));
  };
  ES.daysBetween = function (a, b) {
    return Math.round((toDate(b) - toDate(a)) / 864e5);
  };
  /** Jours ouvrés (lundi-vendredi) strictement après a et jusqu'à b inclus. Les jours fériés ne sont pas déduits. */
  ES.businessDaysBetween = function (a, b) {
    if (b <= a) return 0;
    var n = 0,
      d = toDate(a),
      end = toDate(b);
    while (d < end) {
      d.setUTCDate(d.getUTCDate() + 1);
      var w = d.getUTCDay();
      if (w !== 0 && w !== 6) n++;
    }
    return n;
  };

  /* ============================= Nombres ============================= */
  /** locale : 'auto' | 'eu' (1.234,56) | 'en' (1,234.56). Retourne null si invalide. */
  ES.parseNumber = function (v, locale) {
    if (v == null) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v)
      .trim()
      .replace(/[  \s']/g, '')
      .replace(/(EUR|CHF|GBP|USD|SEK|DKK|NOK|PLN|€|\$|£)/gi, '');
    if (!s || /^(-|—|n\/?a|nan|null|none|\?)$/i.test(s)) return null;
    var neg = false;
    if (/^\(.*\)$/.test(s)) {
      neg = true;
      s = s.slice(1, -1);
    }
    locale = locale || 'auto';
    var c = s.lastIndexOf(','),
      d = s.lastIndexOf('.');
    if (locale === 'eu') s = s.replace(/\./g, '').replace(',', '.');
    else if (locale === 'en') s = s.replace(/,/g, '');
    else if (c > -1 && d > -1) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (c > -1) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
    else if (d > -1 && s.split('.').length > 2) s = s.replace(/\./g, '');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
    var n = parseFloat(s);
    if (!isFinite(n)) return null;
    return neg ? -n : n;
  };

  /* ============================== Texte ============================== */
  ES.norm = function (s) {
    return String(s == null ? '' : s)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  };
  /** Clé de personne insensible à l'ordre "Nom Prénom" / "Prénom Nom" et aux civilités. */
  ES.personKey = function (name) {
    var t = ES.norm(name)
      .split(' ')
      .filter(function (w) {
        return (
          w &&
          [
            'm',
            'mme',
            'mr',
            'mrs',
            'ms',
            'dr',
            'herr',
            'frau',
            'sig',
            'sr',
            'sra',
            'de',
            'la',
            'le',
            'van',
            'von',
            'der',
            'den',
          ].indexOf(w) < 0
        );
      });
    return t.sort().join(' ');
  };
  ES.hash = function (s) {
    // FNV-1a 32 bits, suffisant pour des identifiants internes
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  };
  ES.safeId = function (s) {
    return String(s)
      .replace(/[^A-Za-z0-9_\-.~:@+]/g, '_')
      .slice(0, 180);
  };

  /** Contrôle de format + clé de contrôle ISIN (Luhn sur la conversion lettres → chiffres). */
  /** Fiches détaillées réparties en N petits fichiers : une fiche n'en charge qu'un (même calcul côté calcul et tableau de bord). */
  ES.DETAIL_SHARDS = 32;
  ES.shardOf = function (isin, n) {
    var h = 0,
      s = String(isin || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h % (n || ES.DETAIL_SHARDS);
  };
  ES.isValidIsin = function (isin) {
    if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin || '')) return false;
    var digits = '';
    for (var i = 0; i < 11; i++) {
      var ch = isin[i];
      digits += /[0-9]/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    }
    var sum = 0,
      dbl = true;
    for (var j = digits.length - 1; j >= 0; j--) {
      var n = +digits[j];
      if (dbl) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      dbl = !dbl;
    }
    return (10 - (sum % 10)) % 10 === +isin[11];
  };

  /* ============================ CSV / JSON =========================== */
  ES.parseCSV = function (text) {
    text = String(text || '').replace(/^﻿/, '');
    var first = text.split(/\r?\n/)[0] || '',
      best = ',',
      bestN = -1;
    [';', ',', '\t', '|'].forEach(function (dl) {
      var n = 0,
        q = false;
      for (var i = 0; i < first.length; i++) {
        var ch = first[i];
        if (ch === '"') q = !q;
        else if (!q && ch === dl) n++;
      }
      if (n > bestN) {
        bestN = n;
        best = dl;
      }
    });
    var rows = [],
      row = [],
      f = '',
      q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            f += '"';
            i++;
          } else q = false;
        } else f += ch;
      } else if (ch === '"') q = true;
      else if (ch === best) {
        row.push(f);
        f = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(f);
        f = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else f += ch;
    }
    if (f !== '' || row.length) {
      row.push(f);
      if (row.length > 1 || row[0] !== '') rows.push(row);
    }
    if (!rows.length) return { headers: [], rows: [], delimiter: best, truncated: false };
    var headers = rows[0].map(function (h) {
      return String(h).trim();
    });
    var out = [],
      truncated = false;
    for (var r = 1; r < rows.length; r++) {
      if (rows[r].length < headers.length && r === rows.length - 1) {
        truncated = true;
        continue;
      } // dernière ligne coupée
      var o = {};
      headers.forEach(function (h, k) {
        o[h] = rows[r][k] != null ? String(rows[r][k]).trim() : '';
      });
      out.push(o);
    }
    return { headers: headers, rows: out, delimiter: best, truncated: truncated || q };
  };
  /** Aplatit un JSON (tableau ou {data|results|items:[...]}) en lignes clé→valeur ("a.b" pour les objets imbriqués). */
  ES.parseJSONRows = function (text) {
    var data = JSON.parse(text);
    if (!Array.isArray(data)) {
      var k = ['data', 'results', 'items', 'transactions', 'rows', 'records'].filter(function (x) {
        return data && Array.isArray(data[x]);
      })[0];
      if (!k) throw new Error('JSON sans tableau de lignes reconnaissable');
      data = data[k];
    }
    var headers = {},
      rows = data.map(function (obj) {
        var o = {};
        (function walk(v, p) {
          if (v && typeof v === 'object' && !Array.isArray(v))
            Object.keys(v).forEach(function (kk) {
              walk(v[kk], p ? p + '.' + kk : kk);
            });
          else {
            o[p] = v == null ? '' : Array.isArray(v) ? v.join(' | ') : String(v);
            headers[p] = 1;
          }
        })(obj, '');
        return o;
      });
    return { headers: Object.keys(headers), rows: rows, delimiter: 'json', truncated: false };
  };
  ES.parseTable = function (text) {
    var t = String(text || '').trim();
    if (t[0] === '[' || t[0] === '{') return ES.parseJSONRows(t);
    return ES.parseCSV(text);
  };

  /* ===================== Correspondance des colonnes ===================== */
  ES.FIELDS = {
    tx: {
      isin: ['isin', 'code isin', 'isin code', 'codice isin', 'instrument isin', 'issuer isin'],
      issuer: [
        'emetteur',
        'issuer',
        'societe',
        'company',
        'emittent',
        'nom de la societe',
        'emisor',
        'emittente',
        'company name',
        'issuer name',
        'uitgevende instelling',
      ],
      ticker: ['ticker', 'symbol', 'symbole', 'mnemo', 'mnemonique'],
      person: [
        'declarant',
        'nom du declarant',
        'insider',
        'insider name',
        'person',
        'person name',
        'meldepflichtiger',
        'meldepflichtige person',
        'nome',
        'persona',
        'nombre',
        'pdmr',
        'personne',
        'name of person',
        'notifying person',
      ],
      role: [
        'fonction',
        'position',
        'role',
        'position status',
        'funktion',
        'position status funktion',
        'qualita',
        'cargo',
        'title',
        'position title',
        'statut du declarant',
      ],
      linkedTo: ['personne liee a', 'lie a', 'linked to', 'related to', 'associated pdmr', 'pdmr lie', 'verbunden mit'],
      associated: [
        'personne etroitement liee',
        'closely associated',
        'closely associated person',
        'pca',
        'eng verbundene person',
        'persona strettamente legata',
      ],
      nature: [
        'nature',
        'nature de l operation',
        'nature de la transaction',
        'transaction type',
        'type',
        'type d operation',
        'art des geschafts',
        'art des geschaefts',
        'geschaftsart',
        'tipo operazione',
        'naturaleza',
        'soort transactie',
        'transaction nature',
      ],
      txDate: [
        'date de l operation',
        'date de la transaction',
        'date de transaction',
        'transaction date',
        'trade date',
        'datum des geschafts',
        'datum des geschaefts',
        'geschaftsdatum',
        'data operazione',
        'fecha de la operacion',
        'datum transactie',
        'date',
      ],
      pubDate: [
        'date de publication',
        'publication date',
        'published',
        'published at',
        'publication',
        'mitteilungsdatum',
        'datum der veroffentlichung',
        'veroffentlichungsdatum',
        'date de reception',
        'filing date',
        'data pubblicazione',
        'fecha de publicacion',
        'datum publicatie',
        'disclosure date',
      ],
      qty: [
        'quantite',
        'quantity',
        'nombre de titres',
        'number of shares',
        'shares',
        'stuckzahl',
        'stueckzahl',
        'anzahl',
        'quantita',
        'numero de acciones',
        'aantal',
        'qty',
        'units',
      ],
      price: [
        'prix',
        'prix unitaire',
        'prix moyen',
        'prix moyen pondere',
        'price',
        'unit price',
        'average price',
        'durchschnittspreis',
        'preis',
        'prezzo',
        'prezzo medio',
        'precio',
        'precio medio',
        'prijs',
      ],
      currency: ['devise', 'currency', 'wahrung', 'waehrung', 'valuta', 'moneda'],
      amount: [
        'montant',
        'montant total',
        'amount',
        'value',
        'valeur',
        'total value',
        'aggregiertes volumen',
        'gesamtvolumen',
        'controvalore',
        'importe',
        'importe total',
        'bedrag',
        'transaction value',
      ],
      venue: [
        'lieu',
        'lieu de l operation',
        'venue',
        'place',
        'ort des geschafts',
        'handelsplatz',
        'sede',
        'mercado',
        'trading venue',
        'place of transaction',
      ],
      sourceUrl: ['lien', 'url', 'link', 'source url', 'document', 'pdf', 'lien vers la declaration', 'document url'],
      registryId: [
        'id',
        'reference',
        'numero',
        'id declaration',
        'numero de declaration',
        'bafin id',
        'referenz',
        'document id',
        'filing id',
        'notification id',
      ],
      version: ['version', 'revision'],
      status: [
        'statut',
        'status',
        'correction',
        'rectificatif',
        'annulation',
        'berichtigung',
        'stornierung',
        'amendment',
      ],
      planned: ['planifie', 'operation planifiee', 'planned', 'programmed', 'plan', 'mandat'],
      holding: ['detention', 'direct indirect', 'holding type', 'direct or indirect'],
      stakeAfter: [
        'participation apres',
        'detention apres',
        'holding after',
        'stake after',
        'shares held after',
        'post transaction holding',
      ],
    },
    price: {
      ticker: ['code', 'ticker', 'symbol'],
      isin: ['isin'],
      date: ['date', 'datum', 'trade date'],
      open: ['open', 'ouverture'],
      high: ['high', 'plus haut', 'haut'],
      low: ['low', 'plus bas', 'bas'],
      close: ['close', 'cloture', 'dernier'],
      volume: ['volume', 'titres echanges', 'volume titres'],
      adjClose: ['adjusted close', 'adjusted_close', 'adj close'],
    },
    instrument: {
      isin: ['isin'],
      name: ['nom', 'name', 'societe', 'company'],
      ticker: ['ticker', 'code', 'symbol'],
      venue: ['place', 'place de cotation', 'exchange', 'venue', 'marche'],
      mic: ['mic'],
      currency: ['devise', 'currency'],
      country: ['pays de domiciliation', 'domicile', 'country', 'pays'],
      sector: ['secteur', 'sector', 'industry'],
      shareType: ['type de titre', 'share type', 'type', 'security type'],
      reference: ['cotation de reference', 'reference', 'primary', 'is primary'],
      peaStatus: ['pea', 'statut pea', 'eligible pea', 'pea status'],
      peaSource: ['source pea', 'pea source'],
      peaDate: ['date pea', 'pea date'],
    },
    buyback: {
      isin: ['isin'],
      stage: ['etape', 'stage', 'type', 'statut'],
      date: ['date', 'date de publication'],
      amount: ['montant', 'amount'],
      pctCapital: ['pourcentage du capital', 'capital', 'pct capital', '% capital'],
      sourceUrl: ['lien', 'url', 'source'],
      confirmed: ['confirme', 'confirmed', 'officiel'],
      note: ['modalites', 'note', 'commentaire'],
    },
    results: {
      isin: ['isin'],
      pubDate: ['date de publication', 'date', 'publication date'],
      period: ['periode', 'period'],
      epsActual: ['bpa publie', 'bpa', 'eps actual', 'eps'],
      epsConsensus: ['bpa consensus', 'eps consensus', 'eps estimate'],
      revActual: ['ca publie', 'chiffre d affaires', 'revenue actual', 'revenue'],
      revConsensus: ['ca consensus', 'revenue consensus', 'revenue estimate'],
      consensusDate: ['date du consensus', 'consensus date'],
      guidance: ['perspectives', 'guidance', 'outlook'],
      comparable: ['comparable', 'comparabilite', 'valide'],
      currency: ['devise', 'currency'],
      sourceUrl: ['lien', 'url', 'source'],
    },
    split: {
      isin: ['isin'],
      date: ['date', 'date d effet'],
      ratio: ['ratio', 'parite', 'facteur'],
      from: ['old', 'avant', 'de'],
      to: ['new', 'apres', 'a'],
    },
  };
  /** En-têtes volontairement ambigus : jamais mappés automatiquement. */
  ES.AMBIGUOUS_HEADERS = {
    volume: 'quantité ou montant ?',
    'volume eur': 'montant en euros ?',
    'aggregated volume': 'quantité ou montant ?',
  };

  ES.autoMap = function (kind, headers) {
    var fields = ES.FIELDS[kind],
      map = {},
      used = {},
      warnings = [];
    var nh = headers.map(function (h) {
      return { raw: h, n: ES.norm(h) };
    });
    nh.forEach(function (h) {
      if (kind === 'tx' && ES.AMBIGUOUS_HEADERS[h.n])
        warnings.push('Colonne « ' + h.raw + ' » ambiguë (' + ES.AMBIGUOUS_HEADERS[h.n] + ') : indiquez-la vous-même.');
    });
    // 1) correspondances exactes, 2) correspondances partielles (le synonyme est contenu dans l'en-tête).
    [true, false].forEach(function (exact) {
      Object.keys(fields).forEach(function (f) {
        if (map[f]) return;
        var syn = fields[f];
        for (var i = 0; i < nh.length; i++) {
          var h = nh[i];
          if (used[h.raw] || (kind === 'tx' && ES.AMBIGUOUS_HEADERS[h.n])) continue;
          var ok = syn.some(function (s) {
            if (exact) return h.n === s;
            if (s.length < 4) return false;
            return (' ' + h.n + ' ').indexOf(' ' + s + ' ') > -1;
          });
          if (ok) {
            map[f] = h.raw;
            used[h.raw] = 1;
            break;
          }
        }
      });
    });
    return { map: map, warnings: warnings };
  };

  /* ===================== Classification des opérations ===================== */
  ES.TX_TYPES = {
    achat: 'Achat',
    vente: 'Vente',
    attribution: 'Attribution gratuite',
    option: "Exercice d'options",
    souscription: 'Souscription',
    transfert: 'Transfert',
    don: 'Don / succession',
    nantissement: 'Nantissement / prêt',
    dividende: 'Dividende en actions',
    instrument: 'Autre instrument (FCPE, options, dette…)',
    autre_nv: 'Autre opération (non comptée)',
    autre: 'Autre (nature ambiguë)',
    inconnu: 'Type non déterminé',
  };
  var TYPE_RULES = [
    [
      'attribution',
      /(attribution gratuite|actions? gratuites?|actions? de performance|performance share|free share|grant|award|vesting|acquisition definitive|zuteilung|assegnazione gratuita|entrega gratuita|toekenning|tilldelning|aktieprogram|share option programme|share programme)/,
    ],
    [
      'option',
      /(exercice|exercise|option|ausubung|ausuebung|esercizio|ejercicio|warrant|bsa|stock option|losen|teckningsoption)/,
    ],
    [
      'souscription',
      /(souscription|subscription|zeichnung|sottoscrizione|suscripcion|inschrijving|augmentation de capital|capital increase|kapitalerhohung|ampliacion|teckning|nyemission)/,
    ],
    [
      'nantissement',
      /(nantissement|pledge|verpfandung|pegno|prenda|pret de titres|securities lending|pantsattning|vardepapperslan)/,
    ],
    [
      'don',
      /(\bdon\b|donation|gift|schenkung|erbschaft|succession|heritage|inheritance|donazione|herencia|\bgava\b|\barv\b)/,
    ],
    ['transfert', /(transfert|transfer|ubertragung|uebertragung|trasferimento|traspaso|apport)/],
    ['vente', /(cession|vente|verkauf|\bsale\b|\bsell\b|\bsold\b|disposal|vendita|venta|verkoop|avyttring|^s$|^v$)/],
    ['achat', /(acquisition|achat|\bkauf\b|purchase|\bbuy\b|\bbought\b|acquisto|compra|aankoop|forvarv|^p$|^a$|^k$)/],
  ];
  ES.classifyType = function (text) {
    var t = ES.norm(text);
    if (!t) return 'inconnu';
    for (var i = 0; i < TYPE_RULES.length; i++) if (TYPE_RULES[i][1].test(t)) return TYPE_RULES[i][0];
    return 'autre';
  };
  ES.classifyRole = function (text) {
    var t = ES.norm(text);
    var r = { ceo: false, cfo: false, board: false, associated: false, label: text || '' };
    if (
      /(directeur general|president directeur|\bpdg\b|\bceo\b|chief executive|vorstandsvorsitz|vorsitzender des vorstands|amministratore delegato|consejero delegado|ceo|managing director|algemeen directeur|chief exec)/.test(
        t
      )
    )
      r.ceo = true;
    if (
      /(directeur financier|\bdaf\b|\bcfo\b|chief financial|finanzvorstand|finanzchef|direttore finanziario|director financiero|financieel directeur)/.test(
        t
      )
    )
      r.cfo = true;
    // fonctions qui ne sont pas celles du DG ou du DAF de l'émetteur lui-même
    if (
      /(filiale|subsidiary|adjoint|division|deputy|head of|des fonctions|en charge|business unit|country manager|business activities|regional|region )/.test(
        t
      )
    ) {
      r.ceo = false;
      r.cfo = false;
    }
    if (
      /(administrateur|conseil|board|aufsichtsrat|vorstand|consigliere|consejero|bestuurder|commissaris|director)/.test(
        t
      )
    )
      r.board = true;
    if (
      /(personne liee|etroitement liee|closely associated|eng verbundene|strettamente legat|estrechamente vinculad|nauw gelieerd|\bpca\b|personne morale liee|related person|related party)/.test(
        t
      )
    )
      r.associated = true;
    return r;
  };
  function statusFrom(text) {
    var t = ES.norm(text);
    if (!t) return 'active';
    if (/(annul|storn|cancel|revoc|withdraw|ritir)/.test(t)) return 'annulee';
    if (/(correct|rectif|berichtig|amend|rettific|modif)/.test(t)) return 'corrigee';
    return 'active';
  }
  function boolFrom(text) {
    var t = ES.norm(text);
    if (!t) return null;
    if (/^(oui|yes|ja|si|true|1|vrai|x)$/.test(t)) return true;
    if (/^(non|no|nein|false|0|faux)$/.test(t)) return false;
    return null;
  }

  /* ================== Normalisation d'une déclaration ================== */
  /** opts: { map, registry, country, today, locale, defaultCurrency } → { ok, rec, errors, warnings } */
  ES.normalizeTx = function (row, opts) {
    var m = opts.map,
      g = function (f) {
        return m[f] ? row[m[f]] : undefined;
      };
    var errors = [],
      warnings = [],
      loc = opts.locale || 'auto';
    var isin = String(g('isin') || '')
      .trim()
      .toUpperCase()
      .replace(/\s/g, '');
    if (!isin) errors.push('ISIN absent');
    else if (!ES.isValidIsin(isin)) errors.push('ISIN invalide (' + isin + ')');
    var txDate = ES.parseDate(g('txDate'));
    if (!txDate) errors.push('date de transaction absente ou illisible');
    else if (txDate > opts.today) errors.push('date de transaction dans le futur (' + txDate + ')');
    var pub = g('pubDate') != null && g('pubDate') !== '' ? ES.parseDateTime(g('pubDate')) : null;
    if (g('pubDate') && !pub) errors.push('date de publication illisible');
    if (pub && pub.date > opts.today) errors.push('date de publication dans le futur (' + pub.date + ')');
    if (pub && txDate && pub.date < txDate) errors.push('publication antérieure à la transaction');
    if (!pub) warnings.push("date de publication inconnue : la disponibilité de l'information n'est pas datée");

    function num(f, label, positive) {
      var raw = g(f);
      if (raw == null || String(raw).trim() === '') return null;
      var n = ES.parseNumber(raw, loc);
      if (n == null) {
        errors.push(label + ' illisible (« ' + raw + ' »)');
        return null;
      }
      if (positive && n <= 0) {
        errors.push(label + ' négatif ou nul');
        return null;
      }
      return n;
    }
    var qty = num('qty', 'quantité', true),
      price = num('price', 'prix', true),
      amount = num('amount', 'montant', true);
    var amountComputed = false;
    if (amount == null && qty != null && price != null) {
      amount = qty * price;
      amountComputed = true;
    }
    if (qty == null)
      warnings.push(amount != null ? 'quantité non publiée (non déduite du montant)' : 'quantité et montant inconnus');
    if (price == null) warnings.push('prix inconnu');
    var currency =
      String(g('currency') || opts.defaultCurrency || '')
        .trim()
        .toUpperCase() || null;
    if (!currency) warnings.push('devise inconnue');
    var natureText = g('nature') || '';
    var type = ES.classifyType(natureText);
    if (type === 'inconnu' || type === 'autre') warnings.push("nature de l'opération ambiguë (« " + natureText + ' »)');
    var person = String(g('person') || '').trim();
    if (!person) warnings.push('nom du déclarant absent');
    var role = ES.classifyRole(g('role'));
    var assocFlag = boolFrom(g('associated'));
    var associated = assocFlag === true || role.associated;
    var linkedTo = String(g('linkedTo') || '').trim() || null;
    if (associated && !linkedTo)
      warnings.push('personne liée sans dirigeant de rattachement : non comptée comme acheteur indépendant');
    var status = statusFrom(g('status'));
    var regId = String(g('registryId') || '').trim();
    var version = ES.parseNumber(g('version')) || 1;
    var rec = {
      isin: isin,
      issuer: String(g('issuer') || '').trim() || null,
      ticker: String(g('ticker') || '').trim() || null,
      registry: opts.registry,
      registryCountry: opts.country || null,
      person: person || null,
      role: role.label || null,
      ceo: role.ceo,
      cfo: role.cfo,
      board: role.board,
      associated: associated,
      linkedTo: linkedTo,
      type: type,
      natureText: natureText || null,
      txDate: txDate,
      pubDate: pub ? pub.date : null,
      pubTime: pub ? pub.time : null,
      pubPrecision: pub ? pub.precision : 'inconnue',
      qty: qty,
      price: price,
      currency: currency,
      amount: amount,
      amountComputed: amountComputed,
      venue: String(g('venue') || '').trim() || null,
      sourceUrl: String(g('sourceUrl') || '').trim() || null,
      registryId: regId || null,
      version: version,
      status: status,
      planned: boolFrom(g('planned')),
      holding: String(g('holding') || '').trim() || null,
      stakeAfter: g('stakeAfter') ? ES.parseNumber(g('stakeAfter'), loc) : null,
    };
    rec.personKey = ES.personKey(person);
    rec.dedupKey = ES.dedupKey(rec);
    rec.id = regId ? ES.safeId(opts.registry + ':' + regId) : 'h' + ES.hash(rec.dedupKey + '|' + opts.registry);
    return { ok: errors.length === 0, rec: rec, errors: errors, warnings: warnings };
  };
  ES.dedupKey = function (r) {
    var size = r.qty != null ? 'q' + Math.round(r.qty) : r.amount != null ? 'm' + Math.round(r.amount) : '?';
    return [r.isin, r.txDate, r.personKey, r.type, r.price != null ? r.price.toFixed(2) : '?', size].join('|');
  };
  ES.OFFICIAL = { AMF: 1, BaFin: 1, FSMA: 1, AFM: 1, CNMV: 1, CONSOB: 1, Émetteur: 1 };

  /** Fusionne de nouvelles déclarations avec l'existant (même ISIN ou non). Ne perd jamais l'historique. */
  ES.mergeTransactions = function (existing, incoming, nowIso) {
    var byId = {},
      byKey = {},
      out = existing.map(function (r) {
        return Object.assign({}, r);
      });
    var looseKey = function (r) {
      return [
        r.isin,
        r.txDate,
        r.type,
        r.price != null ? r.price.toFixed(2) : '?',
        r.qty != null ? 'q' + Math.round(r.qty) : r.amount != null ? 'm' + Math.round(r.amount) : '?',
      ].join('|');
    };
    var corrKey = function (r) {
      return [r.registry, r.isin, r.personKey, r.txDate, r.type].join('|');
    };
    var byLoose = {},
      byCorr = {};
    out.forEach(function (r, i) {
      byId[r.id] = i;
      if (r.status !== 'remplacee') {
        byKey[r.dedupKey] = i;
        byLoose[looseKey(r)] = i;
        byCorr[corrKey(r)] = i;
      }
    });
    var stats = { added: 0, duplicates: 0, corrected: 0, cancelled: 0, crossSource: 0 };
    incoming.forEach(function (inc) {
      inc = Object.assign({}, inc);
      var i = byId[inc.id];
      if (i != null) {
        var cur = out[i];
        var incSt = inc.status === 'corrigee' ? 'active' : inc.status;
        var changed =
          inc.qty !== cur.qty ||
          inc.price !== cur.price ||
          inc.txDate !== cur.txDate ||
          inc.type !== cur.type ||
          inc.amount !== cur.amount;
        var newer =
          inc.version > cur.version ||
          incSt !== cur.status ||
          (inc.status === 'corrigee' && (!cur.corrected || changed)) ||
          inc.type !== cur.type;
        if (cur.status === 'annulee' && incSt === 'active' && !(inc.version > cur.version)) newer = false; // une annulation n'est pas défaite par la republication de l'original
        if (!newer) {
          stats.duplicates++;
          return;
        }
        inc.firstSeen = cur.firstSeen;
        inc.history = (cur.history || [])
          .concat([
            {
              version: cur.version,
              status: cur.status,
              replacedOn: nowIso,
              snapshot: { qty: cur.qty, price: cur.price, amount: cur.amount, txDate: cur.txDate, type: cur.type },
            },
          ])
          .slice(-5);
        inc.alsoSeenIn = cur.alsoSeenIn || [];
        if (inc.status === 'annulee') stats.cancelled++;
        else stats.corrected++;
        if (inc.status === 'corrigee') ((inc.status = 'active'), (inc.corrected = true));
        out[i] = inc;
        return;
      }
      // correction publiée sous un nouvel identifiant : remplace la déclaration d'origine
      var ck = inc.status === 'corrigee' ? byCorr[corrKey(inc)] : null;
      if (ck != null && out[ck].status === 'active' && out[ck].id !== inc.id) {
        var orig = out[ck];
        if (orig.qty === inc.qty && orig.price === inc.price && orig.amount === inc.amount) {
          stats.duplicates++;
          byId[inc.id] = ck;
          return;
        }
        inc.firstSeen = orig.firstSeen;
        inc.status = 'active';
        inc.corrected = true;
        inc.replaces = orig.id;
        inc.history = (orig.history || [])
          .concat([
            {
              version: orig.version,
              status: orig.status,
              replacedOn: nowIso,
              snapshot: { qty: orig.qty, price: orig.price, amount: orig.amount, txDate: orig.txDate, type: orig.type },
            },
          ])
          .slice(-5);
        out[ck] = inc;
        byId[inc.id] = ck;
        byKey[inc.dedupKey] = ck;
        stats.corrected++;
        return;
      }
      var k = byKey[inc.dedupKey];
      if (k == null) {
        var lk = byLoose[looseKey(inc)];
        if (lk != null && out[lk].registry !== inc.registry) k = lk;
      } // même opération déclarée dans deux registres, nom différent (dirigeant / sa société)
      if (k != null) {
        var ex = out[k];
        if (ex.registry === inc.registry) {
          stats.duplicates++;
          return;
        }
        stats.crossSource++;
        if (!ES.OFFICIAL[ex.registry] && ES.OFFICIAL[inc.registry]) {
          // la source officielle prend le dessus
          inc.firstSeen = ex.firstSeen;
          inc.alsoSeenIn = (ex.alsoSeenIn || []).concat([
            { registry: ex.registry, id: ex.id, sourceUrl: ex.sourceUrl },
          ]);
          out[k] = inc;
          byId[inc.id] = k;
        } else {
          ex.alsoSeenIn = (ex.alsoSeenIn || []).concat([
            { registry: inc.registry, id: inc.id, sourceUrl: inc.sourceUrl },
          ]);
          if (inc.firstSeen && (!ex.firstSeen || inc.firstSeen < ex.firstSeen)) ex.firstSeen = inc.firstSeen;
        }
        return;
      }
      inc.firstSeen = inc.firstSeen || nowIso;
      if (inc.status === 'corrigee') {
        inc.status = 'active';
        inc.corrected = true;
      }
      out.push(inc);
      byId[inc.id] = out.length - 1;
      byKey[inc.dedupKey] = out.length - 1;
      byLoose[looseKey(inc)] = out.length - 1;
      byCorr[corrKey(inc)] = out.length - 1;
      stats.added++;
    });
    return { list: out, stats: stats };
  };

  /* ===================== Séries de cours et splits ===================== */
  /** rows : [[date, open, high, low, close, volume], ...] cours bruts non ajustés.
   *  splits : [{date, ratio}] ; ratio = nombre de nouvelles actions pour une ancienne (division par 2 → 2). */
  ES.normalizeSeries = function (rows) {
    var seen = {},
      out = [];
    (rows || []).forEach(function (r) {
      if (!r || !r[0] || typeof r[4] !== 'number' || !isFinite(r[4]) || !(r[4] > 0)) return;
      for (var k = 1; k < 6; k++)
        if (r[k] != null && (typeof r[k] !== 'number' || !isFinite(r[k]))) {
          r = r.slice();
          r[k] = null;
        }
      if (seen[r[0]] != null) {
        out[seen[r[0]]] = r;
        return;
      } // dernière valeur gagne (pagination répétée)
      seen[r[0]] = out.length;
      out.push(r);
    });
    out.sort(function (a, b) {
      return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
    });
    return out;
  };
  /** Facteur qui ramène un prix brut de la date d au même nombre d'actions qu'aujourd'hui. */
  ES.splitFactor = function (splits, d) {
    var f = 1;
    (splits || []).forEach(function (s) {
      if (s && s.date > d && typeof s.ratio === 'number' && isFinite(s.ratio) && s.ratio > 0 && s.ratio < 1e4)
        f *= s.ratio;
    });
    return f;
  };
  /**
   * Dividendes → facteurs d'ajustement, traités comme des divisions : cours d'avant le détachement × (1 − D / clôture veille).
   * rows bruts [[date, o, h, l, c, v]], dividends [{ date, amount }] → [{ date, ratio, dividend: true }].
   */
  ES.dividendSplits = function (rows, dividends) {
    var out = [];
    (Array.isArray(dividends) ? dividends : []).forEach(function (dv) {
      var amt = dv && +dv.amount,
        d = dv && dv.date;
      if (!(amt > 0) || typeof d !== 'string') return;
      var prev = null;
      for (var k = 0; k < rows.length; k++) {
        if (rows[k] && rows[k][0] < d && rows[k][4] > 0) prev = rows[k][4];
        else if (rows[k] && rows[k][0] >= d) break;
      }
      if (!prev || amt >= prev * 0.9) return; // incohérent : ignoré
      out.push({ date: d, ratio: prev / (prev - amt), dividend: true, amount: amt });
    });
    return out;
  };
  ES.adjustedSeries = function (rows, splits) {
    return (rows || []).filter(Boolean).map(function (r) {
      var f = ES.splitFactor(splits, r[0]);
      return [
        r[0],
        r[1] != null ? r[1] / f : null,
        r[2] != null ? r[2] / f : null,
        r[3] != null ? r[3] / f : null,
        r[4] / f,
        r[5] != null ? r[5] * f : null,
      ];
    });
  };
  function mean(a) {
    return a.length
      ? a.reduce(function (s, x) {
          return s + x;
        }, 0) / a.length
      : null;
  }
  function sma(closes, n) {
    return closes.length >= n ? mean(closes.slice(-n)) : null;
  }
  function rsi(closes, n) {
    if (closes.length < n + 1) return null;
    var g = 0,
      l = 0;
    for (var i = closes.length - n; i < closes.length; i++) {
      var d = closes[i] - closes[i - 1];
      if (d > 0) g += d;
      else l -= d;
    }
    if (l === 0) return g === 0 ? 50 : 100; // cours figé sur la période : neutre, pas « surachat »
    return 100 - 100 / (1 + g / l);
  }
  /** Extrêmes sur une fenêtre ; utilise les plus hauts/bas intrajournaliers s'ils existent pour toutes les lignes. */
  ES.extremes = function (adj, fromDate, toDate) {
    var sub = adj.filter(function (r) {
      return (!fromDate || r[0] >= fromDate) && r[0] <= toDate;
    });
    if (!sub.length) return null;
    var intraday = sub.every(function (r) {
      return r[2] != null && r[3] != null && r[2] >= r[3];
    });
    var hi = -Infinity,
      lo = Infinity,
      hiD,
      loD;
    sub.forEach(function (r) {
      var h = intraday ? r[2] : r[4],
        l = intraday ? r[3] : r[4];
      if (h > hi) {
        hi = h;
        hiD = r[0];
      }
      if (l < lo) {
        lo = l;
        loD = r[0];
      }
    });
    return {
      high: hi,
      low: lo,
      highDate: hiD,
      lowDate: loD,
      basis: intraday ? 'intrajournalier' : 'clôtures',
      from: sub[0][0],
      to: sub[sub.length - 1][0],
      sessions: sub.length,
    };
  };
  ES.rangePosition = function (p, ex) {
    if (!ex || p == null || !(ex.high > ex.low)) return null;
    return ((p - ex.low) / (ex.high - ex.low)) * 100;
  };

  /** Statistiques d'admissibilité et de marché, calculées à l'import et stockées avec l'instrument. */
  ES.computeStats = function (rawRows, splits, today, cfg, currency) {
    var rows = ES.normalizeSeries(rawRows || []);
    var u = cfg.universe;
    if (!rows.length) return { sessions: 0, empty: true };
    var adj = ES.adjustedSeries(rows, splits);
    var closes = adj.map(function (r) {
      return r[4];
    });
    var last = rows[rows.length - 1];
    var s = {
      sessions: rows.length,
      firstDate: rows[0][0],
      lastDate: last[0],
      lastClose: last[4],
      currency: currency || null,
    };
    s.staleBusinessDays = ES.businessDaysBetween(last[0], today);
    var l20 = rows.slice(-20).filter(function (r) {
      return r[5] != null;
    });
    s.adv20 =
      l20.length >= 10
        ? mean(
            l20.map(function (r) {
              return r[4] * r[5];
            })
          )
        : null;
    if (s.adv20 != null && !isFinite(s.adv20)) s.adv20 = null;
    s.adv20Eur =
      currency === 'EUR' ? s.adv20 : s.adv20 != null && currency && ES.FX[currency] ? s.adv20 / ES.FX[currency] : null;
    // anomalies : variations quotidiennes extrêmes (sur cours ajustés), éventuels splits non déclarés
    var anomalies = [],
      recent = adj.slice(-261);
    for (var i = 1; i < recent.length; i++) {
      var ch = (recent[i][4] / recent[i - 1][4] - 1) * 100;
      if (Math.abs(ch) >= u.maxDailyMovePct) {
        var inv = recent[i - 1][4] / recent[i][4],
          near = [2, 3, 4, 5, 10, 0.5, 1 / 3, 0.25, 0.2, 0.1].some(function (k) {
            return Math.abs(inv - k) / k < 0.04;
          });
        anomalies.push({ date: recent[i][0], changePct: ch, possibleSplit: near });
      }
    }
    s.anomalies = anomalies.slice(-5);
    var zeroStreak = 0,
      maxZero = 0;
    rows.slice(-20).forEach(function (r) {
      if (r[5] === 0) {
        zeroStreak++;
        maxZero = Math.max(maxZero, zeroStreak);
      } else zeroStreak = 0;
    });
    s.zeroVolumeStreak = maxZero;
    var rets = [];
    for (var j = Math.max(1, closes.length - 60); j < closes.length; j++)
      rets.push(Math.log(closes[j] / closes[j - 1]));
    var mu = mean(rets);
    s.volAnnPct =
      rets.length >= 20
        ? Math.sqrt(
            rets.reduce(function (a, x) {
              return a + (x - mu) * (x - mu);
            }, 0) /
              (rets.length - 1)
          ) *
          Math.sqrt(252) *
          100
        : null;
    s.sma50 = sma(closes, 50);
    s.sma200 = sma(closes, 200);
    // Dernier croisement MM50 / MM200 (moyennes glissantes calculées en une passe)
    s.goldenCrossDate = null;
    s.deathCrossDate = null;
    if (closes.length >= 201) {
      var s50 = 0,
        s200 = 0,
        prev = null;
      for (var q = 0; q < closes.length; q++) {
        s50 += closes[q];
        s200 += closes[q];
        if (q >= 50) s50 -= closes[q - 50];
        if (q >= 200) s200 -= closes[q - 200];
        if (q < 199) continue;
        var above = s50 / 50 > s200 / 200;
        if (prev !== null && above !== prev) {
          if (above) s.goldenCrossDate = adj[q][0];
          else s.deathCrossDate = adj[q][0];
        }
        prev = above;
      }
    }
    var c = closes[closes.length - 1];
    s.ret1m = closes.length > 21 ? (c / closes[closes.length - 22] - 1) * 100 : null;
    s.ret3m = closes.length > 63 ? (c / closes[closes.length - 64] - 1) * 100 : null;
    // 6 mois hors dernier mois (mesure classique du momentum, moins sensible aux retournements de court terme)
    s.ret6m1 = closes.length > 127 ? (closes[closes.length - 22] / closes[closes.length - 127] - 1) * 100 : null;
    s.rsi14 = rsi(closes, 14);
    s.distSma50 = s.sma50 ? (c / s.sma50 - 1) * 100 : null;
    var vols = adj
      .map(function (r) {
        return r[5];
      })
      .filter(function (v) {
        return v != null;
      });
    var v60 = vols.length >= 60 ? mean(vols.slice(-60)) : null,
      v5 = vols.length >= 5 ? mean(vols.slice(-5)) : null;
    s.volRatio5_60 = v60 ? v5 / v60 : null;
    s.upVolumeSpike = false;
    if (v60)
      for (var k = Math.max(1, adj.length - 5); k < adj.length; k++)
        if (adj[k][5] > 3 * v60 && adj[k][4] > adj[k - 1][4]) s.upVolumeSpike = true;
    s.ex52 = ES.extremes(adj, ES.addDays(last[0], -365), last[0]);
    s.exAll = ES.extremes(adj, null, last[0]);
    s.lastCloseAdj = c;
    return s;
  };

  /** Comparaisons d'un achat d'initié au cours (sur base ajustée des splits). */
  ES.priceRefs = function (tx, rawRows, splits, today, seriesCurrency) {
    var rows = ES.normalizeSeries(rawRows || []);
    var res = { available: false, notes: [] };
    if (!rows.length) {
      res.notes.push('aucun historique de cours importé');
      return res;
    }
    if (tx.price == null || typeof tx.price !== 'number' || !isFinite(tx.price) || tx.price <= 0) {
      res.notes.push('prix payé inconnu');
      return res;
    }
    var unit = 1,
      tc = String(tx.currency || '')
        .trim()
        .toUpperCase(),
      sc = String(seriesCurrency || '').trim();
    var minor = { GBp: 'GBP', GBX: 'GBP', ZAc: 'ZAR', ZAC: 'ZAR', ILA: 'ILS' }[sc]; // cotations en centimes / pence
    if (tc && sc && String(tx.currency).trim() !== sc) {
      if (minor) {
        if (tc === minor) unit = 100;
        else if (tc !== sc.toUpperCase()) {
          res.notes.push(
            'devise du prix payé (' + tc + ') différente de la cotation suivie (' + sc + ') : comparaison impossible'
          );
          res.currencyMismatch = true;
          return res;
        }
      } else if (tc !== sc.toUpperCase()) {
        res.notes.push(
          'devise du prix payé (' + tc + ') différente de la cotation suivie (' + sc + ') : comparaison impossible'
        );
        res.currencyMismatch = true;
        return res;
      }
    }
    var adj = ES.adjustedSeries(rows, splits);
    var f = ES.splitFactor(splits, tx.txDate);
    var paid = (tx.price * unit) / f;
    res.available = true;
    res.paidAdj = paid;
    res.splitFactor = f;
    if (f !== 1) res.notes.push('prix payé ajusté des opérations sur titres postérieures (facteur ' + f + ')');
    var last = adj[adj.length - 1];
    res.lastDate = last[0];
    res.lastClose = last[4];
    res.currentVsPaidPct = (last[4] / paid - 1) * 100;
    // références connues à la date de l'achat (aucune donnée postérieure)
    if (rows[0][0] > tx.txDate) {
      res.atPurchase = null;
      res.notes.push("historique commençant après l'achat : références à la date d'achat indisponibles");
    } else {
      var ex52 = ES.extremes(adj, ES.addDays(tx.txDate, -365), tx.txDate),
        exAll = ES.extremes(adj, null, tx.txDate);
      res.atPurchase = {
        ex52: ex52,
        exAll: exAll,
        full52: ex52 && ex52.from <= ES.addDays(tx.txDate, -358),
        paidVsHigh52Pct: ex52 ? (paid / ex52.high - 1) * 100 : null,
        paidVsLow52Pct: ex52 ? (paid / ex52.low - 1) * 100 : null,
        paidPos52: ES.rangePosition(paid, ex52),
        paidVsHighAllPct: exAll ? (paid / exAll.high - 1) * 100 : null,
        paidVsLowAllPct: exAll ? (paid / exAll.low - 1) * 100 : null,
        paidPosAll: ES.rangePosition(paid, exAll),
      };
      // Psychologie du marché au moment de l'achat : chute récente et survente (RSI 14)
      var upto = adj
        .filter(function (r) {
          return r[0] <= tx.txDate;
        })
        .map(function (r) {
          return r[4];
        });
      if (upto.length > 11) {
        var mx = Math.max.apply(null, upto.slice(-11));
        res.atPurchase.drop10 = (upto[upto.length - 1] / mx - 1) * 100;
      }
      res.atPurchase.rsi14 = rsi(upto, 14);
      if (ex52 && !res.atPurchase.full52)
        res.notes.push("fenêtre 52 semaines incomplète à la date d'achat (début " + ex52.from + ')');
      var day = ES.extremes(adj, tx.txDate, tx.txDate);
      if (day) {
        res.dayLow = day.low;
        res.dayHigh = day.high;
      }
      if (day && (paid > day.high * 1.02 || paid < day.low * 0.98)) {
        res.outOfRange = true;
        if (paid < day.low * 0.8) res.belowMarket = true;
        if (paid > day.high * 3) {
          res.belowMarket = true;
          res.priceSuspect = true;
          res.notes.push(
            'prix déclaré plus de 3 fois supérieur au cours du jour : déclaration probablement mal saisie (virgule, unité), ignorée dans les calculs'
          );
        }
        res.notes.push(
          'prix payé hors de la fourchette du jour (' +
            day.low.toFixed(2) +
            '–' +
            day.high.toFixed(2) +
            ') : vérifier la déclaration ou une opération sur titres'
        );
      }
    }
    var t52 = ES.extremes(adj, ES.addDays(last[0], -365), last[0]),
      tAll = ES.extremes(adj, null, last[0]);
    res.today = {
      ex52: t52,
      exAll: tAll,
      paidVsHigh52Pct: t52 ? (paid / t52.high - 1) * 100 : null,
      paidVsLow52Pct: t52 ? (paid / t52.low - 1) * 100 : null,
      paidPos52: ES.rangePosition(paid, t52),
      currentPos52: ES.rangePosition(last[4], t52),
      paidPosAll: ES.rangePosition(paid, tAll),
      currentPosAll: ES.rangePosition(last[4], tAll),
    };
    if (ES.businessDaysBetween(last[0], today) > 3)
      res.notes.push('dernier cours daté du ' + last[0] + ' : comparaison possiblement périmée');
    return res;
  };

  /* ============================ Configuration ============================ */
  ES.DEFAULT_CONFIG = {
    scoringVersion: '2.3.0',
    universe: {
      minAdv20Eur: 1000000,
      minSessions: 200,
      maxStaleBusinessDays: 3,
      maxDailyMovePct: 40,
      suspensionZeroVolumeDays: 5,
      maxAnnualVolPct: 120,
      requireOrdinaryShares: true,
      requireReferenceListing: true,
    },
    insiders: {
      windowMonths: 3,
      clusterMinBuyers: 3,
      clusterWindowDays: 14,
      bigAmountEur: 500000,
      nearLowPct: 25,
      excludePlanned: true,
      excludeLegalEntities: true,
      fallingKnifeNote: true,
      maxFilingLagDays: 30,
      minBuyerEur: 100000,
    },
    pea: { strict: true },
    sources: {
      maxRegistryAgeDays: 7,
      registryByCountry: { FR: 'AMF', BE: 'FSMA', NL: 'AFM', SE: 'FI' },
      acceptAggregatorsAsCoverage: false,
    },
    weights: {
      insiders: {
        cap: 40,
        floor: -10,
        anyBuy: 10,
        amountBig: 10,
        cluster: 12,
        pair: 5,
        coordinatedCluster: -6,
        ceoCfo: 6,
        repeat: 4,
        discountBig: 5,
        discountBigPct: 40,
        discountMedium: 3,
        discountMediumPct: 25,
        panicBuy: 2,
        panicDropPct: 15,
        panicRsi: 30,
        netSeller: -10,
        ceoCfoSale: -5,
      },
      buyback: { cap: 15, floor: -5, announced: 8, executing: 4, largeSize: 3, largeSizePct: 2, suspended: -5 },
      results: {
        cap: 25,
        floor: -10,
        epsStrong: 8,
        epsMild: 4,
        epsStrongPct: 5,
        epsMildPct: 2,
        epsMiss: -6,
        revStrong: 7,
        revMild: 3,
        revStrongPct: 2,
        revMildPct: 0,
        guidanceRaised: 10,
        guidanceLowered: -10,
      },
      market: {
        cap: 20,
        floor: 0,
        trend: 6,
        volume: 6,
        volumeRatio: 1.5,
        liquidity: 4,
        liquidityEur: 5000000,
        goldenCrossAfterBuy: 4,
        relStrength: 4,
        relStrengthPts: 10,
        relWeakPts: 20,
      },
    },
    quality: { minForAlert: 60 },
    display: { scoreCeiling: 60 },
    valuation: { cheapPct: 20, richPct: 30 },
    accounts: { fscoreGood: 7, fscoreBad: 3 }, // F-score de Piotroski : 7 à 9 = comptes solides, 0 à 3 = comptes en dégradation // décote / prime de valorisation par rapport aux pairs jugée nette // note /100 affichée : 100 = maximum réaliste (initiés + marché au plafond = 60 points bruts)
    overheat: { rsiHigh: 75, rsiExtreme: 82, distSma50Pct: 20, ret1mPct: 25, blockAlertsAbove: null },
    alerts: {
      minScore: 45,
      minFamilies: 2,
      recentEventDays: 14,
      mode: 'simulation',
      recipient: '',
      enabled: false,
      blockFragile: true,
      earningsWarnDays: 21,
      buyEmails: true,
    },
    sizing: { riskPct: 1, stopMinPct: 10, stopMaxPct: 30, maxPct: 8 },
    selection: {
      enabled: true,
      size: 5,
      minScore: 30,
      recentDays: 30,
      weekday: 1,
      peaOnly: true,
      requireCeoCfo: false,
    },
    // Classement principal depuis le 17/10/2026 : tendance + comptes sur toutes les sociétés liquides du catalogue, dirigeants en bonus
    rank: {
      version: '3.1.0',
      since: '2026-10-17',
      minTurnoverEur: 1000000,
      highFloor: 0.6,
      insFloor: -15,
      top: 80,
      good: 65,
      selMin: 70,
      selSize: 5,
      w: { mom: 50, high: 10, trend: 15, accounts: 20, calm: 0, insiders: 5 },
    }, // 3.1 : pondération qui tient sur 5 ans (toutes sociétés) et sur 8 ans (> 500 M€)
    exits: { enabled: true, followDays: 365, belowInsiderPricePct: 10, drawdownFromPeakPct: 20 },
    rules: {
      frozenUntil: '',
      reviewMinCases: 50,
      review: { date: '', fixedOn: '', minCases: 50, maxUnderperfPts: 3, waitCostPct: 1 },
    },
    learning: { mode: 'auto', minCases: 60, minT: 2.7, maxStep: 1, horizon: 60, minNew: 20 },
    backtest: { costRoundTripPct: 0.5, horizons: [20, 60, 120], oosStart: '' },
  };
  ES.mergeConfig = function (base, over) {
    var out = JSON.parse(JSON.stringify(base));
    (function rec(a, b) {
      Object.keys(b || {}).forEach(function (k) {
        if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object')
          rec(a[k], b[k]);
        else a[k] = b[k];
      });
    })(out, over);
    return out;
  };
  ES.validateConfig = function (c) {
    var e = [];
    function pos(v, n) {
      if (!(typeof v === 'number' && v >= 0)) e.push(n + ' doit être un nombre positif');
    }
    pos(c.universe.minAdv20Eur, 'universe.minAdv20Eur');
    pos(c.universe.minSessions, 'universe.minSessions');
    pos(c.insiders.clusterMinBuyers, 'insiders.clusterMinBuyers');
    pos(c.insiders.clusterWindowDays, 'insiders.clusterWindowDays');
    if (!(c.insiders.windowMonths >= 1 && c.insiders.windowMonths <= 24)) e.push('insiders.windowMonths entre 1 et 24');
    if (!(c.alerts.minScore >= 0 && c.alerts.minScore <= 100)) e.push('alerts.minScore entre 0 et 100');
    if (['simulation', 'brouillon', 'envoi'].indexOf(c.alerts.mode) < 0)
      e.push('alerts.mode : simulation, brouillon ou envoi');
    if (c.alerts.recipient && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.alerts.recipient))
      e.push('alerts.recipient : adresse email invalide');
    var caps = ['insiders', 'buyback', 'results', 'market'].reduce(function (s, k) {
      return s + (c.weights[k].cap || 0);
    }, 0);
    if (caps !== 100) e.push('la somme des plafonds des familles vaut ' + caps + ' au lieu de 100');
    if (c.rank && c.rank.w) {
      var rw = Object.keys(c.rank.w).reduce(function (t, k) {
        return t + (+c.rank.w[k] || 0);
      }, 0);
      if (rw !== 100) e.push('la somme des poids du classement tendance + comptes vaut ' + rw + ' au lieu de 100');
    }
    if (!c.scoringVersion) e.push('scoringVersion obligatoire');
    return e;
  };

  /* ============================== Univers ============================== */
  /** Statut : 'retenu' | 'rejete' | 'a_examiner' avec motifs. */
  ES.universeStatus = function (inst, cfg) {
    var u = cfg.universe,
      s = inst.stats || { sessions: 0, empty: true },
      rej = [],
      exam = [],
      warn = [];
    if (
      u.requireOrdinaryShares &&
      inst.shareType &&
      !/ordinaire|ordinary|common|stamm|ordinari|ordinaria|gewone/i.test(inst.shareType)
    )
      rej.push('type de titre : ' + inst.shareType);
    if (u.requireOrdinaryShares && !inst.shareType) exam.push('type de titre non renseigné (action ordinaire ?)');
    if (u.requireReferenceListing && inst.isReference === false)
      rej.push('cotation secondaire (une autre cotation fait référence)');
    if (s.empty || !s.sessions) exam.push('aucun cours importé');
    else {
      if (s.sessions < u.minSessions)
        exam.push(
          'historique insuffisant : ' +
            s.sessions +
            ' séances < ' +
            u.minSessions +
            ' (cotation récente ou import partiel ?)'
        );
      if (s.staleBusinessDays > u.maxStaleBusinessDays)
        exam.push('cours périmé : dernier cours le ' + s.lastDate + ' (' + s.staleBusinessDays + ' jours ouvrés)');
      if (s.adv20Eur == null)
        exam.push(
          s.currency && s.currency !== 'EUR'
            ? 'devise ' + s.currency + ' : liquidité en euros non calculée'
            : 'liquidité moyenne sur 20 séances incalculable'
        );
      else if (s.adv20Eur < u.minAdv20Eur)
        rej.push('liquidité ' + fmtEur(s.adv20Eur) + '/jour < ' + fmtEur(u.minAdv20Eur));
      if (s.zeroVolumeStreak >= u.suspensionZeroVolumeDays)
        exam.push('suspension possible : ' + s.zeroVolumeStreak + ' séances sans volume');
      if (s.anomalies && s.anomalies.length)
        exam.push(
          'variation anormale le ' +
            s.anomalies[s.anomalies.length - 1].date +
            (s.anomalies[s.anomalies.length - 1].possibleSplit ? ' (split non déclaré ?)' : '')
        );
      if (s.volAnnPct != null && s.volAnnPct > u.maxAnnualVolPct)
        exam.push('volatilité annualisée ' + Math.round(s.volAnnPct) + ' % > ' + u.maxAnnualVolPct + ' %');
    }
    var status = rej.length ? 'rejete' : exam.length ? 'a_examiner' : 'retenu';
    return { status: status, reasons: rej.concat(exam), warnings: warn };
  };
  /** « 2026-08-06 » → « 06/08/2026 » (affichage). */
  ES.frDate = function (d) {
    return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)
      ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4)
      : d;
  };
  ES.frText = function (txt) {
    return String(txt)
      .replace(/entre le (\d{4}-\d{2}-\d{2}) et le \1/g, 'le $1')
      .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3/$2/$1')
      .replace(/(\d)\.(\d+)(?=\s?(?:%|point|fois|séance))/g, '$1,$2')
      .replace(/(\d) %/g, '$1\u00a0%'); // virgule décimale, espace insécable avant %
  };
  function fmtEur(n) {
    return n >= 999500 ? (n / 1e6).toFixed(1).replace('.', ',') + ' M€' : Math.round(n / 1e3) + ' k€';
  }
  ES.fmtEur = fmtEur;

  /* ========================= Signaux d'initiés ========================= */
  ES.windowStart = function (today, months) {
    return ES.addMonths(today, -months);
  };
  /** Date de disponibilité de l'information : publication si connue, sinon transaction (signalé). */
  ES.availDate = function (t) {
    return t.pubDate || t.txDate;
  };
  ES.activeTx = function (list) {
    return (list || []).filter(function (t) {
      return t && t.status !== 'annulee' && t.status !== 'remplacee';
    });
  };
  /** Clé d'acheteur indépendant ; null si personne liée sans rattachement (non comptée). */
  ES.buyerKey = function (t) {
    if (t.associated) return t.linkedTo ? ES.personKey(t.linkedTo) : null;
    return t.personKey || null;
  };
  /** Déclarant personne morale (holding, société, fonds, fondation…) d'après son nom, toutes langues du périmètre. */
  var LEGAL_FORM_SET = {};
  'ab ag aktieselskabet aps bv bvba commv corp cv eurl ev fcp fcpe gbr gie gmbh inc kg kgaa lda limited llc llp lp ltd ltda nv ohg oy oyj plc sa sapa sarl sas sasu sau sc sca sccl sci scp scpi scrl scs se selarl sgr sicar sicav sim sl slu snc spa sprl srl srls ss ug vof'
    .split(' ')
    .forEach(function (f) {
      LEGAL_FORM_SET[f] = 1;
    });
  // formes courtes qui sont aussi des noms de famille (Sá, Sim, Se…) : retenues seulement en majuscules ou avec des points
  var AMBIG_FORMS = {
    sa: 1,
    se: 1,
    sc: 1,
    ss: 1,
    sim: 1,
    ab: 1,
    as: 1,
    ag: 1,
    kg: 1,
    nv: 1,
    bv: 1,
    sl: 1,
    lp: 1,
    cv: 1,
    ev: 1,
    ug: 1,
    oy: 1,
    gie: 1,
    inc: 0,
  };
  var LEGAL_WORDS =
    /(^| )(holding|holdings|participations?|participaciones|partecipazioni|deelnemingen|beteiligungs?\w*|invest|investissements?|investments?|investment|inversiones|inversora|investimenti|capital|partners|management|gestion|gestora|gestioni|family office|familienstiftung|stiftung|stichting|fondation|foundation|fondazione|fundacion|fonds|fund|funds|trust|beheer|verwaltungs?\w*|vermogensverwaltung|patrimoine|patrimonial|patrimoniale|societe|societa|sociedad|company|compagnie|groupe|group|gruppo|grupo|finanziaria|fiduciaria|immobiliare|cartera|consulting|conseil|ventures|equity|asset|assets|family|familie|famiglia|familia|croissance|gestao|investimentos|administracao|participacoes|sociedade|holdco|maatschap|financiere|finance|industries|industrie|beteiligung)( |$)/;
  var LEGAL_MEMO = {};
  ES.isLegalEntity = function (name, issuer) {
    if (!name) return false;
    var mk = name + '\u0001' + (issuer || '');
    if (mk in LEGAL_MEMO) return LEGAL_MEMO[mk];
    return (LEGAL_MEMO[mk] = isLegalEntityRaw(name, issuer));
  };
  function isLegalEntityRaw(name, issuer) {
    var raw = String(name),
      t = raw
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\./g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    var toks = raw.split(/[\s,;()]+/).filter(Boolean);
    for (var x = 0; x < toks.length; x++) {
      var tk = toks[x],
        nk = tk
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '');
      if (!LEGAL_FORM_SET[nk]) continue;
      if (AMBIG_FORMS[nk] && !(/\./.test(tk) || (tk === tk.toUpperCase() && /[A-Z]{2}/.test(tk)))) continue;
      return true;
    }
    if (/(^| )a s( |$)/.test(t) && /A\/S/.test(raw)) return true;
    if (LEGAL_WORDS.test(t)) return true;
    // Un seul mot (« VALSEBA », « ALTAFI 2 ») : une personne physique a au moins un prénom et un nom
    var words = t.split(' ').filter(function (w) {
      return /[a-z]/.test(w);
    });
    if (words.length === 1 && words[0].length >= 3 && !/[a-z\u00e0-\u00ff][A-Z\u00c0-\u00dd]/.test(raw)) return true; // « DominiqueFOUGERAT » : prénom et nom collés
    // Le déclarant est l'émetteur lui-même (rachat d'actions déclaré comme une opération d'initié)
    if (issuer) {
      var i = String(issuer)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\./g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
      if (i && (t === i || (i.length >= 4 && t.indexOf(i) === 0))) return true;
    }
    return false;
  }
  /** Société exclue du comptage : par défaut, seules les sociétés qui ne sont pas la holding personnelle d'un dirigeant
   *  (fonds, investisseur, l'émetteur lui-même). Mode « strict » : toutes les sociétés. */
  ES.excludedEntity = function (t, cfg) {
    var m = cfg.insiders.excludeLegalEntities;
    if (!m || !ES.isLegalEntity(t.person, t.issuer)) return false;
    return m === 'strict' || !t.associated;
  };
  ES.isPanic = function (a, wi) {
    return !!a && ((a.drop10 != null && a.drop10 <= -wi.panicDropPct) || (a.rsi14 != null && a.rsi14 <= wi.panicRsi));
  };
  /** Argumentaire en tête d'email : principe, chiffres académiques, et nos propres mesures pour le profil de signal le plus proche. */
  /** Secteur d'activité en français (classification Yahoo Finance). */
  var SECTORS_FR = {
    'Basic Materials': 'Matériaux de base',
    'Communication Services': 'Médias et télécoms',
    'Consumer Cyclical': 'Consommation cyclique',
    'Consumer Defensive': 'Consommation courante',
    Energy: 'Énergie',
    'Financial Services': 'Finance',
    Healthcare: 'Santé',
    Industrials: 'Industrie',
    'Real Estate': 'Immobilier',
    Technology: 'Technologie',
    Utilities: 'Services aux collectivités',
  };
  ES.INDUSTRIES_FR = {
    'Advertising Agencies': 'Agences de publicité',
    'Aerospace & Defense': 'Aéronautique et défense',
    'Agricultural Inputs': 'Intrants agricoles',
    Airlines: 'Compagnies aériennes',
    'Apparel Manufacturing': 'Fabrication de vêtements',
    'Apparel Retail': 'Distribution de vêtements',
    'Asset Management': "Gestion d'actifs",
    'Auto & Truck Dealerships': 'Concessionnaires automobiles',
    'Auto Manufacturers': 'Constructeurs automobiles',
    'Auto Parts': 'Équipementiers automobiles',
    'Banks - Diversified': 'Banques diversifiées',
    'Banks - Regional': 'Banques régionales',
    'Beverages - Brewers': 'Brasseurs',
    'Beverages - Non-Alcoholic': 'Boissons sans alcool',
    'Beverages - Wineries & Distilleries': 'Vins et spiritueux',
    Biotechnology: 'Biotechnologies',
    Broadcasting: 'Télévision et radio',
    'Building Materials': 'Matériaux de construction',
    'Building Products & Equipment': 'Produits et équipements du bâtiment',
    'Business Equipment & Supplies': 'Équipements de bureau',
    'Capital Markets': 'Marchés de capitaux',
    Chemicals: 'Chimie',
    'Communication Equipment': 'Équipements de communication',
    'Computer Hardware': 'Matériel informatique',
    Conglomerates: 'Conglomérats',
    'Consulting Services': 'Conseil',
    'Consumer Electronics': 'Électronique grand public',
    'Credit Services': 'Services de crédit',
    'Department Stores': 'Grands magasins',
    'Diagnostics & Research': 'Diagnostic et recherche',
    'Drug Manufacturers - General': 'Laboratoires pharmaceutiques',
    'Drug Manufacturers - Specialty & Generic': 'Pharmacie de spécialité et génériques',
    'Electrical Equipment & Parts': 'Équipements électriques',
    'Electronic Components': 'Composants électroniques',
    'Electronic Gaming & Multimedia': 'Jeux vidéo et multimédia',
    'Electronics & Computer Distribution': 'Distribution électronique et informatique',
    'Engineering & Construction': 'Ingénierie et construction',
    Entertainment: 'Divertissement',
    'Farm & Heavy Construction Machinery': 'Machines agricoles et de chantier',
    'Farm Products': 'Produits agricoles',
    'Financial Conglomerates': 'Conglomérats financiers',
    'Financial Data & Stock Exchanges': 'Données financières et Bourses',
    'Food Distribution': 'Distribution alimentaire',
    'Footwear & Accessories': 'Chaussures et accessoires',
    'Furnishings, Fixtures & Appliances': 'Ameublement et électroménager',
    Gambling: "Jeux d'argent",
    'Grocery Stores': 'Supermarchés',
    'Health Information Services': 'Informatique de santé',
    'Home Improvement Retail': 'Bricolage',
    'Household & Personal Products': "Produits ménagers et d'hygiène",
    'Industrial Distribution': 'Distribution industrielle',
    'Information Technology Services': 'Services informatiques',
    'Insurance - Diversified': 'Assurance diversifiée',
    'Insurance - Property & Casualty': 'Assurance dommages',
    'Insurance - Reinsurance': 'Réassurance',
    'Integrated Freight & Logistics': 'Transport et logistique',
    'Internet Content & Information': 'Contenus internet',
    'Internet Retail': 'Commerce en ligne',
    Leisure: 'Loisirs',
    Lodging: 'Hôtellerie',
    'Luxury Goods': 'Luxe',
    'Medical Care Facilities': 'Établissements de santé',
    'Medical Devices': 'Dispositifs médicaux',
    'Medical Distribution': 'Distribution médicale',
    'Medical Instruments & Supplies': 'Instruments et fournitures médicales',
    'Metal Fabrication': 'Métallurgie',
    'Oil & Gas E&P': 'Exploration-production pétrolière',
    'Oil & Gas Equipment & Services': 'Services pétroliers',
    'Oil & Gas Integrated': 'Pétrole et gaz intégrés',
    'Oil & Gas Midstream': 'Transport de pétrole et gaz',
    'Oil & Gas Refining & Marketing': 'Raffinage et distribution pétrolière',
    'Other Precious Metals & Mining': 'Métaux précieux et mines',
    'Packaged Foods': 'Agroalimentaire',
    'Packaging & Containers': 'Emballages',
    'Paper & Paper Products': 'Papier',
    'Personal Services': 'Services aux particuliers',
    'Pharmaceutical Retailers': 'Pharmacies',
    'Pollution & Treatment Controls': 'Traitement et dépollution',
    Publishing: 'Édition',
    'REIT - Diversified': 'Foncière diversifiée',
    'REIT - Industrial': 'Foncière logistique et industrielle',
    'REIT - Office': 'Foncière de bureaux',
    'REIT - Residential': 'Foncière résidentielle',
    'REIT - Retail': 'Foncière commerciale',
    Railroads: 'Ferroviaire',
    'Real Estate - Development': 'Promotion immobilière',
    'Real Estate - Diversified': 'Immobilier diversifié',
    'Real Estate Services': 'Services immobiliers',
    'Recreational Vehicles': 'Véhicules de loisirs',
    'Rental & Leasing Services': 'Location et crédit-bail',
    'Resorts & Casinos': 'Complexes de loisirs et casinos',
    Restaurants: 'Restauration',
    'Scientific & Technical Instruments': 'Instruments scientifiques et techniques',
    'Security & Protection Services': 'Sécurité et protection',
    'Semiconductor Equipment & Materials': 'Équipements pour semi-conducteurs',
    Semiconductors: 'Semi-conducteurs',
    'Software - Application': 'Logiciels applicatifs',
    'Software - Infrastructure': "Logiciels d'infrastructure",
    Solar: 'Solaire',
    'Specialty Business Services': 'Services aux entreprises',
    'Specialty Chemicals': 'Chimie de spécialité',
    'Specialty Industrial Machinery': 'Machines industrielles spécialisées',
    'Specialty Retail': 'Distribution spécialisée',
    'Staffing & Employment Services': 'Travail temporaire et recrutement',
    Steel: 'Acier',
    'Telecom Services': 'Télécommunications',
    'Textile Manufacturing': 'Textile',
    'Tools & Accessories': 'Outillage',
    'Travel Services': 'Services de voyage',
    'Utilities - Diversified': 'Services aux collectivités diversifiés',
    'Utilities - Regulated Electric': 'Électricité réglementée',
    'Utilities - Regulated Gas': 'Gaz réglementé',
    'Utilities - Renewable': 'Énergies renouvelables',
    'Waste Management': 'Gestion des déchets',
    Gold: 'Or',
    Copper: 'Cuivre',
    Aluminum: 'Aluminium',
    'Coking Coal': 'Charbon',
    'Thermal Coal': 'Charbon',
    Uranium: 'Uranium',
    Silver: 'Argent',
    'Lumber & Wood Production': 'Bois',
    Tobacco: 'Tabac',
    Confectioners: 'Confiserie',
    'Discount Stores': 'Distribution discount',
    'Education & Training Services': 'Éducation et formation',
    'Insurance - Life': 'Assurance vie',
    'Insurance Brokers': 'Courtage en assurance',
    'Insurance - Specialty': 'Assurance spécialisée',
    'Marine Shipping': 'Transport maritime',
    Trucking: 'Transport routier',
    'Airports & Air Services': 'Aéroports',
    'Infrastructure Operations': "Exploitation d'infrastructures",
    'Utilities - Independent Power Producers': "Producteurs d'électricité indépendants",
    'Utilities - Regulated Water': 'Eau',
    'Real Estate - Specialty': 'Immobilier spécialisé',
    'REIT - Healthcare Facilities': 'Foncière de santé',
    'REIT - Hotel & Motel': 'Foncière hôtelière',
    'REIT - Specialty': 'Foncière spécialisée',
    'Mortgage Finance': 'Crédit immobilier',
    'Banks - Diversified ': 'Banques diversifiées',
    'Shell Companies': 'Sociétés coquilles',
    'Oil & Gas Drilling': 'Forage pétrolier',
    'Electronics & Computer Distribution ': 'Distribution électronique',
    'Computer Distribution': 'Distribution informatique',
    'Semiconductor Memory': 'Mémoires',
    'Scientific Instruments': 'Instruments scientifiques',
  };
  ES.industryFr = function (s) {
    return s ? ES.INDUSTRIES_FR[s] || String(s) : null;
  };
  ES.sectorFr = function (s) {
    return s ? SECTORS_FR[s] || String(s) : null;
  };
  /** Résultat mesuré d'un groupe de signaux, échantillon et hors échantillon réunis. */
  ES.groupOutcome = function (results, group, horizon) {
    var o = {
      n: 0,
      up: 0,
      mean: 0,
      nEx: 0,
      beat: 0,
      meanEx: 0,
      nEx2: 0,
      beat2: 0,
      meanEx2: 0,
      nSec: 0,
      beatSec: 0,
      meanSec: 0,
    };
    (results || [])
      .filter(function (r) {
        return r.group === group && r.horizon === horizon;
      })
      .forEach(function (r) {
        o.n += r.n;
        o.up += r.hit * r.n;
        o.mean += r.mean * r.n;
        if (r.nExcess) {
          o.nEx += r.nExcess;
          o.beat += r.hitExcess * r.nExcess;
          o.meanEx += r.meanExcess * r.nExcess;
        }
        if (r.nEx2) {
          o.nEx2 += r.nEx2;
          o.beat2 += r.hitEx2 * r.nEx2;
          o.meanEx2 += r.meanEx2 * r.nEx2;
        }
        if (r.nSec) {
          o.nSec += r.nSec;
          o.beatSec += r.hitSec * r.nSec;
          o.meanSec += r.meanSec * r.nSec;
        }
      });
    if (o.n) {
      o.up /= o.n;
      o.mean /= o.n;
    }
    if (o.nEx) {
      o.beat /= o.nEx;
      o.meanEx /= o.nEx;
    }
    if (o.nEx2) {
      o.beat2 /= o.nEx2;
      o.meanEx2 /= o.nEx2;
    }
    if (o.nSec) {
      o.beatSec /= o.nSec;
      o.meanSec /= o.nSec;
    }
    return o;
  };
  /** « Pourquoi cette méthode » : fondement académique + ce que nos propres données mesurent, sans enjoliver. */
  ES.methodRationale = function (results, cfg, since) {
    var H = 60,
      pc = function (v) {
        return (v >= 0 ? '+' : '') + v.toFixed(1).replace('.', ',') + ' %';
      };
    var p1 =
      "Pourquoi cette méthode ? Un dirigeant qui achète des actions de sa propre société avec son argent connaît mieux que personne ses perspectives : il ne le fait que s'il juge le cours trop bas. " +
      "Les études académiques mesurent une surperformance d'environ 0,4 % par mois après ces achats (Jeng, Metrick et Zeckhauser, marché américain), plus nette sur les petites et moyennes valeurs, " +
      "quand l'achat est important, quand plusieurs dirigeants achètent ensemble ou après une forte baisse. D'où nos filtres : au moins " +
      fmtEur(cfg.insiders.minBuyerEur) +
      " par dirigeant, décote par rapport au plus haut de l'année, achat du DG ou du DAF, cluster, société financièrement solide.";
    var lines = [],
      labels = [
        ['Achat volontaire', "achat de dirigeant d'au moins " + fmtEur(cfg.insiders.minBuyerEur)],
        [
          'Décote ≥ ' + cfg.weights.insiders.discountMediumPct + ' %',
          'même achat, payé au moins ' + cfg.weights.insiders.discountMediumPct + ' % sous le plus haut 52 semaines',
        ],
        ['Achat DG ou DAF', 'achat du DG ou du DAF'],
      ];
    var total = 0,
      best = 0;
    labels.forEach(function (l) {
      var o = ES.groupOutcome(results, l[0], H);
      if (!o.n) return;
      total = Math.max(total, o.n);
      best = Math.max(best, o.nEx ? o.beat : 0);
      lines.push(
        '• ' +
          l[1] +
          ' : le cours était plus haut ' +
          H +
          ' séances plus tard (environ 3 mois) dans ' +
          Math.round(o.up) +
          ' % des cas, variation moyenne ' +
          pc(o.mean) +
          (o.nEx ? ', mieux que le CAC 40 dans ' + Math.round(o.beat) + ' % des cas' : '') +
          ' (' +
          o.n +
          ' cas).'
      );
    });
    var p2 =
      'Ce que mesurent nos propres données européennes' +
      (since ? ' (déclarations depuis le ' + since + ')' : '') +
      ', coûts de transaction déduits :';
    var p3 = !lines.length
      ? 'Pas encore assez de recul pour mesurer : les premiers résultats à 3 mois arrivent avec le temps.'
      : (total < 100 ? 'Recul encore court (moins de 100 cas) : ces chiffres se précisent chaque soir. ' : '') +
        (best < 55
          ? "Pour l'instant, nos données ne montrent pas d'avantage net : cette liste sert à étudier des dossiers, pas à acheter les yeux fermés."
          : "Le signal se confirme sur nos données, sans garantie pour l'avenir.");
    var text = p1 + '\n\n' + p2 + '\n' + (lines.length ? lines.join('\n') + '\n' : '') + p3;
    var html =
      '<div style="background:#EEF6F2;border-left:4px solid #0D6A56;padding:10px 14px;margin:0 0 14px;font-size:13px;line-height:1.45"><b>Pourquoi cette méthode ?</b><br>' +
      esc(p1.replace(/^Pourquoi cette méthode \? /, '')) +
      '<br><br>' +
      esc(p2) +
      (lines.length
        ? '<ul style="margin:6px 0 6px 18px;padding:0">' +
          lines
            .map(function (l) {
              return '<li>' + esc(l.replace(/^• /, '')) + '</li>';
            })
            .join('') +
          '</ul>'
        : '<br>') +
      '<i>' +
      esc(p3) +
      '</i></div>';
    return { text: text, html: html };
  };
  ES.emailRationale = function (results, group, horizon) {
    var rows = (results || []).filter(function (r) {
      return r.group === group && r.horizon === horizon && r.nExcess;
    });
    var n = 0,
      hit = 0,
      mean = 0;
    rows.forEach(function (r) {
      n += r.nExcess;
      hit += r.hitExcess * r.nExcess;
      mean += r.meanExcess * r.nExcess;
    });
    var p1 =
      "Quand un dirigeant achète des actions de sa société avec son propre argent, il signale qu'il juge le cours trop bas. Les études académiques mesurent en moyenne environ +0,4 % par mois de surperformance après ces achats (Jeng, Metrick et Zeckhauser, marché américain 1975-1996) ; l'effet est plus net quand plusieurs dirigeants achètent ensemble ou après une forte baisse.";
    var p2;
    if (!n) p2 = 'Nos propres mesures sur ce type de signal (« ' + group + ' ») ne sont pas encore disponibles.';
    else {
      hit /= n;
      mean /= n;
      var o = ES.groupOutcome(results, group, horizon);
      p2 =
        'Sur les ' +
        n +
        ' cas « ' +
        group +
        ' » que nous avons suivis, le cours était plus haut ' +
        horizon +
        ' séances plus tard (environ 3 mois) dans ' +
        Math.round(o.up) +
        ' % des cas et a battu le CAC 40 dans ' +
        Math.round(hit) +
        ' % des cas à ' +
        horizon +
        ' séances, avec un écart moyen de ' +
        (mean >= 0 ? '+' : '') +
        mean.toFixed(1).replace('.', ',') +
        ' point' +
        (Math.abs(mean) >= 2 ? 's' : '') +
        ', frais compris.';
      if (n < 30) p2 += ' Échantillon encore trop petit pour conclure.';
      else if (mean < 0)
        p2 +=
          " Sur la période récente, ce signal seul n'a pas battu le marché : ce sont les combinaisons (décote, tendance, plusieurs signaux) qui font le tri.";
    }
    return {
      text: p1 + '\n' + p2,
      html:
        '<div style="background:#EEF6F2;border-left:4px solid #0D6A56;padding:10px 14px;margin:0 0 14px;font-size:13px;line-height:1.45"><b>Pourquoi cette alerte ?</b><br>' +
        esc(p1) +
        '<br><br>' +
        esc(p2) +
        '</div>',
    };
  };
  /** Solidité financière (dernières données publiées, non historisées) : solide / fragile / inconnu. */
  ES.financialHealth = function (f) {
    if (!f || typeof f !== 'object')
      return { status: 'inconnu', reasons: ['données financières indisponibles'], notes: [] };
    var sec = String(f.sector || '') + ' ' + String(f.industry || '');
    // Dette non comparable : banques, assurances, foncières (jugées sur la valeur des actifs) et constructeurs automobiles (dette de leur banque captive)
    var fin =
      /financial|bank|insurance|banque|assurance|real estate|reit|auto manufacturers|rental & leasing|asset management/i.test(
        sec
      );
    var maxLev = /utilit|waste|infrastructure|telecom|toll|railroad/i.test(sec) ? 7 : 4.5; // dette Yahoo y compris loyers (IFRS 16) ; secteurs régulés : endettement plus élevé normal
    var reasons = [],
      notes = [];
    var debt = f.totalDebt,
      cash = f.totalCash,
      ebitda = f.ebitda,
      net = debt != null && cash != null ? debt - cash : null;
    if (!fin && net != null) {
      if (ebitda != null && ebitda > 0) {
        var lev = net / ebitda;
        if (lev > maxLev)
          reasons.push('dette nette (loyers compris) égale à ' + lev.toFixed(1).replace('.', ',') + " fois l'EBITDA");
        else if (lev < 0) notes.push('trésorerie nette positive');
        else notes.push('dette nette ' + lev.toFixed(1).replace('.', ',') + " fois l'EBITDA");
      } else if (ebitda != null && ebitda <= 0 && net > 0) reasons.push('EBITDA négatif avec une dette nette');
    }
    if (!fin && f.freeCashflow != null && f.freeCashflow < 0 && (ebitda == null || ebitda <= 0) && cash != null) {
      var runway = cash / -f.freeCashflow;
      if (runway < 2)
        reasons.push(
          'trésorerie couvrant environ ' +
            (runway < 1 ? "moins d'un an" : Math.round(runway * 10) / 10 + ' an(s)').replace('.', ',') +
            ' de consommation au rythme actuel'
        );
    }
    if (f.profitMargins != null && f.profitMargins < -0.15)
      reasons.push('pertes importantes (marge nette ' + Math.round(f.profitMargins * 100) + ' %)');
    if (
      !fin &&
      f.freeCashflow != null &&
      f.operatingCashflow != null &&
      f.freeCashflow < 0 &&
      f.operatingCashflow < 0 &&
      (f.profitMargins == null || f.profitMargins < 0)
    )
      reasons.push("l'activité consomme de la trésorerie et perd de l'argent");
    if (!fin && f.currentRatio != null && f.currentRatio < 0.8)
      notes.push('liquidité de court terme tendue (ratio ' + f.currentRatio.toFixed(2).replace('.', ',') + ')');
    if (f.freeCashflow != null && f.freeCashflow > 0) notes.push('flux de trésorerie disponible positif');
    var known = [debt, cash, ebitda, f.profitMargins, f.freeCashflow].filter(function (v) {
      return v != null;
    }).length;
    if (!reasons.length && (known < 2 || (!fin && debt == null && cash == null)))
      return {
        status: 'inconnu',
        reasons: ['données financières trop incomplètes (dette et trésorerie inconnues)'],
        notes: notes,
      };
    return {
      status: reasons.length ? 'fragile' : 'solide',
      reasons: reasons,
      notes: notes,
      asOf: f.asOf || null,
      financial: fin,
    };
  };
  ES.significantBuys = function (buys, cfg) {
    var min = cfg.insiders.minBuyerEur || 0,
      w = cfg.insiders.clusterWindowDays;
    if (!min) return { kept: buys, small: [] };
    var kept = [],
      small = [],
      byKey = {};
    // regroupement par acheteur d'abord : l'historique long (plusieurs milliers d'achats par société) reste rapide
    buys.forEach(function (b) {
      var k = ES.buyerKey(b) || b.personKey;
      (byKey[k] = byKey[k] || []).push(b);
    });
    buys.forEach(function (t) {
      var e = ES.toEur(t.amount, t.currency);
      if (e == null) {
        kept.push(t);
        return;
      } // montant inconnu ou hors euro : non filtrable, conservé
      var k = ES.buyerKey(t) || t.personKey,
        from = ES.addDays(t.txDate, -(w - 1)),
        pub = ES.availDate(t),
        tot = 0;
      byKey[k].forEach(function (b) {
        if (b.txDate >= from && b.txDate <= t.txDate && ES.availDate(b) <= pub)
          tot += ES.toEur(b.amount, b.currency) || 0;
      });
      (tot >= min ? kept : small).push(t);
    });
    return { kept: kept, small: small };
  };
  /** Numéro de semaine ISO (« 2026-W41 »). */
  /** Jour du calcul du soir, à l'heure de Paris. Un calcul qui finit après minuit (départ retardé de 3 heures ou plus par GitHub)
   *  reste daté de la séance de la veille jusqu'à 6 h, comme les cours de secours (scrapers/backup_prices.py) : avant le
   *  23/10/2026, il était daté du lendemain (samedi pour un vendredi soir). */
  ES.parisDay = function (now) {
    var parts = new Intl.DateTimeFormat('fr-CA', {
      timeZone: 'Europe/Paris',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now instanceof Date ? now : new Date());
    var g = function (k) {
      var x = parts.filter(function (p) {
        return p.type === k;
      })[0];
      return x ? x.value : '';
    };
    var d = g('year') + '-' + g('month') + '-' + g('day');
    return +g('hour') < 6 ? ES.addDays(d, -1) : d;
  };
  ES.isoWeek = function (day) {
    var d = new Date(day + 'T12:00:00Z'),
      wd = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - wd + 3);
    var y = d.getUTCFullYear(),
      j4 = new Date(Date.UTC(y, 0, 4)),
      w = 1 + Math.round(((d - j4) / 864e5 - 3 + ((j4.getUTCDay() + 6) % 7)) / 7);
    return y + '-W' + (w < 10 ? '0' : '') + w;
  };
  /**
   * Sélection courte : les N meilleurs dossiers parmi les sociétés achetées récemment par un dirigeant.
   * Filtres durs : titre retenu, données fiables, pas de fragilité financière, achat significatif publié depuis
   * moins de recentDays jours, score ≥ minScore. Tri : score, puis décote.
   * cands : [{ isin, inst, score, quality, universe }]
   */
  /** Raisons pour lesquelles une société ne peut pas entrer dans la sélection de la semaine (liste vide = éligible). */
  ES.selectionBlockers = function (c, cfg, today) {
    var S = cfg.selection,
      sc = c.score,
      out = [],
      health = ES.financialHealth(c.inst.fund);
    if (!sc || !sc.buys.length)
      return [
        'aucun achat significatif de dirigeant (au moins ' +
          fmtEur(cfg.insiders.minBuyerEur) +
          ') sur ' +
          cfg.insiders.windowMonths +
          ' mois',
      ];
    if (c.universe && c.universe.status !== 'retenu')
      out.push(
        'titre non retenu : ' + ((c.universe.reasons || [])[0] || 'liquidité ou historique de cours insuffisant')
      );
    if (health.status === 'fragile') out.push('solidité financière fragile : ' + health.reasons.join(', '));
    if (S.peaOnly !== false && c.inst.peaStatus === 'non_eligible')
      out.push('non éligible au PEA' + (c.inst.peaSource ? ' (' + c.inst.peaSource + ')' : ''));
    if (c.quality && (c.quality.total < cfg.quality.minForAlert || (c.quality.coverage && !c.quality.coverage.ok)))
      out.push('données incomplètes (qualité ' + c.quality.total + '/100)');
    if (sc.ambiguousCount) out.push('déclaration ambiguë à vérifier');
    if (sc.total < S.minScore)
      out.push('note ' + ES.note(sc.total, cfg) + '/100, sous le seuil de ' + ES.note(S.minScore, cfg));
    var from = ES.addDays(today, -S.recentDays);
    if (
      !sc.buys.some(function (t) {
        return ES.availDate(t) >= from;
      })
    )
      out.push('dernier achat significatif publié il y a plus de ' + S.recentDays + ' jours');
    else if (
      S.requireCeoCfo &&
      !sc.buys.some(function (t) {
        return (t.ceo || t.cfo) && ES.availDate(t) >= from;
      })
    )
      out.push(
        "pas d'achat du DG ou du DAF ces " + S.recentDays + ' derniers jours (seul signal qui tient sur nos données)'
      );
    if (sc.sellEur > sc.buyEur && sc.sellEur > 0) out.push("les dirigeants vendent plus qu'ils n'achètent");
    var fs = c.inst.accounts && c.inst.accounts.fscore && !c.inst.accounts.fscore.na ? c.inst.accounts.fscore.f9 : null;
    if (fs != null && fs <= 1) out.push('comptes en forte dégradation (F-score ' + fs + '/9)');
    return out;
  };
  /**
   * Signaux croisés, lisibles d'un coup d'œil : { k, icon, text, tone: good | warn | bad | info }.
   * Ventes à découvert : avertissement rouge ; face à des achats forts de dirigeants, « duel » (issue binaire, risque élevé).
   */
  ES.crossSignals = function (inst, sc, cfg) {
    var out = [],
      push = function (k, icon, text, tone) {
        out.push({ k: k, icon: icon, text: text, tone: tone });
      };
    if (!sc) return out;
    var ceo = sc.buys.some(function (t) {
        return t.ceo || t.cfo;
      }),
      big = sc.buyEur >= cfg.insiders.bigAmountEur,
      cl = sc.cluster && sc.cluster.count >= cfg.insiders.clusterMinBuyers;
    var strongInsider = sc.buys.length && (ceo || big || cl);
    if (ceo) push('ceo', '👔', 'le DG ou le DAF achète', 'good');
    if (cl) push('cluster', '👥', sc.cluster.count + ' dirigeants achètent', 'good');
    if (big) push('big', '💰', fmtEur(sc.buyEur) + ' achetés', 'good');
    // Depuis le barème 2.4 : une forte décote ou un achat dans la panique n'est plus un argument (titres à 40 % ou plus sous leur plus haut : −3,6 points à 6 mois)
    if (sc.discount && sc.discount.pct >= cfg.weights.insiders.discountMediumPct)
      push(
        'disc',
        '🏷️',
        'payé ' + Math.round(sc.discount.pct) + ' % sous le plus haut : cours en forte baisse',
        'warn'
      );
    if (sc.panicBuy) push('panic', '😱', 'achat dans la panique : point bas non garanti', 'warn');
    if (sc.trendUp) push('trend', '📈', 'moyenne 50 jours au-dessus de la 200 jours', 'good');
    if (sc.fallingKnife) push('knife', '🔻', 'cours en repli', 'warn');
    var p = inst.peer;
    if (p && p.discountPct >= cfg.valuation.cheapPct)
      push('cheap', '💶', Math.round(p.discountPct) + ' % moins chère que ses pairs', 'good');
    else if (p && p.discountPct <= -cfg.valuation.richPct)
      push('rich', '💸', Math.round(-p.discountPct) + ' % plus chère que ses pairs', 'warn');
    // valeur comptable et intrinsèque (lecture, sans poids dans la note)
    var vv = inst.value ? ES.valueView(inst.value) : null;
    if (vv && vv.chip) {
      if (vv.tone === 'good') push('value', '💎', vv.chip, 'good');
      else if (inst.value.negEquity) push('negEquity', '🕳️', 'fonds propres négatifs', 'bad');
      else if (inst.value.zone === 'above') push('valueRich', '🎈', vv.chip, 'warn');
      else if (inst.value.pb < 1)
        push(
          'belowBook',
          '📘',
          vv.chip + (inst.value.lossMaking ? ' (mais en pertes)' : ' (rentabilité faible)'),
          'info'
        );
    }
    var pos = inst.position;
    if (pos && (pos.key === 'leader' || pos.key === 'challenger'))
      push('pos', '🏆', (pos.key === 'leader' ? 'leader' : 'challenger') + ' de son industrie', 'good');
    var sh = inst.shorts;
    if (sh && sh.totalPct >= 2) {
      if (strongInsider)
        push(
          'duel',
          '⚡',
          'duel : ' +
            String(sh.totalPct).replace('.', ',') +
            ' % vendus à découvert contre des achats forts de dirigeants',
          'warn'
        );
      push(
        'short',
        '⚠️',
        String(sh.totalPct).replace('.', ',') + ' % du capital vendu à découvert (' + sh.holders + ' fonds)',
        sh.totalPct >= 5 ? 'bad' : 'warn'
      );
    } else if (sh) push('short', '⚠️', String(sh.totalPct).replace('.', ',') + ' % vendu à découvert', 'warn');
    var bp = inst.buyerProfiles || {},
      bpl = Object.keys(bp).map(function (k) {
        return bp[k];
      });
    if (
      bpl.length &&
      bpl.some(function (b) {
        return b.routine === 'inhabituel';
      })
    )
      push('opportunistic', '🧭', 'achat inhabituel pour ce dirigeant', 'good');
    else if (
      bpl.length &&
      bpl.every(function (b) {
        return b.routine === 'habituel';
      })
    )
      push('routine', '🔁', 'achat habituel (même période chaque année ou achats en continu) : peu informatif', 'warn');
    var tr = bpl
      .filter(function (b) {
        return b.track && b.track.n >= 2;
      })
      .sort(function (a, b) {
        return b.track.n - a.track.n;
      })[0];
    if (tr)
      push(
        'track',
        '🏅',
        'palmarès du dirigeant : ' +
          tr.track.beat +
          ' de ses ' +
          tr.track.n +
          ' achats passés ' +
          (tr.track.beat > 1 ? 'ont' : 'a') +
          ' battu le CAC 40',
        tr.track.beat / tr.track.n >= 0.6 ? 'good' : tr.track.beat / tr.track.n <= 0.34 ? 'bad' : 'info'
      );
    if (
      bpl.some(function (b) {
        return b.record;
      })
    )
      push('record', '💪', 'achat record pour ce dirigeant', 'good');
    var acc = inst.accounts,
      fs = acc && acc.fscore && !acc.fscore.na ? acc.fscore.f9 : null;
    // Lecture des comptes complète (pertes, levier, trésorerie) quand elle existe, sinon F-score seul
    var at =
      acc && acc.plain && acc.plain.tone !== 'na'
        ? acc.plain.tone
        : fs == null
          ? null
          : fs >= cfg.accounts.fscoreGood
            ? 'good'
            : fs <= cfg.accounts.fscoreBad
              ? 'bad'
              : 'mixed';
    if (at)
      push(
        'fscore',
        '📊',
        'comptes ' +
          { good: 'solides', mixed: 'mitigés', bad: 'fragiles' }[at] +
          (fs != null ? ' (F-score ' + fs + '/9)' : ''),
        at === 'good' ? 'good' : at === 'bad' ? 'bad' : 'info'
      );
    var az = acc && acc.altman && !acc.altman.na ? acc.altman : null,
      bm = acc && acc.beneish && !acc.beneish.na ? acc.beneish : null;
    if (az && az.zone === 'distress')
      push(
        'altman',
        '🧯',
        "risque de défaillance (score d'Altman " + String(az.z).replace('.', ',') + ', zone de détresse)',
        'bad'
      );
    if (bm && bm.flag)
      push('beneish', '🔍', 'comptes à vérifier (score de Beneish ' + String(bm.m).replace('.', ',') + ')', 'warn');
    var rv = +inst.revision30d;
    if (Number.isFinite(rv) && rv >= 1)
      push(
        'revUp',
        '🔭',
        'analystes : prévisions de bénéfice relevées de ' +
          (Math.round(rv * 10) / 10).toString().replace('.', ',') +
          ' % en 30 jours',
        'good'
      );
    else if (Number.isFinite(rv) && rv <= -1)
      push(
        'revDown',
        '🔭',
        'analystes : prévisions de bénéfice abaissées de ' +
          (Math.round(-rv * 10) / 10).toString().replace('.', ',') +
          ' % en 30 jours',
        'warn'
      );
    var fv = inst.forecast ? ES.forecastView(inst.forecast, inst.fund) : null;
    if (fv && !fv.na && fv.tone === 'good')
      push(
        'forecast',
        '🔮',
        'analystes : bénéfices attendus en hausse' +
          (fv.epsG1 != null ? ' (' + (fv.epsG1 > 0 ? '+' : '') + Math.round(fv.epsG1) + " % l'an prochain)" : ''),
        'good'
      );
    else if (fv && !fv.na && fv.tone === 'bad')
      push(
        'forecast',
        '🔮',
        fv.lossNext
          ? 'analystes : pertes encore attendues'
          : fv.rev90 != null && fv.rev90 <= -10
            ? 'analystes : prévisions abaissées de ' + Math.round(-fv.rev90) + ' % en 90 jours'
            : 'analystes : recul des bénéfices attendu',
        'warn'
      );
    var ow = ES.ownership(inst.fund);
    if (ow.controlled && sc.buys.length)
      push(
        'control',
        '🏛️',
        'société contrôlée (' +
          Math.round(ow.insidersPct) +
          ' % détenus par les dirigeants et proches) : un achat peut viser le contrôle plus que refléter une information',
        ow.insidersPct >= 50 ? 'warn' : 'info'
      );
    var h = ES.financialHealth(inst.fund);
    if (h.status === 'fragile') push('fragile', '🩺', 'solidité financière fragile', 'bad');
    if (inst.peaStatus === 'non_eligible') push('pea', '🚫', 'hors PEA', 'bad');
    if (sc.sellEur > sc.buyEur && sc.sellEur > 0) push('sellers', '🔴', 'dirigeants vendeurs nets', 'bad');
    if (inst.nextEarnings) push('earn', '📅', 'résultats le ' + ES.frDate(inst.nextEarnings), 'info');
    return out;
  };
  /**
   * Avis croisé (aide à la décision, jamais un ordre) : priority | watch | wait | avoid, avec ses raisons.
   * Croise la note, le repère historique, la solidité, la valorisation, les ventes à découvert, la tendance et le calendrier.
   */
  ES.advice = function (inst, sc, cfg, opts) {
    opts = opts || {};
    var sig = ES.crossSignals(inst, sc, cfg),
      has = function (k) {
        return sig.some(function (x) {
          return x.k === k;
        });
      };
    var why = [],
      A = {
        priority: { icon: '🟢', label: 'À étudier en priorité' },
        watch: { icon: '🟡', label: 'À surveiller' },
        wait: { icon: '⚪', label: 'Attendre' },
        avoid: { icon: '🔴', label: "Éviter pour l'instant" },
      };
    var mk = function (k) {
      return { key: k, icon: A[k].icon, label: A[k].label, why: why, signals: sig };
    };
    if (!sc || !sc.buys.length) {
      why.push('aucun achat significatif de dirigeant récent');
      return mk('wait');
    }
    if (has('fragile')) why.push('solidité financière fragile : la baisse du cours peut être justifiée');
    if (has('pea') && cfg.selection.peaOnly !== false) why.push('non éligible au PEA');
    if (has('sellers')) why.push("les dirigeants vendent plus qu'ils n'achètent");
    var accF = inst.accounts && inst.accounts.fscore && !inst.accounts.fscore.na ? inst.accounts.fscore.f9 : null;
    if (accF != null && accF <= 1) why.push('comptes en forte dégradation (F-score ' + accF + '/9)');
    if (opts.universe && opts.universe.status === 'rejete') why.push('titre peu liquide ou historique insuffisant');
    if (why.length) return mk('avoid');
    var lab = ES.scoreLabel(sc.total, cfg).key,
      hist = opts.histKey,
      caution = [];
    if (has('knife')) caution.push('cours encore en repli : entrer en plusieurs fois');
    if (has('rich')) caution.push('valorisation au-dessus des pairs');
    if (accF != null && accF <= cfg.accounts.fscoreBad) caution.push('comptes en dégradation (F-score ' + accF + '/9)');
    if (inst.shorts && inst.shorts.totalPct >= 5)
      caution.push(
        has('duel')
          ? 'duel avec des vendeurs à découvert : issue binaire, position réduite'
          : 'fonds fortement vendeurs à découvert'
      );
    if (
      inst.nextEarnings &&
      opts.today &&
      inst.nextEarnings >= opts.today &&
      ES.daysBetween(opts.today, inst.nextEarnings) <= cfg.alerts.earningsWarnDays
    )
      caution.push('résultats dans moins de ' + cfg.alerts.earningsWarnDays + ' jours');
    if (sc.marketDown) caution.push('marché européen baissier');
    if (has('routine')) caution.push('achats habituels de ce dirigeant, peu informatifs');
    if (opts.mood && opts.mood.key === 'greed') caution.push('marché européen euphorique');
    var accTone = inst.accounts && inst.accounts.plain ? inst.accounts.plain.tone : null;
    var accTxt =
      accF != null && accF >= cfg.accounts.fscoreGood && accTone !== 'bad' && accTone !== 'mixed'
        ? 'comptes solides et en amélioration (F-score ' + accF + '/9)'
        : null;
    if (accTone === 'bad' && !(accF != null && accF <= cfg.accounts.fscoreBad))
      caution.push('comptes fragiles (pertes, consommation de trésorerie ou société en développement)');
    var extra = [];
    if (has('opportunistic')) extra.push('achat inhabituel pour ce dirigeant');
    var trk = sig.filter(function (x) {
      return x.k === 'track' && x.tone === 'good';
    })[0];
    if (trk) extra.push(trk.text);
    if (has('record')) extra.push('achat record pour ce dirigeant');
    if (has('value')) extra.push('cours ' + inst.value.marginPct + ' % sous sa valeur intrinsèque estimée');
    if (opts.mood && opts.mood.key === 'fear') extra.push('achat pendant la peur du marché (comportement contrarien)');
    if (accTxt) extra.unshift(accTxt);
    accTxt = extra.length ? extra.join(' ; ') : null;
    if (lab === 'top' && hist !== 'wait' && caution.length <= 1) {
      why.push('note très forte' + (hist === 'rare' ? ", remarquable dans l'historique" : ''));
      if (accTxt) why.push(accTxt);
      caution.forEach(function (c) {
        why.push('vigilance : ' + c);
      });
      return mk('priority');
    }
    if (lab === 'top' || lab === 'strong') {
      why.push(lab === 'top' ? 'note très forte' : 'note forte');
      if (accTxt) why.push(accTxt);
      caution.forEach(function (c) {
        why.push('vigilance : ' + c);
      });
      if (hist === 'wait') why.push('ordinaire par rapport aux sélections passées');
      return mk('watch');
    }
    why.push('signal encore modeste (note ' + ES.note(sc.total, cfg) + '/100)');
    return mk('wait');
  };
  ES.weeklySelection = function (cands, cfg, today) {
    var S = cfg.selection || {},
      from = ES.addDays(today, -(S.recentDays || 30)),
      out = [];
    (cands || []).forEach(function (c) {
      if (ES.selectionBlockers(c, cfg, today).length) return;
      var sc = c.score,
        health = ES.financialHealth(c.inst.fund);
      var recent = sc.buys.filter(function (t) {
        return ES.availDate(t) >= from;
      });
      var d = sc.discount,
        eur = sc.buyEur;
      out.push({
        isin: c.isin,
        name: c.inst.name || c.isin,
        country: c.inst.country || null,
        sector: ES.sectorFr(c.inst.sector || (c.inst.fund && c.inst.fund.sector)),
        score: sc.total,
        discountPct: d ? d.pct : null,
        buyer: d ? d.person : recent[0].person,
        ceo: sc.buys.some(function (t) {
          return t.ceo || t.cfo;
        }),
        buyDate: d ? d.date : recent[0].txDate,
        lastPub: recent
          .map(function (t) {
            return ES.availDate(t);
          })
          .sort()
          .pop(),
        buyEur: eur || null,
        buyers: sc.cluster ? sc.cluster.count : 1,
        clusterFrom: sc.cluster ? sc.cluster.from : null,
        clusterTo: sc.cluster ? sc.cluster.to : null,
        trendUp: sc.trendUp,
        fallingKnife: sc.fallingKnife,
        panic: !!sc.panicBuy,
        health: health.status,
        nextEarnings: c.inst.nextEarnings || null,
        accounts:
          c.inst.accounts && c.inst.accounts.verdict
            ? {
                f9: c.inst.accounts.fscore && !c.inst.accounts.fscore.na ? c.inst.accounts.fscore.f9 : null,
                key: c.inst.accounts.verdict.key,
                text: c.inst.accounts.verdict.text,
                good: c.inst.accounts.verdict.good,
                bad: c.inst.accounts.verdict.bad,
              }
            : null,
        peer: c.inst.peer || null,
        position: c.inst.position
          ? {
              label: c.inst.position.label,
              key: c.inst.position.key,
              rank: c.inst.position.rank,
              of: c.inst.position.of,
              industry: c.inst.position.industry,
            }
          : null,
        shorts: c.inst.shorts ? { totalPct: c.inst.shorts.totalPct, holders: c.inst.shorts.holders } : null,
      });
    });
    out.sort(function (a, b) {
      return b.score - a.score || (b.discountPct || 0) - (a.discountPct || 0);
    });
    return out.slice(0, S.size || 5);
  };
  /** Email « Sélection de la semaine » : une liste courte à étudier, jamais un ordre d'achat. */
  ES.buildSelectionEmail = function (sel, week, cfg, dashUrl, today, rationale, track, verdict, replayStats) {
    var n = sel.length,
      S = cfg.selection || {};
    var subject =
      '[Euro Signal] Sélection de la semaine (' +
      week +
      ') : ' +
      (n ? n + ' dossier' + (n > 1 ? 's' : '') + ' à étudier' : 'aucun dossier');
    var A = cfg.alerts.minScore,
      M = S.minScore;
    var intro =
      'Sociétés où ' +
      (S.requireCeoCfo ? 'le DG ou le DAF' : 'un dirigeant') +
      ' a acheté au moins ' +
      fmtEur(cfg.insiders.minBuyerEur) +
      ' ces ' +
      S.recentDays +
      ' derniers jours, solides et liquides' +
      (S.peaOnly !== false ? ', éligibles au PEA' : '') +
      '. Note sur 100 : ' +
      ES.note(A, cfg) +
      ' et plus = très fort, ' +
      ES.note(M, cfg) +
      ' à ' +
      (ES.note(A, cfg) - 1) +
      ' = fort.';
    // Repli quand l'avis croisé n'est pas fourni (tests, anciennes données) : faits bruts
    var why = function (x) {
      var w = [];
      if (x.discountPct != null)
        w.push(
          'payé ' +
            Math.round(x.discountPct) +
            ' % sous le plus haut 52 semaines' +
            (x.buyDate ? ' (achat du ' + ES.frDate(x.buyDate) + ')' : '')
        );
      w.push(x.ceo ? 'achat du DG ou du DAF' : "achat d'un dirigeant");
      if (x.buyers >= cfg.insiders.clusterMinBuyers) w.push(x.buyers + ' dirigeants acheteurs');
      if (x.peer && x.peer.discountPct >= cfg.valuation.cheapPct)
        w.push(Math.round(x.peer.discountPct) + ' % sous ses pairs (' + x.peer.metric + ')');
      if (x.trendUp) w.push('moyenne 50 jours au-dessus de la 200 jours');
      if (x.buyEur) w.push(fmtEur(x.buyEur) + ' achetés par les dirigeants');
      return w.map(function (t) {
        return t.charAt(0).toUpperCase() + t.slice(1);
      });
    };
    var care = function (x) {
      var c = [];
      if (x.shorts)
        c.push(
          '⚠️ ' +
            x.shorts.holders +
            ' fonds parie' +
            (x.shorts.holders > 1 ? 'nt' : '') +
            ' à la baisse (' +
            String(x.shorts.totalPct).replace('.', ',') +
            ' % du capital)'
        );
      if (x.fallingKnife) c.push('🔻 Cours en repli : entrer en plusieurs fois');
      if (x.peer && x.peer.discountPct <= -cfg.valuation.richPct)
        c.push('💸 ' + Math.round(-x.peer.discountPct) + ' % plus chère que ses pairs');
      if (x.nextEarnings && (!today || (x.nextEarnings >= today && ES.daysBetween(today, x.nextEarnings) <= 30)))
        c.push('📅 Résultats le ' + ES.frDate(x.nextEarnings));
      if (x.health === 'inconnu') c.push('Solidité financière non vérifiable');
      return c;
    };
    var sumOf = function (x) {
      if (x.advice) {
        var s = ES.adviceSummary(x.advice);
        if (s.pros.length || s.cons.length) return s;
      }
      return { pros: why(x).slice(0, 3), cons: care(x).slice(0, 2) };
    };
    var pcs = function (v) {
      return (v >= 0 ? '+' : '') + v.toFixed(1).replace('.', ',') + ' %';
    };
    var tr =
      track && track.weeks
        ? 'Sélections déjà envoyées (' +
          track.n +
          ' dossiers) : ' +
          pcs(track.avg) +
          " en moyenne depuis l'envoi" +
          (track.bench != null ? ', CAC 40 ' + pcs(track.bench) : '') +
          '.'
        : null;
    var rel = ES.reliabilityText(replayStats);
    var why1 = rationale
      ? 'Pourquoi cette méthode ? Un dirigeant qui achète avec son propre argent connaît mieux que personne sa société ; les études mesurent environ +0,4 % par mois de surperformance après ces achats.'
      : null;
    var sizeTxt = function (x) {
      return x.size && x.size.pct
        ? 'Taille suggérée : ' +
            String(x.size.pct).replace('.', ',') +
            ' % du portefeuille au plus, seuil de protection −' +
            x.size.stopPct +
            ' %' +
            (x.size.staged ? ', entrée en plusieurs fois' : '')
        : '';
    };
    var head = function (x) {
      return (
        ES.stars(x.score, cfg, x.hist && x.hist.key).text +
        ' ' +
        ES.note(x.score, cfg) +
        '/100' +
        (x.advice ? ' · ' + x.advice.icon + ' ' + x.advice.label : '')
      );
    };
    var text =
      (verdict && verdict.text ? (verdict.icon ? verdict.icon + ' ' : '') + verdict.text + '\n\n' : '') +
      (rel ? rel + '\n' : '') +
      (tr ? tr + '\n' : '') +
      (rel || tr ? '\n' : '') +
      (n
        ? sel
            .map(function (x, k) {
              var s = sumOf(x);
              return (
                k +
                1 +
                '. ' +
                (x.isNew ? '[NOUVEAU] ' : '') +
                x.name +
                (x.sector ? ' (' + x.sector + ')' : '') +
                ' — ' +
                head(x) +
                (x.hist && x.hist.key !== 'na' ? '\n   ' + x.hist.icon + ' ' + x.hist.label : '') +
                (s.pros.length ? '\n   Pourquoi : ' + s.pros.join(' · ') : '') +
                (s.cons.length ? '\n   Attention : ' + s.cons.join(' · ') : '') +
                (sizeTxt(x) ? '\n   ' + sizeTxt(x) : '') +
                (dashUrl ? '\n   Fiche : ' + dashUrl + '#' + x.isin : '')
              );
            })
            .join('\n\n')
        : 'Aucune société ne remplit tous les critères cette semaine. Mieux vaut ne rien faire que forcer un choix.') +
      '\n\n' +
      intro +
      (why1 ? '\n' + why1 : '') +
      "\nÀ étudier, pas un ordre d'achat. Éligibilité PEA à vérifier." +
      (dashUrl ? '\nTableau de bord : ' + dashUrl : '');
    var btn = function (href, label) {
      return (
        '<a href="' +
        ES.esc(href) +
        '" style="display:inline-block;background:#0D6A56;color:#ffffff;text-decoration:none;font-weight:bold;padding:8px 14px;border-radius:6px;font-size:13px">' +
        label +
        '</a>'
      );
    };
    var advStyle = {
      priority: 'background:#E3F3E8;color:#1F5F35',
      watch: 'background:#FFF6DC;color:#7A5600',
      wait: 'background:#F1F2F1;color:#3D4641',
      avoid: 'background:#FBE6E3;color:#8E2219',
    };
    var html =
      '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.45;max-width:640px;color:#1b2420"><h2 style="margin:0 0 8px">Sélection de la semaine</h2>' +
      (verdict && verdict.text
        ? '<div style="border-radius:8px;padding:10px 14px;margin:0 0 10px;' +
          ({
            strong: 'background:#E3F3E8;border:1px solid #1F7A3E',
            normal: 'background:#FFF6DC;border:1px solid #B38600',
            weak: 'background:#F1F2F1;border:1px solid #9AA39E',
          }[verdict.key] || 'background:#F1F2F1;border:1px solid #CBD3CD') +
          '"><b>' +
          (verdict.icon ? verdict.icon + ' ' : '') +
          ES.esc(verdict.text.split(' : ')[0]) +
          '</b>' +
          (verdict.text.indexOf(' : ') > -1
            ? ' : ' + ES.esc(verdict.text.slice(verdict.text.indexOf(' : ') + 3))
            : '') +
          '</div>'
        : '') +
      (rel || tr
        ? '<p style="margin:0 0 12px;font-size:13px;color:#3D4641">' +
          (rel ? '🎯 ' + ES.esc(rel) : '') +
          (rel && tr ? '<br>' : '') +
          (tr ? '📈 ' + ES.esc(tr) : '') +
          '</p>'
        : '') +
      (n
        ? sel
            .map(function (x, k) {
              var s = sumOf(x);
              return (
                '<div style="border:1px solid #dfe5e1;border-radius:8px;padding:12px 14px;margin:0 0 10px">' +
                '<div style="font-size:16px;font-weight:bold">' +
                (k + 1) +
                '. ' +
                ES.esc(x.name) +
                (x.isNew
                  ? ' <span style="background:#B0281F;color:#ffffff;font-size:11px;padding:2px 6px;border-radius:4px;vertical-align:middle">NOUVEAU</span>'
                  : '') +
                '</div>' +
                '<div style="color:#55615c;font-size:13px">' +
                ES.esc([x.country, x.sector].filter(Boolean).join(' · ')) +
                '</div>' +
                '<div style="margin:6px 0"><span style="color:#E0A800;font-size:18px;letter-spacing:1px">' +
                ES.stars(x.score, cfg, x.hist && x.hist.key).text +
                '</span> <b>' +
                ES.note(x.score, cfg) +
                '/100</b>' +
                (x.advice
                  ? ' <span style="display:inline-block;margin-left:4px;padding:2px 8px;border-radius:10px;font-size:13px;font-weight:bold;' +
                    advStyle[x.advice.key] +
                    '">' +
                    x.advice.icon +
                    ' ' +
                    ES.esc(x.advice.label) +
                    '</span>'
                  : '') +
                '</div>' +
                (x.hist && x.hist.key !== 'na'
                  ? '<div style="font-size:13px;color:' +
                    { rare: '#1F7A3E', good: '#8a6400', wait: '#55615c' }[x.hist.key] +
                    '">' +
                    x.hist.icon +
                    ' ' +
                    ES.esc(x.hist.label) +
                    '</div>'
                  : '') +
                (s.pros.length
                  ? '<div style="margin:8px 0 0"><b>Pourquoi</b><ul style="margin:2px 0 0 18px;padding:0">' +
                    s.pros
                      .map(function (w) {
                        return '<li>' + ES.esc(w) + '</li>';
                      })
                      .join('') +
                    '</ul></div>'
                  : '') +
                (s.cons.length
                  ? '<div style="margin:6px 0 0;color:#8a3a00"><b>Attention</b><ul style="margin:2px 0 0 18px;padding:0">' +
                    s.cons
                      .map(function (w) {
                        return '<li>' + ES.esc(w) + '</li>';
                      })
                      .join('') +
                    '</ul></div>'
                  : '') +
                (sizeTxt(x)
                  ? '<div style="margin:6px 0 0;font-size:13px;color:#3D4641">⚖️ ' + ES.esc(sizeTxt(x)) + '</div>'
                  : '') +
                (dashUrl
                  ? '<div style="margin-top:10px">' + btn(dashUrl + '#' + x.isin, 'Voir la fiche') + '</div>'
                  : '') +
                '</div>'
              );
            })
            .join('')
        : '<p><b>Aucune société ne remplit tous les critères cette semaine.</b> Mieux vaut ne rien faire que forcer un choix.</p>') +
      '<p style="color:#55615c;font-size:12px;margin-top:14px">' +
      ES.esc(intro) +
      (why1 ? '<br><b>Pourquoi cette méthode ?</b> ' + ES.esc(why1.replace(/^Pourquoi cette méthode \? /, '')) : '') +
      "<br>À étudier, pas un ordre d'achat. Éligibilité PEA à vérifier.</p>" +
      (dashUrl
        ? '<p>' +
          btn(dashUrl, 'Ouvrir le tableau de bord') +
          ' &nbsp;<a href="' +
          ES.esc(dashUrl) +
          '#aide" style="color:#0D6A56;font-size:13px">Méthode et preuves</a></p>'
        : '') +
      '</div>';
    return { subject: subject, text: text, html: html };
  };
  /** Note sur 100 affichée : points bruts rapportés au maximum réaliste (display.scoreCeiling), plafonnée à 100. Le calcul, les seuils et l'apprentissage restent en points bruts. */
  ES.note = function (total, cfg) {
    var c = (cfg && cfg.display && cfg.display.scoreCeiling) || 60;
    return Math.max(0, Math.min(100, Math.round(((total || 0) * 100) / c)));
  };
  /** Lecture du score : 100 est un maximum théorique (tous les signaux à la fois) ; repères calés sur les seuils d'alerte et de sélection. */
  ES.scoreLabel = function (total, cfg) {
    var a = cfg.alerts.minScore,
      s = cfg.selection.minScore;
    var N = function (v) {
      return ES.note(v, cfg);
    };
    if (total >= a) return { key: 'top', label: 'très fort', hint: 'note ' + N(a) + ' et plus' };
    if (total >= s) return { key: 'strong', label: 'fort', hint: 'note ' + N(s) + ' à ' + (N(a) - 1) };
    if (total >= Math.round(s / 2))
      return { key: 'mid', label: 'moyen', hint: 'note ' + N(Math.round(s / 2)) + ' à ' + (N(s) - 1) };
    return { key: 'low', label: 'faible', hint: 'note inférieure à ' + N(Math.round(s / 2)) };
  };
  /** Bilan des sélections passées : performance moyenne de chaque dossier depuis l'envoi, comparée au CAC 40. */
  /**
   * Suivi réel du bouton 🎯 (depuis le 18/10/2026) : chaque semaine, les 10 sociétés proposées sont notées avec leur cours ;
   * à 3 mois puis à 6 mois, leur cours et celui de l'indice sont figés. log : { semaine: { date, b0, b3, b6, items: [{ key, name, p0, p3, p6 }] } }.
   * Renvoie { since, weeks, open, m3, m6 } avec pour chaque horizon : n, moyenne, indice, part battant l'indice, part en hausse.
   */
  /**
   * Indice du 📒 suivi réel et des bilans de sélection (08/11/2026) : le STOXX Europe 600 seulement. Un soir de repli sur le CAC 40
   * (scrapers/prices.py), ou de dernière valeur aberrante (plus de 15 % en une séance, jamais vu sur le STOXX 600 : −11,5 % au pire le
   * 12/03/2020), la comparaison mêlerait deux séries et un niveau figé à 3 ou 6 mois le resterait. Avant, un soir de repli aurait
   * affiché « indice +1 100 % » et faussé le suivi réel pour toujours. ref : { ticker, rows } du fichier des cours.
   * → { last : dernière clôture sûre, sinon null ; at(d) : clôture du jour d ou de la dernière séance avant (5 jours au plus) }.
   */
  ES.trackIndex = function (ref, ticker) {
    var rows = ref && Array.isArray(ref.rows) ? ES.normalizeSeries(ref.rows) : [];
    var n = rows.length,
      last = n ? rows[n - 1][4] : null,
      prev = n > 1 ? rows[n - 2][4] : null;
    var ok =
      !!ref && ref.ticker === (ticker || '^STOXX') && last > 0 && !(prev > 0 && Math.abs(last / prev - 1) > 0.15);
    return {
      last: ok ? last : null,
      at: function (d) {
        if (!ok || typeof d !== 'string') return null;
        for (var k = n - 1; k >= 0; k--)
          if (rows[k][0] <= d) return ES.daysBetween(rows[k][0], d) <= 5 ? rows[k][4] : null;
        return null;
      },
    };
  };
  ES.pickTrack = function (log, lastOf, benchNow, pred) {
    var ws = Object.keys(log || {}).sort();
    if (!ws.length) return null;
    var agg = function () {
      return { n: 0, s: 0, sb: 0, nb: 0, beat: 0, win: 0 };
    };
    var A = { open: agg(), m3: agg(), m6: agg() };
    var add = function (g, perf, bench) {
      g.n++;
      g.s += perf;
      if (perf > 0) g.win++;
      if (bench != null) {
        g.sb += bench;
        g.nb++;
        if (perf > bench) g.beat++;
      }
    };
    ws.forEach(function (w) {
      var L = log[w];
      if (!L || !Array.isArray(L.items)) return;
      (L.items || []).forEach(function (x) {
        if (!(x.p0 > 0) || (pred && !pred(x))) return;
        // q3, q6, q : cours d'entrée corrigé d'une division ou d'un regroupement d'actions (ES.splitBase), noté par le calcul du soir
        var base = function (q) {
          return q > 0 ? q : x.p0;
        };
        if (x.p6 > 0) add(A.m6, (x.p6 / base(x.q6) - 1) * 100, L.b6 > 0 && L.b0 > 0 ? (L.b6 / L.b0 - 1) * 100 : null);
        if (x.p3 > 0) add(A.m3, (x.p3 / base(x.q3) - 1) * 100, L.b3 > 0 && L.b0 > 0 ? (L.b3 / L.b0 - 1) * 100 : null);
        if (!(x.p6 > 0) && lastOf && lastOf[x.key] > 0)
          add(
            A.open,
            (lastOf[x.key] / base(x.q) - 1) * 100,
            benchNow > 0 && L.b0 > 0 ? (benchNow / L.b0 - 1) * 100 : null
          );
      });
    });
    var fin = function (g) {
      return g.n
        ? {
            n: g.n,
            avg: +(g.s / g.n).toFixed(1),
            bench: g.nb ? +(g.sb / g.nb).toFixed(1) : null,
            beat: g.nb ? Math.round((g.beat / g.nb) * 100) : null,
            win: Math.round((g.win / g.n) * 100),
          }
        : null;
    };
    return { since: log[ws[0]].date, weeks: ws.length, open: fin(A.open), m3: fin(A.m3), m6: fin(A.m6) };
  };
  /**
   * Cours d'entrée du suivi réel corrigé d'une division ou d'un regroupement d'actions survenu depuis (23/10/2026). p0 : cours noté
   * le jour de l'entrée ; adj : cours de ce jour-là dans la série ajustée du soir. Un écart de plus de 20 % ne peut venir que d'une
   * opération sur le capital (un dividende n'ajuste que de quelques %) : le cours ajusté sert alors de base ; sinon le cours noté
   * est gardé (rendement hors dividendes, comme l'indice). Sans cela, une division par 2 comptait −50 % et un regroupement par 10,
   * +900 %. → base (nombre) ou null si p0 manque.
   */
  ES.splitBase = function (p0, adj) {
    if (!(p0 > 0)) return null;
    if (!(adj > 0)) return p0;
    var f = adj / p0;
    return f < 0.8 || f > 1.25 ? adj : p0;
  };
  /**
   * Auto-contrôle des règles sur les vraies sélections (18/10/2026) : pour chaque signal du 🎯, résultat des lignes avec et sans.
   * L'outil ne change pas ses règles seul. `ok` donne seulement le sens de l'écart (au moins minN lignes de chaque côté à 6 mois) :
   * sur quelques années, ce sens tient du hasard (research/proba.py) ; le verdict vient de la fourchette attendue de la règle
   * (ES.edgeTrack, signals), montrée sur la page et reprise à la revue, sans email. want : 1 = doit faire mieux, −1 = moins bien.
   */
  ES.SIGNALS = [
    { k: 'hot', icon: '🔊', label: 'volumes en hausse', want: 1 },
    { k: 'bp', icon: '📣', label: 'bond sur gros volume', want: 1 },
    { k: 'wait', icon: '⏸️', label: 'attente sous la moyenne 10 semaines', want: -1 },
    // place réservée au meilleur 📣 démarrage (27/10/2026), gardée le 08/11/2026 jusqu'à ce que le suivi réel tranche : revenir à
    // 5 🎯 ne bat pas la règle actuelle sur chaque période (research/README.md)
    { k: 'bd', icon: '📣', label: 'place réservée au démarrage sur bond', want: 1 },
  ];
  ES.signalTrack = function (log, lastOf, benchNow, minN) {
    var m = minN || 30;
    return ES.SIGNALS.map(function (sg) {
      var y = ES.pickTrack(log, lastOf, benchNow, function (x) {
        return x[sg.k] != null && !!x[sg.k];
      });
      var n = ES.pickTrack(log, lastOf, benchNow, function (x) {
        return x[sg.k] != null && !x[sg.k];
      });
      var ok6 = y && n && y.m6 && n.m6 && y.m6.n >= m && n.m6.n >= m,
        gap = ok6 ? +(y.m6.avg - n.m6.avg).toFixed(1) : null;
      return {
        k: sg.k,
        icon: sg.icon,
        label: sg.label,
        want: sg.want,
        yes: y ? { m3: y.m3, m6: y.m6 } : null,
        no: n ? { m3: n.m3, m6: n.m6 } : null,
        gap: gap,
        ok: gap == null ? null : sg.want > 0 ? gap > 0 : gap < 0,
      };
    });
  };
  /**
   * Modèle de probabilité du 📒 suivi réel (research/proba.py, 17/11/2026). Les 10 sociétés notées chaque semaine (ES.pickN n = 10)
   * ont été rejouées sur 1998-2026 pour des suivis commençant n'importe quelle semaine. Mesure : écart moyen des lignes avec la société
   * moyenne (moyenne équipondérée des sociétés liquides, dividendes compris), à 3 et 6 mois. Pour W semaines mûres, on connaît
   * l'écart type de cette moyenne : marché, fenêtres qui se chevauchent et sociétés reprises d'une semaine à l'autre compris.
   * Avec l'avantage prudent de l'aide (+4 points à 6 mois, +2,2 à 3 mois), le réel doit rester dans mu ± 1,96 écart type
   * 95 fois sur 100 ; « anormal » sous mu − 3,29 écarts types (alert). Depuis le 17/11/2026 (François : « faire ce qui est utile
   * et pertinent »), l'email d'auto-surveillance (build.mjs, 6g) ne part plus que sur ce seuil, pour le total à 6 et 3 mois : en
   * rejouant 1998-2026, 0 à 8 % de fausses alertes en 3 ans selon la période, méthode devenue perdante (−8 points) repérée 4 à 8
   * fois sur 10 en 3 ans (43 % seulement pour les suivis commencés en 2009-2017, sous les 50 % visés). La règle d'avant (moyenne
   * sous l'indice, −5 points à 3 mois, un signal de sens contraire sur 30 lignes) alertait dans 94 à 100 % des suivis dès la
   * première année, même avec l'avantage historique. Signaux (🔊, 📣, ⏸️, place 📣) : écart avec / sans à 6 mois, situé de la
   * même façon autour de leur écart historique moyen (mu, sens voulu want) ; montré et repris à la revue, sans email.
   */
  ES.EDGE_MODEL = {
    W: [1, 2, 3, 4, 6, 8, 13, 17, 26, 39, 52, 78, 104],
    z: 3.29,
    m6: {
      mu: 0.04,
      sd: [0.1472, 0.1404, 0.1366, 0.1338, 0.1292, 0.1256, 0.1168, 0.111, 0.0986, 0.0849, 0.0743, 0.0569, 0.0457],
    },
    m3: {
      mu: 0.0219,
      sd: [0.1063, 0.1008, 0.097, 0.0939, 0.0888, 0.0846, 0.0743, 0.0678, 0.056, 0.0474, 0.0408, 0.0306, 0.0241],
    },
    signals: {
      hot: {
        mu: 0.0493,
        want: 1,
        sd: [0.2182, 0.2579, 0.2488, 0.2357, 0.2165, 0.2048, 0.1794, 0.1655, 0.148, 0.1288, 0.1038, 0.0855, 0.0818],
      },
      bp: {
        mu: 0.0523,
        want: 1,
        sd: [0.2107, 0.2067, 0.1968, 0.1917, 0.1921, 0.1802, 0.1596, 0.1471, 0.1284, 0.1122, 0.1025, 0.085, 0.0761],
      },
      wait: {
        mu: -0.0372,
        want: -1,
        sd: [0.203, 0.2224, 0.1987, 0.1855, 0.1803, 0.1704, 0.1502, 0.1432, 0.1275, 0.1066, 0.0921, 0.0808, 0.0711],
      },
      bd: {
        mu: -0.0033,
        want: 1,
        sd: [null, null, 0.2183, 0.2068, 0.1842, 0.1705, 0.1468, 0.1346, 0.1154, 0.0962, 0.0815, 0.0623, 0.0475],
      },
    },
  };
  /** Écart type de la moyenne après W semaines mûres : interpolation log-log entre les points mesurés ; au-delà du dernier, comme 1/√W. */
  ES.sdAt = function (W, grid, sd) {
    var pts = [];
    for (var i = 0; i < grid.length; i++) if (sd[i] > 0) pts.push([grid[i], sd[i]]);
    if (!pts.length || !(W >= 1)) return null;
    if (W <= pts[0][0]) return pts[0][1];
    var L = pts[pts.length - 1];
    if (W >= L[0]) return L[1] * Math.sqrt(L[0] / W);
    for (var k = 1; k < pts.length; k++)
      if (W <= pts[k][0]) {
        var a = pts[k - 1],
          b = pts[k],
          f = (Math.log(W) - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0]));
        return Math.exp(Math.log(a[1]) + f * (Math.log(b[1]) - Math.log(a[1])));
      }
    return null;
  };
  /**
   * Place d'un résultat réel x (fraction) dans sa fourchette attendue après W semaines mûres. p : { mu, sd } du modèle ; want :
   * sens voulu (−1 : le résultat doit être bas). → { x, mu, sd, lo, hi (95 %), cut (seuil d'alerte), z, alert, p0 } ;
   * p0 : probabilité que l'avantage ait disparu (« nul » contre « comme prévu », à égalité au départ), pour information.
   */
  ES.edgeBand = function (x, W, p, model, want) {
    var M = model || ES.EDGE_MODEL,
      s = p ? ES.sdAt(W, M.W, p.sd) : null;
    if (!(s > 0) || typeof x !== 'number' || !isFinite(x)) return null;
    var w = want === -1 ? -1 : 1,
      z = ((x - p.mu) / s) * w,
      r4 = function (v) {
        return Math.round(v * 1e4) / 1e4;
      },
      e = Math.max(-50, Math.min(50, (p.mu * p.mu - 2 * x * p.mu) / (2 * s * s)));
    return {
      x: r4(x),
      mu: p.mu,
      sd: r4(s),
      lo: r4(p.mu - 1.96 * s),
      hi: r4(p.mu + 1.96 * s),
      cut: r4(p.mu - w * M.z * s),
      z: Math.round(z * 100) / 100,
      alert: z <= -M.z,
      p0: Math.round(100 / (1 + Math.exp(-e))),
    };
  };
  /** Indice équipondéré (« société moyenne ») à partir de clôtures hebdomadaires alignées : rendements écrêtés à −60 / +150 % par semaine. */
  ES.ewIndex = function (list, minN) {
    var m = minN || 30,
      n = 0;
    (list || []).forEach(function (s) {
      if (Array.isArray(s) && s.length > n) n = s.length;
    });
    var lv = n ? [1] : [];
    for (var k = 1; k < n; k++) {
      var sum = 0,
        cnt = 0;
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (!Array.isArray(s) || !(s[k - 1] > 0) || !(s[k] > 0)) continue;
        sum += Math.min(1.5, Math.max(-0.6, s[k] / s[k - 1] - 1));
        cnt++;
      }
      lv.push(lv[k - 1] * (1 + (cnt >= m ? sum / cnt : 0)));
    }
    return lv;
  };
  /**
   * 📒 face à la société moyenne (modèle ES.EDGE_MODEL). log : journal du suivi réel (state.pickLog) ; wk : { dates (clôtures
   * hebdomadaires), last (dernière semaine complète), idx (ES.ewIndex), series(key) → clôtures de la société alignées ou null }.
   * Entrée à la clôture de la semaine de la date du relevé ; une semaine compte quand ses 3 ou 6 mois sont écoulés (13 ou 26
   * semaines complètes). → { m3, m6 : { n lignes, weeks, ...ES.edgeBand } | null, signals : [...] } ou null.
   */
  ES.edgeTrack = function (log, wk, sigTrack, model) {
    var M = model || ES.EDGE_MODEL;
    if (
      !wk ||
      !Array.isArray(wk.dates) ||
      !wk.dates.length ||
      !Array.isArray(wk.idx) ||
      typeof wk.series !== 'function'
    )
      return null;
    var acc = { 13: { n: 0, s: 0, w: 0 }, 26: { n: 0, s: 0, w: 0 } },
      w6 = 0;
    var gain = function (s, a, b) {
      var g = 1;
      for (var k = a + 1; k <= b; k++)
        g *= 1 + (s[k - 1] > 0 && s[k] > 0 ? Math.min(1.5, Math.max(-0.6, s[k] / s[k - 1] - 1)) : 0);
      return g - 1;
    };
    Object.keys(log || {})
      .sort()
      .forEach(function (w) {
        var L = log[w];
        if (!L || !Array.isArray(L.items) || typeof L.date !== 'string') return;
        if (L.p6Done) w6++;
        var k0 = -1;
        for (var k = wk.dates.length - 1; k >= 0; k--)
          if (wk.dates[k] <= L.date) {
            k0 = k;
            break;
          }
        if (k0 < 0 || !(wk.idx[k0] > 0)) return;
        [13, 26].forEach(function (h) {
          if (k0 + h > wk.last || !(wk.idx[k0 + h] > 0)) return;
          var b = wk.idx[k0 + h] / wk.idx[k0] - 1,
            got = 0;
          L.items.forEach(function (x) {
            var s = x && wk.series(x.key);
            if (!Array.isArray(s) || !(s[k0] > 0)) return;
            acc[h].n++;
            acc[h].s += gain(s, k0, k0 + h) - b;
            got++;
          });
          if (got) acc[h].w++;
        });
      });
    var fin = function (h, p) {
      var a = acc[h];
      if (!a.n) return null;
      var band = ES.edgeBand(a.s / a.n, a.w, p, M);
      return band ? Object.assign({ n: a.n, weeks: a.w }, band) : null;
    };
    var signals = (Array.isArray(sigTrack) ? sigTrack : [])
      .map(function (sg) {
        var p = M.signals[sg.k],
          y = sg.yes && sg.yes.m6,
          n = sg.no && sg.no.m6;
        if (!p || !y || !n || y.n < 30 || n.n < 30 || !(w6 >= 1)) return null;
        var band = ES.edgeBand((y.avg - n.avg) / 100, w6, p, M, p.want);
        return band
          ? Object.assign({ k: sg.k, icon: sg.icon, label: sg.label, nYes: y.n, nNo: n.n, weeks: w6 }, band)
          : null;
      })
      .filter(Boolean);
    return { m3: fin(13, M.m3), m6: fin(26, M.m6), signals: signals };
  };
  /**
   * Test automatique des révisions d'analystes sur l'archive hebdomadaire par société (data/history/estimates.json.gz, depuis le 18/10/2026).
   * snaps : [{ date, items: { sym: [up7, down7, up30, down30, ...] } }] ; fwd(sym, date, semaines) → rendement (0,1 = +10 %) ou null.
   * Chaque semaine : hausse à 13 semaines des sociétés aux prévisions surtout relevées sur 30 jours, moins celles surtout abaissées.
   * Semaines qui se chevauchent : fiabilité t divisée par √13 (prudence). Verdict seulement après 39 semaines mesurées (≈ 1 an).
   */
  ES.revisionTest = function (snaps, fwd, opt) {
    var o = Object.assign({ weeks: 13, ready: 39, minGroup: 10 }, opt || {}),
      diffs = [],
      nUp = 0,
      nDn = 0;
    (snaps || []).forEach(function (sn) {
      var up = [],
        dn = [];
      Object.keys(sn.items || {}).forEach(function (sym) {
        var r = sn.items[sym];
        if (!Array.isArray(r) || r[2] == null || r[3] == null || r[2] === r[3]) return;
        var f = fwd(sym, sn.date, o.weeks);
        if (f == null || !isFinite(f)) return;
        (r[2] > r[3] ? up : dn).push(f);
      });
      if (up.length >= o.minGroup && dn.length >= o.minGroup) {
        diffs.push(mean(up) - mean(dn));
        nUp += up.length;
        nDn += dn.length;
      }
    });
    var n = diffs.length,
      res = {
        weeks: n,
        need: o.ready,
        ready: n >= o.ready,
        snaps: (snaps || []).length,
        from: snaps && snaps.length ? snaps[0].date : null,
      };
    if (n >= 2) {
      var mu = mean(diffs),
        sd = Math.sqrt(
          diffs.reduce(function (a, d) {
            return a + (d - mu) * (d - mu);
          }, 0) /
            (n - 1)
        );
      res.gap = +(mu * 100).toFixed(1);
      res.t = sd > 0 ? +(mu / (sd / Math.sqrt(n)) / Math.sqrt(o.weeks)).toFixed(1) : null;
      res.nUp = nUp;
      res.nDn = nDn;
    }
    res.verdict = !res.ready
      ? 'attente'
      : res.t != null && res.t >= 2 && res.gap > 0
        ? 'confirmee'
        : res.t != null && res.t <= -2
          ? 'inverse'
          : 'non';
    return res;
  };
  ES.selectionTrackSummary = function (track) {
    var items = [],
      beat = 0,
      nb = 0,
      sb = 0,
      weeks = 0;
    (track || []).forEach(function (w) {
      var any = false;
      (w.items || []).forEach(function (x) {
        if (x.perf == null) return;
        any = true;
        items.push(x.perf);
        if (w.bench != null) {
          nb++;
          sb += w.bench;
          if (x.perf > w.bench) beat++;
        }
      });
      if (any) weeks++;
    });
    if (!items.length) return null;
    return {
      weeks: weeks,
      n: items.length,
      avg:
        items.reduce(function (a, b) {
          return a + b;
        }, 0) / items.length,
      bench: nb ? sb / nb : null,
      beatPct: nb ? (beat / nb) * 100 : null,
    };
  };
  /**
   * Valorisation par rapport aux pairs : multiple de la société comparé à la médiane des sociétés de la même industrie
   * (au moins 5 pairs), sinon du même secteur. Banques, assurances, foncières : cours / actif net ; autres : VE / EBITDA,
   * à défaut PER prévisionnel. discountPct > 0 = moins chère que ses pairs. Données récentes, non historisées.
   */
  ES.peerValuation = function (inst) {
    var FIN = /financial|bank|insurance|real estate|reit/i;
    var num = function (v) {
      v = +v;
      return Number.isFinite(v) ? v : null;
    };
    var metricOf = function (f0) {
      if (!f0 || typeof f0 !== 'object') return null;
      var f = {
        sector: f0.sector,
        industry: f0.industry,
        priceToBook: num(f0.priceToBook),
        evToEbitda: num(f0.evToEbitda),
        forwardPE: num(f0.forwardPE),
      };
      var sec = String(f.sector || '') + ' ' + String(f.industry || '');
      if (FIN.test(sec))
        return f.priceToBook > 0 && f.priceToBook < 20
          ? { key: 'pb', label: 'cours / actif net', v: f.priceToBook }
          : null;
      if (f.evToEbitda > 0 && f.evToEbitda < 60) return { key: 'ev', label: 'VE / EBITDA', v: f.evToEbitda };
      if (f.forwardPE > 0 && f.forwardPE < 100) return { key: 'pe', label: 'PER prévisionnel', v: f.forwardPE };
      return null;
    };
    var rows = [];
    Object.keys(inst || {}).forEach(function (isin) {
      var f = inst[isin] && inst[isin].fund,
        m = metricOf(f);
      if (m)
        rows.push({
          isin: isin,
          m: m,
          sector: f.sector || null,
          industry: f.industry || null,
          cap: +f.marketCap > 0 ? +f.marketCap : null,
        });
    });
    var med = function (a) {
      a = a.slice().sort(function (x, y) {
        return x - y;
      });
      var n = a.length;
      return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
    };
    var out = {};
    rows.forEach(function (r) {
      var pick = function (lvl) {
        var all = rows.filter(function (o) {
          return o.isin !== r.isin && o.m.key === r.m.key && o[lvl] && o[lvl] === r[lvl] && o.m.v > 0.5;
        });
        var near = r.cap
          ? all.filter(function (o) {
              return o.cap && o.cap >= r.cap / 10 && o.cap <= r.cap * 10;
            })
          : [];
        var peers = (near.length >= 5 ? near : all).map(function (o) {
          return o.m.v;
        }); // taille comparable (×10 au plus) quand c'est possible
        return peers.length >= 5 ? { lvl: lvl, vals: peers } : null;
      };
      var p = pick('industry') || pick('sector');
      if (!p) return;
      var m = med(p.vals);
      if (!(m > 0) || r.m.v < m / 4 || r.m.v > m * 4) return; // multiple aberrant par rapport aux pairs (donnée suspecte) : pas de comparaison
      out[r.isin] = {
        metric: r.m.label,
        value: +r.m.v.toFixed(2),
        peerMedian: +m.toFixed(2),
        peers: p.vals.length,
        level: p.lvl === 'industry' ? 'industrie' : 'secteur',
        group: p.lvl === 'industry' ? ES.industryFr(r.industry) : ES.sectorFr(r.sector),
        discountPct: +((1 - r.m.v / m) * 100).toFixed(1),
      };
    });
    return out;
  };
  /**
   * Rendement exigé par l'actionnaire (coût des fonds propres), selon la taille : taux sans risque européen (≈ 3 %) + prime de
   * risque actions (≈ 5,5 %) + prime de taille. Grandes valeurs (≥ 5 Md€) 8,5 %, moyennes (≥ 500 M€) 9,5 %, petites 11 %.
   */
  ES.costOfEquity = function (capEur) {
    return capEur >= 5e9 ? 0.085 : capEur >= 5e8 ? 0.095 : capEur > 0 ? 0.11 : 0.095;
  };
  /**
   * Valeur comptable et valeur intrinsèque estimée, par action et dans la devise de cotation (aide à la lecture, sans poids dans la note).
   *  - valeur comptable : capitaux propres part du groupe du dernier exercice publié ÷ nombre d'actions ; « tangible » : hors écarts
   *    d'acquisition et incorporels quand ils sont connus ;
   *  - valeur intrinsèque, deux méthodes d'analyste financier, sans croissance supposée (estimation prudente) :
   *    1. revenu résiduel (Edwards-Bell-Ohlson) : valeur comptable + valeur actuelle de ce que la société gagne au-delà du rendement
   *       exigé r, avec la rentabilité moyenne des fonds propres des derniers exercices (plafonnée à 35 %) ; deux hypothèses :
   *       excès de rentabilité qui s'efface en 10 ans (concurrence) ou qui dure (avantage durable) ;
   *    2. trésorerie disponible (FCF) moyenne des derniers exercices capitalisée au taux r, moins l'endettement net (hors banques et assurances) ;
   *    fourchette = plus basse et plus haute des estimations, valeur centrale = médiane.
   * fin : comptes annuels ({ years, currency }) ; opts : { asOf, price, priceDate, currency (cotation), splits (divisions et regroupements, hors dividendes),
   *   sharesNow, marketCap (devise de cotation), capEur, sector, industry, pbYahoo }.
   */
  ES.intrinsicValue = function (fin, opts) {
    opts = opts || {};
    var n = function (v) {
      if (v == null || v === '') return null;
      v = +v;
      return Number.isFinite(v) ? v : null;
    }; // donnée absente ≠ 0
    var limit = opts.asOf ? ES.addDays(opts.asOf, -120) : null; // comptes publiés à cette date (clos depuis au moins 4 mois)
    var Y = (fin && Array.isArray(fin.years) ? fin.years : [])
      .filter(function (y) {
        return y && typeof y.date === 'string' && (!limit || y.date <= limit) && n(y.equity) != null;
      })
      .sort(function (a, b) {
        return a.date < b.date ? -1 : 1;
      })
      .slice(-4);
    var price = n(opts.price);
    if (!Y.length || !(price > 0)) return null;
    var last = Y[Y.length - 1],
      sec = String(opts.sector || '') + ' ' + String(opts.industry || '');
    var kind = /bank|insurance|banque|assurance|capital markets|credit services|mortgage/i.test(sec)
      ? 'fin'
      : /real estate|reit|immobili|foncier/i.test(sec)
        ? 'property'
        : /asset management|shell compan|conglomerat/i.test(sec)
          ? 'holding'
          : 'ops';
    var out = { year: last.date.slice(0, 4), date: last.date, kind: kind, notes: [] };
    if (opts.asOf && ES.daysBetween(last.date, opts.asOf) > 548) {
      out.stale = true;
      out.notes.push(
        'derniers comptes disponibles : exercice clos le ' +
          ES.frDate(last.date) +
          ', il y a plus de 18 mois ; la situation a pu changer depuis'
      );
    }
    // devise : comptes convertis dans la devise de cotation (taux du jour) ; devise des comptes inconnue = devise de cotation, contrôlée plus bas
    var fc = fin.currency || null,
      qc = opts.currency || null,
      rate = function (c) {
        return c === 'EUR' ? 1 : c && ES.FX[c] > 0 ? ES.FX[c] : null;
      };
    var k = 1;
    if (fc && qc && fc !== qc) {
      var a = rate(fc),
        b = rate(qc);
      if (!a || !b)
        return Object.assign(out, {
          na: true,
          reason: 'comptes en ' + fc + ', cotation en ' + qc + ' : taux de change indisponible',
        });
      k = b / a;
      out.fx = fc + '→' + qc;
    }
    // nombre d'actions du bilan (toutes catégories), corrigé des divisions ou regroupements survenus depuis la clôture ; le nombre
    // d'actions « du jour » de Yahoo ne compte souvent qu'une catégorie (actions ordinaires sans les préférentielles ou d'épargne)
    var sf =
        n(opts.splitFactor) > 0
          ? n(opts.splitFactor)
          : Array.isArray(opts.splits)
            ? ES.splitFactor(opts.splits, last.date) / ES.splitFactor(opts.splits, opts.priceDate || '9999')
            : 1,
      sharesY = n(last.shares),
      shares = sharesY > 0 ? sharesY * sf : n(opts.sharesNow);
    if (!(shares > 0)) return Object.assign(out, { na: true, reason: "nombre d'actions inconnu" });
    if (sf !== 1)
      out.notes.push("nombre d'actions du bilan corrigé de la division ou du regroupement intervenu depuis la clôture");
    // action de préférence ou autre catégorie cotée à part : cours × nombre d'actions sans rapport avec la capitalisation
    var mcap = n(opts.marketCap);
    if (mcap > 0 && ((price * shares) / mcap > 3 || (price * shares) / mcap < 1 / 3))
      return Object.assign(out, {
        na: true,
        suspect: true,
        reason:
          "cours × nombre d'actions sans rapport avec la capitalisation (action de préférence ou autre catégorie d'actions) : valeur par action non calculable",
      });
    var E = last.equity;
    if (E <= 0)
      return Object.assign(out, {
        negEquity: true,
        bvps: +((E * k) / shares).toPrecision(4),
        reason: 'capitaux propres négatifs au ' + ES.frDate(last.date) + ' : les dettes dépassent les actifs',
      });
    var bvps = (E * k) / shares;
    out.bvps = +bvps.toPrecision(4);
    out.pb = +(price / bvps).toFixed(2);
    var intang = n(last.intangibles);
    if (intang != null && intang >= 0) {
      out.tbvps = +(((E - intang) * k) / shares).toPrecision(4);
      out.intangPct = Math.round((intang / E) * 100);
    }
    // contrôle de cohérence avec le ratio cours / actif net de Yahoo (devise ou nombre d'actions erronés) : écart de plus de 2× → non affiché
    var pbY = n(opts.pbYahoo);
    if (pbY > 0 && (out.pb / pbY > 2 || out.pb / pbY < 0.5))
      return Object.assign(out, {
        na: true,
        suspect: true,
        reason:
          'données incohérentes (cours / actif net ' +
          out.pb +
          ' calculé contre ' +
          pbY.toFixed(2) +
          " chez Yahoo) : devise ou nombre d'actions à vérifier",
      });
    if (!fc && !(pbY > 0)) out.notes.push('devise des comptes non précisée : supposée identique à la cotation');
    // rentabilité normalisée des fonds propres : résultat ÷ fonds propres moyens de l'exercice, moyenne des exercices disponibles
    // (fonds propres positifs en début et en fin d'exercice : sinon le ratio n'a pas de sens)
    var roes = Y.map(function (y, j) {
      var e0 = j ? Y[j - 1].equity : null;
      if (j && !(e0 > 0)) return null;
      var e = e0 > 0 ? (e0 + y.equity) / 2 : y.equity;
      return y.netIncome != null && e > 0 && y.equity > 0 ? y.netIncome / e : null;
    }).filter(function (v) {
      return v != null;
    });
    var r = ES.costOfEquity(n(opts.capEur));
    out.r = r;
    out.nYears = roes.length;
    if (!roes.length) return Object.assign(out, { reason: 'résultat net inconnu : valeur intrinsèque non estimable' });
    var avg = function (a) {
      return (
        a.reduce(function (s, v) {
          return s + v;
        }, 0) / a.length
      );
    };
    var med = function (a) {
      a = a.slice().sort(function (x, y) {
        return x - y;
      });
      var m = a.length;
      return m % 2 ? a[(m - 1) / 2] : (a[m / 2 - 1] + a[m / 2]) / 2;
    };
    // principe de prudence : rentabilité « normale » = médiane des exercices (un résultat exceptionnel, plus-value de cession
    // ou réévaluation, ne la gonfle pas), puis la plus basse de cette médiane et de la moyenne des deux derniers exercices
    var roeAll = roes.length >= 3 ? med(roes) : avg(roes),
      roe2 = roes.length >= 3 ? avg(roes.slice(-2)) : roeAll,
      roe = Math.min(roeAll, roe2);
    out.roe = +(roe * 100).toFixed(1);
    if (roe2 < roeAll * 0.6 && roeAll > 0)
      out.notes.push(
        'rentabilité récente en net recul (' +
          fmtPct1(roe2) +
          ' sur les deux derniers exercices contre ' +
          fmtPct1(roeAll) +
          ' habituellement) : retenue par prudence'
      );
    var rMin = Math.min.apply(null, roes),
      rMax = Math.max.apply(null, roes);
    if (roes.length >= 2 && rMax - rMin > 0.5) {
      out.irregular = true;
      out.notes.push(
        "rentabilité très irrégulière d'un exercice à l'autre (de " +
          fmtPct1(rMin) +
          ' à ' +
          fmtPct1(rMax) +
          ', éléments exceptionnels probables) : estimation fragile'
      );
    }
    if (roe <= 0)
      return Object.assign(out, {
        lossMaking: true,
        reason:
          (roeAll > 0
            ? 'pertes sur les deux derniers exercices'
            : 'pertes en moyenne sur ' + roes.length + ' exercice' + (roes.length > 1 ? 's' : '')) +
          ' : la valeur dépend du redressement, pas des comptes passés',
      });
    // foncière : le résultat comprend les variations de juste valeur des immeubles et la trésorerie disponible ignore les
    // investissements immobiliers ; la référence du métier est l'actif net réévalué (ANR), que les capitaux propres IFRS
    // approchent (immeubles à leur valeur d'expertise)
    if (kind === 'property') {
      var nav = bvps,
        p4n = function (v) {
          return +v.toPrecision(4);
        };
      out.methods = [
        { k: 'nav', label: "actif net réévalué (capitaux propres, immeubles à leur valeur d'expertise)", v: p4n(nav) },
      ];
      out.low = out.high = out.mid = p4n(nav);
      out.marginPct = Math.round(((nav - price) / nav) * 100);
      out.zone = price < nav * 0.98 ? 'below' : price > nav * 1.02 ? 'above' : 'inside';
      if (roe < r)
        out.notes.push(
          'rentabilité des fonds propres (' +
            fmtPct1(roe) +
            ') inférieure au rendement exigé (' +
            fmtPct1(r) +
            ") : une décote sur l'actif net peut durer"
        );
      return out;
    }
    var roeC = Math.min(roe, 0.35);
    if (roe > 0.35)
      out.notes.push(
        'rentabilité des fonds propres de ' + Math.round(roe * 100) + ' % ramenée à 35 % (niveau rarement durable)'
      );
    var A = 0;
    for (var t = 1; t <= 10; t++) A += (1 - t / 11) / Math.pow(1 + r, t);
    var est = [
      { k: 'riFade', label: "revenu résiduel, avantage qui s'efface en 10 ans", v: bvps * (1 + (roeC - r) * A) },
      { k: 'riLast', label: 'revenu résiduel, avantage durable', v: (bvps * roeC) / r },
    ];
    if (kind !== 'fin') {
      var F = Y.map(function (y) {
        var f = n(y.fcf);
        if (f == null && n(y.cfo) != null && n(y.capex) != null) f = y.cfo + y.capex;
        return f;
      }).filter(function (v) {
        return v != null;
      });
      // valeur de l'entreprise (trésorerie disponible capitalisée) moins son endettement net : la trésorerie dégagée revient d'abord
      // aux prêteurs (dettes financières, loyers IFRS 16 compris, moins la trésorerie) ; endettement inconnu = méthode écartée
      var nd = n(last.totalDebt) != null && n(last.cash) != null ? last.totalDebt - last.cash : null;
      if (F.length >= 2) {
        var fm = Math.min(avg(F), F.length >= 3 ? avg(F.slice(-2)) : avg(F));
        out.fcfps = +((fm * k) / shares).toPrecision(4);
        if (nd != null) out.netDebtPs = +((nd * k) / shares).toPrecision(4);
        if (fm > 0 && nd != null)
          est.push({
            k: 'fcf',
            label: "trésorerie disponible moyenne capitalisée, moins l'endettement net",
            v: ((fm / r - nd) * k) / shares,
          });
      }
    }
    // dettes supérieures à la trésorerie disponible capitalisée : rien pour l'actionnaire selon cette méthode (0, gardé par prudence)
    est.forEach(function (e) {
      if (e.k === 'fcf' && isFinite(e.v) && e.v <= 0) {
        e.v = 0;
        out.notes.push(
          "l'endettement net dépasse la valeur de la trésorerie disponible capitalisée : selon cette méthode, il ne reste rien pour l'actionnaire"
        );
      }
    });
    est = est.filter(function (e) {
      return (e.v > 0 || e.k === 'fcf') && isFinite(e.v);
    });
    if (
      !est.some(function (e) {
        return e.v > 0;
      })
    )
      est = [];
    if (!est.length) return Object.assign(out, { reason: 'valeur intrinsèque non estimable' });
    var vs = est
        .map(function (e) {
          return e.v;
        })
        .sort(function (a, b) {
          return a - b;
        }),
      mid = vs.length % 2 ? vs[(vs.length - 1) / 2] : (vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2;
    if (mid / price > 8 || mid / price < 0.04)
      return Object.assign(out, {
        na: true,
        suspect: true,
        reason: 'estimation hors de proportion avec le cours : données à vérifier',
      });
    var p4 = function (v) {
      return +v.toPrecision(4);
    };
    out.methods = est.map(function (e) {
      return { k: e.k, label: e.label, v: p4(e.v) };
    });
    out.low = p4(vs[0]);
    out.high = p4(vs[vs.length - 1]);
    out.mid = p4(mid);
    out.marginPct = Math.round(((mid - price) / mid) * 100); // > 0 : cours sous la valeur centrale (marge de sécurité)
    out.zone = price < vs[0] ? 'below' : price > vs[vs.length - 1] ? 'above' : 'inside';
    // croissance implicite : taux de croissance annuel perpétuel du revenu résiduel qui justifierait le cours (P = B × (ROE − g) / (r − g))
    if (Math.abs(price / bvps - 1) >= 0.05) {
      var g = (price * r - bvps * roeC) / (price - bvps);
      if (isFinite(g)) out.impliedG = +(g * 100).toFixed(1);
    }
    if (roe < r)
      out.notes.push(
        'rentabilité des fonds propres (' +
          fmtPct1(roe) +
          ') inférieure au rendement exigé (' +
          fmtPct1(r) +
          ') : la société vaut moins que ses fonds propres tant que cela dure'
      );
    return out;
  };
  /** Décote « saine » : cours au moins 20 % sous la valeur intrinsèque d'une société qui rapporte au moins le rendement exigé (à 1 point près). */
  ES.valueCheap = function (v) {
    return !!(
      v &&
      !v.na &&
      !v.irregular &&
      !v.stale &&
      v.marginPct != null &&
      v.marginPct >= 20 &&
      v.roe != null &&
      v.roe >= v.r * 100 - 1
    );
  };
  function fmtPct1(v) {
    return String(Math.round(v * 1000) / 10).replace('.', ',') + ' %';
  }
  /** Lecture en une phrase de ES.intrinsicValue : { tone: good | mixed | bad | na, chip, text }. */
  ES.valueView = function (v) {
    var r = ES.valueView0(v);
    if (r && r.text) r.text = r.text.replace(/ %/g, '\u00a0%'); // pas de « % » seul en début de ligne
    return r;
  };
  ES.valueView0 = function (v) {
    if (!v) return null;
    var f = function (x) {
      return String(+(+x).toPrecision(x >= 1000 ? 5 : 3)).replace('.', ',');
    };
    if (v.negEquity)
      return {
        tone: 'bad',
        chip: 'fonds propres négatifs',
        text: 'Capitaux propres négatifs : les dettes dépassent les actifs. Aucune valeur comptable ne soutient le cours.',
      };
    if (v.na) return { tone: 'na', chip: null, text: v.reason };
    var pbT =
      v.pb < 1
        ? 'le cours est sous la valeur comptable (' + f(v.bvps) + ')'
        : 'le cours vaut ' + f(v.pb) + ' fois la valeur comptable (' + f(v.bvps) + ')';
    var cap = function (t) {
      return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
    };
    if (v.mid == null)
      return {
        tone: v.lossMaking ? 'bad' : 'na',
        chip: v.pb < 1 ? 'sous sa valeur comptable' : null,
        text: cap(pbT) + '. ' + cap(v.reason || '') + (v.reason ? '.' : ''),
      };
    var m = v.marginPct,
      g = v.impliedG,
      rp = v.r * 100;
    var rng = v.high / v.low <= 1.05 ? 'environ ' + f(v.mid) : f(v.low) + ' à ' + f(v.high);
    // au-dessus de la fourchette : la question devient « quelle croissance le cours suppose-t-il ? »
    var weak = v.roe != null && v.roe < rp - 1; // rentabilité sous le rendement exigé : décote souvent justifiée
    var gT =
      weak && v.pb > 1
        ? 'la société rapporte ' +
          f(v.roe) +
          ' % sur ses fonds propres, moins que le rendement exigé (' +
          f(rp) +
          ' %) : le cours parie sur une rentabilité future bien meilleure' +
          (v.intangPct >= 40
            ? " (ou sur des fonds propres gonflés par les écarts d'acquisition des rachats de sociétés)"
            : '')
        : g == null
          ? ''
          : g >= rp - 0.5
            ? 'le cours suppose une croissance durable supérieure au rendement exigé : aucun calcul fondé sur les comptes ne le justifie'
            : g > 0
              ? 'le cours suppose une croissance des résultats de ' +
                f(g) +
                ' % par an, indéfiniment' +
                (g >= 6 ? ' : hypothèse exigeante' : g <= 2.5 ? ' : hypothèse modeste' : '')
              : 'le cours suppose un recul des résultats de ' + f(-g) + ' % par an : le marché est pessimiste';
    var tone =
      (v.zone === 'below' || m >= 20) && !weak && !v.irregular && !v.stale
        ? 'good'
        : v.zone === 'above' && g != null && g >= 6
          ? 'bad'
          : 'mixed';
    var nav = v.kind === 'property',
      chip = ES.valueCheap(v)
        ? m + ' % sous sa valeur ' + (nav ? "d'actif net" : 'intrinsèque')
        : weak && v.pb < 1
          ? 'sous sa valeur comptable'
          : weak && v.zone === 'above'
            ? 'rentabilité sous le rendement exigé'
            : v.zone === 'above' && g != null && g >= 6
              ? g >= rp - 0.5
                ? 'cours sans appui dans les comptes'
                : 'cours qui suppose ' + f(g) + ' % de croissance par an'
              : null;
    if (nav)
      return {
        tone: tone,
        chip: chip,
        text:
          (v.zone === 'below'
            ? 'Cours ' + m + " % sous l'actif net réévalué (" + f(v.mid) + ')'
            : v.zone === 'above'
              ? 'Cours ' + f(v.pb) + " fois l'actif net réévalué (" + f(v.mid) + ')'
              : "Cours proche de l'actif net réévalué (" + f(v.mid) + ')') +
          ', la référence pour une foncière.' +
          (weak
            ? ' Attention : la société rapporte ' +
              f(v.roe) +
              " % sur ses fonds propres, moins que ce qu'exige un actionnaire (" +
              f(rp) +
              ' %) ; la décote peut durer.'
            : ''),
      };
    var zt =
      v.zone === 'below'
        ? 'sous la fourchette de valeur intrinsèque (' + rng + ')'
        : v.zone === 'above'
          ? 'au-dessus de la fourchette de valeur intrinsèque (' + rng + ')'
          : 'dans la fourchette de valeur intrinsèque (' + rng + ')';
    return {
      tone: tone,
      chip: chip,
      text:
        'Cours ' +
        zt +
        ', valeur centrale ' +
        f(v.mid) +
        (m >= 0 ? ' : marge de sécurité de ' + m + ' %' : '') +
        '. ' +
        (gT && (v.zone === 'above' || g < 0) ? cap(gT) + '. ' : '') +
        cap(pbT) +
        '.' +
        (weak && m >= 0
          ? ' Attention : la société rapporte moins (' +
            f(v.roe) +
            " % sur ses fonds propres) que ce qu'exige un actionnaire (" +
            f(rp) +
            ' %) ; la décote peut durer (piège de valeur possible).'
          : ''),
    };
  };
  /**
   * Position concurrentielle : rang par chiffre d'affaires dans l'industrie (au moins 4 sociétés), parmi les sociétés suivies
   * par Euro Signal (cotées en France, Allemagne, Italie, Espagne, Pays-Bas, Belgique). Conversion approximative en euros.
   */
  ES.FX_EUR = { EUR: 1, USD: 0.92, GBP: 1.17, CHF: 1.06, SEK: 0.087, DKK: 0.134, NOK: 0.085, PLN: 0.23 };
  ES.marketPosition = function (inst) {
    var groups = {};
    Object.keys(inst || {}).forEach(function (isin) {
      var f = inst[isin] && inst[isin].fund,
        rev = f ? +f.revenue : NaN;
      if (!f || !(rev > 0) || !f.industry) return;
      // taux du soir (ES.setFx) ; repère fixe seulement s'il manque (jusqu'au 23/10/2026 : toujours le repère, 11 % d'écart sur la
      // couronne norvégienne)
      var cur = f.currency || inst[isin].currency || '',
        fx = cur === 'EUR' ? 1 : ES.FX && ES.FX[cur] > 0 ? 1 / ES.FX[cur] : ES.FX_EUR[cur];
      if (!fx) return; // devise inconnue : pas de comparaison
      var g = (groups[f.industry] = groups[f.industry] || []);
      if (
        g.some(function (o) {
          return o.raw === rev;
        })
      )
        return; // même chiffre d'affaires = autre classe d'actions de la même société
      g.push({ isin: isin, rev: rev * fx, raw: rev });
    });
    var out = {};
    Object.keys(groups).forEach(function (ind) {
      var g = groups[ind].sort(function (a, b) {
        return b.rev - a.rev;
      });
      if (g.length < 5) return;
      var tot = g.reduce(function (a, x) {
        return a + x.rev;
      }, 0);
      g.forEach(function (x, k) {
        var share = (x.rev / tot) * 100;
        var big = x.rev >= 5e8; // moins de 500 M€ de chiffre d'affaires : jamais « leader » d'une industrie européenne
        var key = k === 0 && big ? 'leader' : k <= 2 && big ? 'challenger' : share < 3 || !big ? 'niche' : 'follower';
        out[x.isin] = {
          key: key,
          label: { leader: 'Leader', challenger: 'Challenger', follower: 'Suiveur', niche: 'Acteur de niche' }[key],
          rank: k + 1,
          of: g.length,
          industry: ES.industryFr(ind),
          sharePct: +share.toFixed(1),
          revenueEur: Math.round(x.rev),
        };
      });
    });
    return out;
  };
  /** Étoiles d'un coup d'œil : 5 = très fort et remarquable dans l'historique, 4 = très fort, 3 = fort, 2 = moyen, 1 = faible. */
  ES.stars = function (total, cfg, histKey) {
    var k = ES.scoreLabel(total, cfg).key;
    var n = k === 'top' ? (histKey === 'rare' ? 5 : 4) : k === 'strong' ? 3 : k === 'mid' ? 2 : 1;
    return { n: n, text: '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n) };
  };
  /**
   * Analyse des comptes annuels : tendances sur les derniers exercices et F-score de Piotroski (0 à 9).
   * fin : { years: [{ date, revenue, grossProfit, operatingIncome, netIncome, ebitda, interestExpense, totalAssets, currentAssets,
   *   currentLiabilities, totalDebt, longTermDebt, cash, equity, shares, cfo, capex, fcf }], currency }
   * opts.asOf : date d'analyse ; seuls les exercices clos au moins 120 jours avant sont utilisés (comptes publiés à cette date).
   * opts.sector / opts.industry : banques et assurances → F-score non applicable.
   */
  ES.accountsAnalysis = function (fin, opts) {
    opts = opts || {};
    var n = function (v) {
      if (v == null || v === '') return null; // +null et +'' valent 0 : une donnée absente compterait comme zéro
      v = +v;
      return Number.isFinite(v) ? v : null;
    };
    var limit = opts.asOf ? ES.addDays(opts.asOf, -120) : null;
    var Y = (fin && Array.isArray(fin.years) ? fin.years : [])
      .filter(function (y) {
        return y && typeof y.date === 'string' && (!limit || y.date <= limit);
      })
      .sort(function (a, b) {
        return a.date < b.date ? -1 : 1;
      })
      .slice(-4)
      .map(function (y) {
        var o = { date: y.date };
        [
          'revenue',
          'grossProfit',
          'operatingIncome',
          'netIncome',
          'ebitda',
          'interestExpense',
          'totalAssets',
          'currentAssets',
          'currentLiabilities',
          'totalDebt',
          'longTermDebt',
          'cash',
          'equity',
          'shares',
          'cfo',
          'capex',
          'fcf',
          'ebit',
          'sga',
          'depreciation',
          'retainedEarnings',
          'totalLiabilities',
          'receivables',
          'ppe',
        ].forEach(function (k) {
          o[k] = n(y[k]);
        });
        if (o.fcf == null && o.cfo != null && o.capex != null) o.fcf = o.cfo + o.capex; // capex négatif chez Yahoo
        return o;
      });
    // Exercice publié partiellement par la source (chiffre d'affaires ou résultat manquants alors que l'exercice précédent les a) : écarté
    while (
      Y.length > 1 &&
      (Y[Y.length - 1].revenue == null || Y[Y.length - 1].netIncome == null) &&
      Y[Y.length - 2].revenue != null &&
      Y[Y.length - 2].netIncome != null
    )
      Y.pop();
    if (!Y.length) return null;
    var sec = String(opts.sector || '') + ' ' + String(opts.industry || '');
    var fin_ = /financial|bank|insurance|banque|assurance|capital markets|asset management|credit services/i.test(sec);
    var div = function (a, b) {
      return a != null && b != null && b !== 0 ? a / b : null;
    };
    var rows = Y.map(function (y) {
      var nd = y.totalDebt != null && y.cash != null ? y.totalDebt - y.cash : null;
      return {
        date: y.date,
        year: y.date.slice(0, 4),
        revenue: y.revenue,
        opMargin: div(y.operatingIncome, y.revenue) != null ? div(y.operatingIncome, y.revenue) * 100 : null,
        netIncome: y.netIncome,
        netMargin: div(y.netIncome, y.revenue) != null ? div(y.netIncome, y.revenue) * 100 : null,
        fcf: y.fcf,
        cfo: y.cfo,
        netDebtEbitda: fin_ ? null : y.ebitda > 0 && nd != null ? nd / y.ebitda : null,
        netCash: nd != null && nd < 0,
        roe: y.equity > 0 && y.netIncome != null ? (y.netIncome / y.equity) * 100 : null,
        equityRatio: div(y.equity, y.totalAssets) != null ? div(y.equity, y.totalAssets) * 100 : null,
      };
    });
    var first = Y[0],
      last = Y[Y.length - 1],
      prev = Y.length > 1 ? Y[Y.length - 2] : null,
      out = { years: rows, n: Y.length, currency: (fin && fin.currency) || null, notes: [] };
    // Tendances lisibles
    var nyr = Y.length - 1;
    if (nyr >= 1 && first.revenue > 0 && last.revenue > 0)
      out.revenueCagr = (Math.pow(last.revenue / first.revenue, 1 / nyr) - 1) * 100;
    var r0 = rows[0],
      r1 = rows[rows.length - 1];
    if (nyr >= 1 && r0.opMargin != null && r1.opMargin != null) out.opMarginDelta = r1.opMargin - r0.opMargin;
    out.fcfPositiveYears = Y.filter(function (y) {
      return y.fcf != null && y.fcf > 0;
    }).length;
    out.fcfKnownYears = Y.filter(function (y) {
      return y.fcf != null;
    }).length;
    if (nyr >= 1 && first.shares > 0 && last.shares > 0) out.dilutionPct = (last.shares / first.shares - 1) * 100;
    if (last.interestExpense && last.operatingIncome != null)
      out.interestCover = last.operatingIncome / Math.abs(last.interestExpense);
    // F-score de Piotroski (Piotroski, 2000) : 9 critères binaires, chaque exercice comparé au précédent
    var roa = function (y) {
        return div(y.netIncome, y.totalAssets);
      },
      cr = function (y) {
        return div(y.currentAssets, y.currentLiabilities);
      };
    var lev = function (y) {
      return y.totalAssets ? (y.longTermDebt != null ? y.longTermDebt : y.totalDebt) / y.totalAssets : null;
    };
    var gm = function (y) {
        return div(y.grossProfit, y.revenue);
      },
      ato = function (y) {
        return div(y.revenue, y.totalAssets);
      };
    var cmp = function (a, b, better) {
      return a == null || b == null ? null : better === 'up' ? a > b : a < b;
    };
    var fscoreOf = function (cur, prv) {
      var crit = [
        ['roa', 'Bénéfice positif (rentabilité des actifs > 0)', roa(cur) == null ? null : roa(cur) > 0],
        ['cfo', "Flux de trésorerie d'exploitation positif", cur.cfo == null ? null : cur.cfo > 0],
        ['droa', 'Rentabilité des actifs en hausse sur un an', cmp(roa(cur), roa(prv), 'up')],
        [
          'accrual',
          "Trésorerie d'exploitation supérieure au bénéfice (bénéfice de qualité)",
          cur.cfo == null || cur.netIncome == null ? null : cur.cfo > cur.netIncome,
        ],
        [
          'lev',
          'Endettement à long terme en baisse (rapporté aux actifs)',
          lev(cur) == null || lev(prv) == null ? null : lev(cur) < lev(prv) || (lev(cur) === 0 && lev(prv) === 0),
        ],
        ['liq', 'Liquidité à court terme en hausse', cmp(cr(cur), cr(prv), 'up')],
        [
          'shares',
          'Pas de nouvelles actions émises (pas de dilution)',
          cur.shares == null || prv.shares == null ? null : cur.shares <= prv.shares * 1.01,
        ],
        ['gm', 'Marge brute en hausse', cmp(gm(cur), gm(prv), 'up')],
        ['ato', "Rotation des actifs en hausse (plus de ventes par euro d'actif)", cmp(ato(cur), ato(prv), 'up')],
      ].map(function (c) {
        return { k: c[0], label: c[1], ok: c[2] };
      });
      var known = crit.filter(function (c) {
          return c.ok != null;
        }),
        pts = known.filter(function (c) {
          return c.ok;
        }).length;
      return known.length >= 7
        ? {
            score: pts,
            avail: known.length,
            f9: Math.round((pts * 9) / known.length),
            items: crit,
            year: cur.date.slice(0, 4),
          }
        : {
            na: true,
            reason: 'comptes trop incomplets (' + known.length + ' critères sur 9 calculables)',
            items: crit,
            year: cur.date.slice(0, 4),
          };
    };
    if (fin_)
      out.fscore = {
        na: true,
        reason: "non applicable aux banques, assurances et sociétés financières (comptes d'une autre nature)",
      };
    else if (!prev) out.fscore = { na: true, reason: 'un seul exercice disponible' };
    else {
      out.fscore = fscoreOf(last, prev);
      // Évolution : un F-score par exercice disponible (chacun comparé au précédent), pour voir si la santé s'améliore
      out.fscoreHistory = Y.slice(1).map(function (y, k) {
        var r = fscoreOf(y, Y[k]);
        return r.na ? { year: r.year, na: true } : { year: r.year, f9: r.f9 };
      });
      var hv = out.fscoreHistory.filter(function (h) {
        return !h.na;
      });
      if (hv.length >= 2) {
        var d = hv[hv.length - 1].f9 - hv[0].f9;
        out.fscoreTrend = {
          from: hv[0].year,
          to: hv[hv.length - 1].year,
          delta: d,
          key: d >= 2 ? 'up' : d <= -2 ? 'down' : 'flat',
        };
      }
    }
    // Altman Z'' (1995, version pour sociétés non manufacturières et hors États-Unis, sans cours de Bourse) : risque de défaillance
    if (!fin_)
      out.altman = /real estate|reit|utilit|immobili|foncier/i.test(sec)
        ? {
            na: true,
            reason:
              'non pertinent pour les foncières et les services aux collectivités (bilans structurellement très endettés)',
          }
        : ES.altmanZ(last);
    // Les réserves publiées par les sociétés européennes (IFRS) sont souvent incomplètes dans les données gratuites : la « détresse » n'est retenue
    // que si un signe concret la confirme (perte, fonds propres négatifs, intérêts mal couverts, trésorerie consommée chaque année)
    if (out.altman && !out.altman.na && out.altman.zone === 'distress') {
      var conf = [];
      if (last.netIncome != null && last.netIncome < 0) conf.push('exercice en perte');
      if (last.equity != null && last.equity <= 0) conf.push('fonds propres négatifs');
      if (out.interestCover != null && out.interestCover < 1.5) conf.push('intérêts mal couverts');
      if (out.fcfKnownYears >= 2 && out.fcfPositiveYears === 0) conf.push('trésorerie consommée chaque année');
      out.altman.confirm = conf;
      if (!conf.length) {
        out.altman.zone = 'grey';
        out.altman.note = 'score faible, mais ni perte, ni intérêts mal couverts, ni trésorerie consommée : zone grise';
      }
    }
    // Beneish M-score (1999, 8 ratios) : probabilité de comptes « arrangés » (manipulation des résultats)
    if (!fin_ && prev) out.beneish = ES.beneishM(last, prev);
    // Évolution des deux contrôles sur les exercices disponibles (score brut de chaque exercice)
    if (out.altman && !out.altman.na)
      out.altmanHistory = Y.map(function (y) {
        var z = ES.altmanZ(y);
        return z && !z.na ? { year: z.year, z: z.z, zone: z.zone } : null;
      }).filter(Boolean);
    if (!fin_ && prev)
      out.beneishHistory = Y.slice(1)
        .map(function (y, k) {
          var b = ES.beneishM(y, Y[k]);
          return b && !b.na ? { year: b.year, m: b.m, flag: b.flag } : null;
        })
        .filter(Boolean);
    // Verdict en une phrase
    var f = out.fscore && !out.fscore.na ? out.fscore.f9 : null,
      good = [],
      bad = [];
    if (out.revenueCagr != null)
      (out.revenueCagr >= 3 ? good : out.revenueCagr <= -3 ? bad : []).push(
        "chiffre d'affaires " +
          (out.revenueCagr >= 0 ? '+' : '') +
          out.revenueCagr.toFixed(1).replace('.', ',') +
          ' % par an'
      );
    if (out.opMarginDelta != null)
      (out.opMarginDelta >= 1 ? good : out.opMarginDelta <= -1 ? bad : []).push(
        'marge opérationnelle ' +
          (out.opMarginDelta >= 0 ? '+' : '') +
          out.opMarginDelta.toFixed(1).replace('.', ',') +
          ' point' +
          (Math.abs(out.opMarginDelta) >= 2 ? 's' : '')
      );
    if (out.fcfKnownYears >= 2)
      (out.fcfPositiveYears === out.fcfKnownYears ? good : out.fcfPositiveYears === 0 ? bad : []).push(
        'trésorerie disponible ' +
          (out.fcfPositiveYears === out.fcfKnownYears
            ? 'positive chaque année'
            : out.fcfPositiveYears === 0
              ? 'négative chaque année'
              : 'irrégulière')
      );
    if (out.dilutionPct != null && out.dilutionPct >= 5)
      bad.push('dilution de ' + Math.round(out.dilutionPct) + ' % (nouvelles actions)');
    if (out.interestCover != null && out.interestCover < 2 && !fin_)
      bad.push(
        out.interestCover <= 0
          ? "résultat d'exploitation négatif : intérêts non couverts"
          : "intérêts peu couverts (résultat d'exploitation = " +
              out.interestCover.toFixed(1).replace('.', ',') +
              ' fois les intérêts)'
      );
    var key =
      f == null
        ? bad.length > good.length
          ? 'bad'
          : good.length > bad.length
            ? 'good'
            : 'mixed'
        : f >= 7
          ? 'good'
          : f <= 3
            ? 'bad'
            : 'mixed';
    if (f == null && !good.length && !bad.length) key = 'na';
    // Un F-score élevé ne suffit pas à qualifier de « solides » des comptes en perte (une société déficitaire peut s'améliorer sur 7 critères)
    if (key === 'good' && !fin_ && last.netIncome != null && last.netIncome < 0) {
      key = 'mixed';
      bad.push('exercice ' + last.date.slice(0, 4) + ' en perte');
    }
    out.verdict = {
      key: key,
      good: good,
      bad: bad,
      text:
        {
          good: 'Comptes solides et en amélioration',
          mixed: 'Comptes mitigés',
          bad: 'Comptes en dégradation',
          na: 'Comptes insuffisants pour conclure',
        }[key] + (f != null ? ' (F-score ' + f + '/9)' : ''),
    };
    return out;
  };
  /** Altman Z'' = 6,56 X1 + 3,26 X2 + 6,72 X3 + 1,05 X4 ; sûr > 2,6, zone grise 1,1 à 2,6, détresse < 1,1. */
  ES.altmanZ = function (y) {
    if (!y || !(y.totalAssets > 0)) return null;
    var wc = y.currentAssets != null && y.currentLiabilities != null ? y.currentAssets - y.currentLiabilities : null;
    var ebit = y.ebit != null ? y.ebit : y.operatingIncome,
      tl = y.totalLiabilities != null ? y.totalLiabilities : y.equity != null ? y.totalAssets - y.equity : null;
    if (wc == null || y.retainedEarnings == null || ebit == null || y.equity == null || !(tl > 0))
      return { na: true, reason: 'postes comptables manquants (réserves, passif)' };
    var x1 = wc / y.totalAssets,
      x2 = y.retainedEarnings / y.totalAssets,
      x3 = ebit / y.totalAssets,
      x4 = y.equity / tl;
    var z = 6.56 * x1 + 3.26 * x2 + 6.72 * x3 + 1.05 * x4;
    return {
      z: Math.round(z * 100) / 100,
      zone: z > 2.6 ? 'safe' : z >= 1.1 ? 'grey' : 'distress',
      year: y.date.slice(0, 4),
      parts: { x1: x1, x2: x2, x3: x3, x4: x4 },
    };
  };
  /** Beneish M-score (8 ratios, exercice comparé au précédent) ; au-dessus de −1,78 : profil de comptes possiblement manipulés. */
  ES.beneishM = function (c, p) {
    var d = function (a, b) {
      return a != null && b != null && b !== 0 ? a / b : null;
    };
    var need = [
      c.revenue,
      p.revenue,
      c.receivables,
      p.receivables,
      c.grossProfit,
      p.grossProfit,
      c.totalAssets,
      p.totalAssets,
      c.currentAssets,
      p.currentAssets,
      c.ppe,
      p.ppe,
      c.depreciation,
      p.depreciation,
      c.netIncome,
      c.cfo,
    ];
    if (
      need.some(function (v) {
        return v == null;
      }) ||
      !(c.revenue > 0 && p.revenue > 0)
    )
      return { na: true, reason: 'postes comptables manquants (créances, immobilisations, amortissements)' };
    var dsri = d(d(c.receivables, c.revenue), d(p.receivables, p.revenue));
    var gmi = d(d(p.grossProfit, p.revenue), d(c.grossProfit, c.revenue));
    var aqi = d(1 - (c.currentAssets + c.ppe) / c.totalAssets, 1 - (p.currentAssets + p.ppe) / p.totalAssets);
    var sgi = d(c.revenue, p.revenue);
    var depi = d(
      d(Math.abs(p.depreciation), Math.abs(p.depreciation) + p.ppe),
      d(Math.abs(c.depreciation), Math.abs(c.depreciation) + c.ppe)
    );
    var sgai = c.sga != null && p.sga != null ? d(d(c.sga, c.revenue), d(p.sga, p.revenue)) : 1;
    var lv = function (y) {
      var tl =
        y.totalLiabilities != null
          ? y.totalLiabilities
          : y.currentLiabilities != null && y.longTermDebt != null
            ? y.currentLiabilities + y.longTermDebt
            : null;
      return d(tl, y.totalAssets);
    };
    var lvgi = d(lv(c), lv(p)) != null ? d(lv(c), lv(p)) : 1;
    var tata = (c.netIncome - c.cfo) / c.totalAssets;
    var R = [dsri, gmi, aqi, sgi, depi];
    if (
      R.some(function (v) {
        return v == null || !isFinite(v) || v <= 0 || v > 20;
      })
    )
      return { na: true, reason: 'ratios non significatifs (variations trop fortes ou nulles)' };
    var m =
      -4.84 +
      0.92 * dsri +
      0.528 * gmi +
      0.404 * aqi +
      0.892 * sgi +
      0.115 * depi -
      0.172 * sgai +
      4.679 * tata -
      0.327 * lvgi;
    var flags = [];
    if (dsri > 1.4) flags.push('créances en forte hausse par rapport aux ventes');
    if (gmi > 1.2) flags.push('marge brute en net recul');
    if (aqi > 1.3) flags.push('hausse des actifs « immatériels » ou peu tangibles');
    if (sgi > 1.5) flags.push('croissance des ventes très forte (pression à afficher des résultats)');
    if (tata > 0.05) flags.push('bénéfice nettement supérieur à la trésorerie encaissée');
    return {
      m: Math.round(m * 100) / 100,
      flag: m > -1.78,
      year: c.date.slice(0, 4),
      flags: flags,
      ratios: { dsri: dsri, gmi: gmi, aqi: aqi, sgi: sgi, depi: depi, sgai: sgai, lvgi: lvgi, tata: tata },
    };
  };
  /**
   * Lecture des comptes pour l'investisseur : synthèse chiffrée (croissance, rentabilité, trésorerie, bilan, dilution, F-score)
   * et conseil. a : résultat complet de ES.accountsAnalysis ; fund : données Yahoo du moment (dette locative comprise) ;
   * opts.nextEarnings : prochaine publication. → { tone: good | mixed | bad | na, label, text, advice } ou null.
   */
  ES.accountsPlain = function (a, fund, opts) {
    if (!a || !a.years || !a.years.length) return null;
    opts = opts || {};
    var R = a.years,
      last = R[R.length - 1],
      first = R[0],
      f = a.fscore && !a.fscore.na ? a.fscore.f9 : null,
      nyr = R.length - 1;
    var fin = a.fscore && a.fscore.na && /banques|financi/.test(a.fscore.reason || '');
    var c1 = function (v) {
      return (Math.round(v * 10) / 10).toFixed(1).replace('.', ',').replace('-', '−');
    };
    var sg = function (v) {
      return (v >= 0 ? '+' : '−') + c1(Math.abs(v));
    };
    var cur = a.currency && a.currency !== 'EUR' ? ' ' + a.currency : '€';
    var big = function (v) {
      var x = Math.abs(v),
        t = x >= 1e9 ? c1(x / 1e9) + ' Md' : x >= 1e6 ? Math.round(x / 1e6) + ' M' : Math.round(x / 1e3) + ' k';
      return (v < 0 ? '−' : '') + t + cur;
    };
    var WEAK = {
      roa: 'exercice déficitaire',
      cfo: "flux d'exploitation négatif",
      droa: 'rentabilité des actifs en baisse',
      accrual: 'bénéfice peu converti en trésorerie',
      lev: 'endettement long terme en hausse',
      liq: 'liquidité court terme en baisse',
      shares: "émission d'actions",
      gm: 'marge brute en baisse',
      ato: 'rotation des actifs en baisse',
    };
    var weak =
      f != null && a.fscore.items
        ? a.fscore.items
            .filter(function (x) {
              return x.ok === false;
            })
            .map(function (x) {
              return WEAK[x.k];
            })
            .filter(Boolean)
        : [];
    var tr = a.fscoreTrend,
      hist = (a.fscoreHistory || []).filter(function (h) {
        return !h.na;
      });
    var trTxt =
      tr && hist.length >= 2
        ? ' ; évolution ' +
          hist
            .map(function (h) {
              return h.f9;
            })
            .join(' → ') +
          ' depuis ' +
          tr.from +
          (tr.key === 'up' ? ', en amélioration' : tr.key === 'down' ? ', en dégradation' : ', stable')
        : '';
    var fsTxt =
      f != null
        ? ' F-score de Piotroski : ' +
          f +
          "/9 sur l'exercice " +
          a.fscore.year +
          (weak.length && weak.length <= 5 ? ' (points faibles : ' + weak.join(', ') + ')' : '') +
          trTxt +
          '.'
        : '';
    var nxt = opts.nextEarnings ? ' (publication attendue le ' + ES.frDate(opts.nextEarnings) + ')' : '';
    var atNext = opts.nextEarnings
      ? 'lors de la publication du ' + ES.frDate(opts.nextEarnings)
      : 'à la prochaine publication';
    var LBL = {
      good: 'Profil financier solide',
      mixed: 'Profil financier intermédiaire',
      bad: 'Profil financier fragile',
      na: 'Profil financier non évaluable',
    };
    if (fin) {
      var roes = R.map(function (y) {
        return y.roe;
      }).filter(function (v) {
        return v != null;
      });
      if (!roes.length)
        return {
          tone: 'na',
          label: LBL.na,
          text: "Établissement financier : les ratios industriels (marge opérationnelle, dette nette / EBITDA) ne s'appliquent pas et la rentabilité des fonds propres n'est pas disponible.",
          advice:
            'Apprécier la solvabilité (ratio CET1, ou ratio de solvabilité pour un assureur) et la qualité des actifs dans le rapport annuel avant toute décision.',
        };
      var roe = roes[roes.length - 1],
        tone = roe >= 10 ? 'good' : roe > 0 ? 'mixed' : 'bad';
      var exB =
        "En clair : pour 100 € apportés par ses actionnaires, l'établissement a " +
        (roe >= 0 ? 'gagné ' + c1(roe) : 'perdu ' + c1(-roe)) +
        ' € sur le dernier exercice' +
        (roes.length > 1 ? ' (' + c1(roes[0]) + ' € en ' + first.year + ')' : '') +
        ', soit ' +
        (roe >= 10 ? 'plus' : 'moins') +
        " que le rendement d'environ 10 € que les investisseurs exigent en général d'une banque ou d'un assureur.";
      return {
        tone: tone,
        label: LBL[tone],
        explain: exB,
        text:
          'Établissement financier : rentabilité des fonds propres (ROE) de ' +
          c1(roe) +
          ' % sur le dernier exercice' +
          (roes.length > 1 ? ', contre ' + c1(roes[0]) + ' % en ' + first.year : '') +
          (last.netIncome != null ? ', pour un résultat net de ' + big(last.netIncome) : '') +
          ". Les ratios industriels (marge, dette / EBITDA) ne s'appliquent pas.",
        advice:
          (tone === 'good'
            ? 'Rentabilité supérieure au coût du capital du secteur (≈ 10 %) : un fondamental favorable. '
            : tone === 'mixed'
              ? 'Rentabilité inférieure au coût du capital du secteur (≈ 10 %) : la décote de valorisation est souvent justifiée. '
              : 'Exercice déficitaire : risque de provisions supplémentaires et de suspension du dividende. ') +
          'Vérifier la solvabilité (CET1 ou ratio de solvabilité) dans le rapport annuel' +
          nxt +
          '.',
      };
    }
    var t = [],
      adv = [];
    // Activité et rentabilité
    var g = a.revenueCagr,
      m = last.opMargin,
      nm = last.netMargin,
      dm = a.opMarginDelta;
    var s1 =
      last.revenue != null
        ? "Chiffre d'affaires de " + big(last.revenue) + ' en ' + last.year
        : "Chiffre d'affaires non publié";
    if (g != null)
      s1 +=
        ', ' +
        (Math.abs(g) < 1
          ? 'stable'
          : g > 0
            ? 'en croissance de ' + c1(g) + ' % par an'
            : 'en recul de ' + c1(-g) + ' % par an') +
        ' depuis ' +
        first.year +
        (Math.abs(g) >= 25 ? ' (effet de périmètre probable : cessions ou acquisitions)' : '');
    // Société en phase de développement (biotech, projet) : chiffre d'affaires marginal, marges sans signification
    var marginal = last.revenue == null || last.revenue <= 0 || (m != null && Math.abs(m) > 100);
    var investCo = marginal && last.netIncome != null && last.netIncome > 0; // société d'investissement : revenus tirés des participations, pas de ventes
    var early = marginal && !investCo;
    var holding = !early && m != null && m < 0 && nm != null && nm > 0;
    if (marginal) {
      s1 = s1.replace(/, en (croissance|recul) de [^;]*$/, '').replace(/, stable depuis \d{4}$/, '');
      s1 +=
        (investCo
          ? ' : revenus tirés principalement des participations, marges non significatives'
          : " : chiffre d'affaires encore marginal, marges non significatives") +
        (last.netIncome != null ? ' (résultat net de ' + big(last.netIncome) + ')' : '');
    } else if (m != null)
      s1 +=
        ' ; marge opérationnelle de ' +
        c1(m) +
        ' %' +
        (dm != null && nyr >= 1
          ? Math.abs(dm) < 0.05
            ? ' (stable sur la période)'
            : ' (' + sg(dm) + ' pt' + (Math.abs(dm) >= 2 ? 's' : '') + ' sur la période)'
          : '') +
        (holding
          ? ', mais résultat net positif (' + c1(nm) + " % du chiffre d'affaires) grâce aux participations"
          : nm != null && Math.abs(nm - m) > 5
            ? ', marge nette de ' + c1(nm) + ' %'
            : '');
    t.push(s1 + '.');
    // Trésorerie
    if (a.fcfKnownYears >= 2) {
      var fcfL = last.fcf,
        conv = fcfL != null && last.revenue > 0 && !marginal ? (fcfL / last.revenue) * 100 : null;
      if (conv != null && Math.abs(conv) > 100) conv = null;
      t.push(
        'Free cash-flow ' +
          (a.fcfPositiveYears === a.fcfKnownYears
            ? 'positif sur les ' + a.fcfKnownYears + ' exercices'
            : a.fcfPositiveYears === 0
              ? 'négatif sur les ' + a.fcfKnownYears + ' exercices'
              : 'positif ' +
                a.fcfPositiveYears +
                ' exercice' +
                (a.fcfPositiveYears > 1 ? 's' : '') +
                ' sur ' +
                a.fcfKnownYears) +
          (fcfL != null
            ? ' (' +
              big(fcfL) +
              ' en ' +
              last.year +
              (conv != null ? ', ' + c1(conv) + " % du chiffre d'affaires" : '') +
              ')'
            : '') +
          '.'
      );
    }
    // Bilan : données du moment (dette locative comprise) quand elles existent
    var nd = last.netDebtEbitda,
      netCash = last.netCash,
      ndAbs = null,
      src = '';
    if (
      fund &&
      Number.isFinite(+fund.totalDebt) &&
      Number.isFinite(+fund.totalCash) &&
      fund.totalDebt !== null &&
      fund.totalCash !== null &&
      +fund.ebitda > 0 &&
      Number.isFinite(+fund.ebitda)
    ) {
      ndAbs = +fund.totalDebt - +fund.totalCash;
      fund = { ebitda: +fund.ebitda };
      nd = ndAbs / fund.ebitda;
      netCash = ndAbs < 0;
      src = ', dettes locatives incluses';
    }
    var s3 = netCash
      ? 'Trésorerie nette' + (ndAbs != null ? ' de ' + big(-ndAbs) : '') + ' : bilan sans risque de refinancement'
      : nd != null
        ? 'Dette nette / EBITDA de ' +
          c1(nd) +
          '×' +
          src +
          (nd < 1.5 ? ' : endettement faible' : nd <= 3 ? ' : endettement modéré' : ' : levier élevé')
        : null;
    if (a.interestCover != null && !netCash)
      s3 =
        (s3 ? s3 + ' ; ' : '') +
        'couverture des intérêts ' +
        (a.interestCover <= 0 ? "non assurée (résultat d'exploitation négatif)" : 'de ' + c1(a.interestCover) + '×');
    if (a.dilutionPct != null && a.dilutionPct >= 5)
      s3 =
        (s3 ? s3 + '. ' : '') +
        "Nombre d'actions en hausse de " +
        Math.round(a.dilutionPct) +
        ' % depuis ' +
        first.year +
        ' (dilution des actionnaires)';
    if (s3) t.push(s3 + '.');
    var az = a.altman && !a.altman.na ? a.altman : null,
      bm = a.beneish && !a.beneish.na ? a.beneish : null;
    var risk = [];
    if (az)
      risk.push(
        "Score de défaillance d'Altman (Z'') : " +
          c1(az.z) +
          { safe: ', zone sûre', grey: ', zone grise', distress: ', zone de détresse' }[az.zone]
      );
    if (bm)
      risk.push(
        'score de manipulation de Beneish : ' +
          c1(bm.m) +
          (bm.flag
            ? ", au-dessus du seuil d'alerte de −1,78" +
              (bm.flags.length ? ' (' + bm.flags.slice(0, 2).join(', ') + ')' : '')
            : ", sous le seuil d'alerte")
      );
    var text = t.join(' ') + fsTxt + (risk.length ? ' ' + risk.join(' ; ').replace(/^s/, 'S') + '.' : '');
    // Conseil
    var loss = !early && m != null && m < -0.5 && !holding,
      lev = nd != null && nd > 3 && !netCash,
      burn = a.fcfKnownYears >= 2 && a.fcfPositiveYears === 0;
    var invest = burn && last.cfo != null && last.cfo > 0; // trésorerie d'exploitation positive, investissements supérieurs : phase d'investissement, pas détresse
    tone = f != null ? (f >= 7 ? 'good' : f <= 3 ? 'bad' : 'mixed') : (a.verdict && a.verdict.key) || 'mixed';
    if (early || loss || (burn && !invest) || (az && az.zone === 'distress')) tone = 'bad';
    else if ((lev || invest || (bm && bm.flag)) && tone === 'good') tone = 'mixed';
    if (early)
      adv.push(
        'Société en phase de développement : sa valeur dépend de ses projets (essais, contrats, homologations), pas de ses comptes actuels ; risque élevé de nouvelles augmentations de capital, à réserver à une petite part du portefeuille.'
      );
    if (investCo)
      adv.push(
        "Société d'investissement ou holding : ses résultats viennent de ses participations ; raisonner en décote sur actif net réévalué et regarder la qualité des actifs détenus."
      );
    if (holding)
      adv.push(
        "Profil de holding : la valeur repose sur les participations ; raisonner en décote sur actif net réévalué plutôt qu'en marge opérationnelle."
      );
    if (loss)
      adv.push(
        "Activité déficitaire : risque de dépréciations ou d'augmentation de capital ; attendre un retour à la rentabilité opérationnelle ou limiter la position."
      );
    else if (invest)
      adv.push(
        "Phase d'investissement : l'activité dégage de la trésorerie mais les investissements la dépassent chaque année ; vérifier qu'ils sont financés sans dilution excessive et qu'ils commencent à rapporter."
      );
    else if (burn && !early)
      adv.push(
        'Consommation de trésorerie récurrente : la société dépend de ses financements ; vérifier la liquidité disponible et les échéances de dette.'
      );
    if (lev)
      adv.push(
        'Levier élevé : forte sensibilité au cycle et aux taux ; privilégier une position réduite et suivre le désendettement.'
      );
    if (az && az.zone === 'distress')
      adv.push(
        "Risque de défaillance : le score d'Altman est en zone de détresse ; un achat de dirigeant ne protège pas d'une restructuration ou d'une augmentation de capital."
      );
    if (bm && bm.flag)
      adv.push(
        "Comptes à examiner de près : le profil de Beneish ressemble à celui de sociétés qui ont embelli leurs résultats ; lire le rapport des commissaires aux comptes et l'évolution des créances avant d'investir."
      );
    if (a.dilutionPct != null && a.dilutionPct >= 10)
      adv.push(
        "Dilution significative : vérifier l'usage des fonds levés (acquisitions, refinancement) et la création de valeur par action."
      );
    if (tr && tr.key === 'down' && f != null && f >= 4)
      adv.push(
        'Tendance défavorable : la note de santé recule de ' +
          hist[0].f9 +
          ' à ' +
          f +
          ' depuis ' +
          tr.from +
          ", vérifier que la dégradation est ponctuelle avant d'investir."
      );
    if (tr && tr.key === 'up' && f != null && f <= 6 && !loss && !burn)
      adv.push(
        'Tendance favorable : la note de santé progresse de ' +
          hist[0].f9 +
          ' à ' +
          f +
          ' depuis ' +
          tr.from +
          ', un redressement à confirmer.'
      );
    if (!adv.length || (adv.length === 1 && (holding || investCo)))
      adv.push(
        tone === 'good'
          ? "Qualité financière avérée : les comptes ne freinent pas l'investissement ; la décision se joue sur la valorisation et le signal des dirigeants."
          : tone === 'bad'
            ? "Comptes en dégradation : l'achat d'un dirigeant ne suffit pas, attendre une amélioration visible des résultats" +
              nxt +
              '.'
            : g != null && g >= 5 && dm != null && dm >= 1
              ? 'Dynamique opérationnelle favorable (croissance et marges en hausse) ; le F-score moyen tient aux points faibles relevés : à confirmer ' +
                atNext +
                ' avant de renforcer.'
              : "Fondamentaux corrects sans dynamique d'amélioration nette : position de taille modérée, à réévaluer " +
                atNext +
                '.'
      );
    // En clair : ce que disent les chiffres, sans jargon
    var e = [];
    if (investCo) e.push("l'entreprise ne vit pas de ventes mais des revenus de ses participations");
    else if (early)
      e.push(
        "l'entreprise vend encore très peu : elle vit de ses réserves de trésorerie et des fonds levés en attendant que ses projets aboutissent"
      );
    else if (g != null)
      e.push(
        Math.abs(g) >= 25
          ? "ses ventes ont fortement varié du fait de cessions ou d'acquisitions, ce qui fausse la comparaison d'une année sur l'autre"
          : g >= 8
            ? 'elle vend nettement plus chaque année'
            : g >= 3
              ? 'elle vend un peu plus chaque année'
              : g > -3
                ? "elle vend à peu près autant qu'il y a " + nyr + ' ans'
                : "elle vend moins qu'il y a " + nyr + ' ans'
      );
    if (holding)
      e.push("elle perd de l'argent sur son activité propre mais en gagne grâce aux sociétés qu'elle détient");
    else if (marginal) {
      /* déjà dit */
    } else if (loss) e.push("ses coûts dépassent ses ventes : elle perd de l'argent sur son activité");
    else if (m != null)
      e.push(
        dm != null && dm >= 1
          ? 'elle gagne davantage sur chaque euro vendu (' + c1(m) + ' centimes par euro)'
          : dm != null && dm <= -1
            ? 'elle gagne moins sur chaque euro vendu (' +
              c1(m) +
              ' centimes par euro, contre ' +
              c1(m - dm) +
              ' en ' +
              first.year +
              ')'
            : 'elle conserve ' + c1(m) + ' centimes de résultat par euro vendu'
      );
    if (a.fcfKnownYears >= 2)
      e.push(
        a.fcfPositiveYears === a.fcfKnownYears
          ? "elle dégage chaque année plus d'argent qu'elle n'en dépense, investissements compris"
          : a.fcfPositiveYears === 0
            ? invest
              ? "son activité rapporte de l'argent, mais elle investit chaque année davantage, d'où un besoin de financement"
              : "elle dépense chaque année plus d'argent qu'elle n'en encaisse et doit donc se financer"
            : "elle dégage de l'argent " +
              a.fcfPositiveYears +
              ' année' +
              (a.fcfPositiveYears > 1 ? 's' : '') +
              ' sur ' +
              a.fcfKnownYears +
              ' seulement'
      );
    if (netCash) e.push('elle dispose de plus de liquidités que de dettes');
    else if (nd != null)
      e.push(
        nd < 1.5
          ? "elle pourrait rembourser sa dette en moins d'un an et demi de résultat"
          : nd <= 3
            ? 'il lui faudrait environ ' + c1(nd) + ' ans de résultat pour rembourser sa dette, un niveau maîtrisé'
            : 'il lui faudrait ' + c1(nd) + ' ans de résultat pour rembourser sa dette, ce qui est lourd'
      );
    if (a.dilutionPct != null && a.dilutionPct >= 5)
      e.push(
        'elle a émis ' +
          Math.round(a.dilutionPct) +
          " % d'actions en plus, ce qui réduit d'autant la part de chaque actionnaire"
      );
    if (e.length)
      e[0] = e[0]
        .replace(/^elle /, "l'entreprise ")
        .replace(/^ses /, 'les ')
        .replace(/^il lui /, 'il lui ');
    var ex = e.length ? 'En clair : ' + e.join(' ; ') + '.' : '';
    if (az && az.zone === 'distress')
      ex +=
        ' Son bilan ressemble à celui des entreprises qui ont fait défaut dans les deux ans : peu de réserves, faible rentabilité des actifs ou fonds propres minces.';
    else if (az && az.zone === 'safe') ex += ' Son bilan est loin de la zone de risque de faillite.';
    if (bm && bm.flag)
      ex +=
        " Certains postes comptables évoluent comme chez les sociétés qui ont embelli leurs résultats : ce n'est pas une preuve, mais une raison de vérifier.";
    if (tr && tr.key !== 'flat')
      ex +=
        ' La santé financière ' +
        (tr.key === 'up' ? "s'améliore" : 'se dégrade') +
        ' : la note est passée de ' +
        hist[0].f9 +
        ' à ' +
        hist[hist.length - 1].f9 +
        ' sur 9 entre ' +
        tr.from +
        ' et ' +
        tr.to +
        '.';
    if (f != null)
      ex +=
        f >= 7
          ? ' La note de santé (F-score ' + f + '/9) confirme une amélioration sur presque tous les critères.'
          : weak.length
            ? ' La note de santé (F-score ' + f + '/9) est pénalisée surtout par : ' + weak.slice(0, 3).join(', ') + '.'
            : '';
    return { tone: tone, label: LBL[tone], text: text, explain: ex.trim(), advice: adv.join(' ') };
  };
  /**
   * Prévisionnels des analystes (consensus Yahoo du jour) : croissance attendue du bénéfice par action et du chiffre d'affaires,
   * révisions sur 30 et 90 jours, dispersion des estimations, objectif de cours. Lecture d'investisseur : les consensus sont en moyenne
   * trop optimistes (surtout à plus d'un an et sur les petites valeurs) ; ce qui informe le plus est le sens des révisions.
   * Rend { na } ou { tone: good | mixed | bad | thin, n, fy0, fy1, epsG0, epsG1, revG0, revG1, rev30, rev90, disp1, upside, nTarget, peg, turnaround, lossNext, text, explain }.
   */
  ES.forecastView = function (fc, fund) {
    if (!fc || (!fc.eps && !fc.rev && !fc.target))
      return {
        na: true,
        reason: "aucune prévision d'analyste publiée pour ce titre (fréquent pour les petites valeurs)",
      };
    var E = fc.eps || {},
      R = fc.rev || {},
      e0 = E['0y'] || {},
      e1 = E['+1y'] || {},
      r0 = R['0y'] || {},
      r1 = R['+1y'] || {},
      T = fc.target || null;
    var fin = function (v) {
      return typeof v === 'number' && isFinite(v) ? v : null;
    };
    var gr = function (a, b) {
      a = fin(a);
      b = fin(b);
      var g = a != null && b != null && b > 0 ? (a / b - 1) * 100 : null;
      return g != null && isFinite(g) && Math.abs(g) <= 1000 ? g : null;
    }; // base positive, valeur plausible
    var cnt = function (v) {
      v = fin(v);
      return v != null && v > 0 && v < 200 ? Math.round(v) : 0;
    };
    var n = Math.max(cnt(e0.n), cnt(e1.n), cnt(r0.n));
    var o = {
      n: n,
      epsG0: gr(e0.avg, e0.yearAgo),
      epsG1: gr(e1.avg, e0.avg),
      revG0: gr(r0.avg, r0.yearAgo),
      revG1: gr(r1.avg, r0.avg),
      eps0: fin(e0.avg),
      eps1: fin(e1.avg),
      epsPrev: fin(e0.yearAgo),
      rev0: fin(r0.avg),
      rev1: fin(r1.avg),
      revPrev: fin(r0.yearAgo),
    };
    var fy = /^\d{4}/.test(String(fc.fyEnd || '')) ? +String(fc.fyEnd).slice(0, 4) : null;
    o.fy0 = fy;
    o.fy1 = fy ? fy + 1 : null;
    o.turnaround = o.epsPrev != null && o.epsPrev <= 0 && o.eps0 != null && o.eps0 > 0;
    o.lossNext = o.eps1 != null && o.eps1 < 0;
    var tr1 = fc.trend && (fc.trend['+1y'] || fc.trend['0y']),
      rv = function (cur, old) {
        cur = fin(cur);
        old = fin(old);
        return cur != null && old != null && old !== 0 ? (cur / old - 1) * 100 * (old < 0 ? -1 : 1) : null;
      };
    var bnd = function (v) {
      return v != null && isFinite(v) && Math.abs(v) <= 500 ? v : null;
    };
    o.rev30 = tr1 ? bnd(rv(tr1.cur, tr1.d30)) : null;
    o.rev90 = tr1 ? bnd(rv(tr1.cur, tr1.d90)) : null;
    o.disp1 =
      fin(e1.high) != null && fin(e1.low) != null && e1.high >= e1.low && o.eps1
        ? ((e1.high - e1.low) / Math.abs(o.eps1)) * 100
        : null;
    if (o.disp1 != null && !(o.disp1 <= 1000)) o.disp1 = null;
    if (T && fin(T.mean) > 0 && fin(T.current) > 0) {
      var up = (T.mean / T.current - 1) * 100;
      if (up > -90 && up < 500) {
        o.upside = up;
        o.nTarget = cnt(T.n) || null;
        o.targetLow = fin(T.low) > 0 ? T.low : null;
        o.targetHigh = fin(T.high) > 0 ? T.high : null;
        o.targetCur = typeof T.currency === 'string' ? T.currency : null;
      }
    }
    var fpe = fund && fin(fund.forwardPE);
    o.peg = fpe && fpe > 0 && o.epsG1 != null && o.epsG1 > 0 ? fpe / o.epsG1 : null;
    var pc = function (v) {
      return (v > 0 ? '+' : '') + (Math.round(v * 10) / 10).toString().replace('.', ',') + ' %';
    };
    var lbl = function (y, d) {
      return y ? String(y) : d;
    };
    if (n === 0 && o.upside == null) return { na: true, reason: "aucune prévision d'analyste publiée pour ce titre" };
    // Ton : la croissance attendue compte, mais le sens des révisions récentes compte davantage
    var good =
      ((o.epsG1 != null && o.epsG1 >= 10) || o.turnaround) &&
      !o.lossNext &&
      !(o.rev90 != null && o.rev90 <= -5) &&
      !(o.revG1 != null && o.revG1 < 0);
    var bad =
      o.lossNext ||
      (o.epsG1 != null && o.epsG1 < -5) ||
      (o.rev90 != null && o.rev90 <= -10) ||
      (o.epsG0 != null && o.epsG0 < -20 && !(o.epsG1 != null && o.epsG1 > 20));
    o.tone = n > 0 && n < 3 ? 'thin' : bad ? 'bad' : good ? 'good' : 'mixed';
    var t = [];
    if (o.epsG0 != null) t.push('BPA attendu ' + pc(o.epsG0) + " sur l'exercice " + lbl(o.fy0, 'en cours'));
    else if (o.turnaround) t.push("retour aux bénéfices attendu sur l'exercice " + lbl(o.fy0, 'en cours'));
    if (o.epsG1 != null) t.push(pc(o.epsG1) + ' sur ' + lbl(o.fy1, "l'exercice suivant"));
    else if (o.lossNext) t.push('pertes encore attendues en ' + lbl(o.fy1, "l'exercice suivant"));
    if (o.revG1 != null || o.revG0 != null)
      t.push(
        "chiffre d'affaires " +
          (o.revG0 != null ? pc(o.revG0) : 'n.d.') +
          ' puis ' +
          (o.revG1 != null ? pc(o.revG1) : 'n.d.')
      );
    if (o.rev90 != null)
      t.push(
        'estimations ' +
          (o.rev90 >= 1 ? 'relevées' : o.rev90 <= -1 ? 'abaissées' : 'stables') +
          ' sur 90 jours (' +
          pc(o.rev90) +
          ')'
      );
    if (o.peg != null) t.push('PEG ' + (Math.round(o.peg * 10) / 10).toString().replace('.', ','));
    if (o.upside != null)
      t.push(
        'objectif de cours moyen ' +
          pc(o.upside) +
          ' au-dessus du cours' +
          (o.nTarget ? ' (' + o.nTarget + ' analystes)' : '')
      );
    o.text = (n ? 'Consensus de ' + n + ' analyste' + (n > 1 ? 's' : '') + ' : ' : '') + t.join(' ; ') + '.';
    var ex =
      o.tone === 'good'
        ? 'Les analystes attendent une hausse nette des bénéfices' +
          (o.rev90 != null && o.rev90 <= -1
            ? ", même s'ils ont légèrement réduit leurs chiffres ces trois derniers mois"
            : ' et ne revoient pas leurs chiffres à la baisse') +
          ' : le scénario de la société est jugé crédible.'
        : o.tone === 'bad'
          ? o.lossNext
            ? "Les analystes attendent encore des pertes : l'achat du dirigeant parie sur un redressement que le marché ne voit pas encore."
            : o.rev90 != null && o.rev90 <= -10
              ? 'Les analystes ont nettement réduit leurs prévisions ces trois derniers mois : quand les estimations baissent, le cours a tendance à suivre.'
              : "Les analystes attendent un recul des bénéfices : il faut une raison précise de penser qu'ils se trompent."
          : o.tone === 'thin'
            ? 'Une ou deux estimations seulement : le consensus est trop maigre pour peser dans la décision.'
            : 'Prévisions sans élan particulier : ni accélération nette, ni révisions à la baisse.';
    if (o.disp1 != null && o.disp1 >= 50)
      ex +=
        ' Les estimations divergent fortement (écart de ' +
        Math.round(o.disp1) +
        ' % entre la plus haute et la plus basse) : forte incertitude.';
    if (o.upside != null && o.upside >= 40)
      ex += ' Un objectif de cours aussi éloigné est souvent revu à la baisse : à prendre avec recul.';
    o.explain =
      'En clair : ' +
      ex +
      " Rappel : les prévisions des analystes sont en moyenne trop optimistes, surtout à plus d'un an.";
    return o;
  };
  /**
   * Profil d'un acheteur au moment d'un achat (aucune donnée postérieure) :
   * - habituel ou inhabituel (Cohen, Malloy et Pomorski, 2012 : les achats « de routine », au même mois chaque année,
   *   n'annoncent rien ; les achats inhabituels sont ceux qui ont battu le marché) ;
   * - palmarès : ses achats passés (toutes sociétés), résultat 60 séances plus tard, comparé au CAC 40 ;
   * - conviction : montant record par rapport à ses propres achats passés.
   * hist : [{ date, eur, ret, excess }] achats significatifs passés de la même personne ; t : { date, eur } ; archiveFrom : début de l'archive.
   */
  /**
   * Classement de Cohen, Malloy et Pomorski (2012), à la date d (aucune donnée postérieure) :
   * dirigeant « routinier » s'il a passé un ordre (achat ou vente) le même mois calendaire dans chacune des 3 années
   * précédentes ; « opportuniste » s'il a passé au moins un ordre chaque année, sans mois commun ; sinon « non classé »
   * (trop peu d'ordres pour juger). « inconnu » si l'historique ne couvre pas les 3 années.
   * trades : [{ date }] ordres volontaires passés de la personne ; covFrom : début de l'historique de son registre.
   */
  ES.cohenClass = function (trades, d, covFrom) {
    var y = +String(d).slice(0, 4),
      months = [];
    for (var k = 1; k <= 3; k++) {
      var yy = String(y - k);
      if (!covFrom || covFrom > yy + '-02-01') return 'inconnu';
      var m = {};
      (trades || []).forEach(function (h) {
        if (h && h.date && h.date.slice(0, 4) === yy && h.date < d) m[h.date.slice(5, 7)] = 1;
      });
      if (!Object.keys(m).length) return 'non classé';
      months.push(m);
    }
    var common = Object.keys(months[0]).some(function (mo) {
      return months[1][mo] && months[2][mo];
    });
    return common ? 'routinier' : 'opportuniste';
  };
  ES.buyerProfile = function (hist, t, archiveFrom, trades) {
    var d = t.date,
      before = (hist || []).filter(function (h) {
        return h && h.date < d && ES.daysBetween(h.date, d) > 20;
      });
    var month = d.slice(5, 7),
      y = +d.slice(0, 4),
      years = 0,
      seen = 0;
    for (var k = 1; k <= 3; k++) {
      var yy = String(y - k);
      if (archiveFrom && archiveFrom > yy + '-' + month + '-28') break; // ce mois-là n'est pas couvert par l'archive
      seen++;
      if (
        before.some(function (h) {
          return h.date.slice(0, 4) === yy && h.date.slice(5, 7) === month;
        })
      )
        years++;
    }
    // Acheteur en série : achats dans au moins 6 mois différents sur les 12 derniers = habituel, quel que soit le mois
    var y1 = {};
    before.forEach(function (h) {
      if (ES.daysBetween(h.date, d) <= 365) y1[h.date.slice(0, 7)] = 1;
    });
    var monthsActive = Object.keys(y1).length;
    var routine =
      monthsActive >= 6
        ? 'habituel'
        : !seen
          ? 'inconnu'
          : years >= 2 || (years >= 1 && seen === 1)
            ? 'habituel'
            : 'inhabituel';
    var done = before.filter(function (h) {
      return h.excess != null && ES.daysBetween(h.date, d) >= 90;
    });
    var track = done.length
      ? {
          n: done.length,
          up: done.filter(function (h) {
            return h.ret > 0;
          }).length,
          beat: done.filter(function (h) {
            return h.excess > 0;
          }).length,
          avgExcess:
            (done.reduce(function (a, h) {
              return a + h.excess;
            }, 0) /
              done.length) *
            100,
        }
      : null;
    var amounts = before
      .map(function (h) {
        return h.eur;
      })
      .filter(function (v) {
        return v > 0;
      });
    var record = amounts.length >= 2 && t.eur > 0 ? t.eur >= 2 * Math.max.apply(null, amounts) : null;
    var out = {
      routine: routine,
      monthsActive: monthsActive,
      sameMonthYears: years,
      yearsSeen: seen,
      track: track,
      record: record,
      pastBuys: before.length,
      firstBuy: !before.length && !!archiveFrom && ES.daysBetween(archiveFrom, d) >= 365,
    };
    if (trades) out.cohen = ES.cohenClass(trades, d, archiveFrom);
    return out;
  };
  /**
   * Étude sur l'historique long : résultat des achats de dirigeants selon leur profil au moment de l'achat.
   * events : [{ x60, x120 (écart au STOXX 600, en fraction), f: { dg, cohen, routine, trackGood, trackPoor, record, country } }]
   * Renvoie, par groupe et par horizon : nombre, écart moyen et médian (frais déduits), part des achats qui battent l'indice et sa marge.
   */
  ES.HISTORY_GROUPS = [
    [
      'all',
      'Tous les achats de dirigeants',
      function () {
        return true;
      },
    ],
    [
      'dg',
      'Achats du DG ou du DAF',
      function (f) {
        return f.dg;
      },
    ],
    [
      'other',
      'Achats des autres dirigeants',
      function (f) {
        return !f.dg;
      },
    ],
    [
      'cohenOpp',
      'Opportunistes (méthode de Harvard)',
      function (f) {
        return f.cohen === 'opportuniste';
      },
    ],
    [
      'cohenRoutine',
      'Routiniers (méthode de Harvard)',
      function (f) {
        return f.cohen === 'routinier';
      },
    ],
    [
      'cohenNone',
      "Trop peu d'ordres pour classer (méthode de Harvard)",
      function (f) {
        return f.cohen === 'non classé';
      },
    ],
    [
      'looseOpp',
      "Achat inhabituel (règle simplifiée d'Euro Signal)",
      function (f) {
        return f.routine === 'inhabituel';
      },
    ],
    [
      'looseRoutine',
      "Achat habituel (règle simplifiée d'Euro Signal)",
      function (f) {
        return f.routine === 'habituel';
      },
    ],
    [
      'trackGood',
      'Main heureuse : achats passés gagnants au moins 2 fois sur 3',
      function (f) {
        return f.trackGood === true;
      },
    ],
    [
      'trackPoor',
      "Main malheureuse : achats passés gagnants moins d'1 fois sur 2",
      function (f) {
        return f.trackPoor === true;
      },
    ],
    [
      'record',
      'Achat record pour ce dirigeant',
      function (f) {
        return f.record === true;
      },
    ],
    [
      'dgOpp',
      'DG/DAF et achat inhabituel',
      function (f) {
        return f.dg && f.routine === 'inhabituel';
      },
    ],
    [
      'dgTrack',
      'DG/DAF et main heureuse',
      function (f) {
        return f.dg && f.trackGood === true;
      },
    ],
    [
      'fr',
      'France (AMF)',
      function (f) {
        return f.country === 'FR';
      },
    ],
    [
      'se',
      'Suède (Finansinspektionen)',
      function (f) {
        return f.country === 'SE';
      },
    ],
  ];
  ES.historyStudy = function (events, opts) {
    opts = opts || {};
    var cost = (opts.costRoundTripPct || 0) / 100,
      hs = opts.horizons || [60, 120];
    return ES.HISTORY_GROUPS.map(function (g) {
      var ev = (events || []).filter(function (e) {
        return g[2](e.f || {});
      });
      var row = { key: g[0], label: g[1] };
      hs.forEach(function (h) {
        var xs = ev
          .map(function (e) {
            return e['x' + h];
          })
          .filter(function (v) {
            return v != null && isFinite(v);
          })
          .map(function (v) {
            return (v - cost) * 100;
          })
          .sort(function (a, b) {
            return a - b;
          });
        var n = xs.length,
          beat = xs.filter(function (v) {
            return v > 0;
          }).length;
        row['h' + h] = n
          ? {
              n: n,
              mean: +mean(xs).toFixed(2),
              median: +(n % 2 ? xs[(n - 1) / 2] : (xs[n / 2 - 1] + xs[n / 2]) / 2).toFixed(2),
              beatPct: Math.round((beat / n) * 100),
              ci: ES.wilson((beat / n) * 100, n),
            }
          : { n: 0 };
        // même mesure contre l'indice national, en devise nationale (sans l'effet de change ni l'écart entre pays)
        var ls = ev
          .map(function (e) {
            return e['l' + h];
          })
          .filter(function (v) {
            return v != null && isFinite(v);
          })
          .map(function (v) {
            return (v - cost) * 100;
          });
        if (ls.length) {
          var lb = ls.filter(function (v) {
            return v > 0;
          }).length;
          row['h' + h].local = {
            n: ls.length,
            mean: +mean(ls).toFixed(2),
            beatPct: Math.round((lb / ls.length) * 100),
            ci: ES.wilson((lb / ls.length) * 100, ls.length),
          };
        }
      });
      return row;
    });
  };
  /**
   * Supports et résistances (analyse technique simple, sur un an de cours ajustés [date, ouv., haut, bas, clôture]) :
   * points hauts et bas du cours (sommets et creux encadrés de 5 séances de chaque côté), regroupés quand ils sont à moins
   * d'un écart typique d'une séance (ATR) ou de 1,5 %. Un niveau compte d'autant plus qu'il a été touché souvent et récemment.
   * Renvoie { last, atr, supports: [...], resistances: [...] } (deux niveaux au plus de chaque côté, du plus proche au plus lointain),
   * chaque niveau : { price, touches, last (date du dernier contact), distPct (écart au cours, en %), kind: pivot | high52 | low52 }.
   */
  /**
   * Toujours au moins un support et une résistance sur un graphique : à défaut de point bas (ou haut) marqué, le plus bas
   * (ou le plus haut) de l'année de cours sert de niveau (kind low52 / high52). lv : résultat de supportResistance (ou null).
   */
  ES.completeLevels = function (lv, rows) {
    var R = (rows || [])
      .filter(function (r) {
        return r && r[4] > 0;
      })
      .slice(-250);
    if (R.length < 10) return lv || null;
    var last = R[R.length - 1][4],
      cMin = Infinity,
      cMax = -Infinity;
    R.forEach(function (r) {
      cMin = Math.min(cMin, r[4]);
      cMax = Math.max(cMax, r[4]);
    });
    // niveaux hors de la plage des cours (calculés avant un regroupement d'actions, données d'une autre ligne) : ignorés
    var sane = function (x) {
        return x && x.price > 0 && x.price >= cMin * 0.75 && x.price <= cMax * 1.35;
      },
      o = Object.assign({}, lv || {}, {
        last: (lv && lv.last) || last,
        supports: ((lv && lv.supports) || []).filter(sane),
        resistances: ((lv && lv.resistances) || []).filter(sane),
      }),
      hi = -Infinity,
      lo = Infinity,
      dHi = null,
      dLo = null;
    R.forEach(function (r) {
      var h = r[2] > 0 ? r[2] : r[4],
        l = r[3] > 0 ? r[3] : r[4];
      if (h >= hi) {
        hi = h;
        dHi = r[0];
      }
      if (l <= lo) {
        lo = l;
        dLo = r[0];
      }
    });
    var dist = function (p) {
      return +((p / last - 1) * 100).toFixed(1);
    };
    if (!o.supports.length) o.supports.push({ price: lo, touches: 1, last: dLo, distPct: dist(lo), kind: 'low52' });
    if (!o.resistances.length)
      o.resistances.push({ price: hi, touches: 1, last: dHi, distPct: dist(hi), kind: 'high52' });
    return o;
  };
  ES.supportResistance = function (rows, opts) {
    opts = opts || {};
    var R = (rows || [])
        .filter(function (r) {
          return r && r[4] > 0;
        })
        .slice(-(opts.sessions || 250)),
      n = R.length,
      k = opts.span || 5;
    if (n < 60) return null;
    // plus haut ou plus bas du jour aberrant (erreur de cotation : plus bas à 0,001, plus haut ×8) : borné à ×1,5 ou ÷1,5 la
    // clôture, sinon il devient le seul support ou la résistance visée (22/10/2026 : stop à −340 %, objectif ×8)
    var hi = function (r) {
        return r[2] > 0 ? Math.min(r[2], r[4] * 1.5) : r[4];
      },
      lo = function (r) {
        return r[3] > 0 ? Math.max(r[3], r[4] / 1.5) : r[4];
      };
    var last = R[n - 1][4],
      tr = [];
    for (var i = Math.max(1, n - 14); i < n; i++)
      tr.push(Math.max(hi(R[i]) - lo(R[i]), Math.abs(hi(R[i]) - R[i - 1][4]), Math.abs(lo(R[i]) - R[i - 1][4])));
    var atr = mean(tr) || last * 0.02,
      tol = Math.max(atr * 1.2, last * 0.015);
    var piv = [];
    for (var j = k; j < n - k; j++) {
      var h = hi(R[j]),
        l = lo(R[j]),
        isH = true,
        isL = true;
      for (var m = j - k; m <= j + k; m++) {
        if (m === j) continue;
        if (hi(R[m]) > h) isH = false;
        if (lo(R[m]) < l) isL = false;
      }
      if (isH) piv.push({ p: h, d: R[j][0], k: j });
      if (isL) piv.push({ p: l, d: R[j][0], k: j });
    }
    piv.sort(function (a, b) {
      return a.p - b.p;
    });
    var lv = [];
    piv.forEach(function (x) {
      var g = lv[lv.length - 1];
      if (g && x.p - g.sum / g.n <= tol) {
        g.sum += x.p;
        g.n++;
        if (x.d > g.last) {
          g.last = x.d;
          g.k = x.k;
        }
      } else lv.push({ sum: x.p, n: 1, last: x.d, k: x.k });
    });
    var levels = lv
      .map(function (g) {
        return { price: g.sum / g.n, touches: g.n, last: g.last, recent: n - 1 - g.k <= 60, kind: 'pivot' };
      })
      .filter(function (g) {
        return g.touches >= 2 || g.recent;
      });
    var H52 = Math.max.apply(null, R.map(hi)),
      L52 = Math.min.apply(null, R.map(lo)),
      near = function (p) {
        return levels.some(function (g) {
          return Math.abs(g.price - p) <= tol;
        });
      };
    if (H52 > last * 1.005 && !near(H52)) levels.push({ price: H52, touches: 1, last: null, kind: 'high52' });
    if (L52 < last * 0.995 && !near(L52)) levels.push({ price: L52, touches: 1, last: null, kind: 'low52' });
    var cMin = Infinity,
      cMax = -Infinity;
    R.forEach(function (r) {
      cMin = Math.min(cMin, r[4]);
      cMax = Math.max(cMax, r[4]);
    });
    var out = function (side) {
      return levels
        .filter(function (g) {
          return (
            g.price >= cMin * 0.75 &&
            g.price <= cMax * 1.35 &&
            (side < 0 ? g.price < last - tol / 3 : g.price > last + tol / 3)
          );
        })
        .sort(function (a, b) {
          return Math.abs(a.price - last) - Math.abs(b.price - last);
        })
        .slice(0, 2)
        .map(function (g) {
          return {
            price: +g.price.toPrecision(5),
            touches: g.touches,
            last: g.last,
            kind: g.kind,
            distPct: +((g.price / last - 1) * 100).toFixed(1),
          };
        });
    };
    return { last: last, atr: +atr.toPrecision(4), supports: out(-1), resistances: out(1) };
  };
  /**
   * Biseau (ou triangle, canal) sur les `sessions` dernières séances : droite haute appuyée sur les sommets, droite basse sur
   * les creux (sommets et creux encadrés de `span` séances). Pente commune ajustée par moindres carrés sur chaque série de
   * points, puis droite décalée pour toucher le point extrême (aucun sommet au-dessus de la droite haute, aucun creux sous la basse).
   * Prix d'une droite à la séance k (0 = première séance de la fenêtre) : a + b × k.
   * type : falling (biseau descendant, haussier s'il casse par le haut), rising (biseau ascendant, baissier s'il casse par le bas),
   *        triangle (symétrique), channel (canal, droites presque parallèles), none.
   */
  ES.wedge = function (adj, opts) {
    opts = opts || {};
    var N = opts.sessions || 63,
      span = opts.span || 3;
    var R = (adj || [])
        .filter(function (r) {
          return r && r[4] > 0;
        })
        .slice(-N),
      n = R.length;
    if (n < 30) return null;
    var hi = function (r) {
        return r[2] > 0 ? Math.min(r[2], r[4] * 1.5) : r[4];
      },
      lo = function (r) {
        return r[3] > 0 ? Math.max(r[3], r[4] / 1.5) : r[4];
      };
    var H = [],
      Lw = [];
    for (var j = span; j < n - 1; j++) {
      var isH = true,
        isL = true;
      for (var m = Math.max(0, j - span); m <= Math.min(n - 1, j + span); m++) {
        if (m === j) continue;
        if (hi(R[m]) > hi(R[j])) isH = false;
        if (lo(R[m]) < lo(R[j])) isL = false;
      }
      if (isH) H.push([j, hi(R[j])]);
      if (isL) Lw.push([j, lo(R[j])]);
    }
    if (H.length < 2 || Lw.length < 2) return null;
    var fit = function (pts, upper) {
      var mx = mean(
          pts.map(function (p) {
            return p[0];
          })
        ),
        my = mean(
          pts.map(function (p) {
            return p[1];
          })
        );
      var sxy = 0,
        sxx = 0;
      pts.forEach(function (p) {
        sxy += (p[0] - mx) * (p[1] - my);
        sxx += (p[0] - mx) * (p[0] - mx);
      });
      var b = sxx > 0 ? sxy / sxx : 0,
        a = my - b * mx;
      // décalage : la droite haute passe par le sommet le plus haut par rapport à la pente, la basse par le creux le plus bas
      // (la méthode des deux sommets reliés, essayée sur les cours réels, écartait trop les droites sur trois mois)
      var off = pts.reduce(
        function (o, p) {
          var d = p[1] - (a + b * p[0]);
          return upper ? Math.max(o, d) : Math.min(o, d);
        },
        upper ? -Infinity : Infinity
      );
      return {
        a: a + off,
        b: b,
        touches: pts.filter(function (p) {
          return Math.abs(p[1] - (a + off + b * p[0])) <= Math.abs(a + b * p[0]) * 0.015;
        }).length,
      };
    };
    var U = fit(H, true),
      D = fit(Lw, false),
      last = R[n - 1][4];
    if (!(D.a > 0 && D.a + D.b * (n - 1) > 0)) return null; // droite basse sous zéro : pas de figure lisible
    return ES.wedgeShape(
      { a: U.a, b: U.b, touches: U.touches },
      { a: D.a, b: D.b, touches: D.touches },
      n,
      last,
      R[0][0]
    );
  };
  /**
   * Nature de la figure formée par deux droites (prix = a + b × k, k = séance depuis le début de la fenêtre de n séances).
   * Pentes en % du cours par séance (su : droite haute, sl : droite basse), largeur au début (w0) et à la fin (w1) :
   *  - canal : droites presque parallèles (écart de pente faible) et largeur stable ;
   *  - triangle : droites de sens opposés qui se rapprochent (symétrique), ou une droite plate et l'autre qui la rejoint
   *    (ascendant : sommets au même niveau, creux qui montent ; descendant : l'inverse) ;
   *  - biseau descendant : les deux droites baissent et se rapprochent (la haute plus vite) ; ascendant : l'inverse ;
   *  - sinon (droites qui s'écartent, ou sans forme nette) : pas de figure.
   * Fonction séparée pour reclasser des droites déjà calculées (fichiers de la veille) avec les mêmes règles.
   */
  ES.wedgeShape = function (U, D, n, last, from) {
    var at = function (l, k) {
      return l.a + l.b * k;
    };
    var w0 = at(U, 0) - at(D, 0),
      w1 = at(U, n - 1) - at(D, n - 1);
    var su = (U.b / last) * 100,
      sl = (D.b / last) * 100,
      F = 0.01; // pente « plate » : moins de 0,01 % par séance
    var conv = w0 > 0 && w1 > 0 && w1 < w0 * 0.85 && U.b < D.b,
      flat = function (x) {
        return Math.abs(x) < F;
      };
    var par =
      Math.abs(su - sl) <= Math.max(0.015, 0.3 * Math.max(Math.abs(su), Math.abs(sl))) &&
      w0 > 0 &&
      Math.abs(w1 - w0) <= w0 * 0.25;
    var type = 'none',
      sub = null;
    if (!(w1 > 0)) type = 'none';
    else if (par) type = 'channel';
    // une droite « plate » à côté de l'autre (moins du quart de sa pente) : triangle ascendant ou descendant
    else if (conv && sl >= F && (flat(su) || Math.abs(su) < 0.25 * sl)) {
      type = 'triangle';
      sub = 'asc';
    } else if (conv && su <= -F && (flat(sl) || Math.abs(sl) < 0.25 * -su)) {
      type = 'triangle';
      sub = 'desc';
    } else if (conv && su <= -F && sl >= F) {
      type = 'triangle';
      sub = 'sym';
    } else if (conv && su < 0 && sl < 0) type = 'falling';
    else if (conv && su > 0 && sl > 0) type = 'rising';
    // droites de sens opposés qui s'écartent (sommets plus hauts, creux plus bas) : élargissement ; même sens qui s'écartent
    // un peu : le cours suit un canal qui s'évase, lu comme un canal (essai sur les cours réels du 16/10/2026)
    else if (w1 > w0 * 1.15 && ((su >= F && sl <= -F) || (flat(su) && sl <= -F) || (su >= F && flat(sl))))
      type = 'broadening';
    else if (!conv && ((su <= -F && sl <= -F) || (su >= F && sl >= F))) type = 'channel';
    var mid = (su + sl) / 2,
      cdir = mid > 0.02 ? 'up' : mid < -0.02 ? 'down' : 'flat';
    var label = {
      falling: 'Biseau descendant',
      rising: 'Biseau ascendant',
      triangle: { sym: 'Triangle symétrique', asc: 'Triangle ascendant', desc: 'Triangle descendant' }[sub],
      channel: { up: 'Canal haussier', down: 'Canal baissier', flat: 'Canal horizontal' }[cdir],
      broadening: 'Élargissement',
      none: 'Droites de tendance',
    }[type];
    var reading = {
      falling:
        "souvent suivi d'une cassure par le haut : signal d'achat si le cours clôture au-dessus de la droite haute",
      rising: "souvent suivi d'une cassure par le bas : prudence, sortie si le cours clôture sous la droite basse",
      triangle:
        sub === 'asc'
          ? 'acheteurs de plus en plus pressants sous une résistance : achat si clôture au-dessus de la droite haute'
          : sub === 'desc'
            ? 'vendeurs de plus en plus pressants sur un support : prudence, sortie si clôture sous la droite basse'
            : 'indécision : attendre la sortie, achat si clôture au-dessus de la droite haute',
      channel: 'le cours oscille entre les deux droites : acheter près de la droite basse, alléger près de la haute',
      broadening:
        "les écarts s'amplifient (sommets plus hauts, creux plus bas) : marché nerveux, pas de signal fiable avant une sortie franche",
      none: 'pas de figure nette',
    }[type];
    // figure peu marquée : une des droites ne touche le cours qu'une fois (pas de deuxième sommet ou creux pour la confirmer)
    // (signalé dans l'explication de l'indicateur et non compté comme signal favorable, pas dans le nom : deux figures sur trois)
    var weak = type !== 'none' && Math.min(U.touches || 0, D.touches || 0) < 2;
    var apex = U.b < D.b ? w1 / (D.b - U.b) : null; // séances avant la jonction des droites
    return {
      type: type,
      sub: sub,
      weak: weak,
      key: type === 'channel' ? 'channel-' + cdir : type,
      dir: cdir,
      label: label,
      reading: reading,
      n: n,
      from: from,
      upper: { a: U.a, b: U.b, touches: U.touches },
      lower: { a: D.a, b: D.b, touches: D.touches },
      upperNow: +at(U, n - 1).toPrecision(5),
      lowerNow: +at(D, n - 1).toPrecision(5),
      apexIn: conv && apex != null && apex > 0 ? Math.round(apex) : null,
      slopeUpPct: +su.toFixed(3),
      slopeLowPct: +sl.toFixed(3),
    };
  };
  /** Reclasse un biseau déjà calculé (fichier de la veille) avec les règles actuelles ; dernier cours de la fenêtre déduit des pentes. */
  ES.reclassWedge = function (w, last) {
    if (!w || !w.upper || !w.lower || !(w.n > 1) || !(last > 0)) return w;
    try {
      var r = ES.wedgeShape(w.upper, w.lower, w.n, last, w.from);
      return r;
    } catch (e) {
      return w;
    }
  };
  /**
   * Oscillateurs classiques sur les clôtures (aucune donnée postérieure à la dernière ligne) :
   * RSI 14 jours lissé de Wilder ; MACD = moyenne exponentielle 12 − 26 jours, ligne de signal = moyenne exponentielle 9 jours du MACD.
   * cross : 'up' ou 'down' si le MACD a croisé sa ligne de signal dans les 5 dernières séances (crossAgo : séances écoulées).
   */
  ES.oscillators = function (adj, opts) {
    var c = (adj || [])
        .filter(function (r) {
          return r && r[4] > 0;
        })
        .map(function (r) {
          return r[4];
        }),
      n = c.length;
    if (n < 40) return null;
    var g = 0,
      l = 0,
      k;
    for (k = 1; k <= 14; k++) {
      var d0 = c[k] - c[k - 1];
      if (d0 > 0) g += d0;
      else l -= d0;
    }
    g /= 14;
    l /= 14;
    var rsiS = [];
    for (k = 15; k < n; k++) {
      var d1 = c[k] - c[k - 1];
      g = (g * 13 + Math.max(d1, 0)) / 14;
      l = (l * 13 + Math.max(-d1, 0)) / 14;
      rsiS.push(l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l));
    }
    var rsiW = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l); // cours figé : neutre
    var ema = function (arr, p) {
      var a = 2 / (p + 1),
        out = [arr[0]];
      for (var i = 1; i < arr.length; i++) out.push(a * arr[i] + (1 - a) * out[i - 1]);
      return out;
    };
    var e12 = ema(c, 12),
      e26 = ema(c, 26),
      m = c.map(function (_, i) {
        return e12[i] - e26[i];
      }),
      sg = ema(m, 9);
    var cross = null,
      ago = null;
    for (k = n - 1; k >= Math.max(1, n - 5); k--) {
      var a1 = m[k] - sg[k],
        a0 = m[k - 1] - sg[k - 1];
      if (a1 > 0 && a0 <= 0) {
        cross = 'up';
        ago = n - 1 - k;
        break;
      }
      if (a1 < 0 && a0 >= 0) {
        cross = 'down';
        ago = n - 1 - k;
        break;
      }
    }
    var last = c[n - 1];
    return {
      rsi: +rsiW.toFixed(1),
      macd: +((m[n - 1] / last) * 100).toFixed(3),
      signal: +((sg[n - 1] / last) * 100).toFixed(3),
      above: m[n - 1] > sg[n - 1],
      cross: cross,
      crossAgo: ago,
      zone: rsiW < 30 ? 'survente' : rsiW > 70 ? 'surachat' : 'neutre',
      // séries récentes pour les jauges du tableau de bord (jamais stockées dans les fichiers : recalculées à l'affichage)
      series:
        opts && opts.series
          ? {
              rsi: rsiS.slice(-opts.series).map(function (v) {
                return +v.toFixed(1);
              }),
              hist: m.slice(-opts.series).map(function (v, i, arr) {
                var j = n - arr.length + i;
                return +(((v - sg[j]) / c[j]) * 100).toFixed(3);
              }),
            }
          : undefined,
    };
  };
  /** Oscillateurs à une date (cours connus ce jour-là seulement). */
  ES.oscillatorsAt = function (adj, d) {
    var lo = 0,
      hi = (adj || []).length - 1,
      k = -1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1;
      if (adj[m][0] <= d) {
        k = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    return k < 59 ? null : ES.oscillators(adj.slice(Math.max(0, k - 299), k + 1));
  };
  /** Figures de tendance (biseau, triangle, canal) : clé de filtre → [symbole, libellé, ton (good : haussier, bad : baissier)]. */
  ES.FIGURES = {
    'channel-up': ['↗', 'Canal haussier', 'good'],
    falling: ['▽', 'Biseau descendant', 'good'],
    triangle: ['◇', 'Triangle', 'neutral'],
    'channel-flat': ['→', 'Canal horizontal', 'neutral'],
    rising: ['△', 'Biseau ascendant', 'bad'],
    'channel-down': ['↘', 'Canal baissier', 'bad'],
    broadening: ['◁▷', 'Élargissement', 'bad'],
    none: ['·', 'Pas de figure nette', 'neutral'],
  };
  /** Clé de figure d'un biseau calculé par ES.wedge (ancien format sans « key » accepté). */
  ES.figureKey = function (w) {
    if (!w || !w.type) return null;
    if (w.key) return w.key;
    var m = w.slopeLowPct != null ? (w.slopeUpPct + w.slopeLowPct) / 2 : w.slopeUpPct; // ancien format : pente haute seule
    return w.type === 'channel' ? 'channel-' + (m > 0.02 ? 'up' : m < -0.02 ? 'down' : 'flat') : w.type;
  };
  /**
   * Convergence : 5 signaux indépendants croisés pour une société. Chaque élément vaut true, false ou null (inconnu).
   *  dg        achat du DG ou du DAF dans les `recentDays` derniers jours ;
   *  sector    secteur en tendance ou émergent (classement des secteurs, univers complet) ;
   *  revisions prévisions de bénéfice des analystes relevées d'au moins 1 % sur 30 jours ;
   *  plan      plan d'entrée « zone d'entrée » ;
   *  figure    figure de tendance haussière (canal haussier, biseau descendant).
   */
  /**
   * Phase du cycle économique lue dans la rotation des secteurs européens (modèle de rotation sectorielle de Fidelity et de
   * Stovall) : chaque phase a ses secteurs qui mènent et ceux qui traînent. Force relative de chaque secteur face au STOXX 600
   * (moyenne de 3 et 6 mois, pondérée par le nombre de sociétés) ; note de la phase = force des meneurs − force des traînards.
   * Lecture de ce que le marché anticipe, pas une prévision. groups : sectors.json (groups[].sector, n, rs3, rs6).
   */
  ES.CYCLE = [
    {
      key: 'early',
      label: 'Reprise',
      short: 'début de cycle',
      lead: ['Financial Services', 'Consumer Cyclical', 'Real Estate', 'Industrials', 'Technology', 'Basic Materials'],
      lag: ['Utilities', 'Healthcare', 'Consumer Defensive', 'Energy', 'Communication Services'],
    },
    {
      key: 'mid',
      label: 'Expansion',
      short: 'milieu de cycle',
      lead: ['Technology', 'Communication Services', 'Industrials'],
      lag: ['Utilities', 'Basic Materials'],
    },
    {
      key: 'late',
      label: 'Fin de cycle',
      short: 'surchauffe',
      lead: ['Energy', 'Basic Materials', 'Healthcare', 'Consumer Defensive', 'Utilities'],
      lag: ['Technology', 'Consumer Cyclical', 'Financial Services', 'Real Estate'],
    },
    {
      key: 'rec',
      label: 'Ralentissement',
      short: 'récession possible',
      lead: ['Consumer Defensive', 'Healthcare', 'Utilities'],
      lag: ['Industrials', 'Technology', 'Basic Materials', 'Real Estate', 'Consumer Cyclical'],
    },
  ];
  ES.CYCLICAL = {
    'Consumer Cyclical': 1,
    Industrials: 1,
    'Basic Materials': 1,
    Energy: 1,
    'Financial Services': 1,
    Technology: 1,
    'Real Estate': 1,
  };
  ES.cyclePhase = function (groups) {
    var agg = {};
    (groups || []).forEach(function (g) {
      if (!g || !g.sector || !(g.n > 0)) return;
      var a = +g.rs3,
        b = +g.rs6;
      if (!isFinite(a) && !isFinite(b)) return;
      var s = agg[g.sector] || (agg[g.sector] = { n: 0, m: 0, r3: 0, r6: 0 });
      a = isFinite(a) ? a : b;
      b = isFinite(b) ? b : a;
      s.n += g.n;
      s.m += (g.n * (a + b)) / 2;
      s.r3 += g.n * a;
      s.r6 += g.n * b;
    });
    var secs = Object.keys(agg);
    if (secs.length < 8) return null;
    secs.forEach(function (k) {
      var s = agg[k];
      s.m /= s.n;
      s.r3 /= s.n;
      s.r6 /= s.n;
    });
    var score = function (ph, f) {
      var m = function (l) {
        var v = l
          .filter(function (k) {
            return agg[k];
          })
          .map(function (k) {
            return agg[k][f];
          });
        return v.length
          ? v.reduce(function (s, x) {
              return s + x;
            }, 0) / v.length
          : null;
      };
      var a = m(ph.lead),
        b = m(ph.lag);
      return a == null || b == null ? null : a - b;
    };
    var rank = function (f) {
      return ES.CYCLE.map(function (ph) {
        return { key: ph.key, label: ph.label, score: score(ph, f) };
      })
        .filter(function (x) {
          return x.score != null;
        })
        .sort(function (x, y) {
          return y.score - x.score;
        });
    };
    var all = rank('m');
    if (all.length < 2) return null;
    var top = all[0],
      gap = top.score - all[1].score,
      ph = ES.CYCLE.filter(function (p) {
        return p.key === top.key;
      })[0];
    var recent = rank('r3')[0],
      older = rank('r6')[0];
    var out = {
      key: top.key,
      label: ph.label,
      short: ph.short,
      conf: gap >= 0.04 ? 'nette' : gap >= 0.02 ? 'probable' : 'incertaine',
      second: gap < 0.02 ? all[1].label : null,
      scores: all.map(function (x) {
        return { key: x.key, label: x.label, score: +x.score.toFixed(4) };
      }),
      lead: ph.lead.filter(function (k) {
        return agg[k];
      }),
      lag: ph.lag.filter(function (k) {
        return agg[k];
      }),
      sectors: secs
        .map(function (k) {
          return { sector: k, rs: +agg[k].m.toFixed(4), n: agg[k].n, cyclical: !!ES.CYCLICAL[k] };
        })
        .sort(function (x, y) {
          return y.rs - x.rs;
        }),
    };
    if (out.second) {
      var p2 = ES.CYCLE.filter(function (p) {
        return p.key === all[1].key;
      })[0];
      out.lead2 = p2.lead.filter(function (k) {
        return agg[k];
      });
      out.lag2 = p2.lag.filter(function (k) {
        return agg[k];
      });
    }
    out.rs = {};
    secs.forEach(function (k) {
      out.rs[k] = +agg[k].m.toFixed(4);
    });
    // la lecture sur 3 mois diffère de celle sur 6 mois : la rotation est en cours
    if (recent && older && recent.key !== older.key) out.shift = { from: older.label, to: recent.label };
    return out;
  };
  /** Place d'un secteur (nom Yahoo) dans la phase du cycle : { cyclical, fit: 'up' (porté) | 'down' (à contre-cycle) | 'flat' }. */
  ES.cycleFit = function (cy, sector) {
    if (!cy || !sector || !cy.rs || cy.rs[sector] == null) return null;
    var inL = function (l) {
        return (l || []).indexOf(sector) > -1;
      },
      rs = cy.rs[sector],
      fit;
    if (!cy.second) fit = inL(cy.lead) ? 'up' : inL(cy.lag) ? 'down' : 'flat';
    // phase incertaine entre deux : porté si les deux phases le portent, ou si l'une le porte et que le marché le confirme déjà
    else
      fit =
        (inL(cy.lead) && inL(cy.lead2)) || ((inL(cy.lead) || inL(cy.lead2)) && rs > 0 && !inL(cy.lag) && !inL(cy.lag2))
          ? 'up'
          : (inL(cy.lag) && inL(cy.lag2)) ||
              ((inL(cy.lag) || inL(cy.lag2)) && rs < 0 && !inL(cy.lead) && !inL(cy.lead2))
            ? 'down'
            : 'flat';
    return {
      cyclical: !!ES.CYCLICAL[sector],
      fit: fit,
      rs: rs,
      phase: cy.second ? cy.label + ' ou ' + cy.second : cy.label,
    };
  };
  /**
   * Lien vers la déclaration elle-même. Suède : l'export FI ne donne qu'un lien vers le formulaire de recherche ; on le
   * remplit (société, dirigeant, date de transaction) pour tomber sur la déclaration. Autres registres : lien d'origine.
   */
  ES.sourceLink = function (t) {
    if (!t) return null;
    var u = t.sourceUrl || null;
    if (t.registry === 'FI' && (!u || /SearchFunctionType=Insyn$/.test(u)) && t.issuer && t.txDate) {
      var q = function (v) {
        return encodeURIComponent(String(v || '').trim());
      };
      return (
        'https://marknadssok.fi.se/publiceringsklient/en-GB/Search/Search?SearchFunctionType=Insyn&Utgivare=' +
        q(t.issuer) +
        '&PersonILedandeSt%C3%A4llningNamn=' +
        q(t.linkedTo || t.person) +
        '&Transaktionsdatum.From=' +
        q(t.txDate) +
        '&Transaktionsdatum.To=' +
        q(t.txDate)
      );
    }
    return u;
  };
  ES.convergence = function (o) {
    o = o || {};
    var st = o.sectorTrend,
      rv = o.revision30d,
      p = o.plan,
      fk = p ? ES.figureKey(p.wedge) : null;
    var items = [
      { key: 'dg', label: 'Achat du DG ou du DAF récent', ok: o.dgRecent == null ? null : !!o.dgRecent },
      {
        key: 'sector',
        label: st
          ? 'Secteur ' +
            (st.trending ? 'en tendance' : st.emerging ? 'émergent' : 'hors tendance') +
            ' (' +
            st.rank +
            'e sur ' +
            st.of +
            ')'
          : 'Secteur : classement indisponible',
        ok: st ? !!(st.trending || st.emerging) : null,
      },
      {
        key: 'revisions',
        label:
          rv == null || !isFinite(rv)
            ? 'Révisions des analystes : n.d.'
            : 'Analystes : prévisions ' +
              (rv >= 0 ? 'relevées' : 'abaissées') +
              ' de ' +
              Math.abs(+rv).toFixed(1).replace('.', ',') +
              ' % en 30 jours',
        ok: rv == null || !isFinite(rv) ? null : rv >= 1,
      },
      {
        key: 'plan',
        label: p ? "Plan d'entrée : " + (p.label || p.verdict) : "Plan d'entrée : n.d.",
        ok: p ? p.verdict === 'buyNow' : null,
      },
      {
        key: 'figure',
        label:
          fk && ES.FIGURES[fk]
            ? 'Figure : ' + ES.FIGURES[fk][1].toLowerCase() + (p.wedge && p.wedge.weak ? ' (peu marquée)' : '')
            : 'Figure : n.d.',
        ok: fk && ES.FIGURES[fk] ? ES.FIGURES[fk][2] === 'good' && !(p.wedge && p.wedge.weak) : null,
      },
    ];
    var n = items.filter(function (x) {
        return x.ok === true;
      }).length,
      known = items.filter(function (x) {
        return x.ok !== null;
      }).length;
    return { n: n, known: known, of: items.length, items: items };
  };
  /**
   * Étude historique du plan d'entrée (reconstitution, aucune donnée postérieure à chaque date) :
   * series : { isin: lignes ajustées [[d,o,h,l,c,v]] }, bench : lignes ajustées de l'indice ; toutes les `step` séances,
   * plan recalculé avec les cours connus ce jour-là, puis écart à l'indice à `horizons` séances.
   * Regroupe par verdict du plan et par figure : n, écart moyen, part qui bat l'indice, t (moyennes par date, corrigé du recouvrement).
   */
  /** Repères de timing d'un plan d'entrée (filtres du tableau de bord, mesurés par ES.planStudy). */
  ES.timingKeys = function (p) {
    if (!p) return [];
    var w = p.wedge,
      out = [];
    if (p.primary && p.primary.rr >= 2 && (p.primary.prob == null || p.primary.prob >= 20)) out.push('rr2'); // un scénario dont le niveau d'entrée a peu de chances d'être atteint ne compte pas
    if (p.osc && p.osc.rsi < 30) out.push('rsiLow');
    if (p.position === 'retest' || p.position === 'highs' || (w && w.type && w.type !== 'none' && p.last > w.upperNow))
      out.push('breakout');
    if (p.position === 'support' || p.position === 'retest') out.push('nearSup');
    return out;
  };
  ES.planStudy = function (series, bench, opts) {
    opts = opts || {};
    var step = opts.step || 5,
      H = opts.horizons || [20, 60],
      minHist = opts.minHist || 140,
      cost = (opts.costPct || 0) / 100;
    var bIdx = {};
    (bench || []).forEach(function (r, k) {
      bIdx[r[0]] = k;
    });
    var obs = [];
    Object.keys(series || {}).forEach(function (isin) {
      var a = series[isin];
      if (!a || a.length < minHist + H[0]) return;
      for (var k = minHist; k < a.length - H[0]; k += step) {
        var d = a[k][0],
          bk = bIdx[d];
        if (bk == null) continue;
        var pl;
        try {
          pl = ES.entryPlan(a.slice(Math.max(0, k - 259), k + 1));
        } catch (e) {
          pl = null;
        }
        if (!pl) continue;
        var o = { d: d, v: pl.verdict, f: ES.figureKey(pl.wedge) || 'none', t: ES.timingKeys(pl) };
        H.forEach(function (h) {
          // rendement borné à −60 % / +150 % : une erreur de cours (regroupement non ajusté…) ne fait pas le résultat
          if (k + h < a.length && bk + h < bench.length && bench[bk + h][0] === a[k + h][0])
            o['x' + h] =
              Math.max(-0.6, Math.min(1.5, a[k + h][4] / a[k][4] - 1)) - cost - (bench[bk + h][4] / bench[bk][4] - 1);
        });
        obs.push(o);
      }
    });
    var group = function (keyFn) {
      var out = {};
      H.forEach(function (h) {
        var byDate = {},
          all = {};
        obs.forEach(function (o) {
          var x = o['x' + h];
          if (x == null || !isFinite(x)) return;
          (all[o.d] = all[o.d] || []).push(x);
          var gs = keyFn(o);
          (Array.isArray(gs) ? gs : [gs]).forEach(function (g) {
            ((byDate[g] = byDate[g] || {})[o.d] = byDate[g][o.d] || []).push(x);
          });
        });
        Object.keys(byDate).forEach(function (g) {
          var diffs = [],
            xs = [],
            beat = 0;
          Object.keys(byDate[g]).forEach(function (d) {
            var v = byDate[g][d];
            v.forEach(function (x) {
              xs.push(x);
              if (x > 0) beat++;
            });
            diffs.push(mean(v) - mean(all[d]));
          });
          var md = mean(diffs),
            sd =
              diffs.length > 1
                ? Math.sqrt(
                    diffs.reduce(function (s, x) {
                      return s + (x - md) * (x - md);
                    }, 0) /
                      (diffs.length - 1)
                  )
                : null;
          var t = sd ? md / (sd / Math.sqrt(diffs.length)) / Math.sqrt(Math.max(1, h / step)) : null; // recouvrement des fenêtres : t réduit
          var srt = xs.slice().sort(function (p1, p2) {
              return p1 - p2;
            }),
            med = srt.length % 2 ? srt[(srt.length - 1) / 2] : (srt[srt.length / 2 - 1] + srt[srt.length / 2]) / 2;
          (out[g] = out[g] || {})['h' + h] = {
            n: xs.length,
            dates: diffs.length,
            mean: +(mean(xs) * 100).toFixed(2),
            median: +(med * 100).toFixed(2),
            vsAll: +(md * 100).toFixed(2),
            beatPct: Math.round((beat / xs.length) * 100),
            t: t == null ? null : +t.toFixed(2),
          };
        });
      });
      return out;
    };
    var ds = obs
      .map(function (o) {
        return o.d;
      })
      .sort();
    return {
      from: ds[0] || null,
      to: ds[ds.length - 1] || null,
      obs: obs.length,
      step: step,
      horizons: H,
      byVerdict: group(function (o) {
        return o.v;
      }),
      byFigure: group(function (o) {
        return o.f;
      }),
      byTiming: group(function (o) {
        return o.t;
      }),
    };
  };
  /** Loi normale centrée réduite : fonction de répartition (approximation d'Abramowitz et Stegun, erreur < 1e-7). */
  ES.normCdf = function (z) {
    var t = 1 / (1 + 0.2316419 * Math.abs(z)),
      d = 0.3989422804014327 * Math.exp((-z * z) / 2);
    var p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z >= 0 ? 1 - p : p;
  };
  /**
   * Cassure récente : une résistance d'il y a `lag` séances (calculée avec les seuls cours connus alors) est passée
   * sous le cours depuis. Renvoie { level, sessions } (niveau cassé, séances écoulées depuis la première clôture au-dessus) ou null.
   */
  ES.recentBreakout = function (adj, lag) {
    lag = lag || 20;
    var n = (adj || []).length;
    if (n < 120 + lag) return null;
    var before = ES.supportResistance(adj.slice(0, n - lag));
    if (!before || !before.resistances.length) return null;
    var last = adj[n - 1][4],
      atr = before.atr || last * 0.02,
      hit = null;
    before.resistances.forEach(function (r) {
      if (!hit && r.kind !== 'high52' && last > r.price + 0.25 * atr) hit = r;
    });
    if (!hit) {
      var h52 = before.resistances.filter(function (r) {
        return r.kind === 'high52';
      })[0];
      if (h52 && last > h52.price + 0.25 * atr) hit = h52;
    }
    if (!hit) return null;
    for (var k = n - lag; k < n; k++)
      if (adj[k][4] > hit.price) return { level: hit.price, kind: hit.kind, sessions: n - 1 - k };
    return null;
  };
  /**
   * Situation technique à une date, avec les seuls cours connus ce jour-là (critères « en observation ») :
   * nearSupport : cours à moins de 3 % au-dessus du support le plus proche ; breakout : résistance passée depuis moins de 20 séances.
   */
  ES.setupAt = function (adj, d) {
    var lo = 0,
      hi = (adj || []).length - 1,
      k = -1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1;
      if (adj[m][0] <= d) {
        k = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    if (k < 119) return null;
    var sub = adj.slice(Math.max(0, k - 279), k + 1),
      lv = ES.supportResistance(sub);
    if (!lv) return null;
    var s1 = lv.supports[0];
    return {
      nearSupport: !!(s1 && s1.kind !== 'low52' && (lv.last - s1.price) / lv.last <= 0.03),
      breakout: !!ES.recentBreakout(sub, 20),
    };
  };
  /**
   * Plan d'entrée (analyse technique classique, sans prévision de direction) à partir d'un an de cours ajustés :
   *  - situation : près d'un support, près d'une résistance, cassure récente, milieu de fourchette, plus haut ou chute sans support ;
   *  - deux scénarios chiffrés : rebond sur support (achat près du support après une clôture de rebond) et cassure de résistance
   *    (achat sur clôture au-dessus) ; chacun avec entrée, stop, objectif et rapport gain / risque ;
   *  - scénario privilégié selon la tendance de fond (MM50 / MM200) : rebonds en tendance haussière, cassures en tendance baissière ;
   *  - probabilités de toucher chaque niveau sous `horizon` séances et cône de volatilité (68 % et 90 %), cours sans dérive :
   *    la direction n'est pas prévue, seule l'amplitude probable des variations l'est ;
   *  - taille de ligne pour ne risquer que `riskPct` % du portefeuille jusqu'au stop (plafond `maxWeightPct`).
   */
  ES.entryPlan = function (adj, opts) {
    opts = opts || {};
    var H = opts.horizon || 60,
      riskPct = opts.riskPct || 1,
      maxW = opts.maxWeightPct || 25;
    var R = (adj || []).filter(function (r) {
        return r && r[4] > 0;
      }),
      n = R.length;
    if (n < 120) return null;
    var lv = opts.levels || ES.supportResistance(R);
    if (!lv) return null;
    var c = R.map(function (r) {
        return r[4];
      }),
      last = c[n - 1];
    // saut de cours non ajusté (scission, regroupement, distribution : ×2,5 ou ÷2,5 en une séance) : les niveaux d'avant
    // le saut n'ont plus de sens (objectif à +265 % sur un ancien plus haut) ; on ne garde que ceux de la plage d'après
    var jumpAt = -1;
    for (var j = n - 1; j > 0; j--) {
      var q = c[j] / c[j - 1];
      if (q > 2.5 || q < 0.4) {
        jumpAt = j;
        break;
      }
    }
    if (jumpAt > 0) {
      var post = c.slice(jumpAt),
        lo = Math.min.apply(null, post) * 0.9,
        hi = Math.max.apply(null, post) * 1.1;
      var inR = function (l) {
        return l && l.price >= lo && l.price <= hi;
      };
      lv = Object.assign({}, lv, {
        supports: (lv.supports || []).filter(inR),
        resistances: (lv.resistances || []).filter(inR),
      });
    }
    var lr = [];
    for (var i = Math.max(1, n - 60); i < n; i++) if (i !== jumpAt) lr.push(Math.log(c[i] / c[i - 1]));
    var mu = mean(lr),
      sd = Math.sqrt(
        lr.reduce(function (s, x) {
          return s + (x - mu) * (x - mu);
        }, 0) / Math.max(1, lr.length - 1)
      );
    sd = Math.min(Math.max(sd, 0.004), 0.12);
    // ATR plancher : un titre peu échangé (séances sans transaction, plus haut = plus bas) aurait sinon un stop collé
    // au cours d'achat et un gain / risque irréaliste (×30) ; on prend au moins 0,8 écart-type journalier et 0,5 % du cours
    var atr = Math.max(lv.atr || last * 0.02, last * sd * 0.8, last * 0.005);
    var cT = jumpAt > 0 ? c.slice(jumpAt) : c,
      nT = cT.length; // moyennes mobiles sans les cours d'avant un saut non ajusté
    var ma50 = sma(cT, 50),
      ma200 = sma(cT, 200),
      ma50ago = nT >= 70 ? mean(cT.slice(nT - 70, nT - 20)) : null;
    var trend =
      ma200 != null
        ? last > ma200 && ma50 > ma200
          ? 'up'
          : last < ma200 && ma50 < ma200
            ? 'down'
            : 'mixed'
        : ma50 != null && ma50ago != null
          ? ma50 > ma50ago * 1.02 && last > ma50
            ? 'up'
            : ma50 < ma50ago * 0.98 && last < ma50
              ? 'down'
              : 'mixed'
          : 'mixed';
    var s1 = lv.supports[0] || null,
      s2 = lv.supports[1] || null,
      r1 = lv.resistances[0] || null,
      r2 = lv.resistances[1] || null;
    var near = Math.max(1.5 * atr, last * 0.03),
      sqT = Math.sqrt(H);
    var pTouch = function (p) {
      if (!(p > 0)) return null;
      var z = Math.abs(Math.log(p / last)) / (sd * sqT);
      return Math.min(1, 2 * (1 - ES.normCdf(z)));
    };
    var rnd = function (v) {
      return v == null ? null : +v.toPrecision(5);
    };
    var fr = function (v) {
      return String(+(+v).toPrecision(v >= 1000 ? 5 : 4)).replace('.', ',');
    }; // nombre affiché à la française
    var mk = function (o) {
      if (!(o.stop > 0)) o.stop = o.entry * 0.7; // stop négatif (niveaux aberrants) : protection à −30 %, la règle testée
      var risk = o.entry - o.stop;
      // objectif sous l'entrée (niveau suivant trop proche pour un ATR large : 18 plans le 22/10/2026) : 2 fois le risque pris
      if (risk > 0 && !(o.target > o.entry)) o.target = o.entry + 2 * risk;
      var gain = o.target != null ? o.target - o.entry : null;
      o.rr = risk > 0 && gain != null ? +(gain / risk).toFixed(1) : null;
      o.stopPct = risk > 0 ? +((-risk / o.entry) * 100).toFixed(1) : null;
      o.targetPct = gain != null ? +((gain / o.entry) * 100).toFixed(1) : null;
      o.sizePct = risk > 0 ? Math.min(maxW, Math.round(riskPct / (risk / o.entry))) : null;
      ['entry', 'stop', 'target', 'zoneLo', 'zoneHi', 'trigger'].forEach(function (k) {
        if (o[k] != null) o[k] = rnd(o[k]);
      });
      return o;
    };
    // seuils techniques : 1 ATR de marge (une séance ordinaire ne déclenche ni l'achat ni le stop)
    var bo = ES.recentBreakout(R, 20),
      lowLow = Math.min.apply(
        null,
        R.slice(-5).map(function (r) {
          return r[3] > 0 ? r[3] : r[4];
        })
      );
    var sup = null,
      brk = null;
    if (bo && last - bo.level <= 2.5 * atr) {
      // ancienne résistance devenue support : achat sur retour vers le niveau cassé
      sup = mk({
        key: 'retest',
        title: 'Retour sur la résistance cassée',
        zoneLo: bo.level,
        zoneHi: bo.level + atr,
        entry: Math.min(last, bo.level + 0.5 * atr),
        stop: bo.level - 1.5 * atr,
        target: r1 ? r1.price : bo.level + 2 * (last - bo.level + 1.5 * atr),
        level: bo.level,
        touched: lowLow <= bo.level + atr,
        bounced: lowLow <= bo.level + atr && last >= lowLow + atr,
      });
    } else if (s1) {
      var supStop = s1.price - 1.2 * atr,
        supT = r1 ? r1.price : s1.price + 3 * (s1.price + 0.5 * atr - supStop);
      sup = mk({
        key: 'support',
        title: 'Rebond sur le support',
        zoneLo: s1.price,
        zoneHi: s1.price + atr,
        entry: s1.price + 0.5 * atr,
        stop: s2 && s2.price > supStop - 2 * atr && s2.price < supStop ? s2.price - 0.5 * atr : supStop,
        target: supT,
        level: s1.price,
        touched: lowLow <= s1.price + 0.5 * atr,
        bounced: lowLow <= s1.price + 0.5 * atr && last >= lowLow + atr,
      });
    }
    if (r1) {
      var trig = r1.price + 0.5 * atr,
        bStop = Math.max(r1.price - 1.5 * atr, s1 ? s1.price - 0.5 * atr : 0);
      brk = mk({
        key: 'breakout',
        title: 'Cassure de la résistance',
        trigger: trig,
        entry: trig,
        stop: bStop,
        target: r2 ? r2.price : r1.price + (r1.price - (s1 ? s1.price : last - 2 * atr)),
        level: r1.price,
      });
    }
    var pS = sup ? pTouch(sup.level) : null,
      pR = brk ? pTouch(brk.trigger) : null;
    if (sup) sup.prob = pS == null ? null : Math.round(pS * 100);
    if (brk) brk.prob = pR == null ? null : Math.round(pR * 100);
    // situation et scénario privilégié
    var dS = sup ? (last - sup.level) / last : null,
      dR = r1 ? (r1.price - last) / last : null;
    var atHigh = !r1 || (r1.kind === 'high52' && r1.price - last <= atr); // plus haut de l'année à moins d'une séance ordinaire
    var pos =
      !s1 && !bo
        ? 'falling'
        : bo && sup && sup.key === 'retest'
          ? 'retest'
          : atHigh
            ? 'highs'
            : dS != null && last - sup.level <= near
              ? 'support'
              : dR != null && r1.price - last <= near
                ? 'resistance'
                : 'middle';
    var primary = null,
      alt = null,
      verdict,
      label,
      why = [];
    if (jumpAt > 0)
      why.push(
        'Saut de cours le ' +
          R[jumpAt][0].split('-').reverse().join('/') +
          ' (opération sur titres probable) : seuls les niveaux postérieurs sont retenus.'
      );
    var TR = {
      up: 'tendance de fond haussière (MM50 au-dessus de la MM200)',
      down: 'tendance de fond baissière (cours et MM50 sous la MM200)',
      mixed: 'tendance de fond indécise (cours et moyennes 50 et 200 jours pas alignés)',
    };
    if (pos === 'falling') {
      primary = brk;
      verdict = 'avoid';
      label = 'Ne pas acheter maintenant : aucun support sous le cours';
      why.push(
        "Le cours est au plus bas de l'année sans plancher identifié : acheter maintenant revient à rattraper un couteau qui tombe."
      );
      why.push(
        'Attendre soit un plancher (deux creux au même niveau), soit la cassure de la résistance' +
          (brk ? ' à ' + fr(brk.level) : '') +
          '.'
      );
    } else if (pos === 'highs') {
      var hStop = s1 ? Math.max(s1.price - 0.5 * atr, last - 3 * atr) : last - 2.5 * atr;
      primary = mk({
        key: 'highs',
        title: "Achat sur force (plus haut de l'année)",
        entry: last,
        stop: hStop,
        target: last + 2 * (last - hStop),
        level: last,
      });
      primary.prob = null;
      alt = sup;
      verdict = trend === 'down' ? 'waitSupport' : 'buyNow';
      label =
        trend === 'down'
          ? 'Plus haut récent mais tendance de fond fragile : attendre un repli vers le support'
          : "Zone d'entrée : au plus haut de l'année, pas de résistance au-dessus";
      why.push("Aucune résistance au-dessus du cours : l'objectif est fixé à 2 fois le risque pris.");
    } else {
      var preferBreak =
        trend === 'down' || (trend === 'mixed' && (pos === 'resistance' || (pos === 'middle' && dR < dS)));
      if (pos === 'retest') preferBreak = false;
      primary = preferBreak ? brk : sup;
      alt = preferBreak ? sup : brk;
      if (!primary) {
        primary = alt;
        alt = null;
      }
      if (primary && primary.rr != null && primary.rr < 1.2 && alt && alt.rr != null && alt.rr >= 1.5) {
        var sw = primary;
        primary = alt;
        alt = sw;
        why.push("Le scénario attendu d'après la tendance offre trop peu de gain pour le risque : l'autre est retenu.");
      }
      var isSup = primary && (primary.key === 'support' || primary.key === 'retest');
      if (
        isSup &&
        primary.bounced &&
        trend !== 'down' &&
        last <= primary.zoneHi + atr &&
        primary.rr != null &&
        primary.rr < 1.5
      ) {
        verdict = 'waitBreakout';
        label = 'Rebond en cours, mais la résistance est trop proche pour bien gagner : attendre sa cassure';
      } else if (isSup && primary.bounced && trend !== 'down' && last <= primary.zoneHi + atr) {
        verdict = 'buyNow';
        label =
          primary.key === 'retest'
            ? "Zone d'entrée : la résistance cassée tient comme support"
            : "Zone d'entrée : rebond en cours sur le support";
      } else if (isSup) {
        verdict = 'waitSupport';
        label = primary.touched
          ? 'Attendre la confirmation du rebond sur le support'
          : 'Attendre un repli vers le support, puis un rebond';
      } else {
        verdict = 'waitBreakout';
        label = 'Attendre la cassure de la résistance';
      }
      if (trend === 'down' && isSup)
        why.push("Tendance baissière : ne jouer le rebond qu'avec une demi-ligne et un stop strict.");
      if (!isSup && (pos === 'support' || pos === 'retest'))
        why.push(
          'Le cours est près du support, mais en tendance baissière les supports cèdent souvent : la cassure de la résistance confirme mieux un retournement.'
        );
    }
    // saut de cours de moins de 6 mois : niveaux d'avant écartés, ceux d'après trop récents pour dire « plus haut de l'année » ;
    // plan suspendu plutôt qu'une « Zone d'entrée » trompeuse (22/10/2026 : cours à 3 % de son plus haut annoncé « au plus haut »)
    if (jumpAt > 0 && n - jumpAt < 120) {
      verdict = 'avoid';
      label =
        "Saut de cours récent : plan suspendu, à vérifier (regroupement d'actions non ajusté ou événement exceptionnel)";
    }
    why.unshift(TR[trend] + '.');
    if (primary && primary.rr != null && primary.rr < 1.5)
      why.push(
        'Rapport gain / risque faible (' + fr(primary.rr) + ") : la place pour monter jusqu'à l'objectif est limitée."
      );
    var cone = [];
    for (var k = 0; k <= H; k += 5) {
      var s = sd * Math.sqrt(k);
      cone.push([
        k,
        rnd(last * Math.exp(-1.645 * s)),
        rnd(last * Math.exp(-s)),
        rnd(last * Math.exp(s)),
        rnd(last * Math.exp(1.645 * s)),
      ]);
    }
    return {
      last: last,
      atr: lv.atr,
      trend: trend,
      position: pos,
      verdict: verdict,
      label: label,
      why: why,
      primary: primary,
      alt: alt,
      horizon: H,
      wedge: (function () {
        try {
          return ES.wedge(R);
        } catch (e) {
          return null;
        }
      })(),
      osc: ES.oscillators(R),
      sd: +sd.toPrecision(4),
      volYearPct: +(sd * Math.sqrt(252) * 100).toFixed(0),
      move1sdPct: +((Math.exp(sd * sqT) - 1) * 100).toFixed(1),
      cone: cone,
      riskPct: riskPct,
    };
  };
  /**
   * Humeur du marché (aspect psychologique) à une date : volatilité sur 20 séances comparée à l'année écoulée et recul
   * depuis le plus haut 52 semaines de l'indice européen. rows : séries ajustées [[date, o, h, l, c, v]].
   */
  ES.marketMood = function (rows, d) {
    if (!Array.isArray(rows) || rows.length < 260) return null;
    var k = -1;
    for (var q = rows.length - 1; q >= 0; q--)
      if (rows[q][0] <= d) {
        k = q;
        break;
      }
    if (k < 260) return null;
    var vol = function (e) {
      var r = [];
      for (var i = e - 19; i <= e; i++) r.push(Math.log(rows[i][4] / rows[i - 1][4]));
      var m =
        r.reduce(function (a, x) {
          return a + x;
        }, 0) / r.length;
      return (
        Math.sqrt(
          r.reduce(function (a, x) {
            return a + (x - m) * (x - m);
          }, 0) /
            (r.length - 1)
        ) *
        Math.sqrt(252) *
        100
      );
    };
    var v = vol(k),
      past = [];
    for (var e = Math.max(21, k - 250); e < k; e += 5) past.push(vol(e));
    var pct = Math.round(
      (past.filter(function (x) {
        return x < v;
      }).length /
        past.length) *
        100
    );
    var hi = Math.max.apply(
        null,
        rows.slice(k - 251, k + 1).map(function (r) {
          return r[4];
        })
      ),
      dd = (rows[k][4] / hi - 1) * 100;
    var r6 = (rows[k][4] / rows[k - 126][4] - 1) * 100;
    var key = pct >= 80 || dd <= -10 ? 'fear' : pct <= 20 && dd > -3 && r6 >= 12 ? 'greed' : 'neutral';
    return {
      key: key,
      volPct: Math.round(v * 10) / 10,
      volRank: pct,
      drawdownPct: Math.round(dd * 10) / 10,
      ret6m: Math.round(r6 * 10) / 10,
      icon: { fear: '😨', greed: '🤩', neutral: '😐' }[key],
      label: { fear: 'peur', greed: 'euphorie', neutral: 'calme' }[key],
      text: {
        fear:
          'Marché européen dans la peur (volatilité plus forte que ' +
          pct +
          " % de l'année écoulée, " +
          (Math.round(dd * 10) / 10).toString().replace('.', ',') +
          ' % sous son plus haut). Historiquement, les achats de dirigeants pendant les paniques de marché ont souvent été bien placés, mais la baisse peut durer.',
        greed:
          'Marché européen euphorique (volatilité au plus bas, ' +
          (Math.round(r6 * 10) / 10).toString().replace('.', ',') +
          " % en 6 mois, proche de ses plus hauts) : prudence, c'est souvent le moment où les bonnes nouvelles sont déjà dans les cours.",
        neutral: 'Marché européen calme : ni peur ni euphorie.',
      }[key],
    };
  };
  /** Statistiques de résultats : [{ ret, excess }] (fractions) → probabilité de hausse, gain médian, fourchette, % battant le CAC 40. */
  /** Fonction d'un dirigeant publiée par Yahoo (« Chief Executive Officer », « CFO & Member of Management Board »…) → 'ceo' | 'cfo' | null. Adjoints exclus. */
  ES.officerRole = function (title) {
    var t = ES.norm(title || '');
    if (
      !t ||
      /\b(deputy|vice|adjoint|delegue|stellvertret|interim|former|ancien|advisor|adviser|censor|conseiller|consultant)\b/.test(
        t
      )
    )
      return null;
    // « CEO of Orange France », « Division CEO of … », « Managing Director of Client » : dirigeant d'une filiale ou d'une division, pas du groupe
    t = t
      .replace(
        /\b(division|regional|country|segment|business unit)\s+(ceo|chief executive officer|cfo|managing director)\b[^&,]*/g,
        ' '
      )
      .replace(
        /\b(chief executive officer|ceo|managing director|executive managing director|md|cfo|chief financial officer|directeur general|directeur financier)\s+(of|de|du|des|d)\s+[^&,]*/g,
        ' '
      );
    if (
      /\b(ceo|chief executive|president directeur general|directeur general|directrice generale|vorstandsvorsitzende|vorsitzender des vorstands|chairman of the (management|executive) board|chair of the (management|executive) board|managing director|consejero delegado|amministratore delegato|chief executive officer)\b/.test(
        t
      )
    )
      return 'ceo';
    if (
      /\b(cfo|chief financial|finance director|financial director|directeur financier|directrice financiere|finanzvorstand|director financiero|direttore finanziario)\b/.test(
        t
      )
    )
      return 'cfo';
    return null;
  };
  /** Le déclarant (personne physique) figure-t-il parmi les dirigeants publiés comme DG ou DAF ? Tous les mots du nom le plus court (initiales exclues) doivent se retrouver dans l'autre, deux mots au moins. */
  ES.officerMatch = function (person, officers) {
    if (!person || !Array.isArray(officers)) return null;
    var toks = function (n) {
      return ES.personKey(n)
        .split(' ')
        .filter(function (w) {
          return w.length >= 2 && ['prof', 'ing', 'mag', 'phd', 'mba', 'jr', 'sir', 'dott', 'ir'].indexOf(w) < 0;
        });
    };
    var a = toks(person);
    if (a.length < 2) return null;
    for (var k = 0; k < officers.length; k++) {
      var o = officers[k],
        role = o && ES.officerRole(o.title);
      if (!role) continue;
      var b = toks(o.name);
      if (b.length < 2) continue;
      var sm = a.length <= b.length ? a : b,
        lg = a.length <= b.length ? b : a;
      if (
        sm.every(function (w) {
          return lg.indexOf(w) > -1;
        })
      )
        return role;
    }
    return null;
  };
  /**
   * Taille de position suggérée (part du portefeuille) : risquer au plus riskPct % du capital si le seuil de protection est touché.
   * Seuil de protection adapté à la volatilité du titre (environ un écart-type sur 3 mois), taille réduite par les risques relevés.
   * → { pct, stopPct, base, reasons: [], staged, none } ; pct = 0 quand l'avis ne justifie pas d'entrée.
   */
  ES.positionSize = function (inst, sc, adv, cfg) {
    var Z = Object.assign({ riskPct: 1, stopMinPct: 10, stopMaxPct: 30, maxPct: 8 }, cfg.sizing || {});
    if (!adv || !sc || !sc.buys || !sc.buys.length || adv.key === 'avoid' || adv.key === 'wait')
      return {
        pct: 0,
        none: true,
        reasons: [adv && adv.key === 'avoid' ? "avis « éviter pour l'instant »" : "pas de signal d'entrée"],
      };
    var vol = inst.stats && +inst.stats.volAnnPct,
      stop = Number.isFinite(vol) && vol > 0 ? Math.min(Z.stopMaxPct, Math.max(Z.stopMinPct, Math.round(vol / 2))) : 15;
    var base = (Z.riskPct / stop) * 100,
      f = 1,
      why = [],
      has = function (k) {
        return (adv.signals || []).some(function (g) {
          return g.k === k;
        });
      };
    var fd = inst.fund || {},
      nd =
        +fd.ebitda > 0 && Number.isFinite(+fd.totalDebt) && Number.isFinite(+fd.totalCash)
          ? (+fd.totalDebt - +fd.totalCash) / +fd.ebitda
          : null;
    if (adv.key === 'watch') {
      f *= 0.75;
      why.push('avis « à surveiller »');
    }
    if (nd != null && nd > 3) {
      f *= 0.5;
      why.push('levier élevé (dette nette ' + (Math.round(nd * 10) / 10).toString().replace('.', ',') + "× l'EBITDA)");
    }
    if (has('duel')) {
      f *= 0.5;
      why.push('duel avec des vendeurs à découvert (issue binaire)');
    }
    var tone = inst.accounts && inst.accounts.plain ? inst.accounts.plain.tone : null;
    if (tone === 'bad') {
      f *= 0.5;
      why.push('comptes fragiles');
    }
    if (+fd.marketCap > 0 && +fd.marketCap < 5e8) {
      f *= 0.75;
      why.push('petite capitalisation (liquidité réduite)');
    }
    if (sc.marketDown) {
      f *= 0.75;
      why.push('marché européen baissier');
    }
    var ow = ES.ownership(fd);
    if (ow.floatPct != null && ow.floatPct < 40) {
      f *= ow.floatPct < 20 ? 0.5 : 0.75;
      why.push(
        'flottant ' +
          (ow.floatPct < 20 ? 'très ' : '') +
          'faible (' +
          Math.round(ow.floatPct) +
          " % du capital) : peu d'actions échangées, cours très dépendant de l'actionnaire de contrôle"
      );
    }
    var pct = Math.max(0.5, Math.round(Math.min(Z.maxPct, base * f) * 2) / 2);
    return {
      pct: pct,
      stopPct: stop,
      base: Math.round(Math.min(Z.maxPct, base) * 2) / 2,
      reasons: why,
      staged: !!sc.fallingKnife,
      riskPct: Z.riskPct,
      vol: Number.isFinite(vol) ? vol : null,
    };
  };
  /**
   * Portefeuille simulé : applique toutes les règles, jour après jour, sans regarder l'avenir.
   * o.weeks : [{ date, picks: [isin] }] (sélections du lundi, calculées avec les seules données connues ce jour-là)
   * o.series : { isin: lignes ajustées [date, ouverture, haut, bas, clôture, volume] } ; o.bench : idem pour l'indice
   * o.sells : { isin: [dates de publication de ventes du DG ou du DAF] } ; o.cfg : sizing, exits, backtest.costRoundTripPct
   * Entrée à l'ouverture de la séance qui suit le lundi ; taille : 1 % de risque / seuil adapté à la volatilité (plafond 8 %) ;
   * sorties : seuil de protection, recul de 20 % depuis le plus haut, vente du DG ou du DAF, 6 mois écoulés.
   */
  ES.paperPortfolio = function (o) {
    var cfg = o.cfg || {},
      Z = Object.assign({ riskPct: 1, stopMinPct: 10, stopMaxPct: 30, maxPct: 8 }, cfg.sizing || {}),
      cost = ((cfg.backtest && cfg.backtest.costRoundTripPct) || 0.5) / 100;
    var dd = ((cfg.exits && cfg.exits.drawdownFromPeakPct) || 20) / 100,
      maxHold = o.maxHold || 120,
      B = o.bench || [];
    if (!B.length || !(o.weeks || []).length) return null;
    var start = o.weeks[0].date,
      days = B.map(function (r) {
        return r[0];
      }).filter(function (d) {
        return d > start && (!o.today || d <= o.today);
      });
    if (days.length < 2) return null;
    var idx = {},
      at = function (isin) {
        if (!idx[isin]) {
          var m = {};
          (o.series[isin] || []).forEach(function (r, k) {
            m[r[0]] = k;
          });
          idx[isin] = m;
        }
        return idx[isin];
      };
    var bIdx = {};
    B.forEach(function (r, k) {
      bIdx[r[0]] = k;
    });
    var weekAfter = {};
    o.weeks.forEach(function (w) {
      var d = days.filter(function (x) {
        return x > w.date;
      })[0];
      if (d) (weekAfter[d] = weekAfter[d] || []).push(w);
    });
    var cash = 100,
      pos = {},
      trades = [],
      curve = [],
      last = {},
      b0 = null,
      peakEq = 100,
      maxDD = 0,
      bPeak = null,
      bMaxDD = 0,
      expo = 0;
    // Cœur indiciel : la part non investie suit l'indice (fonds indiciel, frais annuels déduits) au lieu de dormir en liquidités
    var core = !!o.core,
      fee = core ? Math.pow(1 - (o.coreFeePct != null ? o.coreFeePct : 0.2) / 100, 1 / 252) : 1,
      prevB = null;
    var volAt = function (a, k) {
      if (k < 61) return null;
      var r = [];
      for (var j = k - 59; j <= k; j++) if (a[j - 1][4] > 0) r.push(Math.log(a[j][4] / a[j - 1][4]));
      var m =
        r.reduce(function (x, y) {
          return x + y;
        }, 0) / r.length;
      return (
        Math.sqrt(
          r.reduce(function (x, y) {
            return x + (y - m) * (y - m);
          }, 0) /
            (r.length - 1)
        ) *
        Math.sqrt(252) *
        100
      );
    };
    var close = function (isin, d) {
      var a = o.series[isin],
        k = a ? at(isin)[d] : null;
      if (k != null && a[k][4] > 0) last[isin] = a[k][4];
      return last[isin];
    };
    var equity = function () {
      return (
        cash +
        Object.keys(pos).reduce(function (t, i) {
          return t + pos[i].shares * (last[i] || pos[i].entry);
        }, 0)
      );
    };
    days.forEach(function (d, n) {
      if (core) {
        var bkk = bIdx[d],
          bvv = bkk != null ? B[bkk][4] : null;
        if (bvv && prevB) cash *= (bvv / prevB) * fee;
        if (bvv) prevB = bvv;
      }
      // 1. Entrées du lundi : à l'ouverture de la première séance qui suit
      (weekAfter[d] || []).forEach(function (w) {
        w.picks.forEach(function (isin) {
          if (pos[isin]) return;
          var a = o.series[isin],
            k = a ? at(isin)[d] : null;
          if (k == null) return;
          var px = a[k][1] != null && a[k][1] > 0 ? a[k][1] : a[k][4],
            v = volAt(a, k - 1);
          var stop = v != null ? Math.min(Z.stopMaxPct, Math.max(Z.stopMinPct, Math.round(v / 2))) : 15,
            size = Math.min(Z.maxPct, (Z.riskPct / stop) * 100);
          var amt = Math.min(cash, (equity() * size) / 100);
          if (amt < equity() * 0.005) return;
          cash -= amt;
          pos[isin] = {
            shares: (amt * (1 - cost / 2)) / px,
            entry: px,
            date: d,
            n: n,
            stop: stop,
            peak: px,
            size: Math.round(size * 10) / 10,
          };
          last[isin] = px;
        });
      });
      // 2. Sorties à la clôture
      Object.keys(pos).forEach(function (isin) {
        var p = pos[isin],
          c = close(isin, d);
        if (c == null) return;
        p.peak = Math.max(p.peak, c);
        var r = c / p.entry - 1,
          why = null;
        if (r <= -p.stop / 100) why = 'seuil de protection (−' + p.stop + ' %)';
        else if (p.peak > p.entry && c / p.peak - 1 <= -dd)
          why = 'recul de ' + Math.round(dd * 100) + ' % depuis le plus haut';
        else if (
          (o.sells[isin] || []).some(function (x) {
            return x > p.date && x <= d;
          })
        )
          why = 'vente du DG ou du DAF';
        else if (n - p.n >= maxHold) why = '6 mois écoulés';
        if (!why) return;
        cash += p.shares * c * (1 - cost / 2);
        trades.push({
          isin: isin,
          from: p.date,
          to: d,
          ret: (c * (1 - cost / 2)) / (p.entry / (1 - cost / 2)) - 1,
          why: why,
          size: p.size,
        });
        delete pos[isin];
      });
      Object.keys(pos).forEach(function (isin) {
        close(isin, d);
      });
      var eq = equity(),
        bk = bIdx[d],
        bv = bk != null ? B[bk][4] : null;
      if (b0 == null && bv) b0 = bv;
      peakEq = Math.max(peakEq, eq);
      maxDD = Math.min(maxDD, eq / peakEq - 1);
      var bi = bv && b0 ? (bv / b0) * 100 : null;
      if (bi != null) {
        bPeak = Math.max(bPeak || bi, bi);
        bMaxDD = Math.min(bMaxDD, bi / bPeak - 1);
      }
      expo += 1 - cash / eq;
      if (n % 5 === 0 || n === days.length - 1)
        curve.push([d, Math.round(eq * 100) / 100, bi != null ? Math.round(bi * 100) / 100 : null]);
    });
    var eqEnd = equity(),
      closed = trades.filter(function (t) {
        return t.ret != null;
      }),
      wins = closed.filter(function (t) {
        return t.ret > 0;
      });
    var openPos = Object.keys(pos).map(function (i) {
      return { isin: i, from: pos[i].date, ret: (last[i] || pos[i].entry) / pos[i].entry - 1, size: pos[i].size };
    });
    var avg = function (l) {
      return l.length
        ? (l.reduce(function (x, t) {
            return x + t.ret;
          }, 0) /
            l.length) *
            100
        : null;
    };
    return {
      from: days[0],
      to: days[days.length - 1],
      sessions: days.length,
      ret: eqEnd - 100,
      bench: curve.length && curve[curve.length - 1][2] != null ? curve[curve.length - 1][2] - 100 : null,
      maxDD: maxDD * 100,
      benchMaxDD: bMaxDD * 100,
      exposure: (expo / days.length) * 100,
      trades: closed.length,
      winPct: closed.length ? Math.round((wins.length / closed.length) * 100) : null,
      avgWin: avg(wins),
      avgLoss: avg(
        closed.filter(function (t) {
          return t.ret <= 0;
        })
      ),
      open: openPos,
      list: trades.slice(-30).reverse(),
      curve: curve,
    };
  };
  /**
   * Coût d'attendre la sélection du lundi : écart entre une entrée à l'ouverture qui suit la publication et une entrée
   * à l'ouverture qui suit le lundi suivant (même sortie), corrigé de l'indice. Positif = attendre a coûté.
   * evs : [{ isin, date }] ; series : { isin: lignes ajustées } ; bench : lignes ajustées de l'indice.
   */
  ES.waitCost = function (evs, series, bench) {
    var bI = {};
    (bench || []).forEach(function (r, k) {
      bI[r[0]] = k;
    });
    var first = function (a, d) {
      var lo = 0,
        hi = a.length - 1,
        k = -1;
      while (lo <= hi) {
        var m = (lo + hi) >> 1;
        if (a[m][0] > d) {
          k = m;
          hi = m - 1;
        } else lo = m + 1;
      }
      return k;
    };
    var px = function (r) {
        return r[1] != null && r[1] > 0 ? r[1] : r[4];
      },
      out = [];
    (evs || []).forEach(function (e) {
      var a = series[e.isin];
      if (!a || !a.length) return;
      var wd = new Date(e.date + 'T12:00:00Z').getUTCDay(),
        mon = ES.addDays(e.date, wd === 1 ? 0 : (8 - wd) % 7 || 7);
      var i1 = first(a, e.date),
        i2 = first(a, mon);
      if (i1 < 0 || i2 < 0 || i2 < i1) return;
      var r = px(a[i2]) / px(a[i1]) - 1,
        b1 = bI[a[i1][0]],
        b2 = bI[a[i2][0]];
      var br = b1 != null && b2 != null ? px(bench[b2]) / px(bench[b1]) - 1 : 0;
      out.push({ cost: (r - br) * 100, days: i2 - i1 });
    });
    if (!out.length) return null;
    var v = out
        .map(function (x) {
          return x.cost;
        })
        .sort(function (x, y) {
          return x - y;
        }),
      n = v.length;
    var m =
        v.reduce(function (x, y) {
          return x + y;
        }, 0) / n,
      sd =
        n > 1
          ? Math.sqrt(
              v.reduce(function (x, y) {
                return x + (y - m) * (y - m);
              }, 0) /
                (n - 1)
            )
          : null;
    return {
      n: n,
      mean: m,
      median: v[Math.floor(n / 2)],
      upPct: Math.round(
        (v.filter(function (x) {
          return x > 0;
        }).length /
          n) *
          100
      ),
      t: sd ? m / (sd / Math.sqrt(n)) : null,
      avgDays:
        out.reduce(function (x, y) {
          return x + y.days;
        }, 0) / n,
    };
  };
  /**
   * Revue de la méthode (rules.review : 31/01/2027, critères fixés le 17/10/2026 avec le barème 3.0), sur le suivi réel du 🎯
   * (rank.pickTrack, depuis le 18/10/2026) et les règles en réel (rank.signalTrack). Plan figé du 14/12/2026 (rules.frozenUntil,
   * research/README.md) : la revue constate, sans changer de règle avant la fin du plan ; une règle nettement démentie (✗) est
   * notée pour le bilan (même texte que l'email de revue du calcul du soir). Sans recul à 6 mois, le résultat à 3 mois ou en cours
   * est donné pour information.
   * « Démentie » (17/11/2026) : écart avec / sans sous la fourchette attendue de la règle (rank.edgeTrack.signals, ES.EDGE_MODEL),
   * et plus seulement de sens contraire sur 30 lignes de chaque côté : rejoué sur 1998-2026, ce signe-là se trompait une fois sur
   * deux ou presque pendant des années (research/proba.py), et retirer une règle sur le hasard la changerait sans test.
   * → { items: [{ k, label, now, ok, optional? }], decision: { key: 'keep' | 'extend', text }, date, fixedOn, horizon }
   */
  ES.reviewStatus = function (snap, cfg) {
    var Rv = (cfg && cfg.rules && cfg.rules.review) || {},
      R = (snap && snap.rank) || {},
      PT = R.pickTrack || {},
      VT = R.valueTrack || {},
      minN = Rv.minCases || 50,
      g6 = PT.m6 || null,
      gi = g6 || PT.m3 || PT.open || null,
      hz = g6 ? 'à 6 mois' : PT.m3 ? 'à 3 mois' : PT.open ? 'en cours' : null;
    var f1 = function (v) {
      return (
        (v >= 0 ? '+' : '−') +
        Math.abs(Math.round(v * 10) / 10)
          .toString()
          .replace('.', ',') +
        ' %'
      );
    };
    var vs = function (g) {
      return g && g.avg != null
        ? f1(g.avg) + (g.bench != null ? ' contre ' + f1(g.bench) + " pour l'indice" : '')
        : null;
    };
    var bad = (R.edgeTrack && Array.isArray(R.edgeTrack.signals) ? R.edgeTrack.signals : []).filter(function (x) {
      return x && x.alert;
    });
    var badTxt = bad
      .map(function (x) {
        return x.icon + ' ' + x.label;
      })
      .join(', ');
    var beats6 = !!(g6 && g6.avg != null && g6.bench != null && g6.avg >= g6.bench);
    var items = [
      {
        k: 'cases',
        label: 'Au moins ' + minN + ' lignes 🎯 du suivi réel mesurées à 6 mois',
        now: (g6 ? g6.n : 0) + ' mesurées' + (!g6 && PT.m3 ? ' (à 3 mois : ' + PT.m3.n + ')' : ''),
        ok: !!(g6 && g6.n >= minN),
      },
      {
        k: 'edge',
        label: "Le 🎯 bat l'indice à 6 mois en réel",
        now: gi ? vs(gi) + ' (' + hz + ', ' + gi.n + ' lignes)' : 'pas encore de recul',
        ok: beats6,
      },
      {
        k: 'rules',
        label:
          'Aucune règle nettement démentie en réel (🔊, 📣, ⏸️, place 📣 : écart sous sa fourchette attendue, 30 lignes de chaque côté à 6 mois)',
        now: bad.length ? badTxt + ' ✗' : 'aucune règle nettement démentie',
        ok: !bad.length,
      },
      {
        k: 'value',
        label: "💎 Valeur : bat l'indice à 6 mois en réel (information)",
        now: VT.m6 ? vs(VT.m6) + ' (' + VT.m6.n + ' lignes)' : 'pas encore de recul',
        ok: !!(VT.m6 && VT.m6.avg != null && VT.m6.bench != null && VT.m6.avg >= VT.m6.bench),
        optional: true,
      },
    ];
    // plan figé (14/12/2026) : aucune règle ne change avant sa fin ; une règle démentie est notée pour le bilan
    var fz = (cfg && cfg.rules && cfg.rules.frozenUntil) || '',
      frozen = !!(fz && (!Rv.date || Rv.date <= fz)),
      keepTxt = frozen ? "Plan figé jusqu'au " + ES.frDate(fz) + ' : règles inchangées' : 'Garder les règles',
      badNote = bad.length
        ? frozen
          ? ' Règle nettement démentie, notée pour le bilan sans changement d’ici là : ' + badTxt + '.'
          : ' Réexaminer sur les 3 périodes la règle démentie : ' + badTxt + '.'
        : '';
    var decision =
      items[0].ok && beats6
        ? {
            key: 'keep',
            text: keepTxt + " ; en réel, le 🎯 bat l'indice à 6 mois." + badNote,
          }
        : {
            key: 'extend',
            text:
              (items[0].ok
                ? "Le 🎯 ne bat pas l'indice à 6 mois : "
                : 'Pas encore assez de recul (' + (g6 ? g6.n : 0) + ' lignes à 6 mois sur ' + minN + ') : ') +
              (frozen
                ? "règles inchangées jusqu'au " +
                  ES.frDate(fz) +
                  ' (plan figé ; changer sur trop peu de recul suivrait le hasard).'
                : 'prolonger 6 mois sans changer les règles (changer sur trop peu de recul suivrait le hasard).') +
              badNote,
          };
    return { items: items, decision: decision, date: Rv.date || null, fixedOn: Rv.fixedOn || null, horizon: hz };
  };
  /** Intervalle de confiance à 95 % (Wilson) d'une proportion : pct = part observée (0-100), n = nombre de cas. → [bas, haut] en %. */
  ES.wilson = function (pct, n) {
    if (!(n > 0) || pct == null || !isFinite(pct)) return null;
    var p = Math.max(0, Math.min(1, pct / 100)),
      z = 1.96,
      d = 1 + (z * z) / n,
      c = (p + (z * z) / (2 * n)) / d,
      m = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
    return [Math.max(0, Math.round((c - m) * 100)), Math.min(100, Math.round((c + m) * 100))];
  };
  /** Euro Signal ne suit que des sociétés européennes : un ISIN américain ou canadien sur une déclaration européenne trahit une confusion de société (ex. « CEG NV » rattaché à Constellation Energy). */
  ES.EUROPE_ISIN =
    'AT BE BG CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MT NL NO PL PT RO SE SI SK'.split(
      ' '
    );
  ES.isEuropeanIsin = function (isin) {
    return typeof isin === 'string' && ES.EUROPE_ISIN.indexOf(isin.slice(0, 2).toUpperCase()) > -1;
  };
  ES.outcomeStats = function (list) {
    var r = (Array.isArray(list) ? list : []).filter(function (x) {
      return x && x.ret != null && isFinite(x.ret);
    });
    if (!r.length) return null;
    var v = r
      .map(function (x) {
        return x.ret * 100;
      })
      .sort(function (a, b) {
        return a - b;
      });
    var q = function (p) {
      var i = (v.length - 1) * p,
        lo = Math.floor(i),
        hi = Math.ceil(i);
      return v[lo] + (v[hi] - v[lo]) * (i - lo);
    };
    var ex = r.filter(function (x) {
      return x.excess != null && isFinite(x.excess);
    });
    return {
      n: r.length,
      upPct: Math.round(
        (r.filter(function (x) {
          return x.ret > 0;
        }).length /
          r.length) *
          100
      ),
      mean:
        v.reduce(function (a, x) {
          return a + x;
        }, 0) / v.length,
      median: q(0.5),
      p25: q(0.25),
      p75: q(0.75),
      beatPct: ex.length
        ? Math.round(
            (ex.filter(function (x) {
              return x.excess > 0;
            }).length /
              ex.length) *
              100
          )
        : null,
      meanExcess: ex.length
        ? ex.reduce(function (a, x) {
            return a + x.excess * 100;
          }, 0) / ex.length
        : null,
    };
  };
  function pcS(v) {
    return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1).replace('.', ',') + ' %';
  }
  /**
   * Fiabilité mesurée pour une note : résultats, 3 mois plus tard, des dossiers comparables des sélections passées rejouées.
   * rs : selection.replayStats. Rien si la note est sous le seuil de sélection ou si moins de 10 cas.
   */
  ES.comparables = function (rs, note, cfg) {
    if (!rs || note == null) return null;
    var top = ES.note(cfg.alerts.minScore, cfg),
      strong = ES.note(cfg.selection.minScore, cfg);
    if (note < strong) return null;
    var b = note >= top ? rs.top : rs.strong,
      scope = note >= top ? 'notes de ' + top + ' et plus' : 'notes de ' + strong + ' à ' + (top - 1);
    if (!b || b.n < 10) {
      b = rs.all;
      scope = 'toutes les sélections';
    }
    if (!b || b.n < 10) return null;
    if (b.n < 30)
      return {
        n: b.n,
        upPct: b.upPct,
        median: b.median,
        p25: b.p25,
        p75: b.p75,
        beatPct: b.beatPct,
        scope: scope,
        few: true,
        text:
          'seulement ' +
          b.n +
          ' dossiers passés mesurés, trop peu pour conclure (' +
          b.upPct +
          ' % en hausse à 3 mois, gain médian ' +
          pcS(b.median) +
          ')',
      };
    return {
      n: b.n,
      upPct: b.upPct,
      median: b.median,
      p25: b.p25,
      p75: b.p75,
      beatPct: b.beatPct,
      scope: scope,
      text:
        b.upPct +
        ' % en hausse 3 mois plus tard, gain médian ' +
        pcS(b.median) +
        ' (la moitié des cas entre ' +
        pcS(b.p25) +
        ' et ' +
        pcS(b.p75) +
        ')' +
        (b.beatPct != null ? ', ' + b.beatPct + ' % ont battu le CAC 40' : '') +
        ' — ' +
        b.n +
        ' dossiers passés, ' +
        scope,
    };
  };
  /** Résumé de fiabilité pour l'email et la page « Méthode » : une ligne, chiffres réels, ou null s'il manque du recul. */
  ES.reliabilityText = function (rs) {
    var a = rs && rs.all;
    if (!a || a.n < 10) return null;
    return (
      'Fiabilité mesurée : sur ' +
      a.n +
      ' dossiers des sélections passées (rejouées' +
      (rs.from ? ' depuis le ' + ES.frDate(rs.from) : '') +
      '), ' +
      a.upPct +
      ' % étaient en hausse 3 mois plus tard, gain médian ' +
      pcS(a.median) +
      (a.beatPct != null ? ', ' + a.beatPct + ' % ont fait mieux que le CAC 40' : '') +
      ' (frais déduits). ' +
      (a.n < 30 ? 'Trop peu de cas pour conclure. ' : '') +
      (a.beatPct != null && a.beatPct >= 55
        ? 'Encourageant, sans garantie.'
        : "Pas encore d'avantage net : à étudier, pas à acheter les yeux fermés.")
    );
  };
  /**
   * Avis résumé pour une lecture rapide : au plus 3 raisons (signaux favorables) et 2 points d'attention (3 si « éviter »).
   * a : résultat de ES.advice.
   */
  ES.adviceSummary = function (a) {
    var pros = [],
      cons = [];
    if (!a || typeof a !== 'object') return { pros: pros, cons: cons, morePros: 0, moreCons: 0 };
    a = Object.assign({ why: [] }, a, { why: Array.isArray(a.why) ? a.why : [] });
    var sig = Array.isArray(a.signals) ? a.signals : [],
      has = {},
      cap = function (s) {
        return s.charAt(0).toUpperCase() + s.slice(1);
      };
    var ICON = {
      '🔮': 'forecast',
      '🧯': 'altman',
      '🔍': 'beneish',
      '🔭': 'revUp',
      '🏛️': 'control',
      '⚡': 'duel',
      '⚠️': 'short',
      '🔻': 'knife',
      '💸': 'rich',
      '🔁': 'routine',
      '🩺': 'fragile',
      '🚫': 'pea',
      '🔴': 'sellers',
      '📊': 'fscore',
      '👥': 'cluster',
      '👔': 'ceo',
      '🏷️': 'disc',
      '🧭': 'opportunistic',
      '💪': 'record',
      '😱': 'panic',
      '💶': 'cheap',
      '💎': 'value',
      '🎈': 'valueRich',
      '🕳️': 'negEquity',
      '📘': 'belowBook',
      '💰': 'big',
      '🏆': 'pos',
      '🏅': 'track',
      '📈': 'trend',
    };
    sig = sig.map(function (g) {
      return g.k ? g : Object.assign({ k: ICON[g.icon] || '' }, g);
    });
    sig.forEach(function (g) {
      has[g.k] = 1;
    });
    var PRI = [
      'cluster',
      'ceo',
      'disc',
      'opportunistic',
      'record',
      'revUp',
      'panic',
      'cheap',
      'value',
      'fscore',
      'forecast',
      'big',
      'pos',
      'track',
      'trend',
    ];
    sig
      .filter(function (g) {
        return g.tone === 'good';
      })
      .sort(function (x, y) {
        return PRI.indexOf(x.k) - PRI.indexOf(y.k);
      })
      .forEach(function (g) {
        pros.push(g.icon + ' ' + cap(g.text));
      });
    var covered = /repli|valorisation|découvert|habituels|F-score|comptes fragiles/,
      ico = function (t) {
        return /résultats/.test(t)
          ? '📅 '
          : /baissier/.test(t)
            ? '📉 '
            : /euphorique/.test(t)
              ? '🤩 '
              : /ordinaire|modeste|aucun achat/.test(t)
                ? '⚪ '
                : '';
      };
    var bad = sig
      .filter(function (g) {
        return g.tone === 'bad' && !(a.key === 'avoid' && /^(fragile|pea|sellers|fscore)$/.test(g.k));
      })
      .map(function (g) {
        return g.icon + ' ' + cap(g.text);
      });
    var warn = sig
      .filter(function (g) {
        return g.tone === 'warn' && !(g.k === 'short' && has.duel);
      })
      .map(function (g) {
        return g.icon + ' ' + cap(g.text);
      });
    var other = [];
    a.why.forEach(function (w) {
      if (a.key === 'avoid') {
        other.push('🔴 ' + cap(w));
        return;
      }
      if (/^vigilance : /.test(w)) {
        var t = w.slice(12);
        if (!covered.test(t)) other.push(ico(t) + cap(t));
      } else if (/^(signal encore modeste|aucun achat)/.test(w)) other.push(ico(w) + cap(w)); // « ordinaire » : déjà dit par le repère historique affiché à côté
    });
    cons = a.key === 'avoid' ? other.concat(bad, warn) : bad.concat(warn.slice(0, 1), other, warn.slice(1));
    var seen = {};
    cons = cons.filter(function (c) {
      if (seen[c]) return false;
      seen[c] = 1;
      return true;
    });
    return {
      pros: pros.slice(0, 3),
      cons: cons.slice(0, a.key === 'avoid' ? 3 : 2),
      morePros: Math.max(0, pros.length - 3),
      moreCons: Math.max(0, cons.length - (a.key === 'avoid' ? 3 : 2)),
    };
  };
  /** Positions vendeuses nettes publiées (≥ 0,5 % du capital) en vigueur à une date. list : [{ holder, pct, from, to, country }] */
  ES.shortInfo = function (list, day) {
    // dernière déclaration connue de chaque détenteur à la date ; elle seule décide : une position close ou repassée sous 0,5 %
    // n'est plus comptée, même si une déclaration plus ancienne du même détenteur reste ouverte (22/10/2026 : 35 sociétés gardaient
    // ainsi une vente à découvert disparue)
    var byHolder = {};
    (Array.isArray(list) ? list : []).forEach(function (p) {
      if (!p || typeof p !== 'object' || (p.from && p.from > day)) return;
      var k = String(p.holder || '?').toLowerCase(),
        b = byHolder[k];
      if (!b || String(p.from || '') > String(b.from || '')) byHolder[k] = p;
    });
    var pos = Object.keys(byHolder)
      .map(function (k) {
        return byHolder[k];
      })
      .filter(function (p) {
        return +p.pct >= 0.5 && +p.pct <= 25 && (!p.to || p.to > day);
      })
      .map(function (p) {
        return { holder: p.holder, pct: +p.pct, from: p.from, to: p.to };
      })
      .sort(function (a, b) {
        return b.pct - a.pct;
      });
    if (!pos.length) return null;
    return {
      holders: pos.length,
      totalPct: +pos
        .reduce(function (a, p) {
          return a + p.pct;
        }, 0)
        .toFixed(2),
      maxPct: pos[0].pct,
      top: pos.slice(0, 3).map(function (p) {
        return { holder: p.holder, pct: p.pct, from: p.from };
      }),
    };
  };
  /** Critères mesurés sans poids dans le score (« en observation ») : promus seulement s'ils font leurs preuves. */
  ES.OBSERVE_FEATURES = [
    ['sectorStrong', 'Secteur plus fort que le marché sur 6 mois (rotation sectorielle)'],
    ['sectorBreadth', 'Achats de dirigeants dans 3 sociétés ou plus du même secteur (30 jours)'],
    ['smallMid', 'Petite ou moyenne valeur (capitalisation < 2 Md€)'],
    ['bigVsCap', 'Achat ≥ 0,05 % de la capitalisation'],
    ['peerCheap', 'Valorisation ≥ 20 % sous ses pairs'],
    ['shorted', 'Achat pendant que des fonds parient à la baisse (≥ 0,5 % du capital)'],
    ['fscoreHigh', "Comptes solides : F-score de Piotroski ≥ 7 (comptes publiés à la date de l'achat)"],
    ['opportunistic', 'Achat inhabituel pour ce dirigeant (pas au même mois les années précédentes)'],
    [
      'trackGood',
      'Dirigeant dont les achats passés ont battu le marché au moins 2 fois sur 3 (STOXX 600, à défaut CAC 40)',
    ],
    ['personalRecord', 'Achat record pour ce dirigeant (au moins 2 fois son plus gros achat passé)'],
    [
      'marketFear',
      "Achat pendant la peur du marché européen (volatilité dans les 20 % les plus hautes de l'année ou recul de 10 %)",
    ],
    [
      'revisionUp',
      "Prévisions de bénéfice des analystes relevées d'au moins 1 % sur 30 jours (relevé au moment de l'achat)",
    ],
    [
      'revisionDown',
      "Prévisions de bénéfice des analystes abaissées d'au moins 1 % sur 30 jours (relevé au moment de l'achat)",
    ],
    ['controlled', 'Société contrôlée : dirigeants et proches détiennent au moins 30 % du capital'],
    ['altmanDistress', "Bilan en zone de détresse selon Altman (Z'' < 1,1, comptes publiés à la date de l'achat)"],
    ['beneishFlag', "Profil de comptes « arrangés » selon Beneish (M > −1,78, comptes publiés à la date de l'achat)"],
    [
      'belowBook',
      "Achat avec un cours sous la valeur comptable (actif net par action, comptes publiés à la date de l'achat)",
    ],
    [
      'ivDiscount',
      "Achat avec un cours au moins 20 % sous la valeur intrinsèque estimée (comptes publiés à la date de l'achat)",
    ],
    ['lowFloat', "Flottant inférieur à 40 % du capital (peu d'actions échangées en Bourse)"],
    [
      'fcGrowth',
      "Analystes : bénéfice par action attendu en hausse d'au moins 10 % sur l'exercice suivant, sans révision à la baisse (relevé à l'achat, 3 analystes ou plus)",
    ],
    [
      'fcBad',
      "Analystes : pertes ou recul des bénéfices attendus, ou prévisions abaissées d'au moins 10 % en 90 jours (relevé à l'achat)",
    ],
    ['fcUpside', "Objectif de cours moyen des analystes au moins 20 % au-dessus du cours (relevé à l'achat)"],
    ['nearSupport', "Achat à moins de 3 % au-dessus d'un support (un an de cours connus à la date de l'achat)"],
    ['breakout', "Achat dans les 20 séances suivant la cassure d'une résistance (cours connus à la date de l'achat)"],
    ['rsiLow', "Achat avec un RSI 14 jours sous 30 (survente, lissage de Wilder, à la date de l'achat)"],
    ['macdBull', "Achat avec le MACD au-dessus de sa ligne de signal (élan haussier, à la date de l'achat)"],
  ];
  /** Actionnariat : part détenue par les dirigeants et leurs proches (0 à 1) et flottant, d'après Yahoo. */
  ES.ownership = function (fund) {
    var f = fund || {},
      ins = +f.insidersPct,
      fl = +f.floatShares,
      so = +f.sharesOut;
    var o = {
      insidersPct: Number.isFinite(ins) && ins >= 0 && ins <= 1 ? ins * 100 : null,
      floatPct:
        Number.isFinite(fl) && Number.isFinite(so) && so > 0 && fl > 0 && fl <= so * 1.01
          ? Math.min(100, (fl / so) * 100)
          : null,
    };
    o.controlled = o.insidersPct != null ? o.insidersPct >= 30 : undefined;
    o.lowFloat = o.floatPct != null ? o.floatPct < 40 : undefined;
    return o;
  };
  /** Écart de moyennes entre deux groupes, en nombre d'erreurs types (test de Welch) ; null si moins de 2 cas d'un côté. */
  ES.welchT = function (a, b) {
    if (!a || !b || a.length < 2 || b.length < 2) return null;
    var ma = mean(a),
      mb = mean(b),
      v = function (x, m) {
        return (
          x.reduce(function (s, y) {
            return s + (y - m) * (y - m);
          }, 0) /
          (x.length - 1)
        );
      };
    var se = Math.sqrt(v(a, ma) / a.length + v(b, mb) / b.length);
    return se > 0 ? (ma - mb) / se : null;
  };
  ES.observeStats = function (samples, cfg) {
    var L = cfg.learning,
      ok = (samples || []).filter(function (s) {
        return s.excess != null && isFinite(s.excess);
      });
    return ES.OBSERVE_FEATURES.map(function (f) {
      var w = ok
        .filter(function (s) {
          return s.f[f[0]] === true;
        })
        .map(function (s) {
          return s.excess * 100;
        });
      var wo = ok
        .filter(function (s) {
          return s.f[f[0]] === false;
        })
        .map(function (s) {
          return s.excess * 100;
        });
      var t = ES.welchT(w, wo);
      var st = {
        feature: f[0],
        label: f[1],
        nWith: w.length,
        nWithout: wo.length,
        meanWith: w.length ? mean(w) : null,
        meanWithout: wo.length ? mean(wo) : null,
        t: t == null ? null : +t.toFixed(2),
      };
      st.action =
        w.length < L.minCases || wo.length < L.minCases
          ? 'en observation (' + w.length + ' / ' + L.minCases + ' cas)'
          : st.t != null && st.t >= L.minT
            ? "apporte un avantage net : candidat à l'entrée dans le score (revue de janvier)"
            : st.t != null && st.t <= -L.minT
              ? 'pénalisant sur nos données'
              : "pas d'écart net pour l'instant";
      return st;
    });
  };
  /**
   * Repère historique : situe une note par rapport aux sélections passées rejouées (meilleurs dossiers de chaque semaine).
   * hist : notes des dossiers sélectionnés les semaines précédentes ; weekBest : meilleure note de chaque semaine.
   */
  ES.historicRank = function (note, hist) {
    var h = (hist || []).filter(function (x) {
      return x != null;
    });
    if (h.length < 10) return { key: 'na', label: 'repère historique en construction', pct: null };
    var below = h.filter(function (x) {
        return x < note;
      }).length,
      eq = h.filter(function (x) {
        return x === note;
      }).length;
    var pct = Math.round(((below + eq / 2) / h.length) * 100);
    if (pct >= 90)
      return {
        key: 'rare',
        icon: '🟢',
        label: 'remarquable : parmi les 10 % meilleurs dossiers des sélections passées',
        short: 'Remarquable',
        pct: pct,
      };
    if (pct >= 60)
      return {
        key: 'good',
        icon: '🟡',
        label: 'bon dossier : au-dessus de la moyenne des sélections passées',
        short: 'Bon',
        pct: pct,
      };
    return {
      key: 'wait',
      icon: '⚪',
      label: 'ordinaire : sous la moyenne des sélections passées, rien ne presse',
      short: 'Ordinaire',
      pct: pct,
    };
  };
  ES.weekVerdict = function (items, weekBest) {
    var notes = (items || [])
      .map(function (x) {
        return x.note;
      })
      .filter(function (x) {
        return x != null;
      });
    var wb = (weekBest || []).filter(function (x) {
      return x != null;
    });
    if (!notes.length) return { key: 'empty', text: 'Aucun dossier cette semaine : rien à faire.' };
    if (wb.length < 6)
      return {
        key: 'na',
        text:
          'Repère historique en construction (' +
          wb.length +
          ' semaine' +
          (wb.length > 1 ? 's' : '') +
          ' rejouée' +
          (wb.length > 1 ? 's' : '') +
          ').',
      };
    var best = Math.max.apply(null, notes),
      rk = {
        pct: Math.round(
          ((wb.filter(function (x) {
            return x < best;
          }).length +
            wb.filter(function (x) {
              return x === best;
            }).length /
              2) /
            wb.length) *
            100
        ),
      };
    var rare = items.filter(function (x) {
      return x.hist && x.hist.key === 'rare';
    }).length;
    if (rk.pct >= 80)
      return {
        key: 'strong',
        icon: '🟢',
        text:
          'Semaine exceptionnelle : le signal le plus fort de la semaine dépasse celui de ' +
          rk.pct +
          ' % des ' +
          wb.length +
          " semaines précédentes. Une semaine qui mérite un examen attentif des dossiers ; la force du signal n'est pas une promesse de gain.",
      };
    if (rk.pct >= 40)
      return {
        key: 'normal',
        icon: '🟡',
        text:
          'Semaine dans la moyenne (' +
          rk.pct +
          'e centile sur ' +
          wb.length +
          ' semaines)' +
          (rare ? ' ; ' + rare + ' dossier' + (rare > 1 ? 's' : '') + ' remarquable' + (rare > 1 ? 's' : '') : '') +
          ". Rien d'urgent : une meilleure occasion peut venir.",
      };
    return {
      key: 'weak',
      icon: '⚪',
      text:
        'Semaine faible (' +
        rk.pct +
        'e centile sur ' +
        wb.length +
        ' semaines) : mieux vaut attendre les prochaines sélections.',
    };
  };
  /** Achats retenus par la méthode, partout la même règle : volontaires, au prix du marché, déclarés à temps, significatifs. */
  ES.countedBuys = function (list, refs, cfg) {
    var late = function (t) {
      return t.pubDate && t.txDate ? ES.daysBetween(t.txDate, t.pubDate) > cfg.insiders.maxFilingLagDays : false;
    };
    return ES.significantBuys(
      ES.activeTx(list).filter(function (t) {
        return ES.isVoluntaryBuy(t, cfg) && !(refs && refs[t.id] && refs[t.id].belowMarket) && !late(t);
      }),
      cfg
    ).kept;
  };
  ES.isVoluntaryBuy = function (t, cfg) {
    return t.type === 'achat' && !(cfg.insiders.excludePlanned && t.planned === true) && !ES.excludedEntity(t, cfg);
  };
  /** Nombre maximal d'acheteurs indépendants distincts dans une fenêtre glissante de N jours (dates de transaction). */
  ES.clusterInfo = function (buys, days) {
    var pts = buys
      .map(function (t) {
        return { d: t.txDate, k: ES.buyerKey(t) };
      })
      .filter(function (p) {
        return p.k;
      })
      .sort(function (a, b) {
        return a.d < b.d ? -1 : 1;
      });
    var best = { count: 0, from: null, to: null, buyers: [] };
    for (var i = 0; i < pts.length; i++) {
      var end = ES.addDays(pts[i].d, days - 1),
        set = {},
        lastD = pts[i].d;
      for (var j = i; j < pts.length && pts[j].d <= end; j++) {
        set[pts[j].k] = pts[j].d;
        lastD = pts[j].d;
      }
      var n = Object.keys(set).length;
      if (n > best.count) best = { count: n, from: pts[i].d, to: lastD, buyers: Object.keys(set) };
    }
    return best;
  };
  /** Taux de change : unités de devise pour 1 euro (ex. SEK ≈ 11). Fixés à chaque calcul d'après les cours du soir. */
  ES.FX = {};
  ES.setFx = function (m) {
    ES.FX = {};
    if (m && typeof m === 'object')
      Object.keys(m).forEach(function (k) {
        var v = +m[k];
        if (Number.isFinite(v) && v > 0) ES.FX[k] = v;
      });
  };
  ES.toEur = function (amount, currency) {
    if (amount == null || !isFinite(amount)) return null;
    if (currency === 'EUR') return amount;
    var r = currency && ES.FX[currency];
    return r ? amount / r : null;
  };

  /* =============================== Score =============================== */
  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }
  /**
   * ctx: { inst, tx[], events{buybacks[], results[]}, refs{txId: priceRefs}, cfg, today }
   * Retour : familles détaillées, total, blocages, événements contributifs.
   */
  ES.score = function (ctx) {
    var cfg = ctx.cfg,
      W = cfg.weights,
      today = ctx.today,
      from = ES.windowStart(today, cfg.insiders.windowMonths);
    var fam = {},
      contributing = [];
    function F(key, label) {
      fam[key] = { key: key, label: label, items: [], raw: 0, points: 0, cap: W[key].cap };
      return fam[key];
    }
    function add(f, label, pts, ev) {
      f.items.push({ label: label, points: pts });
      f.raw += pts;
      if (ev) contributing.push(ev);
    }

    // --- Initiés
    var fi = F('insiders', 'Initiés'),
      wi = W.insiders;
    var inWin = ES.activeTx(ctx.tx).filter(function (t) {
      return ES.availDate(t) >= from && ES.availDate(t) <= today;
    });
    var belowMkt = function (t) {
      var r = ctx.refs && ctx.refs[t.id];
      return !!(r && r.belowMarket);
    };
    var lateDays = function (t) {
      return t.pubDate && t.txDate ? ES.daysBetween(t.txDate, t.pubDate) : 0;
    };
    var cand = inWin.filter(function (t) {
      return ES.isVoluntaryBuy(t, cfg);
    });
    var sig = ES.significantBuys(
      cand.filter(function (t) {
        return !belowMkt(t) && lateDays(t) <= cfg.insiders.maxFilingLagDays;
      }),
      cfg
    );
    var buys = sig.kept,
      nSmall = sig.small.length;
    var nBelow = cand.filter(belowMkt).length,
      nLate = cand.filter(function (t) {
        return !belowMkt(t) && lateDays(t) > cfg.insiders.maxFilingLagDays;
      }).length;
    var sells = inWin.filter(function (t) {
      return t.type === 'vente';
    });
    var corpBuys = inWin.filter(function (t) {
      return t.type === 'achat' && ES.excludedEntity(t, cfg);
    }).length;
    var holdBuys = buys.filter(function (t) {
      return t.associated && ES.isLegalEntity(t.person, t.issuer);
    }).length;
    var buyEur = 0,
      buyUnknown = 0,
      discount = null,
      panic = null,
      clusterOut = null;
    buys.forEach(function (t) {
      var e = ES.toEur(t.amount, t.currency);
      if (e == null) buyUnknown++;
      else buyEur += e;
    });
    var sellEur = sells.reduce(function (s, t) {
      return s + (ES.toEur(t.amount, t.currency) || 0);
    }, 0);
    if (buys.length) {
      add(fi, buys.length + ' achat(s) volontaire(s) publiés depuis le ' + from, wi.anyBuy);
      buys.forEach(function (t) {
        contributing.push({ id: 'tx:' + t.id, date: ES.availDate(t), kind: 'initie', ambiguous: false });
      });
      if (buyEur >= cfg.insiders.bigAmountEur)
        add(fi, 'montant cumulé ' + fmtEur(buyEur) + ' ≥ ' + fmtEur(cfg.insiders.bigAmountEur), wi.amountBig);
      if (buyUnknown) add(fi, buyUnknown + ' achat(s) au montant en euros inconnu : non comptés dans le montant', 0);
      var cl = ES.clusterInfo(buys, cfg.insiders.clusterWindowDays);
      if (cl.count >= 2) {
        // Regroupement des achats du cluster : un acheteur = une ligne (proches rattachés à leur dirigeant)
        var inCl = buys.filter(function (t) {
            return t.txDate >= cl.from && t.txDate <= cl.to && ES.buyerKey(t);
          }),
          per = {};
        inCl.forEach(function (t) {
          var k = ES.buyerKey(t),
            p = (per[k] = per[k] || {
              name: t.associated ? t.linkedTo || t.person : t.person,
              role: t.associated ? null : t.role,
              ceo: false,
              eur: 0,
              n: 0,
              dates: {},
            });
          if (!t.associated) {
            p.name = t.person;
            p.role = t.role;
          }
          p.ceo = p.ceo || !!(t.ceo || t.cfo);
          p.eur += ES.toEur(t.amount, t.currency) || 0;
          p.n++;
          p.dates[t.txDate] = 1;
        });
        var buyers = Object.keys(per)
          .map(function (k) {
            return per[k];
          })
          .sort(function (a, b) {
            return b.eur - a.eur;
          });
        var total = buyers.reduce(function (x, b) {
            return x + b.eur;
          }, 0),
          amts = buyers
            .map(function (b) {
              return b.eur;
            })
            .filter(function (v) {
              return v > 0;
            });
        var spanDays = ES.daysBetween(cl.from, cl.to),
          m = amts.length
            ? amts.reduce(function (x, y) {
                return x + y;
              }, 0) / amts.length
            : 0;
        var cv =
          amts.length > 2 && m > 0
            ? Math.sqrt(
                amts.reduce(function (x, y) {
                  return x + (y - m) * (y - m);
                }, 0) / amts.length
              ) / m
            : null;
        // Tous le même jour (ou presque) avec des montants proches : souvent un programme collectif organisé plutôt que des convictions indépendantes
        var coordinated = buyers.length >= cfg.insiders.clusterMinBuyers && spanDays <= 2 && cv != null && cv < 0.35;
        clusterOut = {
          count: cl.count,
          from: cl.from,
          to: cl.to,
          totalEur: total,
          buyers: buyers.map(function (b) {
            return { name: b.name, role: b.role, ceo: b.ceo, eur: b.eur, n: b.n };
          }),
          coordinated: coordinated,
        };
        var names =
          buyers
            .slice(0, 4)
            .map(function (b) {
              return (b.name || '?') + (b.ceo ? ' (DG/DAF)' : '');
            })
            .join(', ') + (buyers.length > 4 ? ' et ' + (buyers.length - 4) + ' autre(s)' : '');
        if (cl.count >= cfg.insiders.clusterMinBuyers)
          add(
            fi,
            'cluster : ' +
              cl.count +
              ' dirigeants indépendants entre le ' +
              cl.from +
              ' et le ' +
              cl.to +
              (total ? ' (' + fmtEur(total) + ' au total)' : '') +
              ' : ' +
              names,
            wi.cluster
          );
        else add(fi, '2 dirigeants indépendants sur ' + cfg.insiders.clusterWindowDays + ' jours : ' + names, wi.pair);
        if (coordinated)
          add(
            fi,
            'achats groupés sur ' +
              (spanDays + 1) +
              " jour(s) avec des montants proches : possible programme collectif organisé par la société, signal moins fort qu'il n'y paraît",
            wi.coordinatedCluster
          );
      }
      var unattached = buys.filter(function (t) {
        return t.associated && !t.linkedTo;
      }).length;
      if (unattached)
        add(
          fi,
          unattached + ' achat(s) de personnes liées sans dirigeant identifié : exclus du comptage des acheteurs',
          0
        );
      if (
        buys.some(function (t) {
          return t.ceo || t.cfo;
        })
      )
        add(fi, 'achat du directeur général ou du directeur financier', wi.ceoCfo);
      per = {};
      buys.forEach(function (t) {
        var k = ES.buyerKey(t);
        if (k) (per[k] = per[k] || {})[t.txDate] = 1;
      });
      if (
        Object.keys(per).some(function (k) {
          return Object.keys(per[k]).length >= 2;
        })
      )
        add(fi, 'achats répétés par un même dirigeant (dates distinctes)', wi.repeat);
      buys.forEach(function (t) {
        var r = ctx.refs && ctx.refs[t.id],
          a = r && r.atPurchase;
        if (!a || a.paidVsHigh52Pct == null || r.outOfRange) return; // prix payé incohérent avec les cours (mauvaise cotation, devise, opération sur titres)
        var d = -a.paidVsHigh52Pct;
        if (!discount || d > discount.pct)
          discount = {
            pct: d,
            pos52: a.paidPos52,
            high52: a.ex52 && a.ex52.high,
            high52Date: a.ex52 && a.ex52.highDate,
            paid: r.paidAdj,
            date: t.txDate,
            person: t.person,
            ceo: t.ceo || t.cfo,
            amount: t.amount,
            currency: t.currency,
            id: t.id,
            full52: a.full52,
          };
      });
      if (discount && discount.pct >= wi.discountBigPct)
        add(
          fi,
          'prix payé ' +
            Math.round(discount.pct) +
            ' % sous le plus haut 52 semaines (' +
            discount.date +
            ')' +
            (discount.pos52 != null && discount.pos52 <= cfg.insiders.nearLowPct ? ', près du plus bas' : ''),
          wi.discountBig
        );
      else if (discount && discount.pct >= wi.discountMediumPct)
        add(
          fi,
          'prix payé ' + Math.round(discount.pct) + ' % sous le plus haut 52 semaines (' + discount.date + ')',
          wi.discountMedium
        );
      buys.forEach(function (t) {
        var r = ctx.refs && ctx.refs[t.id],
          a = r && !r.outOfRange && r.atPurchase;
        if (a && ES.isPanic(a, wi) && !panic) panic = { date: t.txDate, drop10: a.drop10, rsi14: a.rsi14 };
      });
      if (panic)
        add(
          fi,
          'achat pendant une vente panique (' +
            [
              panic.drop10 != null && panic.drop10 <= -wi.panicDropPct
                ? 'chute de ' + Math.round(-panic.drop10) + ' % en 10 séances'
                : null,
              panic.rsi14 != null && panic.rsi14 <= wi.panicRsi ? 'RSI ' + Math.round(panic.rsi14) : null,
            ]
              .filter(Boolean)
              .join(', ') +
            ', le ' +
            panic.date +
            ')',
          wi.panicBuy
        );
      // « achat près du plus bas » : fusionné dans la décote (les deux mesuraient presque la même chose)
    }
    if (sells.length) {
      if (sellEur > buyEur && sellEur > 0)
        add(fi, "ventes d'initiés (" + fmtEur(sellEur) + ') supérieures aux achats', wi.netSeller);
      if (
        sells.some(function (t) {
          return t.ceo || t.cfo;
        })
      )
        add(fi, 'vente du directeur général ou du directeur financier', wi.ceoCfoSale);
    }
    if (nSmall)
      add(
        fi,
        nSmall +
          ' petit(s) achat(s) (moins de ' +
          fmtEur(cfg.insiders.minBuyerEur) +
          ' investis par le dirigeant sur ' +
          cfg.insiders.clusterWindowDays +
          ' jours) : ignorés',
        0
      );
    if (nBelow)
      add(
        fi,
        nBelow + " achat(s) à un prix très inférieur au cours du jour (exercice d'options, plan, livraison) : exclus",
        0
      );
    if (nLate)
      add(
        fi,
        nLate +
          ' achat(s) déclaré(s) plus de ' +
          cfg.insiders.maxFilingLagDays +
          " jours après l'opération : information ancienne, exclus",
        0
      );
    if (corpBuys)
      add(
        fi,
        corpBuys +
          " achat(s) par une société qui n'est pas la holding d'un dirigeant (fonds, investisseur, émetteur) : exclus",
        0
      );
    if (holdBuys)
      add(fi, holdBuys + " achat(s) via la holding personnelle d'un dirigeant : comptés comme les siens", 0);
    var nonVol = inWin.filter(function (t) {
      return (
        [
          'attribution',
          'option',
          'souscription',
          'transfert',
          'don',
          'nantissement',
          'dividende',
          'instrument',
          'autre_nv',
        ].indexOf(t.type) > -1
      );
    }).length;
    if (nonVol)
      add(fi, nonVol + ' opération(s) non volontaire(s) (attributions, options, souscriptions…) : ignorées', 0);
    var ambiguous = inWin.filter(function (t) {
      return t.type === 'inconnu' || t.type === 'autre';
    });
    if (ambiguous.length) add(fi, ambiguous.length + ' déclaration(s) ambiguë(s) : à vérifier manuellement', 0);

    // --- Rachats
    var fb = F('buyback', "Rachats d'actions"),
      wb = W.buyback;
    var bbs = ((ctx.events && ctx.events.buybacks) || []).filter(function (e) {
      return e.date >= from && e.date <= today;
    });
    var conf = bbs.filter(function (e) {
      return e.confirmed;
    });
    cand = bbs.filter(function (e) {
      return !e.confirmed;
    });
    var ann = conf.filter(function (e) {
      return e.stage === 'annonce' || e.stage === 'debut';
    });
    if (ann.length) {
      add(fb, 'programme de rachat annoncé (' + ann[ann.length - 1].date + ')', wb.announced, {
        id: 'bb:' + ann[ann.length - 1].id,
        date: ann[ann.length - 1].date,
        kind: 'rachat',
      });
      if (
        ann.some(function (e) {
          return e.pctCapital != null && e.pctCapital >= wb.largeSizePct;
        })
      )
        add(fb, 'taille ≥ ' + wb.largeSizePct + ' % du capital', wb.largeSize);
    }
    var exe = conf.filter(function (e) {
      return e.stage === 'execution';
    });
    if (exe.length)
      add(fb, 'rachats effectivement exécutés (' + exe[exe.length - 1].date + ')', wb.executing, {
        id: 'bb:' + exe[exe.length - 1].id,
        date: exe[exe.length - 1].date,
        kind: 'rachat',
      });
    if (
      conf.some(function (e) {
        return e.stage === 'autorisation_ag';
      }) &&
      !ann.length
    )
      add(fb, "autorisation d'assemblée seule (routine, non comptée)", 0);
    if (
      conf.some(function (e) {
        return e.stage === 'suspension' || e.stage === 'annulation';
      })
    )
      add(fb, 'programme suspendu ou annulé', wb.suspended);
    if (cand.length) add(fb, cand.length + ' mention(s) non confirmée(s) : candidat à vérifier', 0);

    // --- Résultats
    var fr = F('results', 'Résultats et perspectives'),
      wr = W.results;
    var res = ((ctx.events && ctx.events.results) || [])
      .filter(function (e) {
        return e.pubDate >= from && e.pubDate <= today;
      })
      .sort(function (a, b) {
        return a.pubDate < b.pubDate ? -1 : 1;
      });
    var lastRes = res[res.length - 1];
    if (lastRes) {
      var ev = { id: 'res:' + lastRes.id, date: lastRes.pubDate, kind: 'resultats' },
        used = false;
      var consOk = lastRes.consensusDate && lastRes.consensusDate < lastRes.pubDate && lastRes.comparable === true;
      if (!consOk)
        add(
          fr,
          'consensus non validé (antériorité ou comparabilité) : surprise non comptée, validation manuelle requise',
          0
        );
      else {
        var eps = ES.surprise(lastRes.epsActual, lastRes.epsConsensus),
          rev = ES.surprise(lastRes.revActual, lastRes.revConsensus);
        if (eps != null) {
          if (eps >= wr.epsStrongPct) {
            add(fr, 'BPA supérieur au consensus de ' + eps.toFixed(1) + ' %', wr.epsStrong);
            used = true;
          } else if (eps >= wr.epsMildPct) {
            add(fr, 'BPA supérieur au consensus de ' + eps.toFixed(1) + ' %', wr.epsMild);
            used = true;
          } else if (eps < 0) add(fr, 'BPA inférieur au consensus de ' + Math.abs(eps).toFixed(1) + ' %', wr.epsMiss);
        }
        if (rev != null) {
          if (rev >= wr.revStrongPct) {
            add(fr, "chiffre d'affaires supérieur au consensus de " + rev.toFixed(1) + ' %', wr.revStrong);
            used = true;
          } else if (rev > wr.revMildPct) {
            add(fr, "chiffre d'affaires supérieur au consensus de " + rev.toFixed(1) + ' %', wr.revMild);
            used = true;
          }
        }
      }
      if (lastRes.guidance === 'relevee') {
        add(fr, 'perspectives relevées', wr.guidanceRaised);
        used = true;
      } else if (lastRes.guidance === 'abaissee') add(fr, 'perspectives abaissées', wr.guidanceLowered);
      else if (lastRes.guidance === 'maintenue') add(fr, 'perspectives maintenues', 0);
      if (used) contributing.push(ev);
    }

    // --- Confirmation de marché
    var fm = F('market', 'Confirmation de marché'),
      wm = W.market,
      s = ctx.inst.stats || {};
    if (s.sessions) {
      var firstBuy = buys.length
        ? buys
            .map(function (t) {
              return t.txDate;
            })
            .sort()[0]
        : null;
      if (s.sma50 && s.sma200 && s.sma50 > s.sma200) {
        add(fm, 'tendance de fond haussière (MM50 au-dessus de la MM200)', wm.trend);
        if (firstBuy && s.goldenCrossDate && s.goldenCrossDate >= firstBuy)
          add(
            fm,
            'croisement survenu le ' + s.goldenCrossDate + ", après l'achat d'un dirigeant (" + firstBuy + ')',
            wm.goldenCrossAfterBuy
          );
      }
      if (s.volRatio5_60 != null && s.volRatio5_60 >= wm.volumeRatio && s.ret1m > 0)
        add(fm, 'volumes 5 j = ' + s.volRatio5_60.toFixed(1) + '× la moyenne 60 j, en hausse', wm.volume);
      // performance 3 mois : fusionnée dans la force relative 6 mois
      if (s.adv20Eur != null && s.adv20Eur >= wm.liquidityEur)
        add(fm, 'liquidité ' + fmtEur(s.adv20Eur) + '/jour', wm.liquidity);
      if (s.rel6m != null && isFinite(s.rel6m)) {
        if (s.rel6m >= wm.relStrengthPts)
          add(
            fm,
            'plus fort que le marché européen sur 6 mois (' +
              (s.rel6m > 0 ? '+' : '') +
              s.rel6m.toFixed(0) +
              ' points, hors dernier mois)',
            wm.relStrength
          );
        else if (s.rel6m <= -wm.relWeakPts)
          add(fm, 'nettement plus faible que le marché européen sur 6 mois (' + s.rel6m.toFixed(0) + ' points)', 0);
      }
      if (s.marketAbove200 === false)
        add(fm, 'marché européen sous sa moyenne 200 séances : environnement baissier, prudence', 0);
      // Leçon Rheinmetall 2026 : un dirigeant qui achète en pleine baisse n'indique pas le point bas
      var knife =
        cfg.insiders.fallingKnifeNote &&
        buys.length &&
        s.sma50 &&
        s.sma200 &&
        s.lastCloseAdj < s.sma50 &&
        s.lastCloseAdj < s.sma200;
      if (knife)
        add(
          fm,
          'cours en repli (passé sous ses moyennes 50 et 200 séances) : un achat de dirigeant ne marque pas forcément le point bas, entrer en plusieurs fois',
          0
        );
    }

    total = 0;
    var families = 0;
    Object.keys(fam).forEach(function (k) {
      var f = fam[k];
      f.points = clamp(f.raw, W[k].floor || 0, W[k].cap);
      total += f.points;
      f.capped = f.raw > W[k].cap;
    });
    ['insiders', 'buyback', 'results'].forEach(function (k) {
      if (fam[k].points > 0) families++;
    });
    var marketFamily = fam.market.points > 0;
    total = clamp(Math.round(total), 0, 100);
    contributing.sort(function (a, b) {
      return a.date < b.date ? 1 : -1;
    });
    // Libellés affichés : dates à la française, « entre le X et le X » → « le X »
    Object.keys(fam).forEach(function (k) {
      fam[k].items.forEach(function (it) {
        it.label = ES.frText(it.label);
      });
    });
    return {
      version: cfg.scoringVersion,
      total: total,
      families: fam,
      eventFamilies: families,
      independentFamilies: families + (marketFamily ? 1 : 0),
      contributing: contributing,
      lastEventDate: contributing.length ? contributing[0].date : null,
      ambiguousCount: ambiguous.length,
      windowFrom: from,
      txInWindow: inWin,
      buys: buys,
      sells: sells,
      buyEur: buyEur,
      sellEur: sellEur,
      discount: discount,
      fallingKnife: !!(buys.length && s.sma50 && s.sma200 && s.lastCloseAdj < s.sma50 && s.lastCloseAdj < s.sma200),
      panicBuy: panic,
      cluster: clusterOut,
      trendUp: !!(s.sma50 && s.sma200 && s.sma50 > s.sma200),
      marketDown: s.marketAbove200 === false,
      rel6m: s.rel6m != null ? s.rel6m : null,
      goldenCrossAfterBuy: !!(
        buys.length &&
        s.sma50 > s.sma200 &&
        s.goldenCrossDate &&
        s.goldenCrossDate >=
          buys
            .map(function (t) {
              return t.txDate;
            })
            .sort()[0]
      ),
    };
  };
  ES.surprise = function (actual, consensus) {
    // consensus quasi nul (moins d'un centime par action) : un pourcentage n'a pas de sens (±19 900 % affichés avant le 22/10/2026)
    if (actual == null || consensus == null || !(Math.abs(consensus) >= 0.01)) return null;
    var s = ((actual - consensus) / Math.abs(consensus)) * 100;
    return Math.max(-500, Math.min(500, s));
  };

  /* ===================== Qualité et couverture ===================== */
  ES.quality = function (ctx) {
    var cfg = ctx.cfg,
      s = ctx.inst.stats || {},
      items = [],
      total = 0;
    function add(label, pts, max, ok) {
      items.push({ label: label, points: pts, max: max, ok: ok });
      total += pts;
    }
    var sess = s.sessions || 0;
    add(
      'Historique : ' + sess + ' séances (' + cfg.universe.minSessions + ' attendues)',
      Math.round(20 * Math.min(1, sess / cfg.universe.minSessions)),
      20,
      sess >= cfg.universe.minSessions
    );
    var fresh = sess && s.staleBusinessDays <= cfg.universe.maxStaleBusinessDays;
    add(
      fresh ? 'Cours à jour (' + s.lastDate + ')' : sess ? 'Cours périmé (' + s.lastDate + ')' : 'Aucun cours',
      fresh ? 20 : 0,
      20,
      !!fresh
    );
    var cov = ES.coverage(ctx.inst, ctx.sources, cfg, ctx.today);
    add(cov.label, cov.ok ? 20 : 0, 20, cov.ok);
    var tw = ctx.score ? ctx.score.txInWindow : [];
    if (tw.length) {
      var complete = tw.filter(function (t) {
        return t.price != null && (t.qty != null || t.amount != null) && (t.sourceUrl || t.hasSource) && t.pubDate;
      }).length;
      add(
        'Déclarations complètes (prix, taille, date de publication, lien) : ' + complete + '/' + tw.length,
        Math.round((15 * complete) / tw.length),
        15,
        complete === tw.length
      );
    } else add('Aucune déclaration dans la fenêtre (rien à contrôler)', 15, 15, true);
    var pea = ctx.inst.peaStatus;
    var peaOk = (pea === 'eligible' || pea === 'non_eligible') && ctx.inst.peaSource && ctx.inst.peaDate;
    add(
      peaOk
        ? 'Éligibilité PEA documentée (' + ctx.inst.peaSource + ', ' + ctx.inst.peaDate + ')'
        : 'Éligibilité PEA à vérifier',
      peaOk ? 10 : 0,
      10,
      !!peaOk
    );
    var res = ((ctx.events && ctx.events.results) || []).filter(function (e) {
      return e.pubDate >= ES.addMonths(ctx.today, -4);
    });
    var valid = res.filter(function (e) {
      return e.comparable === true && e.consensusDate && e.consensusDate < e.pubDate;
    });
    add(
      valid.length
        ? 'Résultats récents avec consensus validé'
        : res.length
          ? 'Résultats récents sans consensus validé'
          : 'Aucun résultat récent renseigné',
      valid.length ? 15 : res.length ? 7 : 0,
      15,
      valid.length > 0
    );
    return { total: total, items: items, coverage: cov };
  };
  /** Couverture des déclarations d'initiés pour le pays de domiciliation de l'émetteur. */
  ES.coverage = function (inst, sources, cfg, today) {
    var home = inst.country && cfg.sources.registryByCountry[inst.country];
    if (inst.registry && home && home !== inst.registry) {
      // ex. société allemande dont les déclarations viennent de l'AMF : la BaFin doit aussi être à jour
      var a = ES.coverage(Object.assign({}, inst, { registry: null }), sources, cfg, today);
      if (!a.ok) return a;
    }
    var country = inst.country,
      reg = inst.registry || cfg.sources.registryByCountry[country];
    if (inst.registry) {
      var rs = sources && sources[inst.registry];
      if (!rs || rs.status === 'echec' || !rs.lastSuccess)
        return { ok: false, label: 'Registre ' + inst.registry + ' : collecte en échec ou jamais réussie' };
      if (rs.status === 'absent')
        return {
          ok: false,
          label: 'Registre ' + inst.registry + ' : source non configurée' + (rs.note ? ' (' + rs.note + ')' : ''),
        };
      if (rs.status === 'partiel')
        return {
          ok: false,
          label: 'Registre ' + inst.registry + ' : collecte partielle' + (rs.note ? ' (' + rs.note + ')' : ''),
        };
      var rage = ES.daysBetween(rs.lastSuccess, today);
      if (rage > cfg.sources.maxRegistryAgeDays)
        return {
          ok: false,
          label: 'Registre ' + inst.registry + ' : dernière collecte réussie il y a ' + rage + ' jours',
        };
      return {
        ok: true,
        label:
          'Déclarations collectées via ' +
          inst.registry +
          (rs.via ? ' (' + rs.via + ')' : '') +
          ' le ' +
          rs.lastSuccess,
        source: inst.registry,
      };
    }
    if (!country) return { ok: false, label: 'Pays de domiciliation inconnu : registre compétent indéterminé' };
    var cands = [];
    if (reg) cands.push(reg);
    if (cfg.sources.acceptAggregatorsAsCoverage) cands.push('Duceus');
    var best = null;
    cands.forEach(function (n) {
      var src = sources && sources[n];
      if (!src || src.status === 'echec' || !src.lastSuccess) return;
      var cov = src.countries ? src.countries.indexOf(country) > -1 : n === reg;
      if (!cov) return;
      var age = ES.daysBetween(src.lastSuccess, today);
      if (age <= cfg.sources.maxRegistryAgeDays && (!best || src.lastSuccess > best.lastSuccess))
        best = { name: n, lastSuccess: src.lastSuccess, age: age };
    });
    if (!reg && !best)
      return {
        ok: false,
        label:
          'Déclarations des dirigeants non suivies pour ce pays (' + country + ') : aucune source gratuite exploitable',
        untracked: true,
      };
    if (!best)
      return {
        ok: false,
        label:
          'Couverture des initiés ' +
          country +
          ' non à jour (' +
          (reg || 'registre non défini') +
          ' : aucune collecte réussie depuis ' +
          cfg.sources.maxRegistryAgeDays +
          ' jours)',
      };
    return {
      ok: true,
      label: 'Initiés ' + country + ' collectés via ' + best.name + ' le ' + best.lastSuccess,
      source: best.name,
    };
  };

  /* ================= Sentiment et surchauffe (expérimental) ================= */
  ES.overheat = function (inst, cfg) {
    var s = inst.stats || {},
      o = cfg.overheat,
      items = [],
      total = 0;
    function add(l, p) {
      items.push({ label: l, points: p });
      total += p;
    }
    if (s.rsi14 != null) {
      if (s.rsi14 >= o.rsiExtreme) add('RSI 14 = ' + Math.round(s.rsi14) + ' (extrême)', 35);
      else if (s.rsi14 >= o.rsiHigh) add('RSI 14 = ' + Math.round(s.rsi14), 25);
    }
    if (s.distSma50 != null && s.distSma50 >= o.distSma50Pct)
      add('cours ' + Math.round(s.distSma50) + ' % au-dessus de la moyenne 50 séances', 20);
    if (s.ret1m != null && s.ret1m >= o.ret1mPct) add('hausse de ' + Math.round(s.ret1m) + ' % en un mois', 20);
    if (s.upVolumeSpike) add('séance de hausse avec volume > 3× la moyenne', 15);
    if (inst.shorts)
      add(
        'positions vendeuses publiées : ' +
          String(inst.shorts.totalPct).replace('.', ',') +
          ' % du capital (' +
          inst.shorts.holders +
          ' fonds), information non notée',
        0
      );
    if (inst.revision30d != null && isFinite(inst.revision30d))
      add(
        'révision du BPA annuel estimé par les analystes sur 30 jours : ' +
          (inst.revision30d > 0 ? '+' : '') +
          inst.revision30d.toFixed(1) +
          ' % (information, non notée)',
        0
      );
    var unavailable = [
      'recherches Google (non accessibles)',
      'tonalité des actualités (non mesurée)',
      'flux institutionnels (non observables de façon fiable)',
    ].concat(inst.revision30d == null ? ["révisions d'analystes (non disponibles pour ce titre)"] : []);
    return { total: Math.min(100, total), items: items, unavailable: unavailable, experimental: true };
  };

  /* ============================ Alertes ============================ */
  /**
   * Décision d'envoi. Toutes les conditions sont listées, réussies ou non.
   * sentEventIds : identifiants d'événements déjà inclus dans une alerte envoyée ou à l'état incertain.
   */
  ES.alertDecision = function (a) {
    var cfg = a.cfg,
      c = [],
      blocks = [];
    function cond(label, ok, blocking) {
      c.push({ label: label, ok: ok });
      if (!ok) blocks.push(label);
    }
    var uni = a.universe;
    cond(
      "Titre admissible dans l'univers" + (uni.status !== 'retenu' ? ' (' + uni.reasons.join(' ; ') + ')' : ''),
      uni.status === 'retenu'
    );
    if (cfg.pea.strict)
      cond(
        'Éligibilité PEA confirmée (mode strict)',
        a.inst.peaStatus === 'eligible' && !!a.inst.peaSource && !!a.inst.peaDate
      );
    cond(
      'Qualité des données ≥ ' + cfg.quality.minForAlert + ' (' + a.quality.total + ')',
      a.quality.total >= cfg.quality.minForAlert
    );
    cond('Couverture des initiés à jour pour le pays', a.quality.coverage.ok);
    cond('Score ≥ ' + cfg.alerts.minScore + ' (' + a.score.total + ')', a.score.total >= cfg.alerts.minScore);
    cond(
      'Au moins ' +
        cfg.alerts.minFamilies +
        ' familles de signaux indépendantes (' +
        a.score.independentFamilies +
        ", dont au moins une famille d'événement)",
      a.score.independentFamilies >= cfg.alerts.minFamilies && a.score.eventFamilies >= 1
    );
    var recentFrom = ES.addDays(a.today, -cfg.alerts.recentEventDays);
    cond(
      'Événement publié depuis le ' +
        recentFrom +
        (a.score.lastEventDate ? ' (dernier : ' + a.score.lastEventDate + ')' : ' (aucun)'),
      !!a.score.lastEventDate && a.score.lastEventDate >= recentFrom
    );
    cond('Aucune déclaration ambiguë dans la fenêtre', a.score.ambiguousCount === 0);
    var health = ES.financialHealth(a.inst.fund);
    if (cfg.alerts.blockFragile)
      cond(
        'Solidité financière non fragile' +
          (health.status === 'fragile'
            ? ' (' + health.reasons.join(' ; ') + ')'
            : health.status === 'inconnu'
              ? ' (données indisponibles : à vérifier)'
              : ''),
        health.status !== 'fragile'
      );
    if (cfg.overheat.blockAlertsAbove != null)
      cond('Surchauffe < ' + cfg.overheat.blockAlertsAbove, a.overheat.total < cfg.overheat.blockAlertsAbove);
    var ids = a.score.contributing.map(function (e) {
      return e.id;
    });
    var fresh = ids.filter(function (id) {
      return !(a.sentEventIds || {})[id];
    });
    cond('Information nouvelle, non encore signalée (' + fresh.length + ' événement(s) nouveau(x))', fresh.length > 0);
    var fp = ES.hash(a.inst.isin + '|' + ids.slice().sort().join(','));
    return {
      send: blocks.length === 0,
      conditions: c,
      blocking: blocks,
      fingerprint: fp,
      eventIds: ids,
      newEventIds: fresh,
    };
  };

  /* ========================= Validation statistique ========================= */
  /**
   * Étude d'événements point-in-time : entrée à l'ouverture (ou clôture) de la première séance
   * STRICTEMENT postérieure à la date de publication ; sortie à la clôture h séances plus tard.
   * events : [{isin, date, group}] ; series : {isin: {rows, splits}} ; bench : {rows, splits} | null
   */
  ES.forwardExcess = function (adj, benchAdj, benchIdx, date, h, cost) {
    var i = 0;
    while (i < adj.length && adj[i][0] <= date) i++;
    if (i >= adj.length || i + h >= adj.length || !benchAdj) return null;
    var j = i + h,
      entry = adj[i][1] != null ? adj[i][1] : adj[i][4];
    if (benchIdx[adj[i][0]] == null || benchIdx[adj[j][0]] == null) return null;
    var b0 = benchAdj[benchIdx[adj[i][0]]],
      b1 = benchAdj[benchIdx[adj[j][0]]];
    return adj[j][4] / entry - 1 - cost - (b1[4] / (b0[1] != null ? b0[1] : b0[4]) - 1);
  };
  /**
   * Auto-apprentissage encadré : chaque mois, chaque composante est comparée sur les résultats réels
   * (achats avec / sans la composante, rendement en excès à h séances). Un poids ne bouge que d'un pas,
   * seulement si l'écart est net (|t| ≥ minT) sur au moins minCases cas de chaque côté, et reste entre 0 et 2 fois sa valeur d'origine.
   */
  ES.LEARN_FEATURES = [
    ['discountBig', 'insiders', 'discountBig', 'Décote ≥ 40 %'],
    ['discountMedium', 'insiders', 'discountMedium', 'Décote 25 à 40 %'],
    ['panic', 'insiders', 'panicBuy', 'Achat dans la panique'],
    ['ceo', 'insiders', 'ceoCfo', 'Achat du DG ou du DAF'],
    ['cluster', 'insiders', 'cluster', 'Cluster de dirigeants'],
    ['trend', 'market', 'trend', 'Tendance de fond haussière (MM50 > MM200)'],
    ['relStrong', 'market', 'relStrength', 'Plus fort que le marché sur 6 mois'],
  ];
  /**
   * Auto-apprentissage mensuel, volontairement prudent (beaucoup de bruit, peu de cas) : une composante ne bouge que d'un pas,
   * dans les bornes 0 à 2 fois son poids d'origine, et seulement si l'écart mesuré est
   *  1. net : au moins minCases cas de chaque côté et |t| ≥ minT (2,7 : seuil corrigé pour 7 composantes testées chaque mois) ;
   *  2. stable : même sens sur la première et la seconde moitié de la période (un écart dû à un seul épisode de marché est écarté) ;
   *  3. nouveau : au moins minNew cas publiés depuis le dernier ajustement de la composante (jamais deux pas sur la même preuve) ;
   *  4. cohérent avec l'historique long quand il permet de le vérifier (opts.priors : sens établi sur des milliers d'achats).
   */
  ES.calibrate = function (samples, cfg, prev, today, opts) {
    opts = opts || {};
    var L = cfg.learning,
      month = today.slice(0, 7),
      base = ES.DEFAULT_CONFIG.weights,
      minNew = L.minNew != null ? L.minNew : 20;
    var out = {
      month: month,
      weights: JSON.parse(JSON.stringify((prev && prev.weights) || {})),
      log: ((prev && prev.log) || []).slice(-60),
      stats: [],
      changed: [],
      version: (prev && prev.version) || 0,
    };
    if (prev && prev.month === month) {
      out.stats = prev.stats || [];
      out.skipped = 'déjà calibré ce mois-ci';
      return out;
    }
    var ok = (samples || []).filter(function (s) {
      return s && s.f && s.excess != null && isFinite(s.excess);
    });
    var lastChange = {};
    out.log.forEach(function (e) {
      if (e && e.feature) lastChange[e.feature] = e.month;
    });
    var dated = ok
        .filter(function (s) {
          return typeof s.date === 'string';
        })
        .map(function (s) {
          return s.date;
        })
        .sort(),
      mid = dated.length === ok.length && dated.length ? dated[Math.floor(dated.length / 2)] : null;
    var split = function (list, fk, side) {
      return list
        .filter(function (s) {
          return s.f[fk] === side;
        })
        .map(function (s) {
          return s.excess * 100;
        });
    };
    ES.LEARN_FEATURES.forEach(function (f) {
      var w = split(ok, f[0], true),
        wo = split(ok, f[0], false),
        t = ES.welchT(w, wo);
      var st = {
        feature: f[0],
        label: f[3],
        nWith: w.length,
        nWithout: wo.length,
        meanWith: w.length ? mean(w) : null,
        meanWithout: wo.length ? mean(wo) : null,
        t: t,
        action: 'aucune',
      };
      var cur =
        out.weights[f[1]] && out.weights[f[1]][f[2]] != null ? out.weights[f[1]][f[2]] : cfg.weights[f[1]][f[2]];
      var orig = base[f[1]][f[2]],
        next = cur,
        dir = t == null ? 0 : t >= L.minT ? 1 : t <= -L.minT ? -1 : 0;
      if (w.length < L.minCases || wo.length < L.minCases)
        st.action = 'pas assez de cas (' + w.length + ' / ' + L.minCases + ' requis)';
      else if (!dir) st.action = 'écart non significatif';
      else {
        // stabilité : l'effet doit aller dans le même sens sur chaque moitié de la période
        var halves = mid
          ? [
              ok.filter(function (s) {
                return s.date < mid;
              }),
              ok.filter(function (s) {
                return s.date >= mid;
              }),
            ]
          : null;
        var eff = halves
          ? halves.map(function (h) {
              var a = split(h, f[0], true),
                b = split(h, f[0], false);
              return a.length >= 5 && b.length >= 5 ? mean(a) - mean(b) : null;
            })
          : null;
        var fresh = lastChange[f[0]]
          ? ok.filter(function (s) {
              return typeof s.date === 'string' && s.date.slice(0, 7) > lastChange[f[0]];
            }).length
          : Infinity;
        var prior = opts.priors && opts.priors[f[0]];
        if (eff && (eff[0] == null || eff[1] == null || eff[0] * dir <= 0 || eff[1] * dir <= 0))
          st.action = 'écart instable dans le temps (pas dans le même sens sur les deux moitiés de la période)';
        else if (fresh < minNew)
          st.action = 'pas assez de nouveaux cas depuis le dernier ajustement (' + fresh + ' / ' + minNew + ')';
        else if (prior && prior.sign && prior.sign !== dir)
          st.action = "contredit l'historique long (" + prior.text + ')';
        else next = dir > 0 ? Math.min(cur + L.maxStep, 2 * orig) : Math.max(cur - L.maxStep, 0);
        if (next === cur && st.action === 'aucune')
          st.action = dir > 0 ? "déjà au plafond (2 fois le poids d'origine)" : 'déjà à zéro';
      }
      if (next !== cur) {
        st.action = (next > cur ? 'hausse ' : 'baisse ') + cur + ' → ' + next;
        (out.weights[f[1]] = out.weights[f[1]] || {})[f[2]] = next;
        var e = {
          month: month,
          feature: f[0],
          label: f[3],
          from: cur,
          to: next,
          nWith: w.length,
          effect: +(st.meanWith - st.meanWithout).toFixed(2),
          t: +t.toFixed(2),
        };
        out.log.push(e);
        out.changed.push(e);
      }
      out.stats.push(st);
    });
    if (out.changed.length) out.version++;
    return out;
  };
  ES.eventStudy = function (events, series, bench, opts) {
    var cost = (opts.costRoundTripPct || 0) / 100,
      horizons = opts.horizons || [20, 60],
      oos = opts.oosStart || null;
    var benchAdj = bench ? ES.adjustedSeries(ES.normalizeSeries(bench.rows), bench.splits) : null;
    var benchIdx = {};
    if (benchAdj)
      benchAdj.forEach(function (r, i) {
        benchIdx[r[0]] = i;
      });
    // Second indice (STOXX Europe 600, plus représentatif d'un univers européen) et rendement médian du secteur sur la même période
    var b2 = opts.bench2 ? ES.adjustedSeries(ES.normalizeSeries(opts.bench2.rows), opts.bench2.splits) : null,
      b2Idx = {};
    if (b2)
      b2.forEach(function (r, i) {
        b2Idx[r[0]] = i;
      });
    var benchRet = function (B, I, d0, d1) {
      if (!B || I[d0] == null || I[d1] == null) return null;
      var x0 = B[I[d0]],
        x1 = B[I[d1]];
      return x1[4] / (x0[1] != null ? x0[1] : x0[4]) - 1;
    };
    var groups = {};
    events.forEach(function (ev) {
      var s = series[ev.isin];
      if (!s) return;
      var adj = ES.adjustedSeries(ES.normalizeSeries(s.rows), s.splits);
      var i = 0;
      while (i < adj.length && adj[i][0] <= ev.date) i++;
      if (i >= adj.length) return;
      var entry = adj[i][1] != null ? adj[i][1] : adj[i][4];
      horizons.forEach(function (h) {
        var j = i + h;
        if (j >= adj.length) return;
        var r = adj[j][4] / entry - 1 - cost,
          ex = null;
        if (benchAdj && benchIdx[adj[i][0]] != null && benchIdx[adj[j][0]] != null) {
          var b0 = benchAdj[benchIdx[adj[i][0]]],
            b1 = benchAdj[benchIdx[adj[j][0]]];
          ex = r - (b1[4] / (b0[1] != null ? b0[1] : b0[4]) - 1);
        }
        var sample = oos && ev.date >= oos ? 'hors échantillon' : 'échantillon';
        var k = ev.group + '|' + h + '|' + sample;
        var G = (groups[k] = groups[k] || {
          group: ev.group,
          horizon: h,
          sample: sample,
          rets: [],
          excess: [],
          ex2: [],
          exSec: [],
        });
        G.rets.push(r);
        if (ex != null) G.excess.push(ex);
        var r2 = benchRet(b2, b2Idx, adj[i][0], adj[j][0]);
        if (r2 != null) G.ex2.push(r - r2);
        var rs = opts.sectorRet ? opts.sectorRet(ev.isin, adj[i][0], adj[j][0]) : null;
        if (rs != null && isFinite(rs)) G.exSec.push(r - rs);
      });
    });
    return Object.keys(groups)
      .map(function (k) {
        var g = groups[k],
          s = g.rets.slice().sort(function (a, b) {
            return a - b;
          });
        var ex = g.excess.slice().sort(function (a, b) {
          return a - b;
        });
        return {
          group: g.group,
          horizon: g.horizon,
          sample: g.sample,
          n: s.length,
          mean: mean(s) * 100,
          median: s[Math.floor(s.length / 2)] * 100,
          hit:
            (s.filter(function (x) {
              return x > 0;
            }).length /
              s.length) *
            100,
          nExcess: ex.length,
          meanExcess: ex.length ? mean(ex) * 100 : null,
          hitExcess: ex.length
            ? (ex.filter(function (x) {
                return x > 0;
              }).length /
                ex.length) *
              100
            : null,
          nEx2: g.ex2.length,
          meanEx2: g.ex2.length ? mean(g.ex2) * 100 : null,
          hitEx2: g.ex2.length
            ? (g.ex2.filter(function (x) {
                return x > 0;
              }).length /
                g.ex2.length) *
              100
            : null,
          nSec: g.exSec.length,
          meanSec: g.exSec.length ? mean(g.exSec) * 100 : null,
          hitSec: g.exSec.length
            ? (g.exSec.filter(function (x) {
                return x > 0;
              }).length /
                g.exSec.length) *
              100
            : null,
        };
      })
      .sort(function (a, b) {
        return a.group + a.horizon + a.sample < b.group + b.horizon + b.sample ? -1 : 1;
      });
  };

  /* ============================ Email ============================ */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function pct(v) {
    return v == null ? 'n.d.' : (v > 0 ? '+' : '') + v.toFixed(1).replace('.', ',') + ' %';
  }
  function num2(v) {
    return v == null ? 'n.d.' : v.toFixed(2).replace('.', ',');
  }
  ES.fmtPct = pct;
  ES.esc = esc;
  ES.buildEmail = function (a) {
    var i = a.inst,
      s = a.score,
      subj =
        '[Euro Signal] ' +
        ES.stars(s.total, a.cfg || ES.DEFAULT_CONFIG).text +
        ' ' +
        (i.name || i.isin) +
        ' — note ' +
        ES.note(s.total, a.cfg) +
        '/100 (barème ' +
        s.version +
        ')';
    var h = [],
      t = [];
    h.push('<div style="font-family:Arial,sans-serif;font-size:14px;color:#1c2321;max-width:680px">');
    h.push('<h2 style="margin:0 0 4px">' + esc(i.name || i.isin) + '</h2>');
    var secFr = ES.sectorFr(i.sector || (i.fund && i.fund.sector));
    h.push(
      '<p style="margin:0 0 12px;color:#55615c">' +
        esc(
          [
            secFr
              ? 'Secteur : ' + secFr + (i.fund && i.fund.industry ? ' (' + ES.industryFr(i.fund.industry) + ')' : '')
              : null,
            i.isin,
            i.ticker,
            i.venue,
            'domicile ' + (i.country || '?'),
            'PEA : ' + ES.PEA_LABEL[i.peaStatus || 'a_verifier'],
          ]
            .filter(Boolean)
            .join(' · ')
        ) +
        '</p>'
    );
    t.push(
      (i.name || i.isin) + ' (' + i.isin + ')' + (secFr ? ' — secteur : ' + secFr : ''),
      "Note d'opportunité " + ES.note(s.total, a.cfg) + '/100 (' + s.total + ' points) — barème ' + s.version,
      ''
    );
    h.push(
      "<p><b>Note d'opportunité : " +
        ES.note(s.total, a.cfg) +
        '/100</b> (' +
        s.total +
        ' points bruts) · qualité des données ' +
        a.quality.total +
        '/100 · surchauffe (expérimental) ' +
        a.overheat.total +
        '/100</p>'
    );
    h.push(
      "<p style=\"color:#55615c;font-size:12px\">Ce score classe des dossiers à examiner. Ce n'est pas une probabilité de hausse : il n'a pas été validé statistiquement. Aucun ordre n'est passé.</p>"
    );
    h.push('<table style="border-collapse:collapse;width:100%">');
    Object.keys(s.families).forEach(function (k) {
      var f = s.families[k];
      h.push(
        '<tr><td colspan="2" style="padding:8px 0 2px;border-bottom:1px solid #ccd3cf"><b>' +
          esc(f.label) +
          ' : ' +
          f.points +
          '/' +
          f.cap +
          '</b></td></tr>'
      );
      t.push(f.label + ' : ' + f.points + '/' + f.cap);
      f.items.forEach(function (it) {
        h.push(
          '<tr><td style="padding:2px 8px 2px 0">' +
            esc(it.label) +
            '</td><td style="text-align:right;white-space:nowrap">' +
            (it.points > 0 ? '+' : '') +
            it.points +
            '</td></tr>'
        );
        t.push('  ' + (it.points > 0 ? '+' : '') + it.points + '  ' + it.label);
      });
    });
    h.push('</table>');
    if (s.buys.length || s.sells.length) {
      h.push(
        '<h3 style="margin:16px 0 4px">Opérations d\'initiés (fenêtre depuis le ' +
          s.windowFrom +
          ')</h3><table style="border-collapse:collapse;width:100%;font-size:13px">'
      );
      h.push(
        '<tr style="text-align:left"><th>Date</th><th>Déclarant</th><th>Nature</th><th>Prix</th><th>Montant</th><th>Cours actuel / prix payé</th><th>Source</th></tr>'
      );
      t.push('', "Opérations d'initiés :");
      s.buys.concat(s.sells).forEach(function (x) {
        var r = a.refs && a.refs[x.id];
        h.push(
          '<tr><td>' +
            x.txDate +
            '</td><td>' +
            esc(x.person || 'n.d.') +
            '<br><span style="color:#55615c">' +
            esc(x.role || '') +
            (x.associated ? ' (personne liée' + (x.linkedTo ? ' à ' + esc(x.linkedTo) : '') + ')' : '') +
            '</span></td><td>' +
            ES.TX_TYPES[x.type] +
            '</td><td>' +
            num2(x.price) +
            ' ' +
            esc(x.currency || '') +
            '</td><td>' +
            (x.amount != null ? ES.fmtEur(x.amount).replace('€', esc(x.currency || '?')) : 'n.d.') +
            '</td><td>' +
            (r && r.available ? pct(r.currentVsPaidPct) : 'n.d.') +
            '</td><td>' +
            (ES.safeUrl(x.sourceUrl)
              ? '<a href="' + esc(ES.safeUrl(x.sourceUrl)) + '">' + esc(x.registry) + '</a>'
              : esc(x.registry)) +
            '</td></tr>'
        );
        t.push(
          '- ' +
            x.txDate +
            ' ' +
            (x.person || 'n.d.') +
            ' (' +
            (x.role || '') +
            ') ' +
            ES.TX_TYPES[x.type] +
            ' ' +
            num2(x.price) +
            ' ' +
            (x.currency || '') +
            ' ; cours/prix payé ' +
            (r && r.available ? pct(r.currentVsPaidPct) : 'n.d.') +
            ' ; ' +
            (x.sourceUrl || x.registry)
        );
        if (r && r.available && r.atPurchase && r.atPurchase.ex52) {
          var p = r.atPurchase;
          h.push(
            '<tr><td></td><td colspan="6" style="color:#55615c;font-size:12px;padding-bottom:6px">À l\'achat : ' +
              pct(p.paidVsLow52Pct) +
              ' au-dessus du plus bas 52 sem., ' +
              pct(p.paidVsHigh52Pct) +
              ' sous le plus haut (' +
              p.ex52.basis +
              ', depuis ' +
              p.ex52.from +
              "). Aujourd'hui le cours est à " +
              (r.today.currentPos52 != null ? Math.round(r.today.currentPos52) + ' %' : 'n.d.') +
              ' de son intervalle 52 semaines.</td></tr>'
          );
        }
      });
      h.push('</table>');
    }
    var risks = a.overheat.items
      .map(function (x) {
        return x.label;
      })
      .concat(a.universeWarnings || []);
    if (s.sells.length) risks.push("ventes d'initiés dans la fenêtre");
    h.push(
      '<h3 style="margin:16px 0 4px">Risques et limites</h3><ul>' +
        (risks.length
          ? risks
              .map(function (r) {
                return '<li>' + esc(r) + '</li>';
              })
              .join('')
          : '<li>Aucun signal de surchauffe relevé par les indicateurs disponibles.</li>') +
        '<li>Couverture : ' +
        esc(a.quality.coverage.label) +
        '</li></ul>'
    );
    t.push(
      '',
      'Risques : ' + (risks.join(' ; ') || 'aucun signal de surchauffe relevé'),
      'Couverture : ' + a.quality.coverage.label
    );
    var links = [];
    (a.events.buybacks || []).concat(a.events.results || []).forEach(function (e) {
      if (e.sourceUrl) links.push(e.sourceUrl);
    });
    if (links.length) {
      h.push(
        '<h3 style="margin:16px 0 4px">Autres sources</h3><ul>' +
          links
            .filter(ES.safeUrl)
            .map(function (l) {
              return '<li><a href="' + esc(l) + '">' + esc(l) + '</a></li>';
            })
            .join('') +
          '</ul>'
      );
      t.push('Sources : ' + links.join(' ; '));
    }
    h.push(
      '<p style="color:#55615c;font-size:12px">Empreinte ' +
        a.decision.fingerprint +
        ' · généré le ' +
        a.today +
        ' · Euro Signal ' +
        ES.ENGINE_VERSION +
        '</p></div>'
    );
    t.push('', "Score non probabiliste. Aide à l'analyse ; aucun ordre passé. Empreinte " + a.decision.fingerprint);
    return { subject: subj, html: h.join(''), text: t.join('\n') };
  };
  ES.PEA_LABEL = {
    eligible: 'confirmé éligible',
    probable: 'probable',
    non_eligible: 'confirmé non éligible',
    a_verifier: 'à vérifier',
  };
  /** Pays de l'Union européenne et de l'Espace économique européen : siège exigé pour le PEA. */
  ES.EEA = [
    'AT',
    'BE',
    'BG',
    'HR',
    'CY',
    'CZ',
    'DK',
    'EE',
    'FI',
    'FR',
    'DE',
    'GR',
    'HU',
    'IE',
    'IT',
    'LV',
    'LT',
    'LU',
    'MT',
    'NL',
    'PL',
    'PT',
    'RO',
    'SK',
    'SI',
    'ES',
    'SE',
    'IS',
    'LI',
    'NO',
  ];

  /* =============== Collecteur insider-pea (AMF via transactions-amf.swaoo.com) =============== */
  /** Natures AMF, y compris tronquées par la source (« ATTRIBUTION GRA... »). L'ordre compte. */
  var AMF_NATURES = [
    ['achat', /^acquisition$/],
    ['vente', /^cession$/],
    ['attribution', /^(attribution|livraison d|acquisition def|acquisition definitive|vesting|remise d actions)/],
    ['option', /^(exercice|levee d option)/],
    ['souscription', /^souscription/],
    ['dividende', /^(paiement du div|dividende)/],
    ['don', /^(donation|don |don$|succession|heritage)/],
    ['transfert', /^(apport|transfert|reception d|retour|reclassement|assignment)/],
    ['nantissement', /^(nantissement|pret|emprunt)/],
  ];
  ES.classifyAmfNature = function (nature, instrument) {
    var ins = ES.norm(instrument);
    if (ins && ins !== 'action' && ins !== 'actions') return 'instrument'; // FCPE, options, préférence, ADR, dette…
    var n = ES.norm(nature);
    if (!n) return 'inconnu';
    for (var i = 0; i < AMF_NATURES.length; i++) if (AMF_NATURES[i][1].test(n)) return AMF_NATURES[i][0];
    return 'autre'; // ex. « Acquisition d'a... » tronqué : actions achetées ou actions gratuites ? ambigu
  };
  /** Dirigeant de rattachement d'une personne étroitement liée, extrait du texte de fonction. */
  ES.extractLinkedTo = function (role) {
    var m = String(role || '').match(/(?:li[ée]e?s?\s+(?:à|a)|associated with)\s+(.+)/i);
    if (!m) return null;
    var s = m[1]
      .replace(/\b(MR|MME)(?=[A-Z]{3})/g, '')
      .replace(/(^|\s)(m\.|mr\.?|mme\.?|monsieur|madame|mrs\.?)\s*/gi, ' ')
      .replace(/\s+or\b.*$/i, '')
      .trim();
    s = s.split(
      /,|\s+(?:membres?|pr[ée]sident|directeur|directrice|administrat|g[ée]rant|ceo|cfo|dirigeant|vice|censeur|directeur)\b/i
    )[0];
    s = s.replace(/\s+/g, ' ').trim();
    return s.length >= 3 ? s.slice(0, 120) : null;
  };
  /** Convertit une ligne du collecteur en déclaration normalisée. Montant ou prix à 0 = inconnu. */
  ES.fromAmfCollector = function (t, opts) {
    var errors = [],
      warnings = [],
      today = opts.today;
    var isin = String(t.isin || '')
      .trim()
      .toUpperCase();
    var type = ES.classifyAmfNature(t.nature, t.instrument);
    if ((type === 'achat' || type === 'vente') && (Number(t.price) === 0 || NON_VOLUNTARY.test(String(t.nature || ''))))
      type = 'autre_nv'; // actions gratuites, plan, prix nul
    if (type !== 'instrument' && !ES.isValidIsin(isin)) errors.push('ISIN invalide (' + isin + ')');
    var txDate = ES.parseDate(t.date),
      pub = ES.parseDate(t.date_published);
    if (!txDate) errors.push('date de transaction illisible');
    else if (txDate > today) errors.push('date de transaction dans le futur');
    if (pub && pub > today) errors.push('date de publication dans le futur');
    if (pub && txDate && pub < txDate) errors.push('publication antérieure à la transaction');
    var pos = function (v) {
      var n = typeof v === 'number' ? v : ES.parseNumber(v);
      return n != null && n > 0 && isFinite(n) ? n : null;
    };
    var qty = pos(t.quantity),
      price = pos(t.price),
      amount = pos(t.amount);
    if (amount == null) warnings.push('montant non publié par la source');
    if (/\.\.\.$|…$/.test(String(t.nature || '')) && type === 'autre')
      warnings.push('nature tronquée par la source : ambiguë');
    var role = String(t.role || '').trim();
    if (role === 'N/D') role = '';
    var who = String(t.insider || '')
      .replace(/\s+/g, ' ')
      .trim();
    // Le collecteur écrit « X personne liée à Y » dans le nom ; la fonction est alors celle du dirigeant Y.
    var mm = who.match(/^(.+?)\s+personne (?:morale |physique )?(?:étroitement )?li[ée]e à\s+(.+)$/i);
    var linkedTo = null,
      associated = false;
    if (mm) {
      who = mm[1].trim();
      linkedTo = ES.extractLinkedTo('liée à ' + mm[2]);
      associated = true;
    }
    var r = ES.classifyRole(role);
    if (!associated) {
      associated = r.associated || /li[ée]e?s?\s+(?:à|a)\s|closely associated/i.test(role);
      if (associated) linkedTo = ES.extractLinkedTo(role);
    }
    if (associated) {
      r.ceo = false;
      r.cfo = false;
    } // l'achat d'un proche n'est pas l'achat du DG lui-même
    var rec = {
      isin: isin,
      issuer: t.company_name || null,
      ticker: null,
      registry: 'AMF',
      registryCountry: 'FR',
      person: who || null,
      role: (associated && role ? 'proche de ' + (linkedTo || 'un dirigeant') + ' (' + role + ')' : role) || null,
      ceo: r.ceo,
      cfo: r.cfo,
      board: r.board,
      associated: associated,
      linkedTo: linkedTo,
      type: type,
      natureText: (t.nature || '') + (type === 'instrument' ? ' — ' + (t.instrument || '') : ''),
      txDate: txDate,
      pubDate: pub,
      pubTime: null,
      pubPrecision: pub ? 'jour' : 'inconnue',
      qty: qty,
      price: price,
      currency: ES.cleanCurrency(t.currency),
      amount: amount,
      amountComputed: false,
      venue: null,
      sourceUrl: t.reference_url || null,
      registryId: t.declaration_number || null,
      version: 1,
      status: 'active',
      planned: null,
      holding: null,
      stakeAfter: null,
      via: opts.via || null,
    };
    rec.personKey = ES.personKey(rec.person);
    rec.dedupKey = ES.dedupKey(rec);
    rec.id = rec.registryId ? ES.safeId('AMF:' + rec.registryId) : 'h' + ES.hash(rec.dedupKey + '|AMF');
    return { ok: errors.length === 0, rec: rec, errors: errors, warnings: warnings };
  };

  /* =============== Collecteurs européens (format commun) =============== */
  var SHARE_WORDS =
    /^(action|actions|share|shares|ordinary shares?|aandeel|aandelen|gewone aandelen|aktie|aktien|azione|azioni|azioni ordinarie|accion|acciones|equity)$/;
  /** Déclaration issue d'un collecteur de registre (FSMA, AFM…). Valeurs brutes en texte, parsées ici. */
  /** Lien sûr : http(s) uniquement (pas de javascript:, data:…). */
  ES.safeUrl = function (u) {
    u = String(u == null ? '' : u).trim();
    return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : '';
  };
  ES.cleanCurrency = function (c) {
    c = String(c == null ? '' : c).trim();
    return /^[A-Za-z]{3}$/.test(c) ? (c === 'GBp' || c === 'GBX' ? 'GBp' : c.toUpperCase()) : null;
  };
  var NON_VOLUNTARY =
    /\b(free (allocation|shares?|grant)|gratuit|gratis|gratuito|grant(ed)?|awards?|vesting|vested|attribu(tion|zione)|assegnazione|toekenning|zuteilung|sell[- ]to[- ]cover|incentive plan|piano di incentivazione|plan de incentivos|stock option|exercise of options?)\b/i;
  ES.unescapeHtml = function (v) {
    return typeof v === 'string' && v.indexOf('&') > -1
      ? v
          .replace(/&amp;(amp;)*/g, '&')
          .replace(/&quot;/g, '"')
          .replace(/&#0?39;|&apos;/g, "'")
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
      : v;
  };
  ES.fromCollectorRecord = function (r, opts) {
    if (!r || typeof r !== 'object')
      return { ok: false, rec: null, errors: ['enregistrement illisible'], warnings: [] };
    // Certaines sources publient du texte HTML échappé (« &amp; ») : décodé avant tout traitement
    if (r && typeof r === 'object')
      r = Object.keys(r).reduce(function (o, k) {
        o[k] = ES.unescapeHtml(r[k]);
        return o;
      }, {});
    var errors = [],
      warnings = [],
      today = opts.today,
      loc = r.numberLocale || 'auto';
    var isin = String(r.isin || '')
      .trim()
      .toUpperCase()
      .replace(/\s/g, '');
    var ins = ES.norm(r.instrument);
    var type;
    if (ins && !SHARE_WORDS.test(ins)) type = 'instrument';
    else {
      type = ES.classifyAmfNature(r.nature, 'action');
      if (type === 'autre' || type === 'inconnu') type = ES.classifyType(r.nature);
      // Codes normalisés d'agrégateur (BUY / SELL / OO) quand le libellé d'origine est absent ou ambigu
      var code = ES.norm(r.natureCode);
      if ((type === 'autre' || type === 'inconnu') && code)
        type = code === 'buy' ? 'achat' : code === 'sell' ? 'vente' : code === 'oo' ? 'autre_nv' : type;
      if (ES.norm(r.nature) === 'oo') type = 'autre_nv';
      // Attribution gratuite, plan d'actionnariat, vente pour couvrir l'impôt, prix nul : pas une décision d'investissement
      if (
        (type === 'achat' || type === 'vente') &&
        (NON_VOLUNTARY.test(String(r.nature || '')) || ES.parseNumber(r.price, loc) === 0)
      )
        type = 'autre_nv';
    }
    if (type !== 'instrument' && !ES.isValidIsin(isin))
      errors.push(isin ? 'ISIN invalide (' + isin + ')' : 'ISIN absent');
    var txDate = ES.parseDate(r.txDate),
      pub = ES.parseDate(r.published);
    if (!txDate) errors.push('date de transaction illisible');
    else if (txDate > today) errors.push('date de transaction dans le futur');
    if (pub && pub > today) errors.push('date de publication dans le futur');
    if (pub && txDate && pub < txDate) errors.push('publication antérieure à la transaction');
    var num = function (v) {
      var n = ES.parseNumber(v, loc);
      return n != null && isFinite(n) && n > 0 && n < 1e13 ? n : null;
    };
    var qty = num(r.quantity),
      price = num(r.price),
      amount = num(r.amount);
    if (amount == null && qty != null && price != null && isFinite(qty * price) && qty * price < 1e13)
      amount = qty * price;
    if (amount == null) warnings.push('montant non publié');
    var role = String(r.role || '').trim();
    var rr = ES.classifyRole(role);
    var associated =
      rr.associated || /closely associated|personne .*li[ée]e|nauw gelieerd|eng verbunden|strettamente/i.test(role);
    var linkedTo = associated ? ES.extractLinkedTo(r.linkedTo ? 'liée à ' + r.linkedTo : role) : null;
    if (associated) {
      rr.ceo = false;
      rr.cfo = false;
    }
    var rec = {
      isin: isin,
      issuer: r.issuer || null,
      ticker: null,
      registry: r.registry,
      registryCountry: r.country || null,
      person:
        String(r.person || '')
          .replace(/\s+/g, ' ')
          .trim() || null,
      role: role || null,
      ceo: rr.ceo,
      cfo: rr.cfo,
      board: rr.board,
      associated: associated,
      linkedTo: linkedTo,
      type: type,
      natureText: (r.nature || '') + (type === 'instrument' ? ' — ' + (r.instrument || '') : ''),
      txDate: txDate,
      pubDate: pub,
      pubTime: null,
      pubPrecision: pub ? 'jour' : 'inconnue',
      qty: qty,
      price: price,
      currency: ES.cleanCurrency(r.currency),
      amount: amount,
      amountComputed: ES.parseNumber(r.amount, loc) == null && amount != null,
      venue: r.place || null,
      sourceUrl: r.url || null,
      registryId: r.id ? String(r.id) : null,
      version: 1,
      status: /amend|correct|rectif|wijzig/i.test(String(r.status || '')) ? 'corrigee' : 'active',
      planned: null,
      holding: null,
      stakeAfter: null,
      via: r.via || null,
    };
    if (!rec.currency) warnings.push('devise inconnue');
    rec.personKey = ES.personKey(rec.person);
    rec.dedupKey = ES.dedupKey(rec);
    rec.id = rec.registryId
      ? ES.safeId(r.registry + ':' + rec.registryId)
      : 'h' + ES.hash(rec.dedupKey + '|' + r.registry);
    return { ok: errors.length === 0, rec: rec, errors: errors, warnings: warnings };
  };

  /* =============== Communiqués des émetteurs : rachats, perspectives =============== */
  // Lecture automatique des TITRES de communiqués (FR, EN, DE, NL, ES, IT). Détection, pas compréhension.
  var PR_RULES = [
    [
      'buyback',
      'annulation',
      /(cancel(?:s|led|lation)? (?:of )?(?:the )?(?:share )?buy-?back|annul\w* (?:du |le )?programme de rachat|beendigung des aktienr|stopzetting .*inkoop)/,
    ],
    [
      'buyback',
      'suspension',
      /(suspen\w* (?:of )?(?:the |its )?(?:share )?buy-?back|suspen\w* (?:du |le |son )?programme de rachat|aussetzung des aktienr)/,
    ],
    [
      'buyback',
      'execution',
      /(transactions? (?:in|on) own shares|purchase of own shares|declaration des transactions sur actions propres|operations sur actions propres|rachats? d actions? propres? effectu|zwischenmeldung.*(aktienr|r.ckkauf)|r.ckkauf eigener aktien.*(woche|meldung)|inkoop (?:van )?eigen aandelen|acquisto di azioni proprie|compra de acciones propias|operaciones (?:sobre|con) acciones propias|weekly report on share buy-?back|transactions under (?:its |the )?(?:current |ongoing )?(?:share )?buy-?back|share buy-?back (?:programme|program)?\s*[-–:]?\s*(?:weekly|update|transactions))/,
    ],
    [
      'buyback',
      'annonce',
      /(launch\w* (?:of )?(?:a |an |its |the )?(?:new )?(?:share )?(?:buy-?back|repurchase)|announce\w* (?:a |an |its )?(?:new )?(?:share )?(?:buy-?back|repurchase)|(?:share )?buy-?back (?:programme|program) of|lance\w* (?:un |son |d un )?(?:nouveau )?programme de rachat|mise en (?:oeuvre|œuvre) (?:d un |du )?programme de rachat|aktienr.ckkaufprogramm|beschlie\w* .*aktienr.ckkauf|start\w* .*inkoopprogramma|inkoopprogramma|programa de recompra|programma di (?:acquisto|riacquisto) di azioni proprie|avvio .*buy-?back)/,
    ],
    [
      'guidance',
      'relevee',
      /(raises? (?:its |full year |fy |annual |2\d{3} )*(?:guidance|outlook|forecast|targets?)|upgrades? (?:its )?(?:guidance|outlook)|rel[eè]ve\w* (?:ses |son |sa |l )?(?:objectifs?|previsions?|perspectives?|guidance)|hebt (?:die |seine |ihre )?(?:prognose|jahresprognose|ausblick)|prognoseerh.hung|verhoogt (?:de |haar |zijn )?(?:verwachting|outlook|prognose)|eleva (?:la |le )?(?:guidance|previsioni|stime)|alza (?:la |le )?(?:guidance|previsioni)|eleva (?:sus )?previsiones)/,
    ],
    [
      'guidance',
      'abaissee',
      /(lowers? (?:its |full year |fy |annual |2\d{3} )*(?:guidance|outlook|forecast|targets?)|cuts? (?:its )?(?:guidance|outlook|forecast)|profit warning|abaiss\w* (?:ses |son |sa |l )?(?:objectifs?|previsions?|perspectives?|guidance)|revoit a la baisse|senkt (?:die |seine |ihre )?(?:prognose|jahresprognose|ausblick)|gewinnwarnung|prognosesenkung|verlaagt (?:de |haar |zijn )?(?:verwachting|outlook)|winstwaarschuwing|taglia (?:la |le )?(?:guidance|previsioni|stime)|rebaja (?:sus )?previsiones)/,
    ],
    [
      'guidance',
      'maintenue',
      /(confirms? (?:its |full year |annual |2\d{3} )*(?:guidance|outlook|targets?)|reaffirms? (?:its )?(?:guidance|outlook)|confirme (?:ses |son |sa )?(?:objectifs?|perspectives?|guidance)|bestatigt (?:die |seine |ihre )?(?:prognose|ausblick)|bevestigt (?:de |haar |zijn )?(?:verwachting|outlook))/,
    ],
  ];
  ES.classifyPressTitle = function (title) {
    var t = ES.norm(title);
    if (!t) return null;
    for (var i = 0; i < PR_RULES.length; i++)
      if (PR_RULES[i][2].test(t)) {
        var v = PR_RULES[i][1];
        // « avvio / lancement / launch … » d'un programme : annonce, pas exécution
        if (
          v === 'execution' &&
          /\b(avvio|launch\w*|lance\w*|lancement|lanza\w*|beginn\w*|initiat\w*|start\w*)\b/.test(t)
        )
          v = 'annonce';
        return { kind: PR_RULES[i][0], value: v };
      }
    return null;
  };
  /** Pourcentage du capital mentionné dans un titre de rachat (« up to 10% of share capital »), sinon null. */
  ES.pctFromTitle = function (title) {
    var m = String(title || '').match(
      /(\d{1,2}(?:[.,]\d{1,2})?)\s?%\s*(?:of|du|des|des actions|van|del|des titres|of the|de son)?\s*(?:its |the |le |son )?(?:share capital|capital|issued|aandelenkapitaal|grundkapital|capitale)/i
    );
    return m ? ES.parseNumber(m[1]) : null;
  };
  /**
   * Événements à partir des données Yahoo collectées par GitHub Actions :
   * raw = { ticker, earnings:[{date, epsEstimate, epsActual}], press:[{title, date, provider, url}], epsTrend:{current, d30} }
   * Le consensus Yahoo d'un trimestre passé est l'estimation figée au moment de la publication.
   */
  ES.eventsFromYahoo = function (raw, today) {
    var out = { buybacks: [], results: [], notes: [] };
    if (!raw) return out;
    var guid = [];
    (raw.press || []).forEach(function (p) {
      var d = ES.parseDate(p.date);
      if (!d || d > today) return;
      var c = ES.classifyPressTitle(p.title);
      if (!c) return;
      var base = {
        sourceUrl: p.url || null,
        note:
          "Détecté automatiquement d'après le titre du communiqué : « " +
          String(p.title).slice(0, 160) +
          ' »' +
          (p.provider ? ' (' + p.provider + ')' : ''),
        auto: true,
      };
      if (c.kind === 'buyback')
        out.buybacks.push(
          Object.assign(
            {
              id: 'bb' + ES.hash(raw.ticker + d + p.title),
              stage: c.value,
              date: d,
              amount: null,
              pctCapital: ES.pctFromTitle(p.title),
              confirmed: true,
            },
            base
          )
        );
      else guid.push(Object.assign({ date: d, value: c.value }, base));
    });
    (raw.earnings || []).forEach(function (e) {
      var d = ES.parseDate(e.date);
      if (!d || d > today) return;
      var act = typeof e.epsActual === 'number' ? e.epsActual : null,
        est = typeof e.epsEstimate === 'number' ? e.epsEstimate : null;
      if (act == null) return; // trimestre pas encore publié
      var g = guid.filter(function (x) {
        return Math.abs(ES.daysBetween(x.date, d)) <= 3;
      })[0];
      if (g) g.used = true;
      out.results.push({
        id: 'res' + ES.hash(raw.ticker + d),
        pubDate: d,
        period: null,
        epsActual: act,
        epsConsensus: est,
        revActual: null,
        revConsensus: null,
        consensusDate: est != null ? ES.addDays(d, -1) : null,
        comparable: est != null ? true : null,
        consensusSource: 'Yahoo Finance (estimation figée à la publication, même base que le BPA publié)',
        guidance: g ? g.value : null,
        sourceUrl: g ? g.sourceUrl : null,
        currency: null,
        auto: true,
      });
    });
    guid
      .filter(function (g) {
        return !g.used;
      })
      .forEach(function (g) {
        out.results.push({
          id: 'gd' + ES.hash(raw.ticker + g.date + g.value),
          pubDate: g.date,
          period: null,
          epsActual: null,
          epsConsensus: null,
          revActual: null,
          revConsensus: null,
          consensusDate: null,
          comparable: null,
          guidance: g.value,
          sourceUrl: g.sourceUrl,
          note: g.note,
          auto: true,
        });
      });
    out.buybacks.sort(function (a, b) {
      return a.date < b.date ? -1 : 1;
    });
    out.results.sort(function (a, b) {
      return a.pubDate < b.pubDate ? -1 : 1;
    });
    if (
      raw.epsTrend &&
      typeof raw.epsTrend.current === 'number' &&
      typeof raw.epsTrend.d30 === 'number' &&
      raw.epsTrend.d30 !== 0
    )
      out.revision30d = (raw.epsTrend.current / raw.epsTrend.d30 - 1) * 100 * (raw.epsTrend.d30 < 0 ? -1 : 1);
    return out;
  };

  /* =================== Classement tendance + comptes (barème 3.0) =================== */
  /*
   * Pourquoi : sur 965 sociétés suivies chaque semaine d'octobre 2022 à septembre 2026, comparées au titre moyen de
   * l'univers la même semaine, la tendance (force relative 12 mois hors dernier mois, proximité du plus haut 52 semaines,
   * MM50 > MM200) fait +3 à +3,6 points à 6 mois (t de 4 à 5) ; des comptes dégradés, une perte ou un bilan en détresse
   * font −2 à −4 points ; un achat de dirigeant publié ne fait pas mieux que le hasard (+0,3 à 3 mois, 48 % de gagnants).
   * Ordre de décision : 1. exclusions, 2. tendance (force relative surtout, barème 3.1), 3. comptes, 4. dirigeants en bonus ou malus.
   */
  /** Repères de tendance d'une société : clôtures journalières (1 an) et hebdomadaires (5 ans), valeurs nulles tolérées. */
  /**
   * 🚩 Drapeau cassé par un 📣 : semaines depuis la dernière semaine de bond qui casse un drapeau (8 dernières semaines), sinon null.
   * Bond : semaine à +8 % ou plus sur 3 fois le volume moyen de l'année, ou sur 2 fois en faisant un nouveau plus haut de l'année,
   * cours en tendance cette semaine-là (moyenne 10 semaines au-dessus de la 40, cours au-dessus de la 40). Drapeau : le haut du mât
   * (clôture hebdomadaire) vient d'une hausse d'au moins 30 % en 8 semaines ; puis 2 à 6 semaines de repos sous ce haut sans repli de
   * plus de 15 % ; la semaine du bond clôture au-dessus (premier repos dont le haut est cassé). W : clôtures hebdomadaires, WV :
   * volumes, alignés par la fin. Affichage seulement. 1997-2026, hors 🎯 : +18,0 points à 6 mois et +29,9 à 12 mois face à la société
   * moyenne, positif dans chaque période (t 6,3), 3 sur 10 ont gagné 50 % ou plus en 6 mois ; même hausse avant le bond sans le
   * repos : +8,8 ; drapeau cassé sans gros volume : +1,8 ; dans la sélection simulée, la priorité à ce 📣 n'apporte que +0,5 point
   * par an, pas dans chaque période (étude du 03/11/2026, research/backtest/_figures*.py, _drapeau_*.py, _selection_sim7.py).
   */
  ES.flagBond = function (W, WV) {
    if (!W || !WV) return null;
    var n = W.length,
      nv = WV.length;
    for (var kb = 0; kb < 8; kb++) {
      var wi = n - 1 - kb,
        vi = nv - 1 - kb;
      if (wi < 60 || vi < 52) break;
      if (!(W[wi] / W[wi - 1] - 1 >= 0.08) || !(WV[vi] > 0)) continue;
      var yb = WV.slice(vi - 52, vi).filter(function (v) {
        return v > 0;
      });
      if (yb.length < 40) continue;
      var mv = mean(yb),
        hiY = 0;
      for (var q = wi - 52; q < wi; q++) if (W[q] > hiY) hiY = W[q];
      if (!(WV[vi] >= 3 * mv || (WV[vi] >= 2 * mv && W[wi] >= hiY))) continue;
      var m10 = mean(W.slice(wi - 9, wi + 1)),
        m40 = mean(W.slice(wi - 39, wi + 1));
      if (!(m10 > m40 && W[wi] > m40)) continue;
      for (var w = 2; w <= 6; w++) {
        var tp = wi - w - 1,
          top = W[tp];
        if (!(W[wi] > top && W[wi - 1] <= top)) continue;
        var rest = W.slice(tp + 1, wi);
        if (Math.max.apply(null, rest) > top) continue;
        if (top / Math.min.apply(null, W.slice(tp - 8, tp)) - 1 >= 0.3 && Math.min.apply(null, rest) >= top * 0.85)
          return kb;
        break;
      }
    }
    return null;
  };
  /**
   * 📣 Bond du jour : séances depuis le dernier bond d'une séance parmi les 2 dernières (0 : la dernière ; 1 : la veille, quand son
   * volume n'est arrivé que le lendemain), sinon null. Bond : clôture à +8 % ou plus sur la veille, volume d'au moins 5 fois la moyenne
   * des 50 séances précédentes (40 connues au moins), cours en tendance ce jour-là (au-dessus de sa moyenne 200 séances, la 50
   * au-dessus de la 200). daily : clôtures journalières (un an, cases vides possibles) ; dvol : volumes des dernières séances, alignés
   * par la fin. Cours journaliers 2000-2026 : à 5 fois le volume, +9,3 points à 6 mois face à la moyenne (t 5,3 ; +5,6 / +10,9 / +10,8
   * par période), +10,9 au plus haut de l'année ; acheté le lendemain plutôt que le lundi suivant : +1,1 point (t 2,9), +2,8 quand la
   * semaine finit en 📣 ; 4 sur 10 ne font pas de 📣 de la semaine (étude du 04/11/2026). Seuil abaissé à 4 fois le 14/11/2026
   * (Corbion : +8,2 % sur 4,4 fois le 27/10, vue seulement par le 📣 de la semaine) : +8,2 points à 4 fois (t 5,6 ; +6,6 / +9,4 / +8,2),
   * les alertes ajoutées entre 4 et 5 fois +6,1 (+6,5 / +6,5 / +5,6), mieux que le 🎯 au feu vert (+4,6 / +4,7 / +4,2) dans chaque
   * période, pour 1,4 fois plus d'alertes. La sélection du lundi n'en tire rien (+0,1 point par an) : alerte du soir seulement
   * (research/hausse_tot*.py, research/bond_jour_seuil.py, research/backtest/_selection_sim9.py).
   * Revérifié sans biais du survivant le 22/11/2026 (cours journaliers EODHD, 2 036 sociétés dont 694 disparues, au moins 3 M€
   * par jour à la date comme l'email ; research/survivant_portefeuille.py, survivant_bond.py) : à 5 fois +6,6 points (t 3,0 ;
   * +2,1 / +7,6 / +8,9), entre 4 et 5 fois −2,3 (−1,6 / −1,5 / −3,1), sous le 🎯 au feu vert (+4,0 / +3,3 / +2,2) dans chaque
   * période ; sur les seules sociétés cotées et liquides aujourd'hui, mêmes données, +6,9 : le seuil de 4 fois tenait au biais.
   * Seuil revenu à 5 fois le 22/11/2026 (accord de François : « D'accord faire ce qui est pertinent ») ; les emails donnent ces
   * chiffres.
   */
  ES.dayBond = function (daily, dvol) {
    var o = ES.dayBondInfo(daily, dvol);
    return o ? o.k : null;
  };
  /** Même repère avec la hausse de la séance (%, arrondie) et le volume rapporté à la moyenne (au dixième) : { k, pct, vx } ou null. */
  ES.dayBondInfo = function (daily, dvol) {
    if (!daily || !dvol || !dvol.length) return null;
    var pos = function (v) {
      return typeof v === 'number' && v > 0;
    };
    var n = daily.length,
      nv = dvol.length;
    for (var k = 0; k < 2; k++) {
      var s = n - 1 - k,
        vi = nv - 1 - k;
      if (s < 1 || vi < 0) break;
      var c = daily[s];
      if (!pos(c) || !pos(daily[s - 1]) || !(c / daily[s - 1] - 1 >= 0.08) || !pos(dvol[vi])) continue;
      var base = dvol.slice(Math.max(0, vi - 50), vi).filter(pos);
      if (base.length < 40 || !(dvol[vi] >= 5 * mean(base))) continue;
      var closes = daily.slice(0, s + 1).filter(pos);
      if (closes.length < 200) continue;
      var m200 = mean(closes.slice(-200)),
        m50 = mean(closes.slice(-50));
      // distance au plus bas d'un an (252 séances jusqu'au bond) : sur 2000-2026, +11 points à 6 mois au-delà de +60 %, +6 à +7 en
      // dessous (étude du 05/11/2026, sociétés encore cotées) ; sans biais du survivant (22/11/2026) +5,3 et +0,9 ; information
      // seulement, la règle ne change pas
      var lo = Math.min.apply(null, closes.slice(-252));
      if (c > m200 && m50 > m200)
        return {
          k: k,
          pct: Math.round((c / daily[s - 1] - 1) * 100),
          vx: Math.round((dvol[vi] / mean(base)) * 10) / 10,
          lo: Math.round((c / lo - 1) * 100),
        };
    }
    return null;
  };
  /**
   * 📊 Volumes des dernières séances (page société, information seulement) : les 5 dernières séances face au volume moyen des 50
   * séances qui les précèdent, avec la variation du cours de chaque séance, et la séance la plus forte des 3 derniers mois.
   * daily : clôtures alignées sur dates ; dvol : volumes des dernières séances, alignés par la fin sur dates.
   * Étude du 05/11/2026 (clôtures hebdomadaires 1998-2026, sociétés en tendance) : une semaine à 2 fois le volume habituel ou plus,
   * en hausse comme en baisse, est suivie de +4 points à 6 mois en moyenne face au marché (+1 d'habitude) : c'est l'effet 🔊 / 📣
   * déjà dans les règles ; le sens des séances et la tendance des volumes n'y ajoutent rien de sûr.
   */
  ES.volumeBrief = function (daily, dvol, dates) {
    if (!Array.isArray(daily) || !Array.isArray(dvol) || !Array.isArray(dates)) return null;
    // valeurs aberrantes écartées (stress test du 07/11/2026 : un volume de 1e300 élargissait la page à 2 657 pixels sur téléphone)
    var pos = function (v) {
      return typeof v === 'number' && isFinite(v) && v > 0 && v < 1e13;
    };
    var n = dates.length,
      nv = Math.min(dvol.length, n),
      off = n - nv; // dvol[dvol.length - nv + j] ↔ dates[off + j]
    if (nv < 10) return null;
    var bars = [];
    for (var j = 0; j < nv; j++) {
      var k = off + j,
        c = daily[k],
        p = k > 0 ? daily[k - 1] : null,
        v = dvol[dvol.length - nv + j];
      bars.push({
        date: dates[k],
        close: pos(c) ? c : null,
        chg: pos(c) && pos(p) ? c / p - 1 : null,
        vol: pos(v) ? v : null,
      });
    }
    var vols = function (a) {
      return a
        .map(function (b) {
          return b.vol;
        })
        .filter(pos);
    };
    var base = vols(bars.slice(Math.max(0, bars.length - 55), -5));
    if (base.length < 20) return null;
    var avg = mean(base),
      last5 = bars.slice(-5),
      v5 = vols(last5),
      prev5 = vols(bars.slice(-10, -5));
    if (!v5.length) return null;
    var r1 = function (x) {
      return Math.round(x * 10) / 10;
    };
    var top = null;
    bars.forEach(function (b, i) {
      if (b.vol == null) return;
      var o = vols(bars.slice(Math.max(0, i - 50), i));
      if (o.length < 20)
        o = vols(
          bars.filter(function (b2, q) {
            return q !== i;
          })
        );
      if (!o.length) return;
      var x = b.vol / mean(o);
      if (!top || x > top.x) top = { date: b.date, chg: b.chg, vol: b.vol, x: r1(x) };
    });
    var r5 = mean(v5) / avg;
    return {
      avg: avg,
      r5: r1(r5),
      level:
        r5 >= 1.5
          ? "nettement au-dessus de l'habitude"
          : r5 >= 1.15
            ? "au-dessus de l'habitude"
            : r5 <= 0.6
              ? "nettement en dessous de l'habitude"
              : r5 <= 0.85
                ? "en dessous de l'habitude"
                : 'habituels',
      trend: prev5.length >= 3 ? r1(mean(v5) / mean(prev5)) : null,
      last: last5.map(function (b) {
        return { date: b.date, close: b.close, chg: b.chg, vol: b.vol, x: b.vol != null ? r1(b.vol / avg) : null };
      }),
      top: top,
      bars: bars,
    };
  };
  /**
   * 📅 Résultats (page société) : prochaine publication annoncée (Yahoo) ; sinon, estimée d'après la même période de l'an dernier
   * (publication passée + 52 semaines, même jour de la semaine, sauf si cette période est déjà publiée cette année) ; dernière
   * publication et réaction du cours, de la clôture de la veille à celle du lendemain (la publication tombe avant l'ouverture ou après
   * la clôture selon les sociétés). Information seulement : aucune règle testée ne demande d'attendre une publication.
   */
  ES.earningsInfo = function (next, past, today, daily, dates) {
    var isD = function (d) {
      if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
      var t = new Date(d + 'T00:00:00Z');
      return !isNaN(t) && t.toISOString().slice(0, 10) === d; // 2026-02-30 ou 2026-13-45 : écartées
    };
    // publications de plus de 400 jours écartées : Yahoo ne garde parfois que de vieilles dates (07/11/2026 : 201 sociétés dont la
    // dernière date connue datait de 2013 à 2025, affichées « derniers résultats le … » comme récentes)
    var old = ES.addDays(today, -400);
    var P = Array.isArray(past) ? past.filter(isD) : [];
    if (isD(next) && next < today) P.push(next); // date annoncée déjà passée : c'est la dernière publication
    P = P.filter(function (d, i, a) {
      return d < today && d >= old && a.indexOf(d) === i;
    }).sort();
    var out = {
      next: isD(next) && next >= today ? next : null,
      est: false,
      last: P.length ? P[P.length - 1] : null,
      past: P,
    };
    if (!out.next) {
      var cand = P.map(function (d) {
        return ES.addDays(d, 364);
      })
        .filter(function (e) {
          return (
            e >= today &&
            ES.daysBetween(today, e) <= 200 &&
            !P.some(function (p) {
              return Math.abs(ES.daysBetween(p, e)) <= 45;
            })
          );
        })
        .sort();
      if (cand.length) {
        out.next = cand[0];
        out.est = true;
      }
    }
    if (out.next) out.days = ES.daysBetween(today, out.next);
    if (out.last && daily && dates && dates.length) {
      var k = -1;
      for (var i = 0; i < dates.length; i++)
        if (dates[i] >= out.last) {
          k = i;
          break;
        }
      var good = function (v) {
        return typeof v === 'number' && isFinite(v) && v > 0;
      };
      if (k > 0) {
        var b = Math.min(k + 1, dates.length - 1);
        while (b > k && !good(daily[b])) b--;
        var a = k - 1;
        while (a > 0 && !good(daily[a])) a--;
        if (good(daily[a]) && good(daily[b]) && ES.daysBetween(out.last, dates[k]) <= 4)
          out.react = { pct: daily[b] / daily[a] - 1, from: dates[a], to: dates[b] };
      }
    }
    return out;
  };
  /**
   * 📣 Bond du jour, alerte du soir : lignes de ES.rankUniverse avec un bond du jour (ES.dayBond) qui remplissent les conditions de la
   * place 📣 de la sélection (PEA, comptes solides, cours en tendance, hausse sur 12 mois de +200 % au plus, au moins 3 M€ échangés par
   * jour, note ≥ selMin, ni variation d'un jour à vérifier, ni cours très volatil, ni vente à découvert bloquante), meilleure note d'abord.
   */
  ES.dayBondAlerts = function (rows, cfg) {
    var R = (cfg && cfg.rank) || {};
    return (rows || [])
      .filter(function (r) {
        if (!r || r.dayBond == null || r.trend !== 'up' || r.acc !== 'good') return false;
        var outs = r.out || [];
        if (r.pea === false || outs.length) return false;
        if (r.dayJump != null || (r.vola != null && r.vola >= ES.VOL_WILD * 100)) return false;
        if (ES.shortBlocks({ sh: r.short ? r.short.pct : null, shc: r.short ? r.short.cc : null })) return false;
        if (r.mom == null || r.mom > 2 || (r.turnoverEur || 0) < 3e6) return false;
        return R.selMin == null || r.note >= R.selMin;
      })
      .sort(function (a, b) {
        return b.note - a.note;
      });
  };
  ES.rankFeatures = function (daily, weekly, wvol, dvol) {
    var D = (daily || []).filter(function (v) {
        return v > 0;
      }),
      W = [];
    // semaine sans cours (titre peu échangé, trou de Yahoo) : dernière clôture connue reprise, pour que 52 semaines restent un an et
    // que cours et volumes restent alignés semaine par semaine (jusqu'au 23/10/2026, semaines supprimées : force relative sur plus
    // de 12 mois, bond 📣 comparé au volume d'une autre semaine ; EPP.L +48,7 % au lieu de +22,3 %)
    (weekly || []).forEach(function (v) {
      if (v > 0) W.push(v);
      else if (W.length) W.push(W[W.length - 1]);
    });
    // réparation des erreurs isolées de Yahoo : une semaine aberrante (×2,5 puis retour) est remplacée par la moyenne de ses voisines,
    // et la dernière clôture hebdomadaire est alignée sur la dernière clôture journalière si elles divergent de plus de 15 %
    for (var z = 1; z < W.length - 1; z++) {
      var up0 = W[z] / W[z - 1],
        dn0 = W[z + 1] / W[z];
      if ((up0 > 2.5 && dn0 < 0.4) || (up0 < 0.4 && dn0 > 2.5)) W[z] = (W[z - 1] + W[z + 1]) / 2;
    }
    if (D.length && W.length) {
      var dl = D[D.length - 1],
        q0 = W[W.length - 1] / dl;
      if (q0 > 1.15 || q0 < 0.87) W[W.length - 1] = dl;
    }
    // garde-fou : variation de plus de 40 % sur la dernière séance (erreur de cours possible, ou nouvelle majeure) : à vérifier avant d'acheter
    if (D.length >= 2) {
      var dq = D[D.length - 1] / D[D.length - 2];
      if (dq > 1.4 || dq < 0.6) var dayJump = Math.round((dq - 1) * 100);
    }
    var last = D.length ? D[D.length - 1] : W.length ? W[W.length - 1] : null;
    if (!last) return null;
    var dayB = ES.dayBondInfo(daily, dvol);
    var avg = function (a, n) {
      if (a.length < n) return null;
      var t = 0;
      for (var k = a.length - n; k < a.length; k++) t += a[k];
      return t / n;
    };
    var f = { last: last, weeks: W.length, days: D.length };
    if (dayB) {
      f.dayBond = dayB.k;
      f.dayBondPct = dayB.pct;
      f.dayBondVx = dayB.vx;
      f.dayBondLo = dayB.lo;
    }
    if (W.length >= 53) f.mom = W[W.length - 5] / W[W.length - 53] - 1; // 12 mois hors dernier mois (Jegadeesh et Titman)
    if (D.length >= 200) {
      f.high = Math.max.apply(null, D.slice(-252));
      f.sma50 = avg(D, 50);
      f.sma200 = avg(D, 200);
    } else if (W.length >= 40) {
      f.high = Math.max.apply(null, W.slice(-52));
      f.sma50 = avg(W, 10);
      f.sma200 = avg(W, 40);
      f.weeklyOnly = true;
    }
    if (f.high) f.ratio = Math.min(1, last / f.high);
    if (f.sma200) f.trend = f.sma50 > f.sma200 && last > f.sma200 ? 'up' : last > f.sma200 ? 'part' : 'down';
    if (W.length >= 27) {
      var r = [];
      for (var k = W.length - 26; k < W.length; k++) r.push(W[k] / W[k - 1] - 1);
      var m = mean(r);
      f.vol =
        Math.sqrt(
          r.reduce(function (t, x) {
            return t + (x - m) * (x - m);
          }, 0) / r.length
        ) * Math.sqrt(52);
      f.ret6m = last / W[W.length - 27] - 1;
    }
    if (W.length >= 53) f.ret1y = last / W[W.length - 53] - 1;
    // volatilité annuelle sur 52 semaines : au-delà de 80 %, les sociétés 🎯 n'ont rien gagné de plus que la moyenne et ont fait
    // 17 % de chutes de 25 % ou plus, contre 7,5 % (1997-2026, écart positif dans chaque période ; test du 18/10/2026)
    if (W.length >= 53) {
      var r52 = [];
      for (var k5 = W.length - 52; k5 < W.length; k5++) r52.push(W[k5] / W[k5 - 1] - 1);
      var m52 = mean(r52);
      f.vol52 =
        Math.sqrt(
          r52.reduce(function (t, x) {
            return t + (x - m52) * (x - m52);
          }, 0) / r52.length
        ) * Math.sqrt(52);
    }
    // pente du canal : régression du logarithme des 26 dernières clôtures hebdomadaires, ramenée à un rythme annuel, et sa régularité (R²)
    if (W.length >= 26) {
      var ys = W.slice(-26).map(Math.log),
        n2 = ys.length,
        xm = (n2 - 1) / 2,
        ym = mean(ys),
        sxy = 0,
        sxx = 0,
        sst = 0,
        sse;
      ys.forEach(function (y, i) {
        sxy += (i - xm) * (y - ym);
        sxx += (i - xm) * (i - xm);
        sst += (y - ym) * (y - ym);
      });
      var b = sxy / sxx;
      sse = ys.reduce(function (t, y, i) {
        var e = y - ym - b * (i - xm);
        return t + e * e;
      }, 0);
      f.slope = Math.exp(b * 52) - 1;
      f.r2 = sst > 0 ? Math.max(0, 1 - sse / sst) : 0;
    }
    // saut anormal sur un an (regroupement d'actions non ajusté, erreur de cours) : il fausserait la force relative
    for (var j = Math.max(1, W.length - 53); j < W.length; j++) {
      var q = W[j] / W[j - 1];
      if (q > ES.RANK_JUMP_UP || q < ES.RANK_JUMP_DOWN) {
        if (!f.jump || Math.abs(Math.log(q)) > Math.abs(Math.log(f.jump.x))) f.jump = { x: q, ago: W.length - 1 - j };
      }
    }
    // volumes : moyenne des 10 dernières semaines rapportée à celle des 52 (≥ 2 : accumulation). Test 1997-2026 : parmi le classement,
    // volumes doublés +7,7 points à 6 mois contre +2,3 sans hausse de volume, positif dans chaque période (17/10/2026).
    var VV = (wvol || []).slice(-52),
      vok = VV.filter(function (v) {
        return v > 0;
      });
    if (VV.length >= 52 && vok.length >= 45) {
      var v10 = VV.slice(-10).filter(function (v) {
        return v > 0;
      });
      if (v10.length >= 8) f.volx = Math.round((mean(v10) / mean(vok)) * 10) / 10;
    }
    // 📣 bond sur gros volume : une semaine à +8 % ou plus avec au moins 3 fois le volume moyen de l'année, dans les 8 dernières
    // semaines (dérive après une bonne nouvelle). 1997-2026, filtres 🎯 : avec 🔊 et bond +13,2 points à 6 mois contre +9,2 sans bond,
    // moins de chutes ; net depuis 2009, nul avant (test du 18/10/2026). Sert d'ordre de priorité, n'écarte rien.
    var WV = wvol || [];
    for (var kb = 0; kb < 8 && WV.length - 1 - kb >= 52 && W.length - 2 - kb >= 0; kb++) {
      var vi = WV.length - 1 - kb,
        wi = W.length - 1 - kb,
        base = WV.slice(vi - 52, vi).filter(function (v) {
          return v > 0;
        });
      if (base.length >= 40 && WV[vi] > 0 && W[wi] / W[wi - 1] - 1 >= 0.08 && WV[vi] >= 3 * mean(base)) {
        f.bump = kb;
        break;
      }
    }
    // 📣 au plus haut de l'année, pour l'affichage seulement (hors note : l'ordre du 🎯 garde le bond ci-dessus) : semaine à +8 % ou
    // plus sur au moins 2 fois le volume moyen de l'année, qui fait un nouveau plus haut sur un an. 1997-2026, en tendance, hors 🎯 et
    // hors tiers le plus faible, en plus du bond ci-dessus : +5,3 points à 6 mois et +10,7 à 12 mois face à la société moyenne, positif
    // dans chaque période ; avec ou sans longue base avant (Bravida le 20/02/2026 : volume ×2,3, test du 27/10/2026).
    for (var kh = 0; kh < 8 && WV.length - 1 - kh >= 52 && W.length - 1 - kh >= 52; kh++) {
      var vh = WV.length - 1 - kh,
        wh = W.length - 1 - kh,
        yb = WV.slice(vh - 52, vh).filter(function (v) {
          return v > 0;
        }),
        hiY = 0;
      for (var qh = wh - 52; qh < wh; qh++) if (W[qh] > hiY) hiY = W[qh];
      if (yb.length >= 40 && WV[vh] > 0 && W[wh] / W[wh - 1] - 1 >= 0.08 && WV[vh] >= 2 * mean(yb) && W[wh] >= hiY) {
        f.bumpHi = kh;
        break;
      }
    }
    // 🚩 drapeau cassé par un 📣 (affichage seulement) : voir ES.flagBond
    var fbw = ES.flagBond(W, WV);
    if (fbw != null) f.flagB = fbw;
    // signal précoce : nouveau plus haut sur 52 semaines dans les 4 dernières semaines, alors que le cours était à plus de 25 % sous
    // son plus haut d'alors il y a 6 mois (sortie de base). Seul : +40 % en 6 mois 1 fois sur 6 (5 ans) à 1 sur 9 (8 ans), contre 1 sur 10 ;
    // avec une pente forte et un marché non euphorique : 1 fois sur 4 à 5, sans plus de chutes (test du 17/10/2026).
    if (W.length >= 82) {
      var mx = function (a, b) {
        var m = 0;
        for (var i = a; i <= b; i++) if (W[i] > m) m = W[i];
        return m;
      };
      for (var t = W.length - 1; t >= W.length - 4; t--) {
        if (W[t] >= 0.999 * mx(t - 51, t) && W[t - 26] / mx(t - 77, t - 26) < 0.75) {
          f.brk = W.length - 1 - t;
          break;
        }
      }
    }
    if (typeof dayJump !== 'undefined') f.dayJump = dayJump;
    return f;
  };
  ES.RANK_JUMP_UP = 2.5;
  ES.VOL_SURGE = 2;
  ES.VOL_WILD = 0.8;
  /** 🐻 Ventes à découvert publiées (≥ 0,5 % du capital). Test 2013-2026 (AMF, FCA), filtres 🎯 : sans position publiée +8,6 points à 6 mois,
   *  avec −2,1 (18 % de chutes de 25 % ou plus contre 10,7 %) ; à Paris −11,6 points et 28 % de chutes, dans les deux périodes ;
   *  à Londres effet faible et irrégulier. Écartée du 🎯 pour les positions publiées par l'AMF ; ailleurs seulement signalée.
   *  Sans biais du survivant (EODHD, 28/11/2026, research/survivant_restes.py) : zone du 🎯 à Paris −3,2 points avec une position,
   *  −0,8 sans ; sélection sans l'écart −0,2 / −0,7 point par an sur 2013-2017 / 2018-2026 : écart gardé. */
  /** Moment d'entrée d'une société du 🎯 (test 1997-2026) : au-dessus de sa moyenne 10 semaines, acheter sans attendre de repli
   *  (un repli de plus de 5 % sur le mois a fait moins bien, +5,8 points contre +7,3) ; en dessous, attendre qu'elle repasse au-dessus. */
  ES.pickEntry = function (r) {
    if (!r || r.m10 == null) return null;
    return r.m10 < 0
      ? {
          k: 'wait',
          icon: '⏸️',
          label: 'En attente : sous sa moyenne 10 semaines (' + String(r.m10).replace('.', ',') + ' %)',
          short: 'en attente (sous sa moy. 10 sem.)',
        }
      : {
          k: 'buy',
          icon: '✅',
          label:
            'Conditions réunies : au-dessus de sa moyenne 10 semaines (+' + String(r.m10).replace('.', ',') + ' %)',
          short: 'conditions réunies',
        };
  };
  /**
   * 📅 Agenda des résultats : publications des prochaines semaines (par défaut 6), groupées par semaine du lundi au dimanche,
   * et publications des 14 derniers jours avec leur surprise. Information seulement, pas une règle : dans le 🎯 (2020-2026),
   * acheter 1 à 2 semaines avant les résultats n'a pas été moins bon (+5,1 points à 6 mois contre +3,6 ; test du 18/10/2026).
   * list : [{ key, name, tag, pri, ne : prochaine publication (AAAA-MM-JJ), ls : [date, surprise du BPA en %],
   *          sr : [publications au-dessus du consensus, publications] }], par ordre de priorité ; une société n'est comptée qu'une fois.
   * → { weeks : [{ k : 0 cette semaine, 1 la suivante…, from, to, items }], recent : [items], thisWeek, n }
   */
  ES.earningsAgenda = function (list, today, opt) {
    var o = Object.assign({ ahead: 42, back: 14 }, opt || {});
    if (!today) return { weeks: [], recent: [], thisWeek: 0, n: 0 };
    var mon = ES.addDays(today, -((new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7)), // lundi de la semaine
      weeks = {},
      recent = [],
      seen = {},
      n = 0;
    var iso = function (d) {
      return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
    };
    (list || []).forEach(function (x, k) {
      if (!x || !x.key || seen[x.key]) return;
      seen[x.key] = 1;
      var y = Object.assign({ pri: k }, x);
      if (iso(x.ne) && x.ne >= today && ES.daysBetween(today, x.ne) <= o.ahead) {
        var w = Math.floor(ES.daysBetween(mon, x.ne) / 7);
        (weeks[w] = weeks[w] || []).push(y);
        n++;
      }
      if (
        x.ls &&
        iso(x.ls[0]) &&
        x.ls[0] <= today &&
        ES.daysBetween(x.ls[0], today) <= o.back &&
        x.ls[1] != null &&
        isFinite(x.ls[1])
      )
        recent.push(y);
    });
    var byDay = function (a, b) {
      return a.ne < b.ne ? -1 : a.ne > b.ne ? 1 : a.pri - b.pri;
    };
    return {
      weeks: Object.keys(weeks)
        .map(Number)
        .sort(function (a, b) {
          return a - b;
        })
        .map(function (w) {
          return { k: w, from: ES.addDays(mon, 7 * w), to: ES.addDays(mon, 7 * w + 6), items: weeks[w].sort(byDay) };
        }),
      recent: recent.sort(function (a, b) {
        return a.ls[0] > b.ls[0] ? -1 : a.ls[0] < b.ls[0] ? 1 : a.pri - b.pri;
      }),
      thisWeek: (weeks[0] || []).length,
      n: n,
    };
  };
  /**
   * 💎 Valeur (18/10/2026) : complément du 🎯. Momentum et valeur évoluent en sens inverse (corrélation −0,32, facteurs européens de
   * Kenneth French 1990-2026) : 70 % momentum + 30 % valeur a gardé +8,5 % par an d'avantage (contre +10,3) en ramenant la plus grosse
   * perte de −46 % à −30 %. Sur nos propres sélections (research/survivant_valeur.py, 2001-2026, sociétés disparues comprises) :
   * corrélation +0,57, pire baisse −45 % au lieu de −48 %, 1,3 point par an de moins ; le 💎 seul +2,7 points à 6 mois, rien sur
   * 2018-2026 (pas tranché, revue du 31/01/2027). Règles (Piotroski 2000) : prix bas par rapport aux fonds propres (tiers le moins cher des sociétés liquides),
   * comptes solides (F-score ≥ 7), pas de perte ni de bilan en détresse, pas de chute de plus de 40 % sur un an, ni ⚡ ni 🐻 (Paris),
   * au moins 1 M€ échangés par jour ; meilleur F-score puis prix le plus bas, 2 par secteur. Lignes publiées (mom en %, pb, f9, liq).
   * → { picks (les n premières, 2 par secteur), cut (prix du tiers le moins cher), pool (nombre), all (toutes, dans l'ordre du tri) }.
   */
  ES.pickValue = function (rows, opt) {
    var o = Object.assign({ n: 10, perSec: 2, fMin: 7, liqMin: 1e6, momMin: -40 }, opt || {});
    var liq = (rows || []).filter(function (r) {
      return r && (r.liq || 0) >= o.liqMin && r.pb > 0;
    });
    var pbs = liq
      .map(function (r) {
        return r.pb;
      })
      .sort(function (a, b) {
        return a - b;
      });
    if (pbs.length < 30) return { picks: [], cut: null, pool: 0, all: [] };
    var cut = pbs[Math.floor(pbs.length / 3)];
    var bad = /perte|détresse|dégradation|saut de cours|moins d'un an|cours figé|peu liquide/;
    var pool = liq
      .filter(function (r) {
        if (r.pb > cut || r.f9 == null || r.f9 < o.fMin) return false;
        if (
          (r.out || []).some(function (t) {
            return bad.test(t);
          })
        )
          return false;
        if (o.peaOnly && r.pea === false) return false;
        if (r.mom != null && r.mom < o.momMin) return false;
        if (r.dj != null || (r.vo != null && r.vo >= ES.VOL_WILD * 100) || ES.shortBlocks(r)) return false;
        return true;
      })
      .sort(function (a, b) {
        return b.f9 - a.f9 || a.pb - b.pb;
      });
    var picks = [],
      seen = {};
    pool.forEach(function (r) {
      var sc = r.secEn || r.sector || '?';
      if (picks.length >= o.n || (seen[sc] || 0) >= o.perSec) return;
      seen[sc] = (seen[sc] || 0) + 1;
      picks.push(r);
    });
    return { picks: picks, cut: cut, pool: pool.length, all: pool };
  };
  ES.SHORT_MIN = 0.5;
  ES.SHORT_EXCLUDE = { FR: true };
  ES.shortBlocks = function (r) {
    return r && r.sh != null && r.sh >= ES.SHORT_MIN && !!ES.SHORT_EXCLUDE[r.shc];
  };
  /** Krach du momentum (Daniel et Moskowitz) : après une baisse du marché de 20 % ou plus sur un an, les plus fortes hausses passées
   *  ont fait 12,5 points de moins que la moyenne à 6 mois (1997-2026 : 2001-2003, 2009, 2012, 2022-2023). */
  ES.MOM_CRASH_M52 = -20;
  ES.MOM_CRASH_OFF = -15;
  ES.RANK_JUMP_DOWN = 0.35; // alerte krach : allumée à −20 %, éteinte au-dessus de −15 % (pas de va-et-vient)
  /**
   * Thermomètre de panique : part des sociétés à leur plus bas de l'année (ES.marketBreadth). Panique générale à 20 % au moins et
   * 15 points au-dessus de la part habituelle (médiane de l'historique, qui dépend de l'univers : 5 % pour les sociétés de plus de
   * 500 M€, 12 % pour toutes les sociétés cotées) ; fin 10 points sous le seuil (pas de va-et-vient). 4/4/2025 : 27 %, 20/3/2026 : 21 %.
   * Sur 2000-2026, acheter pendant une panique n'a pas fait mieux que d'habitude, mais les positions touchées par une panique
   * générale sont mieux reparties que celles touchées seules : pas de vente de panique (étude du 23/10/2026, _panique3.py à 5).
   * breadth : { now: { lo }, hist: [[date, up, hi, lo], …] } ; wasOn : état de la veille.
   */
  ES.PANIC_LO = 20;
  ES.PANIC_GAP = 15;
  ES.PANIC_OFF_GAP = 10;
  ES.panicState = function (breadth, wasOn) {
    var b = breadth || {},
      N = b.now;
    var v = (Array.isArray(b.hist) ? b.hist : [])
      .map(function (r) {
        return Array.isArray(r) ? r[3] : null;
      })
      .filter(function (x) {
        return typeof x === 'number' && isFinite(x);
      })
      .sort(function (a, c) {
        return a - c;
      });
    var usual = v.length ? v[Math.floor(v.length / 2)] : null,
      cut = Math.max(ES.PANIC_LO, usual != null ? usual + ES.PANIC_GAP : ES.PANIC_LO),
      lo = N && typeof N.lo === 'number' && isFinite(N.lo) ? N.lo : null;
    return {
      lo: lo,
      usual: usual,
      cut: cut,
      on: lo != null && (wasOn ? lo > cut - ES.PANIC_OFF_GAP : lo >= cut),
    };
  };
  /**
   * « Les 3 des règles testées » (17/10/2026), sur les lignes publiées du classement (mom en %, liq en €) :
   * classée, comptes solides, pente forte, hausse sur 12 mois de +60 à +200 % (zone qui a le mieux continué sur 5 et 8 ans),
   * au moins 3 M€ échangés par jour ; priorité aux volumes en hausse (10 semaines ≥ 1,5 fois la moyenne de l'année), puis
   * par note décroissante, 2 sociétés par secteur au plus (simulation 1997-2026 : mieux qu'une seule dans 2 périodes sur 3, perte
   * maximale identique). Pour aller jusqu'à n (3, 5 ou 10), règles assouplies par paliers, signalés sur chaque société (pickWhy). Renvoie { picks, rejected, pool, pools }.
   * Test 1997-2026 (filtres sans les comptes) : +6,7 points à 6 mois ; avec volumes ≥ ×1,5 : +10,2 (positif dans chaque période).
   * Filtre des comptes mesuré sur mai 2024 - mai 2026 seulement (research/revue_pistes.py, comptes lus à chaque date) : +12,7
   * points à 6 mois avec, +8,6 sans (t 1,3) : gardé ; comptes lus à 90 ou 60 jours au lieu de 120 : pas mieux.
   * Depuis le 27/10/2026, une place sur 5 (2 sur 10, aucune sur 3) revient au meilleur 📣 démarrage sur bond qui n'est pas déjà
   * choisi : bond il y a 3 semaines au plus (3 fois le volume, ou 2 fois au plus haut de l'année), tendance haussière, société classée,
   * comptes solides, même liquidité, 2 par secteur ; à défaut, la place revient au 🎯 suivant. Portefeuille simulé 1998-2026
   * (5 lignes chaque semaine, gardées 6 mois) : +1,3 point par an (t 2,3), −0,3 sur 1998-2008 (nul), +1,9 sur 2009-2017, +2,6 sur
   * 2018-2026 ; sur 10 lignes, 8 + 2 : +0,9, positif dans chaque période. Abaisser le seuil de +60 % n'a rien apporté
   * (research/backtest/_selection_sim*.py).
   * o.bond : nombre de places 📣 ; o.bondNoteMin : note minimale du 📣 (celle de la sélection du lundi).
   */
  ES.pickThree = function (rows, opt) {
    var o = Object.assign({ n: 3, momMin: 60, momMax: 200, liqMin: 3e6, volMin: 1.5, perSec: 2 }, opt || {});
    var nb = o.bond != null ? o.bond : Math.floor(o.n / 5);
    var hot = function (r) {
      return r.vx != null && r.vx >= o.volMin ? 1 : 0;
    };
    var secOf = function (r) {
      return r.secEn || r.sector || '?';
    };
    var notPea = function (r) {
      return (
        r.pea === false ||
        (r.out || []).some(function (t) {
          return /PEA/.test(t);
        })
      );
    };
    // niveaux : 0 toutes les règles ; 1 pente moyenne acceptée, hausse dès +30 % ; 2 comptes mitigés ou pas encore lus, 1 M€/jour
    var tierOf = function (r) {
      var outs = (r.out || []).filter(function (t) {
        return !/PEA/.test(t);
      });
      if (outs.length || (o.peaOnly && notPea(r))) return null;
      if (r.dj != null || r.dayJump != null) return null; // variation d'un jour à vérifier : jamais proposée automatiquement
      if (r.vo != null && r.vo >= ES.VOL_WILD * 100) return null; // ⚡ cours très volatil : deux fois plus de chutes, sans gain
      if (ES.shortBlocks(r)) return null; // 🐻 vendue à découvert (Paris) : −11,6 points à 6 mois sur 2013-2026
      if (o.near && !(r.ratio != null && r.ratio >= 90 && r.ratio < 98)) return null;
      var m = r.mom,
        l = r.liq || 0;
      if (m == null || m > o.momMax) return null;
      if (r.acc === 'good' && r.sc === 'strong' && m >= o.momMin && l >= o.liqMin) return 0;
      if (r.acc === 'good' && (r.sc === 'strong' || r.sc === 'mid') && m >= 30 && l >= o.liqMin) return 1;
      if (r.acc !== 'bad' && (r.sc === 'strong' || r.sc === 'mid') && m >= 30 && l >= 1e6) return 2;
      return null;
    };
    var why = function (r) {
      if (
        r.out &&
        r.out.filter(function (t) {
          return !/PEA/.test(t);
        }).length
      )
        return 'écartée';
      if (o.peaOnly && notPea(r)) return 'hors PEA';
      if (r.dj != null || r.dayJump != null) return 'variation de plus de 40 % sur la dernière séance, à vérifier';
      if (r.vo != null && r.vo >= ES.VOL_WILD * 100)
        return '⚡ cours très volatil (' + r.vo + ' % par an) : deux fois plus de chutes, sans gain';
      if (ES.shortBlocks(r))
        return (
          '🐻 ' +
          String(r.sh).replace('.', ',') +
          ' % du capital vendu à découvert (' +
          r.shn +
          ' fonds) : à Paris, −11,6 points à 6 mois et 28 % de chutes sur 2013-2026'
        );
      if (o.near && !(r.ratio != null && r.ratio >= 90 && r.ratio < 98))
        return r.ratio >= 98
          ? 'au plus haut (filtre « 2 à 10 % sous le plus haut »)'
          : 'plus de 10 % sous son plus haut';
      if (r.acc !== 'good') return 'comptes pas solides ou pas encore lus';
      if (r.sc !== 'strong') return r.sc === 'mid' ? 'pente seulement moyenne' : 'pente légère ou pas de tendance';
      if (r.mom == null || r.mom < o.momMin) return 'hausse sur 12 mois inférieure à +' + o.momMin + ' %';
      if (r.mom > o.momMax) return 'déjà plus de +' + o.momMax + ' % sur 12 mois (chutes plus fréquentes)';
      if ((r.liq || 0) < o.liqMin) return 'moins de ' + o.liqMin / 1e6 + ' M€ échangés par jour';
      return null;
    };
    var TL = [
      'toutes les règles',
      'règle assouplie : pente moyenne ou hausse de +30 à +60 %',
      'règle assouplie : comptes mitigés ou pas encore lus',
    ];
    var cand = [[], [], []],
      rejected = [],
      promo = {};
    var bump = function (r) {
      return r.bp != null ? 1 : 0;
    };
    var wait = function (r) {
      return r.m10 != null && r.m10 < 0 ? 1 : 0;
    };
    // 📣 repêche la règle assouplie (pente moyenne ou +30 à +60 %) : 1997-2026, au-dessus de la moyenne 10 semaines,
    // assouplie avec 📣 +10,0 points à 6 mois contre +7,4 pour les règles strictes sans 📣, mieux dans chaque période (18/10/2026)
    (rows || []).forEach(function (r) {
      if (!r) return; // ligne absente : ignorée (entrées nulles, stress test du 22/10/2026)
      var t = tierOf(r);
      if (t === 1 && bump(r) && !wait(r)) {
        t = 0;
        promo[r.key] = 1;
      }
      if (t == null) {
        if (
          !(r.out || []).filter(function (x) {
            return !/PEA/.test(x);
          }).length
        )
          rejected.push({ r: r, why: why(r) || 'hors des règles' });
      } else cand[t].push(r);
    });
    // ⏸ sous sa moyenne 10 semaines : élan cassé, placée après les autres (1997-2026 : +4,9 points à 6 mois contre +7,3, chaque période)
    // priorité : 🔊 avec 📣, puis 🔊, puis 📣 seul, puis les autres
    var pri = function (r) {
      return 2 * hot(r) + bump(r);
    };
    var ord = function (a, b) {
      return pri(b) - pri(a) || wait(a) - wait(b) || b.note - a.note || (b.slope6 || 0) - (a.slope6 || 0);
    };
    cand.forEach(function (c) {
      c.sort(ord);
    });
    var picks = [],
      used = {},
      seen = {};
    var take = function (maxPerSec, lim) {
      for (var t = 0; t < 3 && picks.length < lim; t++)
        cand[t].forEach(function (r) {
          if (picks.length >= lim || used[r.key] || (seen[secOf(r)] || 0) >= maxPerSec) return;
          used[r.key] = 1;
          seen[secOf(r)] = (seen[secOf(r)] || 0) + 1;
          picks.push(
            Object.assign({}, r, {
              pickTier: t,
              pickWhy:
                (promo[r.key] ? TL[1] + ', repêchée par le 📣 bond sur gros volume' : TL[t]) +
                (seen[secOf(r)] > 1 ? ' ; ' + seen[secOf(r)] + 'e société du secteur' : ''),
              pickHot: !!hot(r),
              pickBump: !!bump(r),
              pickPromo: !!promo[r.key],
              pickWait: !!wait(r),
              pickNotPea: notPea(r),
            })
          );
        });
    };
    take(o.perSec, o.n - nb);
    if (picks.length < o.n - nb) take(o.perSec + 1, o.n - nb);
    if (nb > 0) {
      // 📣 démarrage sur bond : la place réservée, puis le 🎯 suivant s'il n'y en a pas
      var bondW = function (r) {
        var b = r.bp != null ? r.bp : null,
          h = r.bh != null ? r.bh : null;
        return b == null ? h : h == null ? b : Math.min(b, h);
      };
      var bc = (rows || [])
        .filter(function (r) {
          if (!r || used[r.key]) return false;
          var w = bondW(r);
          if (w == null || w > 3 || r.trend !== 'up' || r.acc !== 'good') return false;
          if (
            (r.out || []).filter(function (t) {
              return !/PEA/.test(t);
            }).length ||
            (o.peaOnly && notPea(r))
          )
            return false;
          if (r.dj != null || r.dayJump != null || (r.vo != null && r.vo >= ES.VOL_WILD * 100) || ES.shortBlocks(r))
            return false;
          if (o.near && !(r.ratio != null && r.ratio >= 90 && r.ratio < 98)) return false;
          if (r.mom == null || r.mom > o.momMax || (r.liq || 0) < o.liqMin) return false;
          return !(o.bondNoteMin != null && !(r.note >= o.bondNoteMin));
        })
        .sort(ord);
      var nbTaken = 0;
      bc.forEach(function (r) {
        if (nbTaken >= nb || picks.length >= o.n || used[r.key] || (seen[secOf(r)] || 0) >= o.perSec) return;
        used[r.key] = 1;
        seen[secOf(r)] = (seen[secOf(r)] || 0) + 1;
        nbTaken++;
        picks.push(
          Object.assign({}, r, {
            pickTier: 0,
            pickWhy:
              '📣 démarrage sur bond : place réservée (' +
              nb +
              ' sur ' +
              o.n +
              ')' +
              (seen[secOf(r)] > 1 ? ' ; ' + seen[secOf(r)] + 'e société du secteur' : ''),
            pickHot: !!hot(r),
            pickBump: !!bump(r),
            pickPromo: false,
            pickWait: !!wait(r),
            pickNotPea: notPea(r),
            pickBond: true,
          })
        );
      });
      take(o.perSec, o.n);
      if (picks.length < o.n) take(o.perSec + 1, o.n);
      // le 📣 à la fin de la liste (après le 🎯 qui complète, le cas échéant)
      picks = picks
        .filter(function (p) {
          return !p.pickBond;
        })
        .concat(
          picks.filter(function (p) {
            return p.pickBond;
          })
        );
    }
    cand.forEach(function (c, t) {
      c.forEach(function (r) {
        if (!used[r.key])
          rejected.push({
            r: r,
            why:
              t === 0
                ? (seen[secOf(r)] || 0) >= o.perSec
                  ? o.perSec === 1
                    ? "même secteur qu'une société mieux placée"
                    : 'déjà ' + o.perSec + ' sociétés de ce secteur, mieux placées'
                  : 'au-delà des ' + o.n + ' premières'
                : why(r) || TL[t],
          });
      });
    });
    rejected.sort(function (a, b) {
      return b.r.note - a.r.note;
    });
    return {
      picks: picks,
      rejected: rejected,
      pool: cand[0].length,
      all: cand[0], // toutes les sociétés qui réunissent toutes les règles (filtre 🎯 de la recherche)
      pools: cand.map(function (c) {
        return c.length;
      }),
    };
  };
  ES.pickN = ES.pickThree;
  /**
   * Classe de pente d'un canal haussier (rythme annuel de la régression sur 6 mois), seulement si la tendance de fond est haussière.
   * Seuils : +100 %/an (soit +41 % en 6 mois) et +30 %/an (+14 % en 6 mois).
   * Test historique (excès sur la société moyenne, 6 mois) : ≥ +100 %/an +4 points (5 et 8 ans), +30 à +100 % +1 à +2, < +30 % ≈ 0 ;
   * parmi les sociétés du classement : pente forte +4 à +5 points contre +1 à +2,5 pour les autres.
   */
  ES.slopeClass = function (slope, trend) {
    if (slope == null || trend !== 'up') return null;
    return slope >= 1
      ? { key: 'strong', label: 'pente forte', icon: '⬆⬆' }
      : slope >= 0.3
        ? { key: 'mid', label: 'pente moyenne', icon: '⬆' }
        : { key: 'light', label: 'pente légère', icon: '↗' };
  };
  /** Bonus ou malus des dirigeants à partir du score des initiés (fenêtre de 3 mois) : { buys, ceo, multi, netSeller, ceoSale }. */
  ES.rankInsiders = function (ins, cfg) {
    var R = cfg.rank,
      out = { pts: 0, items: [] };
    if (!ins) return out;
    var add = function (p, t) {
      out.pts += p;
      out.items.push({ points: p, label: t });
    };
    // petit bonus seulement : un achat publié n'a pas fait mieux que le hasard sur nos données (environ 4 000 cas) ; sans biais du
    // survivant (28/11/2026, research/survivant_restes.py) : achat +0,4 point à 6 mois, vendeurs nets −2,9 (t −3,1) : malus justifié
    if (ins.buys)
      add(3, ins.buys > 1 ? ins.buys + ' achats de dirigeants en 3 mois' : 'un dirigeant a acheté ces 3 derniers mois');
    if (ins.ceo) add(1, 'le DG ou le DAF achète');
    if (ins.multi) add(1, ins.multi + ' dirigeants différents achètent');
    if (ins.netSeller) add(-10, "les dirigeants vendent plus qu'ils n'achètent");
    if (ins.ceoSale) add(-5, 'le DG ou le DAF vend');
    out.pts = clamp(out.pts, R.insFloor, R.w.insiders);
    return out;
  };
  /**
   * Classement : items [{ key, name, country, sector, turnoverEur, pea, f (ES.rankFeatures), acc, ins }]
   *   acc : null (comptes non lus) ou { key: good | mixed | bad | na, f9, loss, alt, fin } ; ins : voir ES.rankInsiders.
   * Rangs centiles (force relative, volatilité) calculés parmi les sociétés liquides et éligibles au PEA.
   */
  ES.rankUniverse = function (items, cfg, ctx) {
    var today = ctx && ctx.today;
    var R = cfg.rank,
      W = R.w,
      pool = (items || []).filter(function (x) {
        return x && x.f && x.f.mom != null && (x.turnoverEur || 0) >= R.minTurnoverEur;
      }); // hors PEA compris depuis le 18/10/2026 (Suisse, Royaume-Uni, foncières)
    var pctOf = function (vals) {
      var srt = vals.slice().sort(function (a, b) {
          return a - b;
        }),
        n = srt.length;
      return function (v) {
        if (!n || v == null) return null;
        var lo = 0,
          hi = n;
        while (lo < hi) {
          var m = (lo + hi) >> 1;
          if (srt[m] < v) lo = m + 1;
          else hi = m;
        }
        var lo2 = lo;
        while (lo2 < n && srt[lo2] === v) lo2++;
        return (lo + (lo2 - lo) / 2) / n;
      };
    };
    var momP = pctOf(
        pool.map(function (x) {
          return x.f.mom;
        })
      ),
      volP = pctOf(
        pool
          .filter(function (x) {
            return x.f.vol != null;
          })
          .map(function (x) {
            return x.f.vol;
          })
      );
    var pc = function (v) {
      return Math.round(v * 100);
    };
    var rows = (items || []).filter(Boolean).map(function (x) {
      var f = x.f || {},
        out = [],
        parts = {},
        why = [],
        warn = [],
        acc = x.acc;
      if ((x.turnoverEur || 0) < R.minTurnoverEur)
        out.push(
          'peu liquide : ' +
            (x.turnoverEur != null ? fmtEur(x.turnoverEur) : 'volume inconnu') +
            ' échangés par jour (minimum ' +
            fmtEur(R.minTurnoverEur) +
            ')'
        );
      if (x.pea === false) warn.push('hors PEA : compte-titres seulement');
      if (f.mom == null) out.push("moins d'un an de cours : tendance incalculable");
      var mp = f.mom != null ? momP(f.mom) : null,
        vp = f.vol != null ? volP(f.vol) : null;
      if (mp != null && mp < 1 / 3) out.push('cours parmi le tiers le plus faible du marché sur 12 mois');
      if (acc && acc.key === 'bad')
        out.push('comptes en dégradation' + (acc.f9 != null ? ' (F-score ' + acc.f9 + '/9)' : ''));
      if (acc && acc.loss) out.push('dernier exercice en perte');
      if (acc && acc.alt === 'distress') out.push("bilan en zone de détresse (score d'Altman)");
      // garde-fou : cours journalier figé (Yahoo ne met plus le titre à jour) : écarté tant qu'il n'est pas frais
      if (today && x.lastDay && ES.daysBetween(x.lastDay, today) > 7)
        out.push('cours figé depuis le ' + x.lastDay + ' (Yahoo ne met plus ce titre à jour) : à vérifier');
      if (f.jump)
        out.push(
          'saut de cours anormal (' +
            (f.jump.x >= 1
              ? '×' + f.jump.x.toFixed(1).replace('.', ',')
              : '−' + Math.round((1 - f.jump.x) * 100) + ' %') +
            ' en une semaine, il y a ' +
            (f.jump.ago ? f.jump.ago + ' sem.' : "moins d'une semaine") +
            ") : regroupement d'actions non ajusté ou événement exceptionnel, à vérifier"
        );
      // 2. tendance
      parts.mom = mp != null ? Math.round(W.mom * mp) : 0;
      if (mp != null)
        why.push(
          'plus fort que ' +
            pc(mp) +
            ' % des sociétés sur 12 mois' +
            (f.mom != null ? ' (' + (f.mom >= 0 ? '+' : '') + Math.round(f.mom * 100) + ' %)' : '')
        );
      parts.high = f.ratio != null ? Math.round(W.high * clamp((f.ratio - R.highFloor) / (1 - R.highFloor), 0, 1)) : 0;
      if (f.ratio != null)
        why.push(
          f.ratio >= 0.995
            ? 'à son plus haut sur un an'
            : 'à ' + Math.max(1, Math.round((1 - f.ratio) * 100)) + ' % de son plus haut sur un an'
        );
      parts.trend = f.trend === 'up' ? W.trend : f.trend === 'part' ? Math.round(W.trend / 3) : 0;
      if (f.trend)
        (f.trend === 'up' ? why : warn).push(
          f.trend === 'up'
            ? 'tendance de fond haussière (MM50 au-dessus de la MM200)'
            : f.trend === 'part'
              ? 'cours au-dessus de sa MM200, sans tendance confirmée'
              : 'cours sous sa moyenne 200 séances'
        );
      if (f.dayJump != null)
        warn.push(
          'variation de ' +
            (f.dayJump > 0 ? '+' : '') +
            f.dayJump +
            " % sur la dernière séance : vérifier l'information (ou une erreur de cours) avant d'acheter"
        );
      if (x.short && x.short.pct >= ES.SHORT_MIN)
        warn.push(
          '🐻 ' +
            String(x.short.pct).replace('.', ',') +
            ' % du capital vendu à découvert par ' +
            x.short.n +
            ' fonds : les sociétés en tendance ainsi visées ont fait moins bien que les autres (2013-2026)'
        );
      if (f.vol52 != null && f.vol52 >= ES.VOL_WILD)
        warn.push(
          '⚡ cours très volatil (' +
            Math.round(f.vol52 * 100) +
            ' % par an) : sur 29 ans, deux fois plus de chutes de 25 % pour aucun gain'
        );
      if (f.bump != null)
        why.push(
          '📣 bond sur gros volume ' +
            (f.bump ? 'il y a ' + f.bump + ' semaine' + (f.bump > 1 ? 's' : '') : 'cette semaine') +
            ' : les marchés digèrent souvent lentement une bonne nouvelle'
        );
      if (f.volx != null && f.volx >= ES.VOL_SURGE)
        why.push(
          'volumes ×' +
            String(f.volx).replace('.', ',') +
            " sur 10 semaines par rapport à l'année : des acheteurs s'accumulent"
        );
      if (f.brk != null)
        why.push(
          'signal précoce : nouveau plus haut sur un an après 6 mois de base (' +
            (f.brk ? 'il y a ' + f.brk + ' sem.' : 'cette semaine') +
            ')'
        );
      var sc = ES.slopeClass(f.slope, f.trend);
      if (sc)
        (sc.key === 'light' ? warn : why).push(
          'canal haussier en ' +
            sc.label +
            ' (rythme de ' +
            (f.slope >= 0 ? '+' : '') +
            Math.round((Math.sqrt(1 + f.slope) - 1) * 100) +
            ' % en 6 mois)'
        );
      // 3. comptes
      parts.accounts = !acc
        ? Math.round(W.accounts * 0.4)
        : acc.fin
          ? Math.round(W.accounts / 2)
          : acc.key === 'good'
            ? W.accounts
            : acc.key === 'mixed'
              ? Math.round(W.accounts / 2)
              : acc.key === 'bad'
                ? 0
                : Math.round(W.accounts * 0.4);
      if (acc && acc.key === 'good' && !acc.fin)
        why.push('comptes solides' + (acc.f9 != null ? ' (F-score ' + acc.f9 + '/9)' : ''));
      else
        warn.push(
          !acc
            ? 'comptes pas encore lus'
            : acc.fin
              ? 'banque ou assurance : F-score non applicable'
              : acc.key === 'mixed'
                ? 'comptes mitigés' + (acc.f9 != null ? ' (F-score ' + acc.f9 + '/9)' : '')
                : acc.key === 'bad'
                  ? 'comptes en dégradation'
                  : acc.stale
                    ? 'derniers comptes annuels complets de plus de 18 mois (exercice clos le ' +
                      acc.stale +
                      ') : traités comme non lus'
                    : 'comptes insuffisants pour conclure'
        );
      // 4. calme du cours
      parts.calm = vp == null ? Math.round(W.calm / 2) : vp < 1 / 3 ? W.calm : vp < 2 / 3 ? Math.round(W.calm / 2) : 0;
      if (W.calm) {
        if (vp != null && vp < 1 / 3) why.push('cours calme');
        else if (vp != null && vp >= 2 / 3) warn.push('cours agité');
      }
      // 5. dirigeants
      var ins = ES.rankInsiders(x.ins, cfg);
      parts.insiders = ins.pts;
      ins.items.forEach(function (it) {
        (it.points > 0 ? why : warn).push(it.label);
      });
      if ((x.turnoverEur || 0) >= R.minTurnoverEur && x.turnoverEur < 3 * R.minTurnoverEur)
        warn.push('liquidité juste suffisante (' + fmtEur(x.turnoverEur) + ' par jour)');
      var note = clamp(
        Object.keys(parts).reduce(function (t, k) {
          return t + parts[k];
        }, 0),
        0,
        100
      );
      var v = out.length
        ? { key: 'out', icon: '⛔', label: 'Écartée' }
        : note >= R.top
          ? { key: 'top', icon: '🟢', label: 'En tête' }
          : note >= R.good
            ? { key: 'good', icon: '🟡', label: 'Solide' }
            : { key: 'mid', icon: '⚪', label: 'Sans plus' };
      return {
        key: x.key,
        isin: x.isin || null,
        sym: x.sym || null,
        name: x.name,
        country: x.country || null,
        sector: x.sector || null,
        turnoverEur: x.turnoverEur,
        note: note,
        parts: parts,
        verdict: v,
        out: out,
        why: why,
        warn: warn,
        momPct: mp,
        volPct: vp,
        mom: f.mom,
        ratio: f.ratio,
        trend: f.trend || null,
        ret6m: f.ret6m,
        last: f.last,
        insItems: ins.items,
        acc: acc ? (acc.fin ? 'fin' : acc.key) : null,
        slope: f.slope != null ? Math.round(f.slope * 1000) / 1000 : null,
        r2: f.r2 != null ? Math.round(f.r2 * 100) / 100 : null,
        slopeCls: (ES.slopeClass(f.slope, f.trend) || {}).key || null,
        brk: f.brk != null ? f.brk : null,
        volx: f.volx != null ? f.volx : null,
        pea: x.pea !== false,
        dayJump: f.dayJump != null ? f.dayJump : null,
        vola: f.vol52 != null ? Math.round(f.vol52 * 100) : null,
        bump: f.bump != null ? f.bump : null,
        bumpHi: f.bumpHi != null ? f.bumpHi : null,
        flagB: f.flagB != null ? f.flagB : null,
        dayBond: f.dayBond != null ? f.dayBond : null,
        dayBondPct: f.dayBondPct != null ? f.dayBondPct : null,
        dayBondVx: f.dayBondVx != null ? f.dayBondVx : null,
        dayBondLo: f.dayBondLo != null ? f.dayBondLo : null,
        ma10: f.sma50 > 0 && f.last > 0 ? Math.round((f.last / f.sma50 - 1) * 1000) / 10 : null,
        short: x.short || null,
        currency: x.currency || null,
      };
    });
    rows.sort(function (a, b) {
      return (a.out.length ? 1 : 0) - (b.out.length ? 1 : 0) || b.note - a.note || (b.momPct || 0) - (a.momPct || 0);
    });
    var k = 0;
    rows.forEach(function (r) {
      if (!r.out.length) r.pos = ++k;
    });
    return rows;
  };

  /**
   * Indicateurs techniques classiques, pour les filtres de la recherche (18/11/2026, François : « il manque les indicateurs
   * techniques comme MM50 > MM200 ») ; clôtures journalières, un an de cours. Ce que disent les tests (research/README.md) :
   * golden cross 50/200 −0,6 point à 6 mois face à la moyenne des sociétés, death cross −1,6 (et pas un signal de vente pour une
   * ligne 🎯), RSI et MACD sans effet stable une fois le momentum pris en compte ; seule la position au-dessus de la MM50 a été
   * retenue par la méthode (feu vert du 🎯). Bandes de Bollinger : pas testées ici.
   * → { g : 1 si MM50 > MM200 ; a2 : 1 si cours > MM200 ; u2 : 1 si MM200 en hausse sur 21 séances ; xg / xd : séances depuis un
   * golden / death cross 50/200 (dans les 40 dernières) ; e2 : écart à la MM200 (%) ; rsi : RSI 14 (Wilder) ; mc : MACD 12, 26, 9 :
   * 'hh' au-dessus du signal et de 0, 'hl' au-dessus du signal sous 0, 'lh' sous le signal au-dessus de 0, 'll' sous les deux ;
   * bb : Bollinger 20 séances, 2 écarts types : 1 au-dessus de la bande haute, −1 sous la basse, 0 dedans ; p1 / p3 : variation
   * sur 21 / 63 séances (%) } ; champs absents faute d'historique ; null sous 64 séances.
   */
  ES.techInd = function (daily) {
    var D = (daily || []).filter(function (v) {
        return v > 0;
      }),
      n = D.length;
    if (n < 64) return null;
    var cs = [0];
    for (var i = 0; i < n; i++) cs.push(cs[i] + D[i]);
    var sma = function (t, L) {
      return t >= L - 1 ? (cs[t + 1] - cs[t + 1 - L]) / L : null;
    };
    var r1 = function (v) {
      return Math.round(v * 10) / 10;
    };
    var c = D[n - 1],
      o = {};
    var m50 = sma(n - 1, 50),
      m200 = sma(n - 1, 200);
    if (m200 != null) {
      o.g = m50 > m200 ? 1 : 0;
      o.a2 = c > m200 ? 1 : 0;
      o.e2 = r1((c / m200 - 1) * 100);
      var m200b = sma(n - 22, 200);
      if (m200b != null) o.u2 = m200 > m200b ? 1 : 0;
      // dernier croisement des moyennes 50 et 200 dans les 40 dernières séances
      for (var t = n - 1; t >= Math.max(200, n - 40); t--) {
        var s1 = sma(t, 50) > sma(t, 200),
          s0 = sma(t - 1, 50) > sma(t - 1, 200);
        if (s1 !== s0) {
          o[s1 ? 'xg' : 'xd'] = n - 1 - t;
          break;
        }
      }
    }
    // RSI 14 de Wilder
    var ag = 0,
      al = 0;
    for (var k = 1; k <= 14; k++) {
      var d0 = D[k] - D[k - 1];
      if (d0 > 0) ag += d0;
      else al -= d0;
    }
    ag /= 14;
    al /= 14;
    for (var k2 = 15; k2 < n; k2++) {
      var d1 = D[k2] - D[k2 - 1];
      ag = (ag * 13 + (d1 > 0 ? d1 : 0)) / 14;
      al = (al * 13 + (d1 < 0 ? -d1 : 0)) / 14;
    }
    o.rsi = al === 0 ? 100 : Math.round(100 - 100 / (1 + ag / al));
    // MACD 12, 26, 9 (moyennes exponentielles amorcées sur la première clôture, signal sur le MACD dès la 26e séance)
    var e12 = D[0],
      e26 = D[0],
      sig = null,
      macd = 0;
    for (var j = 1; j < n; j++) {
      e12 += (2 / 13) * (D[j] - e12);
      e26 += (2 / 27) * (D[j] - e26);
      macd = e12 - e26;
      if (j === 25) sig = macd;
      else if (j > 25) sig += (2 / 10) * (macd - sig);
    }
    o.mc = (macd > sig ? 'h' : 'l') + (macd > 0 ? 'h' : 'l');
    // Bandes de Bollinger 20 séances, 2 écarts types
    var m20 = sma(n - 1, 20),
      v20 = 0;
    for (var b = n - 20; b < n; b++) v20 += (D[b] - m20) * (D[b] - m20);
    var sd20 = Math.sqrt(v20 / 20);
    o.bb = c > m20 + 2 * sd20 ? 1 : c < m20 - 2 * sd20 ? -1 : 0;
    o.p1 = r1((c / D[n - 22] - 1) * 100);
    o.p3 = r1((c / D[n - 64] - 1) * 100);
    return o;
  };
  /**
   * Trend Template de Minervini (clôtures journalières, un an au moins) : cours au-dessus des moyennes 50, 150 et 200 séances,
   * MM50 > MM150 > MM200, MM200 en hausse sur un mois, cours au moins 30 % au-dessus du plus bas et à moins de 25 % du plus haut sur un an.
   */
  ES.trendTemplate = function (daily) {
    var D = (daily || []).filter(function (v) {
        return v > 0;
      }),
      n = D.length;
    if (n < 222) return null;
    var avg = function (k, L) {
      var t = 0;
      for (var j = k - L + 1; j <= k; j++) t += D[j];
      return t / L;
    };
    var c = D[n - 1],
      m50 = avg(n - 1, 50),
      m150 = avg(n - 1, 150),
      m200 = avg(n - 1, 200),
      m200b = avg(n - 21, 200);
    var y = D.slice(-252),
      hi = Math.max.apply(null, y),
      lo = Math.min.apply(null, y);
    var rules = [
      c > m150 && c > m200,
      m150 > m200,
      m200 > m200b,
      m50 > m150 && m50 > m200,
      c > m50,
      c >= 1.3 * lo,
      c >= 0.75 * hi,
    ];
    return { ok: rules.every(Boolean), n: rules.filter(Boolean).length, of: 7 };
  };
  /**
   * Psychologie du marché, à partir des clôtures hebdomadaires de toutes les sociétés cotées (dates communes) :
   * ampleur = part des sociétés en tendance de fond haussière (MM10 > MM40 semaines et cours > MM40), part au plus haut et au plus bas
   * de l'année ; historique de l'ampleur et résultat moyen d'une société 3 et 6 mois plus tard selon le tiers d'ampleur.
   */
  ES.marketBreadth = function (dates, series, opts) {
    opts = opts || {};
    var keys = Object.keys(series || {}),
      nD = (dates || []).length,
      rows = [],
      H = [13, 26];
    for (var t = 52; t < nD; t++) {
      var up = 0,
        n = 0,
        hi = 0,
        lo = 0,
        fw = { 13: [], 26: [] };
      keys.forEach(function (k) {
        var p = series[k];
        if (!(p[t] > 0)) return;
        var w = [];
        for (var j = t - 51; j <= t; j++) if (p[j] > 0) w.push(p[j]);
        if (w.length < 45) return;
        var m40 = mean(w.slice(-40)),
          m10 = mean(w.slice(-10)),
          mx = Math.max.apply(null, w),
          mn = Math.min.apply(null, w);
        n++;
        if (m10 > m40 && p[t] > m40) up++;
        if (p[t] >= mx * 0.98) hi++;
        if (p[t] <= mn * 1.02) lo++;
        H.forEach(function (h) {
          if (t + h < nD && p[t + h] > 0) fw[h].push(clamp(p[t + h] / p[t] - 1, -0.6, 1.5));
        });
      });
      if (n < (opts.minCross || 100)) continue;
      rows.push({
        d: dates[t],
        up: up / n,
        hi: hi / n,
        lo: lo / n,
        n: n,
        f13: fw[13].length > 50 ? mean(fw[13]) : null,
        f26: fw[26].length > 50 ? mean(fw[26]) : null,
      });
    }
    // semaine en cours à peine couverte (lundi soir : la barre de la nouvelle semaine n'existe encore que pour quelques titres, surtout
    // peu échangés, aux cours figés, donc « au plus bas » et « au plus haut » à la fois) : écartée. Le 28/12/2026, calcul de secours sur
    // les 5 ans du catalogue : 139 sociétés au lieu d'environ 3 000, dont 27 % « au plus bas de l'année », fausse panique générale
    while (rows.length > 1 && rows[rows.length - 1].n < 0.5 * rows[rows.length - 2].n) rows.pop();
    if (!rows.length) return null;
    // indice équipondéré (moyenne des variations hebdomadaires) : variation sur 52 semaines, pour l'alerte « krach du momentum »
    var idx = [1];
    for (var u = 1; u < nD; u++) {
      var rr0 = [];
      keys.forEach(function (k) {
        var p = series[k];
        if (p[u] > 0 && p[u - 1] > 0) rr0.push(clamp(p[u] / p[u - 1] - 1, -0.5, 1));
      });
      idx.push(idx[u - 1] * (1 + (rr0.length >= 30 ? mean(rr0) : 0)));
    }
    // à la date de la dernière ligne gardée (semaine en cours écartée ci-dessus : sa variation ne compte pas non plus)
    var tN = dates.lastIndexOf(rows[rows.length - 1].d);
    var m52 = tN > 51 ? +((idx[tN] / idx[tN - 52] - 1) * 100).toFixed(1) : null;
    var srt = rows
        .map(function (r) {
          return r.up;
        })
        .sort(function (a, b) {
          return a - b;
        }),
      c1 = srt[Math.floor(srt.length / 3)],
      c2 = srt[Math.floor((2 * srt.length) / 3)];
    var reg = function (r) {
        return r.up < c1 ? 'low' : r.up > c2 ? 'high' : 'mid';
      },
      out = { low: {}, mid: {}, high: {} };
    ['low', 'mid', 'high'].forEach(function (g) {
      var rr = rows.filter(function (r) {
        return reg(r) === g;
      });
      H.forEach(function (h) {
        var v = rr
          .map(function (r) {
            return r['f' + h];
          })
          .filter(function (x) {
            return x != null;
          });
        out[g]['h' + h] = v.length
          ? {
              mean: +(mean(v) * 100).toFixed(1),
              weeks: v.length,
              pos: Math.round(
                (v.filter(function (x) {
                  return x > 0;
                }).length /
                  v.length) *
                  100
              ),
            }
          : null;
      });
    });
    var last = rows[rows.length - 1],
      below = srt.filter(function (v) {
        return v < last.up;
      }).length;
    return {
      now: {
        date: last.d,
        up: +(last.up * 100).toFixed(1),
        hi: +(last.hi * 100).toFixed(1),
        lo: +(last.lo * 100).toFixed(1),
        n: last.n,
        regime: reg(last),
        pct: Math.round((below / srt.length) * 100),
        m52: m52,
      },
      cuts: [+(c1 * 100).toFixed(1), +(c2 * 100).toFixed(1)],
      regimes: out,
      from: rows[0].d,
      to: last.d,
      hist: rows
        .filter(function (r, k) {
          return k % 2 === 0 || k === rows.length - 1;
        })
        .map(function (r) {
          return [r.d, +(r.up * 100).toFixed(1), +(r.hi * 100).toFixed(1), +(r.lo * 100).toFixed(1)];
        }),
    };
  };
  /** Sélection de la semaine du classement : les N premières sociétés non écartées, aux comptes lus, dont la note atteint le seuil. */
  ES.rankSelection = function (rows, cfg) {
    var R = cfg.rank;
    // comptes lus exigés : une société dont on ne connaît ni la perte éventuelle ni le F-score n'est pas proposée
    // l'email du lundi suit les règles du bouton 🎯 (17-18/10/2026) : PEA seulement, comptes solides, pente forte ou moyenne,
    // hausse sur 12 mois de +30 à +200 %, volumes en hausse d'abord, 2 sociétés par secteur au plus ; note minimale gardée
    var slim = (rows || []).filter(Boolean).map(function (r) {
      var eng = r.slopeCls !== undefined; // ligne du moteur (hausse en fraction, liquidité en €) ou ligne publiée (hausse en %)
      return {
        key: r.key,
        note: r.note,
        out: r.out,
        acc: r.acc,
        pea: r.pea,
        secEn: r.secEn || r.sector,
        sector: r.sector,
        sc: r.slopeCls !== undefined ? r.slopeCls : r.sc,
        // mêmes arrondis que les lignes publiées (hausse au dixième de point, liquidité à l'euro) : l'email et la page donnent la même
        // liste aux limites (22/10/2026 : +29,956 % publié 30,0 %, palier différent d'un côté à l'autre)
        mom: r.mom != null && eng ? +(r.mom * 100).toFixed(1) : r.mom,
        ratio: r.ratio != null && eng ? +(r.ratio * 100).toFixed(1) : r.ratio,
        dj: r.dayJump != null ? r.dayJump : r.dj,
        liq: r.turnoverEur != null ? Math.round(r.turnoverEur) : r.liq,
        vx: r.volx !== undefined ? r.volx : r.vx,
        vo: r.vola !== undefined ? r.vola : r.vo,
        m10: r.ma10 !== undefined ? r.ma10 : r.m10,
        bp: r.bump !== undefined ? r.bump : r.bp,
        bh: r.bumpHi !== undefined ? r.bumpHi : r.bh,
        fd: r.flagB !== undefined ? r.flagB : r.fd,
        trend: r.trend,
        sh: r.short !== undefined ? (r.short ? r.short.pct : null) : r.sh,
        shn: r.short ? r.short.n : r.shn,
        shc: r.short ? r.short.cc : r.shc,
        _r: r,
      };
    });
    // 📣 : place réservée prise seulement par une note d'au moins selMin (sinon le 🎯 suivant), comme les autres lignes du lundi
    // même réglage PEA que le 🎯, le 💎 et le feu vert (codé « true » jusqu'au 07/11/2026 : le réglage était ignoré ici seulement)
    return ES.pickN(slim, {
      n: R.selSize,
      peaOnly: ((cfg && cfg.selection) || {}).peaOnly !== false,
      bondNoteMin: R.selMin,
    })
      .picks.filter(function (p) {
        return p.pickTier < 2 && p.note >= R.selMin;
      })
      .map(function (p) {
        return p.pickBond ? Object.assign({}, p._r, { pickBond: true }) : p._r;
      });
  };
  /**
   * Étude de contrôle, recalculée chaque soir : clôtures hebdomadaires de toutes les sociétés (dates communes), chaque
   * semaine on compare le résultat à 3 et 6 mois des sociétés d'un groupe à celui du titre moyen de l'univers la même semaine.
   * dates : [date…] ; series : { clé: [clôture | null…] } alignées sur dates ; opts.insiders : { clé: [dates de publication triées] } ;
   * opts.accounts : { clé: [{ from, key, loss, alt }] } (comptes connus à partir de « from »).
   * t : moyenne des écarts hebdomadaires / erreur type, divisé par √h (recouvrement des fenêtres) : ordre de grandeur, prudent.
   */
  ES.FACTOR_GROUPS = [
    ['rankTop', 'Les 20 % les mieux notés par la partie « cours » du barème'],
    ['trend', 'Tendance de fond haussière (MM50 > MM200, cours > MM200)'],
    ['momTop', 'Force relative 12 mois : tiers le plus fort'],
    ['momLow', 'Force relative 12 mois : tiers le plus faible'],
    ['nearHigh', 'À moins de 10 % du plus haut sur un an'],
    ['deep', '40 % ou plus sous le plus haut sur un an'],
    ['calm', 'Cours le plus calme (tiers)'],
    ['wild', 'Cours le plus agité (tiers)'],
    ['accGood', 'Comptes solides (publiés à la date)'],
    ['accBad', 'Comptes en dégradation, perte ou bilan en détresse'],
    ['ins', 'Achat de dirigeant publié dans les 3 derniers mois'],
    ['insTrend', 'Achat de dirigeant et tendance haussière'],
    ['insDeep', 'Achat de dirigeant à 40 % ou plus sous le plus haut'],
  ];
  ES.factorStudy = function (dates, series, opts) {
    opts = opts || {};
    var H = opts.horizons || [13, 26],
      minCross = opts.minCross || 100,
      keys = Object.keys(series || {}),
      nD = (dates || []).length;
    var ins = opts.insiders || {},
      accs = opts.accounts || {};
    var feats = {}; // feats[k] = tableau par semaine
    keys.forEach(function (key) {
      var p = series[key],
        fa = new Array(nD);
      for (var t = 52; t < nD; t++) {
        if (!(p[t] > 0) || !(p[t - 4] > 0) || !(p[t - 52] > 0)) continue;
        var win = [];
        for (var j = t - 51; j <= t; j++) {
          if (p[j] > 0) win.push(p[j]);
        }
        if (win.length < 45) continue;
        var hi = Math.max.apply(null, win),
          ma40 = mean(win.slice(-40)),
          ma10 = mean(win.slice(-10)),
          r = [];
        for (var q = t - 25; q <= t; q++) if (p[q] > 0 && p[q - 1] > 0) r.push(p[q] / p[q - 1] - 1);
        var mr = mean(r),
          vol =
            r.length > 15
              ? Math.sqrt(
                  r.reduce(function (a, x) {
                    return a + (x - mr) * (x - mr);
                  }, 0) / r.length
                )
              : null;
        var fw = {};
        H.forEach(function (h) {
          if (t + h < nD && p[t + h] > 0) fw[h] = clamp(p[t + h] / p[t] - 1, -0.6, 1.5);
        });
        var d = dates[t],
          lb = ins[key],
          hasIns = false;
        if (lb && lb.length) {
          var from = dates[t - 13];
          for (var b = 0; b < lb.length; b++)
            if (lb[b] > from && lb[b] <= d) {
              hasIns = true;
              break;
            }
        }
        var ac = null;
        (accs[key] || []).forEach(function (a) {
          if (a.from <= d) ac = a;
        });
        fa[t] = {
          mom: p[t - 4] / p[t - 52] - 1,
          ratio: p[t] / hi,
          trend: ma10 > ma40 && p[t] > ma40,
          part: p[t] > ma40,
          vol: vol,
          fw: fw,
          ins: hasIns,
          acc: ac,
        };
      }
      feats[key] = fa;
    });
    var R = (opts.cfg && opts.cfg.rank) || ES.DEFAULT_CONFIG.rank,
      out = {},
      weeks = 0;
    H.forEach(function (h) {
      out['h' + h] = {};
      ES.FACTOR_GROUPS.forEach(function (g) {
        out['h' + h][g[0]] = { diffs: [], n: 0, beat: 0 };
      });
    });
    for (var t = 52; t < nD; t++) {
      var cs = [];
      keys.forEach(function (key) {
        var x = feats[key][t];
        if (x) cs.push(x);
      });
      if (cs.length < minCross) continue;
      weeks++;
      var srt = function (k) {
        return cs
          .filter(function (x) {
            return x[k] != null;
          })
          .map(function (x) {
            return x[k];
          })
          .sort(function (a, b) {
            return a - b;
          });
      };
      var ms = srt('mom'),
        vs = srt('vol'),
        q = function (a, v) {
          var lo = 0,
            hi = a.length;
          while (lo < hi) {
            var m = (lo + hi) >> 1;
            if (a[m] < v) lo = m + 1;
            else hi = m;
          }
          return lo / a.length;
        };
      cs.forEach(function (x) {
        x.mp = q(ms, x.mom);
        x.vp = x.vol != null ? q(vs, x.vol) : null;
        x.px =
          R.w.mom * x.mp +
          R.w.high * clamp((x.ratio - R.highFloor) / (1 - R.highFloor), 0, 1) +
          (x.trend ? R.w.trend : x.part ? R.w.trend / 3 : 0);
      });
      var pxs = cs
          .map(function (x) {
            return x.px;
          })
          .sort(function (a, b) {
            return a - b;
          }),
        cut = pxs[Math.floor(pxs.length * 0.8)];
      var G = {
        rankTop: function (x) {
          return x.px >= cut;
        },
        trend: function (x) {
          return x.trend;
        },
        momTop: function (x) {
          return x.mp >= 2 / 3;
        },
        momLow: function (x) {
          return x.mp < 1 / 3;
        },
        nearHigh: function (x) {
          return x.ratio >= 0.9;
        },
        deep: function (x) {
          return x.ratio <= 0.6;
        },
        calm: function (x) {
          return x.vp != null && x.vp < 1 / 3;
        },
        wild: function (x) {
          return x.vp != null && x.vp >= 2 / 3;
        },
        accGood: function (x) {
          return x.acc && x.acc.key === 'good' && !x.acc.loss;
        },
        accBad: function (x) {
          return x.acc && (x.acc.key === 'bad' || x.acc.loss || x.acc.alt === 'distress');
        },
        ins: function (x) {
          return x.ins;
        },
        insTrend: function (x) {
          return x.ins && x.trend;
        },
        insDeep: function (x) {
          return x.ins && x.ratio <= 0.6;
        },
      };
      H.forEach(function (h) {
        var all = cs.filter(function (x) {
          return x.fw[h] != null;
        });
        if (all.length < minCross) return;
        var m = mean(
          all.map(function (x) {
            return x.fw[h];
          })
        );
        ES.FACTOR_GROUPS.forEach(function (g) {
          var o = out['h' + h][g[0]],
            v = all.filter(G[g[0]]).map(function (x) {
              return x.fw[h] - m;
            });
          if (!v.length) return;
          o.diffs.push(mean(v));
          o.n += v.length;
          o.beat += v.filter(function (y) {
            return y > 0;
          }).length;
        });
      });
    }
    var res = {
      from: null,
      to: null,
      weeks: weeks,
      companies: keys.length,
      horizons: H,
      groups: ES.FACTOR_GROUPS.map(function (g) {
        return { key: g[0], label: g[1] };
      }),
    };
    res.from = nD > 52 ? dates[52] : null;
    res.to = nD ? dates[nD - 1] : null;
    H.forEach(function (h) {
      var o = out['h' + h],
        r = {};
      Object.keys(o).forEach(function (k) {
        var d = o[k].diffs;
        if (d.length < 10) {
          r[k] = { n: o[k].n, weeks: d.length };
          return;
        }
        var md = mean(d),
          sd = Math.sqrt(
            d.reduce(function (a, x) {
              return a + (x - md) * (x - md);
            }, 0) /
              (d.length - 1)
          );
        r[k] = {
          mean: +(md * 100).toFixed(2),
          beat: Math.round((o[k].beat / o[k].n) * 100),
          t: sd ? +(md / (sd / Math.sqrt(d.length)) / Math.sqrt(h)).toFixed(1) : null,
          n: o[k].n,
          weeks: d.length,
        };
      });
      res['h' + h] = r;
    });
    return res;
  };
  /**
   * 📑 Lecture des comptes publiés par une IA (scrapers/comptes_ia.py, Claude Haiku ; demande de François du 25/11/2026) : une
   * lecture par société (data/comptes_ia.json, clé ISIN ou symbole du classement), refaite à chaque nouvelle période publiée.
   * Affichage (fiche), ligne de l'email de la sélection et email des nouveaux comptes seulement : n'entre dans aucune règle. Ni les
   * points d'alerte (al : sept cas chiffrés, calculés par comptes_ia.alertes) ni le conseil ne viennent de l'IA : le conseil découle
   * de l'avis et des points d'alerte, la règle testée restant la référence.
   * c : { per : fin de la période lue, nat : exercice / trimestre / semestre, at : date de lecture, res : résumé, f / w : points
   * forts / faibles, i : up / down / flat (effet possible sur le cours), a : fav / mit / def (avis), al : point d'alerte, pub : date
   * où les nouveaux comptes ont été vus quand la lecture porte sur eux }
   */
  ES.COMPTES_AVIS = { fav: 'favorable', mit: 'mitigé', def: 'défavorable' };
  ES.COMPTES_IMPACT = { up: 'hausse possible', down: 'baisse possible', flat: 'effet neutre' };
  ES.comptesOf = function (items, x) {
    if (!items || !x) return null;
    var ks = typeof x === 'string' ? [x] : [x.key, x.isin, x.sym];
    for (var j = 0; j < ks.length; j++) {
      var c = ks[j] && Object.prototype.hasOwnProperty.call(items, ks[j]) ? items[ks[j]] : null;
      if (c && c.res && c.per && ES.COMPTES_AVIS[c.a]) return c;
    }
    return null;
  };
  ES.comptesConseil = function (c) {
    return c && (c.a === 'def' || c.al)
      ? "Point d'alerte : à vérifier avant d'acheter ou de garder (la règle testée reste la référence)."
      : 'Rien dans ces comptes qui contredise la règle testée.';
  };
  /** « trimestre clos le 30/09/2026 », « exercice clos le 31/12/2025 », « période close le … » */
  ES.comptesPeriode = function (c) {
    var n = c && /^(exercice|trimestre|semestre)$/.test(c.nat) ? c.nat : 'période';
    return n + (n === 'période' ? ' close' : ' clos') + ' le ' + ES.frDate(c.per);
  };
  var sansPoint = function (t) {
    return String(t || '').replace(/[\s.;,]+$/, '');
  };
  /** Ligne courte (email de la sélection) : période, avis, effet possible, point d'alerte, conseil. */
  ES.comptesLine = function (c) {
    return (
      '📑 Comptes du ' +
      ES.comptesPeriode(c) +
      " lus par l'IA : avis " +
      ES.COMPTES_AVIS[c.a] +
      ', ' +
      (ES.COMPTES_IMPACT[c.i] || ES.COMPTES_IMPACT.flat) +
      (c.al ? ' · ⚠️ ' + sansPoint(c.al) : '') +
      '. ' +
      ES.comptesConseil(c)
    );
  };
  ES.COMPTES_NOTE =
    "Lecture automatique des chiffres publiés (Yahoo Finance) par une IA (Claude), non testée : seules les règles 🎯 et 💎 sont testées, et cette lecture n'en change aucune. À vérifier avant de décider.";
  /** Email « 📑 Nouveaux comptes » d'une société 🎯 / 💎 : { subject, text, html }. o : { name, sector, tag, link } */
  ES.buildComptesEmail = function (c, o) {
    var cap = function (t) {
      return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
    };
    var lines = [
      o.name + (o.sector ? ' (' + o.sector + ')' : '') + (o.tag ? ' — ' + o.tag : ''),
      '📑 ' + cap(ES.comptesPeriode(c)) + " : nouveaux comptes lus par l'IA le " + ES.frDate(c.at) + '.',
      'Effet possible sur le cours : ' +
        (ES.COMPTES_IMPACT[c.i] || ES.COMPTES_IMPACT.flat) +
        ' · avis sur les comptes : ' +
        ES.COMPTES_AVIS[c.a] +
        '.',
      c.res,
      c.f && c.f.length ? 'Points forts : ' + c.f.join(' · ') : null,
      c.w && c.w.length ? 'Points faibles : ' + c.w.join(' · ') : null,
      c.al ? '⚠️ ' + c.al : null,
      'Conseil : ' + ES.comptesConseil(c),
      ES.COMPTES_NOTE,
    ].filter(Boolean);
    return {
      subject:
        '[Euro Signal] 📑 Nouveaux comptes ' +
        (/^[aeiouyàâäéèêëîïôöûüœæ]/i.test(o.name) ? "d'" : 'de ') + // d'Arcadis, de Husqvarna
        o.name +
        (o.tag ? ' (' + o.tag.split(' ')[0] + ')' : '') +
        ' : avis ' +
        ES.COMPTES_AVIS[c.a] +
        (c.al || c.a === 'def' ? ', point à vérifier' : ''),
      text: lines.join('\n') + (o.link ? '\nFiche : ' + o.link : ''),
      html:
        '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.45;max-width:640px;color:#1b2420"><h2 style="margin:0 0 8px">📑 Nouveaux comptes : ' +
        esc(o.name) +
        '</h2>' +
        lines
          .map(function (l, k) {
            var warn = l === '⚠️ ' + c.al || l.indexOf('Conseil : Point') === 0;
            return (
              '<p style="margin:0 0 8px' +
              (k === lines.length - 1
                ? ';color:#55615c;font-size:12px'
                : warn
                  ? ';color:#8a3a00;font-weight:bold'
                  : '') +
              '">' +
              esc(l) +
              '</p>'
            );
          })
          .join('') +
        (o.link
          ? '<p><a href="' +
            esc(o.link) +
            '" style="display:inline-block;background:#0D6A56;color:#ffffff;text-decoration:none;font-weight:bold;padding:8px 14px;border-radius:6px;font-size:13px">Voir la fiche</a></p>'
          : '') +
        '</div>',
    };
  };
  /** Email « Sélection de la semaine » du classement tendance + comptes. items : lignes de ES.rankUniverse enrichies de link, isNew, nextEarnings, cpt (lecture des comptes). */
  /**
   * Quand passer les ordres (research/survivant_horaire.py, 22/11/2026, cours journaliers EODHD, sociétés disparues comprises,
   * 2001-2026, 5 937 achats du 🎯 au seuil de 3 M€) : achat et vente à l'ouverture du lundi +0,02 point sur 6 mois face à la clôture
   * du vendredi des simulations, à l'ouverture du mardi −0,02, plus tard dans la semaine jusqu'à −0,17 (t ≤ 1,4) ; l'email du lundi
   * soir (achat mardi) ne coûte que −0,08 point face à un email du vendredi soir (t −1,0). Revente : l'ouverture vaut la clôture ou
   * mieux. Écart entre plus haut et plus bas du lundi : 2,7 % en médiane, d'où l'ordre à cours limité.
   */
  ES.WHEN_TO_TRADE =
    "Quand passer l'ordre : à l'ouverture de la séance suivante (enchère de 9 h, heure de Paris), à cours limité ; acheter le mardi plutôt que le lundi ne coûte rien de mesurable. Revente : à l'ouverture de la séance qui suit les 6 mois.";
  ES.buildRankEmail = function (items, week, cfg, dashUrl, today, track, values) {
    values = values || [];
    var instBase = dashUrl ? String(dashUrl).split('#')[0] : '';
    var inst = instBase ? instBase + (instBase.indexOf('?') < 0 ? '?' : '&') + 'installer=1' : null; // aide à l'installation
    var nv = values.length;
    var vtxt = nv
      ? '💎 Et ' +
        nv +
        ' société' +
        (nv > 1 ? 's' : '') +
        ' Valeur (bon marché, comptes solides ; ' +
        (items || []).length +
        ' 🎯 + ' +
        nv +
        ' 💎, dosage conseillé 70 % 🎯 / 30 % 💎) : ' +
        values
          .map(function (v) {
            return v.name + ' (F-score ' + v.f9 + ', cours/fonds propres ' + String(v.pb).replace('.', ',') + ')';
          })
          .join(' · ') +
        '.'
      : '';
    var n = items.length;
    var ent = function (x) {
      return ES.pickEntry({ m10: x.ma10 != null ? x.ma10 : x.m10 });
    };
    var nBuy = items.filter(function (x) {
      var e = ent(x);
      return !e || e.k === 'buy';
    }).length;
    var subject =
      '[Euro Signal] 🎯 Sélection de la semaine (' +
      week +
      ') : ' +
      (n
        ? n + ' société' + (n > 1 ? 's' : '') + (nBuy < n ? ', ' + nBuy + ' à acheter maintenant' : '')
        : 'aucune société ne passe les règles');
    var intro =
      "Règles du bouton 🎯 (testées sur 1997-2026) : PEA, comptes solides, pente forte, +60 à +200 % sur 12 mois (dès +30 % ou pente moyenne avec un 📣 bond, ou pour compléter à 5), volumes en hausse puis 📣 bond sur gros volume d'abord, 2 par secteur, sans cours très volatil ni vente à découvert importante (Paris). Une place sur 5 revient au meilleur 📣 démarrage sur bond (semaine à +8 % ou plus sur 3 fois le volume habituel, ou 2 fois au plus haut de l'année ; +1,3 point par an sur les sociétés encore cotées, rien une fois les disparues comptées : à confirmer par le suivi réel). Sur 29 ans, 6 mois après : 2 fois sur 3 en hausse, 1 sur 3 à +20 %, 1 sur 14 à −25 %. Ensuite : lignes égales, garder 6 mois, protection à −30 %.";
    var BOND = '📣 Démarrage sur bond : place réservée au signal précoce';
    // 🚩 figure qui a tenu dans chaque période (ES.flagBond), affichée seulement
    var FLAG = function (x) {
      return x.flagB != null
        ? '🚩 Bond qui casse un drapeau ' +
            (x.flagB ? 'il y a ' + x.flagB + ' sem.' : 'cette semaine') +
            ' : +18 points à 6 mois face à la moyenne sur 1997-2026'
        : null;
    };
    var pcs = function (v) {
      return (v >= 0 ? '+' : '') + v.toFixed(1).replace('.', ',') + ' %';
    };
    var tr =
      track && track.n
        ? 'Sélections précédentes (' +
          track.n +
          ' dossiers) : ' +
          pcs(track.avg) +
          " en moyenne depuis l'envoi" +
          (track.bench != null ? ', indice ' + pcs(track.bench) : '') +
          '.'
        : null;
    var warnOf = function (x) {
      return (x.warn || []).slice(0, 2);
    };
    // 📅 résultats proches : simple information. Dans le 🎯 (2020-2026), acheter 1 à 2 semaines avant n'a pas été pire, plutôt mieux
    // (+5,1 points à 6 mois contre +3,6, chutes 6,5 % contre 9,4 %) : pas de raison d'attendre la publication (test du 18/10/2026)
    var evOf = function (x) {
      return x.nextEarnings && today && x.nextEarnings >= today && ES.daysBetween(today, x.nextEarnings) <= 21
        ? '📅 Résultats le ' + ES.frDate(x.nextEarnings) + " : inutile d'attendre"
        : null;
    };
    var cap = function (t) {
      return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
    };
    var text =
      (tr ? tr + '\n\n' : '') +
      (n
        ? items
            .map(function (x, k) {
              var w = warnOf(x);
              return (
                k +
                1 +
                '. ' +
                (x.isNew ? '[NOUVEAU] ' : '') +
                x.name +
                (x.sector ? ' (' + x.sector + ')' : '') +
                ' — ' +
                x.note +
                '/100' +
                (x.pickBond ? '\n   ' + BOND : '') +
                (FLAG(x) ? '\n   ' + FLAG(x) : '') +
                (ent(x) ? '\n   ' + ent(x).icon + ' ' + ent(x).label : '') +
                (evOf(x) ? '\n   ' + evOf(x) : '') +
                (x.cpt ? '\n   ' + ES.comptesLine(x.cpt) : '') +
                '\n   Pourquoi : ' +
                x.why.slice(0, 4).map(cap).join(' · ') +
                (w.length ? '\n   Attention : ' + w.map(cap).join(' · ') : '') +
                (x.link ? '\n   Fiche : ' + x.link : '')
              );
            })
            .join('\n\n')
        : 'Aucune société ne dépasse le seuil cette semaine. Mieux vaut ne rien faire que forcer un choix.') +
      (vtxt ? '\n\n' + vtxt : '') +
      '\n\n' +
      intro +
      (n ? '\n' + ES.WHEN_TO_TRADE : '') +
      "\nÀ étudier, pas un ordre d'achat. Éligibilité PEA à vérifier chez votre courtier." +
      (dashUrl ? '\nTableau de bord : ' + dashUrl : '') +
      (inst ? "\n📲 Installer l'application sur le téléphone : " + inst : '');
    var btn = function (href, label) {
      return (
        '<a href="' +
        esc(href) +
        '" style="display:inline-block;background:#0D6A56;color:#ffffff;text-decoration:none;font-weight:bold;padding:8px 14px;border-radius:6px;font-size:13px">' +
        label +
        '</a>'
      );
    };
    // 📲 bouton d'installation sur le téléphone (15/11/2026) : la page ouvre l'aide à l'installation (euro-signal.html?installer=1)
    var instBtn = inst
      ? '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:2px 0 4px"><tr><td style="background:#17201C;border-radius:8px">' +
        '<a href="' +
        esc(inst) +
        '" style="display:inline-block;padding:12px 18px;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;border-radius:8px">📲 Installer l\'application sur le téléphone</a>' +
        '</td></tr></table><div style="margin:0 0 14px;font-size:12px;color:#55615c">Icône sur l\'écran d\'accueil, ouverture en un geste, dernier classement lisible même sans réseau.</div>'
      : '';
    var html =
      '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.45;max-width:640px;color:#1b2420"><h2 style="margin:0 0 8px">Sélection de la semaine</h2>' +
      (tr ? '<p style="margin:0 0 12px;font-size:13px;color:#3D4641">📈 ' + esc(tr) + '</p>' : '') +
      instBtn +
      (n
        ? items
            .map(function (x, k) {
              var w = warnOf(x);
              return (
                '<div style="border:1px solid #dfe5e1;border-radius:8px;padding:12px 14px;margin:0 0 10px"><div style="font-size:16px;font-weight:bold">' +
                (k + 1) +
                '. ' +
                esc(x.name) +
                (x.isNew
                  ? ' <span style="background:#B0281F;color:#ffffff;font-size:11px;padding:2px 6px;border-radius:4px;vertical-align:middle">NOUVEAU</span>'
                  : '') +
                '</div>' +
                '<div style="color:#55615c;font-size:13px">' +
                esc([x.country, x.sector].filter(Boolean).join(' · ')) +
                '</div>' +
                '<div style="margin:6px 0"><b style="font-size:18px">' +
                x.note +
                '</b>/100</div>' +
                (x.pickBond
                  ? '<div style="margin:6px 0;padding:6px 10px;border-radius:6px;font-weight:bold;background:#E3EEFB;color:#1D5FAF">' +
                    esc(BOND) +
                    '</div>'
                  : '') +
                (FLAG(x)
                  ? '<div style="margin:6px 0;padding:6px 10px;border-radius:6px;font-weight:bold;background:#E3EEFB;color:#1D5FAF">' +
                    esc(FLAG(x)) +
                    '</div>'
                  : '') +
                (ent(x)
                  ? '<div style="margin:6px 0;padding:6px 10px;border-radius:6px;font-weight:bold;background:' +
                    (ent(x).k === 'buy' ? '#DCEFE1;color:#1F7A3E' : '#F6E8CF;color:#9A5B00') +
                    '">' +
                    ent(x).icon +
                    ' ' +
                    esc(ent(x).label) +
                    '</div>'
                  : '') +
                (evOf(x) ? '<div style="margin:4px 0;font-size:13px;color:#3D4641">' + esc(evOf(x)) + '</div>' : '') +
                (x.cpt
                  ? '<div style="margin:4px 0;font-size:13px;color:' +
                    (x.cpt.a === 'def' || x.cpt.al ? '#8a3a00' : '#3D4641') +
                    '">' +
                    esc(ES.comptesLine(x.cpt)) +
                    '</div>'
                  : '') +
                '<div style="margin:6px 0 0"><b>Pourquoi</b><ul style="margin:2px 0 0 18px;padding:0">' +
                x.why
                  .slice(0, 4)
                  .map(function (t) {
                    return '<li>' + esc(cap(t)) + '</li>';
                  })
                  .join('') +
                '</ul></div>' +
                (w.length
                  ? '<div style="margin:6px 0 0;color:#8a3a00"><b>Attention</b><ul style="margin:2px 0 0 18px;padding:0">' +
                    w
                      .map(function (t) {
                        return '<li>' + esc(cap(t)) + '</li>';
                      })
                      .join('') +
                    '</ul></div>'
                  : '') +
                (x.link ? '<div style="margin-top:10px">' + btn(x.link, 'Voir la fiche') + '</div>' : '') +
                '</div>'
              );
            })
            .join('')
        : '<p><b>Aucune société ne dépasse le seuil cette semaine.</b> Mieux vaut ne rien faire que forcer un choix.</p>') +
      (vtxt
        ? '<div style="border:1px solid #d9d2ee;background:#f4f1fb;border-radius:8px;padding:10px 14px;margin:10px 0"><b>💎 Complément Valeur</b> <span style="color:#55615c;font-size:12px">(dosage conseillé 70 % 🎯 / 30 % 💎)</span><ul style="margin:4px 0 0 18px;padding:0">' +
          values
            .map(function (v) {
              return (
                '<li>' +
                esc(v.name) +
                ' — F-score ' +
                v.f9 +
                '/9, cours/fonds propres ' +
                esc(String(v.pb).replace('.', ',')) +
                '</li>'
              );
            })
            .join('') +
          '</ul></div>'
        : '') +
      '<p style="color:#55615c;font-size:12px;margin-top:14px">' +
      esc(intro) +
      (n ? '<br>' + esc(ES.WHEN_TO_TRADE) : '') +
      "<br>À étudier, pas un ordre d'achat. Éligibilité PEA à vérifier chez votre courtier.</p>" +
      (dashUrl
        ? '<p>' +
          btn(dashUrl, 'Ouvrir le tableau de bord') +
          ' &nbsp;<a href="' +
          esc(dashUrl) +
          '#aide" style="color:#0D6A56;font-size:13px">Méthode et preuves</a></p>'
        : '') +
      '</div>';
    return { subject: subject, text: text, html: html };
  };

  root.ES = ES;
  if (typeof module !== 'undefined' && module.exports) module.exports = ES;
})(typeof window !== 'undefined' ? window : globalThis);
