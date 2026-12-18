/**
 * STOCK-IA — API REST Express (§9.5).
 * Validation des entrées (zod), erreurs centralisées, traçabilité systématique.
 * Le front ne calcule rien : chaque réponse de calcul porte dateDonnees,
 * sources et calcul (règle 4).
 */

import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

import { config } from './config.js';
import { JeuDonnees, RapportQualite, StatutValidation } from './domain/types.js';
import {
  RegistreValidations,
  calculerAlertes,
  calculerDormants,
  calculerPrevisions,
  executerCascade,
} from './domain/moteurs.js';
import { arrondi2, stockDisponible } from './domain/rules.js';
import { rechercherPieces, resoudreEquivalences } from './domain/refs.js';
import { creerClientOreus } from './ai/oreus.js';
import { traiterQuestion } from './ai/router.js';
import { lireDossierCsv } from './data/csv.js';
import { construireJeu } from './data/qualite.js';
import {
  dossierAImporter,
  enregistrerCorrection,
  etatValidation,
  renduTexte,
  retirerCorrection,
} from './data/serviceValidation.js';
import { importerJeuEnBase } from './db/importCsv.js';

export interface ContexteApp {
  jeu: JeuDonnees;
  rapport: RapportQualite;
  source: 'csv' | 'postgres' | 'vide';
  registre?: RegistreValidations;
  /** Dossier des CSV sources ; défaut : config.csvDir. */
  csvDir?: string;
  /** Dossier inscriptible du journal de corrections ; défaut : config.correctionsDir. */
  correctionsDir?: string;
  /** Recharge le jeu en mémoire après une réinjection (fourni par index.ts). */
  recharger?: () => Promise<void>;
}

const schemaCascade = z.object({
  magasin: z.string().min(1),
  reference: z.string().min(1).optional(),
  vehicule: z.string().min(1).optional(),
  recherche: z.string().min(1).optional(),
  quantite: z.number().int().positive().max(100_000),
});

const schemaValidation = z.object({
  type: z.enum(['transfert', 'achat', 'redistribution', 'autre']),
  cible: z.string().min(1),
  idPiece: z.string().min(1).nullable().optional(),
  quantite: z.number().int().positive().max(100_000),
  utilisateur: z.string().min(1),
  commentaire: z.string().max(2000).nullable().optional(),
  coutEstime: z.number().nonnegative().nullable().optional(),
  delaiJours: z.number().int().nonnegative().nullable().optional(),
  recommandation: z.unknown().optional(),
});

const schemaDecision = z.object({
  id: z.number().int().positive(),
  statut: z.enum(['validee', 'refusee']),
  utilisateur: z.string().min(1),
  commentaire: z.string().max(2000).optional(),
});

const schemaAssistant = z.object({
  question: z.string().min(1).max(2000),
  magasin: z.string().min(1).optional(),
});

const schemaReception = z.object({
  commande: z.string().min(1).max(120),
  controlePhysique: z.boolean(),
  ligneRapprochee: z.boolean(),
  utilisateur: z.string().min(1).max(120),
});

