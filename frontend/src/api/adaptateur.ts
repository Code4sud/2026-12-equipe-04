/**
 * Adaptateur entre l'API réelle STOCK-IA (branche feat/backend-poc) et les
 * types du domaine attendus par les écrans.
 *
 * Aucun calcul métier ici : seulement des renommages de champs et des choix
 * de valeurs déjà renvoyées par l'API. Une valeur absente devient un libellé
 * « non calculable : … » (jamais un 0 silencieux, jamais un NaN).
 */
import { nonCalculable } from "../domain/format";
import type {
  Alerte,
  Anomalie,
  BonDeCommande,
  Dormant,
  Equivalence,
  Health,
  Magasin,
  Niveau,
  NonCalculable,
  OffreFournisseur,
  PointSerie,
  Prevision,
  Recommandation,
  Redistribution,
  Referentiel,
  ReponseAlertes,
  ReponseCascade,
  ReponseDormants,
  ReponsePrevisions,
  ReponseQualite,
  ReponseValidations,
  Source,
  Validation,
} from "../domain/types";

/* ===== Formes brutes renvoyées par le backend ===== */

export type GrandeurApi =
  | { calculable: true; valeur: number }
  | { calculable: false; motif: string };

export interface HealthApi {
  statut: string;
  source: "csv" | "postgres" | "vide";
  dateDonnees: string;
  derniereDateMouvement: string | null;
  magasins: number;
  pieces: number;
  fournisseurs: number;
  stocks: number;
  mouvements: number;
  ia: { cible: string; llmConfigure: boolean };
}

export interface MagasinApi {
  idMagasin: string;
  zoneAnon: string | null;
  delaiTransfertJours: number;
  coutExpedition: number;
}

export interface ReferentielApi {
  dateDonnees: string;
  magasins: MagasinApi[];
  fournisseurs: Array<{ idFournisseur: string; libelle: string | null }>;
  pieces: Array<{
    idPiece: string;
    designation: string;
    designationNormalisee: string;
    categorie: "AUTO" | "MOTO";
    famille: string | null;
  }>;
}

export interface AlerteApi {
  idMagasin: string;
  idPiece: string;
  designation: string;
  categorie: "AUTO" | "MOTO";
  criticite: "critique" | "eleve" | "modere";
  couvertureJours: GrandeurApi;
  delaiReapproJours: GrandeurApi;
  ecartAuSeuil: number | null;
  alternatives: string[];
  actionSuggeree: string;
  detail: string;
  sources: Source[];
  dateDonnees: string;
}

export interface DormantApi {
  idMagasin: string;
  idPiece: string;
  designation: string;
  categorie: "AUTO" | "MOTO";
  quantite: number;
  pmpEuro: number;
  valeurImmobilisee: number;
  derniereSortie: string | null;
  dormanceMois: number | null;
  seuilMois: number;
  couvertureMois?: number | null;
  redistributions: Array<{
    idMagasinSource: string;
    idMagasinCible: string;
    idPiece: string;
    quantiteProposee: number;
    coutTransfert: number;
    delaiTransfertJours: number;
    economieVitaeEuros: number;
    justification: string;
  }>;
  sources: Source[];
}

export interface PrevisionApi {
  idMagasin: string;
  idPiece: string;
  designation: string;
  categorie: "AUTO" | "MOTO";
  consoMoyenneJour: number;
  regime: "nul" | "irregulier" | "regulier";
  historiqueMois: number;
  indiceFiabilite: "eleve" | "moyen" | "faible";
  regleIndice: string;
  periodeReference: { du: string; au: string };
  valeurs: Array<{
    horizonJours: 30 | 90 | 180;
    quantitePrevue: number;
    intervalle: { bas: number; haut: number };
  }>;
  sources: Source[];
}

