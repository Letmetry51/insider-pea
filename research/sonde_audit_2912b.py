"""Sonde de l'audit du 29/12/2026, suite (lecture seule) : déclarations des dirigeants publiées par l'AMF (BDIF officielle)
comparées à la source de l'outil (transactions-amf.swaoo.com), par jour de publication.

  python sonde_audit_2912b.py        (GitHub Actions : workflow « Recherche (à la demande) »)
"""
import collections
import os
import re

import requests

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
lines = []


def log(*a):
    s = " ".join(str(x) for x in a)
    print(s, flush=True)
    lines.append(s)


def walk(o, found):
    """Toutes les paires (clé, valeur) d'un JSON imbriqué."""
    if isinstance(o, dict):
        for k, v in o.items():
            found.append((k, v))
            walk(v, found)
    elif isinstance(o, list):
        for v in o:
            walk(v, found)


try:
    r = requests.get("https://bdif.amf-france.org/back/api/v1/informations", headers={"User-Agent": UA, "Accept": "application/json"},
                     params={"typesInformation": "DD", "from": 0, "size": 100}, timeout=30)
    js = r.json()
    log("BDIF : HTTP", r.status_code, "; clés de premier niveau :", list(js.keys()) if isinstance(js, dict) else type(js).__name__)
    hits = js.get("hits") if isinstance(js, dict) else None
    if isinstance(hits, dict):
        log("  total :", hits.get("total"))
        items = hits.get("hits") or []
    else:
        items = js.get("result") or js.get("results") or js.get("content") or []
    log("  documents lus :", len(items))
    if items:
        first = items[0]
        found = []
        walk(first, found)
        log("  champs du premier document :", sorted({k for k, _ in found})[:60])
        dates = collections.Counter()
        for it in items:
            f = []
            walk(it, f)
            ds = [str(v)[:10] for k, v in f if "date" in k.lower() and "pub" in k.lower() and isinstance(v, str)]
            dates[min(ds) if ds else "?"] += 1
        log("  documents par jour de publication (100 plus récents) :", dict(sorted(dates.items())))
except Exception as e:
    log("BDIF : échec", type(e).__name__, str(e)[:150])

cnt = collections.Counter()
for page in (1, 2, 3):
    try:
        r = requests.get("https://transactions-amf.swaoo.com/", params={"page": page} if page > 1 else None,
                         headers={"User-Agent": UA}, timeout=30)
        rows = re.findall(r"<tr.*?</tr>", r.text, flags=re.S)
        for row in rows:
            ds = re.findall(r"\b(\d{2})/(\d{2})/(20\d{2})\b", row)
            if len(ds) >= 2:
                d, m, y = max(ds, key=lambda t: (t[2], t[1], t[0]))
                cnt[f"{y}-{m}-{d}"] += 1
    except Exception as e:
        log("swaoo page", page, ": échec", type(e).__name__)
log("swaoo, pages 1 à 3 : lignes par date la plus récente de la ligne :", dict(sorted(cnt.items())[-10:]))
with open(os.path.join(OUT, "sonde_audit_2912b.txt"), "w", encoding="utf-8") as f:
    f.write("\n".join(lines) + "\n")
