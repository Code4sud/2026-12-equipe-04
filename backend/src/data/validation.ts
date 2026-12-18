/**
 * STOCK-IA — contrôle de validation d'un dépôt CSV (§8 de la documentation
 * `Jay/documents/structure-des-csv.md`).
 *
 * Ce module ne REMPLACE pas le contrôle qualité de `qualite.ts` : il travaille
 * en amont, sur les fichiers bruts, et refuse un lot AVANT son import. Le
 * contrôle qualité, lui, documente ligne par ligne ce qui a été écarté.
 *
 * Sortie : une liste de constats (règle, gravité, fichier, ligne, champ,
 * valeur, message). Un seul constat BLOQUANT suffit à refuser le lot.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { FICHIERS_ATTENDUS, NomFichier, lireEnregistrements, normaliserEntete } from './csv.js';

/**
 * BLOQUANT : le lot est refusé en bloc, rien n'entre en base.
 * REJET : la ligne est mise en quarantaine (§8, étape 3) ; le lot passe si le
 *         taux de lignes rejetées reste sous le plafond (S2).
 * AVERTISSEMENT : signalé, importé tel quel.
 */
export type Gravite = 'BLOQUANT' | 'REJET' | 'AVERTISSEMENT';

export interface Constat {
  fichier: string;
  ligne: number | null;
  /** Référence de la règle appliquée : F1, C1, T1, E1, B1, K1, K3, R5…, S1, S2. */
  regle: string;
  gravite: Gravite;
  champ: string | null;
  valeur: string | null;
  message: string;
}

export interface ControleFichier {
  fichier: string;
  present: boolean;
  octets: number;
  lignesDonnees: number;
  colonnesManquantes: string[];
  colonnesInconnues: string[];
}

export interface RapportValidation {
  date: string;
  fichiers: ControleFichier[];
  constats: Constat[];
  bloquant: boolean;
  resume: { bloquants: number; rejets: number; avertissements: number };
}

/** Part de lignes rejetées au-delà de laquelle c'est le LOT qui est refusé (S2). */
export const PLAFOND_REJET = 0.05;

/** Fenêtre maximale d'ancienneté d'un mouvement (S1). */
const ANCIENNETE_MAX_ANNEES = 25;

// ─────────────────────────────────────────────────────────────
// Description des colonnes : type, patron, énumération, bornes
// ─────────────────────────────────────────────────────────────

export interface RegleColonne {
  /** En-tête tel qu'il figure dans le fichier (la casse et les accents sont ignorés à la lecture). */
  colonne: string;
  /** La colonne doit-elle être présente ? Une colonne obligatoire absente est bloquante. */
  obligatoire: boolean;
  type: 'texte' | 'entier' | 'decimal' | 'date' | 'enum' | 'liste';
  patron?: RegExp;
  enum?: readonly string[];
  min?: number;
  max?: number;
  /** Borne au-delà de laquelle la valeur reste valide mais appelle une revue. */
  alerteAuDelaDe?: number;
  maxLongueur?: number;
  videAutorise?: boolean;
  separateur?: string;
  patronElement?: RegExp;
  maxElements?: number;
}

const ENTETE_ATTENDU: Record<NomFichier, readonly string[]> = {
  'referentiel_magasins.csv': [
    'id_magasin',
    'zone_anon',
    'delai_transfert_interne_jours',
    'cout_expedition_estime',
  ],
  'stocks_magasins.csv': [
    'id_magasin',
    'id_piece',
    'designation',
    'categorie',
    'stock_physique',
    'stock_reserve',
    'seuil_min',
    'pmp_euro',
    'date_extraction',
  ],
  'mouvements_stocks.csv': [
    'id_mouvement',
    'id_magasin',
    'id_piece',
    'type_mvt',
    'quantite',
    'date_mvt',
  ],
  'referentiel_equivalences.csv': [
    'id_piece',
    'id_equivalence',
    'fabricant_anon',
    'type_fabricant',
    'ids_vehicules_compatibles',
  ],
  'catalogue_fournisseurs.csv': [
    'id_fournisseur',
    'id_piece',
    'prix_unitaire_ht',
    'delai_livraison_jours',
    'quantite_min_commande',
    'disponibilite',
  ],
};

/** Colonnes tolérées en plus de l'en-tête attendu (jeu de démo, exports enrichis). */
const COLONNES_TOLEREES: Record<NomFichier, readonly string[]> = {
  'referentiel_magasins.csv': [],
  'stocks_magasins.csv': [],
  'mouvements_stocks.csv': ['designation', 'categorie'],
  'referentiel_equivalences.csv': ['ref_fabricant', 'designation', 'categorie'],
  'catalogue_fournisseurs.csv': ['designation', 'categorie'],
};

