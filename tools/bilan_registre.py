"""
Bilan fixé d'avance du plan figé : écrit le 14/12/2026, avant tout résultat (research/README.md, « Plan figé »).

Les 5 choix du registre daté dont la date est comprise entre le 14/12/2026 et le 31/12/2028 :
- chaque semaine, une tranche de 1/26 du capital, à parts égales entre les choix de la semaine ;
- entrée à la première clôture du vendredi à la date du choix ou après, puis 26 semaines ;
- une ligne est vendue plus tôt si elle perd 30 % depuis l'entrée ; 0,3 % de frais par sens (comme sim30, research/proba.py) ;
- rendements de chaque semaine notés au moment même dans le registre (lignes.csv) ; une semaine sans rendement noté (société
  rachetée ou retirée de la cote) compte zéro : sortie au dernier cours noté.
Même découpage en tranches, sans frais ni protection, pour la société moyenne (moyenne.csv, notée chaque semaine) et pour
l'iShares STOXX Europe 600 (EXSA, dividendes réinvestis, cours Yahoo lus au moment du bilan).

Décision fixée d'avance, au 31/12/2028 : devant la société moyenne, on continue ; derrière, retour au cœur publié (les 5 plus
fortes hausses sur 12 mois, gardées 26 semaines) ou au fonds indiciel, au choix de François. Le fonds est affiché pour
information. Avant cette date, rien à décider, sauf si l'email de revue part et que le contrôle suivant le confirme.

Amendement du 18/12/2026, décidé par François avant tout résultat (« Faire ce qui est pertinent ») : la règle du 14/12/2026
(devant les deux, on continue ; derrière les deux, retour ; entre les deux, on continue) laissait continuer une sélection tirée
au hasard dans 59 % des fenêtres de 2 ans de 2008-2026, contre 16 % face à la seule société moyenne (research/biais_methode.py ;
la méthode telle que simulée continue 71 % et 59 % du temps). La société moyenne bat le fonds dans 65 % de ces fenêtres : « entre
les deux » voulait le plus souvent dire « derrière la société moyenne à cause des frais, devant le fonds ».

  python tools/bilan_registre.py DOSSIER [--sans-exsa]   (DOSSIER : copie de la branche registre, ou son adresse raw.githubusercontent)
"""
import csv
import datetime as dt
import io
import os
import sys
import urllib.request

HOLD, STOP, COST = 26, -0.30, 0.003
DEBUT, FIN = "2026-12-14", "2028-12-31"
FILES = ("selections.csv", "lignes.csv", "moyenne.csv")


def read(src, name):
    """Lignes d'un fichier du registre (dossier local ou adresse web de la branche) ; [] s'il manque."""
    if src.startswith("http"):
        try:
            with urllib.request.urlopen(src.rstrip("/") + "/" + name, timeout=30) as r:
                txt = r.read().decode("utf-8")
        except Exception:
            return []
    else:
        path = os.path.join(src, name)
        if not os.path.exists(path):
            return []
        with open(path, encoding="utf-8") as f:
            txt = f.read()
    return list(csv.DictReader(io.StringIO(txt), delimiter=";"))


def friday(d):
    """Premier vendredi à la date d ou après (clôtures hebdomadaires étiquetées au vendredi)."""
    x = dt.date.fromisoformat(d)
    return x + dt.timedelta(days=(4 - x.weekday()) % 7)


def week_end(s):
    """Vendredi de la semaine d'une étiquette du catalogue (toujours un vendredi jusqu'ici ; en secours, jour du dernier calcul)."""
    x = dt.date.fromisoformat(s)
    return x + dt.timedelta(days=4 - x.weekday())


def simulate(tranches, ret, last, hold=HOLD, stop=STOP, cost=COST):
    """Rendements hebdomadaires du portefeuille, {vendredi: rendement}, comme sim30 : tranches de 1/hold du capital.
    tranches : [(vendredi d'entrée, [identifiants])] ; ret(identifiant, vendredi) → rendement de la semaine ou None (compte 0)."""
    acc = {}

    def add(d, v):
        acc[d] = acc.get(d, 0.0) + v

    for e, ids in tranches:
        if not ids:
            continue
        k = len(ids)
        px, alive = [1.0] * k, [True] * k
        first = e + dt.timedelta(days=7)
        if first > last:
            continue
        add(first, -cost)
        for h in range(1, hold + 1):
            d = e + dt.timedelta(days=7 * h)
            if d > last:
                break
            for i in range(k):
                if not alive[i]:
                    continue
                r = ret(ids[i], d)
                new = px[i] * (1 + (r if r is not None else 0.0))
                add(d, (new - px[i]) / k)
                px[i] = new
                if stop is not None and new <= 1 + stop:
                    add(d, -new / k * cost)
                    alive[i] = False
            if h == hold:
                add(d, -sum(px[i] / k for i in range(k) if alive[i]) * cost)
    return {d: v / hold for d, v in acc.items()}


def growth(R, start, last):
    """Valeur finale de 1 € et rendement annualisé, toutes les semaines de start à last comptées (0 si rien)."""
    g, n, d = 1.0, 0, start
    while d <= last:
        g *= 1 + R.get(d, 0.0)
        n += 1
        d += dt.timedelta(days=7)
    return g, (g ** (52 / n) - 1 if n else 0.0), n


def decide(m, b1, b2, today, fin=FIN):
    """Décision fixée d'avance : m méthode, b1 société moyenne ; b2 fonds, affiché pour information, hors décision (amendement
    du 18/12/2026)."""
    if today < dt.date.fromisoformat(fin):
        return "bilan en cours : rien à décider avant le " + dt.date.fromisoformat(fin).strftime("%d/%m/%Y")
    if m > b1:
        return "devant la société moyenne : on continue"
    return "derrière la société moyenne : retour au cœur publié ou au fonds indiciel (choix de François)"


