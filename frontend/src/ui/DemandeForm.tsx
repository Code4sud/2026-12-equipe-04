import { useState, type FormEvent } from "react";
import { Button, FieldInput, FieldSelect } from "./index";
import type { Demande } from "../domain/types";

/** Formulaire de demande de pièce (wireframe Cascade) : magasin demandeur,
 *  pièce / référence / véhicule, quantité. Une soumission = « Lancer la cascade ». */
export function DemandeForm({
  magasins,
  onSubmit,
  enChargement = false,
}: {
  magasins: string[];
  onSubmit: (demande: Demande) => void;
  enChargement?: boolean;
}) {
  const [magasin, setMagasin] = useState(magasins[0] ?? "MAG_01");
  const [piece, setPiece] = useState("PLAQ-AV-207");
  const [quantite, setQuantite] = useState("4");
  const [erreur, setErreur] = useState<{ champ: "piece" | "quantite"; message: string } | null>(null);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const qte = Number(quantite);
    if (!piece.trim()) {
      setErreur({ champ: "piece", message: "Saisissez une référence, une désignation ou un véhicule." });
      return;
    }
    if (!Number.isInteger(qte) || qte <= 0) {
      setErreur({ champ: "quantite", message: "Saisissez une quantité entière supérieure à 0." });
      return;
    }
    setErreur(null);
    onSubmit({ magasin, reference: piece.trim(), quantite: qte });
  }

  return (
    <form className="card demandForm" onSubmit={handleSubmit}>
      <FieldSelect
        label="Magasin demandeur"
        value={magasin}
        onChange={(e) => setMagasin(e.target.value)}
      >
        {magasins.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </FieldSelect>

      <FieldInput
        label="Pièce, référence ou véhicule"
        value={piece}
        placeholder="Ex. « Plaq. AV », référence, véhicule compatible…"
        onChange={(e) => setPiece(e.target.value)}
        error={erreur?.champ === "piece" ? erreur.message : undefined}
      />

      <FieldInput
        label="Quantité"
        type="number"
        inputMode="numeric"
        min={1}
        value={quantite}
        onChange={(e) => setQuantite(e.target.value)}
        error={erreur?.champ === "quantite" ? erreur.message : undefined}
      />

      <Button type="submit" variant="primary" disabled={enChargement}>
        {enChargement ? "Analyse en cours…" : "Lancer la cascade"}
      </Button>
    </form>
  );
}
