/**
 * Types du domaine AMIA.
 *
 * Sources de vérité :
 *  - §4.4 de docs/specification.md (contrat de réponse de `POST /api/cascade`,
 *    typé EXACTEMENT comme l'exemple JSON normatif)
 *  - §9.5 (routes), §9.6 (modèle de données), §8.3 (règles non négociables)
 *  - les wireframes (affichages attendus, valeurs non calculables)
 *
 * AUCUN calcul métier ici : le front affiche ce que l'API renvoie.
 * Les champs complémentaires nécessaires à l'affichage des wireframes et absents
 * de l'exemple du §4.4 sont signalés dans le recap de l'étape 3.
 */

/* ===== Traçabilité (règle n°4) : présente sur chaque réponse de calcul ===== */

/** Une source de donnée citée : un fichier CSV et les lignes exploitées. */
export interface Source {
  fichier: string;
  lignes: number[];
}

/** Bloc de transparence commun aux réponses de calcul.
 *  Une valeur non calculable est un libellé (`« non calculable : … »`), jamais un
 *  `NaN`, un `0` ni un blanc silencieux (§5.2, cas limites). */
export interface Tracage {
  dateDonnees: string;
  sources: Source[];
  calculs: string[];
  /** Règles/paramètres de calcul appliqués, affichés à l'écran (§5.1 :
   *  « la valeur utilisée est affichée dans chaque calcul », ex. coefficient 1,5). */
  parametres?: string[];
}

/** Libellé explicite quand une valeur n'est pas calculable. */
export type NonCalculable = string;

/* ===== Statuts de validation humaine (F7) ===== */

export type StatutValidation = "proposee" | "validee" | "refusee";

/* ===== Référentiel (`GET /api/referentiel`) ===== */

export interface Magasin {
  idMagasin: string;
  zone: string;
  delaiTransfertInterneJours: number;
  coutExpeditionEstimeEuro: number;
}

export interface Fournisseur {
  idFournisseur: string;
  /** Libellé fourni par l'API réelle (référentiel). */
  libelle?: string | null;
  /** Champs de catalogue : fournis par les mocks, absents du référentiel réel. */
  idPiece?: string;
  reference?: string;
  prixUnitaireHT?: number;
  delaiLivraisonJours?: number;
  quantiteMinCommande?: number;
  disponibilite?: boolean;
}

export interface Referentiel extends Tracage {
  magasins: Magasin[];
  fournisseurs: Fournisseur[];
}

/* ===== Santé (`GET /api/health`) ===== */

export interface Health extends Tracage {
  statut: string;
  nbMagasins: number;
  nbReferences: number;
  nbFournisseurs: number;
}

/* ===== Cascade (`POST /api/cascade`) — contrat §4.4 ===== */

export interface Demande {
  magasin: string;
  /** Référence exacte demandée (« reference | vehicule » côté API). */
  reference?: string;
  /** Ou véhicule compatible saisi par l'utilisateur. */
  vehicule?: string;
  quantite: number;
}

export type SourceRecommandation = "STOCK_LOCAL" | "TRANSFERT" | "ACHAT_FOURNISSEUR";

export interface Recommandation {
  niveau: 1 | 2 | 3;
  source: SourceRecommandation;
  /** Présent pour un transfert (niveau 2). */
  magasinCedant?: string;
  /** Présent pour un achat fournisseur (niveau 3). */
  fournisseur?: string;
  reference?: string;
  quantite: number;
  coutTotalEuros: number | NonCalculable;
  delaiJours: number | NonCalculable;
  statut: StatutValidation;
  /** Magasin demandeur à l'origine de la recommandation (API réelle). */
  magasinDemandeur?: string;
  /** Justification rédigée par le moteur backend. */
  justification?: string;
}

export type ResultatNiveau =
  | "couvert"
  | "couvert_partiellement"
  | "non_couvert"
  | "non_evaluable"
  | "non_evaluable_donnee_absente";

export interface Niveau1 {
  niveau: 1;
  resultat: ResultatNiveau;
  quantiteDisponible?: number;
  couvertureRestanteJours?: number | NonCalculable;
  detail?: string;
}

