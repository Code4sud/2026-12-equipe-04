/**
 * STOCK-IA — assistant conversationnel (F5 / §7).
 *
 * Chaîne : question en français → identification de l'intention + paramètres →
 * appel d'une fonction de calcul déTERMINISTE (domain/) → résultat structuré
 * { chiffres, calcul, sources, dateDonnees } → reformulation.
 *
 * ICI : RIEN n'est calculé (règle 2). Le routeur choisit une fonction du
 * moteur déterministe et agrège ses résultats déjà calculés.
 */

import { JeuDonnees } from '../domain/types.js';
import {
  calculerAlertes,
  calculerDormants,
  calculerPrevisions,
  evaluerOffresFournisseurs,
  executerCascade,
} from '../domain/moteurs.js';
import {
  consommationMoyenneJour,
  couvertureJours,
  valeurImmobilisee,
  arrondi2,
  stockDisponible,
} from '../domain/rules.js';
import { rechercherPieces, resoudreEquivalences, tokensSignificatifs, normaliserLibelle } from '../domain/refs.js';
import { indexerJeu } from '../domain/index.js';
import { BlocCalcule, ClientOreus, ReponseAssistant, formatGrandeur } from './oreus.js';
import { fabriquerOutils, SPECS_OUTILS, construireContexteInitial } from './outils.js';

export interface QuestionAssistant {
  texte: string;
  idMagasin?: string | undefined;
}

type Intention =
  | 'dormants'
  | 'alertes'
  | 'transferts'
  | 'meilleur_fournisseur'
  | 'previsions'
  | 'cascade'
  | 'recherche'
  /** Stock disponible d'une famille de pièces (batteries, filtres, pneus…). */
  | 'stock'
  /** Aucune intention calculatoire reconnue : la question part au rédacteur
   *  Oreus (qui a ses propres consignes) au lieu d'un refus mécanique. */
  | 'libre';

const sansAccents = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Liste lisible et BORNÉE, sans décompte : un « et 185 autres » serait un
 *  nombre qui ne figure dans aucun calcul affiché. Sans borne, les 188
 *  références dormantes d'un magasin étaient déversées dans la réponse
 *  (8 400 caractères pour une seule phrase). Le détail complet reste dans la
 *  réponse structurée. */
function listeCourte(elements: string[], max = 5): string {
  if (elements.length === 0) return 'aucune';
  if (elements.length <= max) return elements.join(', ');
  return `${elements.slice(0, max).join(', ')} ; autres références au détail ci-dessous`;
}

/**
 * Identification de l'intention et des paramètres (magasin, pièce, période).
 * Déterministe et lisible : mots-clés explicites, aucune dépendance au LLM.
 */
export interface ParametresQuestion {
  /** Catégorie demandée dans la question (« pièces moto », « filtres auto »). */
  categorie: 'AUTO' | 'MOTO' | null;
  /** Nombre demandé (« les 10 pièces »), sinon null. */
  limite: number | null;
}

export interface IntentionDetectee extends ParametresQuestion {
  intention: Intention;
  idMagasin: string | null;
}

