/**
 * STOCK-IA — boîte à outils du rédacteur (tool calling, §7.2).
 *
 * Une question libre (« quelles zones manquent de données ? », « combien de
 * lignes ont été exclues de la cascade ? », « que faire pour la commande en
 * attente ? ») n'a pas de bloc calculé prêt à l'emploi. Au lieu de renvoyer
 * « pas dans les fichiers fournis », on MET À DISPOSITION DES OUTILS sondeurs
 * au LLM : il interroge le jeu de données à la demande, puis rédige à partir
 * des RÉSULTATS RENVOYÉS PAR CES OUTILS.
 *
 * Deux règles absolues :
 *  - chaque outil rend des résultats DÉJÀ CALCULÉS (moteurs domain/ ou
 *    filtres simples), jamais de texte à assembler ;
 *  - toute écriture ou décision est ILLISIBLE via ces outils : ils sont en
 *    lecture seule, comme l'assistant l'est (F7).
 *
 * Le contrôle anti-hallucination s'applique ensuite : la sortie est vérifiée
 * contre l'union des résultats des outils appelés (sortieConforme).
 */

import { JeuDonnees } from '../domain/types.js';
import {
  calculerAlertes,
  calculerDormants,
  calculerPrevisions,
  evaluerOffresFournisseurs,
  executerCascade,
} from '../domain/moteurs.js';
import { rechercherPieces, resoudreEquivalences, tokensSignificatifs } from '../domain/refs.js';
import { indexerJeu } from '../domain/index.js';
import { stockDisponible, arrondi2 } from '../domain/rules.js';
import { BlocCalcule, OutilReponseLibre, SpecOutil } from './oreus.js';

/** Résultat d'un appel d'outil : objet affichable et injectable dans l'historique. */
export type ResultatOutil = unknown;

const stringOuUndefined = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;

/**
 * Fabrique les outils passés au rédacteur (interface `OutilReponseLibre` de
 * oreus.ts) à partir du contexte d'exécution (jeu, rapport qualité…).
 * Chaque outil est en lecture seule et rend un résultat DÉJÀ calculé.
 */
export function fabriquerOutils(ctx: ContexteOutils): OutilReponseLibre[] {
  return SPECS_OUTILS.map((spec) => ({
    nom: spec.function.name,
    executer: (argumentsJson: string | undefined): unknown =>
      executerOutil(spec.function.name, argumentsJson, ctx),
  }));
}

/**
 * Pré-contexte déterministe injecté dans la question libre, EN PLUS des outils.
 *
 * Le bench montre que le rédacteur n'appelle pas toujours les outils (il peut
 * répondre à l'aveugle, d'où des « pas dans les fichiers » alors que les
 * données existent). Ce contexte les met donc D'OFFICE dans le prompt : le
 * rédacteur a les chiffres sous les yeux, appelle ou pas les outils, et le
 * contrôle anti-hallucination les valide contre ces valeurs calculées.
 */
export interface ContexteInitial {
  /** Texte à joindre au prompt du rédacteur. */
  texte: string;
  /**
   * Résultats bruts qui composent ce texte. Exposés au contrôle
   * anti-hallucination (sortieConforme) : sans eux, le rédacteur cite les
   * chiffres du pré-contexte et le contrôle les déclare « hors données ».
   */
  resultats: Array<{ nom: string; resultat: unknown }>;
}

