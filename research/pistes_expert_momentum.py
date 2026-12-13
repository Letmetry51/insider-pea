"""Pistes d'un professeur de finance spécialiste du momentum, consulté par François en décembre 2026, testées sur les cours Yahoo de
l'outil (13/12/2026). Son avis : la tendance sur 6 à 12 mois est un bon choix ; aux États-Unis, le momentum à moyen terme est plus
fiable pour les grandes capitalisations ; essayer une protection plus serrée (−20 %) ; pas de remède simple aux krachs du momentum,
mais trois variables à ajouter à la hausse sur 12 mois : la hausse du dernier mois (Goulding, Harvey et Mazzoleni, 2023, « Momentum
turning points » : tendance lente sur 12 mois et rapide sur 1 mois, quatre états du marché : hausse, correction, baisse, rebond), la
courbure de la trajectoire des cours (Gulen et Woeppel, « Price-Path Convexity and Short-Horizon Return Predictability » : une
trajectoire convexe annonce de moins bons rendements à court terme) et l'évolution de la hausse sur 12 mois (renforcement ou
essoufflement). François, 13/12/2026 : « J'ai arrêté l'abonnement EODHD, faire autrement ». Mesures approchées à partir des
résumés des articles ; mesures exactes des articles : pistes_expert_articles.py.

Données : cours hebdomadaires Yahoo des sociétés du catalogue de l'outil (proba.load, backtest/_long.py : sociétés encore cotées,
échanges ≥ 1 M€ par jour aujourd'hui, éligibles au PEA), depuis 1998. Sans EODHD, donc avec le biais du survivant : les sociétés
disparues manquent ; les écarts entre variantes d'une même sélection en souffrent moins que les niveaux, sauf pour la taille (une
petite société d'hier n'est dans les données que si elle a grandi depuis : les petites sont embellies). La protection à −20 % n'est
pas refaite : testée le 22/11/2026 sans biais du survivant (survivant_pratique.py : même rendement à 0,2 point près, pire baisse
−41 % au lieu de −47 %, pas mieux dans chaque période).

Variables, connues à la clôture du vendredi : hausse des 4 dernières semaines (le mois que la hausse sur 12 mois de l'outil saute) ;
courbure = pente des 13 dernières semaines moins pente des 13 semaines d'avant (positive : la hausse accélère, trajectoire convexe) ;
évolution = hausse sur 12 mois (sans le dernier mois) moins la même 13 semaines plus tôt ; taille = échanges moyens en euros sur 26
semaines (cours ajustés × volumes, couronnes, livre et franc suisse à un cours fixe : ordre de grandeur) ; état du marché (moyenne des
sociétés) : hausse sur 52 semaines et sur 4 semaines, positives ou non (hausse +/+, correction +/−, baisse −/−, rebond −/+).
Mesures :
 1. Zone du 🎯, une entrée par société et par semestre, écart à 6 mois avec la société moyenne (1998-2008 / 2009-2017 / 2018-2026) :
    tiers (dans la zone, chaque semaine) de chaque variable, moitiés par taille, état du marché à l'entrée.
 2. Sélection de base (pick de _selection_sim.py : 4 🎯 + 1 📣, 5 lignes par semaine gardées 26 semaines, protection −30 %, frais
    0,3 % par sens) et variantes fixées avant le calcul : grandes seulement (moitié, puis tiers, des sociétés investissables les plus
    échangées) ; pas de nouvel achat quand le marché est en rebond (krachs du momentum : Daniel et Moskowitz, 2016) ; sans les
    sociétés dont la hausse sur 12 mois s'essouffle ; sans le tiers des trajectoires les plus convexes ; sans le tiers des hausses
    du dernier mois les plus faibles (tendance lente et rapide d'accord). Règle : mieux que la sélection de base dans chacune des 3
    périodes avec t ≥ 3 (t sur des blocs de 26 semaines) ; 6 variantes essayées.
Lancé par « Recherche (à la demande) » (script pistes_expert_momentum.py), environ 15 minutes, Yahoo seulement (aucun appel EODHD).
"""
import time

import numpy as np
import pandas as pd

import proba as PB

log = PB.log
FX = {'ST': .095, 'OL': .10, 'CO': .134, 'L': .0125, 'SW': .85}  # euros par unité (ordre de grandeur pour comparer les tailles)
STATES = ('hausse', 'correction', 'baisse', 'rebond')


