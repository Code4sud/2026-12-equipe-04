import type { ReactNode } from "react";

/** Carte de la charte : fond surface, contour 1 px, radius 12 px, zéro ombre.
 *  En-tête optionnel (titre 16 px gras) séparé par un filet. */
export function Card({
  title,
  subtitle,
  headerRight,
  padding0 = false,
  className = "",
  id,
  children,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  headerRight?: ReactNode;
  /** Supprime le padding interne (carte à tableau encadré, ou en-tête seul). */
  padding0?: boolean;
  className?: string;
  /** Ancre de page (ex. « Voir le classement » → #niveau3). */
  id?: string;
  children: ReactNode;
}) {
  const hasHeader = title !== undefined || headerRight !== undefined;
  return (
    <section
      id={id}
      className={`card${padding0 ? " card-flush" : ""}${className ? ` ${className}` : ""}`}
    >
      {hasHeader && (
        <div className="cardHead">
          <div>
            {title !== undefined && <h2 className="cardTitle">{title}</h2>}
            {subtitle !== undefined && <div className="cardSub">{subtitle}</div>}
          </div>
          {headerRight}
        </div>
      )}
      <div className="cardBody">{children}</div>
    </section>
  );
}
