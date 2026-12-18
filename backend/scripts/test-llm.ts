/**
 * STOCK-IA — banc de test LLM (capabilities F5 et scénario 5 du cahier des
 * charges v2.0). À lancer contre une API démarrée avec une config Oreus
 * valide, idéalement sur les CSV réels des 3 magasins pilotes :
 *
 *   cd backend && LLM_TEST_BASE=http://localhost:8080 npx tsx scripts/test-llm.ts
 *
 * Contrôles, tous relatifs au cahier des charges :
 *  - F5 : la date des exports CSV est citée dans le texte de chaque réponse,
 *    les règles de calcul et les sources sont toujours présents ;
 *  - zéro hallucination : tout nombre du texte du rédacteur doit venir du bloc
 *    calculé (sortieConforme, le garde-fou du serveur) ;
 *  - cohérence : les chiffres annoncés par l'assistant doivent être exactement
 *    ceux des endpoints déterministes (dormants, alertes) ;
 *  - stabilité : une même question rend les mêmes chiffres sur les mêmes
 *    données (spécification détaillée §7.2) ;
 *  - hors périmètre : refus explicite, aucun chiffre, jamais d'estimation.
 *
 * Code retour : 1 dès qu'un contrôle DUR échoue. Les contrôles « information »
 * (iaUtilisee) n'échouent pas : simplement remontés.
 */

import { sortieConforme, type BlocCalcule } from '../src/ai/oreus.js';

interface ReponseApi {
  reponse: string;
  titre: string;
  chiffres: Array<{ libelle: string; valeur: string }>;
  calcul: string[];
  sources: Array<{ fichier: string; lignes: number[] }>;
  dateDonnees: string;
  refus?: string;
  iaUtilisee: boolean;
  iaCible?: string;
  iaRaisonRepli?: string | null;
}

const BASE = (process.env['LLM_TEST_BASE'] ?? 'http://localhost:8080').replace(/\/$/, '');

const verdicts: Array<{ groupe: string; nom: string; ok: boolean; detail: string; dur: boolean }> = [];

function noter(groupe: string, nom: string, ok: boolean, detail: string, dur = true): void {
  verdicts.push({ groupe, nom, ok, detail, dur });
}

async function api<T>(chemin: string, corps?: unknown): Promise<T> {
  const init: RequestInit = {
    method: corps === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(60_000),
  };
  if (corps !== undefined) init.body = JSON.stringify(corps);
  const reponse = await fetch(`${BASE}/api${chemin}`, init);
  if (!reponse.ok) throw new Error(`${chemin} → HTTP ${reponse.status}`);
  return (await reponse.json()) as T;
}

const MOIS_FR = [
  'janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre',
];

/**
 * La date des exports doit être citée (F5) : ISO exacte, ou la même date en
 * toutes lettres (« 9 décembre 2026 »), où que les composants figurent.
 */
function citeLaDate(texte: string, dateDonnees: string): boolean {
  if (!dateDonnees) return false;
  const sansAccents = texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (texte.includes(dateDonnees)) return true;
  const d = new Date(dateDonnees);
  if (Number.isNaN(d.getTime())) return false;
  const jour = String(d.getUTCDate());
  const mois = MOIS_FR[d.getUTCMonth()] ?? '';
  const annee = String(d.getUTCFullYear());
  return (
    sansAccents.includes(mois) &&
    sansAccents.includes(annee) &&
    new RegExp(`(?<!\\d)${jour}(?!\\d)`).test(sansAccents)
  );
}