const PATRON_ID_PIECE = /^\d{4}-\d{5}(-EQ\d+)?$/;
const PATRON_ID_MAGASIN = /^MAG_\d{2,}$/;
const PATRON_DATE = /^\d{4}-\d{2}-\d{2}$/;
const PATRON_DECIMAL = /^\d+(\.\d{1,2})?$/;
const PATRON_ENTIER = /^\d+$/;

const REGLES: Record<NomFichier, readonly RegleColonne[]> = {
  'referentiel_magasins.csv': [
    { colonne: 'id_magasin', obligatoire: true, type: 'texte', patron: PATRON_ID_MAGASIN },
    {
      colonne: 'zone_anon',
      obligatoire: true,
      type: 'texte',
      patron: /^ZONE_[A-Z]$/,
      videAutorise: true,
    },
    {
      colonne: 'delai_transfert_interne_jours',
      obligatoire: true,
      type: 'entier',
      patron: PATRON_ENTIER,
      min: 0,
      max: 15,
    },
    {
      colonne: 'cout_expedition_estime',
      obligatoire: true,
      type: 'decimal',
      patron: PATRON_DECIMAL,
      min: 0,
      max: 150,
    },
  ],
  'stocks_magasins.csv': [
    { colonne: 'id_magasin', obligatoire: true, type: 'texte', patron: PATRON_ID_MAGASIN },
    { colonne: 'id_piece', obligatoire: true, type: 'texte', patron: PATRON_ID_PIECE },
    { colonne: 'designation', obligatoire: true, type: 'texte', maxLongueur: 120, videAutorise: true },
    {
      colonne: 'categorie',
      obligatoire: true,
      type: 'enum',
      enum: ['AUTO', 'MOTO'],
    },
    {
      colonne: 'stock_physique',
      obligatoire: true,
      type: 'entier',
      patron: /^-?\d+$/,
      min: 0,
      max: 99_999,
    },
    {
      colonne: 'stock_reserve',
      obligatoire: true,
      type: 'entier',
      patron: PATRON_ENTIER,
      min: 0,
      max: 500,
    },
    {
      colonne: 'seuil_min',
      obligatoire: true,
      type: 'entier',
      patron: PATRON_ENTIER,
      min: 0,
      max: 1_000,
      alerteAuDelaDe: 20,
    },
    {
      colonne: 'pmp_euro',
      obligatoire: true,
      type: 'decimal',
      patron: PATRON_DECIMAL,
      min: 0.01,
      max: 5_000,
    },
    { colonne: 'date_extraction', obligatoire: true, type: 'date', patron: PATRON_DATE },
  ],
  'mouvements_stocks.csv': [
    { colonne: 'id_mouvement', obligatoire: true, type: 'texte', patron: /^[A-Za-z0-9_-]+$/ },
    { colonne: 'id_magasin', obligatoire: true, type: 'texte', patron: PATRON_ID_MAGASIN },
    { colonne: 'id_piece', obligatoire: true, type: 'texte', patron: PATRON_ID_PIECE },
    {
      colonne: 'type_mvt',
      obligatoire: true,
      type: 'enum',
      enum: ['ENTREE', 'SORTIE', 'TRANSFERT'],
    },
    {
      colonne: 'quantite',
      obligatoire: true,
      type: 'entier',
      patron: PATRON_ENTIER,
      min: 1,
      max: 50_000,
      alerteAuDelaDe: 100,
    },
    { colonne: 'date_mvt', obligatoire: true, type: 'date', patron: PATRON_DATE },
  ],
  'referentiel_equivalences.csv': [
    { colonne: 'id_piece', obligatoire: true, type: 'texte', patron: PATRON_ID_PIECE },
    { colonne: 'id_equivalence', obligatoire: true, type: 'texte', patron: /^EQ_\d{4}$/ },
    {
      colonne: 'fabricant_anon',
      obligatoire: true,
      type: 'texte',
      patron: /^FAB_(\d{2}|EQ_\d{2}|STD)$/,
    },
    {
      colonne: 'type_fabricant',
      obligatoire: true,
      type: 'enum',
      enum: ['OEM', 'EQUIPEMENTIER'],
    },
    {
      colonne: 'ids_vehicules_compatibles',
      obligatoire: true,
      type: 'liste',
      separateur: '|',
      patronElement: /^VEH_(AUTO|MOTO)_\d{2}$/,
      maxElements: 30,
      videAutorise: true,
    },
  ],
  'catalogue_fournisseurs.csv': [
    { colonne: 'id_fournisseur', obligatoire: true, type: 'texte', patron: /^FOUR_\d{2,}$/ },
    { colonne: 'id_piece', obligatoire: true, type: 'texte', patron: PATRON_ID_PIECE },
    {
      colonne: 'prix_unitaire_ht',
      obligatoire: true,
      type: 'decimal',
      patron: PATRON_DECIMAL,
      min: 0.01,
      max: 5_000,
    },
    {
      colonne: 'delai_livraison_jours',
      obligatoire: true,
      type: 'entier',
      patron: PATRON_ENTIER,
      min: 0,
      max: 60,
    },
    {
      colonne: 'quantite_min_commande',
      obligatoire: true,
      type: 'entier',
      patron: PATRON_ENTIER,
      min: 1,
      max: 100,
    },
    {
      colonne: 'disponibilite',
      obligatoire: true,
      type: 'enum',
      enum: ['EN_STOCK', 'SUR_COMMANDE', 'STOCK_FAIBLE'],
    },
  ],
};

