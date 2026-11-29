"""Coût d'emprunt des titres, approché par les jours pour couvrir, à Paris sur 2013-2026 sans biais du survivant (29/11/2026,
François : « Peux-tu tester ça : Les idées sans historique : potentiel des analystes, coût d'emprunt des titres, avis des comités
d'IA, catalyseurs biotech »).

Le coût d'emprunt des titres (taux payé par le vendeur à découvert au prêteur) n'a pas d'historique public : Markit (S&P), FIS
Astec et les courtiers le vendent. Sa mesure publique la plus proche est le nombre de jours pour couvrir : titres vendus à
découvert divisés par les titres échangés par jour (Hong, Li, Ni, Scheinkman et Yan, 2015 : aux États-Unis, il annonce de moins
bons rendements mieux que la part du capital vendue, parce qu'il mesure ce que coûte la vente à découvert ; les titres chers à
emprunter font moins bien ensuite : Drechsler et Drechsler, 2014 ; Engelberg, Reed et Ringgenberg, 2018). À Paris, les positions
courtes nettes de 0,5 % du capital ou plus sont publiques depuis novembre 2012 (AMF) : leur somme est une borne basse de la vente
à découvert, et le seul historique public.

Chaque vendredi, sociétés de Paris : jours pour couvrir = part du capital vendue (positions publiques en cours, connues à leur
date de publication : survivant_restes.bear_weeks) × capitalisation (clôture brute × nombre d'actions du dernier bilan connu,
divisions corrigées comme survivant_valeur.py) / échanges moyens par jour en euros sur les 13 semaines précédentes. Groupes :
aucune position publique ; positions publiques en trois tiers de jours pour couvrir (seuils pris sur l'ensemble des semaines
vendues à découvert, affichés) ; pour comparer, les mêmes semaines en part du capital (0,5-2 %, 2-5 %, 5 % ou plus). Mesures :
écart à 6 mois avec la société moyenne, une entrée par société et par semestre, toutes sociétés liquides de Paris puis zone du 🎯 ;
périodes 2013-2017 et 2018-2026 ; écart entre deux groupes semestre par semestre (t sur les semestres).
Règle en vigueur (🐻) : les sociétés de Paris avec une position publique (0,5 % ou plus) sont écartées. Question : faut-il
n'écarter que les sociétés à beaucoup de jours pour couvrir (le tiers bas serait gardé s'il fait aussi bien que les sociétés sans
position) ? Règle fixée avant : les positions n'étant publiques que depuis fin 2012, la règle des 3 périodes (1998-2008,
2009-2017, 2018-2026) ne peut pas être remplie ; rien ne change, le résultat est noté pour la revue du 31/01/2027.
Lancé par « Recherche (à la demande) » (script jours_pour_couvrir.py), environ 20 minutes, environ 9 000 appels EODHD (comptes des
sociétés de Paris vendues à découvert : 10 appels chacune). Cours et comptes en mémoire ; la clé n'est jamais affichée.
"""
import gc
import time

import numpy as np
import pandas as pd

import survivant_restes as SR  # en premier : son « shorts » est celui de research/ (survivant_comptes ajoute scrapers/ au chemin)
import survivant_eodhd as SE
import survivant_facteurs as SF
import survivant_valeur as SV

log = SE.log


