import { useCallback, useEffect, useRef, useState } from "react";
import { CascadeResult, DemandeForm } from "../ui";
import { Alert, notifier } from "../ui";
import {
  postCascade,
  postValidation,
  creerProposition,
  getReferentiel,
  rechercherPieces,
  type RechercheReponse,
} from "../api";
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
  // Recherche de pièce (reprise de l'implémentation frontend-temp).
  const [requete, setRequete] = useState("");
  const [resultats, setResultats] = useState<RechercheReponse | null>(null);
  const [rechercheEnCours, setRechercheEnCours] = useState(false);
  const [pieceChoisie, setPieceChoisie] = useState<string | null>(null);
  // Identifiant de la proposition créée côté API pour la cascade affichée :
  // la décision humaine (F7) porte toujours sur elle.
  const [propositionId, setPropositionId] = useState<string | null>(null);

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

  const chercherPiece = useCallback(async () => {
    const q = requete.trim();
    if (!q) return;
    setRechercheEnCours(true);
    setErreur(null);
    try {
      setResultats(await rechercherPieces(q));
      setPieceChoisie(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setRechercheEnCours(false);
    }
  }, [requete]);

  const lancerCascade = useCallback(async (demande: Demande) => {
    setEnChargement(true);
    setErreur(null);
    setResultat(null); // une relance identique doit se voir
    setBon(null);
    setPropositionId(null);
    try {
      const reponse = await postCascade(demande);
      setResultat(reponse);
      setStatut(reponse.recommandation?.statut ?? "proposee");
      setContextLabel(
        `@ Demande ${demande.reference ?? demande.vehicule ?? ""} · ${demande.magasin} · ${demande.quantite} u.`,
      );
      // La recommandation n'est qu'une PROPOSITION : on la consigne côté API
      // pour que la décision humaine (F7) ait un objet à valider ou refuser.
      if (reponse.recommandation) {
        try {
          const prop = await creerProposition(
            reponse.recommandation,
            reponse.demande.magasin,
            "Utilisateur courant",
          );
          setPropositionId(prop.id);
          setStatut(prop.statut);
        } catch {
          setErreur(
            "La recommandation n'a pas pu être consignée comme proposition. La décision sera impossible.",
          );
        }
      }
    } catch {
      setErreur("La cascade n'a pas abouti. Vérifiez l'API puis réessayez.");
    } finally {
      setEnChargement(false);
    }
  }, [setContextLabel]);

  const envoyerValidation = useCallback(
    async (action: "valider" | "refuser" | "modifier", quantite?: number, commentaire?: string) => {
      if (!resultat?.recommandation) return;
      if (!propositionId) {
        notifier("Aucune proposition consignée : la décision ne peut pas être enregistrée.", "error");
        return;
      }
      const rec = resultat.recommandation;
      setEnValidation(true);
      try {
        const decision = await postValidation({
          id: propositionId,
          action,
          quantite,
          commentaire,
          source:
            rec.source === "TRANSFERT"
              ? `${rec.magasinCedant ?? ""} → ${resultat.demande.magasin}`
              : (rec.fournisseur ?? ""),
          utilisateur: "Utilisateur courant",
        });
        setStatut(action === "refuser" ? "refusee" : "validee");
        setBon(decision.bonDeCommande ?? null);
        const ref = rec.reference ? ` : ${rec.reference}` : "";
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

      <div className="card">
        <div className="row" style={{ gap: "var(--space-2)" }}>
          <label className="field" style={{ flex: 1 }}>
            <span className="fieldLabel">Rechercher une référence ou une désignation</span>
            <input
              className="input"
              placeholder="ex. plaquette, batterie, 0710-00023"
              value={requete}
              onChange={(e) => setRequete(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void chercherPiece();
                }
              }}
            />
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void chercherPiece()}
            disabled={rechercheEnCours}
            style={{ alignSelf: "flex-end" }}
          >
            {rechercheEnCours ? "Recherche…" : "Chercher"}
          </button>
        </div>
      </div>

      {resultats && (
        <div className="card">
          <div className="cardHead">
            <div>
              <h2 className="cardTitle">Résultats de recherche</h2>
              <div className="cardSub">
                {resultats.resultats.length} référence(s) · cliquez pour retenir la pièce.
              </div>
            </div>
          </div>
          <div className="stack">
            {resultats.resultats.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                Aucune référence trouvée. Essayez un mot plus court ou une référence exacte.
              </p>
            ) : (
              resultats.resultats.slice(0, 12).map((r) => (
                <div
                  key={r.idPiece}
                  className="row"
                  style={{ justifyContent: "space-between", gap: "var(--space-3)" }}
                >
                  <div style={{ minWidth: 0 }}>
                    <p style={{ margin: 0, fontWeight: 500 }}>{r.designation}</p>
                    <p className="mono muted" style={{ margin: 0, fontSize: "var(--fs-caption)" }}>
                      {r.idPiece} · {r.categorie}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setPieceChoisie(r.idPiece)}
                    aria-label={`Retenir ${r.idPiece}`}
                  >
                    {pieceChoisie === r.idPiece ? "Retenue" : "Retenir"}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <DemandeForm
        magasins={magasins.length > 0 ? magasins.map((m) => m.idMagasin) : ["MAG_01", "MAG_02", "MAG_03"]}
        onSubmit={(d) => void lancerCascade(d)}
        enChargement={enChargement}
        pieceChoisie={pieceChoisie}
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
