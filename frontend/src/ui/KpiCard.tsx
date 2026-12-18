import type { ReactNode } from "react";

/** Carte KPI : libellé 12,5 px, chiffre 28 px gras en chiffres tabulaires,
 *  note de bas de page 12 px. Aucun calcul ici : la valeur vient de l'API. */
export function KpiCard({
  label,
  value,
  foot,
  badges,
}: {
  label: ReactNode;
  /** Valeur déjà formatée côté API ou par domain/formatage. */
  value: ReactNode;
  foot?: ReactNode;
  badges?: ReactNode;
}) {
  return (
    <div className="kpi">
      <div className="kpiLabel">{label}</div>
      <div className="kpiValue num">{value}</div>
      {badges && <div className="kpiBadges">{badges}</div>}
      {foot !== undefined && <div className="kpiFoot">{foot}</div>}
    </div>
  );
}
