import type {
  AssistantReponse,
  AssistantRequete,
  Demande,
  Dormant,
  Health,
  Recommandation,
  ReponseAlertes,
  ReponseCascade,
  ReponseDormants,
  ReponsePrevisions,
  ReponseQualite,
  ReponseValidations,
  Referentiel,
  RequeteValidation,
  Reception,
  RequeteReception,
  SyntheseDashboard,
  Validation,
} from "../domain/types";
import { apiDelete, apiGet, apiPost } from "./client";
import { USE_MOCKS } from "./config";
import * as mocks from "./mocks";
import {
  type AlerteApi,
  type CascadeApi,
  type DormantApi,
  type EtatDepotApi,
  type HealthApi,
  type PrevisionApi,
  type PropositionApi,
  type ReferentielApi,
  versAlertes,
  versCascade,
  versDormants,
  versHealth,
  versPrevisions,
  versProposition,
  versQualite,
  versReferentiel,
  versValidations,
} from "./adaptateur";

const attend = <T>(v: T): Promise<T> => Promise.resolve(v);

/** Réponse brute de `POST /api/assistant` (contrat backend-poc). */
interface AssistantApi {
  reponse: string;
  titre?: string;
  chiffres: Array<{ libelle: string; valeur: string }>;
  calcul: string[];
  sources: Array<{ fichier: string; lignes: number[] }>;
  dateDonnees: string;
  iaUtilisee?: boolean;
  iaCible?: string;
  iaRaisonRepli?: string | null;
  refus?: string;
}

/** GET /api/health — état du service, date des données (header). */
export function getHealth(): Promise<Health> {
  return USE_MOCKS
    ? attend(mocks.health)
    : apiGet<HealthApi>("api/health").then(versHealth);
}

/** GET /api/referentiel — magasins, fournisseurs (formulaires, filtres). */
export function getReferentiel(): Promise<Referentiel> {
  return USE_MOCKS
    ? attend(mocks.referentiel)
    : apiGet<ReferentielApi>("api/referentiel").then(versReferentiel);
}

/** GET /api/synthese?magasin= — indicateurs du tableau de bord. */
export function getSynthese(magasin?: string): Promise<SyntheseDashboard> {
  return USE_MOCKS
    ? attend(mocks.synthese)
    : apiGet<SyntheseDashboard>("api/synthese", { magasin });
}

/** POST /api/cascade — { magasin, reference | vehicule, quantite }. */
export function postCascade(demande: Demande): Promise<ReponseCascade> {
  if (USE_MOCKS) return attend(mocks.getCascadeReponse(demande));
  // Le champ de saisie du front accepte une référence OU une désignation :
  // il part en « recherche », que l'API résout dans le référentiel.
  const corps = {
    magasin: demande.magasin,
    ...(demande.reference ? { recherche: demande.reference } : {}),
    ...(demande.vehicule ? { vehicule: demande.vehicule } : {}),
    quantite: demande.quantite,
  };
  return apiPost<CascadeApi>("api/cascade", corps).then(versCascade);
}

/** GET /api/alertes?magasin= — ruptures classées par criticité. */
export function getAlertes(magasin?: string): Promise<ReponseAlertes> {
  return USE_MOCKS
    ? attend({
        ...mocks.alertes,
        alertes: mocks.alertes.alertes.filter((a) => !magasin || a.magasin === magasin),
      })
    : apiGet<{ dateDonnees: string; alertes: AlerteApi[] }>("api/alertes", { magasin }).then(
        versAlertes,
      );
}

/** GET /api/dormants?seuilMois=12&magasin= — dormants et redistribution.
 *  Surstock (couverture > 18 mois, F4.2) : GET /api/dormants?surstock=true. */
export function getDormants(
  seuil: number | "surstock",
  magasin?: string,
): Promise<ReponseDormants> {
  if (USE_MOCKS) return attend(mocks.getDormants(seuil, magasin));
  return apiGet<{
    dateDonnees: string;
    seuilMois: number;
    valeurTotaleImmobilisee: number;
    dormants: DormantApi[];
  }>(
    "api/dormants",
    seuil === "surstock" ? { surstock: "true", magasin } : { seuilMois: seuil, magasin },
  ).then(versDormants);
}

