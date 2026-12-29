"""
Cours de secours (20/10/2026) : la clôture de la dernière séance prise à la bourse elle-même quand Yahoo ne la donne pas.

Pourquoi :
- le calcul du soir démarre souvent tard (GitHub retarde les tâches planifiées de 2 à 6 heures) ; passé minuit à Paris, Yahoo
  n'a pas encore la dernière séance de la plupart des bourses de la zone euro (fiches du 19/10/2026 : 97 % sans la clôture
  du jour, Londres, Lisbonne et Dublin à jour) ;
- si Yahoo coupait l'accès, les places couvertes garderaient des cours frais (alertes de protection, classement).

Sources publiques des bourses, sans clé :
- Euronext (Paris, Amsterdam, Bruxelles, Milan, Lisbonne, Dublin, Oslo) : liste de toutes les actions avec la clôture de la
  dernière séance, en un seul fichier (live.euronext.com) ;
- Nasdaq Nordic (Stockholm, Helsinki, Copenhague) : liste complète de chaque bourse (marché principal et First North,
  api.nasdaq.com), retenue si deux titres très échangés confirment le cours de la séance (historique Nasdaq) ; sinon dix
  jours de cours titre par titre, les plus échangés d'abord, dans une limite de nombre et de temps.
- Yahoo lui-même, titre par titre (03/11/2026) : dernier cours de la cotation (en-tête du graphique : prix, heure et fuseau de
  la bourse), retenu seulement s'il date de la séance attendue ; pour les titres liquides que les listes officielles ne donnent
  pas (Allemagne, Espagne, Vienne, Londres, Suisse, titres nordiques manquants). Le 02/11/2026, Yahoo avait la séance mais sans
  cours pour presque toutes les bourses, le lendemain matin encore, alors que le dernier cours de chaque cotation était juste.
- TradingView (17/11/2026, scrapers/tradingview.py, étape précédente du calcul du soir) : clôture du soir de toutes les
  actions des 15 bourses, une requête par bourse ; dernier recours, après les listes officielles et Yahoo titre par titre, et
  seule source indépendante de Yahoo pour l'Allemagne, l'Espagne, Vienne, Londres et Zurich. Lu dans data/tradingview.json
  (fichier du soir, jamais publié) ; volume jamais repris.

Règles :
- seules les cases vides sont complétées ; un cours Yahoo n'est remplacé que s'il est aberrant (plus de ×1,5 ou ÷1,5 en un jour)
  alors que la clôture officielle de la bourse est normale ;
- une clôture est écartée si sa devise diffère de celle du titre ou si elle sort de la fourchette ÷2 à ×2 du dernier cours
  connu (homonyme, erreur d'unité) ;
- une nouvelle séance n'est ajoutée aux fiches que si au moins 30 titres l'ont (toutes les fiches reçoivent les mêmes dates) ;
- la séance du soir est lue dans la liste Euronext ; si celle-ci reste injoignable après trois essais, elle est prise dans le
  calendrier de la bourse de Paris : les listes nordiques ne dépendent pas d'Euronext et vérifient elles-mêmes la séance
  (21/10/2026 : Euronext en panne, HTTP 503, et les 36 sociétés liquides de Helsinki restées sans clôture).

  python scrapers/backup_prices.py      complète data/societes/*.json et data/prices.json (calcul du soir, après Yahoo)
Compteurs : data/diagnostics/backup.json (lus par le contrôle du soir), avec la complétude place par place après le secours
(part des sociétés qui ont la clôture de leur dernière séance, d'après le calendrier de chaque bourse). Numéros des titres chez
Nasdaq : data/backup-ids.json. ISIN → symbole Yahoo des listes officielles : data/backup-isins.json (secours de prices.py).
"""
import csv
import io
import json
import re
import sys
import time
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"}
EURONEXT_LIST = "https://live.euronext.com/en/pd_es/data/stocks/download"
NASDAQ = "https://api.nasdaq.com/api/nordic"
# colonne « Market » de la liste Euronext → suffixe Yahoo (« Euronext Growth Paris », « Oslo Børs », « Euronext Expand Oslo »…)
EURONEXT_PLACES = (("paris", "PA"), ("amsterdam", "AS"), ("brussels", "BR"), ("milan", "MI"), ("lisbon", "LS"),
                   ("dublin", "IR"), ("oslo", "OL"))
NORDIC = {"ST": "SEK", "HE": "EUR", "CO": "DKK"}  # suffixe Yahoo → devise de cotation habituelle
NORDIC_MARKETS = (("STO", "ST"), ("HEL", "HE"), ("CPH", "CO"))  # bourses Nasdaq Nordic → suffixe Yahoo
# suffixe Yahoo → calendrier de la bourse (exchange_calendars) ; pays de l'ISIN → place du pays d'origine
MIC = {"PA": "XPAR", "AS": "XAMS", "BR": "XBRU", "MI": "XMIL", "LS": "XLIS", "IR": "XDUB", "OL": "XOSL", "ST": "XSTO",
       "HE": "XHEL", "CO": "XCSE", "DE": "XETR", "MC": "XMAD", "VI": "XWBO", "SW": "XSWX", "L": "XLON"}
HOME_SUFFIX = {"FR": "PA", "NL": "AS", "BE": "BR", "IT": "MI", "PT": "LS", "IE": "IR", "NO": "OL", "SE": "ST", "FI": "HE", "DK": "CO"}
ISIN_RE = re.compile(r"[A-Z]{2}[A-Z0-9]{9}[0-9]")
ISIN_TABLE_MIN = 500  # lignes au moins pour réécrire la table ISIN → symbole (liste tronquée : table de la veille gardée)
LIQUID_EUR = 1e6  # échanges quotidiens au moins pour compter dans le contrôle de complétude (seuil du classement)
MIN_NEW_SESSION = 30  # titres au moins pour ajouter une séance aux fiches
NORDIC_MAX = 100  # titres demandés un par un à Nasdaq Nordic au plus par soir (secours du secours : ≈ 5 s par titre)
NORDIC_SECONDS = 240  # et pendant 4 minutes au plus
# Nasdaq injoignable (délai dépassé, connexion refusée : pas une réponse HTTP) deux fois de suite : plus aucune requête ce soir.
# Depuis le 17/12/2026, api.nasdaq.com ne répond plus aux machines de GitHub (sonde du 29/12/2026 : délai dépassé avec ou sans
# en-têtes de navigateur) : 6 requêtes de 20 s chaque soir, plus de 2 minutes perdues, sans que le contrôle du soir le dise
NORDIC_NET_FAILS = 2
NET_FAIL = re.compile(r"Timeout|ConnectionError|SSLError|ProxyError")
ID_RETRY_DAYS = 30  # titre introuvable chez Nasdaq : nouvelle recherche après 30 jours
YAHOO_MAX = 1500  # titres demandés un par un à Yahoo (dernier cours de la cotation) au plus par soir
YAHOO_SECONDS = 300  # et pendant 5 minutes au plus
YAHOO_THREADS = 6


