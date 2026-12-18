import { useEffect, useState } from "react";

type Ton = "success" | "error";
interface Toast {
  id: number;
  message: string;
  ton: Ton;
}

const DUREE_MS = 4000;
let ecouteur: ((t: Toast) => void) | null = null;
let compteur = 0;

/** Affiche une notification éphémère en bas à droite (Toaster monté dans AppShell). */
export function notifier(message: string, ton: Ton = "success") {
  ecouteur?.({ id: ++compteur, message, ton });
}

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const retirer = (id: number) => setToasts((l) => l.filter((t) => t.id !== id));

  useEffect(() => {
    ecouteur = (t) => {
      setToasts((l) => [...l, t]);
      window.setTimeout(() => retirer(t.id), DUREE_MS);
    };
    return () => {
      ecouteur = null;
    };
  }, []);

  return (
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.ton}`}>
          <span>{t.message}</span>
          <button
            type="button"
            className="toastClose"
            aria-label="Fermer la notification"
            onClick={() => retirer(t.id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
