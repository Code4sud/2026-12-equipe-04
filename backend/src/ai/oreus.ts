/**
 * STOCK-IA — client LLM Oreus isolé (règle 3, §7.3).
 *
 * L'IA est servie par la plateforme et le SDK d'Oreus, et eux seuls :
 * Oreus Inference API, compatible OpenAI, documentée sur
 * https://app.oreus.ai/api/documentation
 *   POST {OREUS_API_BASE}/chat/completions
 *   Authorization: Bearer <clé d'organisation / clé modèle / clé agent>
 *
 * Cette interface est VOLONTAIREMENT isolée dans ce seul fichier : si la
 * plateforme change, on le remplace, la chaîne reste exécutable (réversibilité
 * exigée par la PSSI). Aucune autre IA n'est jamais appelée.
 *
 * Règles absolues (§7.2) :
 *  - le modèle ne reçoit que des RÉSULTATS DÉJÀ CALCULÉS (bloc), jamais les
 *    données brutes à additionner ;
 *  - il est rédacteur, jamais calculateur : sa sortie est CONTRÔLÉE et tout
 *    chiffre absent du bloc fait tomber la réponse sur la reformulation locale
 *    déterministe (« aucune hallucination tolérée ») ;
 *  - aucune écriture : il lit et explique, ne valide ni ne commande rien.
 */

import { Grandeur } from '../domain/types.js';

/** Bloc de résultat calculé, seule matière envoyée au rédacteur. */
export interface BlocCalcule {
  titre: string;
  chiffres: Array<{ libelle: string; valeur: string }>;
  calcul: string[];
  sources: Array<{ fichier: string; lignes: number[] }>;
  dateDonnees: string;
}

export interface ReponseAssistant {
  reponse: string;
  /** Titre du bloc calculé, tel qu'affiché par le front au-dessus des chiffres. */
  titre: string;
  chiffres: Array<{ libelle: string; valeur: string }>;
  calcul: string[];
  sources: Array<{ fichier: string; lignes: number[] }>;
  dateDonnees: string;
  refus?: string;
  /** Vrai si le texte vient réellement du LLM Oreus (false : repli local). */
  iaUtilisee: boolean;
  /** Cible d'écriture effectivement utilisée, pour la transparence (règle 4). */
  iaCible?: string;
  /**
   * Pourquoi le LLM n'a pas rédigé (budget épuisé, clé refusée, délai dépassé,
   * sortie non conforme…). Null quand le LLM a bien rédigé la réponse.
   * Exigence de transparence : l'utilisateur voit que la phrase vient du repli.
   */
  iaRaisonRepli?: string | null;
}

/** Résultat d'une reformulation : le texte et sa provenance réelle. */
export interface ResultatReformulation {
  texte: string;
  viaLLM: boolean;
  raisonRepli?: string | null;
}

export interface ClientOreus {
  /** Vrai si l'Inference API Oreus est configurée (clé + modèle). */
  disponibilite(): boolean;
  /** Cible effectivement utilisée, pour l'affichage de transparence. */
  cible(): string;
  /**
   * Reformule un bloc de résultats calculés en français courant.
   * Le rédacteur ne peut ajouter aucun chiffre : sa sortie est vérifiée contre
   * le bloc, et tout écart rend la reformulation locale déterministe.
   */
  reformuler(question: string, bloc: BlocCalcule): Promise<ResultatReformulation>;
}

// ─────────────────────────────────────────────────────────────
// Configuration de la plateforme (lues dans l'environnement)
// ─────────────────────────────────────────────────────────────

const BASE_DEFAUT = 'https://app.oreus.ai/api/v1/external/inference';

export interface ConfigOreus {
  /** Clé API (Bearer) : clé d'organisation, clé modèle ou clé agent. */
  cleApi: string | null;
  /** Modèle appelé (externalModelId), ou id d'agent pour une clé agent. */
  modele: string | null;
  /** URL de base de l'Inference API Oreus. */
  base: string;
  /** Opt-in explicite aux extra AI tokens (en-tête Oreus dédié). */
  extraAiToken: boolean;
}