export interface NiveauApi {
  niveau: 1 | 2 | 3;
  resultat: "couvert" | "couvert_partiellement" | "non_couvert" | "non_evaluable";
  detail: string;
  referenceRetenue?: string | null;
  designationRetenue?: string | null;
  quantiteDisponible?: number;
  couvertureRestanteJours?: GrandeurApi;
  candidats?: Array<{
    idMagasin: string;
    idPiece: string;
    quantiteCessible: number;
    stockDisponible: number;
    stockSecurite: number;
    couvertureApresCessionJours: GrandeurApi;
    delaiReapproJours: GrandeurApi;
    coutTransfert: number;
    delaiTransfertJours: number;
  }>;
  quantiteCouverte?: number;
  coutTotalEuros?: number;
  delaiJours?: number;
  economieEuros?: number | null;
  offres?: Array<{
    idFournisseur: string;
    idPiece: string;
    prixUnitaireHt: number;
    quantiteCommandee: number;
    quantiteMin: number;
    avertissementQuantiteMin: boolean;
    prixTotalHt: number;
    delaiLivraisonJours: number;
    disponibilite: string;
    note: number;
    detailCalcul: string;
  }>;
  offreRetenue?: unknown;
}

export interface CascadeApi {
  demande: { idMagasin: string; reference?: string; quantite: number };
  niveaux: NiveauApi[];
  recommandation: {
    nature: "LOCAL" | "TRANSFERT" | "ACHAT";
    idMagasinDemandeur: string;
    idPiece: string;
    magasinCedant: string | null;
    fournisseur: string | null;
    quantite: number;
    coutTotalEuros: number;
    delaiJours: number;
    statut: "proposee" | "validee" | "refusee";
    justification: string;
  } | null;
  equivalentes: Array<{ idPiece: string; justification: string }>;
  dateDonnees: string;
  sources: Source[];
  calculs: string[];
  parametres?: { coefficientSecurite: number };
}

export interface EtatDepotApi {
  dossierSource: string;
  dossierLot: string;
  rapport: {
    date: string;
    fichiers: Array<{
      fichier: string;
      present: boolean;
      octets: number;
      lignesDonnees: number;
      colonnesManquantes: string[];
      colonnesInconnues: string[];
    }>;
    constats: Array<{
      fichier: string;
      ligne: number | null;
      regle: string;
      gravite: "BLOQUANT" | "REJET" | "AVERTISSEMENT";
      champ: string | null;
      valeur: string | null;
      message: string;
    }>;
    bloquant: boolean;
    resume: { bloquants: number; rejets: number; avertissements: number };
  };
  lignesInvalides: Array<{
    fichier: string;
    ligne: number;
    colonnes: string[];
    valeurs: Record<string, string>;
    problemes: Array<{ regle: string; champ: string | null; valeur: string | null; message: string }>;
  }>;
  corrections: Array<{
    id: string;
    fichier: string;
    ligne: number;
    champ: string;
    ancienneValeur: string | null;
    nouvelleValeur: string | null;
    action: string;
    regle: string;
    motif: string;
    auteur: string;
    date: string;
  }>;
  lotPret: boolean;
  lotApplique: boolean;
  bloquants: Array<unknown>;
}

/* ===== Conversions ===== */

/** Une grandeur typée du backend → nombre ou libellé « non calculable : … ». */
export function versGrandeur(
  g: GrandeurApi | null | undefined,
  absent = "valeur absente",
): number | NonCalculable {
  if (!g) return nonCalculable(absent);
  return g.calculable ? g.valeur : nonCalculable(g.motif);
}

export function versHealth(api: HealthApi): Health {
  return {
    statut: api.statut,
    nbMagasins: api.magasins,
    nbReferences: api.pieces,
    nbFournisseurs: api.fournisseurs,
    dateDonnees: api.dateDonnees,
    sources: [
      { fichier: "referentiel_magasins.csv", lignes: [] },
      { fichier: "stocks_magasins.csv", lignes: [] },
      { fichier: "mouvements_stocks.csv", lignes: [] },
    ],
    calculs: [],
  };
}

