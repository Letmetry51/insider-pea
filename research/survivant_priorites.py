"""Deux signaux des screeners de François en priorité dans la sélection, sur 25 ans sans biais du survivant (29/11/2026, suite de
survivant_screeners.py ; François : « Est-ce qu'il reste des tests à faire? Si oui, faire ce qui est pertinent »).

Dans la zone du 🎯, deux screeners de François ont fait mieux que la zone seule dans chaque période (écart à 6 mois avec la société
moyenne, une entrée par société et par semestre ; zone seule +2,7 / +1,2 / +2,1) : pré-short-squeeze v1.0 (8 critères sur 11)
+5,3 / +2,7 / +3,1, points et figures (code exact) +4,4 / +2,5 / +2,2. Seuls, ils ne battent pas la société moyenne (−0,8 et +0,1).
La mesure par événement ne dit pas ce que ferait la sélection (la cassure en points et figures sur clôtures, mieux dans la zone le
28/11/2026, a fait −0,4 point par an une fois en priorité : survivant_benefices.py) : chacun est donc mis en priorité dans l'ordre
de la sélection de base, juste après 🔊 et 📣 (4 🎯 + 1 📣, tranches de 26 semaines, frais 0,3 % par sens, protection −30 %), puis
les deux ensemble. Signaux de survivant_screeners.signals (cours journaliers EODHD, balayage le vendredi, sociétés liquides).
Règle fixée avant : une priorité n'est proposée à François que si elle bat la sélection de base dans chacune des 3 périodes avec
t ≥ 3 (comparaisons multiples : une douzaine de croisements screener × zone regardés les 28 et 29/11/2026, un ou deux « mieux
partout » sont attendus par hasard).
Lancé par « Recherche (à la demande) » (script survivant_priorites.py), environ 15 minutes, environ 8 300 appels EODHD. Cours en
mémoire seulement ; la clé n'est jamais affichée.
"""
import concurrent.futures as cf
import gc
import time

import numpy as np

import survivant_benefices as SB
import survivant_eodhd as SE
import survivant_screeners as SS
import survivant_valeur as SV

log = SE.log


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
    P, V, liq, cols, secs, dates, T, t2001, ERAS, t00, rows = (D[k] for k in (
        'P', 'V', 'liq', 'cols', 'secs', 'dates', 'T', 't2001', 'ERAS', 't00', 'rows'))
    N = len(cols)
    G = SE.chain(P, V, dates, cols, secs, liq >= SE.LIQ)
    del D, V
    gc.collect()
    G['t1997'] = t2001
    G['retw'] = retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
    okn = G['okn']
    G['mkw'] = np.array([np.mean(retw[okn[:, t - 1], t]) if t and okn[:, t - 1].sum() > 30 else 0.0 for t in range(T)])
    Pw = G['P']
    fri = np.array([np.datetime64(d, 'D').astype(int) for d in dates])
    FXd = SV.fx_table({r['cur'] for r in rows}, dates)
    SQ, PF = np.zeros((N, T), bool), np.zeros((N, T), bool)
    t0, errs = time.time(), {}

    def one(i):
        x, e = SE.get(f"eod/{cols[i]}", **{'from': SE.START})
        return i, x, e
    with cf.ThreadPoolExecutor(8) as pool:
        for i, x, e in pool.map(one, range(N)):
            if e:
                errs[e] = errs.get(e, 0) + 1
                continue
            try:
                o, _ = SS.signals(x, Pw[i], fri, FXd.get(rows[i]['cur'], np.ones(T)))
                SQ[i], PF[i] = o['sq'], o['pf']
            except Exception as ex:
                errs[type(ex).__name__] = errs.get(type(ex).__name__, 0) + 1
    SQ &= okn
    PF &= okn
    log(f"\nUnivers C : {N} sociétés ; cours journaliers en {time.time() - t0:.0f} s, erreurs {errs or 'aucune'} ; semaines-sociétés "
        f"signalées : pré-squeeze {int(SQ.sum())}, points et figures {int(PF.sum())}")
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
        log(f"  {lab:46s} {an(R):+5.1f} %/an, pire baisse {dd_(R):.0f} % (" +
            ' · '.join(f"{el} {an(seg(R, a, b)):+.1f} / {dd_(seg(R, a, b)):.0f} %" for el, a, b in ERAS) + ')')
    R0 = run(SEL0)
    line('sélection de base', R0)
    for lab, MASK in (('pré-short-squeeze en priorité', SQ), ('points et figures (code exact) en priorité', PF),
                      ('l\'un ou l\'autre en priorité', SQ | PF)):
        pk = SB.make_pick_pf(G, MASK)
        same = np.mean([pk(t) == list(SEL0[t]) for t in range(t2001, T - 1, 13)]) * 100
        S = {t: pk(t, use_pf=True) for t in range(t2001, T - 1)}
        diff = np.mean([S[t] != list(SEL0[t]) for t in range(t2001, T - 1)]) * 100
        R = run(S)
        line(lab, R)
        d = R - R0
        sg = [seg(d, a, b).mean() * 5200 for _, a, b in ERAS]
        blk = np.array([d[k:k + 26].sum() for k in range(0, len(d) - 25, 26)])
        tv = blk.mean() / (blk.std(ddof=1) / np.sqrt(len(blk)))
        v = ' → BAT LA SÉLECTION : à proposer à François' if all(x > 0 for x in sg) and tv >= 3 else ' → rejeté'
        log("    − sélection : " + ' · '.join(f"{el} {x:+5.1f}" for (el, _, _), x in zip(ERAS, sg)) +
            f" pts/an (t {tv:4.1f}) ; semaines différentes {diff:.0f} % ; copie identique sans la priorité {same:.0f} %{v}")
    log(f"\nterminé en {time.time() - t00:.0f} s ; {SE.calls[0]} appels")


if __name__ == '__main__':
    main()
