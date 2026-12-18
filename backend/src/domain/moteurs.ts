/**
 * AMIA — moteurs déterministes (§4, F2, F3, F4, F7).
 *
 * Tout est calculé ici à partir du JeuDonnees, avec traçabilité des calculs et
 * des sources (règle 4). Aucun appel LLM, aucune valeur inventée : une grandeur
 * non calculable est signalée telle quelle.
 */

import {
  Alerte,
  CandidatCession,
  Criticite,
  Demande,
  EntreeJournal,
  Grandeur,
  JeuDonnees,
  LigneNiveau1,
  LigneNiveau2,
  LigneNiveau3,
  NouvelleProposition,
  OffreEvaluee,
  Prevision,
  Proposition,
  PropositionRedistribution,
  Recommandation,
  ResultatCascade,
  Source,
  StockDormant,
  StatutValidation,
  grandeur,
  nonCalculable,
} from './types.js';
import {
  COEFFICIENT_SECURITE_DEFAUT,
  arrondi2,
  consommationMoyenneJour,
  couvertureJours,
  disponibiliteImmediate,
  moisDepuis,
  normaliser,
  noteFournisseur,
  prixTotalHt,
  quantiteCessible,
  stockDisponible,
  stockSecurite,
  valeurImmobilisee,
} from './rules.js';
import { resoudreEquivalences } from './refs.js';
import { indexerJeu } from './index.js';

// ─────────────────────────────────────────────────────────────
// Utilitaires de sources (traçabilité §5.2)
// ─────────────────────────────────────────────────────────────

const source = (fichier: string, lignes: number[]): Source => ({ fichier, lignes });

// ─────────────────────────────────────────────────────────────
// Mémoïsation des moteurs (performance sur les CSV réels)
// ─────────────────────────────────────────────────────────────
// Les moteurs sont purs et déterministes : un même JeuDonnees rend les mêmes
// alertes, les mêmes dormants (pour un seuil et un magasin donnés) et les
// mêmes prévisions (pour un magasin donné). Sur les 10 000+ stocks réels,
// `calculerPrevisions` coûte ~1,4 s à chaque appel : l'assistant, le tableau
// de bord et le pilotage le redemandaient à chaque requête. Les WeakMap
// suivent le cycle de vie du jeu (aucun cache ne fuit) ; une réinjection crée
// un nouveau jeu, donc un cache neuf. Les résultats rendus ne doivent pas être
// mutés par l'appelant (ils sont partagés).
const cacheAlertes = new WeakMap<JeuDonnees, Alerte[]>();
const cacheDormants = new WeakMap<JeuDonnees, Map<string, StockDormant[]>>();
const cachePrevisions = new WeakMap<JeuDonnees, Map<string, Prevision[]>>();

/**
 * Numéros de ligne (1-based) de la ligne de stock dans stocks_magasins.csv.
 * Accès indexé O(1) : sur les CSV réels (10 000+ stocks), un filtre linéaire
 * par pièce dans chaque boucle bloquait l'event loop plusieurs minutes.
 */
function lignesPour(jeu: JeuDonnees, idMagasin: string | null, idPiece: string): number[] {
  if (idMagasin === null) return [];
  const ligne = indexerJeu(jeu).ligneStock(idMagasin, idPiece);
  return ligne === null ? [] : [ligne];
}

function baseSources(jeu: JeuDonnees, idMagasin: string | null, idPiece: string): Source[] {
  const idx = indexerJeu(jeu);
  return [
    source('stocks_magasins.csv', lignesPour(jeu, idMagasin, idPiece)),
    source('referentiel_equivalences.csv', idx.lignesEquivalence(idPiece)),
  ];
}

function consoCalendaireDerniersMois(jeu: JeuDonnees, idMagasin: string, idPiece: string, mois = 12) {
  const fin = jeu.dateDonnees
    ? new Date(jeu.dateDonnees)
    : new Date(jeu.derniereDateMouvement ?? Date.now());
  const debut = new Date(fin.getTime() - mois * 30.4375 * 86_400_000);
  // Index des SORTIES par (magasin, pièce) : plus aucun parcours de tous les
  // mouvements (5 800+ lignes) par couple magasin × pièce.
  const sorties = indexerJeu(jeu).sorties(idMagasin, idPiece);
  return consommationMoyenneJour(
    sorties,
    debut.toISOString().slice(0, 10),
    fin.toISOString().slice(0, 10)
  );
}

function delaiFournisseurMin(jeu: JeuDonnees, idPiece: string): Grandeur {
  const delais = indexerJeu(jeu).catalogueDePiece(idPiece).map((c) => c.delaiLivraisonJours);
  if (delais.length === 0) return nonCalculable('Aucun délai fournisseur connu pour cette référence.');
  return grandeur(Math.min(...delais));
}

function stockDe(jeu: JeuDonnees, idMagasin: string, idPiece: string) {
  return indexerJeu(jeu).stock(idMagasin, idPiece);
}

