import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "./Button";
import { formatDate } from "../domain/format";
import type { AssistantReponse } from "../domain/types";

export interface TourAssistant {
  id: number;
  question: string;
  reponse: AssistantReponse | null;
  enCours: boolean;
  erreur?: boolean;
}

/** Fil de conversation de l'assistant (comportement n°3) : sous chaque réponse
 *  s'affichent `Calcul`, `Sources` et `Date des données`. Un refus hors
 *  périmètre est affiché TEL QUEL, jamais reformulé ni adouci. Aucune écriture :
 *  l'assistant lit et explique ; tout le texte est en lecture seule. */
export function AssistantChat({
  tours,
  onQuestion,
  contextLabel,
  placeholder = "Posez une question en français courant…",
  accueil = "Posez une question sur les volumes, les alertes ou la qualité des données.",
  suggestions = [],
}: {
  tours: TourAssistant[];
  onQuestion: (question: string) => void;
  /** Pastille de contexte « @ … » du panneau, au-dessus de la saisie. */
  contextLabel?: string;
  placeholder?: string;
  /** Texte et questions types affichés tant que le fil est vide. */
  accueil?: string;
  suggestions?: string[];
}) {
  const [saissie, setSaissie] = useState("");
  const finRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [tours]);

  function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = saissie.trim();
    if (!q) return;
    setSaissie("");
    onQuestion(q);
  }

  return (
    <div className="chat">
      <div className="chatFil">
        {tours.length === 0 && (
          <>
            <div className="chatVide">{accueil}</div>
            {suggestions.map((q) => (
              <button key={q} type="button" className="chatSuggestion" onClick={() => onQuestion(q)}>
                {q}
              </button>
            ))}
          </>
        )}
        {tours.map((t) => (
          <div key={t.id} className="chatTour">
            <div className="bulleUser">{t.question}</div>
            {t.enCours && (
              <div className="bulleBot">
                <em className="muted">Analyse en cours…</em>
              </div>
            )}
            {t.reponse && (
              <div className="bulleBot">
                {t.reponse.titre && !t.reponse.horsPerimetre && (
                  <div className="chatTitre">{t.reponse.titre}</div>
                )}
                <div>{t.reponse.reponse}</div>
                {t.reponse.chiffres.length > 0 && (
                  <ul className="chatChiffres">
                    {t.reponse.chiffres.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                )}
                {!t.reponse.horsPerimetre && (
                  <div className="chatMeta">
                    <div>
                      <strong>Calcul</strong>{" "}
                      <span className="mono">
                        {t.reponse.calculs.join(" · ") || "—"}
                      </span>
                    </div>
                    <div>
                      <strong>Sources</strong>{" "}
                      {t.reponse.sources
                        .map(
                          (s) =>
                            `${s.fichier}${s.lignes.length > 0 ? ` l.${s.lignes.join(", ")}` : ""}`,
                        )
                        .join(" · ") || "—"}
                    </div>
                    <div>
                      <strong>Date des données</strong>{" "}
                      {formatDate(t.reponse.dateDonnees)}
                    </div>
                    {t.reponse.iaUtilisee !== undefined && (
                      <div>
                        <strong>Rédaction</strong>{" "}
                        {t.reponse.iaUtilisee
                          ? "LLM Oreus"
                          : `repli local déterministe${
                              t.reponse.iaRaisonRepli ? ` (${t.reponse.iaRaisonRepli})` : ""
                            }`}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            {t.erreur && (
              <div className="bulleBot">
                <em className="muted">
                  La réponse n'a pas pu être obtenue. Réessayez.
                </em>
              </div>
            )}
          </div>
        ))}
        <div ref={finRef} />
      </div>

      <form className="chatSaisie" onSubmit={envoyer}>
        <div className="chatSaisieTop">
          <span className="contextPill">
            {contextLabel || "@ Contexte courant"}
          </span>
        </div>
        <label htmlFor="assistant-saisie" style={{ position: "absolute", left: -9999 }}>
          Votre question
        </label>
        <textarea
          id="assistant-saisie"
          rows={2}
          value={saissie}
          placeholder={placeholder}
          onChange={(e) => setSaissie(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="chatSaisiePied">
          <span className="chatLectureSeule">
            Lecture seule · aucune action exécutée
          </span>
          <Button
            type="submit"
            variant="primary"
            iconOnly
            aria-label="Envoyer la question"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          </Button>
        </div>
      </form>
    </div>
  );
}

/** Utilisé par AssistantPanel pour créer les tours en dehors du composant. */
export function creerTour(question: string, id: number): TourAssistant {
  return { id, question, reponse: null, enCours: true };
}
