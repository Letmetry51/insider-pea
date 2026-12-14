"""Biais de la fouille de données, méthode d'Aronson appliquée à Euro Signal (14/12/2026). Deuxième réponse du professeur de
finance consulté : « Plus vous testez de prédicteurs, de filtres et de modifications d'une stratégie de trading, plus vous risquez
d'obtenir des résultats apparemment significatifs par pur hasard. Même une forte significativité statistique sur plusieurs
sous-périodes ne permet pas nécessairement d'éliminer ce problème », avec la lecture de D. Aronson, Evidence-Based Technical
Analysis (Wiley, 2006). François, même jour : « As-tu lu le livre recommandé […] ? Puis faire ce qui est pertinent ».

Le livre : la meilleure règle d'une recherche affiche une performance gonflée par le choix lui-même ; un test de signification
ordinaire ne suffit pas, il faut un test qui tient compte de toute la famille de règles essayées : reality check de White (2000,
bootstrap du maximum) ou permutation de Monte-Carlo de Masters. Cas d'étude du livre : 6 402 règles sur le S&P 500, 1980-2005,
aucune significative après correction.

Ici : la famille des réglages réellement explorés pour la méthode (lignes du README), recréée sur les cours gratuits de Yahoo,
univers B de performance_sans_eodhd.py (toutes les sociétés du catalogue éligibles au PEA, liquidité connue à la date ; il manque
les sociétés disparues, qui enlevaient environ 1,6 point d'avance avec EODHD), 2001-2026, frais 0,3 % par sens :
  liquidité 1 ou 3 M€ par jour × durée 13, 26 ou 52 semaines × protection aucune, −20, −30 ou −40 % × 3, 5 ou 10 lignes par
  semaine × hausse minimale sur 12 mois du premier palier 40, 60 ou 80 % × avec ou sans place 📣 = 432 variantes.
Mesure : avance hebdomadaire de chaque variante sur la société moyenne de son univers. Tests (bootstrap stationnaire de Politis
et Romano, blocs moyens de 26 puis 52 semaines, 2 000 tirages) :
 1. la méthode en direct seule (3 M€, 26 semaines, −30 %, 5 lignes, 60 %, place 📣) : test ordinaire, sans correction ;
 2. reality check de White : la meilleure des 432 variantes bat-elle vraiment la société moyenne, compte tenu du choix ?
 3. test SPA de Hansen (2005), moins sensible aux variantes médiocres ;
 4. biais de la fouille : de combien la meilleure variante dépasse en moyenne sa vraie valeur, par le seul hasard du choix.
Limites : la vraie recherche a essayé bien plus d'idées (plus de cent) que ces 432 réglages : les probabilités ci-dessous sont
donc optimistes ; univers B sur cours gratuits (biais du survivant réduit, pas nul).
Lancé par « Recherche (à la demande) » (script biais_fouille.py), Yahoo seulement (aucun appel EODHD).
"""
import gc
import itertools
import runpy
import time

import numpy as np
import pandas as pd

import performance_sans_eodhd as PE
import proba as PB

log = PB.log
LIQS, HOLDS, STOPS, NS, MOMS, RESS = (1e6, 3e6), (13, 26, 52), (None, -.20, -.30, -.40), (3, 5, 10), (.4, .6, .8), (0, 1)
LIVE = (3e6, 26, -.30, 5, .6, 1)
B, SEED = 2000, 20261214


def prepare():
    """Univers B comme performance_sans_eodhd.main : cours, liquidité en euros à la date, dates."""
    U = PE.universe()
    Pa, Cr, Vo = PE.download(list(U), adjusted=False)
    Pa = Pa.loc['1985':]
    idx = Pa.index
    Cr, Vo = Cr.reindex(index=idx, columns=Pa.columns), Vo.reindex(index=idx, columns=Pa.columns)
    cols = list(Pa.columns)
    FX0, _, _ = PE.download(list(PE.FXT.values()), adjusted=True)
    FX = FX0.reindex(idx).ffill().bfill()
    rate = {'EUR': np.ones(len(idx))}
    for c, t in PE.FXT.items():
        if t in FX.columns and FX[t].notna().any():
            rate[c] = FX[t].values
    den = np.vstack([rate['GBP'] * 100 if U[c][1] == 'GBp' else rate.get(U[c][1], np.full(len(idx), np.nan)) for c in cols])
    tov = Cr.values.T * Vo.values.T / 5 / den
    liq = pd.DataFrame(tov.T).rolling(26, min_periods=13).mean().values.T
    Lg = runpy.run_path('backtest/_long.py', run_name='long_build')
    P, cut = Lg['clean'](Pa.values.T.astype(float))
    dates = [str(d.date()) for d in idx]
    log(f"univers B : {len(cols)} sociétés, {len(dates)} semaines, {cut} séries coupées après un saut anormal")
    return dict(U=U, P=P, V=Vo.values.T.astype(float), liq=liq, cols=cols, dates=dates)


