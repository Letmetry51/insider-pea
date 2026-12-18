"""Momentum absolu de Gary Antonacci appliqué à la méthode (18/12/2026). Réponse de G. Antonacci, auteur de « Dual Momentum
Investing », à la question de François : « Si la notion de momentum absolu n'apportait aucune valeur ajoutée, elle n'y figurerait
pas. Plusieurs études répondent à vos questions. »

La règle (G. Antonacci, « Absolute Momentum: A Simple Rule-Based Strategy and Universal Trend-Following Overlay », SSRN 2244633,
2013, données 1973-2012) : chaque fin de mois, rester sur l'actif risqué si son rendement des 12 derniers mois dépasse celui des
bons du Trésor, sinon passer aux bons du Trésor ; 0,2 % de frais par bascule. Dans l'article, elle relève le ratio de Sharpe et
réduit la pire baisse de chaque classe d'actifs (portefeuille 60/40 : Sharpe 0,47 → 0,72, pire baisse −29,3 % → −13,4 %).

Appliqué ici, tout fixé avant le calcul :
- univers B sur cours gratuits (comme performance_sans_eodhd.py et biais_fouille.py) : sociétés du catalogue éligibles au PEA,
  liquidité connue à la date (3 M€ échangés par jour, seuil du 🎯), 2001-2026 ; il manque les sociétés disparues ;
- marché = société moyenne liquide à la date, dividendes compris (la référence de l'outil) ; taux sans risque = Euribor 3 mois
  (BCE) ; signal = rendement du marché sur 52 semaines − Euribor des mêmes 52 semaines, lu la dernière semaine de chaque mois et
  gardé jusqu'au mois suivant ;
- méthode : 4 🎯 + 1 📣 chaque semaine, 26 semaines, protection −30 %, 0,3 % par sens (sim30) ;
- variantes : (1) pause des achats : pas de nouvelle tranche quand le signal est négatif, les lignes en cours vont à leur terme ;
  (2) surcouche d'Antonacci : signal négatif → tout le portefeuille vendu, liquidités, puis le portefeuille de la méthode racheté
  d'un coup au retour du signal (0,3 % à chaque bascule) ; (3) sortie complète puis rachat par tranches, comme la méthode achète ;
  les liquidités rapportent 0 % (PEA), ou l'Euribor (compte-titres) pour (2) ;
- repère : la société moyenne elle-même, avec et sans la règle (Antonacci sur le marché européen).
Mesures : rendement par an, volatilité, Sharpe (Euribor), pire baisse, par période (2001-2008, 2009-2017, 2018-2026) ; écart à
la méthode en points par an, t sur des blocs de 26 semaines ; part des semaines hors marché, nombre de sorties.
Plan figé (14/12/2026) : aucune règle ne change avant le 31/12/2028, quel que soit le résultat ; il est documenté.
Lancé par « Recherche (à la demande) » (script momentum_absolu.py), Yahoo et BCE seulement.
"""
import time

import numpy as np
import pandas as pd

import biais_fouille as BF
import performance_sans_eodhd as PE
import proba as PB

log = PB.log
LIQ, HOLD, STOP, COST, SWITCH = 3e6, 26, -.30, .003, .003


def tranches(G, SEL, off, exits, rf):
    """sim30 (proba.py) avec le signal : off[t] vrai → pas de nouvelle tranche ; exits → tout vendu la semaine où le signal devient
    négatif ; rf : rendement hebdomadaire des liquidités (None : 0 %). Les liquidités : tranches vides et lignes sorties par la
    protection, jusqu'au terme de leur tranche."""
    retw, t0, T = G['retw'], G['t1997'], G['T']
    tr, R = [], []
    for t in range(t0, T - 1):
        r = 0.0
        if exits and off[t] and not off[t - 1] and tr:
            r -= sum((x['q'] * x['px']).sum() for x in tr) * COST
            tr = []
        s = [] if off[t] else list(SEL.get(t, []))
        if s:
            k = len(s)
            tr.append(dict(t0=t, i=np.array(s, dtype=int), px=np.ones(k), q=np.ones(k) / k, c=0.0))
            r -= COST
        if rf is not None:
            r += rf[t + 1] * ((HOLD - len(tr)) + sum(x['c'] for x in tr))
        keep = []
        for x in tr:
            px1 = x['px'] * (1 + retw[x['i'], t + 1])
            pnl = x['q'] * (px1 - x['px'])
            hit = (x['q'] > 0) & (px1 <= 1 + STOP)
            if hit.any():
                r -= (x['q'][hit] * px1[hit] * COST).sum()
                x['c'] += (x['q'][hit] * px1[hit]).sum()
                x['q'][hit] = 0.0
            r += pnl.sum()
            x['px'] = px1
            if t - x['t0'] + 1 >= HOLD:
                r -= (x['q'] * x['px']).sum() * COST
            else:
                keep.append(x)
        tr = keep
        R.append(r / HOLD)
    return np.array(R)


def overlay(R, on, rf, cost):
    """Surcouche d'Antonacci sur une série hebdomadaire : rendement de la série quand le signal est positif, liquidités sinon,
    frais à chaque bascule (vente puis rachat)."""
    x = np.where(on, R, 0.0 if rf is None else rf)
    sw = np.flatnonzero(np.diff(on.astype(int)) != 0) + 1
    x[sw] -= cost
    if not on[0]:
        x[0] -= cost
    return x


