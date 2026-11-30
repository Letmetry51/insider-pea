"""Sondes avant de tester les idées « sans historique » (29/11/2026, François : « Peux-tu tester ça : Les idées sans historique :
potentiel des analystes, coût d'emprunt des titres, avis des comités d'IA, catalyseurs biotech »).

Ce qui existe vraiment comme historique, avant d'écrire les tests :
  1. Analystes : changements de recommandation et d'objectif de cours chez Yahoo (« upgradeDowngradeHistory ») pour un
     échantillon du classement du soir, et 8 sociétés américaines pour comparer ; révisions des bénéfices attendus chez EODHD
     (Earnings::Trend) et notes des analystes (AnalystRatings).
  2. Comités d'IA : modèles Claude ouverts et leur date de sortie (liste des modèles de l'API Anthropic ; un modèle sorti à une date
     ne peut rien savoir de ce qui s'est passé après) ; actualités EODHD 2025-2026 de quelques sociétés européennes.
  3. Catalyseurs biotech : registre ClinicalTrials.gov (API v2, publique, sans clé) : nombre d'essais de phase 2 et 3 des
     industriels, champs disponibles pour quelques laboratoires cotés en Europe, historique des versions d'une fiche.
  4. Coût d'emprunt des titres : aucune source publique en historique (Markit, S&P, courtiers : payant) ; le test passera par les
     jours pour couvrir (positions courtes publiques AMF rapportées aux volumes), sans sonde.
Rien n'est écrit ; ni clé ni jeton affichés. Lancé par « Recherche (à la demande) » (script sonde_sans_historique.py), quelques
minutes, environ 300 appels EODHD.
"""
import collections
import json
import os
import sys
import time
from pathlib import Path

import requests

import survivant_eodhd as SE

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'data'
log = SE.log
US = ['AAPL', 'MSFT', 'NVDA', 'JPM', 'PFE', 'XOM', 'KO', 'CAT']
TREND_CODES = ['MC.PA', 'AIR.PA', 'SAN.PA', 'GNFT.PA', 'NANO.PA', 'VLA.PA', 'SAP.XETRA', 'SIE.XETRA', 'EVT.XETRA', 'ASML.AS',
               'PHIA.AS', 'ITX.MC', 'NOVO-B.CO', 'VOLV-B.ST', 'NOKIA.HE', 'HUSQ-B.ST', 'AAPL.US', 'PFE.US']
NEWS_CODES = ['MC.PA', 'GNFT.PA', 'NANO.PA', 'VLA.PA', 'EVT.XETRA', 'HUSQ-B.ST', 'BONEX.ST', 'DEC.PA']
CT = 'https://clinicaltrials.gov/api/v2/studies'
CT_FIELDS = ('NCTId,LeadSponsorName,LeadSponsorClass,Phase,OverallStatus,StartDate,PrimaryCompletionDate,PrimaryCompletionDateType,'
             'CompletionDate,StudyFirstPostDate,ResultsFirstPostDate,LastUpdatePostDate,EnrollmentCount,BriefTitle')
SPONSORS = ['Genfit', 'Nanobiotix', 'Valneva', 'Innate Pharma', 'Hansa Biopharma', 'Zealand Pharma', 'Galapagos', 'Abivax']
UA = {'User-Agent': 'euro-signal research (github.com/Letmetry51/insider-pea)'}


