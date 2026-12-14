"""
Tests hors ligne du registre daté des sélections (tools/registre.py, 13/12/2026) : ajout une seule fois par semaine et par liste,
lignes jamais modifiées ensuite, journaux abîmés ignorés, registre au format inattendu laissé intact.

  python tools/test_registre.py
"""
import csv
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import registre as RG  # noqa: E402

results = []


def check(cond, name):
    results.append(("OK  " if cond else "ÉCHEC", name))


def rows(folder):
    with open(os.path.join(folder, "selections.csv"), encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f, delimiter=";"))


def state(weeks):
    sel = {w: {"date": d, "b0": 600, "items": [
        {"key": "FR0000120321", "name": "L'Oréal; S.A.", "note": 80, "p0": 350.5, "d0": d},
        {"key": "FRO.OL", "name": "Frontline plc", "note": 91, "p0": 489.1, "d0": None, "bd": 1},
    ]} for w, d in weeks}
    return {
        "rankSelections": sel,
        "pickLog": {w: {"date": d, "items": [{"key": "SE0000114837", "name": "Trelleborg", "p0": True},
                                             {"name": "sans clé"}, "pas un objet"]} for w, d in weeks},
        "valueLog": {"2026-W49": "abîmé"},
        "alerts": {"x": {"email": "ne doit jamais sortir"}},
    }


with tempfile.TemporaryDirectory() as tmp:
    st, reg = os.path.join(tmp, "etat.json"), os.path.join(tmp, "registre")
    json.dump(state([("2026-W49", "2026-12-01"), ("2026-W50", "2026-12-08")]), open(st, "w", encoding="utf-8"))
    n, k = RG.update(st, reg, today="2026-12-13")
    R = rows(reg)
    check((n, k) == (6, 4), f"premier passage : 6 lignes, 4 listes (obtenu {n}, {k})")
    check(list(R[0]) == RG.COLS, "colonnes du registre dans l'ordre prévu")
    check(os.path.exists(os.path.join(reg, "LISEZMOI.md")), "LISEZMOI.md créé avec le registre")
    loreal = [r for r in R if r["cle"] == "FR0000120321"]
    check(loreal and loreal[0]["nom"] == "L'Oréal, S.A." and loreal[0]["cours"] == "350.5",
          "point-virgule du nom remplacé, cours de référence gardé")
    check([r["bond"] for r in R if r["cle"] == "FRO.OL"] == ["1", "1"], "place 📣 marquée (bond = 1)")
    check(all(r["cours"] == "" for r in R if r["liste"] == "suivi"), "cours non numérique (vrai/faux) laissé vide")
    check([r["rang"] for r in R if r["liste"] == "suivi"] == ["1", "1"], "lignes sans clé ou abîmées ignorées, rang sans trou")
    txt = open(os.path.join(reg, "selections.csv"), encoding="utf-8").read()
    check("ne doit jamais sortir" not in txt and "@" not in txt, "rien d'autre que les sélections (ni alertes ni adresse)")

    n2, _ = RG.update(st, reg, today="2026-12-14")
    check(n2 == 0 and txt == open(os.path.join(reg, "selections.csv"), encoding="utf-8").read(),
          "deuxième passage le lendemain : rien d'ajouté, fichier identique")

    S = state([("2026-W49", "2026-12-01"), ("2026-W50", "2026-12-08"), ("2026-W51", "2026-12-15")])
    S["rankSelections"]["2026-W49"]["items"][0]["key"] = "OR.PA"  # le calcul du soir change sa copie d'une semaine passée
    json.dump(S, open(st, "w", encoding="utf-8"))
    n3, k3 = RG.update(st, reg, today="2026-12-15")
    R3 = rows(reg)
    check((n3, k3) == (3, 2), f"semaine nouvelle seule ajoutée (obtenu {n3} lignes, {k3} listes)")
    check(R3[:len(R)] == R, "lignes déjà écrites jamais modifiées (ni réordonnées)")
    check(not any(r["cle"] == "OR.PA" for r in R3), "copie modifiée d'une semaine passée sans effet sur le registre")
    check(all(r["enregistre_le"] == "2026-12-15" for r in R3[len(R):]), "date d'ajout des nouvelles lignes")

    bad = os.path.join(tmp, "mauvais")
    os.makedirs(bad)
    open(os.path.join(bad, "selections.csv"), "w", encoding="utf-8").write("autre;format\n1;2\n")
    try:
        RG.update(st, bad, today="2026-12-15")
        check(False, "registre au format inattendu : arrêt")
    except ValueError:
        check(open(os.path.join(bad, "selections.csv"), encoding="utf-8").read() == "autre;format\n1;2\n",
              "registre au format inattendu : arrêt sans rien écrire")
    open(st, "w", encoding="utf-8").write("[1, 2]")
    try:
        RG.update(st, reg, today="2026-12-16")
        check(False, "journal illisible : arrêt")
    except ValueError:
        check(len(rows(reg)) == len(R3), "journal illisible : arrêt sans rien écrire")

