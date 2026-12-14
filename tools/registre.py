"""
Registre daté des sélections (13/12/2026). Retour de G. Coqueret (« pourquoi pas de voir votre track-record quelque part — en
supposant que je puisse faire confiance à ce que vous montrez ») ; François : « Faire ce qui est pertinent ».

Le suivi réel vit dans data/euro-signal-state.json, sur la branche « site », remplacée chaque soir sans historique : rien ne
prouve qu'une sélection passée n'a pas été modifiée, et les journaux ne gardent que les dernières semaines (60 au plus). Ce
registre recopie chaque semaine, une seule fois, les 5 choix envoyés (rankSelections), les 10 🎯 du suivi réel (pickLog) et les
💎 (valueLog) dans selections.csv, sur la branche « registre », qui ne fait que s'allonger (jamais réécrite, jamais forcée) : la
date de chaque ajout est celle de GitHub. Une semaine déjà écrite n'est jamais modifiée, même si le calcul du soir change ensuite
sa propre copie (nouveau symbole d'une société, par exemple). Rien d'autre : ni positions, ni adresse, ni alertes.

Plan figé du 14/12/2026 (research/README.md) : le bilan du 31/12/2028 juge les 5 choix face à la société moyenne. D'ici là, une
société rachetée ou retirée de la cote disparaît des cours gratuits, et une moyenne recalculée en 2028 oublierait les disparues.
Le registre note donc aussi, chaque semaine et au moment même, avec les clôtures hebdomadaires du catalogue publié (dividendes
compris, rendements écrêtés à −60 / +150 % comme ES.ewIndex) :
- moyenne.csv : le rendement de la semaine de la société moyenne (moyenne équipondérée des sociétés éligibles au PEA échangeant au
  moins 1 M€ par jour, comme le 📒 de la page), à partir de la première sélection notée ;
- lignes.csv : le rendement de chaque semaine de chacun des 5 choix, pendant les 26 semaines qui suivent l'entrée, entrée à la
  première clôture hebdomadaire (vendredi) à la date du choix ou après : rien de connu avant le choix n'est compté.
Seules les semaines complètes sont notées, une seule fois. Une société absente du catalogue n'a pas de ligne : le bilan la sort
au dernier cours noté (tools/bilan_registre.py). Catalogue illisible : erreur après l'écriture des sélections (le workflow les
enregistre puis échoue, d'où un email de GitHub) ; les semaines manquées sont rattrapées au passage suivant.

  python tools/registre.py ETAT DOSSIER   → ajoute les semaines nouvelles au registre DOSSIER ; données publiées : dossier d'ETAT
"""
import csv
import datetime as dt
import glob
import json
import os
import sys

LISTS = (("choix", "rankSelections"), ("suivi", "pickLog"), ("valeur", "valueLog"))
COLS = ["semaine", "liste", "rang", "date", "cle", "nom", "cours", "jour_du_cours", "bond", "enregistre_le"]
MCOLS = ["semaine", "rendement", "societes", "enregistre_le"]
LCOLS = ["semaine_choix", "cle", "symbole", "semaine", "rendement", "enregistre_le"]
HOLD = 26  # semaines suivies après l'entrée (durée de la méthode)
LISEZMOI = """# Registre daté des sélections d'Euro Signal

Chaque semaine, une seule fois, une copie de ce que l'outil a proposé : jamais modifiée ensuite, branche jamais réécrite. La date
d'ajout de chaque ligne est celle de la version GitHub qui l'a écrite (colonne `enregistre_le` et historique de la branche).

Colonnes de `selections.csv` (séparateur `;`) :
- `semaine` : semaine ISO (2026-W50) ; `date` : jour où l'outil a fixé la liste ;
- `liste` : `choix` (les 5 sociétés envoyées par email : 4 🎯 et 1 📣), `suivi` (les 10 🎯 du suivi réel 📒), `valeur` (les 💎) ;
- `rang` : ordre dans la liste ; `cle` : ISIN ou symbole Yahoo ; `nom` ;
- `cours` : cours de référence au moment du choix, dans la devise de la cotation ; `jour_du_cours` : séance de ce cours ;
- `bond` : 1 pour la place 📣 de la liste des choix ;
- `enregistre_le` : jour de l'ajout au registre. Les semaines antérieures au 13/12/2026 ont été reprises des journaux de l'outil
  ce jour-là : elles ne prouvent rien de plus que ces journaux ; la preuve commence avec les semaines ajoutées ensuite.

Depuis le 14/12/2026, pour le bilan fixé d'avance (31/12/2028, `tools/bilan_registre.py`), deux fichiers notés au moment même :
- `moyenne.csv` : `semaine` (vendredi de clôture), `rendement` de la semaine de la société moyenne (sociétés éligibles au PEA
  échangeant au moins 1 M€ par jour, à parts égales, dividendes compris), `societes` comptées ;
- `lignes.csv` : `semaine_choix`, `cle`, `symbole`, `semaine`, `rendement` de chacun des 5 choix, chaque semaine pendant les
  26 semaines qui suivent l'entrée (première clôture du vendredi à la date du choix ou après).
Rendements de la semaine dividendes compris, bornés à −60 % / +150 % comme sur la page (le bilan signale ceux qui touchent ces
bornes : erreur de données possible). Une société rachetée ou retirée de la cote garde ainsi ses semaines déjà notées, au lieu de
disparaître des données en 2028. Les semaines antérieures au 14/12/2026 ont été notées ce jour-là : le bilan ne les compte pas.

Ce n'est pas un conseil en investissement : l'outil est personnel, publié pour que chacun puisse vérifier.
"""


