"""Nouveautés ProRealCode depuis le 08/11/2026 (02/01/2027, François : « Analyser la bibliothèque de prorealcode et voir s'il y a
des indicateurs à ajouter »).

La bibliothèque (1 422 codes) a déjà été passée en revue les 23/10, 03/11 et 08/11/2026. Les codes publiés depuis sont surtout de
la structure de marché en séance (order blocks, fair value gaps, CHoCH, balayages de liquidité), des outils de séance (opening range,
kill zones), des variantes de RSI, de MACD et de moyennes, et des figures (triangles, harmoniques, Fibonacci) : familles déjà
testées sans effet, ou hors sujet pour des lignes gardées 6 mois. Trois codes apportent une idée nouvelle, testée ici sur l'univers B
(cours gratuits, 3 M€ échangés par jour, comme momentum_absolu.py), tout fixé avant le calcul :

1. Régularité de la hausse : « Permutation Entropy Meter » (Bandt et Pompe 2002 : ordre du chemin des cours) et variance ratio de
   Lo et MacKinlay (1988 : hausse qui se prolonge ou qui revient en arrière), avec la mesure la plus proche de la littérature, la
   hausse « par petites touches » (information discreteness, Da, Gurun et Warachka 2014). Chaque semaine, parmi les sociétés de la
   zone du 🎯 (en tendance, au moins +30 % sur 12 mois), rendement des 26 semaines suivantes du tiers le plus régulier moins celui du
   tiers le moins régulier, par période ; puis la sélection avec le tiers le plus régulier en priorité, juste après 🔊 et 📣, face à la
   sélection actuelle (mêmes tranches, protection −30 %, 0,3 % par sens).
2. Volatilité visée (« Volatility control » ; Moreira et Muir 2017, Barroso et Santa-Clara 2015 pour le momentum) : exposition de la
   méthode = volatilité visée / volatilité des 26 dernières semaines, plafonnée à 100 % (pas d'effet de levier en PEA), le reste en
   liquidités (0 % dans le PEA, ou Euribor) ; 0,3 % de frais sur la part vendue ou rachetée ; visées 15, 20 et 25 %.
Plan figé (14/12/2026) : aucune règle ne change avant le 31/12/2028 ; une règle nouvelle devra battre la méthode sans elle dans
chaque période avec t ≥ 3. Résultats documentés seulement.
Lancé par « Recherche (à la demande) » (script prorealcode_janvier.py), Yahoo seulement.
"""
import time

import numpy as np
import pandas as pd

import biais_fouille as BF
import performance_sans_eodhd as PE
import proba as PB

log = PB.log
LIQ, HOLD, STOP, COST = 3e6, 26, -.30, .003
VALID = (0, 2, 3, 4, 5, 7)  # codes des 6 ordres possibles de trois clôtures (4 × (a<b) + 2 × (b<c) + (a<c))


def build(D, t2001):
    """Univers B à 3 M€ (comme momentum_absolu.main)."""
    U, P, V, liq, cols, dates = D['U'], D['P'], D['V'], D['liq'], D['cols'], D['dates']
    valid = np.isfinite(P).sum(1) >= 104
    ever = np.nanmax(np.where(np.isfinite(liq), liq, 0), 1) >= LIQ
    ii = np.where(valid & ever)[0]
    G = PE.chain(P[ii], V[ii], dates, [cols[i] for i in ii], [U[cols[i]][0] for i in ii], np.nan_to_num(liq[ii]) >= LIQ)
    G['t1997'] = t2001
    G['retw'] = retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
    okn, T = G['okn'], G['T']
    G['mkw'] = np.array([np.mean(retw[okn[:, t - 1], t]) if t and okn[:, t - 1].sum() > 30 else 0.0 for t in range(T)])
    return G


