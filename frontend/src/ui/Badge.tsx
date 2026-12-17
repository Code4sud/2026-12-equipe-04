import type { ReactNode } from "react";

export type BadgeTone = "success" | "info" | "warning" | "error" | "neutral" | "primary";

/** Pastille de statut de la charte : arrondi pilule + point + libellé.
 *  Le libellé est TOUJOURS présent : jamais la couleur seule (RGAA). */
export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: BadgeTone;
  children: ReactNode;
}) {
  return <span className={`chip chip-${tone}`}>{children}</span>;
}
