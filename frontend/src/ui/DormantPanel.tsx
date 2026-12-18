import { DataTable, type Column } from "./DataTable";
import { SegmentedControl } from "./SegmentedControl";
import {
  formatEuro,
  formatJours,
  formatMois,
  formatNombre,
} from "../domain/format";
import type { Dormant } from "../domain/types";
import { useNavigate } from "react-router-dom";
import { creerPropositionRedistribution } from "../api";
import { notifier } from "./Toaster";

export type SeuilDormance = "6 mois" | "12 mois" | "24 mois";

/** Panneau « Stocks dormants » (wireframe Pilotage, F4.2) : valeur immobilisée,
 *  ancienneté de la dormance, redistribution proposée avec coût, délai et
 *  économie évitée. Aucun calcul côté front. */
export function DormantPanel({
  dormants,
  valeurTotaleEuro,
  seuilMois,
  onSeuilChange,
}: {
  dormants: Dormant[];
  valeurTotaleEuro: number | string;
  seuilMois: SeuilDormance;
  onSeuilChange: (seuil: SeuilDormance) => void;
}) {
  const navigate = useNavigate();
  const colonnes: ReadonlyArray<Column<Dormant>> = [
    {
      id: "reference",
      header: "Référence",
      width: "14%",
      cell: (d) => <span className="mono">{d.reference}</span>,
    },
    {
      id: "designation",
      header: "Désignation",
      width: "21%",
      cell: (d) => d.designation,
    },
    {
      id: "quantite",
      header: "Qté",
      width: "8%",
      cell: (d) => formatNombre(d.quantite),
      numeric: true,
    },
    {
      id: "valeur",
      header: "Valeur",
      width: "12%",
      cell: (d) => formatEuro(d.valeurEuro),
      numeric: true,
    },
    { id: "dormance", header: "Sans sortie", width: "11%", cell: (d) => formatMois(d.moisSansSortie), numeric: true },
    {
      id: "redistribution",
      header: "Redistribution proposée",
      width: "22%",
      cell: (d) =>
        d.redistribution ? (
          <>
            → {d.redistribution.magasinCible} ·{" "}
            {formatEuro(d.redistribution.coutTransfertEuro)} ·{" "}
            {formatJours(d.redistribution.delaiJours)}
            <br />
            <span className="successText">
              évite {formatEuro(d.redistribution.economieEviteeEuro)} d'achat
            </span>
          </>
        ) : (
          <span className="muted">
            {d.detailRedistribution ?? "Aucun magasin demandeur"}
          </span>
        ),
    },
    {
      id: "action",
      header: "Action",
      width: "12%",
      cell: (d) =>
        d.redistribution ? (
          // Consigne la redistribution comme proposition, puis l'ouvre dans Contrôle pour décision.
          <button
            type="button"
            className="btn btn-secondary"
            aria-label={`Examiner la redistribution de ${d.reference} dans les validations`}
            onClick={() =>
              void creerPropositionRedistribution(d, "Gestionnaire central")
                .then(() => navigate("/controle"))
                .catch(() => notifier("La proposition de transfert n'a pas pu être créée.", "error"))
            }
          >
            Examiner
          </button>
        ) : null,
    },
  ];

  return (
    <section className="card card-flush">
      <div className="cardHead">
        <div>
          <h2 className="cardTitle">Stocks dormants</h2>
          <div className="cardSub">
            Valeur immobilisée totale :{" "}
            <strong>{formatEuro(valeurTotaleEuro)}</strong> · PMP × quantité
          </div>
        </div>
        <SegmentedControl<SeuilDormance>
          ariaLabel="Seuil de dormance"
          value={seuilMois}
          onChange={onSeuilChange}
          options={[
            { value: "6 mois", label: "6 mois" },
            { value: "12 mois", label: "12 mois" },
            { value: "24 mois", label: "24 mois" },
          ]}
        />
      </div>
      <DataTable
        columns={colonnes}
        rows={dormants}
        rowKey={(d, i) => `${d.reference}-${d.magasin}-${i}`}
        minWidth="620px"
        emptyLabel="Aucun stock dormant pour ce seuil et ce périmètre."
      />
    </section>
  );
}
