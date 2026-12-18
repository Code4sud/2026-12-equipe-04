import { useCallback, useState } from "react";
import { useLocation } from "react-router-dom";
import { AssistantChat, type TourAssistant } from "./AssistantChat";
import { Button } from "./Button";
import { useAssistant } from "../layout/AssistantContext";
import { usePerimetre } from "../layout/PerimetreSelect";
import { envoyerQuestion } from "../ai/assistant";

let prochainId = 1;

const SUGGESTIONS_CONTROLE = [
  "Résume les anomalies qui bloquent des calculs",
  "Quelles propositions attendent depuis plus de 2 jours ?",
  "Combien de lignes ont été exclues de la cascade ?",
];

/** Panneau assistant latéral (wireframes Cascade, Pilotage, Controle).
 *  Panneau façon VS Code : en-tête (nouvelle conversation, historique, fermer),
 *  fil qui défile, zone de saisie fixe avec la pastille de contexte « @ … » et
 *  la mention « Lecture seule · aucune action exécutée ».
 *  Ouverture/fermeture : bouton « Assistant » du header et Ctrl+I (déjà
 *  géré par AssistantProvider, comportement n°2). L'assistant n'écrit rien et
 *  ne valide rien (§7.2). */
export function AssistantPanel() {
  const { contextLabel, close } = useAssistant();
  const { perimetre } = usePerimetre();
  const surControle = useLocation().pathname.startsWith("/controle");
  const [tours, setTours] = useState<TourAssistant[]>([]);
  const [historique, setHistorique] = useState<TourAssistant[][]>([]);
  const [afficherHistorique, setAfficherHistorique] = useState(false);

  // Le magasin du périmètre courant cadre la réponse : sans lui, « mon
  // magasin » restait sans objet et l'API répondait sur tous les magasins.
  const magasinCourant = perimetre === "Tous les magasins" ? undefined : perimetre;

  const envoyer = useCallback(
    (question: string) => {
      const id = prochainId++;
      setTours((t) => [...t, { id, question, reponse: null, enCours: true }]);
      envoyerQuestion(question, contextLabel, magasinCourant)
        .then((reponse) => {
          setTours((t) =>
            t.map((tour) =>
              tour.id === id ? { ...tour, reponse, enCours: false } : tour,
            ),
          );
        })
        .catch(() => {
          setTours((t) =>
            t.map((tour) =>
              tour.id === id
                ? { ...tour, reponse: null, enCours: false, erreur: true }
                : tour,
            ),
          );
        });
    },
    [contextLabel, magasinCourant],
  );

  const nouvelleConversation = useCallback(() => {
    if (tours.length > 0) {
      setHistorique((h) => [tours, ...h].slice(0, 10));
    }
    setTours([]);
    setAfficherHistorique(false);
  }, [tours]);

  return (
    <aside
      className="assistantPanel"
      aria-label="Assistant STOCK-IA"
    >
      <div className="assistantHead">
        <span className="assistantTitre">ASSISTANT STOCK-IA</span>
        <div className="assistantActions">
          <Button
            iconOnly
            variant="ghost"
            aria-label="Nouvelle conversation"
            onClick={nouvelleConversation}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </Button>
          <Button
            iconOnly
            variant="ghost"
            aria-label="Historique des conversations"
            aria-pressed={afficherHistorique}
            onClick={() => setAfficherHistorique((a) => !a)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
          </Button>
          <Button
            iconOnly
            variant="ghost"
            aria-label="Fermer l'assistant"
            onClick={close}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </Button>
        </div>
      </div>

      {afficherHistorique ? (
        <div className="assistantCorps">
          <div className="assistantTitre" style={{ letterSpacing: "normal" }}>
            Historique
          </div>
          {historique.length === 0 ? (
            <div className="chatVide">Aucune conversation archivée.</div>
          ) : (
            historique.map((conv, i) => (
              <button
                key={i}
                type="button"
                className="btn btn-ghost"
                style={{ justifyContent: "flex-start", textAlign: "left" }}
                onClick={() => {
                  setTours(conv);
                  setAfficherHistorique(false);
                }}
              >
                {conv[0]?.question.slice(0, 60) ?? "Conversation"}
              </button>
            ))
          )}
        </div>
      ) : (
        <AssistantChat
          tours={tours}
          onQuestion={envoyer}
          contextLabel={contextLabel}
          placeholder="Posez une question en français courant…"
          {...(surControle && {
            accueil: "Posez une question sur les validations, les réceptions ou la qualité des données.",
            suggestions: SUGGESTIONS_CONTROLE,
          })}
        />
      )}
    </aside>
  );
}