export function identifierIntention(question: QuestionAssistant): IntentionDetectee {
  const q = sansAccents(question.texte);
  const magasinTrouve = question.idMagasin ?? extraireMagasin(q);
  const guard = (mots: string[]) => mots.some((m) => q.includes(m));
  const categorie = extraireCategorie(q);
  const limite = extraireLimite(q);

  if (guard(['dort', 'dormant', 'immobilise', 'argent', 'inactif', 'surstock'])) {
    return { intention: 'dormants', idMagasin: magasinTrouve, categorie, limite };
  }
  // « Quel fournisseur propose le meilleur prix sur les filtres auto en risque
  // de rupture ? » (F5 du cahier des charges) porte sur les FOURNISSEURS : le
  // mot « rupture » ne doit pas la tirer vers la liste d'alertes.
  if (guard(['meilleur fournisseur', 'fournisseur', 'prix', 'cher', 'moins cher', 'offre'])) {
    return { intention: 'meilleur_fournisseur', idMagasin: magasinTrouve, categorie, limite };
  }
  if (guard(['rupture', 'alerte', 'risque', 'couverture'])) {
    return { intention: 'alertes', idMagasin: magasinTrouve, categorie, limite };
  }
  if (guard(['transfert', 'mutualis', 'eviter une commande', 'cession'])) {
    return { intention: 'transferts', idMagasin: magasinTrouve, categorie, limite };
  }
  if (guard(['prevision', 'prevoir', 'consommation', 'combien de temps', 'mois'])) {
    return { intention: 'previsions', idMagasin: magasinTrouve, categorie, limite };
  }
  if (guard(['cascade', 'commander ou transfert', 'approvisionner', 'besoin de'])) {
    return { intention: 'cascade', idMagasin: magasinTrouve, categorie, limite };
  }
  // « Combien de batteries en stock ? », « Quel est le stock de pneus ? »,
  // « Combien de plaquettes avons-nous ? » : la question porte sur les
  // QUANTITÉS détenues, pas sur une rupture ou une recherche de référence.
  // Placée après les intentions spécialisées (rupture, dormant, transfert…)
  // pour ne pas les détourner.
  if (
    guard(['stock', 'combien', 'quantite', 'disponible', 'avons', 'avons-nous', 'detenons', 'en reserve', 'reste'])
  ) {
    return { intention: 'stock', idMagasin: magasinTrouve, categorie, limite };
  }
  if (guard(['trouve', 'recherche', 'piece', 'reference', 'equivalent', 'compatible'])) {
    return { intention: 'recherche', idMagasin: magasinTrouve, categorie, limite };
  }
  // Aucun mot-clé calculatoire : question libre, traitée par le rédacteur.
  return { intention: 'libre', idMagasin: magasinTrouve, categorie, limite };
}

function extraireMagasin(q: string): string | null {
  const m = q.match(/mag[_\s-]?0*(\d+)/);
  return m ? `MAG_${String(m[1]).padStart(2, '0')}` : null;
}

/** Catégorie explicitement demandée dans la question (« moto », « auto »). */
export function extraireCategorie(q: string): 'AUTO' | 'MOTO' | null {
  // Normalisation autonome : ces extracteurs sont exportés et testés seuls,
  // sur du texte brut (accents compris) — pas seulement sur le texte déjà
  // passé par sansAccents().
  const t = sansAccents(q);
  if (/\bmoto(s)?\b|\bmotocycl/.test(t)) return 'MOTO';
  if (/\bauto(s)?\b|\bautomobile/.test(t) || /\bvoiture/.test(t)) return 'AUTO';
  return null;
}

/** Nombre demandé : « les 10 pièces… », « top 5 », sinon null. */
export function extraireLimite(q: string): number | null {
  const t = sansAccents(q);
  const m =
    t.match(/\b(\d{1,3})\s+(?:pieces?|references?|articles?)\b/) ?? t.match(/\btop\s*(\d{1,3})\b/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 50) : null;
}

/**
 * Traitement complet d'une question : appel des moteurs déterministes puis
 * reformulation. La réponse contient TOUJOURS chiffres, calcul, sources et
 * date des données (§7.2). Une question sans intention calculatoire reconnue
 * ('libre') part au rédacteur Oreus, qui applique ses propres consignes de
 * périmètre : plus de refus mécanique sur un mot-clé manquant.
 */
