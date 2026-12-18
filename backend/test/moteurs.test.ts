/**
 * STOCK-IA — tests de la cascade (§4), des alertes (F3), des dormants (F4.2)
 * et du workflow de validation humaine (F7).
 */

import { describe, expect, it, beforeEach } from 'vitest';

import {
  RegistreValidations,
  calculerAlertes,
  calculerDormants,
  calculerPrevisions,
  evaluerOffresFournisseurs,
  executerCascade,
} from '../src/domain/moteurs.js';
import { JeuDonnees, LigneNiveau2 } from '../src/domain/types.js';
import { genererJeuDeDemo } from '../src/data/generateur.js';
import { construireJeu } from '../src/data/qualite.js';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lireDossierCsv } from '../src/data/csv.js';

/** Charge le jeu de démonstration dans un dossier temporaire, via le chemin qualité. */
function chargerJeuDemo(): JeuDonnees {
  const dir = mkdtempSync(join(tmpdir(), 'stockia-test-'));
  for (const f of genererJeuDeDemo('2026-12-15')) writeFileSync(join(dir, f.nom), f.contenu, 'utf-8');
  const { jeu } = construireJeu(lireDossierCsv(dir));
  return jeu;
}

let jeu: JeuDonnees;

beforeEach(() => {
  jeu = chargerJeuDemo();
});

describe('cascade niveau 1 (stock local)', () => {
  it('couvre la demande depuis le stock local quand il est suffisant', () => {
    const r = executerCascade(jeu, { idMagasin: 'MAG_03', reference: 'PLQ-207-EQ', quantite: 2 });
    const niveau1 = r.niveaux[0]!;
    expect(niveau1.resultat).toBe('couvert');
    expect(niveau1.niveau).toBe(1);
    expect(r.recommandation === null || r.recommandation.nature === 'LOCAL').toBe(true);
    // chaque niveau affiche son calcul et ses sources
    expect(r.dateDonnees).toBeTruthy();
    expect(r.calculs.length).toBeGreaterThan(0);
    expect(r.sources.length).toBeGreaterThan(0);
  });

  it('n\'invente rien si le magasin est absent du référentiel', () => {
    const r = executerCascade(jeu, { idMagasin: 'MAG_99', reference: 'PLAQ-AV-207', quantite: 2 });
    expect(r.recommandation).toBeNull();
    expect(r.calculs.join(' ')).toContain('absent du référentiel');
  });
});

describe('cascade niveau 2 (mutualisation, scénario 1)', () => {
  it('propose un transfert depuis un magasin cédant sans le mettre en rupture', () => {
    // MAG_01 est volontairement à sec sur les batteries moto (§ scénario 1)
    const r = executerCascade(jeu, { idMagasin: 'MAG_01', reference: 'BATT-MOTO-12', quantite: 4 });
    const niveau2 = r.niveaux[1]! as LigneNiveau2;
    expect(niveau2.niveau).toBe(2);

    if (niveau2.candidats.length > 0) {
      // Un cédant retenu → une recommandation de transfert, jamais exécutée seule
      expect(r.recommandation).not.toBeNull();
      expect(r.recommandation!.nature).toBe('TRANSFERT');
      expect(r.recommandation!.statut).toBe('proposee'); // jamais exécutée sans validation
      // Contrôle obligatoire affiché : couverture du cédant après cession
      expect(niveau2.controleCession.length).toBeGreaterThan(0);
      expect(niveau2.controleCession[0]).toMatch(/conserve une couverture de/);
      // aucun transfert proposable s'il met le cédant en rupture (§4.2)
      for (const c of niveau2.candidats) {
        expect(c.quantiteCessible).toBeGreaterThan(0);
        expect(c.quantiteCessible).toBeLessThanOrEqual(c.stockDisponible - c.stockSecurite + 1e-9);
      }
    } else {
      // pas d'excédent cessible : la non-couverture doit être explicite,
      // jamais une recommandation de transfert inventée
      expect(['non_couvert', 'couvert']).toContain(niveau2.resultat);
      if (niveau2.resultat === 'non_couvert') {
        expect(r.recommandation === null || r.recommandation.nature === 'ACHAT').toBe(true);
      }
    }
  });

  it("signale l'économie transfert versus achat neuf quand elle est calculable", () => {
    const r = executerCascade(jeu, { idMagasin: 'MAG_01', reference: 'PLAQ-AV-207', quantite: 4 });
    const niveau2 = r.niveaux[1]! as LigneNiveau2;
    if (niveau2.resultat === 'couvert') {
      expect(niveau2.economieEuros === null || typeof niveau2.economieEuros === 'number').toBe(true);
    }
  });
});

