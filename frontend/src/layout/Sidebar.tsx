import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { EVENEMENT_VALIDATIONS, getValidations } from "../api";

interface SidebarItem {
  to: string;
  label: string;
}

export const ITEMS: SidebarItem[] = [
  { to: "/", label: "Tableau de bord" },
  { to: "/cascade", label: "Demande et cascade" },
  { to: "/pilotage", label: "Prévisions et dormants" },
  { to: "/controle", label: "Validations et qualité" },
];

export function Sidebar() {
  const [enAttente, setEnAttente] = useState<number | null>(null);
  const { pathname } = useLocation();

  // Rechargé à chaque page et après chaque création ou décision de proposition.
  useEffect(() => {
    const charger = () =>
      void getValidations()
        .then((r) => setEnAttente(r.validations.filter((v) => v.statut === "proposee").length))
        .catch(() => void 0);
    charger();
    window.addEventListener(EVENEMENT_VALIDATIONS, charger);
    return () => window.removeEventListener(EVENEMENT_VALIDATIONS, charger);
  }, [pathname]);

  return (
    <nav className="sidebar" aria-label="Navigation principale">
      {ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/"}
          className={({ isActive }) => "navItem" + (isActive ? " isActive" : "")}
        >
          <span>{item.label}</span>
          {item.to === "/controle" && enAttente !== null && (
            <span className="navCount" aria-label={`${enAttente} propositions en attente`}>
              {enAttente}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
