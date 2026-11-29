"""Révisions des analystes sur 2018-2026, sans biais du survivant (29/11/2026, François : « Peux-tu tester ça : Les idées sans
historique : potentiel des analystes, coût d'emprunt des titres, avis des comités d'IA, catalyseurs biotech »).

Le potentiel affiché par l'outil (objectif de cours moyen des analystes / cours) n'a pas d'historique : Yahoo et EODHD ne donnent
que l'objectif du jour, et l'historique des changements d'objectif de Yahoo est vide pour les sociétés européennes (sondage du
29/11/2026, sonde_sans_historique.py : 0 à 3 sociétés sur 12 par pays, une ligne chacune, contre 8 sur 8 aux États-Unis). EODHD
garde en revanche, pour chaque période close, la dernière photographie des bénéfices par action attendus par les analystes
(Earnings::Trend : moyenne du jour et d'il y a 7, 30, 60 et 90 jours, révisions à la hausse et à la baisse sur 30 jours, nombre
d'analystes, croissance attendue), depuis fin 2017 pour la plupart des sociétés suivies. C'est l'autre lecture des analystes :
la révision des bénéfices attendus (Chan, Jegadeesh et Lakonishok, 1996 : les cours suivent les révisions pendant des mois).

Datation, pour ne rien voir avant l'heure : une photographie « trimestre en cours » (0q) ou « exercice en cours » (0y) est prise,
au plus tard, juste avant la publication des résultats de la période ; elle est donc lue à la date de publication (Earnings::History),
ou 75 jours après la fin d'un trimestre et 100 jours après la fin d'un exercice si la date manque. Contrôle : part des photographies
0q dont la moyenne du jour égale (à 2 % près) l'attendu de la publication (une photographie prise après coup s'en écarterait).
Signaux, connus depuis 13 semaines au plus : révision sur 90 jours de l'exercice en cours ((moyenne du jour − moyenne d'il y a
90 jours) / |moyenne d'il y a 90 jours|, hausse au-delà de +2 %, baisse sous −2 %) ; idem du trimestre ; solde des révisions sur
30 jours ((hausses − baisses) / analystes) ; croissance attendue de l'exercice (en trois tiers).
Mesures (univers C, 2018-2026, deux moitiés 2018-2021 et 2022-2026) : écart à 6 mois avec la société moyenne, une semaine sur 4,
pour toutes les sociétés liquides puis pour la zone du 🎯 ; sélection en direct (filtre des comptes, protection −30 %) sans les
sociétés dont la dernière photographie (trimestre ou exercice) montre une révision à la baisse.
Règle fixée avant : rien ne peut changer (pas de données avant 2018, la règle des 3 périodes 1998-2008, 2009-2017, 2018-2026 ne
peut pas être remplie) ; un filtre qui ferait mieux sur 2018-2026 avec t ≥ 3 et dans les deux moitiés serait noté pour la revue du
31/01/2027, avec le suivi en direct déjà en place (archive des révisions depuis le 22/10/2026, data/history/estimates.json.gz).
Lancé par « Recherche (à la demande) » (script revisions_analystes.py), environ 35 minutes, environ 27 000 appels EODHD (10 par
société pour les comptes). Cours et comptes en mémoire seulement (fichiers temporaires du calcul en JavaScript effacés aussitôt) ;
la clé n'est jamais affichée.
"""
import concurrent.futures as cf
import gc
import time
from datetime import date, timedelta

import numpy as np

import revue_pistes as RP
import survivant_benefices as SB
import survivant_comptes as SC
import survivant_eodhd as SE
import survivant_facteurs as SF
import survivant_valeur as SV

log = SE.log
FLT_T = SV.FLT + ',Earnings::Trend'
UP, DOWN = .02, -.02


