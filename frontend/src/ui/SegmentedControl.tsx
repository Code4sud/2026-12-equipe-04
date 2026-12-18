interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

/** Contrôle segmenté de la charte (filtres horizon, seuil de dormance, catégorie).
 *  Groupe radio accessible : clavier et aria-checked gérés par le bouton. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  return (
    <div className="segGroup" role="radiogroup" aria-label={ariaLabel}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={opt.value === value}
          className={"seg" + (opt.value === value ? " isActive" : "")}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
