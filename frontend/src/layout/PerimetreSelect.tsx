import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Perimetre = "Tous les magasins" | "MAG_01" | "MAG_02" | "MAG_03";

interface PerimetreContextValue {
  perimetre: Perimetre;
  setPerimetre: (p: Perimetre) => void;
}

const PerimetreContext = createContext<PerimetreContextValue | null>(null);

export function PerimetreProvider({ children }: { children: ReactNode }) {
  const [perimetre, setPerimetre] = useState<Perimetre>("Tous les magasins");
  const value = useMemo(
    () => ({ perimetre, setPerimetre }),
    [perimetre],
  );
  return (
    <PerimetreContext.Provider value={value}>
      {children}
    </PerimetreContext.Provider>
  );
}

export function usePerimetre(): PerimetreContextValue {
  const ctx = useContext(PerimetreContext);
  if (!ctx) {
    throw new Error("usePerimetre doit être utilisé dans <PerimetreProvider>");
  }
  return ctx;
}

/** Sélecteur de périmètre du header (écrans Main et Pilotage des wireframes). */
export function PerimetreSelect({
  value,
  onChange,
}: {
  value: Perimetre;
  onChange: (p: Perimetre) => void;
}) {
  const handle = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      onChange(e.target.value as Perimetre);
    },
    [onChange],
  );

  return (
    <label className="perimetre">
      Périmètre
      <select className="select" value={value} onChange={handle}>
        <option>Tous les magasins</option>
        <option>MAG_01</option>
        <option>MAG_02</option>
        <option>MAG_03</option>
      </select>
    </label>
  );
}