def main():
    t00 = time.time()
    D = BF.prepare()
    U, P, V, liq, cols, dates = D['U'], D['P'], D['V'], D['liq'], D['cols'], D['dates']
    T = len(dates)
    idx = pd.to_datetime(dates)
    t2001 = int(np.searchsorted(dates, '2001-01-01'))
    yrs = np.array([int(d[:4]) for d in dates])
    ERAS = [('2001-2008', t2001, int(np.searchsorted(yrs, 2009))), ('2009-2017', int(np.searchsorted(yrs, 2009)),
            int(np.searchsorted(yrs, 2018))), ('2018-2026', int(np.searchsorted(yrs, 2018)), T - 1)]
    rf = PE.euribor(idx)
    rfa = rf if rf is not None else np.zeros(T)

    valid = np.isfinite(P).sum(1) >= 104
    ever = np.nanmax(np.where(np.isfinite(liq), liq, 0), 1) >= LIQ
    ii = np.where(valid & ever)[0]
    G = PE.chain(P[ii], V[ii], dates, [cols[i] for i in ii], [U[cols[i]][0] for i in ii], np.nan_to_num(liq[ii]) >= LIQ)
    G['t1997'] = t2001
    G['retw'] = retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
    okn = G['okn']
    mk = np.array([np.mean(retw[okn[:, t - 1], t]) if t and okn[:, t - 1].sum() > 30 else 0.0 for t in range(T)])
    G['mkw'] = mk
    SEL = {t: list(G['pick'](t, n=5, momMin=.6, reserve=1, bondCap=2)) for t in range(t2001, T - 1)}
    G['SEL'] = SEL
    R0 = G['sim30']()
    chk = tranches(G, SEL, np.zeros(T, bool), False, None)
    log(f"univers B à 3 M€ : {len(ii)} sociétés liquides à un moment ; contrôle : simulation = sim30 (écart maximal "
        f"{np.abs(chk - R0).max():.1e})")

    # signal mensuel d'Antonacci : marché sur 52 semaines − Euribor des mêmes 52 semaines, lu la dernière semaine du mois
    lm, lr = np.concatenate([[0.0], np.cumsum(np.log1p(mk))]), np.concatenate([[0.0], np.cumsum(np.log1p(rfa))])
    ex52 = np.full(T, np.nan)
    ex52[52:] = np.expm1(lm[53:] - lm[1:-52]) - np.expm1(lr[53:] - lr[1:-52])
    month_end = np.r_[idx[1:].month != idx[:-1].month, True]
    off = np.zeros(T, bool)
    cur = False
    for t in range(T):
        if month_end[t] and np.isfinite(ex52[t]):
            cur = bool(ex52[t] < 0)
        off[t] = cur
    on = ~off[t2001:T - 1]  # décision de la semaine t pour le rendement de t à t + 1
    rfw = rfa[t2001 + 1:T]
    n_out = np.flatnonzero(np.diff(on.astype(int)) == -1).size + (0 if on[0] else 1)
    log(f"signal : marché sous l'Euribor sur 52 semaines {np.mean(~on) * 100:.0f} % des semaines de 2001-2026 "
        f"({' · '.join(f'{el} {np.mean(~on[a - t2001:b - t2001]) * 100:.0f} %' for el, a, b in ERAS)}), {n_out} sorties ; "
        f"périodes hors marché : " + ', '.join(
            f"{dates[t2001 + a][:7]} → {dates[t2001 + b][:7]}" for a, b in _runs(~on)))

    M = mk[t2001 + 1:T]
    # (libellé, série, écart affiché face à la méthode) ; une bascule = une vente ou un rachat de tout le portefeuille
    rows = [('société moyenne, achat-conservation', M, False),
            ('société moyenne + momentum absolu (liquidités 0 %)', overlay(M, on, None, .002), False),
            ('société moyenne + momentum absolu (Euribor)', overlay(M, on, rfw, .002), False),
            ('méthode (en direct)', R0, False),
            ('(1) pause des achats', tranches(G, SEL, off, False, None), True),
            ('(2) surcouche d\'Antonacci (liquidités 0 %)', overlay(R0, on, None, SWITCH), True),
            ('(2 bis) surcouche d\'Antonacci (Euribor)', overlay(R0, on, rfw, SWITCH), True),
            ('(3) sortie complète, rachat par tranches', tranches(G, SEL, off, True, None), True)]

    def tstat(d):
        blk = np.array([d[k:k + 26].sum() for k in range(0, len(d) - 25, 26)])
        sd = blk.std(ddof=1) if len(blk) > 3 else 0.0
        return blk.mean() / (sd / np.sqrt(len(blk))) if sd > 0 else np.nan

    def cell(x, a, b):
        cg, vol, sh, dd = PE.stats(x[a:b], rfw[a:b])
        return f"{cg * 100:+.1f} %/an, vol {vol * 100:.0f} %, Sharpe {sh:.2f}, pire baisse {dd * 100:.0f} %"

    log("\nRendement par an, volatilité, Sharpe (Euribor), pire baisse ; écart à la méthode en points par an (t, blocs de 26 semaines)")
    n = len(R0)
    for lab, x, gap in rows:
        log(f"\n  {lab}")
        for el, a0, b0 in [('2001-2026', 0, n)] + [(el, a - t2001, b - t2001) for el, a, b in ERAS]:
            d = (x - R0)[a0:b0]
            log(f"    {el} : {cell(x, a0, b0)}" + (f" ; écart {d.mean() * 5200:+.1f} (t {tstat(d):.1f})" if gap else ''))
    log(f"\nterminé en {time.time() - t00:.0f} s")


def _runs(mask):
    """Périodes consécutives où mask est vrai : [(début, fin)]."""
    out, a = [], None
    for k, v in enumerate(mask):
        if v and a is None:
            a = k
        if not v and a is not None:
            out.append((a, k - 1))
            a = None
    if a is not None:
        out.append((a, len(mask) - 1))
    return out


if __name__ == '__main__':
    main()
