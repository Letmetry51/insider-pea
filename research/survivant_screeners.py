"""Screeners ProRealTime de François restés sans test, sur 25 ans sans biais du survivant (29/11/2026, François : « Est-ce qu'il
reste des tests à faire? Si oui, faire ce qui est pertinent »).

En relisant les échanges de mai à novembre 2026, six screeners « définitifs » de François n'avaient pas été testés en entier
(l'inventaire du 28/11/2026 ne les listait pas). Leur code ProRealTime est traduit ligne à ligne sur cours journaliers EODHD
(univers C : 12 bourses de l'EEE, sociétés disparues comprises, liquidité connue à la date ; cours > 5 € ou > 1 € en euros) :
  1. Mental Models v3.2 BUY (15/05/2026) : 9 modèles de Shane Parrish (Occam, Inversion, Feedback, Activation, Marge de sécurité,
     Second ordre, Territoire, Inertie, Régression), 6 sur 9 au moins avec Occam ou Feedback, Inversion, Territoire et Régression
     obligatoires ; capital échangé > 500 k€ sur 20 séances, aucune séance des 10 dernières sous 30 % du volume moyen, ATR < 6 %.
  2. Optimal Point d'Achat v3.1 « comité d'experts » (novembre 2026) : 8 critères sur 10 (fourchette de 60 séances < 25 %,
     Bollinger < 0,55 fois leur moyenne de 60 séances, cours dans les 50-92 % de la fourchette, 15-55 % sous le plus haut de 240
     séances, pas de −5 % sur 5 séances, hausse sur 30 et sur 60 séances, au-dessus de la moyenne 50, 3-30 % au-dessus du plus bas
     de 120 séances, RSI < 68) et capital > 750 k€, ATR < 5,5 %, pas de −30 % sur 120 séances, volume du jour 0,4 à 2 fois la
     moyenne.
  3. Pré-short-squeeze v1.0 (mai 2026, cas TEP et Vusion) : 8 critères techniques sur 11 ; et avec une position courte publique
     AMF d'au moins 5 % du capital (Paris, depuis fin 2012) : l'« étage 2 » testable (le coût d'emprunt et les franchissements de
     seuils n'ont pas d'historique).
  4. LPS + OBV v5.5 (novembre 2026) : dernier point d'appui de Wyckoff (plus bas au-dessus de la veille, clôture au-dessus de
     l'ouverture, volume < 1,8 fois la moyenne) ou divergence d'OBV (plus bas à 8 % au plus du plus bas de 20 séances, OBV sur 400
     séances au-dessus de celui d'il y a 10 séances), score ≥ 3, 5-45 % sous le plus haut de 120 clôtures, fourchette de 60 séances
     < 28 %, au-dessus de la moyenne 200, capital > 500 k€.
  5. Points et figures, code exact du screener (novembre 2026) : plus hauts et plus bas, case de 2 % du cours, retournement de
     3 cases ; double sommet, triple sommet, retournement haussier et catapulte depuis 15 séances au plus, colonne de X, cours
     au-dessus du dernier sommet, volume du jour > 1,2 fois la moyenne, RSI < 75, au-dessus de la moyenne 50, moyenne 20 au-dessus
     de la moyenne 50 (le test du 28/11/2026 n'avait que les doubles et triples sommets sur clôtures).
  6. « Confirmation de tendance » des achats de dirigeants (octobre 2026) : achat retenu par l'outil publié depuis 3 mois, au-dessus
     d'une moyenne 200 qui monte (sur 20 séances), au-dessus de la moyenne 50, RSI > 40, 5-35 % sous le plus haut de 250 séances,
     capital > 300 k€ (Paris depuis 2021, Stockholm depuis mi-2016 ; inities_eodhd.js).
Mesure commune (comme survivant_restes.py) : balayage le vendredi, écart de rendement à 6 mois avec la société moyenne, une entrée
par société et par semestre, t sur les moyennes des semestres ; puis le même screener dans la zone du 🎯. Règle fixée avant : un
screener « bat la moyenne » s'il fait mieux que la société moyenne dans chaque période avec t ≥ 3 ; il ne serait utile à la
sélection que s'il fait aussi mieux que la zone du 🎯 dans chaque période, à tester ensuite dans la sélection avant tout changement.
Restent hors test : Inflexion v10 (« screener ultime v10 », code d'avant mai 2026 introuvable) et le tableau de bord ProRealTime v8
(code introuvable) ; les versions intermédiaires remplacées par celles-ci (Mental Models v3 et v3.1, Parrish v1, Wyckoff
multi-factoriel v2.0, LPS + RSI v4, LPS + OBV v5.0 à v5.4) reprennent les mêmes éléments.
Lancé par « Recherche (à la demande) » (script survivant_screeners.py), environ 25 minutes, environ 8 300 appels EODHD (cours
hebdomadaires puis journaliers). Cours en mémoire seulement ; fichier temporaire des dirigeants effacé aussitôt ; la clé n'est
jamais affichée.
"""
import bisect
import concurrent.futures as cf
import gc
import time
from datetime import date, timedelta