// ─────────────────────────────────────────────────────────────
// Cascade : niveaux 1, 2, 3 (§4)
// ─────────────────────────────────────────────────────────────

export interface ResultatCascadeEtDemande extends ResultatCascade {
  parametres: { coefficientSecurite: number };
}

export function executerCascade(
  jeu: JeuDonnees,
  demande: Demande,
  coefficientSecurite: number = COEFFICIENT_SECURITE_DEFAUT
): ResultatCascadeEtDemande {
  const calculs: string[] = [];
  const sources: Source[] = [];
  const equivalentes = resoudreEquivalences(jeu, demande.idMagasin && demande.reference ? demande.reference : (demande.reference ?? ''));
  const idPieceCible = demande.reference ?? equivalentes[0]?.idPiece ?? demande.recherche ?? '';
  const magasinExiste = jeu.magasins.some((m) => m.idMagasin === demande.idMagasin);
  const quantiteDemandee = Math.max(1, Math.trunc(demande.quantite));

  if (!magasinExiste) {
    return {
      demande: { ...demande, quantite: quantiteDemandee },
      niveaux: [],
      recommandation: null,
      equivalentes,
      dateDonnees: jeu.dateDonnees,
      sources: [],
      calculs: [`Magasin ${demande.idMagasin} absent du référentiel : cascade non exécutable.`],
      parametres: { coefficientSecurite },
    };
  }

  // Résolution des références candidates (pièce exacte + équivalences)
  const candidats = equivalentes.length > 0 ? equivalentes : [{ idPiece: idPieceCible, justification: 'Référence demandée, aucune équivalence listée.' }];
  sources.push(source('referentiel_equivalences.csv', candidats.map((_c, i) => i + 1)));

  // ── Niveau 1 : stock local ─────────────────────────────────
  let niveau1: LigneNiveau1;
  const stockLocal = candidats
    .map((c) => ({ cand: c, stock: stockDe(jeu, demande.idMagasin, c.idPiece) }))
    .filter((x) => x.stock !== null)
    .map((x) => ({
      cand: x.cand,
      stock: x.stock!,
      dispo: stockDisponible(x.stock!.stockPhysique, x.stock!.stockReserve),
    }))
    .sort((a, b) => b.dispo - a.dispo);

  const meilleurLocal = stockLocal[0] ?? null;
  const disponibleLocal = stockLocal.reduce((acc, x) => acc + Math.max(0, x.dispo), 0);

  if (meilleurLocal && disponibleLocal >= quantiteDemandee) {
    const conso = consoCalendaireDerniersMois(jeu, demande.idMagasin, meilleurLocal.cand.idPiece);
    const couverture = couvertureJours(Math.max(0, meilleurLocal.dispo - quantiteDemandee), conso.valeur.calculable ? conso.valeur.valeur : 0);
    niveau1 = {
      niveau: 1,
      resultat: 'couvert',
      referenceRetenue: meilleurLocal.cand.idPiece,
      designationRetenue: jeu.pieces.find((p) => p.idPiece === meilleurLocal!.cand.idPiece)?.designation ?? meilleurLocal.cand.idPiece,
      quantiteDisponible: disponibleLocal,
      couvertureRestanteJours: couverture,
      detail: `Référence retenue : ${meilleurLocal.cand.idPiece} (stock disponible ${disponibleLocal} ≥ ${quantiteDemandee} demandées). ${meilleurLocal.cand.justification}`,
    };
    calculs.push(
      `stockDisponible(${demande.idMagasin}, ${meilleurLocal.cand.idPiece}) = ${meilleurLocal.stock.stockPhysique} − ${meilleurLocal.stock.stockReserve} = ${meilleurLocal.dispo}`,
      `couvertureRestante = ${Math.max(0, meilleurLocal.dispo - quantiteDemandee)} ÷ consoMoyenneJour = ${couverture.calculable ? couverture.valeur.toFixed(2) + ' j' : couverture.motif}`,
    );
    sources.push(...baseSources(jeu, demande.idMagasin, meilleurLocal.cand.idPiece));
  } else {
    niveau1 = {
      niveau: 1,
      resultat: disponibleLocal > 0 ? 'couvert_partiellement' : 'non_couvert',
      referenceRetenue: null,
      designationRetenue: null,
      quantiteDisponible: disponibleLocal,
      couvertureRestanteJours: nonCalculable('Stock local insuffisant, couverture restante non applicable.'),
      detail: disponibleLocal > 0
        ? `Stock local insuffisant : ${disponibleLocal} disponibles pour ${quantiteDemandee} demandées.`
        : 'Aucune référence équivalente en stock local.',
    };
    calculs.push(`stockDisponible local total = ${disponibleLocal} pour ${quantiteDemandee} demandées → non couvert en niveau 1.`);
    sources.push(...baseSources(jeu, demande.idMagasin, idPieceCible));
  }

  // ── Niveau 2 : mutualisation inter-magasins ─────────────────
  let niveau2: LigneNiveau2;
  const candidatsCession: CandidatCession[] = [];
  const resteApresLocal = Math.max(0, quantiteDemandee - disponibleLocal);

  if (resteApresLocal > 0) {
    for (const autre of jeu.magasins) {
      if (autre.idMagasin === demande.idMagasin) continue;
      for (const cand of candidats) {
        const stock = stockDe(jeu, autre.idMagasin, cand.idPiece);
        if (!stock) continue;
        const dispo = stockDisponible(stock.stockPhysique, stock.stockReserve);
        const conso = consoCalendaireDerniersMois(jeu, autre.idMagasin, cand.idPiece);
        const delai = delaiFournisseurMin(jeu, cand.idPiece);
        const securiteRes = stockSecurite(
          conso.valeur.calculable ? conso.valeur.valeur : 0,
          delai.calculable ? delai.valeur : 0,
          coefficientSecurite
        );
        const securite = securiteRes.calculable ? securiteRes.valeur : 0;
        // On ne cède que des unités entières (la base stocke des quantités entières).
        const cessible = Math.floor(quantiteCessible(dispo, securite));
        if (cessible <= 0) continue;
        const quantiteCedee = Math.min(cessible, resteApresLocal);
        const couvApres = couvertureJours(
          dispo - quantiteCedee,
          conso.valeur.calculable ? conso.valeur.valeur : 0
        );
        candidatsCession.push({
          idMagasin: autre.idMagasin,
          idPiece: cand.idPiece,
          quantiteCessible: quantiteCedee,
          stockDisponible: dispo,
          stockSecurite: securite,
          couvertureApresCessionJours: couvApres,
          delaiReapproJours: delai,
          coutTransfert: autre.coutExpedition,
          delaiTransfertJours: autre.delaiTransfertJours,
        });
        calculs.push(
          `stockDisponible(${autre.idMagasin}, ${cand.idPiece}) = ${stock.stockPhysique} − ${stock.stockReserve} = ${dispo}`,
          `stockSecurite = ${conso.valeur.calculable ? (conso.valeur.valeur).toFixed(2) : '—'} j⁻¹ × ${delai.calculable ? delai.valeur : '—'} j × ${coefficientSecurite} = ${securite.toFixed(2)}`,
          `quantiteCessible = max(0 ; ${dispo} − ${securite.toFixed(2)}) = ${cessible}`,
        );
      }
    }
    candidatsCession.sort((a, b) => b.quantiteCessible - a.quantiteCessible);

    const retenus: CandidatCession[] = [];
    let resteCouverte = resteApresLocal;
    let cout = 0;
    const delaiTransfert = candidatsCession[0]?.delaiTransfertJours ?? 0;
    for (const c of candidatsCession) {
      if (resteCouverte <= 0) break;
      const prise = Math.min(c.quantiteCessible, resteCouverte);
      retenus.push({ ...c, quantiteCessible: prise });
      resteCouverte -= prise;
      cout += c.coutTransfert;
    }

    // Comparaison transfert vs achat neuf : meilleure offre fournisseur (niveau 3)
    const meilleureOffre = meilleureOffreFournisseur(jeu, candidats, quantiteDemandee);
    const coutAchatNeuf = meilleureOffre?.prixTotalHt ?? null;
    const economie = coutAchatNeuf !== null ? arrondi2(coutAchatNeuf - cout) : null;

    const controleCession = retenus.map((c) => {
      const couvTxt = c.couvertureApresCessionJours.calculable
        ? `${c.couvertureApresCessionJours.valeur.toFixed(1)} jours`
        : c.couvertureApresCessionJours.motif;
      const delaiTxt = c.delaiReapproJours.calculable ? `${c.delaiReapproJours.valeur} jours` : 'délai inconnu';
      return `${c.idMagasin} conserve une couverture de ${couvTxt} après cession, ${c.delaiReapproJours.calculable && c.couvertureApresCessionJours.calculable && c.couvertureApresCessionJours.valeur >= c.delaiReapproJours.valeur ? 'supérieure' : 'INFERIEURE ATTENTION'} à son délai de réapprovisionnement de ${delaiTxt}.`;
    });

    // Le niveau 2 ne couvre que ce que la mutualisation apporte : sans cédant
    // retenu, il est non couvert (la couverture locale relève du niveau 1).
    const quantiteCouverte = retenus.reduce((a, c) => a + c.quantiteCessible, 0);
    niveau2 = {
      niveau: 2,
      resultat: quantiteCouverte >= resteApresLocal ? 'couvert' : (quantiteCouverte > 0 ? 'couvert_partiellement' : 'non_couvert'),
      candidats: retenus,
      quantiteCouverte,
      coutTotalEuros: arrondi2(cout),
      delaiJours: delaiTransfert,
      economieEuros: economie,
      controleCession,
      detail: retenus.length > 0
        ? `Transfert depuis ${retenus.map((r) => r.idMagasin).join(', ')} : ${quantiteCouverte} unités, coût ${arrondi2(cout)} €, délai ${delaiTransfert} j.${economie !== null ? ` Économie versus achat neuf : ${economie} €.` : ''}`
        : `Aucun excédent cessible chez les autres magasins pour ${candidats.map((c) => c.idPiece).join(', ')} (tous sous leur stock de sécurité).`,
    };
    sources.push(source('referentiel_magasins.csv', jeu.magasins.map((_m, i) => i + 1)));

    // Transfert partiel : on poursuit au niveau 3 pour le reste (§4).
    if (niveau2.resultat === 'couvert') {
      const premierCandidat = retenus[0]!;
      const meilleure = meilleureOffre;
      const recommandation: Recommandation = {
        nature: 'TRANSFERT',
        idMagasinDemandeur: demande.idMagasin,
        idPiece: premierCandidat.idPiece,
        magasinCedant: premierCandidat.idMagasin,
        fournisseur: null,
        quantite: quantiteCouverte,
        coutTotalEuros: arrondi2(cout),
        delaiJours: delaiTransfert,
        statut: 'proposee',
        justification: `Transfert interne depuis ${premierCandidat.idMagasin} : couverture du cédant vérifiée après cession,${meilleure ? ` économie de ${economie} € face à un achat neuf chez ${meilleure.idFournisseur}.` : ' coût de transfert chiffré.'}`,
      };
      return {
        demande: { ...demande, quantite: quantiteDemandee },
        niveaux: [niveau1, niveau2, niveau3NonEvaluable('besoin couvert en interne')],
        recommandation,
        equivalentes,
        dateDonnees: jeu.dateDonnees,
        sources,
        calculs,
        parametres: { coefficientSecurite },
      };
    }
  } else {
    niveau2 = {
      niveau: 2,
      resultat: 'couvert',
      quantiteCouverte: 0,
      candidats: [],
      coutTotalEuros: 0,
      delaiJours: 0,
      economieEuros: null,
      controleCession: [],
      detail: 'Besoin couvert par le stock local : aucune mutualisation nécessaire.',
    };
    // La cascade s'arrête au premier niveau qui satisfait la demande (§4) :
    // recommandation LOCAL, niveau 3 non évalué, aucune commande suggérée.
    return {
      demande: { ...demande, quantite: quantiteDemandee },
      niveaux: [niveau1, niveau2, niveau3NonEvaluable('Besoin couvert en interne, niveau 3 (fournisseurs) non évalué.')],
      recommandation: {
        nature: 'LOCAL',
        idMagasinDemandeur: demande.idMagasin,
        idPiece: niveau1.referenceRetenue ?? idPieceCible,
        magasinCedant: null,
        fournisseur: null,
        quantite: quantiteDemandee,
        coutTotalEuros: 0,
        delaiJours: 0,
        statut: 'proposee',
        justification: `Stock local suffisant (${niveau1.quantiteDisponible} unités disponibles pour ${quantiteDemandee} demandées) : coût nul, délai nul.`,
      },
      equivalentes,
      dateDonnees: jeu.dateDonnees,
      sources,
      calculs,
      parametres: { coefficientSecurite },
    };
  }

  // ── Niveau 3 : fournisseurs ─────────────────────────────────
  const quantiteRestante = Math.max(1, resteApresLocal - niveau2.quantiteCouverte);
  const offres = evaluerOffresFournisseurs(jeu, candidats, quantiteRestante);
  const offreRetenue = offres[0] ?? null;
  const niveau3: LigneNiveau3 = {
    niveau: 3,
    resultat: offreRetenue ? 'couvert' : 'non_evaluable',
    offres,
    offreRetenue,
    detail: offreRetenue
      ? `Offre recommandée : ${offreRetenue.idFournisseur}, ${offreRetenue.quantiteCommandee} unités à ${offreRetenue.prixUnitaireHt} € HT (total ${offreRetenue.prixTotalHt} € HT), délai ${offreRetenue.delaiLivraisonJours} j, note ${offreRetenue.note}/100.${offreRetenue.avertissementQuantiteMin ? ` Quantité minimale fournisseur appliquée (${offreRetenue.quantiteMin}).` : ''}`
      : 'Aucune offre fournisseur disponible pour cette référence ou ses équivalences.',
  };
  if (offreRetenue) {
    calculs.push(offreRetenue.detailCalcul);
  }

  const recommandation: Recommandation | null = offreRetenue
    ? {
        nature: 'ACHAT',
        idMagasinDemandeur: demande.idMagasin,
        idPiece: offreRetenue.idPiece,
        magasinCedant: null,
        fournisseur: offreRetenue.idFournisseur,
        quantite: offreRetenue.quantiteCommandee,
        coutTotalEuros: offreRetenue.prixTotalHt,
        delaiJours: offreRetenue.delaiLivraisonJours,
        statut: 'proposee',
        justification: `Achat fournisseur ${offreRetenue.idFournisseur} : meilleure note ${offreRetenue.note}/100 (60 % prix + 30 % délai + 10 % disponibilité).`,
      }
    : null;

  return {
    demande: { ...demande, quantite: quantiteDemandee },
    niveaux: [niveau1, niveau2, niveau3],
    recommandation,
    equivalentes,
    dateDonnees: jeu.dateDonnees,
    sources,
    calculs,
    parametres: { coefficientSecurite },
  };
}

