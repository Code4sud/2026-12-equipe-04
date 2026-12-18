/**
 * Client HTTP de l'API STOCK-IA.
 * Le front ne calcule rien : il affiche ce que l'API renvoie (date, sources,
 * calculs). Toutes les réponses sont typées d'après les contrats du backend.
 */

const BASE = '/api'

async function http<T>(chemin: string, init?: RequestInit): Promise<T> {
  const reponse = await fetch(BASE + chemin, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!reponse.ok) {
    let message = `HTTP ${reponse.status}`
    try {
      const corps = (await reponse.json()) as { erreur?: string }
      if (corps.erreur) message = corps.erreur
    } catch {
      /* corps non JSON */
    }
    throw new Error(message)
  }
  return (await reponse.json()) as T
}

// ── Types ────────────────────────────────────────────────────

export type Grandeur =
  | { calculable: true; valeur: number }
  | { calculable: false; motif: string }

export interface Source {
  fichier: string
  lignes: number[]
}

export interface Health {
  statut: string
  source: 'csv' | 'postgres' | 'vide'
  dateDonnees: string
  derniereDateMouvement: string | null
  magasins: number
  pieces: number
  fournisseurs: number
  stocks: number
  mouvements: number
  ia: { cible: string; llmConfigure: boolean }
}

export interface Magasin {
  idMagasin: string
  zoneAnon: string | null
  delaiTransfertJours: number
  coutExpedition: number
}

export interface Referentiel {
  dateDonnees: string
  magasins: Magasin[]
  fournisseurs: Array<{ idFournisseur: string; libelle: string | null }>
  pieces: Array<{
    idPiece: string
    designation: string
    designationNormalisee: string
    categorie: 'AUTO' | 'MOTO'
    famille: string | null
  }>
}

export interface Alerte {
  idMagasin: string
  idPiece: string
  designation: string
  categorie: string
  criticite: 'critique' | 'eleve' | 'modere'
  couvertureJours: Grandeur
  delaiReapproJours: Grandeur
  ecartAuSeuil: number | null
  alternatives: string[]
  actionSuggeree: string
  detail: string
  sources: Source[]
  dateDonnees: string
}

export interface AlerteReponse {
  dateDonnees: string
  alertes: Alerte[]
}

export interface Dormant {
  idMagasin: string
  idPiece: string
  designation: string
  categorie: string
  quantite: number
  pmpEuro: number
  valeurImmobilisee: number
  derniereSortie: string | null
  dormanceMois: number | null
  seuilMois: number
  redistributions: unknown[]
  sources: Source[]
}

export interface DormantsReponse {
  dateDonnees: string
  seuilMois: number
  valeurTotaleImmobilisee: number
  dormants: Dormant[]
}

export interface Prevision {
  idMagasin: string
  idPiece: string
  designation: string
  categorie: string
  consoMoyenneJour: number
  regime: 'nul' | 'irregulier' | 'regulier'
  historiqueMois: number
  indiceFiabilite: 'eleve' | 'moyen' | 'faible'
  regleIndice: string
  valeurs: Array<{
    horizonJours: number
    quantitePrevue: number
    intervalle: { bas: number; haut: number }
  }>
}

export interface PrevisionsReponse {
  dateDonnees: string
  previsions: Prevision[]
}

export interface NiveauCascade {
  niveau: 1 | 2 | 3
  resultat: 'couvert' | 'couvert_partiellement' | 'non_couvert' | 'non_evaluable'
  detail: string
  // niveau 1
  referenceRetenue?: string | null
  designationRetenue?: string | null
  quantiteDisponible?: number
  couvertureRestanteJours?: Grandeur
  // niveau 2
  candidats?: Array<{
    idMagasin: string
    idPiece: string
    quantiteCessible: number
    stockDisponible: number
    coutTransfert: number
    delaiTransfertJours: number
  }>
  quantiteCouverte?: number
  coutTotalEuros?: number
  delaiJours?: number
  economieEuros?: number | null
  // niveau 3
  offres?: Array<{
    idFournisseur: string
    idPiece: string
    prixUnitaireHt: number
    quantiteCommandee: number
    quantiteMin: number
    avertissementQuantiteMin: boolean
    prixTotalHt: number
    delaiLivraisonJours: number
    disponibilite: string
    note: number
  }>
  offreRetenue?: { idFournisseur: string; prixTotalHt: number; note: number } | null
}