def log(*a):
    print(*a, flush=True)


def num(v):
    """« 1,234.50 », « 8.675 », 12 → nombre positif ; vide, « - », zéro ou illisible → None."""
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        x = float(v)
    else:
        s = str(v).strip().replace(",", "").replace(" ", "").replace("\xa0", "").replace(" ", "")
        try:
            x = float(s)
        except ValueError:
            return None
    return x if x > 0 and x != float("inf") else None


def snum(v):
    """Nombre signé (« -1.00 », « +0.004 », « 1,234.5 ») ; vide ou illisible → None."""
    s = str(v if v is not None else "").strip().replace(",", "").replace("+", "").replace("\u2212", "-")
    try:
        x = float(s)
    except ValueError:
        return None
    return x if abs(x) != float("inf") and x == x else None


def iso_date(s):
    """« 19/10/2026 » ou « 19/10/2026 17:35 » (Euronext), « 2026-10-19 » (Nasdaq) → « 2026-10-19 » ; sinon None."""
    s = str(s or "").strip()
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", s)
    d = f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else (re.match(r"\d{4}-\d{2}-\d{2}", s) or [None])[0]
    if not d:
        return None
    try:
        date.fromisoformat(d)
    except ValueError:
        return None
    return d


def sig(v):
    """Cinq chiffres significatifs, comme les fiches sociétés (scrapers/sectors.py)."""
    return float(f"{v:.5g}")


def quote(d, close, open_=None, high=None, low=None, volume=None, currency=None, src=None):
    return {"date": d, "close": close, "open": open_, "high": high, "low": low, "volume": volume, "currency": currency, "src": src}


def parse_euronext(text):
    """Liste des actions Euronext (CSV « ; », quelques lignes d'en-tête) → {symbole Yahoo : cotation de la dernière séance}.
    Une action cotée sur plusieurs places donne un symbole par place ; une ligne sans clôture datée est ignorée."""
    rows = list(csv.reader(io.StringIO(text), delimiter=";"))
    head = next((i for i, x in enumerate(rows) if x and x[0].strip().lower() == "name"), None)
    if head is None:
        return {}
    h = [c.strip().lower() for c in rows[head]]
    out = {}
    for x in rows[head + 1:]:
        if len(x) < len(h):
            continue
        r = dict(zip(h, (c.strip() for c in x)))
        sym, d, c = (r.get("symbol") or "").upper(), iso_date(r.get("closing price datetime")), num(r.get("closing price"))
        if not sym or not d or not c:
            continue
        mk = (r.get("market") or "").lower()
        q = quote(d, c, num(r.get("open price")), num(r.get("high price")), num(r.get("low price")), num(r.get("volume")),
                  (r.get("currency") or "").upper() or None, "Euronext")
        for key, suf in EURONEXT_PLACES:
            if key in mk:
                out.setdefault(f"{sym}.{suf}", q)
    return out


def parse_euronext_isins(text):
    """Liste Euronext → {ISIN : [symbole Yahoo, devise]} pour toutes les lignes, même sans clôture du jour ; pour une action
    cotée sur plusieurs places, la place du pays de l'ISIN d'abord."""
    rows = list(csv.reader(io.StringIO(text), delimiter=";"))
    head = next((i for i, x in enumerate(rows) if x and x[0].strip().lower() == "name"), None)
    out = {}
    if head is None:
        return out
    h = [c.strip().lower() for c in rows[head]]
    for x in rows[head + 1:]:
        if len(x) < len(h):
            continue
        r = dict(zip(h, (c.strip() for c in x)))
        sym, mk = (r.get("symbol") or "").upper(), (r.get("market") or "").lower()
        for key, suf in EURONEXT_PLACES:
            if sym and key in mk:
                put_isin(out, r.get("isin"), f"{sym}.{suf}", (r.get("currency") or "").upper() or None)
    return out


def put_isin(out, isin, sym, cur):
    isin = str(isin or "").strip().upper()
    if not ISIN_RE.fullmatch(isin):
        return
    home = HOME_SUFFIX.get(isin[:2])
    old = out.get(isin)
    if old is None or (sym.rsplit(".", 1)[-1] == home and old[0].rsplit(".", 1)[-1] != home):
        out[isin] = [sym, cur]


def tradingview_isins(path=None):
    """ISIN de Stockholm, Helsinki et Copenhague lus par TradingView ce soir (data/tradingview.json, 9e colonne) → {ISIN :
    [symbole Yahoo, devise]}. Remplace la liste de Nasdaq Nordic, injoignable depuis GitHub depuis le 17/12/2026 (29/12/2026).
    Fichier absent, illisible ou sans ISIN : {}."""
    js = read_json(path or DATA / "tradingview.json", None)
    out = {}
    for sym, v in ((js.get("items") if isinstance(js, dict) else None) or {}).items():
        if isinstance(v, list) and len(v) > 8 and isinstance(v[8], str) and str(sym).rsplit(".", 1)[-1] in NORDIC:
            put_isin(out, v[8], sym, v[5] if isinstance(v[5], str) else NORDIC[str(sym).rsplit(".", 1)[-1]])
    return out


def keep_nordic_isins(table, old):
    """Listes nordiques muettes ce soir : ISIN de Stockholm, Helsinki et Copenhague de la table de la veille (old, contenu de
    data/backup-isins.json) remis dans la table du soir. Du 17 au 29/12/2026, la table réécrite chaque soir les avait perdus :
    plus de pays du siège pour le PEA ni de secours de la recherche des cotations (prices.py) pour ces bourses."""
    for isin, v in ((old.get("isins") if isinstance(old, dict) else None) or {}).items():
        if isin not in table and isinstance(v, list) and len(v) == 2 and str(v[0]).rsplit(".", 1)[-1] in NORDIC:
            table[isin] = v
    return table


def nordic_symbol(sym):
    """Symbole Yahoo → symbole Nasdaq Nordic : « INVE-B.ST » → « INVE B », « NDA-FI.HE » → « NDA FI »."""
    return sym.rsplit(".", 1)[0].replace("-", " ").upper()


def parse_nordic_search(js, base, currency=None):
    """Réponse de la recherche Nasdaq Nordic → numéro du titre (« orderbookId ») au symbole exact, sinon None.
    Si la réponse indique une devise, elle doit être celle attendue (même symbole sur deux places)."""
    groups = js.get("data") if isinstance(js, dict) else None
    for g in groups if isinstance(groups, list) else []:
        found = g.get("instruments") if isinstance(g, dict) else None
        for i in found if isinstance(found, list) else []:
            if not isinstance(i, dict) or str(i.get("symbol") or "").strip().upper() != base.upper() or not i.get("orderbookId"):
                continue
            cur = str(i.get("currency") or "").upper()
            if currency and cur and cur != currency:
                continue
            return str(i["orderbookId"])
    return None


