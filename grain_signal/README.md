# Bulletin des grains

Outil d'aide à la décision pour qui **vend des céréales** (blé tendre, escourgeon et orge de printemps brassicoles, colza,
maïs) et **achète de l'azote** : chaque matin, le marché décrit en une page
([grain-signal.html](https://letmetry51.github.io/insider-pea/grain-signal.html)) et un email, à partir de l'actualité, de
son impact sur les prix et de l'analyse technique.

> L'outil décrit le marché ; il ne conseille ni de vendre ni d'acheter, ni quand, ni combien. La décision appartient à
> l'exploitant.

La page tient en 3 onglets : **Marché** (une ligne par culture et une pour l'azote : cours, lecture technique, effet de
l'actualité, repères ; le détail d'une culture au toucher), **Actualité** (synthèse et nouvelles traduites en impact sur les
prix) et **Méthode** (calculs, backtests, historique, sources). L'email et la synthèse PDF reprennent les mêmes chiffres.

## Ce qui tourne, et quand

| Quand | Quoi |
|---|---|
| Du lundi au samedi, vers 7 h 30 | collecte, calcul, publication de la page (calcul lancé à 7 h 03 par une tâche planifiée Claude ; le créneau de secours de GitHub ne recalcule rien si le calcul du jour est déjà publié) |
| Le lundi, vers 7 h 30 | **le seul email de la semaine**, avec la synthèse PDF : résumé de la semaine écoulée, prévisions de la semaine qui vient (orientation par culture, comparée chaque lundi suivant aux prix réels : bilan en pied d'email), cours et variation sur la semaine, alertes des 7 derniers jours |
| Chaque matin | **actualités traduites** : titres du jour classés par l'IA (Claude Haiku, moins d'un centime) |
| Le lundi | **lecture du marché de la semaine** par l'API Claude (Sonnet) avec recherche web : résumé de la semaine, orientation de la semaine qui vient, arguments haussiers et baissiers par culture, à surveiller, calendrier. Coût en pied d'email : ≈ 0,5 à 1 $ attendu depuis le 16/11/2026, au lieu de 4 $ avec Opus (séries des graphiques résumées, données du matin relues depuis le cache de l'API) |
| Dès qu'il se passe quelque chose | alerte sur la page, reprise dans l'email du lundi : fait majeur dans l'actualité, seuil de prix franchi, plus haut ou plus bas de 3 mois, changement de lecture technique, source en panne |
| À la demande | onglet Actions → « Bulletin des grains » → Run workflow (cases « lecture » et « email de test ») |

## Lectures

- **Cours** : Euronext (blé, colza, maïs, prix de compensation via terre-net, historique officiel depuis 2019) ; escourgeon et
  orge de printemps : prix physique Creil (pas de marché à terme).
- **Technique** (`indicators.py`) : note de −2 à +2 (moyenne 50 séances et sa pente, MACD, RSI, divergences) lue « hausse »
  (≥ +0,75), « baisse » (≤ −0,75) ou « neutre » ; résistances et supports (moyennes 20 et 50, Fibonacci, extrêmes de 3 mois).
  Les orges prennent la lecture du blé, niveaux ramenés au prix physique.
- **Actualité** (`collect.py`, `actualites.py`) : titres de Google Actualités (17 recherches en français et en anglais) et de 7
  flux de presse agricole, classés par l'API Claude sans recherche web : thème, nature, importance 1-3, effet −2/+2 par culture
  et sur l'azote, impact en une phrase sans conseil. Pression sur 7 jours par culture ; un fait majeur part en alerte.
- **Repères** (`decisions.py`) : prix sur 5 ans en percentile, plus haut de la campagne, report de la courbe moins le coût du
  stockage (`config.json`, `stockage`), prime locale physique − Euronext, saisonnalité, météo de 16 zones (9 régions françaises, 7 zones mondiales), bilans USDA, positions
  des fonds (Euronext et CFTC), humeur du marché, risque géopolitique (Caldara et Iacoviello).
- **Azote** (`build.py`, `module_engrais`) : prix France (urée, ammonitrate, solution), ratio urée/blé en percentile sur 10 ans,
  écart gaz − urée sur 3 mois, gaz TTF, saison, forme la moins chère par unité d'azote.
- **Ce matin** (`decisions.py`, `ouverture`), sur la ligne de chaque culture de l'onglet Marché et dans l'email : orientation de la
  séance à venir (Euronext ouvre à 10 h 45) d'après le mouvement de Chicago depuis la clôture d'Euronext (18 h 30 la veille →
  dernier cours horaire avant le calcul ; `collect.py`, `collect_chicago_horaire`) : de 0,5 à 1 %, légèrement ; au-delà de 1 %,
  nettement ; sous 0,5 %, pas de signal. Backtest du 15/11/2026 (juin 2024 → nov. 2026) : Euronext suit ce mouvement environ 6 fois
  sur 10 (blé 59 %, maïs 67 %, colza 56 % au-delà de ±0,5 %), quand la clôture de Chicago de la veille ne faisait pas mieux que
  le hasard ; la technique n'y ajoute rien. Fiabilité recalculée chaque matin (`backtest.py`, `ouverture`), orientation notée au jour le jour
  (`etat.json`, `ouverture_journal`). Orges : celle du blé.
- **Vos seuils** (`config.json`, `seuils`) : prix au-dessus ou en dessous desquels être prévenu, par culture et pour l'urée.

Backtest (`backtest.py`, onglet Méthode) : pour la lecture technique, l'humeur du marché et le risque géopolitique, le cours a-t-il
ensuite évolué autrement que par hasard (seuil calculé sur des cours tirés au sort de même nervosité) ?

## Réglages

`config.json` : sources, seuils de prix, frais de stockage, seuils du module engrais, modèle de la lecture hebdomadaire
(`claude-sonnet-5-5`, deux fois moins cher qu'Opus) et nombre de recherches web, modèle de la revue de presse (`claude-haiku-5-5`, le moins cher : classer et traduire des
titres ne demande pas plus).

Secrets du dépôt :
- `GMAIL_USER`, `GMAIL_APP_PASSWORD` : compte Gmail d'envoi (le même qu'Euro Signal) ;
- `GRAIN_ALERT_TO` : destinataires du Bulletin des grains, séparés par des virgules. S'il est absent, ce sont ceux d'Euro Signal (`ALERT_TO`) ;
- `ANTHROPIC_API_KEY` : lecture hebdomadaire et traduction des actualités.

Les historiques bruts des cours restent dans le cache du workflow et ne sont jamais publiés.

## Tests

```
python grain_signal/test_grain.py
```

Une modification peut être essayée sans rien envoyer ni publier en la poussant sur la branche `grain-signal-essai`.
