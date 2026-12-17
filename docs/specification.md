# STOCK-IA — Spécification fonctionnelle et technique détaillée

*Module d'approvisionnement mutualisé et moteur décisionnel pour les garages du ministère de l'Intérieur — cadrage, spécifications, architecture et livrables*

# STOCK-IA — Spécification fonctionnelle et technique détaillée

**Document de cadrage et de spécification, version 1.0**

| Rubrique | Contenu |
| --- | --- |
| Projet | STOCK-IA, mutualisation des pièces détachées auto et moto |
| Porteur métier | SGAMI Sud (garages du ministère de l'Intérieur) |
| Événement | Hackathon Code4Sud × Oreus, L'Épopée, Marseille, 16 au 18 décembre 2026 |
| Équipe | Équipe 04 |
| Statut | Spécification de référence pour le développement, la recette et la soutenance |
| Sources | Cahier des charges officiel STOCK-IA v2.0, synthèse de la visite d'atelier, spécification technique d'équipe |

> **Ce document fait foi.** Il fixe ce qui est livré, avec quelles règles de calcul, sur quelles données et avec quels garde-fous. Toute évolution demandée en cours de hackathon y est tracée par une ligne de versionnement.

* * *

## 0\. Comment lire ce document

-   **§1 à §3 : la dimension « proposition client ».** Contexte, constats du terrain, périmètre, fonctions attendues. C'est ce que le commanditaire reconnaît comme son besoin.
    
-   **§4 à §8 : la dimension « spécification ».** Cascade, règles de calcul normatives, données, assistant IA, conformité. C'est ce que le jury confronte à ses propres résultats.
    
-   **§9 à §13 : la dimension « réalisation ».** Architecture, API, interface, scénarios de démonstration, organisation et livrables.
    
-   **§14 : les perspectives.** Ce qui est volontairement hors du périmètre 72 heures mais qui est conçu dès maintenant pour ne pas être refait demain.
    

* * *

# 1\. Contexte et positionnement

## 1.1. Contexte opérationnel

Les services du ministère de l'Intérieur disposent d'une **vingtaine de sites** regroupant des garages de réparation automobile et motocycliste. Adossé à chaque garage, un magasin de pièces détachées est aujourd'hui géré de manière individuelle : chaque magasin suit ses stocks avec ses propres pratiques, passe ses commandes pour son seul atelier, et n'a aucune visibilité sur ce que détiennent les autres sites.

La complexité structurelle de la pièce détachée est forte :

-   une même pièce équipe plusieurs modèles de véhicules ;
    
-   plusieurs fabricants (constructeurs OEM, équipementiers) produisent des références équivalentes ;
    
-   chaque référence est vendue par plusieurs fournisseurs, à des prix et des délais différents ;
    
-   le parc mélange des familles auto et moto, avec des consommations saisonnières marquées (batteries en hiver, freinage et pneumatiques).
    

## 1.2. Constats de la visite d'atelier et des échanges avec SGAMI Sud

Le sujet STOCK-IA a été présenté par un ingénieur principal des systèmes d'information du SGAMI Sud. La visite du site a été conduite par l'adjoint au chef de bureau zonal des moyens mobiles du SGAMI Sud. Sur place, l'équipe a rencontré le chef d'atelier et l'acheteur du SGAMI Sud, qui a exposé les problématiques de son quotidien et ses besoins en matière d'ERP, un outil qui n'existe pas aujourd'hui. Ces retours sont ceux des métiers du SGAMI Sud (responsables de magasin, atelier, achats), et non d'une direction générale.

Ces échanges ont apporté des faits qui conditionnent directement la conception de l'outil. Ils sont repris ici tels quels, car ils ont valeur de besoin exprimé :

1.  **Aucun ERP n'existe aujourd'hui.** L'outil en place ne sert qu'à l'imputation des heures et au suivi basique des réparations. Tout le reste est hors système.
    
2.  **Le suivi des pièces est intégralement manuel.** Les mouvements sont saisis dans des fichiers Excel, les inventaires sont réalisés sur tableur. Conséquences observées : erreurs de saisie, doublons, absence de visibilité en temps réel, inventaires longs et peu fiables.
    
3.  **Le processus d'achat repose sur les commentaires libres des devis.** Les fournisseurs reçoivent des devis dont la valeur contractuelle tient dans des commentaires non structurés. Ils doivent les lire attentivement pour éviter l'erreur, ce qui génère des malentendus et empêche toute standardisation.
    
4.  **La double réception (physique + numérique) est identifiée comme l'enjeu le plus critique** par le client : tracer informatiquement l'entrée de marchandises en parallèle du contrôle physique de la palette.
    
5.  **La validation humaine est une demande du terrain**, pas seulement une contrainte du hackathon : les responsables de magasin veulent décider, pas constater.
    

## 1.3. Problème à résoudre

En l'absence de pilotage transversal, l'organisation actuelle produit :

| Effet observé | Cause | Conséquence opérationnelle |
| --- | --- | --- |
| Achats en double | Aucune visibilité inter-magasins | Dépense inutile, surstock global |
| Véhicules immobilisés | Absence d'anticipation des consommations | Immobilisation du parc, délai de réparation |
| Argent dormant | Stocks sans sortie, jamais redistribués | Immobilisation financière |
| Charge administrative | Recherches manuelles d'équivalences, appels inter-sites | Temps de magasinier non valorisé |
| Erreurs de commande | Devis en commentaires libres | Litiges fournisseurs, pièces non conformes |

## 1.4. Positionnement de la solution

Deux niveaux à ne pas confondre, et c'est ce qui rend le démonstrateur crédible pour un futur projet ERP :

-   **Le socle de gestion multisite du futur ERP SGAMI** (périmètre cible) : référentiel central (articles, constructeurs, équivalences, fournisseurs, magasins), gestion des stocks (physique, réservations, mouvements, transferts), approvisionnement (demandes, propositions de commande, réceptions), gestion d'atelier (véhicules, interventions, besoins en pièces).
    
-   **STOCK-IA, le moteur décisionnel** (périmètre du hackathon) : cascade intelligente local → magasins → fournisseurs, anticipation des ruptures, optimisation des stocks dormants, assistant en français courant, et **validation humaine obligatoire avant toute exécution**.
    

**Prise de position de l'équipe :** le livrable du hackathon n'est pas « un petit outil IA isolé », c'est **le futur module d'approvisionnement du SGAMI, dont la partie décisionnelle est STOCK-IA**. Le modèle de données est donc pensé en blocs autonomes du futur ERP (référentiel, stock, mouvements, approvisionnement, demandes d'atelier) et exposé en API. Le prototype couvre le bloc approvisionnement et ses moteurs ; les autres blocs sont modélisés mais non développés (§14).

Ce positionnement répond aux trois échelles de notation du jury : la pertinence métier (on règle le vrai problème), la conformité (le moteur explique, l'humain décide) et le passage à l'échelle (multisite natif, interfaçage par API).

## 1.5. Objectifs du démonstrateur (72 heures)

1.  **Consolidation** : unifier les extraits CSV des 3 magasins pilotes dans un référentiel commun, contrôlé et harmonisé.
    
2.  **Résolution multi-critères** : gérer le graphe véhicule ↔ pièce ↔ équivalences fabricants ↔ fournisseurs.
    
3.  **Arbitrage semi-autonome** : exécuter la cascade 3 niveaux avec justification transparente de chaque choix.
    
4.  **Anticipation** : détecter les risques de rupture par pièce et par magasin à partir de l'historique des mouvements.
    
5.  **Valorisation** : repérer les stocks dormants, chiffrer la valeur immobilisée et proposer des redistributions.
    
6.  **Accessibilité** : un tableau de bord clair et un assistant en langage naturel, sans hallucination, sourcé et traçable.
    

* * *

# 2\. Cadrage du projet

## 2.1. Périmètres

| Dimension | Périmètre hackathon (72 h) | Périmètre cible (industrialisation) |
| --- | --- | --- |
| Sites | 3 magasins pilotes (`MAG_01`, `MAG_02`, `MAG_03`) | 20 à 30 garages auto/moto et magasins adossés |
| Données | 5 CSV réels anonymisés, remis par l'organisation | Connecteurs API vers les logiciels de gestion existants |
| Familles | Pièces détachées et consommables auto et moto | Idem, marchés publics et grilles tarifaires contractuelles |
| Rôles | Responsable de magasin, gestionnaire central, administrateur | Idem + directions, RSSI, acheteurs |
| Interfaçage | Aucun, import CSV | ERP SGAMI, environnement documentaire (SharePoint), transporteurs |
| Héberge­ment | Environnement de démonstration maîtrisé | Infrastructure ministérielle souveraine homologuée RGS/PSSI |

L'architecture est **nativement multisite** : aucun code ni aucune constante liée à trois magasins. Un nouveau site = ses lignes dans les référentiels, zéro changement de code (§9.9).

## 2.2. Utilisateurs et profils

| Profil | Périmètre de données | Actions principales |
| --- | --- | --- |
| Responsable de magasin | Son magasin | Consulter son stock, lancer une demande (cascade 3 niveaux), traiter les alertes de rupture, soumettre puis valider un transfert ou un achat |
| Gestionnaire central | Les 3 magasins, 20+ à terme | Vision consolidée, arbitrage des transferts, pilotage des stocks dormants, suivi des économies estimées et des fournisseurs |
| Administrateur | Tous | Import et contrôle qualité des CSV, gestion du référentiel d'équivalences, paramétrage des coefficients de sécurité et des pondérations prix/délai |

Le rattachement d'un utilisateur à un magasin se lit dans les données, pas dans le code (§9.9).

## 2.3. Exclusions explicites

Sont hors périmètre, du hackathon comme de la cible :

-   les matériels de radiocommunication (terminaux, batteries radio, accessoires réseaux) ;
    
-   les équipements opérationnels spécifiques de sécurité ;
    
-   les données nominatives (immatriculations réelles, identités d'agents, commentaires libres non purgés) ;
    
-   la gestion de production au sens MRP (planification fine de l'activité d'atelier) ;
    
-   la gestion électronique de documents (GED) et l'interfaçage SharePoint ;
    
-   tout envoi de données du sujet vers une IA publique non autorisée.
    

## 2.4. Arbitrage de périmètre pour les 72 heures

La règle de priorité est celle de l'organisation : **« Une cascade juste et bien expliquée vaut mieux que cinq fonctions à moitié finies. »** Elle se traduit ainsi :

**Développé et démontré :**

-   ingestion des 5 CSV + contrôle qualité + harmonisation des libellés (F1) ;
    
-   cascade 3 niveaux avec justificatif de chaque choix (F2) ;
    
-   alertes de rupture par criticité (F3) ;
    
-   stocks dormants avec valeur immobilisée et redistribution (F4) ;
    
-   assistant en français courant, sourcé (F5) ;
    
-   workflow de validation humaine et journal de traçabilité (F7) ;
    
-   propositions de commande structurées sortant des commentaires libres (F8) ;
    
-   les trois écrans clés.
    

**Conçu mais assumé comme non développé (annoncé en une phrase au jury) :**

-   prévisions sophistiquées (le sujet les demande et les note : elles sont livrées sous forme simple et transparente, avec indice de fiabilité affiché, jamais en fin de chaîne critique) ;
    
-   connecteurs API vers les logiciels de stock existants ;
    
-   MRP et pilotage de production, GED / SharePoint ;
    
-   marchés publics fournisseurs et coûts réels de transport.
    

* * *

# 3\. Spécifications fonctionnelles détaillées

Chaque fonction précise ses **entrées**, son **traitement**, ses **sorties**, ses **règles** et ses **critères d'acceptation** (ce que le jury vérifie).

## F1. Consolidation des stocks et résolution des équivalences

**Rôle :** constituer le référentiel commun, prérequis de toutes les autres fonctions.

**Entrées :** les 5 CSV du sujet (`stocks_magasins.csv`, `mouvements_stocks.csv`, `referentiel_equivalences.csv`, `catalogue_fournisseurs.csv`, `referentiel_magasins.csv`).

**Traitement :**

1.  Import normalisé (UTF-8, séparateur `;`, normalisation des en-têtes, typage des numériques et des dates).
    
2.  Contrôle qualité à l'import (§6.3) : formats invalides, valeurs nulles, stocks négatifs, doublons de lignes, incohérences d'unités.
    
3.  Harmonisation des désignations : regroupement des libellés hétérogènes (« Plaq. AV », « Jeu plaquettes frein avant ») par normalisation typographique (casse, accents, abréviations) appuyée sur le référentiel d'équivalences.
    
4.  Construction du graphe d'équivalences multi-fabricants : pièces OEM ↔ équipementiers compatibles, via `id_equivalence`, enrichi de la table de compatibilité véhicules (auto/moto).
    
5.  Génération du **rapport de qualité** : anomalies détectées, règle de traitement appliquée, lignes concernées, impact sur les calculs.
    

**Sorties :** référentiel unifié (magasins, pièces, équivalences, compatibilités, stocks consolidés, catalogue fournisseurs), rapport de qualité consultable dans l'outil.

**Critères d'acceptation :**

-   le rapprochement de libellés est **visible** (chaque libellé regroupé renvoie vers ses variantes d'origine) ;
    
-   aucun nettoyage silencieux : toute correction de donnée est tracée dans le rapport ;
    
-   le rapport de qualité est un livrable affiché dans l'outil et décrit dans le README.
    

## F2. Moteur de cascade de décision (cœur du sujet)

Développé en détail au §4. **Critères d'acceptation :**

-   la cascade s'exécute dans l'ordre et s'arrête au premier niveau qui satisfait la demande (ou propose un complément) ;
    
-   chaque niveau affiche son calcul, ses sources et la date des données ;
    
-   aucun transfert n'est proposé s'il mettrait le magasin cédant en situation de rupture ;
    
-   le classement fournisseurs est reproductible : mêmes données, même résultat, formule affichée.
    

## F3. Anticipation et détection proactive des ruptures

**Entrées :** stocks consolidés, mouvements (sorties), catalogue fournisseurs (délais).

**Traitement :** pour chaque paire (magasin, référence) :

1.  calcul de la couverture en jours (`stock disponible ÷ consommation moyenne par jour`) ;
    
2.  comparaison au délai de réapprovisionnement fournisseur ;
    
3.  détection des dérives : accélération soudaine de la consommation, pics saisonniers observés (batteries, freinage, pneumatiques) ;
    
4.  priorisation par criticité et action préventive suggérée.
    

| Niveau de criticité | Définition | Action suggérée |
| --- | --- | --- |
| Critique | Couverture < délai fournisseur, pas d'alternative interne, pièce à forte immobilisation véhicule | Pré-commande fournisseur immédiate (soumise à validation) |
| Élevé | Couverture < délai fournisseur, une alternative existe (équivalent en stock ou magasin cédant) | Transfert d'équilibrage ou pré-commande |
| Modéré | Couverture < délai + marge, seuil minimum franchi | Suivi rapproché, regroupement de commande |

**Sorties :** liste d'alertes classées, pour un magasin ou en consolidé, avec pour chacune : référence, désignation, magasin, couverture restante, délai fournisseur, écart au seuil minimum, alternatives identifiées, action suggérée, calcul et sources.

**Critères d'acceptation :** scénario 3 (§11) résolu sans intervention de l'utilisateur ; aucune alerte sans son calcul affiché.

## F4. Prévisions des besoins et stocks dormants

### F4.1. Prévisions glissantes à 1, 3 et 6 mois

**Règle de base :** consommation moyenne par jour (sur la période de référence de `mouvements_stocks.csv`), corrigée de la tendance observée, projetée à 30, 90 et 180 jours, par magasin et en consolidé.

**Indice de fiabilité obligatoire** (aucune prévision n'est présentée comme une certitude) :

| Indice | Critère | Affichage |
| --- | --- | --- |
| Élevé | ≥ 12 mois d'historique exploitable et consommation régulière | À utiliser pour la décision |
| Moyen | 6 à 12 mois, ou régularité partielle | À confirmer par le magasin |
| Faible | < 6 mois d'historique, ou consommation très irrégulière | Indicatif seulement |

L'indice est calculé depuis la profondeur d'historique et la dispersion des consommations mensuelles. Sa règle exacte est affichée à côté de la prévision.

**Place dans le développement : les prévisions viennent en dernier.** Une prévision approximative et honnête vaut mieux qu'un modèle sophistiqué non validé.

### F4.2. Stocks dormants et surstocks

**Définitions :**

-   **dormant 6 / 12 / 24 mois** : aucune sortie enregistrée depuis ce délai ;
    
-   **surstock** : couverture supérieure à 18 mois de consommation.
    

**Sorties :** références concernées, magasin, quantité, **valeur immobilisée** (`prix moyen pondéré × quantité`), ancienneté de la dormance, et **proposition de redistribution** vers un magasin dont la consommation ou une alerte justifie la réception (avec coût et délai de transfert, et l'économie évitée face à un achat neuf).

**Critères d'acceptation :** scénario 4 (§11) sur le seuil « plus de 12 mois » ; la valeur immobilisée est recalculable devant le jury.

## F5. Recherche intelligente et assistant conversationnel

### F5.1. Recherche

Par référence, désignation, véhicule compatible (auto/moto), fabricant ou description libre. La recherche résout la normalisation des libellés (F1) et propose les équivalences trouvées, avec leur justification de rapprochement.

### F5.2. Assistant en français courant

**Principe :** le modèle de langage est un **routeur et un rédacteur**, jamais un calculateur. Il traduit la question en appel d'une fonction de calcul déterministe, puis met le résultat en phrase. Voir le §7 pour les garde-fous complets.

**Exemples de questions attendues :**

-   « Quelles 10 pièces moto peuvent éviter une commande ce mois-ci grâce à un transfert ? »
    
-   « Quel fournisseur propose le meilleur prix sur les filtres auto en risque de rupture ? »
    
-   « Combien d'argent dort dans mon magasin depuis plus d'un an ? »
    

**Critères d'acceptation :** scénario 5 (§11) : la réponse cite la date des données, explique le calcul et donne les chiffres exacts de la base consolidée.

## F6. Profils utilisateurs et gouvernance

Cf. §2.2. Droits appliqués côté serveur : un responsable de magasin ne lit pas le détail d'un autre magasin au-delà de ce qu'autorise la mutualisation (quantité cessible), le gestionnaire central voit tout, l'administrateur paramètre.

## F7. Validation humaine et traçabilité (demande explicite du terrain)

**Rôle :** rendre la règle « une personne décide » opérationnelle et démontrable.

**Traitement :**

1.  Toute recommandation de la cascade, d'alerte ou de redistribution est créée au statut `proposee`.
    
2.  Un acte explicite de l'utilisateur (**Valider**, **Refuser**, **Modifier puis valider**) change le statut en `validee` ou `refusee`.
    
3.  Aucune commande ni aucun ordre de transfert n'est émis sans une ligne `validee` correspondante. Le bouton de validation est l'unique déclencheur.
    
4.  Chaque validation est journalisée : qui, quand, quoi (référence, quantité, destinataire ou fournisseur, recommandation d'origine).
    
5.  La double réception est modélisée : une réception confirme par deux chemins (contrôle physique constaté dans l'outil, enregistrement numérique de la ligne de commande rapprochée).
    

**Sorties :** écran des propositions en attente, journal des validations, bordereau de commande structuré (F8).

## F8. Propositions de commande structurées (sortie des commentaires libres)

**Rôle :** répondre au constat du terrain : remplacer les devis à commentaires libres par des articles codifiés.

**Contenu d'une proposition de commande :** article codifié, désignation normalisée, quantité (et quantité minimale fournisseur appliquée), fournisseur retenu, prix unitaire HT et prix total HT, délai de livraison, disponibilité, score fournisseur avec détail des composantes, date des données, sources et calcul, statut de validation.

Ce document est exportable (CSV ou impression) pour être transmis au fournisseur. Aucun commentaire libre n'est nécessaire à sa compréhension.

* * *

# 4\. Le cœur : la cascade en trois niveaux

Chaque demande d'un atelier est un triplet `(magasin, pièce ou véhicule, quantité)`. La cascade s'exécute dans l'ordre et s'arrête au premier niveau qui satisfait la quantité demandée (ou propose un complément).

## 4.1. Niveau 1 — le stock local

**Question :** la pièce exacte, ou un équivalent, est-elle disponible dans le magasin qui demande ?

1.  Résolution de la pièce demandée dans le référentiel d'équivalences (pièce → fabricants → véhicules compatibles) pour obtenir l'ensemble des références équivalentes, chaque équivalence étant justifiée (fabricant, type OEM/équipementier, véhicules communs).
    
2.  Calcul du **stock disponible** de chaque référence candidate dans le magasin demandeur (`stock physique − stock réservé`).
    
3.  Si la quantité demandée est couverte : proposition immédiate, coût de transfert nul, délai nul.
    

**Sortie :** référence retenue (exacte en priorité, sinon la meilleure équivalence), quantité disponible, couverture en jours restante sur cette référence.

## 4.2. Niveau 2 — les autres magasins

**Question :** un magasin a-t-il un excédent qu'il peut céder sans se mettre en rupture ?

1.  Pour chaque autre magasin et chaque référence équivalente, calcul de la **quantité cessible** : `stock disponible − stock de sécurité`, jamais moins que zéro.
    
2.  Calcul du **stock de sécurité du cédant** avec son propre délai de réapprovisionnement fournisseur et sa consommation : la cession ne doit jamais faire descendre le cédant sous ce seuil.
    
3.  Quantité transférable = `min(quantité cessible, quantité demandée restante)`, répartie entre magasins cédants si nécessaire (un seul d'abord, plusieurs en cas de complément).
    
4.  **Comparaison économique transfert contre achat neuf :** coût et délai lus dans `referentiel_magasins.csv` (délai de transfert interne, coût d'expédition estimé) confrontés à la meilleure offre fournisseur de niveau 3.
    
5.  Règle d'arbitrage : le transfert est retenu s'il est **plus rapide ou moins cher** que l'achat neuf ; l'économie est chiffrée face à l'achat neuf (coût transfert déduit).
    

**Sortie :** liste des magasins cédants avec quantité cessible, **couverture restante après cession**, coût et délai du transfert, économie versus achat neuf.

**Contrôle obligatoire affiché :** « MAG\_03 conserve une couverture de X jours après cession, supérieure à son délai de réapprovisionnement de Y jours. »

## 4.3. Niveau 3 — les fournisseurs

**Question :** aucun magasin n'a la pièce ni un équivalent, quelle est la meilleure offre ?

1.  Lecture de `catalogue_fournisseurs.csv` pour toutes les références équivalentes, tous fournisseurs confondus.
    
2.  Calcul du **prix total HT** de chaque offre : `prix unitaire HT × quantité`, en respectant la **quantité minimale de commande** (si la quantité demandée est inférieure au minimum, on chiffre au minimum et on le signale).
    
3.  Calcul de la **note fournisseur sur 100** : `60 % prix total HT + 30 % délai + 10 % disponibilité immédiate` (normalisation décrite au §5.2).
    
4.  Classement des offres et **justification du choix** : détail des trois composantes, disponibilité, délai, quantité minimale, date des données.
    

**Sortie :** offre recommandée, classement complet des offres alternatives, détail du calcul de chaque note.

## 4.4. Règle de sortie de la cascade

Chaque niveau produit une **recommandation** : source retenue, quantité, coût, délai, date des données, sources et calcul. Elle est créée au statut `proposee` et **n'est jamais exécutée sans validation humaine** (F7).

**Exemple de charge utile de sortie (contrat de l'API) :**

```json
{
  "demande": { "magasin": "MAG_01", "reference": "PLAQ-AV-207", "quantite": 4 },
  "recommandation": {
    "niveau": 2,
    "source": "TRANSFERT",
    "magasinCedant": "MAG_03",
    "quantite": 4,
    "coutTotalEuros": 8.2,
    "delaiJours": 1,
    "statut": "proposee"
  },
  "niveaux": [
    { "niveau": 1, "resultat": "couvert_partiellement", "quantiteDisponible": 0, "detail": "aucune référence équivalente en stock local" },
    { "niveau": 2, "resultat": "couvert", "quantiteCessible": 4, "couvertureApresCessionJours": 47, "economieEuros": 18.4 },
    { "niveau": 3, "resultat": "non_evaluable", "detail": "besoin couvert en interne" }
  ],
  "dateDonnees": "2026-12-15",
  "sources": [
    { "fichier": "stocks_magasins.csv", "lignes": [102, 214] },
    { "fichier": "referentiel_magasins.csv", "lignes": [3] },
    { "fichier": "referentiel_equivalences.csv", "lignes": [77, 78] }
  ],
  "calculs": [
    "stockDisponible(MAG_03, PLQ-207-EQ) = 20 − 4 = 16",
    "stockSecurite = 0,32 j⁻¹ × 21 j × 1,5 = 10,08",
    "quantiteCessible = 16 − 10,08 = 5,92 → 4 unités",
    "economie = achatNeuf(22,60) − transfert(8,20) = 14,40 + frais évités"
  ]
}
```

* * *

# 5\. Les règles de calcul

**Le jury compare nos résultats aux siens.** Ces formules sont normatives : elles sont implémentées une seule fois, en fonctions pures testées, et utilisées partout (§9.6). Aucune adaptation « locale » d'un écran ou d'un export.

## 5.1. Table normative

| Grandeur | Formule |
| --- | --- |
| Stock disponible | `stock physique − stock réservé` |
| Consommation moyenne par jour | `sorties de mouvements_stocks.csv sur la période ÷ nombre de jours de la période` |
| Stock de sécurité | `consommation moyenne par jour × délai fournisseur en jours × 1,5` |
| Quantité cessible | `stock disponible − stock de sécurité`, jamais moins que zéro |
| Couverture en jours | `stock disponible ÷ consommation moyenne par jour` |
| Prix total HT | `prix unitaire HT × quantité` (au moins la quantité minimale fournisseur) |
| Note fournisseur sur 100 | `60 % prix total HT + 30 % délai + 10 % disponibilité immédiate` |

Coefficient de sécurité par défaut : **1,5**. Il est paramétrable par l'administrateur (F6) mais la valeur utilisée est affichée dans chaque calcul.

## 5.2. Précisions de mise en œuvre

-   **Normalisation de la note fournisseur.** Les trois composantes sont ramenées à une échelle 0 à 100 avant pondération, sur l'ensemble des offres comparées :
    
    -   prix total HT : l'offre la moins chère = 100, la plus chère = 0 ;
        
    -   délai de livraison : le plus court = 100, le plus long = 0 ;
        
    -   disponibilité immédiate : 100 si disponible immédiatement, 0 sinon. Puis pondération 60 / 30 / 10. En cas d'offre unique, les trois composantes valent 100 et la note est 100 : le cas est signalé (« une seule offre, aucune comparaison possible »).
        
-   **Période de référence de la consommation.** Par défaut les 12 derniers mois d'historique disponibles, glissants à la date d'extraction. La période exacte utilisée est affichée.
    
-   **Cas limites :** toute division par zéro (consommation nulle, délai absent, prix absent) renvoie une valeur **non calculable, explicitement signalée**, jamais une valeur inventée, un zéro silencieux ou un `NaN` affiché. Exemple de libellé : « Consommation nulle : couverture non calculable (historique sans sortie sur la période). »
    
-   **Date des données :** chaque résultat porte la date issue de `date_extraction` de `stocks_magasins.csv`, et, pour les calculs fondés sur l'historique, la date de la dernière ligne de mouvement exploitée.
    
-   **Arithmétique monétaire :** calculs en centimes ou en décimaux arrondis à deux décimales à l'affichage, l'arrondi n'étant jamais appliqué avant la dernière opération.
    
-   **Unités :** quantités entières (unités de pièce), jours ouvrés considérés comme jours calendaires dans la période (hypothèse affichée).
    

* * *

# 6\. Les données

## 6.1. Les cinq fichiers du sujet

Cinq fichiers CSV (UTF-8, séparateur point-virgule), données réelles anonymisées de 3 magasins (`MAG_01` à `MAG_03`, fournisseurs `FOUR_01`…). **Ils ne vont pas dans le dépôt GitHub, qui est public.** Ils sont remis par l'organisation mercredi, chargés à l'exécution ou dans un dossier ignoré par git (`.gitignore`).

| Fichier | Colonnes obligatoires | Rôle métier |
| --- | --- | --- |
| `stocks_magasins.csv` | `id_magasin`, `id_piece`, `designation`, `categorie` (AUTO/MOTO), `stock_physique`, `stock_reserve`, `seuil_min`, `pmp_euro`, `date_extraction` | État instantané des stocks (niveaux 1 et 2, dormants) |
| `mouvements_stocks.csv` | `id_mouvement`, `id_magasin`, `id_piece`, `type_mvt` (ENTREE/SORTIE/TRANSFERT), `quantite`, `date_mvt` | Historique des consommations (cible 12 à 36 mois) : consommation moyenne, prévisions, dormants |
| `referentiel_equivalences.csv` | `id_piece`, `id_equivalence`, `fabricant_anon`, `type_fabricant` (OEM/EQUIPEMENTIER), `ids_vehicules_compatibles` | Graphe de compatibilité pièces ↔ fabricants ↔ véhicules auto/moto |
| `catalogue_fournisseurs.csv` | `id_fournisseur`, `id_piece`, `prix_unitaire_ht`, `delai_livraison_jours`, `quantite_min_commande`, `disponibilite` | Offres commerciales anonymisées, arbitrage de niveau 3 |
| `referentiel_magasins.csv` | `id_magasin`, `zone_anon`, `delai_transfert_interne_jours`, `cout_expedition_estime` | Paramètres logistiques de l'arbitrage transfert versus achat externe |

## 6.2. Jeu de démonstration de secours

Les CSV réels n'arrivent que mercredi. Un **générateur de jeu de données de démonstration** conforme aux cinq schémas ci-dessus (3 magasins, pièces auto et moto, historique de mouvements cohérent, anomalies volontaires maîtrisées) est développé pour :

-   permettre de coder et de tester toute la chaîne avant la remise des données ;
    
-   garantir un basculement mercredi sans refonte (même schéma, même importeur) ;
    
-   sécuriser la démonstration en cas de problème d'import.
    

Ce jeu est **fictif et identifié comme tel**, jamais présenté comme donnée du sujet, et n'est pas commité non plus si sa présence prêterait à confusion : il est généré à la volée par un script versionné.

## 6.3. Qualité des données

Le rapport de qualité est un **livrable affiché dans l'outil** (et décrit dans le README, rubrique « Qualité des données »), pas un nettoyage silencieux.

| Famille d'anomalie | Contrôle | Traitement retenu |
| --- | --- | --- |
| Format | Encodage UTF-8, séparateur `;`, types numériques, formats de date | Rejet de la ligne en zone de quarantaine avec motif, jamais de conversion hasardeuse |
| Valeurs manquantes | Seuil minimum, prix moyen, délai fournisseur, disponibilité | Signalement ; calculs dépendants marqués « non calculable » plutôt que comblés |
| Stocks négatifs | `stock_physique < 0` ou `stock_reserve < 0` | Signalement critique, ligne exclue des calculs de couverture jusqu'à correction, impact quantifié |
| Incohérences | `stock_reserve > stock_physique`, seuil > stock, quantité nulle | Signalement, règle de priorité affichée |
| Doublons | Même référence dans le même magasin, même ligne fournisseur | Regroupement documenté (quantités cumulées ou arbitrage avec justification) |
| Libellés hétérogènes | « Plaq. AV » / « Jeu plaquettes frein avant » | Normalisation typographique + rapprochement sur le référentiel d'équivalences, rapport de rapprochement visible |
| Références orphelines | Pièce citée dans un fichier, absente des autres | Signalement, traitement explicite (exclue de la cascade avec mention) |

Chaque anomalie de la ligne : **détectée → documentée → traitée → mesurée** (combien de lignes, quel impact sur les KPI). C'est ce récit que le jury attend dans la rubrique « Qualité des données ».

* * *

# 7\. L'assistant IA : spécification et garde-fous

## 7.1. Principe directeur

Le LLM est un **routeur et un rédacteur**, jamais un calculateur. Chaîne de traitement :

```
question en français courant
  -> identification de l'intention + des paramètres (magasin, pièce, période)
  -> appel d'une fonction de calcul déterministe (domain/) ou d'une requête SQL vérifiée
  -> résultat structuré { chiffres, calcul, sources, dateDonnees }
  -> reformulation en phrase, strictement à partir de ces éléments
```

## 7.2. Garde-fous

-   Le modèle ne reçoit que des **résultats déjà calculés**, jamais des données brutes à additionner.
    
-   Chaque réponse est structurée : `{ reponse, chiffres: [...], calcul, sources: [{fichier, lignes}], dateDonnees }`, et ces éléments sont affichés à l'écran sous la réponse.
    
-   Toute question hors périmètre ou donnée absente produce un **refus explicite** (« cette donnée n'est pas dans les fichiers fournis »), jamais une estimation, jamais un chiffre approximatif.
    
-   **Aucune écriture :** l'assistant lit et explique. Il ne valide, ne commande, ne transfère rien (règle 1).
    
-   Une même question doit rendre la même réponse sur les mêmes données : les étapes de calcul sont déterministes et affichées, le rédacteur n'influe pas sur les chiffres.
    

## 7.3. Plateforme IA

Conformément à la règle 3, l'IA est servie par **la plateforme et le SDK d'Oreus, et eux seuls**. Aucune donnée du sujet ne part vers une autre IA, même anonymisée ; aucun entraînement de modèle externe sur ces données. L'interface du SDK est isolée dans `ai/assistant.ts` : la chaîne reste exécutable si la plateforme change (réversibilité exigée par la PSSI).

* * *

# 8\. Conformité, sécurité et RGPD

## 8.1. Référentiels applicables

-   Charte d'utilisation de l'IA du ministère de l'Intérieur et guide interministériel d'usage de l'IA (DINUM) ;
    
-   Politique de sécurité des systèmes d'information (PSSI) du ministère et recommandations de l'ANSSI ;
    
-   RGPD et loi Informatique et Libertés : anonymisation validée en amont par le DPO (retrait des identités, purge des commentaires libres, contrôle du risque de réidentification) ;
    
-   Règlement européen sur l'IA (AI Act) : transparence, explicabilité des recommandations, contrôle humain effectif.
    

## 8.2. Exigences et interdictions absolues

| Exigence | Mesure dans le prototype | Interdiction absolue |
| --- | --- | --- |
| Confidentialité et hébergement | Accès authentifié, cloisonnement par rôle, environnement autorisé | Aucun envoi de données ministérielles vers une IA publique non autorisée |
| Intégrité et traçabilité | Contrôle des imports CSV, journalisation des requêtes et des validations | Aucun entraînement de modèle externe sur les données du ministère |
| Contrôle humain | Workflow de validation explicite avant transfert ou commande | Aucune exécution automatique d'achat ou d'ordre d'expédition |
| Transparence | Date des données, sources et calcul affichés systématiquement | Aucune hallucination tolérée sur les stocks, prix, délais ou compatibilités |

## 8.3. Les quatre règles non négociables (rappel de cadrage)

1.  **Une personne décide** : aucun achat ni transfert sans validation humaine. L'outil affiche une proposition ; la validation est un acte explicite.
    
2.  **Aucune invention** : tout chiffre affiché sort d'un calcul sur les données, jamais du modèle de langage.
    
3.  **Des données maîtrisées** : plateforme et SDK Oreus uniquement, aucun envoi vers une autre IA.
    
4.  **La transparence** : chaque recommandation affiche la date des données, ses sources et son calcul.
    

* * *

# 9\. Architecture technique

## 9.1. Vue en quatre couches

Le démonstrateur repose sur une architecture hybride **non intrusive** : aucune modification des logiciels métiers existants. Pour les 72 heures, l'alimentation s'effectue par import de CSV structurés, en préservant une séparation stricte entre le moteur de calcul déterministe, les modèles prédictifs et l'IA générative.

| Couche | Contenu | Principe |
| --- | --- | --- |
| 1\. Données | Import CSV, PostgreSQL, contrôle qualité | Aucun accès direct du LLM aux données brutes |
| 2\. Moteur déterministe | Règles de calcul, cascade, alertes, dormants | Fonctions pures, testées, reproductibles |
| 3\. Prédiction | Prévisions 1/3/6 mois, indice de fiabilité | Séparée des règles, jamais utilisée sans son indice |
| 4\. Interaction | API REST, interface web, assistant (RAG/outils) | Le LLM n'est branché que sur les résultats des couches 2 et 3 |

## 9.2. Stack

-   **Front :** React + Vite + TypeScript, publié sur GitHub Pages (`https://code4sud.github.io/2026-12-equipe-04/`, `base` Vite à positionner en conséquence).
    
-   **Backend :** TypeScript strict + Express, dans `server/`. Il porte toute la logique de la cascade, des alertes, des dormants et des prévisions, et expose une API REST JSON.
    
-   **Base de données :** PostgreSQL, alimentée par les 5 CSV via un script d'import. Schéma et jeu de test dans `server/db/` (`schema.sql`, `seed.sql`, `README.md`).
    
-   **IA :** plateforme et SDK Oreus uniquement (règle 3).
    
-   **Données :** importées côté serveur, jamais commitées (`server/.gitignore` exclut `data/`, `.env`, `node_modules/`).
    
-   **Le front ne calcule rien** : il affiche ce que l'API renvoie, avec la date des données, les sources et le calcul.
    

## 9.3. Découpage en modules

**Backend (**`server/`**)**

```
server/
  package.json, tsconfig.json (strict), .env.example
  db/
    schema.sql          schéma PostgreSQL : magasins, fournisseurs, pièces, équivalences,
                        compatibilités, stocks, mouvements, catalogue fournisseurs,
                        transferts, validations
    seed.sql            jeu de test fictif (3 magasins, pièces auto et moto)
    README.md           création de la base, application du schéma, import des CSV
  scripts/
    migrate.ts          applique db/schema.sql (npm run db:migrate)
    import-csv.ts       importe les 5 CSV dans PostgreSQL (npm run db:import)
    generate-samples.ts générateur de jeu de démonstration conforme aux schémas (§6.2)
  src/
    config.ts           PORT, DATABASE_URL, CSV_DIR, CORS_ORIGIN
    index.ts            démarrage Express : PostgreSQL si disponible, repli sur les CSV
    app.ts              routes API, validation des entrées, erreurs centralisées
    data/
      csv.ts            lecture des CSV (UTF-8, ';'), normalisation des en-têtes
      jeu.ts            chargement des 5 CSV dans le modèle JeuDonnees
      qualite.ts        contrôles qualité F1 et génération du rapport d'anomalies
    db/
      pool.ts           pool PostgreSQL (client pg)
      jeuPostgres.ts    lecture des tables -> JeuDonnees
    domain/
      types.ts          types du domaine (Demande, Recommandation, Source, Calcul…)
      rules.ts          les formules du §5, fonctions pures, testées
      cascade.ts        les 3 niveaux, traçage des calculs et des sources
      alertes.ts        ruptures et criticité
      dormants.ts       stocks dormants, valeur, redistribution
      previsions.ts     prévisions 1/3/6 mois + indice de fiabilité
      validations.ts    workflow F7 : proposee / validee / refusee + journal
    ai/
      router.ts         question -> intention -> appel domain/ (AUCUN calcul ici)
      oreus.ts          client SDK Oreus isolé (réversibilité)
  test/
    rules.test.ts       tests des formules normatives (cas limites compris)
    cascade.test.ts     tests de la cascade, des alertes, des dormants, des validations
```

**Front (à écrire)**

```
src/
  api/                  appels à l'API Express (fetch), typés
  domain/               types et formatage uniquement (aucun calcul métier)
  ai/
    assistant.ts        SDK Oreus : question -> appel API -> réponse citée
  ui/
    DemandeForm.tsx     magasin, pièce ou véhicule, quantité
    CascadeResult.tsx   les 3 niveaux, le choix retenu, la justification, le calcul
    AlertsPanel.tsx     alertes classées
    DormantPanel.tsx    dormants, valeur, redistribution
    PrevisionPanel.tsx  courbes 1/3/6 mois avec indice de fiabilité
    AssistantChat.tsx   question libre, réponse citée
    ValidationDialog.tsx validation humaine explicite avant tout transfert/achat
    QualityReport.tsx   rapport de qualité des données (F1)
  tokens.css            jetons de design (couleurs, espacements, rayons, styles de texte)
```

## 9.4. Flux d'une demande

```
saisie (magasin, pièce|véhicule, quantité)
  -> POST /api/cascade  (front -> Express)
  -> normalize: libellé -> référence + équivalents
  -> cascade en base PostgreSQL (ou CSV en repli) :
       niveau 1: stock disponible local
       niveau 2: quantité cessible des autres magasins + comparaison transfert/achat
       niveau 3: catalogue fournisseurs -> prix total, note /100, classement
  -> recommandation { source, quantité, coût, délai, dateDonnees, sources, calculs }
  -> affichage + bouton "Valider" (aucune action automatique)
  -> POST /api/validations : statut proposee -> validee | refusee, journalisé
```

## 9.5. API REST

| Méthode et route | Rôle |
| --- | --- |
| `GET /api/health` | État du service, date des données, nombres de magasins, références et fournisseurs |
| `POST /api/cascade` | Corps `{ magasin, reference \| vehicule, quantite }` : les 3 niveaux, recommandation, sources, calculs |
| `GET /api/alertes?magasin=` | Alertes de rupture classées par criticité |
| `GET /api/dormants?seuilMois=12&magasin=` | Stocks dormants, valeur totale, redistribution |
| `GET /api/previsions?magasin=` | Prévisions 1, 3 et 6 mois avec indice de fiabilité |
| `GET /api/referentiel` | Magasins, fournisseurs, pièces, équivalences |
| `GET /api/qualite` | Rapport de qualité des données (anomalies, traitements, impacts) |
| `POST /api/validations` | Validation ou refus explicite d'une proposition (F7) |
| `GET /api/validations?statut=` | Journal des propositions et validations |
| `POST /api/assistant` | Question en langage naturel, réponse structurée et sourcée |

Chaque réponse de calcul porte `dateDonnees`, `sources` et `calcul` (règle 4). La validation humaine passe par la table `validations` (statut `proposee` / `validee` / `refusee`) : aucune commande n'est émise sans une ligne `validee`.

## 9.6. Modèle de données (tables principales)

| Table | Colonnes clés | Rôle |
| --- | --- | --- |
| `magasins` | `id_magasin`, `zone_anon`, `delai_transfert_jours`, `cout_expedition` | Référentiel sites |
| `fournisseurs` | `id_fournisseur` | Référentiel fournisseurs |
| `pieces` | `id_piece`, `designation`, `designation_normalisee`, `categorie` | Référentiel articles |
| `equivalences` | `id_piece`, `id_equivalence`, `fabricant_anon`, `type_fabricant` | Graphe d'équivalences |
| `compatibilites` | `id_piece`, `ids_vehicules_compatibles` | Compatibilité véhicules |
| `stocks` | `id_magasin`, `id_piece`, `stock_physique`, `stock_reserve`, `seuil_min`, `pmp_euro`, `date_extraction` | État des stocks |
| `mouvements` | `id_mouvement`, `id_magasin`, `id_piece`, `type_mvt`, `quantite`, `date_mvt` | Historique |
| `catalogue_four` | `id_fournisseur`, `id_piece`, `prix_unitaire_ht`, `delai_livraison_jours`, `quantite_min`, `disponibilite` | Offres fournisseurs |
| `validations` | `id`, `type` (transfert/achat), `cible`, `quantite`, `statut`, `utilisateur`, `date`, `recommandation_ref` | F7 : workflow et journal |
| `anomalies_qualite` | `id`, `fichier`, `ligne`, `famille`, `traitement`, `impact` | Rapport de qualité |

Les formules du §5 vivent dans `domain/rules.ts`, hors SQL, pour rester unitaires et reproductibles quel que soit le stockage (PostgreSQL ou CSV en repli). Les index couvrent les recherches par référence, par véhicule et par magasin, pour que la cascade reste sous la seconde avec 20 magasins.

## 9.7. Variables d'environnement

| Variable | Rôle | Exemple |
| --- | --- | --- |
| `DATABASE_URL` | Chaîne de connexion PostgreSQL | `postgres://stockia:stockia@localhost:5432/stockia` |
| `PORT` | Port du serveur Express | `3000` |
| `CSV_DIR` | Dossier des 5 CSV du sujet (hors dépôt) | `./data` |
| `CORS_ORIGIN` | Origine autorisée du front | `http://localhost:5173` |

Aucun secret n'est commité : `.env` est ignoré, seul `.env.example` est versionné.

## 9.8. Conteneurisation et démarrage

-   `docker-compose` à la racine : base PostgreSQL + API Express + front, un `make up` ou `docker compose up` pour lancer l'ensemble.
    
-   Script d'import documenté : `npm run db:migrate`, `npm run db:import` (puis `npm run dev`).
    
-   Repli CSV documenté si PostgreSQL n'est pas disponible, pour que la démonstration ne dépende jamais d'un souci d'infrastructure.
    

## 9.9. Passage à 20 sites et interfaçage futur (critère à 10 %)

-   Aucune constante liée à trois magasins : magasins, zones, délais et rôles sont lus dans les référentiels.
    
-   Rôles et périmètres (§2.2) définis par les données, pas par le code.
    
-   Les cinq fichiers gardent le même schéma : un nouveau site = ses lignes en plus, zéro changement de code.
    
-   Cohérence avec le futur ERP : les API exposées sont celles qu'un module d'appro d'ERP consommera (demande, recommandation, validation, réception). L'interfaçage futur se fera en API, sans refonte ; l'environnement documentaire (SharePoint) et les flux fournisseurs sont des connecteurs prévus en phase 2 (§14).
    

* * *

# 10\. Interface et expérience utilisateur

## 10.1. Les trois écrans clés

| Écran | Contenu attendu |
| --- | --- |
| 1\. Tableau de bord consolidé | Synthèse des 3 magasins (20+ à terme), KPIs auto/moto, alertes prioritaires de rupture classées, valeur des stocks dormants |
| 2\. Recherche et cascade | Saisie de la demande, résolution des équivalences, les 3 niveaux déroulés (local → mutualisation → fournisseurs), choix retenu, calcul, bouton de validation |
| 3\. Prévisions, dormants, assistant | Courbe prédictive avec intervalle de confiance et indice de fiabilité, détection des dormants et redistribution, assistant conversationnel sourcé |

L'ergonomie est calibrée pour des responsables de magasin non techniciens : vocabulaire du terrain, cascade lisible d'un coup d'œil, traçabilité visible sans être intrusive. La recherche doit donner une réponse en moins de trois interactions.

## 10.2. Design system

Jetons déclarés avant usage dans `src/tokens.css` (`:root { --color-… }`), échelle d'espacement (4, 8, 12, 16, 24, 32, 48 px), deux ou trois rayons, six styles de texte au plus, un composant par rôle réutilisé partout. **Aucune couleur ni espacement en dur.** Thème clair privilégié pour la lisibilité atelier, contrastes vérifiés.

* * *

# 11\. Scénarios de démonstration et notation

## 11.1. Format de soutenance

Le sujet annonce **8 minutes de démonstration en direct, sans diaporama, puis 5 minutes de questions** ; le cahier des charges annonce 15 minutes + 10 minutes de questions avec 10 diapositives. **Format de référence retenu : 8 + 5 en direct**, avec une dizaine de diapositives de secours préparées pour les questions et un éventuel passage par un format plus long.

## 11.2. Les cinq scénarios obligatoires

| # | Scénario | Ce que l'outil doit montrer | Critère d'acceptation vérifié par le jury |
| --- | --- | --- | --- |
| 1 | Mutualisation (moto) | `MAG_01` demande 4 pièces moto absentes de son stock ; l'outil trouve une pièce équipementier compatible en excédent chez `MAG_03`, vérifie l'absence de risque de rupture chez `MAG_03`, chiffre l'économie face à un achat neuf | Équivalence justifiée, couverture de `MAG_03` après cession affichée et supérieure à son délai de réappro, économie recalculable |
| 2 | Fournisseurs (auto) | Aucun magasin n'a la pièce ni un équivalent ; l'outil classe les offres et justifie son choix | Note /100 recalculée devant le jury (60/30/10), classement complet affiché, prix total respectant la quantité minimale |
| 3 | Rupture anticipée | L'outil repère seul une pièce dont la couverture ne couvre pas le délai de réapprovisionnement | Alerte créée sans action de l'utilisateur, criticité, calcul de couverture et délai affichés |
| 4 | Stock dormant | Références sans sortie depuis plus de 12 mois, leur valeur, où les redistribuer | Valeur immobilisée recalculable, proposition de redistribution avec coût, délai et bénéficiaire |
| 5 | Question libre | Le jury interroge l'assistant au début des questions | La réponse cite la date des données, explique le calcul et donne les chiffres exacts de la base consolidée |

## 11.3. Grille de notation et réflexes associés

| Critère | Poids | Ce qui rapporte des points |
| --- | --- | --- |
| Pertinence métier et cascade 3 niveaux | 30 % | Scénarios 1 et 2 justes, transfert sans mise en danger du cédant, classement fournisseurs expliqué |
| Qualité des données et des prévisions | 25 % | Rapport d'anomalies réelles et leur traitement, indice de fiabilité affiché sur chaque prévision |
| Fiabilité de l'IA et conformité | 20 % | Zéro chiffre inventé, date des données et sources affichées, validation humaine visible et journalisée |
| Expérience utilisateur | 15 % | Trois écrans lisibles, recherche rapide, justifications lisibles |
| Passage à 20 sites et plus | 10 % | docker-compose fonctionnel, multisite natif, API prête pour l'ERP |

Chaque critère est noté de 0 à 5.

* * *

# 12\. Organisation et planning de développement

## 12.1. Découpage des 72 heures

| Phase | Créneau | Objectifs et jalons |
| --- | --- | --- |
| 1\. Cadrage et données | H0 à H12 | Prise en main des CSV (ou du générateur), audit qualité, normalisation des désignations auto/moto, construction du graphe d'équivalences |
| 2\. Moteur métier | H12 à H36 | Moteur déterministe : cascade 3 niveaux, stock de sécurité, comparateur fournisseurs ; alertes et dormants |
| 3\. Interface et assistant | H36 à H60 | Trois écrans clés, workflow de validation, assistant connecté aux calculs vérifiés, premiers tests métiers |
| 4\. Recette, gel et soutenance | H60 à H72 | Gel du code, passage des 5 scénarios sur des cas à résultat connu, documentation, pitch et démonstration |

## 12.2. Ordre de développement interne

D'abord le **référentiel et la cascade** (scénarios 1 et 2), puis les **ruptures et les dormants** (3 et 4), puis l'**assistant** (5). Les **prévisions viennent en dernier**.

> Une cascade juste et bien expliquée vaut mieux que cinq fonctions à moitié finies.

## 12.3. Compétences à mobiliser

Côté métier et gouvernance : sponsor institutionnel, responsable logistique parc auto/moto, représentants des magasins pilotes, RSSI, référent DPO. Au sein de l'équipe : Data Engineer / Data Scientist (qualité CSV, équivalences, séries temporelles), Développeur IA (orchestration RAG/SQL), Développeur Full-Stack (interface des 3 profils), UX / Product Owner.

* * *

# 13\. Livrables

## 13.1. À H72

1.  **Prototype exécutable STOCK-IA** : application fonctionnelle, démontrée en direct sur les 5 CSV des 3 magasins pilotes.
    
2.  **Dépôt technique documenté** : code source propre, conteneurisé (`docker-compose`), README expliquant le démarrage complet (PostgreSQL, schéma, import, lancement) et l'architecture.
    
3.  **Rubrique « Qualité des données » du README** : anomalies trouvées dans les exports sources, traitement retenu, impact mesuré.
    
4.  **Rapport qualité de données** : dictionnaire du référentiel harmonisé et liste des anomalies.
    
5.  **Support de soutenance** (10 diapositives max) : gains potentiels chiffrés (achats évités, dormants valorisés), limites constatées, feuille de route d'industrialisation.
    

## 13.2. Publication (rappel)

1.  `projet.json` : nom, pitch, description, écoles, technologies, liens.
    
2.  Captures dans `captures/`, listées dans `projet.json`.
    
3.  Vidéo de démo `video.mp4` à la racine (1 à 3 min, MP4 H.264, 1080p, moins de 50 Mo), champ `"video": "video.mp4"`.
    
4.  Adresse de démo dans `"demo"` si le site est publié sur GitHub Pages.
    
5.  Push sur `main` : la fiche est mise à jour en une à deux minutes, cachée au public jusqu'à la révélation du vendredi 18 décembre à 11h30.
    

**Les données du sujet ne vont jamais dans ce dépôt public.**

* * *

# 14\. Perspectives d'industrialisation (post-hackathon)

Si le démonstrateur valide les critères de recette sur les trois magasins pilotes, l'extension se fera selon les cinq axes du cahier des charges et les enjeux remontés du terrain :

1.  **Extension progressive** à l'ensemble des 20 à 30 garages auto/moto et magasins adossés (conduite du changement incluse : accompagner magasiniers et techniciens vers la double réception et le suivi temps réel).
    
2.  **Automatisation des flux** par connecteurs API avec les logiciels de gestion de stock existants, et intégration du futur ERP SGAMI (les API du §9.5 en sont le socle).
    
3.  **Intégration des marchés publics** fournisseurs et des grilles tarifaires contractuelles en vigueur, pour remplacer définitivement les commentaires libres par des articles codifiés structurés.
    
4.  **Coûts réels de transport** et tournées navettes inter-sites, pour affiner l'arbitrage transfert versus achat.
    
5.  **Déploiement sur infrastructure ministérielle souveraine** homologuée RGS/PSSI, et interfaçage avec l'environnement documentaire (SharePoint) pour la GED.
    

* * *

# Annexe A. Glossaire

| Terme | Définition |
| --- | --- |
| Cascade 3 niveaux | Enchaînement local → mutualisation inter-magasins → comparaison fournisseurs, de la demande à la recommandation |
| Stock disponible | Stock physique moins le stock réservé |
| Stock de sécurité | Marge de sécurité calculée à partir de la consommation et du délai d'approvisionnement (coefficient 1,5) |
| Quantité cessible | Ce qu'un magasin peut céder sans descendre sous son stock de sécurité |
| Couverture | Nombre de jours pendant lesquels le stock disponible couvre la consommation observée |
| PMP | Prix moyen pondéré des stocks (`pmp_euro`) |
| Couverture vs délai | Comparaison de la couverture en jours au délai de réapprovisionnement fournisseur, base de la détection de rupture |
| Équivalence | Référence d'un fabricant compatible avec la pièce demandée (OEM ou équipementier), reliée par `id_equivalence` |
| Dormant | Référence sans sortie depuis 6, 12 ou 24 mois |
| Validation humaine | Acte explicite qui transforme une proposition en commande ou en transfert (F7) |

# Annexe B. Formules de référence (extrait normatif)

```
stockDisponible    = stockPhysique − stockReserve
stockSecurite      = consoMoyenneJour × delaiApproJours × 1,5
quantiteCessible   = max(0 ; stockDisponible − stockSecurite)
couvertureJours    = stockDisponible / max(0,01 ; consoMoyenneJour)
prixTotalHT        = prixUnitaireHT × max(quantiteDemandee ; quantiteMinCommande)
noteFournisseur    = 100 × (0,6 × normPrix + 0,3 × normDelai + 0,10 × normDispo)
```

Toute grandeur non calculable (division par zéro, donnée manquante) est signalée telle quelle : **le système préfère dire « non calculable » à donner un chiffre invérifiable.**

# Annexe C. Versionnement du document

| Version | Date | Auteur | Contenu |
| --- | --- | --- | --- |
| 1.0 | Décembre 2026 | Équipe 04 | Spécification initiale : fusion du cahier des charges officiel v2.0, des constats de la visite d'atelier et de la spécification technique d'équipe |
