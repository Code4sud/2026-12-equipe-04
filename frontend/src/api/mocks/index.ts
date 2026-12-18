/**
 * Données fictives du mode maquette (`VITE_USE_MOCKS=true`) — §6.2 de la spec.
 * Typées exactement comme l'API : aucune structure inventée côté front.
 * Seuls les chiffres du scénario 1 (MAG_01 / MAG_03, PLAQ-AV-207, 8,20 €,
 * 47 j) sont issus des exemples réels de la spécification ; le reste est fictif
 * et identifié comme tel.
 */
import type {
  AssistantReponse,
  BonDeCommande,
  Demande,
  Equivalence,
  Health,
  OffreFournisseur,
  Prevision,
  ReponseAlertes,
  ReponseCascade,
  ReponseDormants,
  ReponsePrevisions,
  ReponseQualite,
  ReponseValidations,
  Referentiel,
  Reception,
  RequeteReception,
  SyntheseDashboard,
  Validation,
} from "../../domain/types";

export const DATE_DONNEES = "2026-12-15";

export const health: Health = {
  statut: "ok",
  nbMagasins: 3,
  nbReferences: 284,
  nbFournisseurs: 6,
  dateDonnees: DATE_DONNEES,
  sources: [{ fichier: "stocks_magasins.csv", lignes: [1, 284] }],
  calculs: [],
};

/** `GET /api/synthese` — indicateurs du tableau de bord (extension au contrat
 *  §9.5, signalée au recap). Données fictives typées comme l'API. */
export const synthese: SyntheseDashboard = {
  nbReferencesSuivies: 284,
  nbReferencesAuto: 61,
  nbReferencesMoto: 23,
  valeurDormanteEuro: 32150,
  nbReferencesDormantes: 7,
  economiesEstimeesEuro: 2480,
  parMagasin: [
    {
      idMagasin: "MAG_01",
      valeurStockEuro: 48200,
      nbAlertes: 2,
      valeurDormanteEuro: 18420,
    },
    {
      idMagasin: "MAG_02",
      valeurStockEuro: 36700,
      nbAlertes: 2,
      valeurDormanteEuro: 9150,
    },
    {
      idMagasin: "MAG_03",
      valeurStockEuro: 41900,
      nbAlertes: 1,
      valeurDormanteEuro: 4380,
    },
  ],
  dateDonnees: DATE_DONNEES,
  sources: [
    { fichier: "stocks_magasins.csv", lignes: [1, 284] },
    { fichier: "mouvements_stocks.csv", lignes: [1, 1840] },
  ],
  calculs: [],
};

export const referentiel: Referentiel = {
  magasins: [
    {
      idMagasin: "MAG_01",
      zone: "Zone A",
      delaiTransfertInterneJours: 1,
      coutExpeditionEstimeEuro: 8.2,
    },
    {
      idMagasin: "MAG_02",
      zone: "Zone A",
      delaiTransfertInterneJours: 2,
      coutExpeditionEstimeEuro: 11.4,
    },
    {
      idMagasin: "MAG_03",
      zone: "Zone B",
      delaiTransfertInterneJours: 1,
      coutExpeditionEstimeEuro: 9.1,
    },
  ],
  fournisseurs: [
    {
      idFournisseur: "FOUR_01",
      idPiece: "PLQ-207-EQ",
      reference: "PLQ-207-EQ",
      prixUnitaireHT: 5.65,
      delaiLivraisonJours: 3,
      quantiteMinCommande: 4,
      disponibilite: true,
    },
    {
      idFournisseur: "FOUR_02",
      idPiece: "PLAQ-AV-207",
      reference: "PLAQ-AV-207",
      prixUnitaireHT: 7.4,
      delaiLivraisonJours: 2,
      quantiteMinCommande: 2,
      disponibilite: false,
    },
    {
      idFournisseur: "FOUR_03",
      idPiece: "PLAQ-AV-207",
      reference: "PLAQ-AV-207",
      prixUnitaireHT: 6.1,
      delaiLivraisonJours: 6,
      quantiteMinCommande: 6,
      disponibilite: true,
    },
  ],
  dateDonnees: DATE_DONNEES,
  sources: [{ fichier: "referentiel_magasins.csv", lignes: [2, 3, 4] }],
  calculs: [],
};