def sim(G, SEL, hold, stop, cost=.003):
    """sim30 de proba.py avec la durée et la protection en paramètres (stop None : aucune protection)."""
    retw, t0, T = G['retw'], G['t1997'], G['T']
    tr, R = [], []
    for t in range(t0, T - 1):
        s = np.array(SEL.get(t, []), dtype=int)
        r = 0.0
        if len(s):
            k = len(s)
            tr.append(dict(t0=t, i=s, px=np.ones(k), q=np.ones(k) / k))
            r -= cost
        keep = []
        for x in tr:
            px1 = x['px'] * (1 + retw[x['i'], t + 1])
            pnl = x['q'] * (px1 - x['px'])
            if stop is not None:
                hit = (x['q'] > 0) & (px1 <= 1 + stop)
                if hit.any():
                    r -= (x['q'][hit] * px1[hit] * cost).sum()
                    x['q'][hit] = 0.0
            r += pnl.sum()
            x['px'] = px1
            if t - x['t0'] + 1 >= hold:
                r -= (x['q'] * x['px']).sum() * cost
            else:
                keep.append(x)
        tr = keep
        R.append(r / hold)
    return np.array(R)


def family(D):
    """Avance hebdomadaire de chaque variante sur la société moyenne de son univers (2001-2026) : {réglage: série}."""
    dates, P, V, liq, cols, U = D['dates'], D['P'], D['V'], D['liq'], D['cols'], D['U']
    T = len(dates)
    t2001 = int(np.searchsorted(dates, '2001-01-01'))
    valid = np.isfinite(P).sum(1) >= 104
    out, wk = {}, pd.to_datetime(dates[t2001 + 1:T])
    for LIQ in LIQS:
        t0 = time.time()
        ever = np.nanmax(np.where(np.isfinite(liq), liq, 0), 1) >= LIQ
        ii = np.where(valid & ever)[0]
        G = PE.chain(P[ii], V[ii], dates, [cols[i] for i in ii], [U[cols[i]][0] for i in ii], np.nan_to_num(liq[ii]) >= LIQ)
        G['t1997'] = t2001
        G['retw'] = retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
        okn = G['okn']
        mk = np.array([np.mean(retw[okn[:, t - 1], t]) if t and okn[:, t - 1].sum() > 30 else 0.0 for t in range(T)])
        G['mkw'] = mk
        M = mk[t2001 + 1:T]
        base = None
        for n, mm, res in itertools.product(NS, MOMS, RESS):
            SEL = {t: list(G['pick'](t, n=n, momMin=mm, reserve=res, bondCap=2)) for t in range(t2001, T - 1)}
            if (n, mm, res) == (5, .6, 1):
                G['SEL'] = SEL
                base = G['sim30']()
            for hold, stop in itertools.product(HOLDS, STOPS):
                R = sim(G, SEL, hold, stop)
                if (n, mm, res, hold, stop) == (5, .6, 1, 26, -.30):
                    log(f"  contrôle : simulation paramétrée = sim30 de proba.py (écart maximal {np.abs(R - base).max():.1e})")
                out[(LIQ, hold, stop, n, mm, res)] = R - M
        log(f"  liquidité {LIQ / 1e6:.0f} M€ : {len(ii)} sociétés, {len(HOLDS) * len(STOPS) * len(NS) * len(MOMS) * len(RESS)} "
            f"variantes en {time.time() - t0:.0f} s")
        del G
        gc.collect()
    return out, wk


def sb_index(n, L, rng):
    """Indices du bootstrap stationnaire (Politis et Romano, 1994), blocs de longueur moyenne L."""
    idx = np.empty(n, int)
    i = int(rng.integers(n))
    new = rng.random(n) < 1 / L
    starts = rng.integers(n, size=n)
    for t in range(n):
        i = int(starts[t]) if (t == 0 or new[t]) else (i + 1) % n
        idx[t] = i
    return idx