# rendements notés au moment même (14/12/2026) : société moyenne et 5 choix, à partir du catalogue publié
with tempfile.TemporaryDirectory() as tmp:
    import datetime as dt
    data, reg = os.path.join(tmp, "data"), os.path.join(tmp, "registre")
    os.makedirs(os.path.join(data, "societes"))
    fr = [(dt.date(2026, 11, 6) + dt.timedelta(days=7 * k)).isoformat() for k in range(40)]  # vendredis
    W = fr[:12] + ["2027-01-27"]  # dernière semaine en cours (mercredi) : jamais notée
    items = {f"S{i}.PA": {"w": [100.0 * (1.01 ** k) for k in range(len(W))], "pea": True, "turnoverEur": 2e6,
                          "isin": f"FR{i:010d}"} for i in range(35)}
    items["PETIT.PA"] = {"w": [10.0] * len(W), "pea": True, "turnoverEur": 5e5}  # moins de 1 M€ : hors moyenne
    items["UK.L"] = {"w": [10.0] * len(W), "pea": False, "turnoverEur": 9e6}  # hors PEA : hors moyenne
    items["MAL.PA"] = {"w": [1.0] * len(W)}  # longueur fausse plus bas
    items["MAL.PA"]["w"] = [1.0] * 3
    json.dump({"wDates": W, "items": items}, open(os.path.join(data, "societes", "a.json"), "w"))
    json.dump({"wDates": W[:-1], "items": {"AUTRE.PA": {"w": [1.0] * (len(W) - 1)}}},
              open(os.path.join(data, "societes", "b.json"), "w"))  # tranche d'un autre soir : ignorée
    json.dump({"rank": {"rows": [{"key": "FR0000000001", "sym": "S1.PA"}]}}, open(os.path.join(data, "euro-signal.json"), "w"))
    st = {"rankSelections": {
        "2026-W46": {"date": "2026-11-10", "items": [{"key": "FR0000000001", "name": "Un", "p0": 1.0},
                                                     {"key": "S2.PA", "name": "Deux", "p0": 1.0},
                                                     {"key": "DISPARUE.PA", "name": "Rachetée", "p0": 1.0}]},
        "2026-W49": {"date": "2026-12-04", "items": [{"key": "FR0000000003", "name": "Trois", "p0": 1.0}]}}}
    stp = os.path.join(data, "euro-signal-state.json")
    json.dump(st, open(stp, "w"))
    RG.update(stp, reg, today="2026-12-14")
    nm, nl = RG.returns_update(reg, data, "2026-12-14")
    M = list(csv.DictReader(open(os.path.join(reg, "moyenne.csv"), encoding="utf-8"), delimiter=";"))
    L = list(csv.DictReader(open(os.path.join(reg, "lignes.csv"), encoding="utf-8"), delimiter=";"))
    check(M[0]["semaine"] == "2026-11-20" and M[-1]["semaine"] == fr[11],
          f"moyenne notée de la semaine suivant la première entrée (vendredi 13/11) à la dernière semaine complète ({M[0]['semaine']} → {M[-1]['semaine']})")
    check(all(r["societes"] == "35" and abs(float(r["rendement"]) - 0.01) < 1e-9 for r in M),
          "moyenne : sociétés du PEA à 1 M€ ou plus seulement, à parts égales")
    w46 = [r for r in L if r["semaine_choix"] == "2026-W46"]
    check({r["cle"] for r in w46} == {"FR0000000001", "S2.PA"} and {r["symbole"] for r in w46} == {"S1.PA", "S2.PA"},
          "lignes : clé de l'outil reliée au symbole (classement puis catalogue) ; société absente sans ligne inventée")
    check(min(r["semaine"] for r in w46) == "2026-11-20", "entrée à la clôture du vendredi suivant le choix (13/11), première semaine notée le 20/11")
    w49 = [r for r in L if r["semaine_choix"] == "2026-W49"]
    check(w49 and min(r["semaine"] for r in w49) == "2026-12-11" and all(r["symbole"] == "S3.PA" for r in w49),
          "choix un vendredi : entrée ce vendredi-là, ISIN relié par le catalogue")
    check("2027-01-27" not in {r["semaine"] for r in M + L}, "semaine en cours jamais notée")
    before = open(os.path.join(reg, "lignes.csv"), encoding="utf-8").read() + open(os.path.join(reg, "moyenne.csv"), encoding="utf-8").read()
    n2 = RG.returns_update(reg, data, "2026-12-15")
    after = open(os.path.join(reg, "lignes.csv"), encoding="utf-8").read() + open(os.path.join(reg, "moyenne.csv"), encoding="utf-8").read()
    check(n2 == (0, 0) and before == after, "deuxième passage : rien d'ajouté, fichiers identiques")
    items["S1.PA"]["w"] = [5.0] * len(W)  # le catalogue change après coup : les semaines notées ne bougent pas
    json.dump({"wDates": W, "items": items}, open(os.path.join(data, "societes", "a.json"), "w"))
    RG.returns_update(reg, data, "2026-12-16")
    check(before == open(os.path.join(reg, "lignes.csv"), encoding="utf-8").read() + open(os.path.join(reg, "moyenne.csv"), encoding="utf-8").read(),
          "rendements déjà notés jamais recalculés")
    lz = open(os.path.join(reg, "LISEZMOI.md"), encoding="utf-8").read()
    check("moyenne.csv" in lz and "lignes.csv" in lz, "LISEZMOI décrit les fichiers de rendements")
    import shutil
    shutil.rmtree(os.path.join(data, "societes"))
    try:
        RG.returns_update(reg, data, "2026-12-17")
        check(False, "catalogue illisible : erreur signalée")
    except ValueError:
        check(before == open(os.path.join(reg, "lignes.csv"), encoding="utf-8").read() + open(os.path.join(reg, "moyenne.csv"), encoding="utf-8").read(),
              "catalogue illisible : erreur signalée, rien d'écrit")

wf = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".github", "workflows", "registre.yml"),
          encoding="utf-8").read()
check(" -f " not in wf and "--force" not in wf, "workflow du registre : jamais de push forcé")
check("persist-credentials: false" in wf, "workflow du registre : jeton GitHub non laissé sur le disque")
check("update-data" not in wf.split("concurrency:")[0], "workflow du registre : séparé du calcul du soir")

for status, name in results:
    print(status, name)
fails = sum(1 for s, _ in results if s != "OK  ")
print(f"{len(results) - fails} réussis, {fails} échoués")
sys.exit(1 if fails else 0)
