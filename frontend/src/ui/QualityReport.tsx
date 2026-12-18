import { Badge } from "./Badge";
import { Card } from "./Card";
import { DataTable, type Column } from "./DataTable";
import type { Anomalie, ReponseQualite } from "../domain/types";

/** Panneau « Rapport qualité des données » (wireframe Controle, F1).
 *  Chaque anomalie montre : famille, fichier · ligne, traitement, impact.
 *  Aucun nettoyage silencieux : l'API documente tout. */
export function QualityReport({ qualite }: { qualite: ReponseQualite }) {
  const colonnes: ReadonlyArray<Column<Anomalie>> = [
    {
      id: "famille",
      header: "Famille",
      width: "20%",
      cell: (a) => (
        <Badge
          tone={
            /négatif|orpheline/i.test(a.famille) ? "error" : "neutral"
          }
        >
          {a.famille}
        </Badge>
      ),
    },
    {
      id: "fichier",
      header: "Fichier · ligne",
      width: "22%",
      cell: (a) => (
        <span className="mono">
          {a.fichier} · l.{a.ligne}
        </span>
      ),
    },
    { id: "traitement", header: "Traitement", width: "30%", cell: (a) => a.traitement },
    { id: "impact", header: "Impact", width: "28%", cell: (a) => a.impact },
  ];

  return (
    <Card
      padding0
      title="Rapport qualité des données (aperçu)"
      headerRight={
        <Badge tone="warning">
          {qualite.nbAnomalies} anomalies · {qualite.nbLignesImpactees} lignes
        </Badge>
      }
    >
      <DataTable
        columns={colonnes}
        rows={qualite.anomalies}
        rowKey={(a, i) => `${a.famille}-${a.fichier}-${a.ligne}-${i}`}
        minWidth="620px"
      />
    </Card>
  );
}
