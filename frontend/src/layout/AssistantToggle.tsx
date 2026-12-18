import { useAssistant } from "./AssistantContext";

/** Bouton « Assistant » du header : ouvre / ferme le panneau latéral.
 *  Sert aussi de repère visuel de l'état (aria-pressed).
 *  Raccourci clavier : Ctrl+I (géré dans AppShell). */
export function AssistantToggle() {
  const { isOpen, toggle } = useAssistant();

  return (
    <button
      type="button"
      className={"assistantToggle" + (isOpen ? " isOn" : "")}
      aria-pressed={isOpen}
      aria-label={isOpen ? "Masquer l'assistant" : "Afficher l'assistant"}
      onClick={toggle}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
      </svg>
      Assistant
      <kbd className="kbd">Ctrl+I</kbd>
    </button>
  );
}
