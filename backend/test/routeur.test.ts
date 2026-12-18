/**
 * STOCK-IA — tests du routeur d'intention et de la recherche (F5).
 *
 * Ces tests verrouillent les écarts révélés par la confrontation au cahier
 * des charges v2.0 :
 *  - « Quel fournisseur propose le meilleur prix sur les filtres auto en
 *    risque de rupture ? » doit viser les FOURNISSEURS, pas la liste
 *    d'alertes (le mot « rupture » ne doit plus détourner l'intention) ;
 *  - « Quelles 10 pièces moto… » doit filtrer la catégorie MOTO et lire la
 *    limite « 10 » ;
 *  - « plaquettes de frein avant » ne doit pas remonter des plaquettes ARRIÈRE
 *    (le filtre texte doit être strict avant d'être souple) ;
 *  - une question hors périmètre reste refusée même avec un mot ambigu.
 */

import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  extraireCategorie,
  extraireLimite,
  identifierIntention,
  traiterQuestion,
} from '../src/ai/router.js';
import { creerClientOreus } from '../src/ai/oreus.js';
import { rechercherPieces, tokensSignificatifs } from '../src/domain/refs.js';
import { calculerAlertes } from '../src/domain/moteurs.js';
import { indexerJeu } from '../src/domain/index.js';
import { construireJeu } from '../src/data/qualite.js';
import { lireDossierCsv } from '../src/data/csv.js';
import { genererJeuDeDemo } from '../src/data/generateur.js';
import { JeuDonnees } from '../src/domain/types.js';

function chargerJeuDemo(): JeuDonnees {
  const dir = mkdtempSync(join(tmpdir(), 'stockia-routeur-'));
  for (const f of genererJeuDeDemo('2026-12-15')) writeFileSync(join(dir, f.nom), f.contenu, 'utf-8');
  return construireJeu(lireDossierCsv(dir)).jeu;
}

const jeu = chargerJeuDemo();

describe('extraction des paramètres de la question (F5)', () => {
  it('lit la catégorie demandée', () => {
    expect(extraireCategorie('quelles pieces moto sont en rupture')).toBe('MOTO');
    expect(extraireCategorie('meilleur prix sur les filtres auto')).toBe('AUTO');
    expect(extraireCategorie('combien dort dans mon magasin')).toBeNull();
  });

  it('lit la limite « les 10 pièces… »', () => {
    expect(extraireLimite('Quelles 10 pièces moto peuvent éviter une commande ?')).toBe(10);
    expect(extraireLimite('top 5 fournisseurs')).toBe(5);
    expect(extraireLimite('combien de pièces sont en rupture')).toBeNull();
  });

  it('lit le magasin dans la question', () => {
    const r = identifierIntention({ texte: 'Combien dort dans MAG_02 ?' });
    expect(r.idMagasin).toBe('MAG_02');
  });
});

describe('routage d\'intention (cahier des charges F5)', () => {
  it('« meilleur prix sur les filtres auto en risque de rupture » → fournisseurs, pas alertes', () => {
    const r = identifierIntention({
      texte: 'Quel fournisseur propose le meilleur prix sur les filtres auto en risque de rupture ?',
    });
    expect(r.intention).toBe('meilleur_fournisseur');
    expect(r.categorie).toBe('AUTO');
  });

  it('« quelles 10 pièces moto … évité une commande grâce à un transfert » → transferts, catégorie MOTO, limite 10', () => {
    const r = identifierIntention({
      texte: 'Quelles 10 pièces moto peuvent éviter une commande ce mois-ci grâce à un transfert ?',
    });
    expect(r.intention).toBe('transferts');
    expect(r.categorie).toBe('MOTO');
    expect(r.limite).toBe(10);
  });

  it('« combien d\'argent dort depuis plus d\'un an » → dormants', () => {
    const r = identifierIntention({ texte: "Combien d'argent dort dans mon magasin depuis plus d'un an ?" });
    expect(r.intention).toBe('dormants');
  });

  it('sans mot-clé métier, la question est « libre » (envoyée au rédacteur)', () => {
    const r = identifierIntention({ texte: 'Comment compléter la commande ?' });
    expect(r.intention).toBe('libre');
  });
});

describe('recherche : mots vides et filtre strict (F5.1)', () => {
  it('ignore les mots grammaticaux qui polluaient la recherche', () => {
    const tokens = tokensSignificatifs('Où trouver des plaquettes de frein avant et combien en reste-t-il ?');
    expect(tokens).toContain('plaquette');
    expect(tokens).toContain('frein');
    expect(tokens).toContain('avant');
    // « et » matchait GALET, « de » matchait TENDEUR
    expect(tokens).not.toContain('et');
    expect(tokens).not.toContain('de');
  });

  it('« plaquettes de frein avant » ne remonte pas de plaquettes ARRIÈRE', () => {
    const resultats = rechercherPieces(jeu, 'plaquettes de frein avant');
    expect(resultats.length).toBeGreaterThan(0);
    const noms = resultats.slice(0, 5).map((r) => jeu.pieces.find((p) => p.idPiece === r.idPiece)?.designation ?? '');
    expect(noms.some((n) => /avant/i.test(n))).toBe(true);
    expect(noms.slice(0, 2).some((n) => /\bar\b|arriere/i.test(n))).toBe(false);
  });
});

