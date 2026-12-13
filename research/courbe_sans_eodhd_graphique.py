"""Graphique du README (courbe_sans_eodhd.png) : valeur de 1 € placé fin 2000, cours Yahoo, univers B.

Entrée : les lignes « mois;methode;moyenne;… » imprimées par performance_sans_eodhd.py (section 3 du journal du run), copiées dans un
fichier CSV (séparateur « ; », sans l'en-tête). Couleurs : palette de référence, ordre fixe, validée (contraste faible compensé par
les étiquettes directes).

  python courbe_sans_eodhd_graphique.py courbe.csv courbe_sans_eodhd.png
"""
import csv
import datetime as dt
import sys

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.ticker import FixedLocator, NullLocator  # noqa: E402

rows = list(csv.reader(open(sys.argv[1]), delimiter=';'))
x = [dt.date(int(r[0][:4]), int(r[0][5:7]), 15) for r in rows]
col = lambda k: [float(r[k]) if r[k] else None for r in rows]  # noqa: E731
m3, avg, m1 = col(1), col(2), col(5)
x = [dt.date(2000, 12, 31)] + x
m3, avg, m1 = [1.0] + m3, [1.0] + avg, [1.0] + m1

INK, INK2, GRID, SURF = '#191919', '#666666', '#e6e6e6', '#ffffff'
S1, S2, S3 = '#257de0', '#f47230', '#00b894'  # palette de référence, ordre fixe (validée : validate_palette.js)
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 11})
fig, ax = plt.subplots(figsize=(10, 5.6), dpi=130)
fig.patch.set_facecolor(SURF)
ax.set_facecolor(SURF)
series = [(m1, S2, 'Méthode, seuil 1 M€', 'bourses d\'EODHD'),
          (m3, S1, 'Méthode, seuil 3 M€', 'seuil en direct'),
          (avg, S3, 'Société moyenne', 'même univers')]
for y, c, _, _ in series:
    ax.plot(x, y, color=c, linewidth=2, solid_capstyle='round', zorder=3)
ax.set_yscale('log')
ticks = [0.5, 1, 2, 5, 10, 20, 50, 100, 200]
ax.yaxis.set_major_locator(FixedLocator(ticks))
ax.yaxis.set_minor_locator(NullLocator())
ax.set_yticklabels([f"{t:g} €".replace('.', ',') for t in ticks])
ax.set_ylim(0.55, 220)
ax.set_xlim(dt.date(2000, 10, 1), dt.date(2026, 12, 31))
yrs = [2001, 2005, 2010, 2015, 2020, 2025]
ax.set_xticks([dt.date(y, 1, 1) for y in yrs])
ax.set_xticklabels([str(y) for y in yrs])
ax.grid(axis='y', color=GRID, linewidth=0.8, zorder=0)
for s in ('top', 'right', 'left'):
    ax.spines[s].set_visible(False)
ax.spines['bottom'].set_color('#bdbdbd')
ax.tick_params(colors=INK2, length=0, labelsize=10)
# étiquettes directes en bout de courbe : repère de couleur + texte à l'encre du texte
for y, c, lab, sub in series:
    v = y[-1]
    ax.plot([x[-1]], [v], marker='o', markersize=6, color=c, markeredgecolor=SURF, markeredgewidth=1.5, zorder=4)
    ax.annotate(f"{lab} · {v:.0f} €\n{sub}".replace('.', ','), xy=(x[-1], v), xytext=(10, 0), textcoords='offset points',
                va='center', ha='left', fontsize=9.5, color=INK, linespacing=1.3, annotation_clip=False)
ax.set_title('Valeur de 1 € placé fin 2000 (échelle logarithmique)', loc='left', fontsize=13, color=INK, pad=14,
             fontweight='bold')
fig.text(0.012, 0.012, "Cours Yahoo : toutes les sociétés du catalogue éligibles au PEA, liquides ou non aujourd'hui, liquidité connue à la date.\n"
         "Sociétés disparues absentes (environ −2,4 points par an mesurés avec EODHD). 5 actions par semaine (4 sur la tendance, 1 sur un bond\n"
         "de volume), gardées 26 semaines, protection −30 %, frais 0,3 % par sens. Script : research/performance_sans_eodhd.py (13/12/2026).",
         fontsize=8, color=INK2, ha='left', va='bottom', linespacing=1.35)
fig.subplots_adjust(left=0.07, right=0.80, top=0.9, bottom=0.2)
fig.savefig(sys.argv[2], facecolor=SURF)
print('ok')
