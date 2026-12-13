"""
Registre daté des sélections (13/12/2026). Retour de G. Coqueret (« pourquoi pas de voir votre track-record quelque part — en
supposant que je puisse faire confiance à ce que vous montrez ») ; François : « Faire ce qui est pertinent ».

Le suivi réel vit dans data/euro-signal-state.json, sur la branche « site », remplacée chaque soir sans historique : rien ne
prouve qu'une sélection passée n'a pas été modifiée, et les journaux ne gardent que les dernières semaines (60 au plus). Ce
registre recopie chaque semaine, une seule fois, les 5 choix envoyés (rankSelections), les 10 🎯 du suivi réel (pickLog) et les
💎 (valueLog) dans selections.csv, sur la branche « registre », qui ne fait que s'allonger (jamais réécrite, jamais forcée) : la
date de chaque ajout est celle de GitHub. Une semaine déjà écrite n'est jamais modifiée, même si le calcul du soir change ensuite
sa propre copie (nouveau symbole d'une société, par exemple). Rien d'autre : ni positions, ni adresse, ni alertes.

  python tools/registre.py ETAT DOSSIER   → ajoute les semaines nouvelles à DOSSIER/selections.csv (crée LISEZMOI.md au besoin)
"""
import csv
import datetime as dt
import json
import os
import sys

LISTS = (("choix", "rankSelections"), ("suivi", "pickLog"), ("valeur", "valueLog"))
COLS = ["semaine", "liste", "rang", "date", "cle", "nom", "cours", "jour_du_cours", "bond", "enregistre_le"]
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
    if not os.path.exists(os.path.join(folder, "LISEZMOI.md")):
        with open(os.path.join(folder, "LISEZMOI.md"), "w", encoding="utf-8") as f:
            f.write(LISEZMOI)
    return len(new), len({(r["semaine"], r["liste"]) for r in new})


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    n, k = update(sys.argv[1], sys.argv[2])
    print(f"Registre : {n} lignes ajoutées ({k} listes de la semaine)" if n else "Registre : rien de nouveau")
