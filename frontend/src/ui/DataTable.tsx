import { Fragment, useState, type ReactNode } from "react";
import { Button } from "./Button";

const LIGNES_PAR_PAGE = 5;

export interface Column<T> {
  /** Identifiant stable de la colonne. */
  id: string;
  header: ReactNode;
  /** Cellule du corps, à partir de la ligne. */
  cell: (row: T) => ReactNode;
  /** Alignement des chiffres à droite (chiffres tabulaires). */
  numeric?: boolean;
  /** Largeur CSS du têtière (ex. « 12% »). */
  width?: string;
}

/** Tableau de la charte : filets 1 px, têtière sur fond `field`, 13 px.
 *  Scroll horizontal sous la largeur du contenu. Vrais en-têtes `<th scope="col">`. */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  minWidth,
  emptyLabel,
  footer,
  detail,
}: {
  columns: ReadonlyArray<Column<T>>;
  rows: ReadonlyArray<T>;
  rowKey: (row: T, index: number) => string;
  /** Largeur minimale avant scroll horizontal (ex. « 640px »). */
  minWidth?: string;
  emptyLabel?: string;
  footer?: ReactNode;
  /** Sous-ligne dépliable (ex. calcul et sources d'une alerte), ouverte par un bouton en fin de ligne. */
  detail?: { libelle: string; contenu: (row: T) => ReactNode };
}) {
  const [ouvertes, setOuvertes] = useState<ReadonlySet<string>>(new Set());
  const basculer = (cle: string) =>
    setOuvertes((s) => {
      const n = new Set(s);
      if (!n.delete(cle)) n.add(cle);
      return n;
    });
  const nbColonnes = columns.length + (detail ? 1 : 0);
  const [page, setPage] = useState(0);
  const nbPages = Math.max(1, Math.ceil(rows.length / LIGNES_PAR_PAGE));
  // Si les lignes changent (nouvelle recherche, filtre), la page courante peut ne plus exister.
  const pageCourante = Math.min(page, nbPages - 1);
  const debut = pageCourante * LIGNES_PAR_PAGE;

  return (
    <div className="tableWrap">
      <table className="table" style={minWidth ? { minWidth } : undefined}>
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.id}
                scope="col"
                className={col.numeric ? "num" : undefined}
                style={col.width ? { width: col.width } : undefined}
              >
                {col.header}
              </th>
            ))}
            {detail && (
              <th scope="col" className="detailCell">
                <span className="fr-sr-only">{detail.libelle}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={nbColonnes} className="tableEmpty">
                {emptyLabel ?? "Aucune ligne."}
              </td>
            </tr>
          ) : (
            rows.slice(debut, debut + LIGNES_PAR_PAGE).map((row, j) => {
              const cle = rowKey(row, debut + j);
              const ouverte = ouvertes.has(cle);
              return (
                <Fragment key={cle}>
                  <tr>
                    {columns.map((col) => (
                      <td key={col.id} className={col.numeric ? "num" : undefined}>
                        {col.cell(row)}
                      </td>
                    ))}
                    {detail && (
                      <td className="detailCell">
                        <button
                          type="button"
                          className="detailToggle"
                          aria-expanded={ouverte}
                          aria-controls={`detail-${cle}`}
                          aria-label={detail.libelle}
                          title={detail.libelle}
                          onClick={() => basculer(cle)}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M6 9l6 6 6-6" />
                          </svg>
                        </button>
                      </td>
                    )}
                  </tr>
                  {/* Toujours rendue pour pouvoir se dérouler et s'enrouler ; masquée (visibility) une fois fermée. */}
                  {detail && (
                    <tr id={`detail-${cle}`} className={`detailRow${ouverte ? " isOpen" : ""}`}>
                      <td colSpan={nbColonnes}>
                        <div className="detailVolet">
                          <div className="detailInterieur">
                            <div className="detailContenu">{detail.contenu(row)}</div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })
          )}
        </tbody>
      </table>
      {nbPages > 1 && (
        <nav className="tablePagination" aria-label="Pagination du tableau">
          <Button variant="ghost" onClick={() => setPage(pageCourante - 1)} disabled={pageCourante === 0}>
            ‹ Précédent
          </Button>
          <span aria-live="polite">
            Page {pageCourante + 1} / {nbPages} · {rows.length} lignes
          </span>
          <Button variant="ghost" onClick={() => setPage(pageCourante + 1)} disabled={pageCourante >= nbPages - 1}>
            Suivant ›
          </Button>
        </nav>
      )}
      {footer !== undefined && <div className="tableFoot">{footer}</div>}
    </div>
  );
}
