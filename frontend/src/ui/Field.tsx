import { useId, type ReactNode } from "react";

/** Champ de saisie de la charte : fond `field`, soulignement 2 px,
 *  coins 6 px hauts, hauteur 44 px. Label réellement relié, message d'erreur
 *  annoncé via aria-describedby. */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Contrôle (input, select…) à placer dans le champ. */
  children: (props: {
    id: string;
    "aria-describedby": string | undefined;
    "aria-invalid": boolean | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy =
    [hint !== undefined ? hintId : null, error !== undefined ? errId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <label
      className={"field" + (error !== undefined ? " hasError" : "")}
      htmlFor={id}
    >
      <span className="fieldLabel">{label}</span>
      {children({
        id,
        "aria-describedby": describedBy,
        "aria-invalid": error !== undefined ? true : undefined,
      })}
      {hint !== undefined && (
        <span id={hintId} className="fieldHint">
          {hint}
        </span>
      )}
      {error !== undefined && (
        <em id={errId} className="fieldError">
          {error}
        </em>
      )}
    </label>
  );
}

/** Variante select de la charte (même habillage que les champs). */
export function FieldSelect({
  label,
  hint,
  error,
  ...rest
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(p) => <select className="input inputSelect" {...p} {...rest} />}
    </Field>
  );
}

/** Variante input texte/nombre de la charte. */
export function FieldInput({
  label,
  hint,
  error,
  ...rest
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(p) => <input className="input" {...p} {...rest} />}
    </Field>
  );
}
