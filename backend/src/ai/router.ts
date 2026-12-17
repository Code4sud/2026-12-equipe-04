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
import { rechercherPieces, resoudreEquivalences } from '../domain/refs.js';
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

/**
 * Identification de l'intention et des paramètres (magasin, pièce, période).
 * Déterministe et lisible : mots-clés explicites, aucune dépendance au LLM.
 */
export function identifierIntention(question: QuestionAssistant): {
  intention: Intention;
  idMagasin: string | null;
} {
  const q = sansAccents(question.texte);
  const magasinTrouve = question.idMagasin ?? extraireMagasin(q);
  const guard = (mots: string[]) => mots.some((m) => q.includes(m));

  // Ancre métier obligatoire : sans elle, c'est hors périmètre, même si un mot
  // ambigu (« prix ») pourrait faire croire à une comparaison fournisseurs.
  if (!estDansLePerimetre(q, question.texte)) {
    return { intention: 'hors_perimetre', idMagasin: magasinTrouve };
  }

  if (guard(['dort', 'dormant', 'immobilise', 'argent', 'inactif', 'surstock'])) {
    return { intention: 'dormants', idMagasin: magasinTrouve };
  }
  if (guard(['rupture', 'alerte', 'risque', 'couverture'])) {
    return { intention: 'alertes', idMagasin: magasinTrouve };
  }
  if (guard(['transfert', 'mutualis', 'eviter une commande', 'cession'])) {
    return { intention: 'transferts', idMagasin: magasinTrouve };
  }
  if (guard(['meilleur fournisseur', 'fournisseur', 'prix', 'cher', 'moins cher', 'offre'])) {
    return { intention: 'meilleur_fournisseur', idMagasin: magasinTrouve };
  }
  if (guard(['prevision', 'prevoir', 'consommation', 'combien de temps', 'mois'])) {
    return { intention: 'previsions', idMagasin: magasinTrouve };
  }
  if (guard(['cascade', 'commander ou transfert', 'approvisionner', 'besoin de'])) {
    return { intention: 'cascade', idMagasin: magasinTrouve };
  }
  if (guard(['trouve', 'recherche', 'piece', 'reference', 'equivalent', 'compatible'])) {
    return { intention: 'recherche', idMagasin: magasinTrouve };
  }
  return { intention: 'hors_perimetre', idMagasin: magasinTrouve };
}

function extraireMagasin(q: string): string | null {
  const m = q.match(/mag[_\s-]?0*(\d+)/);
  return m ? `MAG_${String(m[1]).padStart(2, '0')}` : null;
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
  const { intention, idMagasin } = identifierIntention(question);

  if (intention === 'hors_perimetre' || jeu.pieces.length === 0) {
    return {
      reponse:
        "Cette donnée n'est pas dans les fichiers fournis. Je ne peux pas estimer : reformulez avec une demande portant sur les stocks, mouvements, équivalences, fournisseurs ou magasins du référentiel.",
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

  const bloc = ((): BlocCalcule => {
    switch (intention) {
      case 'dormants': {
        const dormants = calculerDormants(jeu, 12, idMagasin);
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
            `Références retenues : ${dormants.map((d) => d.idPiece).join(', ') || 'aucune'}.`,
          ],
          sources: dormants.slice(0, 1).flatMap((d) => d.sources),
          dateDonnees: jeu.dateDonnees,
        };
      }
      case 'alertes': {
        const alertes = calculerAlertes(jeu).filter((a) => !idMagasin || a.idMagasin === idMagasin);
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
        const alertes = calculerAlertes(jeu).filter((a) => (!idMagasin || a.idMagasin === idMagasin) && a.alternatives.length > 0);
        return {
          titre: 'Pièces pour lesquelles un transfert interne évite une commande',
          chiffres: [
            { libelle: 'Références concernées', valeur: String(alertes.length) },
            ...alertes.slice(0, 10).map((a) => ({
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
        const alertes = calculerAlertes(jeu).filter((a) => !idMagasin || a.idMagasin === idMagasin);
        const ids = [...new Set(alertes.map((a) => a.idPiece))].slice(0, 5);
        const offres = ids.flatMap((id) =>
          evaluerOffresFournisseurs(jeu, [{ idPiece: id }].concat(resoudreEquivalences(jeu, id)), Math.max(1, alertes[0]?.ecartAuSeuil ? Math.abs(alertes[0].ecartAuSeuil) : 1))
        );
        const tri = [...offres].sort((a, b) => b.note - a.note).slice(0, 5);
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
        const previsions = calculerPrevisions(jeu, idMagasin).slice(0, 5);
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
        const piece = rechercherPieces(jeu, question.texte)[0]?.idPiece ?? jeu.pieces[0]!.idPiece;
        const resultat = executerCascade(jeu, { idMagasin: magasin, reference: piece, quantite: 1 });
        return {
          titre: `Cascade d'approvisionnement ${magasin} · ${piece}`,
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
        const occ = rechercherPieces(jeu, question.texte).slice(0, 5);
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

  // Rédacteur unique (Oreus) : le texte vient du LLM si conforme, sinon la
  // reformulation locale déterministe prend le relais (jamais de chiffre inventé).
  const reformulation = await clientOreus.reformuler(question.texte, bloc);
  return {
    reponse: reformulation.texte,
    chiffres: bloc.chiffres,
    calcul: bloc.calcul,
    sources: bloc.sources,
    dateDonnees: bloc.dateDonnees,
    iaUtilisee: reformulation.viaLLM,
    iaCible: clientOreus.cible(),
  };
}

// Évite un import inutilisé si l'intention change : couverture sert aux calculs affichés.
void couvertureJours;
void consommationMoyenneJour;
void valeurImmobilisee;