def main():
    u, err = SE.get('user')
    used = int((u or {}).get('apiRequests') or 0)
    if str((u or {}).get('apiRequestsDate') or '') != time.strftime('%Y-%m-%d', time.gmtime()):
        used = 0
    if used > 85000:  # ce test en prend environ 9 000, limite 100 000 par jour
        log(f"{used} appels EODHD déjà utilisés aujourd'hui : relancer après la remise à zéro du compteur")
        return
    D = SE.prepare()
    if D is None:
        return
    P, C, V, liq, cols, secs, dates, T, t00, dl, rows = (D[k] for k in (
        'P', 'C', 'V', 'liq', 'cols', 'secs', 'dates', 'T', 't00', 'dl', 'rows'))
    N = len(cols)
    dd = np.array(dates)
    par = np.array([r['ex'] == 'PA' for r in rows])
    log("\n0. Positions courtes publiques AMF et nombre d'actions")
    SHP, t13 = SR.bear_weeks(rows, dates, T)
    shorted = np.where(par & (SHP.max(1) > 0))[0]
    log(f"  Paris : {int(par.sum())} sociétés de l'univers C, dont {len(shorted)} avec une position publique au moins une semaine "
        f"({int(dl[shorted].sum())} disparues depuis)")
    Fs = SV.fundamentals([cols[i] for i in shorted])
    F = {int(shorted[k]): v for k, v in Fs.items()}
    J, nj, nr = SV.split_jumps(P, C)
    _A, _F9, _BAD, YI, _ALT, _BEN = SF.dates_plus(F, cols, secs, dates, T)
    jumps = {md: SV.mcap_jumps(C, SV.shares_matrix(F, YI, J, C, dates, T, md)[0]) for md in ('now', 'pub')}
    default = 'now' if jumps['now'] <= jumps['pub'] else 'pub'
    SH, _choice = SV.shares_matrix(F, YI, J, C, dates, T, 'auto', default)
    log(f"  nombre d'actions : divisions repérées {nr} ; capitalisation qui double ou se divise par deux d'une semaine à l'autre "
        f"{jumps['now'] * 100:.2f} % (base d'aujourd'hui) / {jumps['pub'] * 100:.2f} % (telle que publiée), base « {default} » "
        "par défaut")
    tov = np.where(np.isfinite(C) & np.isfinite(V) & par[:, None], C * V / 5, np.nan)  # euros par jour (Paris : cotation en euros)
    adv = pd.DataFrame(tov.T).rolling(13, min_periods=8).mean().values.T
    MC = C * SH
    with np.errstate(invalid='ignore', divide='ignore'):
        DTC = np.where((SHP > 0) & np.isfinite(MC) & (adv > 0), SHP / 100 * MC / adv, np.nan)
    del tov, J, YI, SH, F, Fs
    gc.collect()

    G = SE.chain(P, V, dates, cols, secs, liq >= SE.LIQ)
    del D, V
    gc.collect()
    G['retw'] = retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
    okn = G['okn']
    mom, trend, s26, mpn, v52 = (G[k] for k in ('mom', 'trend', 's26', 'mpn', 'v52'))
    zone = okn & trend & (s26 >= .14) & (mom >= .3) & (mom <= 2) & ~(mpn < 1 / 3) & ~(v52 >= .8)
    Cc = np.concatenate([np.zeros((N, 1)), np.cumsum(np.log1p(retw), 1)], 1)
    M = np.full(T, np.nan)
    for t in range(T - 28):
        fw = np.expm1(Cc[:, t + 27] - Cc[:, t + 1])
        M[t] = np.nanmean(fw[okn[:, t]]) if okn[:, t].sum() > 30 else np.nan
    t18 = int(np.searchsorted(dd, '2018-01-01'))
    SP2 = [('2013-2017', t13, t18), ('2018-2026', t18, T - 1)]

    ok = okn & par[:, None]
    ok[:, :t13] = False
    sh = ok & (SHP > 0)
    known = sh & np.isfinite(DTC)
    v = DTC[known]
    log(f"  semaines-sociétés de Paris investissables depuis 2013 : {int(ok.sum())}, dont vendues à découvert {int(sh.sum())} "
        f"({sh.sum() / max(ok.sum(), 1) * 100:.0f} %) ; jours pour couvrir calculables pour {known.sum() / max(sh.sum(), 1) * 100:.0f} % "
        "d'entre elles")
    if len(v) < 300:
        log("  trop peu de semaines avec des jours pour couvrir : arrêt")
        return
    q1, q2 = np.percentile(v, [100 / 3, 200 / 3])
    pc = np.percentile(v, [10, 25, 50, 75, 90])
    log(f"  jours pour couvrir (semaines vendues à découvert) : 10 % {pc[0]:.1f} · 25 % {pc[1]:.1f} · médiane {pc[2]:.1f} · "
        f"75 % {pc[3]:.1f} · 90 % {pc[4]:.1f} ; tiers : < {q1:.1f} jours, {q1:.1f} à {q2:.1f}, ≥ {q2:.1f}")
    sv = SHP[known]
    log(f"  part du capital vendue (mêmes semaines) : médiane {np.median(sv):.2f} % ; corrélation de rang avec les jours pour couvrir "
        f"{pd.Series(sv).corr(pd.Series(v), method='spearman'):.2f}")
    for y in (2014, 2017, 2020, 2023, 2026):
        t = min(int(np.searchsorted(dd, f'{y}-06-01')), T - 2)
        n_ok, n_sh = int(ok[:, t].sum()), int(sh[:, t].sum())
        med = np.nanmedian(DTC[known[:, t], t]) if known[:, t].any() else np.nan
        log(f"  {y} : {n_ok} sociétés de Paris investissables, {n_sh} vendues à découvert, jours pour couvrir médians {med:.1f}")

    def ex6(i, t):
        return np.expm1(Cc[i, t + 27] - Cc[i, t + 1]) - M[t]

    def events(mask):
        ev = []
        for i in np.where(mask[:, t13:T - 28].any(1))[0]:
            last = -1
            for t in np.where(mask[i, t13:T - 28])[0] + t13:
                sem = (t - t13) // 26
                if sem != last:
                    ev.append((int(i), int(t)))
                    last = sem
        return ev

    def blocks(ev):
        blk = {}
        for i, t in ev:
            x = ex6(i, t)
            if np.isfinite(x):
                blk.setdefault((t - t13) // 26, []).append(x)
        return blk

    def ev_line(lab, ev):
        cells, allx = [], []
        for el, a, b in SP2:
            xs = [x for i, t in ev if a <= t < b for x in [ex6(i, t)] if np.isfinite(x)]
            cells.append(f"{el} {np.mean(xs) * 100 if xs else np.nan:+5.1f} ({len(xs)})")
            allx += xs
        bm = np.array([np.mean(x) for x in blocks(ev).values()])
        tv = bm.mean() / (bm.std(ddof=1) / np.sqrt(len(bm))) if len(bm) > 2 else np.nan
        gone = np.mean([dl[i] for i, _ in ev]) * 100 if ev else np.nan
        fall = np.mean([np.expm1(Cc[i, t + 27] - Cc[i, t + 1]) <= -.25 for i, t in ev]) * 100 if ev else np.nan
        log(f"  {lab:48s} {np.mean(allx) * 100 if allx else np.nan:+5.1f} (t {tv:4.1f}, {len(allx)} cas, {gone:.0f} % disparues, "
            f"{fall:.0f} % de chutes de 25 %) · " + ' · '.join(cells))

    def diff_line(lab, ev_a, ev_b):
        ba, bb = blocks(ev_a), blocks(ev_b)
        common = sorted(set(ba) & set(bb))
        dfs = np.array([np.mean(ba[k]) - np.mean(bb[k]) for k in common])
        cells = []
        for el, a, b in SP2:
            ks = [k for k in common if a <= t13 + 26 * k < b]
            cells.append(f"{el} {np.mean([np.mean(ba[k]) - np.mean(bb[k]) for k in ks]) * 100 if ks else np.nan:+5.1f}")
        tv = dfs.mean() / (dfs.std(ddof=1) / np.sqrt(len(dfs))) if len(dfs) > 2 else np.nan
        log(f"  {lab:48s} {dfs.mean() * 100 if len(dfs) else np.nan:+5.1f} point (t {tv:4.1f}, {len(dfs)} semestres) · "
            + ' · '.join(cells))

    g0 = ok & (SHP == 0)
    g1, g2, g3 = known & (DTC < q1), known & (DTC >= q1) & (DTC < q2), known & (DTC >= q2)
    s1, s2, s3 = sh & (SHP < 2), sh & (SHP >= 2) & (SHP < 5), sh & (SHP >= 5)
    for title, base in (("1. Toutes les sociétés liquides de Paris", ok), ("2. Zone du 🎯, Paris", ok & zone)):
        log(f"\n{title} : écart à 6 mois avec la société moyenne (points ; cas ; part de sociétés disparues ; chutes de 25 % ou plus) "
            "· par période")
        ev = {k: events(base & m) for k, m in (('all', base), ('g0', g0), ('sh', sh), ('g1', g1), ('g2', g2), ('g3', g3),
                                                 ('s1', s1), ('s2', s2), ('s3', s3))}
        ev_line('toutes (repère)', ev['all'])
        ev_line('sans position publique', ev['g0'])
        ev_line('avec une position publique (écartées par 🐻)', ev['sh'])
        ev_line(f'  jours pour couvrir < {q1:.1f}', ev['g1'])
        ev_line(f'  jours pour couvrir {q1:.1f} à {q2:.1f}', ev['g2'])
        ev_line(f'  jours pour couvrir ≥ {q2:.1f}', ev['g3'])
        ev_line('  vendue à 0,5-2 % du capital', ev['s1'])
        ev_line('  vendue à 2-5 % du capital', ev['s2'])
        ev_line('  vendue à 5 % ou plus du capital', ev['s3'])
        log("  écarts semestre par semestre :")
        diff_line(f'tiers bas (< {q1:.1f} j) − sans position', ev['g1'], ev['g0'])
        diff_line(f'tiers haut (≥ {q2:.1f} j) − sans position', ev['g3'], ev['g0'])
        diff_line('tiers haut − tiers bas', ev['g3'], ev['g1'])
        diff_line('5 % ou plus − 0,5-2 % du capital', ev['s3'], ev['s1'])
    log(f"\nterminé en {time.time() - t00:.0f} s ; {SE.calls[0]} appels")


if __name__ == '__main__':
    main()
