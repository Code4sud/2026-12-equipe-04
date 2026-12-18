/**
 * AMIA — types du domaine (§9.6 / §4 de la spécification)
 * Aucune logique de calcul ici : les formules vivent dans rules.ts.
 */

export type Categorie = 'AUTO' | 'MOTO';
export type TypeFabricant = 'OEM' | 'EQUIPEMENTIER';
export type TypeMvt = 'ENTREE' | 'SORTIE' | 'TRANSFERT';
export type StatutValidation = 'proposee' | 'validee' | 'refusee';
export type TypeValidation = 'transfert' | 'achat' | 'redistribution' | 'autre';

/** Grandeur qui peut être non calculable (§5.2) : jamais de zéro silencieux ni de NaN. */
export type Grandeur =
  | { calculable: true; valeur: number }
  | { calculable: false; motif: string };

export const grandeur = (valeur: number): Grandeur => ({ calculable: true, valeur });
export const nonCalculable = (motif: string): Grandeur => ({ calculable: false, motif });

export interface Magasin {
  idMagasin: string;
  zoneAnon: string | null;
  delaiTransfertJours: number;
  coutExpedition: number;
}

export interface Fournisseur {
  idFournisseur: string;
  libelle: string | null;
}

export interface Piece {
  idPiece: string;
  designation: string;
  designationNormalisee: string;
  categorie: Categorie;
  famille: string | null;
}

export interface Equivalence {
  idPiece: string;
  idEquivalence: string;
  fabricantAnon: string | null;
  typeFabricant: TypeFabricant | null;
  refFabricant: string | null;
}

export interface Compatibilite {
  idPiece: string;
  idVehicule: string;
}

export interface Stock {
  idMagasin: string;
  idPiece: string;
  stockPhysique: number;
  stockReserve: number;
  seuilMin: number;
  pmpEuro: number;
  dateExtraction: string; // ISO date
}

export interface Mouvement {
  idMouvement: string;
  idMagasin: string;
  idPiece: string;
  typeMvt: TypeMvt;
  quantite: number;
  dateMvt: string; // ISO date
}

export interface OffreFour {
  idFournisseur: string;
  idPiece: string;
  prixUnitaireHt: number;
  delaiLivraisonJours: number;
  quantiteMin: number;
  disponibilite: string;
}

/** Le jeu de données complet, quelle que soit la source (CSV ou PostgreSQL). */
export interface JeuDonnees {
  magasins: Magasin[];
  fournisseurs: Fournisseur[];
  pieces: Piece[];
  equivalences: Equivalence[];
  compatibilites: Compatibilite[];
  stocks: Stock[];
  mouvements: Mouvement[];
  catalogue: OffreFour[];
  /** Date d'extraction des stocks (§5.2) et dernière date de mouvement exploitée. */
  dateDonnees: string;
  derniereDateMouvement: string | null;
}

/** Traçabilité (règle 4) : chaque réponse porte ses sources et son calcul. */
export interface Source {
  fichier: string;
  lignes: number[];
}

export interface TraceResultat {
  dateDonnees: string;
  sources: Source[];
  calculs: string[];
}

// ───────────────────────────────────────────────────────────────
// Cascade (§4)
// ───────────────────────────────────────────────────────────────

export interface Demande {
  idMagasin: string;
  /** Référence directe (id_piece) … */
  reference?: string | undefined;
  /** … ou un véhicule compatible / un libellé libre. */
  vehicule?: string | undefined;
  recherche?: string | undefined;
  quantite: number;
}

export type NiveauResultat =
  | 'couvert'
  | 'couvert_partiellement'
  | 'non_couvert'
  | 'non_evaluable';

export interface LigneNiveau1 {
  niveau: 1;
  resultat: NiveauResultat;
  referenceRetenue: string | null;
  designationRetenue: string | null;
  quantiteDisponible: number;
  couvertureRestanteJours: Grandeur;
  detail: string;
}

export interface CandidatCession {
  idMagasin: string;
  idPiece: string;
  quantiteCessible: number;
  stockDisponible: number;
  stockSecurite: number;
  couvertureApresCessionJours: Grandeur;
  delaiReapproJours: Grandeur;
  coutTransfert: number;
  delaiTransfertJours: number;
}

export interface LigneNiveau2 {
  niveau: 2;
  resultat: NiveauResultat;
  candidats: CandidatCession[];
  quantiteCouverte: number;
  coutTotalEuros: number;
  delaiJours: number;
  economieEuros: number | null;
  controleCession: string[];
  detail: string;
}

export interface OffreEvaluee {
  idFournisseur: string;
  idPiece: string;
  /** Désignation et constructeur de l'article (référentiels pièces et équivalences), pour le bon de commande. */
  designation: string;
  fabricant: string | null;
  typeFabricant: TypeFabricant | null;
  refFabricant: string | null;
  prixUnitaireHt: number;
  quantiteCommandee: number;
  quantiteMin: number;
  avertissementQuantiteMin: boolean;
  prixTotalHt: number;
  delaiLivraisonJours: number;
  disponibilite: string;
  note: number;
  composantes: { normPrix: number; normDelai: number; normDispo: number };
  detailCalcul: string;
}

export interface LigneNiveau3 {
  niveau: 3;
  resultat: NiveauResultat;
  offres: OffreEvaluee[];
  offreRetenue: OffreEvaluee | null;
  detail: string;
}

export type SourceRecommandation = 'LOCAL' | 'TRANSFERT' | 'ACHAT';

