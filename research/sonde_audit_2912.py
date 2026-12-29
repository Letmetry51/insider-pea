"""Sonde de l'audit du 29/12/2026 (lecture seule, rien n'est écrit hors du rapport research/out/sonde_audit_2912.txt) :
1. Nasdaq Nordic (secours des cours de Stockholm, Helsinki et Copenhague) : 0 ligne et 6 erreurs chaque soir depuis le 17/12/2026.
   Quelle erreur exactement, et des en-têtes de navigateur suffisent-ils ?
2. Déclarations AMF : la source (transactions-amf.swaoo.com) s'arrête au 22/12 ; l'AMF a-t-elle publié depuis ?
3. Chiffres affichés comparés à une source indépendante de Yahoo (screener public TradingView) : dernier cours, variation,
   hausse sur 1 an et 6 mois, plus haut sur un an, capitalisation, prochains résultats, pour la sélection et quelques autres.

  python sonde_audit_2912.py        (GitHub Actions : workflow « Recherche (à la demande) »)
"""
import glob
import gzip
import json
import os
import re
import time
from datetime import datetime, timezone

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
lines = []


def log(*a):
    s = " ".join(str(x) for x in a)
    print(s, flush=True)
    lines.append(s)


def call(method, url, **kw):
    t0 = time.time()
    try:
        r = requests.request(method, url, timeout=kw.pop("timeout", 20), **kw)
        return r, f"HTTP {r.status_code}, {len(r.content)} octets, {time.time() - t0:.1f} s"
    except Exception as e:
        return None, f"{type(e).__name__} : {str(e)[:160]} ({time.time() - t0:.1f} s)"


# 1. Nasdaq Nordic -----------------------------------------------------------------------------------------------------------
log("=" * 100)
log("1. Nasdaq Nordic (api.nasdaq.com/api/nordic)")
NASDAQ = "https://api.nasdaq.com/api/nordic"
variants = {
    "en-têtes de l'outil (User-Agent seul)": {"User-Agent": UA, "Accept": "application/json"},
    "en-têtes de navigateur": {"User-Agent": UA, "Accept": "application/json, text/plain, */*",
                               "Accept-Language": "en-US,en;q=0.9", "Origin": "https://www.nasdaq.com",
                               "Referer": "https://www.nasdaq.com/"},
    "navigateur + Origin nasdaqomxnordic": {"User-Agent": UA, "Accept": "application/json, text/plain, */*",
                                            "Accept-Language": "en-US,en;q=0.9",
                                            "Origin": "https://www.nasdaqomxnordic.com",
                                            "Referer": "https://www.nasdaqomxnordic.com/"},
}
for name, h in variants.items():
    r, info = call("GET", f"{NASDAQ}/screener/shares", headers=h,
                   params={"category": "MAIN_MARKET", "tableonly": "false", "market": "STO"})
    rows = None
    if r is not None and r.status_code == 200:
        try:
            js = r.json()
            rows = len((((js.get("data") or {}).get("instrumentListing") or {}).get("rows")) or [])
        except Exception as e:
            rows = f"JSON illisible ({type(e).__name__})"
    log(f"  liste STO, {name} : {info} ; lignes : {rows}")
    if r is not None and r.status_code != 200:
        log("    début de la réponse :", re.sub(r"\s+", " ", r.text[:200]))
for name, h in list(variants.items())[:2]:
    r, info = call("GET", f"{NASDAQ}/search", headers=h, params={"searchText": "VOLV B"})
    log(f"  recherche « VOLV B », {name} : {info}")
# autres hôtes de Nasdaq Nordic (pour un remplacement éventuel)
for url in ("https://www.nasdaqomxnordic.com/shares", "https://www.nasdaq.com/european-market-activity/shares"):
    r, info = call("GET", url, headers={"User-Agent": UA})
    log(f"  {url} : {info}")

# 2. AMF -------------------------------------------------------------------------------------------------------------------
log("=" * 100)
log("2. Déclarations des dirigeants (AMF)")
r, info = call("GET", "https://transactions-amf.swaoo.com/", headers={"User-Agent": UA})
log("  transactions-amf.swaoo.com (page 1) :", info)
if r is not None and r.status_code == 200:
    ds = sorted({f"{y}-{m}-{d}" for d, m, y in re.findall(r"\b(\d{2})/(\d{2})/(20\d{2})\b", r.text)})
    log("    dates JJ/MM/AAAA lues sur la page 1 (les plus récentes) :", ds[-8:])
for url, params in (
    ("https://bdif.amf-france.org/back/api/v1/informations", {"typesInformation": "DD", "from": 0, "size": 20}),
    ("https://bdif.amf-france.org/back/api/v1/informations", {"typesInformation": "DD", "from": 0, "size": 20,
                                                               "sort": "-datePublication"}),
    ("https://bdif.amf-france.org/back/api/v1/informations", {"TypesInformation": "DD", "From": 0, "Size": 20}),
):
    r, info = call("GET", url, headers={"User-Agent": UA, "Accept": "application/json"}, params=params)
    log(f"  BDIF {params} : {info}")
    if r is not None and r.status_code == 200:
        txt = r.text
        ds = sorted(set(re.findall(r"20\d\d-\d\d-\d\d", txt)))
        log("    dates ISO trouvées (les plus récentes) :", ds[-8:])
        log("    début :", re.sub(r"\s+", " ", txt[:300]))

# 3. Chiffres affichés face au screener TradingView --------------------------------------------------------------------------
log("=" * 100)
log("3. Chiffres affichés (catalogue publié, calcul du soir) face au screener public TradingView")


