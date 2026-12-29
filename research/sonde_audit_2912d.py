"""Sonde de l'audit du 29/12/2026 (lecture seule) : le screener TradingView avec la colonne ISIN ajoutée répond-il pour les
15 bourses comme avant (aucune bourse refusée), et combien d'ISIN donne-t-il par bourse ?

  python sonde_audit_2912d.py        (GitHub Actions : workflow « Recherche (à la demande) »)
"""
import os
import sys
from collections import Counter

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scrapers"))
import tradingview as T  # noqa: E402

items, info, errors = T.fetch()
print("bourses en erreur :", errors or "aucune")
isin = Counter(s.rsplit(".", 1)[-1] for s, v in items.items() if len(v) > 8 and v[8])
for k, v in info.items():
    print(f"  {k}: {v['rows']} titres, séance {v['session']}, ISIN {isin.get(k, 0)}")
for s in ("VOLV-B.ST", "AZN.ST", "NOVO-B.CO", "NOKIA.HE", "ZAP.OL", "SAP.DE", "TTE.PA"):
    print("  ", s, items.get(s))