export interface Cascade {
  demande: { idMagasin: string; reference: string; quantite: number }
  niveaux: NiveauCascade[]
  recommandation: {
    nature: 'LOCAL' | 'TRANSFERT' | 'ACHAT'
    idMagasinDemandeur: string
    idPiece: string
    magasinCedant: string | null
    fournisseur: string | null
    quantite: number
    coutTotalEuros: number
    delaiJours: number
    statut: string
    justification: string
  } | null
  equivalentes: Array<{ idPiece: string; justification: string }>
  dateDonnees: string
  sources: Source[]
  calculs: string[]
}

export interface RechercheReponse {
  dateDonnees: string
  resultats: Array<{
    idPiece: string
    designation: string
    categorie: string
    score: number
    equivalentes: Array<{ idPiece: string; justification: string }>
  }>
}

export interface ValidationRapport {
  date: string
  fichiers: Array<{
    fichier: string
    present: boolean
    octets: number
    lignesDonnees: number
    colonnesManquantes: string[]
    colonnesInconnues: string[]
  }>
  constats: Array<{
    fichier: string
    ligne: number | null
    regle: string
    gravite: 'BLOQUANT' | 'REJET' | 'AVERTISSEMENT'
    champ: string | null
    valeur: string | null
    message: string
  }>
  bloquant: boolean
  resume: { bloquants: number; rejets: number; avertissements: number }
}

export interface EtatValidation {
  dossierSource: string
  dossierLot: string
  rapport: ValidationRapport
  lignesInvalides: Array<{
    fichier: string
    ligne: number
    colonnes: string[]
    valeurs: Record<string, string>
    problemes: Array<{
      regle: string
      champ: string | null
      valeur: string | null
      message: string
    }>
  }>
  corrections: Array<{
    id: string
    fichier: string
    ligne: number
    champ: string
    ancienneValeur: string | null
    nouvelleValeur: string | null
    action: string
    regle: string
    motif: string
    auteur: string
    date: string
  }>
  lotPret: boolean
  lotApplique: boolean
  bloquants: ValidationRapport['constats']
}

export interface QualiteReponse {
  dateDonnees: string
  resume: Array<{ famille: string; traitement: string; nombreLignes: number; impact: string }>
  anomalies: Array<{
    fichier: string
    ligne: number | null
    famille: string
    champ: string | null
    valeur: string | null
    traitement: string
    impact: string
  }>
  rapprochementsLibelles: Array<{ libelleNormalise: string; variantes: string[]; justification: string }>
  fichiersTraites: Array<{ fichier: string; lignesLues: number; lignesQuarantaine: number }>
}

// ── Endpoints ────────────────────────────────────────────────

export const api = {
  health: () => http<Health>('/health'),
  referentiel: () => http<Referentiel>('/referentiel'),
  alertes: (magasin?: string) =>
    http<AlerteReponse>('/alertes' + (magasin ? `?magasin=${encodeURIComponent(magasin)}` : '')),
  dormants: (seuilMois = 12, magasin?: string) =>
    http<DormantsReponse>(
      `/dormants?seuilMois=${seuilMois}` + (magasin ? `&magasin=${encodeURIComponent(magasin)}` : '')
    ),
  previsions: (magasin?: string) =>
    http<PrevisionsReponse>('/previsions' + (magasin ? `?magasin=${encodeURIComponent(magasin)}` : '')),
  qualite: () => http<QualiteReponse>('/qualite'),
  recherche: (q: string) => http<RechercheReponse>(`/recherche?q=${encodeURIComponent(q)}`),
  cascade: (corps: { magasin: string; reference?: string; recherche?: string; quantite: number }) =>
    http<Cascade>('/cascade', { method: 'POST', body: JSON.stringify(corps) }),
  validation: () => http<EtatValidation>('/donnees/validation'),
  corriger: (corps: {
    fichier: string
    ligne: number
    champ: string
    nouvelleValeur: string
    motif: string
    auteur: string
  }) => http<{ correction: EtatValidation['corrections'][number]; etat: EtatValidation }>('/donnees/corrections', {
    method: 'POST',
    body: JSON.stringify(corps),
  }),
  retirerCorrection: (id: string) =>
    http<{ retiree: boolean; etat: EtatValidation }>(`/donnees/corrections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  reinjecter: () =>
    http<{ corrige: boolean; resume: Record<string, unknown>; etat: EtatValidation }>('/donnees/reinjecter', {
      method: 'POST',
    }),
}
