import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { getValidations } from "../api";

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

  useEffect(() => {
    void getValidations()
      .then((r) => setEnAttente(r.validations.filter((v) => v.statut === "proposee").length))
      .catch(() => void 0);
  }, []);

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
