/**
 * STOCK-IA — tests de bout en bout de l'API de validation et de réparation.
 *
 * On démarre l'application sur un port éphémère, avec un dossier CSV temporaire
 * et un dossier de corrections temporaire : aucun fichier réel n'est touché.
 */

import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { creerApp } from '../src/app.js';
import { construireJeu } from '../src/data/qualite.js';
import { lireDossierCsv } from '../src/data/csv.js';
import type { ContexteApp } from '../src/app.js';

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

/** Jeu minimal avec UNE ligne invalide : référence à six chiffres au lieu de cinq. */
function jeuAvecUneLigneInvalide(): Record<string, string[]> {
  return {
    'referentiel_magasins.csv': ['MAG_11;ZONE_C;1;9.80'],
    'stocks_magasins.csv': ['MAG_11;3310-00041;JOINT SPHERIQUE AVANT R2;AUTO;12;2;6;24.85;2026-02-28'],
    'mouvements_stocks.csv': [
      'MVT_200001;MAG_11;3310-00041;SORTIE;2;2026-01-12',
      'MVT_200002;MAG_11;3310-000415;SORTIE;3;2026-01-14', // hors patron
    ],
    'referentiel_equivalences.csv': ['3310-00041;EQ_8001;FAB_41;OEM;VEH_AUTO_31|VEH_AUTO_44'],
    'catalogue_fournisseurs.csv': ['FOUR_21;3310-00041;28.40;3;1;EN_STOCK'],
  };
}

function ecrireJeu(jeu: Record<string, string[]>): string {
  const dir = mkdtempSync(join(tmpdir(), 'stockia-api-'));
  for (const fichier of Object.keys(ENTETES)) {
    const lignes = jeu[fichier];
    if (lignes === undefined) continue;
    writeFileSync(join(dir, fichier), [ENTETES[fichier]!, ...lignes].join('\n') + '\n', 'utf-8');
  }
  return dir;
}

interface Appli {
  base: string;
  serveur: Server;
  csvDir: string;
  correctionsDir: string;
}

async function demarrer(csvDir: string, correctionsDir: string): Promise<Appli> {
  const { jeu, rapport } = construireJeu(lireDossierCsv(csvDir));
  const contexte: ContexteApp = {
    jeu,
    rapport,
    source: 'csv',
    csvDir,
    correctionsDir,
  };
  const app = creerApp(contexte);
  const serveur = createServer(app);
  await new Promise<void>((resolve) => serveur.listen(0, '127.0.0.1', resolve));
  const port = (serveur.address() as AddressInfo).port;
  return { base: `http://127.0.0.1:${port}`, serveur, csvDir, correctionsDir };
}

