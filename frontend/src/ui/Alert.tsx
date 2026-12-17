import type { ReactNode } from "react";

export type AlertTone = "info" | "warning" | "error" | "success";

/** Alerte de la charte : filet vertical à gauche, fond teinté, pas d'ombre.
 *  Le ton porte le sens, le texte le dit aussi (jamais la couleur seule). */
export function Alert({
  tone = "info",
  title,
  children,
}: {
  tone?: AlertTone;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={`alert alert-${tone}`}>
      <strong className="alertTitle">{title}</strong>
      {children !== undefined && <div className="alertText">{children}</div>}
    </div>
  );
}
