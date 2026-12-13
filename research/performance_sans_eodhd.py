"""Courbe, volatilité et ratio de Sharpe de la méthode sans EODHD (13/12/2026). Retour de G. Coqueret le 13/12/2026 : « je n'ai
pas vu de rapport de performance, de rendements, de vol, de ratio de Sharpe, de courbe ». François, même jour, au lieu de reprendre
un mois d'EODHD : « trouver une autre solution ».

Idée : l'essentiel du biais du survivant vient du choix des sociétés liquides AUJOURD'HUI, qui ont grandi depuis. Mesuré avec EODHD
le 22/11/2026 (survivant_eodhd.py, seuil 1 M€, 2001-2026) : A, sociétés cotées et liquides aujourd'hui, +40,1 %/an ; B, sociétés
cotées, liquidité connue à la date, +23,0 (société moyenne +10,8) ; C, toutes, disparues comprises, +20,6. L'univers B se refait
sans EODHD : cours Yahoo de toutes les sociétés du catalogue éligibles au PEA, liquides ou non aujourd'hui, et échanges en euros
connus à la date (clôture ajustée des divisions mais pas des dividendes × volume, change Yahoo, moyenne sur 26 semaines). Il reste
les sociétés disparues : B → C, −2,4 points par an au seuil de 1 M€.

Mêmes règles et mêmes calculs que survivant_eodhd.py : chain() (sélection de _selection_sim2.py limitée aux sociétés liquides à
la date), rendements bornés à −95 % / +300 %, société moyenne = sociétés liquides à la date, sim30 de proba.py (26 semaines,
protection −30 %, frais 0,3 % par sens), 2001-2026.
 1. Contrôle au seuil de 1 M€ : bourses d'EODHD (sans Milan, Londres ni la Suisse), puis toutes les bourses de l'outil.
 2. Seuil du 🎯 en direct (3 M€) : rendement, volatilité, ratio de Sharpe (taux sans risque : Euribor 3 mois de la BCE, sinon
    0), pire baisse, par période et année par année, face à la société moyenne, à l'indice STOXX Europe 600 et à l'iShares STOXX
    Europe 600 (EXSA, dividendes réinvestis, depuis 2005).
 3. Courbe mensuelle (valeur de 1 € placé fin 2000), imprimée pour le graphique du README.
Lancé par « Recherche (à la demande) » (script performance_sans_eodhd.py), Yahoo seulement (aucun appel EODHD).
"""
import gc
import glob
import io
import json
import os
import runpy
import time
import urllib.request

import numpy as np
import pandas as pd

import proba as PB

log = PB.log
EODHD_EX = {'PA', 'DE', 'MC', 'AS', 'BR', 'LS', 'VI', 'HE', 'ST', 'CO', 'OL', 'IR'}
FXT = {'SEK': 'EURSEK=X', 'NOK': 'EURNOK=X', 'DKK': 'EURDKK=X', 'GBP': 'EURGBP=X', 'CHF': 'EURCHF=X', 'USD': 'EURUSD=X',
       'PLN': 'EURPLN=X'}
SUFCUR = {'ST': 'SEK', 'OL': 'NOK', 'CO': 'DKK', 'L': 'GBp', 'SW': 'CHF'}  # devise par défaut selon la bourse
BENCH = {'^STOXX': 'indice STOXX Europe 600 (sans dividendes)', 'EXSA.DE': 'iShares STOXX Europe 600 (EXSA, dividendes réinvestis)'}
ECB = 'https://data-api.ecb.europa.eu/service/data/FM/M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA?format=csvdata'


def universe():
    """Toutes les sociétés de l'outil et du catalogue éligibles au PEA, liquides ou non aujourd'hui : symbole → (secteur, devise)."""
    out = {}

    def cur(k, x):
        return x.get('currency') or SUFCUR.get(k.rsplit('.', 1)[-1], 'EUR')
    for k, v in json.load(open('../data/sectors/universe.json'))['items'].items():
        out[k] = (v.get('sector') or '?' + k, cur(k, v))
    for f in glob.glob('../data/societes/*.json'):
        for k, x in json.load(open(f))['items'].items():
            if x.get('pea') is not False and k not in out:
                out[k] = (x.get('sector') or '?' + k, cur(k, x))
    return out


