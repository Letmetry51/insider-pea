# Euro Signal

Tableau de bord gratuit pour les actions européennes éligibles au PEA : chaque soir, il applique des règles
**testées sur 29 ans de cours** (momentum, plus un complément « valeur »), publie une sélection et envoie
les emails utiles (sélection du lundi, feu vert, protection −30 %, rappel à 6 mois, alerte krach…).

> **Avertissement.** Euro Signal applique automatiquement des règles statistiques à des données publiques.
> Ce n'est ni un conseil en investissement, ni une recommandation personnalisée, et les performances passées
> ne préjugent pas des performances futures. Les chiffres des tests sont optimistes (voir « Limites »).

*English summary: Euro Signal is a free, self-hosted dashboard for European (PEA-eligible) stocks. Every evening a
GitHub Actions workflow collects public data, ranks ~3,800 listed companies with momentum rules back-tested on
1997–2026 weekly prices (plus a small Piotroski-style value sleeve), publishes a static page on GitHub Pages and sends
email alerts. Not investment advice. Code under the MIT licence; data files belong to their sources.*

> 🌾 **Aussi dans ce dépôt : [Bulletin des grains](grain_signal/README.md)** — le marché des céréales et de l'azote chaque matin (cours, technique, actualité), sans conseil
> (signaux du matin, analyse technique, comité d'experts IA, emails). Page : `grain-signal.html`.

## Ce que fait l'outil

| | |
|---|---|
| 🎯 **Momentum** | sociétés en forte hausse sur 12 mois (+60 à +200 %), pente forte, comptes solides ; priorité aux volumes en hausse (🔊) et aux bonds sur gros volume (📣) ; 2 par secteur ; écarte les cours très volatils (⚡) et les sociétés parisiennes très vendues à découvert (🐻) |
| 💎 **Valeur** | complément : sociétés bon marché (cours / fonds propres) aux comptes solides (F-score de Piotroski ≥ 7) |
| 📋 **Sélection du lundi** | 4 🎯 + 1 📣 démarrage sur bond + 2 💎, avec ✅ feu vert ou ⏸️ en attente (sous la moyenne 10 semaines) |
| 📅 **Agenda des résultats** | publications des 6 prochaines semaines (sélection, 🎯 et 💎 proposées, vos suivis) et surprises des 14 derniers jours ; simple repère : acheter juste avant n'a pas été moins bon (2020-2026) |
| 📧 **Emails** | sélection, feu vert, paliers de −10 %, protection −30 %, rappel à 6 mois, krach, auto-surveillance, bilan trimestriel |
| 🧭 **Secteurs**, 👔 **dirigeants** | radar des secteurs en tendance ; déclarations d'achats et de ventes des dirigeants (consultation) |
| 🔎 **Auto-contrôle** | chaque soir : tests, double calcul (classement et sélection refaits à part en Python et comparés au moteur), contrôle des fichiers, de la dernière clôture de chaque bourse et de l'affichage ; email si une étape échoue ou si des cours manquent ; garde qui relance le calcul du soir s'il n'a pas tourné et prévient par une notification GitHub si Gmail refuse les envois (mot de passe révoqué) ; collecte interrompue jamais prise pour une absence de déclarations ; chaque règle est vérifiée sur les vraies sélections |

## La méthode en bref, et ses limites

Les règles viennent de tests sur les cours hebdomadaires de 1 067 sociétés européennes de 1997 à 2026 (écart à 6 mois
avec la société moyenne de la même semaine). Le détail chiffré est dans l'onglet **Aide** de la page.

**Du chiffre flatteur au chiffre prudent** (🎯, écart à 6 mois avec la société moyenne de la même semaine, dividendes inclus) :

| Étape | Écart |
|---|---|
| tout l'historique, 1997-2026 | +8,1 points |
| années jamais vues au réglage, 2013-2026 | +7,1 (t = 3,3 : passe le seuil exigeant de 3) |
| moins 1 % de frais par achat-vente | +6,1 |
| moins 2 % de sélections supposées en faillite (−100 %) | **+3,8** (≈ +8 par an) |

- **biais du survivant** : les sociétés disparues manquent ; d'où la faillite supposée ci-dessus, et le contrôle par le facteur
  momentum européen de Kenneth French, calculé avec les disparues : +9,7 % par an contre +10,0 % pour nous (1998-2026) ;
- **beaucoup de variantes testées** (512 réglages) : chiffre retenu sur des années jamais vues ; la priorité 📣 n'y résiste pas,
  elle reste à confirmer par le suivi réel ;
- **le chiffre le plus prudent qu'on sache refaire aujourd'hui** (cours gratuits, toutes les sociétés du catalogue éligibles au
  PEA avec leur liquidité à la date, portefeuille réel au seuil de 3 M€, 0,3 % de frais par sens, 2001-2026 ; refait le
  29/12/2026 avec `research/performance_sans_eodhd.py` et `research/biais_methode.py`) : +13,8 % par an contre +9,0 % pour la
  société moyenne, soit +4,8 points (t = 1,4, pas significatif), derrière elle sur 2009-2017 ; +2,9 points sans couper les
  séries après un saut ; les sociétés disparues manquent encore. Le momentum simple (5 plus fortes hausses sur 12 mois) fait
  aussi bien que la méthode (−0,7 point par an en moyenne sur 2 ans) ;
- **contrôle sur les États-Unis** (≈ 1 500 sociétés du S&P 1500, mêmes règles, aucun réglage, `research/us_check.py`) :
  +3,6 points à 6 mois sur 1997-2026 (t = 2,3), moitié moins qu'en Europe, et +2,5 sur 2013-2026 (t = 1,0, pas significatif ;
  ≈ 0 avec frais et faillites supposées) : l'avantage n'est pas universel ;
