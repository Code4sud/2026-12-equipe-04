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
import { PROMPT_SYSTEME } from './prompt.js';

// ─────────────────────────────────────────────────────────────
// Tool calling (question libre) : le rédacteur interroge les données
// à la demande via des outils LECTURE SEULE, puis rédige sur leurs
// résultats. Définis ici pour découpler oreus.ts de outils.ts.
// ─────────────────────────────────────────────────────────────

/** Spécification OpenAI-compatible d'un outil exposé au modèle. */
export interface SpecOutil {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

/** Un outil sondeur : exécute les calculations domain/ EN LECTURE SEULE. */
export interface OutilReponseLibre {
  nom: string;
  executer(argumentsJson: string | undefined): unknown;
}

/** Contexte transmis à la question libre : outils + jeu (dépendances d'exécution). */
export interface ContexteReponseLibre {
  outils: OutilReponseLibre[];
  specs: SpecOutil[];
  dateDonnees: string;
  /**
   * Pré-contexte déterministe injecté dans la question libre, EN PLUS des
   * outils : le rédacteur voit les données MÊME s'il n'appelle pas les outils
   * lui-même (constaté sur le bench : il répondait à l'aveugle). Ses
   * `resultats` sont ajoutés aux résultats d'outils pour le contrôle
   * anti-hallucination : les chiffres qu'il cite y figurent, donc ils sont
   * AFFIRMABLES. Absent = aucune adjonction.
   */
  contexteInitial?:
    | { texte: string; resultats: Array<{ nom: string; resultat: unknown }> }
    | undefined;
}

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
  /**
   * Résultats bruts des outils appelés pendant la boucle tool-calling.
   * Ils servent de « bloc calculé » au contrôle anti-hallucination.
   */
  resultatsOutils?: Array<{ nom: string; resultat: unknown }>;
}

/**
 * Bloc de contrôle construit sur les résultats d'outils : toute valeur du
 * texte final doit y figurer pour être affirmée (règle 4). Les résultats
 * JSON bruts sont mis dans `calcul` : leurs nombres deviennent affirmables,
 * rien d'autre. Ce helper vit ICI (et pas dans outils.ts) pour éviter tout
 * import circulaire avec la boîte à outils.
 */
export function blocControleDepuisResultats(
  resultats: Array<{ nom: string; resultat: unknown }>,
  dateDonnees: string
): BlocCalcule {
  return {
    titre: 'Analyse de la question',
    chiffres: [],
    calcul: resultats.map((r) => `${r.nom}=${JSON.stringify(r.resultat).slice(0, 3000)}`),
    sources: [],
    dateDonnees,
  };
}

export interface ClientOreus {
  /** Vrai si l'Inference API Oreus est configurée (clé + modèle). */
  disponibilite(): boolean;
  /** Cible effectivement utilisée, pour l'affichage de transparence. */
  cible(): string;
  /** `agent` (instructions côté Oreus) ou `modele` (consigne envoyée). */
  mode(): ModeOreus;
  /**
   * Reformule un bloc de résultats calculés en français courant.
   * Le rédacteur ne peut ajouter aucun chiffre : sa sortie est vérifiée contre
   * le bloc, et tout écart rend la reformulation locale déterministe.
   */
  reformuler(question: string, bloc: BlocCalcule): Promise<ResultatReformulation>;
  /**
   * Question libre : la question part au rédacteur (agent Oreus ou modèle)
   * avec une BOÎTE À OUTILS sondeurs. Le modèle interroge les données à la
   * demande (tool calling), puis rédige à partir des résultats : plus de
   * réponse « pas dans les fichiers fournis » faute d'avoir pu regarder.
   * Tous les outils sont en lecture seule (F7) : aucune décision, aucune écriture.
   */
  repondre(question: string, contexte: ContexteReponseLibre): Promise<ResultatReformulation>;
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
  /**
   * Vrai quand on parle à un AGENT Oreus (`OREUS_AGENT` renseigné) plutôt
   * qu'à un modèle brut. Deux différences de contrat, vérifiées sur la
   * plateforme :
   *  - ses instructions système sont celles de l'agent (côté Oreus) : on ne
   *    renvoie pas de message `system`, que l'endpoint agent rejette
   *    (« Model provider request failed ») ;
   *  - l'identifiant d'agent s'obtient sur `GET /models` avec la clé agent
   *    (ex. `hackathon-team-4.stockia.1`), et se passe dans `model`.
   *  Absent = mode modèle (compatibilité des configurations déjà construites).
   */
  agent?: boolean;
}

