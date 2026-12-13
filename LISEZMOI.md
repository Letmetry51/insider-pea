# Registre daté des sélections d'Euro Signal

Chaque semaine, une seule fois, une copie de ce que l'outil a proposé : jamais modifiée ensuite, branche jamais réécrite. La date
d'ajout de chaque ligne est celle de la version GitHub qui l'a écrite (colonne `enregistre_le` et historique de la branche).

Colonnes de `selections.csv` (séparateur `;`) :
- `semaine` : semaine ISO (2026-W50) ; `date` : jour où l'outil a fixé la liste ;
- `liste` : `choix` (les 5 sociétés envoyées par email : 4 🎯 et 1 📣), `suivi` (les 10 🎯 du suivi réel 📒), `valeur` (les 💎) ;
- `rang` : ordre dans la liste ; `cle` : ISIN ou symbole Yahoo ; `nom` ;
- `cours` : cours de référence au moment du choix, dans la devise de la cotation ; `jour_du_cours` : séance de ce cours ;
- `bond` : 1 pour la place 📣 de la liste des choix ;
- `enregistre_le` : jour de l'ajout au registre. Les semaines antérieures au 13/12/2026 ont été reprises des journaux de l'outil
  ce jour-là : elles ne prouvent rien de plus que ces journaux ; la preuve commence avec les semaines ajoutées ensuite.

Ce n'est pas un conseil en investissement : l'outil est personnel, publié pour que chacun puisse vérifier.
