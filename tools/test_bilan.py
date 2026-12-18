"""
Tests hors ligne du bilan fixé d'avance (tools/bilan_registre.py, plan figé du 14/12/2026) : tranches comme sim30, protection,
semaines manquantes, bornes du plan, décision.

  python tools/test_bilan.py
"""
import csv
import datetime as dt
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bilan_registre as BR  # noqa: E402

results = []


def check(cond, name):
    results.append(("OK  " if cond else "ÉCHEC", name))


F0 = dt.date(2027, 1, 1)  # vendredi
D = [F0 + dt.timedelta(days=7 * k) for k in range(80)]

# 1. une tranche, rendements nuls : seulement les frais d'entrée et de sortie, divisés par 26 (part de la tranche)
R = BR.simulate([(D[0], ["a"])], lambda i, d: 0.0, D[40])
g, _, _ = BR.growth(R, D[1], D[40])
check(abs(g - (1 - 0.003 / 26) ** 2) < 1e-12, f"rendements nuls : frais d'entrée et de sortie seulement ({(g - 1) * 1e4:.3f} pb)")

# 2. +1 % par semaine pendant 26 semaines, une ligne : gain de la tranche (1,01^26 − 1 − frais) / 26, rien après 26 semaines
R = BR.simulate([(D[0], ["a"])], lambda i, d: 0.01, D[60])
g, _, _ = BR.growth(R, D[1], D[60])
exp = (1.01 ** 26 - 1 - 0.003 - 1.01 ** 26 * 0.003) / 26
check(abs((g - 1) - exp) < 2e-4 and all(d <= D[26] for d in R), "gain d'une tranche sur 26 semaines, rien au-delà")

# 3. protection : −2 % par semaine → vendue quand elle a perdu 30 % (18e semaine), plus rien ensuite
R = BR.simulate([(D[0], ["a"])], lambda i, d: -0.02, D[40])
vendue = max(d for d in R if abs(R[d]) > 1e-12 and d < D[26])
check(vendue == D[18] and abs(R.get(D[19], 0.0)) < 1e-15, f"protection à −30 % : vendue la 18e semaine ({vendue}), plus rien ensuite")

# 4. semaine sans rendement noté (société disparue) : compte zéro, rien n'est inventé
R1 = BR.simulate([(D[0], ["a"])], lambda i, d: 0.01 if d <= D[5] else None, D[40])
R2 = BR.simulate([(D[0], ["a"])], lambda i, d: 0.01 if d <= D[5] else 0.0, D[40])
check(R1 == R2, "semaine manquante : comptée zéro (sortie au dernier cours noté)")

