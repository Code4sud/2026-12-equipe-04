/**
 * STOCK-IA — tests du contrôle de validation d'un dépôt CSV (§8).
 */

import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { lireEnregistrements } from '../src/data/csv.js';
import { validerDossier } from '../src/data/validation.js';

const ENTETES: Record<string, string> = {
  'referentiel_magasins.csv': 'id_magasin;zone_anon;delai_transfert_interne_jours;cout_expedition_estime',
  'stocks_magasins.csv':
    'id_magasin;id_piece;designation;categorie;stock_physique;stock_reserve;seuil_min;pmp_euro;date_extraction',
  'mouvements_stocks.csv': 'id_mouvement;id_magasin;id_piece;type_mvt;quantite;date_mvt',
  'referentiel_equivalences.csv':
    'id_piece;id_equivalence;fabricant_anon;type_fabricant;ids_vehicules_compatibles',
  'catalogue_fournisseurs.csv':
    'id_fournisseur;id_piece;prix_unitaire_ht;delai_livraison_jours;quantite_min_commande;disponibilite',
};

/** Jeu minimal VALIDE, fictif, conforme aux 5 schémas. */
function jeuValide(): Record<string, string[]> {
  return {
    'referentiel_magasins.csv': ['MAG_11;ZONE_C;1;9.80'],
    'stocks_magasins.csv': ['MAG_11;3310-00041;JOINT SPHERIQUE AVANT R2;AUTO;12;2;6;24.85;2027-02-28'],
    'mouvements_stocks.csv': ['MVT_200001;MAG_11;3310-00041;SORTIE;2;2027-01-12'],
    'referentiel_equivalences.csv': ['3310-00041;EQ_8001;FAB_41;OEM;VEH_AUTO_31|VEH_AUTO_44'],
    'catalogue_fournisseurs.csv': ['FOUR_21;3310-00041;28.40;3;1;EN_STOCK'],
  };
}

function ecrire(jeu: Record<string, string[]>): string {
  const dir = mkdtempSync(join(tmpdir(), 'stockia-valid-'));
  for (const fichier of Object.keys(ENTETES)) {
    const lignes = jeu[fichier];
    if (lignes === undefined) continue; // fichier volontairement absent
    const contenu = lignes.length === 0 ? '' : [ENTETES[fichier]!, ...lignes].join('\n') + '\n';
    writeFileSync(join(dir, fichier), contenu, 'utf-8');
  }
  return dir;
}

const regles = (dir: string): string[] =>
  validerDossier(dir, { dateReference: '2027-03-01' }).constats.map((c) => c.regle);

const bloquants = (dir: string) =>
  validerDossier(dir, { dateReference: '2027-03-01' }).constats.filter((c) => c.gravite === 'BLOQUANT');

/** Lignes hors patron ou hors bornes : mises en quarantaine (REJET), le lot passe. */
const rejets = (dir: string) =>
  validerDossier(dir, { dateReference: '2027-03-01' }).constats.filter((c) => c.gravite === 'REJET');

describe('lecture RFC 4180', () => {
  it('garde un champ cité contenant un retour à la ligne dans un seul enregistrement', () => {
    const enr = lireEnregistrements('a;b;c\n1;"texte\nsur deux lignes";3\n4;5;6\n');
    expect(enr.length).toBe(3);
    expect(enr[1]!.champs[1]).toBe('texte\nsur deux lignes');
    expect(enr[1]!.numero).toBe(2);
    expect(enr[2]!.numero).toBe(4); // le champ multiligne a consommé la ligne 2
    expect(enr[2]!.champs[0]).toBe('4');
  });
});

describe('jeu minimal valide', () => {
  it('est accepté sans aucun bloquant', () => {
    const dir = ecrire(jeuValide());
    const r = validerDossier(dir, { dateReference: '2027-03-01' });
    expect(r.bloquant).toBe(false);
    expect(r.resume.bloquants).toBe(0);
  });
});