/** GET /api/previsions?magasin= — prévisions 1/3/6 mois + indice de fiabilité. */
export function getPrevisions(magasin?: string): Promise<ReponsePrevisions> {
  return USE_MOCKS
    ? attend({
        ...mocks.previsions,
        previsions: mocks.previsions.previsions.filter(
          (p) => !magasin || p.magasin === magasin,
        ),
      })
    : apiGet<{ dateDonnees: string; previsions: PrevisionApi[] }>("api/previsions", {
        magasin,
      }).then(versPrevisions);
}

/** GET /api/qualite — rapport qualité des données. */
export function getQualite(): Promise<ReponseQualite> {
  return USE_MOCKS
    ? attend(mocks.qualite)
    : apiGet<{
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
      }>("api/qualite").then(versQualite);
}

/** GET /api/validations?statut= — journal des propositions et validations. */
export function getValidations(statut?: string): Promise<ReponseValidations> {
  return USE_MOCKS
    ? attend(mocks.getListeValidations(statut))
    : apiGet<{ dateDonnees: string; propositions: PropositionApi[] }>("api/validations", {
        statut,
      }).then(versValidations);
}

/** POST /api/validations — crée une proposition à partir d'une recommandation
 *  de cascade. Le front ne fait que transmettre ce que le moteur a calculé. */
export function creerProposition(
  recommandation: Recommandation,
  magasinDemandeur: string,
  utilisateur: string,
  commentaire?: string,
): Promise<Validation> {
  if (USE_MOCKS) {
    return attend(
      mocks.postValidation({
        id: recommandation.reference ?? "demande",
        action: "valider",
        utilisateur,
      }),
    );
  }
  const source =
    recommandation.source === "TRANSFERT"
      ? `Transfert ${recommandation.magasinCedant ?? "—"} → ${magasinDemandeur}`
      : recommandation.source === "ACHAT_FOURNISSEUR"
        ? `Achat ${recommandation.fournisseur ?? "—"}`
        : `Stock local ${magasinDemandeur}`;
  return apiPost<PropositionApi & { dateDonnees: string }>("api/validations", {
    type: recommandation.source === "ACHAT_FOURNISSEUR" ? "achat" : "transfert",
    cible: source,
    idPiece: recommandation.reference ?? null,
    quantite: recommandation.quantite,
    utilisateur,
    commentaire: commentaire ?? null,
    coutEstime:
      typeof recommandation.coutTotalEuros === "number" ? recommandation.coutTotalEuros : null,
    delaiJours: typeof recommandation.delaiJours === "number" ? recommandation.delaiJours : null,
    recommandation,
  }).then(versProposition).then(signalerValidations);
}

/** Événement émis après toute création ou décision de proposition :
 *  le compteur de la barre latérale se recharge en l'écoutant. */
export const EVENEMENT_VALIDATIONS = "validations-modifiees";
function signalerValidations<T>(v: T): T {
  window.dispatchEvent(new Event(EVENEMENT_VALIDATIONS));
  return v;
}

/** POST /api/validations — consigne la redistribution d'un stock dormant comme
 *  proposition de transfert, à décider dans Contrôle (rien n'est exécuté ici). */
export function creerPropositionRedistribution(d: Dormant, utilisateur: string): Promise<Validation> {
  const r = d.redistribution!;
  return apiPost<PropositionApi & { dateDonnees: string }>("api/validations", {
    type: "transfert",
    cible: `Transfert ${d.magasin} → ${r.magasinCible}`,
    idPiece: d.reference,
    quantite: r.quantite ?? d.quantite,
    utilisateur,
    commentaire: "Redistribution d'un stock dormant",
    coutEstime: typeof r.coutTransfertEuro === "number" ? r.coutTransfertEuro : null,
    delaiJours: typeof r.delaiJours === "number" ? r.delaiJours : null,
  }).then(versProposition).then(signalerValidations);
}

