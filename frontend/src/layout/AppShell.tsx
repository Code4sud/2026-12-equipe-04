import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";
import { useAssistant } from "./AssistantContext";
import { AssistantPanel } from "../ui/AssistantPanel";
import { Toaster } from "../ui/Toaster";

/** Paths ayant droit au panneau assistant (pas de panneau sur le tableau de
 *  bord : comportement n°2 du prompt et wireframes). */
const ROUTES_ASSISTANT = ["/cascade", "/pilotage", "/controle"];

/** Shell applicatif : header DSFR en haut, sidebar 240 px à gauche,
 *  zone de contenu limitée à 1280 px, panneau assistant à droite sur les écrans
 *  concernés. Sous 900 px, la sidebar passe au-dessus du contenu et le panneau en plein écran. */
export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { isOpen } = useAssistant();

  const avecAssistant =
    ROUTES_ASSISTANT.some((p) => pathname.startsWith(p)) && isOpen;

  return (
    <div className="appShell">
      <Header />
      <div className="appBody">
        <aside className="navRail">
          <Sidebar />
        </aside>
        <main className="appContent">
          {/* key : rejoue l'apparition à chaque changement de page. */}
          <div key={pathname} className="appContentInner">{children}</div>
        </main>
        {avecAssistant && <AssistantPanel key={pathname} />}
      </div>
      <Toaster />
    </div>
  );
}
