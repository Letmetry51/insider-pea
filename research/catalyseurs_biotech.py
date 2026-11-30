"""Catalyseurs biotech (ancien outil Catalyst Hunter) sur 2001-2026, sans biais du survivant (29/11/2026, François : « Peux-tu
tester ça : Les idées sans historique : potentiel des analystes, coût d'emprunt des titres, avis des comités d'IA, catalyseurs
biotech »).

Idée de Catalyst Hunter : acheter un petit laboratoire coté quelques mois avant un « catalyseur » (fin d'un essai clinique de phase
2 ou 3, dont les résultats peuvent faire bondir ou chuter le cours), pour un gain asymétrique. Données : registre public
ClinicalTrials.gov (API v2, sans clé) : tous les essais de phase 2 ou 3 menés par un industriel (54 600 environ), avec le nom du
promoteur, la date de fin principale (réelle pour les essais terminés) et la date de mise en ligne. Cours : univers C de
survivant_eodhd.py (12 bourses de l'EEE, sociétés disparues comprises, liquidité connue à la date).

Appariement promoteur → société cotée : noms comparés sans accents, ponctuation ni forme juridique (SA, AB, A/S, GmbH…) ; mots
génériques (pharma, therapeutics, biotech…) ignorés ; un promoteur dont le nom ajoute d'autres mots que des pays ou des mots
génériques (« Valneva Austria GmbH » oui, « Merck Sharp & Dohme » non pour Merck KGaA) n'est pas retenu ; sociétés d'un
secteur connu autre que la santé écartées (Danone, L'Oréal : essais de nutrition ou de cosmétique). Liste des appariements
dans le journal. Petits laboratoires : 40 essais de phase 2-3 au plus sur toute la période (les grands groupes à des centaines
d'essais ne bougent pas sur un seul ; les grands sont montrés à part).

Limite : le registre ne garde pas les dates de fin prévues d'hier (pas d'historique des versions dans l'API : HTTP 403), et les
communiqués de résultats n'y sont pas datés. La date de fin réelle sert de repère : acheter 13 semaines avant suppose de l'avoir
connue d'avance, ce qui est à peu près vrai pour un essai proche de sa fin (date annoncée), mais flatte un peu la stratégie (les
essais retardés, souvent mauvais signe, sont vus à leur date finale). Les résultats « avant la fin » sont donc une borne haute.
Seul événement connu sans recul : la mise en ligne d'un nouvel essai de phase 3.

Mesures (écart avec la société moyenne, achat à la clôture du vendredi, sociétés investissables à l'achat, un événement par
société et par 13 semaines, t sur les semestres, périodes 2001-2008 / 2009-2017 / 2018-2026) :
  1. Fin d'essai de phase 2 ou 3 d'un petit laboratoire : 13 semaines avant (« pari » de Catalyst Hunter), 13 et 26 semaines
     après, et le pari complet (achat 13 semaines avant, vente 8 semaines après) ; part des paris à +50 % ou plus et à −50 % ou
     pire (asymétrie) ; par phase et par taille (échanges par jour à l'achat).
  2. Mise en ligne d'un nouvel essai de phase 3 (connue le jour même) : 26 semaines après.
  3. Zone du 🎯 : semaines où un petit laboratoire de la zone a une fin d'essai de phase 2-3 dans les 13 semaines, face aux autres
     semaines de la zone (écart à 6 mois).
Règles fixées avant : le pari de Catalyst Hunter ne serait proposé comme stratégie à part que s'il bat la société moyenne dans
chacune des 3 périodes avec t ≥ 3 (et en sachant que c'est une borne haute) ; la sélection ne changerait (écarter ou préférer les
laboratoires avant une fin d'essai) que si l'écart dans la zone du 🎯 est du même signe dans chacune des 3 périodes avec t ≥ 3.
Lancé par « Recherche (à la demande) » (script catalyseurs_biotech.py), environ 20 minutes, environ 6 500 appels EODHD (cours
hebdomadaires, listes des bourses, secteur des sociétés appariées au secteur inconnu). Cours en mémoire ; la clé n'est jamais affichée.
"""
import collections
import concurrent.futures as cf
import gc
import re
import time
import unicodedata

