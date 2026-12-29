"""Sonde de l'audit du 29/12/2026, suite (lecture seule) : le screener public de TradingView donne-t-il l'ISIN des actions de
Stockholm, Helsinki et Copenhague (table ISIN → symbole perdue depuis la panne de Nasdaq Nordic, 17/12/2026) ?

  python sonde_audit_2912c.py        (GitHub Actions : workflow « Recherche (à la demande) »)
"""
import os

import requests

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
H = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
     "Content-Type": "application/json", "Origin": "https://www.tradingview.com", "Referer": "https://www.tradingview.com/"}
lines = []


def log(*a):
    s = " ".join(str(x) for x in a)
    print(s, flush=True)
    lines.append(s)


for cols in (["name", "isin"], ["name", "isin_displayed"], ["name", "description", "country", "country_code_fund"]):
    for market, place in (("sweden", "OMXSTO"), ("denmark", "OMXCOP")):
        body = {"columns": cols, "options": {"lang": "en"}, "markets": [market], "range": [0, 3000],
                "filter": [{"left": "type", "operation": "equal", "right": "stock"},
                           {"left": "exchange", "operation": "equal", "right": place}],
                "sort": {"sortBy": "market_cap_basic", "sortOrder": "desc"}}
        try:
            r = requests.post(f"https://scanner.tradingview.com/{market}/scan", json=body, headers=H, timeout=20)
            js = r.json() if r.status_code == 200 else {}
            rows = js.get("data") or []
            log(f"{market} {cols} : HTTP {r.status_code}, {len(rows)} lignes ; " + (str(js)[:160] if r.status_code != 200 else ""))
            want = {"ALIV_SDB", "UIE", "AZN", "ABB", "TIGO_SDB", "ALVO_SDB", "VOLV_B", "NOVO_B", "KAMBI"}
            got = [row.get("d") for row in rows if row.get("d") and str(row["d"][0]).upper() in want]
            log("   exemples :", got[:10])
            nn = sum(1 for row in rows if row.get("d") and len(row["d"]) > 1 and row["d"][1])
            log(f"   lignes avec la 2e colonne remplie : {nn}")
        except Exception as e:
            log(market, cols, "échec", type(e).__name__, str(e)[:120])
with open(os.path.join(OUT, "sonde_audit_2912c.txt"), "w", encoding="utf-8") as f:
    f.write("\n".join(lines) + "\n")
