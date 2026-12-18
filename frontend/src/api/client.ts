import { API_URL } from "./config";

/** Client fetch typé du front.
 *  Une seule porte d'entrée HTTP pour toutes les ressources (`api/*.ts`).
 *  Aucun calcul métier, aucune transformation silencieuse : la réponse JSON est
 *  retournée telle quelle, typée par l'appelant (contrat §9.5). */

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

/** Construit l'URL d'appel. Sans `API_URL`, l'URL reste RELATIVE (« /api/… ») :
 *  même origine que le front, relayée par l'ingress (production) ou Vite (dev). */
function buildUrl(path: string, query?: Query): string {
  const base = API_URL.replace(/\/+$/, "");
  const url = new URL(
    path.replace(/^\//, ""),
    (base || window.location.origin) + "/",
  );
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return base ? url.toString() : url.pathname + url.search;
}

async function request<T>(
  path: string,
  init?: RequestInit,
  query?: Query,
): Promise<T> {
  const res = await fetch(buildUrl(path, query), {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  if (!res.ok) {
    const texte = await res.text().catch(() => "");
    throw new ApiError(res.status, texte || `Erreur HTTP ${res.status}`);
  }

  return (await res.json()) as T;
}

export function apiGet<T>(path: string, query?: Query): Promise<T> {
  return request<T>(path, undefined, query);
}

export function apiPost<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, { method: "POST", body: JSON.stringify(body) });
}

export function apiDelete<T>(path: string): Promise<T> {
  return request<T>(path, { method: "DELETE" });
}