def sample_rows(n_per=12):
    d = json.loads((DATA / 'euro-signal.json').read_text())
    by = collections.defaultdict(list)
    for r in d['rank']['rows']:
        if r.get('sym'):
            by[r.get('country') or '?'].append(r)
    out = []
    for c, rs in sorted(by.items()):
        rs.sort(key=lambda r: -(r.get('note') or 0))
        step = max(1, len(rs) // n_per)
        out += [(c, r['sym']) for r in rs[::step][:n_per]]
    return out


def yahoo_probe():
    import yfinance as yf
    sys.path.insert(0, str(ROOT / 'scrapers'))
    import yahoo as Y
    Y.configure()
    log(f"Yahoo : jeton {'accepté' if Y.ensure_crumb() else 'refusé'}")
    todo = sample_rows() + [('US', s) for s in US]
    stats = collections.defaultdict(lambda: {'n': 0, 'with': 0, 'rows': [], 'first': [], 'pt': 0, 'all': 0})
    for k, (c, s) in enumerate(todo):
        try:
            df = Y.call(lambda: yf.Ticker(s).upgrades_downgrades, tries=3)
        except Exception as e:
            df = None
            if k < 3:
                log(f"  {s} : {type(e).__name__} {str(e)[:120]}")
        st = stats[c]
        st['n'] += 1
        if df is not None and len(df):
            st['with'] += 1
            st['rows'].append(len(df))
            st['first'].append(str(min(df.index))[:10])
            cols = {str(x).lower(): x for x in df.columns}
            pt = cols.get('currentpricetarget')
            st['all'] += len(df)
            if pt is not None:
                st['pt'] += int((df[pt].fillna(0) > 0).sum())
            if c == 'US' and s == US[0] or (c != 'US' and st['with'] == 1):
                log(f"  exemple {s} : {len(df)} lignes, colonnes {list(df.columns)}, de {str(min(df.index))[:10]} à "
                    f"{str(max(df.index))[:10]}")
        time.sleep(0.3)
    log("  pays : sociétés avec un historique / sondées · lignes (médiane) · plus ancienne (médiane) · part des lignes avec un objectif")
    for c, st in sorted(stats.items()):
        med = sorted(st['rows'])[len(st['rows']) // 2] if st['rows'] else 0
        f = sorted(st['first'])[len(st['first']) // 2] if st['first'] else '—'
        log(f"  {c:3s} {st['with']:3d} / {st['n']:3d} · {med:4d} · {f} · {st['pt'] / max(st['all'], 1) * 100:3.0f} %")


def trend_probe():
    for code in TREND_CODES:
        x, err = SE.get(f'fundamentals/{code}')
        if err or not isinstance(x, dict):
            log(f"  {code:12s} : {err or 'vide'}")
            continue
        tr = (x.get('Earnings') or {}).get('Trend') or {}
        hist = (x.get('Earnings') or {}).get('History') or {}
        ar = x.get('AnalystRatings') or {}
        ds = sorted(tr)
        rev = sum(1 for v in tr.values() if isinstance(v, dict) and v.get('epsTrend90daysAgo') not in (None, '', 0, '0'))
        per = collections.Counter(str((v or {}).get('period')) for v in tr.values() if isinstance(v, dict))
        est = sum(1 for v in hist.values() if isinstance(v, dict) and v.get('epsEstimate') is not None)
        log(f"  {code:12s} : Trend {len(tr)} dates ({ds[0] if ds else '—'} → {ds[-1] if ds else '—'}), avec révision à 90 jours "
            f"{rev}, périodes {dict(per)} ; History {len(hist)} trimestres dont {est} avec estimation ; AnalystRatings "
            f"{json.dumps(ar, ensure_ascii=False)[:160]}")
        if code in ('MC.PA', 'AAPL.US') and ds:
            log(f"    exemple Trend {ds[0]} : {json.dumps(tr[ds[0]], ensure_ascii=False)[:600]}")


def news_probe():
    for code in NEWS_CODES:
        x, err = SE.get('news', s=code, limit=1000, offset=0, **{'from': '2025-01-01', 'to': '2026-11-28'})
        if err or not isinstance(x, list):
            log(f"  {code:12s} : {err or 'vide'}")
            continue
        hy = collections.Counter(f"{str(a.get('date'))[:4]}-{'S1' if str(a.get('date'))[5:7] <= '06' else 'S2'}" for a in x)
        log(f"  {code:12s} : {len(x)} articles · " + ' · '.join(f"{k} {v}" for k, v in sorted(hy.items())))


def anthropic_probe():
    key = os.environ.get('ANTHROPIC_API_KEY', '').strip()
    if not key:
        log("  pas de secret ANTHROPIC_API_KEY")
        return
    H = {'x-api-key': key, 'anthropic-version': '2023-06-01'}
    models, after = [], None
    for _ in range(10):
        p = {'limit': 100, **({'after_id': after} if after else {})}
        r = requests.get('https://api.anthropic.com/v1/models', headers=H, params=p, timeout=60)
        if r.status_code != 200:
            log(f"  liste des modèles : HTTP {r.status_code}")
            break
        j = r.json()
        models += j.get('data') or []
        if not j.get('has_more'):
            break
        after = j.get('last_id')
    models.sort(key=lambda m: str(m.get('created_at') or ''))
    for m in models:
        log(f"  {str(m.get('id')):42s} {str(m.get('display_name'))[:28]:28s} sorti le {str(m.get('created_at'))[:10]}")
    for m in models[:10]:
        body = {'model': m['id'], 'max_tokens': 5, 'messages': [{'role': 'user', 'content': 'Réponds OK.'}]}
        try:
            r = requests.post('https://api.anthropic.com/v1/messages', headers={**H, 'content-type': 'application/json'}, json=body,
                              timeout=60)
            msg = '' if r.status_code == 200 else ' ' + r.text[:160].replace('\n', ' ')
            log(f"  essai {m['id']} : HTTP {r.status_code}{msg}")
        except Exception as e:
            log(f"  essai {m['id']} : {type(e).__name__}")


def ct_probe():
    q = 'AREA[LeadSponsorClass]INDUSTRY AND (AREA[Phase]PHASE2 OR AREA[Phase]PHASE3)'
    r = requests.get(CT, params={'filter.advanced': q, 'countTotal': 'true', 'pageSize': 1, 'fields': 'NCTId'}, headers=UA,
                     timeout=60)
    log(f"  essais de phase 2 ou 3 d'industriels : HTTP {r.status_code} · "
        f"{r.json().get('totalCount') if r.status_code == 200 else r.text[:300]}")
    nct = None
    for sp in SPONSORS:
        r = requests.get(CT, params={'query.lead': sp, 'pageSize': 200, 'countTotal': 'true', 'fields': CT_FIELDS}, headers=UA,
                         timeout=60)
        if r.status_code != 200:
            log(f"  {sp} : HTTP {r.status_code} {r.text[:300]}")
            continue
        j = r.json()
        st = j.get('studies') or []
        names = collections.Counter()
        ph = collections.Counter()
        pcd = collections.Counter()
        for s in st:
            p = s.get('protocolSection') or {}
            names[((p.get('sponsorCollaboratorsModule') or {}).get('leadSponsor') or {}).get('name')] += 1
            ph['/'.join((p.get('designModule') or {}).get('phases') or ['—'])] += 1
            pcd[((p.get('statusModule') or {}).get('primaryCompletionDateStruct') or {}).get('type')] += 1
        log(f"  {sp} : {j.get('totalCount')} essais · promoteurs {dict(names.most_common(4))} · phases {dict(ph)} · fin principale "
            f"{dict(pcd)}")
        if st and nct is None:
            nct = (st[0].get('protocolSection') or {}).get('identificationModule', {}).get('nctId')
            log(f"    exemple : {json.dumps(st[0], ensure_ascii=False)[:900]}")
        time.sleep(0.5)
    if not nct:
        return
    for url in (f'https://clinicaltrials.gov/api/int/studies/{nct}/history', f'https://clinicaltrials.gov/api/v2/studies/{nct}/history',
                f'https://clinicaltrials.gov/api/int/studies/{nct}?history=true'):
        try:
            r = requests.get(url, headers=UA, timeout=60)
            log(f"  historique {url.replace(nct, 'NCT…')} : HTTP {r.status_code} · {r.text[:500].replace(chr(10), ' ')}")
        except Exception as e:
            log(f"  historique {url.replace(nct, 'NCT…')} : {type(e).__name__}")


def main():
    t0 = time.time()
    u, _ = SE.get('user')
    log(f"EODHD : {int((u or {}).get('apiRequests') or 0)} appels utilisés aujourd'hui (date {str((u or {}).get('apiRequestsDate'))})")
    for lab, fn in (("1. Yahoo, changements de recommandation et d'objectif", yahoo_probe),
                    ("1 bis. EODHD, révisions des bénéfices attendus (Earnings::Trend) et notes des analystes", trend_probe),
                    ("2. Modèles Claude ouverts (date de sortie)", anthropic_probe),
                    ("2 bis. Actualités EODHD 2025-2026", news_probe),
                    ("3. ClinicalTrials.gov", ct_probe)):
        log(f"\n{lab}")
        try:
            fn()
        except Exception as e:
            log(f"  échec : {type(e).__name__} : {str(e)[:300]}")
    log(f"\nterminé en {time.time() - t0:.0f} s ; {SE.calls[0]} appels EODHD")


if __name__ == '__main__':
    main()