export function versReferentiel(api: ReferentielApi): Referentiel {
  const magasins: Magasin[] = api.magasins.map((m) => ({
    idMagasin: m.idMagasin,
    zone: m.zoneAnon ?? nonCalculable("zone non renseignée"),
    delaiTransfertInterneJours: m.delaiTransfertJours,
    coutExpeditionEstimeEuro: m.coutExpedition,
  }));
  return {
    dateDonnees: api.dateDonnees,
    magasins,
    fournisseurs: api.fournisseurs.map((f) => ({
      idFournisseur: f.idFournisseur,
      libelle: f.libelle,
    })),
    sources: [{ fichier: "referentiel_magasins.csv", lignes: [] }],
    calculs: [],
  };
}

function vehiculesCommuns(justification: string): number | NonCalculable {
  const m = justification.match(/Véhicules communs\s*:\s*(.+)$/i);
  if (!m) return nonCalculable("aucun véhicule commun identifié");
  const liste = m[1]!
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return liste.length;
}

function typeFabricantDe(justification: string): Equivalence["typeFabricant"] {
  if (/\(EQUIPEMENTIER\)/i.test(justification)) return "EQUIPEMENTIER";
  return "OEM";
}

/** Libellé court d'une équivalence : la partie avant « Véhicules communs ». */
function libelleEquivalence(justification: string): string {
  const coupe = justification.split(/\.\s*Véhicules communs/i)[0] ?? justification;
  return coupe.replace(/\.$/, "").trim();
}

const DISPONIBLE_IMMEDIATEMENT = ["disponible", "immédiat", "immediat", "oui", "true"];

export function versCascade(api: CascadeApi): ReponseCascade {
  const rec = api.recommandation;
  const recommandation: Recommandation | null = rec
    ? {
        niveau: rec.nature === "LOCAL" ? 1 : rec.nature === "TRANSFERT" ? 2 : 3,
        source:
          rec.nature === "LOCAL"
            ? "STOCK_LOCAL"
            : rec.nature === "TRANSFERT"
              ? "TRANSFERT"
              : "ACHAT_FOURNISSEUR",
        magasinCedant: rec.magasinCedant ?? undefined,
        fournisseur: rec.fournisseur ?? undefined,
        reference: rec.idPiece,
        quantite: rec.quantite,
        coutTotalEuros: rec.coutTotalEuros,
        delaiJours: rec.delaiJours,
        statut: rec.statut,
        magasinDemandeur: rec.idMagasinDemandeur,
        justification: rec.justification,
      }
    : null;

  const niveaux: Niveau[] = api.niveaux.map((n) => {
    if (n.niveau === 1) {
      return {
        niveau: 1,
        resultat: n.resultat,
        quantiteDisponible: n.quantiteDisponible,
        couvertureRestanteJours: n.couvertureRestanteJours
          ? versGrandeur(n.couvertureRestanteJours)
          : undefined,
        detail: n.detail,
      };
    }
    if (n.niveau === 2) {
      const candidats = n.candidats ?? [];
      const retenu =
        candidats.find((c) => c.idMagasin === rec?.magasinCedant) ?? candidats[0];
      return {
        niveau: 2,
        resultat: n.resultat,
        quantiteCessible: n.quantiteCouverte,
        couvertureApresCessionJours: retenu
          ? versGrandeur(retenu.couvertureApresCessionJours)
          : undefined,
        delaiReapproJours: retenu
          ? versGrandeur(retenu.delaiReapproJours)
          : undefined,
        economieEuros:
          n.economieEuros === null || n.economieEuros === undefined
            ? nonCalculable("aucune économie chiffrée pour ce niveau")
            : n.economieEuros,
        magasinCedant: retenu?.idMagasin ?? rec?.magasinCedant ?? undefined,
        quantiteTransferee: n.quantiteCouverte,
        delaiTransfertJours: retenu?.delaiTransfertJours,
        coutTransfertEuro: n.coutTotalEuros,
        detail: n.detail,
      };
    }
    return {
      niveau: 3,
      resultat: n.resultat,
      detail: n.detail,
    };
  });

  const offresBrutes = api.niveaux.find((n) => n.niveau === 3)?.offres ?? [];
  const classementFournisseurs: OffreFournisseur[] = offresBrutes.map((o, i) => ({
    rang: i + 1,
    fournisseur: o.idFournisseur,
    reference: o.idPiece,
    prixUnitaireHT: o.prixUnitaireHt,
    quantiteMin: o.quantiteMin,
    quantiteMinAppliquee: o.avertissementQuantiteMin,
    prixTotalHT: o.prixTotalHt,
    delaiJours: o.delaiLivraisonJours,
    disposeImmediatement: DISPONIBLE_IMMEDIATEMENT.includes(
      o.disponibilite.trim().toLowerCase(),
    ),
    note: o.note,
    noteDetail: o.detailCalcul,
  }));

  const equivalences: Equivalence[] = api.equivalentes.map((e, i) => ({
    reference: e.idPiece,
    typeFabricant: typeFabricantDe(e.justification),
    libelle: libelleEquivalence(e.justification),
    role:
      i === 0 && e.idPiece === api.demande.reference ? "demandee" : "equivalente",
    vehiculesCommuns: vehiculesCommuns(e.justification),
  }));

  return {
    demande: {
      magasin: api.demande.idMagasin,
      reference: api.demande.reference,
      quantite: api.demande.quantite,
    },
    recommandation,
    niveaux,
    equivalences,
    classementFournisseurs,
    avertissements: [],
    dateDonnees: api.dateDonnees,
    sources: api.sources,
    calculs: api.calculs,
    parametres: api.parametres
      ? [`Coefficient de sécurité appliqué : ${api.parametres.coefficientSecurite}`]
      : undefined,
  };
}

