import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./layout/AppShell";
import { AssistantProvider } from "./layout/AssistantContext";
import { PerimetreProvider } from "./layout/PerimetreSelect";
import { Dashboard } from "./pages/Dashboard";
import { Cascade } from "./pages/Cascade";
import { Pilotage } from "./pages/Pilotage";
import { Controle } from "./pages/Controle";

/** Routes en HashRouter (déploiement GitHub Pages).
 *  Main → / (sans panneau assistant) · Cascade → /cascade · Pilotage → /pilotage · Controle → /controle */
export function App() {
  return (
    <PerimetreProvider>
      <AssistantProvider>
        <AppShell>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/cascade" element={<Cascade />} />
            <Route path="/pilotage" element={<Pilotage />} />
            <Route path="/controle" element={<Controle />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </AssistantProvider>
    </PerimetreProvider>
  );
}