function niveau3NonEvaluable(detail: string): LigneNiveau3 {
  return { niveau: 3, resultat: 'non_evaluable', offres: [], offreRetenue: null, detail };
}

/**
 * Évaluation et classement des offres fournisseurs (§4.3 / §5.1) :
 * prix total HT (minimum respecté), note sur 100 (60/30/10), classement complet.
 * Reproductible : mêmes données, même résultat, formule affichée.
 */
export function evaluerOffresFournisseurs(
  jeu: JeuDonnees,
  candidats: Array<{ idPiece: string }>,
  quantiteDemandee: number
): OffreEvaluee[] {
  // Accès indexé : le catalogue (11 000+ offres sur les CSV réels) n'est plus
  // parcouru en entier pour chaque comparaison.
  const idx = indexerJeu(jeu);
  const offresBrutes = candidats.flatMap((p) => idx.catalogueDePiece(p.idPiece));
  if (offresBrutes.length === 0) return [];

  const prixTotaux = offresBrutes.map((o) =>
    prixTotalHt(o.prixUnitaireHt, quantiteDemandee, o.quantiteMin).total
  );
  const delais = offresBrutes.map((o) => o.delaiLivraisonJours);

  return offresBrutes
    .map((o) => {
      const { total, quantiteCommandee, avertissementQuantiteMin } = prixTotalHt(
        o.prixUnitaireHt,
        quantiteDemandee,
        o.quantiteMin
      );
      const composantes = {
        normPrix: normaliser(total, prixTotaux, 'decroissant'),
        normDelai: normaliser(o.delaiLivraisonJours, delais, 'decroissant'),
        normDispo: disponibiliteImmediate(o.disponibilite),
      };
      const note = noteFournisseur(composantes);
      const eq = jeu.equivalences.find((e) => e.idPiece === o.idPiece);
      return {
        idFournisseur: o.idFournisseur,
        idPiece: o.idPiece,
        designation: jeu.pieces.find((p) => p.idPiece === o.idPiece)?.designation ?? o.idPiece,
        fabricant: eq?.fabricantAnon ?? null,
        typeFabricant: eq?.typeFabricant ?? null,
        refFabricant: eq?.refFabricant ?? null,
        prixUnitaireHt: o.prixUnitaireHt,
        quantiteCommandee,
        quantiteMin: o.quantiteMin,
        avertissementQuantiteMin,
        prixTotalHt: total,
        delaiLivraisonJours: o.delaiLivraisonJours,
        disponibilite: o.disponibilite,
        note,
        composantes,
        detailCalcul: `noteFournisseur(${o.idFournisseur}) = 100 × (0,6 × ${composantes.normPrix.toFixed(1)} + 0,3 × ${composantes.normDelai.toFixed(1)} + 0,10 × ${composantes.normDispo.toFixed(1)}) / 100 = ${note}`,
      };
    })
    .sort((a, b) => b.note - a.note || a.prixTotalHt - b.prixTotalHt);
}

