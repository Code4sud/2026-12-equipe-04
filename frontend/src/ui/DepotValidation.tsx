import { useCallback, useEffect, useState } from "react";
import { Badge } from "./Badge";
import { Card } from "./Card";
import { DataTable, type Column } from "./DataTable";
import { Button } from "./Button";
import { notifier } from "./Toaster";
import {
  corrigerLigne,
  getValidationDepot,
  reinjecterLot,
  retirerCorrection,
  type EtatDepotApi,
} from "../api";
import { formatDate } from "../domain/format";

type Constat = EtatDepotApi["rapport"]["constats"][number];

interface Brouillon {
  fichier: string;
  ligne: number;
  champ: string;
  valeur: string;
  motif: string;
}

/** Validation du dépôt CSV avant import (repris de l'implémentation
 *  frontend-temp) : état du dépôt, lignes rejetées corrigeables, journal des
 *  corrections, réinjection. Tout est écrit côté API ; le front ne calcule rien. */
export function DepotValidation() {
  const [etat, setEtat] = useState<EtatDepotApi | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null);

  const recharger = useCallback(() => {
    setEnCours(true);
    setErreur(null);
    getValidationDepot()
      .then(setEtat)
      .catch((e: unknown) => setErreur(e instanceof Error ? e.message : String(e)))
      .finally(() => setEnCours(false));
  }, []);

  useEffect(() => {
    recharger();
  }, [recharger]);

  async function enregistrerCorrection() {
    if (!brouillon || !brouillon.motif.trim() || !brouillon.valeur.trim()) return;
    setEnCours(true);
    setErreur(null);
    try {
      const r = await corrigerLigne({
        fichier: brouillon.fichier,
        ligne: brouillon.ligne,
        champ: brouillon.champ,
        nouvelleValeur: brouillon.valeur.trim(),
        motif: brouillon.motif.trim(),
        auteur: "console",
      });
      setEtat(r.etat);
      notifier(
        `Correction enregistrée : ${r.correction.ancienneValeur ?? "∅"} → ${r.correction.nouvelleValeur ?? "∅"}.`,
      );
      setBrouillon(null);
    } catch (e) {
      notifier(`Correction refusée : ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setEnCours(false);
    }
  }

  async function retirer(id: string) {
    setEnCours(true);
    try {
      const r = await retirerCorrection(id);
      setEtat(r.etat);
      notifier("Correction retirée du journal.");
    } catch (e) {
      notifier(`Retrait impossible : ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setEnCours(false);
    }
  }

  async function reinjecter() {
    setEnCours(true);
    try {
      const r = await reinjecterLot();
      setEtat(r.etat);
      const resume = r.resume as Record<string, unknown>;
      notifier(
        `Lot réinjecté${r.corrige ? " (corrigé)" : ""} : ${String(resume.stocks ?? "—")} stocks, ${String(resume.mouvements ?? "—")} mouvements, ${String(resume.pieces ?? "—")} pièces.`,
      );
    } catch (e) {
      notifier(`Réinjection refusée : ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setEnCours(false);
    }
  }

  if (erreur) {
    return (
      <Card title="Validation du dépôt">
        <p className="muted" style={{ margin: 0 }}>
          {erreur}
        </p>
        <div className="row" style={{ marginTop: "var(--space-3)" }}>
          <Button onClick={recharger}>Réessayer</Button>
        </div>
      </Card>
    );
  }

  if (!etat) {
    return (
      <Card title="Validation du dépôt">
        <p className="muted" style={{ margin: 0 }}>
          Lecture du dépôt CSV…
        </p>
      </Card>
    );
  }

  const resume = etat.rapport.resume;
  const bloque = resume.bloquants > 0;
  const avertissements = etat.rapport.constats.filter((c) => c.gravite === "AVERTISSEMENT");

  const colonnesFichiers: ReadonlyArray<Column<EtatDepotApi["rapport"]["fichiers"][number]>> = [
    {
      id: "fichier",
      header: "Fichier",
      width: "28%",
      cell: (f) => <span className="mono">{f.fichier}</span>,
    },
    {
      id: "present",
      header: "Présent",
      width: "12%",
      cell: (f) => (
        <Badge tone={f.present ? "success" : "error"}>{f.present ? "oui" : "absent"}</Badge>
      ),
    },
    {
      id: "lignes",
      header: "Lignes",
      width: "16%",
      cell: (f) => f.lignesDonnees.toLocaleString("fr-FR"),
      numeric: true,
    },
    {
      id: "octets",
      header: "Octets",
      width: "16%",
      cell: (f) => f.octets.toLocaleString("fr-FR"),
      numeric: true,
    },
    {
      id: "colonnes",
      header: "Colonnes manquantes",
      width: "28%",
      cell: (f) =>
        f.colonnesManquantes.length > 0 ? f.colonnesManquantes.join(", ") : "—",
    },
  ];

  const colonnesAvertissements: ReadonlyArray<Column<Constat>> = [
    {
      id: "fichier",
      header: "Fichier",
      width: "24%",
      cell: (c) => <span className="mono">{c.fichier}</span>,
    },
    {
      id: "ligne",
      header: "Ligne",
      width: "8%",
      cell: (c) => (c.ligne === null ? "—" : String(c.ligne)),
      numeric: true,
    },
    { id: "regle", header: "Règle", width: "10%", cell: (c) => <Badge tone="neutral">{c.regle}</Badge> },
    {
      id: "champ",
      header: "Champ",
      width: "14%",
      cell: (c) => <span className="mono">{c.champ ?? "—"}</span>,
    },
    { id: "message", header: "Message", width: "44%", cell: (c) => c.message },
  ];

  return (
    <div className="stack">
      <div className="kpiRowGrid">
        <div className="card">
          <div className="cardBody">
            <div className="lbl">Bloquants</div>
            <div className="valeurG">{resume.bloquants}</div>
            <div className="muted" style={{ fontSize: "var(--fs-caption)" }}>
              refusent le lot entier
            </div>
          </div>
        </div>
        <div className="card">
          <div className="cardBody">
            <div className="lbl">Lignes rejetées</div>
            <div className="valeurG">{resume.rejets}</div>
            <div className="muted" style={{ fontSize: "var(--fs-caption)" }}>
              mises en quarantaine
            </div>
          </div>
        </div>
        <div className="card">
          <div className="cardBody">
            <div className="lbl">Avertissements</div>
            <div className="valeurG">{resume.avertissements}</div>
            <div className="muted" style={{ fontSize: "var(--fs-caption)" }}>
              importés et signalés
            </div>
          </div>
        </div>
        <div className="card">
          <div className="cardBody">
            <div className="lbl">Corrections</div>
            <div className="valeurG">{etat.corrections.length}</div>
            <div className="muted" style={{ fontSize: "var(--fs-caption)" }}>
              {etat.lotApplique ? "lot corrigé actif" : "aucun lot corrigé"}
            </div>
          </div>
        </div>
      </div>

      <Card
        padding0
        title="État du dépôt"
        subtitle={`Contrôle du ${formatDate(etat.rapport.date)} · ${
          etat.lotApplique
            ? "le lot corrigé est celui qui serait importé"
            : "le dépôt source est évalué tel quel"
        }.`}
        headerRight={
          <Button onClick={recharger} disabled={enCours}>
            Actualiser
          </Button>
        }
      >
        <DataTable
          columns={colonnesFichiers}
          rows={etat.rapport.fichiers}
          rowKey={(f) => f.fichier}
          minWidth="620px"
        />
      </Card>

      <Card
        title="Lignes rejetées et corrigeables"
        subtitle="Une ligne rejetée part en quarantaine ; corrigez-la pour la ramener dans le lot."
      >
        {etat.lignesInvalides.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Aucune ligne rejetée : toutes les lignes passent le contrôle de type et de patron.
          </p>
        ) : (
          <div className="stack">
            {etat.lignesInvalides.map((l) => (
              <div key={`${l.fichier}-${l.ligne}`} className="stack" style={{ gap: "var(--space-2)" }}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <span className="mono">
                    {l.fichier} · ligne {l.ligne}
                  </span>
                  <div className="row" style={{ gap: "var(--space-1)" }}>
                    {l.problemes.map((p, i) => (
                      <Badge key={i} tone="warning">
                        {p.regle} · {p.champ ?? "—"}
                      </Badge>
                    ))}
                  </div>
                </div>
                {l.problemes.map((p, i) => (
                  <p key={i} className="muted" style={{ margin: 0, fontSize: "var(--fs-caption)" }}>
                    {p.message}
                  </p>
                ))}
                <div className="row" style={{ gap: "var(--space-1)", flexWrap: "wrap" }}>
                  {Object.entries(l.valeurs).map(([k, v]) => (
                    <span
                      key={k}
                      className="mono"
                      style={{
                        fontSize: "var(--fs-caption)",
                        background: l.colonnes.includes(k) ? "var(--error-bg)" : "var(--field)",
                        padding: "2px 6px",
                        borderRadius: "var(--r-ctl)",
                      }}
                    >
                      {k}={v || "∅"}
                    </span>
                  ))}
                </div>
                <div className="row">
                  <Button
                    onClick={() =>
                      setBrouillon({
                        fichier: l.fichier,
                        ligne: l.ligne,
                        champ: l.colonnes[0] ?? "id_piece",
                        valeur: l.valeurs[l.colonnes[0] ?? "id_piece"] ?? "",
                        motif: "",
                      })
                    }
                    disabled={enCours}
                  >
                    Corriger
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {brouillon && (
          <div className="stack" style={{ marginTop: "var(--space-4)" }}>
            <h3 className="cardTitle">
              Corriger {brouillon.fichier} ligne {brouillon.ligne}
            </h3>
            <p className="muted" style={{ margin: 0, fontSize: "var(--fs-caption)" }}>
              La valeur d'origine est relue dans le fichier source : le journal ne s'applique pas
              si elle a changé.
            </p>
            <div className="row" style={{ gap: "var(--space-3)" }}>
              <label className="field" style={{ flex: 1 }}>
                <span className="fieldLabel">Colonne</span>
                <input
                  className="input"
                  value={brouillon.champ}
                  onChange={(e) => setBrouillon({ ...brouillon, champ: e.target.value })}
                />
              </label>
              <label className="field" style={{ flex: 1 }}>
                <span className="fieldLabel">Nouvelle valeur</span>
                <input
                  className="input"
                  value={brouillon.valeur}
                  onChange={(e) => setBrouillon({ ...brouillon, valeur: e.target.value })}
                />
              </label>
            </div>
            <label className="field">
              <span className="fieldLabel">Motif de la correction</span>
              <textarea
                className="input"
                rows={3}
                placeholder="ex. référence tronquée à six chiffres, retour à la référence existante"
                value={brouillon.motif}
                onChange={(e) => setBrouillon({ ...brouillon, motif: e.target.value })}
              />
            </label>
            <div className="row">
              <Button
                variant="primary"
                onClick={() => void enregistrerCorrection()}
                disabled={enCours || !brouillon.motif.trim() || !brouillon.valeur.trim()}
              >
                Enregistrer la correction
              </Button>
              <Button variant="ghost" onClick={() => setBrouillon(null)}>
                Annuler
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card
        title="Journal des corrections"
        subtitle={`${etat.corrections.length} correction(s) consignée(s).`}
      >
        {etat.corrections.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Aucune correction : le dépôt est importé tel quel.
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Fichier</th>
                <th scope="col" className="num">
                  Ligne
                </th>
                <th scope="col">Colonne</th>
                <th scope="col">Avant</th>
                <th scope="col">Après</th>
                <th scope="col">Règle</th>
                <th scope="col">Motif</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {etat.corrections.map((c) => (
                <tr key={c.id}>
                  <td className="mono">{c.fichier}</td>
                  <td className="num">{c.ligne}</td>
                  <td className="mono">{c.champ}</td>
                  <td className="mono muted">{c.ancienneValeur ?? "—"}</td>
                  <td className="mono">{c.nouvelleValeur ?? "—"}</td>
                  <td>
                    <Badge tone="neutral">{c.regle}</Badge>
                  </td>
                  <td>{c.motif}</td>
                  <td>
                    <Button onClick={() => void retirer(c.id)} disabled={enCours}>
                      Retirer
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card
        title="Réinjection"
        subtitle="Revalide le lot (corrigé s'il existe) et l'importe en base. Refusé s'il reste un bloquant."
      >
        <div className="row">
          <Button variant="primary" onClick={() => void reinjecter()} disabled={enCours || bloque}>
            {etat.lotApplique ? "Réinjecter le lot corrigé" : "Réinjecter le lot"}
          </Button>
          {bloque && (
            <Badge tone="error">{resume.bloquants} bloquant(s) à traiter d'abord</Badge>
          )}
          {etat.lotApplique && <Badge tone="success">lot corrigé prêt</Badge>}
        </div>
      </Card>

      <Card
        padding0
        title="Avertissements"
        subtitle={`${avertissements.length} constat(s) signalé(s) mais importé(s) tel(s) quel(s).`}
      >
        <DataTable
          columns={colonnesAvertissements}
          rows={avertissements.slice(0, 60)}
          rowKey={(c, i) => `${c.fichier}-${c.ligne ?? "x"}-${i}`}
          minWidth="640px"
          emptyLabel="Aucun avertissement sur ce dépôt."
        />
      </Card>
    </div>
  );
}