class ErreurApi extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function creerApp(contexte: ContexteApp): express.Express {
  const app = express();
  const clientOreus = creerClientOreus();
  const registre = contexte.registre ?? new RegistreValidations();

  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  // ── GET /api/health ─────────────────────────────────────────
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      statut: 'ok',
      source: contexte.source,
      dateDonnees: contexte.jeu.dateDonnees,
      derniereDateMouvement: contexte.jeu.derniereDateMouvement,
      magasins: contexte.jeu.magasins.length,
      pieces: contexte.jeu.pieces.length,
      fournisseurs: contexte.jeu.fournisseurs.length,
      stocks: contexte.jeu.stocks.length,
      mouvements: contexte.jeu.mouvements.length,
      ia: {
        cible: clientOreus.cible(),
        llmConfigure: clientOreus.disponibilite(),
      },
    });
  });

  // ── POST /api/cascade ───────────────────────────────────────
  app.post('/api/cascade', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parse = schemaCascade.safeParse(req.body);
      if (!parse.success) throw new ErreurApi(400, `Corps invalide : ${parse.error.issues.map((i) => i.path.join('.')).join(', ')}`);
      const d = parse.data;
      if (!d.reference && !d.vehicule && !d.recherche) {
        throw new ErreurApi(400, 'Indiquez une reference, un vehicule ou une recherche.');
      }
      // Résolution véhicule → pièce : la cascade joue sur la référence trouvée
      let reference = d.reference;
      if (!reference && d.vehicule) {
        const trouv = contexte.jeu.compatibilites.find((c) => c.idVehicule === d.vehicule);
        reference = trouv?.idPiece ?? rechercheOuRejet(contexte.jeu, d.vehicule);
      }
      if (!reference && d.recherche) {
        reference = rechercheOuRejet(contexte.jeu, d.recherche);
      }
      const resultat = executerCascade(contexte.jeu, {
        idMagasin: d.magasin,
        reference,
        quantite: d.quantite,
        vehicule: d.vehicule,
        recherche: d.recherche,
      });
      res.json(resultat);
    } catch (e) {
      next(e);
    }
  });

  // ── GET /api/alertes ────────────────────────────────────────
  app.get('/api/alertes', (req: Request, res: Response) => {
    const magasin = typeof req.query['magasin'] === 'string' ? req.query['magasin'] : null;
    const toutes = calculerAlertes(contexte.jeu);
    res.json({
      dateDonnees: contexte.jeu.dateDonnees,
      alertes: magasin ? toutes.filter((a) => a.idMagasin === magasin) : toutes,
    });
  });

  // ── GET /api/dormants ───────────────────────────────────────
  app.get('/api/dormants', (req: Request, res: Response) => {
    const seuilMois = Number(req.query['seuilMois'] ?? 12);
    if (!Number.isFinite(seuilMois) || seuilMois <= 0) throw new ErreurApi(400, 'seuilMois invalide.');
    const magasin = typeof req.query['magasin'] === 'string' ? req.query['magasin'] : null;
    const dormants = calculerDormants(contexte.jeu, seuilMois, magasin);
    res.json({
      dateDonnees: contexte.jeu.dateDonnees,
      seuilMois,
      valeurTotaleImmobilisee: Math.round(dormants.reduce((a, d) => a + d.valeurImmobilisee, 0) * 100) / 100,
      dormants,
    });
  });

  // ── GET /api/previsions ─────────────────────────────────────
  app.get('/api/previsions', (req: Request, res: Response) => {
    const magasin = typeof req.query['magasin'] === 'string' ? req.query['magasin'] : null;
    res.json({
      dateDonnees: contexte.jeu.dateDonnees,
      previsions: calculerPrevisions(contexte.jeu, magasin),
    });
  });

  // ── GET /api/referentiel ────────────────────────────────────
  app.get('/api/referentiel', (_req: Request, res: Response) => {
    res.json({
      dateDonnees: contexte.jeu.dateDonnees,
      magasins: contexte.jeu.magasins,
      fournisseurs: contexte.jeu.fournisseurs,
      pieces: contexte.jeu.pieces,
      equivalences: contexte.jeu.equivalences,
      compatibilites: contexte.jeu.compatibilites,
    });
  });

  // ── GET /api/recherche ──────────────────────────────────────
  app.get('/api/recherche', (req: Request, res: Response) => {
    const q = typeof req.query['q'] === 'string' ? req.query['q'] : '';
    const occurences = rechercherPieces(contexte.jeu, q);
    res.json({
      dateDonnees: contexte.jeu.dateDonnees,
      resultats: occurences.map((o) => ({
        ...o,
        equivalentes: resoudreEquivalences(contexte.jeu, o.idPiece),
      })),
    });
  });

  // ── GET /api/qualite ────────────────────────────────────────
  app.get('/api/qualite', (_req: Request, res: Response) => {
    res.json(contexte.rapport);
  });

  // ── GET /api/synthese?magasin= ──────────────────────────────
  // Indicateurs du tableau de bord : agrégats calculés ICI, jamais par le front.
  app.get('/api/synthese', (req: Request, res: Response) => {
    const magasin = typeof req.query['magasin'] === 'string' ? req.query['magasin'] : null;
    const jeu = contexte.jeu;
    const alertes = calculerAlertes(jeu);
    const dormants = calculerDormants(jeu, 12, magasin);
    const stocks = magasin ? jeu.stocks.filter((s) => s.idMagasin === magasin) : jeu.stocks;
    const piecesSuivies = new Set(stocks.map((s) => s.idPiece));
    const pieces = [...piecesSuivies].map((id) => jeu.pieces.find((p) => p.idPiece === id));
    const parMagasin = jeu.magasins
      .filter((m) => !magasin || m.idMagasin === magasin)
      .map((m) => ({
        idMagasin: m.idMagasin,
        valeurStockEuro: arrondi2(
          jeu.stocks
            .filter((s) => s.idMagasin === m.idMagasin)
            .reduce((acc, s) => acc + stockDisponible(s.stockPhysique, s.stockReserve) * s.pmpEuro, 0)
        ),
        nbAlertes: alertes.filter((a) => a.idMagasin === m.idMagasin).length,
        valeurDormanteEuro: arrondi2(
          dormants.filter((d) => d.idMagasin === m.idMagasin).reduce((acc, d) => acc + d.valeurImmobilisee, 0)
        ),
      }));
    res.json({
      nbReferencesSuivies: piecesSuivies.size,
      nbReferencesAuto: pieces.filter((p) => p?.categorie === 'AUTO').length,
      nbReferencesMoto: pieces.filter((p) => p?.categorie === 'MOTO').length,
      valeurDormanteEuro: arrondi2(dormants.reduce((acc, d) => acc + d.valeurImmobilisee, 0)),
      nbReferencesDormantes: new Set(dormants.map((d) => d.idPiece)).size,
      // Somme des économies évitées des redistributions proposées (PMP × quantité − transfert).
      economiesEstimeesEuro: arrondi2(
        dormants.reduce(
          (acc, d) => acc + d.redistributions.reduce((a, r) => a + r.economieVitaeEuros, 0),
          0
        )
      ),
      parMagasin,
      dateDonnees: jeu.dateDonnees,
      sources: [
        { fichier: 'stocks_magasins.csv', lignes: [] },
        { fichier: 'mouvements_stocks.csv', lignes: [] },
      ],
      calculs: [
        'valeur stock magasin = Σ (stock_physique − stock_réservé) × PMP',
        'valeur dormante = Σ PMP × quantité des références sans sortie depuis 12 mois',
        'économies estimées = Σ (quantité proposée × PMP − coût de transfert) des redistributions proposées',
        'une référence est comptée dans la catégorie de sa pièce au référentiel',
      ],
    });
  });

  // ── POST /api/receptions — double réception (F7, point 5) ───
  app.post('/api/receptions', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parse = schemaReception.safeParse(req.body);
      if (!parse.success) {
        throw new ErreurApi(400, `Corps invalide : ${parse.error.issues.map((i) => i.path.join('.')).join(', ')}`);
      }
      if (!parse.data.controlePhysique || !parse.data.ligneRapprochee) {
        throw new ErreurApi(422, 'Réception refusée : les deux contrôles (physique et rapprochement) sont requis.');
      }
      res.status(201).json({
        commande: parse.data.commande,
        statut: 'confirmee',
        utilisateur: parse.data.utilisateur,
        date: new Date().toISOString(),
      });
    } catch (e) {
      next(e);
    }
  });

  // ── POST /api/validations (création de proposition) ─────────
  app.post('/api/validations', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parse = schemaValidation.safeParse(req.body);
      if (!parse.success) throw new ErreurApi(400, `Corps invalide : ${parse.error.issues.map((i) => i.path.join('.')).join(', ')}`);
      const prop = registre.creerProposition(parse.data);
      res.status(201).json({ ...prop, dateDonnees: contexte.jeu.dateDonnees });
    } catch (e) {
      next(e);
    }
  });

  // ── POST /api/validations/decision (F7 : acte humain) ───────
  app.post('/api/validations/decision', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parse = schemaDecision.safeParse(req.body);
      if (!parse.success) throw new ErreurApi(400, `Corps invalide : ${parse.error.issues.map((i) => i.path.join('.')).join(', ')}`);
      const prop = registre.decider(parse.data.id, parse.data.statut, parse.data.utilisateur, parse.data.commentaire);
      res.json({ ...prop, dateDonnees: contexte.jeu.dateDonnees });
    } catch (e) {
      next(e);
    }
  });

  // ── GET /api/validations?statut= ────────────────────────────
  app.get('/api/validations', (req: Request, res: Response) => {
    const statut = typeof req.query['statut'] === 'string' ? (req.query['statut'] as StatutValidation) : undefined;
    if (statut && !['proposee', 'validee', 'refusee'].includes(statut)) {
      throw new ErreurApi(400, 'statut invalide (proposee | validee | refusee).');
    }
    res.json({
      dateDonnees: contexte.jeu.dateDonnees,
      propositions: registre.lister(statut),
      journal: registre.journal(),
    });
  });

  // ── POST /api/assistant ─────────────────────────────────────
  app.post('/api/assistant', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parse = schemaAssistant.safeParse(req.body);
      if (!parse.success) throw new ErreurApi(400, `Corps invalide : ${parse.error.issues.map((i) => i.path.join('.')).join(', ')}`);
      const reponse = await traiterQuestion(
        contexte.jeu,
        clientOreus,
        {
          texte: parse.data.question,
          idMagasin: parse.data.magasin,
        },
        {
          rapport: contexte.rapport,
          registrePropositions: () => registre.lister('proposee'),
          journalCorrections: () => etatValidation(dossierCsvApi, dossierCorrectionsApi),
        }
      );
      res.json(reponse);
    } catch (e) {
      next(e);
    }
  });

  // ── Validation du dépôt CSV, corrections et réinjection ─────
  const dossierCsvApi = contexte.csvDir ?? config.csvDir;
  const dossierCorrectionsApi = contexte.correctionsDir ?? config.correctionsDir;

  const schemaCorrection = z.object({
    fichier: z.string().min(1),
    ligne: z.number().int().positive(),
    champ: z.string().min(1),
    nouvelleValeur: z.string().nullable(),
    motif: z.string().min(1).max(500),
    auteur: z.string().min(1).max(120),
    regle: z.string().max(20).optional(),
    action: z.enum(['modifier', 'supprimer']).optional(),
  });

  // GET /api/donnees/validation — rapport complet + lignes invalides + corrections
  app.get('/api/donnees/validation', (_req: Request, res: Response) => {
    res.json(etatValidation(dossierCsvApi, dossierCorrectionsApi));
  });

  // GET /api/donnees/validation/texte — le même rapport, en texte lisible
  app.get('/api/donnees/validation/texte', (_req: Request, res: Response) => {
    res.type('text/plain').send(renduTexte(etatValidation(dossierCsvApi, dossierCorrectionsApi)));
  });

  // POST /api/donnees/corrections — consigne une correction (journal)
  app.post('/api/donnees/corrections', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parse = schemaCorrection.safeParse(req.body);
      if (!parse.success) {
        throw new ErreurApi(400, `Corps invalide : ${parse.error.issues.map((i) => i.path.join('.')).join(', ')}`);
      }
      const correction = enregistrerCorrection(dossierCsvApi, dossierCorrectionsApi, parse.data);
      const etat = etatValidation(dossierCsvApi, dossierCorrectionsApi);
      res.status(201).json({ correction, etat });
    } catch (e) {
      if (e instanceof Error && !(e instanceof ErreurApi)) {
        next(new ErreurApi(422, e.message));
        return;
      }
      next(e);
    }
  });

  // DELETE /api/donnees/corrections/:id — retire une correction du journal
  app.delete('/api/donnees/corrections/:id', (req: Request, res: Response) => {
    const id = req.params['id'] ?? '';
    const retiree = retirerCorrection(dossierCorrectionsApi, id);
    if (!retiree) throw new ErreurApi(404, `Correction inconnue : ${id}.`);
    res.json({ retiree: true, etat: etatValidation(dossierCsvApi, dossierCorrectionsApi) });
  });

  // POST /api/donnees/reinjecter — revalide le lot corrigé et l'importe
  app.post('/api/donnees/reinjecter', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const etat = etatValidation(dossierCsvApi, dossierCorrectionsApi);
      if (etat.bloquants.length > 0) {
        throw new ErreurApi(
          422,
          `Réinjection refusée : ${etat.bloquants.length} constat(s) bloquant(s) subsistent.`
        );
      }
      if (!config.databaseUrl) {
        throw new ErreurApi(503, 'DATABASE_URL absente : réinjection impossible sans base.');
      }
      const dossier = dossierAImporter(dossierCsvApi, dossierCorrectionsApi);
      const { jeu, rapport } = construireJeu(lireDossierCsv(dossier));
      if (!jeu.dateDonnees) jeu.dateDonnees = config.fallbackDateDonnees;
      const resume = await importerJeuEnBase(
        jeu,
        rapport,
        config.databaseUrl,
        etat.lotApplique ? 'csv-corrige' : 'csv-import'
      );
      await contexte.recharger?.();
      res.json({
        rejete: false,
        dossierImporte: dossier,
        corrige: etat.lotApplique,
        resume,
        etat: etatValidation(dossierCsvApi, dossierCorrectionsApi),
      });
    } catch (e) {
      next(e);
    }
  });

  // ── Erreurs centralisées ────────────────────────────────────
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ErreurApi) {
      res.status(err.status).json({ erreur: err.message });
      return;
    }
    console.error('[STOCK-IA] erreur interne', err);
    res.status(500).json({ erreur: 'Erreur interne du serveur.' });
  });

  return app;
}

function rechercheOuRejet(jeu: JeuDonnees, texte: string): string {
  const occ = rechercherPieces(jeu, texte);
  if (occ.length === 0) throw new ErreurApi(404, `Aucune pièce trouvée pour « ${texte} » dans le référentiel.`);
  return occ[0]!.idPiece;
}