describe('API de validation et de réparation', () => {
  let appli: Appli;

  beforeAll(async () => {
    const csvDir = ecrireJeu(jeuAvecUneLigneInvalide());
    const correctionsDir = mkdtempSync(join(tmpdir(), 'stockia-corrections-'));
    appli = await demarrer(csvDir, correctionsDir);
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => appli.serveur.close(() => resolve()));
  });

  const get = async (chemin: string): Promise<Response> => fetch(appli.base + chemin);
  const post = async (chemin: string, corps: unknown): Promise<Response> =>
    fetch(appli.base + chemin, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
    });

  it('expose le rapport et la ligne invalide', async () => {
    const r = await get('/api/donnees/validation');
    expect(r.status).toBe(200);
    const corps = await r.json() as {
      lignesInvalides: Array<{ fichier: string; ligne: number; valeurs: Record<string, string> }>;
      rapport: { resume: { rejets: number; bloquants: number } };
      lotApplique: boolean;
    };
    expect(corps.lotApplique).toBe(false);
    expect(corps.rapport.resume.bloquants).toBe(0);
    expect(corps.rapport.resume.rejets).toBe(1);
    expect(corps.lignesInvalides.length).toBe(1);
    expect(corps.lignesInvalides[0]!.fichier).toBe('mouvements_stocks.csv');
    expect(corps.lignesInvalides[0]!.ligne).toBe(3);
    expect(corps.lignesInvalides[0]!.valeurs['idpiece']).toBe('3310-000415');
  });

  it('expose le même rapport en texte lisible', async () => {
    const r = await get('/api/donnees/validation/texte');
    expect(r.status).toBe(200);
    const texte = await r.text();
    expect(texte).toContain('VERDICT : ACCEPTÉ');
    expect(texte).toContain('3310-000415');
  });

  it('refuse une correction sur une ligne qui n’existe pas', async () => {
    const r = await post('/api/donnees/corrections', {
      fichier: 'mouvements_stocks.csv',
      ligne: 999,
      champ: 'id_piece',
      nouvelleValeur: '3310-00041',
      motif: 'test',
      auteur: 'test',
    });
    expect(r.status).toBe(422);
  });

  it('refuse une correction sans motif', async () => {
    const r = await post('/api/donnees/corrections', {
      fichier: 'mouvements_stocks.csv',
      ligne: 3,
      champ: 'id_piece',
      nouvelleValeur: '3310-00041',
      motif: '',
      auteur: 'test',
    });
    expect(r.status).toBe(400);
  });

  it('enregistre la correction, produit le lot corrigé et fait disparaître le rejet', async () => {
    const r = await post('/api/donnees/corrections', {
      fichier: 'mouvements_stocks.csv',
      ligne: 3,
      champ: 'id_piece',
      nouvelleValeur: '3310-00041',
      motif: 'Référence tronquée à six chiffres : retour à la référence de stock existante.',
      auteur: 'test',
    });
    expect(r.status).toBe(201);
    const corps = await r.json() as {
      correction: { id: string; ancienneValeur: string; nouvelleValeur: string; regle: string };
      etat: { lotApplique: boolean; rapport: { resume: { rejets: number } }; lignesInvalides: unknown[] };
    };
    expect(corps.correction.ancienneValeur).toBe('3310-000415');
    expect(corps.correction.nouvelleValeur).toBe('3310-00041');
    expect(corps.correction.regle).toBe('T1');
    expect(corps.etat.lotApplique).toBe(true);
    expect(corps.etat.rapport.resume.rejets).toBe(0);
    expect(corps.etat.lignesInvalides.length).toBe(0);
  });

  it('conserve la source intacte et écrit le lot corrigé à part', async () => {
    const r = await get('/api/donnees/validation');
    const corps = await r.json() as { dossierSource: string; dossierLot: string };
    expect(corps.dossierSource).not.toBe(corps.dossierLot);
    // le fichier source porte toujours la valeur fautive
    const source = await fetch(`${appli.base}/api/donnees/validation`).then((x) => x.json()) as {
      corrections: Array<{ ancienneValeur: string }>;
    };
    expect(source.corrections[0]!.ancienneValeur).toBe('3310-000415');
  });

  it('supprime la correction et remet le rejet en évidence', async () => {
    const etat = await get('/api/donnees/validation').then((x) => x.json()) as {
      corrections: Array<{ id: string }>;
    };
    const id = etat.corrections[0]!.id;
    const r = await fetch(`${appli.base}/api/donnees/corrections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    expect(r.status).toBe(200);
    const corps = await r.json() as { etat: { lotApplique: boolean; rapport: { resume: { rejets: number } } } };
    expect(corps.etat.lotApplique).toBe(false);
    expect(corps.etat.rapport.resume.rejets).toBe(1);
  });

  it('refuse la réinjection quand il reste un bloquant', async () => {
    // On fabrique un dossier bloquant : colonne obligatoire supprimée.
    const dir = mkdtempSync(join(tmpdir(), 'stockia-bloquant-'));
    const jeu = jeuAvecUneLigneInvalide();
    writeFileSync(join(dir, 'referentiel_magasins.csv'), 'id_magasin;zone_anon;delai_transfert_interne_jours\nMAG_11;ZONE_C;1\n');
    for (const f of Object.keys(jeu)) {
      if (f === 'referentiel_magasins.csv') continue;
      writeFileSync(join(dir, f), [ENTETES[f]!, ...jeu[f]!].join('\n') + '\n', 'utf-8');
    }
    const autre = await demarrer(dir, mkdtempSync(join(tmpdir(), 'stockia-corr2-')));
    try {
      const r = await fetch(`${autre.base}/api/donnees/reinjecter`, { method: 'POST' });
      expect(r.status).toBe(422);
    } finally {
      await new Promise<void>((resolve) => autre.serveur.close(() => resolve()));
    }
  });
});
