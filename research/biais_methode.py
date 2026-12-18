"""Biais de la méthode (18/12/2026, François : « Vérifier que dans notre méthode il n'y ait pas de biais de confirmation ou
autres biais »).

Deux mesures, tout fixé avant le calcul, sur l'univers B (cours gratuits, comme momentum_absolu.py : sociétés du catalogue
éligibles au PEA, liquidité connue à la date, 3 M€ échangés par jour, seuil du 🎯 ; il manque les sociétés disparues) :

1. Le bilan fixé d'avance du 31/12/2028 peut-il trancher ? Sa règle (tools/bilan_registre.py : simulate, growth, decide) est
   rejouée telle quelle sur chaque fenêtre de 2 ans (104 semaines, départ toutes les 4 semaines, 2001-2026) : tranches de 1/26,
   protection −30 %, 0,3 % par sens ; société moyenne et fonds (iShares STOXX Europe 600, EXSA, dividendes compris, depuis 2005)
   dans les mêmes tranches, sans frais ni protection. Sélections rejouées :
   - la méthode (4 🎯 + 1 📣) et le momentum simple (5 plus fortes hausses sur 12 mois en tendance, sans autre règle :
     survivant_regles.make_pick(plain=True)) ;
   - 50 sélections tirées au hasard chaque semaine parmi les sociétés investissables : aucun savoir-faire.
   Part des fenêtres « devant les deux » et « entre les deux » (on continue), « derrière les deux » (retour au cœur ou au fonds) ;
   et « on continue » face à la seule société moyenne. Depuis l'amendement du 18/12/2026 (décision de François après ce
   calcul), bilan_registre.decide applique cette seconde règle ; la règle du 14/12/2026 est rejouée à partir d'une copie
   (decide_14_12).
   Écart-type sur 2 ans des écarts méthode − société moyenne et méthode − momentum simple : l'avantage qu'un bilan de 2 ans
   distingue du hasard est d'environ deux écarts-types.
2. Nettoyage des cours gratuits : backtest/_long.py coupe chaque série avant son dernier saut de plus de ×2,5 ou de −65 % en une
   semaine (regroupements mal ajustés), ce qui efface aussi les vrais effondrements et les vraies envolées. Variante : seuls les
   pics isolés d'une semaine sont retirés (survivant_eodhd.despike, comme l'univers C sans biais du survivant), rendements
   bornés à −95 % / +300 % dans les deux cas. Méthode et société moyenne dans les deux cas, par période ; séries coupées (dernier
   saut à la baisse, à la hausse) ; lignes de la méthode qui traversent un saut effacé et leur résultat.
Plan figé (14/12/2026) : aucune règle ne change avant le 31/12/2028, quel que soit le résultat ; il est documenté.
Lancé par « Recherche (à la demande) » (script biais_methode.py), Yahoo seulement.
"""
import datetime as dt
import os
import runpy
import sys
import time

import numpy as np
import pandas as pd

import biais_fouille as BF
import performance_sans_eodhd as PE
import proba as PB
import survivant_eodhd as SE
import survivant_regles as SR

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools'))
import bilan_registre as BR  # noqa: E402

log = PB.log
LIQ, HOLD, STOP, COST = 3e6, 26, -.30, .003
W2, STEP, K, SEED = 104, 4, 50, 20261218
RAW = {}
_run_path = runpy.run_path


def _run_path_raw(path, *a, **k):
    """Comme runpy.run_path ; pour backtest/_long.py, garde une copie des cours avant son nettoyage (variante de la mesure 2)."""
    d = _run_path(path, *a, **k)
    if str(path).endswith('_long.py'):
        c0 = d['clean']

        def clean(P):
            RAW['P'] = np.array(P, dtype=float)
            return c0(P)
        d['clean'] = clean
    return d


def decide_14_12(m, b1, b2):
    """Règle du bilan telle que fixée le 14/12/2026 (bilan_registre.decide jusqu'à l'amendement du 18/12/2026)."""
    if m > max(b1, b2):
        return "devant"
    if m < min(b1, b2):
        return "derrière"
    return "entre"