export function lireConfigOreus(env: NodeJS.ProcessEnv = process.env): ConfigOreus {
  // `OREUS_AGENT` : nom lisible de l'agent (ex. `StockIA`), ou son id complet.
  // Un id complet (`equipe.stockia.1`) est utilisé tel quel ; un simple nom
  // est résolu par `GET /models` au premier appel (cf. resoudreAgent).
  const agentBrut = (env['OREUS_AGENT'] ?? '').trim();
  const modeleBrut = (env['OREUS_MODEL'] ?? '').trim();
  return {
    cleApi: (env['OREUS_API_KEY'] ?? env['OREUS_TOKEN'] ?? '').trim() || null,
    // En mode agent, l'agent lui-même tient lieu de `model` dans la requête.
    modele: agentBrut || modeleBrut || null,
    base: (env['OREUS_API_BASE'] ?? '').trim() || BASE_DEFAUT,
    extraAiToken: (env['OREUS_EXTRA_AI_TOKEN'] ?? '').toLowerCase() === 'true',
    agent: Boolean(agentBrut),
  };
}

/** Mode d'appel Oreus : un modèle brut (`modele`) ou un agent configuré côté
 *  Oreus (`agent`). */
export type ModeOreus = 'modele' | 'agent';

/** Messages envoyés au rédacteur : consigne système unique (prompt.ts) et bloc
 *  calculé, rien d'autre. La consigne vit dans `prompt.ts` pour être recopiée
 *  telle quelle dans un agent Oreus sans divergence avec le code.
 *
 *  En mode AGENT, la consigne est déjà portée par l'agent côté Oreus : le
 *  message `system` est OMIS (l'endpoint agent le rejette : « Model provider
 *  request failed »). Seul le bloc calculé part, dans un message `user`. */
export function construireMessages(
  question: string,
  bloc: BlocCalcule,
  mode: ModeOreus = 'modele'
): Array<{ role: 'system' | 'user'; content: string }> {
  const messageUtilisateur = {
    role: 'user' as const,
    content: `Question de l'utilisateur : ${question}\n\nRésultats calculés (seule source autorisée) :\n${JSON.stringify(bloc, null, 2)}`,
  };
  if (mode === 'agent') return [messageUtilisateur];
  return [{ role: 'system', content: PROMPT_SYSTEME }, messageUtilisateur];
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

/** Message d'historique chat : user, assistant ou tool (tool calling). */
export interface MessageChat {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  name?: string;
  /** Appels d'outils demandés par l'assistant (turn assistant). */
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  /** Identifiant de l'appel d'outil auquel ce message répond (turn tool). */
  tool_call_id?: string;
}

interface RequeteChat {
  model: string;
  messages: MessageChat[];
  temperature: number;
  stream: boolean;
  /** Outils exposés au modèle (tool calling). Absent = reformulation seule. */
  tools?: SpecOutil[];
}

interface ReponseChat {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: MessageChat['tool_calls'];
    };
  }>;
  error?: { message?: string; type?: string; code?: string };
  /** L'endpoint agent renvoie parfois HTTP 200 avec une erreur dans le texte
   *  du message (constaté : « Model provider request failed »). */
  message?: string;
}

/** Contenu renvoyé par l'agent qui est en réalité une panne du fournisseur
 *  (HTTP 200, sans usage de tokens). Reconnu pour ne pas le présenter comme
 *  une réponse rédigée. */
export const EST_PANNE_FOURNISSEUR = /^model provider request failed\.?$/i;

/** GET /models avec la clé d'agent : rend l'unique identifiant d'agent.
 *  Constaté sur la plateforme : avec une clé agent, `data[]` contient un seul
 *  élément (`<equipe>.<agent>.<n>`), quel que soit le nom passé dans `model`. */
