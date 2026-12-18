import { formatDate, formatEuro, formatJours, formatNombre } from "../domain/format";
import type { NonCalculable } from "../domain/types";

export interface DonneesBonCommande {
  /** « Proposition de commande » avant validation, « Bon de commande » après. */
  titre: string;
  statut: string;
  fournisseur: string;
  magasin: string;
  reference: string;
  designation: string;
  fabricant?: string;
  refFabricant?: string;
  quantite: number;
  quantiteMinAppliquee: boolean;
  prixUnitaireHT: number | NonCalculable;
  prixTotalHT: number | NonCalculable;
  delaiJours: number | NonCalculable;
  dateDonnees: string;
}

const echapper = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Ouvre la boîte d'impression du navigateur sur un bon mis en page :
 *  « Enregistrer au format PDF » produit le fichier, sans dépendance ajoutée.
 *  Aucun calcul : les montants sont ceux renvoyés par l'API. */
export function imprimerBonCommande(b: DonneesBonCommande) {
  const aujourdhui = new Date();
  const numero = `${b.titre === "Bon de commande" ? "BC" : "PC"}-${aujourdhui.toISOString().slice(0, 10).replace(/-/g, "")}-${b.reference}`;
  const e = (v: string) => echapper(v);

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>${e(numero)}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  * { box-sizing: border-box; }
  body { font-family: "Marianne", Arial, sans-serif; color: #161616; font-size: 11pt; margin: 0; }
  header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #000091; padding-bottom: 12px; }
  h1 { font-size: 20pt; margin: 0 0 4px; color: #000091; }
  .muted { color: #666; }
  .meta { text-align: right; line-height: 1.6; }
  .parties { display: flex; gap: 24px; margin: 22px 0; }
  .partie { flex: 1; border: 1px solid #ddd; border-radius: 4px; padding: 10px 12px; }
  .partie h2 { font-size: 9pt; text-transform: uppercase; letter-spacing: .04em; color: #666; margin: 0 0 6px; }
  .partie p { margin: 0; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th { background: #f0f0f0; text-align: left; font-size: 9pt; padding: 8px; border-bottom: 1px solid #ccc; }
  td { padding: 10px 8px; border-bottom: 1px solid #e5e5e5; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; }
  .mono { font-family: "Courier New", monospace; font-size: 10pt; }
  .totaux { margin-left: auto; width: 45%; margin-top: 16px; }
  .totaux td { border: none; padding: 4px 8px; }
  .totaux tr.total td { border-top: 2px solid #161616; font-weight: 700; font-size: 12pt; padding-top: 8px; }
  .conditions { margin-top: 28px; font-size: 9.5pt; line-height: 1.6; }
  footer { margin-top: 40px; font-size: 8.5pt; color: #666; border-top: 1px solid #ddd; padding-top: 8px; }
</style></head>
<body>
  <header>
    <div>
      <h1>${e(b.titre)}</h1>
      <div class="muted">STOCK-IA · réseau de magasins</div>
    </div>
    <div class="meta">
      <div><strong>N°</strong> ${e(numero)}</div>
      <div><strong>Date</strong> ${e(formatDate(aujourdhui.toISOString()))}</div>
      <div><strong>Statut</strong> ${e(b.statut)}</div>
    </div>
  </header>

  <div class="parties">
    <div class="partie"><h2>Fournisseur</h2><p>${e(b.fournisseur)}</p></div>
    <div class="partie"><h2>Livrer à</h2><p>${e(b.magasin)}</p></div>
  </div>

  <table>
    <thead><tr>
      <th>Code article</th><th>Désignation</th><th>Constructeur</th><th>Réf. constructeur</th>
      <th class="num">Qté</th><th class="num">PU HT</th><th class="num">Total HT</th>
    </tr></thead>
    <tbody><tr>
      <td class="mono">${e(b.reference)}</td>
      <td>${e(b.designation)}</td>
      <td>${e(b.fabricant ?? "-")}</td>
      <td class="mono">${e(b.refFabricant ?? "-")}</td>
      <td class="num">${e(formatNombre(b.quantite))}</td>
      <td class="num">${e(formatEuro(b.prixUnitaireHT))}</td>
      <td class="num">${e(formatEuro(b.prixTotalHT))}</td>
    </tr></tbody>
  </table>

  <table class="totaux">
    <tr class="total"><td>Total HT</td><td class="num">${e(formatEuro(b.prixTotalHT))}</td></tr>
  </table>

  <div class="conditions">
    <div><strong>Délai de livraison :</strong> ${e(formatJours(b.delaiJours))}</div>
    ${b.quantiteMinAppliquee ? "<div>Quantité minimale de commande du fournisseur appliquée.</div>" : ""}
  </div>

  <footer>
    Document généré le ${e(formatDate(aujourdhui.toISOString()))} · données du ${e(formatDate(b.dateDonnees))}.
    Montants hors taxes issus du catalogue fournisseur.
  </footer>
</body></html>`;

  // Iframe masquée plutôt qu'une fenêtre : pas de blocage de pop-up.
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  const win = iframe.contentWindow!;
  win.onafterprint = () => iframe.remove();
  setTimeout(() => {
    win.focus();
    win.print();
  }, 100);
}
