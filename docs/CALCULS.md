# Comment chaque chiffre est calculé

Tout vit dans `src/lib/finance/`, testé par `tests/unit/`. Les montants sont des centimes entiers dans l'application et `numeric(14,2)` en base : aucun nombre flottant.

## Nature des opérations

| Opération | Compte | Revenu | Dépense | Dette / créance | Patrimoine |
|---|---|---|---|---|---|
| Revenu | + | + | | | + |
| Dépense | − | | + | | − |
| Transfert entre mes comptes | − et + | | | | = |
| Versement à un objectif | = ou transfert | | | | = |
| Emprunt reçu | + | | | dette + | = |
| Capital remboursé | − | | | dette − | = |
| Argent prêté | − | | | créance + | = |
| Capital récupéré | + | | | créance − | = |
| Cotisation de daret | − | | | créance + ou dette − | = |
| Cagnotte de daret | + | | | créance − ou dette + | = |
| Intérêts et frais | ± | + si reçus | + si payés | | ± |
| Achat financé à crédit | = | | + (le jour de l'achat) | dette + | − |
| Correction du capital | = | | | ± | ± |

**Invariant testé sur 200 scénarios aléatoires** : hors correction, la variation du patrimoine égale toujours revenus − dépenses.

## Situation

- **Solde d'un compte** = solde de départ + entrées − sorties. Aucune opération avant la date du solde de départ, ni dans le futur (refusé en base).
- **Solde total** = somme des comptes.
- **Réservé** = somme des versements aux objectifs non annulés.
- **Disponible** = banque et espèces − part réservée que l'épargne ne couvre pas. L'argent réservé est pris d'abord sur l'épargne : jamais déduit deux fois.
- **Épargne libre** = comptes d'épargne − réservé (minimum 0).
- **Capital restant** = capital à l'enregistrement − capital remboursé − corrections. Les intérêts futurs n'y sont pas.
- **Patrimoine net** = solde total − dettes + créances.

## Darets

- **Cagnotte** = cotisation × nombre de personnes.
- **Position** = versé − reçu, y compris avant le suivi. Positive, elle s'ajoute à « On me doit » ; négative, à « Je dois ».
- Une daret complète revient à zéro : elle ne change jamais le patrimoine, seulement le moment où l'argent est disponible.
- **Prévisions** : chaque cotisation restante et la cagnotte, si le tour est connu.

## Période

- **Épargne** = revenus − dépenses. **Taux d'épargne** = épargne ÷ revenus ; non affiché sans revenu.
- **Fixe / variable** : réglage de la catégorie. Sans catégorie : variable.
- **Imprévu** : marqué à la saisie. Une dépense récurrente ne peut pas l'être.
- **Argent entré / sorti** : mouvements réels, emprunts et remboursements compris, transferts internes exclus.
- **Comparaison** : un mois en cours se compare au même nombre de jours du mois précédent. Aucune comparaison si le suivi n'avait pas commencé.
- Un remboursement de frais est compté comme revenu : utilise la catégorie « Remboursements de frais » pour l'isoler.

## Relevés

- **Solde final** = solde de départ + chaque mouvement listé. Vérifié sur 200 scénarios aléatoires, et le solde final d'un mois est toujours le solde de départ du suivant.
- **Premier relevé** : le départ est le solde d'ouverture des comptes. Un compte ajouté plus tard apparaît dans « Comptes ajoutés ».
- **Période en cours** : arrêtée à aujourd'hui, comparée aux mêmes jours de la période précédente.
- **Charges fixes + quotidien + imprévus = dépenses.** Le quotidien regroupe les catégories variables sans les imprévus.
- **Quotidien par mois** : le total pour un mois ; au-delà, le total ÷ le nombre de mois suivis, un mois entamé comptant pour sa part de jours.
- **Mon argent qui n'est pas avec moi** = prêts à récupérer + darets dont la position est positive, à la fin de la période.

## Budgets

Un montant vaut pour son mois et les suivants, jusqu'au prochain changement. Une catégorie inclut ses sous-catégories. « Reste du budget » utilise le budget global ; à défaut, la somme des catégories, sans recompter une sous-catégorie déjà couverte. Seuils par défaut : 70, 85, 100 %.

## Objectifs

- **Effort nécessaire** = reste ÷ mois entiers avant la date, arrondi au centime supérieur.
- **Rythme** = versements planifiés ; à défaut, moyenne des 3 derniers mois.
- **Fin estimée** = aujourd'hui + reste ÷ rythme.
- **Conseillé** = l'effort nécessaire, dans la limite de l'épargne mensuelle moyenne, en servant les priorités dans l'ordre. Un objectif sans date est réparti sur 24 mois.

## Prévisions (estimations)

Situation réelle + opérations planifiées non confirmées − dépenses habituelles.

- **Habitudes** : moyenne quotidienne des 90 derniers jours, à partir de 14 jours d'historique. Exclus : opérations planifiées, écritures de crédit, et toute catégorie ou source déjà couverte par une planification.
- Les retards sont supposés réglés aujourd'hui. Les échéances d'un crédit s'arrêtent quand il est soldé.
- **À court terme**, les revenus non planifiés ne sont pas comptés. À 3, 6 et 12 mois, leur moyenne l'est.
- **Épargnable** = plus bas niveau de disponible estimé jusqu'à la fin du mois prochain.
- **Intérêts d'une échéance** = capital restant × taux annuel ÷ échéances par an, à corriger avec ton échéancier.

## Santé financière

Calculée sur les 3 derniers mois complets, sans note globale.

| Indicateur | Calcul | Bon | À surveiller |
|---|---|---|---|
| Capacité d'épargne | taux d'épargne | ≥ objectif (20 %) | ≥ moitié |
| Charges fixes | dépenses fixes ÷ revenus | ≤ 50 % | ≤ 65 % |
| Dettes | remboursements payés ÷ revenus | ≤ 33 % | ≤ 40 % |
| Réserve d'urgence | max(comptes « réserve », objectifs « urgence ») ÷ dépenses moyennes | ≥ 3 mois | ≥ 1 mois |
| Respect des budgets | budgets tenus ÷ budgets suivis | ≥ 80 % | ≥ 60 % |
| Patrimoine | évolution sur 3 mois | > 0 | = 0 |

Ces seuils sont des repères courants, pas un conseil financier.