import numpy as np
import requests

import survivant_eodhd as SE

log = SE.log
CT = 'https://clinicaltrials.gov/api/v2/studies'
CT_Q = 'AREA[LeadSponsorClass]INDUSTRY AND (AREA[Phase]PHASE2 OR AREA[Phase]PHASE3)'
CT_FIELDS = ('NCTId,LeadSponsorName,Phase,OverallStatus,PrimaryCompletionDate,PrimaryCompletionDateType,StudyFirstPostDate,'
             'EnrollmentCount')
UA = {'User-Agent': 'euro-signal research (github.com/Letmetry51/insider-pea)'}
LEGAL = set('sa s a se nv n v ag ab publ asa as oyj oy plc spa p gmbh ltd limited inc bv b kgaa kg co corp corporation group holding '
            'holdings sas sca srl aps hf ehf the company cie et und and of sl sau ad dd nyrt lp llc spa sarl ug ou uab sia '
            'aktiebolag aktiengesellschaft societe anonyme'.split())
GENERIC = set('pharma pharmaceuticals pharmaceutical therapeutics therapeutic biotech biotechnology bio biopharma biopharmaceuticals '
              'biosciences bioscience sciences science medical laboratories laboratoires laboratory research life healthcare health '
              'technologies technology tech vaccines vaccine oncology diagnostics immunotherapy development clinical operations '
              'products europe european international nordic global'.split())
COUNTRY = set('austria germany deutschland france sweden sverige denmark danmark norway norge finland suomi netherlands nederland '
              'belgium belgique spain espana italy italia ireland portugal uk usa us america scotland switzerland schweiz suisse '
              'luxembourg poland iceland'.split())
SMALL = 40
PHARMA_W = set('pharma pharmaceuticals pharmaceutical therapeutics therapeutic biotech biotechnology bio biopharma biopharmaceuticals '
               'biosciences bioscience oncology vaccines vaccine immunotherapy diagnostics medical laboratories laboratoires'.split())


def ct_fetch():
    """Tous les essais de phase 2 ou 3 d'industriels : [(nct, promoteur, phases, statut, fin principale, type, mise en ligne)]."""
    out, tok, total = [], None, None
    for page in range(200):
        p = {'filter.advanced': CT_Q, 'pageSize': 1000, 'fields': CT_FIELDS, 'countTotal': 'true' if page == 0 else 'false'}
        if tok:
            p['pageToken'] = tok
        j = None
        for a in range(5):
            try:
                r = requests.get(CT, params=p, headers=UA, timeout=120)
                if r.status_code == 200:
                    j = r.json()
                    break
                err = f'HTTP {r.status_code}'
            except Exception as e:
                err = type(e).__name__
            time.sleep(3 + 5 * a)
        if j is None:
            log(f"  ClinicalTrials.gov : page {page + 1} refusée ({err}) : arrêt de la lecture")
            break
        total = total or j.get('totalCount')
        for s in j.get('studies') or []:
            ps = s.get('protocolSection') or {}
            st, sp, de = (ps.get(k) or {} for k in ('statusModule', 'sponsorCollaboratorsModule', 'designModule'))
            pcd = st.get('primaryCompletionDateStruct') or {}
            out.append((((ps.get('identificationModule') or {}).get('nctId')), (sp.get('leadSponsor') or {}).get('name') or '',
                        tuple(de.get('phases') or ()), st.get('overallStatus') or '', str(pcd.get('date') or ''),
                        pcd.get('type') or '', str((st.get('studyFirstPostDateStruct') or {}).get('date') or '')))
        tok = j.get('nextPageToken')
        if not tok:
            break
        time.sleep(.3)
    log(f"  ClinicalTrials.gov : {len(out)} essais lus sur {total}")
    return out


def toks(s):
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower().replace('&', ' and ')
    return [t for t in re.sub(r'[^a-z0-9]+', ' ', s).split() if t not in LEGAL]


def core(tk):
    c = [t for t in tk if t not in GENERIC]
    return c or tk