def parse_nordic_chart(js):
    """Historique Nasdaq Nordic (« data.charts.rows », nombres avec séparateurs de milliers) → cotations triées par date."""
    d0 = js.get("data") if isinstance(js, dict) else None
    ch = d0.get("charts") if isinstance(d0, dict) else None
    rows = ch.get("rows") if isinstance(ch, dict) else None
    out = []
    for x in rows if isinstance(rows, list) else []:
        if not isinstance(x, dict):
            continue
        d, c = iso_date(x.get("dateTime")), num(x.get("close"))
        if d and c:
            out.append(quote(d, c, num(x.get("open")), num(x.get("high")), num(x.get("low")), num(x.get("totalVolume")), None,
                             "Nasdaq Nordic"))
    return sorted(out, key=lambda q: q["date"])


def parse_nordic_list(js, suf):
    """Liste complète d'une bourse Nasdaq Nordic (« data.instrumentListing.rows ») → {symbole Yahoo : dernier cours, volume du
    jour, montant échangé, devise, numéro du titre}. « INVE B » → « INVE-B.ST ». La liste ne donne pas de date."""
    d0 = js.get("data") if isinstance(js, dict) else None
    il = d0.get("instrumentListing") if isinstance(d0, dict) else None
    rows = il.get("rows") if isinstance(il, dict) else None
    out = {}
    for r in rows if isinstance(rows, list) else []:
        if not isinstance(r, dict):
            continue
        sym, c = str(r.get("symbol") or "").strip().upper(), num(r.get("lastSalePrice"))
        if not sym or not c:  # sans dernier cours : gardé pour la table des ISIN seulement
            if sym and r.get("isin"):
                out[sym.replace(" ", "-") + "." + suf] = {"close": None, "change": None, "volume": None, "turnover": None,
                                                           "currency": str(r.get("currency") or "").upper() or None,
                                                           "oid": str(r.get("orderbookId") or "") or None,
                                                           "isin": str(r.get("isin") or "").strip().upper() or None}
            continue
        out[sym.replace(" ", "-") + "." + suf] = {"close": c, "change": snum(r.get("netChange")), "volume": num(r.get("volume")),
                                                   "turnover": num(r.get("turnover")),
                                                   "currency": str(r.get("currency") or "").upper() or None,
                                                   "oid": str(r.get("orderbookId") or "") or None,
                                                   "isin": str(r.get("isin") or "").strip().upper() or None}
    return out


def http_get(url, params=None, accept=None, tries=2, timeout=30, wait=2):
    import requests
    h = dict(UA, **({"Accept": accept} if accept else {}))
    err = None
    for k in range(tries):
        try:
            r = requests.get(url, params=params, headers=h, timeout=timeout)
            if r.status_code == 200:
                return r
            err = f"HTTP {r.status_code}"
        except Exception as e:  # réseau : nouvel essai, puis abandon
            err = type(e).__name__
        if k + 1 < tries:
            time.sleep(wait * (k + 1))
    raise RuntimeError(err or "échec")


def euronext_lists():
    """Liste Euronext du soir → (cotations par symbole Yahoo, ISIN → symbole Yahoo). Site parfois indisponible quelques minutes
    (HTTP 503 le 21/10/2026) : trois essais, à 15 puis 30 secondes d'intervalle."""
    r = http_get(EURONEXT_LIST, params={"mics": "dm_all_stock", "initialLetter": "", "fe_type": "csv", "fe_decimal_separator": ".",
                                        "fe_date_format": "d/m/Y"}, timeout=60, tries=3, wait=15)
    text = r.content.decode("utf-8-sig", "replace")
    return parse_euronext(text), parse_euronext_isins(text)


def euronext_quotes():
    return euronext_lists()[0]


class Nordic:
    """Nasdaq Nordic, titre par titre : numéro du titre (gardé d'un soir à l'autre), puis dix jours de cours.
    quotes(sym) → liste de cotations ([] : titre introuvable), None : non demandé (limite atteinte ou source muette)."""

    def __init__(self, ids, today, max_n=NORDIC_MAX, seconds=NORDIC_SECONDS, get=None):
        self.ids, self.today, self.max_n = ids, today, max_n
        self.until = time.time() + seconds
        self.get = get or http_get
        self.asked = self.got = self.errors = self.fails_in_row = self.net_fails = 0
        self.down = False  # injoignable ce soir (NORDIC_NET_FAILS échecs réseau de suite) : plus aucune requête
        self.cache, self.isins = {}, {}

    def _json(self, url, params):
        if self.down:
            return None
        try:
            r = self.get(url, params=params, accept="application/json", tries=1, timeout=20)
            self.fails_in_row = self.net_fails = 0
            return r.json()
        except Exception as e:
            self.errors += 1
            self.fails_in_row += 1
            self.net_fails = self.net_fails + 1 if NET_FAIL.search(str(e)) else 0
            if self.net_fails >= NORDIC_NET_FAILS:
                self.down = True
            return None

    def quotes(self, sym):
        if sym in self.cache:
            return self.cache[sym]
        suf = sym.rsplit(".", 1)[-1]
        if suf not in NORDIC:
            return None
        known = self.ids.get(sym)
        oid = known[0] if isinstance(known, list) and known and known[0] else None
        cutoff = (date.fromisoformat(self.today) - timedelta(days=ID_RETRY_DAYS)).isoformat()
        if not oid and isinstance(known, list) and len(known) > 1 and str(known[1]) >= cutoff:
            self.cache[sym] = []  # introuvable il y a moins de 30 jours : pas de nouvelle recherche
            return []
        if self.down or self.asked >= self.max_n or time.time() > self.until or self.fails_in_row >= 5:
            return None
        self.asked += 1
        if not oid:
            base = nordic_symbol(sym)
            js = self._json(f"{NASDAQ}/search", {"searchText": base})
            if js is None:
                return None
            oid = parse_nordic_search(js, base, NORDIC[suf])
            self.ids[sym] = [oid or "", self.today]
            time.sleep(0.15)
            if not oid:
                self.cache[sym] = []
                return []
        qs = self.chart(oid)
        if qs is None:
            return None
        for q in qs:
            q["currency"] = NORDIC[suf]  # la recherche a déjà vérifié la devise quand Nasdaq l'indique
        self.got += bool(qs)
        self.cache[sym] = qs
        return qs

    def chart(self, oid):
        """Quinze derniers jours de cours d'un titre (numéro Nasdaq), None si pas de réponse."""
        end = date.fromisoformat(self.today)
        js = self._json(f"{NASDAQ}/instruments/{oid}/chart/download",
                        {"assetClass": "SHARES", "fromDate": (end - timedelta(days=14)).isoformat(), "toDate": end.isoformat()})
        time.sleep(0.15)
        return None if js is None else parse_nordic_chart(js)

    def confirms(self, r, T):
        """Le dernier cours d'une ligne de liste est-il la clôture de T ? Oui si l'historique du titre a T au même cours (à 0,2 %
        près), ou s'il s'arrête avant T sur la clôture précédente de la liste (dernier cours − variation du jour : historique
        pas encore à jour le soir). En séance, le dernier cours diffère de la clôture : non."""
        qs = self.chart(r["oid"]) or []
        near = lambda a, b: a and b and abs(a / b - 1) <= 0.002
        qT = next((q for q in qs if q["date"] == T), None)
        if qT:
            return bool(near(qT["close"], r["close"]))
        before = [q for q in qs if q["date"] < T]
        return bool(before and r["change"] is not None and near(before[-1]["close"], r["close"] - r["change"]))

    def lists(self, T):
        """Listes complètes de Stockholm, Helsinki et Copenhague (marché principal et First North). Une liste n'a pas de date :
        elle est retenue pour la séance T seulement si les deux titres les plus échangés de la bourse la confirment (confirms) ;
        en séance ou un jour férié, elle est donc écartée.
        → ({symbole Yahoo : cotation de T, titres échangés ce jour seulement}, {bourse : {lignes, retenue}})."""
        out, info = {}, {}
        for mk, suf in NORDIC_MARKETS:
            rows = {}
            for cat in ("MAIN_MARKET", "FIRST_NORTH"):
                js = self._json(f"{NASDAQ}/screener/shares", {"category": cat, "tableonly": "false", "market": mk})
                rows.update(parse_nordic_list(js, suf))
            for sym, r in rows.items():
                if r["oid"]:
                    self.ids[sym] = [r["oid"], self.today]  # numéros gratuits pour le secours titre par titre
                put_isin(self.isins, r.get("isin"), sym, r.get("currency"))
            rows = {k: r for k, r in rows.items() if r["close"]}
            top = sorted((x for x in rows if rows[x]["volume"] and rows[x]["oid"]), key=lambda x: -(rows[x]["turnover"] or 0))[:2]
            ok = sum(1 for x in top if T and self.confirms(rows[x], T))
            info[mk] = {"rows": len(rows), "used": len(top) == 2 and ok == 2}
            if info[mk]["used"]:
                for sym, r in rows.items():
                    if r["volume"]:  # titre échangé ce jour : son dernier cours est la clôture de T
                        out[sym] = quote(T, r["close"], volume=r["volume"], currency=r["currency"], src="Nasdaq Nordic")
        return out, info