def label(k):
    liq, hold, stop, n, mm, res = k
    return (f"{liq / 1e6:.0f} M€, {hold} sem., {'sans protection' if stop is None else f'protection {stop * 100:.0f} %'}, "
            f"{n} lignes, hausse ≥ {mm * 100:.0f} %, {'avec' if res else 'sans'} 📣")


def main():
    t00 = time.time()
    D = prepare()
    out, wk = family(D)
    keys = list(out)
    F = np.vstack([out[k] for k in keys])
    K, n = F.shape
    m = F.mean(1)
    ann = m * 52 * 100
    k0 = keys.index(LIVE)
    order = np.argsort(-m)
    log(f"\n{K} variantes, {n} semaines (2001-2026) ; avance sur la société moyenne de son univers, en points par an :")
    log(f"  médiane {np.median(ann):+.1f} ; 10 % {np.percentile(ann, 10):+.1f} ; 90 % {np.percentile(ann, 90):+.1f} ; "
        f"variantes devant la société moyenne : {np.mean(m > 0) * 100:.0f} %")
    log(f"  méthode en direct : {ann[k0]:+.1f} points par an, rang {int(np.where(order == k0)[0][0]) + 1} sur {K}")
    log("  les 5 meilleures : " + ' · '.join(f"{label(keys[k])} {ann[k]:+.1f}" for k in order[:5]))
    log("  les 3 moins bonnes : " + ' · '.join(f"{label(keys[k])} {ann[k]:+.1f}" for k in order[-3:]))
    log("  moyenne par réglage (sur toutes les autres combinaisons) :")
    show = (lambda v: f"{v / 1e6:.0f} M€", lambda v: f"{v} sem.", lambda v: 'aucune' if v is None else f"{v * 100:.0f} %",
            lambda v: f"{v} lignes", lambda v: f"{v * 100:.0f} %", lambda v: 'avec' if v else 'sans')
    for j, (name, vals) in enumerate((('liquidité', LIQS), ('durée', HOLDS), ('protection', STOPS), ('lignes', NS),
                                      ('hausse minimale', MOMS), ('place 📣', RESS))):
        cells = []
        for v in vals:
            sel = [i for i, k in enumerate(keys) if k[j] == v]
            cells.append(f"{show[j](v)} {ann[sel].mean():+.1f}")
        log(f"    {name} : " + ' · '.join(cells))

    for L in (26, 52):
        rng = np.random.default_rng(SEED + L)
        BM = np.empty((B, K))
        for b in range(B):
            BM[b] = F[:, sb_index(n, L, rng)].mean(1)
        d = BM - m
        sn = np.sqrt(n)
        p_live = np.mean(sn * d[:, k0] >= sn * m[k0])
        V = sn * m.max()
        p_rc = np.mean(sn * d.max(1) >= V)
        omega = sn * d.std(0)
        omega = np.where(omega > 0, omega, np.nan)
        A = np.sqrt(omega ** 2 / n * 2 * np.log(np.log(n)))
        g = np.where(m >= -A, m, 0.0)
        Tspa = max(np.nanmax(sn * m / omega), 0.0)
        Tb = np.maximum(np.nanmax(sn * (BM - g) / omega, 1), 0.0)
        p_spa = np.mean(Tb >= Tspa)
        bias = d.max(1).mean() * 52 * 100
        p_live_rc = np.mean(sn * d.max(1) >= sn * m[k0])
        log(f"\nBootstrap stationnaire, blocs moyens de {L} semaines, {B} tirages :")
        log(f"  1. méthode en direct seule ({ann[k0]:+.1f} points par an) : probabilité d'un hasard {p_live * 100:.1f} % (test ordinaire)")
        log(f"     même avance comparée au maximum des {K} variantes sans avance réelle : {p_live_rc * 100:.1f} %")
        log(f"  2. reality check de White, meilleure variante ({label(keys[order[0]])}, {ann[order[0]]:+.1f}) : "
            f"{p_rc * 100:.1f} %")
        log(f"  3. test SPA de Hansen : {p_spa * 100:.1f} %")
        log(f"  4. biais de la fouille : la meilleure de {K} variantes sans avance réelle afficherait en moyenne {bias:+.1f} points par an")
    log(f"\nterminé en {time.time() - t00:.0f} s")


if __name__ == '__main__':
    main()