// ─────────────────────────────────────────────────────────────
// Utilitaires
// ─────────────────────────────────────────────────────────────

const dateValide = (v: string): boolean => {
  if (!PATRON_DATE.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};

const aujourdhui = (): string => new Date().toISOString().slice(0, 10);

/** Un fichier peut avoir une ligne de données vide si la dernière ligne est blanche. */
const estEnregistrementVide = (champs: string[]): boolean => champs.every((c) => c.trim() === '');

// ─────────────────────────────────────────────────────────────
// Validation d'un fichier
// ─────────────────────────────────────────────────────────────

interface LectureBrute {
  lignes: Array<{ numero: number; valeurs: Record<string, string> }>;
  colonnes: string[];
}

function lireFichier(
  chemin: string,
  fichier: NomFichier,
  constats: Constat[]
): LectureBrute | null {
  const octets = statSync(chemin).size;
  if (octets === 0) {
    constats.push({
      fichier,
      ligne: null,
      regle: 'F1',
      gravite: 'BLOQUANT',
      champ: null,
      valeur: null,
      message: 'Fichier vide (0 octet).',
    });
    return null;
  }
  const brut = readFileSync(chemin);
  // BOM UTF-8 : toléré (le chargeur le retire), mais signalé.
  if (brut[0] === 0xef && brut[1] === 0xbb && brut[2] === 0xbf) {
    constats.push({
      fichier,
      ligne: 1,
      regle: 'F1',
      gravite: 'AVERTISSEMENT',
      champ: null,
      valeur: 'EF BB BF',
      message: 'BOM UTF-8 détecté : toléré par le chargeur, à retirer à la source.',
    });
  }
  let contenu: string;
  try {
    contenu = new TextDecoder('utf-8', { fatal: true }).decode(brut);
  } catch {
    constats.push({
      fichier,
      ligne: null,
      regle: 'F1',
      gravite: 'BLOQUANT',
      champ: null,
      valeur: null,
      message: 'Fichier non décodable en UTF-8 (octets invalides).',
    });
    return null;
  }

  const enregistrements = lireEnregistrements(contenu).filter(
    (e) => !estEnregistrementVide(e.champs)
  );
  if (enregistrements.length === 0) {
    constats.push({
      fichier,
      ligne: null,
      regle: 'F1',
      gravite: 'BLOQUANT',
      champ: null,
      valeur: null,
      message: 'Aucune ligne exploitable.',
    });
    return null;
  }

  const entete = enregistrements[0]!;
  if (entete.champs.length < 2) {
    constats.push({
      fichier,
      ligne: entete.numero,
      regle: 'F1',
      gravite: 'BLOQUANT',
      champ: null,
      valeur: entete.champs.join(','),
      message: "En-tête non découpé : le séparateur attendu est le point-virgule ';'.",
    });
    return null;
  }

  const attendus = ENTETE_ATTENDU[fichier];
  const normalises = entete.champs.map(normaliserEntete);
  const attendusNormalises = attendus.map(normaliserEntete);
  const manquantes = attendus.filter((_, i) => !normalises.includes(attendusNormalises[i]!));
  const tolereesNormalisees = COLONNES_TOLEREES[fichier].map(normaliserEntete);
  const inconnues = entete.champs.filter((_, i) => {
    const n = normalises[i]!;
    return !attendusNormalises.includes(n) && !tolereesNormalisees.includes(n);
  });

  for (const c of manquantes) {
    constats.push({
      fichier,
      ligne: entete.numero,
      regle: 'C1',
      gravite: 'BLOQUANT',
      champ: c,
      valeur: null,
      message: `Colonne obligatoire absente de l'en-tête : ${c}.`,
    });
  }
  for (const c of inconnues) {
    constats.push({
      fichier,
      ligne: entete.numero,
      regle: 'C1',
      gravite: 'AVERTISSEMENT',
      champ: c,
      valeur: null,
      message: `Colonne inconnue, ignorée à l'import : ${c}.`,
    });
  }
  if (manquantes.length > 0) return null;

  const lignes = enregistrements.slice(1).map((enr) => ({
    numero: enr.numero,
    valeurs: Object.fromEntries(
      entete.champs.map((c, i) => [normaliserEntete(c), enr.champs[i] ?? ''])
    ),
  }));
  if (lignes.length === 0) {
    constats.push({
      fichier,
      ligne: null,
      regle: 'F1',
      gravite: 'BLOQUANT',
      champ: null,
      valeur: null,
      message: 'En-tête seul : aucune ligne de données.',
    });
  }
  return { lignes, colonnes: entete.champs };
}

/** Contrôles de type, patron, énumération et borne d'UNE colonne. */
function controlerValeur(
  fichier: NomFichier,
  regle: RegleColonne,
  valeur: string,
  numero: number,
  dateRef: { future: string; min: string | null; max: string | null; extraction: string | null },
  constats: Constat[]
): void {
  const champ = regle.colonne;
  const v = valeur.trim();

  if (v === '') {
    if (!regle.videAutorise) {
      constats.push({
        fichier,
        ligne: numero,
        regle: 'T1',
        gravite: 'AVERTISSEMENT',
        champ,
        valeur: '',
        message: `Valeur manquante pour ${champ} : la ligne sera signalée, jamais comblée.`,
      });
    }
    return;
  }

  if (regle.maxLongueur !== undefined && v.length > regle.maxLongueur) {
    constats.push({
      fichier,
      ligne: numero,
      regle: 'B1',
      gravite: 'AVERTISSEMENT',
      champ,
      valeur: v.slice(0, 60),
      message: `${champ} dépasse ${regle.maxLongueur} caractères (${v.length}).`,
    });
  }

  if (regle.type === 'enum' && regle.enum) {
    if (!regle.enum.includes(v)) {
      constats.push({
        fichier,
        ligne: numero,
        regle: 'E1',
        gravite: 'REJET',
        champ,
        valeur: v,
        message: `${champ} hors vocabulaire : « ${v} » n'est pas dans {${regle.enum.join(', ')}}.`,
      });
    }
    return;
  }

  if (regle.type === 'date') {
    if (!dateValide(v)) {
      constats.push({
        fichier,
        ligne: numero,
        regle: 'T1',
        gravite: 'REJET',
        champ,
        valeur: v,
        message: `${champ} n'est pas une date ISO valide (AAAA-MM-JJ).`,
      });
      return;
    }
    if (champ === 'date_extraction' && v > dateRef.future) {
      constats.push({
        fichier,
        ligne: numero,
        regle: 'S1',
        gravite: 'BLOQUANT',
        champ,
        valeur: v,
        message: `date_extraction postérieure à la date du jour (${dateRef.future}).`,
      });
    }
    if (champ === 'date_mvt') {
      if (dateRef.max !== null && v > dateRef.max) {
        constats.push({
          fichier,
          ligne: numero,
          regle: 'R8',
          gravite: 'REJET',
          champ,
          valeur: v,
          message: `date_mvt postérieure à la date d'extraction des stocks (${dateRef.max}) : ligne en quarantaine.`,
        });
      }
      if (dateRef.min !== null && v < dateRef.min) {
        constats.push({
          fichier,
          ligne: numero,
          regle: 'S1',
          gravite: 'AVERTISSEMENT',
          champ,
          valeur: v,
          message: `${champ} antérieure de plus de ${ANCIENNETE_MAX_ANNEES} ans à la dernière extraction (${dateRef.min}).`,
        });
      }
    }
    return;
  }

  if (regle.type === 'liste') {
    const jetons = v
      .split(regle.separateur ?? '|')
      .map((x) => x.trim())
      .filter(Boolean);
    if (regle.maxElements !== undefined && jetons.length > regle.maxElements) {
      constats.push({
        fichier,
        ligne: numero,
        regle: 'B1',
        gravite: 'AVERTISSEMENT',
        champ,
        valeur: String(jetons.length),
        message: `${champ} contient ${jetons.length} jetons (maximum conseillé ${regle.maxElements}).`,
      });
    }
    for (const j of jetons) {
      if (regle.patronElement && !regle.patronElement.test(j)) {
        constats.push({
          fichier,
          ligne: numero,
          regle: 'T1',
          gravite: 'REJET',
          champ,
          valeur: j,
          message: `Jeton de ${champ} hors patron attendu : « ${j} » : ligne en quarantaine.`,
        });
      }
    }
    return;
  }

  if (regle.patron && !regle.patron.test(v)) {
    constats.push({
      fichier,
      ligne: numero,
      regle: 'T1',
      gravite: 'REJET',
      champ,
      valeur: v,
      message: `${champ} hors patron attendu : « ${v} » : ligne en quarantaine.`,
    });
    return;
  }

  if (regle.type === 'entier' || regle.type === 'decimal') {
    const n = Number(v);
    if (!Number.isFinite(n)) {
      constats.push({
        fichier,
        ligne: numero,
        regle: 'T1',
        gravite: 'REJET',
        champ,
        valeur: v,
        message: `${champ} n'est pas un nombre exploitable : « ${v} » : ligne en quarantaine.`,
      });
      return;
    }
    if (regle.min !== undefined && n < regle.min) {
      constats.push({
        fichier,
        ligne: numero,
        regle: 'B1',
        gravite: 'REJET',
        champ,
        valeur: v,
        message: `${champ} = ${n} sous le minimum accepté (${regle.min}) : ligne en quarantaine.`,
      });
    }
    if (regle.max !== undefined && n > regle.max) {
      constats.push({
        fichier,
        ligne: numero,
        regle: 'B1',
        gravite: 'REJET',
        champ,
        valeur: v,
        message: `${champ} = ${n} au-dessus du maximum accepté (${regle.max}) : ligne en quarantaine.`,
      });
    }
    if (regle.alerteAuDelaDe !== undefined && n > regle.alerteAuDelaDe) {
      constats.push({
        fichier,
        ligne: numero,
        regle: 'B1',
        gravite: 'AVERTISSEMENT',
        champ,
        valeur: v,
        message: `${champ} = ${n} au-delà du seuil de revue (${regle.alerteAuDelaDe}).`,
      });
    }
  }
}

// ─────────────────────────────────────────────────────────────
// Validation du dossier complet
// ─────────────────────────────────────────────────────────────

export interface OptionsValidation {
  /** Date utilisée pour juger « non future » ; défaut : aujourd'hui. */
  dateReference?: string;
  /** Rapport de qualité déjà calculé, pour appliquer le plafond de rejet (S2). */
  rejetsParFichier?: Record<string, number>;
}

export function validerDossier(dossier: string, options: OptionsValidation = {}): RapportValidation {
  const constats: Constat[] = [];
  const controles: ControleFichier[] = [];
  const jour = options.dateReference ?? aujourdhui();

  const lues = new Map<NomFichier, LectureBrute>();

  // ── 1. Fichier, en-tête, colonnes ───────────────────────────
  for (const fichier of FICHIERS_ATTENDUS) {
    const chemin = join(dossier, fichier);
    if (!existsSync(chemin)) {
      constats.push({
        fichier,
        ligne: null,
        regle: 'F1',
        gravite: 'BLOQUANT',
        champ: null,
        valeur: null,
        message: `Fichier attendu introuvable : ${fichier}.`,
      });
      controles.push({
        fichier,
        present: false,
        octets: 0,
        lignesDonnees: 0,
        colonnesManquantes: [...ENTETE_ATTENDU[fichier]],
        colonnesInconnues: [],
      });
      continue;
    }
    const lecture = lireFichier(chemin, fichier, constats);
    const manquantes = ENTETE_ATTENDU[fichier].filter(
      (c) =>
        lecture === null ||
        !lecture.colonnes.some((x) => normaliserEntete(x) === normaliserEntete(c))
    );
    const inconnues =
      lecture === null
        ? []
        : lecture.colonnes.filter(
            (c) =>
              !ENTETE_ATTENDU[fichier].some(
                (x) => normaliserEntete(x) === normaliserEntete(c)
              ) &&
              !COLONNES_TOLEREES[fichier].some(
                (x) => normaliserEntete(x) === normaliserEntete(c)
              )
          );
    controles.push({
      fichier,
      present: true,
      octets: statSync(chemin).size,
      lignesDonnees: lecture?.lignes.length ?? 0,
      colonnesManquantes: manquantes,
      colonnesInconnues: inconnues,
    });
    if (lecture) lues.set(fichier, lecture);
  }

  // ── 2. Dates de référence (extraction, fenêtre des mouvements) ──
  const stocks = lues.get('stocks_magasins.csv');
  const datesExtraction = new Set<string>();
  for (const l of stocks?.lignes ?? []) {
    const d = (l.valeurs['dateextraction'] ?? '').trim();
    if (d) datesExtraction.add(d);
  }
  const dateExtraction = [...datesExtraction].sort().at(-1) ?? null;
  const dateMinMvt = dateExtraction
    ? `${Number(dateExtraction.slice(0, 4)) - ANCIENNETE_MAX_ANNEES}${dateExtraction.slice(4)}`
    : null;
  const dateRef = {
    future: jour,
    min: dateMinMvt,
    max: dateExtraction,
    extraction: dateExtraction,
  };

  if (datesExtraction.size > 1) {
    constats.push({
      fichier: 'stocks_magasins.csv',
      ligne: null,
      regle: 'S1',
      gravite: 'BLOQUANT',
      champ: 'date_extraction',
      valeur: [...datesExtraction].sort().join(' | ').slice(0, 120),
      message:
        'Plusieurs valeurs de date_extraction dans le même fichier : un instantané porte une date unique (sinon, un lot par date).',
    });
  }

  // ── 3. Types, énumérations, bornes ──────────────────────────
  for (const [fichier, lecture] of lues) {
    const regles = REGLES[fichier];
    for (const ligne of lecture.lignes) {
      for (const regle of regles) {
        const cle = normaliserEntete(regle.colonne);
        const valeur = ligne.valeurs[cle];
        if (valeur === undefined) continue;
        controlerValeur(fichier, regle, valeur, ligne.numero, dateRef, constats);
      }
    }
  }

  // ── 4. Clés et intégrité référentielle ───────────────────────
  const magasins = new Set<string>();
  for (const l of lues.get('referentiel_magasins.csv')?.lignes ?? []) {
    const id = (l.valeurs['idmagasin'] ?? '').trim();
    if (!id) continue;
    if (magasins.has(id)) {
      constats.push({
        fichier: 'referentiel_magasins.csv',
        ligne: l.numero,
        regle: 'K1',
        gravite: 'BLOQUANT',
        champ: 'id_magasin',
        valeur: id,
        message: `Doublon de clé primaire : le magasin ${id} est déclaré deux fois.`,
      });
    }
    magasins.add(id);
  }

  // Stocks : clé naturelle (id_magasin, id_piece)
  {
    const vus = new Set<string>();
    for (const l of stocks?.lignes ?? []) {
      const mag = (l.valeurs['idmagasin'] ?? '').trim();
      const piece = (l.valeurs['idpiece'] ?? '').trim();
      if (!mag || !piece) continue;
      const cle = `${mag}::${piece}`;
      if (vus.has(cle)) {
        constats.push({
          fichier: 'stocks_magasins.csv',
          ligne: l.numero,
          regle: 'K2',
          gravite: 'BLOQUANT',
          champ: 'id_magasin+id_piece',
          valeur: cle,
          message: 'Doublon sur (id_magasin, id_piece) : une seule ligne de stock par couple.',
        });
      }
      vus.add(cle);
    }
  }

  // Mouvements : clé primaire id_mouvement
  {
    const vus = new Set<string>();
    for (const l of lues.get('mouvements_stocks.csv')?.lignes ?? []) {
      const id = (l.valeurs['idmouvement'] ?? '').trim();
      if (!id) continue;
      if (vus.has(id)) {
        constats.push({
          fichier: 'mouvements_stocks.csv',
          ligne: l.numero,
          regle: 'K1',
          gravite: 'BLOQUANT',
          champ: 'id_mouvement',
          valeur: id,
          message: `Doublon de clé primaire : le mouvement ${id} apparaît deux fois.`,
        });
      }
      vus.add(id);
    }
  }

  // Équivalences : clé primaire id_piece (une référence = une ligne)
  {
    const vus = new Set<string>();
    for (const l of lues.get('referentiel_equivalences.csv')?.lignes ?? []) {
      const id = (l.valeurs['idpiece'] ?? '').trim();
      if (!id) continue;
      if (vus.has(id)) {
        constats.push({
          fichier: 'referentiel_equivalences.csv',
          ligne: l.numero,
          regle: 'K1',
          gravite: 'BLOQUANT',
          champ: 'id_piece',
          valeur: id,
          message: `Doublon : la référence ${id} est présente deux fois dans le référentiel des équivalences.`,
        });
      }
      vus.add(id);
    }
  }

  // Catalogue : clé naturelle (id_fournisseur, id_piece)
  {
    const vus = new Set<string>();
    for (const l of lues.get('catalogue_fournisseurs.csv')?.lignes ?? []) {
      const four = (l.valeurs['idfournisseur'] ?? '').trim();
      const piece = (l.valeurs['idpiece'] ?? '').trim();
      if (!four || !piece) continue;
      const cle = `${four}::${piece}`;
      if (vus.has(cle)) {
        constats.push({
          fichier: 'catalogue_fournisseurs.csv',
          ligne: l.numero,
          regle: 'K2',
          gravite: 'BLOQUANT',
          champ: 'id_fournisseur+id_piece',
          valeur: cle,
          message: 'Doublon sur (id_fournisseur, id_piece) : une seule offre par fournisseur et référence.',
        });
      }
      vus.add(cle);
    }
  }

  // Intégrité référentielle : id_magasin connu du référentiel
  const verifierMagasin = (
    fichier: NomFichier,
    lignes: Array<{ numero: number; valeurs: Record<string, string> }>
  ): void => {
    for (const l of lignes) {
      const id = (l.valeurs['idmagasin'] ?? '').trim();
      if (id && !magasins.has(id)) {
        constats.push({
          fichier,
          ligne: l.numero,
          regle: 'K3',
          gravite: 'BLOQUANT',
          champ: 'id_magasin',
          valeur: id,
          message: `Magasin absent du référentiel : ${id}.`,
        });
      }
    }
  };
  verifierMagasin('stocks_magasins.csv', stocks?.lignes ?? []);
  verifierMagasin('mouvements_stocks.csv', lues.get('mouvements_stocks.csv')?.lignes ?? []);

  // ── 5. Cohérences métier (R5, R6, R9, R10, R11) ─────────────
  const referencesStocks = new Set<string>();
  const designationsParPiece = new Map<string, string>();
  for (const l of stocks?.lignes ?? []) {
    const piece = (l.valeurs['idpiece'] ?? '').trim();
    const design = (l.valeurs['designation'] ?? '').trim();
    if (piece) {
      referencesStocks.add(piece);
      if (design && !designationsParPiece.has(piece)) designationsParPiece.set(piece, design);
    }
    const physique = Number(l.valeurs['stockphysique'] ?? '');
    const reserve = Number(l.valeurs['stockreserve'] ?? '');
    if (Number.isFinite(physique) && Number.isFinite(reserve) && physique >= 0 && reserve > physique) {
      constats.push({
        fichier: 'stocks_magasins.csv',
        ligne: l.numero,
        regle: 'R5',
        gravite: 'AVERTISSEMENT',
        champ: 'stock_reserve > stock_physique',
        valeur: `${reserve} > ${physique}`,
        message: 'Réservation supérieure au stock physique : stock disponible calculé à 0.',
      });
    }
    if (Number.isFinite(physique) && physique < 0) {
      constats.push({
        fichier: 'stocks_magasins.csv',
        ligne: l.numero,
        regle: 'R6',
        gravite: 'REJET',
        champ: 'stock_physique',
        valeur: String(physique),
        message: 'Stock négatif : ligne en quarantaine, exclue des calculs de couverture.',
      });
    }
  }

  // R9 : référence d'un flux absente des stocks
  const signalesR9 = new Set<string>();
  for (const l of lues.get('mouvements_stocks.csv')?.lignes ?? []) {
    const piece = (l.valeurs['idpiece'] ?? '').trim();
    if (!piece || referencesStocks.has(piece) || signalesR9.has(piece)) continue;
    if (signalesR9.size >= 50) break; // plafond : on cite les premiers cas, le reste est du bruit
    signalesR9.add(piece);
    constats.push({
      fichier: 'mouvements_stocks.csv',
      ligne: l.numero,
      regle: 'R9',
      gravite: 'AVERTISSEMENT',
      champ: 'id_piece',
      valeur: piece,
      message: 'Référence absente des stocks : conservée en historique seul.',
    });
  }
  for (const l of lues.get('catalogue_fournisseurs.csv')?.lignes ?? []) {
    const piece = (l.valeurs['idpiece'] ?? '').trim();
    if (!piece || referencesStocks.has(piece) || signalesR9.has(piece)) continue;
    if (signalesR9.size >= 50) break;
    signalesR9.add(piece);
    constats.push({
      fichier: 'catalogue_fournisseurs.csv',
      ligne: l.numero,
      regle: 'R9',
      gravite: 'AVERTISSEMENT',
      champ: 'id_piece',
      valeur: piece,
      message: 'Référence absente des stocks : offre conservée, exclue de la cascade avec mention.',
    });
  }

  // R10 : un même libellé porté par deux références différentes
  {
    const piecesParLibelle = new Map<string, Set<string>>();
    for (const [piece, design] of designationsParPiece) {
      const cle = normaliserEntete(design);
      if (!cle) continue;
      const ens = piecesParLibelle.get(cle) ?? new Set<string>();
      ens.add(piece);
      piecesParLibelle.set(cle, ens);
    }
    for (const [libelle, pieces] of piecesParLibelle) {
      if (pieces.size > 1) {
        constats.push({
          fichier: 'stocks_magasins.csv',
          ligne: null,
          regle: 'R10',
          gravite: 'AVERTISSEMENT',
          champ: 'designation',
          valeur: libelle.slice(0, 60),
          message: `Libellé partagé par ${pieces.size} références (${[...pieces].join(', ')}) : regrouper sans fusionner les identifiants.`,
        });
      }
    }
  }

  // R11 : liste de véhicules vide
  for (const l of lues.get('referentiel_equivalences.csv')?.lignes ?? []) {
    const v = (l.valeurs['idsvehiculescompatibles'] ?? '').trim();
    if (!v) {
      constats.push({
        fichier: 'referentiel_equivalences.csv',
        ligne: l.numero,
        regle: 'R11',
        gravite: 'AVERTISSEMENT',
        champ: 'ids_vehicules_compatibles',
        valeur: '',
        message: 'Aucun véhicule compatible : référence non filtrable par véhicule.',
      });
    }
  }

  // ── 6. Plafond de rejet (S2) ────────────────────────────────
  if (options.rejetsParFichier) {
    for (const c of controles) {
      const rejets = options.rejetsParFichier[c.fichier] ?? 0;
      if (c.lignesDonnees === 0 || rejets === 0) continue;
      const taux = rejets / c.lignesDonnees;
      if (taux > PLAFOND_REJET) {
        constats.push({
          fichier: c.fichier,
          ligne: null,
          regle: 'S2',
          gravite: 'BLOQUANT',
          champ: null,
          valeur: `${(taux * 100).toFixed(1)} %`,
          message: `${rejets} lignes rejetées sur ${c.lignesDonnees} (${(taux * 100).toFixed(1)} %, plafond ${PLAFOND_REJET * 100} %) : le lot est refusé.`,
        });
      }
    }
  }

  const bloquants = constats.filter((c) => c.gravite === 'BLOQUANT').length;
  const rejets = constats.filter((c) => c.gravite === 'REJET').length;
  return {
    date: jour,
    fichiers: controles,
    constats,
    bloquant: bloquants > 0,
    resume: { bloquants, rejets, avertissements: constats.length - bloquants - rejets },
  };
}

/** Rendu lisible d'un rapport de validation (sortie CLI). */
export function formaterRapportValidation(rapport: RapportValidation): string {
  const lignes: string[] = [];
  lignes.push(`Contrôle de validation — ${rapport.date}`);
  lignes.push('');
  for (const f of rapport.fichiers) {
    const etat = !f.present ? 'ABSENT' : f.colonnesManquantes.length > 0 ? 'INCOMPLET' : 'OK';
    lignes.push(
      `  ${etat.padEnd(9)} ${f.fichier.padEnd(32)} ${String(f.lignesDonnees).padStart(6)} lignes  ${String(f.octets).padStart(8)} o`
    );
    if (f.colonnesManquantes.length > 0) {
      lignes.push(`            colonnes manquantes : ${f.colonnesManquantes.join(', ')}`);
    }
    if (f.colonnesInconnues.length > 0) {
      lignes.push(`            colonnes inconnues   : ${f.colonnesInconnues.join(', ')}`);
    }
  }
  lignes.push('');
  const bloquants = rapport.constats.filter((c) => c.gravite === 'BLOQUANT');
  const rejets = rapport.constats.filter((c) => c.gravite === 'REJET');
  const avertissements = rapport.constats.filter((c) => c.gravite === 'AVERTISSEMENT');
  const parRegle = (cs: Constat[]): string => {
    const compte = new Map<string, number>();
    for (const c of cs) compte.set(c.regle, (compte.get(c.regle) ?? 0) + 1);
    return [...compte.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([r, n]) => `${r}×${n}`)
      .join('  ');
  };
  lignes.push(`Bloquants : ${bloquants.length}${bloquants.length > 0 ? `  (${parRegle(bloquants)})` : ''}`);
  lignes.push(`Rejets (quarantaine) : ${rejets.length}${rejets.length > 0 ? `  (${parRegle(rejets)})` : ''}`);
  lignes.push(
    `Avertissements : ${avertissements.length}${avertissements.length > 0 ? `  (${parRegle(avertissements)})` : ''}`
  );
  const montrer = (cs: Constat[], max: number): void => {
    for (const c of cs.slice(0, max)) {
      lignes.push(
        `  [${c.gravite}] ${c.fichier}:${c.ligne ?? '-'} ${c.regle} ${c.champ ?? ''} — ${c.message}`
      );
    }
    if (cs.length > max) lignes.push(`  … et ${cs.length - max} autres.`);
  };
  if (bloquants.length > 0) {
    lignes.push('');
    lignes.push('Bloquants :');
    montrer(bloquants, 40);
  }
  if (rejets.length > 0) {
    lignes.push('');
    lignes.push('Lignes en quarantaine (rejet, le lot passe si sous le plafond) :');
    montrer(rejets, 20);
  }
  if (avertissements.length > 0) {
    lignes.push('');
    lignes.push('Avertissements (échantillon) :');
    montrer(avertissements, 15);
  }
  lignes.push('');
  lignes.push(
    rapport.bloquant
      ? `VERDICT : REFUSÉ — ${rapport.resume.bloquants} bloquant(s), à corriger avant import.`
      : `VERDICT : ACCEPTÉ — ${rapport.resume.rejets} ligne(s) en quarantaine, ${rapport.resume.avertissements} avertissement(s), import autorisé.`
  );
  return lignes.join('\n');
}