/** POST /api/validations/decision — l'acte humain (F7) : valider ou refuser. */
export function postValidation(requete: RequeteValidation): Promise<Validation> {
  if (USE_MOCKS) return attend(mocks.postValidation(requete));
  return apiPost<PropositionApi & { dateDonnees: string }>("api/validations/decision", {
    id: Number(requete.id),
    statut: requete.action === "refuser" ? "refusee" : "validee",
    utilisateur: requete.utilisateur,
    ...(requete.commentaire ? { commentaire: requete.commentaire } : {}),
  }).then(versProposition).then(signalerValidations);
}

/** POST /api/receptions — double réception : contrôle physique + ligne rapprochée. */
export function postReception(requete: RequeteReception): Promise<Reception> {
  return USE_MOCKS
    ? attend(mocks.postReception(requete))
    : apiPost<Reception>("api/receptions", requete);
}

/** POST /api/assistant — question en français courant, réponse sourcée (§7).
 *  Le magasin du périmètre est transmis pour cadrer le calcul ; la réponse
 *  structurée (titre, chiffres, calcul, sources, date) vient telle quelle de
 *  l'API, avec sa provenance (LLM Oreus ou repli local). */
export function postAssistant(requete: AssistantRequete): Promise<AssistantReponse> {
  if (USE_MOCKS) return attend(mocks.getAssistantReponse(requete.question));
  return apiPost<AssistantApi>("api/assistant", {
    question: requete.question,
    ...(requete.magasin ? { magasin: requete.magasin } : {}),
  }).then((r) => ({
    reponse: r.reponse,
    ...(r.titre ? { titre: r.titre } : {}),
    chiffres: (r.chiffres ?? []).map((c) => `${c.libelle} : ${c.valeur}`),
    sources: r.sources ?? [],
    dateDonnees: r.dateDonnees,
    calculs: r.calcul ?? [],
    ...(r.refus ? { horsPerimetre: true } : {}),
    ...(r.iaUtilisee !== undefined ? { iaUtilisee: r.iaUtilisee } : {}),
    ...(r.iaCible ? { iaCible: r.iaCible } : {}),
    ...(r.iaRaisonRepli !== undefined ? { iaRaisonRepli: r.iaRaisonRepli } : {}),
  }));
}

/* ===== Recherche de pièce (écran Cascade) ===== */

export type { EtatDepotApi };

export interface RechercheReponse {
  dateDonnees: string;
  resultats: Array<{
    idPiece: string;
    designation: string;
    categorie: string;
    score: number;
    equivalentes: Array<{ idPiece: string; justification: string }>;
  }>;
}

/** GET /api/recherche?q= — pièces dont la désignation ou la référence matche. */
export function rechercherPieces(q: string): Promise<RechercheReponse> {
  return apiGet<RechercheReponse>("api/recherche", { q });
}

/* ===== Validation du dépôt CSV (onglet Contrôle) ===== */

/** GET /api/donnees/validation — état complet du dépôt avant import. */
export function getValidationDepot(): Promise<EtatDepotApi> {
  return apiGet<EtatDepotApi>("api/donnees/validation");
}

/** POST /api/donnees/corrections — consigne une correction dans le journal. */
export function corrigerLigne(corps: {
  fichier: string;
  ligne: number;
  champ: string;
  nouvelleValeur: string | null;
  motif: string;
  auteur: string;
}): Promise<{ correction: EtatDepotApi["corrections"][number]; etat: EtatDepotApi }> {
  return apiPost("api/donnees/corrections", corps);
}

/** DELETE /api/donnees/corrections/:id — retire une correction du journal. */
export function retirerCorrection(
  id: string,
): Promise<{ retiree: boolean; etat: EtatDepotApi }> {
  return apiDelete(`api/donnees/corrections/${encodeURIComponent(id)}`);
}

/** POST /api/donnees/reinjecter — revalide le lot corrigé et l'importe. */
export function reinjecterLot(): Promise<{
  corrige: boolean;
  resume: Record<string, unknown>;
  etat: EtatDepotApi;
}> {
  return apiPost("api/donnees/reinjecter", {});
}