def full_date(d):
    """« 2019-05 » → « 2019-05-15 » ; « 2019 » → « 2019-07-01 »."""
    if len(d) == 7:
        return d + '-15'
    if len(d) == 4:
        return d + '-07-01'
    return d[:10]


def names_of(rows):
    nm = {}
    for ex in SE.EXC:
        for dl in (0, 1):
            y, err = SE.get(f'exchange-symbol-list/{ex}', **({'delisted': 1} if dl else {}))
            for r in y or []:
                nm.setdefault((str(r.get('Code')), ex), str(r.get('Name') or ''))
    return [nm.get((r['code'], r['ex']), '') for r in rows]


def match(names, studies, secs):
    """Promoteur → index de société ; sociétés d'un secteur connu autre que la santé écartées (Danone, L'Oréal…) ; société au
    secteur inconnu (souvent disparue) écartée si le promoteur se dit laboratoire et pas elle (« Spectrum Pharmaceuticals » n'est pas
    Spectrum ASA, « Arcus Biosciences » n'est pas Arcus ASA) ; renvoie {i: [essais]} et les appariements (pour le journal)."""
    by_core, by_join = collections.defaultdict(list), collections.defaultdict(list)
    for i, n in enumerate(names):
        s = str(secs[i])
        if not s.startswith('?') and s != 'Healthcare':
            continue
        tk = toks(n)
        c = tuple(core(tk))
        if c and len(''.join(c)) >= 3:
            by_core[c].append(i)
        if tk:
            by_join[''.join(tk)].append(i)
    amb = {c for c, v in by_core.items() if len(v) > 1}
    ambj = {c for c, v in by_join.items() if len(v) > 1}
    cache, pairs = {}, collections.Counter()
    T = collections.defaultdict(list)
    for s in studies:
        sp = s[1]
        if sp not in cache:
            tk = toks(sp)
            c = core(tk)
            hit = None
            j = ''.join(tk)
            if len(j) >= 5 and j in by_join and j not in ambj:
                hit = by_join[j][0]
            for k in range(len(c), 0, -1):
                if hit is not None:
                    break
                cand = tuple(c[:k])
                if cand in by_core and cand not in amb and all(t in GENERIC or t in COUNTRY for t in c[k:]):
                    hit = by_core[cand][0]
            if hit is not None and str(secs[hit]).startswith('?') and set(tk) & PHARMA_W and not set(toks(names[hit])) & PHARMA_W:
                hit = None
            cache[sp] = hit
        i = cache[sp]
        if i is not None:
            T[i].append(s)
            pairs[(i, sp)] += 1
    return T, pairs


