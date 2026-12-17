import type {
  AssistantReponse,
  AssistantRequete,
  Demande,
  Health,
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
import { apiGet, apiPost } from "./client";
import { USE_MOCKS } from "./config";
import * as mocks from "./mocks";

const attend = <T>(v: T): Promise<T> => Promise.resolve(v);

/** GET /api/health — état du service, date des données (header). */
export function getHealth(): Promise<Health> {
  return USE_MOCKS ? attend(mocks.health) : apiGet<Health>("api/health");
}

/** GET /api/referentiel — magasins, fournisseurs (formulaires, filtres). */
export function getReferentiel(): Promise<Referentiel> {
  return USE_MOCKS
    ? attend(mocks.referentiel)
    : apiGet<Referentiel>("api/referentiel");
}

/** GET /api/synthese?magasin= — indicateurs du tableau de bord (extension). */
export function getSynthese(magasin?: string): Promise<SyntheseDashboard> {
  return USE_MOCKS
    ? attend(mocks.synthese)
    : apiGet<SyntheseDashboard>("api/synthese", { magasin });
}

/** POST /api/cascade — { magasin, reference | vehicule, quantite }. */
export function postCascade(demande: Demande): Promise<ReponseCascade> {
  return USE_MOCKS
    ? attend(mocks.getCascadeReponse(demande))
    : apiPost<ReponseCascade>("api/cascade", demande);
}

/** GET /api/alertes?magasin= — ruptures classées par criticité. */
export function getAlertes(magasin?: string): Promise<ReponseAlertes> {
  return USE_MOCKS
    ? attend({ ...mocks.alertes, alertes: mocks.alertes.alertes.filter((a) => !magasin || a.magasin === magasin) })
    : apiGet<ReponseAlertes>("api/alertes", { magasin });
}

/** GET /api/dormants?seuilMois=12&magasin= — dormants et redistribution.
 *  Surstock (couverture > 18 mois, F4.2) : GET /api/dormants?surstock=true&magasin=. */
export function getDormants(
  seuil: number | "surstock",
  magasin?: string,
): Promise<ReponseDormants> {
  return USE_MOCKS
    ? attend(mocks.getDormants(seuil, magasin))
    : apiGet<ReponseDormants>(
        "api/dormants",
        seuil === "surstock" ? { surstock: "true", magasin } : { seuilMois: seuil, magasin },
      );
}

/** GET /api/previsions?magasin= — prévisions 1/3/6 mois + indice de fiabilité. */
export function getPrevisions(magasin?: string): Promise<ReponsePrevisions> {
  return USE_MOCKS
    ? attend({ ...mocks.previsions, previsions: mocks.previsions.previsions.filter((p) => !magasin || p.magasin === magasin) })
    : apiGet<ReponsePrevisions>("api/previsions", { magasin });
}

/** GET /api/qualite — rapport qualité des données. */
export function getQualite(): Promise<ReponseQualite> {
  return USE_MOCKS ? attend(mocks.qualite) : apiGet<ReponseQualite>("api/qualite");
}

/** GET /api/validations?statut= — journal des propositions et validations. */
export function getValidations(statut?: string): Promise<ReponseValidations> {
  return USE_MOCKS
    ? attend(mocks.getListeValidations(statut))
    : apiGet<ReponseValidations>("api/validations", { statut });
}

/** POST /api/validations — la SEULE action d'écriture du front (F7). */
export function postValidation(requete: RequeteValidation): Promise<Validation> {
  return USE_MOCKS
    ? attend(mocks.postValidation(requete))
    : apiPost<Validation>("api/validations", requete);
}

/** POST /api/receptions — double réception : contrôle physique + ligne rapprochée. */
export function postReception(requete: RequeteReception): Promise<Reception> {
  return USE_MOCKS
    ? attend(mocks.postReception(requete))
    : apiPost<Reception>("api/receptions", requete);
}

/** POST /api/assistant — question en français courant, réponse sourcée (§7). */
export function postAssistant(
  requete: AssistantRequete,
): Promise<AssistantReponse> {
  return USE_MOCKS
    ? attend(mocks.getAssistantReponse(requete.question))
    : apiPost<AssistantReponse>("api/assistant", requete);
}