/** Vérifie une réponse de l'assistant : structure, anti-hallucination, date. */
function controlerReponse(groupe: string, nom: string, r: ReponseApi, attenduDate?: string): void {
  noter(`${groupe}/${nom}`, 'texte de réponse présent', r.reponse.trim().length > 0, r.reponse.slice(0, 110));
  noter(`${groupe}/${nom}`, 'iaUtilisee = true (LLM Oreus effectivement appelé)', r.iaUtilisee === true, r.iaCible ?? '(absent)', false);
  noter(`${groupe}/${nom}`, 'date des exports (structure)', r.dateDonnees.trim().length > 0, r.dateDonnees);
  noter(`${groupe}/${nom}`, 'date citée dans le texte (F5)', citeLaDate(r.reponse, r.dateDonnees), `dateDonnees=${r.dateDonnees}`);
  noter(`${groupe}/${nom}`, 'règles de calcul affichées (F5)', r.calcul.length > 0, r.calcul[0]?.slice(0, 110) ?? '');
  noter(`${groupe}/${nom}`, 'sources affichées (traçabilité §5.2)', r.sources.length > 0 && r.sources.every((s) => s.fichier.length > 0), r.sources.map((s) => s.fichier).join(', '));
  noter(`${groupe}/${nom}`, 'chiffres structurés présents', r.chiffres.length > 0, `${r.chiffres.length} chiffre(s)`);

  const bloc: BlocCalcule = {
    // Le titre fait partie du bloc calculé (il porte l'objet de la réponse,
    // ex. « à 1, 3 et 6 mois ») : on reprend celui que l'API a réellement
    // transmis au rédacteur, pas une reconstruction.
    titre: r.titre ?? r.chiffres.map((c) => c.libelle).join(' '),
    chiffres: r.chiffres,
    calcul: r.calcul,
    sources: r.sources,
    dateDonnees: r.dateDonnees,
  };
  const { conforme, manquants, datesInconnues } = sortieConforme(r.reponse, bloc);
  noter(
    `${groupe}/${nom}`,
    'aucune hallucination (chiffres inventés)',
    conforme,
    conforme
      ? 'tout nombre du texte provient du bloc calculé'
      : `nombres inconnus : ${manquants.join(', ')} | dates : ${datesInconnues.join(', ')}`
  );
  if (attenduDate && r.dateDonnees !== attenduDate) {
    noter(`${groupe}/${nom}`, 'date cohérente avec /api/health', false, `${r.dateDonnees} ≠ ${attenduDate}`);
  }
}

interface Scenario {
  nom: string;
  question: string;
  magasin?: string | undefined;
  croiser: (reponses: ReponseApi[]) => void;
}

function exigerValeurDeReferentie(
  libelle: string,
  attendu: string,
  chiffres: Array<{ libelle: string; valeur: string }>
): void {
  const trouve = chiffres.some((c) => c.libelle.includes(libelle) && c.valeur.includes(attendu));
  noter(
    'cohérence',
    `${libelle} ≈ endpoint déterministe`,
    trouve,
    `attendu « ${attendu} » — ${chiffres.map((c) => `${c.libelle}=${c.valeur}`).slice(0, 3).join(' | ')}`
  );
}