export function lireConfigOreus(env: NodeJS.ProcessEnv = process.env): ConfigOreus {
  return {
    cleApi: (env['OREUS_API_KEY'] ?? env['OREUS_TOKEN'] ?? '').trim() || null,
    modele: (env['OREUS_MODEL'] ?? '').trim() || null,
    base: (env['OREUS_API_BASE'] ?? '').trim() || BASE_DEFAUT,
    extraAiToken: (env['OREUS_EXTRA_AI_TOKEN'] ?? '').toLowerCase() === 'true',
  };
}

/** Messages envoyés au rédacteur : consigne stricte, bloc calculé, rien d'autre. */
export function construireMessages(
  question: string,
  bloc: BlocCalcule
): Array<{ role: 'system' | 'user'; content: string }> {
  return [
    {
      role: 'system',
      content:
        "Tu es le rédacteur de STOCK-IA, assistant d'approvisionnement des garages du ministère de l'Intérieur. " +
        'Tu reformules en français courant des résultats QUI ONT DÉJÀ ÉTÉ CALCULÉS par le moteur déterministe. ' +
        'RÈGLES ABSOLUES :\n' +
        "1. N'ajoute AUCUN chiffre, AUCUNE estimation, AUCUN arrondi absent du bloc fourni : seuls les chiffres du bloc sont autorisés.\n" +
        '2. Ne calcule rien : ni somme, ni soustraction, ni conversion. Reprends tels quels les valeurs du bloc.\n' +
        '3. Mentionne la date des données dans la réponse.\n' +
        '4. Si une grandeur est annoncée « non calculable », dis-le sans la remplacer par une valeur approchée.\n' +
        '5. Réponds en français, sur un ton professionnel, en 3 phrases au plus.\n' +
        '6. Aucune action : tu expliques, tu ne valides, ne commandes et ne transfères rien.',
    },
    {
      role: 'user',
      content: `Question de l'utilisateur : ${question}\n\nRésultats calculés (seule source autorisée) :\n${JSON.stringify(bloc, null, 2)}`,
    },
  ];
}

// ─────────────────────────────────────────────────────────────
// Contrôle anti-hallucination de la sortie du rédacteur
// ─────────────────────────────────────────────────────────────

/** Motif d'une date ISO (aaaa-jj-mm) : traitée comme un tout, jamais en nombres. */
const MOTIF_DATE_ISO = /\d{4}-\d{2}-\d{2}/g;

/** Dates ISO d'un texte (la date des données doit être citée exactement). */
export function extraireDates(texte: string): string[] {
  return texte.match(MOTIF_DATE_ISO) ?? [];
}

/**
 * Tous les nombres d'un texte, normalisés (« 60,5 » → « 60.5 »). Les dates ISO
 * sont retirées AVANT extraction : « 2026-12-15 » est une date, pas trois
 * nombres, sinon son mois servirait de blanc-seing à un chiffre inventé.
 */
export function extraireNombres(texte: string): string[] {
  const sansDates = texte.replace(MOTIF_DATE_ISO, ' ');
  const brut = sansDates.match(/-?\d+(?:[.,]\d+)?/g) ?? [];
  return brut.map((n) => n.replace(',', '.'));
}

/**
 * Aucune hallucination tolérée : tout nombre prononcé par le rédacteur doit
 * figurer dans les VALEURS calculées du bloc (chiffres, calculs, identifiants).
 * Les nombres portés par les seules sources (numéros de ligne) n'ont de sens
 * que dans une citation de source : ils ne peuvent pas servir de blanc-seing à
 * une valeur inventée. Les nombres sont comparés de façon numérique : « 756 »
 * couvre « 756.00 ». Toute date citée doit être celle du bloc.
 */