export interface Niveau2 {
  niveau: 2;
  resultat: ResultatNiveau;
  /** Min d'offres au niveau 2 (suite à un bug de payload, la quantité cessible
   *  et le détail du cédant sont dans `niveaux[1].quantiteCessible`). */
  quantiteCessible?: number;
  couvertureApresCessionJours?: number | NonCalculable;
  /** Délai de réapprovisionnement du magasin cédant, tel que renvoyé par l'API
   *  (sert à comparer la couverture APRÈS cession, jamais un seuil en dur). */
  delaiReapproJours?: number | NonCalculable;
  economieEuros?: number | NonCalculable;
  /** Détails du cédant retenu, présents dans le wireframe. */
  magasinCedant?: string;
  quantiteTransferee?: number;
  delaiTransfertJours?: number;
  coutTransfertEuro?: number | NonCalculable;
  detail?: string;
}

export interface Niveau3 {
  niveau: 3;
  resultat: ResultatNiveau;
  detail?: string;
  /** Meilleure offre pour comparaison quand le besoin est couvert en interne. */
  meilleureOffreEuro?: number | NonCalculable;
}

export type Niveau = Niveau1 | Niveau2 | Niveau3;

/** Impact visible dans le wireframe : avertissements, alertes et valeurs non
 *  calculables (cas limites §5.2). Champ complémentaire ajouté au contrat §4.4. */
export interface Avertissement {
  niveauAvertissement: "avertissement" | "alarme" | "info";
  message: string;
}

export type TypeFabricant = "OEM" | "EQUIPEMENTIER";

/** Une ligne du bloc « Équivalences résolues » du wireframe.
 *  Champ complémentaire ajouté au contrat §4.4. */
export interface Equivalence {
  reference: string;
  typeFabricant: TypeFabricant;
  libelle: string;
  role: "demandee" | "equivalente";
  /** Nombre de véhicules communs, ou libellé « non calculable : … ». */
  vehiculesCommuns?: number | NonCalculable;
}

/** Une ligne de la table « Niveau 3 · Classement des offres fournisseurs ».
 *  Champs complémentaires ajoutés au contrat §4.4. */
export interface OffreFournisseur {
  rang: number;
  fournisseur: string;
  reference: string;
  prixUnitaireHT: number | NonCalculable;
  quantiteMin: number;
  quantiteMinAppliquee: boolean;
  prixTotalHT: number | NonCalculable;
  delaiJours: number | NonCalculable;
  disposeImmediatement: boolean;
  /** Detail de la note : composantes prix · délai · dispo (normalisation §5.2). */
  note: number | NonCalculable;
  noteDetail?: string;
  designation?: string;
  /** Quantité réellement commandée (minimum fournisseur appliqué). */
  quantiteCommandee?: number;
  /** Constructeur, ex. « FAB_STD (Équipementier) ». */
  fabricant?: string;
  refFabricant?: string;
}

/** Réponse de `POST /api/cascade` : contrat exact du §4.4, plus les blocs
 *  nécessaires aux wireframes (équivalences, classement, avertissements). */
export interface ReponseCascade extends Tracage {
  demande: Demande;
  /** `null` quand aucun niveau ne peut couvrir la demande (API réelle). */
  recommandation: Recommandation | null;
  niveaux: Niveau[];
  /** Blocs complémentaires (signalés dans le recap de l'étape 3). */
  equivalences: Equivalence[];
  classementFournisseurs: OffreFournisseur[];
  avertissements: Avertissement[];
  /** Sources explicites de l'affichage « référentiel_equivalences.csv » et
   *  « catalogue_fournisseurs.csv » (déjà dans `sources`, libellés dédiés). */
  libelleSources?: { equivalences: string; catalogueFournisseurs: string };
}

/* ===== Alertes (`GET /api/alertes`) ===== */

export type CriticiteAlerte = "critique" | "elevee" | "moderee";

export interface Alerte {
  id: string;
  reference: string;
  designation: string;
  magasin: string;
  /** Champ complémentaire au contrat §9.5 (colonne `categorie` de
   *  stocks_magasins.csv) : nécessaire au filtre AUTO/MOTO du wireframe Main. */
  categorie?: "AUTO" | "MOTO";
  criticite: CriticiteAlerte;
  couvertureRestanteJours: number | NonCalculable;
  delaiFournisseurJours: number | NonCalculable;
  actionSuggeree: string;
  /** Alternatives identifiées (F3) : équivalent en stock, magasin cédant… */
  alternatives?: string;
  /** Chaque alerte porte son calcul et ses sources (critère F3). */
  calculs: string[];
  sources: Source[];
}