def download(tick, adjusted):
    """Cours hebdomadaires Yahoo par lots : (clôture ajustée, clôture ajustée des divisions seulement, volume) si adjusted=False."""
    import yfinance as yf
    A, C, V = [], [], []
    tick = sorted(tick)
    for i in range(0, len(tick), 60):
        b, df = tick[i:i + 60], None
        for _ in range(3):
            try:
                df = yf.download(b, period='max', interval='1wk', auto_adjust=adjusted, progress=False, threads=True,
                                 group_by='column')
                break
            except Exception as e:
                log('lot', i, str(e)[:80])
                time.sleep(5)
        if df is None or df.empty:
            continue
        if not isinstance(df.columns, pd.MultiIndex):
            df.columns = pd.MultiIndex.from_product([df.columns, [b[0]]])
        A.append(df['Close' if adjusted else 'Adj Close'])
        if not adjusted:
            C.append(df['Close'])
            V.append(df['Volume'])
        time.sleep(1)

    def tidy(F, how):
        X = pd.concat(F, axis=1, sort=False)
        X = X.loc[:, ~X.columns.duplicated()]
        idx = pd.to_datetime(X.index)
        X.index = (idx.tz_localize(None) if idx.tz is not None else idx).normalize()
        X = X.sort_index()
        return X.resample('W-FRI').last() if how == 'last' else X.resample('W-FRI').sum(min_count=1)
    return tidy(A, 'last'), (tidy(C, 'last') if C else None), (tidy(V, 'sum') if V else None)


def euribor(idx):
    """Euribor 3 mois (BCE, % par an) par semaine ; None si la BCE est injoignable."""
    try:
        with urllib.request.urlopen(urllib.request.Request(ECB, headers={'User-Agent': 'euro-signal-recherche'}), timeout=30) as r:
            df = pd.read_csv(io.StringIO(r.read().decode('utf-8')))
        s = pd.Series(df['OBS_VALUE'].astype(float).values, index=pd.PeriodIndex(df['TIME_PERIOD'], freq='M'))
        w = s.reindex(pd.PeriodIndex(idx, freq='M')).ffill().bfill().values
        return (1 + w / 100) ** (1 / 52) - 1
    except Exception as e:
        log(f"  Euribor 3 mois (BCE) injoignable ({type(e).__name__}) : taux sans risque pris à 0")
        return None


def chain(P, V, dates, cols, secs, okmask):
    """Comme survivant_eodhd.chain : calculs de _selection_sim2.py puis proba.SIM, sélection limitée aux sociétés liquides à la date."""
    os.chdir('backtest')
    try:
        np.savez_compressed('long.npz', P=P.astype('float32'), V=V.astype('float32'), dates=np.array(dates),
                            cols=np.array(cols), sec=np.array(secs))
        G = {'__name__': 'selection_sim'}
        exec(compile(open('_selection_sim2.py').read().split('print("Écart avec')[0], '_selection_sim2.py', 'exec'), G)
        G['okn'] = G['okn'] & okmask
        exec(compile(PB.SIM, 'proba.SIM', 'exec'), G)
    finally:
        if os.path.exists('long.npz'):
            os.remove('long.npz')
        os.chdir('..')
    return G


def stats(x, rf):
    """Rendement annuel composé, volatilité, Sharpe, pire baisse, sur des rendements hebdomadaires."""
    x = np.asarray(x, float)
    eq = np.cumprod(1 + x)
    cg = eq[-1] ** (52 / len(x)) - 1
    vol = x.std(ddof=1) * np.sqrt(52)
    ex = x - (rf if rf is not None else 0.0)
    sh = ex.mean() * 52 / vol if vol > 0 else np.nan
    dd = (eq / np.maximum.accumulate(eq) - 1).min()
    return cg, vol, sh, dd


def fmt(s):
    cg, vol, sh, dd = s
    return f"{cg * 100:+5.1f} %/an, volatilité {vol * 100:4.1f} %, Sharpe {sh:4.2f}, pire baisse {dd * 100:4.0f} %"


