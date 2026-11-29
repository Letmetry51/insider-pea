"""Répartition selon la force du momentum (W2) hors échantillon, sur 1991-2026 sans biais du survivant (29/11/2026, François :
« Est-ce qu'il reste des tests à faire? Si oui, faire ce qui est pertinent »).

W2 (survivant_poids.py, 28/11/2026 : parts selon la hausse sur 12 mois, au moins 10 %, une ligne à 40 % au plus) a fait mieux que
les lignes égales dans les 3 périodes de 2001-2026 sans atteindre le seuil (t 2,6), pour une pire baisse de −50 % au lieu de
−47 % : lignes égales gardées, W2 pour la revue du 31/01/2027. C'est la seule piste de la revue qui n'a pas été vérifiée sur
1991-1997, les années jamais utilisées pour régler l'outil (les autres l'ont été le 23/11/2026 : robustesse_regles.py). Univers et
sélection de robustesse_regles.py : 12 bourses, sociétés disparues comprises, cours EODHD depuis 1988, 3 M€ par jour à la date,
4 🎯 + 1 📣 par semaine, gardées 26 semaines, protection −30 %, frais 0,3 % par sens ; quatre périodes 1991-1997 / 1998-2008 /
2009-2017 / 2018-2026. Contrôle : les lignes égales recalculées avec les parts retrouvent la simulation de robustesse_regles.py.
Règle fixée avant : W2 n'est proposée à François que si elle fait mieux que les lignes égales dans chacune des 4 périodes avec
t ≥ 3 sur 1991-2026 ; sinon les lignes égales restent et le résultat de 1991-1997 est noté pour la revue.
Lancé par « Recherche (à la demande) » (script poids_hors_echantillon.py), environ 25 minutes, environ 6 500 appels EODHD. Cours en
mémoire seulement ; la clé n'est jamais affichée.
"""
import gc
import time

import numpy as np

import hors_echantillon as HE   # met SE.START à 1988
import proba as PB
import robustesse_regles as RR
import survivant_eodhd as SE
import survivant_poids as SP
import survivant_regles as SRg

log = SE.log


def main():
    D = SE.prepare()
    if D is None:
        return
    P, V, liq, cols, secs, dates, T, t00 = (D[k] for k in ('P', 'V', 'liq', 'cols', 'secs', 'dates', 'T', 't00'))
    del D
    gc.collect()
    t1 = time.time()
    G = HE.base_chain(P, V, dates, cols, secs)
    del V
    gc.collect()
    t_start = int(np.searchsorted(dates, '1990-01-01'))
    G['okn'] = G['okn'] & (liq >= 3e6)
    G['t1997'] = t_start
    exec(compile(PB.SIM, 'proba.SIM', 'exec'), G)
    G['retw'] = retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
    okn, mom = G['okn'], G['mom']
    mk = np.array([np.mean(retw[okn[:, t - 1], t]) if t and okn[:, t - 1].sum() > 20 else np.nan for t in range(T)])
    G['mkw'] = np.nan_to_num(mk)
    tt = np.arange(t_start, T - 1)
    pm = [((tt >= np.searchsorted(dates, a)) & (tt < np.searchsorted(dates, b))) for _, a, b in RR.PER]
    f = SRg.make_pick(G)
    S0 = {t: f(t) for t in range(t_start, T - 1)}
    log(f"\nCalculs prêts en {time.time() - t1:.0f} s : {len(cols)} sociétés ; copie de la sélection identique à l'originale : "
        f"{all(S0[t] == list(G['SEL'].get(t, [])) for t in range(t_start, T - 1, 13))}")
    R_ref = RR.simk(G, S0, t_start)
    R_eq = SP.sim30w(G, S0, lambda t, s: [1 / len(s)] * len(s))
    R_w2 = SP.sim30w(G, S0, lambda t, s: SP.capped([max(float(np.nan_to_num(mom[i, t], nan=.1)), .1) for i in s]))
    log(f"contrôle : lignes égales avec les parts − simulation de robustesse_regles.py, écart hebdomadaire maximal "
        f"{np.nanmax(np.abs(R_eq - R_ref)) * 100:.4f} point")

    def ann(R):
        R = R[np.isfinite(R)]
        return (np.prod(1 + R) ** (52 / len(R)) - 1) * 100 if len(R) >= 26 else np.nan

    def dd_(R):
        e = np.cumprod(1 + np.nan_to_num(R))
        return (e / np.maximum.accumulate(e) - 1).min() * 100

    def line(lab, R):
        log(f"  {lab:42s} {ann(R[np.any(pm, 0)]):+5.1f} %/an, pire baisse {dd_(R):.0f} % · " +
            ' · '.join(f"{lab_} {ann(R[m]):+.1f} / {dd_(R[m]):.0f} %" for (lab_, _, _), m in zip(RR.PER, pm)))
    log("\nRépartition de la sélection, 1991-2026 (%/an et pire baisse, par période)")
    line('société moyenne (sans frais)', np.nan_to_num(mk[t_start + 1:T]))
    line('lignes égales (règle actuelle)', R_eq)
    line('W2. selon la force du momentum', R_w2)
    d = R_w2 - R_eq
    x = [d[m].mean() * 5200 for m in pm]
    a0 = int(np.argmax(pm[0]))
    blk = np.array([d[k:k + 26].sum() for k in range(a0, len(d) - 25, 26)])
    tv = blk.mean() / (blk.std(ddof=1) / np.sqrt(len(blk)))
    blk7 = np.array([d[k:k + 26].sum() for k in range(a0, a0 + int(pm[0].sum()) - 25, 26)])
    t7 = blk7.mean() / (blk7.std(ddof=1) / np.sqrt(len(blk7))) if len(blk7) > 2 else np.nan
    v = ('W2 BAT LES LIGNES ÉGALES : à proposer à François' if all(y > 0 for y in x) and tv >= 3 else
         'lignes égales gardées')
    log("  W2 − lignes égales : " + ' · '.join(f"{lab} {y:+5.1f}" for (lab, _, _), y in zip(RR.PER, x)) +
        f" points par an (t {tv:4.1f} sur 1991-2026 ; t {t7:4.1f} sur 1991-1997 seule) → {v}")
    w2s = [SP.capped([max(float(np.nan_to_num(mom[i, t], nan=.1)), .1) for i in S0[t]]) for t in tt if S0.get(t)]
    log(f"  W2, part de la plus grosse ligne : médiane {np.median([max(w) for w in w2s]) * 100:.0f} %, au plus "
        f"{max(max(w) for w in w2s) * 100:.0f} %")
    log(f"\nterminé en {time.time() - t00:.0f} s ; {SE.calls[0]} appels")


if __name__ == '__main__':
    main()