/** Équivalences résolues — bloc du wireframe (champ complémentaire au §4.4). */
const EQUIVALENCES_SC1: Equivalence[] = [
  {
    reference: "PLAQ-AV-207",
    typeFabricant: "OEM",
    libelle: "Référence demandée",
    role: "demandee",
  },
  {
    reference: "PLQ-207-EQ",
    typeFabricant: "EQUIPEMENTIER",
    libelle: "Même id_equivalence",
    role: "equivalente",
    vehiculesCommuns: 3,
  },
];

/** Classement des offres fournisseurs — bloc du wireframe (§4.3). */
const CLASSEMENT_S_SC1: OffreFournisseur[] = [
  {
    rang: 1,
    fournisseur: "FOUR_01",
    reference: "PLQ-207-EQ",
    prixUnitaireHT: 5.65,
    quantiteMin: 4,
    quantiteMinAppliquee: false,
    prixTotalHT: 22.6,
    delaiJours: 3,
    disposeImmediatement: true,
    note: 92,
    noteDetail: "prix 60 · délai 22 · dispo 10",
  },
  {
    rang: 2,
    fournisseur: "FOUR_02",
    reference: "PLAQ-AV-207",
    prixUnitaireHT: 7.4,
    quantiteMin: 2,
    quantiteMinAppliquee: false,
    prixTotalHT: 29.6,
    delaiJours: 2,
    disposeImmediatement: false,
    note: 63,
    noteDetail: "prix 33 · délai 30 · dispo 0",
  },
  {
    rang: 3,
    fournisseur: "FOUR_03",
    reference: "PLAQ-AV-207",
    prixUnitaireHT: 6.1,
    quantiteMin: 6,
    quantiteMinAppliquee: true,
    prixTotalHT: 36.6,
    delaiJours: 6,
    disposeImmediatement: true,
    note: 41,
    noteDetail: "prix 9 · délai 22 · dispo 10",
  },
];

/** Cascade — scénario 1 (mutualisation moto) : contrat exact §4.4 + blocs wireframe. */
export const cascade_sc1: ReponseCascade = {
  demande: { magasin: "MAG_01", reference: "PLAQ-AV-207", quantite: 4 },
  recommandation: {
    niveau: 2,
    source: "TRANSFERT",
    magasinCedant: "MAG_03",
    reference: "PLQ-207-EQ",
    quantite: 4,
    coutTotalEuros: 8.2,
    delaiJours: 1,
    statut: "proposee",
  },
  niveaux: [
    {
      niveau: 1,
      resultat: "couvert_partiellement",
      quantiteDisponible: 0,
      detail: "aucune référence équivalente en stock local",
    },
    {
      niveau: 2,
      resultat: "couvert",
      quantiteCessible: 4,
      couvertureApresCessionJours: 47,
      economieEuros: 14.4,
      magasinCedant: "MAG_03",
      quantiteTransferee: 4,
      delaiTransfertJours: 1,
      coutTransfertEuro: 8.2,
      detail:
        "Quantité cessible 5,92 → 4 unités transférées. Transfert plus rapide et moins cher que l'achat neuf.",
    },
    {
      niveau: 3,
      resultat: "non_evaluable",
      detail: "besoin couvert en interne",
      meilleureOffreEuro: 22.6,
    },
  ],
  equivalences: EQUIVALENCES_SC1,
  classementFournisseurs: CLASSEMENT_S_SC1,
  avertissements: [],
  libelleSources: {
    equivalences: "referentiel_equivalences.csv · lignes 77, 78",
    catalogueFournisseurs:
      "catalogue_fournisseurs.csv · normalisation : moins cher = 100, plus cher = 0",
  },
  dateDonnees: DATE_DONNEES,
  sources: [
    { fichier: "stocks_magasins.csv", lignes: [102, 214] },
    { fichier: "referentiel_magasins.csv", lignes: [3] },
    { fichier: "referentiel_equivalences.csv", lignes: [77, 78] },
  ],
  calculs: [
    "stockDisponible(MAG_03, PLQ-207-EQ) = 20 − 4 = 16",
    "stockSecurite = 0,32 j⁻¹ × 21 j × 1,5 = 10,08",
    "quantiteCessible = 16 − 10,08 = 5,92 → 4 unités",
    "economie = achatNeuf(22,60) − transfert(8,20) = 14,40",
  ],
  parametres: [
    "Coefficient de sécurité : 1,5",
    "Note /100 = 60 % prix total + 30 % délai + 10 % dispo immédiate",
  ],
};