def parse_yahoo_meta(md, today):
    """En-tête du graphique Yahoo (regularMarketPrice, regularMarketTime, fuseau de la bourse, devise) → cotation datée du jour
    de ce dernier cours, à l'heure de la bourse ; None si prix ou heure illisible, ou date future."""
    if md is None or not callable(getattr(md, "get", None)):  # dict, ou objet HistoryMetadata de yfinance (lu comme un dict)
        return None
    px, ts = num(md.get("regularMarketPrice")), md.get("regularMarketTime")
    try:
        from zoneinfo import ZoneInfo
        tz = ZoneInfo(str(md.get("exchangeTimezoneName") or "Europe/Paris"))
    except Exception:
        tz = timezone.utc
    if px is None or isinstance(ts, bool):
        return None
    if isinstance(ts, (int, float)) and ts > 0:  # secondes depuis 1970 (réponse brute)
        when = datetime.fromtimestamp(ts, tz)
    elif isinstance(ts, datetime):  # date déjà convertie par yfinance (Timestamp pandas)
        when = ts.astimezone(tz) if ts.tzinfo else ts.replace(tzinfo=timezone.utc).astimezone(tz)
    else:
        return None
    d = when.date().isoformat()
    if d > today:
        return None
    # volume du jour laissé vide : faux à Madrid (44 titres pour Inditex le 02/11/2026), il fausserait les volumes de la semaine
    return quote(d, px, currency=md.get("currency"), src="Yahoo (cotation)")


def _yahoo_meta(sym):
    import yahoo as Y
    import yfinance as yf
    Y.configure()
    t = yf.Ticker(sym)
    t.history(period="5d", interval="1d", auto_adjust=False)
    return t.get_history_metadata() if hasattr(t, "get_history_metadata") else t.history_metadata


def yahoo_todo(shards, prices, enx, T):
    """Titres sans la clôture de T que les listes officielles ne donnent pas : cours Euro Signal (dossiers suivis) d'abord, puis
    fiches sociétés liquides (au moins 1 M€ échangé par jour), les plus échangées d'abord."""
    out, seen, fx = [], set(enx), (prices or {}).get("fx") or {}
    for it in ((prices or {}).get("items") or {}).values():
        tk, rows = (it or {}).get("ticker"), (it or {}).get("rows")
        if (tk and tk not in seen and isinstance(rows, list) and rows and str(rows[-1][0]) < T
                and liquid(rows, it.get("currency"), fx)):
            out.append(tk)
            seen.add(tk)
    cat = []
    for sh in shards:
        sdd = sh.get("dDates") or []
        iT = sdd.index(T) if T in sdd else None
        if iT is None and (not sdd or T < sdd[-1]):
            continue
        for sym, x in (sh.get("items") or {}).items():
            d = x.get("d")
            if sym in seen or (x.get("turnoverEur") or 0) < LIQUID_EUR or not isinstance(d, list) or len(d) != len(sdd):
                continue
            if iT is None or d[iT] is None:
                cat.append((-(x.get("turnoverEur") or 0), sym))
                seen.add(sym)
    return out + [s for _, s in sorted(cat)]


def yahoo_quotes(symbols, today, get=None, max_n=YAHOO_MAX, seconds=YAHOO_SECONDS):
    """Dernier cours Yahoo de chaque titre, par lots de 60 (6 en parallèle), dans une limite de nombre et de temps.
    get(sym) → en-tête du graphique (tests : réponses préparées). Renvoie ({symbole : cotation}, compteurs)."""
    from concurrent.futures import ThreadPoolExecutor
    get = get or _yahoo_meta

    def one(sym):
        try:
            return get(sym)
        except Exception:
            return None
    syms, out, st, t0 = list(symbols)[:max_n], {}, {"asked": 0, "got": 0, "errors": 0}, time.time()
    for k in range(0, len(syms), 60):
        if time.time() - t0 > seconds:
            break
        lot = syms[k:k + 60]
        with ThreadPoolExecutor(max_workers=YAHOO_THREADS) as ex:
            for sym, md in zip(lot, ex.map(one, lot)):
                st["asked"] += 1
                q = parse_yahoo_meta(md, today)
                if q is None:
                    st["errors"] += md is None
                    continue
                out[sym] = q
                st["got"] += 1
    st["seconds"] = round(time.time() - t0)
    return out, st