export interface Recommandation {
  nature: SourceRecommandation;
  idMagasinDemandeur: string;
  idPiece: string;
  magasinCedant: string | null;
  fournisseur: string | null;
  quantite: number;
  coutTotalEuros: number;
  delaiJours: number;
  statut: StatutValidation; // toujours 'proposee' à la création (F7)
  justification: string;
}

export interface ResultatCascade extends TraceResultat {
  demande: Demande;
  niveaux: Array<LigneNiveau1 | LigneNiveau2 | LigneNiveau3>;
  recommandation: Recommandation | null;
  equivalentes: Array<{ idPiece: string; justification: string }>;
}

// ───────────────────────────────────────────────────────────────
// Alertes (F3), dormants (F4.2), prévisions (F4.1)
// ───────────────────────────────────────────────────────────────

export type Criticite = 'critique' | 'eleve' | 'modere';

export interface Alerte {
  idMagasin: string;
  idPiece: string;
  designation: string;
  categorie: Categorie;
  criticite: Criticite;
  couvertureJours: Grandeur;
  delaiReapproJours: Grandeur;
  ecartAuSeuil: number | null;
  alternatives: string[];
  actionSuggeree: string;
  detail: string;
  sources: Source[];
  dateDonnees: string;
}

export interface PropositionRedistribution {
  idMagasinSource: string;
  idMagasinCible: string;
  idPiece: string;
  quantiteProposee: number;
  coutTransfert: number;
  delaiTransfertJours: number;
  economieVitaeEuros: number;
  justification: string;
}

export interface StockDormant {
  idMagasin: string;
  idPiece: string;
  designation: string;
  categorie: Categorie;
  quantite: number;
  pmpEuro: number;
  valeurImmobilisee: number;
  derniereSortie: string | null;
  /** Mois depuis la dernière sortie ; null = aucune sortie enregistrée (dormance maximale). */
  dormanceMois: number | null;
  seuilMois: number;
  redistributions: PropositionRedistribution[];
  sources: Source[];
  dateDonnees: string;
}

export type IndiceFiabilite = 'eleve' | 'moyen' | 'faible';

export interface PrevisionValeur {
  horizonJours: 30 | 90 | 180;
  quantitePrevue: number;
  intervalle: { bas: number; haut: number };
}

export interface Prevision {
  idMagasin: string;
  idPiece: string;
  designation: string;
  categorie: Categorie;
  consoMoyenneJour: number;
  regime: 'nul' | 'irregulier' | 'regulier';
  historiqueMois: number;
  /** Sorties des 6 derniers mois complets avant la date des données (mois « AAAA-MM »). */
  historiqueMensuel: Array<{ mois: string; quantite: number }>;
  dispersionMensuelle: number | null;
  indiceFiabilite: IndiceFiabilite;
  regleIndice: string;
  periodeReference: { du: string; au: string };
  valeurs: PrevisionValeur[];
  sources: Source[];
  dateDonnees: string;
}

// ───────────────────────────────────────────────────────────────
// Qualité des données (F1 / §6.3)
// ───────────────────────────────────────────────────────────────

export type FamilleAnomalie =
  | 'FORMAT'
  | 'VALEUR_MANQUANTE'
  | 'STOCK_NEGATIF'
  | 'INCOHERENCE'
  | 'DOUBLON'
  | 'LIBELLE_HETEROGENE'
  | 'REF_ORPHELINE';

export type TraitementAnomalie =
  | 'REJET_QUARANTAINE'
  | 'SIGNALEMENT'
  | 'REGROUPEMENT'
  | 'NORMALISATION'
  | 'EXCLUSION';

export interface Anomalie {
  fichier: string;
  ligne: number | null;
  famille: FamilleAnomalie;
  champ: string | null;
  valeur: string | null;
  traitement: TraitementAnomalie;
  impact: string;
}

export interface RapportQualite {
  dateDonnees: string;
  resume: Array<{
    famille: FamilleAnomalie;
    traitement: TraitementAnomalie;
    nombreLignes: number;
    impact: string;
  }>;
  anomalies: Anomalie[];
  rapprochementsLibelles: Array<{
    libelleNormalise: string;
    variantes: string[];
    justification: string;
  }>;
  fichiersTraites: Array<{ fichier: string; lignesLues: number; lignesQuarantaine: number }>;
}

// ───────────────────────────────────────────────────────────────
// Validation humaine (F7)
// ───────────────────────────────────────────────────────────────

export interface Proposition {
  id: number;
  type: TypeValidation;
  cible: string;
  idPiece: string | null;
  quantite: number;
  statut: StatutValidation;
  utilisateur: string;
  dateCreation: string;
  dateDecision: string | null;
  commentaire: string | null;
  coutEstime: number | null;
  delaiJours: number | null;
  recommandation: unknown;
}

/** Entrée de création d'une proposition (F7), avant décision humaine. */
export interface NouvelleProposition {
  type: TypeValidation;
  cible: string;
  idPiece?: string | null | undefined;
  quantite: number;
  utilisateur: string;
  commentaire?: string | null | undefined;
  coutEstime?: number | null | undefined;
  delaiJours?: number | null | undefined;
  recommandation?: unknown;
}

export interface EntreeJournal extends TraceResultat {
  id: number;
  type: TypeValidation;
  cible: string;
  idPiece: string | null;
  quantite: number;
  statut: StatutValidation;
  utilisateur: string;
  dateCreation: string;
  dateDecision: string | null;
}