def contrib(retw, sel, T, stop=STOP, cost=COST):
    """Apport de chaque tranche (ligne : semaine d'entrée t0) à chaque semaine t0 + h, h = 1..26, avant division par 26 :
    mêmes comptes que bilan_registre.simulate (frais d'entrée, protection à la clôture de la semaine, frais de sortie)."""
    C = np.zeros((T, HOLD + 1))
    for t0, ids in sel.items():
        ids = np.asarray(ids, dtype=int)
        H = min(HOLD, T - 1 - t0)
        if not len(ids) or H < 1:
            continue
        k = len(ids)
        cum = np.cumprod(1 + retw[ids, t0 + 1:t0 + 1 + H], axis=1)
        prev = np.hstack([np.ones((k, 1)), cum[:, :-1]])
        if stop is None:
            first = np.full(k, H + 1)
        else:
            hit = cum <= 1 + stop
            first = np.where(hit.any(1), hit.argmax(1) + 1, H + 1)
        live = np.arange(1, H + 1)[None, :] <= first[:, None]
        C[t0, 1:H + 1] += np.where(live, cum - prev, 0.0).sum(0) / k
        C[t0, 1] -= cost
        for i in np.flatnonzero(first <= H):
            C[t0, first[i]] -= cum[i, first[i] - 1] / k * cost
        if H == HOLD:
            C[t0, HOLD] -= cum[first > HOLD, HOLD - 1].sum() / k * cost
    return C


def ann(C, s, e):
    """Rendement par an du bilan sur la fenêtre : tranches entrées de s à e, semaines notées de s + 1 à e (growth)."""
    R = np.zeros(e - s)
    for h in range(1, HOLD + 1):
        if s + h > e:
            break
        R[h - 1:] += C[s:e - h + 1, h]
    return np.prod(1 + R / HOLD) ** (52 / (e - s)) - 1