function meilleureOffreFournisseur(
  jeu: JeuDonnees,
  candidats: Array<{ idPiece: string }>,
  quantiteDemandee: number
): OffreEvaluee | null {
  return evaluerOffresFournisseurs(jeu, candidats, quantiteDemandee)[0] ?? null;
}

// ─────────────────────────────────────────────────────────────
// F3 — Alertes de rupture
// ─────────────────────────────────────────────────────────────

const CRITERES: Record<Criticite, string> = {
  critique: 'Pré-commande fournisseur immédiate (soumise à validation)',
  eleve: "Transfert d'équilibrage ou pré-commande soumise à validation",
  modere: 'Suivi rapproché, regroupement de commande',
};

export function calculerAlertes(jeu: JeuDonnees): Alerte[] {
  const deja = cacheAlertes.get(jeu);
  if (deja) return deja;
  const alertes: Alerte[] = [];
  const idx = indexerJeu(jeu);
  for (const s of jeu.stocks) {
    const dispo = stockDisponible(s.stockPhysique, s.stockReserve);
    const conso = consoCalendaireDerniersMois(jeu, s.idMagasin, s.idPiece);
    const couverture = couvertureJours(dispo, conso.valeur.calculable ? conso.valeur.valeur : 0);
    const delai = delaiFournisseurMin(jeu, s.idPiece);
    const piece = idx.piece(s.idPiece);
    // Une alerte de rupture est la comparaison d'une couverture à un délai
    // fournisseur (F3). Sans l'un des deux (consommation nulle, délai inconnu),
    // il n'y a rien à comparer : la grandeur reste « non calculable » et
    // signalée comme telle (§5.2), jamais convertie en alerte critique.
    // Sur les CSV du sujet, 9 800 des 10 237 lignes sont dans ce cas : les
    // classer « critique » noyait les 35 vraies ruptures sous 9 800 faux
    // positives et poussait à des pré-commandes injustifiées.
    if (!couverture.calculable || !delai.calculable) continue;
    if (couverture.valeur >= delai.valeur * 1.2) continue; // marge 20 % avant alerte
    // Alternatives internes (équivalents en stock ou magasin cédant).
    // Index O(1) : le graphe d'équivalences n'est plus résolu sur 11 000 pièces
    // à chaque alerte.
    const equivalentes = idx.piecesDuGroupe(s.idPiece);
    const alternatives: string[] = [];
    for (const id of equivalentes) {
      for (const autre of jeu.magasins) {
        if (autre.idMagasin === s.idMagasin) continue;
        const st = idx.stock(autre.idMagasin, id);
        if (st && stockDisponible(st.stockPhysique, st.stockReserve) > 0) {
          alternatives.push(`${autre.idMagasin} : ${id} (${stockDisponible(st.stockPhysique, st.stockReserve)} u.)`);
        }
      }
    }
    const ecartAuSeuil = dispo - s.seuilMin;
    let criticite: Criticite = 'modere';
    if (couverture.valeur < delai.valeur) {
      criticite = alternatives.length > 0 ? 'eleve' : 'critique';
    }
    alertes.push({
      idMagasin: s.idMagasin,
      idPiece: s.idPiece,
      designation: piece?.designation ?? s.idPiece,
      categorie: piece?.categorie ?? 'AUTO',
      criticite,
      couvertureJours: couverture,
      delaiReapproJours: delai,
      ecartAuSeuil,
      alternatives,
      actionSuggeree: CRITERES[criticite],
      detail: `couverture ${couverture.valeur.toFixed(1)} j vs délai fournisseur ${delai.valeur} j, seuil min ${s.seuilMin} (écart ${ecartAuSeuil}).`,
      sources: baseSources(jeu, s.idMagasin, s.idPiece),
      dateDonnees: jeu.dateDonnees,
    });
  }
  const ordre: Record<Criticite, number> = { critique: 0, eleve: 1, modere: 2 };
  alertes.sort((a, b) => ordre[a.criticite] - ordre[b.criticite] || a.idMagasin.localeCompare(b.idMagasin));
  cacheAlertes.set(jeu, alertes);
  return alertes;
}