/** Cascade — scénario 2A (fournisseurs, auto) : aucun magasin n'a la pièce ;
 *  FOUR_03 a le meilleur prix unitaire mais un minimum de 5 unités. */
const CLASSEMENT_SC2: OffreFournisseur[] = [
  {
    rang: 1,
    fournisseur: "FOUR_01",
    reference: "FLT-HAB-310",
    prixUnitaireHT: 8.9,
    quantiteMin: 1,
    quantiteMinAppliquee: false,
    prixTotalHT: 26.7,
    delaiJours: 5,
    disposeImmediatement: true,
    note: 90,
    noteDetail: "prix 60 · délai 20 · dispo 10",
  },
  {
    rang: 2,
    fournisseur: "FOUR_03",
    reference: "FLT-HAB-310",
    prixUnitaireHT: 6.2,
    quantiteMin: 5,
    quantiteMinAppliquee: true,
    prixTotalHT: 31,
    delaiJours: 4,
    disposeImmediatement: true,
    note: 40,
    noteDetail: "prix 0 · délai 30 · dispo 10",
  },
  {
    rang: 3,
    fournisseur: "FOUR_02",
    reference: "FLT-HAB-310",
    prixUnitaireHT: 9.8,
    quantiteMin: 2,
    quantiteMinAppliquee: false,
    prixTotalHT: 29.4,
    delaiJours: 7,
    disposeImmediatement: false,
    note: 22,
    noteDetail: "prix 22 · délai 0 · dispo 0",
  },
];

export const cascade_sc2: ReponseCascade = {
  demande: { magasin: "MAG_01", reference: "FLT-HAB-310", quantite: 3 },
  recommandation: {
    niveau: 3,
    source: "ACHAT_FOURNISSEUR",
    fournisseur: "FOUR_01",
    reference: "FLT-HAB-310",
    quantite: 3,
    coutTotalEuros: 26.7,
    delaiJours: 5,
    statut: "proposee",
  },
  niveaux: [
    {
      niveau: 1,
      resultat: "non_couvert",
      quantiteDisponible: 0,
      detail: "aucune référence équivalente en stock local",
    },
    {
      niveau: 2,
      resultat: "non_couvert",
      quantiteCessible: 0,
      detail: "aucun magasin ne détient la pièce ni un équivalent",
    },
    {
      niveau: 3,
      resultat: "couvert",
      detail: "offre retenue : meilleure note /100 (90)",
    },
  ],
  equivalences: [
    {
      reference: "FLT-HAB-310",
      typeFabricant: "OEM",
      libelle: "Filtre habitacle auto · aucun équivalent",
      role: "demandee",
    },
  ],
  classementFournisseurs: CLASSEMENT_SC2,
  avertissements: [
    {
      niveauAvertissement: "avertissement",
      message: "FOUR_03 : quantité minimale de commande (5) supérieure à la demande (3), offre chiffrée sur 5.",
    },
  ],
  libelleSources: {
    equivalences: "referentiel_equivalences.csv · aucune ligne pour FLT-HAB-310",
    catalogueFournisseurs:
      "catalogue_fournisseurs.csv · normalisation : moins cher = 100, plus cher = 0",
  },
  dateDonnees: DATE_DONNEES,
  sources: [
    { fichier: "stocks_magasins.csv", lignes: [58, 121, 203] },
    { fichier: "catalogue_fournisseurs.csv", lignes: [12, 34, 67] },
  ],
  calculs: [
    "FOUR_03 : minimum 5 > demande 3 → 6,20 × 5 = 31,00",
    "FOUR_01 : 8,90 × 3 = 26,70 (prix total le plus bas)",
    "note FOUR_01 = 0,6 × 100 + 0,3 × 67 + 0,1 × 100 = 90",
  ],
  parametres: ["Note /100 = 60 % prix total + 30 % délai + 10 % dispo immédiate"],
};

