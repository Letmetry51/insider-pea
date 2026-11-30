"""Lance jours_pour_couvrir.py puis catalyseurs_biotech.py avec un seul téléchargement des cours EODHD (29/11/2026 : environ
6 200 appels de moins, pour rester sous 70 000 appels dans la journée). Chaque script garde ses règles fixées avant et son
journal ; les cours ne sont lus qu'en mémoire et jamais modifiés par l'un ou l'autre.
Lancé par « Recherche (à la demande) » (script jours_et_catalyseurs.py), environ 30 minutes, environ 9 000 appels EODHD.
"""
import survivant_restes  # noqa: F401  en premier : son « shorts » est celui de research/
import survivant_eodhd as SE
import catalyseurs_biotech as CB
import jours_pour_couvrir as JC

_prepare = SE.prepare
_memo = {}


def prepare_once():
    if 'D' not in _memo:
        _memo['D'] = _prepare()
    D = _memo['D']
    return None if D is None else dict(D)


def main():
    SE.prepare = prepare_once
    try:
        JC.main()
    except Exception as e:
        SE.log(f"jours pour couvrir : échec ({type(e).__name__} : {str(e)[:300]})")
    SE.log("\n" + "=" * 100 + "\n")
    CB.main()


if __name__ == '__main__':
    main()
