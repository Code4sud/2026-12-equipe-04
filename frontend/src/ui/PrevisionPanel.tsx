import { useEffect, useRef, useState } from "react";
import { Alert } from "./Alert";
import { SegmentedControl } from "./SegmentedControl";
import { formatNombre } from "../domain/format";
import type { Prevision } from "../domain/types";

export type Horizon = "1 mois" | "3 mois" | "6 mois";
const MOIS: Record<Horizon, number> = { "1 mois": 1, "3 mois": 3, "6 mois": 6 };

const FIABILITES: Record<
  Prevision["fiabilite"],
  { label: string; tone: "success" | "warning" | "error" }
> = {
  elevee: { label: "Élevé", tone: "success" },
  moyenne: { label: "Moyen", tone: "warning" },
  faible: { label: "Faible", tone: "error" },
};

/** Projection SVG des séries reçues (historique + prévisions avec intervalle).
 *  Mise en page DES DONNÉES RENVOYÉES par l'API : aucune valeur calculée ici
 *  au-delà de la mise à l'échelle graphique. `mois` peut être fractionnaire
 *  pendant l'animation : le dernier segment est alors tracé en partie. */
function courbe(prevision: Prevision, mois: number) {
  const histo = prevision.serie.historque;
  const prev = prevision.serie.preveu;
  const m = Math.min(mois, prev.length);
  const i0 = Math.max(0, histo.length - 1);
  const ancre = histo[histo.length - 1]?.valeur ?? prev[0]?.valeur ?? 0;
  // Échelle verticale sur les 6 mois : elle ne saute pas quand l'horizon change.
  const maxV = Math.max(1, ...histo.map((p) => p.valeur), ...prev.map((p) => p.max ?? p.valeur));
  const x = (i: number) => 40 + (670 * i) / Math.max(1, i0 + m);
  const y = (v: number) => 210 - (v * 170) / maxV;

  const lineHisto = histo.map((p, i) => `${x(i)},${y(p.valeur)}`).join(" ");
  // Points 0 (aujourd'hui) à m, plus le point intermédiaire si m n'est pas entier.
  const etapes = Array.from({ length: Math.floor(m) + 1 }, (_, k) => k);
  if (m % 1 !== 0) etapes.push(m);
  const trace = (valeurs: number[]) =>
    etapes.map((k) => {
      const a = Math.floor(k);
      const b = Math.min(valeurs.length - 1, a + 1);
      return `${x(i0 + k)},${y(valeurs[a] + (valeurs[b] - valeurs[a]) * (k - a))}`;
    });
  const valeurs = [ancre, ...prev.map((p) => p.valeur)];
  const hauts = [ancre, ...prev.map((p) => p.max ?? p.valeur)];
  const bas = [ancre, ...prev.map((p) => p.min ?? p.valeur)];

  return {
    lineHisto,
    linePrev: trace(valeurs).join(" "),
    // Bande : bornes hautes dans l'ordre, puis bornes basses en sens inverse.
    bornes: [...trace(hauts), ...trace(bas).reverse()].join(" "),
    xHisto: x(i0),
  };
}

/** Fait glisser une valeur vers sa cible (ease-out, interrompable, coupé si mouvement réduit). */
function useValeurAnimee(cible: number, dureeMs = 450) {
  const [valeur, setValeur] = useState(cible);
  const actuelle = useRef(cible);
  useEffect(() => {
    const depart = actuelle.current;
    if (depart === cible) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      actuelle.current = cible;
      setValeur(cible);
      return;
    }
    const debut = performance.now();
    let id = 0;
    const pas = (t: number) => {
      const p = Math.min(1, (t - debut) / dureeMs);
      actuelle.current = depart + (cible - depart) * (1 - (1 - p) ** 3);
      setValeur(actuelle.current);
      if (p < 1) id = requestAnimationFrame(pas);
    };
    id = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(id);
  }, [cible, dureeMs]);
  return valeur;
}

/** Panneau « Prévision de consommation » (wireframe Pilotage).
 *  L'indice de fiabilité et sa règle sont obligatoires (F4.1, §10.2). */
export function PrevisionPanel({
  prevision,
  horizon,
  onHorizonChange,
}: {
  prevision: Prevision;
  horizon: Horizon;
  onHorizonChange: (h: Horizon) => void;
}) {
  const f = FIABILITES[prevision.fiabilite];
  const mois = useValeurAnimee(MOIS[horizon]);
  const c = courbe(prevision, mois);

  return (
    <section className="card stackGroup">
      <div className="prevHeader">
        <div>
          <h2 className="cardTitle">Prévision de consommation</h2>
          <div className="cardSub">
            <span className="mono">{prevision.reference}</span> ·{" "}
            {prevision.designation} · {prevision.magasin}
          </div>
        </div>
        <SegmentedControl<Horizon>
          ariaLabel="Horizon de prévision"
          value={horizon}
          onChange={onHorizonChange}
          options={[
            { value: "1 mois", label: "1 mois" },
            { value: "3 mois", label: "3 mois" },
            { value: "6 mois", label: "6 mois" },
          ]}
        />
      </div>

      <Alert tone={f.tone} title={`Indice de fiabilité : ${f.label}`}>
        {prevision.commentaireFiabilite}
      </Alert>

      <svg
        viewBox="0 0 720 240"
        role="img"
        aria-label="Courbe de consommation observée puis prévue avec intervalle de confiance"
        className="svgChart"
      >
        <g stroke="var(--field)" strokeWidth="1">
          <line x1="40" y1="30" x2="710" y2="30" />
          <line x1="40" y1="90" x2="710" y2="90" />
          <line x1="40" y1="150" x2="710" y2="150" />
          <line x1="40" y1="210" x2="710" y2="210" />
        </g>
        <polygon points={c.bornes} fill="var(--info-bg)" />
        <polyline
          points={c.lineHisto}
          fill="none"
          stroke="var(--text)"
          strokeWidth="2.5"
        />
        <polyline
          points={c.linePrev}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2.5"
          strokeDasharray="6 5"
        />
        <line
          x1={c.xHisto}
          y1="20"
          x2={c.xHisto}
          y2="215"
          stroke="var(--border-strong)"
          strokeDasharray="3 4"
        />
        <text
          x={c.xHisto + 6}
          y="24"
          fontSize="12"
          fill="var(--text-muted)"
          fontFamily="var(--font)"
        >
          {prevision.serie.labelAujourdhui ?? "Aujourd'hui"}
        </text>
        <text x="40" y="232" fontSize="12" fill="var(--text-muted)" fontFamily="var(--font)">
          {prevision.serie.labelDebut ?? ""}
        </text>
        <text x="640" y="232" fontSize="12" fill="var(--text-muted)" fontFamily="var(--font)">
          +{horizon}
        </text>
      </svg>

      <div className="metricRow">
        <span>
          <strong>Conso. moy.</strong>{" "}
          {formatNombre(prevision.consoMoyenneJour, { decimales: 2 })} / jour
        </span>
        <span>
          <strong>Besoin 30 j</strong> {formatNombre(prevision.besoin30j)}
        </span>
        <span>
          <strong>90 j</strong> {formatNombre(prevision.besoin90j)}
        </span>
        <span>
          <strong>180 j</strong> {formatNombre(prevision.besoin180j)}
        </span>
      </div>

      <div className="mono muted">Règle : {prevision.regle}</div>
    </section>
  );
}