export function sortieConforme(
  texte: string,
  bloc: BlocCalcule
): { conforme: boolean; manquants: string[]; datesInconnues: string[] } {
  const valeurAffirmable = (n: string): string => {
    const v = Number(n.replace(',', '.'));
    return Number.isFinite(v) ? String(v) : n;
  };

  const valeursBloc = [
    bloc.titre,
    bloc.dateDonnees,
    ...bloc.chiffres.map((c) => `${c.libelle} ${c.valeur}`),
    ...bloc.calcul,
  ].join(' ');
  const nombresSources = bloc.sources.map((s) => s.lignes.join(' ')).join(' ');

  const acceptes = new Set(extraireNombres(valeursBloc).map(valeurAffirmable));
  const sources = new Set(extraireNombres(nombresSources).map(valeurAffirmable));
  const citeUneSource = bloc.sources.length > 0 && bloc.sources.some((s) => texte.includes(s.fichier));

  const manquants = [...new Set(extraireNombres(texte))]
    .map(valeurAffirmable)
    .filter((n) => !acceptes.has(n) && !(sources.has(n) && citeUneSource));

  const datesConnues = new Set(extraireDates(valeursBloc));
  const datesInconnues = [...new Set(extraireDates(texte))].filter((d) => !datesConnues.has(d));

  return {
    conforme: manquants.length === 0 && datesInconnues.length === 0,
    manquants,
    datesInconnues,
  };
}

/** Nombre maximal d'éléments repris dans le texte parlé. Au-delà, la réponse
 *  était illisible (8 400 caractères pour une seule question sur les dormants) :
 *  les chiffres et calculs complets restent dans la réponse structurée, seul
 *  le texte est borné. */
const MAX_CHIFFRES_PARLES = 4;
const MAX_CALCULS_PARLES = 3;
const MAX_SOURCES_PARLEES = 3;

/** Reformulation locale déterministe : aucune place à l'hallucination (§7.2).
 *  Les listes sont bornées SANS compter ce qui est omis : un décompte
 *  (« 3 autres ») serait un nombre absent du bloc calculé, donc un chiffre
 *  inventé au sens de la règle 4. Le détail complet reste dans la réponse
 *  structurée (chiffres, calcul, sources) affichée sous le texte. */
export function reformulationLocale(bloc: BlocCalcule): string {
  const parties: string[] = [`${bloc.titre} (données du ${bloc.dateDonnees}).`];
  if (bloc.chiffres.length > 0) {
    const montres = bloc.chiffres.slice(0, MAX_CHIFFRES_PARLES);
    const tronque = bloc.chiffres.length > montres.length;
    parties.push(
      montres.map((c) => `${c.libelle} : ${c.valeur}`).join(' ; ') +
        (tronque ? ' ; autres chiffres au détail ci-dessous.' : '.')
    );
  }
  if (bloc.calcul.length > 0) {
    const montres = bloc.calcul.slice(0, MAX_CALCULS_PARLES);
    const tronque = bloc.calcul.length > montres.length;
    parties.push(
      `Calcul : ${montres.join(' ')}${tronque ? ' (suite du calcul au détail).' : ''}`
    );
  }
  if (bloc.sources.length > 0) {
    const montres = bloc.sources.slice(0, MAX_SOURCES_PARLEES);
    const tronque = bloc.sources.length > montres.length;
    parties.push(
      `Sources : ${montres
        .map((s) => `${s.fichier}${s.lignes.length > 0 ? ` (lignes ${s.lignes.join(', ')})` : ''}`)
        .join(' ; ')}${tronque ? ' ; autres sources au détail' : ''}.`
    );
  }
  return parties.join(' ');
}

// ─────────────────────────────────────────────────────────────
// Client Oreus Inference API (uniquement cette plateforme)
// ─────────────────────────────────────────────────────────────

