import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "./index";
import type { Recommandation } from "../domain/types";
import { formatEuro, formatJours } from "../domain/format";
import { notifier } from "./Toaster";

/** Validation humaine explicite (F7, comportement n°4) : trois actions et trois
 *  seules déclenchant `POST /api/validations` — Valider, Modifier puis valider,
 *  Refuser. Aucune action automatique, aucune écriture ailleurs.
 *  « Modifier » n'ouvre que la quantité (+ commentaire de traçabilité) : changer
 *  la source rendrait coût et délai faux, puisque le front ne recalcule rien. */
export function ValidationDialog({
  recommandation,
  statut,
  onValider,
  onModifierValider,
  onRefuser,
  onQuantiteModifiee,
  enCours,
  compact = false,
}: {
  recommandation: Recommandation;
  statut: string;
  onValider: () => void;
  onModifierValider: (quantite: number, commentaire?: string) => void;
  onRefuser: () => void;
  /** Prévient le parent qu'une quantité modifiée est en attente (null = proposée). */
  onQuantiteModifiee?: (quantite: number | null) => void;
  enCours?: boolean;
  /** Version tableau (Controle) : boutons resserrés sur une ligne. */
  compact?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLDialogElement>(null);
  const [aConfirmer, setAConfirmer] = useState<"valider" | "refuser">("valider");
  const id = useId();
  const [quantite, setQuantite] = useState(String(recommandation.quantite));
  const [commentaire, setCommentaire] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  // Modification en attente : appliquée seulement au clic sur « Valider ».
  const [modif, setModif] = useState<{ quantite: number; commentaire?: string } | null>(null);
  const quantiteRetenue = modif?.quantite ?? recommandation.quantite;
  const [precedente, setPrecedente] = useState(recommandation.quantite);

  if (statut !== "proposee") {
    return (
      <div className="row">
        <span className="muted" style={{ fontSize: "var(--fs-caption)" }}>
          {statut === "validee"
            ? "Décision enregistrée : validée."
            : "Décision enregistrée : refusée."}
        </span>
      </div>
    );
  }

  function ouvrir() {
    setQuantite(String(quantiteRetenue));
    setCommentaire(modif?.commentaire ?? "");
    setErreur(null);
    dialogRef.current?.showModal();
  }

  function confirmer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const qte = Number(quantite);
    if (!Number.isInteger(qte) || qte <= 0) {
      setErreur("Saisissez une quantité entière supérieure à 0.");
      return;
    }
    dialogRef.current?.close();
    const inchangee = qte === recommandation.quantite && !commentaire.trim();
    setPrecedente(quantiteRetenue);
    setModif(inchangee ? null : { quantite: qte, commentaire: commentaire.trim() || undefined });
    onQuantiteModifiee?.(qte === recommandation.quantite ? null : qte);
    notifier(
      inchangee
        ? "Quantité proposée conservée."
        : `Quantité modifiée : ${qte} unités. Validez pour l'enregistrer.`,
    );
  }

  function demander(action: "valider" | "refuser") {
    setAConfirmer(action);
    confirmRef.current?.showModal();
  }

  function confirmerDecision() {
    confirmRef.current?.close();
    if (aConfirmer === "refuser") onRefuser();
    else if (modif) onModifierValider(modif.quantite, modif.commentaire);
    else onValider();
  }

  const cible =
    recommandation.source === "TRANSFERT"
      ? `Transfert depuis ${recommandation.magasinCedant ?? "—"}`
      : recommandation.source === "STOCK_LOCAL"
        ? "Prise sur stock local"
        : `Achat ${recommandation.fournisseur ?? ""}`.trim();

  return (
    <div className={compact ? "row rowCompact" : "row"}>
      <Button
        variant="primary"
        onClick={() => demander("valider")}
        disabled={enCours}
        aria-haspopup="dialog"
        aria-label={`Valider : ${recommandation.source} ${recommandation.reference ?? ""}, ${quantiteRetenue} unités`}
      >
        Valider
      </Button>
      <Button
        disabled={enCours}
        onClick={ouvrir}
        aria-haspopup="dialog"
        aria-label="Modifier la quantité"
      >
        {compact ? "Modifier" : "Modifier la quantité"}
      </Button>
      <Button
        variant="danger"
        onClick={() => demander("refuser")}
        disabled={enCours}
        aria-haspopup="dialog"
        aria-label={`Refuser : ${recommandation.source}`}
      >
        Refuser
      </Button>

      {modif && (
        <span className="muted" style={{ fontSize: "var(--fs-caption)" }}>
          Quantité modifiée : {modif.quantite} (valeur précédente : {precedente}) - non enregistrée tant que vous ne validez pas.
        </span>
      )}

      <dialog ref={confirmRef} className="modal" aria-labelledby={`${id}-conf`}>
        <div className="stack">
          <h2 id={`${id}-conf`} className="cardTitle">
            {aConfirmer === "valider" ? "Valider cette proposition ?" : "Refuser cette proposition ?"}
          </h2>
          <p className="muted modalIntro">
            {cible}
            {recommandation.reference ? ` · ${recommandation.reference}` : ""} ·{" "}
            {quantiteRetenue} unités
            {/* Le coût n'est chiffré que pour la quantité proposée : le front ne recalcule rien. */}
            {modif ? " (quantité modifiée)" : ` · ${formatEuro(recommandation.coutTotalEuros)}`} · délai{" "}
            {formatJours(recommandation.delaiJours)}.{" "}
            {aConfirmer === "valider"
              ? "La décision sera enregistrée à votre nom dans le journal."
              : "La proposition ne sera pas exécutée."}
          </p>
          <div className="row modalActions">
            {/* Focus sur Annuler : Entrée par réflexe ne décide rien. */}
            <Button onClick={() => confirmRef.current?.close()} autoFocus>
              Annuler
            </Button>
            <Button variant={aConfirmer === "valider" ? "primary" : "danger"} onClick={confirmerDecision}>
              {aConfirmer === "valider" ? "Confirmer la validation" : "Confirmer le refus"}
            </Button>
          </div>
        </div>
      </dialog>

      <dialog ref={dialogRef} className="modal" aria-labelledby={`${id}-titre`}>
        <form className="stack" onSubmit={confirmer}>
          <h2 id={`${id}-titre`} className="cardTitle">
            Modifier la quantité
          </h2>
          <p className="muted modalIntro">
            {cible}
            {recommandation.reference ? ` · ${recommandation.reference}` : ""} · délai{" "}
            {formatJours(recommandation.delaiJours)}. Pour changer de source, refusez puis
            relancez la cascade. La modification sera enregistrée quand vous validerez.
          </p>

          <label className="field" htmlFor={`${id}-qte`}>
            <span className="fieldLabel">Quantité (proposée : {recommandation.quantite})</span>
            <input
              id={`${id}-qte`}
              className="input"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              value={quantite}
              onChange={(e) => setQuantite(e.target.value)}
              aria-invalid={erreur !== null}
              aria-describedby={erreur ? `${id}-err` : undefined}
            />
            {erreur && (
              <span id={`${id}-err`} className="fieldError">
                {erreur}
              </span>
            )}
          </label>

          <label className="field" htmlFor={`${id}-com`}>
            <span className="fieldLabel">Motif de la modification (facultatif)</span>
            <textarea
              id={`${id}-com`}
              className="input modalTextarea"
              rows={3}
              value={commentaire}
              onChange={(e) => setCommentaire(e.target.value)}
              placeholder="Ex. besoin réduit, livraison partielle…"
            />
          </label>

          <div className="row modalActions">
            <Button onClick={() => dialogRef.current?.close()}>Annuler</Button>
            <Button type="submit" variant="primary">
              Appliquer la modification
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
