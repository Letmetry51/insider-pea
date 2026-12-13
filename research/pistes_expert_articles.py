"""Pistes d'un professeur de finance spécialiste du momentum, suite (13/12/2026) : tests fidèles aux trois articles cités.
François, 13/12/2026 : « As-tu bien consulté les liens donnés? ». Non : la première série (pistes_expert_momentum.py) partait des
résumés (la page ScienceDirect refuse la lecture automatique, les deux autres articles n'avaient pas été ouverts). Lus le 13/12/2026 :
- Goulding, Harvey et Mazzoleni, « Momentum turning points » (Journal of Financial Economics, 2023 ; version de travail de 2021 sur
  le site de l'American Economic Association) : tendance du MARCHÉ (indice), pas des actions une à une. Tendance lente = hausse du
  marché sur 12 mois, dernier mois compris ; rapide = hausse du dernier mois. Hausse (les deux ≥ 0), correction (12 mois ≥ 0, mois
  < 0), baisse (les deux < 0), rebond (12 mois < 0, mois ≥ 0). États-Unis 1969-2018, rendement du mois suivant (annualisé) : hausse
  +9,5 %, correction +6,5 %, baisse −7,7 %, rebond +9,6 %. Mélange à parts égales des deux tendances : investi en hausse, neutre en
  correction et en rebond, vendeur en baisse ; vitesse choisie selon l'état : lente après une correction (rester investi), plutôt
  rapide après un rebond (un peu investi). Sans vente à découvert : ne pas acheter en baisse, ou n'acheter qu'en hausse. La pause
  des achats en rebond de la première série va contre l'article.
- Gulen et Woeppel, « Price-Path Convexity and Short-Horizon Return Predictability » (Journal of Financial and Quantitative
  Analysis, manuscrit accepté de 2025) : convexité = [(P1 + PN)/2 − moyenne(P1…PN)] / [(P1 + PN)/2] sur les clôtures JOURNALIÈRES
  d'un mois (cours ajustés des divisions, pas des dividendes) ; les plus convexes font moins bien le mois suivant (quintiles, 0,84 %
  par mois, t 6,3, actions américaines), encore un peu le trimestre suivant (t −3,3), plus rien du 2e au 4e trimestre ; au niveau du
  marché (S&P 500), même sens mais faible (t 1,6). La courbure de la première série (pente sur 13 semaines moins la précédente,
  horizon 6 mois) n'était pas leur mesure.
- Zakamulin, « Industry Rotation Using Market-State Similarity » (SSRN 6792618, mai 2026 ; résumé seul, l'article complet n'est pas
  lisible ici) : l'état du MARCHÉ est décrit par trois variables tirées des cours, son rendement, sa hausse sur 12 mois et
  l'évolution de cette hausse ; on cherche dans le passé les 20 % de mois les plus semblables (variables centrées-réduites sur 120
  mois, fenêtre de 480 mois sans les 36 derniers) et l'on se place selon ce qui a suivi. Dans ces articles, le dernier mois et
  l'évolution de la hausse sur 12 mois décrivent donc l'état du marché, pour savoir quand acheter ; la convexité vaut pour les
  actions une à une et, plus faiblement, pour le marché.

Données : cours hebdomadaires Yahoo de l'outil (proba.load : sociétés encore cotées, biais du survivant) et clôtures journalières
Yahoo des mêmes sociétés depuis 1996 pour la convexité. Marché = moyenne des sociétés investissables (pas un indice pondéré, pas de
taux sans risque déduit). Mesures :
 1. États du marché sur 1998-2026 : société moyenne sur les 4 semaines suivantes (comme le mois suivant de l'article) et sélection
    de base sur les 26 semaines suivantes, selon l'état à l'achat.
 2. Convexité de Gulen et Woeppel : écart entre le cinquième le plus convexe et le moins convexe des sociétés investissables sur 4,
    13 et 26 semaines (périodes sans chevauchement) ; dans la zone du 🎯, tiers de convexité, écart avec la société moyenne
    (une entrée par société et par semestre) ; convexité du marché, tiers tirés du passé.
 3. Sélection de base (4 🎯 + 1 📣, 26 semaines, protection −30 %, frais 0,3 % par sens) face à 5 variantes fixées avant : pas de
    nouvel achat quand le marché est en baisse ; achats seulement quand il est en hausse ; sans le tiers des sociétés au dernier
    mois le plus convexe ; pas de nouvel achat quand la convexité du marché est dans son tiers haut ; états du marché semblables
    (rendement sur 4 semaines, hausse sur 52 semaines et son évolution sur 4 semaines, centrés-réduits sur 520 semaines ; 20 % des
    semaines les plus proches dans les 2 080 semaines passées sans les 156 dernières ; pas de nouvel achat si la sélection achetée
    ces semaines-là a perdu en moyenne sur les 26 semaines suivantes). Règle : mieux dans chacune des 3 périodes avec t ≥ 3.
Lancé par « Recherche (à la demande) » (script pistes_expert_articles.py), Yahoo seulement (aucun appel EODHD).
"""
import time