def main():
    u, err = SE.get('user')
    used = int((u or {}).get('apiRequests') or 0)
    if str((u or {}).get('apiRequestsDate') or '') != time.strftime('%Y-%m-%d', time.gmtime()):
        used = 0
    if used > 90000:  # ce test en prend environ 6 300, limite 100 000 par jour
        log(f"{used} appels EODHD déjà utilisés aujourd'hui : relancer après la remise à zéro du compteur")
        return
    D = SE.prepare()
    if D is None:
        return
    P, V, liq, cols, secs, dates, T, t2001, ERAS, t00, dl, rows = (D[k] for k in (
        'P', 'V', 'liq', 'cols', 'secs', 'dates', 'T', 't2001', 'ERAS', 't00', 'dl', 'rows'))
    N = len(cols)
    dd = np.array(dates)
    log("\n0. Essais cliniques et appariement aux sociétés cotées")
    names = names_of(rows)
    log(f"  noms des sociétés : {sum(1 for n in names if n)} sur {N}")
    studies = ct_fetch()
    if not studies:
        log("  aucun essai lu : arrêt")
        return
    TR, pairs = match(names, studies, secs)
    unk = [i for i in TR if str(secs[i]).startswith('?')]

    def sec_of(i):
        x, _e = SE.get('fundamentals/' + cols[i], filter='General::Sector,General::Industry')
        x = x if isinstance(x, dict) else {}
        return i, x.get('General::Sector') or '', x.get('General::Industry') or ''
    drop = []
    with cf.ThreadPoolExecutor(6) as pool:
        for i, sc, ind in pool.map(sec_of, unk):
            if sc and sc not in ('Healthcare', 'Other'):  # « Other » : secteur vide chez EODHD (ThromboGenics, TiGenix…)
                drop.append(f"{cols[i]} {names[i][:30]} ({sc} / {ind})")
                TR.pop(i, None)
    log(f"  secteur cherché chez EODHD pour {len(unk)} sociétés appariées au secteur inconnu ; écartées hors santé : "
        f"{'; '.join(drop) or 'aucune'}")
    pairs = collections.Counter({k: v for k, v in pairs.items() if k[0] in TR})
    ntr = {i: len(v) for i, v in TR.items()}
    small = {i for i, n in ntr.items() if n <= SMALL}
    log(f"  sociétés appariées : {len(TR)} ({len(small)} petits laboratoires à {SMALL} essais de phase 2-3 au plus, "
        f"{sum(1 for i in TR if dl[i])} disparues depuis) ; essais appariés {sum(ntr.values())}")
    by_c = collections.Counter(rows[i]['cc'] for i in TR)
    log("  par pays : " + ' · '.join(f"{c} {n}" for c, n in by_c.most_common()))
    log("  appariements (société ← promoteur, essais) :")
    per = collections.defaultdict(list)
    for (i, sp), n in pairs.items():
        per[i].append((n, sp))
    for i in sorted(per, key=lambda i: -ntr[i]):
        sps = '; '.join(f"{sp} ({n})" for n, sp in sorted(per[i], reverse=True)[:3])
        log(f"    {cols[i]:14s} {names[i][:34]:34s} ← {sps[:150]}{' · disparue' if dl[i] else ''}")

    G = SE.chain(P, V, dates, cols, secs, liq >= SE.LIQ)
    del D, V
    gc.collect()
    retw = np.clip(np.nan_to_num(G['r1']), -.95, 3.0)
    okn = G['okn']
    mom, trend, s26, mpn, v52 = (G[k] for k in ('mom', 'trend', 's26', 'mpn', 'v52'))
    zone = okn & trend & (s26 >= .14) & (mom >= .3) & (mom <= 2) & ~(mpn < 1 / 3) & ~(v52 >= .8)
    Cc = np.concatenate([np.zeros((N, 1)), np.cumsum(np.log1p(retw), 1)], 1)
    mk_cache = {}

    def R(i, a, b):
        return np.expm1(Cc[i, b + 1] - Cc[i, a + 1])

    def mkt(a, b):
        k = (a, b)
        if k not in mk_cache:
            m = okn[:, a]
            mk_cache[k] = np.nanmean(np.expm1(Cc[m, b + 1] - Cc[m, a + 1])) if m.sum() > 30 else np.nan
        return mk_cache[k]

    def week(d):
        return int(np.searchsorted(dd, full_date(d), side='left'))

    # événements : fins d'essai réelles (phase 2 ou 3) et mises en ligne d'essais de phase 3, petits laboratoires
    ends, posts = collections.defaultdict(list), collections.defaultdict(list)
    for i in small:
        for nct, sp, ph, stt, pcd, typ, fp in TR[i]:
            p3 = any('PHASE3' in x for x in ph)
            if typ == 'ACTUAL' and len(pcd) >= 7:
                ends[i].append((week(pcd), 'P3' if p3 else 'P2'))
            if p3 and len(fp) >= 7:
                posts[i].append((week(fp), 'P3'))

    def dedup(evs, gap=13):
        out = []
        for i, lst in evs.items():
            last = -10 ** 6
            for w, ph in sorted(lst):
                if w - last >= gap:
                    out.append((i, w, ph))
                    last = w
        return out
    E1, E2 = dedup(ends), dedup(posts)
    big_ends = collections.defaultdict(list)
    for i in set(TR) - small:
        for nct, sp, ph, stt, pcd, typ, fp in TR[i]:
            if typ == 'ACTUAL' and len(pcd) >= 7:
                big_ends[i].append((week(pcd), 'P3' if any('PHASE3' in x for x in ph) else 'P2'))
    E1b = dedup(big_ends)
    lq = [liq[i, w - 13] for i, w, _ in E1 if 13 <= w < T and okn[i, w - 13] and np.isfinite(liq[i, w - 13])]
    liq_cut = float(np.median(lq)) if lq else np.nan

    def era_of(t):
        for el, a, b in ERAS:
            if a <= t < b:
                return el
        return None

    def line(lab, evs, a_off, b_off, need=None):
        cells, allx, raw, blk = {el: [] for el, _, _ in ERAS}, [], [], {}
        for i, w, ph in evs:
            a, b = w + a_off, w + b_off
            if a < t2001 or b >= T - 1 or not okn[i, a] or (need is not None and not need(i, w, ph)):
                continue
            el = era_of(a)
            if el is None:
                continue
            r = R(i, a, b)
            x = r - mkt(a, b)
            if not np.isfinite(x):
                continue
            cells[el].append(x)
            allx.append(x)
            raw.append(r)
            blk.setdefault((a - t2001) // 26, []).append(x)
        bm = np.array([np.mean(v) for v in blk.values()])
        tv = bm.mean() / (bm.std(ddof=1) / np.sqrt(len(bm))) if len(bm) > 2 else np.nan
        raw = np.array(raw)
        up = (raw >= .5).mean() * 100 if len(raw) else np.nan
        down = (raw <= -.5).mean() * 100 if len(raw) else np.nan
        log(f"  {lab:46s} {np.mean(allx) * 100 if allx else np.nan:+5.1f} (t {tv:4.1f}, {len(allx)} cas ; médiane "
            f"{np.median(raw) * 100 if len(raw) else np.nan:+4.0f} % ; ≥ +50 % : {up:2.0f} %, ≤ −50 % : {down:2.0f} %) · "
            + ' · '.join(f"{el} {np.mean(v) * 100 if v else np.nan:+5.1f} ({len(v)})" for el, v in cells.items()))
        return {el: (np.mean(v) if v else np.nan) for el, v in cells.items()}, tv

    log(f"\n1. Fin d'essai de phase 2 ou 3 d'un petit laboratoire ({len(E1)} événements) : écart avec la société moyenne (points ; "
        "cas ; rendement médian ; parts à +50 % ou plus et à −50 % ou pire) · par période")
    line('13 semaines avant la fin (« pari »)', E1, -13, 0)
    line('13 semaines après', E1, 0, 13)
    line('26 semaines après', E1, 0, 26)
    m_tr, t_tr = line('pari complet : 13 semaines avant → 8 après', E1, -13, 8)
    line('  dont phase 3', E1, -13, 8, lambda i, w, ph: ph == 'P3')
    line('  dont phase 2', E1, -13, 8, lambda i, w, ph: ph == 'P2')
    line(f'  dont moins de {liq_cut / 1e6:.1f} M€ échangés par jour', E1, -13, 8,
         lambda i, w, ph: np.isfinite(liq[i, w - 13]) and liq[i, w - 13] < liq_cut)
    line(f'  dont {liq_cut / 1e6:.1f} M€ ou plus échangés par jour', E1, -13, 8,
         lambda i, w, ph: np.isfinite(liq[i, w - 13]) and liq[i, w - 13] >= liq_cut)
    line('  dont dans la zone du 🎯 à l\'achat', E1, -13, 8, lambda i, w, ph: bool(zone[i, w - 13]))
    line(f'grands groupes (plus de {SMALL} essais), pari complet', E1b, -13, 8)
    beat = all(np.isfinite(v) and v > 0 for v in m_tr.values()) and np.isfinite(t_tr) and t_tr >= 3
    log(f"    → pari de Catalyst Hunter {'bat' if beat else 'ne bat pas'} la société moyenne dans chaque période avec t ≥ 3 "
        "(borne haute : date de fin connue d'avance)")

    log(f"\n2. Mise en ligne d'un nouvel essai de phase 3 d'un petit laboratoire ({len(E2)} événements, connue le jour même)")
    line('13 semaines après', E2, 0, 13)
    line('26 semaines après', E2, 0, 26)

    log("\n3. Zone du 🎯 : petit laboratoire avec une fin d'essai de phase 2-3 dans les 13 semaines (écart à 6 mois avec la société "
        "moyenne ; une entrée par société et par semestre)")
    soon = np.zeros((N, T), bool)
    for i, w, ph in E1:
        soon[i, max(0, w - 13):w] = True
    lab_m = np.zeros(N, bool)
    lab_m[list(small)] = True
    M = np.full(T, np.nan)
    for t in range(T - 28):
        fw = np.expm1(Cc[:, t + 27] - Cc[:, t + 1])
        M[t] = np.nanmean(fw[okn[:, t]]) if okn[:, t].sum() > 30 else np.nan

    def events(mask):
        ev = []
        for i in np.where(mask[:, t2001:T - 28].any(1))[0]:
            last = -1
            for t in np.where(mask[i, t2001:T - 28])[0] + t2001:
                sem = (t - t2001) // 26
                if sem != last:
                    ev.append((int(i), int(t)))
                    last = sem
        return ev

    def blocks(ev):
        blk = {}
        for i, t in ev:
            x = np.expm1(Cc[i, t + 27] - Cc[i, t + 1]) - M[t]
            if np.isfinite(x):
                blk.setdefault((t - t2001) // 26, []).append(x)
        return blk

    def ev_line(lab, ev):
        cells = []
        for el, a, b in ERAS:
            xs = [np.expm1(Cc[i, t + 27] - Cc[i, t + 1]) - M[t] for i, t in ev if a <= t < b]
            xs = [x for x in xs if np.isfinite(x)]
            cells.append(f"{el} {np.mean(xs) * 100 if xs else np.nan:+5.1f} ({len(xs)})")
        bm = np.array([np.mean(v) for v in blocks(ev).values()])
        tv = bm.mean() / (bm.std(ddof=1) / np.sqrt(len(bm))) if len(bm) > 2 else np.nan
        allx = [x for v in blocks(ev).values() for x in v]
        log(f"  {lab:46s} {np.mean(allx) * 100 if allx else np.nan:+5.1f} (t {tv:4.1f}, {len(allx)} cas) · " + ' · '.join(cells))

    def diff_line(lab, ea, eb):
        ba, bb = blocks(ea), blocks(eb)
        ks = sorted(set(ba) & set(bb))
        dfs = np.array([np.mean(ba[k]) - np.mean(bb[k]) for k in ks])
        cells, sg = [], []
        for el, a, b in ERAS:
            kk = [k for k in ks if a <= t2001 + 26 * k < b]
            v = np.mean([np.mean(ba[k]) - np.mean(bb[k]) for k in kk]) if kk else np.nan
            sg.append(v)
            cells.append(f"{el} {v * 100:+5.1f}")
        tv = dfs.mean() / (dfs.std(ddof=1) / np.sqrt(len(dfs))) if len(dfs) > 2 else np.nan
        log(f"  {lab:46s} {dfs.mean() * 100 if len(dfs) else np.nan:+5.1f} point (t {tv:4.1f}, {len(dfs)} semestres) · " + ' · '.join(cells))
        same = all(np.isfinite(v) for v in sg) and (all(v > 0 for v in sg) or all(v < 0 for v in sg)) and np.isfinite(tv) and abs(tv) >= 3
        log(f"    → {'même signe dans chaque période avec |t| ≥ 3' if same else 'pas le même signe dans chaque période avec |t| ≥ 3'}")

    ev_z = events(zone)
    ev_lab = events(zone & lab_m[:, None])
    ev_soon = events(zone & soon)
    ev_calm = events(zone & lab_m[:, None] & ~soon)
    ev_line('zone du 🎯 (repère)', ev_z)
    ev_line('petits laboratoires dans la zone', ev_lab)
    ev_line('  avec une fin d\'essai dans les 13 semaines', ev_soon)
    ev_line('  sans fin d\'essai dans les 13 semaines', ev_calm)
    ev_line('zone sans petits laboratoires', events(zone & ~lab_m[:, None]))
    diff_line('fin d\'essai dans les 13 semaines − zone', ev_soon, ev_z)
    log(f"\nterminé en {time.time() - t00:.0f} s ; {SE.calls[0]} appels")


if __name__ == '__main__':
    main()