- **frais et impôts** : 0,5 à 2 % par achat-vente selon le courtier ; dans un PEA, 18,6 % de prélèvements sociaux sur les gains
  à la sortie (taux 2026), comme pour un fonds indiciel ;
- **💎 valeur** : premier test sur nos données (comptes 2022-2025, départs de mai 2024 à avril 2026) : +5,1 points à 6 mois pour
  les 10 premières, deux fois moins de chutes, mais 2 ans seulement (t = 1,7) ;
- **suivi réel** automatique des sélections depuis le 18/10/2026 (premiers résultats à 3 mois en janvier 2027) ;
- **l'outil lui-même** : données de Yahoo Finance par un accès non officiel (s'il est coupé, l'outil perd l'essentiel ; la
  clôture du soir a des sources de secours : Euronext pour 7 bourses sur 15 ; Nasdaq Nordic, pour Stockholm, Helsinki et
  Copenhague, ne répond plus aux machines de GitHub depuis le 17/12/2026 ; TradingView en dernier recours pour toutes, dont
  l'Allemagne, l'Espagne, Vienne, Londres et Zurich), erreurs de Yahoo reprises (en partie corrigées ; F-score
  comparé chaque soir à celui de TradingView), mise à jour une fois par soir, sans support. Ce qu'il fait de plus ou de
  moins que Yahoo Finance et les sites gratuits : onglet **Comment ça marche** (pli « 🆚 Face à Yahoo Finance… »).

Tout se recalcule : `research/chiffres_cles.py` (ce tableau), `research/backtest/valeur.py` (💎), détail dans `research/README.md`.
Toutes les sources de données, les études académiques (avec ce qui en a été retenu) et les méthodes de calcul sont listées
dans l'onglet **Comment ça marche** de la page (pli « 📚 Sources, études et méthodes »).

## Organisation du code

```
euro-signal.html        coque de la page (charge les fichiers ci-dessous, avec leur empreinte ?v=…)
app/                    interface : scripts chargés dans l'ordre (1-base … 8-actions) et feuille de style
euro_signal/
  core.js               moteur de calcul : fonctions pures, partagé par la page et par Node
  build.mjs             calcul du soir : classement, sélection, suivi réel, emails à envoyer
  tests.js              tests du moteur (npm test)
  check_outputs.mjs     contrôle des fichiers produits ; ui_check.mjs : contrôle de l'affichage (Playwright)
  twin_check.py         double calcul : classement, sélection des 5 et 10 🎯 refaits à part en Python, comparés au moteur
  tv_check.py           contrôle des comptes : F-score du classement (comptes Yahoo) comparé à celui de TradingView
  send_alerts.py        envoi des emails (Gmail) ; positions.py : alertes sur vos positions ; send_health.py : email technique
  config.json           réglages (barème, sélection, alertes)
scrapers/               collecteurs : déclarations (AMF, FI, FSMA, AFM), ventes à découvert, cours et comptes (Yahoo), secteurs, presse ;
                        backup_prices.py : cours de secours (Euronext, Nasdaq Nordic, TradingView) et contrôle des clôtures de chaque bourse ;
                        tradingview.py : clôture du soir et F-score de toutes les bourses (screener public TradingView)
research/               scripts des études (voir research/README.md)
tools/stamp.mjs         empreintes des fichiers de la page (npm run stamp)
.github/workflows/      update-data.yml (chaque soir), watchdog.yml (relance le calcul du soir s'il n'a pas tourné ; échoue si Gmail refuse),
                        history.yml (chaque jour), tests.yml (chaque modification), research.yml (études à la demande),
                        publish.yml (republie la page après une modification du code)
.github/actions/        restore-data (données de la veille), publish-site (publication sur la branche « site »)
tools/donnees.sh        copie locale des données du dernier calcul
```