# 5. registre complet : bornes du plan, moyenne, décision avant et après le 31/12/2028
with tempfile.TemporaryDirectory() as reg:
    def write(name, cols, rows):
        with open(os.path.join(reg, name), "w", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, fieldnames=cols, delimiter=";", lineterminator="\n")
            w.writeheader()
            w.writerows(rows)

    sel = [{"semaine": "2026-W50", "liste": "choix", "rang": 1, "date": "2026-12-08", "cle": "AVANT", "nom": "", "cours": 1,
            "jour_du_cours": "", "bond": "", "enregistre_le": "2026-12-13"},  # avant le plan : ignorée
           {"semaine": "2026-W51", "liste": "choix", "rang": 1, "date": "2026-12-14", "cle": "X", "nom": "", "cours": 1,
            "jour_du_cours": "", "bond": "", "enregistre_le": "2026-12-15"},
           {"semaine": "2026-W51", "liste": "suivi", "rang": 1, "date": "2026-12-14", "cle": "Y", "nom": "", "cours": 1,
            "jour_du_cours": "", "bond": "", "enregistre_le": "2026-12-15"}]  # autre liste : ignorée
    write("selections.csv", ["semaine", "liste", "rang", "date", "cle", "nom", "cours", "jour_du_cours", "bond", "enregistre_le"], sel)
    e = BR.friday("2026-12-14")
    wk = [e + dt.timedelta(days=7 * h) for h in range(1, 27)]
    write("lignes.csv", ["semaine_choix", "cle", "symbole", "semaine", "rendement", "enregistre_le"],
          [{"semaine_choix": "2026-W51", "cle": "X", "symbole": "X.PA", "semaine": d.isoformat(), "rendement": 0.01,
            "enregistre_le": d.isoformat()} for d in wk] +
          [{"semaine_choix": "2026-W50", "cle": "AVANT", "symbole": "A.PA", "semaine": d.isoformat(), "rendement": 0.5,
            "enregistre_le": d.isoformat()} for d in wk])
    write("moyenne.csv", ["semaine", "rendement", "societes", "enregistre_le"],
          [{"semaine": d.isoformat(), "rendement": 0.002, "societes": 300, "enregistre_le": d.isoformat()} for d in wk])
    b = BR.bilan(reg, today=dt.date(2027, 7, 1))
    check(b["choix"] == 1 and b["tranches"] == 1, "seuls les 5 choix datés du 14/12/2026 au 31/12/2028 comptent")
    check(b["methode"] > b["moyenne"] > 0 and b["fonds"] is None, "méthode devant la moyenne ; fonds non lu signalé")
    check(b["decision"].startswith("bilan en cours"), "avant le 31/12/2028 : rien à décider")
    fin = dt.date(2029, 1, 2)
    check(BR.decide(0.10, 0.05, 0.06, fin).startswith("devant"), "décision : devant la société moyenne et le fonds → on continue")
    check(BR.decide(0.055, 0.05, 0.06, fin).startswith("devant"),
          "décision : devant la société moyenne, derrière le fonds → on continue (fonds pour information)")
    check(BR.decide(0.045, 0.05, 0.04, fin).startswith("derrière"),
          "décision : derrière la société moyenne, devant le fonds → retour au cœur publié ou au fonds (amendement du 18/12/2026)")
    check(BR.decide(0.02, 0.05, 0.06, fin).startswith("derrière"), "décision : derrière les deux → retour au cœur publié ou au fonds")
    check(BR.decide(0.10, 0.05, None, fin).startswith("devant"), "décision : fonds illisible → décision prise sur la société moyenne")
    check(b["bornes"] == [] and b["sans_cours"] == [], "rien à vérifier quand tout est noté normalement")
    sel.append({"semaine": "2026-W52", "liste": "choix", "rang": 1, "date": "2026-12-21", "cle": "Z", "nom": "", "cours": 1,
                "jour_du_cours": "", "bond": "", "enregistre_le": "2026-12-22"})
    write("selections.csv", ["semaine", "liste", "rang", "date", "cle", "nom", "cours", "jour_du_cours", "bond", "enregistre_le"], sel)
    with open(os.path.join(reg, "lignes.csv"), "a", encoding="utf-8") as f:
        f.write("2026-W51;X;X.PA;2030-01-04;1.5;2030-01-04\n")  # hors du bilan (après le 31/12/2028) : non signalée
    b = BR.bilan(reg, today=dt.date(2027, 7, 1))
    check(b["sans_cours"] == [("2026-W52", "Z")], "choix sans aucun cours noté signalé, compté à son cours d'entrée")
    rows = open(os.path.join(reg, "lignes.csv"), encoding="utf-8").read().replace(
        f"2026-W51;X;X.PA;{wk[3].isoformat()};0.01;", f"2026-W51;X;X.PA;{wk[3].isoformat()};-0.6;")
    open(os.path.join(reg, "lignes.csv"), "w", encoding="utf-8").write(rows)
    b = BR.bilan(reg, today=dt.date(2027, 7, 1))
    check([x[:3] for x in b["bornes"]] == [("2026-W51", "X", wk[3].isoformat())],
          "variation à la borne −60 % signalée (erreur de données possible)")
    ref = b["methode"], b["moyenne"]
    for name in ("lignes.csv", "moyenne.csv"):  # semaine étiquetée un jeudi (calcul de secours, vendredi férié) : même semaine
        txt = open(os.path.join(reg, name), encoding="utf-8").read().replace(wk[5].isoformat(), (wk[5] - dt.timedelta(days=1)).isoformat())
        open(os.path.join(reg, name), "w", encoding="utf-8").write(txt)
    b = BR.bilan(reg, today=dt.date(2027, 7, 1))
    check((b["methode"], b["moyenne"]) == ref, "semaine étiquetée un autre jour que le vendredi : comptée dans sa semaine")
    b0 = BR.bilan(os.path.join(reg, "vide"), today=dt.date(2027, 7, 1))
    check(b0["semaines"] == 0, "registre absent : bilan vide, sans erreur")

for status, name in results:
    print(status, name)
fails = sum(1 for s, _ in results if s != "OK  ")
print(f"{len(results) - fails} réussis, {fails} échoués")
sys.exit(1 if fails else 0)
