/**
 * STOCK-IA — index du JeuDonnees.
 *
 * Les moteurs (alertes, dormants, prévisions, cascade) parcourent 10 000+
 * stocks et 11 000+ pièces sur les CSV réels. Les recherches linéaires
 * (`.find`, `.filter` sur tout le jeu) dans les boucles donnaient une
 * complexité cubique : l'event loop restait bloqué plusieurs minutes.
 *
 * Cet index est construit UNE fois par jeu (WeakMap : il suit le cycle de vie
 * de l'objet, aucun cache ne fuit) et donne des accès O(1).
 */

import {
  Equivalence,
  JeuDonnees,
  Magasin,
  Mouvement,
  OffreFour,
  Piece,
  Stock,
} from './types.js';

export interface IndexJeu {
  magasin(idMagasin: string): Magasin | null;
  piece(idPiece: string): Piece | null;
  stock(idMagasin: string, idPiece: string): Stock | null;
  stocksDePiece(idPiece: string): Stock[];
  sorties(idMagasin: string, idPiece: string): Mouvement[];
  catalogueDePiece(idPiece: string): OffreFour[];
  equivalencesDePiece(idPiece: string): Equivalence[];
  /** Pièces partageant un `id_equivalence` avec celle-ci (graphe d'équivalences). */
  piecesDuGroupe(idPiece: string): string[];
  vehiculesDePiece(idPiece: string): string[];
  /** N° de ligne (1-based) de la ligne de stock dans stocks_magasins.csv. */
  ligneStock(idMagasin: string, idPiece: string): number | null;
  /** N° de lignes (1-based) des équivalences d'une pièce. */
  lignesEquivalence(idPiece: string): number[];
}

const cache = new WeakMap<JeuDonnees, IndexJeu>();

const cle = (idMagasin: string, idPiece: string): string => `${idMagasin}\u0000${idPiece}`;

export function indexerJeu(jeu: JeuDonnees): IndexJeu {
  const existant = cache.get(jeu);
  if (existant) return existant;

  const magasins = new Map(jeu.magasins.map((m) => [m.idMagasin, m]));
  const pieces = new Map(jeu.pieces.map((p) => [p.idPiece, p]));
  const stocks = new Map<string, Stock>();
  const stocksParPiece = new Map<string, Stock[]>();
  const ligneParCle = new Map<string, number>();
  jeu.stocks.forEach((s, i) => {
    stocks.set(cle(s.idMagasin, s.idPiece), s);
    ligneParCle.set(cle(s.idMagasin, s.idPiece), i + 1);
    const liste = stocksParPiece.get(s.idPiece) ?? [];
    liste.push(s);
    stocksParPiece.set(s.idPiece, liste);
  });

  const sorties = new Map<string, Mouvement[]>();
  for (const m of jeu.mouvements) {
    if (m.typeMvt !== 'SORTIE') continue;
    const k = cle(m.idMagasin, m.idPiece);
    const liste = sorties.get(k) ?? [];
    liste.push(m);
    sorties.set(k, liste);
  }

  const catalogue = new Map<string, OffreFour[]>();
  for (const o of jeu.catalogue) {
    const liste = catalogue.get(o.idPiece) ?? [];
    liste.push(o);
    catalogue.set(o.idPiece, liste);
  }

  const equivalenceParPiece = new Map<string, Equivalence[]>();
  const lignesEquivalence = new Map<string, number[]>();
  const piecesParGroupe = new Map<string, Set<string>>();
  jeu.equivalences.forEach((e, i) => {
    const liste = equivalenceParPiece.get(e.idPiece) ?? [];
    liste.push(e);
    equivalenceParPiece.set(e.idPiece, liste);
    const lignes = lignesEquivalence.get(e.idPiece) ?? [];
    lignes.push(i + 1);
    lignesEquivalence.set(e.idPiece, lignes);
    const groupe = piecesParGroupe.get(e.idEquivalence) ?? new Set<string>();
    groupe.add(e.idPiece);
    piecesParGroupe.set(e.idEquivalence, groupe);
  });

  const vehiculesParPiece = new Map<string, string[]>();
  for (const c of jeu.compatibilites) {
    const liste = vehiculesParPiece.get(c.idPiece) ?? [];
    liste.push(c.idVehicule);
    vehiculesParPiece.set(c.idPiece, liste);
  }

  const index: IndexJeu = {
    magasin: (id) => magasins.get(id) ?? null,
    piece: (id) => pieces.get(id) ?? null,
    stock: (idMagasin, idPiece) => stocks.get(cle(idMagasin, idPiece)) ?? null,
    stocksDePiece: (idPiece) => stocksParPiece.get(idPiece) ?? [],
    sorties: (idMagasin, idPiece) => sorties.get(cle(idMagasin, idPiece)) ?? [],
    catalogueDePiece: (idPiece) => catalogue.get(idPiece) ?? [],
    equivalencesDePiece: (idPiece) => equivalenceParPiece.get(idPiece) ?? [],
    piecesDuGroupe: (idPiece) => {
      const groupes = equivalenceParPiece.get(idPiece) ?? [];
      const resultat = new Set<string>([idPiece]);
      for (const e of groupes) {
        for (const p of piecesParGroupe.get(e.idEquivalence) ?? []) resultat.add(p);
      }
      return [...resultat];
    },
    vehiculesDePiece: (idPiece) => vehiculesParPiece.get(idPiece) ?? [],
    ligneStock: (idMagasin, idPiece) => ligneParCle.get(cle(idMagasin, idPiece)) ?? null,
    lignesEquivalence: (idPiece) => lignesEquivalence.get(idPiece) ?? [],
  };

  cache.set(jeu, index);
  return index;
}