export const prevision_sc1: Prevision = {
  reference: "XXXX-XXX",
  designation: "Batterie 12V [désignation]",
  magasin: "MAG_01",
  horizon: "3 mois",
  consoMoyenneJour: 0.42,
  besoin30j: 13,
  besoin90j: 38,
  besoin180j: 76,
  fiabilite: "moyenne",
  commentaireFiabilite:
    "6 à 12 mois d'historique ou régularité partielle → à confirmer par le magasin",
  regle:
    "conso. moyenne/jour (12 mois glissants) × tendance × horizon · fiabilité = profondeur d'historique + dispersion mensuelle",
  serie: {
    historque: [
      { label: "juil. 2025", valeur: 11 },
      { label: "août 2025", valeur: 13 },
      { label: "sept. 2025", valeur: 10 },
      { label: "oct. 2025", valeur: 15 },
      { label: "nov. 2025", valeur: 12 },
      { label: "déc. 2025", valeur: 14 },
    ],
    preveu: [
      { label: "janv. 2026", valeur: 13, min: 10, max: 17 },
      { label: "févr. 2026", valeur: 14, min: 10, max: 19 },
      { label: "mars 2026", valeur: 15, min: 10, max: 21 },
      { label: "avr. 2026", valeur: 14, min: 8, max: 21 },
      { label: "mai 2026", valeur: 13, min: 7, max: 21 },
      { label: "juin 2026", valeur: 13, min: 6, max: 22 },
    ],
    labelDebut: "juil. 2025",
    labelAujourdhui: "Aujourd'hui",
  },
  calculs: [
    "consoMoyenneJour = sorties 12 mois ÷ 365 = 0,42",
    "besoin 90 j = 0,42 × 90 × tendance (1,0) = 38",
  ],
  sources: [{ fichier: "mouvements_stocks.csv", lignes: [1, 1840] }],
};

export const previsions: ReponsePrevisions = {
  previsions: [prevision_sc1],
  dateDonnees: DATE_DONNEES,
  sources: [{ fichier: "mouvements_stocks.csv", lignes: [1, 1840] }],
  calculs: [],
};

export const dormants: ReponseDormants = {
  valeurTotaleEuro: 18420,
  seuilMois: 12,
  magasin: "MAG_01",
  dateDonnees: DATE_DONNEES,
  sources: [
    { fichier: "stocks_magasins.csv", lignes: [44, 87, 156] },
    { fichier: "mouvements_stocks.csv", lignes: [1, 1840] }],
  calculs: ["valeurImmobilisee = Σ PMP × quantité, dormance > 12 mois"],
  dormants: [
    {
      reference: "XXXX-AAA",
      designation: "[Désignation normalisée]",
      magasin: "MAG_01",
      quantite: 12,
      valeurEuro: 7200,
      moisSansSortie: 18,
      redistribution: {
        magasinCible: "MAG_02",
        coutTransfertEuro: 11.4,
        delaiJours: 2,
        economieEviteeEuro: 1450,
      },
    },
    {
      reference: "XXXX-BBB",
      designation: "[Désignation normalisée]",
      magasin: "MAG_01",
      quantite: 5,
      valeurEuro: 5780,
      moisSansSortie: 14,
      redistribution: {
        magasinCible: "MAG_03",
        coutTransfertEuro: 9.1,
        delaiJours: 1,
        economieEviteeEuro: 980,
      },
    },
    {
      reference: "CARR-SPE-044",
      designation: "Élément de carrosserie spécifique",
      magasin: "MAG_01",
      quantite: 9,
      valeurEuro: 5440,
      moisSansSortie: 24,
      redistribution: null,
      detailRedistribution: "Aucun magasin demandeur",
    },
    {
      reference: "XXXX-DDD",
      designation: "[Désignation normalisée]",
      magasin: "MAG_01",
      quantite: 6,
      valeurEuro: 840,
      moisSansSortie: 8,
      redistribution: null,
      detailRedistribution: "Aucun magasin demandeur",
    },
  ],
};

const SURSTOCKS: ReponseDormants["dormants"] = [
  {
    reference: "FLT-HUI-118",
    designation: "Filtre à huile auto",
    magasin: "MAG_01",
    quantite: 60,
    valeurEuro: 339,
    moisSansSortie: 1,
    couvertureMois: 26,
    redistribution: null,
    detailRedistribution: "Aucun magasin demandeur",
  },
];

/** `GET /api/dormants` simulé : filtre selon le seuil comme le ferait le back. */
export function getDormants(seuil: number | "surstock", magasin?: string): ReponseDormants {
  const liste = (
    seuil === "surstock"
      ? SURSTOCKS
      : dormants.dormants.filter(
          (d) => typeof d.moisSansSortie === "number" && d.moisSansSortie >= seuil,
        )
  ).filter((d) => !magasin || d.magasin === magasin);
  return {
    ...dormants,
    magasin,
    seuilMois: seuil === "surstock" ? 18 : seuil,
    dormants: liste,
    valeurTotaleEuro: liste.reduce((t, d) => t + (typeof d.valeurEuro === "number" ? d.valeurEuro : 0), 0),
    calculs: [
      seuil === "surstock"
        ? "valeurImmobilisee = Σ PMP × quantité, couverture > 18 mois"
        : `valeurImmobilisee = Σ PMP × quantité, dormance ≥ ${seuil} mois`,
    ],
  };
}

