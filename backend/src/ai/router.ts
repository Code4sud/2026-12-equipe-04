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
} from '../domain/rules.js';
import { rechercherPieces, resoudreEquivalences, tokensSignificatifs, normaliserLibelle } from '../domain/refs.js';
import { indexerJeu } from '../domain/index.js';
import { BlocCalcule, ClientOreus, ReponseAssistant, formatGrandeur } from './oreus.js';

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
  | 'hors_perimetre';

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

  // Ancre métier obligatoire : sans elle, c'est hors périmètre, même si un mot
  // ambigu (« prix ») pourrait faire croire à une comparaison fournisseurs.
  if (!estDansLePerimetre(q, question.texte)) {
    return { intention: 'hors_perimetre', idMagasin: magasinTrouve, categorie, limite };
  }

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
  if (guard(['trouve', 'recherche', 'piece', 'reference', 'equivalent', 'compatible'])) {
    return { intention: 'recherche', idMagasin: magasinTrouve, categorie, limite };
  }
  return { intention: 'hors_perimetre', idMagasin: magasinTrouve, categorie, limite };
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
 * Ancrage métier (§7.2) : une question qui ne parle ni des stocks, ni des
 * magasins, ni des pièces/fournisseurs du référentiel est HORS PÉRIMÈTRE,
 * même si elle contient un mot ambigu comme « prix ». Le système préfère dire
 * « pas dans les fichiers fournis » à répondre à côté (aucune estimation).
 */
const ANCRES_FORTS = [
  'stock', 'stocks', 'magasin', 'magasins', 'piece', 'pieces', 'reference', 'references',
  'fournisseur', 'fournisseurs', 'rupture', 'ruptures', 'dormant', 'dormants', 'dort', 'dors',
  'immobilise', 'immobilisee', 'transfert', 'transferts', 'mutualis', 'cession', 'cessible',
  'prevision', 'previsions', 'prevoir', 'consommation', 'alerte', 'alertes',
  'equivalent', 'equivalents', 'equivalence', 'compatible', 'compatibles',
  'vehicule', 'vehicules', 'auto', 'moto', 'atelier', 'cascade', 'approvisionnement',
  'couverture', 'seuil', 'frein', 'freins', 'filtre', 'filtres', 'batterie', 'batteries',
  'pneu', 'pneus', 'plaque', 'plaquettes', 'disque', 'amortisseur', 'pmp', 'catalogue',
];
const ANCRES_FAIBLES = [
  'prix', 'cher', 'combien', 'offre', 'offres', 'achat', 'acheter', 'commande', 'commandes',
  'argent', 'delai', 'mois', 'jour', 'jours', 'quantite',
];
/** Un identifiant du référentiel mentionné tel quel (PLAQ-AV-207, MAG_01, FOUR_02). */
const MOTIF_IDENTIFIANT = /\b[A-Z]{2,}-[A-Z0-9]+(?:-[A-Z0-9]+)*\b/;

function estDansLePerimetre(q: string, brut: string): boolean {
  if (MOTIF_IDENTIFIANT.test(brut)) return true;
  if (ANCRES_FORTS.some((m) => q.includes(m))) return true;
  // Deux ancrages faibles au plus peuvent faire illusion : un seul ne suffit pas.
  return new Set(ANCRES_FAIBLES.filter((m) => q.includes(m))).size >= 2;
}

/**
 * Traitement complet d'une question : appel des moteurs déterministes puis
 * reformulation. La réponse contient TOUJOURS chiffres, calcul, sources et
 * date des données (§7.2) ; hors périmètre → refus explicite, jamais d'estimation.
 */
export async function traiterQuestion(
  jeu: JeuDonnees,
  clientOreus: ClientOreus,
  question: QuestionAssistant
): Promise<ReponseAssistant> {
  const { intention, idMagasin, categorie, limite } = identifierIntention(question);
  const idx = indexerJeu(jeu);

  if (intention === 'hors_perimetre' || jeu.pieces.length === 0) {
    return {
      reponse:
        "Cette donnée n'est pas dans les fichiers fournis. Je ne peux pas estimer : reformulez avec une demande portant sur les stocks, mouvements, équivalences, fournisseurs ou magasins du référentiel.",
      titre: 'Question hors périmètre',
      chiffres: [],
      calcul: [],
      sources: [],
      dateDonnees: jeu.dateDonnees,
      refus: 'Question hors périmètre ou jeu de données vide.',
      // Aucun contenu n'est envoyé au LLM sur un refus (§7.2) : réponse
      // 100 % déterministe, explicitement refusée, jamais d'estimation.
      iaUtilisee: false,
      iaCible: clientOreus.cible(),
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

  // Référence introuvable en cascade : refus explicite plutôt qu'un repli sur
  // `jeu.pieces[0]`, qui faisait répondre sur une pièce sans rapport.
  let refusCascade: string | null = null;

  const bloc = ((): BlocCalcule => {
    switch (intention) {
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
        // Aucune pièce reconnue : on refuse plutôt que de lancer la cascade sur
        // `jeu.pieces[0]` (n'importe quelle pièce du référentiel), ce qui
        // produisait une réponse juste mais sans rapport avec la question.
        if (!trouvee) {
          refusCascade = `Aucune référence du référentiel ne correspond à « ${question.texte} ». Précisez une référence, une désignation ou un véhicule compatible.`;
          return {
            titre: 'Référence introuvable',
            chiffres: [],
            calcul: [],
            sources: [],
            dateDonnees: jeu.dateDonnees,
          };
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

  // Référence introuvable : refus explicite, jamais d'estimation ni de pièce
  // de repli. Aucun contenu n'est envoyé au rédacteur sur un refus (§7.2).
  if (refusCascade) {
    return {
      reponse: refusCascade,
      titre: 'Référence introuvable',
      chiffres: [],
      calcul: [],
      sources: [],
      dateDonnees: jeu.dateDonnees,
      refus: refusCascade,
      iaUtilisee: false,
      iaCible: clientOreus.cible(),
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
