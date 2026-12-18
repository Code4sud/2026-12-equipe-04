import type { ReactNode } from "react";
import { Badge } from "./Badge";
import { Card } from "./Card";
import { DataTable, type Column } from "./DataTable";
import { formatJours } from "../domain/format";
import type { Alerte, CriticiteAlerte } from "../domain/types";

const CRITICITES: Record<
  CriticiteAlerte,
  { tone: "error" | "warning" | "neutral"; label: string }
> = {
  critique: { tone: "error", label: "Critique" },
  elevee: { tone: "warning", label: "Élevé" },
  moderee: { tone: "neutral", label: "Modéré" },
};

/** Panneau « Alertes prioritaires de rupture » (wireframe Main).
 *  Le front affiche ce que l'API renvoie, y compris les valeurs
 *  « non calculable : … », et ne calcule rien. */
export function AlertsPanel({
  alertes,
  titre = "Alertes prioritaires de rupture",
  subtitle,
  headerRight,
  footer,
}: {
  alertes: Alerte[];
  titre?: string;
  subtitle?: ReactNode;
  headerRight?: ReactNode;
  footer?: ReactNode;
}) {
  const colonnes: ReadonlyArray<Column<Alerte>> = [
    {
      id: "criticite",
      header: "Criticité",
      width: "11%",
      cell: (a) => (
        <Badge tone={CRITICITES[a.criticite].tone}>
          {CRITICITES[a.criticite].label}
        </Badge>
      ),
    },
    {
      id: "reference",
      header: "Référence",
      width: "14%",
      cell: (a) => <span className="mono">{a.reference}</span>,
    },
    {
      id: "designation",
      header: "Désignation",
      width: "22%",
      cell: (a) => a.designation,
    },
    { id: "magasin", header: "Magasin", width: "9%", cell: (a) => a.magasin },
    {
      id: "couverture",
      header: "Couverture",
      width: "12%",
      cell: (a) => formatJours(a.couvertureRestanteJours),
      numeric: true,
    },
    {
      id: "delai",
      header: "Délai four.",
      width: "11%",
      cell: (a) => formatJours(a.delaiFournisseurJours),
      numeric: true,
    },
    {
      id: "action",
      header: "Action suggérée",
      width: "21%",
      cell: (a) =>
        a.actionSuggeree.includes("Transfert") ||
        a.actionSuggeree.includes("Pré-commande") ? (
          <a href="#/cascade">{a.actionSuggeree}</a>
        ) : (
          a.actionSuggeree
        ),
    },
  ];

  return (
    <Card padding0 title={titre} subtitle={subtitle} headerRight={headerRight}>
      <DataTable
        columns={colonnes}
        rows={alertes}
        rowKey={(a) => a.id}
        minWidth="640px"
        emptyLabel="Aucune alerte pour ce périmètre et ce filtre."
        detail={{
          libelle: "Afficher le calcul et les sources",
          contenu: (a) => (
            <div className="row top alertDetail">
              <ul className="mono calculList">
                {a.calculs.length > 0
                  ? a.calculs.map((c, i) => <li key={i}>{c}</li>)
                  : <li>Aucun calcul renvoyé par l'API.</li>}
              </ul>
              <ul className="srcList">
                {a.sources.map((s, i) => (
                  <li key={i}>
                    {s.fichier}
                    {s.lignes.length > 0 ? ` · l. ${s.lignes.join(", ")}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ),
        }}
        footer={footer}
      />
    </Card>
  );
}