export async function listerAgentsOreus(
  config: Pick<ConfigOreus, 'cleApi' | 'base'>
): Promise<{ ok: true; ids: string[] } | { ok: false; raison: string }> {
  if (!config.cleApi) return { ok: false, raison: 'Clé Oreus absente.' };
  try {
    const reponse = await fetch(`${config.base.replace(/\/$/, '')}/models`, {
      headers: { authorization: `Bearer ${config.cleApi}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!reponse.ok) return { ok: false, raison: `HTTP ${reponse.status} sur /models` };
    const corps = (await reponse.json()) as { data?: Array<{ id?: string }> };
    const ids = (corps.data ?? []).map((m) => m.id).filter((id): id is string => Boolean(id));
    if (ids.length === 0) return { ok: false, raison: '/models ne renvoie aucun agent pour cette clé.' };
    return { ok: true, ids };
  } catch (e) {
    return { ok: false, raison: `Appel /models en échec (${(e as Error).message})` };
  }
}

/** Résout l'identifiant à passer dans `model` quand `OREUS_AGENT` porte un
 *  NOM (« StockIA ») et non un identifiant complet. Un id complet (avec un
 *  point) est gardé tel quel ; un nom est cherché parmi les ids renvoyés par
 *  `GET /models`, en correspondance exacte ou par fragment (« stockia »). */
export async function resoudreModeleOreus(
  config: ConfigOreus
): Promise<{ ok: true; modele: string } | { ok: false; raison: string }> {
  if (!config.modele) return { ok: false, raison: 'Model absent.' };
  // Un id complet d'agent contient déjà un point (equipe.agent.n) : rien à faire.
  if (!config.agent || config.modele.includes('.')) return { ok: true, modele: config.modele };

  const liste = await listerAgentsOreus(config);
  if (!liste.ok) return { ok: false, raison: liste.raison };
  const cherche = config.modele.toLowerCase();
  const exact = liste.ids.find((id) => id.toLowerCase() === cherche);
  if (exact) return { ok: true, modele: exact };
  const fragment = liste.ids.find((id) => id.toLowerCase().includes(cherche));
  if (fragment) return { ok: true, modele: fragment };
  return {
    ok: false,
    raison: `Aucun agent nommé « ${config.modele} » parmi [${liste.ids.join(', ')}].`,
  };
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
  const mode: ModeOreus = config.agent ? 'agent' : 'modele';
  // En mode agent, `OREUS_AGENT` peut porter un nom (« StockIA ») : on résout
  // l'identifiant complet d'agent (equipe.agent.n) avant l'appel.
  const modele = await resoudreModeleOreus(config);
  if (!modele.ok) return { ok: false, raison: modele.raison, definitive: true };

  const corps: RequeteChat = {
    model: modele.modele,
    messages: construireMessages(question, bloc, mode),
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
    signal: AbortSignal.timeout(30_000),
  });
  if (!reponse.ok) {
    // 422 budget_exceeded, 401/403 clé, 404 agent inconnu, 409 extra AI tokens…
    let motif = `HTTP ${reponse.status}`;
    let typeErreur = '';
    try {
      const corpsErreur = (await reponse.json()) as ReponseChat;
      const type = corpsErreur.error?.type ?? corpsErreur.error?.code ?? '';
      const message =
        corpsErreur.error?.message ?? corpsErreur.message ?? '';
      typeErreur = type;
      if (type === 'budget_exceeded' || message.includes('Budget has been exceeded')) {
        motif = `budget Oreus épuisé (HTTP ${reponse.status}) : ${message || 'Max budget atteint'}`.trim();
      } else if (typeErreur === 'AGENT_NOT_FOUND' || message.includes('Agent not found')) {
        motif = `agent Oreus introuvable (HTTP ${reponse.status}) pour le modèle « ${modele.modele} ».`;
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
  // L'endpoint agent renvoie parfois HTTP 200 avec « Model provider request
  // failed » dans le contenu : c'est une panne fournisseur, pas une phrase.
  if (EST_PANNE_FOURNISSEUR.test(texte.trim())) {
    return {
      ok: false,
      raison: 'Panne fournisseur Oreus (model provider request failed), réponse non exploitable.',
    };
  }
  return { ok: true, texte: texte.trim() };
}

/** Envoi d'un tour chat completions, sans logique métier. */
async function envoyerTourChat(
  config: ConfigOreus,
  modele: string,
  messages: MessageChat[],
  tools: SpecOutil[]
): Promise<
  | { ok: true; texte: string | null; appels: MessageChat['tool_calls'] }
  | { ok: false; raison: string; definitive?: boolean }
> {
  const corps: RequeteChat = {
    model: modele,
    messages,
    temperature: 0.2,
    stream: false,
  };
  if (tools.length > 0) corps.tools = tools;
  const entetes: Record<string, string> = {
    'content-type': 'application/json',
    authorization: `Bearer ${config.cleApi}`,
  };
  if (config.extraAiToken) entetes['x-oreus-allow-extra-ai-token'] = 'true';

  const reponse = await fetch(`${config.base.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: entetes,
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(30_000),
  });
  if (!reponse.ok) {
    let motif = `HTTP ${reponse.status}`;
    try {
      const corpsErreur = (await reponse.json()) as ReponseChat;
      const message = corpsErreur.error?.message ?? corpsErreur.message ?? '';
      if (message) motif = `${motif} : ${message}`.slice(0, 240);
    } catch {
      /* non JSON */
    }
    return { ok: false, raison: motif };
  }
  const donnees = (await reponse.json()) as ReponseChat;
  const message = donnees.choices?.[0]?.message;
  const texte = typeof message?.content === 'string' ? message.content : null;
  if (texte && EST_PANNE_FOURNISSEUR.test(texte.trim())) {
    return { ok: false, raison: 'Panne fournisseur Oreus (model provider request failed).' };
  }
  if (!texte && (message?.tool_calls ?? []).length === 0) {
    return { ok: false, raison: 'Réponse Oreus vide (aucun contenu ni appel d\'outil).' };
  }
  return { ok: true, texte: texte?.trim() ?? null, appels: message?.tool_calls ?? [] };
}

/** Nombre maximal de tours d'outils pendant une question libre (coût réseau). */
const MAX_TOURS_OUTILS = 6;

export interface IssueQuestionLibre {
  ok: boolean;
  texte?: string;
  raison?: string;
  definitive?: boolean;
  resultatsOutils?: Array<{ nom: string; resultat: unknown }>;
}

/**
 * Question libre avec BOÎTE À OUTILS : le modèle interroge les données à la
 * demande, puis rédige à partir des résultats. Au-delà de MAX_TOURS_OUTILS
 * tours, on ramène les résultats déjà obtenus sur une reformulation locale sans
 * chiffre inventé. Quand le modèle sort des figures par lui-même sans aucun
 * outil appelé, on refuse aussi le texte (« aucune donnée n'a été cherchée »).
 */
export async function appelerQuestionLibre(
  config: ConfigOreus,
  question: string,
  contexte: ContexteReponseLibre
): Promise<IssueQuestionLibre> {
  if (!config.cleApi || !config.modele) {
    return { ok: false, raison: 'Configuration Oreus incomplète (clé ou modèle manquant).' };
  }
  const mode: ModeOreus = config.agent ? 'agent' : 'modele';
  const modele = await resoudreModeleOreus(config);
  if (!modele.ok) return { ok: false, raison: modele.raison, definitive: true };

  // En mode agent : un seul message utilisateur (la consigne vit côté Oreus).
  // En mode modèle : le prompt système garde le cadre anti-hallucination.
  // Le pré-contexte (résultats déjà calculés des outils) part DANS le message
  // utilisateur : même si le modèle n'appelle aucun outil, il a les données
  // sous les yeux et ne répond plus « pas dans les fichiers » à l'aveugle.
  const initial = contexte.contexteInitial;
  const contenu = initial?.texte
    ? `${initial.texte}\n\nQuestion de l'utilisateur : ${question}`
    : question;
  const messages: MessageChat[] =
    mode === 'agent'
      ? [{ role: 'user', content: contenu }]
      : [
          { role: 'system', content: PROMPT_SYSTEME },
          { role: 'user', content: contenu },
        ];

  // Le pré-contexte est une source AFFIRMABLE : ses résultats alimentent le
  // contrôle anti-hallucination au même titre que les appels d'outils.
  const resultatsOutils: Array<{ nom: string; resultat: unknown }> = [
    ...(initial?.resultats ?? []),
  ];
  for (let tour = 0; tour < MAX_TOURS_OUTILS; tour++) {
    const issue = await envoyerTourChat(config, modele.modele, messages, contexte.specs);
    if (!issue.ok) return issue;
    const appels = issue.appels ?? [];

    // Texte final sans appel d'outil : c'est la réponse (contrôlée ensuite).
    if (appels.length === 0) {
      if (!issue.texte) return { ok: false, raison: 'Réponse Oreus vide.' };
      return { ok: true, texte: issue.texte, resultatsOutils };
    }

    // Le modèle veut interroger des outils : on exécute, puis on renvoie
    // chaque résultat dans l'historique (rôle `tool`, obligatoire).
    const messageAssistant: MessageChat = {
      role: 'assistant',
      content: issue.texte ?? null,
      tool_calls: appels,
    };
    messages.push(messageAssistant);
    for (const appel of appels) {
      const nom = appel.function?.name;
      const outil = contexte.outils.find((o) => o.nom === nom);
      let resultat: unknown;
      if (!outil) {
        resultat = { erreur: `Outil inconnu : ${nom}. Outils disponibles : ${contexte.outils.map((o) => o.nom).join(', ')}` };
      } else {
        try {
          resultat = outil.executer(appel.function?.arguments);
        } catch (e) {
          resultat = { erreur: `Outil ${nom} en échec : ${(e as Error).message.slice(0, 160)}` };
        }
      }
      resultatsOutils.push({ nom: nom ?? '?', resultat });
      messages.push({
        role: 'tool',
        content: JSON.stringify(resultat).slice(0, 12_000),
        tool_call_id: appel.id,
      });
    }
  }

  // Boucle épuisée : on garde les résultats des outils, la reformulation
  // locale du bloc fera foi (jamais un texte improvisé).
  return {
    ok: true,
    texte: '',
    resultatsOutils,
  };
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
      !configure
        ? 'Réformulateur local (Oreus non configuré)'
        : config.agent
          ? `Agent Oreus « ${config.modele} » (${config.base})`
          : `Oreus Inference API (${config.base}, modèle ${config.modele})`,
    mode: () => (config.agent ? 'agent' : 'modele'),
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
    async repondre(
      question: string,
      contexte: ContexteReponseLibre
    ): Promise<ResultatReformulation> {
      const repli = {
        texte:
          "Je ne peux pas répondre à cette question : aucune donnée exploitable n'a été trouvée " +
          "pour y répondre. Précisez une pièce, un magasin ou une alerte.",
        viaLLM: false,
        raisonRepli: null as string | null,
        resultatsOutils: [] as Array<{ nom: string; resultat: unknown }>,
      };
      if (!configure) {
        return { ...repli, raisonRepli: 'Oreus non configuré : aucune réponse libre.' };
      }
      const cle = `libre::${question}::${contexte.dateDonnees}`;
      const enCache = cacheReformulations.get(cle);
      if (enCache !== undefined) {
        return { texte: enCache, viaLLM: true, raisonRepli: null, resultatsOutils: [] };
      }
      const instant = maintenant();
      if (instant < coupeJusquA) {
        return {
          ...repli,
          raisonRepli: `Coupe-circuit Oreus actif encore ${Math.ceil((coupeJusquA - instant) / 1000)} s (${motifCoupe}).`,
        };
      }
      try {
        const issue = await appelerQuestionLibre(config, question, contexte);
        if (!issue.ok) {
          const raison = issue.raison ?? 'Raison non fournie par le client Oreus.';
          if (issue.definitive) {
            coupeJusquA = maintenant() + cooldownMs;
            motifCoupe = raison;
          }
          return { ...repli, raisonRepli: raison };
        }
        const resultatsOutils = issue.resultatsOutils ?? [];

        // Boucle épuisée (texte vide) : reformulation locale du bloc d'outils,
        // sans chiffre inventé (la date des données est toujours citée).
        if (!issue.texte || issue.texte.length === 0) {
          const bloc = blocControleDepuisResultats(resultatsOutils, contexte.dateDonnees);
          return {
            texte: reformulationLocale(bloc),
            viaLLM: false,
            raisonRepli: 'Les appels d outils ont été bouclés sans texte final : reformulation locale des résultats.',
            resultatsOutils,
          };
        }

        // Contrôle anti-hallucination : le texte ne peut reprendre QUE les
        // valeurs présentes dans les résultats des outils appelés. Un texte
        // qui invente un chiffre sans AUCUN appel d outil est rejeté (le
        // modèle aurait pu répondre à côté des données réelles).
        const bloc = blocControleDepuisResultats(resultatsOutils, contexte.dateDonnees);
        const { conforme, manquants } = sortieConforme(issue.texte, bloc);
        if (!conforme) {
          if (resultatsOutils.length > 0) {
            const phraseUne = reformulationLocale(bloc);
            return {
              texte: phraseUne,
              viaLLM: false,
              raisonRepli: `Sortie Oreus non conforme (chiffres hors résultats des outils : ${manquants.join(', ') || '—'}) : reformulation locale retenue.`,
              resultatsOutils,
            };
          }
          // Aucun outil appelé ET des chiffres inventés dans le texte : refus franc.
          return {
            ...repli,
            raisonRepli: `Sortie Ereus non conforme (chiffres hors données : ${manquants.join(', ') || '—'}), aucun outil consulté.`,
            resultatsOutils,
          };
        }

        cacheReformulations.set(cle, issue.texte);
        return { texte: issue.texte, viaLLM: true, raisonRepli: null, resultatsOutils };
      } catch (e) {
        return { ...repli, raisonRepli: `Appel Oreus en échec (${(e as Error).message}).` };
      }
    },
  };
}

/** Rendu homogène d'une grandeur pour l'affichage (jamais de NaN ni de 0 silencieux). */
export const formatGrandeur = (g: Grandeur, unite = ''): string =>
  g.calculable ? `${g.valeur.toFixed(2)}${unite ? ` ${unite}` : ''}` : `non calculable (${g.motif})`;