// ─────────────────────────────────────────────────────────────
// F4.2 — Stocks dormants, valeur immobilisée, redistribution
// ─────────────────────────────────────────────────────────────

export function calculerDormants(
  jeu: JeuDonnees,
  seuilMois = 12,
  idMagasinFiltre: string | null = null
): StockDormant[] {
  const cleCache = `${seuilMois}::${idMagasinFiltre ?? '*'}`;
  let parCle = cacheDormants.get(jeu);
  if (!parCle) {
    parCle = new Map();
    cacheDormants.set(jeu, parCle);
  }
  const deja = parCle.get(cleCache);
  if (deja) return deja;

  const base = new Date(jeu.derniereDateMouvement ?? Date.now());
  const sortieParCle = new Map<string, string | null>();
  for (const m of jeu.mouvements) {
    if (m.typeMvt !== 'SORTIE') continue;
    const cle = `${m.idMagasin}::${m.idPiece}`;
    const actuelle = sortieParCle.get(cle) ?? null;
    if (!actuelle || m.dateMvt > actuelle) sortieParCle.set(cle, m.dateMvt);
  }

  // Les alertes de rupture sont calculées UNE fois hors de la boucle : elles
  // étaient rappelées pour chaque couple (stock dormant × autre magasin), ce
  // qui rejouait 10 000+ stocks à chaque tour (blocage de plusieurs minutes).
  const alertesParCle = new Map<string, number>();
  for (const a of calculerAlertes(jeu)) {
    const k = `${a.idMagasin}::${a.idPiece}`;
    alertesParCle.set(k, (alertesParCle.get(k) ?? 0) + 1);
  }
  const idx = indexerJeu(jeu);

  const dormants: StockDormant[] = [];
  for (const s of jeu.stocks) {
    if (idMagasinFiltre && s.idMagasin !== idMagasinFiltre) continue;
    const dispo = stockDisponible(s.stockPhysique, s.stockReserve);
    if (dispo <= 0 && s.stockPhysique <= 0) continue;
    const derniereSortie = sortieParCle.get(`${s.idMagasin}::${s.idPiece}`) ?? null;
    const dormanceBrute = moisDepuis(derniereSortie, base.toISOString().slice(0, 10));
    // Aucune sortie connue → dormance maximale (null), jamais un chiffre inventé
    const dormanceMois = Number.isFinite(dormanceBrute) ? dormanceBrute : null;

    const critereDormance = dormanceMois === null ? true : dormanceMois >= seuilMois;
    // Seul le seuil de dormance filtre : un surstock récent n'est pas un dormant.
    if (!critereDormance) continue;

    // Propositions de redistribution vers les magasins en alerte ou à consommation élevée
    const redistributions: PropositionRedistribution[] = [];
    if (dispo > 0) {
      for (const autre of jeu.magasins) {
        if (autre.idMagasin === s.idMagasin) continue;
        const besoins = alertesParCle.get(`${autre.idMagasin}::${s.idPiece}`) ?? 0;
        const consoAutre = consoCalendaireDerniersMois(jeu, autre.idMagasin, s.idPiece);
        const demandeSuffisante =
          besoins > 0 || (consoAutre.valeur.calculable && consoAutre.valeur.valeur > 0);
        if (!demandeSuffisante) continue;
        const quantiteProposee = Math.min(dispo, Math.max(1, Math.ceil(consoAutre.valeur.calculable ? consoAutre.valeur.valeur * 30 : 1)));
        redistributions.push({
          idMagasinSource: s.idMagasin,
          idMagasinCible: autre.idMagasin,
          idPiece: s.idPiece,
          quantiteProposee,
          coutTransfert: autre.coutExpedition,
          delaiTransfertJours: autre.delaiTransfertJours,
          economieVitaeEuros: arrondi2(quantiteProposee * s.pmpEuro - autre.coutExpedition),
          justification: `${besoins > 0 ? 'Alerte de rupture détectée' : 'Consommation active'} chez ${autre.idMagasin} : transfert évite un achat neuf de ${quantiteProposee} × ${s.pmpEuro} € (PMP) pour ${autre.coutExpedition} € de frais, délai ${autre.delaiTransfertJours} j.`,
        });
        if (redistributions.length >= 2) break;
      }
    }

    dormants.push({
      idMagasin: s.idMagasin,
      idPiece: s.idPiece,
      designation: idx.piece(s.idPiece)?.designation ?? s.idPiece,
      categorie: idx.piece(s.idPiece)?.categorie ?? 'AUTO',
      quantite: dispo,
      pmpEuro: s.pmpEuro,
      valeurImmobilisee: valeurImmobilisee(s.pmpEuro, dispo),
      derniereSortie,
      dormanceMois,
      seuilMois,
      redistributions,
      sources: baseSources(jeu, s.idMagasin, s.idPiece),
      dateDonnees: jeu.dateDonnees,
    });
  }
  dormants.sort((a, b) => b.valeurImmobilisee - a.valeurImmobilisee);
  parCle.set(cleCache, dormants);
  return dormants;
}

