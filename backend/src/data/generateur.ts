/**
 * STOCK-IA — générateur de jeu de démonstration (§6.2).
 *
 * Jeu FICTIF, identifié comme tel, conforme aux 5 schémas des CSV du sujet :
 * 3 magasins, pièces auto et moto, historique de mouvements cohérent sur plus
 * de 24 mois, anomalies volontaires maîtrisées pour exercer le rapport qualité.
 * Il est généré à la volée par le script versionné : jamais commité, jamais
 * présenté comme donnée du sujet.
 *
 * Déterministe (graine fixe) : même commande, mêmes fichiers, mêmes résultats.
 */

export interface FichierGenere {
  nom: string;
  contenu: string;
}

const decalageDate = (base: Date, jours: number): string => {
  const d = new Date(base.getTime() + jours * 86_400_000);
  return d.toISOString().slice(0, 10);
};

// Graine simple et déterministe (mulberry32)
const aleatoire = (graine: number) => () => {
  graine |= 0;
  graine = (graine + 0x6d2b79f5) | 0;
  let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

interface PieceDef {
  id: string;
  designation: string;
  categorie: 'AUTO' | 'MOTO';
  pmp: number;
  consoMensuelle: number; // consommation moyenne visée par magasin
  saisonnier: boolean; // pics hiver (batteries, freinage) ou été (pneus)
}

const PIECES: PieceDef[] = [
  { id: 'PLAQ-AV-207', designation: 'Jeu de plaquettes de frein avant', categorie: 'AUTO', pmp: 22.6, consoMensuelle: 6, saisonnier: false },
  { id: 'PLQ-207-EQ', designation: 'Plaquettes frein AV équivalent équipementier', categorie: 'AUTO', pmp: 21.8, consoMensuelle: 4, saisonnier: false },
  { id: 'FILT-HUI-55', designation: 'Filtre à huile 55', categorie: 'AUTO', pmp: 6.1, consoMensuelle: 14, saisonnier: false },
  { id: 'FILT-HUI-55B', designation: 'Filt. à huile 55 (autre fabricant)', categorie: 'AUTO', pmp: 5.9, consoMensuelle: 5, saisonnier: false },
  { id: 'BATT-MOTO-12', designation: 'Batterie moto 12Ah', categorie: 'MOTO', pmp: 64.0, consoMensuelle: 3, saisonnier: true },
  { id: 'BATT-MOTO-12C', designation: 'Batterie moto 12 Ah équivalent', categorie: 'MOTO', pmp: 59.9, consoMensuelle: 2, saisonnier: true },
  { id: 'PNEU-MOTO-18', designation: 'Pneu arrière moto 180', categorie: 'MOTO', pmp: 98.0, consoMensuelle: 2.5, saisonnier: true },
  { id: 'PNEU-AV-16', designation: 'Pneu avant 16 pouces', categorie: 'AUTO', pmp: 76.0, consoMensuelle: 3, saisonnier: true },
  { id: 'DISQ-AV-207', designation: 'Disque de frein avant 207', categorie: 'AUTO', pmp: 54.0, consoMensuelle: 1.2, saisonnier: false },
  { id: 'AMOR-MOTO-AR', designation: 'Amortisseur arrière moto', categorie: 'MOTO', pmp: 121.0, consoMensuelle: 0.35, saisonnier: false },
  { id: 'FILT-AIR-77', designation: 'Filtre à air 77', categorie: 'AUTO', pmp: 12.4, consoMensuelle: 5, saisonnier: false },
  // Référence dormante volontaire : aucune sortie depuis plus de 24 mois
  { id: 'KIT-CLIM-OLD', designation: 'Kit climatisation ancienne génération', categorie: 'AUTO', pmp: 189.0, consoMensuelle: 0, saisonnier: false },
];

const EQUIVALENCES: Array<[string, string, string, 'OEM' | 'EQUIPEMENTIER', string]> = [
  ['PLAQ-AV-207', 'EQ-PLAQ-207', 'Fabricant anonymisé A', 'OEM', 'A-207'],
  ['PLQ-207-EQ', 'EQ-PLAQ-207', 'Fabricant anonymisé B', 'EQUIPEMENTIER', 'B-207EQ'],
  ['FILT-HUI-55', 'EQ-FILT-55', 'Fabricant anonymisé A', 'OEM', 'A-55'],
  ['FILT-HUI-55B', 'EQ-FILT-55', 'Fabricant anonymisé C', 'EQUIPEMENTIER', 'C-55B'],
  ['BATT-MOTO-12', 'EQ-BATT-12', 'Fabricant anonymisé A', 'OEM', 'A-B12'],
  ['BATT-MOTO-12C', 'EQ-BATT-12', 'Fabricant anonymisé C', 'EQUIPEMENTIER', 'C-B12'],
];

const VEHICULES: Record<string, string> = {
  'PLAQ-AV-207': 'VEH-PEU-207',
  'PLQ-207-EQ': 'VEH-PEU-207',
  'FILT-HUI-55': 'VEH-REN-MASTER',
  'FILT-HUI-55B': 'VEH-REN-MASTER',
  'BATT-MOTO-12': 'VEH-YAM-MT07',
  'BATT-MOTO-12C': 'VEH-YAM-MT07|VEH-HON-CB500',
  'PNEU-MOTO-18': 'VEH-YAM-MT07',
  'PNEU-AV-16': 'VEH-REN-MASTER',
  'DISQ-AV-207': 'VEH-PEU-207',
  'AMOR-MOTO-AR': 'VEH-HON-CB500',
  'FILT-AIR-77': 'VEH-REN-MASTER',
  'KIT-CLIM-OLD': 'VEH-PEU-207',
};

const MAGASINS = [
  { id: 'MAG_01', zone: 'Zone A', delaiTransfert: 1, cout: 8.2 },
  { id: 'MAG_02', zone: 'Zone B', delaiTransfert: 2, cout: 12.5 },
  { id: 'MAG_03', zone: 'Zone C', delaiTransfert: 1, cout: 7.9 },
];

const FOURNISSEURS = [
  { id: 'FOUR_01', delai: 5, ecartPrix: 1.0, dispo: 'disponible' },
  { id: 'FOUR_02', delai: 8, ecartPrix: 0.92, dispo: 'disponible' },
  { id: 'FOUR_03', delai: 3, ecartPrix: 1.12, dispo: 'sous_48h' },
];

/**
 * Génère le contenu des 5 CSV de démonstration.
 * @param dateReference date d'extraction des stocks (ISO)
 * @param moisHistorique profondeur d'historique souhaitée (défaut 27)
 */
export function genererJeuDeDemo(dateReference = '2026-12-15', moisHistorique = 27): FichierGenere[] {
  const rand = aleatoire(20261218);
  const base = new Date(dateReference);
  const joursHistorique = moisHistorique * 30;

  // ── referentiel_magasins.csv ─────────────────────────────────
  const magasinsCsv = [
    'id_magasin;zone_anon;delai_transfert_interne_jours;cout_expedition_estime',
    ...MAGASINS.map((m) => `${m.id};${m.zone};${m.delaiTransfert};${m.cout.toFixed(2)}`),
  ].join('\n');

  // ── referentiel_equivalences.csv ─────────────────────────────
  const eqCsv = [
    'id_piece;id_equivalence;fabricant_anon;type_fabricant;ref_fabricant;ids_vehicules_compatibles;designation;categorie',
    ...EQUIVALENCES.map(
      ([idPiece, idEq, fab, type, ref]) =>
        `${idPiece};${idEq};${fab};${type};${ref};${VEHICULES[idPiece] ?? ''};${PIECES.find((p) => p.id === idPiece)?.designation ?? ''};${PIECES.find((p) => p.id === idPiece)?.categorie ?? 'AUTO'}`
    ),
  ].join('\n');

  // ── mouvements_stocks.csv (historique cohérent, plus de 24 mois) ─
  const mouvements: string[] = ['id_mouvement;id_magasin;id_piece;type_mvt;quantite;date_mvt;designation;categorie'];
  let numeroMvt = 1;
  const derniereSortie = new Map<string, string>(); // clé magasin::piece
  for (const m of MAGASINS) {
    for (const p of PIECES) {
      // Le magasin pilote choisi pour le scénario 1 (MAG_01) est volontairement
      // à sec sur la pièce moto BATT-MOTO-12 : ses sorties sont anciennes.
      const scenarioVide = m.id === 'MAG_01' && (p.id === 'BATT-MOTO-12' || p.id === 'BATT-MOTO-12C');
      const conso = scenarioVide ? 0.15 : p.consoMensuelle * (0.6 + rand() * 0.9);
      const nbSorties = Math.max(0, Math.round((conso * moisHistorique) / 2));
      for (let k = 0; k < nbSorties; k++) {
        const joursAvant = Math.floor(rand() * joursHistorique);
        // Saisonnalité : batteries et freinage en hiver, pneus avant l'été
        const date = decalageDate(base, -joursAvant);
        const mois = new Date(date).getMonth();
        if (p.saisonnier) {
          const hiver = p.id.startsWith('BATT');
          if (hiver && mois >= 4 && mois <= 8) continue;
          if (!hiver && mois <= 2) continue;
        }
        const quantite = 1 + Math.floor(rand() * 3);
        mouvements.push(
          `MVT-${String(numeroMvt).padStart(5, '0')};${m.id};${p.id};SORTIE;${quantite};${date};${p.designation};${p.categorie}`
        );
        const cle = `${m.id}::${p.id}`;
        const actuelle = derniereSortie.get(cle);
        if (!actuelle || date > actuelle) derniereSortie.set(cle, date);
        numeroMvt++;
      }
      // Entrées d'approvisionnement régulières
      for (let k = 0; k < Math.ceil(moisHistorique / 4); k++) {
        const joursAvant = Math.floor(rand() * joursHistorique);
        mouvements.push(
          `MVT-${String(numeroMvt).padStart(5, '0')};${m.id};${p.id};ENTREE;${4 + Math.floor(rand() * 12)};${decalageDate(base, -joursAvant)};${p.designation};${p.categorie}`
        );
        numeroMvt++;
      }
    }
  }
  // Le kit climatisation ancien n'a AUCUNE sortie enregistrée : dormant 24 mois
  // (déjà le cas : consoMensuelle = 0).

  const mouvementsCsv = mouvements.join('\n');

  // ── stocks_magasins.csv ──────────────────────────────────────
  const stocks = ['id_magasin;id_piece;designation;categorie;stock_physique;stock_reserve;seuil_min;pmp_euro;date_extraction'];
  for (const m of MAGASINS) {
    for (const p of PIECES) {
      const conso = p.consoMensuelle;
      let stockPhysique = Math.round(conso * (1 + rand() * 3));
      if (m.id === 'MAG_01' && p.id === 'BATT-MOTO-12') stockPhysique = 1; // rupture anticipée visée
      if (m.id === 'MAG_03' && p.id === 'PLQ-207-EQ') stockPhysique = 24; // excédent cédable, scénario 1
      if (p.id === 'KIT-CLIM-OLD') stockPhysique = m.id === 'MAG_02' ? 6 : 2; // stock dormant
      if (m.id === 'MAG_01' && p.id === 'PLQ-207-EQ') stockPhysique = 0; // absence locale du scénario 1
      const stockReserve = Math.min(stockPhysique, Math.floor(rand() * 3));
      stocks.push(
        `${m.id};${p.id};${p.designation};${p.categorie};${stockPhysique};${stockReserve};${Math.max(1, Math.round(conso * 0.6))};${p.pmp.toFixed(2)};${dateReference}`
      );
    }
  }
  const stocksCsv = stocks.join('\n');

  // ── catalogue_fournisseurs.csv ───────────────────────────────
  const catalogue = ['id_fournisseur;id_piece;prix_unitaire_ht;delai_livraison_jours;quantite_min_commande;disponibilite;designation;categorie'];
  for (const f of FOURNISSEURS) {
    for (const p of PIECES) {
      if (p.id === 'KIT-CLIM-OLD') continue; // plus référencé chez les fournisseurs
      const prix = p.pmp * f.ecartPrix;
      catalogue.push(
        `${f.id};${p.id};${prix.toFixed(2)};${f.delai};${f.id === 'FOUR_02' ? 10 : 2};${f.dispo};${p.designation};${p.categorie}`
      );
    }
  }
  // Anomalie volontaire maîtrisée : une ligne avec prix manquant (qualité)
  catalogue.push('FOUR_03;PNEU-MOTEUR-X99;;7;2;disponible;Référence orpheline du catalogue;AUTO');
  const catalogueCsv = catalogue.join('\n');

  return [
    { nom: 'referentiel_magasins.csv', contenu: magasinsCsv },
    { nom: 'referentiel_equivalences.csv', contenu: eqCsv },
    { nom: 'mouvements_stocks.csv', contenu: mouvementsCsv },
    { nom: 'stocks_magasins.csv', contenu: stocksCsv },
    { nom: 'catalogue_fournisseurs.csv', contenu: catalogueCsv },
  ];
}
