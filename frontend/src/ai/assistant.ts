/**
 * Interface isolée vers la plateforme IA (§7.3 de la spécification).
 *
 * Le LLM est un routeur et un rédacteur, jamais un calculateur : la question
 * part vers `POST /api/assistant`, qui appelle des fonctions de calcul
 * déterministes et renvoie une réponse structurée
 * { reponse, chiffres, calcul, sources, dateDonnees } (§7.2).
 * Ce fichier ne contient AUCUN calcul.
 *
 * Isolé volontairement dans `ai/assistant.ts` : changer de fournisseur IA ne
 * touche pas le reste de l'interface (réversibilité exigée par la PSSI).
 */
import { apiPost } from "../api/client";
import { USE_MOCKS } from "../api/config";
import * as mocks from "../api/mocks";
import type { AssistantReponse } from "../domain/types";

export async function envoyerQuestion(
  question: string,
  contexte?: string,
): Promise<AssistantReponse> {
  if (USE_MOCKS) {
    return mocks.getAssistantReponse(question);
  }
  return apiPost<AssistantReponse>("api/assistant", { question, contexte });
}