def trend_rows(x):
    """Photographies passées : (fin de période, type 0q / 0y, moyenne du jour, il y a 90 jours, hausses 30 j, baisses 30 j,
    analystes, croissance attendue)."""
    tr = x.get('Earnings::Trend')
    if tr is None and isinstance(x.get('Earnings'), dict):
        tr = x['Earnings'].get('Trend')
    out, today = [], time.strftime('%Y-%m-%d')
    if isinstance(tr, dict):
        for k, e in tr.items():
            if not isinstance(e, dict):
                continue
            p, per = str(e.get('date') or k or '')[:10], str(e.get('period') or '')
            if len(p) != 10 or per not in ('0q', '0y') or p >= today:
                continue
            out.append((p, per, SC.num(e.get('epsTrendCurrent')), SC.num(e.get('epsTrend90daysAgo')),
                        SC.num(e.get('epsRevisionsUpLast30days')), SC.num(e.get('epsRevisionsDownLast30days')),
                        SC.num(e.get('earningsEstimateNumberOfAnalysts')), SC.num(e.get('growth'))))
    return sorted(out)


def fundamentals_t(cols):
    out, errs = {}, {}

    def one(i):
        x, err = SE.get('fundamentals/' + cols[i], filter=FLT_T)
        return i, x, err
    t0 = time.time()
    with cf.ThreadPoolExecutor(8) as pool:
        for n, (i, x, err) in enumerate(pool.map(one, range(len(cols)))):
            if err or not isinstance(x, dict):
                errs[err or 'vide'] = errs.get(err or 'vide', 0) + 1
                continue
            years, cur = SV.to_years(x)
            eh, tr = SB.earnings_hist(x), trend_rows(x)
            if years or eh or tr:
                out[i] = {'years': years, 'currency': cur, 'sector': x.get('General::Sector') or '',
                          'industry': x.get('General::Industry') or '', 'eh': eh, 'tr': tr}
            if n % 500 == 499:
                log(f"  comptes : {n + 1} sociétés en {time.time() - t0:.0f} s")
    log(f"  comptes : {sum(1 for v in out.values() if v['years'])} sociétés sur {len(cols)} avec des exercices ; photographies des "
        f"analystes pour {sum(1 for v in out.values() if v['tr'])} sociétés ({sum(len(v['tr']) for v in out.values())}) ; en "
        f"{time.time() - t0:.0f} s ; erreurs {errs or 'aucune'}")
    return out


def trend_weeks(F, dates, T, N):
    """Signaux connus depuis 13 semaines au plus (dernière photographie lue) ; contrôle de datation."""
    REVA, REVY, REVQ, BR, GR = (np.full((N, T), np.nan, np.float32) for _ in range(5))
    dd = np.array(dates)
    same, tot, dated, n_all = 0, 0, 0, 0
    for i, f in F.items():
        rd = {p: (d, e) for p, d, _a, e in f.get('eh') or []}
        rows = []
        for p, per, cur, ago90, up30, dn30, na, gr in f.get('tr') or []:
            n_all += 1
            hit = rd.get(p)
            if hit is None:  # fin de période décalée de quelques jours entre les deux parties d'EODHD
                q = date.fromisoformat(p)
                for k in range(1, 8):
                    hit = rd.get(str(q + timedelta(days=k))) or rd.get(str(q - timedelta(days=k)))
                    if hit:
                        break
            if hit and hit[0] > p:
                known = hit[0]
                dated += 1
                if per == '0q' and hit[1] is not None and cur is not None and abs(hit[1]) >= .01:
                    tot += 1
                    same += abs(cur - hit[1]) <= .02 * abs(hit[1])
            else:
                known = str(date.fromisoformat(p) + timedelta(days=75 if per == '0q' else 100))
            rows.append((known, per, cur, ago90, up30, dn30, na, gr))
        rows.sort()
        for k, (known, per, cur, ago90, up30, dn30, na, gr) in enumerate(rows):
            w = int(np.searchsorted(dd, known, side='left')) + 1  # le vendredi suivant la date de lecture
            if w >= T:
                continue
            b = min(w + 13, T)
            if cur is not None and ago90 is not None and abs(ago90) >= .01:
                rv = float(np.clip((cur - ago90) / abs(ago90), -2, 2))
                (REVY if per == '0y' else REVQ)[i, w:b] = rv
                REVA[i, w:b] = rv
            if na and na > 0 and up30 is not None and dn30 is not None:
                BR[i, w:b] = float((up30 - dn30) / na)
            if gr is not None:
                GR[i, w:b] = float(np.clip(gr, -5, 5))
    log(f"  photographies 0q / 0y : {n_all} ; datées par une publication {dated} ({dated / max(n_all, 1) * 100:.0f} %) ; trimestres "
        f"dont la moyenne du jour égale l'attendu de la publication à 2 % près : {same} sur {tot} ({same / max(tot, 1) * 100:.0f} %)")
    return REVA, REVY, REVQ, BR, GR