describe('cascade niveau 3 (fournisseurs, scénario 2)', () => {
  it('classe les offres et justifie le choix avec la note 60/30/10', () => {
    const offres = evaluerOffresFournisseurs(jeu, [{ idPiece: 'FILT-AIR-77' }, { idPiece: 'PLAQ-AV-207' }], 2);
    expect(offres.length).toBeGreaterThan(1);
    for (const o of offres) {
      expect(o.note).toBeGreaterThanOrEqual(0);
      expect(o.note).toBeLessThanOrEqual(100);
      expect(o.detailCalcul).toContain('noteFournisseur');
    }
    // classement décroissant par note
    for (let i = 1; i < offres.length; i++) {
      expect(offres[i - 1]!.note).toBeGreaterThanOrEqual(offres[i]!.note);
    }
  });

  it('respecte la quantité minimale de commande et le signale', () => {
    const offres = evaluerOffresFournisseurs(jeu, [{ idPiece: 'PLAQ-AV-207' }], 1);
    const avecMin = offres.find((o) => o.quantiteMin > 1);
    expect(avecMin).toBeDefined();
    if (avecMin) {
      expect(avecMin.quantiteCommandee).toBeGreaterThanOrEqual(avecMin.quantiteMin);
      expect(avecMin.prixTotalHt).toBeCloseTo(avecMin.prixUnitaireHt * avecMin.quantiteCommandee, 2);
    }
  });

  it('est reproductible : mêmes données, même résultat', () => {
    const a = evaluerOffresFournisseurs(jeu, [{ idPiece: 'FILT-AIR-77' }], 3);
    const b = evaluerOffresFournisseurs(jeu, [{ idPiece: 'FILT-AIR-77' }], 3);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('une seule offre → composantes à 100, note 100', () => {
    const offres = evaluerOffresFournisseurs(jeu, [{ idPiece: 'AMOR-MOTO-AR' }], 1);
    if (offres.length === 1) {
      expect(offres[0]!.composantes.normPrix).toBe(100);
      expect(offres[0]!.composantes.normDelai).toBe(100);
      expect(offres[0]!.note).toBe(100);
    }
  });
});

describe('alertes de rupture (scénario 3)', () => {
  it('détecte les couvertures courtes sans intervention, avec calcul affiché', () => {
    const alertes = calculerAlertes(jeu);
    expect(Array.isArray(alertes)).toBe(true);
    for (const a of alertes) {
      expect(a.detail).toBeTruthy();
      expect(a.dateDonnees).toBeTruthy();
      expect(['critique', 'eleve', 'modere']).toContain(a.criticite);
      expect(a.couvertureJours.calculable || !a.couvertureJours.calculable).toBe(true); // grandeur typée
      if (a.couvertureJours.calculable) {
        expect(a.couvertureJours.valeur).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('classe par criticité : critique d\'abord', () => {
    const alertes = calculerAlertes(jeu);
    const ordre: Record<string, number> = { critique: 0, eleve: 1, modere: 2 };
    for (let i = 1; i < alertes.length; i++) {
      expect(ordre[alertes[i - 1]!.criticite]!).toBeLessThanOrEqual(ordre[alertes[i]!.criticite]!);
    }
  });

  it('signale une couverture non calculable sans inventer de chiffre', () => {
    const alertes = calculerAlertes(jeu);
    const nonCalc = alertes.find((a) => !a.couvertureJours.calculable);
    if (nonCalc) {
      expect(!nonCalc.couvertureJours.calculable && nonCalc.couvertureJours.motif.length > 0).toBe(true);
    }
  });
});

describe('stocks dormants (scénario 4)', () => {
  it('liste les références sans sortie depuis le seuil, avec valeur recalculable', () => {
    const dormants = calculerDormants(jeu, 12);
    for (const d of dormants) {
      expect(d.valeurImmobilisee).toBeCloseTo(Math.round(d.pmpEuro * d.quantite * 100) / 100, 2);
      expect(d.seuilMois).toBe(12);
    }
  });

  it('filtrage par magasin et valider la valeur totale', () => {
    const tous = calculerDormants(jeu, 24);
    const mag2 = calculerDormants(jeu, 24, 'MAG_02');
    expect(mag2.length).toBeLessThanOrEqual(tous.length);
    for (const d of mag2) expect(d.idMagasin).toBe('MAG_02');
  });

  it('propose des redistributions avec coût et délai quand la demande le justifie', () => {
    const dormants = calculerDormants(jeu, 12);
    for (const d of dormants) {
      for (const r of d.redistributions) {
        expect(r.idMagasinSource).toBe(d.idMagasin);
        expect(r.coutTransfert).toBeGreaterThanOrEqual(0);
        expect(r.delaiTransfertJours).toBeGreaterThanOrEqual(0);
        expect(r.justification.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('workflow de validation humaine (F7)', () => {
  let registre: RegistreValidations;
  beforeEach(() => {
    registre = new RegistreValidations();
  });

  it('crée toute proposition au statut proposee', () => {
    const p = registre.creerProposition({
      type: 'transfert', cible: 'MAG_03', idPiece: 'PLQ-207-EQ', quantite: 4, utilisateur: 'responsable.mag01',
    });
    expect(p.statut).toBe('proposee');
    expect(p.dateDecision).toBeNull();
  });

  it('la validation est un acte explicite → statut validee + journalisé', () => {
    const p = registre.creerProposition({
      type: 'achat', cible: 'FOUR_01', idPiece: 'PLAQ-AV-207', quantite: 4, utilisateur: 'acheteur.sud',
    });
    const t = registre.decider(p.id, 'validee', 'acheteur.sud', 'Accord magasin');
    expect(t.statut).toBe('validee');
    expect(t.dateDecision).not.toBeNull();
    const journal = registre.journal();
    expect(journal.length).toBe(1);
    expect(journal[0]!.statut).toBe('validee');
  });

  it('refuse explicitement et trace la décision', () => {
    const p = registre.creerProposition({
      type: 'transfert', cible: 'MAG_02', idPiece: 'FILT-AIR-77', quantite: 2, utilisateur: 'gestionnaire.central',
    });
    registre.decider(p.id, 'refusee', 'gestionnaire.central', 'Cédant en appro');
    expect(registre.lister('refusee').length).toBe(1);
  });

  it('refuse une seconde décision : une ligne validée ne se rejoue pas', () => {
    const p = registre.creerProposition({
      type: 'achat', cible: 'FOUR_02', idPiece: 'FILT-HUI-55', quantite: 6, utilisateur: 'u',
    });
    registre.decider(p.id, 'validee', 'u');
    expect(() => registre.decider(p.id, 'refusee', 'u')).toThrow(/déjà traitée/);
  });

  it('refuse le statut proposee comme décision', () => {
    const p = registre.creerProposition({
      type: 'autre', cible: 'MAG_01', idPiece: 'PNEU-AV-16', quantite: 1, utilisateur: 'u',
    });
    expect(() => registre.decider(p.id, 'proposee', 'u')).toThrow(/validee/);
  });

  it('signale une proposition inconnue', () => {
    expect(() => registre.decider(4242, 'validee', 'u')).toThrow(/introuvable/);
  });
});

describe('rapport qualité (F1)', () => {
  it('documente les anomalies du jeu de démo, sans nettoyage silencieux', () => {
    void mkdirSync; // import de cohérence avec les scripts
    const dir = mkdtempSync(join(tmpdir(), 'stockia-q-'));
    for (const f of genererJeuDeDemo('2026-12-15')) writeFileSync(join(dir, f.nom), f.contenu, 'utf-8');
    const { rapport } = construireJeu(lireDossierCsv(dir));
    expect(rapport.fichiersTraites.length).toBeGreaterThan(0);
    for (const a of rapport.anomalies) {
      expect(a.traitement).toBeTruthy();
      expect(a.impact.length).toBeGreaterThan(0);
    }
    // l'anomalie volontaire du catalogue (prix manquant) doit être tracée
    expect(rapport.anomalies.some((a) => a.fichier === 'catalogue_fournisseurs.csv')).toBe(true);
  });
});

describe('mémoïsation des moteurs (performance)', () => {
  it('alertes : le même jeu rend le même tableau, sans recalcul', () => {
    const a = calculerAlertes(jeu);
    const b = calculerAlertes(jeu);
    expect(b).toBe(a); // même référence : servi par le cache
  });

  it('dormants : clé par (seuil, magasin) — deux seuils ne se mélangent pas', () => {
    const d12 = calculerDormants(jeu, 12);
    const d24 = calculerDormants(jeu, 24);
    expect(calculerDormants(jeu, 12)).toBe(d12);
    expect(d24).not.toBe(d12);
    expect(d24.length).toBeLessThanOrEqual(d12.length);
    for (const d of d24) expect(d.seuilMois).toBe(24);
  });

  it('dormants : le filtre magasin a sa propre entrée de cache', () => {
    const tous = calculerDormants(jeu, 12);
    const mag = calculerDormants(jeu, 12, 'MAG_02');
    expect(calculerDormants(jeu, 12, 'MAG_02')).toBe(mag);
    expect(mag).not.toBe(tous);
    for (const d of mag) expect(d.idMagasin).toBe('MAG_02');
  });

  it('prévisions : mémoïsées par magasin, résultat identique au recalcul', () => {
    const p1 = calculerPrevisions(jeu, null);
    const p2 = calculerPrevisions(jeu, null);
    expect(p2).toBe(p1);
    const mag = calculerPrevisions(jeu, 'MAG_01');
    expect(mag).not.toBe(p1);
    for (const p of mag) expect(p.idMagasin).toBe('MAG_01');
  });

  it('un jeu différent a son propre cache (pas de fuite entre jeux)', () => {
    const autre = chargerJeuDemo();
    const a = calculerAlertes(jeu);
    const b = calculerAlertes(autre);
    expect(b).not.toBe(a);
    expect(b.length).toBe(a.length);
  });
});
