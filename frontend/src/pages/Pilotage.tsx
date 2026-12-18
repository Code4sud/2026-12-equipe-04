import { useEffect, useState } from "react";
import {
  DormantPanel,
  PrevisionPanel,
  type Horizon,
  type SeuilDormance,
} from "../ui";
import { getDormants, getPrevisions } from "../api";
import { useAssistant } from "../layout/AssistantContext";
import { PerimetreSelect, usePerimetre } from "../layout/PerimetreSelect";
import type {
  Prevision,
  ReponseDormants,
  ReponsePrevisions,
} from "../domain/types";

const SEUILS: Record<SeuilDormance, number> = {
  "6 mois": 6,
  "12 mois": 12,
  "24 mois": 24,
};

/** Prévisions et stocks dormants (route `/pilotage`,
 *  wireframe `docs/wireframes/Pilotage.html`).
 *  Le front n'effectue aucun calcul métier : il affiche les valeurs
 *  calculées par l'API, y compris les « non calculable : … ». */
export function Pilotage() {
  const { setContextLabel } = useAssistant();
  const { perimetre, setPerimetre } = usePerimetre();
  const [previsions, setPrevisions] = useState<ReponsePrevisions | null>(null);
  const [dormants, setDormants] = useState<ReponseDormants | null>(null);
  const [horizon, setHorizon] = useState<Horizon>("3 mois");
  const [seuil, setSeuil] = useState<SeuilDormance>("12 mois");

  useEffect(() => {
    const magasin = perimetre === "Tous les magasins" ? undefined : perimetre;
    void getPrevisions(magasin).then(setPrevisions).catch(() => void 0);
    void getDormants(SEUILS[seuil], magasin).then(setDormants).catch(() => void 0);
  }, [perimetre, seuil]);

  // Pastille de contexte de l'assistant, dépendante de l'écran.
  useEffect(() => {
    setContextLabel(`@ Dormants > ${seuil}${perimetre === "Tous les magasins" ? "" : ` · ${perimetre}`}`);
  }, [perimetre, seuil, setContextLabel]);

  const previsionCourante: Prevision | undefined = previsions?.previsions.find(
    (p) => p.horizon === horizon,
  ) ?? previsions?.previsions[0];

  return (
    <>
      <div className="pageHead">
        <h1>Prévisions et stocks dormants</h1>
        <PerimetreSelect value={perimetre} onChange={setPerimetre} />
      </div>

      {previsionCourante ? (
        <PrevisionPanel
          prevision={previsionCourante}
          horizon={horizon}
          onHorizonChange={setHorizon}
        />
      ) : (
        previsions && <p className="card stackGroup muted">Aucune prévision pour ce périmètre.</p>
      )}

      {dormants && (
        <DormantPanel
          dormants={dormants.dormants}
          valeurTotaleEuro={dormants.valeurTotaleEuro}
          seuilMois={seuil}
          onSeuilChange={setSeuil}
        />
      )}

    </>
  );
}
