import { useState } from "react";
import { Badge, Button, Card, DataTable, ValidationDialog, type Column } from "./index";
import { imprimerBonCommande } from "./bonCommandePdf";
import type {
  BonDeCommande,
  Equivalence,
  Niveau,
  NonCalculable,
  OffreFournisseur,
  ReponseCascade,
} from "../domain/types";
import {
  estNonCalculable,
  formatDate,
  formatEuro,
  formatJours,
  formatNombre,
} from "../domain/format";

/** Résultat de la cascade (wireframe Cascade) : équivalences résolues,
 *  3 cartes de niveaux, recommandation avec calcul et sources, classement N3.
 *  Affiche ce que l'API renvoie, y compris les valeurs « non calculable : … ». */
export function CascadeResult({
  reponse,
  onValider,
  onModifier,
  onRefuser,
  statut,
  bonDeCommande,
  enCours,
}: {
  reponse: ReponseCascade;
  onValider: () => void;
  onModifier: (quantite: number, commentaire?: string) => void;
  onRefuser: () => void;
  statut: string;
  bonDeCommande?: BonDeCommande | null;
  enCours?: boolean;
}) {
  return (
    <>
      <BlocEquivalences
        equivalences={reponse.equivalences}
        libelle={reponse.libelleSources?.equivalences}
      />
      <div className="niveauxGrid">
        {reponse.niveaux.map((n) => (
          <CarteNiveau key={n.niveau} niveau={n} retenu={reponse.recommandation?.niveau === n.niveau} />
        ))}
      </div>
      <CarteRecommandation
        reponse={reponse}
        onValider={onValider}
        onModifier={onModifier}
        onRefuser={onRefuser}
        statut={statut}
        enCours={enCours}
      />
      {bonDeCommande && (
        <CarteBonDeCommande
          bon={bonDeCommande}
          offre={reponse.classementFournisseurs.find(
            (o) => o.reference === bonDeCommande.reference && o.fournisseur === bonDeCommande.fournisseur,
          )}
        />
      )}
      <ClassementOffres
        reponse={reponse}
        statut={statut}
        libelleSource={reponse.libelleSources?.catalogueFournisseurs}
      />
    </>
  );
}