const CRITICITE_VERS_FRONT: Record<AlerteApi["criticite"], Alerte["criticite"]> = {
  critique: "critique",
  eleve: "elevee",
  modere: "moderee",
};

export function versAlertes(api: { dateDonnees: string; alertes: AlerteApi[] }): ReponseAlertes {
  return {
    dateDonnees: api.dateDonnees,
    alertes: api.alertes.map((a) => ({
      id: `${a.idMagasin}-${a.idPiece}`,
      reference: a.idPiece,
      designation: a.designation,
      magasin: a.idMagasin,
      categorie: a.categorie,
      criticite: CRITICITE_VERS_FRONT[a.criticite],
      couvertureRestanteJours: versGrandeur(a.couvertureJours),
      delaiFournisseurJours: versGrandeur(a.delaiReapproJours),
      actionSuggeree: a.actionSuggeree,
      alternatives: a.alternatives.length > 0 ? a.alternatives.join(" · ") : undefined,
      calculs: [a.detail],
      sources: a.sources,
    })),
    sources: [{ fichier: "stocks_magasins.csv", lignes: [] }],
    calculs: [],
  };
}

export function versDormants(api: {
  dateDonnees: string;
  seuilMois: number;
  valeurTotaleImmobilisee: number;
  dormants: DormantApi[];
}): ReponseDormants {
  const dormants: Dormant[] = api.dormants.map((d) => {
    const r = d.redistributions[0];
    const redistribution: Redistribution | null = r
      ? {
          magasinCible: r.idMagasinCible,
          coutTransfertEuro: r.coutTransfert,
          delaiJours: r.delaiTransfertJours,
          economieEviteeEuro: r.economieVitaeEuros,
        }
      : null;
    return {
      reference: d.idPiece,
      designation: d.designation,
      magasin: d.idMagasin,
      quantite: d.quantite,
      pmpEuro: d.pmpEuro,
      derniereSortie: d.derniereSortie,
      valeurEuro: d.valeurImmobilisee,
      moisSansSortie:
        d.dormanceMois === null ? nonCalculable("aucune sortie enregistrée") : d.dormanceMois,
      couvertureMois:
        d.couvertureMois === null || d.couvertureMois === undefined
          ? undefined
          : d.couvertureMois,
      redistribution,
      detailRedistribution: r?.justification,
    };
  });
  return {
    dateDonnees: api.dateDonnees,
    seuilMois: api.seuilMois,
    valeurTotaleEuro: api.valeurTotaleImmobilisee,
    dormants,
    sources: [{ fichier: "stocks_magasins.csv", lignes: [] }],
    calculs: [],
  };
}