export const alertes: ReponseAlertes = {
  alertes: [
    {
      id: "A-001",
      categorie: "AUTO",
      reference: "XXXX-XXX",
      designation: "Batterie 12V [désignation]",
      magasin: "MAG_02",
      criticite: "critique",
      couvertureRestanteJours: 4,
      delaiFournisseurJours: 12,
      actionSuggeree: "Pré-commande",
      alternatives: "Aucune alternative interne",
      calculs: ["couverture = stockDisponible ÷ consoMoyenneJour = 4 j"],
      sources: [{ fichier: "stocks_magasins.csv", lignes: [88] }],
    },
    {
      id: "A-002",
      categorie: "AUTO",
      reference: "PLAQ-AV-207",
      designation: "Jeu plaquettes frein avant",
      magasin: "MAG_01",
      criticite: "elevee",
      couvertureRestanteJours: 6,
      delaiFournisseurJours: 21,
      actionSuggeree: "Transfert depuis MAG_03",
      alternatives: "PLQ-207-EQ · MAG_03",
      calculs: ["couverture = 6 j < délai fournisseur 21 j"],
      sources: [{ fichier: "stocks_magasins.csv", lignes: [102] }],
    },
    {
      id: "A-003",
      categorie: "MOTO",
      reference: "XXXX-XXX",
      designation: "Pneumatique moto [dimension]",
      magasin: "MAG_03",
      criticite: "elevee",
      couvertureRestanteJours: 11,
      delaiFournisseurJours: 18,
      actionSuggeree: "Équivalent en stock",
      alternatives: "2 références équivalentes",
      calculs: ["couverture = 11 j < délai fournisseur + marge (18 j × 1,5)"],
      sources: [{ fichier: "stocks_magasins.csv", lignes: [121] }],
    },
    {
      id: "A-004",
      categorie: "AUTO",
      reference: "XXXX-XXX",
      designation: "Filtre à huile auto",
      magasin: "MAG_01",
      criticite: "moderee",
      couvertureRestanteJours: 15,
      delaiFournisseurJours: 14,
      actionSuggeree: "Regrouper la commande",
      calculs: ["couverture = 15 j, seuil minimum franchi"],
      sources: [{ fichier: "stocks_magasins.csv", lignes: [156] }],
    },
    {
      id: "A-005",
      categorie: "MOTO",
      reference: "XXXX-XXX",
      designation: "[Désignation normalisée]",
      magasin: "MAG_02",
      criticite: "moderee",
      couvertureRestanteJours: "non calculable : consommation nulle sur la période",
      delaiFournisseurJours: 10,
      actionSuggeree: "Suivi rapproché",
      calculs: [
        "Consommation nulle : couverture non calculable (historique sans sortie sur la période).",
      ],
      sources: [{ fichier: "mouvements_stocks.csv", lignes: [] }],
    },
  ],
  dateDonnees: DATE_DONNEES,
  sources: [{ fichier: "stocks_magasins.csv", lignes: [88, 102, 121, 156] }],
  calculs: [
    "Couverture = stock disponible ÷ conso. moyenne/jour",
    "Alerte si couverture < délai fournisseur",
  ],
};

export const qualite: ReponseQualite = {
  nbAnomalies: 4,
  nbLignesImpactees: 63,
  dateDonnees: DATE_DONNEES,
  sources: [
    { fichier: "stocks_magasins.csv", lignes: [17, 203] },
    { fichier: "catalogue_fournisseurs.csv", lignes: [45] },
    { fichier: "mouvements_stocks.csv", lignes: [812] },
  ],
  calculs: [],
  anomalies: [
    {
      famille: "Stock négatif",
      fichier: "stocks_magasins",
      ligne: 17,
      traitement: "Exclue des calculs de couverture",
      impact: "2 alertes non calculables",
    },
    {
      famille: "Libellé hétérogène",
      fichier: "stocks_magasins",
      ligne: 203,
      traitement: "« Plaq. AV » → Jeu plaquettes frein avant",
      impact: "48 lignes regroupées",
    },
    {
      famille: "Doublon",
      fichier: "catalogue_four",
      ligne: 45,
      traitement: "Regroupé, justification affichée",
      impact: "3 offres fusionnées",
    },
    {
      famille: "Orpheline",
      fichier: "mouvements",
      ligne: 812,
      traitement: "Exclue de la cascade, mentionnée",
      impact: "10 références",
    },
  ],
};