def main():
    u, err = SE.get('user')
    used = int((u or {}).get('apiRequests') or 0)
    if str((u or {}).get('apiRequestsDate') or '') != time.strftime('%Y-%m-%d', time.gmtime()):
        used = 0
    if used > 60000:  # ce test en prend environ 27 000, limite 100 000 par jour
        log(f"{used} appels EODHD déjà utilisés aujourd'hui : relancer après la remise à zéro du compteur")
        return
    D = SE.prepare()
    if D is None:
        return
    P, C, V, liq, cols, secs, dates, T, t2001, ERAS, t00, dl, rows = (D[k] for k in (
        'P', 'C', 'V', 'liq', 'cols', 'secs', 'dates', 'T', 't2001', 'ERAS', 't00', 'dl', 'rows'))
    N = len(cols)
    dd = np.array(dates)
    F = fundamentals_t(cols)
    A, _F9, _BAD, _YI, _ALT, _BEN = SF.dates_plus(F, cols, secs, dates, T)
    REVA, REVY, REVQ, BR, GR = trend_weeks(F, dates, T, N)
    del F, C
    gc.collect()

    G = SE.chain(P, V, dates, cols, secs, liq >= SE.LIQ)
    del D, V
    gc.collect()
    G['t1997'] = t2001
    G['retw'] = retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
    okn = G['okn']
    G['mkw'] = np.array([np.mean(retw[okn[:, t - 1], t]) if t and okn[:, t - 1].sum() > 30 else 0.0 for t in range(T)])
    mom, trend, s26, mpn, v52 = (G[k] for k in ('mom', 'trend', 's26', 'mpn', 'v52'))
    zone = okn & trend & (s26 >= .14) & (mom >= .3) & (mom <= 2) & ~(mpn < 1 / 3) & ~(v52 >= .8)
    Cc = np.concatenate([np.zeros((N, 1)), np.cumsum(np.log1p(retw), 1)], 1)
    t18, t22 = int(np.searchsorted(dd, '2018-01-01')), int(np.searchsorted(dd, '2022-01-01'))
    SP = [('2018-2021', t18, t22), ('2022-2026', t22, T - 1)]
    log(f"\nUnivers C : {N} sociétés")

    log("\n0. Couverture : part des semaines-sociétés investissables avec une révision connue depuis 13 semaines (toutes ; exercice ; "
        "trimestre ; zone du 🎯)")
    for y in range(2018, 2027):
        a, b = int(np.searchsorted(dd, f'{y}-01-01')), min(int(np.searchsorted(dd, f'{y + 1}-01-01')), T - 1)
        inv, zn = okn[:, a:b], zone[:, a:b]
        cov = [np.isfinite(M[:, a:b][inv]).mean() * 100 for M in (REVA, REVY, REVQ)]
        cz = np.isfinite(REVA[:, a:b][zn]).mean() * 100 if zn.any() else np.nan
        log(f"  {y} : {cov[0]:.0f} % ; {cov[1]:.0f} % ; {cov[2]:.0f} % ; zone {cz:.0f} %")

    def fwd(t):
        return np.expm1(Cc[:, t + 27] - Cc[:, t + 1])

    def groups_line(lab, base, mask):
        cells, allx, blk = [], [], {}
        for el, a, b in SP:
            xs = []
            for t in range(a, min(b, T - 28), 4):
                s = base[:, t] & mask[:, t]
                if s.sum() >= 3:
                    fw = fwd(t)
                    e = np.nanmean(fw[s]) - np.nanmean(fw[okn[:, t]])
                    xs.append(e)
                    blk.setdefault((t - t18) // 26, []).append(e)
            cells.append(f"{el} {np.mean(xs) * 100 if xs else np.nan:+5.1f}")
            allx += xs
        bm = np.array([np.mean(v) for v in blk.values()])
        tv = bm.mean() / (bm.std(ddof=1) / np.sqrt(len(bm))) if len(bm) > 2 else np.nan
        n = int(sum((base[:, t] & mask[:, t]).sum() for t in range(t18, T - 28, 4)))
        log(f"  {lab:46s} {np.mean(allx) * 100 if allx else np.nan:+5.1f} (t {tv:4.1f}, {n} semaines-sociétés) · " + ' · '.join(cells))

    with np.errstate(invalid='ignore'):
        gq = {}
        for t in range(T):
            k = okn[:, t] & np.isfinite(GR[:, t])
            if k.sum() >= 30:
                gq[t] = np.nanpercentile(GR[k, t], [100 / 3, 200 / 3])
        GQ = np.full((N, T), -1, np.int8)
        for t, (a, b) in gq.items():
            k = np.isfinite(GR[:, t])
            GQ[k, t] = np.where(GR[k, t] <= a, 0, np.where(GR[k, t] <= b, 1, 2))
        masks = [('révisé à la hausse (> +2 % en 90 jours)', REVA > UP), ('stable', (REVA >= DOWN) & (REVA <= UP)),
                 ('révisé à la baisse (< −2 %)', REVA < DOWN), ('pas de révision connue', ~np.isfinite(REVA)),
                 ('  exercice révisé à la hausse', REVY > UP), ('  exercice révisé à la baisse', REVY < DOWN),
                 ('  trimestre révisé à la hausse', REVQ > UP), ('  trimestre révisé à la baisse', REVQ < DOWN),
                 ('solde des révisions sur 30 jours > 0', BR > 0), ('solde < 0', BR < 0),
                 ('croissance attendue : tiers haut', GQ == 2), ('croissance attendue : tiers bas', GQ == 0)]
    for title, base in (("1. Toutes les sociétés liquides", okn), ("2. Zone du 🎯", zone)):
        log(f"\n{title} : écart à 6 mois avec la société moyenne (points ; une semaine sur 4 ; t sur des blocs de 26 semaines)")
        groups_line('toutes (repère)', base, np.ones_like(okn))
        for lab, m in masks:
            groups_line(lab, base, m)

    log("\n3. Sélection en direct (filtre des comptes, protection −30 %) sans les sociétés qui viennent d'être révisées à la baisse")
    SEL0 = G['SEL']

    def run(S):
        G['SEL'] = S
        R1 = G['sim30']()
        G['SEL'] = SEL0
        return R1

    def seg(R, a, b):
        return R[a - t2001:b - t2001]
    an = lambda R: (np.prod(1 + R) ** (52 / len(R)) - 1) * 100  # noqa: E731

    def dd_(R):
        e = np.cumprod(1 + R)
        return (e / np.maximum.accumulate(e) - 1).min() * 100

    def line(lab, R):
        log(f"  {lab:46s} " + ' · '.join(f"{el} {an(seg(R, a, b)):+.1f} %/an, pire baisse {dd_(seg(R, a, b)):.0f} %" for el, a, b in SP))

    pick = RP.make_pick(G)
    S_live = {t: pick(t, A=A, mode='live') for t in range(t2001, T - 1)}
    R_live = run(S_live)
    line('sélection en direct', R_live)
    with np.errstate(invalid='ignore'):
        down = REVA < DOWN
    share = np.mean([np.mean(down[s, t]) for t, s in S_live.items() if len(s) and t >= t18]) * 100
    pk = RP.make_pick(dict(G, okn=okn & ~down))
    R = run({t: pk(t, A=A, mode='live') for t in range(t2001, T - 1)})
    line('sans révision à la baisse', R)
    d = (R - R_live)[t18 - t2001:]
    blk = np.array([d[k:k + 26].sum() for k in range(0, len(d) - 25, 26)])
    tv = blk.mean() / (blk.std(ddof=1) / np.sqrt(len(blk))) if len(blk) > 2 else np.nan
    halves = [seg(R - R_live, a, b).mean() * 5200 for _, a, b in SP]
    keep = all(x > 0 for x in halves) and tv >= 3
    log(f"    − en direct : {' · '.join(f'{el} {x:+5.1f}' for (el, _, _), x in zip(SP, halves))} pts/an (t {tv:4.1f}) ; lignes "
        f"concernées dans la sélection en direct {share:.1f} % → {'à noter pour la revue du 31/01/2027' if keep else 'rien à noter'}")
    log(f"\nterminé en {time.time() - t00:.0f} s ; {SE.calls[0]} appels")


if __name__ == '__main__':
    main()
