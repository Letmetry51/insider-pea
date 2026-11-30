"""Avis d'un comité d'IA rejoué sur le passé sans qu'il connaisse la suite (29/11/2026, François : « Peux-tu tester ça : Les idées
sans historique : potentiel des analystes, coût d'emprunt des titres, avis des comités d'IA, catalyseurs biotech »).

Un avis d'IA ne se teste pas sur le passé avec un modèle récent : il connaît ce qui s'est passé jusqu'à sa date d'entraînement.
Un modèle sorti à une date ne peut en revanche rien savoir de la suite. Claude Sonnet 4.5 (claude-sonnet-4-5-20250929) est sorti
le 29/09/2025 et répond encore (sondage du 29/11/2026, sonde_sans_historique.py) : il juge ici, le premier vendredi de chaque mois
d'octobre 2025 à août 2026 (11 dates), chaque société de la zone du 🎯 de l'univers C ce jour-là, avec seulement ce qu'on pouvait
savoir à la date : cours (hausse sur 1, 3, 6 et 12 mois, écart au plus haut d'un an, volatilité, échanges par jour), derniers comptes
annuels publiés (lus 120 jours après la clôture, comme les autres tests), capitalisation, PER, cours / fonds propres, F-score de
Piotroski et zone d'Altman, et ses 10 derniers titres de presse (actualités EODHD des 90 jours précédents).
Le comité reprend l'esprit du Comité IA d'OAD Bourse (13 experts) : Graham, Piotroski, Altman, Greenblatt, Penman, Soros
(réflexivité), momentum, détection de FOMO et de capitulation, actualité, risque, secteur, avantage durable, et un président qui
tranche : ACHETER, NEUTRE ou ÉVITER, avec une conviction de 0 à 100, pour un achat gardé environ 6 mois (la règle des 5 ans du PEA
et la gestion de ligne après l'achat, sans objet pour choisir une action, sont laissées de côté).
Mesures : hausse sur 13 semaines (et 26 pour les dates jusqu'en mai 2026) de chaque société face à la moyenne des sociétés de la
zone le même jour ; par verdict ; corrélation de rang entre conviction et hausse, date par date ; cinquième le mieux noté moins
cinquième le moins bien noté ; 5 sociétés les mieux notées face aux 5 choix de la sélection en direct.
Règle fixée avant : rien ne change (une seule période de 11 mois, horizons qui se chevauchent : un comité qui semblerait meilleur
pourrait l'être par hasard) ; si les ACHETER font mieux que les ÉVITER d'au moins 2 points à 13 semaines sur au moins 8 dates sur
11, l'avis du comité serait ajouté à la mesure en direct des lectures de l'IA (suivi_ia.py), pour être jugé à l'été 2027.
Budget plafonné à 9 $ (prix publics de Sonnet 4.5 : 3 $ par million de jetons lus, 15 $ écrits ; consigne mise en cache) ; le
coût est affiché. Lancé par « Recherche (à la demande) » (script comite_ia_passe.py), environ 30 minutes, environ 12 000 appels
EODHD (cours, comptes des sociétés de la zone, actualités). Cours, comptes et avis en mémoire seulement ; aucune clé affichée.
"""
import concurrent.futures as cf
import gc
import json
import os
import threading
import time
from datetime import date, timedelta

import numpy as np
import pandas as pd
import requests

import catalyseurs_biotech as CB
import revue_pistes as RP
import survivant_eodhd as SE
import survivant_facteurs as SF
import survivant_valeur as SV