export function construireContexteInitial(ctx: ContexteOutils, question: string): ContexteInitial {
  const sections: Array<{ titre: string; outil: string; arguments_?: string }> = [
    { titre: 'Synthèse du jeu', outil: 'synthese_jeu' },
    { titre: 'Stock disponible', outil: 'recenser_stocks', arguments_: JSON.stringify({ recherche: question, limite: 12 }) },
    { titre: 'Alertes de rupture', outil: 'recenser_alertes', arguments_: JSON.stringify({ limite: 8 }) },
    { titre: 'Stocks dormants', outil: 'recenser_dormants', arguments_: JSON.stringify({ limite: 5 }) },
    { titre: 'Qualité des données', outil: 'qualite_donnees' },
    { titre: 'Validations', outil: 'suivi_validations' },
    { titre: 'Journal des corrections', outil: 'journal_corrections' },
    { titre: 'Mouvements récents', outil: 'mouvements_recents', arguments_: JSON.stringify({ limite: 8 }) },
    { titre: 'Recherche', outil: 'rechercher_pieces', arguments_: JSON.stringify({ recherche: question, limite: 5 }) },
    { titre: 'Prévisions', outil: 'recenser_previsions', arguments_: JSON.stringify({ recherche: question, limite: 5 }) },
    { titre: 'Offres fournisseurs', outil: 'recenser_offres_fournisseurs', arguments_: JSON.stringify({ recherche: question, limite: 5 }) },
    { titre: 'Cascade', outil: 'calculer_cascade', arguments_: JSON.stringify({ recherche: question, quantite: 1 }) },
  ];

  const blocs: string[] = [];
  const resultats: Array<{ nom: string; resultat: unknown }> = [];
  for (const s of sections) {
    try {
      const resultat = executerOutil(s.outil, s.arguments_, ctx);
      resultats.push({ nom: s.outil, resultat });
      const texte = JSON.stringify(resultat).slice(0, 2400);
      blocs.push(`### ${s.titre} (${s.outil})\n${texte}`);
    } catch {
      /* une section en échec ne bloque pas les autres */
    }
    if (blocs.join('\n\n').length > 22_000) break;
  }

  return {
    texte:
      `Résultats calculés du jeu de données STOCK-IA (source autorisée, date ${ctx.jeu.dateDonnees}) :\n\n` +
      blocs.join('\n\n'),
    resultats,
  };
}

/** Arguments JSON parseés tolérant un modèle qui rend du texte autour du JSON. */
export function lireArguments(texte: string): Record<string, unknown> {
  try {
    return JSON.parse(texte || '{}') as Record<string, unknown>;
  } catch {
    const debut = texte.indexOf('{');
    const fin = texte.lastIndexOf('}');
    if (debut >= 0 && fin > debut) {
      try {
        return JSON.parse(texte.slice(debut, fin + 1)) as Record<string, unknown>;
      } catch {
        /* tombé plus bas */
      }
    }
    return {};
  }
}

/** Liste lisible, bornée, d'éléments pour le texte parlé. */
function listeCourte(elements: string[]): string {
  if (elements.length === 0) return 'aucune';
  return elements.join(', ').slice(0, 400);
}
void listeCourte;

/**
 * Spécifications des outils mis à la disposition du rédacteur.
 * Un outil par besoin réel des écrans (dashboard, cascades, prévisions,
 * dormants, contrôle) : aucun texte n'est calculé ici.
 */
