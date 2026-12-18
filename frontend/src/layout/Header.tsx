import { type ReactElement } from "react";
import { Header as DsfrHeader } from "@codegouvfr/react-dsfr/Header";
import { MainNavigation } from "@codegouvfr/react-dsfr/MainNavigation";
import { useLocation } from "react-router-dom";
import { ThemeToggle } from "./ThemeToggle";
import { AssistantToggle } from "./AssistantToggle";
import { ITEMS } from "./Sidebar";

/** En-tête de l'application.
 *  Le bloc marque République française vient du composant `Header` de
 *  @codegouvfr/react-dsfr : la Marianne n'est jamais redessinée. */
export function Header() {
  const { pathname } = useLocation();
  // Un seul compte, identique sur toutes les pages.
  const userBlock = { initials: "GC", label: "Gestionnaire central" };

  const quickAccessItems: Array<ReactElement | null> = [
    <div key="actions" className="headerRight">
      <AssistantToggle />
      <ThemeToggle />
    </div>,
    <div key="meta" className="headerMeta">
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
      homeLinkProps={{ href: "#/", title: "AMIA · accueil" }}
      // Logo Hackaton fourni : remplace le bloc marque texte, masqué en CSS (layout.css).
      operatorLogo={{ orientation: "horizontal", imgUrl: "/logo-hackaton.png", alt: "République française · Hackaton" }}
      serviceTitle="AMIA"
      serviceTagline="SGAMI Sud · Approvisionnement mutualisé"
      quickAccessItems={quickAccessItems}
      // Menu burger mobile : bloc marque + navigation ; sur desktop c'est la sidebar (cf. layout.css).
      navigation={
        <>
          <div className="menuBrand" aria-hidden="true">
            <img className="logoHackaton" src="/logo-hackaton.png" alt="" />
            <div>
              <div className="headerProduct">AMIA</div>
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