def main():
    t00 = time.time()
    G = PB.load()
    P, VO, mom, trend, s26, s13, mpn, v52, okn, retw, mkw = (G[k] for k in (
        'P', 'VO', 'mom', 'trend', 's26', 's13', 'mpn', 'v52', 'okn', 'retw', 'mkw'))
    T, t1997, dates = G['T'], G['t1997'], [str(d) for d in G['dates']]
    N = P.shape[0]
    cols = [str(c) for c in G['z']['cols']]
    ERAS3 = [(el, a, min(b, T - 1)) for el, a, b in G['ERAS'] if el in PB.ERAS3]
    zone = okn & trend & (s26 >= .14) & (mom >= .3) & (mom <= 2) & ~(mpn < 1 / 3) & ~(v52 >= .8)
    log(f"\nUnivers Yahoo : {N} sociétés encore cotées, {T} semaines ({dates[0]} → {dates[-1]}) ; zone du 🎯 : "
        f"{zone[:, t1997:].sum(0).mean():.0f} sociétés par semaine en moyenne depuis 1998")

    r4 = np.full_like(P, np.nan)
    r4[:, 4:] = P[:, 4:] / P[:, :-4] - 1
    dmom = np.full_like(P, np.nan)
    dmom[:, 13:] = mom[:, 13:] - mom[:, :-13]
    curv = np.full_like(P, np.nan)
    curv[:, 13:] = s13[:, 13:] - s13[:, :-13]
    fx = np.array([FX.get(c.rsplit('.', 1)[-1], 1.0) if '.' in c else 1.0 for c in cols])
    size = pd.DataFrame((P * VO / 5 * fx[:, None]).T).rolling(26, min_periods=13).mean().values.T
    lm = np.concatenate([[0.0], np.cumsum(np.log1p(mkw))])
    state = np.full(T, '', object)
    for t in range(52, T):
        slow, fast = lm[t + 1] - lm[t - 51] > 0, lm[t + 1] - lm[t - 3] > 0
        state[t] = STATES[0] if slow and fast else STATES[1] if slow else STATES[3] if fast else STATES[2]
    st = state[t1997:T - 1]
    log("  états du marché depuis 1998 (part des semaines) : " + ' · '.join(f"{s} {np.mean(st == s) * 100:.0f} %" for s in STATES))

    Cc = np.concatenate([np.zeros((N, 1)), np.cumsum(np.log1p(retw), 1)], 1)
    M = np.full(T, np.nan)
    for t in range(T - 28):
        fw = np.expm1(Cc[:, t + 27] - Cc[:, t + 1])
        M[t] = np.nanmean(fw[okn[:, t]]) if okn[:, t].sum() > 30 else np.nan

    def terc(X, base):
        lo, mid, hi = (np.zeros((N, T), bool) for _ in range(3))
        for t in range(T):
            k = base[:, t] & np.isfinite(X[:, t])
            if k.sum() >= 9:
                a, b = np.percentile(X[k, t], [100 / 3, 200 / 3])
                lo[:, t], mid[:, t], hi[:, t] = k & (X[:, t] <= a), k & (X[:, t] > a) & (X[:, t] <= b), k & (X[:, t] > b)
        return lo, mid, hi

    def halves(X, base):
        big = np.zeros((N, T), bool)
        for t in range(T):
            k = base[:, t] & np.isfinite(X[:, t])
            if k.sum() >= 6:
                big[:, t] = k & (X[:, t] >= np.median(X[k, t]))
        return big

    def events(mask):
        ev = []
        for i in np.where(mask[:, t1997:T - 28].any(1))[0]:
            last = -1
            for t in np.where(mask[i, t1997:T - 28])[0] + t1997:
                sem = (t - t1997) // 26
                if sem != last:
                    ev.append((int(i), int(t)))
                    last = sem
        return ev

    def ev_line(lab, mask):
        ev = events(mask)
        cells, blk = [], {}
        for i, t in ev:
            x = np.expm1(Cc[i, t + 27] - Cc[i, t + 1]) - M[t]
            if np.isfinite(x):
                blk.setdefault((t - t1997) // 26, []).append(x)
        for el, a, b in ERAS3:
            xs = [x for k, v in blk.items() if a <= t1997 + 26 * k < b for x in v]
            cells.append(f"{el} {np.mean(xs) * 100 if xs else np.nan:+5.1f} ({len(xs)})")
        bm = np.array([np.mean(v) for v in blk.values()])
        allx = [x for v in blk.values() for x in v]
        tv = bm.mean() / (bm.std(ddof=1) / np.sqrt(len(bm))) if len(bm) > 2 else np.nan
        log(f"  {lab:52s} {np.mean(allx) * 100 if allx else np.nan:+5.1f} (t {tv:4.1f}, {len(allx)} cas) · " + ' · '.join(cells))

    log("\n1. Zone du 🎯 : écart à 6 mois avec la société moyenne (points ; une entrée par société et par semestre) · par période")
    ev_line('zone du 🎯 (repère)', zone)
    for lab, X in (('hausse des 4 dernières semaines', r4), ('courbure (accélération de la pente)', curv),
                   ('évolution de la hausse sur 12 mois (13 semaines)', dmom)):
        lo, mid, hi = terc(X, zone)
        log(f"  {lab} :")
        ev_line('  tiers bas', lo)
        ev_line('  tiers moyen', mid)
        ev_line('  tiers haut', hi)
    big = halves(size, zone)
    log("  taille (échanges moyens en euros) :")
    ev_line('  moitié la plus grande de la zone', big)
    ev_line('  moitié la plus petite', zone & ~big & np.isfinite(size))
    log("  état du marché à l'entrée :")
    for s in STATES:
        ev_line(f'  {s}', zone & (state == s)[None, :])
    with np.errstate(invalid='ignore'):
        ev_line('  hausse sur 12 mois qui s\'essouffle (< 0)', zone & (dmom < 0))

    log("\n2. Sélection de base (4 🎯 + 1 📣, 26 semaines, protection −30 %) et variantes fixées avant · %/an, pire baisse ; "
        "écart en points par an (t sur des blocs de 26 semaines)")
    pick, okn0, SEL0 = G['pick'], G['okn'], G['SEL']

    def selection(mask=None, pause=None):
        if mask is not None:
            G['okn'] = okn0 & mask
        try:
            return {t: ([] if pause is not None and pause[t] else list(pick(t, n=5, reserve=1, bondCap=2)))
                    for t in range(t1997, T - 1)}
        finally:
            G['okn'] = okn0

    def run(S):
        G['SEL'] = S
        try:
            return G['sim30']()
        finally:
            G['SEL'] = SEL0

    def seg(R, a, b):
        return R[a - t1997:b - t1997]

    def tstat(blk):
        sd = blk.std(ddof=1) if len(blk) > 3 else 0.0
        return blk.mean() / (sd / np.sqrt(len(blk))) if sd > 0 else np.nan

    def cagr(R):
        return (np.prod(1 + R) ** (52 / max(len(R), 1)) - 1) * 100

    def dd(R):
        e = np.cumprod(1 + R)
        return (e / np.maximum.accumulate(e) - 1).min() * 100

    S0 = selection()
    same = np.mean([list(S0[t]) == list(SEL0.get(t, [])) for t in S0]) * 100
    R0 = run(S0)
    log(f"  sélection de base (identique à la sélection de _selection_sim.py : {same:.0f} % des semaines) : " +
        ' · '.join(f"{el} {cagr(seg(R0, a, b)):+.1f} %/an, {dd(seg(R0, a, b)):.0f} %" for el, a, b in ERAS3) +
        f" ; 1998-2026 {cagr(R0):+.1f} %/an, {dd(R0):.0f} %")
    with np.errstate(invalid='ignore'):
        okb = okn0 & np.isfinite(size)
        big_half = halves(size, okb)
        big_third = np.zeros((N, T), bool)
        for t in range(T):
            k = okb[:, t]
            if k.sum() >= 9:
                big_third[:, t] = k & (size[:, t] >= np.percentile(size[k, t], 200 / 3))
        _lo, _mi, convex_hi = terc(curv, okn0)
        r4_lo, _mi, _hi = terc(r4, okn0)
        variants = [('grandes seulement (moitié la plus échangée)', dict(mask=big_half)),
                    ('grandes seulement (tiers le plus échangé)', dict(mask=big_third)),
                    ('pas de nouvel achat en rebond du marché', dict(pause=(state == STATES[3]))),
                    ('sans les hausses sur 12 mois qui s\'essoufflent', dict(mask=~(dmom < 0))),
                    ('sans le tiers des trajectoires les plus convexes', dict(mask=~convex_hi)),
                    ('sans le tiers des derniers mois les plus faibles', dict(mask=~r4_lo))]
    for lab, kw in variants:
        S = selection(**kw)
        R = run(S)
        d = R - R0
        cells, ok_all = [], True
        for el, a, b in ERAS3:
            x = seg(d, a, b)
            blk = np.array([x[k:k + 26].sum() for k in range(0, len(x) - 25, 26)])
            tv = tstat(blk)
            ok_all &= bool(x.mean() > 0 and np.isfinite(tv) and tv >= 3)
            cells.append(f"{el} {cagr(seg(R, a, b)):+.1f} %/an, {dd(seg(R, a, b)):.0f} % ({x.mean() * 5200:+.1f}, t {tv:.1f})")
        blk = np.array([d[k:k + 26].sum() for k in range(0, len(d) - 25, 26)])
        tv = tstat(blk)
        n_eff = np.mean([len(v) for v in S.values()])
        log(f"  {lab:48s} " + ' · '.join(cells) + f" ; 1998-2026 {cagr(R):+.1f} %/an, {dd(R):.0f} % ({d.mean() * 5200:+.1f}, t "
            f"{tv:.1f}) ; {n_eff:.1f} lignes achetées par semaine → {'à proposer' if ok_all else 'rejetée'}")
    log(f"\nterminé en {time.time() - t00:.0f} s")


if __name__ == '__main__':
    main()
