import { useId } from "react";

export interface TabItem {
  id: string;
  label: string;
  /** Compteur affiché entre parenthèses, ex. « Propositions en attente (3) ». */
  count?: number;
}

/** Onglets de la charte : filet bas, onglet actif en primaire + traits 2 px.
 *  Accessibilité : role="tablist"/"tab", flèches gauche/droite. */
export function Tabs({
  items,
  activeId,
  onChange,
  ariaLabel,
}: {
  items: ReadonlyArray<TabItem>;
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel: string;
}) {
  const baseId = useId();

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const idx = items.findIndex((t) => t.id === activeId);
    if (idx < 0) return;
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (idx + 1) % items.length;
    if (e.key === "ArrowLeft") next = (idx - 1 + items.length) % items.length;
    if (next === null) return;
    e.preventDefault();
    const target = items[next];
    if (target) {
      onChange(target.id);
      document.getElementById(`${baseId}-tab-${target.id}`)?.focus();
    }
  }

  return (
    <div
      className="tabList"
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
    >
      {items.map((item) => {
        const selected = item.id === activeId;
        return (
          <button
            key={item.id}
            id={`${baseId}-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className={"tab" + (selected ? " isActive" : "")}
            onClick={() => onChange(item.id)}
          >
            {item.label}
            {item.count !== undefined && ` (${item.count})`}
          </button>
        );
      })}
    </div>
  );
}
