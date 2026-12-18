import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** Indique qu'une icône seule est affichée : l'aria-label est alors obligatoire. */
  iconOnly?: boolean;
  children: ReactNode;
}

/** Bouton de la charte ERP SGAMI : quatre variantes, hauteur 40 px minimale
 *  (cible RGAA), coins arrondis 6 px, texte 14 px medium. */
export function Button({
  variant = "secondary",
  iconOnly = false,
  className = "",
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`btn btn-${variant}${iconOnly ? " btn-icon" : ""}${className ? ` ${className}` : ""}`}
      {...rest}
    >
      {children}
    </button>
  );
}
