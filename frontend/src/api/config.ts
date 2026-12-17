/** Configuration de l'API STOCK-IA.
 *  - `VITE_API_URL` : URL de base du backend (défaut `http://localhost:3000`).
 *  - `VITE_USE_MOCKS=true` : les appels API renvoient des données fictives typées
 *    depuis `src/api/mocks/`, le backend n'étant pas encore prêt (§6.2). */
export const API_URL: string =
  import.meta.env.VITE_API_URL ?? "http://localhost:3000";

export const USE_MOCKS: boolean =
  (import.meta.env.VITE_USE_MOCKS ?? "true") === "true";