// ─────────────────────────────────────────────────────────────
// F4.1 — Prévisions 1, 3 et 6 mois avec indice de fiabilité
// ─────────────────────────────────────────────────────────────

export function calculerPrevisions(jeu: JeuDonnees, idMagasinFiltre: string | null = null): Prevision[] {
  const cleCache = idMagasinFiltre ?? '*';
  let parCle = cachePrevisions.get(jeu);
  if (!parCle) {
    parCle = new Map();
    cachePrevisions.set(jeu, parCle);
  }
  const deja = parCle.get(cleCache);
  if (deja) return deja;

  const base = new Date(jeu.derniereDateMouvement ?? Date.now());
  const idx = indexerJeu(jeu);
  const prev: Prevision[] = [];
  for (const s of jeu.stocks) {
    if (idMagasinFiltre && s.idMagasin !== idMagasinFiltre) continue;
    const sorties = idx.sorties(s.idMagasin, s.idPiece);
    const histo = sorties.map((m) => ({ dateMvt: m.dateMvt, quantite: m.quantite }));
    const mois = new Set(sorties.map((m) => m.dateMvt.slice(0, 7))).size;
    const conso = consoCalendaireDerniersMois(jeu, s.idMagasin, s.idPiece, 12);

    const valeurs: Prevision['valeurs'] = [30, 90, 180].map((h) => {
      const q = conso.valeur.calculable ? conso.valeur.valeur * h : 0;
      const marge = mois >= 12 ? 0.1 : mois >= 6 ? 0.25 : 0.5;
      return {
        horizonJours: h as 30 | 90 | 180,
        quantitePrevue: Math.round(q),
        intervalle: {
          bas: Math.round(q * (1 - marge)),
          haut: Math.round(q * (1 + marge)),
        },
      };
    });

    const dispersion = dispersionMensuelle(sorties);
    // 6 mois complets précédant le mois de la date de base (le mois en cours, partiel, fausserait la courbe).
    const historiqueMensuel = Array.from({ length: 6 }, (_, k) => {
      const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - 6 + k, 1));
      const cle = d.toISOString().slice(0, 7);
      return { mois: cle, quantite: sorties.filter((m) => m.dateMvt.startsWith(cle)).reduce((a, m) => a + m.quantite, 0) };
    });
    const indice = mois >= 12 && dispersion !== null && dispersion < 0.5
      ? 'eleve' : mois >= 6 ? 'moyen' : 'faible';
    const regleIndice = mois >= 12
      ? `≥ 12 mois d'historique (${mois} mois d'activité), dispersion mensuelle ${dispersion !== null ? dispersion.toFixed(2) : 'non calculable'}.`
      : mois >= 6
        ? `6 à 12 mois d'historique (${mois} mois d'activité) : régularité partielle.`
        : `< 6 mois d'historique (${mois} mois d'activité) : indicatif seulement.`;

    prev.push({
      idMagasin: s.idMagasin,
      idPiece: s.idPiece,
      designation: jeu.pieces.find((p) => p.idPiece === s.idPiece)?.designation ?? s.idPiece,
      categorie: jeu.pieces.find((p) => p.idPiece === s.idPiece)?.categorie ?? 'AUTO',
      consoMoyenneJour: conso.valeur.calculable ? conso.valeur.valeur : 0,
      regime: conso.valeur.calculable ? (histo.length === 0 ? 'nul' : (dispersion !== null && dispersion < 0.5 ? 'regulier' : 'irregulier')) : 'nul',
      historiqueMois: mois,
      historiqueMensuel,
      dispersionMensuelle: dispersion,
      indiceFiabilite: indice,
      regleIndice,
      periodeReference: { du: conso.plage.du, au: conso.plage.au },
      valeurs,
      sources: baseSources(jeu, s.idMagasin, s.idPiece),
      dateDonnees: jeu.dateDonnees,
    });
  }
  prev.sort((a, b) => a.idMagasin.localeCompare(b.idMagasin) || a.idPiece.localeCompare(b.idPiece));
  parCle.set(cleCache, prev);
  return prev;
}

