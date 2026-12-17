/**
 * STOCK-IA — tests des formules normatives (§5 et Annexe B),
 * cas limites compris (division par zéro, valeurs manquantes).
 */

import { describe, expect, it } from 'vitest';

import {
  COEFFICIENT_SECURITE_DEFAUT,
  arrondi2,
  consommationMoyenneJour,
  couvertureJours,
  disponibiliteImmediate,
  estSurstock,
  moisDepuis,
  normaliser,
  noteFournisseur,
  prixTotalHt,
  quantiteCessible,
  stockDisponible,
  stockSecurite,
  valeurImmobilisee,
} from '../src/domain/rules.js';

describe('stock disponible', () => {
  it('soustrait le stock réservé du stock physique', () => {
    expect(stockDisponible(20, 4)).toBe(16);
    expect(stockDisponible(0, 0)).toBe(0);
    // incohérence stock_reserve > stock_physique : disponible négatif borné côté métier
    expect(stockDisponible(2, 5)).toBe(-3);
  });
});

describe('consommation moyenne par jour', () => {
  const sorties = [
    { dateMvt: '2026-11-03', quantite: 2 },
    { dateMvt: '2026-11-13', quantite: 1 },
  ];

  it('divise les sorties de la période par le nombre de jours', () => {
    const { valeur, plage } = consommationMoyenneJour(sorties, '2026-11-01', '2026-11-30');
    expect(valeur.calculable).toBe(true);
    if (valeur.calculable) expect(valeur.valeur).toBeCloseTo(3 / 30, 10);
    expect(plage.quantiteSorties).toBe(3);
    expect(plage.jours).toBe(30);
  });

  it('ignore les sorties hors période', () => {
    const { plage } = consommationMoyenneJour(sorties, '2026-11-10', '2026-11-15');
    expect(plage.quantiteSorties).toBe(1);
  });

  it('signale une période invalide sans inventer de valeur', () => {
    const { valeur } = consommationMoyenneJour(sorties, '2026-12-01', '2026-11-01');
    expect(valeur.calculable).toBe(false);
  });
});

describe('stock de sécurité', () => {
  it('applique conso × délai × coefficient 1,5', () => {
    const g = stockSecurite(0.32, 21);
    expect(g.calculable).toBe(true);
    if (g.calculable) expect(g.valeur).toBeCloseTo(0.32 * 21 * COEFFICIENT_SECURITE_DEFAUT, 10);
  });

  it('accepte un coefficient paramétré', () => {
    const g = stockSecurite(1, 10, 2);
    if (g.calculable) expect(g.valeur).toBe(20);
  });

  it('conso nulle → stock de sécurité nul (juste)', () => {
    const g = stockSecurite(0, 10);
    if (g.calculable) expect(g.valeur).toBe(0);
  });
});

describe('quantité cessible', () => {
  it('ne descend jamais sous zéro', () => {
    expect(quantiteCessible(16, 10.08)).toBeCloseTo(16 - 10.08, 10);
    expect(quantiteCessible(5, 10)).toBe(0);
    expect(quantiteCessible(0, 0)).toBe(0);
  });
});

describe('couverture en jours', () => {
  it('divise le disponible par la consommation', () => {
    const g = couvertureJours(16, 0.32);
    expect(g.calculable).toBe(true);
    if (g.calculable) expect(g.valeur).toBeCloseTo(50, 10);
  });

  it('consommation nulle → non calculable, explicitement signalé', () => {
    const g = couvertureJours(16, 0);
    expect(g.calculable).toBe(false);
    if (!g.calculable) expect(g.motif).toContain('Consommation nulle');
    expect(Number.isNaN((g as { valeur?: number }).valeur ?? 0)).toBe(false);
  });
});

describe('prix total HT', () => {
  it('respecte la quantité minimale de commande', () => {
    const r = prixTotalHt(21, 2, 4);
    expect(r.quantiteCommandee).toBe(4);
    expect(r.total).toBe(84);
    expect(r.avertissementQuantiteMin).toBe(true);
  });

  it('ne force pas le minimum si la demande est supérieure', () => {
    const r = prixTotalHt(19.5, 10, 4);
    expect(r.quantiteCommandee).toBe(10);
    expect(r.total).toBe(195);
    expect(r.avertissementQuantiteMin).toBe(false);
  });

  it('arrondit à deux décimales', () => {
    const r = prixTotalHt(22.6, 3, 1);
    expect(r.total).toBe(67.8);
  });
});

describe('normalisation et note fournisseur', () => {
  it('la meilleure valeur = 100, la pire = 0', () => {
    // prix (sens décroissant) : le moins cher = 100, le plus cher = 0
    expect(normaliser(100, [100, 200], 'decroissant')).toBe(100);
    expect(normaliser(200, [100, 200], 'decroissant')).toBe(0);
    // délai (sens décroissant) : le plus court = 100
    expect(normaliser(3, [3, 8], 'decroissant')).toBe(100);
    expect(normaliser(150, [100, 200], 'croissant')).toBeCloseTo(50, 10);
  });

  it('offre unique → 100 (aucune comparaison possible, signalée)', () => {
    expect(normaliser(999, [999], 'decroissant')).toBe(100);
    expect(normaliser(0, [0, 0], 'decroissant')).toBe(100);
  });

  it('note = 60 % prix + 30 % délai + 10 % disponibilité', () => {
    // offre la moins chère (100), délai le plus long (0), dispo immédiate (100)
    const note = noteFournisseur({ normPrix: 100, normDelai: 0, normDispo: 100 });
    expect(note).toBeCloseTo(100 * (0.6 * 1 + 0.3 * 0 + 0.1 * 1), 10);
  });

  it('trois composantes à 100 → note 100', () => {
    expect(noteFournisseur({ normPrix: 100, normDelai: 100, normDispo: 100 })).toBe(100);
  });

  it('disponibilité immédiate : 100 ou 0 selon le libellé', () => {
    expect(disponibiliteImmediate('disponible')).toBe(100);
    expect(disponibiliteImmediate('Disponible')).toBe(100);
    expect(disponibiliteImmediate('sous_48h')).toBe(0);
  });
});

describe('dormance et surstock', () => {
  it('calcule les mois depuis la dernière sortie', () => {
    expect(moisDepuis('2025-12-15', '2026-12-15')).toBeCloseTo(12, 1);
  });

  it('aucune sortie connue → dormance infinie (signalée)', () => {
    expect(moisDepuis(null, '2026-12-15')).toBe(Number.POSITIVE_INFINITY);
  });

  it('surstock : couverture > 18 mois, conso nulle avec stock positif', () => {
    expect(estSurstock(10, 0.1)).toBe(false); // 100 jours < 18 mois
    expect(estSurstock(600, 0.1)).toBe(true); // 6000 jours > 18 mois → surstock
    expect(estSurstock(0, 0)).toBe(false);
    expect(estSurstock(5, 0)).toBe(true); // stock fantôme sans consommation
    expect(estSurstock(100, 1)).toBe(false); // 100 jours
  });
});

describe('valeur immobilisée et arrondi monétaire', () => {
  it('multiplie PMP × quantité', () => {
    expect(valeurImmobilisee(21.8, 24)).toBe(523.2);
    expect(valeurImmobilisee(189, 6)).toBe(1134);
  });

  it("n'arrondit qu'à la fin", () => {
    // (1/3) × 3 = 1 exactement, pas 0,99…
    expect(arrondi2(1 / 3 * 3)).toBe(1);
  });
});