describe('F1 — fichier', () => {
  it('bloque quand un fichier attendu est absent', () => {
    const jeu = jeuValide();
    delete jeu['referentiel_magasins.csv'];
    const dir = ecrire(jeu);
    expect(bloquants(dir).some((c) => c.regle === 'F1' && c.fichier === 'referentiel_magasins.csv')).toBe(true);
  });

  it('bloque sur un fichier vide', () => {
    const dir = ecrire({ ...jeuValide(), 'referentiel_magasins.csv': [] });
    expect(bloquants(dir).some((c) => c.regle === 'F1')).toBe(true);
  });
});

describe('C1 — en-tête', () => {
  it('bloque sur une colonne obligatoire absente', () => {
    const dir = mkdtempSync(join(tmpdir(), 'stockia-valid-'));
    const jeu = jeuValide();
    writeFileSync(join(dir, 'referentiel_magasins.csv'), 'id_magasin;zone_anon;delai_transfert_interne_jours\nMAG_11;ZONE_C;1\n');
    for (const f of Object.keys(jeu)) {
      if (f === 'referentiel_magasins.csv') continue;
      writeFileSync(join(dir, f), [ENTETES[f]!, ...jeu[f]!].join('\n') + '\n');
    }
    expect(bloquants(dir).some((c) => c.regle === 'C1' && c.champ === 'cout_expedition_estime')).toBe(true);
  });

  it('signale une colonne inconnue sans bloquer', () => {
    const jeu = jeuValide();
    jeu['mouvements_stocks.csv'] = ['MVT_200001;MAG_11;3310-00041;SORTIE;2;2027-01-12;commentaire_libre'];
    const dir = mkdtempSync(join(tmpdir(), 'stockia-valid-'));
    writeFileSync(
      join(dir, 'mouvements_stocks.csv'),
      ENTETES['mouvements_stocks.csv'] + ';commentaire_libre\n' + jeu['mouvements_stocks.csv']![0] + '\n'
    );
    for (const f of Object.keys(jeu)) {
      if (f === 'mouvements_stocks.csv') continue;
      writeFileSync(join(dir, f), [ENTETES[f]!, ...jeu[f]!].join('\n') + '\n');
    }
    const r = validerDossier(dir, { dateReference: '2027-03-01' });
    expect(r.bloquant).toBe(false);
    expect(r.constats.some((c) => c.regle === 'C1' && c.gravite === 'AVERTISSEMENT')).toBe(true);
  });
});

describe('T1, E1, B1 — types, énumérations, bornes', () => {
  it('rejette (quarantaine) une énumération hors vocabulaire', () => {
    const jeu = jeuValide();
    jeu['stocks_magasins.csv'] = ['MAG_11;3310-00041;JOINT SPHERIQUE AVANT R2;CAMION;12;2;6;24.85;2027-02-28'];
    const dir = ecrire(jeu);
    expect(rejets(dir).some((c) => c.regle === 'E1' && c.champ === 'categorie')).toBe(true);
  });

  it('rejette un identifiant hors patron', () => {
    const jeu = jeuValide();
    jeu['stocks_magasins.csv'] = ['MAG_11;3310-41;JOINT SPHERIQUE AVANT R2;AUTO;12;2;6;24.85;2027-02-28'];
    const dir = ecrire(jeu);
    expect(rejets(dir).some((c) => c.regle === 'T1' && c.champ === 'id_piece')).toBe(true);
  });

  it('rejette une date impossible', () => {
    const jeu = jeuValide();
    jeu['stocks_magasins.csv'] = ['MAG_11;3310-00041;JOINT SPHERIQUE AVANT R2;AUTO;12;2;6;24.85;2027-02-31'];
    const dir = ecrire(jeu);
    expect(rejets(dir).some((c) => c.regle === 'T1' && c.champ === 'date_extraction')).toBe(true);
  });

  it('rejette un prix à zéro', () => {
    const jeu = jeuValide();
    jeu['catalogue_fournisseurs.csv'] = ['FOUR_21;3310-00041;0;3;1;EN_STOCK'];
    const dir = ecrire(jeu);
    expect(rejets(dir).some((c) => c.regle === 'B1' && c.champ === 'prix_unitaire_ht')).toBe(true);
  });

  it('avertit (sans bloquer) au-delà du seuil de revue', () => {
    const jeu = jeuValide();
    jeu['mouvements_stocks.csv'] = ['MVT_200001;MAG_11;3310-00041;SORTIE;250;2027-01-12'];
    const dir = ecrire(jeu);
    const r = validerDossier(dir, { dateReference: '2027-03-01' });
    expect(r.bloquant).toBe(false);
    expect(r.constats.some((c) => c.regle === 'B1' && c.gravite === 'AVERTISSEMENT')).toBe(true);
  });

  it('rejette un jeton de véhicule hors patron', () => {
    const jeu = jeuValide();
    jeu['referentiel_equivalences.csv'] = ['3310-00041;EQ_8001;FAB_41;OEM;VEH_CAMION_01'];
    const dir = ecrire(jeu);
    expect(rejets(dir).some((c) => c.regle === 'T1' && c.champ === 'ids_vehicules_compatibles')).toBe(true);
  });
});