import numpy as np
import pandas as pd

import survivant_eodhd as SE
import survivant_restes as SR
import survivant_valeur as SV

log = SE.log
NAMES = (('mm', 'Mental Models v3.2 BUY'), ('opt', 'Optimal Point d\'Achat v3.1'), ('sq', 'pré-short-squeeze v1.0'),
         ('lps', 'LPS + OBV v5.5'), ('pf', 'points et figures (code exact)'))


def sma(x, n):
    return pd.Series(x).rolling(n).mean().values


def ema(x, n):
    return pd.Series(x).ewm(span=n, adjust=False).mean().values


def hhv(x, n):
    return pd.Series(x).rolling(n).max().values


def llv(x, n):
    return pd.Series(x).rolling(n).min().values


def lag(x, k):
    y = np.roll(np.asarray(x, float), k)
    y[:k] = np.nan
    return y


def pf_exact(c, h, lo):
    """Points et figures du screener de François, ligne à ligne (variables ONCE du code ProRealTime)."""
    n = len(c)
    bss, col, xt1 = np.full(n, 999), np.zeros(n, np.int8), np.zeros(n)
    column, cH, cL, cTop, cBot = 1, c[0], c[0], c[0], c[0]
    x1 = 0.0  # sommet de la dernière colonne de X (les deux d'avant ne servent qu'au type de signal, que le screener ignore)
    o1, since = np.inf, 999
    for k in range(n):
        box = c[k] * .02
        if column == 1:
            if h[k] >= cH + box:
                if x1 > 0 and cH < x1 and h[k] > x1:
                    since = 0  # double ou triple sommet, catapulte : le screener ne garde que le délai, pas le type
                cH, cTop = h[k], h[k]
            elif lo[k] <= cH - 3 * box:
                x1 = cTop
                column, cL, cBot = -1, lo[k], lo[k]
        else:
            if lo[k] <= cL - box:
                cL, cBot = lo[k], lo[k]
            elif h[k] >= cL + 3 * box:
                if o1 < np.inf and cBot > o1:
                    since = 0
                o1 = cBot
                column, cH, cTop = 1, h[k], h[k]
        if since < 999:
            since += 1
        bss[k], col[k], xt1[k] = since, column, x1
    return bss, col, xt1