export const validations: ReponseValidations = {
  validations: [
    {
      id: "V-001",
      type: "transfert",
      reference: "PLQ-207-EQ",
      quantite: 4,
      source: "MAG_03 → MAG_01",
      coutEuro: 8.2,
      origine: "Cascade N2",
      statut: "proposee",
    },
    {
      id: "V-002",
      type: "achat",
      reference: "XXXX-XXX",
      quantite: 6,
      source: "FOUR_01 → MAG_02",
      coutEuro: 44.4,
      origine: "Alerte critique",
      statut: "proposee",
    },
    {
      id: "V-003",
      type: "transfert",
      reference: "XXXX-XXX",
      quantite: 2,
      source: "MAG_01 → MAG_02",
      coutEuro: 11.4,
      origine: "Dormant",
      statut: "validee",
      utilisateur: "Responsable · MAG_01",
      date: "2026-12-14T09:42:00",
    },
    {
      id: "V-004",
      type: "achat",
      reference: "XXXX-XXX",
      quantite: 12,
      source: "FOUR_03 → MAG_03",
      coutEuro: 73.2,
      origine: "Cascade N3",
      statut: "refusee",
      utilisateur: "Gestionnaire central",
      date: "2026-12-13T16:05:00",
    },
    // Redistributions de dormants créées par le système au statut « proposee » (F7.1),
    // reprises de l'écran Pilotage.
    {
      id: "V-005",
      type: "transfert",
      reference: "XXXX-AAA",
      quantite: 12,
      source: "MAG_01 → MAG_02",
      coutEuro: 11.4,
      origine: "Dormant",
      statut: "proposee",
    },
    {
      id: "V-006",
      type: "transfert",
      reference: "XXXX-BBB",
      quantite: 5,
      source: "MAG_01 → MAG_03",
      coutEuro: 9.1,
      origine: "Dormant",
      statut: "proposee",
    },
  ],
  dateDonnees: DATE_DONNEES,
  sources: [{ fichier: "validations", lignes: [1, 4] }],
  calculs: [],
};

const VALIDATION_PAR_ID: Record<string, Validation> = Object.fromEntries(
  validations.validations.map((v) => [v.id, v]),
);

/** `GET /api/validations?statut=` */
export function getListeValidations(statut?: string): ReponseValidations {
  // Relit le mémoriel : les décisions postées doivent réapparaître dans le journal.
  const toutes = Object.values(VALIDATION_PAR_ID);
  const liste = !statut ? toutes : toutes.filter((v) => v.statut === statut);
  return { ...validations, validations: liste };
}

/** `POST /api/validations` — la SEULE action d'écriture du front (F7).
 *  Met à jour le mémoriel et renvoie la validation mise à jour. */
export function postValidation(requete: {
  id: string;
  action: "valider" | "refuser" | "modifier";
  quantite?: number;
  source?: string;
  utilisateur: string;
  commentaire?: string;
}): Validation {
  const existante = VALIDATION_PAR_ID[requete.id];
  const miseAJour: Validation = {
    ...(existante ?? {
      id: requete.id,
      type: "transfert",
      reference: "XXXX-XXX",
      source: requete.source ?? "—",
      coutEuro: 0,
      origine: "Cascade N2",
    }),
    quantite: requete.quantite ?? existante?.quantite ?? 0,
    source: requete.source ?? existante?.source ?? "—",
    statut: requete.action === "refuser" ? "refusee" : "validee",
    utilisateur: requete.utilisateur,
    date: new Date().toISOString(),
    bonDeCommande: requete.action === "refuser" ? undefined : bonDeCommande(requete.id, requete.quantite),
  };
  VALIDATION_PAR_ID[requete.id] = miseAJour;
  return miseAJour;
}