export interface ReponseAlertes extends Tracage {
  alertes: Alerte[];
}

/* ===== Stocks dormants (`GET /api/dormants`) ===== */

export interface Redistribution {
  magasinCible: string;
  /** Quantité proposée au transfert. */
  quantite?: number;
  coutTransfertEuro: number | NonCalculable;
  delaiJours: number | NonCalculable;
  /** Économie évitée face à un achat neuf (F4.2). */
  economieEviteeEuro: number | NonCalculable;
}

export interface Dormant {
  reference: string;
  designation: string;
  magasin: string;
  quantite: number;
  /** Champs du stock dormant réel (API backend-poc). */
  categorie?: string;
  pmpEuro?: number;
  derniereSortie?: string | null;
  /** Valeur immobilisée
   *  = prix moyen pondéré (pmp_euro) × quantité, fournie par l'API. */
  valeurEuro: number | NonCalculable;
  moisSansSortie: number | NonCalculable;
  /** Surstock uniquement : couverture en mois de consommation (> 18, F4.2). */
  couvertureMois?: number | NonCalculable;
  /** Proposition de redistribution, ou absence explicite (« Aucun magasin
   *  demandeur » sur le wireframe). */
  redistribution: Redistribution | null;
  detailRedistribution?: string;
}

export interface ReponseDormants extends Tracage {
  /** Valeur immobilisée totale (PMP × quantité). */
  valeurTotaleEuro: number | NonCalculable;
  seuilMois: number;
  magasin?: string;
  dormants: Dormant[];
}

/* ===== Prévisions (`GET /api/previsions`) ===== */

export type Fiabilite = "elevee" | "moyenne" | "faible";

export interface PointSerie {
  label: string;
  /** Conommation observée (historique) ou prévue. */
  valeur: number;
  /** Intervalle de confiance (prévisions uniquement). */
  min?: number;
  max?: number;
}

export interface Prevision {
  reference: string;
  designation: string;
  magasin: string;
  horizon: "1 mois" | "3 mois" | "6 mois";
  consoMoyenneJour: number | NonCalculable;
  besoin30j: number | NonCalculable;
  besoin90j: number | NonCalculable;
  besoin180j: number | NonCalculable;
  fiabilite: Fiabilite;
  /** Règle exacte affichée à côté de la prévision (F4.1 obligatoire). */
  regle: string;
  commentaireFiabilite: string;
  serie: {
    historque: PointSerie[];
    /** 6 mois de prévision, un point par mois : le front en affiche 1, 3 ou 6. */
    preveu: PointSerie[];
    labelDebut?: string;
    labelAujourdhui?: string;
  };
  calculs: string[];
  sources: Source[];
}

export interface ReponsePrevisions extends Tracage {
  previsions: Prevision[];
}

/* ===== Validations (`GET / POST /api/validations`) ===== */

export type TypeValidation = "transfert" | "achat";

export interface Validation {
  id: string;
  type: TypeValidation;
  reference: string;
  quantite: number;
  /** Ex. « MAG_03 → MAG_01 » ou « FOUR_01 → MAG_01 ». */
  source: string;
  coutEuro: number | NonCalculable;
  /** Origine de la proposition (« Cascade N2 », « Alerte critique », « Dormant »). */
  origine: string;
  statut: StatutValidation;
  /** Utilisateur et date de décision (journal F7), présents statuts validée/refusée. */
  utilisateur?: string;
  date?: string;
  /** Référence de la recommandation d'origine (F7). */
  recommandationRef?: string;
  /** Présent dans la réponse du POST quand une recommandation de niveau 3 est validée. */
  bonDeCommande?: BonDeCommande;
}

/** Bon de commande structuré renvoyé par `POST /api/validations` à la validation
 *  d'un achat fournisseur (scénario 2). Le front l'affiche tel quel. */