def check_bilan(retw, sel, T, s, e):
    """Écart entre ann() et le code même du bilan (bilan_registre.simulate puis growth), sur des vendredis fictifs."""
    d0 = dt.date(1990, 1, 5)
    day = [d0 + dt.timedelta(days=7 * t) for t in range(T)]
    tr = [(day[t], list(sel[t])) for t in range(s, e + 1) if t in sel]
    R = BR.simulate(tr, lambda i, d: retw[i, (d - d0).days // 7], day[e])
    _, a, _ = BR.growth(R, day[s + 1], day[e])
    return abs(a - ann(contrib(retw, sel, T), s, e))


def build(D, P, t2001):
    """Univers B à 3 M€ à partir des cours P (comme momentum_absolu.main)."""
    U, V, liq, cols, dates = D['U'], D['V'], D['liq'], D['cols'], D['dates']
    valid = np.isfinite(P).sum(1) >= 104
    ever = np.nanmax(np.where(np.isfinite(liq), liq, 0), 1) >= LIQ
    ii = np.where(valid & ever)[0]
    G = PE.chain(P[ii], V[ii], dates, [cols[i] for i in ii], [U[cols[i]][0] for i in ii], np.nan_to_num(liq[ii]) >= LIQ)
    G['t1997'] = t2001
    G['retw'] = retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
    okn, T = G['okn'], G['T']
    G['mkw'] = np.array([np.mean(retw[okn[:, t - 1], t]) if t and okn[:, t - 1].sum() > 30 else 0.0 for t in range(T)])
    G['ii'] = ii
    return G


def cagr(x):
    return np.prod(1 + x) ** (52 / len(x)) - 1 if len(x) else np.nan


def tstat(d):
    blk = np.array([d[k:k + 26].sum() for k in range(0, len(d) - 25, 26)])
    sd = blk.std(ddof=1) if len(blk) > 3 else 0.0
    return blk.mean() / (sd / np.sqrt(len(blk))) if sd > 0 else np.nan


def jumps(P):
    """Sauts anormaux de chaque série au sens de _long.clean (×2,5 ou −65 % d'une cotation à la suivante) : [(semaine, rapport)]."""
    out = []
    for i in range(P.shape[0]):
        p = P[i]
        ok = np.where(np.isfinite(p) & (p > 0))[0]
        if len(ok) < 2:
            out.append([])
            continue
        q = p[ok[1:]] / p[ok[:-1]]
        out.append([(int(ok[b + 1]), float(q[b])) for b in np.where((q > 2.5) | (q < 0.35))[0]])
    return out


def main():
    t00 = time.time()
    runpy.run_path = _run_path_raw
    try:
        D = BF.prepare()
    finally:
        runpy.run_path = _run_path
    P1, dates = D['P'], D['dates']
    T = len(dates)
    t2001 = int(np.searchsorted(dates, '2001-01-01'))
    yrs = np.array([int(d[:4]) for d in dates])
    t09, t18 = int(np.searchsorted(yrs, 2009)), int(np.searchsorted(yrs, 2018))
    ERAS = [('2001-2008', t2001, t09), ('2009-2017', t09, t18), ('2018-2026', t18, T - 1)]

    # ---------- mesure 1 : le bilan de 2028 rejoué sur toutes les fenêtres de 2 ans ----------
    G = build(D, P1, t2001)
    retw, okn, mk = G['retw'], G['okn'], G['mkw']
    SEL = {t: list(G['pick'](t, n=5, momMin=.6, reserve=1, bondCap=2)) for t in range(t2001, T - 1)}
    G['SEL'] = SEL
    R0 = np.asarray(G['sim30']())
    pick0, plain = SR.make_pick(G), SR.make_pick(G, plain=True)
    diff = sum(sorted(pick0(t)) != sorted(SEL[t]) for t in range(t2001, T - 1))
    SIMPLE = {t: list(plain(t)) for t in range(t2001, T - 1)}
    rng = np.random.default_rng(SEED)
    RND = []
    for _ in range(K):
        RND.append({t: rng.choice(np.flatnonzero(okn[:, t]), 5, replace=False).tolist()
                    for t in range(t2001, T - 1) if okn[:, t].sum() >= 5})
    C0 = contrib(retw, SEL, T)
    full = np.zeros(T)
    for h in range(1, HOLD + 1):
        full[t2001 + h:] += C0[t2001:T - h, h]
    full /= HOLD
    s_chk = [t2001 + 52, t09 + 13, T - 1 - W2]
    log(f"univers B à 3 M€ : {len(G['ii'])} sociétés liquides à un moment ; contrôles : sélection de survivant_regles.make_pick = "
        f"sélection en direct ({diff} semaines différentes) ; tranches = sim30 (écart maximal "
        f"{np.abs(full[t2001 + 1:T] - R0[:T - 1 - t2001]).max():.1e}) ; fenêtres = code du bilan (écart maximal "
        f"{max(check_bilan(retw, SEL, T, s, s + W2) for s in s_chk):.1e})")

    Fa, _, _ = PE.download(['EXSA.DE'], adjusted=True)
    fund = np.full(T, np.nan)
    if 'EXSA.DE' in Fa.columns:
        px = Fa['EXSA.DE'].dropna().reindex(pd.to_datetime(dates), method='ffill',
                                           tolerance=pd.Timedelta(days=6)).values.astype(float)
        fund[1:] = px[1:] / px[:-1] - 1
    f0 = int(np.flatnonzero(np.isfinite(fund))[0]) if np.isfinite(fund).any() else T
    log(f"fonds EXSA : rendements hebdomadaires depuis {dates[f0] if f0 < T else 'jamais (Yahoo muet)'}")
    fundz = np.nan_to_num(fund)

    def bench(x, sel):
        has = {t: [0] for t, ids in sel.items() if len(ids)}
        return contrib(x[None, :], has, T, stop=None, cost=0.0)

    starts = list(range(t2001, T - 1 - W2 + 1, STEP))

    def outcomes(sel):
        C, Cm, Cf = contrib(retw, sel, T), bench(mk, sel), bench(fundz, sel)
        res = []
        for s in starts:
            e = s + W2
            m, b1 = ann(C, s, e), ann(Cm, s, e)
            b2 = ann(Cf, s, e) if s >= f0 else None
            res.append((s, m, b1, b2, decide_14_12(m, b1, b2) if b2 is not None else '',
                        BR.decide(m, b1, b2, dt.date(2029, 1, 1)).startswith('devant')))
        return res

    Om, Os = outcomes(SEL), outcomes(SIMPLE)
    Or = [outcomes(r) for r in RND]
    nf = sum(1 for x in Om if x[4])
    neq = sum(x[5] != (x[1] > x[2]) for r in [Om, Os] + Or for x in r)
    log(f"  contrôle : bilan_registre.decide (amendé le 18/12/2026) = « devant la société moyenne » dans toutes les fenêtres "
        f"({neq} écarts)")
    log(f"\n1. Bilan du 31/12/2028 rejoué : {len(starts)} fenêtres de 2 ans (départ toutes les {STEP} semaines, "
        f"{dates[starts[0]]} → {dates[starts[-1]]}), dont {nf} avec le fonds (décision complète)")

    def share(rows, lab):
        z = [x for x in rows if x[4]]
        return 100 * sum(x[4] == lab for x in z) / len(z) if z else np.nan

    def line(name, rows_list):
        dv = np.array([share(r, 'devant') for r in rows_list])
        en = np.array([share(r, 'entre') for r in rows_list])
        de = np.array([share(r, 'derrière') for r in rows_list])
        am = np.array([100 * np.mean([x[5] for x in r if x[4]]) for r in rows_list])
        if len(rows_list) == 1:
            log(f"  {name:<34} devant les deux {dv[0]:3.0f} % · entre {en[0]:3.0f} % · derrière les deux {de[0]:3.0f} % → "
                f"continue {dv[0] + en[0]:3.0f} % ; si seule la société moyenne comptait : continue {am[0]:3.0f} %")
        else:
            c = dv + en
            log(f"  {name:<34} devant les deux {np.median(dv):3.0f} % · entre {np.median(en):3.0f} % · derrière les deux "
                f"{np.median(de):3.0f} % → continue {np.median(c):3.0f} % (de {c.min():.0f} à {c.max():.0f} % selon le "
                f"tirage) ; si seule la société moyenne comptait : continue {np.median(am):3.0f} % (de {am.min():.0f} à "
                f"{am.max():.0f} %)")

    line('méthode (4 🎯 + 1 📣)', [Om])
    line('momentum simple', [Os])
    line(f'au hasard ({K} tirages, médiane)', Or)

    by = [('départ 2001-2008', t2001, t09), ('départ 2009-2017', t09, t18), ('départ 2018-2024', t18, T)]
    log("  par période de départ, fenêtres avec le fonds (part où le bilan dit de continuer ; méthode / momentum simple / "
        "hasard médian) :")
    for el, a, b in by:
        sub = lambda rows: [x for x in rows if a <= x[0] < b]  # noqa: E731
        cm, cs = (share(sub(Om), 'devant') + share(sub(Om), 'entre')), (share(sub(Os), 'devant') + share(sub(Os), 'entre'))
        cr = np.median([share(sub(r), 'devant') + share(sub(r), 'entre') for r in Or])
        nb = sum(1 for x in sub(Om) if x[4])
        av = [np.mean([x[5] for x in sub(r) if x[4]]) * 100 for r in (Om, Os)]
        ar = np.median([np.mean([x[5] for x in sub(r) if x[4]]) * 100 for r in Or])
        log(f"    {el} ({nb} fenêtres) : {cm:3.0f} % / {cs:3.0f} % / {cr:3.0f} % ; société moyenne seule : {av[0]:3.0f} % / "
            f"{av[1]:3.0f} % / {ar:3.0f} %")

    def sd2(a_, b_):
        d = np.array([x - y for x, y in zip(a_, b_)]) * 100
        return d.mean(), d.std(ddof=1)

    mm, sm = sd2([x[1] for x in Om], [x[2] for x in Om])
    ms, ss = sd2([x[1] for x in Om], [x[1] for x in Os])
    rr = np.concatenate([[x[1] - x[2] for x in r] for r in Or]) * 100
    log(f"  écart sur 2 ans, points par an (moyenne, écart-type) : méthode − société moyenne {mm:+.1f} ± {sm:.1f} ; méthode − "
        f"momentum simple {ms:+.1f} ± {ss:.1f} ; hasard − société moyenne {rr.mean():+.1f} ± {rr.std(ddof=1):.1f}")
    pw = np.mean([x[1] > y[1] for x, y in zip(Om, Os)]) * 100
    log(f"  méthode devant le momentum simple dans {pw:.0f} % des fenêtres de 2 ans")
    log(f"  avantage distinguable du hasard en 2 ans (deux écarts-types) : environ {2 * sm:.0f} points par an face à la société "
        f"moyenne, {2 * ss:.0f} face au momentum simple")
    zb = [x for x in Om if x[4]]
    if zb:
        fm = np.mean([x[2] > x[3] for x in zb]) * 100
        log(f"  société moyenne devant le fonds dans {fm:.0f} % des fenêtres : « entre les deux » veut alors le plus souvent dire "
            f"« derrière la société moyenne, devant le fonds »")

    # ---------- mesure 2 : nettoyage des cours ----------
    P0 = RAW.get('P')
    if P0 is None:
        log("\n2. Nettoyage : cours bruts non capturés (backtest/_long.py a changé ?) ; mesure sautée")
        return
    P2 = np.where(P0 > 0, P0, np.nan)
    J0 = jumps(P2)
    nsp = SE.despike(P2)
    J = jumps(P2)
    ever = np.nanmax(np.where(np.isfinite(D['liq']), D['liq'], 0), 1) >= LIQ
    cut = [i for i in range(len(J)) if J[i]]
    down = sum(J[i][-1][1] < 1 for i in cut)
    cut_l = [i for i in cut if ever[i]]
    down_l = sum(J[i][-1][1] < 1 for i in cut_l)
    cut0 = [i for i in range(len(J0)) if J0[i] and ever[i]]
    lost = np.array([np.isfinite(P0[i, :J0[i][-1][0]]).sum() / 52 for i in cut0]) if cut0 else np.zeros(1)
    log(f"\n2. Nettoyage des cours : _long.clean coupe {sum(1 for j in J0 if j)} séries ({len(cut0)} de sociétés liquides à "
        f"3 M€ à un moment, {np.median(lost):.1f} ans d'historique effacés en médiane) ; après le seul retrait de {nsp} pics "
        f"isolés, {len(cut)} séries gardent un saut (dernier saut : {down} à la baisse, {len(cut) - down} à la hausse), dont "
        f"{len(cut_l)} de sociétés liquides ({down_l} à la baisse)")
    G2 = build(D, P2, t2001)
    SEL2 = {t: list(G2['pick'](t, n=5, momMin=.6, reserve=1, bondCap=2)) for t in range(t2001, T - 1)}
    G2['SEL'] = SEL2
    R2 = np.asarray(G2['sim30']())
    m1, m2 = mk[t2001 + 1:T], G2['mkw'][t2001 + 1:T]
    log("  rendement par an, 2001-2026 puis par période (méthode, société moyenne, écart) :")
    for name, R, M in [('nettoyage _long.clean (publié)', R0, m1), ('pics isolés seulement', R2, m2)]:
        per = ' · '.join(f"{el} {cagr(R[a - t2001:b - t2001]) * 100:+.1f} / {cagr(M[a - t2001:b - t2001]) * 100:+.1f}"
                         for el, a, b in ERAS)
        log(f"    {name:<32} méthode {cagr(R) * 100:+.1f} %, société moyenne {cagr(M) * 100:+.1f} %, écart "
            f"{(cagr(R) - cagr(M)) * 100:+.1f} points ({per})")
    d12 = (R2 - m2) - (R0 - m1)

    def lead(R, M, a, b):
        return cagr(R[a - t2001:b - t2001]) - cagr(M[a - t2001:b - t2001])
    gaps = ' / '.join(f"{(lead(R2, m2, a, b) - lead(R0, m1, a, b)) * 100:+.1f}" for _, a, b in ERAS)
    log(f"  écart de l'avance (pics isolés − publié), points par an : {gaps} (t {tstat(d12):.1f})")
    ii2 = G2['ii']
    pos = {int(ii2[j]): j for j in range(len(ii2))}
    hitn, hitd, res = 0, 0, []
    tot = 0
    for t0, ids in SEL2.items():
        for j in ids:
            tot += 1
            i = int(ii2[j])
            last_cut = J0[i][-1][0] if J0[i] else -1
            js = [(w, q) for w, q in J[i] if t0 < w <= min(t0 + HOLD, last_cut)]
            if js:
                hitn += 1
                hitd += any(q < 1 for _, q in js)
                c = np.cumprod(1 + G2['retw'][pos[i], t0 + 1:min(T, t0 + 1 + HOLD)])
                st = np.flatnonzero(c <= 1 + STOP)
                res.append(c[st[0]] - 1 if len(st) else c[-1] - 1)
    if res:
        log(f"  lignes de la méthode (pics isolés seulement) traversant un saut que _long.clean efface : {hitn} sur {tot} "
            f"({hitd} avec un saut à la baisse) ; résultat moyen de ces lignes {np.mean(res) * 100:+.0f} %, médian "
            f"{np.median(res) * 100:+.0f} %")
    else:
        log(f"  aucune ligne de la méthode ne traverse un saut que _long.clean efface ({tot} lignes)")
    log(f"\nterminé en {time.time() - t00:.0f} s")


if __name__ == '__main__':
    main()
