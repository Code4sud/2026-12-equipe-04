import { useEffect, useState, type ReactElement } from "react";
import { Header as DsfrHeader } from "@codegouvfr/react-dsfr/Header";
import { MainNavigation } from "@codegouvfr/react-dsfr/MainNavigation";
import { useLocation } from "react-router-dom";
import { ThemeToggle } from "./ThemeToggle";
import { AssistantToggle } from "./AssistantToggle";
import { PerimetreSelect, usePerimetre } from "./PerimetreSelect";
import { ITEMS } from "./Sidebar";
import { getHealth } from "../api";
import { formatDate } from "../domain/format";
import type { Health } from "../domain/types";

/** En-tête de l'application.
 *  Le bloc marque République française vient du composant `Header` de
 *  @codegouvfr/react-dsfr : la Marianne n'est jamais redessinée.
 *  La date des données vient de `GET /api/health`, jamais en dur. */
export function Header() {
  const { pathname } = useLocation();
  const { perimetre, setPerimetre } = usePerimetre();
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    void getHealth().then(setHealth).catch(() => void 0);
  }, []);

  const assistantRoute =
    pathname.startsWith("/cascade") ||
    pathname.startsWith("/pilotage") ||
    pathname.startsWith("/controle");

  // Bloc utilisateur, tel que sur les wireframes : présent sur deux écrans.
  const userBlock =
    pathname === "/"
      ? { initials: "GC", label: "Gestionnaire central" }
      : pathname.startsWith("/cascade")
        ? { initials: "RM", label: "Responsable · MAG_01" }
        : null;

  const quickAccessItems: Array<ReactElement | null> = [
    pathname === "/" || pathname.startsWith("/pilotage") ? (
      <PerimetreSelect key="perimetre" value={perimetre} onChange={setPerimetre} />
    ) : null,
    <div key="actions" className="headerRight">
      {assistantRoute && <AssistantToggle />}
      <ThemeToggle />
    </div>,
    <div key="meta" className="headerRight">
      <span className="chip chip-info">
        {health ? `Données du ${formatDate(health.dateDonnees)}` : "Données du —"}
      </span>
      {userBlock && (
        <div className="headerUser">
          <span className="avatar">{userBlock.initials}</span>
          {userBlock.label}
        </div>
      )}
    </div>,
  ];

  return (
    <>
    <DsfrHeader
      brandTop={
        <>
          RÉPUBLIQUE
          <br />
          FRANÇAISE
        </>
      }
      homeLinkProps={{ href: "#/", title: "STOCK-IA · accueil" }}
      serviceTitle="STOCK-IA"
      serviceTagline="SGAMI Sud · Approvisionnement mutualisé"
      quickAccessItems={quickAccessItems}
      // Menu burger mobile : bloc marque + navigation ; sur desktop c'est la sidebar (cf. layout.css).
      navigation={
        <>
          <div className="menuBrand" aria-hidden="true">
            <p className="fr-logo">
              République
              <br />
              Française
            </p>
            <div>
              <div className="headerProduct">STOCK-IA</div>
              <div className="headerSub">SGAMI Sud · Approvisionnement mutualisé</div>
            </div>
          </div>
          <MainNavigation
            items={ITEMS.map((item) => ({
              text: item.label,
              linkProps: { href: `#${item.to}` },
              isActive: item.to === "/" ? pathname === "/" : pathname.startsWith(item.to),
            }))}
          />
        </>
      }
      classes={{
        service: "headerService",
        serviceTitle: "headerProduct",
        serviceTagline: "headerSub",
      }}
    />
    {/* Sous 992 px le DSFR range les accès rapides dans le menu : on les garde visibles ici. */}
    <div className="mobileBar">{quickAccessItems}</div>
    </>
  );
}