log = SE.log
MODEL, RELEASE = 'claude-sonnet-4-5-20250929', '2025-09-29'
PRICE = (3.0, 15.0, 3.75, 0.30)  # $ par million de jetons : lus, écrits, mis en cache, relus du cache
BUDGET = 9.0
FIRST, LAST = '2025-10-01', '2026-08-31'
ALTN = {1: 'sûre', 2: 'grise', 3: 'détresse'}
SYSTEME = """Tu es le président d'un comité d'investissement de 13 experts qui conseille un investisseur particulier français. Il
achète des actions européennes dans son PEA et les garde environ six mois. On te donne, pour une société et une date, ce qu'on
pouvait savoir ce jour-là : parcours du cours, derniers comptes annuels publiés, valorisation et titres de presse récents. Juge
à cette date, avec ces informations et ce que tu savais de la société avant cette date ; n'invente aucun fait.

Chaque expert note la société de 0 (à éviter) à 10 (achat très convaincant) de son point de vue :
1. Benjamin Graham : valeur, marge de sécurité, nombre de Graham ;
2. Joseph Piotroski : solidité et amélioration des comptes (F-score) ;
3. Edward Altman : risque de défaillance (zone d'Altman, dette) ;
4. Joel Greenblatt : formule magique (rendement du capital, rendement bénéficiaire) ;
5. Stephen Penman : qualité des bénéfices, bénéfice au-delà du coût des fonds propres ;
6. George Soros : réflexivité, le récit et le cours se renforcent-ils ou vont-ils se retourner ?
7. Analyste momentum : force et régularité de la tendance ;
8. Détecteur de FOMO et de capitulation : euphorie de foule ou panique excessive ;
9. Analyste de l'actualité : ce que disent les titres récents pour les six prochains mois ;
10. Gérant du risque : volatilité, liquidité, risque de forte chute ;
11. Expert du secteur : cycle, concurrence, position de la société ;
12. Investisseur de long terme : avantage durable, qualité de la direction ;
puis toi, président (13), tu tranches pour un achat gardé environ six mois : ACHETER, NEUTRE ou EVITER, avec une conviction de
0 à 100 (100 : achat le plus convaincant).

Réponds uniquement par un objet JSON sur une ligne, sans texte autour :
{"notes": [12 entiers de 0 à 10 dans l'ordre des experts], "verdict": "ACHETER" | "NEUTRE" | "EVITER", "conviction": entier de 0 à
100, "raison": "une phrase de 25 mots au plus"}"""
_lock = threading.Lock()
SPENT = {'cost': 0.0, 'calls': 0, 'fail': 0, 'in': 0, 'out': 0, 'cr': 0, 'cw': 0}


def ask(user):
    """Avis du comité (texte de la réponse) ; None si l'API refuse ou ne répond pas. Coût ajouté à SPENT."""
    key = os.environ.get('ANTHROPIC_API_KEY', '').strip()
    body = {'model': MODEL, 'max_tokens': 400, 'temperature': 0,
            'system': [{'type': 'text', 'text': SYSTEME, 'cache_control': {'type': 'ephemeral'}}],
            'messages': [{'role': 'user', 'content': user}]}
    H = {'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'}
    for a in range(4):
        try:
            r = requests.post('https://api.anthropic.com/v1/messages', headers=H, json=body, timeout=120)
        except Exception:
            time.sleep(5 * (a + 1))
            continue
        if r.status_code == 200:
            j = r.json()
            u = j.get('usage') or {}
            ni, no = int(u.get('input_tokens') or 0), int(u.get('output_tokens') or 0)
            cr, cw = int(u.get('cache_read_input_tokens') or 0), int(u.get('cache_creation_input_tokens') or 0)
            with _lock:
                SPENT['calls'] += 1
                SPENT['in'] += ni
                SPENT['out'] += no
                SPENT['cr'] += cr
                SPENT['cw'] += cw
                SPENT['cost'] += (ni * PRICE[0] + no * PRICE[1] + cw * PRICE[2] + cr * PRICE[3]) / 1e6
            return ''.join(b.get('text') or '' for b in j.get('content') or [] if b.get('type') == 'text')
        if r.status_code in (429, 500, 502, 503, 529):
            time.sleep(10 * (a + 1))
            continue
        with _lock:
            SPENT['last_err'] = f'HTTP {r.status_code}'
        return None
    return None


def parse(txt):
    try:
        x = json.loads(txt[txt.index('{'):txt.rindex('}') + 1])
        v = str(x.get('verdict') or '').upper().replace('É', 'E')
        c = int(x.get('conviction'))
        if v in ('ACHETER', 'NEUTRE', 'EVITER') and 0 <= c <= 100:
            return v, c, str(x.get('raison') or '')[:200]
    except Exception:
        pass
    return None


def money(x, cur):
    if x is None or not np.isfinite(x):
        return 'inconnu'
    a = abs(x)
    s = f"{x / 1e9:.2f} Md" if a >= 1e9 else f"{x / 1e6:.0f} M" if a >= 1e6 else f"{x:.0f}"
    return f"{s} {cur}"


