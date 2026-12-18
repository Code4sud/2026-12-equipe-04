/** Configuration de l'API STOCK-IA.
 *  - `VITE_API_URL` : URL de base du backend. Vide = même origine (l'ingress
 *    nginx relaie /api vers l'API, et Vite le fait en développement).
 *  - `VITE_USE_MOCKS=true` : données fictives de `src/api/mocks/` (maquette
 *    hors ligne). Par défaut, le front parle à l'API réelle. */
export const API_URL: string = import.meta.env.VITE_API_URL ?? "";

export const USE_MOCKS: boolean =
  (import.meta.env.VITE_USE_MOCKS ?? "false") === "true";