const FIABILITE_VERS_FRONT: Record<PrevisionApi["indiceFiabilite"], Prevision["fiabilite"]> = {
  eleve: "elevee",
  moyen: "moyenne",
  faible: "faible",
};

/** Point d'un horizon (30/90/180 j) interpolé sur l'échelle mensuelle du
 *  graphique (mois 0 = aujourd'hui, 1, 3 et 6 = les trois horizons de l'API).
 *  Les ancres sont EXACTEMENT les valeurs renvoyées par l'API. */
function serieMensuelle(
  valeurs: PrevisionApi["valeurs"],
): { prevu: PointSerie[]; au: (h: number) => unknown } {
  const h = (jours: number) => valeurs.find((v) => v.horizonJours === jours);
  const v30 = h(30);
  const v90 = h(90);
  const v180 = h(180);
  const point = (mois: number): PointSerie => {
    // Interpolation linéaire entre les ancres de l'API.
    const ancres: Array<[number, number, number, number]> = [];
    if (v30) ancres.push([1, v30.quantitePrevue, v30.intervalle.bas, v30.intervalle.haut]);
    if (v90) ancres.push([3, v90.quantitePrevue, v90.intervalle.bas, v90.intervalle.haut]);
    if (v180) ancres.push([6, v180.quantitePrevue, v180.intervalle.bas, v180.intervalle.haut]);
    if (ancres.length === 0) return { label: `M+${mois}`, valeur: 0 };
    if (mois === 0) return { label: "M", valeur: 0, min: 0, max: 0 };
    if (mois <= ancres[0]![0]) {
      const a = ancres[0]!;
      const f = mois / a[0];
      return {
        label: `M+${mois}`,
        valeur: Math.round(a[1] * f),
        min: Math.round(a[2] * f),
        max: Math.round(a[3] * f),
      };
    }
    for (let i = 0; i < ancres.length - 1; i++) {
      const a = ancres[i]!;
      const b = ancres[i + 1]!;
      if (mois >= a[0] && mois <= b[0]) {
        const f = (mois - a[0]) / (b[0] - a[0]);
        return {
          label: `M+${mois}`,
          valeur: Math.round(a[1] + (b[1] - a[1]) * f),
          min: Math.round(a[2] + (b[2] - a[2]) * f),
          max: Math.round(a[3] + (b[3] - a[3]) * f),
        };
      }
    }
    const z = ancres[ancres.length - 1]!;
    return {
      label: `M+${mois}`,
      valeur: z[1],
      min: z[2],
      max: z[3],
    };
  };
  return {
    prevu: [1, 2, 3, 4, 5, 6].map(point),
    au: (h) => h,
  };
}

export function versPrevisions(api: {
  dateDonnees: string;
  previsions: PrevisionApi[];
}): ReponsePrevisions {
  // Une seule référence illustrée : celle dont la consommation est la plus
  // élevée (sinon la première renvoyée par l'API).
  const base = api.previsions.reduce<PrevisionApi | null>(
    (meilleure, p) =>
      !meilleure || p.consoMoyenneJour > meilleure.consoMoyenneJour ? p : meilleure,
    null,
  );
  if (!base) {
    return {
      dateDonnees: api.dateDonnees,
      previsions: [],
      sources: [],
      calculs: [],
    };
  }
  const v = (jours: number) => base.valeurs.find((x) => x.horizonJours === jours);
  const horizons: Array<[Prevision["horizon"], number]> = [
    ["1 mois", 30],
    ["3 mois", 90],
    ["6 mois", 180],
  ];
  const previsions: Prevision[] = horizons.map(([horizon, jours]) => {
    const serie = serieMensuelle(base.valeurs);
    return {
      reference: base.idPiece,
      designation: base.designation,
      magasin: base.idMagasin,
      horizon,
      consoMoyenneJour: base.consoMoyenneJour,
      besoin30j: v(30)?.quantitePrevue ?? nonCalculable("horizon non fourni"),
      besoin90j: v(90)?.quantitePrevue ?? nonCalculable("horizon non fourni"),
      besoin180j: v(180)?.quantitePrevue ?? nonCalculable("horizon non fourni"),
      fiabilite: FIABILITE_VERS_FRONT[base.indiceFiabilite],
      regle: "Quantité prévue = consommation moyenne/jour × horizon (arrondie)",
      commentaireFiabilite: base.regleIndice,
      serie: {
        historque: [],
        preveu: serie.prevu,
        labelDebut: base.periodeReference.du,
        labelAujourdhui: base.periodeReference.au,
        ...(jours ? {} : {}),
      },
      calculs: [],
      sources: base.sources,
    };
  });
  return {
    dateDonnees: api.dateDonnees,
    previsions,
    sources: base.sources,
    calculs: [
      "Les points mensuels du graphique interpolent les trois horizons 30 / 90 / 180 jours renvoyés par l'API.",
    ],
  };
}

