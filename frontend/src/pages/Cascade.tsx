import { useCallback, useEffect, useRef, useState } from "react";
import { CascadeResult, DemandeForm } from "../ui";
import { Alert, notifier } from "../ui";
import { postCascade, postValidation, getReferentiel } from "../api";
import { useAssistant } from "../layout/AssistantContext";
import type {
  BonDeCommande,
  Demande,
  Magasin,
  ReponseCascade,
  StatutValidation,
} from "../domain/types";

/** Demande et cascade 3 niveaux (route `/cascade`, wireframe `docs/wireframes/Cascade.html`).
 *  Scénarios 1 (mutualisation) et 2 (fournisseurs) de la spec §11.
 *  Rien n'est exécuté sans validation humaine : seuls les boutons de
 *  ValidationDialog déclenchent `POST /api/validations`. */
export function Cascade() {
  const { setContextLabel } = useAssistant();
  const [magasins, setMagasins] = useState<Magasin[]>([]);
  const [resultat, setResultat] = useState<ReponseCascade | null>(null);
  const [statut, setStatut] = useState<StatutValidation>("proposee");
  const [bon, setBon] = useState<BonDeCommande | null>(null);
  const [enChargement, setEnChargement] = useState(false);
  const [enValidation, setEnValidation] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const resultatRef = useRef<HTMLDivElement>(null);

  // Amène le résultat en haut de l'écran s'il commence dans le dernier tiers (mobile, petit écran).
  useEffect(() => {
    const el = resultatRef.current;
    if (resultat && el && el.getBoundingClientRect().top > (window.innerHeight * 2) / 3) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [resultat]);

  // Efface le contexte laissé par l'écran précédent tant qu'aucune demande n'est lancée.
  useEffect(() => setContextLabel(""), [setContextLabel]);

  useEffect(() => {
    void getReferentiel().then((r) => setMagasins(r.magasins)).catch(() => void 0);
  }, []);

  const lancerCascade = useCallback(async (demande: Demande) => {
    setEnChargement(true);
    setErreur(null);
    setResultat(null); // une relance identique doit se voir
    setBon(null);
    try {
      const reponse = await postCascade(demande);
      setResultat(reponse);
      setStatut(reponse.recommandation.statut);
      setContextLabel(
        `@ Demande ${demande.reference ?? demande.vehicule ?? ""} · ${demande.magasin} · ${demande.quantite} u.`,
      );
    } catch {
      setErreur("La cascade n'a pas abouti. Vérifiez l'API puis réessayez.");
    } finally {
      setEnChargement(false);
    }
  }, [setContextLabel]);

  const envoyerValidation = useCallback(
    async (action: "valider" | "refuser" | "modifier", quantite?: number, commentaire?: string) => {
      if (!resultat) return;
      setEnValidation(true);
      try {
        const decision = await postValidation({
          id: resultat.recommandation.reference ?? "demande",
          action,
          quantite,
          commentaire,
          source:
            resultat.recommandation.source === "TRANSFERT"
              ? `${resultat.recommandation.magasinCedant ?? ""} → ${resultat.demande.magasin}`
              : (resultat.recommandation.fournisseur ?? ""),
          utilisateur: "Utilisateur courant",
        });
        setStatut(action === "refuser" ? "refusee" : "validee");
        setBon(decision.bonDeCommande ?? null);
        const ref = resultat.recommandation.reference ? ` : ${resultat.recommandation.reference}` : "";
        notifier(
          action === "refuser"
            ? `Proposition refusée${ref}.`
            : action === "modifier"
              ? `Proposition validée avec ${quantite} unités${ref}.`
              : `Proposition validée${ref}.`,
        );
      } catch {
        notifier("La décision n'a pas pu être enregistrée. Réessayez.", "error");
      } finally {
        setEnValidation(false);
      }
    },
    [resultat],
  );

  return (
    <>
      <div>
        <h1>Demande de pièce</h1>
        <p className="muted" style={{ margin: "6px 0 0", fontSize: "14px" }}>
          La cascade s'arrête au premier niveau qui couvre la quantité. Rien
          n'est exécuté sans votre validation.
        </p>
      </div>

      <DemandeForm
        magasins={magasins.length > 0 ? magasins.map((m) => m.idMagasin) : ["MAG_01", "MAG_02", "MAG_03"]}
        onSubmit={(d) => void lancerCascade(d)}
        enChargement={enChargement}
      />

      {erreur && <Alert tone="error" title="Erreur">{erreur}</Alert>}

      {resultat && (
        <div ref={resultatRef} className="stack cascadeResultat">
        <CascadeResult
          reponse={resultat}
          statut={statut}
          bonDeCommande={bon}
          enCours={enValidation}
          onValider={() => void envoyerValidation("valider")}
          onModifier={(qte, commentaire) => void envoyerValidation("modifier", qte, commentaire)}
          onRefuser={() => void envoyerValidation("refuser")}
        />
        </div>
      )}
    </>
  );
}