def rows_of(state, today):
    """Lignes du registre pour toutes les semaines présentes dans les journaux de l'outil."""
    out = []
    for liste, k in LISTS:
        M = state.get(k)
        if not isinstance(M, dict):
            continue
        for w in sorted(M):
            L = M[w]
            if not isinstance(L, dict) or not isinstance(L.get("items"), list):
                continue
            rang = 0
            for x in L["items"]:
                if not isinstance(x, dict) or not isinstance(x.get("key"), str) or not x["key"]:
                    continue
                rang += 1
                p0 = x.get("p0")
                out.append({
                    "semaine": w, "liste": liste, "rang": rang, "date": L.get("date") or "", "cle": x["key"],
                    "nom": str(x.get("name") or "").replace(";", ",").replace("\n", " "),
                    "cours": p0 if isinstance(p0, (int, float)) and not isinstance(p0, bool) else "",
                    "jour_du_cours": x.get("d0") or "", "bond": 1 if x.get("bd") else "", "enregistre_le": today,
                })
    return out


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0


def _clip(r):
    return min(1.5, max(-0.6, r))


def load_catalog(data_dir):
    """Clôtures hebdomadaires du catalogue publié : {dates, items (symbole → société), last (dernière semaine complète)} ou None."""
    W, items = None, {}
    for f in sorted(glob.glob(os.path.join(data_dir, "societes", "*.json"))):
        try:
            with open(f, encoding="utf-8") as h:
                d = json.load(h)
        except (OSError, ValueError):
            continue
        wd = d.get("wDates") if isinstance(d, dict) else None
        if not isinstance(wd, list) or not wd:
            continue
        if W is None:
            W = wd
        if wd != W:
            continue  # tranche d'un autre soir : ignorée plutôt que mélangée
        for sym, x in (d.get("items") or {}).items():
            if isinstance(x, dict) and isinstance(x.get("w"), list) and len(x["w"]) == len(W):
                items[sym] = x
    if W is None:
        return None
    last = len(W) - 1
    try:
        if dt.date.fromisoformat(W[last]).weekday() != 4:
            last -= 1  # semaine en cours, étiquetée au jour du calcul : pas encore complète
    except ValueError:
        return None
    return {"dates": W, "items": items, "last": last}


def symbols(data_dir, cat):
    """Clé de l'outil (ISIN ou symbole) → symbole Yahoo du catalogue."""
    out = {}
    for sym, x in (cat or {}).get("items", {}).items():
        out[sym] = sym
        if isinstance(x.get("isin"), str) and x["isin"]:
            out.setdefault(x["isin"], sym)
    try:
        with open(os.path.join(data_dir, "euro-signal.json"), encoding="utf-8") as h:
            rows = ((json.load(h) or {}).get("rank") or {}).get("rows") or []
        for r in rows:
            if isinstance(r, dict) and r.get("key") and r.get("sym"):
                out[r["key"]] = r["sym"]
    except (OSError, ValueError, AttributeError):
        pass
    return out


def _read(path, cols):
    if not os.path.exists(path):
        return [], False
    with open(path, encoding="utf-8", newline="") as f:
        rd = csv.DictReader(f, delimiter=";")
        if rd.fieldnames != cols:
            raise ValueError(f"{os.path.basename(path)} au format inattendu : rien n'est ajouté")
        return list(rd), True


def _append(path, cols, rows, exists):
    if rows:
        with open(path, "a", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, fieldnames=cols, delimiter=";", lineterminator="\n")
            if not exists:
                w.writeheader()
            w.writerows(rows)


def _entry(W, last, d0):
    """Première semaine complète dont la clôture (vendredi) tombe à la date du choix ou après ; None si pas encore."""
    for k in range(0, last + 1):
        if W[k] >= d0:
            return k
    return None