def main():
    t00 = time.time()
    U = universe()
    log(f"univers : {len(U)} sociétés (outil et catalogue, éligibles au PEA, liquides ou non aujourd'hui)")
    t0 = time.time()
    Pa, Cr, Vo = download(list(U), adjusted=False)
    Pa = Pa.loc['1985':]
    idx = Pa.index
    Cr, Vo = Cr.reindex(index=idx, columns=Pa.columns), Vo.reindex(index=idx, columns=Pa.columns)
    cols = list(Pa.columns)
    log(f"cours hebdomadaires : {len(cols)} sociétés, {len(idx)} semaines, téléchargés en {time.time() - t0:.0f} s")
    FX0, _, _ = download(list(FXT.values()), adjusted=True)
    FX0 = FX0.reindex(idx)
    FX = FX0.ffill().bfill()
    rate = {'EUR': np.ones(len(idx))}
    for c, t in FXT.items():
        if t in FX.columns and FX[t].notna().any():
            rate[c] = FX[t].values
            log(f"  change EUR/{c} : depuis {FX0[t].first_valid_index().date()} (avant : premier cours connu)")
    cur = [U[c][1] for c in cols]
    den = np.vstack([rate['GBP'] * 100 if c == 'GBp' else rate.get(c, np.full(len(idx), np.nan)) for c in cur])
    nofx = sum(1 for c in cur if c != 'GBp' and c not in rate)
    tov = Cr.values.T * Vo.values.T / 5 / den
    liq = pd.DataFrame(tov.T).rolling(26, min_periods=13).mean().values.T
    Lg = runpy.run_path('backtest/_long.py', run_name='long_build')
    P, cut = Lg['clean'](Pa.values.T.astype(float))
    V = Vo.values.T.astype(float)
    dates = [str(d.date()) for d in idx]
    T = len(dates)
    t2001 = int(np.searchsorted(dates, '2001-01-01'))
    yrs = np.array([int(d[:4]) for d in dates])
    ERAS = [('2001-2008', t2001, int(np.searchsorted(yrs, 2009))), ('2009-2017', int(np.searchsorted(yrs, 2009)),
            int(np.searchsorted(yrs, 2018))), ('2018-2026', int(np.searchsorted(yrs, 2018)), T - 1)]
    valid = np.isfinite(P).sum(1) >= 104
    log(f"  séries coupées après un saut anormal : {cut} ; devise sans change : {nofx} sociétés ; deux ans de cours : {int(valid.sum())}")
    rf = euribor(idx)
    if rf is not None:
        log(f"  Euribor 3 mois (BCE) : moyenne 2001-2026 {((1 + rf[t2001:T - 1]).prod() ** (52 / (T - 1 - t2001)) - 1) * 100:.1f} % par an")
    rfw = rf[t2001 + 1:T] if rf is not None else None

    def run(lab, LIQ, ex=None):
        ever = np.nanmax(np.where(np.isfinite(liq), liq, 0), 1) >= LIQ
        keep = valid & ever & (np.array([c.rsplit('.', 1)[-1] in ex for c in cols]) if ex else True)
        ii = np.where(keep)[0]
        okm = np.nan_to_num(liq[ii]) >= LIQ
        t0 = time.time()
        G = chain(P[ii], V[ii], dates, [cols[i] for i in ii], [U[cols[i]][0] for i in ii], okm)
        G['t1997'] = t2001
        retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
        G['retw'] = retw
        okn = G['okn']
        mk = np.array([np.mean(retw[okn[:, t - 1], t]) if t and okn[:, t - 1].sum() > 30 else 0.0 for t in range(T)])
        G['mkw'] = mk
        R = G['sim30']()
        M = mk[t2001 + 1:T]
        n_liq = okn[:, t2001:].sum(0)
        log(f"\n{lab} : {len(ii)} sociétés liquides à un moment, {n_liq.mean():.0f} liquides par semaine en moyenne "
            f"(de {n_liq.min()} à {n_liq.max()}), calcul en {time.time() - t0:.0f} s")
        log("  sociétés liquides par semaine : " + ' · '.join(
            f"{y} {okn[:, (yrs == y)].sum(0).mean():.0f}" for y in (2001, 2004, 2008, 2012, 2016, 2020, 2024)))
        log(f"  méthode         2001-2026 : {fmt(stats(R, rfw))}")
        log(f"  société moyenne 2001-2026 : {fmt(stats(M, rfw))}")
        for el, a, b in ERAS:
            x, m = R[a - t2001:b - t2001], M[a - t2001:b - t2001]
            r_ = rfw[a - t2001:b - t2001] if rfw is not None else None
            log(f"  {el} : méthode {fmt(stats(x, r_))} · société moyenne {stats(m, r_)[0] * 100:+.1f} %/an")
        d = R - M
        blk = np.array([d[k:k + 26].sum() for k in range(0, len(d) - 25, 26)])
        log(f"  écart avec la société moyenne : {(stats(R, None)[0] - stats(M, None)[0]) * 100:+.1f} points par an "
            f"(t {blk.mean() / (blk.std(ddof=1) / np.sqrt(len(blk))):.1f})")
        del G
        gc.collect()
        return R, M

    R1, M1 = run('1. Contrôle : univers B, seuil 1 M€, bourses d\'EODHD (EODHD : +23,0 %/an, société moyenne +10,8)', 1e6, EODHD_EX)
    run('1. Contrôle : univers B, seuil 1 M€, toutes les bourses de l\'outil', 1e6)
    run('2. Seuil du 🎯 en direct : univers B, 3 M€, bourses d\'EODHD (EODHD, univers C : +18,7 %/an, pire baisse −49 %)', 3e6, EODHD_EX)
    R, M = run('2. Seuil du 🎯 en direct : univers B, 3 M€, toutes les bourses de l\'outil', 3e6)

    wk = pd.to_datetime(dates[t2001 + 1:T])
    log("\n  année par année (méthode · société moyenne) :")
    ys = pd.Series(R, index=wk).groupby(wk.year).apply(lambda s: np.prod(1 + s) - 1)
    ym = pd.Series(M, index=wk).groupby(wk.year).apply(lambda s: np.prod(1 + s) - 1)
    log('  ' + ' · '.join(f"{y} {ys[y] * 100:+.0f} / {ym[y] * 100:+.0f}" for y in ys.index))
    log(f"  années positives : méthode {np.mean(ys > 0) * 100:.0f} %, société moyenne {np.mean(ym > 0) * 100:.0f} % ; "
        f"méthode devant la société moyenne {np.mean(ys > ym) * 100:.0f} % des années ; pire année méthode {ys.min() * 100:+.0f} % ({ys.idxmin()})")

    BX, _, _ = download(list(BENCH), adjusted=True)
    BX = BX.reindex(idx)
    bench = {}
    for t, lab in BENCH.items():
        if t not in BX.columns or BX[t].notna().sum() < 52:
            log(f"  {lab} : indisponible")
            continue
        r = BX[t].pct_change().values[t2001 + 1:T]
        ok = np.isfinite(r)
        a = int(np.argmax(ok))
        bench[t] = (a, np.nan_to_num(r))
        rr = rfw[a:] if rfw is not None else None
        log(f"  {lab}, depuis {dates[t2001 + 1 + a]} : {fmt(stats(np.nan_to_num(r[a:]), rr))} · méthode sur les mêmes dates : "
            f"{fmt(stats(R[a:], rr))}")

    log("\n3. Courbe mensuelle (valeur de 1 € placé fin 2000 ; fonds depuis son premier cours, partant de la valeur de la méthode) :")
    eq, em = np.cumprod(1 + R), np.cumprod(1 + M)
    eq1, em1 = np.cumprod(1 + R1), np.cumprod(1 + M1)
    eb = {}
    for t, (a, r) in bench.items():
        e = np.full(len(R), np.nan)
        e[a:] = (eq[a - 1] if a else 1.0) * np.cumprod(1 + r[a:])
        eb[t] = e
    s = pd.DataFrame({'methode': eq, 'moyenne': em, **eb, 'methode_1M_eodhd': eq1, 'moyenne_1M_eodhd': em1}, index=wk)
    mo = s.groupby([wk.year, wk.month]).last()
    log('mois;' + ';'.join(s.columns))
    for (y, m), row in mo.iterrows():
        log(f"{y}-{m:02d};" + ';'.join('' if not np.isfinite(v) else f"{v:.4f}" for v in row.values))
    log(f"\nterminé en {time.time() - t00:.0f} s")


if __name__ == '__main__':
    main()