export interface BonDeCommande {
  reference: string;
  designationNormalisee: string;
  /** Quantité commandée, minimum fournisseur déjà appliqué. */
  quantite: number;
  quantiteMinAppliquee: boolean;
  fournisseur: string;
  magasin: string;
  prixUnitaireHT: number | NonCalculable;
  prixTotalHT: number | NonCalculable;
  delaiJours: number | NonCalculable;
  note: number | NonCalculable;
  /** Composantes de la note, ex. « prix 60 · délai 20 · dispo 10 ». */
  noteDetail: string;
  dateDonnees: string;
  statut: StatutValidation;
}

export interface ReponseValidations extends Tracage {
  validations: Validation[];
}

/** Corps de `POST /api/validations` : la seule action d'écriture du front
 *  (F7 : Valider · Refuser · Modifier puis valider). */
export interface RequeteValidation {
  id: string;
  action: "valider" | "refuser" | "modifier";
  /** Champs modifiables pour « Modifier puis valider ». */
  quantite?: number;
  source?: string;
  utilisateur: string;
  commentaire?: string;
}

/** Corps de `POST /api/receptions` : double réception (F7, point 5).
 *  Extension au contrat §9.5, qui ne prévoit pas encore de route. */
export interface RequeteReception {
  commande: string;
  controlePhysique: boolean;
  ligneRapprochee: boolean;
  utilisateur: string;
}

export interface Reception {
  commande: string;
  statut: "confirmee";
  utilisateur: string;
  date: string;
}

/* ===== Qualité (`GET /api/qualite`) ===== */

export interface Anomalie {
  famille: string;
  fichier: string;
  ligne: number | string;
  traitement: string;
  impact: string;
  /** « Exclue des calculs de couverture » : traitement détaillé si présent. */
  traitementDetaille?: string;
}

export interface ReponseQualite extends Tracage {
  /** Chip « XX anomalies · XX lignes ». */
  nbAnomalies: number;
  nbLignesImpactees: number;
  anomalies: Anomalie[];
}

/* ===== Assistant (`POST /api/assistant`) =====
 *  Routeur et rédacteur : la réponse est structurée, sourcée, datée (§7).
 *  Aucune écriture : l'assistant lit et explique, il ne valide rien. */

export interface AssistantRequete {
  question: string;
  /** Contexte affiché dans la pastille « @ … » du panneau (page courante). */
  contexte?: string;
  /** Magasin du périmètre courant, passé à l'API pour cadrer la réponse. */
  magasin?: string;
}

export interface AssistantReponse extends Tracage {
  reponse: string;
  /** Objet du bloc calculé (« Alertes de rupture classées par criticité »…). */
  titre?: string;
  chiffres: string[];
  /** Refus explicite si hors périmètre ou donnée absente (§7.2). */
  horsPerimetre?: boolean;
  /** Vrai si le texte a été rédigé par le LLM Oreus (false : repli local). */
  iaUtilisee?: boolean;
  /** Cible d'écriture réellement utilisée, pour la transparence (règle 4). */
  iaCible?: string;
  /** Motif du repli quand le LLM n'a pas rédigé (budget, clé, sortie non conforme…). */
  iaRaisonRepli?: string | null;
}

/* ===== Synthèse du tableau de bord (`GET /api/synthese`) =====
 *  EXTENSION AU CONTRAT §9.5, signalée au recap : les indicateurs affichés par
 *  le wireframe Main (références suivies et répartition AUTO/MOTO, valeur
 *  dormante totale, économies estimées, synthèse par magasin) ne sont couverts
 *  par aucune route existante. Le front ne les calcule pas : ils arrivent
 *  d'ici, typés pour que mocks et API réelle restent interchangeables. */

export interface LigneMagasinSynthese {
  idMagasin: string;
  valeurStockEuro: number | NonCalculable;
  nbAlertes: number;
  valeurDormanteEuro: number | NonCalculable;
}

export interface SyntheseDashboard extends Tracage {
  nbReferencesSuivies: number;
  nbReferencesAuto: number;
  nbReferencesMoto: number;
  valeurDormanteEuro: number | NonCalculable;
  nbReferencesDormantes: number;
  economiesEstimeesEuro: number | NonCalculable;
  parMagasin: LigneMagasinSynthese[];
}