def tradingview_quotes(T, today, path=None):
    """Clôtures TradingView de la séance T (data/tradingview.json, écrit ce soir par scrapers/tradingview.py) → ({symbole :
    cotation}, compteurs). Fichier absent, d'un autre jour ou illisible : rien (l'outil tourne comme avant)."""
    js = read_json(path or DATA / "tradingview.json", None)
    if not isinstance(js, dict) or not isinstance(js.get("items"), dict):
        return {}, {"rows": 0, "session": 0, "note": "fichier absent ou illisible"}
    if js.get("date") != today:
        return {}, {"rows": 0, "session": 0, "note": f"fichier du {js.get('date')}, pas d'aujourd'hui"}
    out = {}
    for sym, v in js["items"].items():
        if not isinstance(v, list) or len(v) < 6 or v[0] != T:
            continue
        c = num(v[1])
        if c is None:
            continue
        out[sym] = quote(T, c, num(v[2]), num(v[3]), num(v[4]), None, v[5] if isinstance(v[5], str) else None, "TradingView")
    st = {"rows": len(js["items"]), "session": len(out)}
    if js.get("errors"):
        st["errors"] = js["errors"]
    return out, st


def session_of(quotes, today, min_n=MIN_NEW_SESSION):
    """Dernière séance selon la source de secours : la date la plus fréquente (au moins min_n titres), jamais dans le futur."""
    c = Counter(q["date"] for q in quotes if q and q.get("date") and q["date"] <= today)
    d, n = c.most_common(1)[0] if c else (None, 0)
    return d if n >= min_n else None


def friday(d):
    """Vendredi de la semaine d'une date (semaines du lundi au vendredi, comme les cours hebdomadaires des fiches)."""
    x = date.fromisoformat(d)
    return x + timedelta(days=4 - x.weekday())


def last_pos(a, end=None):
    for v in reversed(a[:end] if end is not None else a):
        if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
            return v
    return None


def acceptable(q, ref, currency):
    """Devise identique (quand les deux sont connues) et clôture entre la moitié et le double du dernier cours connu."""
    if currency and q.get("currency") and str(currency).upper() != str(q["currency"]).upper():
        return False
    return ref is None or 0.5 <= q["close"] / ref <= 2.0


def stats():
    return {"needed": 0, "filled": 0, "rejected": 0, "byMarket": {}}


def _count(st, sym, k="filled"):
    st[k] += 1
    if k == "filled":
        m = sym.rsplit(".", 1)[-1]
        st["byMarket"][m] = st["byMarket"].get(m, 0) + 1


def week_slot(wd, T, mode):
    """Place de la séance T dans les cours hebdomadaires : « new » (semaine suivant la dernière, ajout seulement), indice de sa
    semaine, ou None."""
    if not wd:
        return None
    if friday(T) > friday(wd[-1]):
        return "new" if mode == "append" else None
    return next((k for k in range(len(wd) - 1, -1, -1) if friday(wd[k]) == friday(T)), None)


def patch_catalogue(shards, enx, nordic, today, T, append=True):
    """Complète en place les fiches sociétés (fichiers data/societes/*.json chargés) avec la séance T.
    enx : {symbole : cotation} (Euronext) ; nordic(sym) → cotations Nasdaq Nordic, ou None si non demandé. Renvoie les compteurs.
    « fill » : T est déjà dans les dates, ses cases vides sont complétées. « append » : T est plus récente, elle est ajoutée à
    toutes les fiches (la plus ancienne séance sort, les longueurs ne changent pas ; None pour les titres non couverts) ;
    append=False : jamais d'ajout (séance prise dans le calendrier, que trop peu de cours confirment)."""
    st = dict(stats(), session=T, mode=None)
    if not shards or not T or T > today:
        return st
    dd, wd = shards[0].get("dDates") or [], shards[0].get("wDates") or []
    same = all((sh.get("dDates") or []) == dd and (sh.get("wDates") or []) == wd for sh in shards)
    if not dd:
        return st
    if T > dd[-1]:
        if not same:  # dates différentes d'un fichier à l'autre : rien n'est ajouté (le calcul suppose des dates communes)
            return st
        if not append:
            st["mode"] = "append refusé"
            return st
        mode = "append"
    elif any(T in (sh.get("dDates") or []) for sh in shards):
        mode = "fill"
    else:
        return st
    st["mode"] = mode
    todo = []
    for sh in shards:
        sdd = sh.get("dDates") or []
        iT = sdd.index(T) if T in sdd else None
        for sym, x in (sh.get("items") or {}).items():
            d = x.get("d")
            if isinstance(d, list) and len(d) == len(sdd) and (mode == "append" or (iT is not None and d[iT] is None)):
                todo.append((sh, sym, x))
    st["needed"] = len(todo)
    # Nasdaq Nordic : les titres les plus échangés d'abord ; si les trois premiers répondent sans la séance T (jour férié), arrêt
    nq, probe = {}, []
    for _, sym, x in sorted(todo, key=lambda t: -(t[2].get("turnoverEur") or 0)):
        if sym.rsplit(".", 1)[-1] not in NORDIC or sym in enx:
            continue
        qs = nordic(sym)
        if qs is None:
            continue
        nq[sym] = qs
        if qs and len(probe) < 3:
            probe.append(any(q["date"] == T for q in qs))
            if len(probe) == 3 and not any(probe):
                break
    vT, vV = {}, {}  # clôture et volume de la séance T (volume des listes officielles seulement)
    for sh, sym, x in todo:
        qs = [enx[sym]] if sym in enx else nq.get(sym) or []
        d, cur = x["d"], x.get("currency")
        pos = {v: k for k, v in enumerate(sh.get("dDates") or [])}
        for q in qs:  # séances déjà dans les dates des fiches (Nasdaq en donne plusieurs) : cases vides seulement
            k = pos.get(q["date"])
            if k is None or d[k] is not None or q["date"] > today:
                continue
            if acceptable(q, last_pos(d, k), cur):
                d[k] = sig(q["close"])
                fill_volume(x, len(sh.get("dDates") or []), k, q)
                if q["date"] == T:
                    vT[(id(sh), sym)] = d[k]
                    _count(st, sym)
            elif q["date"] == T:
                _count(st, sym, "rejected")
        q = next((q for q in qs if q["date"] == T), None) if mode == "append" else None
        if q is not None:
            if acceptable(q, last_pos(d), cur):
                vT[(id(sh), sym)] = sig(q["close"])
                vV[(id(sh), sym)] = int(q["volume"]) if q.get("volume") else None
                _count(st, sym)
            else:
                _count(st, sym, "rejected")
    # ajout de la séance et cours hebdomadaires : toutes les fiches, pour garder les mêmes dates partout
    for sh in shards:
        sdd, swd = sh.get("dDates") or [], sh.get("wDates") or []
        wk = week_slot(swd, T, mode)
        for sym, x in (sh.get("items") or {}).items():
            v = vT.get((id(sh), sym))
            d = x.get("d")
            if mode == "append" and isinstance(d, list) and len(d) == len(sdd):
                x["d"] = d[1:] + [v]
                if isinstance(x.get("dv"), list) and x["dv"]:  # volumes alignés par la fin : décalés eux aussi
                    x["dv"] = x["dv"][1:] + [vV.get((id(sh), sym))]
            w = x.get("w")
            okw = isinstance(w, list) and len(w) == len(swd)
            if wk == "new":
                if okw:
                    x["w"] = w[1:] + [v]
                if isinstance(x.get("wv"), list) and x["wv"]:
                    x["wv"] = x["wv"][1:] + [None]  # volume de la semaine inconnu : None (ignoré par le calcul)
            elif okw and isinstance(wk, int) and v is not None and (w[wk] is None or (mode == "append" and wk == len(swd) - 1)):
                w[wk] = v
        if mode == "append":
            sh["dDates"] = sdd[1:] + [T]
            if wk == "new":
                sh["wDates"] = swd[1:] + [T]
            elif isinstance(wk, int) and wk == len(swd) - 1 and T > swd[-1]:
                sh["wDates"] = swd[:-1] + [T]
    return st