def exsa_returns(start, last):
    """Rendements hebdomadaires de l'iShares STOXX Europe 600 (EXSA.DE, dividendes réinvestis), au vendredi ; {} si indisponible."""
    try:
        import yfinance as yf
        df = yf.download("EXSA.DE", start=(start - dt.timedelta(days=21)).isoformat(), interval="1d", auto_adjust=True,
                         progress=False)
        c = df["Close"]
        c = c.iloc[:, 0] if hasattr(c, "columns") else c
        w = c.resample("W-FRI").last().pct_change()
        return {d.date(): float(v) for d, v in w.items() if v == v}
    except Exception:
        return {}


def bilan(src, today=None, exsa=None, debut=DEBUT, fin=FIN):
    """Bilan du registre src ; exsa : {vendredi: rendement} ou None (non lu). → dict des résultats."""
    today = today or dt.date.today()
    sel = [r for r in read(src, "selections.csv") if r.get("liste") == "choix" and debut <= (r.get("date") or "") <= fin]
    lig = {(r["semaine_choix"], r["cle"], week_end(r["semaine"])): float(r["rendement"]) for r in read(src, "lignes.csv")}
    moy = {week_end(r["semaine"]): float(r["rendement"]) for r in read(src, "moyenne.csv")}
    weeks = sorted(set(moy) | {k[2] for k in lig})
    if not sel or not weeks:
        return {"semaines": 0, "choix": len(sel), "decision": "pas encore de semaine notée après le " + debut}
    last = min(max(weeks), dt.date.fromisoformat(fin))  # bilan au 31/12/2028 : semaines notées jusque-là
    by = {}
    for r in sel:
        by.setdefault((r["semaine"], friday(r["date"])), []).append(r["cle"])
    tr = [(e, [(s, c) for c in cles]) for (s, e), cles in sorted(by.items(), key=lambda x: x[0][1])]
    start = min(e for e, _ in tr) + dt.timedelta(days=7)
    if start > last:
        return {"semaines": 0, "choix": len(sel), "decision": "pas encore de semaine notée après le " + debut}
    R = simulate(tr, lambda i, d: lig.get((i[0], i[1], d)), last)
    one = [(e, ["moyenne"]) for e, _ in tr]
    Rm = simulate(one, lambda i, d: moy.get(d), last, stop=None, cost=0.0)
    gm, am, n = growth(R, start, last)
    gb, ab, _ = growth(Rm, start, last)
    res = {"semaines": n, "choix": len(sel), "tranches": len(tr), "debut": start.isoformat(), "fin": last.isoformat(),
           "methode": am, "moyenne": ab, "methode_cumul": gm - 1, "moyenne_cumul": gb - 1, "fonds": None}
    if exsa:
        Rx = simulate(one, lambda i, d: exsa.get(d), last, stop=None, cost=0.0)
        gx, ax, _ = growth(Rx, start, last)
        res.update(fonds=ax, fonds_cumul=gx - 1)
    res["decision"] = decide(am, ab, res["fonds"], today, fin)
    # à vérifier avant de conclure : variations aux bornes de la notation (erreur de données possible) et choix sans cours noté
    mine = {(s, c) for _, ids in tr for s, c in ids}
    res["bornes"] = sorted((k[0], k[1], k[2].isoformat(), v) for k, v in lig.items()
                           if (k[0], k[1]) in mine and start <= k[2] <= last and (v <= -0.6 + 1e-9 or v >= 1.5 - 1e-9))
    seen = {(k[0], k[1]) for k in lig}
    res["sans_cours"] = sorted((s, c) for e, ids in tr for s, c in ids
                               if e + dt.timedelta(days=7) <= last and (s, c) not in seen)
    return res


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    src = sys.argv[1]
    sel = [r for r in read(src, "selections.csv") if r.get("liste") == "choix"]
    ex = None
    if "--sans-exsa" not in sys.argv and sel:
        ex = exsa_returns(dt.date.fromisoformat(DEBUT), dt.date.today()) or None
    b = bilan(src, exsa=ex)
    if not b.get("semaines"):
        print(f"Bilan du registre : {b['decision']} ({b['choix']} choix notés depuis le {DEBUT})")
        sys.exit(0)
    f = (f", fonds (EXSA, pour information) {b['fonds'] * 100:+.1f} % par an ({b['fonds_cumul'] * 100:+.1f} % en tout)"
         if b["fonds"] is not None else ", fonds (EXSA, pour information) non lu")
    print(f"Bilan du registre, {b['debut']} → {b['fin']} ({b['semaines']} semaines, {b['tranches']} tranches, {b['choix']} choix) : "
          f"méthode {b['methode'] * 100:+.1f} % par an ({b['methode_cumul'] * 100:+.1f} % en tout), société moyenne "
          f"{b['moyenne'] * 100:+.1f} % par an ({b['moyenne_cumul'] * 100:+.1f} % en tout){f}.")
    print("Décision fixée d'avance : " + b["decision"])
    for s_, c, d, v in b["bornes"]:
        print(f"À vérifier : {c} ({s_}), semaine du {d} notée {v * 100:+.0f} %, à la borne : erreur de données possible")
    for s_, c in b["sans_cours"]:
        print(f"À vérifier : {c} ({s_}), aucun cours noté depuis l'entrée (comptée sortie à son cours d'entrée)")
