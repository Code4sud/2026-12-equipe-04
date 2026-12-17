import { useRef } from "react";
import { useIsDark } from "@codegouvfr/react-dsfr/useIsDark";

/** Durée du fondu de thème, et délai pendant lequel les clics suivants sont ignorés. */
const DUREE_MS = 400;

/** Bouton icône unique qui affiche le thème EN COURS : soleil en clair, lune en sombre.
 *  Un clic bascule le thème. (Comportement n°1 du prompt) */
export function ThemeToggle() {
  const { isDark, setIsDark } = useIsDark();
  const dernierClic = useRef(0);

  function basculer() {
    const maintenant = Date.now();
    if (maintenant - dernierClic.current < DUREE_MS) return;
    dernierClic.current = maintenant;
    const racine = document.documentElement;
    racine.classList.add("themeSwitching");
    setIsDark(!isDark);
    window.setTimeout(() => racine.classList.remove("themeSwitching"), DUREE_MS);
  }

  return (
    <button
      type="button"
      className="iconBtn"
      onClick={basculer}
      aria-label={
        isDark
          ? "Thème sombre actif · passer en thème clair"
          : "Thème clair actif · passer en thème sombre"
      }
      title={isDark ? "Thème sombre · passer en clair" : "Thème clair · passer en sombre"}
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
        {isDark ? (
          // Lune : thème sombre actif
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        ) : (
          // Soleil : thème clair actif
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
      </svg>
    </button>
  );
}