def signals(bars, Pw_i, fri, fx_i):
    """Les cinq screeners de cours, au dernier jour de chaque semaine, et les conditions de cours de la confirmation de
    tendance ; jours aberrants (clôture à plus de 25 % de la clôture hebdomadaire nettoyée) écartés."""
    T = len(fri)
    out = {k: np.zeros(T, bool) for k, _ in NAMES}
    out['conf'] = np.zeros(T, bool)
    rec = []
    for x in bars or []:
        try:
            c, a = float(x.get('close') or 'nan'), float(x.get('adjusted_close') or 'nan')
            o, h, lo, v = (float(x.get(k) or 'nan') for k in ('open', 'high', 'low', 'volume'))
        except (TypeError, ValueError):
            continue
        if c > 0 and a > 0 and h > 0 and lo > 0 and o > 0 and v >= 0:
            f = a / c
            rec.append((x['date'], a, h * f, lo * f, o * f, v, c))
    if len(rec) < 300:
        return out, 0
    day = np.array([np.datetime64(r[0], 'D').astype(int) for r in rec])
    wk = np.searchsorted(fri, day, side='left')
    arr = np.array([r[1:] for r in rec], float)
    ok = wk < T
    with np.errstate(invalid='ignore', divide='ignore'):
        ref = np.where(ok, Pw_i[np.minimum(wk, T - 1)], np.nan)
        bad = ok & (np.abs(np.log(arr[:, 0] / ref)) > np.log(1.25))
    keep = ok & ~bad
    day, wk, arr = day[keep], wk[keep], arr[keep]
    if len(day) < 300:
        return out, int(bad.sum())
    c, h, lo, o, v, raw = (arr[:, k] for k in range(6))
    eur = raw / fx_i[np.minimum(wk, T - 1)]
    cap20 = sma(v * eur, 20)
    with np.errstate(invalid='ignore', divide='ignore'):
        c1 = lag(c, 1)
        tr = np.nanmax(np.vstack([h - lo, np.abs(h - c1), np.abs(lo - c1)]), 0)
        atr14 = pd.Series(tr).ewm(alpha=1 / 14, adjust=False).mean().values
        atr10 = pd.Series(tr).ewm(alpha=1 / 10, adjust=False).mean().values
        rs = SR.rsi(c)
        ma20, ma50, ma200 = sma(c, 20), sma(c, 50), sma(c, 200)
        avgv = sma(v, 20)
        dsign = np.sign(np.nan_to_num(c - c1))
        obv = np.cumsum(dsign * v)
        sobv = ema(obv, 20)
        chg1 = c / c1 - 1
        # 1. Mental Models v3.2 BUY
        occam = (c > ma50) & (ma50 > ma200) & (sobv > lag(sobv, 5)) & (v > .7 * avgv)
        red = (((ma50 < ma200) & (ma50 < lag(ma50, 10))).astype(int) + ((sobv < lag(sobv, 10)) & (lag(sobv, 10) < lag(sobv, 20)))
               + (rs > 70) + (chg1 * 100 < -3) + (v < .5 * avgv))
        inv = red == 0
        p1, p2 = sobv - lag(sobv, 5), lag(sobv, 5) - lag(sobv, 10)
        feed = (p1 > 0) & (p2 > 0) & (p1 > p2)
        act = ((v > 2 * avgv) & (c > c1)) | (lag(v, 1) > 2 * avgv) | (lag(v, 2) > 2 * avgv)
        rh, rb = hhv(h, 200), llv(lo, 200)
        posr = np.where(rh - rb > 0, (c - rb) / (rh - rb) * 100, 50)
        marg = (posr < 40) & (rs < 65)
        macd = ema(c, 12) - ema(c, 26)
        sig = ema(macd, 9)
        buyers = (((ma50 > ma200) | ((ma200 - ma50) / ma200 < .015)).astype(int) + (macd > sig) + (sobv > lag(sobv, 10)))
        second = buyers >= 2
        terr = (c > sma(c, 10) - 3 * atr10) & (c > ema(c, 20))
        inert = (c > c1) & (c1 > lag(c, 3)) & (lag(c, 3) > lag(c, 5))
        l30, l120 = llv(lo, 30), llv(lo, 120)
        regr = ((c - l30) / l30 * 100 < 15) & ((c - l120) / l120 * 100 < 25)
        total = (occam.astype(int) + inv + feed + act + marg + second + terr + inert + regr)
        qual = (cap20 > 5e5) & (llv(v, 10) > .3 * avgv) & (atr14 / c < .06)
        mm = (occam | feed) & inv & terr & regr & qual & (eur > 5) & (total >= 6)
        # 2. Optimal Point d'Achat v3.1
        hr, lr = hhv(h, 60), llv(lo, 60)
        bw = 4 * pd.Series(c).rolling(20).std(ddof=0).values / ma20 * 100
        posg = (c - lr) / (hr - lr) * 100
        dist240 = (hhv(c, 240) - c) / hhv(c, 240) * 100
        sup = (c - l120) / l120 * 100
        sc = (((hr - lr) / lr * 100 < 25).astype(int) + (bw < sma(bw, 60) * .55) + ((posg >= 50) & (posg <= 92))
              + ((dist240 >= 15) & (dist240 <= 55)) + ((c - lag(c, 5)) / lag(c, 5) * 100 > -5) + (c - lag(c, 30) > 0)
              + (c - lag(c, 60) > 0) + (c > ma50) + ((sup >= 3) & (sup <= 30)) + (rs < 68))
        rv = v / avgv
        opt = ((sc >= 8) & (cap20 > 7.5e5) & (atr14 / c * 100 < 5.5) & (eur > 5) & ((c - lag(c, 120)) / lag(c, 120) * 100 > -30)
               & (rv >= .4) & (rv <= 2.0))
        # 3. pré-short-squeeze v1.0
        chute = (c - hhv(c, 180)) / hhv(c, 180) * 100
        rebond = (c - llv(c, 25)) / llv(c, 25) * 100
        dpb = (c - llv(c, 252)) / llv(c, 252) * 100
        dph = (c - hhv(c, 252)) / hhv(c, 252) * 100
        sq = ((chute < -30).astype(int) + (rebond > 8) + (c > ma20) + (c > ma50) + (c < ma200 * .95) + (ma20 > ma50)
              + ((rs > 50) & (rs < 72)) + (rv > 1.4) + (atr14 / c * 100 > 2) + (dpb > 10) + (dph < -25)) >= 8
        # 4. LPS + OBV v5.5
        obv400 = pd.Series(dsign * v).rolling(400, min_periods=400).sum().values
        dist120 = (hhv(c, 120) - c) / hhv(c, 120) * 100
        l20 = llv(lo, 20)
        div = ((lo - l20) / l20 < .08) & (obv400 > lag(obv400, 10))
        lpsd = (lo > lag(lo, 1)) & (c > o) & (v < avgv * 1.8)
        sig14 = sma(rs, 14)
        score = 2 * lpsd.astype(int) + 2 * div + (rs > sig14) + ((rs >= 35) & (rs <= 70))
        lps = ((lpsd | div) & (score >= 3) & (cap20 > 5e5) & (eur > 5) & (dist120 >= 5) & (dist120 <= 45)
               & ((hr - lr) / lr * 100 < 28) & (c > ma200))
        # 5. points et figures, code exact
        bss, colx, xt1 = pf_exact(c, h, lo)
        pf = ((bss <= 15) & (colx == 1) & (c > xt1) & (avgv > 50000) & (eur > 1) & (v > 1.2 * avgv) & (rs < 75) & (c > ma50)
              & (ma20 > ma50))
        # 6. conditions de cours de la confirmation de tendance (l'achat de dirigeant est ajouté ensuite)
        rec52 = (hhv(h, 250) - c) / hhv(h, 250) * 100
        conf = ((cap20 > 3e5) & (c > ma200) & (ma200 > lag(ma200, 20)) & (c > ma50) & (rs > 40) & (rec52 >= 5) & (rec52 <= 35))
    warm = np.arange(len(c)) >= 250
    u, first_rev = np.unique(wk[::-1], return_index=True)
    last = len(wk) - 1 - first_rev
    for nm, s_ in (('mm', mm), ('opt', opt), ('sq', sq), ('lps', lps), ('pf', pf), ('conf', conf)):
        out[nm][u] = np.nan_to_num(s_ & warm)[last].astype(bool)
    return out, int(bad.sum())