export const SPECS_OUTILS: SpecOutil[] = [
  {
    type: 'function',
    function: {
      name: 'recenser_stocks',
      description:
        'Recense le stock disponible (physique − réservé) par référence. ' +
        'Filtres facultatifs : magasin (id MAG_0x), catégorie AUTO/MOTO, mot-clé (batterie, filtre, plaquette…).',
      parameters: {
        type: 'object',
        properties: {
          magasin: { type: 'string', description: 'id_magasin, ex. MAG_01' },
          categorie: { type: 'string', enum: ['AUTO', 'MOTO'] },
          recherche: { type: 'string', description: 'mot-clé sur la désignation' },
          limite: { type: 'integer', description: 'nombre de lignes max (défaut 20)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'recenser_alertes',
      description:
        'Alertes de rupture (couverture < délai fournisseur), parMagasin facultatif.<br>' +
        'Rend chaque alerte : magasin, référence, criticité, couverture.',
      parameters: {
        type: 'object',
        properties: {
          magasin: { type: 'string' },
          recherche: { type: 'string', description: 'mot-clé sur la désignation' },
          limite: { type: 'integer' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'recenser_dormants',
      description: 'Stocks dormants (aucune sortie depuis N mois, défaut 12) et valeur immobilisée.',
      parameters: {
        type: 'object',
        properties: {
          magasin: { type: 'string' },
          seuilMois: { type: 'integer', description: 'dormance minimale en mois (défaut 12)' },
          limite: { type: 'integer' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'recenser_previsions',
      description: 'Prévisions de consommation (30/90/180 j) et indice de fiabilité par référence.',
      parameters: {
        type: 'object',
        properties: { magasin: { type: 'string' }, recherche: { type: 'string' }, limite: { type: 'integer' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculer_cascade',
      description:
        'Cascade d approvisionnement pour UNE référence : stock local, puis mutualisation ' +
        'entre magasins, puis achat fournisseur. Nécessite une référence ou un mot-clé.',
      parameters: {
        type: 'object',
        properties: {
          magasin: { type: 'string', description: 'magasin demandeur' },
          reference: { type: 'string', description: 'id_piece (ex. 0450-00101)' },
          recherche: { type: 'string', description: 'mot-clé de la désignation' },
          quantite: { type: 'integer', description: 'quantité demandée (défaut 1)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'recenser_offres_fournisseurs',
      description: 'Meilleures offres fournisseurs (prix, délai, disponibilité) sur une références ou un mot-clé.',
      parameters: {
        type: 'object',
        properties: {
          reference: { type: 'string' },
          recherche: { type: 'string' },
          quantite: { type: 'integer' },
          limite: { type: 'integer' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'rechercher_pieces',
      description: 'Recherche de pièces par référence, désignation, véhicule. Rend équivalences posibles.',
      parameters: {
        type: 'object',
        properties: { recherche: { type: 'string' }, categorie: { type: 'string', enum: ['AUTO', 'MOTO'] }, limite: { type: 'integer' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'synthese_jeu',
      description:
        'Synthèse globale du jeu de données : nombre de magasins, pièces, stocks, mouvements, date des données, ' +
        'et répartition par magasin (valeur du stock, alertes, dormants). Utile pour les questions de couverture ou de volume.',
      parameters: { type: 'object', properties: { magasin: { type: 'string' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'qualite_donnees',
      description:
        'Rapport qualité du dépôt CSV : anomalies détectées (FORMAT, MANQUANT, NEGATIF, INCOHÉRENCE, DOUBLON), ' +
        'lignes exclues, impacts sur les calculs. Aucune valeur de calcul n en sort.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'suivi_validations',
      description:
        'Propositions d approvisionnement (transfert/achat) et leur statut (proposée, validée, refusée), ' +
        'et le journal des validations. Lecture seule : aucune décision n est prise.',
      parameters: {
        type: 'object',
        properties: {
          statut: { type: 'string', enum: ['proposee', 'validee', 'refusee'] },
          id: { type: 'integer' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'journal_corrections',
      description:
        'Journal des corrections du dépôt CSV et état de la réinjection du lot corrigé.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mouvements_recents',
      description:
        'Derniers mouvements de stock (entrées/sorties/transferts) par référence, magasin ou type. ' +
        'Permet de répondre sur l activité récente ou l origine d une variation.',
      parameters: {
        type: 'object',
        properties: {
          magasin: { type: 'string' },
          reference: { type: 'string' },
          type: { type: 'string', enum: ['ENTREE', 'SORTIE', 'TRANSFERT'] },
          limite: { type: 'integer' },
        },
      },
    },
  },
];

// ─────────────────────────────────────────────────────────────
// Exécution : toujours des résultats déjà calculés, lecture seule
// ─────────────────────────────────────────────────────────────

export interface ContexteOutils {
  jeu: JeuDonnees;
  /** Rapport qualité (recenser_anomalies), fourni par app.ts. */
  rapport?: unknown;
  /** Propositions enregistrées (suivi_validations). */
  registrePropositions?: () => unknown;
  /** Journal des corrections + état de réinjection. */
  journalCorrections?: () => unknown;
}

const memeMot = (a: string, b: string): boolean | null => (a === b ? true : null);
void memeMot;

/** Filtre texte borné : jetons de la requête vs désignation/identifiant. */
function filtreTexte<T extends { idPiece?: string; designation?: string }>(
  lignes: T[],
  recherche: string | undefined
): T[] {
  const mots = recherche ? tokensSignificatifs(recherche) : [];
  if (mots.length === 0) return lignes;
  const avecCle = (l: T) => `${l.idPiece ?? ''} ${l.designation ?? ''}`.toLowerCase();
  return lignes.filter((l) => {
    const np = avecCle(l);
    return mots.every((m) => np.includes(m) || (m.length >= 4 && np.includes(m.slice(0, Math.max(3, m.length - 2)))));
  }).slice(0);
}

const borne = (n: unknown, defaut: number, max = 50): number => {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.trunc(n) : defaut;
  return Math.max(1, Math.min(v, max));
};

/** Exécute un outil et rend un résultat calculé (jamais de texte libre). */
export function executerOutil(
  nom: string,
  argumentsBruts: string | undefined,
  ctx: ContexteOutils
): ResultatOutil {
  const args = lireArguments(argumentsBruts ?? '{}');
  const { jeu } = ctx;
  const idx = indexerJeu(jeu);
  const magasin = stringOuUndefined(args['magasin']);
  const recherche = stringOuUndefined(args['recherche']) ?? stringOuUndefined(args['reference']);
  const limite = borne(args['limite'], 20);

  switch (nom) {
    case 'recenser_stocks': {
      const cat = stringOuUndefined(args['categorie']);
      let lignes = jeu.stocks
        .filter((s) => !magasin || s.idMagasin === magasin)
        .map((s) => {
          const p = idx.piece(s.idPiece);
          return {
            idMagasin: s.idMagasin,
            idPiece: s.idPiece,
            designation: p?.designation ?? '',
            categorie: p?.categorie ?? null,
            stockPhysique: s.stockPhysique,
            stockReserve: s.stockReserve,
            disponible: stockDisponible(s.stockPhysique, s.stockReserve),
            pmpEuro: s.pmpEuro,
          };
        })
        .filter((l) => !cat || l.categorie === cat);
      lignes = filtreTexte(lignes, recherche ?? stringOuUndefined(args['reference']));
      const affichees = lignes.slice(0, limite);
      return {
        type: 'stocks',
        dateDonnees: jeu.dateDonnees,
        filtres: { magasin: magasin ?? 'tous', categorie: cat ?? 'toutes', recherche: recherche ?? null },
        nombreLignes: lignes.length,
        quantiteTotale: lignes.reduce((a, l) => a + l.disponible, 0),
        valeurTotale: arrondi2(lignes.reduce((a, l) => a + l.disponible * l.pmpEuro, 0)),
        lignes: affichees,
        formule: 'disponible = stockPhysique − stockReserve',
      };
    }
    case 'recenser_alertes': {
      const toutes = calculerAlertes(jeu).filter((a) => !magasin || a.idMagasin === magasin);
      let lignes = toutes;
      if (recherche) {
        const ids = new Set(filtreTexte(toutes.map((a) => ({ idPiece: a.idPiece, designation: idx.piece(a.idPiece)?.designation ?? '' })), recherche).map((x) => x.idPiece));
        lignes = toutes.filter((a) => ids.has(a.idPiece));
      }
      return {
        type: 'alertes',
        dateDonnees: jeu.dateDonnees,
        nombreAlertes: lignes.length,
        parCriticite: {
          critique: lignes.filter((a) => a.criticite === 'critique').length,
          eleve: lignes.filter((a) => a.criticite === 'eleve').length,
          modere: lignes.filter((a) => a.criticite === 'modere').length,
        },
        alertes: lignes.slice(0, limite).map((a) => ({
          idMagasin: a.idMagasin,
          idPiece: a.idPiece,
          designation: idx.piece(a.idPiece)?.designation ?? '',
          criticite: a.criticite,
          couvertureJours: a.couvertureJours.calculable ? a.couvertureJours.valeur : null,
          couvertureNonCalculable: a.couvertureJours.calculable ? null : a.couvertureJours.motif,
          delaiReapproJours: a.delaiReapproJours.calculable ? a.delaiReapproJours.valeur : null,
          alternatives: a.alternatives ?? [],
          actionSuggeree: a.actionSuggeree,
          detail: a.detail,
        })),
      };
    }
    case 'recenser_dormants': {
      const seuilMois = borne(args['seuilMois'], 12, 60);
      const dormants = calculerDormants(jeu, seuilMois, magasin);
      return {
        type: 'dormants',
        dateDonnees: jeu.dateDonnees,
        seuilMois,
        nombreDormants: dormants.length,
        valeurImmobilisee: arrondi2(dormants.reduce((a, d) => a + d.valeurImmobilisee, 0)),
        lignes: dormants.slice(0, limite).map((d) => ({
          idMagasin: d.idMagasin,
          idPiece: d.idPiece,
          designation: d.designation,
          quantite: d.quantite,
          pmpEuro: d.pmpEuro,
          valeurImmobilisee: d.valeurImmobilisee,
          derniereSortie: d.derniereSortie,
          dormanceMois: d.dormanceMois,
          redistributions: d.redistributions.slice(0, 3).map((r) => ({
            magasinSource: r.idMagasinSource,
            magasinCible: r.idMagasinCible,
            quantiteProposee: r.quantiteProposee,
            coutTransfert: r.coutTransfert,
            delaiTransfertJours: r.delaiTransfertJours,
            economieVitaeEuros: r.economieVitaeEuros,
            justification: r.justification,
          })),
        })),
      };
    }
    case 'recenser_previsions': {
      const previsions = calculerPrevisions(jeu, magasin);
      let lignes = previsions;
      if (recherche) {
        const ids = new Set(filtreTexte(previsions.map((p) => ({ idPiece: p.idPiece, designation: idx.piece(p.idPiece)?.designation ?? '' })), recherche).map((x) => x.idPiece));
        lignes = previsions.filter((p) => ids.has(p.idPiece));
      }
      return {
        type: 'previsions',
        dateDonnees: jeu.dateDonnees,
        nombreLignes: lignes.length,
        lignes: lignes.slice(0, limite).map((p) => ({
          idMagasin: p.idMagasin,
          idPiece: p.idPiece,
          designation: idx.piece(p.idPiece)?.designation ?? '',
          consoMoyenneJour: p.consoMoyenneJour,
          indiceFiabilite: p.indiceFiabilite,
          regleIndice: p.regleIndice,
          valeurs: p.valeurs.map((v) => ({
            horizonJours: v.horizonJours,
            quantitePrevue: v.quantitePrevue,
            intervalle: v.intervalle,
          })),
        })),
      };
    }
    case 'calculer_cascade': {
      const referenceBrute = stringOuUndefined(args['reference']);
      let idPiece = referenceBrute;
      if (!idPiece) {
        const trouve = recherche ? rechercherPieces(jeu, recherche) : [];
        idPiece = trouve[0]?.idPiece;
      }
      if (!idPiece) {
        return {
          type: 'cascade',
          dateDonnees: jeu.dateDonnees,
          erreur: 'Aucune référence trouvée. Donnez reference (id_piece) ou un mot-clé de désignation.',
          propositions: recherche ? rechercherPieces(jeu, recherche).slice(0, 5).map((o) => ({ idPiece: o.idPiece, designation: o.designation, score: o.score })) : [],
        };
      }
      const resultat = executerCascade(jeu, {
        idMagasin: magasin ?? 'MAG_01',
        reference: idPiece,
        quantite: borne(args['quantite'], 1, 100000),
      });
      return {
        type: 'cascade',
        dateDonnees: resultat.dateDonnees,
        reference: idPiece,
        magasin: magasin ?? 'MAG_01',
        niveaux: resultat.niveaux.map((n) => ({
          niveau: n.niveau,
          resultat: n.resultat,
          detail: n.detail,
        })),
        calculs: resultat.calculs,
      };
    }
    case 'recenser_offres_fournisseurs': {
      const idPiece = stringOuUndefined(args['reference']) ?? rechercherPieces(jeu, recherche ?? '')[0]?.idPiece;
      if (!idPiece) return { type: 'offres', dateDonnees: jeu.dateDonnees, erreur: 'Aucune référence résolue.' };
      const candidats = resoudreEquivalences(jeu, idPiece).map((r) => ({ idPiece: r.idPiece }));
      const offres = evaluerOffresFournisseurs(jeu, candidats, borne(args['quantite'], 1, 100000));
      return {
        type: 'offres',
        dateDonnees: jeu.dateDonnees,
        reference: idPiece,
        offres: offres.slice(0, limite).map((o) => ({
          idFournisseur: o.idFournisseur,
          idPiece: o.idPiece,
          prixTotalHt: o.prixTotalHt,
          quantiteCommandee: o.quantiteCommandee,
          delaiLivraisonJours: o.delaiLivraisonJours,
          note: o.note,
          detailCalcul: o.detailCalcul,
        })),
      };
    }
    case 'rechercher_pieces': {
      const occurrences = rechercherPieces(jeu, recherche ?? '');
      return {
        type: 'recherche',
        dateDonnees: jeu.dateDonnees,
        nombreResultats: occurrences.length,
        pieces: occurrences.slice(0, limite).map((o) => ({
          idPiece: o.idPiece,
          designation: o.designation,
          categorie: o.categorie,
          score: o.score,
          equivalences: resoudreEquivalences(jeu, o.idPiece).map((e) => e.idPiece),
        })),
      };
    }
    case 'synthese_jeu': {
      const dosesStocks = jeu.stocks;
      const parMagasin = jeu.magasins.map((m) => {
        const stocks = dosesStocks.filter((s) => s.idMagasin === m.idMagasin);
        return {
          idMagasin: m.idMagasin,
          zones: m.zoneAnon,
          nombreReferences: stocks.length,
          quantiteDisponible: stocks.reduce((a, s) => a + stockDisponible(s.stockPhysique, s.stockReserve), 0),
          valeurStock: arrondi2(stocks.reduce((a, s) => a + stockDisponible(s.stockPhysique, s.stockReserve) * s.pmpEuro, 0)),
          seuilsDepasses: stocks.filter((s) => stockDisponible(s.stockPhysique, s.stockReserve) < s.seuilMin).length,
        };
      });
      return {
        type: 'synthese',
        dateDonnees: jeu.dateDonnees,
        derniereDateMouvement: jeu.derniereDateMouvement,
        magasins: jeu.magasins.length,
        pieces: jeu.pieces.length,
        fournisseurs: jeu.fournisseurs.length,
        stocks: jeu.stocks.length,
        mouvements: jeu.mouvements.length,
        alertes: calculerAlertes(jeu).length,
        dormants12Mois: calculerDormants(jeu, 12, undefined).length,
        parMagasin,
      };
    }
    case 'qualite_donnees': {
      return {
        type: 'qualite',
        dateDonnees: jeu.dateDonnees,
        rapport: ctx.rapport ?? { anomalie: 'Rapport qualité indisponible dans ce contexte.' },
      };
    }
    case 'suivi_validations': {
      const id = typeof args['id'] === 'number' ? args['id'] : null;
      return {
        type: 'validations',
        dateDonnees: jeu.dateDonnees,
        propositions: ctx.registrePropositions ? ctx.registrePropositions() : { note: 'Registre de validations indisponible dans ce contexte.' },
        idDemande: id,
      };
    }
    case 'journal_corrections': {
      return {
        type: 'corrections',
        dateDonnees: jeu.dateDonnees,
        journal: ctx.journalCorrections ? ctx.journalCorrections() : { note: 'Journal de corrections indisponible dans ce contexte.' },
      };
    }
    case 'mouvements_recents': {
      const typeMvt = stringOuUndefined(args['type']);
      const idPiece = stringOuUndefined(args['reference']);
      const lignes = jeu.mouvements
        .filter((m) => (!magasin || m.idMagasin === magasin))
        .filter((m) => !idPiece || m.idPiece === idPiece)
        .filter((m) => !typeMvt || m.typeMvt === typeMvt)
        .sort((a, b) => a.dateMvt.localeCompare(b.dateMvt) * -1);
      return {
        type: 'mouvements',
        dateDonnees: jeu.dateDonnees,
        nombre: lignes.length,
        mouvements: lignes.slice(0, limite).map((m) => ({
          idMagasin: m.idMagasin,
          idPiece: m.idPiece,
          designation: idx.piece(m.idPiece)?.designation ?? '',
          typeMvt: m.typeMvt,
          quantite: m.quantite,
          dateMvt: m.dateMvt,
        })),
      };
    }
    default:
      return { erreur: `Outil inconnu : ${nom}` };
  }
}

/**
 * Fabrique un bloc calculé à partir des résultats d'outils : le rédacteur ne
 * peut reprendre QUE les valeurs qui y figurent, d'où le contrôle
 * anti-hallucination conserve toute sa force.
 */
export function blocDepuisOutils(
  _question: string,
  appels: Array<{ nom: string; resultat: ResultatOutil }>,
  dateDonnees: string
): BlocCalcule {
  const chiffres: Array<{ libelle: string; valeur: string }> = [];
  const calcul: string[] = [];
  const sources: Array<{ fichier: string; lignes: number[] }> = [];
  const dejaVu = new Set<string>();

  const ajoute = (libelle: string, valeur: string): void => {
    const cle = `${libelle}|${valeur}`;
    if (dejaVu.has(cle)) return;
    dejaVu.add(cle);
    if (chiffres.length < 30) chiffres.push({ libelle, valeur });
  };

  for (const { nom, resultat } of appels) {
    const r = resultat as Record<string, unknown>;
    if (r == null || typeof r !== 'object') continue;
    const typeResultat = typeof r['type'] === 'string' ? r['type'] : nom;

    if (typeResultat === 'stocks') {
      ajoute('Quantité disponible totale', `${r['quantiteTotale']} unités`);
      ajoute('Valeur du stock disponible', `${r['valeurTotale']} €`);
      const lignes = Array.isArray(r['lignes']) ? (r['lignes'] as Array<Record<string, unknown>>) : [];
      for (const l of lignes.slice(0, 10)) {
        ajoute(`${l['idMagasin']} · ${l['idPiece']}`, `${l['disponible']} u. — ${l['designation']}`);
      }
      sources.push({ fichier: 'stocks_magasins.csv', lignes: [] });
    } else if (typeResultat === 'alertes') {
      const pc = r['parCriticite'] as Record<string, unknown> | undefined;
      ajoute('Alertes détectées', String(r['nombreAlertes'] ?? 0));
      if (pc) {
        ajoute('Critique', String(pc['critique'] ?? 0));
        ajoute('Élevé', String(pc['eleve'] ?? 0));
        ajoute('Modéré', String(pc['modere'] ?? 0));
      }
      const alertes = Array.isArray(r['alertes']) ? (r['alertes'] as Array<Record<string, unknown>>) : [];
      for (const a of alertes.slice(0, 5)) {
        ajoute(`${a['idMagasin']} · ${a['idPiece']} (${a['criticite']})`, a['couvertureJours'] == null ? `non calculable (${a['couvertureNonCalculable']})` : `${a['couvertureJours']} j`);
      }
      sources.push({ fichier: 'mouvements_stocks.csv', lignes: [] });
    } else if (typeResultat === 'dormants') {
      ajoute('Dormants', `${r['nombreDormants']} références`);
      ajoute('Valeur immobilisée', `${r['valeurImmobilisee']} €`);
      const lignes = Array.isArray(r['lignes']) ? (r['lignes'] as Array<Record<string, unknown>>) : [];
      for (const d of lignes.slice(0, 5)) {
        ajoute(`${d['idMagasin']} · ${d['idPiece']}`, `${d['quantite']} u. × ${d['pmpEuro']} € = ${d['valeurImmobilisee']} €`);
      }
      sources.push({ fichier: 'stocks_magasins.csv', lignes: [] });
    } else if (typeResultat === 'previsions') {
      const lignes = Array.isArray(r['lignes']) ? (r['lignes'] as Array<Record<string, unknown>>) : [];
      for (const p of lignes.slice(0, 5)) {
        const valeurs = Array.isArray(p['valeurs']) ? (p['valeurs'] as Array<Record<string, unknown>>) : [];
        for (const v of valeurs) {
          const itv = v['intervalle'] as Record<string, unknown> | undefined;
          ajoute(`${p['idMagasin']} · ${p['idPiece']} à ${v['horizonJours']} j (${p['indiceFiabilite']})`, `${v['quantitePrevue']} u. [${itv?.['bas'] ?? '—'} ; ${itv?.['haut'] ?? '—'}]`);
        }
      }
    } else if (typeResultat === 'cascade') {
      if (r['erreur']) { continue; }
      ajoute('Référence', `${r['reference']} (${r['magasin']})`);
      const niveaux = Array.isArray(r['niveaux']) ? (r['niveaux'] as Array<Record<string, unknown>>) : [];
      for (const n of niveaux) {
        ajoute(`Niveau ${n['niveau']} (${n['resultat']})`, `${n['detail']}`);
      }
      const calculs = Array.isArray(r['calculs']) ? (r['calculs'] as string[]) : [];
      calcul.push(...calculs.slice(0, 3));
      sources.push({ fichier: 'stocks_magasins.csv + mouvements_stocks.csv', lignes: [] });
    } else if (typeResultat === 'offres') {
      const offres = Array.isArray(r['offres']) ? (r['offres'] as Array<Record<string, unknown>>) : [];
      for (const o of offres.slice(0, 5)) {
        ajoute(`${o['idFournisseur']} · ${o['idPiece']} (note ${o['note']}/100)`, `${o['prixTotalHt']} € HT pour ${o['quantiteCommandee']} u., délai ${o['delaiLivraisonJours']} j`);
      }
      sources.push({ fichier: 'catalogue_fournisseurs.csv', lignes: [] });
    } else if (typeResultat === 'recherche') {
      const pieces = Array.isArray(r['pieces']) ? (r['pieces'] as Array<Record<string, unknown>>) : [];
      for (const p of pieces.slice(0, 6)) {
        ajoute(`${p['idPiece']} (${p['categorie']})`, `${p['designation']} — équivalences : ${Array.isArray(p['equivalences']) ? (p['equivalences'] as string[]).join(', ') || 'aucune' : '—'}`);
      }
    } else if (typeResultat === 'synthese') {
      ajoute('Magasins', `${r['magasins']}`);
      ajoute('Références', `${r['pieces']}`);
      ajoute('Fournisseurs', `${r['fournisseurs']}`);
      ajoute('Lignes de stock', `${r['stocks']}`);
      ajoute('Mouvements', `${r['mouvements']}`);
      ajoute('Alertes', `${r['alertes']}`);
      ajoute('Dormants 12 mois', `${r['dormants12Mois']}`);
      const parMagasin = Array.isArray(r['parMagasin']) ? (r['parMagasin'] as Array<Record<string, unknown>>) : [];
      for (const m of parMagasin) {
        ajoute(`${m['idMagasin']} — ${m['zones'] ?? '—'}`, `${m['quantiteDisponible']} u. · ${m['valeurStock']} € · ${m['seuilsDepasses']} références sous seuil`);
      }
    } else if (typeResultat === 'mouvements') {
      ajoute('Mouvements recensés', `${r['nombre']}`);
      const mouvements = Array.isArray(r['mouvements']) ? (r['mouvements'] as Array<Record<string, unknown>>) : [];
      for (const m of mouvements.slice(0, 6)) {
        ajoute(`${m['dateMvt']} ${m['idMagasin']} · ${m['idPiece']} (${m['typeMvt']})`, `${m['quantite']} u. — ${m['designation']}`);
      }
      sources.push({ fichier: 'mouvements_stocks.csv', lignes: [] });
    } else if (typeResultat === 'qualite' || typeResultat === 'validations' || typeResultat === 'corrections') {
      // Bloc livre : les valeurs sont déjà structurées et bornées par la source.
      const resume = JSON.stringify(r).slice(0, 1200);
      if (calcul.length < 3) calcul.push(`Rapport ${typeResultat} : ${resume}`);
    }
  }

  return {
    titre: 'Analyse de la question',
    chiffres,
    calcul,
    sources: sources.slice(0, 3),
    dateDonnees,
  };
}
