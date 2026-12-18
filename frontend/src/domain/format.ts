import type { NonCalculable } from "./types";

/**
 * Formatage (et formatage UNIQUEMENT) : montants €, dates JJ/MM/AAAA, jours.
 * Aucun calcul métier ici. Les valeurs « non calculable : … » de l'API sont
 * affichées telles quelles, jamais remplacées par 0, NaN ou vide.
 */

const LOCALE = "fr-FR";

export function formatEuro(
  valeur: number | NonCalculable | undefined,
  options?: { decimales?: number },
): string {
  if (valeur === undefined) return nonCalculable("valeur absente");
  if (typeof valeur === "string") return valeur;
  return (
    valeur.toLocaleString(LOCALE, {
      minimumFractionDigits: options?.decimales ?? 2,
      maximumFractionDigits: options?.decimales ?? 2,
    }) + " €"
  );
}

export function formatNombre(
  valeur: number | NonCalculable | undefined,
  options?: { decimales?: number },
): string {
  if (valeur === undefined) return nonCalculable("valeur absente");
  if (typeof valeur === "string") return valeur;
  return valeur.toLocaleString(LOCALE, {
    minimumFractionDigits: options?.decimales,
    maximumFractionDigits: options?.decimales,
  });
}

export function formatJours(
  valeur: number | NonCalculable | undefined,
): string {
  if (valeur === undefined) return nonCalculable("valeur absente");
  if (typeof valeur === "string") return valeur;
  return `${formatNombre(valeur, { decimales: valeur % 1 === 0 ? 0 : 1 })} j`;
}

export function formatMois(
  valeur: number | NonCalculable | undefined,
): string {
  if (valeur === undefined) return nonCalculable("valeur absente");
  if (typeof valeur === "string") return valeur;
  return `${formatNombre(valeur)} mois`;
}

/** Date API (AAAA-MM-JJ ou ISO) → JJ/MM/AAAA (format des wireframes). */
export function formatDate(iso: string | undefined): string {
  if (!iso) return nonCalculable("date absente");
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(LOCALE, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** Date + heure pour le journal des validations (« JJ/MM HH:MM »). */
export function formatDateTime(iso: string | undefined): string {
  if (!iso) return nonCalculable("date absente");
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(LOCALE, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Valeur non calculable : affichée « - » partout (jamais NaN, 0 ni vide — §5.2).
 *  Le motif reste dans les appels pour la lisibilité du code, il n'est plus affiché. */
export function nonCalculable(_motif: string): NonCalculable {
  return "-";
}

export function estNonCalculable(
  valeur: number | NonCalculable | undefined,
): boolean {
  return typeof valeur === "string";
}