interface RequeteChat {
  model: string;
  messages: Array<{ role: 'system' | 'user'; content: string }>;
  temperature: number;
  stream: boolean;
}

interface ReponseChat {
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message?: string; type?: string; code?: string };
}

/** Issue d'un appel chat completions : texte du modèle, ou motif de repli.
 *  `definitive` : la panne ne se répare pas en réessayant tout de suite
 *  (budget épuisé, clé refusée) → le client ouvre un coupe-circuit. */
export type IssueChat =
  | { ok: true; texte: string }
  | { ok: false; raison: string; definitive?: boolean };

/** Durée par défaut du coupe-circuit après une panne définitive (5 minutes). */
const COOLDOWN_DEFAUT_MS = 5 * 60 * 1000;

/** Une panne qui ne se répare qu'après intervention (budget, clé, config). */
const estPanneDefinitive = (statut: number, type: string): boolean =>
  statut === 401 || statut === 403 || statut === 422 || type === 'budget_exceeded';

/**
 * Appel du chat completions Oreus. Tout échec est rendu avec son MOTIF
 * (budget épuisé, clé refusée, délai dépassé…), que l'appelant expose pour la
 * transparence (règle 4). Aucun chiffre n'est jamais inventé dans le repli.
 */
export async function appelerChatCompletions(
  config: ConfigOreus,
  question: string,
  bloc: BlocCalcule
): Promise<IssueChat> {
  if (!config.cleApi || !config.modele) return { ok: false, raison: 'Configuration Oreus incomplète (clé ou modèle manquant).' };
  const corps: RequeteChat = {
    model: config.modele,
    messages: construireMessages(question, bloc),
    temperature: 0.2,
    stream: false,
  };
  const entetes: Record<string, string> = {
    'content-type': 'application/json',
    authorization: `Bearer ${config.cleApi}`,
  };
  // Opt-in explicite aux extra AI tokens, jamais par défaut (doc Oreus).
  if (config.extraAiToken) entetes['x-oreus-allow-extra-ai-token'] = 'true';

  const reponse = await fetch(`${config.base.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: entetes,
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(20_000),
  });
  if (!reponse.ok) {
    // 422 budget_exceeded, 401/403 clé, 409 extra AI tokens, 429/502…
    let motif = `HTTP ${reponse.status}`;
    let typeErreur = '';
    try {
      const corpsErreur = (await reponse.json()) as ReponseChat;
      const type = corpsErreur.error?.type ?? '';
      const message = corpsErreur.error?.message ?? '';
      typeErreur = type;
      if (type === 'budget_exceeded' || message.includes('Budget has been exceeded')) {
        motif = `budget Oreus épuisé (HTTP ${reponse.status}) : ${message || 'Max budget atteint'}`.trim();
      } else if (message || type) {
        motif = `${type || 'erreur'} (HTTP ${reponse.status})${message ? ` : ${message}` : ''}`.slice(0, 240);
      }
    } catch {
      /* réponse non JSON : on garde HTTP <code> */
    }
    return {
      ok: false,
      raison: motif,
      ...(estPanneDefinitive(reponse.status, typeErreur) ? { definitive: true } : {}),
    };
  }
  const donnees = (await reponse.json()) as ReponseChat;
  const texte = donnees.choices?.[0]?.message?.content;
  if (typeof texte !== 'string' || texte.trim().length === 0) {
    return { ok: false, raison: 'Réponse Oreus vide (aucun contenu dans choices[0].message.content).' };
  }
  return { ok: true, texte: texte.trim() };
}

export function creerClientOreus(
  env: NodeJS.ProcessEnv = process.env,
  options: { cooldownMs?: number; maintenant?: () => number } = {}
): ClientOreus {
  const config = lireConfigOreus(env);
  const configure = Boolean(config.cleApi && config.modele);
  const cooldownMs = options.cooldownMs ?? COOLDOWN_DEFAUT_MS;
  const maintenant = options.maintenant ?? (() => Date.now());

  // Coupe-circuit : après une panne définitive (budget épuisé, clé refusée),
  // on cesse d'appeler Oreus pendant `cooldownMs`. Sans lui, chaque question
  // payait un aller-retour réseau voué à l'échec avant de retomber en local.
  let coupeJusquA = 0;
  let motifCoupe = '';
  // Cache des réformulations conformes : deux questions identiques sur les
  // mêmes données rendent exactement le même texte (spécification §7.2) et ne
  // consomment qu'un seul appel au rédacteur.
  const cacheReformulations = new Map<string, string>();

  const cleCache = (question: string, bloc: BlocCalcule): string =>
    JSON.stringify([question, bloc]);

  return {
    disponibilite: () => configure,
    cible: () =>
      configure
        ? `Oreus Inference API (${config.base}, modèle ${config.modele})`
        : 'Réformulateur local (Oreus non configuré)',
    async reformuler(question: string, bloc: BlocCalcule): Promise<ResultatReformulation> {
      if (!configure) {
        return {
          texte: reformulationLocale(bloc),
          viaLLM: false,
          raisonRepli: 'Oreus non configuré (OREUS_API_KEY ou OREUS_MODEL absent) : rédaction locale.',
        };
      }
      const cle = cleCache(question, bloc);
      const enCache = cacheReformulations.get(cle);
      if (enCache !== undefined) {
        return { texte: enCache, viaLLM: true, raisonRepli: null };
      }
      const instant = maintenant();
      if (instant < coupeJusquA) {
        return {
          texte: reformulationLocale(bloc),
          viaLLM: false,
          raisonRepli: `Coupe-circuit Oreus actif encore ${Math.ceil((coupeJusquA - instant) / 1000)} s (${motifCoupe}).`,
        };
      }
      try {
        const issue = await appelerChatCompletions(config, question, bloc);
        if (!issue.ok) {
          if (issue.definitive) {
            coupeJusquA = maintenant() + cooldownMs;
            motifCoupe = issue.raison;
          }
          return { texte: reformulationLocale(bloc), viaLLM: false, raisonRepli: issue.raison };
        }
        // Contrôle anti-hallucination : le rédacteur ne peut sortir que les
        // chiffres déjà calculés, sinon repli déterministe.
        const { conforme, manquants, datesInconnues } = sortieConforme(issue.texte, bloc);
        if (!conforme) {
          return {
            texte: reformulationLocale(bloc),
            viaLLM: false,
            raisonRepli: `Sortie Oreus non conforme (chiffres hors bloc calculé : ${manquants.join(', ') || '—'} ; dates : ${datesInconnues.join(', ') || '—'}) : reformulation locale retenue.`,
          };
        }
        // F5 : la date des données doit être CITÉE dans le texte de la réponse.
        // Le bloc la contient toujours ; si le rédacteur l'omet, on la met en
        // tête plutôt que de renvoyer une phrase sans date.
        const texte = issue.texte.includes(bloc.dateDonnees)
          ? issue.texte
          : `${issue.texte} (données du ${bloc.dateDonnees})`;
        cacheReformulations.set(cle, texte);
        return { texte, viaLLM: true, raisonRepli: null };
      } catch (e) {
        // Réseau, timeout, JSON invalide : la démonstration ne dépend jamais
        // d'un souci d'infrastructure, la chaîne reste exécutable.
        return {
          texte: reformulationLocale(bloc),
          viaLLM: false,
          raisonRepli: `Appel Oreus en échec (${(e as Error).message}) : rédaction locale.`,
        };
      }
    },
  };
}

/** Rendu homogène d'une grandeur pour l'affichage (jamais de NaN ni de 0 silencieux). */
export const formatGrandeur = (g: Grandeur, unite = ''): string =>
  g.calculable ? `${g.valeur.toFixed(2)}${unite ? ` ${unite}` : ''}` : `non calculable (${g.motif})`;