def fill_volume(x, n_dates, k, q):
    """Volume d'une séance complétée (case vide seulement, listes officielles : la cotation Yahoo n'en donne pas de fiable) dans les
    volumes journaliers de la fiche, alignés par la fin sur les dates."""
    dv = x.get("dv")
    vol = q.get("volume")
    if not isinstance(dv, list) or not vol:
        return
    j = len(dv) - (n_dates - k)
    if 0 <= j < len(dv) and dv[j] is None:
        dv[j] = int(vol)


def implausible(v, ref):
    """Variation d'un jour de plus de +50 % ou −33 % : erreur de cours probable (sinon nouvelle majeure, que la bourse confirme)."""
    return bool(ref) and not (1 / 1.5 <= v / ref <= 1.5)


def correct_catalogue(shards, enx, T):
    """Clôture Yahoo aberrante à la séance T (plus de ×1,5 ou ÷1,5 en un jour) quand la clôture officielle de la bourse
    (Euronext, liste Nasdaq Nordic retenue) est normale : la clôture officielle la remplace. Un simple écart (les deux
    plausibles) est compté, jamais corrigé."""
    st = {"checked": 0, "corrected": 0, "disagree": 0, "examples": []}
    for sh in shards:
        sdd, swd = sh.get("dDates") or [], sh.get("wDates") or []
        if not T or T not in sdd:
            continue
        k, wk = sdd.index(T), week_slot(swd, T, "fill")
        for sym, x in (sh.get("items") or {}).items():
            q, d = enx.get(sym), x.get("d")
            if not q or q["date"] != T or not isinstance(d, list) or len(d) != len(sdd) or d[k] is None:
                continue
            st["checked"] += 1
            y, e, ref = d[k], q["close"], last_pos(d, k)
            if abs(y / e - 1) <= 0.02:
                continue
            if implausible(y, ref) and not implausible(e, ref) and acceptable(q, ref, x.get("currency")):
                d[k] = sig(e)
                w = x.get("w")
                if isinstance(w, list) and len(w) == len(swd) and isinstance(wk, int) and w[wk] and abs(w[wk] / y - 1) < 0.001:
                    w[wk] = d[k]
                st["corrected"] += 1
                if len(st["examples"]) < 10:
                    st["examples"].append([sym, y, d[k]])
            else:
                st["disagree"] += 1
    return st


def correct_prices(prices, enx, T):
    """Même correction pour les cours Euro Signal : dernière séance T aberrante chez Yahoo, normale à la bourse."""
    st = {"checked": 0, "corrected": 0, "disagree": 0, "examples": []}
    for it in ((prices or {}).get("items") or {}).values():
        tk, rows = (it or {}).get("ticker"), (it or {}).get("rows")
        q = enx.get(tk) if tk else None
        if not q or q["date"] != T or not isinstance(rows, list) or len(rows) < 2 or str(rows[-1][0]) != T:
            continue
        y, e, ref = rows[-1][4], q["close"], rows[-2][4]
        if not y:
            continue
        st["checked"] += 1
        if abs(y / e - 1) <= 0.02:
            continue
        if implausible(y, ref) and not implausible(e, ref) and acceptable(q, ref, it.get("currency")):
            r = rows[-1]
            rows[-1] = [r[0], q.get("open") or r[1], q.get("high") or r[2], q.get("low") or r[3], e, r[5] if len(r) > 5 else None]
            it["corrected"] = T
            st["corrected"] += 1
            if len(st["examples"]) < 10:
                st["examples"].append([tk, y, e])
        else:
            st["disagree"] += 1
    return st


def calendars():
    """Calendriers des bourses (exchange_calendars), None s'ils sont indisponibles."""
    try:
        import exchange_calendars as xc
    except Exception:
        return None
    cache = {}

    def last_session(suf, d):
        """Dernière séance de la place au plus tard le jour d (date ISO), None si la place est inconnue."""
        mic = MIC.get(suf)
        if not mic:
            return None
        try:
            if mic not in cache:
                cache[mic] = xc.get_calendar(mic)
            return cache[mic].date_to_session(d, direction="previous").date().isoformat()
        except Exception:
            return None
    return last_session


def reference_day(now_paris):
    """Jour dont la clôture est attendue : aujourd'hui après 18 h 15 à Paris (toutes les bourses couvertes ont fermé), sinon la veille."""
    d = now_paris.date()
    if (now_paris.hour, now_paris.minute) < (18, 15):
        d -= timedelta(days=1)
    return d.isoformat()


def weekday_on_or_before(day):
    """Sans calendrier : samedi et dimanche ramenés au vendredi (un jour férié peut alors sembler une séance)."""
    wd = date.fromisoformat(day)
    return (wd - timedelta(days=max(0, wd.weekday() - 4))).isoformat()


def calendar_session(now_paris, last_session=None):
    """Séance dont la clôture est attendue d'après le calendrier de la bourse de Paris (liste Euronext injoignable)."""
    ref = reference_day(now_paris)
    return (last_session("PA", ref) if last_session else None) or weekday_on_or_before(ref)