import numpy as np
import pandas as pd

import proba as PB

log = PB.log
STATES = ('hausse', 'correction', 'baisse', 'rebond')
US = {'hausse': 9.5, 'correction': 6.5, 'baisse': -7.7, 'rebond': 9.6}  # Goulding, Harvey et Mazzoleni, mois suivant, %/an


def daily_closes(cols, start='1996-06-01'):
    """Clôtures journalières Yahoo ajustées des divisions mais pas des dividendes (comme l'article), dans l'ordre de cols."""
    import yfinance as yf

    def get(b, threads):
        df = yf.download(b, start=start, interval='1d', auto_adjust=False, progress=False, threads=threads, group_by='column')
        if df is None or df.empty:
            return pd.DataFrame()
        return df['Close'] if isinstance(df.columns, pd.MultiIndex) else df[['Close']].rename(columns={'Close': b[0]})

    out = []
    for i in range(0, len(cols), 60):
        b = cols[i:i + 60]
        C = pd.DataFrame()
        for _ in range(3):
            try:
                C = get(b, True)
                break
            except Exception as e:
                log('lot', i, str(e)[:80])
                time.sleep(5)
        miss = [c for c in b if c not in C.columns or not C[c].notna().any()]
        if miss:
            try:
                C2 = get(miss, False)
                C = pd.concat([C.drop(columns=[c for c in miss if c in C.columns]), C2], axis=1)
            except Exception as e:
                log('reprise', i, str(e)[:80])
        out.append(C)
        time.sleep(1)
    X = pd.concat(out, axis=1, sort=False)
    X = X.loc[:, ~X.columns.duplicated()]
    idx = pd.to_datetime(X.index)
    if idx.tz is not None:
        idx = idx.tz_localize(None)
    X.index = idx.normalize()
    X = X[~X.index.duplicated()].sort_index()
    return X.reindex(columns=cols)


def convexity(V, didx, wd):
    """Convexité de Gulen et Woeppel sur les clôtures journalières des 30 derniers jours, à chaque vendredi (sociétés × semaines)."""
    N, T = V.shape[1], len(wd)
    out = np.full((N, T), np.nan)
    b_all = np.searchsorted(didx, wd, side='right')
    a_all = np.searchsorted(didx, wd - np.timedelta64(30, 'D'), side='right')
    ar = np.arange(N)
    for t in range(T):
        a, b = a_all[t], b_all[t]
        if b - a < 15:
            continue
        W = V[a:b]
        v = np.isfinite(W) & (W > 0)
        n = v.sum(0)
        fi = v.argmax(0)
        la = (b - a - 1) - v[::-1].argmax(0)
        P1, PN = W[fi, ar], W[la, ar]
        mid = (P1 + PN) / 2
        Wf = pd.DataFrame(np.where(v, W, np.nan)).ffill().values
        with np.errstate(invalid='ignore', divide='ignore'):
            mean = np.where(v, W, 0.0).sum(0) / np.maximum(n, 1)
            q = Wf[1:] / Wf[:-1]
            jump = ((q > 2.5) | (q < 0.35)).any(0)
            c = (mid - mean) / mid
        fresh = (wd[t] - didx[a + la]) <= np.timedelta64(4, 'D')
        out[:, t] = np.where((n >= 15) & fresh & ~jump, c, np.nan)
    return out


def market_daily(V, didx, wd, okn):
    """Indice journalier de la société moyenne (sociétés investissables la semaine précédente), base 1."""
    Vf = pd.DataFrame(V).ffill(limit=5).values
    with np.errstate(invalid='ignore', divide='ignore'):
        r = np.clip(Vf[1:] / Vf[:-1] - 1, -.5, 1.0)
    wk = np.searchsorted(wd, didx[1:], side='left') - 1
    elig = np.zeros(r.shape, bool)
    ok = wk >= 0
    elig[ok] = okn[:, wk[ok]].T
    use = elig & np.isfinite(r)
    cnt = use.sum(1)
    m = np.where(cnt >= 30, np.where(use, r, 0.0).sum(1) / np.maximum(cnt, 1), 0.0)
    return np.concatenate([[1.0], np.cumprod(1 + m)])