describe('K1, K2, K3 — clés et intégrité', () => {
  it('bloque sur un doublon de stock (magasin, pièce)', () => {
    const jeu = jeuValide();
    jeu['stocks_magasins.csv'] = [
      'MAG_11;3310-00041;JOINT SPHERIQUE AVANT R2;AUTO;12;2;6;24.85;2027-02-28',
      'MAG_11;3310-00041;JOINT SPHERIQUE AVANT R2;AUTO;4;0;6;24.85;2027-02-28',
    ];
    const dir = ecrire(jeu);
    expect(bloquants(dir).some((c) => c.regle === 'K2' && c.champ === 'id_magasin+id_piece')).toBe(true);
  });

  it('bloque sur un doublon de mouvement', () => {
    const jeu = jeuValide();
    jeu['mouvements_stocks.csv'] = [
      'MVT_200001;MAG_11;3310-00041;SORTIE;2;2027-01-12',
      'MVT_200001;MAG_11;3310-00041;ENTREE;5;2027-01-14',
    ];
    const dir = ecrire(jeu);
    expect(bloquants(dir).some((c) => c.regle === 'K1' && c.champ === 'id_mouvement')).toBe(true);
  });

  it('bloque sur un doublon d’équivalence', () => {
    const jeu = jeuValide();
    jeu['referentiel_equivalences.csv'] = [
      '3310-00041;EQ_8001;FAB_41;OEM;VEH_AUTO_31',
      '3310-00041;EQ_8002;FAB_42;OEM;VEH_AUTO_31',
    ];
    const dir = ecrire(jeu);
    expect(bloquants(dir).some((c) => c.regle === 'K1' && c.champ === 'id_piece')).toBe(true);
  });

  it('bloque sur un magasin absent du référentiel', () => {
    const jeu = jeuValide();
    jeu['stocks_magasins.csv'] = ['MAG_99;3310-00041;JOINT SPHERIQUE AVANT R2;AUTO;12;2;6;24.85;2027-02-28'];
    const dir = ecrire(jeu);
    expect(bloquants(dir).some((c) => c.regle === 'K3' && c.valeur === 'MAG_99')).toBe(true);
  });
});