/** Coefficient de variation des consommations mensuelles (dispersion). */
function dispersionMensuelle(sorties: Array<{ dateMvt: string; quantite: number }>): number | null {
  const parMois = new Map<string, number>();
  for (const s of sorties) {
    const mois = s.dateMvt.slice(0, 7);
    parMois.set(mois, (parMois.get(mois) ?? 0) + s.quantite);
  }
  const valeurs = [...parMois.values()];
  if (valeurs.length < 2) return null;
  const moyenne = valeurs.reduce((a, b) => a + b, 0) / valeurs.length;
  if (moyenne === 0) return null;
  const variance = valeurs.reduce((a, b) => a + (b - moyenne) ** 2, 0) / valeurs.length;
  return Math.sqrt(variance) / moyenne;
}

// ─────────────────────────────────────────────────────────────
// F7 — Validation humaine : propositions, décision, journal
// ─────────────────────────────────────────────────────────────

export class RegistreValidations {
  private propositions: Proposition[] = [];
  private compteur = 0;

  creerProposition(entree: NouvelleProposition): Proposition {
    const proposition: Proposition = {
      id: ++this.compteur,
      type: entree.type,
      cible: entree.cible,
      idPiece: entree.idPiece ?? null,
      quantite: entree.quantite,
      statut: 'proposee',
      utilisateur: entree.utilisateur,
      dateCreation: new Date().toISOString(),
      dateDecision: null,
      commentaire: entree.commentaire ?? null,
      coutEstime: entree.coutEstime ?? null,
      delaiJours: entree.delaiJours ?? null,
      recommandation: entree.recommandation ?? null,
    };
    this.propositions.push(proposition);
    return proposition;
  }