La branche `main` ne contient que le code. Chaque calcul publie la page et ses données sur la branche **`site`**, en une
seule version sans historique (le dépôt ne grossit pas) ; GitHub Pages sert cette branche. La publication écrit aussi
`data/version.json` (empreinte de chaque fichier) : le téléphone garde les données et les scripts tant qu'ils ne changent pas
(`sw.js`), une réouverture ne retélécharge plus que la page et cette liste (quelques Ko au lieu d'environ 1,7 Mo). Les fichiers qu'aucun calcul ne
peut refaire (journal des alertes, suivi réel, historiques) sont aussi gardés 30 jours en copie de secours (Actions → artefacts).

## Installer sa propre instance

1. **Forker** ce dépôt (public : GitHub Pages et Actions sont alors gratuits).
2. **Settings → Pages** : publier depuis la branche `site`, dossier racine (elle est créée par le premier calcul). La page est alors à
   `https://<vous>.github.io/<dépôt>/euro-signal.html` ; mettez cette adresse dans `euro_signal/config.json` (`dashboardUrl`).
3. **Settings → Secrets and variables → Actions** (facultatif, pour les emails) : `GMAIL_USER`, `GMAIL_APP_PASSWORD`
   (mot de passe d'application Google) et `ALERT_TO`. Sans eux, les emails sont seulement simulés.
4. **Actions** : activer les workflows, puis lancer « Mise à jour quotidienne des données » une première fois (environ 40 minutes).

Vos positions (« Je l'ai acheté ») partent par email vers votre propre boîte et ne sont jamais écrites dans le dépôt.

## Développer

Node 20 et Python 3.11.

```
npm ci                    # outils (ESLint, Prettier)
npm test                  # tests du moteur
npm run lint              # erreurs de code
npm run format            # mise en forme (Prettier)
npm run stamp             # après toute modification de app/ ou de core.js
pip install -r requirements.txt
python euro_signal/test_positions.py && python scrapers/test_sectors.py   # (et les autres test_*.py)
tools/donnees.sh          # données du dernier calcul (branche site) dans data/
python -m http.server     # puis http://localhost:8000/euro-signal.html
```

Chaque modification poussée sur `main` ou proposée (pull request) passe automatiquement ces contrôles (workflow « Tests »).

## Contribuer

Questions et idées : onglet [Discussions](https://github.com/Letmetry51/insider-pea/discussions). Erreur repérée : ticket avec
le modèle « Erreur ». Premières tâches : étiquette
[good first issue](https://github.com/Letmetry51/insider-pea/labels/good%20first%20issue) ; ce qui est prévu ou à trancher :
[feuille de route](https://github.com/Letmetry51/insider-pea/labels/feuille%20de%20route). Règles de la méthode et commandes
de contrôle : [CONTRIBUTING.md](CONTRIBUTING.md) (résumé en anglais). Merci à chaque contributeur : les contributions
acceptées seront citées ici.

## Sources de données

Les collecteurs lisent des sources publiques ; **vérifiez leurs conditions d'utilisation avant de republier les données**.

| Source | Usage | À savoir |
|---|---|---|
| Yahoo Finance (via `yfinance`) | cours, volumes, comptes, résultats, avis d'analystes, description d'activité | usage personnel ; la redistribution des données n'est en principe pas autorisée |
| Euronext (liste des actions), Nasdaq Nordic | clôture du soir quand Yahoo ne l'a pas (`scrapers/backup_prices.py`) | sites publics des bourses ; usage personnel |
| TradingView (screener public) | clôture du soir de toutes les bourses en dernier recours, F-score comparé au nôtre, ISIN de Stockholm, Helsinki et Copenhague depuis la panne de Nasdaq Nordic (`scrapers/tradingview.py`) | accès non officiel ; usage personnel ; cours et F-scores jamais publiés (seuls le rapport du contrôle et la table ISIN → symbole le sont) |
| AMF (France), Finansinspektionen (Suède), FSMA (Belgique), AFM (Pays-Bas) | déclarations des dirigeants | registres publics ; contiennent des noms de personnes (RGPD) |
| AMF, Consob, CNMV, AFM, FSMA, Bundesanzeiger, FCA | ventes à découvert déclarées | registres publics |
| Google News (flux RSS) | titres de presse des sociétés suivies | titres et liens seulement |
| Kenneth R. French Data Library | contrôle indépendant du facteur momentum européen | citer la source |

## Licence

Code sous licence **MIT** (voir `LICENSE` ; portée et avertissement dans `NOTICE.md`). Les données du dossier `data/` appartiennent à leurs sources et ne sont pas
couvertes par cette licence.
