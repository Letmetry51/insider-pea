"""
Garde-fou du plan figé (14/12/2026) : les règles de la méthode restent figées jusqu'au 31/12/2028 (research/README.md, « Plan
figé »). Après le test d'Aronson (research/biais_fouille.py), changer un réglage reviendrait à refaire de la fouille de données :
l'avance de la tendance survit à la correction, pas les réglages fins. Décidé le 14/12/2026 (François : « Faire pertinent »).

Ce test échoue si l'un des réglages figés change dans le code. Seules exceptions : corriger une erreur de code ou de données,
remplacer une source en panne, suivre une contrainte légale (éligibilité au PEA). Chacune est ajoutée à EXCEPTIONS ci-dessous
(date, motif, fichier, ancienne ligne, nouvelle ligne) et datée dans la section « Plan figé » du README.

Amendements : changements du plan lui-même décidés par François avant tout résultat, ajoutés à AMENDEMENTS ci-dessous (même
forme, motif avec sa décision) et datés dans le README. 18/12/2026 : le bilan du 31/12/2028 compare la méthode à la seule société
moyenne (research/biais_methode.py) ; après le bilan, les règles en place sont jugées à la même barre que les nouvelles idées
(README, « Plan figé »).

  python tools/test_gel.py
"""
import datetime as dt
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
FIN = dt.date(2028, 12, 31)
FIGE = [  # (fichier, ligne exacte, réglage figé)
    ("euro_signal/core.js", "var o = Object.assign({ n: 3, momMin: 60, momMax: 200, liqMin: 3e6, volMin: 1.5, perSec: 2 }, opt || {});",
     "🎯 : hausse sur 12 mois de +60 à +200 %, 3 M€ échangés par jour, volumes, 2 sociétés par secteur"),
    ("euro_signal/core.js", "var nb = o.bond != null ? o.bond : Math.floor(o.n / 5);", "📣 : une place sur 5"),
    ("euro_signal/core.js", "if (r.acc === 'good' && r.sc === 'strong' && m >= o.momMin && l >= o.liqMin) return 0;",
     "🎯 : premier palier"),
    ("euro_signal/core.js",
     "if (r.acc === 'good' && (r.sc === 'strong' || r.sc === 'mid') && m >= 30 && l >= o.liqMin) return 1;",
     "🎯 : deuxième palier (+30 %)"),
    ("euro_signal/core.js", "if (r.acc !== 'bad' && (r.sc === 'strong' || r.sc === 'mid') && m >= 30 && l >= 1e6) return 2;",
     "🎯 : troisième palier"),
    ("euro_signal/core.js", "return slope >= 1", "pente forte : +100 % par an"),
    ("euro_signal/core.js", ": slope >= 0.3", "pente moyenne : +30 % par an"),
    ("euro_signal/core.js", "ES.MOM_CRASH_M52 = -20;", "alerte krach : −20 % sur un an"),
    ("euro_signal/core.js", "ES.VOL_WILD = 0.8;", "⚡ écarté au-delà de 80 % de volatilité"),
    ("euro_signal/core.js", "var o = Object.assign({ n: 10, perSec: 2, fMin: 7, liqMin: 1e6, momMin: -40 }, opt || {});",
     "💎 : réglages"),
    ("euro_signal/config.json", '"selMin": 70', "note minimale des 5 choix"),
    ("euro_signal/config.json", '"selSize": 5', "5 choix par semaine"),
    ("euro_signal/positions.py", "HOLD_DAYS = 182", "sortie à 26 semaines"),
    ("euro_signal/positions.py", "STOP_DEFAULT = 30", "protection à −30 %"),
    ("euro_signal/config.json", '"frozenUntil": "2028-12-31"', "ancien barème des dirigeants : pas d'ajustement automatique"),
    # bilan fixé d'avance (écrit le 14/12/2026, avant tout résultat) : mesure et décision figées comme les règles
    ("tools/bilan_registre.py", "HOLD, STOP, COST = 26, -0.30, 0.003", "bilan : 26 semaines, protection −30 %, 0,3 % par sens"),
    ("tools/bilan_registre.py", 'DEBUT, FIN = "2026-12-14", "2028-12-31"', "bilan : choix du 14/12/2026 au 31/12/2028"),
    ("tools/bilan_registre.py", "    if m > max(bs):", "bilan : devant les deux, on continue"),
    ("tools/bilan_registre.py", "    if m < min(bs):", "bilan : derrière les deux, retour au cœur publié ou au fonds"),
    ("tools/registre.py", "HOLD = 26  # semaines suivies après l'entrée (durée de la méthode)", "registre : 26 semaines notées"),
    ("tools/registre.py", "    return min(1.5, max(-0.6, r))", "registre : rendements bornés à −60 / +150 % (comme la page)"),
    ("tools/registre.py",
     'liq = [x["w"] for x in items.values() if (x.get("turnoverEur") or 0) >= 1e6 and x.get("pea") is not False]',
     "société moyenne : sociétés du PEA à 1 M€ par jour ou plus"),
]
EXCEPTIONS = [  # (date, motif, fichier, ancienne ligne, nouvelle ligne) : erreur, source en panne ou contrainte légale seulement
    ("2026-12-29",
     "erreur de données (audit du 29/12/2026) : thermomètre de panique et alerte krach calculés sur la semaine en cours quand elle "
     "n'est connue que pour quelques titres (lundi soir, calcul de secours sur les 5 ans du catalogue : 139 sociétés au lieu "
     "d'environ 3 000, 27 % « au plus bas », fausse panique générale) ; semaine écartée, seuils inchangés",
     "euro_signal/core.js", "var m52 = nD > 52 ? +((idx[nD - 1] / idx[nD - 53] - 1) * 100).toFixed(1) : null;",
     "var m52 = tN > 51 ? +((idx[tN] / idx[tN - 52] - 1) * 100).toFixed(1) : null;"),
    ("2026-12-29",
     "erreur de saisie (audit du 29/12/2026, PR #337) : prix d'achat plus de 3 fois loin de la clôture du jour de l'achat (euros "
     "saisis pour une action cotée en couronnes) remplacé par cette clôture ; sans cela la protection à −30 % ne partait plus ; "
     "règle inchangée",
     "euro_signal/positions.py", "(aucune : contrôle ajouté)",
     "        if at_buy and at_buy[0] > 0 and buy > 0 and not (1 / 3 <= buy / at_buy[0] <= 3):"),
    ("2026-12-29",
     "contrainte légale (audit du 29/12/2026) : Autoliv, Inc. (certificats suédois ALIV-SDB.ST) est immatriculée au Delaware, "
     "donc hors PEA ; Yahoo donne le pays des bureaux (Stockholm). Exclusion ciblée, règle inchangée",
     "scrapers/sectors.py", "(aucune : contrôle ajouté)",
     '        if sym in NONPEA_SYMBOLS:  # siège statutaire hors UE / EEE : pas de PEA (contrainte légale)'),
]
AMENDEMENTS = [  # (date, motif et décision de François, fichier, ancienne ligne, nouvelle ligne), décidés avant tout résultat
    ("2026-12-18",
     "bilan face à la seule société moyenne, le fonds pour information : la règle « entre les deux, on continue » laissait "
     "continuer une sélection tirée au hasard 59 % du temps sur 2008-2026, contre 16 % (research/biais_methode.py) ; "
     "François : « Faire ce qui est pertinent »",
     "tools/bilan_registre.py", "    if m > max(bs):", "    if m > b1:"),
    ("2026-12-18",
     "bilan : derrière la société moyenne, retour au cœur publié ou au fonds, que le fonds soit devant ou derrière (même décision "
     "de François, 18/12/2026)",
     "tools/bilan_registre.py", "    if m < min(bs):",
     '    return "derrière la société moyenne : retour au cœur publié ou au fonds indiciel (choix de François)"'),
]


