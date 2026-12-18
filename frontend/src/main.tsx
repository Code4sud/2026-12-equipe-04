import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import { startReactDsfr } from "@codegouvfr/react-dsfr/spa";
import "@codegouvfr/react-dsfr/main.css";
import { App } from "./App";
import "./theme/tokens.css";
import "./ui/ui.css";
import "./layout/layout.css";
import "./ui/panels.css";
import "./ui/pages.css";
import "./ui/cascade.css";
import "./ui/assistant.css";

// Initialise le DSFR avant le rendu. Il est la seule source du thème (data-fr-theme).
startReactDsfr({ defaultColorScheme: "system", verbose: false });

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>,
);
