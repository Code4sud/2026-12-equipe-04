/**
 * STOCK-IA — génération d'un jeu de 5 CSV ENTIÈREMENT FICTIF, conforme aux
 * schémas et aux règles du contrôle (`src/data/validation.ts`, §8 de la doc).
 *
 * Usage : npm run db:fake [-- dossier]      (défaut : backend/data-fictif)
 *
 * Aucun lien avec les données du sujet : identifiants, désignations, prix,
 * quantités et dates sont inventés. Déterministe (graine fixe).
 * N'écrit JAMAIS dans backend/data (les CSV réels du sujet y vivent).
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const DOSSIER = resolve(process.argv[2] ?? 'data-fictif');
const GRAINE = 20261217;

// Générateur pseudo-aléatoire déterministe (mulberry32)
function alea(graine: number): () => number {
  let g = graine >>> 0;
  return () => {
    g = (g + 0x6d2b79f5) >>> 0;
    let t = Math.imul(g ^ (g >>> 15), 1 | g);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = alea(GRAINE);
const entre = (min: number, max: number): number => Math.floor(rand() * (max - min + 1)) + min;
const choix = <T>(liste: readonly T[]): T => liste[Math.floor(rand() * liste.length)]!;
const pad = (n: number, lg: number): string => String(n).padStart(lg, '0');

// ── Référentiel magasins (4 points fictifs) ────────────────────
const MAGASINS = [
  { id: 'MAG_21', zone: 'ZONE_K', delai: 1, cout: 8.9 },
  { id: 'MAG_22', zone: 'ZONE_L', delai: 2, cout: 12.4 },
  { id: 'MAG_23', zone: 'ZONE_M', delai: 3, cout: 16.2 },
  { id: 'MAG_24', zone: 'ZONE_N', delai: 1, cout: 6.5 },
];

// ── Fournisseurs fictifs ────────────────────────────────────────
const FOURNISSEURS = ['FOUR_31', 'FOUR_32', 'FOUR_33', 'FOUR_34', 'FOUR_35', 'FOUR_36'];

// ── Désignations fictives (aucune reprise des CSV réels) ────────
const MOTS = ['COURROIE', 'FILTRE', 'ROULEMENT', 'JOINT', 'BOUGIE', 'DISQUE', 'PLAQUETTE',
  'BATTERIE', 'ALTERNATEUR', 'DEMARREUR', 'AMORTISSEUR', 'RESSORT', 'SILENCIEUX', 'RADIATEUR',
  'POMPE', 'SONDE', 'CAPTEUR', 'COURANT', 'ETRIER', 'MACHOIRE', 'CABLE', 'DURITE', 'TAMBOUR',
  'COMPRESSEUR', 'CONDENSEUR', 'EMBRAYAGE', 'POULIE', 'TENDEUR', 'GALET', 'BALAI', 'BUSE',
  'BAGUE', 'CROISILLON', 'SILENTBLOC', 'ROTULE', 'TRIANGLE', 'BERCEAU', 'PNEUMATIQUE'];
const SUFFIXES = ['AV', 'AR', 'G', 'D', 'H', 'B', 'SUP', 'INF'];
const MODELES = ['KORA', 'VANTIS', 'MERIDIEN', 'SOLSTICE', 'ARCADIE', 'TALISMAN', 'NORDIK',
  'VELOCE', 'ORANA', 'ZENITH'];
const CATEGORIES: Array<'AUTO' | 'MOTO'> = ['AUTO', 'AUTO', 'AUTO', 'AUTO', 'MOTO'];

interface Piece {
  id: string;
  designation: string;
  categorie: 'AUTO' | 'MOTO';
  pmp: number;
  consommation: number; // sorties/mois moyenne
}

const pieces: Piece[] = [];
const familles = ['01', '02', '03', '04', '05', '06', '07', '08'];
const nbBase = 900; // références de base, puis leurs variantes équivalentes

for (let i = 1; i <= nbBase; i++) {
  const famille = choix(familles);
  const categorie = choix(CATEGORIES);
  const id = `${famille}${pad(entre(10, 99), 2)}-${pad(i, 5)}`;
  const designation = `${choix(MOTS)} ${choix(SUFFIXES)} ${choix(MODELES)} ${entre(1, 9)}.${entre(0, 9)}`;
  pieces.push({
    id,
    designation: designation.toUpperCase(),
    categorie,
    pmp: Math.round((entre(320, 42000) / 100) * 100) / 100,
    consommation: rand() < 0.22 ? 0 : Math.round((0.4 + rand() * 7) * 10) / 10,
  });
}

// Variantes équivalentes : ~35 % des références reçoivent un -EQ1
const equivalences: string[] = ['id_piece;id_equivalence;fabricant_anon;type_fabricant;ids_vehicules_compatibles'];
const piecesEquiv: Piece[] = [];
let numEq = 1;
const vehiculesAuto = Array.from({ length: 24 }, (_, i) => `VEH_AUTO_${pad(i + 1, 2)}`);
const vehiculesMoto = Array.from({ length: 10 }, (_, i) => `VEH_MOTO_${pad(i + 1, 2)}`);

for (const p of pieces) {
  const aVariante = rand() < 0.35 && piecesEquiv.length < nbBase;
  const groupe = `EQ_${pad(numEq, 4)}`;
  const veh = p.categorie === 'AUTO' ? vehiculesAuto : vehiculesMoto;
  const nbVeh = entre(1, 3);
  const listeVeh = Array.from({ length: nbVeh }, () => choix(veh)).filter((v, i, a) => a.indexOf(v) === i);
  const fabricant = rand() < 0.55 ? 'FAB_STD' : `FAB_${pad(entre(1, 25), 2)}`;
  const typeF = choix(['OEM', 'EQUIPEMENTIER'] as const);
  equivalences.push(`${p.id};${groupe};${fabricant};${typeF};${listeVeh.join('|')}`);
  if (aVariante) {
    const variante: Piece = {
      id: `${p.id}-EQ1`,
      designation: `${p.designation} EQUIV`,
      categorie: p.categorie,
      pmp: Math.round(p.pmp * (0.82 + rand() * 0.12) * 100) / 100,
      consommation: Math.round(p.consommation * 0.6 * 10) / 10,
    };
    piecesEquiv.push(variante);
    const fabEq = `FAB_EQ_${pad(entre(1, 8), 2)}`;
    const typeEq = typeF === 'OEM' ? 'EQUIPEMENTIER' : 'OEM';
    equivalences.push(
      `${variante.id};${groupe};${fabEq};${typeEq};${listeVeh.join('|')}`
    );
    numEq++;
  } else if (rand() < 0.5) {
    numEq++;
  }
}
const toutesPieces = [...pieces, ...piecesEquiv];

// ── Stocks (instantané au 2026-12-10) ───────────────────────────
const DATE_EXTRACTION = '2026-12-10';
const stocks: string[] = [];
const stockIndex = new Map<string, { dispo: number; pmp: number }>();

for (const m of MAGASINS) {
  for (const p of toutesPieces) {
    // ~55 % des références sont absentes d'un magasin donné
    if (rand() < 0.45) continue;
    const base = Math.max(0, Math.round(p.consommation * (0.5 + rand() * 3.5)));
    const physique = rand() < 0.4 ? 0 : base;
    const reserve = Math.min(physique, entre(0, 3));
    const seuil = p.consommation === 0 ? 1 : Math.max(1, Math.round(p.consommation * 0.7));
    const pmp = p.pmp;
    stocks.push(
      `${m.id};${p.id};${p.designation};${p.categorie};${physique};${reserve};${seuil};${pmp.toFixed(2)};${DATE_EXTRACTION}`
    );
    stockIndex.set(`${m.id}::${p.id}`, { dispo: physique - reserve, pmp });
  }
}

// ── Mouvements sur 24 mois (2024-12-11 → 2026-12-09) ────────────
const FIN = new Date('2026-12-09T00:00:00Z').getTime();
const DEBUT = new Date('2024-12-11T00:00:00Z').getTime();
const JOURS = Math.round((FIN - DEBUT) / 86_400_000);
const mouvements: string[] = [];
let numMvt = 1;
const derniereSortie = new Map<string, string>();

for (const [cle, st] of stockIndex) {
  const [mag, piece] = cle.split('::');
  const p = toutesPieces.find((x) => x.id === piece)!;
  if (st.dispo <= 0 && p.consommation === 0) continue;
  // SORTIES : volume calibré pour rester proche du jeu réel (~6 000 lignes)
  const nbSorties = p.consommation > 0 ? Math.round(p.consommation * 2.2 * (0.5 + rand())) : 0;
  for (let k = 0; k < nbSorties; k++) {
    const jour = entre(0, JOURS);
    const d = new Date(DEBUT + jour * 86_400_000).toISOString().slice(0, 10);
    const q = entre(1, 6);
    mouvements.push(`MVT_${pad(numMvt, 6)};${mag};${piece};SORTIE;${q};${d}`);
    const actuelle = derniereSortie.get(cle);
    if (!actuelle || d > actuelle) derniereSortie.set(cle, d);
    numMvt++;
  }
  // ENTREES (réappro, environ tous les 3 mois)
  const nbEntrees = entre(0, 3);
  for (let k = 0; k < nbEntrees; k++) {
    const jour = entre(0, JOURS);
    const d = new Date(DEBUT + jour * 86_400_000).toISOString().slice(0, 10);
    mouvements.push(`MVT_${pad(numMvt, 6)};${mag};${piece};ENTREE;${entre(2, 24)};${d}`);
    numMvt++;
  }
}

// Quelques mouvements TRANSFERT (sens entre magasins fictifs), bien formés
for (let k = 0; k < 40; k++) {
  const m1 = choix(MAGASINS);
  const m2 = MAGASINS.find((x) => x.id !== m1.id && stockIndex.has(`${x.id}::${toutesPieces[0]!.id}`)) ?? MAGASINS[0]!;
  const p = choix(toutesPieces);
  if (!stockIndex.has(`${m1.id}::${p.id}`) || !stockIndex.has(`${m2.id}::${p.id}`)) continue;
  const d = new Date(DEBUT + entre(0, JOURS) * 86_400_000).toISOString().slice(0, 10);
  mouvements.push(`MVT_${pad(numMvt, 6)};${m1.id};${p.id};TRANSFERT;${entre(1, 4)};${d}`);
  numMvt++;
}
mouvements.sort((a, b) => a.slice(a.length - 10).localeCompare(b.slice(b.length - 10)));

// ── Catalogue fournisseurs (2 à 4 offres par référence) ─────────
const catalogue: string[] = [];
const DISPOS = ['EN_STOCK', 'EN_STOCK', 'EN_STOCK', 'STOCK_FAIBLE', 'SUR_COMMANDE'] as const;
for (const p of toutesPieces) {
  const nb = entre(2, 4);
  const deja = new Set<string>();
  for (let k = 0; k < nb; k++) {
    const f = choix(FOURNISSEURS);
    if (deja.has(f)) continue;
    deja.add(f);
    const prix = Math.max(0.5, Math.round(p.pmp * (0.75 + rand() * 0.45) * 100) / 100);
    const delai = entre(1, 21);
    const qmin = choix([1, 1, 2, 5, 10]);
    catalogue.push(`${f};${p.id};${prix.toFixed(2)};${delai};${qmin};${choix(DISPOS)}`);
  }
}

mkdirSync(DOSSIER, { recursive: true });
const ecrire = (nom: string, lignes: string[]): void => {
  writeFileSync(join(DOSSIER, nom), lignes.join('\n') + '\n', 'utf-8');
  console.log(`  ${nom.padEnd(32)} ${String(lignes.length - 1).padStart(6)} lignes`);
};

console.log(`[STOCK-IA] jeu FICTIF → ${DOSSIER}`);
ecrire('referentiel_magasins.csv', [
  'id_magasin;zone_anon;delai_transfert_interne_jours;cout_expedition_estime',
  ...MAGASINS.map((m) => `${m.id};${m.zone};${m.delai};${m.cout.toFixed(2)}`),
]);
ecrire('referentiel_equivalences.csv', equivalences);
ecrire('stocks_magasins.csv', [
  'id_magasin;id_piece;designation;categorie;stock_physique;stock_reserve;seuil_min;pmp_euro;date_extraction',
  ...stocks,
]);
ecrire('mouvements_stocks.csv', [
  'id_mouvement;id_magasin;id_piece;type_mvt;quantite;date_mvt',
  ...mouvements,
]);
ecrire('catalogue_fournisseurs.csv', [
  'id_fournisseur;id_piece;prix_unitaire_ht;delai_livraison_jours;quantite_min_commande;disponibilite',
  ...catalogue,
]);
console.log(`[STOCK-IA] ${toutesPieces.length} références fictives, ${MAGASINS.length} magasins, ${FOURNISSEURS.length} fournisseurs.`);
void derniereSortie;