  /**
   * Décision humaine explicite (Valider / Refuser / Modifier puis valider).
   * Aucune commande n'est émise sans une ligne `validee` correspondante :
   * cette méthode est l'unique déclencheur (F7).
   */
  decider(id: number, statut: StatutValidation, utilisateur: string, commentaire?: string): Proposition {
    const prop = this.propositions.find((p) => p.id === id);
    if (!prop) throw new Error(`Proposition ${id} introuvable.`);
    if (prop.statut !== 'proposee') throw new Error(`Proposition ${id} déjà traitée (${prop.statut}).`);
    if (statut === 'proposee') throw new Error("La décision doit être 'validee' ou 'refusee'.");
    prop.statut = statut;
    prop.utilisateur = utilisateur;
    prop.dateDecision = new Date().toISOString();
    if (commentaire !== undefined && commentaire !== null) prop.commentaire = commentaire;
    return prop;
  }

  lister(statut?: StatutValidation): Proposition[] {
    return statut ? this.propositions.filter((p) => p.statut === statut) : [...this.propositions];
  }

  journal(): EntreeJournal[] {
    return this.propositions.map((p) => ({
      id: p.id,
      type: p.type,
      cible: p.cible,
      idPiece: p.idPiece,
      quantite: p.quantite,
      statut: p.statut,
      utilisateur: p.utilisateur,
      dateCreation: p.dateCreation,
      dateDecision: p.dateDecision,
      dateDonnees: '',
      sources: [],
      calculs: [`Proposition ${p.type} : ${p.quantite} × ${p.idPiece ?? '—'} → ${p.cible}`],
    }));
  }
}