describe('R5, R6, R8, R9, R10, R11 — cohérences', () => {
  it('avertit sur une réservation supérieure au stock physique', () => {
    const jeu = jeuValide();
    jeu['stocks_magasins.csv'] = ['MAG_11;3310-00041;JOINT SPHERIQUE AVANT R2;AUTO;2;5;6;24.85;2027-02-28'];
    const dir = ecrire(jeu);
    const r = validerDossier(dir, { dateReference: '2027-03-01' });
    expect(r.bloquant).toBe(false);
    expect(regles(dir)).toContain('R5');
  });

  it('rejette en quarantaine un stock négatif', () => {
    const jeu = jeuValide();
    jeu['stocks_magasins.csv'] = ['MAG_11;3310-00041;JOINT SPHERIQUE AVANT R2;AUTO;-4;0;6;24.85;2027-02-28'];
    const dir = ecrire(jeu);
    expect(rejets(dir).some((c) => c.regle === 'R6' || c.regle === 'B1')).toBe(true);
  });

  it('rejette un mouvement daté après l’extraction des stocks', () => {
    const jeu = jeuValide();
    jeu['mouvements_stocks.csv'] = ['MVT_200001;MAG_11;3310-00041;SORTIE;2;2027-03-15'];
    const dir = ecrire(jeu);
    expect(rejets(dir).some((c) => c.regle === 'R8')).toBe(true);
  });

  it('avertit sur une référence absente des stocks', () => {
    const jeu = jeuValide();
    jeu['mouvements_stocks.csv'] = ['MVT_200001;MAG_11;9999-00001;SORTIE;2;2027-01-12'];
    const dir = ecrire(jeu);
    const r = validerDossier(dir, { dateReference: '2027-03-01' });
    expect(r.bloquant).toBe(false);
    expect(regles(dir)).toContain('R9');
  });

  it('avertit quand un libellé est partagé par deux références', () => {
    const jeu = jeuValide();
    jeu['stocks_magasins.csv'] = [
      'MAG_11;3310-00041;JOINT SPHERIQUE AVANT R2;AUTO;12;2;6;24.85;2027-02-28',
      'MAG_11;3310-00042;JOINT SPHERIQUE AVANT R2;AUTO;7;0;6;24.85;2027-02-28',
    ];
    const dir = ecrire(jeu);
    const r = validerDossier(dir, { dateReference: '2027-03-01' });
    expect(r.bloquant).toBe(false);
    expect(regles(dir)).toContain('R10');
  });

  it('avertit sur une liste de véhicules vide', () => {
    const jeu = jeuValide();
    jeu['referentiel_equivalences.csv'] = ['3310-00041;EQ_8001;FAB_41;OEM;'];
    const dir = ecrire(jeu);
    expect(regles(dir)).toContain('R11');
  });
});

describe('S1, S2 — stabilité et plafond de rejet', () => {
  it('bloque sur une date d’extraction future', () => {
    const jeu = jeuValide();
    jeu['stocks_magasins.csv'] = ['MAG_11;3310-00041;JOINT SPHERIQUE AVANT R2;AUTO;12;2;6;24.85;2099-01-01'];
    const dir = ecrire(jeu);
    expect(bloquants(dir).some((c) => c.regle === 'S1' && c.champ === 'date_extraction')).toBe(true);
  });

  it('bloque sur deux dates d’extraction dans le même fichier', () => {
    const jeu = jeuValide();
    jeu['stocks_magasins.csv'] = [
      'MAG_11;3310-00041;JOINT SPHERIQUE AVANT R2;AUTO;12;2;6;24.85;2027-02-28',
      'MAG_11;3310-00042;JOINT SPHERIQUE AVANT R2;AUTO;4;0;6;24.85;2027-01-31',
    ];
    const dir = ecrire(jeu);
    expect(bloquants(dir).some((c) => c.regle === 'S1' && c.champ === 'date_extraction')).toBe(true);
  });

  it('bloque quand le taux de rejet dépasse le plafond', () => {
    const dir = ecrire(jeuValide());
    const r = validerDossier(dir, {
      dateReference: '2027-03-01',
      rejetsParFichier: { 'stocks_magasins.csv': 1, 'referentiel_magasins.csv': 0 },
    });
    expect(r.bloquant).toBe(true);
    expect(r.constats.some((c) => c.regle === 'S2')).toBe(true);
  });
});