def returns_update(folder, data_dir, today):
    """Ajoute les rendements hebdomadaires de la société moyenne et des 5 choix ; → (semaines de moyenne, lignes)."""
    cat = load_catalog(data_dir)
    if not cat:
        raise ValueError("catalogue des cours illisible : rendements non notés (rattrapés au prochain passage)")
    W, items, last = cat["dates"], cat["items"], cat["last"]
    sel, _ = _read(os.path.join(folder, "selections.csv"), COLS)
    choix = [r for r in sel if r["liste"] == "choix" and r["date"] and r["cle"]]
    if not choix:
        return 0, 0
    mpath, lpath = os.path.join(folder, "moyenne.csv"), os.path.join(folder, "lignes.csv")
    mrows, mex = _read(mpath, MCOLS)
    lrows, lex = _read(lpath, LCOLS)
    mhave = {r["semaine"] for r in mrows}
    lhave = {(r["semaine_choix"], r["cle"], r["semaine"]) for r in lrows}
    k_first = min((k for k in (_entry(W, last, r["date"]) for r in choix) if k is not None), default=None)
    newm = []
    if k_first is not None:
        liq = [x["w"] for x in items.values() if (x.get("turnoverEur") or 0) >= 1e6 and x.get("pea") is not False]
        for k in range(k_first + 1, last + 1):
            if W[k] in mhave:
                continue
            rs = [_clip(s[k] / s[k - 1] - 1) for s in liq if _num(s[k - 1]) and _num(s[k])]
            if len(rs) >= 30:
                newm.append({"semaine": W[k], "rendement": round(sum(rs) / len(rs), 6), "societes": len(rs),
                             "enregistre_le": today})
    symof = symbols(data_dir, cat)
    newl = []
    for r in choix:
        k1 = _entry(W, last, r["date"])
        sym = symof.get(r["cle"])
        x = items.get(sym) if sym else None
        if k1 is None or x is None:
            continue  # pas encore entrée, ou absente du catalogue : rien d'inventé
        for k in range(k1 + 1, min(k1 + HOLD, last) + 1):
            if (r["semaine"], r["cle"], W[k]) in lhave or not (_num(x["w"][k - 1]) and _num(x["w"][k])):
                continue
            newl.append({"semaine_choix": r["semaine"], "cle": r["cle"], "symbole": sym, "semaine": W[k],
                         "rendement": round(_clip(x["w"][k] / x["w"][k - 1] - 1), 6), "enregistre_le": today})
            lhave.add((r["semaine"], r["cle"], W[k]))
    _append(mpath, MCOLS, newm, mex)
    _append(lpath, LCOLS, newl, lex)
    return len(newm), len(newl)


def update(state_path, folder, today=None):
    """Ajoute les (semaine, liste) absentes du registre ; → (lignes ajoutées, listes ajoutées)."""
    today = today or dt.date.today().isoformat()
    with open(state_path, encoding="utf-8") as f:
        state = json.load(f)
    if not isinstance(state, dict):
        raise ValueError("journal de l'outil illisible")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, "selections.csv")
    have, exists = set(), os.path.exists(path)
    if exists:
        with open(path, encoding="utf-8", newline="") as f:
            rd = csv.DictReader(f, delimiter=";")
            if rd.fieldnames != COLS:
                raise ValueError("registre au format inattendu : rien n'est ajouté")
            have = {(r["semaine"], r["liste"]) for r in rd}
    new = [r for r in rows_of(state, today) if (r["semaine"], r["liste"]) not in have]
    if new:
        with open(path, "a", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, fieldnames=COLS, delimiter=";", lineterminator="\n")
            if not exists:
                w.writeheader()
            w.writerows(new)
    lz = os.path.join(folder, "LISEZMOI.md")
    if not os.path.exists(lz) or open(lz, encoding="utf-8").read() != LISEZMOI:
        with open(lz, "w", encoding="utf-8") as f:
            f.write(LISEZMOI)
    return len(new), len({(r["semaine"], r["liste"]) for r in new})


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    n, k = update(sys.argv[1], sys.argv[2])
    print(f"Registre : {n} lignes ajoutées ({k} listes de la semaine)" if n else "Registre : rien de nouveau")
    # sélections déjà écrites : le workflow les enregistre même si les rendements échouent, puis signale l'échec
    nm, nl = returns_update(sys.argv[2], os.path.dirname(os.path.abspath(sys.argv[1])), dt.date.today().isoformat())
    print(f"Rendements notés : {nm} semaines de la société moyenne, {nl} semaines de lignes")