def read(path):
    try:
        if path.endswith(".gz"):
            with gzip.open(path, "rt", encoding="utf-8") as f:
                return json.load(f)
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        log("  lecture impossible :", path, type(e).__name__)
        return None


co, wd, dd = {}, [], []
for f in sorted(glob.glob(os.path.join(DATA, "societes", "*.json"))):
    sh = read(f) or {}
    wd, dd = sh.get("wDates") or wd, sh.get("dDates") or dd
    co.update(sh.get("items") or {})
main = read(os.path.join(DATA, "euro-signal.json")) or {}
rows = {r.get("sym"): r for r in ((main.get("rank") or {}).get("rows") or [])}
log(f"  catalogue : {len(co)} sociétés, séances {dd[-1] if dd else '?'} ; classement : {len(rows)} lignes")

# symbole Yahoo → (marché TradingView, symbole TradingView)
TV = {"ZAP.OL": ("norway", "OSL:ZAP"), "HLUN-B.CO": ("denmark", "OMXCOP:HLUN_B"),
      "CLAS-B.ST": ("sweden", "OMXSTO:CLAS_B"), "STORY-B.ST": ("sweden", "OMXSTO:STORY_B"),
      "BONEX.ST": ("sweden", "OMXSTO:BONEX"), "SUBC.OL": ("norway", "OSL:SUBC"), "LOTB.BR": ("belgium", "EURONEXT:LOTB"),
      "FRO.OL": ("norway", "OSL:FRO"), "DEC.PA": ("france", "EURONEXT:DEC"), "DOFG.OL": ("norway", "OSL:DOFG"),
      "TTE.PA": ("france", "EURONEXT:TTE"), "SAP.DE": ("germany", "XETR:SAP"), "VU.PA": ("france", "EURONEXT:VU"),
      "HUSQ-B.ST": ("sweden", "OMXSTO:HUSQ_B")}
COLS = ["close", "change", "Perf.Y", "Perf.6M", "price_52_week_high", "market_cap_basic", "currency",
        "earnings_release_next_date", "earnings_release_date", "average_volume_30d_calc"]
H = {"User-Agent": UA, "Content-Type": "application/json", "Origin": "https://www.tradingview.com",
     "Referer": "https://www.tradingview.com/"}
by_market = {}
for sym, (mk, t) in TV.items():
    by_market.setdefault(mk, []).append(t)
tv = {}
for mk, ticks in by_market.items():
    r, info = call("POST", f"https://scanner.tradingview.com/{mk}/scan", headers=H,
                   json={"symbols": {"tickers": ticks}, "columns": COLS})
    if r is None or r.status_code != 200:
        log(f"  TradingView {mk} : {info}")
        continue
    for row in (r.json() or {}).get("data") or []:
        tv[row.get("s")] = dict(zip(COLS, row.get("d") or []))
    time.sleep(0.5)


def day(ts):
    try:
        return datetime.fromtimestamp(float(ts), timezone.utc).date().isoformat()
    except Exception:
        return None


def pct(a, b):
    return None if not a or not b else (a / b - 1) * 100


def last(vals, k=1):
    v = [x for x in (vals or []) if x]
    return v[-k] if len(v) >= k else None


fmt = lambda v, n=1: "—" if v is None else f"{v:+.{n}f}" if isinstance(v, float) else str(v)
log(f"  {'société':14s} {'cours':>18s} {'var. jour %':>14s} {'1 an %':>16s} {'6 mois %':>16s} {'/ plus haut 1 an':>18s}"
    f" {'cap. Md (devise)':>18s} {'résultats (prochains / derniers)':>36s}")
for sym, (mk, t) in TV.items():
    x, r, z = co.get(sym) or {}, rows.get(sym) or {}, tv.get(t) or {}
    d = [v for v in (x.get("d") or [])]
    c0, c1 = last(d), last(d, 2)
    # hausse sur 1 an et 6 mois sur les cours journaliers publiés (≈ 252 et 126 séances)
    dl = [v for v in d if v]
    y1 = pct(dl[-1], dl[-252]) if len(dl) >= 252 else None
    m6 = pct(dl[-1], dl[-126]) if len(dl) >= 126 else None
    hi = max(dl[-252:]) if dl else None
    cap = x.get("capEur")
    log(f"  {sym:14s} {fmt(c0, 2):>8s} / {fmt(z.get('close'), 2):>8s}"
        f" {fmt(pct(c0, c1)):>6s} / {fmt(z.get('change')):>6s}"
        f" {fmt(y1):>7s} / {fmt(z.get('Perf.Y')):>7s}"
        f" {fmt(m6):>7s} / {fmt(z.get('Perf.6M')):>7s}"
        f" {fmt(pct(c0, hi)):>8s} / {fmt(pct(z.get('close'), z.get('price_52_week_high'))):>7s}"
        f" {fmt(cap / 1e9 if cap else None, 2):>7s} € / {fmt((z.get('market_cap_basic') or 0) / 1e9 or None, 2):>7s} {z.get('currency') or ''}"
        f"   {day(z.get('earnings_release_next_date'))} / {day(z.get('earnings_release_date'))}")
    if r:
        log(f"  {'':14s} classement : 12 mois hors dernier mois {r.get('mom')} %, 6 mois {r.get('ret6m')} %, "
            f"plus haut {r.get('ratio')} %, échanges {round((r.get('liq') or 0) / 1e6, 2)} M€/jour, devise {r.get('cur')}")
log(f"  séances des fiches : dernière {dd[-1] if dd else '?'}, semaines : {wd[-3:] if wd else '?'}")

with open(os.path.join(OUT, "sonde_audit_2912.txt"), "w", encoding="utf-8") as f:
    f.write("\n".join(lines) + "\n")
