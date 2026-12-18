import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  DataTable,
  QualityReport,
  Tabs,
  ValidationDialog,
  notifier,
  type Column,
  type TabItem,
} from "../ui";
import {
  getQualite,
  getValidations,
  postValidation,
  postReception,
} from "../api";
import { DepotValidation } from "../ui/DepotValidation";
import { useAssistant } from "../layout/AssistantContext";
import { formatDateTime, formatEuro, formatNombre } from "../domain/format";
import type {
  Reception,
  ReponseQualite,
  ReponseValidations,
  StatutValidation,
  Validation,
} from "../domain/types";

type Onglet = "attente" | "journal" | "receptions" | "qualite" | "depot";

/** Validations et qualité des données (route `/controle`,
 *  wireframe `docs/wireframes/Controle.html`).
 *  Seuls les boutons de ValidationDialog déclenchent `POST /api/validations`
 *  (F7 : Valider · Modifier puis valider · Refuser, aucune action automatique). */
export function Controle() {
  const { setContextLabel } = useAssistant();
  const [onglet, setOnglet] = useState<Onglet>("attente");
  const [validations, setValidations] = useState<ReponseValidations | null>(null);
  const [qualite, setQualite] = useState<ReponseQualite | null>(null);
  const [statuts, setStatuts] = useState<Record<string, StatutValidation>>({});
  const [coches, setCoches] = useState<[boolean, boolean]>([false, false]);
  const [reception, setReception] = useState<Reception | null>(null);
  const [enReception, setEnReception] = useState(false);

  async function confirmerReception() {
    setEnReception(true);
    try {
      setReception(
        await postReception({
          commande: "0247",
          controlePhysique: coches[0],
          ligneRapprochee: coches[1],
          utilisateur: "Utilisateur courant",
        }),
      );
      notifier("Réception de la commande 0247 confirmée.");
    } catch {
      notifier("La réception n'a pas pu être enregistrée. Réessayez.", "error");
    } finally {
      setEnReception(false);
    }
  }

  const recharger = useCallback(() => {
    void getValidations().then(setValidations).catch(() => void 0);
    void getQualite().then(setQualite).catch(() => void 0);
  }, []);

  useEffect(recharger, [recharger]);

  // Pastille de contexte de l'assistant : elle suit l'onglet actif. Sans cette
  // dépendance, le contexte restait figé sur « @ Propositions en attente »
  // même après un changement d'onglet.
  useEffect(() => {
    const libelles: Record<Onglet, string> = {
      attente: "@ Propositions en attente",
      journal: "@ Journal des validations",
      receptions: "@ Réceptions · commande 0247",
      qualite: "@ Rapport qualité des données",
      depot: "@ Validation du dépôt",
    };
    setContextLabel(libelles[onglet]);
  }, [onglet, setContextLabel]);

  const liste = validations?.validations ?? [];

  const proposées = useMemo(() => {
    const enAttente = liste.filter((v) => v.statut === "proposee");
    return enAttente.length;
  }, [liste]);

  const lignes = useMemo(
    () => (onglet === "journal" ? liste : liste.filter((v) => v.statut === "proposee")),
    [liste, onglet],
  );

  const decision = useCallback(
    async (v: Validation, action: "valider" | "refuser" | "modifier", quantite?: number, commentaire?: string) => {
      try {
        await postValidation({
          id: v.id,
          action,
          quantite,
          commentaire,
          source: v.source,
          utilisateur: "Utilisateur courant",
        });
        setStatuts((s) => ({
          ...s,
          [v.id]: action === "refuser" ? "refusee" : "validee",
        }));
        recharger();
        const ref = ` : ${v.reference}`;
        notifier(
          action === "refuser"
            ? `Proposition refusée${ref}.`
            : action === "modifier"
              ? `Proposition validée avec ${quantite} unités${ref}.`
              : `Proposition validée${ref}.`,
        );
      } catch {
        notifier("La décision n'a pas pu être enregistrée. Réessayez.", "error");
      }
    },
    [recharger],
  );

  const colonnes: ReadonlyArray<Column<Validation>> = [
    {
      id: "type",
      header: "Type",
      width: "9%",
      cell: (v) => (v.type === "transfert" ? "Transfert" : "Achat"),
    },
    {
      id: "reference",
      header: "Référence",
      width: "12%",
      cell: (v) => <span className="mono">{v.reference}</span>,
    },
    {
      id: "quantite",
      header: "Qté",
      width: "5%",
      cell: (v) => formatNombre(v.quantite),
      numeric: true,
    },
    {
      id: "source",
      header: "Source → cible",
      width: "15%",
      cell: (v) => v.source,
    },
    {
      id: "cout",
      header: "Coût",
      width: "9%",
      cell: (v) => formatEuro(v.coutEuro),
      numeric: true,
    },
    {
      id: "origine",
      header: "Origine",
      width: "10%",
      cell: (v) => v.origine,
    },
    {
      id: "statut",
      header: "Statut",
      width: "10%",
      cell: (v) => {
        const s = statuts[v.id] ?? v.statut;
        return (
          <Badge
            tone={s === "validee" ? "success" : s === "refusee" ? "error" : "info"}
          >
            {s === "validee" ? "Validée" : s === "refusee" ? "Refusée" : "Proposée"}
          </Badge>
        );
      },
    },
    {
      id: "decision",
      header: "Décision",
      width: "30%",
      cell: (v) => {
        const s = statuts[v.id] ?? v.statut;
        return s === "proposee" ? (
          <ValidationDialog
            recommandation={{
              niveau: v.type === "transfert" ? 2 : 3,
              source: v.type === "transfert" ? "TRANSFERT" : "ACHAT_FOURNISSEUR",
              magasinCedant: v.type === "transfert" ? v.source : undefined,
              fournisseur: v.type === "transfert" ? undefined : v.source,
              reference: v.reference,
              quantite: v.quantite,
              coutTotalEuros: v.coutEuro,
              delaiJours: 1,
              statut: "proposee",
            }}
            statut="proposee"
            compact
            onValider={() => void decision(v, "valider")}
            onModifierValider={(q, c) => void decision(v, "modifier", q, c)}
            onRefuser={() => void decision(v, "refuser")}
          />
        ) : (
          <span className="muted" style={{ fontSize: "var(--fs-caption)" }}>
            par {v.utilisateur ?? "utilisateur"} ·{" "}
            {formatDateTime(v.date)}
          </span>
        );
      },
    },
  ];

  const onglets: ReadonlyArray<TabItem> = [
    { id: "attente", label: "Propositions en attente", count: proposées },
    { id: "journal", label: "Journal des validations" },
    { id: "receptions", label: "Réceptions" },
    { id: "qualite", label: "Rapport qualité" },
    { id: "depot", label: "Validation du dépôt" },
  ];

  return (
    <>
      <h1>Validations et qualité des données</h1>

      <Tabs
        ariaLabel="Sections des validations"
        items={onglets}
        activeId={onglet}
        onChange={(id) => setOnglet(id as Onglet)}
      />

      {(onglet === "attente" || onglet === "journal") && (
        <Card padding0>
          <DataTable
            columns={colonnes}
            rows={lignes}
            rowKey={(v) => v.id}
            minWidth="760px"
            footer={
              <span>
                Aucune commande ni aucun ordre de transfert n'est émis sans une
                ligne « validée ». Chaque décision est journalisée : qui, quand,
                quoi.
              </span>
            }
          />
        </Card>
      )}

      {onglet === "receptions" && (
        <div className="stack">
          <Card title="Double réception · commande 0247">
            <p className="muted receIntro">
              La réception n'est confirmée qu'une fois les deux contrôles faits.
            </p>
            <div className="stack">
              <label className="checkRow">
                <input
                  type="checkbox"
                  checked={coches[0]}
                  disabled={reception !== null}
                  onChange={(e) => setCoches([e.target.checked, coches[1]])}
                />
                Contrôle physique de la palette constaté
              </label>
              <label className="checkRow">
                <input
                  type="checkbox"
                  checked={coches[1]}
                  disabled={reception !== null}
                  onChange={(e) => setCoches([coches[0], e.target.checked])}
                />
                Ligne de commande rapprochée (4 / 6 articles)
              </label>
            </div>
            {reception ? (
              <p className="successText receConfirm" role="status">
                ✓ Réception confirmée par {reception.utilisateur} le {formatDateTime(reception.date)}.
              </p>
            ) : (
              <Button
                variant="primary"
                disabled={!coches[0] || !coches[1] || enReception}
                className="receConfirm"
                onClick={() => void confirmerReception()}
              >
                Confirmer la réception
              </Button>
            )}
          </Card>

          {qualite && (
            <div className="receCol">
              <QualityReport qualite={qualite} />
            </div>
          )}
        </div>
      )}

      {onglet === "qualite" && qualite && <QualityReport qualite={qualite} />}

      {onglet === "depot" && <DepotValidation />}
    </>
  );
}