function BlocEquivalences({
  equivalences,
  libelle,
}: {
  equivalences: Equivalence[];
  libelle?: string;
}) {
  return (
    <Card
      title="Équivalences résolues"
      headerRight={
        libelle ? (
          <span className="muted" style={{ fontSize: "var(--fs-caption)" }}>
            {libelle}
          </span>
        ) : undefined
      }
    >
      <div className="row">
        {equivalences.map((eq) => (
          <div key={eq.reference} className="equivBox">
            <div className="row" style={{ gap: "var(--space-2)" }}>
              <span className="mono" style={{ fontWeight: 500 }}>
                {eq.reference}
              </span>
              <Badge tone="neutral">{eq.typeFabricant === "OEM" ? "OEM" : "Équipementier"}</Badge>
            </div>
            <div className="muted" style={{ marginTop: "var(--space-1)" }}>
              {eq.role === "demandee"
                ? "Référence demandée"
                : `${eq.libelle} · ${
                    estNonCalculable(eq.vehiculesCommuns as number | string | undefined)
                      ? String(eq.vehiculesCommuns)
                      : `${formatNombre(eq.vehiculesCommuns)} véhicules communs`
                  }`}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

// Un seul niveau retenu : celui de la recommandation (la cascade s'arrête au premier niveau qui couvre).
function CarteNiveau({ niveau, retenu }: { niveau: Niveau; retenu: boolean }) {

  return (
    <Card className={"niveauCard" + (retenu ? " isRetenu" : "")}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="lblNiveau">Niveau {niveau.niveau} · {libelleNiveau(niveau.niveau)}</span>
        {retenu && <Badge tone="primary">Retenu</Badge>}
      </div>
      <div className="niveauTitre">{titreNiveau(niveau)}</div>
      <p className="muted" style={{ margin: "6px 0 0", fontSize: "var(--fs-table)" }}>
        {niveau.detail ?? detailNiveau(niveau)}
      </p>
      {niveau.niveau === 1 && niveau.quantiteDisponible !== undefined && (
        <div className="mono muted" style={{ marginTop: 10 }}>
          stockDisponible = physique − réservé = {formatNombre(niveau.quantiteDisponible)}
        </div>
      )}
      {niveau.niveau === 2 && niveau.couvertureApresCessionJours !== undefined && (
        <div className="mono muted" style={{ marginTop: 10 }}>
          couverture après cession = {formatJours(niveau.couvertureApresCessionJours)}
        </div>
      )}
      {niveau.niveau === 3 && (
        <a
          href="#niveau3"
          // Le routeur utilise le hash : on défile vers le tableau sans changer d'URL.
          onClick={(e) => {
            e.preventDefault();
            document.getElementById("niveau3")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
          style={{ display: "inline-block", marginTop: 10, fontSize: "var(--fs-table)", fontWeight: 600 }}>
          Voir le classement
        </a>
      )}
    </Card>
  );
}

function libelleNiveau(n: 1 | 2 | 3) {
  return n === 1 ? "Stock local" : n === 2 ? "Autres magasins" : "Fournisseurs";
}

function titreNiveau(niveau: Niveau) {
  if (niveau.niveau === 2 && niveau.resultat === "couvert" && niveau.magasinCedant) {
    return `Couvert par ${niveau.magasinCedant}`;
  }
  switch (niveau.resultat) {
    case "couvert":
      return "Couvert";
    case "couvert_partiellement":
      return "Non couvert";
    case "non_couvert":
      return "Non couvert";
    default:
      return "Non évalué";
  }
}

function detailNiveau(niveau: Niveau) {
  if (
    niveau.niveau === 3 &&
    niveau.resultat === "non_evaluable" &&
    niveau.meilleureOffreEuro !== undefined
  ) {
    return `Besoin couvert en interne. Meilleure offre affichée pour comparaison : ${formatEuro(niveau.meilleureOffreEuro)}.`;
  }
  return "";
}

const COLONNES_OFFRES: ReadonlyArray<Column<OffreFournisseur>> = [
  { id: "rang", header: "Rang", width: "6%", cell: (o) => o.rang, numeric: true },
  { id: "fournisseur", header: "Fournisseur", width: "12%", cell: (o) => o.fournisseur },
  { id: "reference", header: "Référence", width: "14%", cell: (o) => <span className="mono">{o.reference}</span> },
  { id: "pu", header: "Prix unit. HT", width: "11%", cell: (o) => formatEuro(o.prixUnitaireHT), numeric: true },
  {
    id: "qmin",
    header: "Qté min.",
    width: "9%",
    cell: (o) => (
      <span className="row" style={{ justifyContent: "flex-end", gap: "var(--space-1)" }}>
        {formatNombre(o.quantiteMin)}
        {o.quantiteMinAppliquee && <Badge tone="warning">min. appliqué</Badge>}
      </span>
    ),
    numeric: true,
  },
  { id: "total", header: "Prix total HT", width: "12%", cell: (o) => formatEuro(o.prixTotalHT), numeric: true },
  { id: "delai", header: "Délai", width: "9%", cell: (o) => formatJours(o.delaiJours), numeric: true },
  {
    id: "dispo",
    header: "Dispo",
    width: "9%",
    cell: (o) => (o.disposeImmediatement ? "Oui" : "Non"),
  },
  {
    id: "note",
    header: "Note /100 (prix · délai · dispo)",
    width: "18%",
    cell: (o) => (
      o.noteDetail ? (
        // Détail du calcul replié par défaut : la flèche du <summary> le déplie.
        <details>
          <summary className="noteSummary">
            <strong>{formatNombre(o.note)}</strong>
          </summary>
          <span className="muted mono" style={{ fontSize: "var(--fs-caption)" }}>{o.noteDetail}</span>
        </details>
      ) : (
        <strong>{formatNombre(o.note)}</strong>
      )
    ),
    numeric: true,
  },
];

/** Proposition de commande F8 : l'offre retenue (rang 1) telle que renvoyée par
 *  l'API, avec sa traçabilité. Aucun calcul : valeurs affichées, mises en CSV. */
const LIBELLE_STATUT: Record<string, string> = { proposee: "Proposée", validee: "Validée", refusee: "Refusée" };

function imprimerProposition(reponse: ReponseCascade, statut: string) {
  const offre = [...reponse.classementFournisseurs].sort((a, b) => a.rang - b.rang)[0];
  if (!offre) return;
  imprimerBonCommande({
    titre: statut === "validee" ? "Bon de commande" : "Proposition de commande",
    statut: LIBELLE_STATUT[statut] ?? statut,
    fournisseur: offre.fournisseur,
    magasin: reponse.demande.magasin,
    reference: offre.reference,
    designation: offre.designation ?? offre.reference,
    fabricant: offre.fabricant,
    refFabricant: offre.refFabricant,
    quantite: offre.quantiteCommandee ?? reponse.demande.quantite,
    quantiteMinAppliquee: offre.quantiteMinAppliquee,
    prixUnitaireHT: offre.prixUnitaireHT,
    prixTotalHT: offre.prixTotalHT,
    delaiJours: offre.delaiJours,
    dateDonnees: reponse.dateDonnees,
  });
}

function ClassementOffres({
  reponse,
  statut,
  libelleSource,
}: {
  reponse: ReponseCascade;
  statut: string;
  libelleSource?: string;
}) {
  const offres = reponse.classementFournisseurs;
  return (
    <Card
      padding0
      id="niveau3"
      title="Niveau 3 · Classement des offres fournisseurs"
      subtitle="Note /100 = 60 % prix total + 30 % délai + 10 % dispo immédiate"
    >
      <DataTable
        columns={COLONNES_OFFRES}
        rows={offres}
        rowKey={(o, i) => `${o.fournisseur}-${o.reference}-${i}`}
        minWidth="740px"
        footer={
          <>
            <span>{libelleSource}</span>
            <Button onClick={() => imprimerProposition(reponse, statut)} disabled={offres.length === 0}>
              Générer la proposition de commande (PDF)
            </Button>
          </>
        }
      />
    </Card>
  );
}

function CarteRecommandation({
  reponse,
  onValider,
  onModifier,
  onRefuser,
  statut,
  enCours,
}: {
  reponse: ReponseCascade;
  onValider: () => void;
  onModifier: (quantite: number, commentaire?: string) => void;
  onRefuser: () => void;
  statut: string;
  enCours?: boolean;
}) {
  const { recommandation: rec, niveaux } = reponse;
  const n2 = niveaux.find((n) => n.niveau === 2);
  // Quantité modifiée (non encore validée) : affichée à la place de la proposée.
  const [quantiteModifiee, setQuantiteModifiee] = useState<number | null>(null);
  const [quantitePrecedente, setQuantitePrecedente] = useState<number | null>(null);
  const changerQuantite = (q: number | null) => {
    setQuantitePrecedente(quantiteModifiee ?? rec?.quantite ?? null);
    setQuantiteModifiee(q);
  };

  if (!rec) {
    return (
      <Card title="Aucune recommandation">
        <p className="muted" style={{ margin: 0, fontSize: "var(--fs-table)" }}>
          Aucun niveau ne peut couvrir cette demande avec les données
          disponibles. Le détail des niveaux est affiché ci-dessus.
        </p>
      </Card>
    );
  }

  const libelle =
    rec.source === "TRANSFERT" && rec.magasinCedant
      ? `Recommandation : transfert ${rec.magasinCedant} → ${reponse.demande.magasin}`
      : rec.source === "ACHAT_FOURNISSEUR" && rec.fournisseur
        ? `Recommandation : achat chez ${rec.fournisseur}`
        : "Recommandation : prise sur stock local";

  return (
    <Card
      title={libelle}
      headerRight={
        <Badge tone={statut === "proposee" ? "info" : statut === "validee" ? "success" : "error"}>
          {statut === "proposee" ? "Proposée" : statut === "validee" ? "Validée" : "Refusée"}
        </Badge>
      }
    >
      <div className="kpiRow">
        <div className="kpiMini">
          <div className="lbl">Quantité</div>
          <div className="valeurG">{formatNombre(quantiteModifiee ?? rec.quantite)}</div>
          {quantiteModifiee !== null && (
            <div className="muted" style={{ fontSize: "var(--fs-caption)", whiteSpace: "nowrap" }}>
              modifiée · valeur précédente : {formatNombre(quantitePrecedente ?? rec.quantite)}
            </div>
          )}
        </div>
        <div className="kpiMini">
          <div className="lbl">{rec.source === "TRANSFERT" ? "Coût transfert" : "Coût total HT"}</div>
          <div className="valeurG">{formatEuro(rec.coutTotalEuros)}</div>
        </div>
        <div className="kpiMini">
          <div className="lbl">Délai</div>
          <div className="valeurG">{formatJours(rec.delaiJours)}</div>
        </div>
        <div className="kpiMini">
          <div className="lbl">Économie vs achat</div>
          <div className="valeurG valeurG-success">
            {rec.source === "STOCK_LOCAL"
              ? formatEuro(0)
              : estNonCalculable(n2?.economieEuros)
                ? String(n2?.economieEuros)
                : formatEuro(n2?.economieEuros)}
          </div>
        </div>
      </div>

      {n2?.couvertureApresCessionJours !== undefined && n2.magasinCedant && (
        <ControleCession
          magasin={n2.magasinCedant}
          couverture={n2.couvertureApresCessionJours}
          delaiReappro={n2.delaiReapproJours}
        />
      )}

      <details className="details">
        <summary style={{ fontWeight: 600, fontSize: "14px", cursor: "pointer" }}>
          Calcul et sources
        </summary>
        <div className="row top" style={{ gap: "var(--space-6)", marginTop: 10 }}>
          <ol className="mono calculList">
            {reponse.calculs.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ol>
          <ul className="srcList">
            {reponse.sources.map((s, i) => (
              <li key={i}>
                {s.fichier}
                {s.lignes.length > 0 && ` · l. ${s.lignes.join(", ")}`}
              </li>
            ))}
            {reponse.parametres?.map((p, i) => (
              <li key={`p-${i}`}>{p}</li>
            ))}
          </ul>
        </div>
      </details>

      <div className="row" style={{ marginTop: "var(--space-4)" }}>
        <ValidationDialog
          recommandation={rec}
          statut={statut}
          onValider={onValider}
          onModifierValider={onModifier}
          onQuantiteModifiee={changerQuantite}
          onRefuser={onRefuser}
          enCours={enCours}
        />
      </div>
    </Card>
  );
}

/** Contrôle de la couverture du magasin cédant APRÈS cession.
 *  Ne présume rien : la comparaison n'est faite que si la couverture ET le
 *  délai de réappro sont des nombres fournis par l'API (le seuil n'est jamais
 *  un « 21 jours » écrit en dur). Quand la couverture n'est pas calculable
 *  (consommation nulle), on l'écrit et on n'affiche pas de ✓. */
function ControleCession({
  magasin,
  couverture,
  delaiReappro,
}: {
  magasin: string;
  couverture: number | NonCalculable;
  delaiReappro?: number | NonCalculable;
}) {
  const couvConnue = !estNonCalculable(couverture);
  const delaiConnu = delaiReappro !== undefined && !estNonCalculable(delaiReappro);

  if (!couvConnue) {
    return (
      <div className="inset" style={{ marginTop: "var(--space-3)" }}>
        ⚠ {magasin} : {String(couverture)} Après cession, la comparaison avec son délai de
        réapprovisionnement n'est donc pas vérifiable.
      </div>
    );
  }

  if (!delaiConnu) {
    return (
      <div className="inset" style={{ marginTop: "var(--space-3)" }}>
        {magasin} conserve une couverture de {formatJours(couverture)} après cession.
        Délai de réapprovisionnement {delaiReappro === undefined ? "non fourni" : String(delaiReappro)} :
        comparaison non effectuée.
      </div>
    );
  }

  const suffisant = (couverture as number) >= (delaiReappro as number);
  return (
    <div
      className={`inset ${suffisant ? "inset-success" : "inset-warning"}`}
      style={{ marginTop: "var(--space-3)" }}
    >
      {suffisant ? "✓" : "⚠"} {magasin} conserve une couverture de{" "}
      {formatJours(couverture)} après cession, {suffisant ? "supérieure" : "INFÉRIEURE"} à son
      délai de réapprovisionnement de {formatJours(delaiReappro)}.
    </div>
  );
}

/** Bon de commande structuré renvoyé par l'API après validation d'un achat (scénario 2). */
function CarteBonDeCommande({ bon, offre }: { bon: BonDeCommande; offre?: OffreFournisseur }) {
  const champs: [string, string][] = [
    ["Article", bon.reference],
    ["Désignation", bon.designationNormalisee],
    ["Quantité commandée", `${formatNombre(bon.quantite)}${bon.quantiteMinAppliquee ? " (minimum fournisseur appliqué)" : ""}`],
    ["Fournisseur", bon.fournisseur],
    ["Magasin destinataire", bon.magasin],
    ["Prix unitaire HT", formatEuro(bon.prixUnitaireHT)],
    ["Prix total HT", formatEuro(bon.prixTotalHT)],
    ["Délai", formatJours(bon.delaiJours)],
    ["Note fournisseur /100", `${formatNombre(bon.note)} (${bon.noteDetail})`],
    ["Date des données", formatDate(bon.dateDonnees)],
    ["Statut", LIBELLE_STATUT[bon.statut] ?? bon.statut],
  ];
  return (
    <Card
      className="apparition"
      title="Bon de commande"
      headerRight={
        <Button
          onClick={() =>
            imprimerBonCommande({
              titre: "Bon de commande",
              statut: LIBELLE_STATUT[bon.statut] ?? bon.statut,
              fournisseur: bon.fournisseur,
              magasin: bon.magasin,
              reference: bon.reference,
              designation: bon.designationNormalisee,
              fabricant: offre?.fabricant,
              refFabricant: offre?.refFabricant,
              quantite: bon.quantite,
              quantiteMinAppliquee: bon.quantiteMinAppliquee,
              prixUnitaireHT: bon.prixUnitaireHT,
              prixTotalHT: bon.prixTotalHT,
              delaiJours: bon.delaiJours,
              dateDonnees: bon.dateDonnees,
            })
          }
        >
          Télécharger (PDF)
        </Button>
      }
    >
      <dl className="bonCommande">
        {champs.map(([libelle, valeur]) => (
          <div key={libelle}>
            <dt className="muted">{libelle}</dt>
            <dd>{valeur}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