def main():
    t00 = time.time()
    G = PB.load()
    P, mom, okn, retw, mkw, trend, s26, mpn, v52 = (G[k] for k in ('P', 'mom', 'okn', 'retw', 'mkw', 'trend', 's26', 'mpn', 'v52'))
    T, t1997 = G['T'], G['t1997']
    N = P.shape[0]
    cols = [str(c) for c in G['z']['cols']]
    wd = pd.to_datetime([str(d) for d in G['dates']]).values
    ERAS3 = [(el, a, min(b, T - 1)) for el, a, b in G['ERAS'] if el in PB.ERAS3]
    ALL = ERAS3 + [('1998-2026', t1997, T - 1)]
    zone = okn & trend & (s26 >= .14) & (mom >= .3) & (mom <= 2) & ~(mpn < 1 / 3) & ~(v52 >= .8)

    t0 = time.time()
    X = daily_closes(cols)
    didx, V = X.index.values, X.values.astype(float)
    log(f"\ncours journaliers : {int(np.isfinite(V).any(0).sum())} sociétés sur {N}, {len(didx)} séances "
        f"({str(didx[0])[:10]} → {str(didx[-1])[:10]}), téléchargés en {time.time() - t0:.0f} s")
    conv = convexity(V, didx, wd)
    conv[~np.isfinite(P)] = np.nan
    cagg = convexity(market_daily(V, didx, wd, okn)[:, None], didx, wd)[0]
    known = np.isfinite(conv[:, t1997:]) & okn[:, t1997:]
    log(f"  convexité connue pour {known.sum() / max(okn[:, t1997:].sum(), 1) * 100:.0f} % des sociétés investissables depuis 1998 ; "
        f"médiane {np.nanmedian(conv[:, t1997:][okn[:, t1997:]]) * 100:+.2f} %, zone du 🎯 {np.nanmedian(conv[:, t1997:][zone[:, t1997:]]) * 100:+.2f} %")

    Cc = np.concatenate([np.zeros((N, 1)), np.cumsum(np.log1p(retw), 1)], 1)
    F, M = {}, {}
    for h in (4, 13, 26):
        f = np.full((N, T), np.nan)
        f[:, :T - h] = np.expm1(Cc[:, h + 1:T + 1] - Cc[:, 1:T - h + 1])
        m = np.full(T, np.nan)
        for t in range(T - h):
            if okn[:, t].sum() > 30:
                m[t] = np.nanmean(f[okn[:, t], t])
        F[h], M[h] = f, m

    lm = np.concatenate([[0.0], np.cumsum(np.log1p(mkw))])
    r52, r4m = np.full(T, np.nan), np.full(T, np.nan)
    r52[51:] = lm[52:] - lm[:-52]
    r4m[3:] = lm[4:] - lm[:-4]
    state = np.full(T, '', object)
    ok = np.isfinite(r52) & np.isfinite(r4m)
    state[ok & (r52 >= 0) & (r4m >= 0)] = STATES[0]
    state[ok & (r52 >= 0) & (r4m < 0)] = STATES[1]
    state[ok & (r52 < 0) & (r4m < 0)] = STATES[2]
    state[ok & (r52 < 0) & (r4m >= 0)] = STATES[3]

    pick, okn0, SEL0 = G['pick'], G['okn'], G['SEL']
    allpick = {}
    for t in range(T - 1):
        try:
            allpick[t] = list(pick(t, n=5, reserve=1, bondCap=2))
        except Exception:
            allpick[t] = []
    y26 = np.full(T, np.nan)
    for t, s in allpick.items():
        if s and t < T - 26:
            y26[t] = np.nanmean(F[26][s, t])

    log("\n1. États du marché (Goulding, Harvey et Mazzoleni : 12 mois dernier mois compris, et dernier mois)")
    log("  société moyenne sur les 4 semaines suivantes, en %/an (part des semaines) ; États-Unis 1969-2018 (article) : " +
        ' · '.join(f"{s} {v:+.1f} %" for s, v in US.items()))
    for el, a, b in ALL:
        cells = []
        for s in STATES:
            ts = [t for t in range(a, min(b, T - 5)) if state[t] == s and np.isfinite(M[4][t])]
            x = np.mean([M[4][t] for t in ts]) if ts else np.nan
            cells.append(f"{s} {((1 + x) ** 13 - 1) * 100:+6.1f} % ({len(ts) / max(min(b, T - 5) - a, 1) * 100:.0f} %)")
        log(f"  {el} : " + ' · '.join(cells))
    log("  sélection de base achetée dans chaque état : hausse moyenne des lignes sur les 26 semaines suivantes (sans protection ni frais)")
    for el, a, b in ALL:
        cells = []
        for s in STATES:
            xs = [y26[t] for t in range(a, min(b, T - 27)) if state[t] == s and np.isfinite(y26[t])]
            cells.append(f"{s} {np.mean(xs) * 100 if xs else np.nan:+6.1f} % ({len(xs)})")
        log(f"  {el} : " + ' · '.join(cells))

    def spread(Xv, base, h, q=5):
        out = []
        for el, a, b in ALL:
            sp = []
            for t in range(a, min(b, T - h - 1), h):
                k = base[:, t] & np.isfinite(Xv[:, t]) & np.isfinite(F[h][:, t])
                if k.sum() < 10 * q:
                    continue
                g = np.digitize(Xv[k, t], np.percentile(Xv[k, t], np.linspace(0, 100, q + 1)[1:-1]))
                f = F[h][k, t]
                sp.append(f[g == q - 1].mean() - f[g == 0].mean())
            sp = np.array(sp)
            sd = sp.std(ddof=1) if len(sp) > 3 else 0.0
            tv = sp.mean() / (sd / np.sqrt(len(sp))) if sd > 0 else np.nan
            out.append(f"{el} {sp.mean() * 100 if len(sp) else np.nan:+5.2f} (t {tv:4.1f}, {len(sp)})")
        return ' · '.join(out)

    def terc(Xv, base):
        lo, mid, hi = (np.zeros((N, T), bool) for _ in range(3))
        for t in range(T):
            k = base[:, t] & np.isfinite(Xv[:, t])
            if k.sum() >= 9:
                a, b = np.percentile(Xv[k, t], [100 / 3, 200 / 3])
                lo[:, t], mid[:, t], hi[:, t] = k & (Xv[:, t] <= a), k & (Xv[:, t] > a) & (Xv[:, t] <= b), k & (Xv[:, t] > b)
        return lo, mid, hi

    def ev_line(lab, mask, h):
        blk = {}
        lim = T - h - 2
        for i in np.where(mask[:, t1997:lim].any(1))[0]:
            last = -1
            for t in np.where(mask[i, t1997:lim])[0] + t1997:
                sem = (t - t1997) // 26
                if sem != last:
                    last = sem
                    x = F[h][i, t] - M[h][t]
                    if np.isfinite(x):
                        blk.setdefault(sem, []).append(x)
        cells = []
        for el, a, b in ERAS3:
            xs = [x for k, v in blk.items() if a <= t1997 + 26 * k < b for x in v]
            cells.append(f"{el} {np.mean(xs) * 100 if xs else np.nan:+5.1f}")
        bm = np.array([np.mean(v) for v in blk.values()])
        allx = [x for v in blk.values() for x in v]
        sd = bm.std(ddof=1) if len(bm) > 2 else 0.0
        tv = bm.mean() / (sd / np.sqrt(len(bm))) if sd > 0 else np.nan
        log(f"    {lab:40s} {np.mean(allx) * 100 if allx else np.nan:+5.1f} (t {tv:4.1f}, {len(allx)} cas) · " + ' · '.join(cells))

    log("\n2. Convexité du dernier mois (Gulen et Woeppel, clôtures journalières)")
    for h in (4, 13, 26):
        log(f"  sociétés investissables, cinquième le plus convexe − le moins convexe, {h} semaines suivantes (points) : "
            + spread(conv, okn, h))
    lo, mid, hi = terc(conv, zone)
    for h in (4, 13, 26):
        log(f"  zone du 🎯, écart avec la société moyenne sur {h} semaines (une entrée par société et par semestre) :")
        ev_line('tiers le moins convexe', lo, h)
        ev_line('tiers moyen', mid, h)
        ev_line('tiers le plus convexe', hi, h)
    t1990 = int(np.searchsorted(wd, np.datetime64('1990-01-01')))
    agg_hi, agg_lo = np.zeros(T, bool), np.zeros(T, bool)
    for t in range(t1990 + 260, T):
        past = cagg[t1990:t]
        past = past[np.isfinite(past)]
        if len(past) >= 200 and np.isfinite(cagg[t]):
            a, b = np.percentile(past, [100 / 3, 200 / 3])
            agg_hi[t], agg_lo[t] = cagg[t] > b, cagg[t] <= a
    log("  convexité du marché (tiers tirés du passé) : société moyenne sur les 4 semaines suivantes, en %/an")
    for el, a, b in ALL:
        cells = []
        for lab, msk in (('bas', agg_lo), ('moyen', ~agg_lo & ~agg_hi & np.isfinite(cagg)), ('haut', agg_hi)):
            xs = [M[4][t] for t in range(a, min(b, T - 5)) if msk[t] and np.isfinite(M[4][t])]
            cells.append(f"tiers {lab} {((1 + np.mean(xs)) ** 13 - 1) * 100 if xs else np.nan:+6.1f} % ({len(xs)})")
        log(f"  {el} : " + ' · '.join(cells))

    x3 = np.full(T, np.nan)
    x3[55:] = r52[55:] - r52[51:-4]
    Xs = pd.DataFrame({'a': r4m, 'b': r52, 'c': x3})
    Z = ((Xs - Xs.rolling(520, min_periods=260).mean()) / Xs.rolling(520, min_periods=260).std()).values
    valid = np.isfinite(Z).all(1) & np.isfinite(y26)
    pred = np.full(T, np.nan)
    for t in range(t1997, T - 1):
        if not np.isfinite(Z[t]).all():
            continue
        lo_s, hi_s = max(0, t - 2080), t - 156
        cand = np.where(valid[lo_s:hi_s + 1])[0] + lo_s
        if len(cand) < 50:
            continue
        d = np.sqrt(((Z[cand] - Z[t]) ** 2).sum(1))
        pred[t] = y26[cand[np.argsort(d)[:max(20, int(len(cand) * .2))]]].mean()
    pause_sim = np.isfinite(pred) & (pred <= 0)
    log("  états du marché semblables : semaines sans achat (prévision ≤ 0) · " + ' · '.join(
        f"{el} {pause_sim[a:b].mean() * 100:.0f} %" for el, a, b in ALL) +
        f" ; prévision connue {np.isfinite(pred[t1997:T - 1]).mean() * 100:.0f} % des semaines")

    log("\n3. Sélection de base et variantes fixées avant · %/an, pire baisse ; écart en points par an (t sur des blocs de 26 semaines)")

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
    log(f"  sélection de base (identique à _selection_sim.py : {same:.0f} % des semaines) : " +
        ' · '.join(f"{el} {cagr(seg(R0, a, b)):+.1f} %/an, {dd(seg(R0, a, b)):.0f} %" for el, a, b in ERAS3) +
        f" ; 1998-2026 {cagr(R0):+.1f} %/an, {dd(R0):.0f} %")
    _lo, _mid, conv_hi = terc(conv, okn0)
    variants = [('pas de nouvel achat quand le marché baisse', dict(pause=(state == STATES[2]))),
                ('achats seulement quand le marché monte', dict(pause=(state != STATES[0]))),
                ('sans le tiers au dernier mois le plus convexe', dict(mask=~conv_hi)),
                ('pas d\'achat quand le marché est très convexe', dict(pause=agg_hi)),
                ('états du marché semblables', dict(pause=pause_sim))]
    for lab, kw in variants:
        S = selection(**kw)
        R = run(S)
        d = R - R0
        cells, ok_all = [], True
        for el, a, b in ERAS3:
            x = seg(d, a, b)
            tv = tstat(np.array([x[k:k + 26].sum() for k in range(0, len(x) - 25, 26)]))
            ok_all &= bool(x.mean() > 0 and np.isfinite(tv) and tv >= 3)
            cells.append(f"{el} {cagr(seg(R, a, b)):+.1f} %/an, {dd(seg(R, a, b)):.0f} % ({x.mean() * 5200:+.1f}, t {tv:.1f})")
        tv = tstat(np.array([d[k:k + 26].sum() for k in range(0, len(d) - 25, 26)]))
        idle = np.mean([len(v) == 0 for v in S.values()]) * 100
        log(f"  {lab:46s} " + ' · '.join(cells) + f" ; 1998-2026 {cagr(R):+.1f} %/an, {dd(R):.0f} % ({d.mean() * 5200:+.1f}, t "
            f"{tv:.1f}) ; {idle:.0f} % des semaines sans achat → {'à proposer' if ok_all else 'rejetée'}")
    log(f"\nterminé en {time.time() - t00:.0f} s")


if __name__ == '__main__':
    main()