export async function traiterQuestion(
  jeu: JeuDonnees,
  clientOreus: ClientOreus,
  question: QuestionAssistant,
  /** Dépendances d'exécution des outils (qualité, validations, corrections). */
  outillage?: {
    rapport?: unknown;
    registrePropositions?: () => unknown;
    journalCorrections?: () => unknown;
  }
): Promise<ReponseAssistant> {
  const { intention, idMagasin, categorie, limite } = identifierIntention(question);
  const idx = indexerJeu(jeu);

  if (jeu.pieces.length === 0) {
    return {
      reponse:
        "Cette donnée n'est pas dans les fichiers fournis : le jeu de données est vide.",
      titre: 'Jeu de données vide',
      chiffres: [],
      calcul: [],
      sources: [],
      dateDonnees: jeu.dateDonnees,
      refus: 'Jeu de données vide.',
      iaUtilisee: false,
      iaCible: clientOreus.cible(),
    };
  }

  // Contexte d'outils transmis au rédacteur pour les questions libres : le LLM
  // sonde lui-même les données par outils lecture seule, et le pré-contexte
  // déterministe (résultats déjà calculés) part de toute façon dans le prompt :
  // même sans appel d'outil, les données sont sous les yeux du rédacteur. Ses
  // résultats alimentent le contrôle anti-hallucination (source affirmable).
  const ctxOutils = {
    jeu,
    ...(outillage?.rapport !== undefined ? { rapport: outillage.rapport } : {}),
    ...(outillage?.registrePropositions ? { registrePropositions: outillage.registrePropositions } : {}),
    ...(outillage?.journalCorrections ? { journalCorrections: outillage.journalCorrections } : {}),
  };
  const contexteOutils = {
    outils: fabriquerOutils(ctxOutils),
    specs: SPECS_OUTILS,
    dateDonnees: jeu.dateDonnees,
    contexteInitial: construireContexteInitial(ctxOutils, question.texte),
  };

  // Aucune intention calculatoire reconnue : la question part telle quelle au
  // rédacteur (agent Oreus) avec ses outils de sondage.
  if (intention === 'libre') {
    const libre = await clientOreus.repondre(question.texte, contexteOutils);
    return {
      reponse: libre.texte,
      titre: 'Assistant',
      chiffres: [],
      calcul: [],
      sources: [],
      dateDonnees: jeu.dateDonnees,
      iaUtilisee: libre.viaLLM,
      iaCible: clientOreus.cible(),
      iaRaisonRepli: libre.raisonRepli ?? null,
    };
  }

  // Filtres lus dans la question (« pièces moto », « les 10 », « filtres auto »).
  // Sans eux, « Quelles 10 pièces moto… » rendait des pièces AUTO sans limite
  // et « meilleur prix sur les filtres auto » classait toutes les alertes.
  // Les mots de catégorie (moto/auto) sont retirés des jetons texte : la
  // catégorie est déjà filtrée sur le champ `categorie`.
  const MOTS_CATEGORIE = new Set(['moto', 'motos', 'auto', 'autos', 'automobile', 'voiture']);
  const motsQuestion = tokensSignificatifs(question.texte).filter((m) => !MOTS_CATEGORIE.has(m));

  /** Jetons d'une désignation, avec normalisation des abréviations (AV → avant). */
  const jetonsDe = (idPiece: string, designation: string): { jetons: Set<string>; texte: string } => {
    const texte = normaliserLibelle(`${idPiece} ${designation}`);
    return { jetons: new Set(texte.split(' ')), texte };
  };
  const nombreTrouves = (mots: string[], idPiece: string, designation: string): number => {
    const { jetons, texte } = jetonsDe(idPiece, designation);
    return mots.filter((m) => jetons.has(m) || (m.length >= 4 && texte.includes(m))).length;
  };

  /**
   * Filtre texte d'une liste selon la question.
   * - palier strict : TOUS les mots de la question doivent figurer dans la
   *   désignation (« plaquettes de frein avant » ne doit pas remonter des
   *   plaquettes ARRIÈRE : sans ça, 60 % de mots communs suffisaient et
   *   « plaquette + frein » validait « frein arrière ») ;
   * - palier souple (60 %) seulement si le strict est vide ;
   * - liste complète (filtrée par catégorie) si rien ne correspond, plutôt
   *   qu'une réponse vide.
   */
  const filtrer = <T extends { categorie: string }>(elements: T[]): T[] => {
    let out = elements;
    if (categorie) out = out.filter((e) => e.categorie === categorie);
    if (motsQuestion.length > 0) {
      const renseigner = (e: T) => {
        const avecPiece = e as T & { idPiece?: string; designation?: string };
        const designation = avecPiece.designation ?? idx.piece(avecPiece.idPiece ?? '')?.designation ?? '';
        return { idPiece: avecPiece.idPiece ?? '', designation };
      };
      const strict = out.filter((e) => {
        const { idPiece, designation } = renseigner(e);
        return nombreTrouves(motsQuestion, idPiece, designation) === motsQuestion.length;
      });
      if (strict.length > 0) out = strict;
      else {
        const souple = out.filter((e) => {
          const { idPiece, designation } = renseigner(e);
          const seuil = Math.max(1, Math.ceil(motsQuestion.length * 0.6));
          return nombreTrouves(motsQuestion, idPiece, designation) >= seuil;
        });
        if (souple.length > 0) out = souple;
      }
    }
    return limite ? out.slice(0, limite) : out;
  };

  // Passe en question libre quand l'intention calculatoire échoue faute de
  // donnée (ex. cascade sur une pièce absente du référentiel).
  let intentionLibre = false;

  const bloc = ((): BlocCalcule => {
    switch (intention) {
      case 'stock': {
        // Stock disponible = stockPhysique − stockReserve (§5.1), par référence
        // et par magasin. Filtre : mots de la question (batteries, pneus…),
        // catégorie (moto/auto) et magasin demandé.
        const lignes = jeu.stocks
          .filter((s) => !idMagasin || s.idMagasin === idMagasin)
          .map((s) => {
            const p = idx.piece(s.idPiece);
            return {
              idMagasin: s.idMagasin,
              idPiece: s.idPiece,
              designation: p?.designation ?? s.idPiece,
              categorie: p?.categorie ?? 'AUTO',
              disponible: stockDisponible(s.stockPhysique, s.stockReserve),
              physique: s.stockPhysique,
              reserve: s.stockReserve,
              pmpEuro: s.pmpEuro,
            };
          })
          .filter((l) => !categorie || l.categorie === categorie);

        // Filtre texte : même logique stricte puis souple que les autres
        // intentions, mais appliquée à la désignation de la pièce.
        const avecMots = (list: typeof lignes): typeof lignes => {
          if (motsQuestion.length === 0) return list;
          const strict = list.filter(
            (l) => nombreTrouves(motsQuestion, l.idPiece, l.designation) === motsQuestion.length
          );
          if (strict.length > 0) return strict;
          const seuil = Math.max(1, Math.ceil(motsQuestion.length * 0.6));
          const souple = list.filter(
            (l) => nombreTrouves(motsQuestion, l.idPiece, l.designation) >= seuil
          );
          return souple.length > 0 ? souple : list;
        };

        const retenues = avecMots(lignes);
        const avecStock = retenues.filter((l) => l.disponible > 0);
        const quantiteTotale = avecStock.reduce((a, l) => a + l.disponible, 0);
        const valeurTotale = arrondi2(avecStock.reduce((a, l) => a + l.disponible * l.pmpEuro, 0));
        const affichees = (limite ? avecStock.slice(0, limite) : avecStock.slice(0, 8));

        return {
          titre: `Stock disponible${idMagasin ? ` (${idMagasin})` : ' (tous magasins)'}`,
          chiffres: [
            { libelle: 'Quantité disponible totale', valeur: `${quantiteTotale} unités` },
            { libelle: 'Valeur du stock disponible', valeur: `${valeurTotale.toFixed(2)} €` },
            ...affichees.map((l) => ({
              libelle: `${l.idMagasin} · ${l.idPiece}`,
              valeur: `${l.disponible} u. — ${l.designation}`,
            })),
          ],
          calcul: [
            'stockDisponible = stockPhysique − stockReserve (§5.1)',
            ...affichees.slice(0, 3).map(
              (l) => `${l.idMagasin} · ${l.idPiece} : ${l.physique} − ${l.reserve} = ${l.disponible}`
            ),
            `Valeur immobilisée = Σ (stockDisponible × PMP) = ${valeurTotale.toFixed(2)} €`,
          ],
          sources: [{ fichier: 'stocks_magasins.csv', lignes: [] }],
          dateDonnees: jeu.dateDonnees,
        };
      }
      case 'dormants': {
        const dormants = filtrer(calculerDormants(jeu, 12, idMagasin));
        const valeurTotale = arrondi2(dormants.reduce((a, d) => a + d.valeurImmobilisee, 0));
        return {
          titre: `Stocks dormants${idMagasin ? ` (${idMagasin})` : ' (tous magasins)'} depuis plus de 12 mois`,
          chiffres: [
            { libelle: 'Nombre de références dormantes', valeur: String(dormants.length) },
            { libelle: 'Valeur immobilisée totale', valeur: `${valeurTotale.toFixed(2)} €` },
            ...dormants.slice(0, 5).map((d) => ({
              libelle: `${d.idMagasin} · ${d.idPiece}`,
              valeur: `${d.quantite} u. × ${d.pmpEuro.toFixed(2)} € = ${d.valeurImmobilisee.toFixed(2)} €`,
            })),
          ],
          calcul: [
            `valeurImmobilisee = pmp × quantité pour chaque référence sans sortie depuis ≥ 12 mois.`,
            `Références retenues : ${listeCourte(dormants.map((d) => d.idPiece), 5)}.`,
          ],
          sources: dormants.slice(0, 1).flatMap((d) => d.sources),
          dateDonnees: jeu.dateDonnees,
        };
      }
      case 'alertes': {
        const alertes = filtrer(calculerAlertes(jeu).filter((a) => !idMagasin || a.idMagasin === idMagasin));
        return {
          titre: 'Alertes de rupture classées par criticité',
          chiffres: [
            { libelle: 'Alertes détectées', valeur: String(alertes.length) },
            { libelle: 'Critique', valeur: String(alertes.filter((a) => a.criticite === 'critique').length) },
            { libelle: 'Élevé', valeur: String(alertes.filter((a) => a.criticite === 'eleve').length) },
            { libelle: 'Modéré', valeur: String(alertes.filter((a) => a.criticite === 'modere').length) },
            ...alertes.slice(0, 5).map((a) => ({
              libelle: `${a.idMagasin} · ${a.idPiece} (${a.criticite})`,
              valeur: formatGrandeur(a.couvertureJours, 'j'),
            })),
          ],
          calcul: ['couvertureJours = stockDisponible ÷ consoMoyenneJour (plancher 0,01).', ...alertes.slice(0, 3).map((a) => a.detail)],
          sources: alertes.slice(0, 1).flatMap((a) => a.sources),
          dateDonnees: jeu.dateDonnees,
        };
      }
      case 'transferts': {
        const alertes = filtrer(
          calculerAlertes(jeu).filter((a) => (!idMagasin || a.idMagasin === idMagasin) && a.alternatives.length > 0)
        );
        const affichees = limite ? alertes.slice(0, limite) : alertes.slice(0, 10);
        return {
          titre: 'Pièces pour lesquelles un transfert interne évite une commande',
          chiffres: [
            { libelle: 'Références concernées', valeur: String(alertes.length) },
            ...affichees.map((a) => ({
              libelle: `${a.idMagasin} · ${a.idPiece}`,
              valeur: `alternatives : ${a.alternatives.join(' ; ')}`,
            })),
          ],
          calcul: alertes.slice(0, 3).map((a) => a.detail),
          sources: alertes.slice(0, 1).flatMap((a) => a.sources),
          dateDonnees: jeu.dateDonnees,
        };
      }
      case 'meilleur_fournisseur': {
        // On part des alertes (références en risque de rupture), filtrées par
        // la catégorie et les mots de la question (« filtres auto »).
        const alertes = filtrer(
          calculerAlertes(jeu).filter((a) => !idMagasin || a.idMagasin === idMagasin)
        );
        let ids = [...new Set(alertes.map((a) => a.idPiece))].slice(0, 5);
        // Repli : si aucune alerte ne correspond (ex. « filtres auto » sans
        // alerte sur cette famille), on interroge le référentiel par mots-clés.
        if (ids.length === 0) {
          ids = [
            ...new Set(
              rechercherPieces(jeu, question.texte)
                .filter((o) => !categorie || o.categorie === categorie)
                .slice(0, 5)
                .map((o) => o.idPiece)
            ),
          ];
        }
        const qte = Math.max(1, alertes[0]?.ecartAuSeuil ? Math.abs(alertes[0].ecartAuSeuil) : 1);
        // Candidats dédoublonnés : resoudreEquivalences inclut déjà la pièce
        // demandée, la concaténer en plus produisait l'offre en double.
        const candidats = new Map<string, { idPiece: string }>();
        for (const id of ids) {
          for (const ref of resoudreEquivalences(jeu, id)) candidats.set(ref.idPiece, { idPiece: ref.idPiece });
        }
        const offres = evaluerOffresFournisseurs(jeu, [...candidats.values()], qte);
        // Une seule ligne par (fournisseur, pièce) : le classement doit être
        // lisible et reproductible devant le jury (scénario 2).
        const parOffre = new Map<string, (typeof offres)[number]>();
        for (const o of offres) {
          const cle = `${o.idFournisseur}::${o.idPiece}`;
          if (!parOffre.has(cle)) parOffre.set(cle, o);
        }
        const tri = [...parOffre.values()].sort((a, b) => b.note - a.note).slice(0, 5);
        return {
          titre: 'Meilleures offres fournisseurs sur les références en risque de rupture',
          chiffres: tri.map((o) => ({
            libelle: `${o.idFournisseur} · ${o.idPiece} (note ${o.note}/100)`,
            valeur: `${o.prixTotalHt.toFixed(2)} € HT pour ${o.quantiteCommandee} u., délai ${o.delaiLivraisonJours} j`,
          })),
          calcul: tri.map((o) => o.detailCalcul),
          sources: [{ fichier: 'catalogue_fournisseurs.csv', lignes: tri.map((_o, i) => i + 1) }],
          dateDonnees: jeu.dateDonnees,
        };
      }
      case 'previsions': {
        const previsions = filtrer(calculerPrevisions(jeu, idMagasin)).slice(0, 5);
        return {
          titre: 'Prévisions de consommation à 1, 3 et 6 mois (indice de fiabilité affiché)',
          chiffres: previsions.flatMap((p) =>
            p.valeurs.map((v) => ({
              libelle: `${p.idMagasin} · ${p.idPiece} à ${v.horizonJours} j (${p.indiceFiabilite})`,
              valeur: `${v.quantitePrevue} u. [${v.intervalle.bas} ; ${v.intervalle.haut}]`,
            }))
          ),
          calcul: previsions.map((p) => `${p.idPiece} : consoMoyenneJour = ${p.consoMoyenneJour.toFixed(2)} ; ${p.regleIndice}`),
          sources: previsions.slice(0, 1).flatMap((p) => p.sources),
          dateDonnees: jeu.dateDonnees,
        };
      }
      case 'cascade': {
        const magasin = idMagasin ?? 'MAG_01';
        const trouvee = rechercherPieces(jeu, question.texte).filter(
          (o) => !categorie || o.categorie === categorie
        )[0];
        // Aucune pièce reconnue : la question n'est pas calculable. On ne
        // lance PAS la cascade sur `jeu.pieces[0]` ; la question part au
        // rédacteur, qui répond selon ses consignes.
        if (!trouvee) {
          intentionLibre = true;
          return { titre: '', chiffres: [], calcul: [], sources: [], dateDonnees: jeu.dateDonnees };
        }
        const resultat = executerCascade(jeu, {
          idMagasin: magasin,
          reference: trouvee.idPiece,
          quantite: 1,
        });
        return {
          titre: `Cascade d'approvisionnement ${magasin} · ${trouvee.idPiece}`,
          chiffres: resultat.niveaux.map((n) => ({
            libelle: `Niveau ${n.niveau} (${n.resultat})`,
            valeur: n.detail,
          })),
          calcul: resultat.calculs,
          sources: resultat.sources,
          dateDonnees: resultat.dateDonnees,
        };
      }
      case 'recherche': {
        // Même filtre strict que les autres intentions : « plaquettes de frein
        // avant » ne doit pas remonter des plaquettes ARRIÈRE.
        const occ = filtrer(rechercherPieces(jeu, question.texte)).slice(0, limite ?? 5);
        return {
          titre: 'Recherche de pièces et équivalences',
          chiffres: occ.map((o) => ({
            libelle: `${o.idPiece} (${o.categorie})`,
            valeur: o.designation,
          })),
          calcul: occ.map((o) => {
            const eqs = resoudreEquivalences(jeu, o.idPiece);
            return `${o.idPiece} : ${eqs.length} référence(s) équivalente(s) — ${eqs.map((e) => e.idPiece).join(', ') || 'aucune'}.`;
          }),
          sources: [{ fichier: 'referentiel_equivalences.csv', lignes: occ.map((_o, i) => i + 1) }],
          dateDonnees: jeu.dateDonnees,
        };
      }
    }
  })();

  // L'intention calculatoire a échoué faute de donnée : la question part au
  // rédacteur plutôt que d'opposer un refus mécanique.
  if (intentionLibre) {
    const libre = await clientOreus.repondre(question.texte, contexteOutils);
    return {
      reponse: libre.texte,
      titre: 'Assistant',
      chiffres: [],
      calcul: [],
      sources: [],
      dateDonnees: jeu.dateDonnees,
      iaUtilisee: libre.viaLLM,
      iaCible: clientOreus.cible(),
      iaRaisonRepli: libre.raisonRepli ?? null,
    };
  }

  // Rédacteur unique (Oreus) : le texte vient du LLM si conforme, sinon la
  // reformulation locale déterministe prend le relais (jamais de chiffre inventé).
  const reformulation = await clientOreus.reformuler(question.texte, bloc);
  return {
    reponse: reformulation.texte,
    titre: bloc.titre,
    chiffres: bloc.chiffres,
    calcul: bloc.calcul,
    sources: bloc.sources,
    dateDonnees: bloc.dateDonnees,
    iaUtilisee: reformulation.viaLLM,
    iaCible: clientOreus.cible(),
    iaRaisonRepli: reformulation.raisonRepli ?? null,
  };
}

// Évite un import inutilisé si l'intention change : couverture sert aux calculs affichés.
void couvertureJours;
void consommationMoyenneJour;
void valeurImmobilisee;