def main():
    if not os.environ.get('ANTHROPIC_API_KEY', '').strip():
        log("Secret ANTHROPIC_API_KEY absent : rien à faire.")
        return
    u, err = SE.get('user')
    used = int((u or {}).get('apiRequests') or 0)
    if str((u or {}).get('apiRequestsDate') or '') != time.strftime('%Y-%m-%d', time.gmtime()):
        used = 0
    if used > 80000:  # ce test en prend environ 12 000, limite 100 000 par jour
        log(f"{used} appels EODHD déjà utilisés aujourd'hui : relancer après la remise à zéro du compteur")
        return
    D = SE.prepare()
    if D is None:
        return
    P, C, V, liq, cols, secs, dates, T, t00, rows = (D[k] for k in ('P', 'C', 'V', 'liq', 'cols', 'secs', 'dates', 'T', 't00',
                                                                      'rows'))
    N = len(cols)
    dd = np.array(dates)
    G = SE.chain(P, V, dates, cols, secs, liq >= SE.LIQ)
    retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
    okn = G['okn']
    mom, trend, s26, mpn, v52 = (G[k] for k in ('mom', 'trend', 's26', 'mpn', 'v52'))
    zone = okn & trend & (s26 >= .14) & (mom >= .3) & (mom <= 2) & ~(mpn < 1 / 3) & ~(v52 >= .8)
    Cc = np.concatenate([np.zeros((N, 1)), np.cumsum(np.log1p(retw), 1)], 1)
    rel = str(date.fromisoformat(RELEASE) + timedelta(days=3))
    TS = []
    for m in pd.period_range(FIRST[:7], LAST[:7], freq='M'):
        k = int(np.searchsorted(dd, max(f"{m}-01", rel)))
        if k < T - 14 and dates[k][:7] == str(m):
            TS.append(k)
    cand = {t: [int(i) for i in np.where(zone[:, t])[0]] for t in TS}
    U = sorted({i for v in cand.values() for i in v})
    log(f"\n0. Dates de décision : {', '.join(dates[t] for t in TS)} ; sociétés de la zone par date : "
        f"{', '.join(str(len(cand[t])) for t in TS)} ; {len(U)} sociétés différentes ; modèle {MODEL} (sorti le {RELEASE})")

    names = CB.names_of(rows)
    Fs = SV.fundamentals([cols[i] for i in U])
    F = {U[k]: v for k, v in Fs.items()}
    J, _nj, _nr = SV.split_jumps(P, C)
    A, F9, _BAD, YI, ALT, _BEN = SF.dates_plus(F, cols, secs, dates, T)
    jumps = {md: SV.mcap_jumps(C, SV.shares_matrix(F, YI, J, C, dates, T, md)[0]) for md in ('now', 'pub')}
    SH, _ = SV.shares_matrix(F, YI, J, C, dates, T, 'auto', 'now' if jumps['now'] <= jumps['pub'] else 'pub')
    del J
    gc.collect()
    news, t0 = {}, time.time()

    def one_news(i):
        x, e = SE.get('news', s=cols[i], limit=1000, offset=0, **{'from': '2025-06-01', 'to': LAST})
        out = []
        for a in x or []:
            d, ti = str(a.get('date') or '')[:10], str(a.get('title') or '').strip()
            if len(d) == 10 and ti:
                out.append((d, ti[:140]))
        return i, sorted(set(out), reverse=True)
    with cf.ThreadPoolExecutor(6) as pool:
        for i, lst in pool.map(one_news, U):
            news[i] = lst
    log(f"  actualités : {sum(1 for v in news.values() if v)} sociétés sur {len(U)} avec au moins un titre "
        f"({sum(len(v) for v in news.values())} titres), en {time.time() - t0:.0f} s")

    def facts(i, t):
        p = P[i]

        def ch(k):
            return p[t] / p[t - k] - 1 if t >= k and np.isfinite(p[t - k]) and p[t - k] > 0 else np.nan
        w = p[max(0, t - 51):t + 1]
        hi = np.nanmax(w) if np.isfinite(w).any() else np.nan
        lr = np.diff(np.log(w[np.isfinite(w)])) if np.isfinite(w).sum() > 10 else np.array([])
        vol = lr.std() * np.sqrt(52) if len(lr) > 10 else np.nan
        f = F.get(i) or {}
        cur = rows[i]['cur']
        lines = [f"Société : {names[i] or cols[i]} ({cols[i]}), pays {rows[i]['cc']}, secteur "
                 f"{f.get('sector') or str(secs[i]).lstrip('?')} / {f.get('industry') or 'inconnu'}",
                 f"Date : vendredi {dates[t]}, à la clôture",
                 f"Cours : {ch(4):+.0%} sur 1 mois, {ch(13):+.0%} sur 3 mois, {ch(26):+.0%} sur 6 mois, {ch(52):+.0%} sur 12 mois ; "
                 f"{p[t] / hi - 1:+.0%} par rapport au plus haut d'un an ; volatilité annuelle {vol:.0%} ; échanges moyens "
                 f"{liq[i, t] / 1e6:.1f} M€ par jour"]
        j = int(YI[i, t])
        ys = f.get('years') or []
        if 0 <= j < len(ys):
            y = ys[j]
            y0 = ys[j - 1] if j >= 1 else {}
            fc = (f.get('currency') or cur or '').upper()
            g = (y.get('revenue') / y0.get('revenue') - 1) if y.get('revenue') and y0.get('revenue') else None
            eq = SV.equity_of(y)
            mc = C[i, t] * SH[i, t] if np.isfinite(SH[i, t]) else np.nan
            val = ''
            if fc == cur and np.isfinite(mc):
                pe = mc / y['netIncome'] if y.get('netIncome') and y['netIncome'] > 0 else None
                pb = mc / eq if eq and eq > 0 else None
                val = (f" ; capitalisation {money(mc, cur)}" + (f", PER {pe:.1f}" if pe else ", PER sans objet (perte)") +
                       (f", cours / fonds propres {pb:.1f}" if pb else ''))
            lines.append(f"Derniers comptes annuels publiés (exercice clos le {y['date']}, en {fc}) : chiffre d'affaires "
                         f"{money(y.get('revenue'), fc)}" + (f" ({g:+.0%} sur un an)" if g is not None else '') +
                         f", résultat d'exploitation {money(y.get('operatingIncome'), fc)}, résultat net {money(y.get('netIncome'), fc)}"
                         f", flux de trésorerie disponible {money(y.get('fcf'), fc)}, dette {money(y.get('totalDebt'), fc)}"
                         f", trésorerie {money(y.get('cash'), fc)}, capitaux propres {money(eq, fc)}" + val)
            sc = [f"F-score de Piotroski {int(F9[i, t])}/9" if F9[i, t] >= 0 else '',
                  f"zone d'Altman {ALTN[int(ALT[i, t])]}" if int(ALT[i, t]) in ALTN else '']
            if any(sc):
                lines.append('Scores : ' + ', '.join(s for s in sc if s))
        else:
            lines.append("Comptes annuels : pas encore publiés ou inconnus à cette date")
        lim = str(date.fromisoformat(dates[t]) - timedelta(days=90))
        hl = [(d, ti) for d, ti in news.get(i, []) if lim <= d <= dates[t]][:10]
        lines.append("Titres de presse des 90 derniers jours (du plus récent au plus ancien) :" if hl else
                     "Titres de presse des 90 derniers jours : aucun")
        lines += [f"- {d} : {ti}" for d, ti in hl]
        return '\n'.join(lines)

    jobs = [(i, t) for t in TS for i in cand[t]]
    if not jobs:
        log("  aucune société dans la zone aux dates de décision : arrêt")
        return
    log(f"  avis à demander : {len(jobs)} ; exemple de dossier :\n" + '\n'.join('    ' + s for s in facts(*jobs[0]).split('\n')))
    VERD = {}

    def one(job):
        if SPENT['cost'] >= BUDGET:
            return job, None
        txt = ask(facts(*job))
        return job, (parse(txt) if txt else None)
    t0 = time.time()
    with cf.ThreadPoolExecutor(4) as pool:
        for n, (job, res) in enumerate(pool.map(one, jobs)):
            if res is None:
                SPENT['fail'] += 1
            else:
                VERD[job] = res
            if n % 200 == 199:
                log(f"  {n + 1} avis en {time.time() - t0:.0f} s, {SPENT['cost']:.2f} $")
    log(f"  avis reçus : {len(VERD)} sur {len(jobs)} (échecs ou budget atteint : {SPENT['fail']}{', ' + SPENT['last_err'] if SPENT.get('last_err') else ''}) "
        f"en {time.time() - t0:.0f} s ; jetons lus {SPENT['in']}, écrits {SPENT['out']}, relus du cache {SPENT['cr']} ; coût "
        f"{SPENT['cost']:.2f} $")
    if len(VERD) < 50:
        log("  trop peu d'avis : arrêt")
        return
    for (i, t), (v, c, why) in list(VERD.items())[:6]:
        log(f"    {dates[t]} {cols[i]:12s} {v:8s} {c:3d} · {why}")

    def ret(i, t, h):
        return np.expm1(Cc[i, t + h + 1] - Cc[i, t + 1]) if t + h + 1 < T else np.nan

    for h in (13, 26):
        ts = [t for t in TS if t + h + 1 < T]
        log(f"\n{'1' if h == 13 else '2'}. Hausse sur {h} semaines face à la moyenne de la zone du même jour (points) · {len(ts)} dates")
        by_v = {k: [] for k in ('ACHETER', 'NEUTRE', 'EVITER')}
        ics, spr, beat, rows_d = [], [], 0, []
        for t in ts:
            xs = [(i, ret(i, t, h)) for i in cand[t] if (i, t) in VERD]
            xs = [(i, r) for i, r in xs if np.isfinite(r)]
            if len(xs) < 10:
                continue
            mu = np.mean([r for _, r in xs])
            cnt = {}
            for k in by_v:
                g = [r - mu for i, r in xs if VERD[(i, t)][0] == k]
                cnt[k] = (np.mean(g) * 100 if g else np.nan, len(g))
                if g:
                    by_v[k].append(np.mean(g))
            sc = np.array([VERD[(i, t)][1] for i, _ in xs], float)
            rr = np.array([r for _, r in xs])
            ics.append(pd.Series(sc).rank().corr(pd.Series(rr).rank()))  # corrélation de rang sans scipy (absent sur GitHub)
            q = np.argsort(sc, kind='stable')
            k5 = max(1, len(q) // 5)
            spr.append(rr[q[-k5:]].mean() - rr[q[:k5]].mean())
            if np.isfinite(cnt['ACHETER'][0]) and np.isfinite(cnt['EVITER'][0]) and cnt['ACHETER'][0] - cnt['EVITER'][0] >= 2:
                beat += 1
            rows_d.append(f"  {dates[t]} : " + ' · '.join(f"{k} {m:+5.1f} ({n})" for k, (m, n) in cnt.items()) +
                          f" · corrélation {ics[-1]:+.2f}")
        for s in rows_d:
            log(s)
        for k, v in by_v.items():
            tv = np.mean(v) / (np.std(v, ddof=1) / np.sqrt(len(v))) if len(v) > 2 else np.nan
            log(f"  {k:8s} {np.mean(v) * 100 if v else np.nan:+5.1f} point en moyenne des dates (t {tv:4.1f}, {len(v)} dates)")
        ic = np.array([x for x in ics if np.isfinite(x)])
        sp = np.array(spr)
        log(f"  corrélation de rang conviction / hausse : {ic.mean():+.3f} en moyenne (t {ic.mean() / (ic.std(ddof=1) / np.sqrt(len(ic))):4.1f}, "
            f"{(ic > 0).sum()} dates positives sur {len(ic)}) ; cinquième le mieux noté − le moins bien noté {sp.mean() * 100:+.1f} points "
            f"(t {sp.mean() / (sp.std(ddof=1) / np.sqrt(len(sp))):4.1f}, {(sp > 0).sum()} sur {len(sp)})")
        if h == 13:
            log(f"    → ACHETER mieux que ÉVITER d'au moins 2 points sur {beat} dates sur {len(rows_d)} : "
                f"{'à ajouter à la mesure en direct' if beat >= 8 else 'rien à ajouter'}")

    log("\n3. Les 5 sociétés les mieux notées par le comité face aux 5 choix de la sélection en direct (hausse sur 13 semaines face à "
        "la société moyenne)")
    pick = RP.make_pick(G)
    out = []
    for t in TS:
        if t + 14 >= T:
            continue
        mk = np.nanmean([ret(i, t, 13) for i in np.where(okn[:, t])[0]])
        sel = list(pick(t, A=A, mode='live'))
        sc = sorted([(VERD[(i, t)][1], -k, i) for k, i in enumerate(cand[t]) if (i, t) in VERD], reverse=True)[:5]
        top = [i for _, _, i in sc]
        a = np.nanmean([ret(i, t, 13) for i in sel]) - mk if sel else np.nan
        b = np.nanmean([ret(i, t, 13) for i in top]) - mk if top else np.nan
        agree = np.mean([VERD.get((i, t), ('?',))[0] == 'ACHETER' for i in sel]) * 100 if sel else np.nan
        out.append((a, b))
        log(f"  {dates[t]} : sélection {a * 100:+5.1f} · comité {b * 100:+5.1f} · choix de la sélection jugés ACHETER {agree:.0f} %")
    o = np.array(out)
    if len(o):
        log(f"  moyenne : sélection {np.nanmean(o[:, 0]) * 100:+.1f} · comité {np.nanmean(o[:, 1]) * 100:+.1f} points ; comité mieux sur "
            f"{int(np.sum(o[:, 1] > o[:, 0]))} dates sur {len(o)}")
    log(f"\nterminé en {time.time() - t00:.0f} s ; {SE.calls[0]} appels EODHD ; {SPENT['calls']} appels du modèle, {SPENT['cost']:.2f} $")


if __name__ == '__main__':
    main()