def buys_3m(DI, isin, dates, T):
    """Achat de dirigeant retenu par l'outil, publié dans les 3 mois (91 jours) avant chaque vendredi."""
    B = np.zeros((len(isin), T), bool)
    COV = np.zeros((len(isin), T), bool)
    fr = [date.fromisoformat(d) for d in dates]
    for i, code in enumerate(isin):
        cc = code[:2]
        if cc not in SR.CO_FROM:
            continue
        t0 = int(np.searchsorted(dates, SR.CO_FROM[cc]))
        COV[i, t0:] = True
        av = sorted(r[0][:10] for r in DI.get(code) or [] if r[2] == 'a')
        if not av:
            continue
        for t in range(t0, T):
            lo, hi = (fr[t] - timedelta(days=91)).isoformat(), fr[t].isoformat()
            B[i, t] = bisect.bisect_right(av, hi) > bisect.bisect_right(av, lo)
    return B, COV


def main():
    u, err = SE.get('user')
    used = int((u or {}).get('apiRequests') or 0)
    if str((u or {}).get('apiRequestsDate') or '') != time.strftime('%Y-%m-%d', time.gmtime()):
        used = 0
    if used > 90000:  # ce test en prend environ 8 300, limite 100 000 par jour
        log(f"{used} appels EODHD déjà utilisés aujourd'hui : relancer après la remise à zéro du compteur")
        return
    D = SE.prepare()
    if D is None:
        return
    P, V, liq, cols, secs, dates, T, t2001, ERAS, t00, dl, rows = (D[k] for k in (
        'P', 'V', 'liq', 'cols', 'secs', 'dates', 'T', 't2001', 'ERAS', 't00', 'dl', 'rows'))
    N = len(cols)
    G = SE.chain(P, V, dates, cols, secs, liq >= SE.LIQ)
    del D, V
    gc.collect()
    G['retw'] = retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
    okn = G['okn']
    mom, trend, s26, mpn, v52, Pw = (G[k] for k in ('mom', 'trend', 's26', 'mpn', 'v52', 'P'))
    zone = okn & trend & (s26 >= .14) & (mom >= .3) & (mom <= 2) & ~(mpn < 1 / 3) & ~(v52 >= .8)
    Cc = np.concatenate([np.zeros((N, 1)), np.cumsum(np.log1p(retw), 1)], 1)
    M = np.full(T, np.nan)
    for t in range(T - 28):
        fw = np.expm1(Cc[:, t + 27] - Cc[:, t + 1])
        M[t] = np.nanmean(fw[okn[:, t]]) if okn[:, t].sum() > 30 else np.nan
    dd = np.array(dates)
    log(f"\nUnivers C : {N} sociétés ; {T} semaines")

    def ex6(i, t):
        return np.expm1(Cc[i, t + 27] - Cc[i, t + 1]) - M[t]

    def events(mask, a=None):
        a = t2001 if a is None else a
        b = T - 28
        ev = []
        for i in np.where(mask[:, a:b].any(1))[0]:
            last = -1
            for t in np.where(mask[i, a:b])[0] + a:
                sem = (t - t2001) // 26
                if sem != last and okn[i, t]:
                    ev.append((int(i), int(t)))
                    last = sem
        return ev

    def ev_line(lab, ev, spans):
        means, cells, allx, blk = [], [], [], {}
        for el, a, b in spans:
            xs = []
            for i, t in ev:
                if a <= t < b:
                    x = ex6(i, t)
                    if np.isfinite(x):
                        xs.append(x)
                        blk.setdefault((t - t2001) // 26, []).append(x)
            means.append(np.mean(xs) * 100 if xs else np.nan)
            cells.append(f"{el} {means[-1]:+5.1f} ({len(xs)})")
            allx += xs
        bm = np.array([np.mean(v) for v in blk.values()])
        tv = bm.mean() / (bm.std(ddof=1) / np.sqrt(len(bm))) if len(bm) > 2 else np.nan
        gone = np.mean([dl[i] for i, _ in ev]) * 100 if ev else np.nan
        log(f"  {lab:50s} {np.mean(allx) * 100 if allx else np.nan:+5.1f} (t {tv:4.1f}, {len(allx)} cas, {gone:.0f} % de sociétés "
            f"disparues depuis) · " + ' · '.join(cells))
        return means, tv

    fri = np.array([np.datetime64(d, 'D').astype(int) for d in dates])
    FXd = SV.fx_table({r['cur'] for r in rows}, dates)
    SIG = {k: np.zeros((N, T), bool) for k in [k for k, _ in NAMES] + ['conf']}
    t0, nbad, errs = time.time(), 0, {}

    def one(i):
        x, e = SE.get(f"eod/{cols[i]}", **{'from': SE.START})
        return i, x, e
    with cf.ThreadPoolExecutor(8) as pool:
        for n, (i, x, e) in enumerate(pool.map(one, range(N))):
            if e:
                errs[e] = errs.get(e, 0) + 1
                continue
            try:
                o, nb = signals(x, Pw[i], fri, FXd.get(rows[i]['cur'], np.ones(T)))
            except Exception as ex:
                errs[type(ex).__name__] = errs.get(type(ex).__name__, 0) + 1
                continue
            nbad += nb
            for k in SIG:
                SIG[k][i] = o[k]
            if n % 500 == 499:
                log(f"  cours journaliers : {n + 1} sociétés en {time.time() - t0:.0f} s")
    log(f"  cours journaliers : {N} sociétés en {time.time() - t0:.0f} s ; jours aberrants écartés {nbad} ; erreurs {errs or 'aucune'}")
    for k in SIG:
        SIG[k] &= okn

    log("\n1-5. Screeners de cours (sociétés liquides à la date). Écart à 6 mois avec la société moyenne (points ; cas ; part de "
        "sociétés disparues) · par période")
    sg_z, _ = ev_line('zone du 🎯 (repère)', events(zone), ERAS)
    for k, lab in NAMES:
        sg, tv = ev_line(lab, events(SIG[k]), ERAS)
        beat = all(x > 0 for x in sg) and tv >= 3
        vs_z = all(x > y for x, y in zip(sg, sg_z))
        log(f"    → {'bat la moyenne dans chaque période (t ≥ 3)' if beat else 'ne bat pas la moyenne dans chaque période avec t ≥ 3'} ; "
            f"{'mieux que la zone du 🎯 dans chaque période' if vs_z else 'pas mieux que la zone du 🎯 dans chaque période'} ; "
            f"semaines-sociétés signalées {int(SIG[k].sum())}")
        ev_line(f"  {lab}, dans la zone du 🎯", events(SIG[k] & zone), ERAS)

    try:
        log("\n3 bis. Pré-short-squeeze avec une position courte publique AMF (Paris, depuis fin 2012)")
        SHP, t13 = SR.bear_weeks(rows, dates, T)
        t18 = int(np.searchsorted(dd, '2018-01-01'))
        SP2 = [('2013-2017', t13, t18), ('2018-2026', t18, T - 1)]
        par = np.array([r['ex'] == 'PA' for r in rows])[:, None]
        ev_line('Paris, pré-squeeze technique seul', events(SIG['sq'] & par, t13), SP2)
        ev_line('Paris, pré-squeeze et position courte ≥ 5 %', events(SIG['sq'] & par & (SHP >= 5), t13), SP2)
        ev_line('Paris, pré-squeeze et position courte ≥ 2 %', events(SIG['sq'] & par & (SHP >= 2), t13), SP2)
        ev_line('Paris, position courte ≥ 5 % (sans le screener)', events(okn & par & (SHP >= 5), t13), SP2)
        del SHP
    except Exception as e:
        log(f"  pré-squeeze et positions courtes : échec ({type(e).__name__} : {str(e)[:200]})")

    try:
        log("\n6. « Confirmation de tendance » des achats de dirigeants (Paris depuis 2021, Stockholm depuis mi-2016)")
        DI = SR.insider_rows()
        B3, COV = buys_3m(DI, [r.get('isin') or '' for r in rows], dates, T)
        del DI
        tS, t21 = int(np.searchsorted(dd, SR.CO_FROM['SE'])), int(np.searchsorted(dd, '2021-01-01'))
        SP = [('2016-2020', tS, t21), ('2021-2026', t21, T - 1)]
        cov = COV & okn
        ev_line('achat de dirigeant depuis 3 mois', events(B3 & cov, tS), SP)
        ev_line('achat et confirmation de tendance (screener)', events(B3 & SIG['conf'] & cov, tS), SP)
        ev_line('confirmation de tendance sans achat (repère)', events(~B3 & SIG['conf'] & cov, tS), SP)
        ev_line('zone du 🎯 des mêmes sociétés (repère)', events(zone & cov, tS), SP)
    except Exception as e:
        log(f"  confirmation de tendance : échec ({type(e).__name__} : {str(e)[:200]})")
    log(f"\nterminé en {time.time() - t00:.0f} s ; {SE.calls[0]} appels")


if __name__ == '__main__':
    main()