def liquid(rows, currency, fx, n=20):
    """Échanges quotidiens (médiane des 20 dernières séances, cours × volume) d'au moins 1 M€, comme le seuil du calcul."""
    vals = sorted(r[4] * r[5] for r in rows[-n:] if len(r) > 5 and isinstance(r[4], (int, float)) and isinstance(r[5], (int, float))
                  and r[4] > 0 and r[5] >= 0)
    if len(vals) < n // 2:
        return False
    rate = 1.0 if str(currency or "EUR").upper() == "EUR" else fx.get(currency) or fx.get(str(currency).upper())
    return bool(rate) and vals[len(vals) // 2] / rate >= LIQUID_EUR


def completeness(shards, prices, ref_day, last_session=None):
    """Après le secours : part des sociétés qui ont la clôture de leur dernière séance attendue, place par place.
    Fiches : sociétés liquides (au moins 1 M€ échangé par jour). Cours Euro Signal : titres liquides dont le cours n'est pas
    figé (une séance dans les 10 jours). Séance attendue d'une place : sa dernière séance au plus tard ref_day (calendrier de la
    bourse ; à défaut, ref_day lui-même, donc un jour férié peut sembler manquant). Cours Euro Signal : titres échangés pour au
    moins 1 M€ par jour seulement (une petite valeur sans échange ce jour-là n'a pas de clôture)."""
    exp = {}
    weekday = weekday_on_or_before(ref_day)

    def expected(suf):
        if suf not in exp:
            exp[suf] = (last_session(suf, ref_day) if last_session else None) or weekday
        return exp[suf]
    cat, pr = {}, {}
    for sh in shards:
        pos = {v: k for k, v in enumerate(sh.get("dDates") or [])}
        for sym, x in (sh.get("items") or {}).items():
            d = x.get("d")
            if not isinstance(d, list) or (x.get("turnoverEur") or 0) < LIQUID_EUR or len(d) != len(pos):
                continue
            suf = sym.rsplit(".", 1)[-1]
            e = expected(suf)
            c = cat.setdefault(suf, {"expected": e, "liquid": 0, "ok": 0, "missing": []})
            c["liquid"] += 1
            k = pos.get(e)
            if k is not None and d[k] is not None:
                c["ok"] += 1
            elif len(c["missing"]) < 5:
                c["missing"].append(sym)
    fx = (prices or {}).get("fx") or {}
    for it in ((prices or {}).get("items") or {}).values():
        tk, rows = (it or {}).get("ticker"), (it or {}).get("rows")
        if not tk or not isinstance(rows, list) or not rows or not liquid(rows, it.get("currency"), fx):
            continue  # peu échangé (moins de 1 M€ par jour) : une séance sans échange n'a pas de clôture, ce n'est pas un trou
        suf = tk.rsplit(".", 1)[-1]
        e = expected(suf)
        last = str(rows[-1][0])
        if last < (date.fromisoformat(e) - timedelta(days=10)).isoformat():
            continue  # cours figé (titre retiré de la cote, cotation changée) : compté ailleurs
        c = pr.setdefault(suf, {"expected": e, "n": 0, "ok": 0, "missing": []})
        c["n"] += 1
        if last >= e:
            c["ok"] += 1
        elif len(c["missing"]) < 5:
            c["missing"].append(tk)
    return {"refDay": ref_day, "calendar": bool(last_session), "catalogue": cat, "prices": pr}


def patch_prices(prices, enx, nordic, today, T):
    """Cours Euro Signal (data/prices.json) : séances manquantes ajoutées à la suite (jusqu'à T), cases vides seulement."""
    st = dict(stats(), session=T)
    items = (prices or {}).get("items") or {}
    if not T:
        return st
    for isin, it in items.items():
        tk, rows = (it or {}).get("ticker"), (it or {}).get("rows")
        if not tk or not isinstance(rows, list) or not rows or str(rows[-1][0]) >= T:
            continue
        st["needed"] += 1
        qs = [enx[tk]] if tk in enx else (nordic(tk) or [])
        added = 0
        for q in qs:
            if q["date"] <= str(rows[-1][0]) or q["date"] > today:
                continue
            if not acceptable(q, rows[-1][4] if len(rows[-1]) > 4 else None, it.get("currency")):
                if q["date"] == T:
                    _count(st, tk, "rejected")
                continue
            vol = q.get("volume")
            rows.append([q["date"], q.get("open"), q.get("high"), q.get("low"), q["close"], int(vol) if vol else None])
            added += 1
        if not added:
            continue
        _count(st, tk)
        it["backup"] = rows[-1][0]
        wk = it.get("weekly")
        if isinstance(wk, list):
            last = [rows[-1][0], rows[-1][4]]
            if wk and date.fromisoformat(str(wk[-1][0])).isocalendar()[:2] == date.fromisoformat(last[0]).isocalendar()[:2]:
                wk[-1] = last
            else:
                wk.append(last)
    return st


def read_json(p, default):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except Exception:
        return default


def write_json(p, obj):
    tmp = Path(str(p) + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    tmp.replace(p)


def main():
    today = datetime.now(timezone.utc).date().isoformat()
    co_dir, prices_f, ids_f = DATA / "societes", DATA / "prices.json", DATA / "backup-ids.json"
    files = sorted(co_dir.glob("*.json"), key=lambda f: int(f.stem) if f.stem.isdigit() else 999) if co_dir.exists() else []
    shards = [read_json(f, None) for f in files]
    ok = [(f, sh) for f, sh in zip(files, shards) if isinstance(sh, dict) and isinstance(sh.get("items"), dict)]
    prices = read_json(prices_f, None)
    diag = {"date": today, "at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "euronext": {}, "nordic": {}}
    t0 = time.time()
    try:
        enx, isins = euronext_lists()
        diag["euronext"] = {"quotes": len(enx), "isins": len(isins)}
    except Exception as e:
        enx, isins = {}, {}
        diag["euronext"] = {"quotes": 0, "error": str(e)[:120]}
    T = session_of(list(enx.values()), today)
    log(f"Liste Euronext : {len(enx)} cotations, dernière séance {T or '?'} ({time.time() - t0:.0f} s)")
    diag["sessionSource"] = "liste Euronext" if T else None
    if not T:  # Euronext muet : séance du calendrier, que les listes nordiques vérifient sur l'historique de leurs titres
        from zoneinfo import ZoneInfo
        T = calendar_session(datetime.now(ZoneInfo("Europe/Paris")), calendars())
        diag["sessionSource"] = "calendrier"
        log(f"Liste Euronext indisponible : séance du {T} d'après le calendrier de la bourse, secours nordique quand même")
    ids = read_json(ids_f, {})
    nordic = Nordic(ids if isinstance(ids, dict) else {}, today)
    nl, ninfo = nordic.lists(T) if T else ({}, {})
    log("Listes Nasdaq Nordic : " + ", ".join(f"{k} {v['rows']} titres{' (retenue)' if v['used'] else ' (écartée)'}" for k, v in ninfo.items()))
    enx = {**nl, **enx}  # une seule table des cotations du soir : Euronext, puis listes nordiques
    used = {suf for mk, suf in NORDIC_MARKETS if (ninfo.get(mk) or {}).get("used")}
    # Yahoo, titre par titre : dernier cours de la cotation pour les titres liquides encore sans la clôture de T (les listes
    # officielles restent prioritaires ; une cotation d'un autre jour que T n'est jamais retenue)
    yq, diag["yahoo"] = ({}, {"asked": 0, "got": 0, "errors": 0})
    if T:
        todo = yahoo_todo([sh for _, sh in ok], prices if isinstance(prices, dict) else None, enx, T)
        if todo:
            yq, diag["yahoo"] = yahoo_quotes(todo, today)
            yq = {k: q for k, q in yq.items() if q["date"] == T}
            diag["yahoo"].update(todo=len(todo), session=len(yq))
            log(f"Yahoo titre par titre : {len(todo)} titres sans la clôture du {T}, {diag['yahoo']['asked']} demandés,"
                f" {len(yq)} avec le cours de cette séance ({diag['yahoo']['seconds']} s)")
    # TradingView : dernier recours (listes officielles, puis Yahoo titre par titre, restent prioritaires)
    tq, diag["tradingview"] = tradingview_quotes(T, today) if T else ({}, {"rows": 0, "session": 0})
    log(f"TradingView : {diag['tradingview']['session']} clôtures du {T or '?'} disponibles en dernier recours"
        + (f" ({diag['tradingview']['note']})" if diag["tradingview"].get("note") else ""))
    enx = {**tq, **yq, **enx}

    def one_by_one(sym):  # bourse dont la liste est retenue : un titre absent n'a pas été échangé ce jour, rien à demander
        return [] if sym.rsplit(".", 1)[-1] in used else nordic.quotes(sym)
    before = {f: json.dumps([sh.get("dDates"), sh.get("wDates")]) for f, sh in ok}
    # cours Euro Signal d'abord (dossiers suivis, alertes) : les titres nordiques déjà lus resservent aux fiches sociétés
    sp = patch_prices(prices, enx, one_by_one, today, T) if isinstance(prices, dict) else dict(stats(), session=T)
    # nouvelle séance ajoutée aux fiches seulement si au moins 30 cours l'ont (liste Euronext, ou listes nordiques retenues)
    # (ou par TradingView, qui couvre toutes les bourses : Euronext en panne, la séance du calendrier est confirmée par la bourse)
    append_ok = (diag["sessionSource"] == "liste Euronext" or sum(1 for q in nl.values() if q.get("date") == T) >= MIN_NEW_SESSION
                 or len(tq) >= MIN_NEW_SESSION)
    sc = patch_catalogue([sh for _, sh in ok], enx, one_by_one, today, T, append=append_ok)
    # clôtures Yahoo aberrantes, quand la bourse donne une clôture normale
    official = {k: q for k, q in enx.items() if q.get("src") in ("Euronext", "Nasdaq Nordic")}
    cp = correct_prices(prices, official, T)
    cc = correct_catalogue([sh for _, sh in ok], official, T)
    diag.update(session=T, catalogue=sc, prices=sp, corrections={"catalogue": cc, "prices": cp}, seconds=round(time.time() - t0))
    try:  # contrôle de complétude après le secours (lu par le contrôle du soir)
        from zoneinfo import ZoneInfo
        diag["complete"] = completeness([sh for _, sh in ok], prices, reference_day(datetime.now(ZoneInfo("Europe/Paris"))), calendars())
    except Exception as e:
        diag["complete"] = {"error": str(e)[:120]}
    diag["nordic"] = {"lists": ninfo, "quotes": len(nl), "asked": nordic.asked, "got": nordic.got, "errors": nordic.errors,
                      "down": nordic.down}
    if sc["filled"] or sc.get("mode") == "append" or cc["corrected"]:
        for f, sh in ok:
            write_json(f, sh)
    if sp["filled"] or cp["corrected"]:
        write_json(prices_f, prices)
    if nordic.ids:
        write_json(ids_f, nordic.ids)
    table = dict(nordic.isins)
    for isin, v in isins.items():
        put_isin(table, isin, v[0], v[1])
    if not nordic.isins:  # listes nordiques muettes : ISIN de TradingView, puis ceux de la veille
        tvi = tradingview_isins()
        for isin, v in tvi.items():
            put_isin(table, isin, v[0], v[1])
        keep_nordic_isins(table, read_json(DATA / "backup-isins.json", {}))
        log(f"ISIN de Stockholm, Helsinki et Copenhague : {len(tvi)} lus chez TradingView (listes Nasdaq Nordic muettes)")
    if len(table) >= ISIN_TABLE_MIN:  # ISIN → symbole Yahoo des listes officielles : secours de la recherche des cotations (prices.py)
        write_json(DATA / "backup-isins.json", {"date": today, "isins": table})
    (DATA / "diagnostics").mkdir(parents=True, exist_ok=True)
    write_json(DATA / "diagnostics" / "backup.json", diag)
    changed = sum(1 for f, sh in ok if json.dumps([sh.get("dDates"), sh.get("wDates")]) != before[f])
    log(f"Fiches sociétés ({sc.get('mode') or 'rien à faire'}) : {sc['filled']} clôtures du {T or '?'} ajoutées sur {sc['needed']} manquantes"
        f" ({', '.join(f'{k} {v}' for k, v in sorted(sc['byMarket'].items(), key=lambda kv: -kv[1])) or 'aucune'}),"
        f" {sc['rejected']} écartées ; dates modifiées dans {changed} fichiers")
    log(f"Cours Euro Signal : {sp['filled']} titres complétés sur {sp['needed']} en retard, {sp['rejected']} écartés")
    log(f"Clôtures Yahoo aberrantes corrigées par la bourse : {cc['corrected']} fiches, {cp['corrected']} cours Euro Signal"
        f" ({cc['disagree'] + cp['disagree']} simples écarts gardés) {cc['examples'][:3] + cp['examples'][:3]}")
    cm = diag.get("complete") or {}
    holes = [f"{k} {v['ok']}/{v['liquid']}" for k, v in sorted((cm.get("catalogue") or {}).items()) if v["liquid"] and v["ok"] < v["liquid"]]
    log(f"Complétude (clôture attendue du {cm.get('refDay')}, calendriers {'oui' if cm.get('calendar') else 'non'}) : "
        + (", ".join(holes) if holes else "toutes les sociétés liquides ont leur dernière clôture"))
    log(f"Nasdaq Nordic : {len(nl)} cours des listes, {nordic.asked} titres demandés un par un, {nordic.got} avec des cours, "
        f"{nordic.errors} erreurs ({diag['seconds']} s au total)"
        + (" ; injoignable ce soir (délai dépassé ou connexion refusée), plus aucune requête : Stockholm, Helsinki et Copenhague"
           " n'ont que TradingView en secours" if nordic.down else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