def check(today=None):
    """Liste des réglages figés absents du code (vide : plan respecté)."""
    today = today or dt.date.today()
    if today > FIN:
        return []
    swap = {(f, old): new for _, _, f, old, new in EXCEPTIONS + AMENDEMENTS}
    bad = []
    for f, line, what in FIGE:
        want = swap.get((f, line), line)
        with open(os.path.join(ROOT, f), encoding="utf-8") as h:
            src = h.read()
        if src.count(want) != 1:
            bad.append(f"{what} ({f}) : ligne figée introuvable ou en double : {want}")
    return bad


if __name__ == "__main__":
    results = []
    bad = check()
    results.append(("OK  " if not bad else "ÉCHEC",
                    f"{len(FIGE)} réglages figés jusqu'au {FIN:%d/%m/%Y}" + ("" if not bad else " : " + " | ".join(bad))))
    readme = open(os.path.join(ROOT, "research", "README.md"), encoding="utf-8").read()
    results.append(("OK  " if "**Plan figé (14/12/2026" in readme and "31/12/2028" in readme else "ÉCHEC",
                    "section « Plan figé » présente dans research/README.md"))
    results.append(("OK  " if check(FIN + dt.timedelta(days=1)) == [] else "ÉCHEC", "plan terminé après le 31/12/2028"))
    results.append(("OK  " if all(len(e) == 5 and e[1] for e in EXCEPTIONS) else "ÉCHEC", "chaque exception est datée et motivée"))
    results.append(("OK  " if all(len(e) == 5 and "François" in e[1] and dt.date.fromisoformat(e[0]) <= FIN for e in AMENDEMENTS)
                    else "ÉCHEC", "chaque amendement est daté, motivé et décidé par François"))
    results.append(("OK  " if all(dt.date.fromisoformat(e[0]).strftime("%d/%m/%Y") in readme for e in AMENDEMENTS) else "ÉCHEC",
                    "chaque amendement est daté dans research/README.md"))
    for status, name in results:
        print(status, name)
    if bad:
        print("\nRègles figées jusqu'au 31/12/2028 (research/README.md, « Plan figé ») : changement refusé, sauf exception datée "
              "(erreur de code ou de données, source en panne, contrainte légale) ajoutée à EXCEPTIONS dans tools/test_gel.py.")
    fails = sum(1 for s, _ in results if s != "OK  ")
    print(f"{len(results) - fails} réussis, {fails} échoués")
    sys.exit(1 if fails else 0)
