"""Bilan du registre daté (plan figé du 14/12/2026, tools/bilan_registre.py), à la demande : lit la branche « registre » du
dépôt et les cours de l'iShares STOXX Europe 600 (Yahoo). Rien à décider avant le 31/12/2028 ; ce bilan montre où en est le suivi.
Lancé par « Recherche (à la demande) » (script bilan_suivi.py)."""
import datetime as dt
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools'))
import bilan_registre as BR  # noqa: E402

SRC = 'https://raw.githubusercontent.com/Letmetry51/insider-pea/registre'


def main():
    ex = BR.exsa_returns(dt.date.fromisoformat(BR.DEBUT), dt.date.today()) or None
    b = BR.bilan(SRC, exsa=ex)
    print({k: (round(v, 4) if isinstance(v, float) else v) for k, v in b.items()})
    print("Décision fixée d'avance : " + b['decision'])
    for x in b.get('bornes', []) + b.get('sans_cours', []):
        print('À vérifier :', x)


if __name__ == '__main__':
    main()