/** Simule le bon de commande que le back renvoie à la validation d'un niveau 3. */
function bonDeCommande(id: string, quantiteModifiee?: number): BonDeCommande | undefined {
  const rec = derniereCascade?.recommandation;
  const offre = derniereCascade?.classementFournisseurs.find((o) => o.rang === 1);
  if (!derniereCascade || rec?.source !== "ACHAT_FOURNISSEUR" || rec.reference !== id || !offre) return undefined;
  const quantite = Math.max(quantiteModifiee ?? rec.quantite, offre.quantiteMin);
  const pu = typeof offre.prixUnitaireHT === "number" ? offre.prixUnitaireHT : 0;
  return {
    reference: offre.reference,
    designationNormalisee: "Filtre habitacle auto",
    quantite,
    quantiteMinAppliquee: quantite > (quantiteModifiee ?? rec.quantite),
    fournisseur: offre.fournisseur,
    magasin: derniereCascade.demande.magasin,
    prixUnitaireHT: offre.prixUnitaireHT,
    prixTotalHT: quantiteModifiee === undefined ? offre.prixTotalHT : Math.round(pu * quantite * 100) / 100,
    delaiJours: offre.delaiJours,
    note: offre.note,
    noteDetail: offre.noteDetail ?? "",
    dateDonnees: derniereCascade.dateDonnees,
    statut: "validee",
  };
}

let derniereCascade: ReponseCascade | null = null;

export function postReception(requete: RequeteReception): Reception {
  return {
    commande: requete.commande,
    statut: "confirmee",
    utilisateur: requete.utilisateur,
    date: new Date().toISOString(),
  };
}

/** `POST /api/cascade` — scénario 1 si la référence porte « PLAQ »
 *  (demande moto mutualisée), scénario 2 (fournisseurs) sinon. */
export function getCascadeReponse(demande: Demande): ReponseCascade {
  const ref = (demande.reference ?? demande.vehicule ?? "").toUpperCase();
  derniereCascade = ref.includes("PLAQ") || ref.includes("PLQ") ? cascade_sc1 : cascade_sc2;
  return derniereCascade;
}

/** `POST /api/assistant` — réponse structurée et sourcée (§7),
 *  sortie hors périmètre explicite, jamais d'estimation. */
export function getAssistantReponse(question: string): AssistantReponse {
  const q = question.toLowerCase();
  if (/concurrence|prix des pièces|lyon|an prochain|année prochaine|coûtera/.test(q)) {
    return {
      reponse:
        "Cette donnée n'est pas dans les fichiers fournis : ils ne couvrent que MAG_01, MAG_02 et MAG_03, à la date d'extraction, sans prix futurs. Je ne l'invente pas.",
      chiffres: [],
      horsPerimetre: true,
      dateDonnees: DATE_DONNEES,
      sources: [],
      calculs: [],
    };
  }
  if (q.includes("dort") || q.includes("dormant") || q.includes("dormants")) {
    return {
      reponse:
        "À MAG_01, 3 références n'ont eu aucune sortie depuis plus de 12 mois, pour une valeur immobilisée de 18 420 €.",
      chiffres: ["références : 3", "valeur immobilisée : 18 420 €"],
      dateDonnees: DATE_DONNEES,
      sources: [
        { fichier: "stocks_magasins.csv", lignes: [44, 87, 156] },
        { fichier: "mouvements_stocks.csv", lignes: [1, 1840] },
      ],
      calculs: ["Σ PMP × quantité, dormance > 12 mois"],
    };
  }
  // Mode maquette : hors des sujets simulés, refus explicite plutôt qu'une réponse hors sujet.
  if (!/transfert|achat|mag_03|économ|plaq|cascade/.test(q)) {
    return {
      reponse:
        "Je ne peux pas répondre à cette question avec les données simulées du mode maquette.",
      chiffres: [],
      horsPerimetre: true,
      dateDonnees: DATE_DONNEES,
      sources: [],
      calculs: [],
    };
  }
  return {
    reponse:
      "Le transfert depuis MAG_03 coûte 8,20 € et arrive en 1 jour, contre 22,60 € pour la meilleure offre fournisseur : économie de 14,40 €. MAG_03 garde 47 jours de couverture, au-dessus de son délai de 21 jours.",
    chiffres: ["coût transfert : 8,20 €", "économie : 14,40 €", "couverture : 47 j"],
    dateDonnees: DATE_DONNEES,
    sources: [
      { fichier: "stocks_magasins.csv", lignes: [102, 214] },
      { fichier: "referentiel_magasins.csv", lignes: [3] },
    ],
    calculs: ["achatNeuf(22,60) − transfert(8,20) = 14,40"],
  };
}