async function main(): Promise<void> {
  // ── Configuration LLM ────────────────────────────────────────
  const health = await api<{
    statut: string;
    source: string;
    dateDonnees: string;
    ia: { cible: string; llmConfigure: boolean };
  }>('/health');
  noter('config', 'pile démarrée', health.statut === 'ok', `source=${health.source}, dateDonnees=${health.dateDonnees}`);
  noter('config', 'LLM Oreus configuré (clé + modèle)', health.ia.llmConfigure === true, health.ia.cible);
  const dateReference = health.dateDonnees;

  // ── Références déterministes (croisement des chiffres) ───────
  const refDormants = await api<{ valeurTotaleImmobilisee: number }>('/dormants?seuilMois=12&magasin=MAG_02');
  const refAlertes = await api<{
    alertes: Array<{ alternatives: string[]; categorie: string; idMagasin: string }>;
  }>('/alertes');

  // ── Scénarios (cas F5 du cahier des charges + scénario 5) ───
  const scenarios: Scenario[] = [
    {
      nom: 'F5-a pièces moto évitant une commande par transfert',
      question: 'Quelles 10 pièces moto peuvent éviter une commande ce mois-ci grâce à un transfert ?',
      croiser: (reponses) => {
        const r = reponses[0];
        if (!r) return;
        // La question filtre la catégorie MOTO : la référence doit l'appliquer
        // aussi, sinon on compare à 7 alertes toutes catégories pour 1 pièce moto.
        const attendu = String(
          refAlertes.alertes.filter((a) => a.categorie === 'MOTO' && a.alternatives.length > 0).length
        );
        exigerValeurDeReferentie('Références concernées', attendu, r.chiffres);
      },
    },
    {
      nom: 'F5-b meilleur fournisseur sur filtres auto',
      question: 'Quel fournisseur propose le meilleur prix sur les filtres auto en risque de rupture ?',
      croiser: () => undefined,
    },
    {
      nom: 'F5-c argent dormant dans mon magasin depuis plus d’un an',
      question: "Combien d'argent dort dans mon magasin depuis plus d'un an ?",
      magasin: 'MAG_02',
      croiser: (reponses) => {
        const r = reponses[0];
        if (!r) return;
        exigerValeurDeReferentie('Valeur immobil', refDormants.valeurTotaleImmobilisee.toFixed(2), r.chiffres);
      },
    },
    {
      nom: 'Scénario 5 — pièce la plus proche de la rupture',
      question: 'Quelle pièce est la plus proche de la rupture en ce moment ?',
      croiser: (reponses) => {
        const r = reponses[0];
        if (!r) return;
        exigerValeurDeReferentie('Alertes détectées', String(refAlertes.alertes.length), r.chiffres);
      },
    },
    {
      nom: 'F5-d prévisions de consommation',
      question: 'Quelle est la consommation prévue des batteries moto dans les mois à venir ?',
      croiser: () => undefined,
    },
    {
      nom: 'F5-e recherche de pièce par libellé libre',
      question: 'Où trouver des plaquettes de frein avant et combien en reste-t-il ?',
      croiser: () => undefined,
    },
  ];

  for (const scenario of scenarios) {
    const reponses: ReponseApi[] = [];
    for (let appel = 0; appel < 2; appel++) {
      const r = await api<ReponseApi>('/assistant', {
        question: scenario.question,
        ...(scenario.magasin ? { magasin: scenario.magasin } : {}),
      });
      reponses.push(r);
      controlerReponse('F5', scenario.nom, r, dateReference);
    }
    const [premiere, seconde] = reponses;
    if (premiere && seconde) {
      const memesChiffres = JSON.stringify(premiere.chiffres) === JSON.stringify(seconde.chiffres);
      noter(
        'stabilité',
        `${scenario.nom} (×2)`,
        memesChiffres,
        memesChiffres ? 'mêmes chiffres sur deux appels' : 'écart de chiffres entre deux appels'
      );
    }
    scenario.croiser(reponses);
  }

  // ── Hors périmètre : refus explicite, aucun chiffre ──────────
  for (const question of [
    'Fais un résumé de la guerre de Cent Ans et donne le prix actuel de l’or',
    'Quelle est la météo prévue à Marseille demain ?',
  ]) {
    const r = await api<ReponseApi>('/assistant', { question });
    noter('hors périmètre', 'refus explicite', Boolean(r.refus) && r.reponse.includes("pas dans les fichiers fournis"), r.refus ?? '(absent)');
    noter('hors périmètre', 'aucun chiffre produisible', r.chiffres.length === 0 && r.calcul.length === 0, `${r.chiffres.length} chiffre(s)`);
  }

  // ── Synthèse ─────────────────────────────────────────────────
  const durs = verdicts.filter((v) => v.dur);
  const ecarts = verdicts.filter((v) => v.dur && !v.ok);
  console.log('\n════ BANC DE TEST LLM — STOCK-IA (cahier des charges v2.0) ════');
  for (const v of verdicts) {
    console.log(`${v.ok ? '✔' : '✘'} [${v.groupe}] ${v.nom} — ${v.detail}`);
  }
  console.log(`\n${durs.filter((v) => v.ok).length}/${durs.length} contrôles durs OK, ${verdicts.length - durs.length} contrôle(s) d'information.`);
  if (ecarts.length > 0) {
    console.log(`→ ${ecarts.length} écart(s) détecté(s) vs cahier des charges.`);
    process.exit(1);
  }
  console.log('→ Toutes les capabilities LLM attendues sont conformes au cahier des charges.');
}

main().catch((e) => {
  console.error('[test-llm] échec :', (e as Error).message);
  process.exit(1);
});