def measures(r1, T, t_from):
    """Par société et par semaine :
    ID : hausse par petites touches (Da, Gurun, Warachka) sur les semaines t−51 à t−4, signe de la hausse × (part des semaines en
         baisse − part en hausse) ; plus bas = plus régulier ;
    PEN : entropie de permutation d'ordre 3 des 52 dernières clôtures, ramenée entre 0 et 1 ; plus bas = chemin plus ordonné ;
    VR : variance ratio VR(4) des 104 dernières semaines ; au-dessus de 1 = la hausse se prolonge.
    NaN quand moins de 80 % des semaines de la fenêtre ont un cours."""
    N = r1.shape[0]
    fin = np.isfinite(r1)
    lr = np.log1p(np.clip(np.nan_to_num(r1), -.95, 3.0))
    lp = np.cumsum(lr, axis=1)
    ID, PEN, VR = (np.full((N, T), np.nan) for _ in range(3))
    for t in range(max(t_from, 104), T):
        f48 = fin[:, t - 51:t - 3]
        w = lr[:, t - 51:t - 3]
        n48 = f48.sum(1)
        ok = n48 >= .8 * 48
        pos, neg = ((w > 0) & f48).sum(1) / np.maximum(n48, 1), ((w < 0) & f48).sum(1) / np.maximum(n48, 1)
        ID[ok, t] = (np.sign(w.sum(1)) * (neg - pos))[ok]
        ok52 = fin[:, t - 51:t + 1].sum(1) >= .8 * 52
        L = lp[:, t - 51:t + 1]
        code = 4 * (L[:, :-2] < L[:, 1:-1]) + 2 * (L[:, 1:-1] < L[:, 2:]) + (L[:, :-2] < L[:, 2:])
        cnt = np.stack([(code == k).sum(1) for k in VALID], 1).astype(float)
        p = cnt / np.maximum(cnt.sum(1, keepdims=True), 1)
        H = -(np.where(p > 0, p * np.log(np.where(p > 0, p, 1)), 0.0)).sum(1) / np.log(6)
        PEN[ok52, t] = H[ok52]
        ok104 = fin[:, t - 103:t + 1].sum(1) >= .8 * 104
        x = lr[:, t - 103:t + 1]
        s4 = x[:, 3:] + x[:, 2:-1] + x[:, 1:-2] + x[:, :-3]
        v1 = x.var(1)
        VR[ok104 & (v1 > 0), t] = (s4.var(1) / (4 * np.where(v1 > 0, v1, 1)))[ok104 & (v1 > 0)]
    return {'ID': (ID, -1), 'PEN': (PEN, -1), 'VR': (VR, +1)}


def make_pick(G, pref=None, perSec=2, reserve=1, n=5, bondCap=2):
    """pick() de survivant_regles.make_pick avec les réglages actuels, plus une clé de priorité pref (N × T, plus haut = d'abord),
    placée juste après 🔊 et 📣 dans l'ordre ; pref=None redonne la sélection actuelle."""
    okn, mpn, v52, mom, trend, s26 = (G[k] for k in ('okn', 'mpn', 'v52', 'mom', 'trend', 's26'))
    bp8, wait, dem, hot, note, secs, N = (G[k] for k in ('bp8', 'wait', 'dem', 'hot', 'note', 'secs', 'N'))

    def take(q, out, seen, m, cap):
        for i in q:
            if len(out) >= m:
                break
            if i in out or seen.get(secs[i], 0) >= cap:
                continue
            seen[secs[i]] = seen.get(secs[i], 0) + 1
            out.append(i)

    def pick(t):
        ok = okn[:, t] & ~(mpn[:, t] < 1 / 3) & (mom[:, t] <= 2) & ~(v52[:, t] >= .8)
        strong, mid, bump = trend[:, t] & (s26[:, t] >= .41), trend[:, t] & (s26[:, t] >= .14), bp8[:, t]
        t0 = ok & strong & (mom[:, t] >= .6)
        t1 = ok & mid & (mom[:, t] >= .3) & ~t0
        promo = t1 & bump & ~wait[:, t]
        tier0, tier1 = t0 | promo, t1 & ~promo
        pri = 2 * hot[:, t] + bump

        def order(M):
            idx = np.where(M)[0]
            pk = -pref[idx, t] if pref is not None else np.zeros(len(idx))
            keys = (-np.nan_to_num(s26[idx, t]), -np.nan_to_num(note[idx, t]), wait[idx, t], pk, -pri[idx])
            return idx[np.lexsort(keys)]
        out, seen = [], {}
        q = order(tier0).tolist() + order(tier1).tolist()
        for cap in (perSec, perSec + 1):
            take(q, out, seen, n - reserve, cap)
        if reserve:
            dm = ok & dem[:, t] & ~np.isin(np.arange(N), out)
            for i in order(dm):
                if len(out) >= n:
                    break
                if seen.get(secs[i], 0) >= bondCap:
                    continue
                seen[secs[i]] = seen.get(secs[i], 0) + 1
                out.append(i)
            for i in q:
                if len(out) >= n:
                    break
                if i not in out and seen.get(secs[i], 0) < perSec + 1:
                    seen[secs[i]] = seen.get(secs[i], 0) + 1
                    out.append(i)
        return out
    return pick


