import { useEffect, useMemo, useState } from "react";
import {
  AlertsPanel,
  Badge,
  Card,
  DataTable,
  KpiCard,
  SegmentedControl,
  type Column,
} from "../ui";
import { getAlertes, getQualite, getSynthese, getValidations } from "../api";
import { usePerimetre } from "../layout/PerimetreSelect";
import { formatEuro, formatNombre } from "../domain/format";
import type {
  LigneMagasinSynthese,
  ReponseAlertes,
  ReponseQualite,
  ReponseValidations,
  SyntheseDashboard,
} from "../domain/types";

type FiltreCategorie = "Toutes" | "AUTO" | "MOTO";

/** Tableau de bord consolidé (route `/`, wireframe `docs/wireframes/Main.html`).
 *  SANS panneau assistant sur cet écran. Les valeurs affichées proviennent de
 *  l'API (mode maquette : `src/api/mocks/`), jamais calculées ni saisies en dur. */
export function Dashboard() {
  const { perimetre } = usePerimetre();
  const [alertes, setAlertes] = useState<ReponseAlertes | null>(null);
  const [qualite, setQualite] = useState<ReponseQualite | null>(null);
  const [validations, setValidations] = useState<ReponseValidations | null>(null);
  const [synthese, setSynthese] = useState<SyntheseDashboard | null>(null);
  const [filtre, setFiltre] = useState<FiltreCategorie>("Toutes");

  useEffect(() => {
    const magasin = perimetre === "Tous les magasins" ? undefined : perimetre;
    void getAlertes(magasin).then(setAlertes).catch(() => void 0);
    void getQualite().then(setQualite).catch(() => void 0);
    void getValidations().then(setValidations).catch(() => void 0);
    void getSynthese(magasin).then(setSynthese).catch(() => void 0);
  }, [perimetre]);

  const alertesFiltrees = useMemo(() => {
    const liste = alertes?.alertes ?? [];
    return filtre === "Toutes"
      ? liste
      : liste.filter((a) => a.categorie === undefined || a.categorie === filtre);
  }, [alertes, filtre]);

  const aValider = (validations?.validations ?? []).filter(
    (v) => v.statut === "proposee",
  ).length;

  return (
    <>
      <div className="pageHead">
        <div>
          <h1>Tableau de bord consolidé</h1>
          <p className="muted pageSubtitle">
            3 magasins pilotes · sources : stocks_magasins.csv, mouvements_stocks.csv ·
            période de référence : 12 derniers mois
          </p>
        </div>
        <a className="btn btn-primary" href="#/cascade">
          Nouvelle demande
        </a>
      </div>

      <div className="kpiRowGrid">
        <KpiCard
          label="Références suivies"
          value={formatNombre(synthese?.nbReferencesSuivies ?? 0)}
          foot={`AUTO ${formatNombre(synthese?.nbReferencesAuto ?? 0)} · MOTO ${formatNombre(synthese?.nbReferencesMoto ?? 0)}`}
        />
        <KpiCard
          label="Alertes de rupture"
          value={formatNombre(alertes?.alertes.length ?? 0)}
          badges={
            <>
              <Badge tone="error">Critique {alertes?.alertes.filter((a) => a.criticite === "critique").length ?? 0}</Badge>
              <Badge tone="warning">Élevé {alertes?.alertes.filter((a) => a.criticite === "elevee").length ?? 0}</Badge>
              <Badge tone="neutral">Modéré {alertes?.alertes.filter((a) => a.criticite === "moderee").length ?? 0}</Badge>
            </>
          }
        />
        <KpiCard
          label="Valeur dormante > 12 mois"
          value={formatEuro(synthese?.valeurDormanteEuro ?? 0, { decimales: 0 })}
          foot={`PMP × quantité · ${formatNombre(synthese?.nbReferencesDormantes ?? 0)} références`}
        />
        <KpiCard
          label="À valider"
          value={formatNombre(aValider)}
          foot="propositions au statut « proposée »"
        />
      </div>

      <div className="splitRow">
        <div className="span7">
          <AlertsPanel
            alertes={alertesFiltrees}
            headerRight={
              <SegmentedControl<FiltreCategorie>
                ariaLabel="Catégorie"
                value={filtre}
                onChange={setFiltre}
                options={[
                  { value: "Toutes", label: "Toutes" },
                  { value: "AUTO", label: "AUTO" },
                  { value: "MOTO", label: "MOTO" },
                ]}
              />
            }
            footer={
              <>
                <span>
                  Couverture = stock disponible ÷ conso. moyenne/jour · alerte si
                  couverture &lt; délai fournisseur
                </span>
                <a href="#/controle">voir toutes ({alertes?.alertes.length ?? 0})</a>
              </>
            }
          />
        </div>

        <div className="span5">
          <Card padding0 title="Par magasin">
            <DataTable
              columns={COLONNES_MAGASINS}
              rows={synthese?.parMagasin ?? []}
              rowKey={(m) => m.idMagasin}
            />
          </Card>

          {qualite && (
            <Card
              title="Qualité des données"
              headerRight={<Badge tone="warning">{qualite.nbAnomalies} anomalies</Badge>}
            >
              <ul className="stack qualList">
                <li>{qualite.anomalies.filter((a) => /négatif/i.test(a.famille)).length} stocks négatifs exclus des calculs</li>
                <li>{qualite.anomalies.find((a) => /libellé/i.test(a.famille))?.impact ?? "libellés rapprochés"} (« Plaq. AV » → …)</li>
                <li>{qualite.anomalies.find((a) => /orpheline/i.test(a.famille))?.impact ?? "références orphelines"}</li>
              </ul>
              <a href="#/controle" className="linkAction">
                Ouvrir le rapport
              </a>
            </Card>
          )}

          <Card title="Économies estimées">
            <div className="economyValue num">
              {formatEuro(synthese?.economiesEstimeesEuro ?? 0)}
            </div>
            <div className="muted economyNote">
              transferts validés vs achat neuf, coût de transfert déduit
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

const COLONNES_MAGASINS: ReadonlyArray<Column<LigneMagasinSynthese>> = [
  {
    id: "magasin",
    header: "Magasin",
    width: "28%",
    cell: (m) => <strong>{m.idMagasin}</strong>,
  },
  {
    id: "valeur",
    header: "Valeur stock",
    width: "24%",
    cell: (m) => formatEuro(m.valeurStockEuro),
    numeric: true,
  },
  {
    id: "alertes",
    header: "Alertes",
    width: "20%",
    cell: (m) => formatNombre(m.nbAlertes),
    numeric: true,
  },
  {
    id: "dormant",
    header: "Dormant",
    width: "28%",
    cell: (m) => formatEuro(m.valeurDormanteEuro),
    numeric: true,
  },
];