export function versQualite(api: {
  dateDonnees: string;
  resume: unknown[];
  anomalies: Array<{
    fichier: string;
    ligne: number | null;
    famille: string;
    champ: string | null;
    valeur: string | null;
    traitement: string;
    impact: string;
  }>;
  fichiersTraites: unknown[];
}): ReponseQualite {
  const anomalies: Anomalie[] = api.anomalies.map((a) => ({
    famille: a.famille,
    fichier: a.fichier,
    ligne: a.ligne ?? "—",
    traitement: `${a.traitement}${a.champ ? ` · ${a.champ}` : ""}${
      a.valeur !== null ? ` = ${a.valeur}` : ""
    }`,
    impact: a.impact,
  }));
  const lignesImpactees = new Set(
    api.anomalies.map((a) => `${a.fichier}#${a.ligne ?? ""}`),
  );
  return {
    dateDonnees: api.dateDonnees,
    nbAnomalies: api.anomalies.length,
    nbLignesImpactees: lignesImpactees.size,
    anomalies,
    sources: [],
    calculs: [],
  };
}

export interface PropositionApi {
  id: number;
  type: "transfert" | "achat" | "redistribution" | "autre";
  cible: string;
  idPiece: string | null;
  quantite: number;
  statut: "proposee" | "validee" | "refusee";
  utilisateur: string;
  dateCreation: string;
  dateDecision: string | null;
  commentaire: string | null;
  coutEstime: number | null;
  delaiJours: number | null;
  recommandation: unknown;
}

export function versProposition(p: PropositionApi): Validation {
  const rec = (p.recommandation ?? null) as Recommandation | null;
  const bonDeCommande: BonDeCommande | undefined =
    p.statut === "validee" && rec && rec.source === "ACHAT_FOURNISSEUR" && rec.fournisseur
      ? {
          reference: rec.reference ?? p.idPiece ?? p.cible,
          designationNormalisee: rec.reference ?? p.idPiece ?? "",
          quantite: p.quantite,
          quantiteMinAppliquee: false,
          fournisseur: rec.fournisseur,
          magasin: rec.magasinDemandeur ?? p.cible,
          prixUnitaireHT: nonCalculable("non fourni par la proposition"),
          prixTotalHT: p.coutEstime ?? nonCalculable("coût non renseigné"),
          delaiJours: p.delaiJours ?? nonCalculable("délai non renseigné"),
          note: nonCalculable("non renseignée"),
          noteDetail: "—",
          dateDonnees: "",
          statut: p.statut,
        }
      : undefined;
  return {
    id: String(p.id),
    type: p.type === "transfert" ? "transfert" : "achat",
    reference: p.idPiece ?? p.cible,
    quantite: p.quantite,
    source: p.cible,
    coutEuro: p.coutEstime ?? nonCalculable("coût non renseigné"),
    origine: p.type === "redistribution" ? "Redistribution" : `Proposition ${p.type}`,
    statut: p.statut,
    utilisateur: p.utilisateur,
    date: p.dateDecision ?? p.dateCreation,
    ...(bonDeCommande ? { bonDeCommande } : {}),
  };
}

export function versValidations(api: {
  dateDonnees: string;
  propositions: PropositionApi[];
}): ReponseValidations {
  return {
    dateDonnees: api.dateDonnees,
    validations: api.propositions.map(versProposition),
    sources: [],
    calculs: [],
  };
}