def tstat(d):
    blk = np.array([d[k:k + 26].sum() for k in range(0, len(d) - 25, 26)])
    sd = blk.std(ddof=1) if len(blk) > 3 else 0.0
    return blk.mean() / (sd / np.sqrt(len(blk))) if sd > 0 else np.nan


def cagr(x):
    return np.prod(1 + x) ** (52 / len(x)) - 1 if len(x) else np.nan


def main():
    t00 = time.time()
    D = BF.prepare()
    dates = D['dates']
    T = len(dates)
    idx = pd.to_datetime(dates)
    t2001 = int(np.searchsorted(dates, '2001-01-01'))
    yrs = np.array([int(d[:4]) for d in dates])
    t09, t18 = int(np.searchsorted(yrs, 2009)), int(np.searchsorted(yrs, 2018))
    ERAS = [('2001-2008', t2001, t09), ('2009-2017', t09, t18), ('2018-2026', t18, T - 1)]
    rf = PE.euribor(idx)
    rfa = rf if rf is not None else np.zeros(T)
    G = build(D, t2001)
    retw, okn, mk, N = G['retw'], G['okn'], G['mkw'], G['N']
    SEL = {t: list(G['pick'](t, n=5, momMin=.6, reserve=1, bondCap=2)) for t in range(t2001, T - 1)}
    G['SEL'] = SEL
    R0 = np.asarray(G['sim30']())
    base = make_pick(G)
    diff = sum(sorted(base(t)) != sorted(SEL[t]) for t in range(t2001, T - 1))
    log(f"univers B à 3 M€ : {N} sociétés liquides à un moment ; contrôle : sélection recopiée = sélection en direct ({diff} "
        f"semaines différentes) ; méthode {cagr(R0) * 100:+.1f} % par an sur 2001-2026")

    # ---------- 1. régularité de la hausse ----------
    M = measures(G['r1'], T, t2001 - 60)
    L = np.concatenate([np.zeros((N, 1)), np.cumsum(np.log1p(retw), axis=1)], 1)
    Lm = np.concatenate([[0.0], np.cumsum(np.log1p(mk))])
    fwd = np.full((N, T), np.nan)
    fwd[:, :T - HOLD] = np.expm1(L[:, HOLD + 1:T + 1] - L[:, 1:T - HOLD + 1])
    fm = np.full(T, np.nan)
    fm[:T - HOLD] = np.expm1(Lm[HOLD + 1:T + 1] - Lm[1:T - HOLD + 1])
    zone = okn & G['trend'] & (G['mom'] >= .3) & (G['mom'] <= 2) & ~(G['mpn'] < 1 / 3) & ~(G['v52'] >= .8)
    weeks = np.arange(t2001, T - HOLD)
    log(f"\n1. Régularité de la hausse, zone du 🎯 (en tendance, +30 % à +200 % sur 12 mois) : {np.mean(zone[:, weeks].sum(0)):.0f} "
        f"sociétés par semaine en moyenne ; rendement des 26 semaines suivantes, tiers le plus régulier − tiers le moins régulier, "
        f"en points (t sur des semaines espacées de 26)")
    prefs = {}
    for name, (A, sgn) in M.items():
        sp, zex, cov = np.full(T, np.nan), np.full(T, np.nan), []
        pref = np.ones((N, T))
        for t in range(t2001, T - 1):
            z = np.flatnonzero(zone[:, t] & np.isfinite(A[:, t]))
            cov.append(len(z) / max(zone[:, t].sum(), 1))
            if len(z) < 9:
                continue
            s = sgn * A[z, t]
            lo, hi = np.quantile(s, [1 / 3, 2 / 3])
            pref[z[s >= hi], t], pref[z[s <= lo], t] = 2, 0
            if t < T - HOLD:
                sp[t] = np.nanmean(fwd[z[s >= hi], t]) - np.nanmean(fwd[z[s <= lo], t])
                zex[t] = np.nanmean(fwd[z, t]) - fm[t]
        prefs[name] = pref
        per = []
        for el, a, b in ERAS:
            v = sp[a:min(b, T - HOLD)]
            ts = [np.nanmean(v[o::26]) / (np.nanstd(v[o::26], ddof=1) / np.sqrt(np.isfinite(v[o::26]).sum()))
                  for o in range(26) if np.isfinite(v[o::26]).sum() > 3]
            per.append(f"{el} {np.nanmean(v) * 100:+.1f} (t {np.mean(ts):.1f})")
        allv = sp[t2001:T - HOLD]
        tall = [np.nanmean(allv[o::26]) / (np.nanstd(allv[o::26], ddof=1) / np.sqrt(np.isfinite(allv[o::26]).sum()))
                for o in range(26)]
        log(f"  {name:<4} {np.nanmean(allv) * 100:+.1f} points (t {np.mean(tall):.1f}) : {' · '.join(per)} ; mesure disponible pour "
            f"{np.mean(cov) * 100:.0f} % de la zone")
    zall = zex[t2001:T - HOLD]
    log(f"  repère : zone du 🎯 entière face à la société moyenne {np.nanmean(zall) * 100:+.1f} points par 26 semaines")
    c = pd.DataFrame({k: v[0][zone].ravel() for k, v in M.items()}).corr(method='spearman')
    log(f"  corrélations de rang dans la zone : ID–PEN {c.loc['ID', 'PEN']:+.2f}, ID–VR {c.loc['ID', 'VR']:+.2f}, "
        f"PEN–VR {c.loc['PEN', 'VR']:+.2f}")

    log("\n  sélection avec le tiers le plus régulier en priorité (juste après 🔊 et 📣), face à la sélection actuelle :")
    for name, pref in prefs.items():
        pk = make_pick(G, pref)
        S2 = {t: pk(t) for t in range(t2001, T - 1)}
        same = np.mean([len(set(S2[t]) & set(SEL[t])) / max(len(SEL[t]), 1) for t in range(t2001, T - 1)])
        G['SEL'] = S2
        R2 = np.asarray(G['sim30']())
        G['SEL'] = SEL
        d = R2 - R0
        per = ' / '.join(f"{(cagr(R2[a - t2001:b - t2001]) - cagr(R0[a - t2001:b - t2001])) * 100:+.1f}" for _, a, b in ERAS)
        _, _, _, dd2 = PE.stats(R2, rfa[t2001 + 1:T])
        log(f"    {name:<4} {cagr(R2) * 100:+.1f} % par an ({(cagr(R2) - cagr(R0)) * 100:+.1f} point ; {per} ; t {tstat(d):.1f}), "
            f"pire baisse {dd2 * 100:.0f} %, {same * 100:.0f} % des choix en commun")

    # ---------- 2. volatilité visée ----------
    rfw = rfa[t2001 + 1:T]
    cg0, vol0, sh0, dd0 = PE.stats(R0, rfw)
    log(f"\n2. Volatilité visée (exposition = visée / volatilité des 26 dernières semaines de la méthode, plafond 100 %, "
        f"0,3 % de frais sur la part échangée). Méthode : {cg0 * 100:+.1f} % par an, volatilité {vol0 * 100:.0f} %, Sharpe "
        f"{sh0:.2f}, pire baisse {dd0 * 100:.0f} %")
    for tgt in (.15, .20, .25):
        e = np.ones(len(R0))
        for j in range(26, len(R0)):
            s = R0[j - 26:j].std(ddof=1) * np.sqrt(52)
            e[j] = min(1.0, tgt / s) if s > 0 else 1.0
        turn = np.abs(np.diff(np.r_[1.0, e]))
        for cash, rc in (('liquidités à 0 %', np.zeros(len(R0))), ('Euribor', rfw)):
            x = e * R0 + (1 - e) * rc - COST * turn
            cg, vol, sh, dd = PE.stats(x, rfw)
            per = ' / '.join(f"{(cagr(x[a - t2001:b - t2001]) - cagr(R0[a - t2001:b - t2001])) * 100:+.1f}" for _, a, b in ERAS)
            log(f"  visée {tgt * 100:.0f} %, {cash:<16} {cg * 100:+.1f} % par an ({(cg - cg0) * 100:+.1f} ; {per} ; t "
                f"{tstat(x - R0):.1f}), volatilité {vol * 100:.0f} %, Sharpe {sh:.2f}, pire baisse {dd * 100:.0f} %, exposition "
                f"moyenne {e.mean() * 100:.0f} %")
    log(f"\nterminé en {time.time() - t00:.0f} s")


if __name__ == '__main__':
    main()