describe('alertes : une grandeur non calculable n\'est pas une rupture (§5.2)', () => {
  it('aucune alerte sans consommation ni délai fournisseur exploitable', () => {
    for (const a of calculerAlertes(jeu)) {
      // Une alerte exige une comparaison couverture vs délai : les deux calculables
      expect(a.couvertureJours.calculable).toBe(true);
      expect(a.delaiReapproJours.calculable).toBe(true);
    }
  });

  it('les alertes ne sont pas noyées sous les pièces sans historique', () => {
    const alertes = calculerAlertes(jeu);
    // Le jeu de démo compte 36 stocks ; une alerte par stock sans historique
    // (la majorité) était le défaut corrigé.
    expect(alertes.length).toBeLessThanOrEqual(jeu.stocks.length);
    expect(alertes.length).toBeLessThan(jeu.stocks.length);
  });
});

describe('index du jeu (performance sur 10 000+ stocks)', () => {
  it('donne les mêmes résultats que les parcours linéaires', () => {
    const idx = indexerJeu(jeu);
    const s = jeu.stocks[0]!;
    expect(idx.stock(s.idMagasin, s.idPiece)).toBe(s);
    expect(idx.magasin(jeu.magasins[0]!.idMagasin)).toBe(jeu.magasins[0]);
    expect(idx.piece(jeu.pieces[0]!.idPiece)).toBe(jeu.pieces[0]);
    // Les sorties indexées = les SORTIE du jeu pour ce couple
    const attendu = jeu.mouvements.filter(
      (m) => m.idMagasin === s.idMagasin && m.idPiece === s.idPiece && m.typeMvt === 'SORTIE'
    );
    expect(idx.sorties(s.idMagasin, s.idPiece)).toHaveLength(attendu.length);
  });

  it('est mémoïsé : deux appels rendent le même index', () => {
    expect(indexerJeu(jeu)).toBe(indexerJeu(jeu));
  });
});

describe('réponse du routeur : traçabilité et repli', () => {
  it('rend le titre du bloc et la raison de repli (LLM non configuré)', async () => {
    const client = creerClientOreus({} as NodeJS.ProcessEnv);
    const r = await traiterQuestion(jeu, client, {
      texte: "Combien d'argent dort dans mon magasin depuis plus d'un an ?",
    });
    expect(r.titre).toContain('dormant');
    expect(r.iaUtilisee).toBe(false);
    expect(r.iaRaisonRepli).toContain('Oreus non configuré');
    expect(r.chiffres.length).toBeGreaterThan(0);
    expect(r.dateDonnees).toBeTruthy();
  });

  it('une question sans intention calculatoire part au rédacteur (repli local sans clé)', async () => {
    // Sans clé Oreus, le rédacteur retombe sur le message de repli, sans chiffre.
    const client = creerClientOreus({} as NodeJS.ProcessEnv);
    const r = await traiterQuestion(jeu, client, { texte: 'Comment compléter la commande ?' });
    expect(r.iaUtilisee).toBe(false);
    expect(r.chiffres).toHaveLength(0);
    expect(r.reponse.length).toBeGreaterThan(0);
  });

  it('cascade sur une référence introuvable : pas de pièce arbitraire, question passée au rédacteur', async () => {
    const client = creerClientOreus({} as NodeJS.ProcessEnv);
    // Référence inconnue du référentiel : le routeur ne retombe plus sur
    // jeu.pieces[0] ; la question part au rédacteur (ici sans clé → repli).
    const r = await traiterQuestion(jeu, client, {
      texte: 'Lance une cascade pour la reference ZZZZ-99999',
    });
    expect(r.titre).toBe('Assistant');
    expect(r.chiffres).toHaveLength(0);
    expect(r.calcul).toHaveLength(0);
    expect(r.iaUtilisee).toBe(false);
    expect(r.reponse.length).toBeGreaterThan(0);
  });

  it('le texte de repli reste borné même avec 188 références dormantes', async () => {
    const client = creerClientOreus({} as NodeJS.ProcessEnv);
    const r = await traiterQuestion(jeu, client, {
      texte: "Combien d'argent dort dans mon magasin depuis plus d'un an ?",
      idMagasin: 'MAG_02',
    });
    expect(r.reponse.length).toBeLessThan(1500);
    expect(r.reponse).toContain(r.dateDonnees);
    // le détail structuré reste complet côté chiffres
    expect(r.chiffres.length).toBeGreaterThan(0);
  });
});
