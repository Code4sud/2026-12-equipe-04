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
import { postAssistant } from "../api";
import type { AssistantReponse } from "../domain/types";

export async function envoyerQuestion(
  question: string,
  contexte?: string,
  magasin?: string,
): Promise<AssistantReponse> {
  return postAssistant({
    question,
    ...(contexte ? { contexte } : {}),
    ...(magasin ? { magasin } : {}),
  });
}
